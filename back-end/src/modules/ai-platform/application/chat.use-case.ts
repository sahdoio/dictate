import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { env } from '#config/env';
import { LlmNotConfiguredError } from '#shared/domain/errors';
import { newId } from '#shared/domain/ids';
import { trace } from '@opentelemetry/api';
import { log } from '#shared/infra/logging/logger';
import { withSpan } from '#shared/infra/telemetry/spans';
import { AuditTrail } from '#modules/audit/application/audit-trail';
import { ExecuteActionUseCase } from '#modules/integrations/application/execute-action.use-case';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository';
import { IntegrationRegistry } from '#modules/integrations/domain/integration-registry';
import { ConversationRepository } from '#modules/ai-platform/domain/conversation.repository';
import { type ChatMessage, type ToolCallRecord } from '#modules/ai-platform/domain/conversation.entity';
import { toAgentHistory } from './agent-history.js';
import { CHAT_AGENT_TEAM } from './agents/agent-team.js';
import { ProgressQueue, type ChatProgress, type ChatStreamEvent } from './chat-progress.js';
import { AgentRunner } from './ports/agent-runner.port.js';
import { BUSINESS_TOOLS } from './tools/business-tools.js';

@Injectable()
export class ChatUseCase {
  constructor(
    private readonly conversations: ConversationRepository,
    private readonly catalog: CatalogRepository,
    private readonly connections: ConnectionRepository,
    private readonly integrations: IntegrationRegistry,
    private readonly executeAction: ExecuteActionUseCase,
    private readonly agent: AgentRunner,
    private readonly audit: AuditTrail,
  ) {}

  async create(userId: string) {
    const { id } = await this.conversations.create(userId);
    return { id };
  }

  /** The sidebar history: recent conversations, titled by their first message. */
  async list(userId: string) {
    const conversations = await this.conversations.listByUser(userId, 50);
    return conversations.map((c) => ({ ...c, title: c.title.length > 80 ? `${c.title.slice(0, 79)}…` : c.title }));
  }

  async get(userId: string, id: string) {
    const { id: convId, messages } = await this.load(userId, id);
    return { id: convId, messages };
  }

  /** Attaches a confirmation card when the product's save-campaign action succeeded. */
  private withSavedCampaignCard(integrationId: string, call: ToolCallRecord): ToolCallRecord {
    const saved = this.integrations.get(integrationId).savedCampaign;
    if (!saved || call.actionId !== saved.actionId || call.status !== 'success' || !call.resultId) return call;
    const input = call.input as { name?: unknown; subject?: unknown };
    return {
      ...call,
      artifact: {
        type: 'campaign_saved',
        campaignId: call.resultId,
        ...(typeof input.name === 'string' ? { name: input.name } : {}),
        ...(typeof input.subject === 'string' ? { subject: input.subject } : {}),
        openUrl: saved.openUrl,
      },
    };
  }

  private async load(userId: string, id: string) {
    const conversation = await this.conversations.findById(userId, id);
    if (!conversation) throw new NotFoundException('Conversation not found.');
    return conversation;
  }

  /** Stores the turn's messages, then records one audit event per message and one for the turn. */
  private async persistTurn(
    userId: string,
    conversationId: string,
    runId: string,
    messages: [ChatMessage, ChatMessage],
    turn: { status: 'success' | 'error' | 'blocked'; durationMs: number; payload: Record<string, unknown>; error?: string },
  ): Promise<ChatMessage> {
    const [user, assistant] = await this.conversations.append(conversationId, messages);
    for (const message of [user, assistant]) {
      await this.audit.record({
        userId,
        type: 'chat.message',
        status: 'success',
        conversationId,
        runId,
        payload: { messageId: message.id, role: message.role, chars: message.content.length },
      });
    }
    await this.audit.record({
      userId,
      type: 'chat.turn',
      status: turn.status,
      conversationId,
      runId,
      durationMs: turn.durationMs,
      payload: { userMessageId: user.id, assistantMessageId: assistant.id, ...turn.payload },
      error: turn.error,
    });
    return assistant;
  }

  /**
   * The same turn as send(), streamed: agent activity and finished steps as they happen, then the
   * stored assistant message. Validation errors are thrown before the first event.
   */
  async *stream(userId: string, conversationId: string, text: string): AsyncGenerator<ChatStreamEvent> {
    const queue = new ProgressQueue<ChatProgress>();
    const turn = this.send(userId, conversationId, text, (event) => queue.push(event)).finally(() => queue.close());
    turn.catch(() => undefined); // awaited below; avoids an unhandled rejection while events are read
    for await (const event of queue) yield event;
    const { message } = await turn;
    yield { type: 'message', message };
  }

  async send(userId: string, conversationId: string, text: string, onProgress?: (event: ChatProgress) => void): Promise<{ message: ChatMessage }> {
    const e = env();
    const content = text?.trim();
    if (!content) throw new BadRequestException('Type a message.');
    if (content.length > e.AGENT_MAX_MESSAGE_LENGTH) throw new BadRequestException(`Messages are limited to ${e.AGENT_MAX_MESSAGE_LENGTH} characters.`);

    const conv = await this.load(userId, conversationId);
    const startedAt = Date.now();
    const userMessage: ChatMessage = { role: 'user', content, createdAt: new Date().toISOString() };
    const runId = newId('turn');
    const toolCalls: ToolCallRecord[] = [];

    const connection = this.connections.find(userId);
    const integrationId = connection?.integrationId ?? 'brevo';
    const catalog = this.catalog.get(integrationId);
    const enabledActions = connection ? catalog.actions.filter((a) => a.enabled) : [];

    // Without tools the model can only talk, and it tends to promise actions it cannot take.
    // Answer these cases directly instead of calling the LLM.
    const blocked = !connection
      ? 'No product is connected yet, so I cannot run any action. Open **Connect** and add your Brevo API key, then come back here.'
      : enabledActions.length === 0
        ? 'The action catalog is empty, so I cannot run any action yet. Open **Discovery**, run it, and then ask me again.'
        : null;
    if (blocked) {
      trace.getActiveSpan()?.addEvent('chat.turn_blocked', { reason: connection ? 'empty_catalog' : 'not_connected' });
      log('warn', 'chat.turn_blocked', { runId, conversationId, reason: connection ? 'empty_catalog' : 'not_connected' });
      const assistant: ChatMessage = { role: 'assistant', content: blocked, toolCalls: [], createdAt: new Date().toISOString() };
      const reason = connection ? 'empty_catalog' : 'not_connected';
      const stored = await this.persistTurn(userId, conversationId, runId, [userMessage, assistant], {
        status: 'blocked',
        durationMs: Date.now() - startedAt,
        payload: { reason },
      });
      return { message: stored };
    }

    let reply: string;
    let failure: string | undefined;
    try {
      log('info', 'chat.turn_started', { runId, conversationId });
      reply = await withSpan('chat.turn', { 'dictate.conversation_id': conversationId, 'dictate.run_id': runId, 'dictate.tools_offered': enabledActions.length }, async (span) => {
        const text = await this.agent.run({
          team: CHAT_AGENT_TEAM,
          businessTools: BUSINESS_TOOLS,
          vars: { product: capitalize(catalog.product), today: new Date().toISOString().slice(0, 10) },
          history: toAgentHistory([...conv.messages, userMessage].slice(-e.AGENT_MAX_HISTORY)),
          actions: enabledActions,
          execute: (actionId, args) => this.executeAction.execute(userId, actionId, args, { runId, conversationId }),
          onToolCall: (record) => {
            const call = this.withSavedCampaignCard(integrationId, record);
            toolCalls.push(call);
            onProgress?.({ type: 'step', call });
          },
          onAgent: (activity) => onProgress?.({ type: 'agent', ...activity }),
          limits: { maxToolCalls: e.AGENT_MAX_TOOL_CALLS, timeoutMs: e.AGENT_TIMEOUT_MS },
        });
        span.setAttributes({ 'dictate.tool_calls': toolCalls.length, 'dictate.tool_calls.failed': toolCalls.filter((t) => t.status === 'error').length });
        return text;
      });
      log('info', 'chat.turn_finished', { runId, toolCalls: toolCalls.length, failed: toolCalls.filter((t) => t.status === 'error').length });
    } catch (err) {
      if (err instanceof LlmNotConfiguredError) throw new ServiceUnavailableException(err.message);
      log('error', 'chat.turn_failed', { runId, error: (err as Error).message });
      const done = toolCalls.filter((t) => t.status === 'success').map((t) => `- ${t.summary}`);
      const reason = (err as Error).name === 'TimeoutError' ? 'time limit reached' : (err as Error).message;
      failure = reason;
      reply = `Something went wrong while working on this (${reason}).${done.length ? `\n\nSteps completed before the failure:\n${done.join('\n')}` : ''}`;
    }

    const assistant: ChatMessage = { role: 'assistant', content: reply, toolCalls, createdAt: new Date().toISOString() };
    const stored = await this.persistTurn(userId, conversationId, runId, [userMessage, assistant], {
      status: failure ? 'error' : 'success',
      durationMs: Date.now() - startedAt,
      payload: {
        toolsOffered: enabledActions.length,
        toolCalls: toolCalls.map((t) => ({ actionId: t.actionId, status: t.status })),
      },
      error: failure,
    });
    return { message: stored };
  }
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
