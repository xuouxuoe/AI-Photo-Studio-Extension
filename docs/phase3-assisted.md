# Phase 3 assisted workspace

Legacy optional preview: the user's 2026-11-27 AGENTS.md revision and ADR 0006 replace the mandatory-manual product target with automation first and no recurring job approval. This document describes the current assisted implementation only. Its manual checklist does not satisfy the revised automated Phase 3 acceptance gate. Keep this workflow as an optional fallback/diagnostic while implementing the versioned automatic path within verified provider capabilities.

This is a manual workflow preview in the extension dashboard. The program does not submit to or read ChatGPT. The relay SDK remains separate; the current n8n template cannot feed these local sessions. Queue/integration ChatGPT capabilities remain disabled pending acceptance.

## Use

1. Run npm run build, then reload the unpacked extension at apps/extension/dist through chrome://extensions. Open Dashboard and find the Assisted ChatGPT workspace.
2. Choose text or image edit, enter the prompt and select local original images. JPEG, PNG and WebP are supported. Choose Prepare Assisted. For image edits at least one original is required.
3. Review the stored prompt, image previews and names. Confirm that you have reviewed them and consent to transfer them yourself. Approve preparation. Only one approved unfinished assisted job is allowed at a time.
4. Download the original inputs if needed and select Start manual send. The extension first persists uncertain status. Then use the explicit link to open ChatGPT. Copy the prompt, attach the correct originals and press Send yourself. The extension does not copy, upload, send or detect success for you.
5. Return and confirm you sent this job. For text, paste the response. For image edit, select the image you downloaded from the provider. Check that it belongs to this session ID and that you may import it, then confirm import. Text is displayed literally; images are decoded and stored as separate output blobs. Original input bytes/checksums remain intact.
6. Refresh or reopen the browser to continue. If status is uncertain, check the actual conversation before doing anything else. If you have not sent the job, explicitly attest that fact and return to review/approval. If you already have its output, import the authorized matching result. There is no automatic resend.

The interface is in Thai. Record IDs are displayed so the user can match output to the correct prompt/image job. There is no guarantee of identical facial features.

## Stops, retention and limits

There are two explicit reconciliation choices after a stop. If you verified that the job was never sent and resolved the reported issue, return to review/approval. If the conversation confirms it was already sent, confirm already-sent and return to awaiting_result to import the original authorized result. The latter path offers no new handoff or provider link and does not submit again. It is available even when the stop happened after manual sent confirmation. Never attest not-sent for an existing submission.

The Login required, Quota reached and Policy block buttons are reports by the user of what the provider showed. They stop the local workflow; there is no website detection or bypass. Resolve login yourself, wait for quota, or review a rejected request. Resume only after checking whether anything was submitted. Do not use a not-sent confirmation for a job you already submitted. Canceling or deleting the local record does not cancel provider work.

Inputs: maximum four images / 20 MiB total; each image and an imported image result at most 10 MiB. Decoded dimensions at most 24 million pixels / 12000 pixels on each axis. Storage: 30 sessions and 100 MiB total encoded images. Prompts: 16000 characters; text output: 20000. Preparation expires after 24 hours; known sent/uncertain jobs can still import authorized results after expiry. Image and prompt edits require a new session and review.

Completed/canceled sessions older than seven days are purged when the workspace is opened/refreshed or a new session is created. Unfinished sessions are retained for reconciliation; delete them explicitly when appropriate. Delete requires confirmation and removes local prompt, images, output and audit. Provider-side data is managed separately through the provider's controls. Storage is local browser-profile storage, not an encrypted vault or backup.

## Verification

Use npm run verify:phase3. It runs dependency/document checks, build/typecheck/package security audit, lint, all unit/mock tests, formatting and actual isolated Chromium checks (including the Phase 2 queue regression suite). Reports: test-results/phase3-verification.json and test-results/assisted-smoke.json. The browser helper generates synthetic local colored image fixtures and simulates user attestations/imports; it does not open a provider or prove a real provider workflow. A passing automated report requests review and never advances the phase itself.

Unit tests use a memory repository and stubbed image decoder. Native IndexedDB, decode and restart assertions count only if the browser suite actually runs successfully. If Chromium cannot launch, the gate is BLOCKED and the report records the reason. A fresh clean npm ci is separate evidence, not implied by a successful existing-tree run.

## Manual real-provider checklist (not executed by automated checks)

Follow-up verification: the already-sent recovery fix passes the full build/lint/format suite and 145 unit/mock tests (22 assisted cases). The repeated native attempt with installed Chromium 1255 still stops at BROWSER_LAUNCH_FAILED, before any browser assertions. The new native quota-stop/already-sent/import case is prepared and syntax/lint checked, with execution pending.

Initial execution evidence (2026-11-27): build/lint/format and 142 unit/mock tests passed. Actual browser checks ran zero assertions: default Chromium path was unavailable, and the installed Chromium 1255 at an explicitly configured path closed during launch. Phase 3 remains BLOCKED until native and manual evidence is supplied. The existing SDK workspace now resolves successfully through npm ls.

- With the user's account and consent, prepare a synthetic text job, review, manually send exactly once, manually paste its output and verify the job ID/result.
- Prepare a synthetic image edit, review originals, attach/send manually, download and explicitly import the image; confirm original preservation and downloadable output.
- Close/reopen at handoff and after manual send. Check the actual conversation and reconcile; verify nothing is automatically resent.
- When actual login/limit/policy conditions arise, report them and verify the stopped workflow. Do not deliberately bypass or generate excessive requests to force limits.
- Confirm deletion and retention behavior on the installed build.

Record expected/actual results and distinguish user-reported tests from browser/mock evidence before accepting Phase 3. No live ChatGPT, Drive, Telegram, relay or n8n verification is claimed by this document.
