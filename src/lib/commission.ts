// What Ayadati charges a clinic for a booking, in piastres, decided once per booking.
// Two shapes are supported so the rate can change without touching the ledger:
// a flat fee per booking on marginal monthly tiers (the arrangement he agreed to on
// 28 November 2026), or a percentage of the consultation price.
export type CommissionConfig =
  | { model: 'flat_tiers'; tiers: { upTo: number | null; feePiastres: number }[] }
  | { model: 'percent'; percent: number };

// Settled 15 December 2026: a flat 10 EGP per examination, no tiers. The tiered shape stays
// available in the config so a future rate can be tried without touching stored bookings.
export const COMMISSION_CONFIG: CommissionConfig = {
  model: 'flat_tiers',
  tiers: [{ upTo: null, feePiastres: 1000 }],
};

/** Stored on every booking, so a rate change never rewrites what an old booking owed. */
export const COMMISSION_CONFIG_VERSION = 'flat_10_egp_v2';

/** The fee for one booking. `monthlyIndex` is the booking's position in its clinic's month, 1-based. */
export function commissionPiastres(
  config: CommissionConfig,
  monthlyIndex: number,
  pricePiastres: number,
): number {
  if (config.model === 'percent') {
    const percent = Math.max(0, Math.min(100, config.percent));
    return Math.round((Math.max(0, pricePiastres) * percent) / 100);
  }
  for (const tier of config.tiers) {
    if (tier.upTo === null || monthlyIndex <= tier.upTo) return Math.max(0, Math.round(tier.feePiastres));
  }
  return 0;
}

/** Every amount this config can produce, for the rules and for tests to check against. */
export function commissionAmounts(config: CommissionConfig, pricePiastres: number): number[] {
  if (config.model === 'percent') return [commissionPiastres(config, 1, pricePiastres)];
  return config.tiers.map((t) => Math.max(0, Math.round(t.feePiastres)));
}

/** Money out, always as a whole number of piastres with two decimals. */
export const piastresToText = (piastres: number) =>
  `${Math.trunc(piastres / 100)}.${String(Math.abs(piastres % 100)).padStart(2, '0')}`;

// ---- does this booking owe the examination fee? ----
// The fee is due by default once the appointment time has passed; the clinic avoids it only by
// recording a no-show with a reason. A no-show claimed against a patient who said they arrived
// is a dispute: the fee stands until the admin decides.
export type FeeState = 'upcoming' | 'due' | 'waived' | 'disputed';

export type VisitEvent = { type: 'arrived' | 'examined' | 'no_show' | 'dispute' | 'paid'; at: number };

export function feeStateFor(
  booking: { slotAt?: number | null; status?: string | null },
  events: VisitEvent[],
  now: number,
): FeeState {
  const has = (type: VisitEvent['type']) => events.some((e) => e.type === type);
  if (booking.status === 'cancelled') return 'waived';
  if (has('dispute')) return 'disputed';
  // A no-show claimed against a patient who said they arrived is a dispute: the fee stands until
  // the admin decides, and the clinic cannot clear it by marking everyone absent.
  if (has('no_show') && has('arrived')) return 'disputed';
  if (has('examined') || has('arrived') || has('paid')) return 'due';
  if (has('no_show')) return 'waived';
  return booking.slotAt && booking.slotAt <= now ? 'due' : 'upcoming';
}

/** Cash the clinic says it took, from the events. */
export const cashCollected = (events: (VisitEvent & { amountPiastres?: number })[]) =>
  events.filter((e) => e.type === 'paid').reduce((sum, e) => sum + Math.max(0, Math.round(e.amountPiastres || 0)), 0);
