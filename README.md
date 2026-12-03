# SafeMonth

**See all your Malaysian BNPL and instalment plans stacked together over 12 months before a single tight month breaks your budget.**

Malaysians juggling SPayLater, Atome, Grab PayLater, telco contracts, and credit cards see separate bills in separate apps—so every plan looks affordable on its own. Two or three overlapping instalments can silently drain a single salary month.

SafeMonth combines every commitment onto one deterministic 12-month timeline and mathematically verifies every RM figure before showing it.

---

## Quick Start for Judges

- **Live App:** `[YOUR_VERCEL_URL]`
- **2-Minute Demo Video:** `[YOUR_VIDEO_URL]`
- **Instant Offline Demo (No Login Required):** Click **"Try offline Sample mode"** on the landing screen (or toggle **Sample** in the header) to explore with preloaded Malaysian plans (`Aisyah's plans`) and simulated AI responses. Changes in Sample mode stay strictly in memory.
- **Live Mode (Real ILMU Models):** Sign in with Google or email via Clerk (or use `[JUDGE_LOGIN_EMAIL]` / `[JUDGE_LOGIN_PASSWORD]`). Live mode includes `60` AI calls/day and `15` escalation calls/day per user.
- **Languages:** Full support in **English (`en`)** and **Bahasa Melayu (`ms`)**, plus **Beta** support in **Simplified Chinese (`zh`)** and **Tamil (`ta`)** *(legal/privacy notices safely fall back to English while unreviewed)*.

---

## Key Capabilities

### 1. Multi-Modal BNPL Intake (Voice, Text, Batch & Screenshots)

- Speak or type in English, Bahasa Melayu, Manglish, Chinese, or Tamil (`parseIntent` / `parseIntents` for up to 6 plans at once).
- Upload up to **4 BNPL bill screenshots** simultaneously (`extractPlanBatch` with 3-sample self-consistency and duplicate detection).
- Every extracted field links to its verbatim `sourceText` span, asks a single Value-of-Information (VOI) clarifying chip if needed, and requires explicit user confirmation (`ConfirmPlanCard`) before saving.

### 2. 12-Month Stacking Timeline, `Room` & Monte Carlo Forecast

- Classifies every month as:
  - **Green:** Buffer intact.
  - **Tight / Amber:** Below buffer.
  - **Shortfall / Red:** Negative cash flow.
- Shows exact monthly cash headroom (**`Room`**) and spending-reduction counterfactuals ("RM100 less spending in January makes it green").
- Estimates the probability of staying green (`P(green)`) via **5,000 seeded Monte Carlo trials** running in a background Web Worker.

### 3. What-If Simulator & "Fix My Red Month" Agent

- Evaluates new purchases across cash and 3/6/12-month instalments while respecting natural-language rules (`cash only`, `keep RM200 spare`, monthly outflow caps).
- Suggests verified spending adjustments or restructuring options—never letting the AI invent or alter plan numbers.

### 4. Wishlist Optimiser (`/app/wishlist`)

- Plans up to **5 desired purchases** together using a deterministic branch-and-bound search in a Web Worker.
- Displays the optimal timeline, exact closest-miss shortfalls for items that don't fit, and a `"Preview, nothing saved"` comparison strip.

### 5. "I'm Behind" Triage, T&C Fee Scanner & Restructuring Letters

- Plans overdue catch-up schedules on `/app/behind` with Malaysia's **AKPK** helpline notice.
- Scans pasted BNPL terms for late fees with verbatim quote verification and drafts editable hardship/restructuring letters in English or Bahasa Melayu.

---

## How ILMU AI Is Used (Zero Hallucinated Numbers)

**Core Trust Rule:** *The model proposes; deterministic TypeScript (`@safemonth/core`) computes and verifies every RM figure in integer sen (`RM 1.00 = 100 sen`).*

Every AI explanation passes a strict number-grounding check (`verifyExplanationGrounding`) against engine outputs—or falls back to a deterministic code template.

| ILMU Model | Role | Runtime Responsibility | Hard Guardrails |
| :--- | :--- | :--- | :--- |
| **`ilmu-asr-v4.2`** | Speech-to-Text | Transcribes Malaysian voice & Manglish recordings via `/api/llm` | Cannot invent plans, guess amounts, or auto-save data |
| **`ilmu-vision-v1.3`** | Screenshot Reader | Extracts plan details from up to 4 BNPL screenshots using 3-sample consensus | Cannot compute totals, bypass `ConfirmPlanCard`, or save images |
| **`ilmu-glm-5.3-flash`** | Text Reader, Agent & Drafter | Parses text/batch/wishlist inputs, calls verified simulation tools, drafts ≤2-sentence explanations & letters | Cannot output unverified RM figures, modify saved plans, or send emails |
| **`ilmu-glm-5.3`** | T&C Fee Analyst & Escalation | Extracts late-fee clauses with verbatim quote checks; handles complex reasoning retries | Cannot fabricate clauses; unverified quotes/amounts are rejected |
| **`ilmu-mini-v3.3`** | Constraint Mapper | Converts phrases (`"cash only"`, `"keep RM200 spare"`) into validated rule chips | Cannot silently drop ununderstood phrases or alter solver math |

---

## System Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser (Local-First & Offline-Capable)"]
        UI["React + Vite UI<br/>(EN / MS / ZH / TA)"]
        Core["@safemonth/core<br/>(Integer-Sen Engine, Counterfactuals, Wishlist)"]
        Workers["Web Workers<br/>(Monte Carlo 5k & Branch-and-Bound)"]
        IDB[("IndexedDB + WebCrypto<br/>(Signed-In Users Only)")]

        UI <--> Core
        UI <--> Workers
        UI <--> IDB
    end

    subgraph Server["Vercel Serverless Proxy (/api/llm)"]
        Auth["Clerk JWT Auth"]
        Quota["Upstash Redis<br/>(Daily Rate Limits)"]
        Router["AI Gateway &<br/>Grounding Guard"]

        Auth --> Quota --> Router
    end

    ILMU["YTL AI Labs<br/>ILMU API"]

    UI -- "POST /api/llm (Bearer JWT)" --> Auth
    Router -- "Server-Side API Key" --> ILMU
```

### Local-First Privacy

Setup, confirmed plans, and schedules stay in the browser's IndexedDB (with optional AES-GCM passphrase encryption) for signed-in users.

Sample mode runs purely in memory.

### Zero Client Secrets

ILMU API keys live strictly on the server. `/api/llm` verifies the Clerk JWT first, enforces per-user daily quotas via Upstash Redis, and logs metadata only (never financial payloads or screenshots).

---

## Run Locally

### Prerequisites

- Node.js 20+
- pnpm (12.23.0 via Corepack)

### Installation

```bash
pnpm install

cp .env.example .env   # PowerShell: copy .env.example .env

pnpm dev               # Starts web app + local /api/llm middleware
```

### Environment Variables

| Variable | Scope | Description |
| :--- | :--- | :--- |
| `ILMU_API_KEY`, `ILMU_API_URL` | Server | YTL AI Labs ILMU API key and base URL (`https://api.ilmu.ai/v1`) |
| `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY` | Server / Browser | Clerk authentication keys |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Server | Upstash Redis credentials for daily user quotas |
| `DAILY_CALL_QUOTA`, `DAILY_ESCALATION_QUOTA` | Server | Per-user daily limits (defaults: 60 total / 15 escalation) |
| `ALLOW_FALLBACK` | Server | Optional OpenRouter text fallback (false by default) |
| `DEV_BYPASS_AUTH`, `VITE_DEV_BYPASS_AUTH` | Local Dev Only | Bypass login locally (false by default, stripped in production builds) |

---

## Testing & Verification

```bash
pnpm test        # 67 test files / 277 tests passing (Vitest)

pnpm typecheck   # Strict TypeScript check across all 5 packages

pnpm eval        # Runs 30-case AI intake & grounding evaluation suite

pnpm probe:ilmu  # Probes ILMU model capabilities across EN, MS, ZH, TA
```

### Automated Coverage

**67 test files / 277 tests** covering:

- Integer-sen schedule math.
- Counterfactual Room boundaries.
- Branch-and-bound wishlist optimisation and pseudo-plan verification.
- Mode B catch-up plans.
- AI prompt prefix stability.
- Number-grounding rejection.
- Clerk/Upstash proxy gates.
- 360px multilingual UI rendering.

---

## Known Limitations & Roadmap

### Current Limitations

- **Mandarin (`zh`) & Tamil (`ta`) Beta:** Legal/privacy notices default to English until reviewed, and live ILMU accuracy for zh/ta is gated behind `probe:ilmu`.

### Roadmap

- HiGHS WASM LP solver backend.
- Reviewed legal translations for zh/ta.
- Optional spoken verdict readouts via `ilmu-tts-v2.1`.

---

## Real User Validation

**User Feedback:**

> "[Insert quote or summary from your Dec 4–5 user testing session]"

**Iteration Shipped:**

> "[Insert concrete UI/flow adjustment made from user feedback]"

---

## Built With

Built using **Antigravity** and **ILMUcode**, powered by YTL AI Labs' ILMU models.

### AI Models

- `ilmu-asr-v4.2`
- `ilmu-vision-v1.3`
- `ilmu-glm-5.3-flash`
- `ilmu-glm-5.3`
- `ilmu-mini-v3.3`

### Technology Stack

- React
- Vite
- Tailwind CSS
- TypeScript
- Zod
- Clerk
- Upstash Redis
- Vercel
- Vitest

---

## Detailed Specifications

- PRD
- Architecture
- Engine Spec
- AI Spec
- UI Spec
- Decisions

