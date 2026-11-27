# ADR 0004: TypeScript connector SDK and n8n orchestration

Status: accepted for preparatory SDK work by the user's instruction to proceed with the recommendation, 2026-11-27 (Asia/Bangkok).

## Decision

Build a private source TypeScript SDK in packages/gateway-sdk using existing contracts and no new third-party dependencies. Custom Node.js applications can consume it through their TypeScript build. n8n orchestrates upstream/downstream services and calls the same versioned relay REST contract using HTTP Request nodes. The SDK is not an n8n custom node and need not run inside its Code sandbox.

Provide an authenticated transport interface and an opt-in HTTPS client with exact relay origin, ephemeral credential callback, redacted errors, redirect rejection, bounded JSON response and timeout. No retries or automatic polling loop. Failed mutations require status reconciliation with the original job ID and idempotency key; never manufacture a new identity to retry an ambiguous submission.

Keep standalone extension behavior and permissions unchanged. No relay server is implemented or started now. Phase 5 may introduce an authorized test relay. The permanent controller remains Go in Phase 7; do not build a second production controller in Node.js.

## Trust boundaries

The SDK validates source metadata, capabilities and result references, but is not a server authorization boundary. A relay must authenticate tokens, derive their source/scopes, enforce expiry and request replay protection, atomically deduplicate submissions, restrict cross-source reads/cancel, bound admission, and persist approval before any provider action. Request UUID/timestamp headers alone are not replay prevention. Never interpret prompts as commands. References are metadata only; actual object ownership, byte MIME and checksum verification belong to the authorized resolver.

ChatGPT Web stays assisted. n8n cannot approve or send automatically on the user's behalf. Mock transport tests simulate approval and return synthetic references; they do not exercise an extension, n8n instance, relay, Telegram, Drive or provider.

## Phase gates

This work prepares the reusable Phase 4 SDK on the user's explicit request. It does not accept Phase 3/4/5 or enable later runtime capabilities. Phase 3's assisted adapter and manual evidence remain the next sequential gate. Phase 4 still requires integration settings and extension transport review; Phase 5 requires a real authorized pilot with approval. No release or deployment is authorized.
