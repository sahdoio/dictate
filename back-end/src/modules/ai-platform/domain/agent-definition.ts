/**
 * What an agent may call. Agents are assembled from these sources, never wired by hand:
 * - catalog: every enabled action of the connected product's catalog, one tool each;
 * - business: a tool from the business tool set, by id;
 * - agent: another agent, delegated to as a single tool (the supervisor pattern).
 */
export type ToolSource = { kind: 'catalog' } | { kind: 'business'; toolId: string } | { kind: 'agent'; agentId: string };

/**
 * A business-oriented agent, declared as data. The runtime (LangChain today) builds it from this
 * definition, so adding an agent means adding a definition, not a class.
 */
export type AgentDefinition = {
  id: string;
  /** Shown in traces and in the chat step list. */
  name: string;
  /** One sentence. A supervisor reads it to decide when to delegate to this agent. */
  role: string;
  /** System prompt. {product} and {today} are filled in at run time. */
  instructions: string;
  tools: ToolSource[];
};

/** The agents of one chat turn: the entry agent talks to the user, the others are reached through it. */
export type AgentTeam = { entryAgentId: string; agents: AgentDefinition[] };

/**
 * Checks that a team can be built: unique agent ids, an existing entry agent, references to known
 * agents and business tools only, and no delegation cycle. Returns the problems found.
 */
export function validateAgentTeam(team: AgentTeam, businessToolIds: string[]): string[] {
  const problems: string[] = [];
  const byId = new Map<string, AgentDefinition>();
  for (const agent of team.agents) {
    if (byId.has(agent.id)) problems.push(`Duplicate agent id "${agent.id}".`);
    byId.set(agent.id, agent);
  }
  if (!byId.has(team.entryAgentId)) problems.push(`Entry agent "${team.entryAgentId}" is not in the team.`);
  for (const agent of team.agents) {
    for (const source of agent.tools) {
      if (source.kind === 'agent' && !byId.has(source.agentId)) problems.push(`${agent.id} delegates to unknown agent "${source.agentId}".`);
      if (source.kind === 'business' && !businessToolIds.includes(source.toolId)) problems.push(`${agent.id} uses unknown business tool "${source.toolId}".`);
    }
  }
  const visit = (id: string, path: string[]) => {
    if (path.includes(id)) {
      problems.push(`Delegation cycle: ${[...path, id].join(' → ')}.`);
      return;
    }
    for (const source of byId.get(id)?.tools ?? []) if (source.kind === 'agent') visit(source.agentId, [...path, id]);
  };
  if (byId.has(team.entryAgentId)) visit(team.entryAgentId, []);
  return problems;
}
