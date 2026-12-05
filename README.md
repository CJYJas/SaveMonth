# 🟢 SafeMonth

### See all your Malaysian BNPL and instalment plans stacked together over 12 months before a single tight month breaks your budget.

[🚀 Live Demo][SafeMonth Demo](https://savemonth.vercel.app/ "Open live web app") 
[🎥 Watch Demo]([YOUR_VIDEO_URL])

![AI](https://img.shields.io/badge/AI-YTL%20ILMU-16A34A?style=for-the-badge)
![Language](https://img.shields.io/badge/Language-TypeScript-3178C6?style=for-the-badge)
![Tests](https://img.shields.io/badge/Tests-277%20Passing-brightgreen?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Hackathon%20Project-blueviolet?style=for-the-badge)

---

## 📌 Quick Start for Judges

| | |
|---|---|
| 🌐 **Live Application** | [SafeMonth Demo](https://savemonth.vercel.app/ "Open live web app") |
| 🎬 **Demo Video** | [Watch the 2-minute demo]([YOUR_VIDEO_URL]) |
| 🧪 **Offline Sample** | Click **Try offline Sample mode** on the landing screen |
| 🔐 **Live AI Mode** | Sign in with Google or email via Clerk |
| 🌏 **Languages** | English, Bahasa Melayu, Simplified Chinese (Beta), Tamil (Beta) |

**Recommended:** Try Sample mode first. No login is required.

Explore the preloaded Malaysian BNPL plans (`Aisyah's plans`), test the 12-month timeline, simulate new purchases and experience the AI features.

Sample mode runs entirely in memory. Your changes will not be permanently saved.

Live mode uses real ILMU models and includes:
- 60 AI calls per day per user.
- 15 escalation calls per day per user.

---

# 💡 The Problem

Malaysians increasingly use Buy Now, Pay Later (BNPL) services and instalment plans.

SPayLater, Atome, Grab PayLater, telco contracts and credit cards each have their own payment schedules.

The problem?

**Every individual purchase looks affordable. But overlapping commitments can make an entire salary month financially stressful.**

A person may have enough money for each instalment separately, yet struggle when multiple payments arrive in the same month.

SafeMonth addresses this problem by bringing all commitments together into one deterministic 12-month financial timeline.

**One timeline. Every commitment. Twelve months of visibility.**

---

# ✨ Key Features

## 1. Multi-Modal BNPL Intake

Add financial commitments without manually entering every field.

| Input Method | Capability |
|---|---|
| 🎙️ Voice | English, Bahasa Melayu, Manglish, Chinese and Tamil |
| 💬 Text | Natural-language plan descriptions |
| 📸 Screenshots | Upload up to 4 BNPL bills simultaneously |
| 📦 Batch | Parse up to 6 plans in one request |

**AI extraction safeguards:**
- `parseIntent` and `parseIntents` handle natural-language intake.
- `extractPlanBatch` uses 3-sample self-consistency and duplicate detection.
- Extracted fields link to their verbatim `sourceText` spans.
- A Value-of-Information (VOI) clarification chip is shown when necessary.
- Every plan requires explicit user confirmation through `ConfirmPlanCard`.

AI extracts the information. Users remain in control of what gets saved.

## 2. 12-Month Stacking Timeline

SafeMonth combines every confirmed financial commitment into one 12-month schedule.

### Monthly Financial Status

| Status | Meaning |
|---|---|
| 🟢 Green | Financial buffer remains intact |
| 🟠 Amber | Available cash falls below the desired buffer |
| 🔴 Red | Negative monthly cash flow |

### Introducing `Room`

`Room` represents the exact monthly cash headroom after accounting for financial commitments.

It also supports spending-reduction counterfactuals.

For example:

> Reducing spending by RM100 in January makes the month green.

### Monte Carlo Forecast

SafeMonth estimates the probability of remaining financially green using:

- 5,000 seeded Monte Carlo trials.
- Background Web Worker execution.
- Deterministic financial calculations.

The result is displayed as `P(green)`.

## 3. What-If Simulator & Fix My Red Month Agent

Before making another purchase, users can simulate its impact on their future cash flow.

**Supported scenarios:**
- Cash purchases.
- 3-month instalments.
- 6-month instalments.
- 12-month instalments.

Users can also provide natural-language constraints:

- `Cash only`
- `Keep RM200 spare`
- Monthly outflow caps.

The Fix My Red Month Agent suggests verified spending adjustments and restructuring options.

**Important:** AI cannot invent, modify or override the financial figures calculated by the deterministic engine.

## 4. Wishlist Optimiser

Planning multiple purchases simultaneously can be difficult.

The Wishlist Optimiser evaluates up to **5 desired purchases** together using deterministic branch-and-bound search.

Features include:
- Optimal purchase timeline.
- Monthly affordability verification.
- Exact closest-miss shortfalls for purchases that do not fit.
- `"Preview, nothing saved"` comparison strip.

Users can explore different purchasing combinations without modifying their saved financial plans.

## 5. I'm Behind: Financial Catch-Up Assistant

Help users understand their overdue commitments and explore possible recovery options.

Available at `/app/behind`.

Features include:
- Overdue payment triage.
- Catch-up schedule planning.
- Malaysia's AKPK helpline notice.
- BNPL late-fee term scanning.
- Restructuring and hardship letter drafting in English or Bahasa Melayu.

### T&C Fee Scanner

Users can paste BNPL terms and conditions for late-fee analysis.

The system extracts relevant clauses with verbatim quote verification.

Unverified clauses and amounts are rejected.

---

# 🤖 How ILMU AI Powers SafeMonth
## The Core Trust Rule

> **The model proposes. Deterministic TypeScript computes and verifies every RM figure.**

SafeMonth uses YTL AI Labs' ILMU models for natural-language understanding, voice recognition, screenshot extraction and financial assistance.

However, financial calculations are never delegated to the language model.

All monetary calculations are handled by `@safemonth/core` using integer sen.

`RM 1.00 = 100 sen`

Every AI-generated explanation passes `verifyExplanationGrounding` against verified engine outputs.

If the explanation fails verification, SafeMonth falls back to a deterministic code template.

## ILMU Model Responsibilities

| Model | Responsibility |
|---|---|
| `ilmu-asr-v4.2` | Speech-to-text |
| `ilmu-vision-v1.3` | BNPL screenshot extraction |
| `ilmu-glm-5.3-flash` | Text parsing, agents and letter drafting |
| `ilmu-glm-5.3` | T&C fee analysis and complex reasoning escalation |
| `ilmu-mini-v3.3` | Natural-language constraint mapping |

### 🔍 Detailed AI Guardrails

| Model | Hard Guardrails |
|---|---|
| `ilmu-asr-v4.2` | Cannot invent plans, guess amounts or auto-save data |
| `ilmu-vision-v1.3` | Cannot compute totals, bypass `ConfirmPlanCard` or save images |
| `ilmu-glm-5.3-flash` | Cannot output unverified RM figures, modify saved plans or send emails |
| `ilmu-glm-5.3` | Cannot fabricate clauses; unverified quotes and amounts are rejected |
| `ilmu-mini-v3.3` | Cannot silently drop ununderstood phrases or alter solver mathematics |

---

# 🏗️ System Architecture

SafeMonth follows a local-first architecture.

Financial schedules and calculations remain in the browser, while authenticated AI requests are routed through a server-side proxy.

```mermaid
flowchart LR
    subgraph Browser["Browser - Local First"]
        UI["React + Vite UI"]
        Core["@safemonth/core"]
        Workers["Web Workers"]
        IDB[("IndexedDB + WebCrypto")]

        UI <--> Core
        UI <--> Workers
        UI <--> IDB
    end

    subgraph Server["Vercel Serverless Proxy"]
        Auth["Clerk JWT Auth"]
        Quota["Upstash Redis"]
        Router["AI Gateway + Grounding Guard"]

        Auth --> Quota --> Router
    end

    ILMU["YTL AI Labs ILMU API"]

    UI -->|"POST /api/llm"| Auth
    Router -->|"Server-side API Key"| ILMU
```

## Architecture Breakdown

### 1. Browser Layer

**React + Vite UI**

Provides the multilingual user interface.

**@safemonth/core**

Responsible for:
- Integer-sen financial calculations.
- Monthly cash-flow schedules.
- Counterfactual calculations.
- Wishlist optimisation.
- Financial verification.

**Web Workers**

Runs computationally intensive tasks separately from the main UI thread:
- 5,000-trial Monte Carlo forecasting.
- Branch-and-bound wishlist optimisation.

**IndexedDB + WebCrypto**

Stores confirmed plans and schedules locally for signed-in users, with optional AES-GCM passphrase encryption.

Sample mode operates entirely in memory.

### 2. Server Layer

**Vercel Serverless Proxy (`/api/llm`)**

Acts as the gateway between the browser and ILMU API.

**Clerk**

Verifies user authentication using JWTs.

**Upstash Redis**

Enforces per-user daily AI quotas.

**AI Gateway & Grounding Guard**

Routes AI requests and validates explanations against deterministic engine outputs.

### 3. AI Layer

**YTL AI Labs ILMU API**

Provides the models used for speech recognition, vision extraction, natural-language understanding, constraint mapping and complex reasoning.

ILMU API keys are kept strictly on the server.

---

# 🔒 Privacy & Security

SafeMonth is designed around local-first financial data handling.

| Security Measure | Implementation |
|---|---|
| Local financial storage | Browser IndexedDB |
| Optional encryption | AES-GCM passphrase encryption |
| Authentication | Clerk JWT |
| API key protection | Server-side only |
| Rate limiting | Upstash Redis |
| Financial verification | Deterministic TypeScript engine |
| AI explanation validation | `verifyExplanationGrounding` |
| Logging | Metadata only, no financial payloads or screenshots |
| Sample mode | In-memory only |

**Zero Client Secrets:** ILMU API keys never enter the client-side application.

**User Control:** Extracted financial information must be explicitly confirmed before saving.

---

# 💻 Technology Stack

### Frontend

![Frontend Stack](https://skillicons.dev/icons?i=react,ts,vite,tailwind)

### Backend & Infrastructure

![Backend Stack](https://skillicons.dev/icons?i=nodejs,vercel,redis,git,github)

### AI & Data Processing

| Technology | Usage |
|---|---|
| React | Frontend interface |
| Vite | Development and build tooling |
| TypeScript | Application and deterministic financial logic |
| Tailwind CSS | UI styling |
| Zod | Schema validation |
| Clerk | Authentication |
| Upstash Redis | Rate limiting |
| Vercel | Deployment and serverless proxy |
| IndexedDB | Local financial data storage |
| Web Workers | Background computation |
| Vitest | Automated testing |
| YTL ILMU | AI model integration |

---

# 🧪 Testing & Verification

SafeMonth prioritises deterministic correctness and AI reliability.

![Test Files](https://img.shields.io/badge/Test%20Files-67-blue?style=for-the-badge)
![Tests](https://img.shields.io/badge/Tests-277%20Passing-brightgreen?style=for-the-badge)
![AI Evaluation](https://img.shields.io/badge/AI%20Evaluation-30%20Cases-purple?style=for-the-badge)

### Automated Test Coverage

- Integer-sen schedule mathematics.
- Counterfactual `Room` boundaries.
- Branch-and-bound wishlist optimisation.
- Pseudo-plan verification.
- Mode B catch-up plans.
- AI prompt prefix stability.
- Number-grounding rejection.
- Clerk and Upstash proxy gates.
- 360px multilingual UI rendering.

### Verification Commands

```bash
pnpm test
pnpm typecheck
pnpm eval
pnpm probe:ilmu
```

| Command | Purpose |
|---|---|
| `pnpm test` | Runs 67 test files / 277 tests |
| `pnpm typecheck` | Strict TypeScript checks across all 5 packages |
| `pnpm eval` | Runs 30-case AI intake and grounding evaluation |
| `pnpm probe:ilmu` | Tests ILMU model capabilities across EN, MS, ZH and TA |

### AI Evaluation Suite

The 30-case evaluation suite covers AI intake and number grounding.

It is designed to check whether AI-extracted information and explanations remain consistent with the expected financial data and deterministic engine outputs.

---

# ⚙️ Getting Started

## Prerequisites

- Node.js 20+
- pnpm 12.23.0 via Corepack

## Installation

```bash
pnpm install

cp .env.example .env
```

For PowerShell:

```powershell
copy .env.example .env
```

Start the development environment:

```bash
pnpm dev
```

This starts the web application and local `/api/llm` middleware.

## Environment Variables

| Variable | Scope | Description |
|---|---|---|
| `ILMU_API_KEY` | Server | YTL AI Labs ILMU API key |
| `ILMU_API_URL` | Server | ILMU API base URL (`https://api.ilmu.ai/v1`) |
| `CLERK_SECRET_KEY` | Server | Clerk secret key |
| `VITE_CLERK_PUBLISHABLE_KEY` | Browser | Clerk publishable key |
| `UPSTASH_REDIS_REST_URL` | Server | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Server | Upstash Redis token |
| `DAILY_CALL_QUOTA` | Server | Total daily AI call limit |
| `DAILY_ESCALATION_QUOTA` | Server | Daily escalation call limit |
| `ALLOW_FALLBACK` | Server | Optional OpenRouter text fallback |
| `DEV_BYPASS_AUTH` | Local only | Local development authentication bypass |
| `VITE_DEV_BYPASS_AUTH` | Local only | Frontend development authentication bypass |

**Security:** Never commit `.env` or expose server-side API keys in frontend code.

---

# 🌏 Multilingual Support

SafeMonth is designed for Malaysian users with different language preferences.

| Language | Code | Support |
|---|---|---|
| English | `en` | Full |
| Bahasa Melayu | `ms` | Full |
| Simplified Chinese | `zh` | Beta |
| Tamil | `ta` | Beta |

Mandarin and Tamil legal/privacy notices currently fall back to English until reviewed.

Live model accuracy for these languages is gated behind `pnpm probe:ilmu`.

---


