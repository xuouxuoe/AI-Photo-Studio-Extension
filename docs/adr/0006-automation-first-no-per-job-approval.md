# ADR 0006: Automation first without recurring job approvals

Date: 2026-11-27 (Asia/Bangkok). Status: accepted documentation change explicitly requested by the user. Runtime implementation and provider capability acceptance remain separate.

## Decision

The user requested AGENTS.md be revised without further approval prompts after identifying that the existing manual helper does not fulfill the desired gateway. Default authorized jobs must run from receipt through preparation, submission, result capture, persistence and delivery without manual copy/upload/send/import or per-job approval. The coding agent proceeds with reversible development, relevant verification and documentation within the authorized task, and advances accepted phase gates without asking again. Existing authorization to act is reused; this does not add deployment, production or destructive actions outside the requested task.

Set provider/source/origin/operation/data-transfer scopes in configuration; authenticate and enforce them for every job. Approval is a user-selected optional review mode. Default target approvalRequired is false within allowed scopes; the boolean itself confers no permission. Login, OAuth and Chrome's actual permission grants remain real setup steps, not repeated job approvals.

This supersedes the mandatory-manual product decision in ADR 0001 decision 5 and the assisted-only target in ADRs 0003/0005. Their implementation and test evidence remain historical facts. It does not supersede provider terms, authentication, privacy, minimal permissions or uncertain-submission safeguards. Check prepare/attach/submit/observe/capture capabilities independently. Keep any capability whose provider authorization is unconfirmed disabled with a clear reason. Do not infer permission from the user's request or successful UI interaction. Build automation against a synthetic local browser target while independent authorized work proceeds; use a configured authorized official API path for unattended real-service work when web automation rights are unconfirmed. Do not transfer data to a new provider silently.

## Migration boundary

This turn changes instructions/documentation only. Current contracts v1.0 still enforce ChatGPT approval; the SDK uses those schemas; local assisted sessions still require manual handoff/import; the extension has no automated provider network path or content script. No capability, permission, schema or runtime flag is enabled by editing AGENTS.md. Plan a versioned contract update (for example 1.1) with explicit execution policy, old-data compatibility, source authorization and rejection tests, then implement the corresponding adapter. Never bypass current admission checks by simply flipping flags.

Default queue transitions become queued -> running -> awaiting_result -> validating -> completed; awaiting_approval is optional review only. Persist before effects, atomically claim, and reconcile ambiguous submissions using authorized stable references before considering resend. If uncertainty cannot be resolved, keep uncertain and request only necessary information; do not blindly resubmit.

## Roadmap and evidence

Phase 3 now targets automated provider preparation/submission/result handling, with synthetic-browser and permitted real-provider evidence distinguished. A manual helper cannot satisfy the automation gate. Phase 4 includes versioned execution policy and integration settings; Phase 5 verifies authenticated external submit/status/result without per-job approvals. Existing Phase 0-2 acceptance is evidence for its former scope; changed requirements need delta verification. Browser-launch and real-provider blockers remain, not converted to passed. Independent foundation work may continue without claiming the blocked gate was accepted.

The stack and staging remain unchanged: standalone MV3 extension first, SDK/n8n orchestration, optional test relay in Phase 5, Go controller after Phase 6 acceptance, Docker at Phase 9. No new service, runtime automation, commit, push or deployment is part of this documentation change.
