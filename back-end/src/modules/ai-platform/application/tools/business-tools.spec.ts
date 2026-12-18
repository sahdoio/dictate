import { describe, expect, it } from 'vitest';
import { planOffer } from './plan-offer.tool.js';
import { reviewEmailCopy } from './review-email-copy.tool.js';

describe('planOffer', () => {
  // 2026-12-18 is a Friday.
  it('resolves "sunday" to the next Sunday and computes the price', () => {
    const plan = planOffer({ discountPercent: 20, endsOn: 'Sunday', unitPrice: 120, stock: 40, today: '2026-12-18' });
    expect(plan).toMatchObject({ endsOn: '2026-12-20', daysLeft: 2, discountedPrice: 96, stock: 40 });
    expect(plan.urgency).toBe('20% off until Sunday, December 20, only 40 left.');
  });

  it('treats today\'s weekday as today', () => {
    expect(planOffer({ discountPercent: 10, endsOn: 'friday', today: '2026-12-18' })).toMatchObject({ daysLeft: 0, urgency: '10% off today only.' });
  });

  it('rejects a past date and an unreadable one', () => {
    expect(() => planOffer({ discountPercent: 10, endsOn: '2026-12-01', today: '2026-12-18' })).toThrow(/past/);
    expect(() => planOffer({ discountPercent: 10, endsOn: 'soon', today: '2026-12-18' })).toThrow(/weekday/);
  });
});

describe('reviewEmailCopy', () => {
  const good = {
    subject: '20% off our sneakers until Sunday',
    previewText: 'Only 40 pairs left at this price. The offer ends Sunday night.',
    body: 'We have 40 pairs of our best sneakers at 20% off until Sunday. Grab yours before they are gone.',
    ctaText: 'Shop the sneakers',
    ctaUrl: 'https://shop.example.com/sneakers',
  };

  it('passes a clean draft', () => {
    expect(reviewEmailCopy(good)).toEqual({ ok: true, issues: [] });
  });

  it('fails without a product link and warns on a shouting subject', () => {
    const review = reviewEmailCopy({ ...good, subject: 'HUGE SNEAKER SALE!!!', ctaUrl: undefined });
    expect(review.ok).toBe(false);
    expect(review.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['ctaUrl', 'subject']));
  });
});

describe('presentCampaignDraft', () => {
  it('turns a clean draft into a card and a broken one into errors only', async () => {
    const { presentCampaignDraftTool } = await import('./present-campaign-draft.tool.js');
    const draft = {
      name: 'Sneakers 20% off',
      subject: '20% off our sneakers until Sunday',
      previewText: 'Only 40 pairs left at this price. The offer ends Sunday night.',
      body: 'We have 40 pairs of our best sneakers at 20% off until Sunday.\n\nGrab yours before they are gone.',
      ctaText: 'Shop the sneakers',
      ctaUrl: 'https://shop.example.com/sneakers',
      senderName: 'Sneaker Shop',
      senderEmail: 'hello@shop.example.com',
    };
    expect(presentCampaignDraftTool.input.safeParse({ ...draft, senderEmail: 'not an email' }).success).toBe(false);
    const ok = await presentCampaignDraftTool.run(draft);
    expect(presentCampaignDraftTool.artifact?.(ok)).toMatchObject({ type: 'campaign_draft', draft: { subject: draft.subject } });

    const broken = await presentCampaignDraftTool.run({ ...draft, ctaUrl: 'shop.example.com' });
    expect(broken.ok).toBe(false);
    expect(presentCampaignDraftTool.artifact?.(broken)).toBeUndefined();
  });
});
