export const SLICE_ZERO_READY = true;

export {
  ConstraintSchema,
  MonthOverrideSchema,
  PlanSchema,
  PurchaseSchema,
  ScheduleInputSchema,
  SetupSchema,
  YearMonthSchema,
  type Constraint,
  type MonthOverride,
  type Plan,
  type Purchase,
  type ScheduleInput,
  type Setup,
  type YearMonth,
} from "./schemas";

export {
  normaliseDateToMonth,
  normaliseInstalment,
  normaliseMoney,
  type DateAssumption,
  type InstalmentValue,
  type NormaliseResult,
} from "./normaliser";

export {
  buildWindowMonths,
  fromMonthIndex,
  resolveMonthSetup,
  toMonthIndex,
  type MonthStatus,
  type ResolvedMonthSetup,
  type Schedule,
  type ScheduleMonth,
} from "./schedule";

export {
  buildSchedule,
  prepayPlan,
  splitInstalments,
  type PrepayResult,
} from "./engine";

export {
  solvePurchase,
  type InstalmentTerm,
  type InterestByTermSen,
  type PurchaseTarget,
  type SolveResult,
  type SolverOption,
} from "./solver";

export {
  solveBehindProposals,
  type BehindProposal,
  type BehindSolveResult,
} from "./modeB";

export {
  mulberry32,
  runMonteCarlo,
  type MonteCarloMonth,
  type MonteCarloOptions,
  type MonteCarloResult,
} from "./montecarlo";

export { debtFreeInfo, type DebtFreeInfo } from "./insights";

export {
  buildBriefing,
  type BriefingPeakStack,
  type BriefingStatus,
  type BriefingTightestMonth,
  type ProactiveBriefing,
} from "./briefing";

export {
  largestCashPurchase,
  roomByMonth,
  roomFromSchedule,
  wishlistRoomByMonth,
  type MonthRoom,
} from "./counterfactual";

export {
  optimiseWishlist,
  verifyWishlistSchedule,
  wishlistScheduledToPlans,
  type OptimiseWishlistHooks,
  type WishlistErrorCode,
  type WishlistErrorResult,
  type WishlistItem,
  type WishlistOptions,
  type WishlistPlanResult,
  type WishlistResult,
  type WishlistScheduledItem,
  type WishlistSkippedItem,
} from "./wishlist";
