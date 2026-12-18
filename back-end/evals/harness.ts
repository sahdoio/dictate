import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AuditTrail } from '#modules/audit/application/audit-trail';
import { AuditLogRepository } from '#modules/audit/domain/audit-log.repository';
import { ChatUseCase } from '#modules/ai-platform/application/chat.use-case';
import type { ChatMessage, Conversation, ConversationSummary } from '#modules/ai-platform/domain/conversation.entity';
import { ConversationRepository } from '#modules/ai-platform/domain/conversation.repository';
import { LangChainAgentRunner } from '#modules/ai-platform/infra/langchain/langchain-agent-runner';
import { ExecuteActionUseCase } from '#modules/integrations/application/execute-action.use-case';
import { EvidenceStore } from '#modules/integrations/application/ports/evidence-store.port';
import type { CatalogAction } from '#modules/integrations/domain/catalog-action.entity';
import type { Catalog } from '#modules/integrations/domain/catalog.entity';
import { CatalogRepository } from '#modules/integrations/domain/catalog.repository';
import type { Connection, ConnectionCredentials } from '#modules/integrations/domain/connection.entity';
import { ConnectionRepository } from '#modules/integrations/domain/connection.repository';
import { StaticIntegrationRegistry } from '#modules/integrations/infra/integration-registry';
import { ACCOUNT, DEFAULT_ROUTES } from './brevo-fixture.js';
import type { EvalCase, Turn } from './eval-case.js';
import { ProductDouble } from './product-double.js';

const USER = 'eval-user';

/** The catalog the reviewers get: the exported one, so a run does not depend on local state. */
const CATALOG = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../catalog/brevo.catalog.json'), 'utf8')) as Catalog;

class FixedCatalog extends CatalogRepository {
  get(): Catalog {
    return CATALOG;
  }
  publish(catalog: Catalog): Catalog {
    return catalog;
  }
  find(actionId: string): CatalogAction | undefined {
    return CATALOG.actions.find((a) => a.id === actionId);
  }
  updateVerification(): void {}
}

class ConnectedAccount extends ConnectionRepository {
  find(): Connection {
    return { userId: USER, integrationId: 'brevo', account: ACCOUNT, connectedAt: new Date(0).toISOString(), hasPrivateCredential: true };
  }
  save(): void {}
  setPrivateCredential(): void {}
  clearPrivateCredential(): void {}
  delete(): void {}
  credentials(): ConnectionCredentials {
    return { apiKey: 'eval-api-key', privateCredential: 'eval-dashboard-login' };
  }
}

class MemoryConversations extends ConversationRepository {
  private readonly conversations = new Map<string, Conversation>();
  private seq = 0;

  create(userId: string): Promise<Conversation> {
    const conversation = { id: `conv_eval_${++this.seq}`, userId, createdAt: new Date().toISOString(), messages: [] };
    this.conversations.set(conversation.id, conversation);
    return Promise.resolve(conversation);
  }
  findById(userId: string, id: string): Promise<Conversation | null> {
    const c = this.conversations.get(id);
    return Promise.resolve(c && c.userId === userId ? { ...c, messages: [...c.messages] } : null);
  }
  listByUser(): Promise<ConversationSummary[]> {
    return Promise.resolve([]);
  }
  append(conversationId: string, messages: ChatMessage[]): Promise<ChatMessage[]> {
    const stored = messages.map((m) => ({ ...m, id: `msg_eval_${++this.seq}` }));
    this.conversations.get(conversationId)!.messages.push(...stored);
    return Promise.resolve(stored);
  }
}

class NoEvidence extends EvidenceStore {
  record(): string {
    return 'evals: not recorded';
  }
}

class NoAuditLog extends AuditLogRepository {
  append(): Promise<void> {
    return Promise.resolve();
  }
  list() {
    return Promise.resolve([]);
  }
}

/**
 * Runs one case: the real chat use case, agents, prompts and executor (with its argument
 * validation), against the product double. Only the product's network and storage are fake.
 */
export async function runCase(c: EvalCase): Promise<{ turns: Turn[]; ms: number }> {
  const product = new ProductDouble([...(c.routes ?? []), ...DEFAULT_ROUTES]);
  const catalog = new FixedCatalog();
  const connections = new ConnectedAccount();
  const registry = new StaticIntegrationRegistry();
  const audit = new AuditTrail(new NoAuditLog());
  const execute = new ExecuteActionUseCase(catalog, connections, registry, product, new NoEvidence(), audit);
  const chat = new ChatUseCase(new MemoryConversations(), catalog, connections, registry, execute, new LangChainAgentRunner(), audit);

  const started = Date.now();
  const { id } = await chat.create(USER);
  const turns: Turn[] = [];
  for (const user of c.turns) {
    const { message } = await chat.send(USER, id, user);
    turns.push({ user, reply: message, requests: product.take() });
  }
  return { turns, ms: Date.now() - started };
}
