# DECISIONS

Settled. Do not reopen without asking the owner. Add new entries at the bottom.

| # | Decision | Reason |
|---|---|---|
| D1 | TypeScript everywhere | One language, shared types, agent-friendly |
| D2 | Money is integer sen | Avoids float errors in the one place they matter |
| D3 | Model proposes, code verifies | Core trust story; judges will ask "why trust AI with money?" |
| D4 | Engine, validators, agent loop run in the browser | Server never needs the user's finances |
| D5 | Serverless proxy only holds keys, verifies login, enforces quota | Smallest honest backend |
| D6 | Auth = Level 2 (Clerk): identity only, no finances stored | Per-user quota without breaking the privacy claim |
| D7 | Plans persist in IndexedDB on the device, optional passphrase encryption | Return visits without server storage |
| D8 | Sample mode needs no auth and no model | Demo-safe |
| D9 | Reader uses 3-sample self-consistency, not two different models | Cheaper, gives a calibration story |
| D10 | Provider interface is swappable (ILMU primary, fallback second) | ILMU capabilities unconfirmed until onboarding |
| D11 | Option search is exhaustive enumeration with constraint filtering in v1 | Option space is small and discrete; exact and easy to test. LP (HiGHS WASM) is a stretch behind the same interface |
| D12 | Currency is MYR only | Scope |
| D13 | Privacy wording: "We store your sign-in details. Plans and screenshots stay on your device; screenshots are sent to our AI provider to be read and are not saved by us." | Must stay literally true |
| D14 | Proxy runs on Vercel Functions (Node runtime) via framework-agnostic `handleLlm(req, deps)` with a thin Vercel wrapper | Keeps proxy testable and decoupled from Vercel SDK; order: verify token → quota check → upstream → increment on success only (Redis failure → 503 for live AI only) |
| D15 | *(Superseded by D17–D20)* Historically OpenRouter was primary until ILMU credentials arrived | Kept in history for context |
| D16 | Server provider adapters (`packages/ai/src/providers/*`) are exported only via `@safemonth/ai/server` and never read `process.env` (keys passed in). Browser code must not import `@safemonth/ai/server`. | Guarantees API keys and server adapters stay out of browser bundles |
| D17 | ILMU (`https://api.ilmu.ai/v1`) is primary for all 6 roles (`reader`, `agent`, `constraints`, `fees`, `drafter`, `transcribe`); all ILMU model names, default-`false` capability flags, and dated estimated price table live exclusively in `packages/ai/src/models.config.ts`. | Single config file; zero model names in logic; capability flags gate unverified calls explicitly (`"capability not verified"`) instead of silent skips |
| D18 | Cascade policy triggers only on objective signals (HTTP/timeout error after 1 retry, double Zod parse failure, double number-grounding failure, fee quote/figure verification failure, or `fix` finding 0 fixes when `solvePurchase` proves one exists). Order: retry primary once -> escalation (if configured) -> OpenRouter fallback (if enabled and allowed) -> manual/template fallback. | Avoids arbitrary heuristics; bounded by ~12 model calls and wall-clock limit per agent run |
| D19 | OpenRouter fallback is OFF by default (`ALLOW_FALLBACK=false`), and permanently disabled for `reader` (images) and `transcribe` (audio) — those fail directly to manual form / typed input. When `ALLOW_FALLBACK=true` for allowed text roles, the upload/privacy line names both providers. | Keeps multimodal user uploads (screenshots/voice) scoped to ILMU only; prevents accidental fallback spend |
| D20 | Option search remains exhaustive enumeration (`core/solver.ts`, D11) in v1; HiGHS LP WASM is deferred. | Option space is discrete and exact; matches Slice 10 and Slice 15 ordering |
| D21 | Live ILMU capability probe (`eval/probe-results.json`, 2026-11-30) verified `ilmu-vision-v1.3` (`image`, `jsonMode`, `temperature` 3/5, Malay), `ilmu-glm-5.3-flash` / `ilmu-glm-5.3` / `ilmu-mini-v3.3` (`jsonMode`, `toolCalling`, `temperature` 5/5, Malay), and `ilmu-asr-v4.2` (`/audio/transcriptions` multipart `test.wav` passed). | Applied verified capabilities in `models.config.ts`; kept `ilmu-vision-v1.3` `toolCalling: false` and retained tested JSON-action agent path alongside native tools |

## Open questions
- Does the hackathon require a specific model for the headline features?
