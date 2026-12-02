# SafeMonth

A browser-first instalment and BNPL cash-flow planner where **the model proposes, code verifies, and uncertainty decides when to ask the human**.

## Quick Commands
- `pnpm dev` — start the Vite web app (plus local `POST /api/llm` dev middleware)
- `pnpm test` — run all Vitest suites
- `pnpm typecheck` — run strict TypeScript checks across all workspace packages
- `pnpm eval` — evaluate reader & agent benchmarks across `/eval/screenshots`

## Run live mode locally

1. Copy `.env.example` to `.env` at the repository root (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
2. Fill in your credentials in `.env`:
   - **Browser (`VITE_*` only):**
     - `VITE_CLERK_PUBLISHABLE_KEY` — Clerk publishable key
   - **Server proxy (`.env` / Node only, never sent to browser):**
     - `CLERK_SECRET_KEY` — Clerk secret key for JWT verification
     - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` — Upstash Redis REST credentials for daily quota enforcement (`DAILY_CALL_QUOTA=60`)
     - `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (plus optional `OPENROUTER_FALLBACK_MODEL`, `OPENROUTER_MODEL_READER`, and `OPENROUTER_CAP_*` flags)
3. Start the dev server:
   ```bash
   pnpm dev
   ```
   Vite serves the React app and mounts `POST /api/llm` in Node using `handleLlm` with real Clerk JWT verification, Upstash Redis quota enforcement, and OpenRouter routing (no auth bypass).
4. Open the app in your browser, select **Live mode**, sign in with Clerk, and run a live plan extraction or what-if query.

*(Without `.env`, the app starts cleanly in offline **Sample mode**, running the full demo with no login or network calls.)*

## Deploy

This repository is configured for **Vercel** via [vercel.json](./vercel.json):

- **Install Command:** `pnpm install`
- **Build Command:** `pnpm --filter @safemonth/web build`
- **Output Directory:** `apps/web/dist`
- **Serverless Function:** [api/llm.ts](./api/llm.ts) (Node.js runtime, max duration 30s) wraps `handleLlm` from `apps/api/src/llm.ts`.

Before deploying, configure all variables from `.env.example` in your Vercel Project Environment Variables:
- Mark `CLERK_SECRET_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, and related server variables for server/functions only.
- Set `VITE_CLERK_PUBLISHABLE_KEY` for the Vite frontend build.
- **WARNING: NEVER set `VITE_DEV_BYPASS_AUTH` or `DEV_BYPASS_AUTH` in Vercel** (or any production environment). Production builds ignore `VITE_DEV_BYPASS_AUTH` at compile time (`import.meta.env.DEV === false`), and the deployed serverless endpoint (`api/llm.ts`) always enforces Clerk JWT verification.

## Evaluation & Real Screenshots

`pnpm eval` writes results to `eval/results.json`, and the in-app **Eval Summary** slide reads from that report. Both `eval/results.json` and the eval slide prominently label whether the run was **`mock`** (`MOCK RUN` — simulated providers) or **`live`** (`LIVE RUN` — real OpenRouter inference), alongside `datasetBreakdown` (`synthetic` vs `real` screenshot counts).

- Run offline mock evaluation: `pnpm eval -- --mock`
- Run live reader evaluation (uses `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` from `.env`): `pnpm eval`

### Adding real screenshots

1. Put your real BNPL or instalment screenshot images (`.png`, `.jpg`, `.jpeg`, or `.webp`) in `eval/screenshots/` (for example `eval/screenshots/real-01.png`).
2. Add an entry for each image to `eval/labels.json` with `synthetic: false` and one of the supported condition tags (`"clean"`, `"blurry"`, `"cropped"`, `"Malay"`, or `"mixed"`):
   ```json
   {
     "id": "REAL-01",
     "imagePath": "screenshots/real-01.png",
     "synthetic": false,
     "condition": "cropped",
     "ocrText": "",
     "groundTruth": {
       "name": "SPayLater Phone",
       "monthlyAmountSen": 25000,
       "remainingInstalments": 6,
       "firstDueMonth": "2027-01"
     }
   }
   ```
   (`monthlyAmountSen` is integer sen; `firstDueMonth` uses `YYYY-MM`; `ocrText` can be `""` because `live` mode sends the image file directly.)
3. Run `pnpm eval` with `.env` configured to update `eval/results.json` as a `"live"` run.
