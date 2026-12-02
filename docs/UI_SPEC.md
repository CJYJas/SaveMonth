# UI_SPEC — Add & Check, Verdict-First & Overview Cleanup

Design rules: every number shown comes from `packages/core`; AI output is untrusted until verified; Sample mode works 100% offline with zero network calls; no financial data is stored in URLs or route state.

## Routes & Navigation
| Route | Tab | Purpose |
|---|---|---|
| `/app` (and `/` default) | **Home (`Add & check`)** | Primary unified workflow: compact budget strip, voice/text/screenshot intake, live draft card + chips, verdict-first impact strip, and `"Missed a payment?"` entry. |
| `/app/overview` | **Overview** | Reviewed 12-month health with separated **Status** (deterministic engine) and **Confidence** (Monte Carlo `P(green)`), plus the full 12-month strip. |
| `/app/plans` | **Plans** | Saved instalment list, explicit `ConfirmPlanCard` / manual entry, and per-plan `"Check this plan's fees"` drawer/action. |
| `/app/advisor` | **Ask AI** | Dedicated deep what-if & constrained option search (same verdict-first diff layout). |
| `/app/behind` | **I'm Behind** | Mode B overdue catch-up planner (entered from Home's `"Missed a payment?"` link, with hardship letter next step). |
| `/app/settings` | **Settings** | Monthly Setup, Proxy/Model Status, and encrypted Device Storage. |

- **Removed from nav:** `Tools` (`/app/tools`) is removed from navigation. Fee checking lives per-plan on **Plans**; the hardship letter appears only as a next step after **Fix it** or **I'm Behind** results.

## Home Screen (`/app` — Add & Check)
1. **Inline Budget Strip:** compact top strip showing `Monthly Income · Fixed Costs · Buffer` with a one-click inline editor synced immediately to Settings and local encrypted storage.
2. **Unified Input Bar:** single bar supporting **Speak** (Web Speech / ILMU ASR), **Type** (EN / BM / Manglish), and **Drop/Upload Screenshot** (ILMU Vision), with clear loading stages (`Listening...` -> `Reading...` -> `Checking math...`).
3. **Live Draft Card + Tappable Chips:** populates extracted values incrementally with `flagged` badges on assumptions (`next month`, `0% interest`). Unmentioned high-impact fields ask one question at a time via tappable chips.
   - `kind === "purchase"`: feeds live engine what-if preview labelled **`"Preview, nothing saved"`**.
   - `kind === "plan"`: requires explicit `ConfirmPlanCard` review (flagged fields still block saving).
4. **Desktop vs Mobile:** side-by-side (`lg:grid-cols-12`) on desktop; stacked on mobile (`>=360px`) with the **verdict first**.
5. **Secondary Entry:** calm `"Missed a payment?"` link on Home routes to `/app/behind`.

## Verdict-First Result & Schedule Diff
- **Order:**
  1. **Verdict Headline:** one large (`text-lg`/`text-xl`) engine-derived sentence stating affordability or shortfall impact.
  2. **Model Explanation (`<= 2` sentences):** grounded via `verifyExplanationGrounding`; template fallback unchanged if ungrounded.
  3. **Before/After Changed-Month Strip:** computed by a pure UI/core-wrapper diff helper (`computeScheduleDiff(baseline, simulated)`) grouping consecutive changed months into compact ranges; full 12 months sit behind a collapsible **`"See month by month"`** toggle.
  4. **Fix Options (side-by-side cards / horizontally swipeable on mobile)** + **single `"Fix it"` action** on the verdict card/banner (never repeated per month tile; month tiles only highlight) + next-step `"Draft restructuring letter"` button on results.
  5. **Collapsed Trace (`"How this was checked"`):** `<details>` toggle holding `ProvenanceBadge`, `FixTraceView` candidate rejections, and engine check status.

## Overview Cleanup (`/app/overview`)
- Remove duplicated `Total Commitments`, `12-Month Outflow`, and repeated status count badges between `DashboardView` and `ScheduleView`.
- Never place a hardcoded `"Safe · green"` badge next to `0 / 12`. Label **Engine Status** (`X safe · Y tight · Z shortfall` + dynamic overall status pill) separately from **Simulation Confidence** (average/lowest `P(green)` % from Monte Carlo).
- Remove per-tile `"Fix it"` buttons from `MonthTile`; keep a single `"Fix it"` control when shortfalls exist.

## Provenance Chain
- Render subtle chips only from server-returned `provenance` metadata (`Heard by ASR`, `Read by Vision`, `Reasoned by GLM`), or `"Sample mode (mock)"` when in offline Sample mode, alongside `"Checked by the engine"`. Never infer provider/model from client constants.
