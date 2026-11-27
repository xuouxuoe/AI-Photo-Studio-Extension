# ADR 0003: Channel routing and prompt policies

Status: Proposed. Shared prompt preparation is implemented for review; transport and execution choice remain pending. This does not amend AGENTS.md or enable a provider.

Date: 2026-11-27 (Asia/Bangkok).

## Context

The requested workflow receives Telegram text/images, optionally applies channel instructions, processes a job and returns its result to the originating chat. A later workflow watches Drive inputs and creates independent outputs for several tones. Phase 2 is accepted; the current runtime remains a local mock queue.

## Proposed boundaries

1. Source adapters normalize incoming data after authentication and sender/channel authorization. They resolve a trusted connection reference and source identity; incoming content cannot select credentials, policies or reply destinations.
2. A versioned channel policy determines optional instructions and the permitted provider mode. Jobs capture the applied instruction/version snapshot. Changing a policy affects future jobs only.
3. Gateway core validates generic jobs, capabilities, approval and recovery. It never imports Telegram, Drive or Photo Studio business logic. Source metadata, reply mappings and delivery receipts stay in connector-owned records linked to job IDs.
4. An optional authorized relay/n8n connector receives Telegram updates and offers authenticated outbound polling to the extension. It keeps secrets outside job payloads. The extension does not listen for inbound HTTP webhooks. Standalone local use remains independent of this connector.
5. Result delivery uses a durable outbox separate from generation. An uncertain delivery requires reconciliation; it must not regenerate the provider job blindly.
6. Drive discovery, original preservation and tone fan-out belong to the later Photo Studio/source layer. Every tone uses the original authorized attachment and a versioned prompt snapshot.

## Provider decision pending

ChatGPT Web remains assisted: review and manual send, then explicit import of authorized results. Configured instructions on the web are a prefix in user text, not a system role. Automatic website submission/result extraction is not enabled under AGENTS.md section 6. An unattended workflow uses an official API through an authorized server/connector; API credentials and billing are separate from ChatGPT membership. Endpoint-specific instruction/image support must be checked before implementation.

## Implementation now

The contracts package has a separate `./channel-policy` entry point: strict secret-free configuration, source matching, a bounded prompt composer and a frozen applied snapshot. These are pure validation helpers, not transport authentication, attachment validation, an executable integration or a queue admission path. No new extension permission, host access or dependency is introduced.

## Consequences and gates

Phase 3 still requires the complete assisted workflow and real acceptance evidence. Channel transport/SDK and authenticated synthetic pilots belong to Phases 4 and 5; release to Phase 6; Drive/tone orchestration to Phase 8. Any earlier API scope needs explicit roadmap approval and its own acceptance criteria. Nothing here starts Go, PostgreSQL, Redis or Docker. Full source, replay, attachment and delivery security checks remain necessary before enabling external traffic.
