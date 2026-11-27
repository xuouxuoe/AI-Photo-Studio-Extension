# Provider policy and browser platform review

Reviewed: 2026-11-27 (Asia/Bangkok), using official sources. Re-review before adding any provider capability; this is a product boundary decision, not legal advice or provider endorsement.

Product-target update: revised AGENTS.md and ADR 0006 now require automation first and remove recurring per-job approvals in authorized scopes. The manual-only product decision below is historical; existing verified provider capabilities and runtime remain unchanged. This target revision supplies no new provider permission. Unconfirmed web submit/status/capture capabilities remain disabled; an authorized official API path is the unattended real-service alternative while independent synthetic/local automation work proceeds. No new provider permission review or live test occurred in this documentation-only revision.

## OpenAI

Source: https://openai.com/policies/row-terms-of-use/ (retrieved current page; effective January 1, 2026). The terms restrict automatic/programmatic extraction and bypass of rate limits/protective measures. No separate authorization for unattended ChatGPT Web operation was supplied or inferred.

Decision: automated website send, output scraping, credential/session collection, CAPTCHA/rate/quota bypass, and multi-account/browser evasion remain disabled. Phase 3 can implement user preparation, user-reviewed manual send, explicit user import, and actionable login/quota/policy stop reporting, after applicable capability review. No provider page is touched in Phase 0/1. Official API automation is a distinct future authorized server adapter. User consent alone does not establish provider permission for prohibited automation.

## Chrome MV3

Phase 3 implementation review: only local preparation, explicit user navigation, manual send and explicit local result import are implemented. There is no provider content script, host permission, output scraping or automatic send. The application cannot detect login/quota/policy errors: users report these conditions. Queue/integration provider capabilities remain disabled pending acceptance. See ADR 0005 and phase3-assisted.md for the precise local workflow and manual evidence gate.

- https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle — worker globals are not durable; design recovery from storage and lifecycle events; do not keep workers alive indefinitely.
- https://developer.chrome.com/docs/extensions/develop/security-privacy/stay-secure — minimal permissions, strict CSP, narrow message boundary; treat content-script input as hostile.
- https://developer.chrome.com/docs/extensions/reference/manifest/content-security-policy — packaged scripts, no eval/remote executable resources.
- https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world — actual Load unpacked installation is required; a web preview is not an extension install.

Phase 1 requires storage only, no hosts or content scripts. No polling, keepalive timer, network provider calls or external messages. Phase 2 will add alarms when scheduling is implemented.

## Toolchain references

- https://vite.dev/guide/ — Node compatibility and production build.
- https://tailwindcss.com/docs/installation/using-vite — local Vite plugin and CSS import; no CDN styles.

## Remaining verification

Real ChatGPT login, manual send/import, image editing, Drive authorization, external relay, and provider limits are not tested in Phase 0/1. Terms must be checked again before Phase 3 or any capability expansion.
