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
| D15 | Primary provider is OpenRouter for all roles until ILMU access exists; fallback is a second OpenRouter model configured per role. ILMU adapter is a stub throwing `not_configured` with all capabilities `false`. No model names in code (env-configured). | Unblocks Slice 6+ before ILMU credentials arrive while keeping the provider interface swappable |
| D16 | Server provider adapters (`packages/ai/src/providers/*`) are exported only via `@safemonth/ai/server` and never read `process.env` (keys passed in). Browser code must not import `@safemonth/ai/server`. | Guarantees API keys and server adapters stay out of browser bundles |

## Open questions
- Does ILMU support images, JSON mode, tool calling, temperature > 0? (check 26–30 Nov; stubbed until access exists)
- Does the hackathon require a specific model for the headline features?
- Fallback provider settled: OpenRouter (primary + secondary OpenRouter model per role until ILMU access exists).
