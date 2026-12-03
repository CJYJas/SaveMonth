# ENGINE_SPEC

All amounts are integer sen. All cases below are hand-calculated and become tests (`ENGINE-xx`).

## Types (see schemas.ts for the Zod source)
- **Setup**: `incomeSen`, `fixedCostsSen`, `bufferSen`, `startMonth` (YYYY-MM)
- **Plan**: `id`, `name`, `monthlyAmountSen`, `remainingInstalments` (counts the first due month), `firstDueMonth` (YYYY-MM)
- **Purchase**: `name`, `amountSen`, `month` (YYYY-MM, must be `>= setup.startMonth`), `method`: `"cash"` | `"instalment"` (with `n >= 2`, `totalInterestSen = 0` when `"instalment"`)

## Rules
1. Window = 12 months starting at `startMonth`.
2. A plan is active in month m if `firstDueMonth <= m <= firstDueMonth + remainingInstalments − 1`.
3. Purchase outflow: `cash` → full amount in its month. `instalment` → total cost (`amount + interest`) split into n equal parts starting in its month; each part rounded down to a sen, remainder added to the last part.
4. `outflow(m) = fixedCostsSen + Σ activePlans(m) + purchaseOutflow(m)` (expose `outflowSen` on each schedule month). `net(m) = incomeSen − outflow(m)`.
5. Status: `net >= bufferSen` → green; `0 <= net < bufferSen` → amber; `net < 0` → red.
6. Pure function: `buildSchedule(setup, plans, purchase?) → Schedule`. No hidden state, no clock, no randomness. Undo = call again without the purchase. `prepayPlan(plans, planId, month, startMonth?)` returns a new `Plan[]` (or typed error if `month > lastDue` or `month < startMonth`).
7. Outflows beyond the window do not affect status but are included in `totalCostSen` (`Σ_plans monthlyAmountSen × instalments from startMonth onward + purchase total cost`, excluding fixed costs). Instalments due before `startMonth` are excluded. Expose `windowOutflowSen` (`Σ outflow(m)` over the 12 months). Moving a purchase or prepaying a plan never changes `totalCostSen`.

## Base fixture F
Setup: income 400000, fixed 250000, buffer 30000, start 2026-12.
Plan A: 60000 × 4 from 2026-12 (Dec–Mar). Plan B: 70000 × 2 from 2027-01 (Jan–Feb).

## Cases
| ID | Inputs | Expected net by month (sen) and status |
|---|---|---|
| ENGINE-01 | Setup only, no plans | 150000 every month, all green |
| ENGINE-02 | One plan 20000 × 3 from 2026-12 | Dec–Feb 130000; Mar onward 150000; all green |
| ENGINE-03 | Fixture F | 2026-12: 90000 green; 2027-01: 20000 amber; 2027-02: 20000 amber; 2027-03: 90000 green; 2027-04 to 2027-11: 150000 green; `totalCostSen` 380000 |
| ENGINE-04 | F + cash purchase 300000 in 2027-03 | 2027-03: 90000 − 300000 = −210000 red; all other months as ENGINE-03; `totalCostSen` 680000 |
| ENGINE-05 | F + instalment purchase 300000, n=6, 0% from 2027-03 (6 × 50000) | 2027-03: 40000 green; 2027-04 to 2027-08: 100000 green; 2027-09 onward 150000; `totalCostSen` 680000 |
| ENGINE-06 | F + cash purchase 300000 moved to 2027-04 | 2027-04: 150000 − 300000 = −150000 red (moving cash does not fix it); `totalCostSen` 680000 |
| ENGINE-07 | F + prepay Plan B remaining (2 × 70000 = 140000) in 2026-12 | 2026-12: 90000 − 140000 = −50000 red; Jan and Feb lose Plan B: 90000 each; `totalCostSen` 380000 |
| ENGINE-08 | Plan 30000 × 20 from 2026-12 | Active all 12 months; net 120000 each; `totalCostSen` 600000 |
| ENGINE-09 | Boundary: net exactly 30000 | green. Net exactly 0 → amber. Net −1 → red |
| ENGINE-10 | Rounding: instalment 100000, n=3 | Parts 33333, 33333, 33334 |
| ENGINE-11 | Purity: same inputs twice, and with then without purchase | Identical outputs; second call without purchase equals ENGINE-03 |
| ENGINE-12 | Plan 60000 first due 2026-11 with 3 remaining | Active Dec and Jan only (2026-11 excluded); `totalCostSen` 120000 |
| ENGINE-13 | F + mid-plan prepay Plan A in 2027-02 | Dec 90000 green, Jan 20000 amber, Feb −40000 red (120000 lump), Mar onward 150000 green; `totalCostSen` 380000 |
| ENGINE-14 | F + prepay Plan B in 2027-03 | Error (B's last due month is 2027-02) |

## Normaliser cases (`NORM-xx`)
| ID | Input | Output |
|---|---|---|
| NORM-01 | `RM1,200.00` | 120000 |
| NORM-02 | `1200` | 120000 |
| NORM-03 | `RM 1200` | 120000 |
| NORM-04 | `12 x RM100` | instalments 12, monthlyAmountSen 10000 |
| NORM-05 | `RM100/bulan` | monthlyAmountSen 10000 |
| NORM-06 | `RM99.5` | 9950 |
| NORM-07 | `1.200,00` | reject: ambiguous format → flagged, not guessed |
| NORM-08 | `RM-50` or empty | reject |
| NORM-09 | Dates `15 Dis 2026`, `Dec 15 2026` | `2026-12`, no flag |
| NORM-09a | `15/12/2026` (first > 12) | `2026-12`, no flag |
| NORM-09b | `05/05/2026` (both equal) | `2026-05`, no flag |
| NORM-09c | `03/04/2026` (both <= 12, different) | `2026-04` (DD/MM), flagged `slash-date-assumed-dd-mm` |
| NORM-09d | `12/15/2026` (second > 12) | `2026-12` (MM/DD), flagged `slash-date-mm-dd` |
| NORM-09e | `2026-12-15` (ISO) | `2026-12`, no flag |
| NORM-09f | `31/04/2026` (impossible date) | reject |
Note under `NORM-07`: "ambiguous" means rejection for amounts, and a flagged guess (`{ value, assumptions[] }`) for dates. Any non-empty `assumptions` flags the field on the confirm card and caps its confidence below 1.
Months in Malay (Jan, Feb, Mac, Apr, Mei, Jun, Jul, Ogos, Sep, Okt, Nov, Dis) must parse.

## Monte Carlo (`MC-xx`)
- Per trial and month, expenses ~ Normal(fixed + plans, sd = `expenseSdPct` × fixed), income ~ Normal(income, sd = `incomeSdPct` × income). Defaults: 10% and 0%.
- Seeded PRNG (mulberry32). N = 5000. `P(green) = trials with net >= buffer / N`.
- MC-01: sd = 0 → every month's P is exactly 0 or 1 and agrees with the deterministic status.
- MC-02: same seed → identical output.
- MC-03: do not assert monotonicity in `expenseSdPct`; assert only MC-01 and MC-02.

## Option search (`SOLVE-xx`)
Decision space for `{ name, amountSen }` (with optional `interestByTermSen`, defaulting to `0`; cash always `0`): method ∈ {cash, instalment n ∈ {3,6,12}}, start month ∈ window.
- **Feasibility:** passes all user constraints AND has no red month among **affected months** (window months where `purchaseOutflowSen > 0`). Solver also returns `baselineRedMonths` (red months in the schedule without the purchase).
- **Constraints:** `no_new_instalments` allows cash only; `max_instalment_term{n}` allows cash and instalments `<= n`; `max_outflow_in_month{month, amountSen}` checks `outflow(month) <= amountSen` on its named month regardless of affected months; `protect_savings{amountSen}` requires `netSen >= bufferSen + amountSen` on all affected months.
- **Ranking:** lowest total cost (`amountSen + interest`), then earliest start month, then shorter term (cash = `1`).

- SOLVE-01: F + 300000 purchase, no constraints, 0% interest. Cash is red in every month. n=3 (100000/mo) is first feasible from 2027-04 (Mar gives 90000 − 100000 = −10000, red). n=6 (50000/mo) and n=12 (25000/mo) are first feasible from 2027-03 (Feb is red for both). Expected ranking: 1) n=6 from 2027-03, 2) n=12 from 2027-03, 3) n=3 from 2027-04.
- SOLVE-02: constraint `no_new_instalments` + 300000 purchase → no feasible option. Solver returns an empty list and the UI says so plainly.
- SOLVE-03: F + 300000 purchase, constraint `max_outflow_in_month{2027-03, 340000}` (`outflow(m) <= amountSen`, where `outflow(m) = fixed + plans + purchase`; record this in `schemas.ts`). March baseline outflow = 250000 + 60000 = 310000. `n=12` from 2027-03: 335000 <= 340000 → feasible. `n=6` from 2027-03: 360000 > 340000 → rejected. `n=3` from 2027-03: red anyway. `n=3`, `n=6`, `n=12` from 2027-04: March outflow 310000 → feasible. Expected order (top entries): 1) `n=12` from 2027-03, 2) `n=3` from 2027-04, 3) `n=6` from 2027-04, 4) `n=12` from 2027-04 (assert top entries and absence of rejected options). Boundary: cap 335000 → `n=12` from 2027-03 passes; cap 334999 → rejected.
- SOLVE-04: F + 300000 purchase, constraint `protect_savings{amountSen}` (threshold `bufferSen + amountSen` checked on affected months):
  - `protect_savings{20000}` (threshold `50000`): `n=6` from 2027-03 (`net 40000 < 50000`) is rejected; `n=12` from 2027-03 (`net 65000 >= 50000`) is #1; `n=3` from 2027-04 (`net 50000 >= 50000`) is #2.
  - `protect_savings{20001}` (threshold `50001`): `n=3` from 2027-04 (`50000 < 50001`) is also rejected; top entries: 1) `n=12` from 2027-03, 2) `n=6` from 2027-04, 3) `n=12` from 2027-04.
- SOLVE-05: Baseline red month outside affected months (e.g. F + Plan C `150000 × 1` in `2026-12`, making `2026-12` baseline net `−60000` red) + 300000 purchase: `baselineRedMonths` returns `["2026-12"]`, while options affecting only non-red months (e.g. `n=6` from 2027-03) remain feasible.

## Mode B — "I'm behind" (`MODEB-xx`)
Wraps `solvePurchase(setup, plans, { name: "Overdue amount", amountSen: overdueAmountSen }, [])` without changing `engine.ts` or `solver.ts`, then post-filters and re-ranks results:
- **Terms:** `1` (cash), `3`, `6`, `12` (`totalInterestSen = 0`, no late-fee estimation).
- **Allowed start months:** `setup.startMonth` through `setup.startMonth + 2` inclusive (filtered in the Mode B wrapper).
- **Feasibility:** no `red` month among affected months (`purchaseOutflowSen > 0`, existing `solver.ts` rule).
- **Ranking:** earliest start month (`purchase.month`), then shorter term (`1 < 3 < 6 < 12`).
- **Metadata per proposal:** `tightMonths` lists every affected month (`purchaseOutflowSen > 0`) whose schedule status is `"amber"`.
- **Empty result:** valid; returns `proposals: []` when no allowed candidate keeps affected months out of `red`.

Hand-calculated cases on Fixture F (`income 400000`, `fixed 250000`, `buffer 30000`, `start 2026-12`; baseline nets: Dec `90000` green, Jan `20000` amber, Feb `20000` amber, Mar `90000` green, Apr+ `150000` green):
- `MODEB-01`: `overdue = 100000`. Cash and `n=3` are `red` from every allowed start (`2026-12`, `2027-01`, `2027-02`). `n=6` from `2026-12` feasible (`parts 16666 × 5, last 16670`): Dec `73334` green, Jan `3334` amber, Feb `3334` amber, Mar `73334` green, Apr `133334` green, May `133330` green. Ranking: 1) `n=6` from `2026-12` (`tightMonths: ["2027-01", "2027-02"]`), 2) `n=12` from `2026-12` (`parts 8333 × 11, last 8337`; Jan `11667` amber, Feb `11667` amber), 3) `n=6` from `2027-01`.
- `MODEB-02`: `overdue = 20000`. Cash from `2026-12`: net `70000` (`green`, `tightMonths: []`). Ranking: 1) `cash` `2026-12`, 2) `n=3` `2026-12` (`parts 6666, 6666, 6668`; Jan `13334` amber, Feb `13332` amber — feasible, `tightMonths: ["2027-01", "2027-02"]`).
- `MODEB-03`: `overdue = 500000`. All allowed starts/terms produce a `red` affected month; no feasible option (empty list).

## Proactive Briefing & Insights (`BRIEF-xx`)
Pure helpers in `packages/core/src/insights.ts` and `packages/core/src/briefing.ts` wrapping `buildSchedule(setup, plans)` without editing `engine.ts`:
- **`debtFreeInfo(setup, plans)` (`insights.ts`):** finds the first calendar month (`YYYY-MM`) from `setup.startMonth` onward with zero active plans (`instalmentFreeFrom`). Returns `null` when no plans remain active from `setup.startMonth` onward (empty plans -> `null`; Fixture F -> `"2027-04"`).
- **`buildBriefing(setup, plans)` (`briefing.ts`):** returns:
  `{ status: "shortfall" | "tight" | "clear" | "empty", redMonths, amberMonths, tightest: { month, netSen } | null, peakStack: { month, planIds, plansOutflowSen, incomeShareTenthsPct } | null, instalmentFreeFrom }`
  - `status`: `"empty"` if `plans.length === 0`, else `"shortfall"` if `redMonths.length > 0`, else `"tight"` if `amberMonths.length > 0`, else `"clear"`.
  - `tightest`: month in `schedule.months` with lowest `netSen` (ties -> earliest).
  - `peakStack`: window month with the most active plans (ties -> highest `plansOutflowSen`, then earliest), `null` when no active plans in the window. `plansOutflowSen` sums plans only (excluding `fixedCostsSen`). `incomeShareTenthsPct` uses integer half-up rounding of `plansOutflowSen * 1000 / incomeSen` (`325` = `32.5%`, `0` if `incomeSen === 0`).
- **Hand-calculated cases (Fixture F: `income 400000, fixed 250000, buffer 30000, start 2026-12`, Plan `A` `60000 × 4` from `2026-12`, Plan `B` `70000 × 2` from `2027-01`):**
  - `BRIEF-01`: `status: "tight"`, `redMonths: []`, `amberMonths: ["2027-01", "2027-02"]`, `tightest: { month: "2027-01", netSen: 20000 }`, `peakStack: { month: "2027-01", planIds: ["A", "B"], plansOutflowSen: 130000, incomeShareTenthsPct: 325 }`, `instalmentFreeFrom: "2027-04"`.
  - `BRIEF-02`: no plans -> `status: "empty"`, `redMonths: []`, `amberMonths: []`, `peakStack: null`, `instalmentFreeFrom: null`.
  - `BRIEF-03`: Fixture F + Plan `C` (`30000 × 1` from `2027-01`): `2027-01` net `−10000` -> `status: "shortfall"`, `redMonths: ["2027-01"]`, `amberMonths: ["2027-02"]`, `tightest: { month: "2027-01", netSen: -10000 }`, `peakStack: { month: "2027-01", planIds: ["A", "B", "C"], plansOutflowSen: 160000, incomeShareTenthsPct: 400 }`, `instalmentFreeFrom: "2027-04"`.

## Locale months & multilingual formatting (`LOCALE-xx`)
Pure helper `packages/ai/src/validators/localeMonths.ts` (no core edits, no `Date`/locale state in core):
- `buildLocaleMonthTables()` returns, for each supported language (`en`, `ms`, `zh`, `ta`), the 12 month names from `Intl.DateTimeFormat(tag, { month: "long" })` plus short forms, with the chosen Intl tags: `en` → `en-MY`, `ms` → `ms-MY`, `zh` → `zh-Hans-MY` (simplified; bare `zh` maximises to `zh-Hans-CN` and both render identical simplified month names), `ta` → `ta-MY`.
- `matchLocaleMonth(text)` maps any of these names (case-insensitive) back to a month number 1–12, returning `null` on no match. Never edits `core/normaliser.ts` (EN+MS map stays as is).
- `LOCALE-01`: for each language, each of the 12 months: format (index → name via `Intl`) then `matchLocaleMonth(name)` round-trips to the original month number. Any failure stops the slice.
- `LOCALE-02` (fixture F invariant): `buildSchedule` output for fixture F is language-independent — identical `netSen` and `status` arrays regardless of the active UI language (the engine never reads locale state).

## App-wide multilingual switch (`I18N-xx`)
- Languages config (`apps/web/src/i18n/config.ts`, not hard-coded in components): `en` (full), `ms` (full), `zh` (beta), `ta` (beta), plus `auto` (matches the user's latest input). Each entry carries per-role capability flags (`reader`, `agent`, `constraints`, `fees`, `drafter`, `transcribe`, `wishlist`) defaulting to `false` until the probe sets them; beta languages show a `Beta` label in the switcher and Settings.
- `t(key, params)` helper; one strings file per language (`apps/web/src/i18n/{en,ms,zh,ta}.ts`); keys typed from `en.ts` (missing key = compile error). A missing key in another language falls back to English at runtime with a dev-only console warning.
- `sensitive` section (legal/safety strings — privacy line, "proposals, not agreed arrangements" notice, AKPK text, confirm-card warnings) falls back to ENGLISH for any language whose `reviewed` flag for that section is `false`.
- Default English; `navigator.language` starting with `"ms"` defaults to Bahasa Melayu. Persisted in IndexedDB local store only (never a server). `<html lang>` updated on change. Switching mid-flow resets nothing and keeps all numbers identical (numbers come from core and are formatted as digits `RM1,200.00` in every language).
- System font stack only, with script fallbacks for Chinese and Tamil; 360px layout must not overflow or clip with long Tamil strings.

Previewing combined unconfirmed batch plans calls `buildSchedule(setup, [...existingPlans, ...previewBatchPlans])` with no changes to `engine.ts`:
- `BATCH-01` (start `2026-12`, no existing plans, batch `9000 × 3`, `15000 × 5`, `8000 × 2` starting `2026-12`): monthly `plansOutflowSen` = `2026-12`: `32000`, `2027-01`: `32000`, `2027-02`: `24000`, `2027-03`: `15000`, `2027-04`: `15000`, `2027-05` onward: `0`.
