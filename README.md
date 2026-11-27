# AI Browser Gateway · AI Photo Studio v4

Standalone Manifest V3 gateway first; AI Photo Studio is a future independent consumer. The governing requirements are in [AGENTS.md](AGENTS.md), which must not be changed without authorization.

## Scope

Target updated by the user on 2026-11-27: **automation first, without per-job approval** for configured authorized sources/providers/operations. The gateway must ultimately prepare, submit, capture and store results automatically; optional review is user-selected. See [ADR 0006](docs/adr/0006-automation-first-no-per-job-approval.md). The current assisted preview and v1.0 schemas below are the existing implementation, not completion of this new automation target. Provider authorization checks remain mandatory; no unverified web automation is enabled by changing the instructions.

Phase 0 establishes boundaries, threats, provider policy, and integration contract v1. Phase 1 builds a local popup, dashboard, options page, and event-driven background skeleton. Phase 2 implements a durable local queue with approval, pause/cancel/retry, recovery, redacted audit, retention/deletion and a pure mock text adapter. Real provider preparation and external transport remain gated to later phases.

The extension requires no Docker, Go service, database server, or Photo Studio installation. No provider credentials or session data are collected. It makes no programmatic provider/relay requests. The Phase 3 preview lets the user prepare local text/image work, deliberately open ChatGPT, send manually and explicitly import a result. See [assisted workspace](docs/phase3-assisted.md); real-provider acceptance is still required.

## Development

Use Node.js 22.19+ and npm 11+ (tested versions are recorded in PROJECT_STATUS.md). The first dependency installation must succeed with `npm install` to generate the lockfile; subsequent reproducible installations use `npm ci`. Check PROJECT_STATUS.md for any dependency/bootstrap blocker before running these commands.

```powershell
npm ci
npm run build
npm run lint
npm test
npm run format:check
npm run verify:phase1
npm run verify:phase2
npm run verify:phase3
```

Load `apps/extension/dist` through Chrome → `chrome://extensions` → Developer mode → Load unpacked. See [installation and verification](docs/installation.md). Production output uses packaged scripts and styles; a Vite development server is not required to run the extension.

`npm run verify:phase1` checks the real lockfile, installed dependencies, build, lint, tests and formatting, and starts the installed-browser smoke only after the build passes. It writes `test-results/phase1-verification.json`. It does not install dependencies, change a registry, mark Chrome manual verification as passed, or advance a phase. Even a successful automated run requires the documented manual Chrome check and clean-install evidence before Phase 1 acceptance.

## Architecture

- `apps/extension`: React/Vite/Tailwind UI, MV3 lifecycle, trusted internal messages, IndexedDB jobs/events, alarm recovery, local settings, isolated provider adapters.
- `packages/contracts`: provider-independent v1 schemas/types; no Chrome or Photo Studio dependencies.
- `docs/adr/0001-gateway-boundaries.md`: accepted architecture decisions.
- `docs/scope-and-capabilities.md`: implemented versus planned functionality and full requirement mapping.
- `docs/integration-contract-v1.md`: future n8n/custom application transport and authorization design.
- `docs/threat-model.md`: assets, trust boundaries, mitigations, and verification gates.
- `examples/n8n`: synthetic payload examples only, not a working relay or SDK.

Photo Studio will consume Gateway contracts. Gateway must never import Drive, preset, tone, or Photo Studio business logic. Official API automation belongs behind an authorized server adapter. ChatGPT Web capabilities are individually gated by verified provider authorization and actual tests; the existing implementation remains manual/assisted until a permitted automated path is implemented. The revised product target does not mandate manual send/import or approval for every job.

## Current readiness

Connector preparation: a private TypeScript SDK now provides authenticated HTTPS transport and validated submit/status/cancel calls for a future authorized relay. See [connector SDK and n8n template](docs/connector-sdk.md). Mock tests do not enable external connectivity in the extension or satisfy Phase 3/4/5 gates. The permanent controller remains Go; no Node.js relay service or Docker is introduced.

[PROJECT_STATUS.md](PROJECT_STATUS.md) is authoritative for phase gates and actual test evidence. The queue processes local synthetic text through the mock adapter only. Example contracts do not constitute a ChatGPT adapter, SDK or external integration. See [Phase 2 usage and acceptance](docs/phase2-queue.md) for mock versus native-browser verification. No push, deployment or real-provider test is part of this work.

`npm run verify:phase2` runs build/lint/unit/format checks and the actual installed-browser queue suite: duplicate admission, UI approval, cancellation, pause/resume, seeded retry, real browser restart, uncertain reconciliation and deletion. Reports are `test-results/phase2-verification.json` and `test-results/queue-smoke.json`. Unit/mocked tests do not replace IndexedDB/browser evidence.
