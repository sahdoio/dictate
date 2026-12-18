import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition.js';
import { planOfferTool } from './plan-offer.tool.js';
import { reviewEmailCopyTool } from './review-email-copy.tool.js';

/** Every business tool an agent can name in its definition, by id. */
export const BUSINESS_TOOLS: ToolDefinition[] = [planOfferTool as ToolDefinition, reviewEmailCopyTool as ToolDefinition];
