import { z } from 'zod';
import type { ToolDefinition } from '#modules/ai-platform/domain/tool-definition';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

const input = z.object({
  discountPercent: z.number().min(1).max(90).describe('Discount, in percent (20 for 20% off).'),
  endsOn: z
    .string()
    .describe('When the offer ends: a weekday ("sunday", meaning the next one, today included) or a date (YYYY-MM-DD).'),
  unitPrice: z.number().positive().optional().describe('Regular price of one item, if the user gave it.'),
  stock: z.number().int().positive().optional().describe('Units available, if the user gave it.'),
  today: z.string().optional().describe('Leave empty; used by tests.'),
});

export type OfferPlan = {
  discountPercent: number;
  endsOn: string;
  endsOnLabel: string;
  daysLeft: number;
  unitPrice?: number;
  discountedPrice?: number;
  stock?: number;
  /** A short urgency line the copy can reuse. */
  urgency: string;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const label = (d: Date) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

/** Turns "20% off until Sunday" into exact dates and prices, so the copy never gets them wrong. */
export function planOffer(args: z.infer<typeof input>): OfferPlan {
  const today = new Date(`${args.today ?? iso(new Date())}T00:00:00Z`);
  const raw = args.endsOn.trim().toLowerCase();
  let end: Date;
  const weekday = WEEKDAYS.indexOf(raw as (typeof WEEKDAYS)[number]);
  if (weekday >= 0) {
    end = new Date(today);
    end.setUTCDate(today.getUTCDate() + ((weekday - today.getUTCDay() + 7) % 7));
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    end = new Date(`${raw}T00:00:00Z`);
  } else {
    throw new Error(`endsOn must be a weekday or a YYYY-MM-DD date, got "${args.endsOn}".`);
  }
  const daysLeft = Math.round((end.getTime() - today.getTime()) / 86_400_000);
  if (daysLeft < 0) throw new Error(`The offer would end on ${iso(end)}, which is in the past.`);

  const discountedPrice = args.unitPrice !== undefined ? Math.round(args.unitPrice * (100 - args.discountPercent)) / 100 : undefined;
  const when = daysLeft === 0 ? 'today only' : daysLeft === 1 ? 'until tomorrow' : `until ${label(end)}`;
  const stockPart = args.stock ? `, only ${args.stock} left` : '';
  return {
    discountPercent: args.discountPercent,
    endsOn: iso(end),
    endsOnLabel: label(end),
    daysLeft,
    ...(args.unitPrice !== undefined ? { unitPrice: args.unitPrice, discountedPrice } : {}),
    ...(args.stock ? { stock: args.stock } : {}),
    urgency: `${args.discountPercent}% off ${when}${stockPart}.`,
  };
}

export const planOfferTool: ToolDefinition<typeof input, OfferPlan> = {
  id: 'plan_offer',
  description:
    'Compute the exact end date, days left and discounted price of a promotional offer. Call it before writing copy that mentions dates or prices.',
  input,
  run: planOffer,
  summarize: (plan) =>
    `Planned the offer: ${plan.discountPercent}% off until ${plan.endsOnLabel} (${plan.daysLeft} day(s) left)${plan.discountedPrice !== undefined ? `, ${plan.unitPrice} → ${plan.discountedPrice}` : ''}`,
};
