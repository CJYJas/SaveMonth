# CLAUDE.md — SafeMonth (working title)

Read this first, every session. Details live in /docs; do not duplicate them here.

## What this is
A browser app that reads a user's instalment/BNPL plans from screenshots, builds a 12-month cash-flow view, and lets an AI agent answer "can I afford this?" and "fix my red month". Pitch: **the model proposes, code verifies, uncertainty decides when to ask the human.**

## Docs map
- docs/PRD.md — scope, demo script, out-of-scope list
- docs/ARCHITECTURE.md — components, trust boundaries, proxy, auth
- docs/TECH_STACK.md — pinned libraries and banned ones
- docs/AI_SPEC.md — model roles, schemas, verifiers, failure behaviour
- docs/ENGINE_SPEC.md — rules and hand-calculated test cases
- docs/TASKS.md — ordered slices with done-when criteria
- docs/DECISIONS.md — settled choices; do not reopen without asking

## Hard rules (never break)
1. `packages/core` is pure TypeScript: no model calls, no network, no UI/React imports, no Date.now()/Math.random() (inject clock and seeded RNG).
2. **Every number or verdict shown to the user comes from `core`.** The model never computes, rounds, or states a figure that has not been verified against `core`.
3. All money is **integer sen** (RM1.00 = 100). Never use floats for money.
4. API keys exist only in the proxy's environment variables. Never in browser code, never committed. Use `.env.example` for names only.
5. The proxy never logs request or response bodies. Do not add logging that includes user content.
6. Finances (plans, screenshots, schedules) are never sent to any server we own for storage. They go to the model provider only for the live AI call.
7. Test first: write the test from ENGINE_SPEC / AI_SPEC examples, watch it fail, then implement.
8. Run `pnpm test` and `pnpm typecheck` after every change. Do not report a slice done with failing tests.
9. One slice at a time (docs/TASKS.md). Commit after each slice. Do not start the next slice unprompted.
10. Do not add features, libraries, or files outside the current slice. If something seems missing from the spec, ask.

## Conventions
- TypeScript strict mode. Zod schemas in `packages/core/schemas.ts` are the source of truth for types.
- Model output is untrusted: parse with Zod, then run verifiers, before any use.
- Every model call goes through `packages/ai/provider.ts`. Never call a vendor SDK elsewhere.
- Error states are designed UI (clear message + manual form), never a blank screen or raw stack trace.
- Small files, small functions. Name tests after the case in the spec (e.g. `ENGINE-03`).

## Commands
- `pnpm dev` — web app
- `pnpm test` — all Vitest suites
- `pnpm typecheck`
- `pnpm eval` — run labelled screenshots through the reader and print metrics

## When unsure
Stop and ask. A wrong guess in the money logic is worse than a question.
