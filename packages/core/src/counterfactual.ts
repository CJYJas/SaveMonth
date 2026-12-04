import { buildSchedule } from "./engine";
import { type MonthStatus, resolveMonthSetup, type Schedule } from "./schedule";
import type { Plan, Purchase, Setup, YearMonth } from "./schemas";
import {
  type WishlistScheduledItem,
  wishlistScheduledToPlans,
} from "./wishlist";

export interface MonthRoom {
  month: YearMonth;
  status: MonthStatus;
  netSen: number;
  bufferSen: number;
  roomSen: number;
  gapToGreenSen: number;
  gapToSafeSen: number;
}

/**
 * Derive per-month headroom (`roomSen`) and green/safe gaps directly from a `buildSchedule` result.
 * Pure integer-sen arithmetic.
 */
export function roomFromSchedule(
  schedule: Schedule,
  bufferOrSetup: number | Setup,
): MonthRoom[] {
  return schedule.months.map((m) => {
    const bufferSen =
      typeof bufferOrSetup === "number"
        ? bufferOrSetup
        : resolveMonthSetup(bufferOrSetup, m.month).bufferSen;
    return {
      month: m.month,
      status: m.status,
      netSen: m.netSen,
      bufferSen,
      roomSen: Math.max(0, m.netSen - bufferSen),
      gapToGreenSen: Math.max(0, bufferSen - m.netSen),
      gapToSafeSen: Math.max(0, -m.netSen),
    };
  });
}

/**
 * Compute per-window-month `roomSen`, `gapToGreenSen`, and `gapToSafeSen` using `buildSchedule`.
 */
export function roomByMonth(
  setup: Setup,
  plans: readonly Plan[],
  purchase?: Purchase,
): MonthRoom[] {
  const schedule = purchase
    ? buildSchedule(setup, plans, purchase)
    : buildSchedule(setup, plans);
  return roomFromSchedule(schedule, setup);
}

/**
 * Largest cash purchase in `month` (without any active what-if purchase) that keeps `month` green.
 * Cash-only by design: instalment division remainder makes multi-month maximums non-monotonic.
 */
export function largestCashPurchase(
  setup: Setup,
  plans: readonly Plan[],
  month: YearMonth,
): number {
  const rooms = roomByMonth(setup, plans);
  const entry = rooms.find((r) => r.month === month);
  return entry ? entry.roomSen : 0;
}

/**
 * Compute per-month counterfactual headroom (`roomSen`, `gapToGreenSen`, `gapToSafeSen`)
 * for a schedule that includes placed wishlist items (plus an optional candidate purchase).
 */
export function wishlistRoomByMonth(
  setup: Setup,
  plans: readonly Plan[],
  scheduled: readonly WishlistScheduledItem[],
  candidatePurchase?: Purchase,
): MonthRoom[] {
  return roomByMonth(
    setup,
    [...plans, ...wishlistScheduledToPlans(scheduled)],
    candidatePurchase,
  );
}
