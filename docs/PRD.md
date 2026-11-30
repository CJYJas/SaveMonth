# PRD — SafeMonth (working title)

## One-line pitch
An AI that can't lie about your money: it reads your instalment plans, shows 12 months of cash flow, and fixes red months, and every claim it makes is checked by deterministic code.

## User
Salaried Malaysian adults juggling several instalment, BNPL, and card payment plans who can't see how they stack up month to month. Inputs may be English, Bahasa Malaysia, or mixed.

## Problem
Plans are scattered across apps and cards. People don't notice a tight month until it arrives, and generic chatbots give confident but unverified arithmetic.

## Core loop (must work)
Setup → add plans (screenshot/text) → confirm → 12-month view → ask a what-if → red month → "Fix it" → verified fix.

## Demo script (3 minutes)
1. (0:00) Landing, privacy line, choose Live mode.
2. (0:20) Enter income and fixed costs (natural language works).
3. (0:40) Upload two plan screenshots. Show reader extraction, flagged field, the single question, confirm card next to the screenshot.
4. (1:15) 12-month view appears with P(stays green) per month.
5. (1:30) Type: "Can I buy a RM3,000 laptop in March?" Agent calls the engine, March turns red.
6. (1:50) Press **Fix it**. Show the reasoning trace: candidates tried, rejected ones (with why), verified fix.
7. (2:20) Add constraint: "no new instalments, keep savings untouched." Solver re-plans.
8. (2:40) Evaluation slide: accuracy, calibration curve, verifier rejection rate.
9. (2:55) Close: "The model proposes. The code verifies."
Backup: Sample mode runs the whole flow without model or login.

## In scope
- Reader with 3-sample self-consistency and per-field confidence
- Normaliser, arithmetic check, confirm card, value-of-information question
- Engine, 12-month schedule, red/amber/green
- Agent with engine tools: what-if and fix-my-red-month with trace
- Natural-language constraints + search over options
- Monte Carlo P(green)
- Auth (identity only) + per-user quota on the proxy
- Local persistence (IndexedDB), sample mode, eval script
- Fee flags and issuer letter drafter (build last)

## Out of scope
- Server-side storage of plans, screenshots, or schedules
- Bank account linking or any open-banking integration
- Multi-currency, multi-user households, notifications
- Credit scoring or financial advice claims
- Native mobile apps
- A second, different reader model (self-consistency replaces it)

## Success criteria
- Core loop runs end to end in Live mode and in Sample mode
- Engine passes all cases in ENGINE_SPEC
- Eval reports extraction accuracy per condition and calibration
- Zero model-stated figures reach the UI without passing the number-grounding check

## Risks
- ILMU capabilities unconfirmed (image, JSON, tool calling): verify 26–30 Nov, keep fallback provider
- Login failure on stage: Sample mode needs no auth
- Scope: build in TASKS.md order; core loop first
