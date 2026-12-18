import type { ChatMessage } from '#modules/ai-platform/domain/conversation.entity';

/**
 * The conversation as the agents read it. Cards are drawn from tool calls, not from the message
 * text, so the content of each card is appended to its message: the strategist must see the exact
 * draft the user approved, and the campaign it saved, when the user answers in a later turn.
 */
export function toAgentHistory(messages: ChatMessage[]): { role: 'user' | 'assistant'; content: string }[] {
  return messages.map((m) => {
    const cards = (m.toolCalls ?? []).flatMap((call) => {
      const a = call.artifact;
      if (a?.type === 'campaign_draft') {
        const d = a.draft;
        return [
          [
            '[Campaign draft shown to the user]',
            `Name: ${d.name}`,
            `From: ${d.senderName} <${d.senderEmail}>`,
            ...(d.targetListName ? [`Target list: ${d.targetListName}`] : []),
            `Subject: ${d.subject}`,
            `Preview text: ${d.previewText}`,
            `Body:\n${d.body}`,
            `Call to action: ${d.ctaText} → ${d.ctaUrl}`,
          ].join('\n'),
        ];
      }
      if (a?.type === 'campaign_saved') return [`[Campaign saved as a draft: #${a.campaignId}${a.name ? ` "${a.name}"` : ''}]`];
      return [];
    });
    return { role: m.role, content: cards.length ? `${m.content}\n\n${cards.join('\n\n')}` : m.content };
  });
}
