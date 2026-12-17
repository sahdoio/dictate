import { Injectable } from '@nestjs/common';
import { Ajv, type ValidateFunction } from 'ajv';
import addFormatsModule from 'ajv-formats';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { log } from '../../../common/logger.js';
import { env } from '../../../config/env.js';
import type { CatalogAction } from '../catalog/catalog.schema.js';
import { CatalogRepository } from '../catalog/catalog.repository.js';
import { ConnectionRepository } from '../connection/connection.repository.js';
import { IntegrationRegistry } from '../integration-registry.service.js';

export type ExecutionResult =
  | { ok: true; actionId: string; status: number; data: unknown; verification?: { ok: boolean; detail: string } }
  | { ok: false; actionId: string; code: ErrorCode; message: string; status?: number; details?: unknown };

type ErrorCode =
  | 'unknown_action'
  | 'action_disabled'
  | 'invalid_arguments'
  | 'not_connected'
  | 'private_access_missing'
  | 'invalid_credential'
  | 'not_found'
  | 'validation_error'
  | 'rate_limited'
  | 'upstream_error'
  | 'network_error';

const addFormats = (addFormatsModule as unknown as { default?: typeof addFormatsModule }).default ?? addFormatsModule;

/**
 * Runs catalog actions against the product API. This is the only place where credentials are
 * decrypted; they are injected into the HTTP request and never returned or logged.
 */
@Injectable()
export class ActionExecutor {
  private readonly ajv = new Ajv({ allErrors: true, strict: false, coerceTypes: true });
  private readonly validators = new Map<string, ValidateFunction>();

  constructor(
    private readonly catalog: CatalogRepository,
    private readonly connections: ConnectionRepository,
    private readonly registry: IntegrationRegistry,
  ) {
    (addFormats as unknown as (a: Ajv) => void)(this.ajv);
  }

  async execute(userId: string, actionId: string, rawArgs: unknown, runId?: string): Promise<ExecutionResult> {
    const action = this.catalog.find(actionId);
    if (!action) return { ok: false, actionId, code: 'unknown_action', message: `Action "${actionId}" is not in the catalog.` };
    if (!action.enabled) return { ok: false, actionId, code: 'action_disabled', message: action.disabledReason ?? 'This action is disabled.' };

    const args = (rawArgs && typeof rawArgs === 'object' ? { ...(rawArgs as object) } : {}) as Record<string, unknown>;
    const validate = this.validator(action);
    if (!validate(args)) {
      const details = validate.errors?.map((e) => `${e.instancePath || '(root)'} ${e.message}`).join('; ');
      return { ok: false, actionId, code: 'invalid_arguments', message: `Invalid arguments: ${details}` };
    }

    const creds = this.connections.credentials(userId);
    if (!creds) return { ok: false, actionId, code: 'not_connected', message: 'No product is connected. Connect Brevo first.' };

    const connection = this.connections.find(userId)!;
    const integration = this.registry.get(connection.integrationId);
    const headers: Record<string, string> = { accept: 'application/json' };

    const privateDef = integration.privateActions.find((p) => p.action.id === action.id);
    if (action.auth.type === 'session') {
      if (!creds.privateCredential || !privateDef) {
        return { ok: false, actionId, code: 'private_access_missing', message: 'Private actions need the optional private-access credential (Connect → Private actions access).' };
      }
      headers[privateDef.credentialHeader] = `${privateDef.credentialPrefix ?? ''}${creds.privateCredential}`;
    } else {
      headers[integration.apiKeyHeader] = creds.apiKey;
    }

    const result = await this.request(action, args, headers, actionId);
    log(result.ok ? 'info' : 'warn', 'action.executed', { runId, actionId, ok: result.ok, status: result.status, code: result.ok ? undefined : result.code });

    if (result.ok && privateDef?.check) {
      result.verification = await this.verifyIndependently(userId, action, privateDef.check, result.data, runId);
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

  private async request(action: CatalogAction, args: Record<string, unknown>, headers: Record<string, string>, actionId: string): Promise<ExecutionResult> {
    const { transport } = action;
    let path = transport.path;
    const query = new URLSearchParams();
    const body: Record<string, unknown> = { ...(transport.bodyDefaults ?? {}) };
    let rawBody: unknown;

    for (const p of transport.params) {
      const value = args[p.name];
      if (value === undefined) continue;
      if (p.in === 'path') path = path.replace(`{${p.name}}`, encodeURIComponent(String(value)));
      else if (p.in === 'query') query.set(p.name, Array.isArray(value) ? value.join(',') : String(value));
      else if (p.name === 'body' && !transport.params.some((x) => x.in === 'body' && x.name !== 'body')) rawBody = value;
      else body[p.name] = value;
    }

    const hasBody = !['GET', 'DELETE'].includes(transport.method);
    const url = `${transport.baseUrl}${path}${query.size ? `?${query}` : ''}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: transport.method,
        headers: hasBody ? { ...headers, 'content-type': 'application/json' } : headers,
        body: hasBody ? JSON.stringify(rawBody ?? body) : undefined,
        signal: AbortSignal.timeout(20_000),
      });
    } catch (err) {
      return { ok: false, actionId, code: 'network_error', message: `Could not reach the product API: ${(err as Error).message}` };
    }

    const text = await res.text();
    let data: unknown = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* keep text */
    }

    if (res.ok) return { ok: true, actionId, status: res.status, data };

    const upstream = (data as { message?: string } | null)?.message ?? (typeof data === 'string' ? data.slice(0, 200) : undefined);
    const map: Record<number, [ErrorCode, string]> = {
      400: ['validation_error', 'The product rejected the request'],
      401: ['invalid_credential', 'The connected credential was rejected. Reconnect the product'],
      403: ['invalid_credential', 'The connected credential is not allowed to do this'],
      404: ['not_found', 'The requested resource does not exist'],
      429: ['rate_limited', 'The product is rate limiting requests. Try again shortly'],
    };
    const [code, message] = map[res.status] ?? ['upstream_error', `The product returned an error (${res.status})`];
    return { ok: false, actionId, code, status: res.status, message: upstream ? `${message}: ${upstream}` : message };
  }

  /** Confirms a private action through a public read and records sanitized evidence. */
  private async verifyIndependently(
    userId: string,
    action: CatalogAction,
    check: NonNullable<ReturnType<IntegrationRegistry['get']>['privateActions'][number]['check']>,
    response: unknown,
    runId?: string,
  ) {
    const readArgs = check.buildReadArgs(response);
    if (!readArgs) return { ok: false, detail: 'The private action did not return an ID to verify.' };
    const read = await this.execute(userId, check.readActionId, readArgs, runId);
    const verdict = read.ok ? check.assert(read.data) : { ok: false, detail: `Public read failed: ${read.message}` };

    const verifiedAt = new Date().toISOString();
    const fileName = `reproduction-${verifiedAt.replace(/[:.]/g, '-')}.json`;
    const evidence = `evidence/${action.id}/${fileName}`;
    const dir = join(env().EVIDENCE_DIR, action.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, fileName),
      JSON.stringify({ runId, actionId: action.id, readActionId: check.readActionId, readArgs, verdict, verifiedAt }, null, 2),
    );

    if (verdict.ok) {
      this.catalog.updateVerification(action.id, { ...action.verification, status: 'reproduced', verifiedAt, evidence, note: verdict.detail });
    }
    log('info', 'action.verified', { runId, actionId: action.id, ok: verdict.ok });
    return verdict;
  }
}
