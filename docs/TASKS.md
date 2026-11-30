# TASKS

Work one slice at a time. Done = all "done when" items pass, `pnpm test` and `pnpm typecheck` green, committed. Do not start the next slice without being asked.

## Slice 0 — Scaffold
pnpm workspace with `core`, `ai`, `web`, `api`, `eval`; Vitest, strict TS, `.env.example`, CI-less `pnpm test`.
Done when: `pnpm test` runs (even with one placeholder test) and `pnpm dev` shows a blank page.

## Slice 1 — Schemas and normaliser (core)
Zod schemas for Setup, Plan, Purchase, Constraint. Normaliser per NORM cases in ENGINE_SPEC.
Done when: NORM-01 to NORM-09 pass; ambiguous formats are rejected, never guessed.

## Slice 2 — Schedule and engine (core)
`buildSchedule` per ENGINE_SPEC.
Done when: ENGINE-01 to ENGINE-12 pass; function is pure (ENGINE-11).

## Slice 3 — Manual form → 12-month view (web)
Setup form, plan form, 12-month red/amber/green view. No model, no auth.
Done when: Fixture F entered by hand shows the ENGINE-03 statuses. This is the first demoable app.

## Slice 4 — Local persistence (web)
IndexedDB via `idb`; reload restores setup and plans; optional passphrase encryption; "clear my data" button.
Done when: reload keeps data; wrong passphrase fails safely; clear removes everything.

## Slice 5 — Auth and proxy protection (api + web)
Clerk sign-in; `/api/llm` verifies token, reads user ID from the verified token, enforces quota via Upstash, logs metadata only. Sample mode works without login.
Done when: unauthenticated call returns 401; over-quota returns 429; spoofed user ID in body is ignored; no bodies in logs (verify by inspection).

## Slice 6 — Provider interface and reader (ai)
`provider.ts`, ILMU and fallback adapters, 3-sample reader, agreement scoring, arithmetic check, VOI question, manual-form fallback. Mock provider for tests.
Done when: with a mock provider, scripted disagreement produces exactly one question on the highest-impact field; two failures open the manual form.

## Slice 6b — Proxy + OpenRouter wiring (api + web)
Wire `apps/api` upstream to the OpenRouter adapter and add browser `ProxyProvider` in `apps/web` / `packages/ai`, with one end-to-end test against a fake upstream.
Done when: live `POST /api/llm` routes through the OpenRouter adapter with server env keys and browser `ProxyProvider` passes an end-to-end test against a fake upstream.

## Slice 7 — Confirm card (web)
Side-by-side with original, flagged fields highlighted, cannot confirm with flagged fields unresolved, privacy line at upload.
Done when: flagged plan cannot reach the engine without the user changing or explicitly accepting each flagged field.

## Slice 8 — Agent: natural-language what-if (ai + web)
Orchestrator, tools `get_schedule` and `simulate_purchase`, number-grounding check, template fallback.
Done when: "Can I buy a RM3,000 laptop in March?" on fixture F yields ENGINE-04 numbers; a mock model stating a wrong figure is rejected.

## Slice 9 — Fix my red month (ai + web)
Add `move_purchase`, `prepay_plan`; orchestrator re-verifies proposals; trace UI with rejected candidates and reasons.
Done when: on ENGINE-04, moving the cash purchase (ENGINE-06) and prepaying (ENGINE-07) are rejected with reasons; instalment n=6 (ENGINE-05) is shown as verified.

## Slice 10 — Constraints and option search
Constraint parser with chips for confirmation; `solver.ts` per SOLVE cases.
Done when: SOLVE-01 to SOLVE-03 pass; unparsed phrases are listed, not dropped.

## Slice 11 — Monte Carlo
Seeded simulation in a Web Worker; P(green) per month on the 12-month view.
Done when: MC-01 and MC-02 pass; UI stays responsive.

## Slice 12 — Eval script
`pnpm eval` per AI_SPEC. Labelled set in `/eval/screenshots`.
Done when: prints accuracy per condition, calibration table, risk–coverage, rejection and hallucination rates; writes `eval/results.json`.

## Slice 13 — Sample mode and demo polish
Precomputed sample path with no auth and no model; rehearsal script from PRD; designed error states.
Done when: full demo runs with network off.

## Slice 14 — Stretch: fee flags, drafter
Per AI_SPEC roles 4 and 5.
Done when: quote and figure verifiers reject fabricated clauses; full clause displayed with condition.

## Slice 15 — Stretch: voice input, LP solver, Mode B
Only if ahead of schedule.
