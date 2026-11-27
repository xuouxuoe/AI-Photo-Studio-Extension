# Project status

Last updated: 2026-11-27 (Asia/Bangkok).

The latest requirements revision below governs the development target. The phase table and Phase 2 acceptance describe existing implementation evidence; historical manual-only decisions and byte-preservation notes do not override the user's authorized AGENTS.md revision.

## Authorized AGENTS revision: automation first, no recurring approvals

On 2026-11-27 (Asia/Bangkok), the user explicitly instructed that AGENTS.md be updated without requesting approval. Revised the actual AGENTS.md to target automatic receipt/preparation/submission/wait/capture/persistence/delivery within configured authorized source/provider/operation/transfer scopes. Coding agents proceed with in-scope development and accepted phase progression without asking again. Per-job approval/manual send/import are optional user-selected fallback, not the default path or automation acceptance criterion. Login/OAuth/Chrome grants remain real setup requirements. Out-of-scope production/deployment/destructive work is not authorized by a documentation task.

Updated architecture/modules, provider capability boundaries, target contract migration, default queue path, transfer consent scope, Phases 2-5 gates, testing/definition of done and resume instructions. Added ADR 0006 and synchronized README, scope/16-section mapping, integration-v1 migration notice, provider-review context and supersession notices on historical ADRs. Provider permission, authentication, privacy, minimal permissions and no-blind-resend safeguards are preserved; the user instruction does not grant rights on behalf of a provider.

Documentation change only: no application/schema/SDK/runtime change, new dependency, host permission, provider automation or relay enabled; no commit/push/deployment. Existing v1.0 still forces ChatGPT approval and the current UI remains assisted. These must be migrated with version compatibility/security tests before the revised default can run. Prior passed phases remain historical acceptance against their former scope; automation deltas and actual permitted provider/browser evidence remain pending. New Phase 3 automation is NOT_IMPLEMENTED and native launch is still BLOCKED; the legacy manual preview cannot satisfy the new gate. Work on independent authorized foundations may continue without falsely accepting a blocked phase.

Verification for this documentation revision: npm run check:phase0 PASSED (all 16 requirement sections structurally mapped); npm test -- tests/unit/phase0-check.test.ts PASSED, 1 file / 5 tests; explicit AGENTS.md Prettier check PASSED using --ignore-path .gitignore because the historical formatter ignore still excludes AGENTS.md. Formatting was applied to the changed documentation. This is structural/documentary verification, not new runtime/provider evidence. No application build or browser/provider test is claimed for the Markdown-only revision. Next implementation work: versioned execution-policy contract and source authorization, automatic synthetic browser round trip and persistence/recovery tests, then a real provider adapter only for independently verified capabilities. Do not require a legacy manual checklist as the deliverable for the new automatic workflow.

## Latest phase gates

| Phase | Status                            | Evidence / remaining gate                                                                                                                                                                                                      |
| ----- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0-2   | PASSED                            | Previously accepted; historical evidence preserved below                                                                                                                                                                       |
| 3     | BLOCKED (implementation prepared) | Local assisted text/image workspace implemented; build/lint/format and 145 unit/mock tests passed. Native browser suite could not launch, zero new native checks; real user-authorized provider manual verification is pending |
| 4     | PREPARATION ONLY                  | SDK and mock transport tests implemented; integration settings and extension transport/admission remain unimplemented; no phase acceptance                                                                                     |
| 5-11  | NOT_STARTED                       | No authorized relay pilot or later services enabled                                                                                                                                                                            |

## Phase 3 local assisted workspace (current)

Continuation on 2026-11-27: fixed a stuck workflow when a user reports login/quota/policy trouble after the job was already sent. An explicit already-sent attestation now reconciles blocked -> awaiting_result and clears the local stop marker, retaining the original job/approval. It never permits another handoff or resubmission. Added the matching Thai UI choice, three unit regressions (one per stop reason) and a prepared native quota/reconciliation/import case. Not-sent reconciliation still clears approval and requires renewed review.

Latest actual command: npm run verify:phase3 with GATEWAY_CHROME_PATH set to the installed Chromium 1255 executable. Dependencies, documentary checks, production build/strict typecheck/MV3 audit, lint, format and all 9 files / 145 unit/mock tests PASSED (22 assisted cases). Package: 8 files / 356153 unpacked bytes. Chromium again closed during launch: BROWSER_LAUNCH_FAILED; zero native checks and no live-provider requests. The generated combined/browser reports remain BLOCKED. The native helper's new branch is additionally syntax/lint/format checked after the combined run, without claiming native execution. No dependency/permission/stack/gate changes, commit, push or deployment. Phase 3 remains BLOCKED; Phase 4 integration and Phase 5 pilot remain gated pending real acceptance evidence.

The user's continuation request resumes the next sequential gate. Added apps/extension/src/assisted (versioned internal session model, bounded image validation/header preflight/native decoding/SHA-256, local state service and transactional IndexedDB store) and AssistedPanel.tsx in the dashboard. Added synthetic unit and native-browser checks, verify:phase3/test:phase3 commands, ADR 0005 and docs/phase3-assisted.md; updated policy review, README, CSP audit and security manifest assertions. Existing Phase 2 queue and runtime message authorization remain unchanged. AGENTS.md is unchanged.

The workflow supports text/image preparation, preview, explicit review/consent, manual ChatGPT navigation/send, user-reported login/quota/policy stops, explicit authorized result import and original preservation. Handoff persists uncertain status before offering a provider link. Restart never assumes not-sent and never resends. A serialized transaction permits one approved unfinished assisted job; revision checks reject stale imports after cancel/delete. Reconciliation clears approval. Local deletion removes prompt/images/results/audit, and opening/updating purges finished records older than seven days. Pending sessions remain for reconciliation.

Local Files/Blobs do not have authorized HTTPS relay references: this is a separate versioned local session model. The synthetic mock queue is independent; real queued/integration provider capability remains disabled pending acceptance and an authorized admission path. No content script, host permission, provider-page reading, credential/session collection, automatic send/extraction, relay, n8n execution, Go/Docker service or new dependency was introduced. CSP adds blob only to img-src for local previews; script-src stays self and connect-src stays none. No commit, push or deployment.

Actual verification on Node v22.19.0: npm run verify:phase3 executed; dependency tree, workspace checks, Phase 0 documents, strict TypeScript/Vite build and MV3 package audit, lint, all 9 test files / 142 unit/mock tests and formatting PASSED. The 19 assisted unit tests use a transaction-serialized memory repository and stub image decoder; no native storage/decoder evidence is inferred. Package: 8 files / 355353 unpacked bytes at that run. Native browser helpers are syntax/lint checked but their workflow assertions did not execute.

Native attempts: the combined checker first reported BROWSER_UNAVAILABLE at its sandbox-local Chromium cache. Read-only inspection found installed Playwright Chromium 1255 at the normal user cache. Retrying npm run test:phase3 with the documented GATEWAY_CHROME_PATH reached launch but the browser closed immediately: BROWSER_LAUNCH_FAILED. No sandbox/security workaround was attempted; zero browser/IndexedDB/image/restart checks ran. Reports: test-results/phase3-verification.json (combined checker BLOCKED) and test-results/assisted-smoke.json (latest explicit-browser launch BLOCKED). Existing Phase 2 browser evidence is retained and does not prove these new changes.

The SDK installation blocker is resolved at inspection: npm ls @gateway/sdk @gateway/contracts PASSED and resolved both workspaces. No installer/elevation was run by the agent this turn; fresh clean npm ci remains unverified. OpenAI's current official Terms page was re-read on 2026-11-27; the manual-only boundary remains in force. No live ChatGPT account, manual send/import, real quota/login/policy condition, Telegram, Drive or relay was tested.

Next: run npm run verify:phase3 in normal PowerShell where the installed test Chromium can launch, reload apps/extension/dist and complete docs/phase3-assisted.md's authorized manual checklist. Record actual outputs before accepting Phase 3. Keep Phase 4 extension integration and Phase 5 pilot gated.

Final runtime/UI rerun: npm run build PASSED (8 files / 355373 unpacked bytes), npm run lint PASSED and npm run format:check PASSED after revision-keyed UI confirmation reset and current status documentation. Browser helper now independently checks stored Blob SHA-256 across restart/output import; these native assertions remain unexecuted because launch is blocked. No new provider/manual evidence is inferred from this rerun.

## Connector SDK preparation (prior record)

On 2026-11-27 (Asia/Bangkok), the user authorized the recommended TypeScript connector SDK plus n8n orchestration approach. Implemented private source package packages/gateway-sdk with submit/status/cancel/capability validation and an optional source-side HTTPS transport. Added a custom-app dependency-injection example, an inactive synthetic n8n workflow template, ADR 0004 and docs/connector-sdk.md. Existing contracts are reused; no additional third-party dependency, server, Chrome permission, provider capability, Go/Docker service, commit, push or deployment was introduced. The lockfile was regenerated offline for the new workspace.

SDK checks source/expiry, assisted approval flags and provider capabilities before submission; results must match job, owner, exact allowed origin, expected MIME and reference expiry. Transport uses ephemeral scoped credentials in headers, unique request IDs/timestamps, exact HTTPS relay origin, redirect/cookie rejection, 10 second timeout and 256 KiB streamed JSON bound. Errors are redacted and ambiguous POSTs are never automatically retried. Actual replay protection, durable admission/dedup and cross-source access controls remain relay responsibilities; request headers alone do not implement them. Actual file ownership/bytes/checksum resolution is not implemented by metadata checks.

Actual verification: npm install --package-lock-only --offline --ignore-scripts --no-audit --no-fund PASSED; npm run build PASSED (strict TypeScript, Vite and MV3 audit: 8 files / 328685 unpacked bytes); npm run lint PASSED with zero warnings; npm test PASSED, 8 files / 123 tests, including 31 SDK/template tests and the 12 previously pending channel-policy tests; npm run format:check PASSED. SDK tests use an in-memory relay and injected fetch, not real HTTP/TLS. Template graph and job-generation code were exercised synthetically, not imported into n8n. No browser suite was rerun because extension runtime/manifest were unchanged.

Phase 3 remains the next sequential acceptance gate. Phase 4 has SDK preparation only, not acceptance: integration settings and extension transport remain unimplemented. Phase 5 remains NOT_STARTED: no authorized relay/credential is configured and no n8n/extension/provider round trip occurred. Existing Phase 0-2 acceptance is unchanged. The n8n template requires an authorized HTTPS test relay, scoped Header Auth credentials and manual import verification before execution; standalone extension currently cannot claim those jobs. Permanent controller remains Go in Phase 7. Next: finish Phase 3, then Phase 4 integration settings/transport review and a Phase 5 authorized pilot.

Installation limitation: npm install --offline --ignore-scripts --no-audit --no-fund FAILED with Windows EPERM creating the node_modules/@gateway/sdk workspace symlink. npm ls consequently lists the existing contracts/extension workspaces but not SDK. No elevation or workaround was attempted. The lockfile includes the new workspace; SDK tests/example use source-relative imports and pass without this link. Next installation step: run normal npm install in a terminal permitted to create workspace links before package-name consumption. AGENTS.md SHA-256 remains 132636fe61a65a04e6b2513c6558141de7ae293b26abe64d5a5ffc4f0f15df11.

## Telegram/Drive request: preparation in progress

The user requested source-specific optional instructions, Telegram input/output and later Drive discovery with multiple tones. An execution-mode decision is pending: current AGENTS.md permits assisted ChatGPT Web; unattended processing requires an authorized official API path. Automatic web send/extraction is not enabled. AGENTS.md remains unchanged and Phase 2 acceptance remains intact.

Prepared ADR 0003 and docs/telegram-drive-workflows.md, plus a separate contracts channel-policy entry point with strict secret-free configuration, source matching, prompt toggle/limits and an immutable applied snapshot. These helpers are not transport authentication, queue admission, a settings UI or live integration. No new runtime permission, dependency, service or provider capability was added. Phase 3 acceptance remains NOT_STARTED; later phase gates are unchanged.

Validation: all 12 channel-policy unit tests passed in the connector preparation run (123 total tests). Unit cases are synthetic, with no Telegram, Drive, relay or provider requests. Execution-mode choice for real provider work remains pending; connector selection does not authorize unattended ChatGPT Web. No commit, push or deployment is authorized.

## Inspection

- Initial directory contained only AGENTS.md; README.md and PROJECT_STATUS.md did not exist.
- Initial `git status --short` and `git status --branch --short`: fatal, not a Git repository.
- AGENTS.md was read in full. Preserve it byte-for-byte.
- Environment: Windows PowerShell; Node v22.19.0; npm 11.5.2; Git 2.50.1.windows.1. `rg` unavailable; use targeted PowerShell/file reads instead.

## Accepted baseline before Phase 3 work (historical)

| Phase | Status      | Gate / evidence                                                                                                                                                                         |
| ----- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | PASSED      | ADR 0001 accepted; all 16 requirement sections mapped; scope/capability matrix, official provider review, threat model and v1 contract documented; no unsupported automation assumed    |
| 1     | PASSED      | Required Phase 1 gate passed: build/lint/unit/format plus user-confirmed Chrome install and settings checks; baseline Chromium regression checks also passed in the later Phase 2 suite |
| 2     | PASSED      | Full verification PASSED; actual IndexedDB/browser suite PASSED all 12 checks, including approval, duplicates, cancel/retry and restart recovery                                        |
| 3–11  | NOT_STARTED | Later phases remain gated                                                                                                                                                               |

## Phase 2 acceptance review (current)

Reviewed on 2026-11-26 after the user reported completion. The generated test-results/phase2-verification.json (2026-11-26T16:35:24.554Z / 23:35:24 Asia/Bangkok) has PASSED for every command and automatedStatus PASSED. The actual-browser test-results/queue-smoke.json (2026-11-26T16:35:38.702Z / 23:35:38 Asia/Bangkok) has status PASSED with all 12 recorded checks. Its package is 8 files / 328685 unpacked bytes.

Native evidence now covers installed MV3 startup, popup/dashboard/settings, rejected invalid messages, concurrent duplicate admission, UI approval/local result, cancellation, job/global pause and resume, manual retry of a seeded transient failure, an actual browser/profile restart, recovery of a seeded in-flight record to uncertain without resend, alarm recreation, reconciliation/renewed approval, redacted audit and confirmed deletion preserving pending work. Seeded failure/crash records remain synthetic fixtures; no provider submission or real provider failure is claimed.

Phase 2's required acceptance criteria are satisfied and its status is PASSED. The machine report's phaseGate REVIEW_REQUIRED intentionally requests this evidence review; the original generated report is preserved without editing it to claim a different command result. Manual Chrome confirmation from Phase 1 remains separately recorded. A fresh clean npm ci was not independently rerun as part of this report review.

Next: Phase 3, Assisted ChatGPT Web adapter. Implementation is NOT_STARTED. Review current provider boundaries, prepare text/image jobs and an approval preview, let the user manually send, import authorized results, and handle login/limit/policy stops. Keep the gateway independent and standalone; all current real-provider capabilities remain disabled until Phase 3 implementation/review permits them. No Phase 3 code, extra permission, commit, push or deployment was performed during this status review.

## Initial Phase 2 verification (historical)

Phase 1's required gate is accepted: actual build/typecheck/lint/unit/format passed, and the user explicitly confirmed Chrome Load unpacked, Popup, Dashboard and Settings save/reset with “ตรวจแล้ว ใช้งานได้ครบ”. This is user-reported manual evidence, separate from automated browser testing. No successful automated Chromium run or clean npm ci result is inferred from the confirmation.

Phase 2 implementation is complete for verification: local IndexedDB jobs/events/meta, compound unique idempotency, atomic single claim, durable approval and pause/cancel/retry, alarm recovery, uncertain reconciliation, per-run stale-result protection, pure mock text adapter, redacted audit, bounded storage, retention/deletion and dashboard pagination. The local schema enforces token/result/retry invariants. The only new permission is alarms; no host/network/provider capability or new dependency was added.

| Actual check                             | Result                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Combined command                         | npm run verify:phase2 executed; overall BLOCKED solely at browser preflight                                         |
| Build / strict typecheck / package audit | PASSED; 8 actual files, 328685 unpacked bytes                                                                       |
| Lint and formatting                      | PASSED, zero errors/warnings; whole-project Prettier check passed                                                   |
| Unit/domain/mock tests                   | PASSED, 6 files / 80 tests; 16 queue tests use a transaction-serialized memory repository, not native IndexedDB     |
| Native IndexedDB/browser restart suite   | BLOCKED before execution: BROWSER_UNAVAILABLE in the agent's isolated browser lookup; zero queue browser checks ran |
| Explicit installed browser diagnostic    | Browser exited 3221225506 before interaction; no security/sandbox workaround used                                   |
| Phase 2 acceptance                       | BLOCKED until actual browser approval/duplicates/cancel/retry/persistence/restart checks pass                       |

Regression fixes during implementation: strict UUID-shaped default inference was widened only for editable keys; valid extension pages in tabs are authorized by exact ID/URL/origin/top-frame checks; website/content-script and query/hash variants remain rejected; the queue jump button scrolls without changing the sender URL. Late completion cannot resurrect canceled/deleted work, events sharing timestamps keep their persisted order, partial output is hidden until completion and storage/transaction failures remain redacted.

Current next step: run npm run verify:phase2 in the user's normal PowerShell environment, then reload the unpacked extension and check the new queue UI. Review test-results/phase2-verification.json and test-results/queue-smoke.json. The browser suite uses real IndexedDB in an isolated temporary profile and explicitly seeded synthetic retry/crash states. The source of this suite is prepared and syntax/lint checked; it is not reported as executed successfully.

Detailed evidence: docs/verification-phase2.md. Usage and acceptance: docs/phase2-queue.md. Decisions: docs/adr/0002-local-queue.md. No actual browser screenshot, runtime resource benchmark, provider call, Photo Studio behavior, Go/Docker/DB server, commit or push is claimed. Phase 3 remains NOT_STARTED.

## Continuing constraints

- Standalone extension, provider-neutral contracts; no Go, Docker, PostgreSQL, Redis, relay, or Photo Studio scaffolding.
- No automatic submission, scraping, provider credentials, or network host permissions in Phase 1.
- Local mock text is enabled for Phase 2 verification; real providers remain disabled and phase acceptance still requires actual browser evidence.
- Runtime settings belong in chrome.storage; jobs/events in IndexedDB starting Phase 2; alarm-driven recovery then, without in-memory scheduling assumptions.

## Historical verification log

Initial inspection completed. `git init` succeeded (empty local repository; no remote, commit, push, or deployment). Initial AGENTS.md preserved.

Phase 0 gate review: read ADR, scope/capability matrix, provider-policy review, threat model and v1 contract together. All required design artifacts agree on standalone runtime, disabled unverified capabilities, optional authorized outbound relay and independent consumers. Node filesystem verification read all seven initial documents and confirmed nonempty content: 7 PASS. This is documentation verification, not an integration/provider test. Phase 1 is now authorized by the user's conditional instruction.

Full evidence, bootstrap limitations and skipped checks: [docs/verification-phase1.md](docs/verification-phase1.md).

| Check                                               | Outcome                                                                                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 0 documentary gate and `npm run check:phase0` | PASSED; all 16 requirement sections mapped                                                                                                                       |
| `npm install`                                       | FAILED, ENOTFOUND registry.npmjs.org; offline fallback ENOTCACHED; no package-lock.json                                                                          |
| `npm test` using locally copied existing tools      | PASSED, 4 files / 52 tests; contract + mocked Chrome APIs + manifest + synthetic build-audit fixtures, not real integration                                      |
| `npm run lint`                                      | PASSED, zero errors/warnings after correcting no-unsafe-finally; locally bootstrapped toolchain, not a clean locked install                                      |
| `npm run build`                                     | BLOCKED at strict typecheck: missing chrome/node definitions (TS2688); no dist produced                                                                          |
| `npm run format:check`                              | BLOCKED: Prettier unavailable                                                                                                                                    |
| `npm run test:chrome`                               | BLOCKED before launch: DEPENDENCY_UNAVAILABLE; now writes an actionable JSON report; unpacked installation NOT VERIFIED                                          |
| `npm run verify:phase1`                             | Ran actual checks; documents, lint and 52 tests PASSED; lock/dependency tree/build/format blocked or failed; browser skipped after failed build; overall BLOCKED |
| Syntax/fixture checks                               | 11 TS/TSX syntactic checks passed; JS scripts and 4 JSON examples parsed                                                                                         |
| AGENTS.md integrity                                 | SHA-256 unchanged: 132636fe61a65a04e6b2513c6558141de7ae293b26abe64d5a5ffc4f0f15df11                                                                              |

Implemented files: standalone MV3 manifest; React/Vite/Tailwind popup/dashboard/options; event-driven background router; strict trusted-sender/message checks; chrome.storage display settings/reset; disabled provider capability registry; reusable v1 job/result/event/capability schemas; synthetic n8n/custom payloads; build security checker; unit and future Chrome smoke tests; documentation/toolchain configuration. No queue/provider processing or network receiver is enabled.

Review corrections: declared direct Zod dependency; allowed authorized text output references; bounded output byte totals; rejected retryable uncertain/canceled results; checked temporary profile deletion target and corrected lint issue. Existing test/lint packages were copied into ignored node_modules for provisional verification only; a complete clean install and real lockfile remain mandatory. No source project used for dependency verification was changed.

No real-provider, Drive, external relay, browser installation or benchmark result is claimed. Current git files are untracked in the newly initialized repository; no commit, remote, push or deployment was created.

## Continuation: Phase 1 verification workflow

The next requested work resumes the unmet Phase 1 criteria; Phase 2 remains NOT_STARTED. Re-read AGENTS.md, README.md, PROJECT_STATUS.md and git status. `npm ping --fetch-retries=0 --fetch-timeout=10000` still returned ENOTFOUND for registry.npmjs.org. The workspace-runtime locator was also unavailable; no permissions, network restrictions or dependencies were bypassed.

- Added `npm run verify:phase1`: checks the real lockfile, installed dependency tree, design documents, production build, lint, tests and format. Writes a timestamped `test-results/phase1-verification.json`; browser checks cannot consume stale dist after a failed build. It never marks the manual Chrome gate passed or advances phases.
- Expanded build auditing to all packaged JavaScript/HTML/CSS, including shared chunks, CSP, local resource references, missing/traversing paths, selected remote/dynamic executable patterns and byte totals. Added 14 adversarial synthetic-package tests; this is not evidence that Vite produced an actual package.
- Fixed browser-test preflight so missing Playwright, build or browser yields a structured BLOCKED report. Defaults to Playwright bundled Chromium, following official guidance; an absolute Chrome for Testing path is optional. Manual Chrome Load unpacked evidence remains required separately.
- Corrected two lint findings introduced in these changes (control-character regex and a throw in finally). Final combined verification passed lint with zero errors/warnings and all 52 tests. JavaScript syntax checks passed. No new dependencies were installed or added.
- Updated README and installation guide with reproducible bootstrap, combined verification, browser setup and the distinction between automated Chromium checks and manual Chrome installation.

Current blockers remain a complete dependency installation, a genuine package-lock.json and clean npm ci, successful strict typecheck/Vite build/format check, and actual browser installation evidence. AGENTS.md remains unchanged. Machine-readable reports are generated in ignored test-results; this document and docs/verification-phase1.md record the durable outcomes.

## Historical next steps (superseded by Phase 2 verification)

1. Restore access to an authorized npm registry/proxy. A concise missing-registry question was sent; no answer assumed. Run `npm install` to resolve the declared dependencies and generate package-lock.json, then verify a clean `npm ci`.
2. Run `npm run format`, then `npm run verify:phase1`; correct any failures and record actual versions/results. The checker does not install missing packages or alter registry settings.
3. Install the test browser with `npx playwright install chromium` after dependency installation; rerun the combined checks. Load unpacked on real Chrome and verify popup, Dashboard, settings persistence/reset, permissions and background errors; record automated Chromium versus human Chrome checks separately.
4. Accept Phase 1 only after all criteria pass. Phase 2 is not ready to start; its transactional queue/recovery/approval/mock test plan is documented in docs/scope-and-capabilities.md.

## Historical fix: formatted mapping and missing Windows native dependency

The user's full dependency installation and formatting produced a real package-lock.json and available TypeScript/Prettier packages. The earlier missing-types/no-lockfile rows above describe historical runs, not the current blocker. Current status remains Phase 0 PASSED, Phase 1 BLOCKED, Phase 2 NOT_STARTED.

- Reproduced the Phase 0 checker defect: it searched for literal `| 1 |`, which Prettier reformatted as an aligned table cell. Replaced it with section-scoped table-cell parsing, retaining requirements 1–16 and adding duplicate/incomplete-row rejection. Added five regression tests, including the actual repository table, formatting/CRLF, missing sections and incomplete evidence.
- Actual post-fix results: `npm run check:phase0`, `npm run typecheck`, `npm run lint` and `npm test` passed; 5 test files / 57 tests. Prettier was applied to changed files. Whole-project `npm run format:check` passed before the new troubleshooting/status documentation was added; the final combined check records the post-documentation result.
- Reproduced the remaining build failure while loading the Vite config: Lightning CSS 1.33.0 cannot load its Windows x64 companion. Both installed node_modules and lockfile lack lightningcss-win32-x64-msvc, despite the parent's optionalDependencies listing exact version 1.33.0. Other projects' binaries are 1.32.0/1.30.1 and were not substituted.
- `npm install --package-lock-only --include=optional --ignore-scripts --no-audit --no-fund --fetch-retries=0 --fetch-timeout=10000` returned success without repairing the missing companion. A normal include-optional install added 10 packages but the actual `require('lightningcss')` probe still failed with MODULE_NOT_FOUND. Successful installer exit is therefore not accepted as native-module/build evidence. Registry ping in the agent environment still failed ENOTFOUND.
- Added a targeted Windows repair recipe to docs/installation.md: install lightningcss-win32-x64-msvc@1.33.0 as an exact optional dependency from a terminal with registry access, verify its module load, then verify a clean `npm ci --include=optional` and the full pipeline. This records the already-required native companion explicitly in package.json/lockfile when executed. The command has not yet been completed successfully by the agent; no manual lockfile metadata or binary substitution was used.

Next action superseding the older bootstrap instructions: follow the Windows native-dependency troubleshooting recipe, then rerun `npm run verify:phase1`. Actual build and installed-browser acceptance remain unverified. No new provider permission, backend, Docker service, Phase 2 code, commit or push was added.

Final combined run after this fix: Phase 0, strict typecheck, lint, formatting and all 57 tests passed. Production build still failed loading the missing native companion; the browser smoke was correctly skipped. A status-report update command encountered a shell quoting error and was rerun without shell-sensitive markup; no source/test result was affected.
