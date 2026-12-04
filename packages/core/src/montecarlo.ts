import { buildSchedule } from "./engine";
import { resolveMonthSetup } from "./schedule";
import type { Plan, Purchase, Setup, YearMonth } from "./schemas";

export interface MonteCarloOptions {
  expenseSdPct?: number;
  incomeSdPct?: number;
  seed?: number;
  trials?: number;
}

export interface MonteCarloMonth {
  month: YearMonth;
  pGreen: number;
}

export interface MonteCarloResult {
  seed: number;
  trials: number;
  expenseSdPct: number;
  incomeSdPct: number;
  months: MonteCarloMonth[];
}

const DEFAULT_TRIALS = 5000;
const DEFAULT_EXPENSE_SD_PCT = 0.1;
const DEFAULT_INCOME_SD_PCT = 0;
const DEFAULT_SEED = 202612;

/** Deterministic seeded PRNG returning values in [0, 1). */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Pure seeded Monte Carlo simulation per ENGINE_SPEC:
 * expenses ~ Normal(fixed + plans [+ purchase], sd = expenseSdPct * fixed),
 * income ~ Normal(income, sd = incomeSdPct * income).
 * P(green) = fraction of trials with netSen >= setup.bufferSen.
 */
export function runMonteCarlo(
  setup: Setup,
  plans: readonly Plan[],
  purchase?: Purchase,
  options: MonteCarloOptions = {},
): MonteCarloResult {
  const trials = options.trials ?? DEFAULT_TRIALS;
  const expenseSdPct = options.expenseSdPct ?? DEFAULT_EXPENSE_SD_PCT;
  const incomeSdPct = options.incomeSdPct ?? DEFAULT_INCOME_SD_PCT;
  const seed = options.seed ?? DEFAULT_SEED;

  if (!Number.isInteger(trials) || trials < 1) {
    throw new Error("trials must be a positive integer");
  }
  if (expenseSdPct < 0 || incomeSdPct < 0) {
    throw new Error("Standard deviation percentages must be non-negative");
  }

  const schedule = buildSchedule(setup, plans, purchase);
  const rng = mulberry32(seed);

  const months: MonteCarloMonth[] = schedule.months.map((m) => {
    const resolved = resolveMonthSetup(setup, m.month);
    const expenseSd = expenseSdPct * resolved.fixedCostsSen;
    const incomeSd = incomeSdPct * resolved.incomeSen;
    if (expenseSd === 0 && incomeSd === 0) {
      return {
        month: m.month,
        pGreen: m.netSen >= resolved.bufferSen ? 1 : 0,
      };
    }

    let greenCount = 0;
    for (let t = 0; t < trials; t += 1) {
      const expDelta =
        expenseSd === 0 ? 0 : Math.round(sampleStandardNormal(rng) * expenseSd);
      const incDelta =
        incomeSd === 0 ? 0 : Math.round(sampleStandardNormal(rng) * incomeSd);
      const trialNetSen = m.incomeSen + incDelta - (m.outflowSen + expDelta);
      if (trialNetSen >= resolved.bufferSen) {
        greenCount += 1;
      }
    }

    return {
      month: m.month,
      pGreen: greenCount / trials,
    };
  });

  return {
    seed,
    trials,
    expenseSdPct,
    incomeSdPct,
    months,
  };
}
