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
- **Letter drafting:** reuses `draftHardshipLetter` (Role 5 cascade + `verifyExplanationGrounding` + provenance) with `[Your name]` and `[Account number]` placeholders. Grounding rejects any wrong RM figure or month; letter must not claim unstated late instalment counts or uncomputed figures; user edits before copying; app never sends anything.
- **Sample mode & route:** reachable at `/app/behind` consistent with app navigation/router layout, with offline precomputed Sample mode support.
