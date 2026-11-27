# ADR 0005: Local assisted workspace without provider page access

Status: accepted implementation boundary, 2026-11-27 (Asia/Bangkok); Phase 3 acceptance requires verification.

Historical implementation scope: ADR 0006 now supersedes the mandatory-manual product target. This local assisted workspace still exists, but it is optional fallback/diagnostic functionality and does not pass the revised automated Phase 3 gate. Runtime behavior has not changed merely because the target changed.

## Decision

Implement Phase 3 as a standalone, user-operated workspace in the dashboard. The user reviews the prompt and local images, approves preparation, starts handoff, manually opens ChatGPT, attaches files and sends, and explicitly imports the matching text or downloaded image. Login/quota/policy stops are user reported, not detected by reading the provider page. No content script, host permission, credential access, programmatic provider submission, clipboard access or output extraction is introduced.

Provider terms were re-read at https://openai.com/policies/row-terms-of-use/ on 2026-11-27. They restrict programmatic extraction and bypass of restrictions. No extra provider automation permission is inferred. The product decision remains manual handoff/import only. A future unattended adapter must use the authorized official API route.

## Local record and storage boundary

The existing relay contract requires authorized HTTPS references; a local File/Blob has no such reference. Do not fabricate ownership or HTTPS URLs for local files. Use a versioned internal assisted-session schema and a separate IndexedDB database, gateway.assisted.v1. This schema is not an externally submit-able job contract. Future external references require a real authorized resolver and Phase 4/5 review.

The Phase 2 scheduler continues to run synthetic mock jobs only. Assisted sessions have no background execution, scheduling or provider side effects. A serialized IndexedDB transaction allows at most one approved unfinished assisted session, even across dashboard tabs. The mock queue does not represent another active real-provider worker. Provider capabilities exposed to queue/integration clients remain disabled until the assisted acceptance gate and corresponding admission path are reviewed.

## Recovery and concurrency

State moves from awaiting_approval to ready, then uncertain BEFORE a provider link is offered. Thus closing the dashboard, browser or MV3 worker never triggers an automatic send and never assumes a send did not happen. The user may attest that they sent the job, then status becomes awaiting_result. Imported authorized results can reconcile uncertain state directly. A not-sent attestation returns to awaiting_approval; approval is never carried across reconciliation. User-reported login/quota/policy blocks stop handoff/import until explicit reconciliation or cancellation. Cancel/delete is local and does not cancel provider work.

Every mutation includes the expected record revision. Late imports from stale tabs or after cancellation/deletion are rejected. Image decode/hash awaits happen before, never inside, IndexedDB transactions; admission is then rechecked atomically. No in-memory timer is required for recovery. Opening/updating the panel purges completed/canceled records older than seven days; pending records require explicit user deletion, so uncertain work is not silently lost.

## Images and privacy

Validate byte signature, MIME, native image decode, dimensions, SHA-256, per-image and aggregate size. Preserve original image blobs and immutable input metadata separately from imported outputs. Limits are four inputs / 20 MiB, 10 MiB per image, 24 million pixels / 12000 pixels per dimension, 30 sessions and 100 MiB total encoded stored image bytes. Peak native decoder resource usage is not benchmarked or promised. Revoke local preview blob URLs on unmount; permit blob only in img-src. connect-src remains none; permissions remain storage/alarms. No metadata/script/HTML is executed, remote URL imported, or provider credential stored. Audit records contain only action/timestamp; prompt/image content stays in the local session, subject to deletion controls.

## Evidence required

Follow-up decision, 2026-11-27: a blocked session can be explicitly reconciled as already sent and return to awaiting_result, keeping its approval/job identity and clearing only the local stop marker. This enables import of the existing authorized result after a login/quota/policy stop, including a stop recorded after manual send confirmation. It never returns to ready, offers a second handoff or performs a provider action. A separate not-sent attestation still clears approval and returns to review.

Unit tests use a serialized memory repository and injected image decoder: they are not native storage evidence. Browser tests must exercise the actual packaged extension, native image decoding, local blob previews, IndexedDB, stale-tab rejection and browser restart with synthetic images; never visit/send to a provider. A separate user-authorized manual checklist must verify the real account's text/image workflow and limit handling before Phase 3 acceptance. No provider test can be inferred from synthetic output import.
