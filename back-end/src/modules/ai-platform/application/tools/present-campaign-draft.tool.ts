import { z } from 'zod';
import type { CampaignDraft, CopyIssue } from '#modules/ai-platform/domain/chat-artifact';
import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition';
import { reviewEmailCopy } from './review-email-copy.tool.js';

const input = z.object({
  name: z.string().min(1).describe('Internal campaign name, e.g. "Sneakers 20% off – until Dec 20".'),
  offerSummary: z.string().optional().describe('The offer in one line.'),
  subject: z.string(),
  previewText: z.string().describe('40–130 characters shown next to the subject in the inbox.'),
  body: z.string().describe('Plain text, short paragraphs separated by a blank line. No HTML, no call-to-action line.'),
  ctaText: z.string().describe('The call-to-action button text.'),
  ctaUrl: z.string().describe('The product link the button opens.'),
  targetListName: z.string().optional().describe('The contact list the user chose, if any.'),
  senderName: z.string().min(1).describe('Name of an active sender of the account, as the product listed it.'),
  senderEmail: z.email().describe('Email of that sender, exactly as the product listed it.'),
});

export type PresentedDraft = { ok: boolean; draft: CampaignDraft; issues: CopyIssue[] };

/** Checks a draft and, when it has no errors, shows it to the user as an email preview card. */
export function presentCampaignDraft(draft: z.infer<typeof input>): PresentedDraft {
  const { ok, issues } = reviewEmailCopy(draft);
  return { ok, draft, issues };
}

export const presentCampaignDraftTool: ToolDefinition<typeof input, PresentedDraft> = {
  id: 'present_campaign_draft',
  description:
    'Show a campaign draft to the user as an email preview card, after checking it against email-marketing rules. If the result has ok=false, fix the errors listed and call it again; do not repeat the draft in your text.',
  input,
  run: presentCampaignDraft,
  summarize: (r) => (r.ok ? 'Drafted the email and checked the copy' : `The draft needs fixes (${r.issues.filter((i) => i.level === 'error').length} error(s))`),
  artifact: (r) => (r.ok ? { type: 'campaign_draft', draft: r.draft, issues: r.issues } : undefined),
};
