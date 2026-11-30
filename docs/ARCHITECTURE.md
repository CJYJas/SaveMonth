# ARCHITECTURE

## Principle
Anything that produces a number or a verdict lives in deterministic code in the browser. The model only proposes. Uncertainty decides when to ask the human.

## Components
```
BROWSER
 ├─ UI (React) + auth SDK (holds session token)
 ├─ core: normaliser, schemas, validators, engine, solver, montecarlo (pure)
 ├─ ai client: provider interface, reader, agent orchestrator, constraint parser
 ├─ local store: IndexedDB (+ optional WebCrypto passphrase encryption)
 └─ sample mode: precomputed data, no auth, no model
        │ Authorization: Bearer <token>
        ▼
SERVERLESS PROXY  POST /api/llm
 1. verify token signature (auth provider public keys / SDK)
 2. read user ID from the VERIFIED token (never from the request body)
 3. check per-user daily quota; reject with 429 if over
 4. route to ILMU or fallback using server-side keys
 5. increment counter; return response
 6. never log request or response bodies
        │                       │
        ▼                       ▼
 MODEL PROVIDERS        USAGE STORE (Upstash Redis)
                        user_id -> count, TTL 24h; no content
AUTH PROVIDER (Clerk): email, login method, user ID
```

## Why the agent loop runs in the browser
The engine lives in the browser. The model requests a tool call, the browser runs it locally, and the result goes back as the next message. The server never holds the user's plans.

## Trust boundaries
| Boundary | Rule |
|---|---|
| Model output → app | Untrusted. Zod parse, then verifiers, before use |
| Browser → proxy | Token required. Proxy ignores any client-supplied user ID |
| Proxy → provider | Keys are server env vars only |
| Proxy logging | Metadata only (user ID, timestamp, role, status). No bodies |
| Local storage | Optional passphrase encryption; clearly labelled optional |

## Data flow: adding a plan
1. User uploads image/text. UI shows the privacy line.
2. Reader runs 3 samples (temperature > 0) via proxy.
3. Each sample is Zod-parsed, then normalised to integer sen.
4. Agreement per field across samples = confidence. Arithmetic check runs on the agreed values.
5. Confirm card shows values beside the original; flagged fields highlighted; one question on the highest-impact uncertain field.
6. Only user-confirmed plans enter the engine.

## Data flow: what-if and fix
1. User asks in natural language.
2. Agent calls engine tools (see AI_SPEC) via the orchestrator, which runs them locally.
3. Orchestrator re-runs the final proposal through the engine itself. The model's reported result is never trusted.
4. Explanation passes the number-grounding check, or falls back to a template.

## Failure behaviour
| Failure | Behaviour |
|---|---|
| Token expired | Refresh silently before each model call; if refresh fails, AI features pause with a message, engine and local data keep working |
| Quota exceeded | Clear message; sample mode remains available |
| Provider error/timeout | One retry, then fallback provider, then manual form |
| Reader unsure twice | Manual form |
| Number-grounding fails twice | Template explanation built from engine output |

## Quotas
60 model calls per user per day (a demo run uses 15–25). Global daily spend cap set on the provider side as a backstop.

## Privacy
Stored by us: sign-in record (auth provider), usage counter. Not stored by us: plans, screenshots, schedules. Screenshots go to the model provider for the live call. Note the provider's retention terms on the privacy slide.
