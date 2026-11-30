# TECH_STACK

Pin versions when scaffolding (record them in package.json). Use pnpm workspaces.

| Layer | Use | Do NOT use |
|---|---|---|
| Language | TypeScript (strict) | JavaScript files, `any` |
| Monorepo | pnpm workspaces | Nx, Turborepo (not needed) |
| Frontend | Vite + React + Tailwind | Next.js, CSS-in-JS libs |
| State | React state + small store (Zustand if needed) | Redux |
| Schemas | Zod | Yup, hand-rolled validation |
| Tests | Vitest | Jest |
| Local persistence | `idb` (IndexedDB) + WebCrypto | localStorage for plans |
| Simulation | Web Worker | Blocking the main thread |
| Option search | Own enumerator in `core/solver.ts` | LP library in v1 (stretch: HiGHS WASM) |
| Auth | Clerk (identity only) | Rolling our own auth; mixing providers |
| Proxy | Vercel Functions (Node runtime) | A long-running server |
| Quota store | Upstash Redis (REST) | A database for finances |
| Voice | Browser Web Speech API | Paid STT unless Malay fails badly |
| Model config & SDKs | `packages/ai/src/models.config.ts` + adapters only inside `packages/ai/providers/*` | Model names in logic files, direct vendor calls elsewhere, LangChain or any model framework |
| Eval | Node script in `/eval` (`pnpm eval`, `pnpm probe:ilmu`) | Notebooks as the only record |

## Repo layout
```
/packages
  /core   normaliser.ts schedule.ts engine.ts solver.ts montecarlo.ts schemas.ts validators/ *.test.ts
  /ai     models.config.ts provider.ts providers/ reader.ts agent.ts constraints.ts fees.ts drafter.ts prompts/
/apps
  /web    auth/ storage/ sample/ components/
  /api    llm.ts middleware/verifyToken.ts middleware/quota.ts
/eval     screenshots/ labels.json run.ts probeIlmu.ts
/data     fee-knowledge-base.json sample-plans.json
/docs
```

## Environment variables (names only; see .env.example)
Proxy only: `ILMU_API_KEY`, `ILMU_API_URL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `ALLOW_FALLBACK`, `CLERK_SECRET_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `DAILY_CALL_QUOTA`, `DAILY_ESCALATION_QUOTA`.
Browser: `VITE_CLERK_PUBLISHABLE_KEY` only.

## Constraints
- `packages/core` may depend only on `zod`.
- `eval` imports `core` and `ai` directly, with no auth.
