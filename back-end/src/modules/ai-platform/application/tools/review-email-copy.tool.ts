import { z } from 'zod';
import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition.js';

const input = z.object({
  subject: z.string(),
  previewText: z.string().optional(),
  body: z.string().describe('The email body, as plain text or HTML.'),
  ctaText: z.string().describe('The call-to-action button text.'),
  ctaUrl: z.string().optional().describe('Where the call to action leads (the product link).'),
});

export type CopyIssue = { level: 'error' | 'warning'; field: string; message: string };
export type CopyReview = { ok: boolean; issues: CopyIssue[] };

const SPAM_PHRASES = ['100% free', 'act now', 'guaranteed', 'risk-free', 'click here', 'winner', 'no cost'];

/** Checks a campaign draft against common email-marketing rules before it is shown or saved. */
export function reviewEmailCopy(copy: z.infer<typeof input>): CopyReview {
  const issues: CopyIssue[] = [];
  const add = (level: CopyIssue['level'], field: string, message: string) => issues.push({ level, field, message });
  const subject = copy.subject.trim();
  const text = copy.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  if (!subject) add('error', 'subject', 'The subject is empty.');
  else if (subject.length > 60) add('warning', 'subject', `The subject has ${subject.length} characters; keep it under 60 so it is not cut on phones.`);
  const letters = subject.replace(/[^a-z]/gi, '');
  if (letters.length >= 8 && letters.replace(/[^A-Z]/g, '').length / letters.length > 0.5) add('warning', 'subject', 'Most of the subject is in capitals, which reads as shouting and trips spam filters.');
  if (/!{2,}/.test(subject)) add('warning', 'subject', 'Avoid repeated exclamation marks.');

  const preview = copy.previewText?.trim();
  if (!preview) add('warning', 'previewText', 'Add a preview text (40–130 characters); inboxes show it next to the subject.');
  else if (preview.length > 130) add('warning', 'previewText', 'The preview text is longer than 130 characters.');

  if (text.length < 40) add('error', 'body', 'The body is too short to explain the offer.');
  const cta = copy.ctaText.trim();
  if (!cta) add('error', 'ctaText', 'The call to action is empty.');
  else if (cta.length > 30) add('warning', 'ctaText', 'Keep the call to action short (under 30 characters).');

  if (!copy.ctaUrl?.trim()) add('error', 'ctaUrl', 'There is no product link for the call to action. Ask the user for it.');
  else if (!/^https:\/\/\S+$/.test(copy.ctaUrl.trim())) add('error', 'ctaUrl', 'The product link must be a full https:// URL.');

  const all = `${subject} ${text}`.toLowerCase();
  for (const phrase of SPAM_PHRASES) if (all.includes(phrase)) add('warning', 'body', `"${phrase}" is a common spam-filter trigger.`);

  return { ok: !issues.some((i) => i.level === 'error'), issues };
}

export const reviewEmailCopyTool: ToolDefinition<typeof input, CopyReview> = {
  id: 'review_email_copy',
  description:
    'Check an email campaign draft (subject, preview text, body, call to action, link) against email-marketing rules. Call it on every draft before showing it to the user.',
  input,
  run: reviewEmailCopy,
  summarize: (r) =>
    r.issues.length === 0 ? 'Copy passed every check' : `${r.issues.filter((i) => i.level === 'error').length} error(s), ${r.issues.filter((i) => i.level === 'warning').length} warning(s)`,
};
