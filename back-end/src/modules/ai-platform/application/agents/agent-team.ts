import type { AgentTeam } from '#modules/ai-platform/domain/agent-definition.js';
import { campaignStrategist } from './campaign-strategist.agent.js';
import { productOperator } from './product-operator.agent.js';

/** The chat's agents: the strategist talks to the user and supervises the operator. */
export const CHAT_AGENT_TEAM: AgentTeam = {
  entryAgentId: campaignStrategist.id,
  agents: [campaignStrategist, productOperator],
};
