# AI_SPEC

Every model call goes through `packages/ai/provider.ts`. Model output is untrusted: Zod parse → verifiers → use. Roles share one proxy endpoint with different prompts and schemas.

## Provider interface & cascade
```ts
type Role = "reader" | "agent" | "constraints" | "fees" | "drafter" | "transcribe";

interface CompletionProvenance {
  role: Role;
  provider: string;            // "ilmu" | "openrouter" | "mock"
  model: string;
  escalated: boolean;
  fellBack: boolean;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens?: number;    // optional if provider reports reasoning usage
}

interface Provider {
  name: string;
  capabilities: { image: boolean; jsonMode: boolean; toolCalling: boolean; temperature: boolean };
  complete(req: {
    role: Role;
    system: string;
    messages: Message[];          // text and/or image parts
    tools?: ToolDef[];
    jsonSchema?: object;          // for structured output
    temperature?: number;
  }): Promise<{
    text?: string;
    toolCalls?: ToolCall[];
    usage?: { inputTokens: number; outputTokens: number; reasoningTokens?: number };
  }>;
}
```
All model names, default-`false` per-model capability flags, and the dated `"estimated"` price table live exclusively in `packages/ai/src/models.config.ts`:
- `reader`: `ilmu-vision-v1.3` (no escalation, fallback disabled -> manual form)
- `agent`: `ilmu-glm-5.3-flash` -> escalation `ilmu-glm-5.3` -> optional OpenRouter fallback
- `constraints`: `ilmu-mini-v3.3` -> escalation `ilmu-glm-5.3-flash` -> optional OpenRouter fallback
- `fees`: `ilmu-glm-5.3` (no escalation, optional OpenRouter fallback)
- `drafter`: `ilmu-glm-5.3-flash` -> escalation `ilmu-glm-5.3` -> optional OpenRouter fallback
- `transcribe`: `ilmu-asr-v4.2` (no escalation, fallback disabled -> typed input)

Unverified capability flags default to `false` and fail with `"capability not verified"` (never silently skipped).
Cascade order: retry same model once -> escalation model (if configured) -> OpenRouter fallback (only when `ALLOW_FALLBACK=true` AND role allows fallback) -> manual/template fallback.
Escalate/fall back only on objective signals: HTTP/timeout error, output fails Zod parse twice, number-grounding fails twice, fee quote/figure check fails, or fix-agent finds 0 verified fixes when `solvePurchase` proves a feasible fix exists.
All proxy/AI responses return metadata-only `provenance` (never content); badges render only server-returned provenance.

## Day-one capability check (26–30 Nov)
Record results in DECISIONS.md. Each item gates a feature:
| Check | Gates |
|---|---|
| Image input | Reader |
| JSON / structured output | All roles |
| Tool calling | Agent loop (biggest dependency) |
| temperature > 0 | Self-consistency |
| Malay / Manglish quality | Local input |
| Latency, rate limits | Agent (5–8 calls), reader (3 calls) |

## Role 1: Reader
**Input:** screenshot or pasted text (EN/BM/mixed). **Samples:** 3 at temperature ≈ 0.7.
**Output per sample:**
```ts
{ plans: [{
  name: Field<string>, monthlyAmount: Field<string>, remainingInstalments: Field<string>,
  firstDueMonth: Field<string>, totalAmount?: Field<string>,
  totalInstalments?: Field<string>, outstandingAmount?: Field<string>
}] }
// Field<T> = { value: T | null, sourceText: string }   // sourceText: what was read from the input
```
**Pipeline:** Zod parse → normaliser (NORM cases) → per-field agreement → arithmetic check.
- **Agreement:** fraction of samples whose normalised value matches the modal value. Null samples lower agreement but are not candidates. If the provider reports `temperature = false`, mark confidence `"uncalibrated"`.
- **Arithmetic checks (skip checks whose fields are absent; failures flag involved fields, never reject):**
  - (a) `monthlyAmount × totalInstalments ≈ totalAmount` within `±totalInstalments` sen.
  - (b) `monthlyAmount × remainingInstalments ≈ outstandingAmount` within `±remainingInstalments` sen.
  - (c) `remainingInstalments <= totalInstalments`.
- **Flags:** a field is flagged if agreement < 1, normalisation rejects it or returns non-empty `assumptions` (which caps confidence below 1), or arithmetic fails.
- **Missing required fields & VOI question:** Missing required fields (`name`, `monthlyAmount`, `remainingInstalments`, `firstDueMonth`) are asked before VOI-ranked disagreements; each counts toward the 2-question cap; `> 2` missing → manual form immediately. For flagged fields with candidate values, compute `Σ|Δnet|` over the 12 months between candidates via `buildSchedule` (including candidate `firstDueMonth` values). Single-candidate fields rank below measurable-impact fields; ties broken by `monthlyAmount > firstDueMonth > remainingInstalments > name`. Ask one question only.
- **Disagree rule:** ask about the single field → re-run arithmetic with the answer → if it still fails, ask once more → if it still fails, open the manual form. Maximum two questions per plan.
- **Failure:** parse failure on all 3 samples → manual form.
- **Always:** the user must confirm every plan. No auto-accept, even at confidence 1.0. The confirm card shows extracted values beside the original, highlights flagged fields, and cannot be dismissed with one tap while flagged fields exist.

## Role 2: Agent (what-if and fix my red month)
ReAct-style tool loop run by the **browser orchestrator**. Limits: max 8 tool calls per run, max ~12 total model calls (including retries/escalations) and a wall-clock timeout per run, max 3 fixes shown.
**Protocol:** Each turn the model returns ONE JSON action parsed with Zod (`{"action":"call_tool","tool":"...","args":{...}}` or `{"action":"final","explanation":"..."}`), with native `tools` allowed only as an optimisation behind the same interface once verified by `probe:ilmu`. On parse failure, re-ask once with the Zod error; on double failure, escalate/fallback per cascade policy. The system prompt and tool definitions sit at the start of every request as a static prefix, with changing history appended last for prompt caching.
On `"fix my red month"`, if the primary model finishes with 0 verified fixes for a purchase, the orchestrator runs `core/solver.ts` (`solvePurchase`): if no feasible option exists, report that honestly without escalating; escalate only if `solvePurchase` finds an option the model missed.

**Tools (all executed locally by `core`):**
| Tool | Arguments | Returns |
|---|---|---|
| `get_schedule` | — | 12-month schedule |
| `simulate_purchase` | `amountSen, month, method` | schedule + statuses |
| `move_purchase` | `purchase, newMonth` | schedule + statuses |
| `prepay_plan` | `planId, month` | schedule + statuses |
| `solve_with_constraints` | `purchase, constraints[]` | ranked feasible options |
| `get_probability` | `purchase?, month` | P(green) |

**Verification rules:**
1. The orchestrator re-runs every proposed fix through the engine itself. The model's claimed outcome is ignored.
2. A fix is shown only if it removes every red month without creating a new one. Rejected candidates appear in the trace with the reason (e.g. "moves the red month to December").
3. **Number-grounding check:** every RM figure and month in the explanation must match, after normalisation, a value in the tool results or schedule. Any mismatch → reject, regenerate once with the mismatch listed, then fall back to a template built from engine output.
4. If no fix verifies, say so plainly and show what was tried.

## Role 3: Constraint parser
**Input:** natural language ("don't touch savings, no new instalments, keep March under RM3,400"). **Output:**
```ts
type Constraint =
  | { type: "no_new_instalments" }
  | { type: "protect_savings"; amountSen: number }
  | { type: "max_outflow_in_month"; month: string; amountSen: number } // total monthly outflow: fixed + plans + purchase <= amountSen
  | { type: "max_instalment_term"; n: number };
```
Verifiers: Zod; echo the parsed constraints back to the user as chips to confirm before solving; unknown or ambiguous phrases are listed as "not understood" and never silently dropped. Search is `core/solver.ts` (see ENGINE_SPEC).

## Role 4: Fee analyst (build last)
**Input:** pasted terms text. **Output:** `{ fees: [{ name, amountSen | percent, condition, quote }] }`.
Verifiers: (a) `quote` is a substring of the source after whitespace normalisation; (b) the figure appears inside `quote`; (c) `condition` is present or explicitly `"none stated"`. UI shows the full clause, never only a summary, so the user can read the condition. Optional lookup against `data/fee-knowledge-base.json`.
Limit to state in UI: checks prove the text exists, not that the model understood it.

## Role 5: Drafter (build last)
Writes a hardship/restructuring request using schedule figures. Same number-grounding check as the agent. The user edits before anything is copied or sent; the app never sends.

## Prompt rules
- Prompts live in `packages/ai/prompts/` as files, versioned.
- System prompts state: "You propose; you never compute final figures. Use tools for any number."
- Include no real user data in the repo or in test fixtures.

## Evaluation (`pnpm eval`)
Inputs: `/eval/screenshots` with `labels.json` (ground-truth fields and a condition tag: clean, blurry, cropped, Malay, mixed).
Report: field accuracy per condition; calibration (confidence bucket vs actual accuracy); risk–coverage (accuracy of fields above a confidence threshold, and fraction covered); verifier rejection rate for the agent; hallucination rate (figures failing grounding) with validators off vs on. Print tables and write `eval/results.json`.
Use at least 30 labelled screenshots; mark synthetic ones as synthetic.

## Mode B — "I'm behind" catch-up planner & letter (`/app/behind`)
Supports users who already have overdue amounts without inventing numbers or collecting PII:
- **Inputs:** `overdueAmount` (RM, normalised via `core/normaliser.ts`), optional `lateInstalments` count (positive integer), optional issuer label. **No PII fields** (never ask for NRIC, account numbers, email, or phone).
- **Engine wrapper:** `solveBehindProposals(setup, plans, overdueAmountSen)` wraps `solvePurchase` (`{ name: "Overdue amount", amountSen }`), filtering start months to `setup.startMonth..setup.startMonth+2`, ranking by earliest start then shorter term (`1, 3, 6, 12`), and attaching `tightMonths` (amber affected months). See `ENGINE_SPEC.md` (`MODEB-01..03`).
- **No late-fee estimation:** a fee may be referenced only if `analyzeFees` (Role 4) produced a verified, quoted clause.
- **Issuer-decides notice & empty state:** UI explicitly states proposals are **not agreed arrangements** and **the issuer decides**. When `proposals` is empty, show a calm message stating no plan fits without a red month, alongside a **static (non-model-generated)** AKPK credit counselling line (exact contact text supplied by owner; never invent contact details).
- **Mode B letter drafting:** reuses `draftHardshipLetter` (Role 5 cascade + `verifyExplanationGrounding` + provenance) with `[Your name]` and `[Account number]` placeholders. Grounding rejects any wrong RM figure or month; letter must not claim unstated late instalment counts or uncomputed figures; user edits before copying; app never sends anything.
- **Sample mode & route:** reachable at `/app/behind` consistent with app navigation/router layout, with offline precomputed Sample mode support.

## Intent extraction (`parseIntent`) & single-screen intake
Supports the unified **Add & check** Home flow (`/app`) where natural speech, text, or screenshots are classified and partially extracted without failing outright. Also see `docs/UI_SPEC.md`.
- **Routing & cascade:** calls `completeWithCascade` on role `reader` (`ilmu-glm-5.3-flash` for text-only, `ilmu-vision-v1.3` for image attachments; `allowFallback: false`), returning server/provider `provenance` metadata cleanly (`mock` in tests/Sample mode).
- **Schema (`ParsedIntent`):**
  ```ts
  type IntentKind = "plan" | "purchase" | "unclear";
  interface IntentField<T> {
    value: T | null;
    sourceText: string;
    flagged?: boolean;
    assumption?: string;
  }
  interface ParsedIntent {
    kind: IntentKind;
    fields: {
      name: IntentField<string>;
      // Purchase-oriented fields (when kind === "purchase")
      amountSen: IntentField<number>;
      method: IntentField<"cash" | "instalment">;
      n: IntentField<number>;
      month: IntentField<string>;          // YYYY-MM
      totalInterestSen: IntentField<number>;
      // Plan-oriented fields (when kind === "plan")
      monthlyAmountSen: IntentField<number>;
      remainingInstalments: IntentField<number>;
      firstDueMonth: IntentField<string>;  // YYYY-MM
    };
    missing: string[];                     // required or ungrounded fields needing input
    assumptions: string[];                 // human-readable flagged assumptions
    provenance?: CompletionProvenance;
  }
  ```
- **Normalisation & `sourceText` grounding rule:**
  - All money strings (`amount`, `monthlyAmount`, `totalInterest`) run through `core/normaliseMoney`; dates (`month`, `firstDueMonth`) run through `core/normaliseDateToMonth` (with bare month names such as `"December"` resolved deterministically against `setup.startMonth` / `referenceMonth` year and recorded only when the month in `sourceText` matches).
  - Text `sourceText` must appear in the user text input (when text was provided), AND the numeric/date meaning in `sourceText` must agree with the parsed value (`normaliseMoney` / calendar month + year / tenure integer). Any mismatch drops that field's `value` to `null` and adds the field name to `missing`.
- **Allowed defaults (purchase only):**
  - If `kind === "purchase"` and `month` is missing -> default to **next month** (`buildWindowMonths(setup.startMonth)[1]`), keep `"month"` flagged (`flagged: true`), record `"month: defaulted to next month (YYYY-MM)"` in `assumptions`, and treat as previewable until user edits/confirms.
  - If `kind === "purchase"` and `method === "instalment"` (or `n >= 2`) and `totalInterestSen` is missing -> default to `0` (`0%`), keep `"totalInterestSen"` flagged (`flagged: true`), and record `"interest: defaulted to 0%"` in `assumptions`.
  - **Never** default `amountSen` or `n` (`term`), and **never** default `monthlyAmountSen`, `remainingInstalments`, or `firstDueMonth` on `kind === "plan"`.
  - On provider/JSON parse failure, return `kind: "unclear"` with empty/missing fields and `assumptions: []` — never throw or fail outright.
- **Tappable chip questions (`nextIntentQuestion` / `answerIntentQuestion`):**
  - Asks **one field at a time** via tappable chips + free input, ranking required missing fields (`amountSen`, `method`/`n`, or `monthlyAmountSen`, `remainingInstalments`, `firstDueMonth`, `name`) first, and ranking candidate/flagged options via the VOI `Σ|Δnet|` rule over `buildSchedule`.
  - `kind: "purchase"` feeds the **what-if preview** (`"Preview, nothing saved"`); `kind: "plan"` feeds the existing **explicit confirm** (`ConfirmPlanCard`, blocked until flagged fields are resolved/accepted).
- **Spec test cases (`SLICE-17-PARSE-INTENT`):**
  - `INTENT-01`: `"I want to buy a 4000 ringgit laptop with monthly instalments for 1 year"` -> `kind: "purchase"`, `amountSen: 400000`, `method: "instalment"`, `n: 12`, `month` missing -> defaulted to next month (flagged), `totalInterestSen: 0` (flagged).
  - `INTENT-02`: `"Saya nak beli phone RM2,500 bayar 6 bulan"` -> `kind: "purchase"`, `amountSen: 250000`, `method: "instalment"`, `n: 6` (+ flagged next month & 0% interest defaults).
  - `INTENT-03`: `"My phone plan is 600 a month for 4 more months starting December"` -> `kind: "plan"`, `monthlyAmountSen: 60000`, `remainingInstalments: 4`, `firstDueMonth: "2026-12"`.
  - `INTENT-04`: `"I want a laptop"` -> `kind: "purchase"`, `name: "Laptop"`, `"amountSen"` in `missing`, `nextIntentQuestion` asks for `"amountSen"` first with tappable chips.
  - `INTENT-05`: `"asdf qwerty xyz"` (gibberish) -> `kind: "unclear"`, zero invented field values.

## Proactive Briefing commentary (`draftBriefingNote` / `BriefingCard`)
- **Deterministic headline & single CTA (no model required):** Headline and action label come deterministically from `buildBriefing(setup, plans)` via centralized strings (`apps/web/src/strings.ts`):
  - `"shortfall"` -> `"Check a fix"`
  - `"tight"` -> `"See what stacks up"`
  - `"clear"` -> `"Check a purchase"`
  - `"empty"` -> `"Add your first plan"`
- **Optional ILMU explanation (`draftBriefingNote` in `packages/ai/src/briefing.ts`):** When in Live mode with non-empty plans, asks `drafter` (`completeWithCascade`) for at most **2 plain sentences** grounded against `buildSchedule(setup, plans)` via `verifyExplanationGrounding`. Any grounding mismatch or failure falls back silently to the deterministic engine template (`usedFallbackTemplate: true`).
- **Sample mode & session dismissal:** Sample mode renders `"Aisyah's plans (Sample mode)"` clearly marked as sample without calling any network model. Card is dismissible for the current session and recomputes immediately whenever `setup` or `plans` change.

## Batch Voice (`parseIntents`)
Supports speaking several existing plans (and/or a new purchase) in one utterance while keeping `parseIntent` unchanged:
- **Output (`ParseIntentsResult`):** `items` (capped at `6`, filtering `unclear`), `plans` (`kind === "plan"`), `purchases` (`kind === "purchase"`, kept separate for what-if preview and never mixed into the plan batch), `truncatedCount`, `needsBatchStartMonthConfirm`, `batchStartMonthPrompt` (`"Do all of these start this month?"`), and `provenance`.
- **Grounding & defaults:** Every item goes through `normaliseMoney` / `normaliseDateToMonth` and `sourceText` verification (mismatches drop to `missing`; never invent amounts or terms). Plans without a stated start month default `firstDueMonth` to `setup.startMonth` with `flagged: true` and `"Do all of these start this month?"` batch chip.
- **UI & confirmation rule:** Draft cards render together showing flagged fields and combined 12-month preview (`"Preview, nothing saved"`). `"Confirm all"` stays disabled while any card has unresolved flagged/missing fields; otherwise users can confirm individually.
- **Spec cases (`SLICE-18-BATCH-VOICE`):**
  - `BATCH-01`: `"SPayLater RM90 left 3 months, Atome RM150 left 5 months, Grab RM80 left 2 months"` -> 3 plans (`9000 × 3`, `15000 × 5`, `8000 × 2`), start `2026-12` flagged; combined plan outflow Dec `32000`, Jan `32000`, Feb `24000`, Mar `15000`, Apr `15000`, May onward `0`.
  - `BATCH-02`: `"SPayLater RM90 tinggal 3 bulan, Atome RM150 lagi 5 bulan"` -> two plans (`9000 × 3`, `15000 × 5`).
  - `BATCH-03`: one plan + one purchase in one sentence -> 1 plan card + 1 separate what-if purchase item.
  - `BATCH-04`: `> 6` items -> first 6 kept, `truncatedCount > 0` notifies user the rest were not read.
  - `BATCH-05`: gibberish -> empty `items` / zero cards, no invented fields.

## Multi-Screenshot Reader (`extractPlanBatch`)
Supports dropping up to 4 screenshots at once and extracting each through `extractPlan` (3-sample self-consistency + core normaliser + VOI questions):
- **Caps & Concurrency:** Maximum `4` images per batch (`truncatedCount` reports excess), executed with bounded concurrency `<= 2` at a time.
- **Fault Isolation:** Per-image failures (malformed JSON / non-plan image / `429` quota limit / provider failure) update only that screenshot's status (`"reading"`, `"done"`, `"needs_question"`, `"not_a_plan"`, `"failed"` with a calm reason) and never block or abort other images.
- **Duplicate Detection:** Drafts matching another draft in the batch or a saved plan in `existingPlans` (same normalised plan name, monthly sen, remaining instalments, and first due month) are flagged (`duplicateOf`) so `"Confirm all"` stays disabled until resolved/removed.
- **Cross-Batch VOI Questions:** Multiple `"needs_question"` items are scored globally via core `buildSchedule` VOI sensitivity (`getNextBatchQuestion`) and clarified one at a time beside the corresponding screenshot thumbnail (`answerBatchReaderQuestion`).
- **Quota & Privacy:** Pre-upload notice states call multiplier (up to 3 AI checks per image, max 12 for 4 images) and states screenshots remain in memory only and are never saved to storage.
- **Spec cases (`SLICE-18-MULTI-SCREENSHOT` & `SLICE-18-MULTI-UI`):**
  - `MULTI-01`: 3 screenshots run concurrently (`peakInFlight <= 2`) and return 3 independent `"done"` drafts with thumbnails & provenance.
  - `MULTI-02`: One `429` (`quota_exceeded`) or `"not_a_plan"` screenshot does not block remaining healthy screenshots.
  - `MULTI-03`: `> 4` images caps processing at 4 and reports `truncatedCount`.
  - `MULTI-04`: Matching plan across two screenshots (or vs `existingPlans`) flags duplicate and keeps `Confirm all` disabled until removed.
  - `MULTI-05`: Cross-batch VOI ranking asks the higher-impact question first and resolves it cleanly into `"done"`.
  - `MULTI-UI-01`: `MultiScreenshotCards` displays per-image thumbnails + status pills, quota/privacy copy, duplicate badges, gated `Confirm all`, and `"Preview, nothing saved"` 12-month impact strip.

## Multilingual AI output (`outputLanguage`, Stage A3/A4)
Applies to every role that produces prose (agent explanation, verdict sentences, constraint chips text, fee summaries, drafter letters, briefing note, and later the wishlist explanation):
- **Suffix rule:** each request appends `Respond in <language>.` at the END of the last user message. The system prompt and tool definitions stay English and unchanged as the stable cache prefix. Two requests differing only in output language must share a byte-identical prefix (`SLICE-19-PREFIX-STABILITY`).
- **Languages:** `en`, `ms`, `zh` (beta), `ta` (beta), `auto`. `auto` resolution: use a `language` field if the intent/parse result returns one; otherwise a simple script check on the text (Tamil Unicode block U+0B80–U+0BFF → `ta`; CJK Unified Ideographs → `zh`; Malay stopword/word heuristic → `ms`; default `en`); never a library.
- **Grounding with localised months:** `verifyExplanationGrounding` accepts month names built by `localeMonths` for all supported languages (EN+MS names already accepted). Amounts in model prose remain digits (`RM1,200.00`); mismatched figures are still rejected in every language. Template fallbacks (`buildWhatIfTemplateExplanation`, `buildFixTemplateExplanation`) exist per supported language, chosen by `outputLanguage`.
- **Letters:** a separate letter-language choice defaults to `en`/`ms`; if `zh` or `ta` is offered, the UI shows a static note that the bank may only accept English or Bahasa Melayu. Placeholders (`[Your name]`, `[Account number]`) are localised in code templates.
- **Voice & probe:** intent parsing and the reader accept any language regardless of the setting (never restricted). ASR: the ILMU ASR API (`IlmuTranscribeRequest.language`) supports a language hint, so a hint is passed ONLY when the user picked a fixed language; in `auto` no hint is forced. `pnpm probe:ilmu` gains a language matrix (test sentences in all four languages for intent extraction and explanation; ASR only when clips supplied; vision only when labelled screenshots supplied) writing model × language × pass/fail to `eval/probe-results.json` plus a suggested config patch, never editing source files. Where a language fails a role, capability flags stay `false` and the UI degrades honestly (typed input offered, no mic claim for that language).
- **Sample mode:** explanations, verdicts and letters are precomputed in every supported language and work offline per language (`SLICE-19-SAMPLE-LANG`).


Connects opening briefing, voice/screenshot intake, confirmation gate, and encrypted/local persistence on the Home screen:
- **Unconfirmed isolation:** Batch voice (`BatchPlanCards`) and multi-screenshot (`MultiScreenshotCards`) previews compute schedules over unconfirmed items strictly in React memory (`"Preview, nothing saved"`), never writing to `plans` or `localStore` until explicit user confirmation.
- **Immediate recompute on confirm:** Saving one plan or confirming all cards persists `{ setup, plans }` to `localStore` (zero screenshot image payloads stored), clears transient drafts/images, and immediately recomputes `buildBriefing(setup, plans)` and the live 12-month schedule.
- **Honest provenance chain (`ProvenanceChain`):** Displays server-returned stages (`"Heard by ASR"`, `"Read by GLM"` / `"Read by Vision"`, `"Reasoned by GLM"`, `"Checked by the engine"`) across `BriefingCard`, `BatchPlanCards`, `MultiScreenshotCards`, and `VerdictResultPanel`; in Sample mode (`mode="sample"` or mock provider), shows `"Sample mode (mock)"` instead of ILMU stage badges.
- **Spec cases (`SLICE-18-OPENING-FLOW`):**
  - `OPENING-01`: End-to-end empty store -> `buildBriefing` (`empty`) -> batch voice `parseIntents` -> store remains empty until `confirmBatchStartMonth` + confirm -> reload from fresh `createLocalStorage` restores all 3 plans -> `buildBriefing` recomputes `peakStack` (`32000` sen in `2026-12`) and `instalmentFreeFrom` (`2027-05`).
  - `OPENING-02`: `VerdictResultPanel`, `BatchPlanCards`, and `MultiScreenshotCards` render `"Sample mode (mock)"` in Sample mode and render server-returned `"Heard by ASR"`, `"Read by GLM"` / `"Read by Vision"`, and `"Checked by the engine"` in Live mode.
