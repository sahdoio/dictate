/** A campaign the strategist drafted, before it is saved anywhere. */
export type CampaignDraft = {
  name: string;
  offerSummary?: string;
  subject: string;
  previewText: string;
  /** Plain text; blank lines separate paragraphs. */
  body: string;
  ctaText: string;
  ctaUrl: string;
  targetListName?: string;
  /** An active sender of the account, as the product lists it. */
  senderName: string;
  senderEmail: string;
};

export type CopyIssue = { level: 'error' | 'warning'; field: string; message: string };

/**
 * Structured content attached to a tool call so the chat can draw it as a card instead of text:
 * a campaign draft ready for review, or a campaign saved as a draft in the product.
 */
export type ChatArtifact =
  | { type: 'campaign_draft'; draft: CampaignDraft; issues: CopyIssue[] }
  | { type: 'campaign_saved'; campaignId: string; name?: string; subject?: string; openUrl?: string };
