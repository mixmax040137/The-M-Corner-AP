# เฟส 3 LINE OA อัตโนมัติ — แบบ + แผน 3a–3f (16 ธ.ค. 2569)

เจ้าของอนุมัติล่วงหน้าทั้งเฟส (16 ธ.ค. 2569) · ค่าแนะนำที่ตกลงแล้ว: แพ็กเกจฟรี 300 ข้อความ/เดือน · ส่งบิล = กดเอง · ใบเสร็จ + เตือน = อัตโนมัติ (ปิดได้) · เตือน 3 วันก่อน / 1 วันหลังครบกำหนด · ส่งข้อความ + ลิงก์ (ไม่ส่ง PDF/รูป) · ไม่พูดถึง Horga · ทุกค่าแก้ได้จากหน้าเว็บ

Spec is written mostly in English for the builder; Thai strings are UI text.

## 0. Ground rules
- Everything runs on the Cloudflare main server. No dependency on a new Apps Script. No new columns on synced sheets. `SCHEMA_VERSION` unchanged.
- New tables are Cloudflare-only: add to `BILL_SHEETS` (`src/Config.gs:78`) + `SCHEMA`.
- `.gs` code cannot `fetch` on Cloudflare (`UrlFetchApp` = `CF_NOT_HERE`). All LINE HTTP calls live in `cloudflare/server.mjs` (a small `lineApi(path, opts)` helper using global `fetch`). `.gs` code only writes queue rows / returns instructions; server.mjs delivers after commit.
- Tests never hit real LINE: `test/cloudflare.js` routes `https://api.line.me` and `https://api-data.line.me` to an in-test mock (records requests, can simulate 4xx/5xx/429).
- Repo is public: no tokens/secrets/userIds/names in any file. Test fixtures use obviously fake ids (`Uxxxxxxxx…`).
- Money in satang integers. Document numbers untouched by this phase.

## 1. Secrets & settings
- Secrets in script props (DO `props` table, not synced, not backed up): `LINE_CHANNEL_SECRET`, `LINE_ACCESS_TOKEN`. Also `LINE_ADMIN_USERS` (JSON list of owner userIds), `LINE_PUBLIC_ORIGIN` (origin used to build public links; recorded from the request when the admin saves LINE settings), `LINE_BOT` (cached bot info: displayName, basicId), `LINE_QUOTA` (cached quota+usage+fetchedAt), salts `LINE_CODE_SALT`, `DOC_IP_SALT`.
- Extend the re-pair/reset whitelist in `server.mjs` (~:246) to keep `LINE_*` and `DOC_*` props.
- Never returned to the client: settings read returns `{hasSecret, hasToken, bot, webhookUrl, quota, adminUsers:[{displayName}]}` only. Save with empty field = keep current. A "ล้างค่า" button clears both.
- Non-secret settings = `bill_line_*` keys in Settings (DEFAULT_SETTINGS, editable on the page, synced as rows like `fan_rooms`):
  - `bill_line_auto_receipt` 1 · `bill_line_remind_before_on` 1 · `bill_line_remind_before_days` 3 · `bill_line_remind_after_on` 1 · `bill_line_remind_after_days` 1 · `bill_line_remind_hour` 9 · `bill_line_link_days` 90 · `bill_line_quota_warn_pct` 80 · `bill_line_quota_fallback` 300 · `bill_line_bind_code_days` 30
  - Templates (Thai polite defaults, never mention Horga): `bill_line_tpl_bill`, `_receipt`, `_remind_before`, `_remind_after`, `_slip_ack`, `_linked`, `_welcome`, `_latest_bill` (reply to keyword), `_no_bill`.
  - Placeholders: `{หอพัก} {ห้อง} {ชื่อ} {เดือน} {เลขที่} {ยอด} {วันครบกำหนด} {ลิงก์} {เอกสาร}`. Unknown placeholders left as-is; values escaped as plain text. Message length capped at 5000 chars (LINE limit).
- UI: new tab "LINE OA" in `src/ui/BillSettings.html` (ADMIN only). Actions under `line.` prefix, added to `ADMIN_ONLY_ACTIONS` except the send/log actions listed in 3c/3f.

## 3a — LINE settings, webhook, test, quota
- Actions: `line.settings.get`, `line.settings.save {secret?, token?}`, `line.settings.clear`, `line.test` (push test text to every `LINE_ADMIN_USERS`), `line.webhook.setup` (PUT `/v2/bot/channel/webhook/endpoint` = `LINE_PUBLIC_ORIGIN + '/line/webhook'`, then POST `/v2/bot/channel/webhook/test`, report result), `line.quota.refresh`, `line.admin.code` (show a one-time admin bind code, 10-min expiry), `line.admin.remove`.
- On save of token: call GET `/v2/bot/info` to validate (store displayName/basicId), and quota. Invalid token → error, not saved.
- Webhook `POST /line/webhook` on the main worker only (not forwarded by rent worker):
  - Read raw body as text (≤ 1 MB, else 413). Verify `x-line-signature` = base64(HMAC-SHA256(channelSecret, rawBody)) with constant-time compare. Missing secret / bad sig → 401, nothing processed, no detail in response.
  - Valid → respond 200 quickly; process events (use `ctx.waitUntil` or process inline under the 1 s budget — events are few).
  - Only `source.type === 'user'` events handled; group/room ignored. Dedupe by `webhookEventId` (keep last ~500 ids in a prop or table, 7 days).
  - Event handling lives in `.gs` (`lineWebhookEvent_(ev)` returns `{replies:[...], fetchContent?:...}`) so it is unit-testable; server.mjs does the HTTP.
- Quota: GET `/v2/bot/message/quota` (`type`, `value`) + `/v2/bot/message/quota/consumption` (`totalUsage`). Cached ≤ 10 min; refreshed before any batch send. If API fails, fall back to local count of successful pushes this Thai month vs `bill_line_quota_fallback`.
- Admin binding: owner types the admin code in the chat → userId appended to `LINE_ADMIN_USERS` (displayName fetched via `/v2/bot/profile/{userId}`). Reply (free) "ผูกบัญชีผู้ดูแลแล้ว".
- Use **reply** (free, not counted) wherever an event gives a replyToken; **push** only for bills/receipts/reminders/test.
- Every push sends header `X-Line-Retry-Key` = the log row id (UUID) so a retry never duplicates.

## 3b — Bind LINE accounts to tenants
- Table `LineBindCodes`: `id, tenancyId, room, codeHash, codeLast2, expiresAt, createdAt, createdBy, revokedAt`. One live code per tenancy; regenerate = revoke old. Code = 6 digits, random, unique among live codes; stored as `sha256(salt|code)`. The plain code is shown once at creation and on the printable sheet only (regenerate to see again).
- Table `LineLinks`: `id, userId, displayName, tenantId, tenancyId, room, status (active|unlinked|blocked), linkedAt, unlinkedAt, unlinkReason, by`. Many users per tenancy allowed; one active link per (userId, chain).
- Chat: text that is exactly 6 digits (after trimming spaces) → match live code → create link, reply `_linked` ("ผูกบัญชี LINE กับห้อง {ห้อง} เรียบร้อยแล้ว…"). Wrong code → reply generic "รหัสไม่ถูกต้องหรือหมดอายุ" ; > 5 wrong codes per userId per hour → silently ignore until the hour passes.
- `follow` event → reply `_welcome` (asks for the code). `unfollow` → links of that userId become `blocked` (no sends) ; re-follow + valid code re-links.
- Recipients of a tenancy T = active links whose tenancyId is in T's transfer chain (`transferChainSame_`). So room transfer (2f) needs no data change — link follows the person.
- Auto-unlink: when a tenancy ends and no tenancy in its chain is active (move-out 2e, `tenancyAutoEnd_`, end without transfer) → its links → `unlinked`, reason `ย้ายออก`. Cancelled transfer keeps links (chain still has an active tenancy). Hook in `tenancyEndApply_`.
- Actions (ADMIN): `line.links.list {room?}`, `line.code.create {tenancyId}` (returns code + add-friend URL `https://line.me/R/ti/p/<basicId>` + QR matrix via existing QR encoder), `line.code.revoke`, `line.link.unlink {id}`.
- UI: tenants tab (`src/ui/Tenants.html`) per tenancy: LINE badge "LINE ✓ n" / "ยังไม่ผูก" + buttons สร้างรหัสผูก / ยกเลิกผูก / พิมพ์ใบผูก LINE (A5-ish printable: add-friend QR, code, 3 steps in Thai). Room grid: small LINE dot when linked (badge only for everyone; names/userIds only for ADMIN).
- Privacy: userId + displayName = ADMIN only (server-side filtering, same as `tenantView_`). Drive backup: `LineLinks` with userId/displayName blanked, `LineBindCodes` codeHash blanked; restore skips `LineBindCodes`.

## Public document links (used by 3c, 3d)
- Table `DocLinks`: `id, tokenHash, kind (INV|RC|RI|RD|RO|RB), refId, room, expiresAt, createdAt, revokedAt, lastViewAt, views`. Token = 32 chars `randomString_`, store `sha256('doc|'+token)`, constant-time compare (copy the `src/Sign.gs` pattern). Expiry = `bill_line_link_days`.
- Routes (main worker, and forwarded by rent worker like `/sign`): `GET /d/<token>` → static shell `src/ui/DocPublic.html` with the `SIGN_PAGE_HEADERS`-style headers (no-store, no-referrer, noindex, strict CSP, `img-src data:`). `POST /d/api` body `{token}` only, action `doc.view` only.
- `doc.view` returns only that document's render data: invoice = `billInvDoc_` data for that one bill (header, lines, total, remaining, due date, pay QR matrix only when remaining > 0, bank account) ; receipt = `billPayDoc_`/`moveInDoc_` data. Logo/signature images inlined as data URLs. No phone/ID number/other rooms. Tenant name stays (it's on the paper bill).
- Invalid when: unknown/expired/revoked token, or the document is cancelled (ยกเลิก) or became a draft → generic "ลิงก์นี้ใช้ไม่ได้แล้ว" page, 404-style, same response for all cases.
- Rate limit per IP hash like Sign (20 failures / 300 req per 10 min).
- Rendering: reuse the A4 renderers from `src/ui/InvoiceDoc.html` by extracting the pure render functions into a shared UI part (no SPA globals) used by both the SPA and `DocPublic.html` (function names must stay unique — bundle.js checks). Page has "พิมพ์ / บันทึก PDF" button (browser print) and works at 360px width.
- Admin can revoke links of a document (`line.doclink.revoke {kind, refId}`); cancelling a bill/receipt makes links dead automatically (checked at view time).

## 3c — Send bills via LINE (manual)
- Table `LineMessages` (log + queue): `id, at, kind (bill|receipt|remind_before|remind_after|test|reply), refKind, refId, room, tenancyId, userId, displayName, text, status (queued|sent|failed|skipped), error, sentAt, by, day (Thai yyyy-mm-dd)`.
- Actions (EDITOR+): `line.bill.preview {month, rooms?}` → per bill: room, docNo, total/remaining, recipients count, already sent?, blocked reason (ร่าง / ยอด ≤ 0 / ยกเลิก / ยังไม่ผูก LINE / โควตาไม่พอ). `line.bill.send {month, invoiceIds[], resend?:false}` → for each eligible issued bill with remaining > 0: create/reuse a DocLink, render `_bill` template, queue one push per recipient; server delivers; on ≥1 success call the `billInvMarkSent_` logic (sentBy = actor). Already-sent bills are skipped unless `resend:true` (UI asks confirmation).
- Quota pre-check: messages needed ≤ remaining quota, else refuse whole batch with a clear message (use share button for the rest).
- UI (Bills page "บิลค่าเช่า"): buttons "ส่งบิลทาง LINE (ทั้งตึก)" and per-row "ส่ง LINE"; confirmation dialog lists rooms that will/won't be sent and why, message count vs quota left. Rooms not linked keep the 1d share button unchanged.

## 3d — Auto receipts + reminders
- Receipts: after RC confirm (`billPayConfirmObj_` path), RI/RD/RB confirm (`moveInConfirm_`), RO confirm (`moveOutConfirm_`) → if `bill_line_auto_receipt` and the tenancy has recipients and quota OK → queue `_receipt` push with a DocLink to the receipt. Queue rows are written in the same `.gs` transaction; delivery happens after commit (never send for a rolled-back confirm). RB (booking, no tenancy yet) → skip (no links).
- Reminders: daily alarm job at `bill_line_remind_hour` Thai time (new prop `__line_next` + scheduler like `armBackup`). For each issued invoice with `sentAt` set and remaining > 0: today == dueDate − before_days → `remind_before`; today == dueDate + after_days → `remind_after` (only if enabled). Dedupe: skip if a LineMessages row exists with same (kind, refId, day) and status sent/queued. If the job runs late the same day it still sends; missed days are not back-filled.
- Auto sends stop when quota is used up (rows logged `skipped` reason `โควตาเต็ม`).

## 3e — Slips via LINE
- Image message from a linked user (active link) → server.mjs downloads `https://api-data.line.me/v2/bot/message/{messageId}/content` (≤ 10 MB, image/* only), stores in the `blobs` table with id prefix `LSL-`, and inserts a `LineSlips` row: `id, at, userId, displayName, tenancyId, room, blobId, status (รอตรวจ|บันทึกแล้ว|ไม่ใช่สลิป), paymentId, by, note`. Reply `_slip_ack` ("ได้รับสลิปแล้ว กำลังรอตรวจสอบ…") via reply token (free).
- Image from unlinked user → reply asking to bind first (no storage).
- QR on slip: server-side JPEG/QR decoding is not attempted (no decoder in the Worker). When the owner opens a LINE slip in the Payments page, the existing client-side jsQR scan runs on that image to fill the slip ref and run the duplicate check — same flow as uploading a slip today. Decision recorded.
- Payments page (`src/ui/Payments.html`): section "สลิปจาก LINE รอตรวจ (n)" → open → prefilled slip form (room, image, payer tenancy) → save creates the usual BillPayments `รอตรวจ` row (slip referenced as blob id) and marks LineSlips `บันทึกแล้ว` with paymentId; or "ไม่ใช่สลิป". Confirmation of money stays manual (1e rule).
- `LSL-` blobs: readable by EDITOR+ via `billFile.get`; excluded from Drive backup like `PID-`; never served publicly.
- Other text messages: no reply, except keyword `บิล` / `ดูบิล` from a linked user → reply (free) `_latest_bill` with a DocLink to the latest issued unpaid bill of their tenancy chain, or `_no_bill`.

## 3f — History, quota guard, (optional) rich menu
- Page section "ประวัติการส่ง LINE" (in the LINE OA settings tab or Bills page): filter by month/room/kind/status; columns เวลา · ประเภท · ห้อง · ผู้รับ (ADMIN sees displayName; others "ผู้เช่า") · เอกสาร · สถานะ · เหตุผล. Action `line.log.list` (EDITOR+, names masked for non-ADMIN). Failed row → "ส่งใหม่" (same retry key not reused after definite 4xx; new row).
- Quota banner: usage ≥ `bill_line_quota_warn_pct`% → yellow warning on Bills page + LINE tab; 100% → red, auto sends stop, manual send blocked; share button still works.
- Error mapping to Thai reasons: 400 bad request, 401 token ผิด, 403, 429 โควตาเต็ม/ส่งถี่เกิน, 5xx LINE ขัดข้อง (one retry later via alarm with same retry key).
- Rich menu: **NOT DONE (decision 3f)** — the keyword reply (`บิล` / `ดูบิล`) plus the welcome text cover "ดูบิลล่าสุด"; a rich menu needs image assets and a separate LINE API flow, left for later if the owner wants it.

## Security checklist (reviewers)
- Webhook signature on every request, raw body, constant-time; no processing before verification.
- Secrets never in responses, logs, activity log, backups, sync, error messages.
- Public `/d/` exposes only one document; token unguessable; same error for all invalid cases; cancelled docs dead; rate-limited.
- userId/displayName ADMIN only and stripped from backups.
- No duplicate sends (retry key, dedupe of reminders/receipts, webhook event dedupe); no send to wrong person (recipients resolved from the document's tenancy chain only; unlink on move-out).
- Slip from LINE never auto-confirms money.

## Build order
1. 3a (+ LINE HTTP helper, mock in tests) → review (secret/signature)
2. 3b → review (binding/privacy)
3. DocLinks + 3c → review (public link)
4. 3d
5. 3e → review (slip/payment)
6. 3f + UI polish → final Opus review → one fix round → short re-review → all test suites → v1.24.0

## Implementation notes 3e/3f (as built)
- `LineSlips` table (Cloudflare only; BILL_SHEETS) has an extra `messageId` column (for retry + de-dup) and `updatedAt`. userId/displayName are stripped from Drive backup/export/CSV like `LineMessages`; the table is skipped on restore.
- Image flow: `lineWebhookEvent_` inserts the row first (`รอตรวจ`, note "กำลังดึงรูป") and returns `slip`; `server.mjs lineSlipFetch` downloads (image/jpeg|png|webp|gif only, ≤ 10 MB counted while streaming), stores `LSL-…` and replies `_slip_ack`. Failure keeps the row with note "ดึงรูปไม่สำเร็จ — …" (owner can `line.slip.retry`) and replies `_slip_fail`. Unlinked senders get `_slip_unlinked` and nothing is stored. Max 20 pending slips per sender; same `messageId` is never stored twice.
- DO SQLite rows are ≤ ~2 MB, so `blobPut` splits payloads > 900k chars into rows `id#0…` (main row = `@@chunks:N`); `blobGet/blobDelete` reassemble/remove them.
- `billBlobIsPrivate_` now covers `PID-` and `LSL-` (kept out of Drive backup, export, public pages, logo/photo references). `billFile.get` serves `LSL-` to EDITOR+ only.
- `billPay.record` accepts `lineSlipId`: forces `รอตรวจ`, attaches the blob id as the slip, and marks the LineSlips row `บันทึกแล้ว` + `paymentId` in the same request (second attempt is refused). "ไม่ใช่สลิป" (`line.slip.reject`) deletes the image.
- Keyword `บิล`/`ดูบิล`: linked users only; latest issued INV with remaining > 0 in the transfer chain → `_latest_bill` with a fresh DocLink (older links of that bill are revoked, same rule as sending), else `_no_bill`; 20 s per-user cooldown; everything else gets no reply.
- 3f: `line.status` (EDITOR+, quota level ok/warn/full), `line.log.list`, `line.log.retry` (failed rows only; new row/new retry key; refused if quota full, recipient unlinked, or the DocLink in the text is revoked/expired; original row gets `resentId`). Quota banner (yellow ≥ warn %, red at 100 %) on the Bills page and the LINE tab; `lineBillSend_` refuses at 100 %; auto sends were already skipped at 0 left.
