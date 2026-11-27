# Telegram and future Drive workflows

Design/preparation only, 2026-11-27. No live Telegram, Drive or provider integration is enabled. The user decision between assisted web execution and unattended official API execution is pending. Existing Phase 2 acceptance is unchanged.

## Configuration per channel

| Setting                                    | Purpose                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Channel kind and connection reference      | Telegram, Drive or custom adapter; reference to credentials held by an authorized connector                        |
| Source identity and allowed senders        | Bind the authenticated connection to allowed bot/chat/topic/user or Drive folder identities                        |
| Instructions enabled and instructions text | Optionally add the configured prompt; capture policy ID/version and applied text for each job                      |
| Provider and execution mode                | Assisted ChatGPT Web, or official API through an authorized connector for unattended execution                     |
| Input/output rules                         | Supported operations, attachment limits, retention, approved result destination and source-specific output mapping |

The implemented `packages/contracts/src/channel-policy.ts` covers prompt configuration, provider-mode validation and matching an already-authorized source context only. Sender allowlists, attachment authorization, delivery and settings UI are not yet implemented. Strict schemas reject extra credential fields; they cannot detect every secret embedded in free text. Never put credentials in prompts or connection identifiers.

Example configuration (synthetic identifiers; no credentials):

```json
{
  "schemaVersion": "1.0",
  "policyId": "telegram-natural",
  "version": 1,
  "channelKind": "telegram",
  "connectionRef": "bot-test",
  "sourceSystem": "telegram-test",
  "prompt": {
    "enabled": true,
    "instructions": "Improve lighting naturally and preserve the original composition."
  },
  "execution": {
    "provider": "chatgpt-web",
    "mode": "assisted"
  }
}
```

For an API design, use `official-api` with `unattended`; this configuration alone does not enable that adapter. Web instructions become ordinary prefixed user text. API adapters map separate instructions to the fields actually supported by their chosen endpoint. No guarantee of 100% face preservation is made.

## Telegram sequence

1. An authorized connector receives updates using HTTPS webhook with a verified secret header, or Telegram long polling. These receive modes are mutually exclusive. Restrict bot/chat/topic/sender, ignore bot-originated output, and persist update identity before enqueueing. Deduplicate repeated updates per source.
2. Normalize message/caption and authorized image references. Download Telegram files inside the credential-holding connector; Telegram file URLs contain the bot token and must not enter jobs, browser logs or public links. Validate actual bytes, MIME, size, checksum, ownership and expiry, and obtain consent for transfer. Metadata checks alone are insufficient.
3. Match the trusted channel policy and capture its applied version/instructions. The prompt helper caps instructions at 8000 characters and combined text at the existing 16000-character job limit. Image-only messages require configured instructions or a user-provided task. Images still use the existing bounded attachment contract.
4. The extension claims generic jobs using authenticated outbound polling to an optional relay. Standalone mode needs no relay. Keep current default concurrency one and bounded admission/backpressure. The relay can retain incoming work while Chrome is closed; an extension cannot execute while its browser is closed.
5. Assisted web: open/focus the approved ChatGPT page as part of the future Phase 3 adapter, show a preview, and let the user send and import the result. Do not auto-submit, scrape results or silently retry uncertain submissions. API mode: an authorized server performs supported unattended processing and tracks completion; this requires separate implementation and an accepted scope.
6. Validate the authorized result. A connector delivers it to the original authorized chat/topic using the trusted reply mapping, never an address embedded in the prompt. Persist returned Telegram message IDs. Ambiguous delivery becomes a delivery-reconciliation task; retrying delivery must not create a new image-generation job. Send actionable failure states without exposing prompts, credentials or private images in audit logs.

## Future Drive and multiple tones

The Phase 8 source/Photo Studio layer performs an initial bounded input-folder scan, persists the Drive changes cursor, processes incremental changes and periodically reconciles. A notification only signals a change; it does not supply all changed-file details. Handle cursor expiry/removals and exclude output folders to prevent loops.

For each eligible file revision, create one generic job per selected preset/version, always referencing the original image. Identity includes source file ID, revision/checksum, preset ID/version and processing-config version. Snapshot the master and tone instructions. Store an output Drive file ID per completed tone, use deterministic names with source ID/version, and reconcile an ambiguous upload before retry. Reprocess only selected tones. Preserve originals and use least-privilege OAuth and explicit input/output folder selection. No Drive OAuth, upload or tone business logic is added to Gateway core.

## Delivery plan and acceptance

| Stage               | Required acceptance before claiming readiness                                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current preparation | Unit validation of prompt toggle, source matching, immutable snapshot, limits and prohibited web unattended mode; build/lint/format                                       |
| Phase 3             | Real assisted text/image preparation, manual send/import, login/limit/policy stops; approved manual/provider evidence                                                     |
| Phase 4             | Versioned SDK/settings and authenticated transport abstraction; invalid origin/token, replay, expiry, unauthorized source/result and oversized attachment rejection tests |
| Phase 5             | Authorized test relay/n8n and Telegram synthetic pilot; duplicate updates, offline recovery, result routing and ambiguous delivery exercised                              |
| Phase 6             | Independent extension release, permission audit, installation and integration documentation                                                                               |
| Phase 8             | Drive sandbox: new revision detection, three tones from the original, dedup, original preservation and upload recovery                                                    |

Choosing unattended API execution changes the requested delivery scope: agree on the authorized connector, provider capabilities and phase acceptance before implementation. Do not bypass existing phase gates. No secrets should be sent in chat; provision them through the selected connector's protected configuration later.

## Primary references reviewed

- [OpenAI Terms of Use](https://openai.com/policies/row-terms-of-use/): provider boundaries, including automated extraction and access restrictions.
- [ChatGPT and API billing](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform): separate billing systems.
- [Telegram Bot API](https://core.telegram.org/bots/api): getUpdates, setWebhook secret token, getFile and delivery methods.
- [Google Drive changes](https://developers.google.com/workspace/drive/api/guides/manage-changes): incremental cursors and notifications.

These references guide the proposed design; reviewing documentation is not live integration verification.
