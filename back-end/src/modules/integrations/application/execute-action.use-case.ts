import { Injectable } from '@nestjs/common';
import { Ajv, type ValidateFunction } from 'ajv';
import addFormatsModule from 'ajv-formats';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { AuditTrail } from '#modules/audit/application/audit-trail.js';
import { log } from '#shared/infra/logging/logger.js';
import { withSpan } from '#shared/infra/telemetry/spans.js';
import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity.js';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository.js';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository.js';
import type { IndependentCheck } from '#modules/integrations/domain/private-action-definition.js';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry.js';
import { EvidenceStore } from './ports/evidence-store.port.js';
import { ProductHttpClient, ProductUnreachableError } from './ports/product-http-client.port.js';

export type ExecutionErrorCode =
  | 'unknown_action'
  | 'action_disabled'
  | 'invalid_arguments'
  | 'not_connected'
  | 'private_access_missing'
  | 'invalid_credential'
  | 'session_blocked'
  | 'not_found'
  | 'validation_error'
  | 'rate_limited'
  | 'upstream_error'
  | 'network_error';

/** Where the execution comes from, for traces and the audit trail. */
export type ExecutionContext = { runId?: string; conversationId?: string };

export type ExecutionResult =
  | { ok: true; actionId: string; status: number; data: unknown; verification?: { ok: boolean; detail: string } }
  | { ok: false; actionId: string; code: ExecutionErrorCode; message: string; status?: number };

const STATUS_ERRORS: Record<number, [ExecutionErrorCode, string]> = {
  400: ['validation_error', 'The product rejected the request'],
  401: ['invalid_credential', 'The connected credential was rejected. Reconnect the product'],
  403: ['invalid_credential', 'The connected credential is not allowed to do this'],
  404: ['not_found', 'The requested resource does not exist'],
  429: ['rate_limited', 'The product is rate limiting requests. Try again shortly'],
};

/** Maps a product error status to the code and message the agent sees. */
export function describeFailure(authType: CatalogAction['auth']['type'], status: number): readonly [ExecutionErrorCode, string] {
  if (authType === 'session' && status === 401) {
    return ['invalid_credential', 'The private-access login expired. Paste a new one in Connect → Private actions access'];
  }
  if (authType === 'session' && status === 403) {
    // Seen with Brevo: a freshly copied dashboard login is refused outside the browser it came from.
    return [
      'session_blocked',
      'The product refused the signed-in session. It protects its dashboard login so that it only works in the browser where the user signed in, so this private action cannot run from Dictate. Pasting a new login does not change this',
    ];
  }
  return STATUS_ERRORS[status] ?? ['upstream_error', `The product returned an error (${status})`];
}

const addFormats = (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ?? addFormatsModule;

/**
 * Executes one catalog action for a user: validates the arguments against the action's schema,
 * injects the user's credential, sends the request and maps product errors. Private actions are then
 * confirmed through an independent public read, and the evidence is recorded.
 */
@Injectable()
export class ExecuteActionUseCase {
  private readonly ajv = new Ajv({ allErrors: true, strict: false, coerceTypes: true });
  private readonly validators = new Map<string, ValidateFunction>();

  constructor(
    private readonly catalog: CatalogRepository,
    private readonly connections: ConnectionRepository,
    private readonly registry: IntegrationRegistry,
    private readonly http: ProductHttpClient,
    private readonly evidence: EvidenceStore,
    private readonly audit: AuditTrail,
  ) {
    (addFormats as unknown as (a: Ajv) => void)(this.ajv);
  }

  /** One span per action: outcome and error code are attributes; the product HTTP call nests under it. */
  execute(userId: string, actionId: string, rawArgs: unknown, context: ExecutionContext = {}): Promise<ExecutionResult> {
    const { runId } = context;
    return withSpan(`action ${actionId}`, { 'dictate.action.id': actionId, ...(runId ? { 'dictate.run_id': runId } : {}) }, async (span) => {
      const startedAt = Date.now();
      const result = await this.executeAction(userId, actionId, rawArgs, context);
      await this.audit.record({
        userId,
        type: 'action.executed',
        status: result.ok ? 'success' : 'error',
        conversationId: context.conversationId,
        runId,
        actionId,
        durationMs: Date.now() - startedAt,
        payload: result.ok
          ? { input: rawArgs ?? {}, httpStatus: result.status, output: result.data ?? null }
          : { input: rawArgs ?? {}, httpStatus: result.status ?? null, code: result.code },
        error: result.ok ? undefined : result.message,
      });
      span.setAttribute('dictate.action.outcome', result.ok ? 'success' : 'error');
      if (!result.ok) {
        span.setAttribute('dictate.action.error_code', result.code);
        span.setStatus({ code: SpanStatusCode.ERROR, message: result.code });
      }
      if (result.ok && result.verification) span.setAttribute('dictate.action.verified', result.verification.ok);
      return result;
    });
  }

  private async executeAction(userId: string, actionId: string, rawArgs: unknown, context: ExecutionContext): Promise<ExecutionResult> {
    const { runId } = context;
    const action = this.catalog.find(actionId);
    if (!action) return { ok: false, actionId, code: 'unknown_action', message: `Action "${actionId}" is not in the catalog.` };
    trace.getActiveSpan()?.setAttributes({ 'dictate.action.classification': action.classification, 'dictate.action.verification': action.verification.status, 'http.request.method': action.transport.method });
    if (!action.enabled) return { ok: false, actionId, code: 'action_disabled', message: action.disabledReason ?? 'This action is disabled.' };

    const args = (rawArgs && typeof rawArgs === 'object' ? { ...(rawArgs as object) } : {}) as Record<string, unknown>;
    const validate = this.validator(action);
    if (!validate(args)) {
      const details = validate.errors?.map((e) => `${e.instancePath || '(root)'} ${e.message}`).join('; ');
      return { ok: false, actionId, code: 'invalid_arguments', message: `Invalid arguments: ${details}` };
    }

    const creds = this.connections.credentials(userId);
    const connection = this.connections.find(userId);
    if (!creds || !connection) return { ok: false, actionId, code: 'not_connected', message: 'No product is connected. Connect Brevo first.' };

    const integration = this.registry.get(connection.integrationId);
    const headers: Record<string, string> = { accept: 'application/json' };
    const privateDef = integration.privateActions.find((p) => p.action.id === action.id);

    if (action.auth.type === 'session') {
      if (!creds.privateCredential || !privateDef) {
        return {
          ok: false,
          actionId,
          code: 'private_access_missing',
          message: 'Private actions need the optional private-access credential (Connect → Private actions access).',
        };
      }
      headers[privateDef.credentialHeader] = `${privateDef.credentialPrefix ?? ''}${creds.privateCredential}`;
    } else {
      headers[integration.apiKeyHeader] = creds.apiKey;
    }

    const result = await this.send(action, args, headers);
    log(result.ok ? 'info' : 'warn', 'action.executed', { runId, actionId, ok: result.ok, status: result.status, code: result.ok ? undefined : result.code });

    if (result.ok && privateDef?.check) {
      result.verification = await this.verifyIndependently(userId, action, privateDef.check, result.data, context);
    }
    return result;
  }

  private validator(action: CatalogAction): ValidateFunction {
    const key = `${action.id}:${JSON.stringify(action.input).length}`;
    let v = this.validators.get(key);
    if (!v) {
      v = this.ajv.compile(action.input);
      this.validators.set(key, v);
    }
    return v;
  }

  /** Maps flat agent arguments back to path, query and body, then sends the request. */
  private async send(action: CatalogAction, args: Record<string, unknown>, headers: Record<string, string>): Promise<ExecutionResult> {
    const { transport } = action;
    const actionId = action.id;
    let path = transport.path;
    const query = new URLSearchParams();
    const body: Record<string, unknown> = { ...transport.bodyDefaults };
    const onlyRawBody = transport.params.some((p) => p.name === 'body' && p.in === 'body') && !transport.params.some((p) => p.in === 'body' && p.name !== 'body');
    let rawBody: unknown;

    for (const p of transport.params) {
      const value = args[p.name];
      if (value === undefined) continue;
      if (p.in === 'path') path = path.replace(`{${p.name}}`, encodeURIComponent(String(value as string | number)));
      else if (p.in === 'query') query.set(p.name, Array.isArray(value) ? value.join(',') : String(value as string | number));
      else if (onlyRawBody) rawBody = value;
      else body[p.name] = value;
    }

    const hasBody = !['GET', 'DELETE'].includes(transport.method);
    try {
      const res = await this.http.send({
        method: transport.method,
        url: `${transport.baseUrl}${path}${query.size ? `?${query}` : ''}`,
        headers,
        body: hasBody ? (rawBody ?? body) : undefined,
      });
      if (res.ok) return { ok: true, actionId, status: res.status, data: res.data };

      const upstream = (res.data as { message?: string } | null)?.message ?? (typeof res.data === 'string' ? res.data.slice(0, 200) : undefined);
      const [code, message] = describeFailure(action.auth.type, res.status);
      return { ok: false, actionId, code, status: res.status, message: upstream ? `${message}: ${upstream}` : message };
    } catch (err) {
      if (err instanceof ProductUnreachableError) {
        return { ok: false, actionId, code: 'network_error', message: `Could not reach the product API: ${err.message}` };
      }
      throw err;
    }
  }

  private async verifyIndependently(userId: string, action: CatalogAction, check: IndependentCheck, response: unknown, context: ExecutionContext) {
    const { runId } = context;
    const readArgs = check.buildReadArgs(response);
    if (!readArgs) return { ok: false, detail: 'The private action did not return an ID to verify.' };

    const read = await this.execute(userId, check.readActionId, readArgs, context);
    const verdict = read.ok ? check.assert(read.data) : { ok: false, detail: `Public read failed: ${read.message}` };
    const verifiedAt = new Date().toISOString();
    const evidence = this.evidence.record(action.id, { runId, actionId: action.id, readActionId: check.readActionId, readArgs, verdict, verifiedAt });

    if (verdict.ok) {
      this.catalog.updateVerification(action.id, { ...action.verification, status: 'reproduced', verifiedAt, evidence, note: verdict.detail });
    }
    log('info', 'action.verified', { runId, actionId: action.id, ok: verdict.ok });
    await this.audit.record({
      userId,
      type: 'action.verified',
      status: verdict.ok ? 'success' : 'error',
      conversationId: context.conversationId,
      runId,
      actionId: action.id,
      payload: { readActionId: check.readActionId, readArgs, detail: verdict.detail, evidence },
    });
    return verdict;
  }
}
