# ADR 0001: independent, extension-first AI Browser Gateway

Date: 2026-11-26. Status: Accepted for Phase 0 design; implementation acceptance remains separate.

Supersession notice (2026-11-27): ADR 0006 and revised AGENTS.md replace decision 5's mandatory-manual product target with automation first and optional review. Historical permissions/implementation claims below remain evidence of the former design; provider authorization must still be verified and is not granted by this revision.

## Context

Multiple consumers, including n8n, custom applications, and future Photo Studio, need a common browser gateway. Early phases must work without backend services. MV3 workers suspend; provider UI terms do not confer unattended automation rights. External webhooks cannot terminate at an extension HTTP listener.

## Decision

1. Build a standalone MV3 TypeScript/React/Vite/Tailwind extension in `apps/extension`, with provider-independent versioned contracts in `packages/contracts`.
2. Core owns lifecycle, message authorization, state transitions, persistence, and scheduling. Provider adapters expose explicit capabilities and typed actions, never arbitrary selectors, code, or credential access. Phase 1 contains capability metadata only; execution is disabled.
3. Photo Studio owns Drive, tones, presets, image identities, and outputs in later phases. It consumes contracts and cannot be imported by Gateway. No backend, browser worker, or infrastructure directories are scaffolded now.
4. External integrations are optional authenticated outbound HTTPS polling through an explicitly authorized relay (Phase 4 abstraction, Phase 5 pilot). Native messaging and WebSocket are future alternatives. No inbound extension HTTP server or unrestricted localhost bridge.
5. Provider capability review is fail-closed. Manual preparation, manual send, and explicit result import are Phase 3 goals, not an assertion of permission for automatic website operation. Unattended execution requires an authorized official API/server adapter. Login, quota, CAPTCHA, policy blocks stop processing.
6. Phase 2 uses IndexedDB transactions for jobs/events, unique `(sourceSystem,idempotencyKey)`, capacity limits, and a single active job. Persist before external effects; alarms and startup recover state. Ambiguous submission becomes uncertain; reconcile before any resend. Cancel is local and does not guarantee provider cancellation.
7. Phase 1 grants only `storage`, with no host permissions, content scripts, external message receiver, or network connect destinations. Add alarms in Phase 2 only when used; add optional narrow provider hosts only when a reviewed capability requires them. Strict CSP packages all executable code locally.
8. Phase 1 settings use schema validation and only trusted extension-page messages. Logs and errors contain codes, never prompts, image contents, or provider/session secrets.
9. Later controller remains Go/Chi/pgx/sqlc/PostgreSQL with React embed.FS; distributed claims require transactional leases, heartbeat, fencing and idempotent writes. Docker/Chromium/Node/Playwright/noVNC arrive in Phase 9, with authenticated TLS access, non-root limits, no public DB/CDP/noVNC and no public API Docker socket.

## Consequences

Standalone users pay no server footprint. The extension cannot promise unattended ChatGPT Web execution. Host permission expansion requires a reviewed, tested change. Phase 1 dashboard shows genuine empty/disabled states rather than fake completed jobs. Phase 0 contract design is not Phase 4 SDK acceptance. No exactly-once execution or perfect identity preservation claims.

## Alternatives considered

- Mandatory local backend: rejected for standalone and early-phase requirements.
- Generic remote browser commands: rejected because they exceed provider and security boundaries.
- Redis/Kubernetes initially: rejected without a measured need.
- Inline/eval/remote scripts: rejected under strict MV3 CSP.

## Evidence and follow-up

See scope/capabilities, provider review, integration design, and threat model. Phase 2 must demonstrate transactional deduplication, claims, recovery, cancel and safe retry with tests before acceptance.
