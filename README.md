# SafeMonth

See all your Malaysian BNPL and instalment plans stacked together over 12 months before a single tight month breaks your budget.

Malaysians juggling SPayLater, Atome, Grab PayLater, telco contracts, and cards see separate bills in separate apps, so every plan looks affordable on its own. Two or three overlapping instalments can drain one salary month without warning. SafeMonth combines every commitment onto one deterministic 12-month timeline and checks every figure before showing it.

## Try it

- **Live app:** `[LIVE_URL]`
- **Demo video (2 minutes):** `[VIDEO_URL]`
- **Sample mode (works offline, no login):** Click **Sample mode** on the header or home screen to run with preloaded Malaysian sample plans (`Aisyah's plans`) and simulated AI responses.
- **Judge account (Live mode):** `[JUDGE_LOGIN_EMAIL]` / `[JUDGE_LOGIN_PASSWORD]` (or sign in with any account via Clerk; Live mode is capped at `60` model calls/day and `15` escalation calls/day per user by default).
- **Languages:** English (`en`) and Bahasa Melayu (`ms`) are complete; Simplified Chinese (`zh`) and Tamil (`ta`) are **Beta** (sensitive legal/privacy notices fall back to English until reviewed; Mandarin/Tamil live model accuracy has not been probed yet).

## What it does

- **Proactive Briefing:** Summarises Aisyah's or your saved plans on Home with peak stacking month, income share `%`, and instalment-free month (`YYYY-MM`).
- **Voice, Text, Batch & Multi-Screenshot Intake:** Accepts typed EN/BM/Manglish/ZH/TA notes, batch voice (`parseIntents`, up to 6 items), and up to 4 bill screenshots (`extractPlanBatch`, max 2 concurrent) with duplicate detection, `ConfirmPlanCard` review, and single Value-of-Information (VOI) clarifying chips.
- **12-Month Schedule, `Room` Row & Monte Carlo Simulation:** Classifies each month (`Green`, `Tight/Amber`, `Shortfall/Red`), shows extra monthly `Room`, and estimates `P(green)` in a Web Worker (`5,000` seeded trials).
- **What-If, Fix It & Constrained Search:** Tests a purchase across cash and 3/6/12-month instalments, explains counterfactual `Room`/spending adjustments, runs a verified Fix-it agent trace, and filters by natural-language rules (`no new instalments`, `protect savings`, monthly outflow cap, max term).
- **Wishlist Planner (`/app/wishlist`):** Plans up to 5 desired purchases in a Web Worker via bounded deterministic branch-and-bound search, showing placed timeline, skipped closest-miss shortfall, linked `Room` rows, and `"Preview, nothing saved"`.
- **"I'm Behind" Mode B & Fee/Letter Tools:** Plans catch-up schedules with AKPK notice on `/app/behind`, flags quoted late-fee clauses on `/app/plans`, and drafts editable restructuring letters.
- **Roadmap (not built yet):** HiGHS LP WASM solver stretch backend (planned behind the current TypeScript search interface), bank/open-banking sync, and native mobile apps.

## How the AI is used

**Core rule:** the model proposes; deterministic TypeScript code (`@safemonth/core`) computes and verifies every RM figure. Model explanations pass a number-grounding check (`verifyExplanationGrounding`) or are replaced by deterministic templates. Option search and wishlist planning use exhaustive enumeration and bounded branch-and-bound search; `P(green)` uses seeded Monte Carlo simulation (not ML).

| ILMU Model | Role(s) | What it does at runtime | What it is NOT allowed to do |
|---|---|---|---|
| `ilmu-asr-v4.2` | `transcribe` | Transcribes audio clips via `/api/llm` when user records voice | Invent plans, guess amounts, or auto-save to storage |
| `ilmu-vision-v1.3` | `reader` (images) | Runs 3-sample extraction on screenshots with `sourceText` spans | Compute totals, skip `ConfirmPlanCard`, or save screenshots |
| `ilmu-glm-5.3-flash` | `reader` (text), `agent`, `drafter` | Parses text/batch/wishlist input, calls what-if/fix tools, drafts <=2-sentence notes & letters; falls back only on allowed text roles if enabled | Compute unverified RM figures, modify saved plans, or send letters |
| `ilmu-glm-5.3` | `fees`, escalation for `agent` & `drafter` | Scans pasted T&C text with verbatim quote checks; handles escalated text/reasoning retries | Fabricate fee clauses (unverified quotes/amounts are rejected) |
| `ilmu-mini-v3.3` | `constraints` | Maps constraint phrases (`cash only`, `keep RM200 spare`) into Zod-validated constraint chips | Drop ununderstood phrases silently (shown separately) or mutate solver math |

## Architecture

```text
Browser (React, Vite, IndexedDB + optional WebCrypto, @safemonth/core + Web Workers)
  │  POST /api/llm (Clerk JWT, no client userId trusted)
  ▼
Serverless Proxy (apps/api -> api/llm.ts on Vercel Functions)
  ├── Clerk Auth (@clerk/backend): verifies JWT, extracts sub userId
  ├── Upstash Redis (@upstash/redis): checks & increments 24h quota counters
  └── Upstream Router -> ILMU API (api.ilmu.ai/v1)
                       └─ Optional OpenRouter text fallback (ALLOW_FALLBACK=false by default; never used for images/audio)
```

1. **Money math stays in the browser:** `@safemonth/core` computes all totals, schedules, counterfactuals, Monte Carlo trials, and wishlist plans in integer sen (`RM 1.00 = 100 sen`).
2. **Untrusted AI output:** Responses pass Zod parsing, `sourceText` verification, and number-grounding checks before rendering.
3. **API keys stay server-side:** Server adapters live under `@safemonth/ai/server` and keys never enter browser bundles.
4. **Auth before quota:** `/api/llm` verifies the Clerk JWT first and ignores any `userId` sent in the request body.
5. **Metadata-only logging:** Proxy logs `userId`, timestamp, `role`, HTTP status, and provider metadata; never request/response bodies.

## Privacy and data

- **On device only:** Monthly setup, confirmed plans, and local schedule state live in browser IndexedDB (`idb`) with optional WebCrypto passphrase encryption (`AES-GCM`). Language/theme preferences use `localStorage`. Wishlist previews stay in memory only.
- **Sent for one AI call:** A single transcript, text message, or in-memory screenshot is sent through `/api/llm` to the ILMU API only when Live mode runs that feature.
- **Stored by our backend:** Clerk holds sign-in account details; Upstash Redis stores per-user daily call counters (`quota:*`, 24-hour TTL). Our server stores no plans, income, schedules, or screenshots and logs no bodies.
- **Not stored after processing:** SafeMonth never saves screenshots to IndexedDB or to our server; external retention on YTL AI Labs' ILMU API follows ILMU's provider terms (not currently displayed in the in-app privacy banner).

## Real user validation

- **Consent-based proof:** `[REAL_USER_PROOF_OR_QUOTE_PLACEHOLDER]`
- **What changed from user feedback:** `[USER_FEEDBACK_CHANGE_PLACEHOLDER]`

## How it was built

This repository was developed with AI-assisted coding workflows: earlier slices and UI foundations were built in **Antigravity** using ILMU models, and later integration and final hackathon polishing were completed in **ILMUcode**. The git commit history is intact and unedited. (`[BUILDER_WORDING_CONFIRMATION_PLACEHOLDER]`)

## Credits

ILMUcode, YTL AI Labs' ILMU models (`ilmu-asr-v4.2`, `ilmu-vision-v1.3`, `ilmu-glm-5.3-flash`, `ilmu-glm-5.3`, `ilmu-mini-v3.3`), Clerk, Upstash, Vercel, React, Vite, Tailwind CSS, Zod, `idb`, and Vitest. *(OpenRouter adapter exists in code with `ALLOW_FALLBACK=false` by default — list OpenRouter as active in production `[ONLY_IF_ALLOW_FALLBACK_TRUE]`.)*

## Run locally

**Prerequisites:** Node.js 20+ and `pnpm` (`12.23.0` via Corepack).

```bash
pnpm install
cp .env.example .env   # PowerShell: copy .env.example .env
pnpm dev               # Starts web + local /api/llm dev middleware
```

Common commands: `pnpm test`, `pnpm typecheck`, `pnpm --filter @safemonth/web build`, `pnpm eval`, `pnpm probe:ilmu`. (`pnpm eval` runs in **live** mode if `ILMU_API_KEY` is set in `.env`, or **mock** mode otherwise; pass `-- --mock` to force mock mode. Check `eval/results.json` output only locally.)

| Variable | Side | Purpose |
|---|---|---|
| `ILMU_API_KEY`, `ILMU_API_URL` | Server | Primary ILMU API credential and base URL (`https://api.ilmu.ai/v1`) |
| `ALLOW_FALLBACK` | Server | Enables OpenRouter text fallback (`false` by default) |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODEL` | Server | Optional OpenRouter fallback key and model IDs (text roles only) |
| `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY` | Server / Browser | Clerk JWT verification (server) and sign-in widget (browser) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Server | Upstash Redis REST credentials for per-user daily quotas |
| `DAILY_CALL_QUOTA`, `DAILY_ESCALATION_QUOTA` | Server | Per-user daily caps (defaults `60` total / `15` escalation) |
| `DEV_BYPASS_AUTH`, `VITE_DEV_BYPASS_AUTH` | Local dev only | Optional local dev bypass (`false` by default; stripped in production builds) |

> **Warning:** Never set `DEV_BYPASS_AUTH=true` or `VITE_DEV_BYPASS_AUTH=true` in Vercel or any deployed/production environment.

## Deploy (Vercel)

1. Import this repository in Vercel (`vercel.json` builds `pnpm --filter @safemonth/web build` -> `apps/web/dist` and routes `api/llm.ts`).
2. Add production URL(s) to Clerk **Allowed Origins / Redirect URLs**.
3. Set `ILMU_API_KEY`, `ILMU_API_URL`, `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ALLOW_FALLBACK=false`, `DAILY_CALL_QUOTA=60`, and `DAILY_ESCALATION_QUOTA=15` in Vercel Environment Variables.
4. Keep `DEV_BYPASS_AUTH` and `VITE_DEV_BYPASS_AUTH` unset or `false`.
5. Redeploy so Vite bakes `VITE_CLERK_PUBLISHABLE_KEY` into the frontend bundle.
6. Smoke test: open `/`, switch to **Sample mode** offline, then sign in with Clerk and run one Live check to verify `200` on `POST /api/llm`.

## Testing

Run `pnpm test` (`vitest run`) and `pnpm typecheck`. Verified locally at **`66` test files / `269` tests passing** (`pnpm typecheck` green), covering deterministic engine/normaliser/solver/wishlist/Mode B/counterfactual rules from [ENGINE_SPEC](docs/ENGINE_SPEC.md), AI parsers/grounding verifiers, proxy Clerk auth + Upstash quota enforcement, i18n keys, and SSR UI flows. Mocked unit/SSR tests do not test real-device audio/camera capture, live ILMU latency/accuracy (`eval/results.json` currently reflects a `mock` run over 30 synthetic fixtures: `[LIVE_EVAL_ACCURACY_PLACEHOLDER]`, `[LIVE_TOKEN_USAGE_PLACEHOLDER]`), or Playwright browser rendering.

## Limitations and roadmap

- **Mandarin (`zh`) & Tamil (`ta`) Beta:** UI notices tagged `sensitive` fall back to English (`sensitiveReviewed: false`), and live ILMU accuracy for `zh`/`ta` is not yet probed.
- **Device-local storage:** No cross-device sync, no bank/BNPL open-banking integration, and clearing browser site data removes plans unless backed up manually.
- **Illustrative estimates only:** Monte Carlo `P(green)` assumes simple monthly spending variance; SafeMonth is not financial or legal advice (users in distress are shown Malaysia's AKPK helpline).
- **Roadmap:** HiGHS WASM LP solver adapter, reviewed legal/privacy translations for `zh`/`ta`, and live-model eval runs on real redacted statements.

## Documentation

- [PRD](docs/PRD.md) · [Architecture](docs/ARCHITECTURE.md) · [Engine Spec](docs/ENGINE_SPEC.md) · [AI Spec](docs/AI_SPEC.md) · [Decisions](docs/DECISIONS.md) · [UI Spec](docs/UI_SPEC.md)
