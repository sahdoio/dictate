import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { Client } from 'langsmith';
import { createSecretAnonymizer } from 'langsmith/anonymizer';
import { env } from '#config/env';
import { CHAT_AGENT_TEAM } from '#modules/ai-platform/application/agents/agent-team';
import { BUSINESS_TOOLS } from '#modules/ai-platform/application/tools/business-tools';

/**
 * The LangSmith client of the evals. Everything it uploads (inputs, outputs, metadata, and the
 * LangChain traces nested under each test, which inherit this client) is scrubbed first: the
 * SDK's secret rules plus Dictate's own. Eval data is synthetic; this is the second line.
 */
export const scrub = createSecretAnonymizer({
  extraRules: [
    { pattern: /xkeysib-[A-Za-z0-9-]+/g, replace: '[BREVO_KEY]' },
    { pattern: /\b(cookie|set-cookie)\s*[:=]\s*[^\n"]+/gi, replace: '$1: [COOKIE]' },
    // Synthetic addresses (example.com, *.test) are part of the scenarios; any other is masked.
    { pattern: /[\w.+-]+@(?!example\.com\b)(?![\w-]+\.test\b)[\w-]+(?:\.[\w-]+)+/g, replace: '[EMAIL]' },
  ],
});

export const evalClient = new Client({ anonymizer: scrub });

/** A short hash of everything that shapes the agents' behavior, to tell prompt versions apart. */
export function promptVersion(): string {
  const shape = JSON.stringify({
    agents: CHAT_AGENT_TEAM.agents.map((a) => ({ id: a.id, role: a.role, instructions: a.instructions, tools: a.tools })),
    tools: BUSINESS_TOOLS.map((t) => ({ id: t.id, description: t.description })),
  });
  return createHash('sha256').update(shape).digest('hex').slice(0, 12);
}

function gitCommit(): string | undefined {
  if (process.env.GIT_COMMIT) return process.env.GIT_COMMIT;
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return undefined;
  }
}

/** Experiment metadata: what produced the results, so experiments can be compared. */
export function experimentMetadata(extra: Record<string, unknown>): Record<string, unknown> {
  const e = env();
  return {
    provider: e.LLM_PROVIDER,
    model: e.LLM_MODEL,
    promptVersion: promptVersion(),
    agentTeam: CHAT_AGENT_TEAM.agents.map((a) => a.id).join('+'),
    gitCommit: gitCommit() ?? 'unknown',
    ...extra,
  };
}
