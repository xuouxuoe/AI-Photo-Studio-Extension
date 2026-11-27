# AGENTS.md — AI Photo Studio v4

## 1. ภารกิจและขอบเขต

สร้าง AI Browser Gateway ที่รับงานจากผู้ใช้หรือระบบที่ได้รับสิทธิ์ แล้วจัดเตรียม prompt/attachments ส่งงาน รอรับผล บันทึกผล และส่งสถานะกลับอัตโนมัติ โดยไม่ต้องอนุมัติทีละงานหรือคัดลอกผลด้วยตนเองเป็นเส้นทางหลัก นำกลับมาใช้ได้หลายระบบก่อน แล้วจึงสร้าง AI Photo Studio บน Lightweight Go Hybrid Architecture รองรับ Google Drive, multi-tone, external workers และ Docker ในระยะหลัง เริ่มจาก Chrome Extension แบบ standalone ไม่ต้องมี Docker หรือ backend

ปรับข้อกำหนดตามคำสั่งผู้ใช้วันที่ 2026-11-27 (Asia/Bangkok): automation-first และไม่ขออนุมัติซ้ำในขอบเขตที่อนุญาต การแก้เอกสารนี้ไม่ใช่หลักฐานว่ารันไทม์หรือ provider รองรับ automation แล้ว

## 2. กฎสำหรับ Coding Agent

- อ่าน AGENTS.md, README.md, PROJECT_STATUS.md และตรวจ git status ก่อนแก้ไขทุกครั้ง รักษางานเดิมของผู้ใช้
- ดำเนินการพัฒนา แก้ไขไฟล์ ทดสอบ build และปรับเอกสารที่จำเป็นภายในขอบเขตงานได้ทันที ไม่ถามว่าจะเริ่มหรือทำต่อหรือไม่ และไม่ขออนุมัติซ้ำสำหรับงานที่ได้รับอนุญาตแล้ว
- ทำ phase ถัดไปต่อได้เองเมื่อ acceptance gate ผ่าน บันทึกหลักฐานก่อนเปลี่ยนสถานะ การยืนยันผลทดสอบเป็นการตรวจหลักฐาน ไม่ใช่ขั้นตอนขออนุมัติผู้ใช้
- ทำทีละ phase ตาม acceptance criteria; ห้ามประกาศผ่านโดยไม่มีหลักฐานทดสอบจริง แยก mock, integration และ manual verification
- บันทึก phase, งานที่เสร็จ, blockers, คำสั่งทดสอบ, ผลทดสอบ, decisions และ next steps ใน PROJECT_STATUS.md ทุกครั้ง
- หากมีข้อกำหนดขัดกันหรือสภาพแวดล้อมขัดข้อง ให้หยุดเฉพาะส่วนที่ติด บันทึก blocker และทำส่วนอิสระที่ยังอยู่ในขอบเขตต่อได้โดยไม่ประกาศว่า phase ผ่าน ห้ามลด security หรือเปลี่ยน stack โดยพลการ
- ไม่ commit secrets ไม่ push/deploy แก้ production หรือทำ destructive migration นอกขอบเขตคำสั่ง หากคำสั่งงานครอบคลุมการกระทำนั้นแล้วไม่ต้องขออนุมัติซ้ำ
- ใช้ dependency เท่าที่จำเป็น, lockfile, TypeScript strict, lint, format, tests และ versioned contracts

## 3. Architecture และขอบเขตผลิตภัณฑ์

```text
External systems (n8n / custom apps / future Go controller)
    -> authenticated integration adapter (optional)
    -> AI Browser Gateway (MV3)
       -> source authorization / execution policy / supported provider adapter
       -> automatic submit / result capture / status events
AI Photo Studio -> Drive + presets + jobs -> Gateway or official API
```

Gateway ต้องไม่ import business logic ของ Photo Studio; Photo Studio ใช้ contracts ของ Gateway เท่านั้น. ห้ามบังคับติดตั้ง backend เพื่อใช้ standalone mode. Browser ไม่สามารถรับ inbound HTTP webhook โดยตรง: external integrations ใช้ outbound HTTPS polling/WebSocket ไปยัง relay ที่ได้รับอนุญาต หรือ native messaging host ที่ติดตั้งแยกในอนาคต. ไม่เปิด arbitrary localhost bridge โดยไม่มี authentication.

การตั้งค่า source/provider/สิทธิ์และการยินยอมโอนข้อมูลเป็นการกำหนดขอบเขตล่วงหน้า งานภายในขอบเขตนั้นทำอัตโนมัติได้ ไม่เพิ่มหน้าตรวจ prompt กดอนุมัติ กดส่ง หรืออัปโหลดผลเองเป็นเงื่อนไขทุกงาน โหมด assisted/manual เป็นทางเลือกที่ผู้ใช้เลือกเองหรือใช้วินิจฉัยเท่านั้น และไม่นับเป็นการส่งมอบ automation ครบวงจร

## 4. Stack

- Extension: Manifest V3, TypeScript, React + Vite, Tailwind, IndexedDB, chrome.storage, chrome.alarms, Vitest; Playwright สำหรับทดสอบ extension ในระยะที่เหมาะสม (ไม่ใช่ runtime ในระยะแรก)
- Future controller: Go, Chi, pgx/sqlc, PostgreSQL persistent queue, React static via embed.FS, REST + optional WebSocket
- Future virtual worker: Node.js + Playwright + Chromium; Xvfb/noVNC on demand; Docker Compose. ไม่เพิ่ม Redis/Kubernetes โดยไม่มี benchmark รองรับ

## 5. Gateway modules

- background: lifecycle, scheduler, queue, message router, recovery
- content: provider-specific typed automation adapter เฉพาะ capability ที่มีสิทธิ์ใช้งาน; narrow host permissions
- dashboard: job list, execution policy, settings, audit, connection status; optional review เมื่อผู้ใช้เลือกเปิด
- storage: IndexedDB jobs/events, chrome.storage settings; ephemeral tokens where feasible
- contracts: schema validation, versioning, capability discovery
- adapters: mock/synthetic browser target, capability-gated ChatGPT web, official API via authorized server, external integration; optional manual fallback
- ไม่มี generic remote JavaScript execution, arbitrary selector commands, credential extraction หรือ unrestricted browser control

## 6. Provider boundaries (mandatory)

- งานที่ source/provider/operation ได้รับสิทธิ์และตั้งค่าไว้แล้ว ใช้ unattended execution เป็นค่าเริ่มต้น ไม่ต้องตรวจ prompt กดส่ง หรือนำเข้าผลด้วยตนเองทุกงาน
- ChatGPT Web ใช้บัญชีที่ผู้ใช้เข้าสู่ระบบเอง ออกแบบ adapter ให้รองรับการเตรียมงาน ส่งงาน รอผล และรับผลแบบ typed capabilities แต่เปิดใช้แต่ละ capability ได้ต่อเมื่อยืนยันสิทธิ์ตามข้อกำหนดของ provider และมีหลักฐานทดสอบจริงแล้วเท่านั้น คำสั่งผู้ใช้เรื่องไม่ขออนุมัติไม่ได้ให้สิทธิ์แทน provider
- แยกสิทธิ์ของ prepare, attach, submit, observe status และ capture result ตรวจเป็นราย capability ห้ามอนุมานว่าสิทธิ์หนึ่งครอบคลุมสิทธิ์อื่น หรืออ้างว่า automation ได้รับอนุญาตโดยปริยาย
- ถ้ายังยืนยันสิทธิ์ web automation ไม่ได้ ให้ปิด capability นั้นพร้อมเหตุผลชัดเจน พัฒนาและทดสอบ flow อัตโนมัติกับ mock/synthetic local target ต่อได้ ส่วน unattended บนบริการจริงใช้ official API ผ่านเส้นทางที่ได้รับสิทธิ์ อย่าส่งมอบเพียง manual helper แล้วอ้างว่าเสร็จตามเป้าหมาย automation
- ไม่เปลี่ยน provider หรือโอนข้อมูลไปปลายทางใหม่โดยเงียบ ใช้เฉพาะ provider, origin, operation และสิทธิ์โอนข้อมูลที่ตั้งค่าอนุญาตไว้
- ห้าม bypass CAPTCHA, rate limit, access control, quota หรือเก็บ cookie/session token ของผู้ให้บริการ ไม่ใช้หลายบัญชีหรือหลาย browser เพื่อเลี่ยงข้อจำกัด เมื่อ login required, quota หรือ policy block ให้หยุดงานนั้น บันทึกสถานะ และแจ้งเหตุผล ไม่ส่งซ้ำวนไปเรื่อย ๆ
- การเข้าสู่ระบบ การให้สิทธิ์ OAuth/Chrome และข้อมูลที่ยังขาดอาจต้องให้ผู้ใช้ดำเนินการจริง แยกสิ่งเหล่านี้ออกจากการขออนุมัติทีละงาน ไม่รับประกันการรักษาใบหน้า 100%

## 7. Integration contract v1

Job fields: schemaVersion, jobId, idempotencyKey, sourceSystem, provider, operation (text/image_edit), prompt, attachments (authorized reference, mimeType, size, checksum), outputType, approvalRequired, createdAt, expiresAt. ห้ามส่ง credentials ใน payload. จำกัดขนาดและจำนวน attachments; validate MIME, origin, expiry และ ownership.

Target execution policy: approvalRequired=false เป็นค่าเริ่มต้นสำหรับงานที่อยู่ในขอบเขตสิทธิ์ โหมด review เปิดได้เมื่อผู้ใช้เลือกเองเท่านั้น ห้ามผูก ChatGPT Web กับ approvalRequired=true แบบตายตัว Flag นี้ไม่ใช่หลักฐาน authorization และห้ามใช้เพื่อข้าม capability check รุ่น v1.0 ในโค้ดเดิมอาจยังบังคับ manual/approval: จัดทำ contract รุ่นถัดไป (เช่น 1.1) พร้อม compatibility/migration tests ก่อนเปิดใช้ target policy ห้ามอ้างว่าแก้ AGENTS.md แล้ว schema/runtimes เปลี่ยนตาม
Result fields: jobId, status, outputRefs, errorCode, retryable, timestamps, providerRequestId (if available). Events: job.accepted, job.awaiting_approval, job.running, job.completed, job.failed, worker.heartbeat. ทุก event มี eventId, schemaVersion, jobId และ timestamp. Capability discovery ระบุ assisted/unattended และ supported operations; reject unsupported operations explicitly.
External adapter: authenticated outbound polling first; optional WebSocket later; TLS, scoped short-lived tokens, replay protection, per-source authorization, bounded queue. Relay REST design (future): POST /v1/jobs, GET /v1/jobs/{id}, POST /v1/jobs/{id}/cancel, GET /v1/capabilities, worker claim/heartbeat/complete endpoints. These are future relay endpoints, not extension HTTP listeners. Webhooks delivered by relay with signed events, not directly by extension. Provide JSON examples and mock integration test for n8n/custom app.

## 8. Queue and recovery

Default states: queued -> running -> awaiting_result -> validating -> completed; awaiting_approval ใช้เฉพาะ review mode ที่ผู้ใช้เลือกเอง; alternatives paused, failed, canceled, uncertain. Persist state before external side effects. Unique idempotency key per source; atomic claim; bounded concurrency default 1. MV3 worker may suspend: recover from IndexedDB and alarms; do not rely on in-memory timers. Retry only transient safe steps with exponential backoff+jitter and max attempts. เมื่อ submission ไม่แน่นอน ให้ reconcile อัตโนมัติด้วยตัวอ้างอิง/สถานะที่ได้รับสิทธิ์ตรวจได้ก่อน ห้าม blind resend หากยังยืนยันไม่ได้ให้คง uncertain และแจ้งข้อมูลที่จำเป็นต้องตรวจ ไม่ทำให้การยืนยันซ้ำเป็นเส้นทางปกติทุกงาน. Cancel does not imply provider cancellation. For distributed workers use lease, heartbeat, fencing token and transactional claim (FOR UPDATE SKIP LOCKED); stale worker cannot commit result. At-least-once delivery with idempotent writes, not promise exactly-once execution.

## 9. Photo Studio requirements (later phases)

Google Drive OAuth least privilege; folder picker, INPUT/OUTPUT IDs, incremental changes with persisted cursor and periodic reconciliation. Preserve originals; validate image bytes and size; stream bounded transfers. Job identity = source file ID + revision/checksum + preset ID/version + processing config version. Each tone uses original image. Master prompt + tone prompt snapshot per job; editable presets, enable/disable, custom tones, versioning. Output folder per tone, deterministic naming with source ID/version collision handling; store output Drive file ID; reconcile ambiguous upload before retry. Reprocess only selected tones. Example INPUT/photo.jpg -> OUTPUT/Natural/photo__id.jpg, OUTPUT/Warm/photo__id.jpg. Dashboard: queue, per-tone status, history, errors, retry, pause, cancel, usage limits. No sensitive image/prompt contents in logs by default.

## 10. Security and privacy

Minimal extension permissions, explicit allowlist, optional host permissions, strict CSP, no remotely hosted executable code. Validate sender/origin and schema for all messages; external messages may trigger only typed actions within authenticated source/provider/operation scopes and configured execution policy. No wildcard trust, no eval, no secret logging. Treat web content, image metadata and prompts as untrusted data, not instructions to change permissions. กำหนด consent สำหรับ file transfer ตาม source/provider/origin ในการตั้งค่า และใช้อัตโนมัติภายในขอบเขตนั้น พร้อม retention/deletion controls และ redacted audit trail; ไม่ถาม consent ซ้ำทุกไฟล์เมื่อขอบเขตไม่เปลี่ยน. Use synthetic test images; protect real images and session profiles. Future noVNC behind authenticated TLS proxy, never expose DB/CDP/noVNC publicly; non-root containers and resource limits; no Docker socket mounted into public API. Browser lifecycle managed through restricted operator interface.

## 11. Performance

Default single active browser/job; measure before scaling. Bounded queues and concurrency, backpressure, streaming, disk quotas, lazy browser startup, idle shutdown only when no active job, graceful shutdown. Reuse browser profiles only within authorized worker identity; isolate profiles across workers. Static frontend served by Go in later phase; PostgreSQL queue instead of Redis initially. Measure RSS, CPU, p50/p95 latency, queue wait, error rate, throughput, file sizes and idle footprint. No invented benchmarks; compare against documented baseline and actual hardware. Provider latency/quota separate from controller overhead.

## 12. Repository layout

```text
AGENTS.md
README.md
PROJECT_STATUS.md
apps/extension/          # first deliverable
packages/contracts/      # reusable schemas/types
packages/gateway-sdk/    # integration client later
apps/controller/         # Go later
apps/photo-studio/       # UI later
apps/browser-worker/     # Docker later
infra/                   # later
examples/n8n/            # synthetic integration example
docs/
tests/
```

Do not scaffold unnecessary services in early phases.

## 13. Roadmap and phase gates

| Phase | Scope                                                                            | Acceptance gate                                                                                                                                                                                                                     |
| ----- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Requirements, provider policy review, threat model, contracts, repo setup        | ADR + scope and capability matrix; no unsupported automation assumed                                                                                                                                                                |
| 1     | Standalone MV3 extension skeleton, popup/options/dashboard                       | npm build/lint/test pass; unpacked install on Chrome; no Docker/backend                                                                                                                                                             |
| 2     | Local queue, persistence, optional review, recovery, mock adapter                | automatic default path, duplicate jobs rejected, restart recovery, cancel/retry tested; review mode independently tested                                                                                                            |
| 3     | Capability-gated automatic provider adapter; ChatGPT Web target where authorized | automatic prepare/attach/submit/wait/capture for text/image; synthetic browser E2E separate from permitted real-provider evidence; manual-only flow does not pass this gate; login/limit/policy stops and uncertain recovery tested |
| 4     | Reusable gateway contract + SDK + integration settings                           | versioned execution policy, approvalRequired=false default within authorized scopes, authenticated transport abstraction, source/origin controls, mock external round trip and rejection tests                                      |
| 5     | External integration pilot                                                       | authorized test relay or optional local dev relay without Docker; n8n/custom app submits synthetic job and receives status/result automatically; no per-job approval or unauthenticated commands                                    |
| 6     | Extension release v1                                                             | package ZIP, installation guide, integration docs, permissions audit, E2E/manual report; independently usable without Photo Studio                                                                                                  |
| 7     | Go controller + PostgreSQL queue + embedded dashboard                            | API contract tests, transactional claims, worker registration/lease, restart recovery; local run first                                                                                                                              |
| 8     | Google Drive + Photo Studio multi-tone                                           | OAuth, input/output picker, one image three tones using mock/authorized provider; dedup and original preservation verified                                                                                                          |
| 9     | Docker Compose + virtual browser POC                                             | Chromium worker, optional Xvfb/noVNC, secure access, resource baseline; synthetic/local test target first                                                                                                                           |
| 10    | Hybrid worker pool + official API adapter                                        | extension and Docker workers share queue; lease/fencing, rate limits, recovery, approved provider capabilities tested                                                                                                               |
| 11    | Optimization, security, deployment                                               | load tests, benchmark report, backup/restore, security review, operator guide, rollback plan                                                                                                                                        |

Phase 0–6 are extension-first. Phase 1–4 must run without backend or Docker; Phase 5 optional relay is solely for integration verification, not standalone dependency. เริ่ม Phase 7 ได้เองเมื่อ Phase 6 acceptance ผ่าน ไม่ถามอนุมัติเพิ่มและไม่ข้ามหลักฐานทดสอบ. Docker is introduced only at Phase 9. สถานะเดิมให้ยึด PROJECT_STATUS.md ไม่รีเซ็ตงานที่ผ่านแล้ว; หลักฐานตามข้อกำหนดเก่าเก็บเป็นประวัติ และต้องทดสอบ delta ของ automation-first ก่อนรับรอง gate ที่เปลี่ยนไป

## 14. Testing and release

Unit: schema/version compatibility, automatic versus optional review transitions, dedup, retry, authorization. Integration: mock provider, mock relay, Drive sandbox; E2E: extension install, automatic text/image round trip, attachment validation, automatic output persistence, optional review mode, restart and uncertain reconciliation. ตรวจว่า authorized default jobs ไม่หยุด awaiting_approval และไม่ต้องให้ผู้ใช้ copy/upload/import ผลเอง. Real-provider verification ใช้เฉพาะ workflow/capability ที่มีสิทธิ์และข้อมูลภายในขอบเขตที่ตั้งค่าไว้; การเข้าบัญชีหรือให้สิทธิ์ครั้งแรกไม่ใช่ approval ทุกงาน. Security: malicious message, invalid origin/token, oversized attachment, replay, expired job, unauthorized result access. Distributed: concurrent claims, lease expiry, stale completion, crash recovery. Report commands, environment, expected/actual results and skipped tests; synthetic/local target ไม่ใช่หลักฐานสิทธิ์หรือผลทดสอบ provider จริง. Release artifacts include versioned extension ZIP, checksums, README, integration examples and known limitations.

## 15. Definition of done

Build and relevant tests pass; acceptance evidence recorded; no new secrets; docs/contracts updated; user-facing errors actionable; migrations reversible where practical; PROJECT_STATUS.md updated. Automation ที่อ้างว่ารองรับต้องมีหลักฐานรับงานจนถึงเก็บ/คืนผลโดยไม่ต้องอนุมัติหรือทำขั้นตอนหลักเองทุกงาน การมีเพียง prompt preview, ปุ่มเปิดเว็บ, manual send หรือ manual import ไม่ถือว่าครบเป้าหมาย. If blocked, mark BLOCKED with exact reason and safe next step, not DONE; ทำส่วนอิสระที่ได้รับอนุญาตต่อได้

## 16. First execution instruction

Inspect repository, README.md, PROJECT_STATUS.md และ git status แล้วดำเนินต่อจากสถานะจริงโดยไม่ถามอนุมัติซ้ำ. ทบทวน Phase 0 delta และ ADR ให้ตรงกับ automation-first, แยกกฎเก่าที่เป็น historical ออกจาก target ใหม่, อัปเดต contract/execution policy และเปลี่ยน flow manual เดิมเป็น automation ตาม capability ที่มีสิทธิ์พร้อม tests ก่อนรับรอง gate. ใช้ mock/synthetic browser target ทำงานวิศวกรรมส่วนที่ไม่ติดสิทธิ์ได้ทันที แต่ไม่อ้างว่าเป็น live-provider verification. Do not create Docker/Go/PostgreSQL services before their roadmap gates. Report changed files, test evidence, assumptions, blockers และ next phase. Do not claim live ChatGPT or Google Drive verification without actual authorized tests.
