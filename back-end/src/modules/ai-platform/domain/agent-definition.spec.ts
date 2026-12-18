import { describe, expect, it } from 'vitest';
import { CHAT_AGENT_TEAM } from '#modules/ai-platform/application/agents/agent-team.js';
import { BUSINESS_TOOLS } from '#modules/ai-platform/application/tools/business-tools.js';
import { validateAgentTeam, type AgentDefinition } from './agent-definition.js';

const agent = (id: string, tools: AgentDefinition['tools'] = []): AgentDefinition => ({ id, name: id, role: id, instructions: id, tools });

describe('validateAgentTeam', () => {
  it('accepts the chat team', () => {
    expect(validateAgentTeam(CHAT_AGENT_TEAM, BUSINESS_TOOLS.map((t) => t.id))).toEqual([]);
  });

  it('reports unknown references and a delegation cycle', () => {
    const team = {
      entryAgentId: 'a',
      agents: [agent('a', [{ kind: 'agent', agentId: 'b' }, { kind: 'business', toolId: 'nope' }]), agent('b', [{ kind: 'agent', agentId: 'a' }, { kind: 'agent', agentId: 'ghost' }])],
    };
    const problems = validateAgentTeam(team, []);
    expect(problems).toEqual(
      expect.arrayContaining([
        'a uses unknown business tool "nope".',
        'b delegates to unknown agent "ghost".',
        expect.stringContaining('Delegation cycle: a → b → a'),
      ]),
    );
  });
});
