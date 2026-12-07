# Phase 2c — Move-in (RI / RD receipts, meter, room condition, ID photo, online signing)

Approved by owner 7 Dec 2026. Target version 1.20.0. SCHEMA_VERSION unchanged. Everything new lives on Cloudflare only
(new Cloudflare-only tables, no new columns in synced sheets, no dependency on a newer Apps Script).

## Owner decisions
1. Deposit and booking fee are NOT income when received (forfeit/deduct at move-out = income, phase 2e).
2. Mid-month move-in: full month's rent (owner may edit the RI line amount).
3. Cleaning fee at move-out: owner-set + warning (2e only).
4. DO store ID-card photos and DO online contract signing — both in this phase.
5. **No สคบ. 2568 enforcement** (no 3-month cap, no blocks, no legal warnings). Owner adjusts charging himself. Remove any such idea from the design.

## Horga reference (docs/HORGA-RESEARCH.md §6 l.216-234)
Vacant room → "เข้าพักรายเดือน" → tenant → contract (term, deposit lines, deduct booking fee, initial meters) → first-entry receipt.
Tenancy tab shows deposit box (lines, RD no., print) and "ใบเสร็จแรกเข้า" box (first-month rent + common fee → RI).
RD can contain a negative line "หักค่าจองห้องพัก" (2d will fill it from an RB; in 2c owner may type it manually).

## A. Numbering (risky — reviewer)
- Generalise RC numbering to prefixes RC/RI/RD: `<P>` + YYYYMM (pay date, ค.ศ.) + 6-digit seq, restart monthly.
- Next = max(+1) over: own table rows of that prefix+month incl. cancelled; Horga imported receipts with that prefix
  (`horgaMaxSeq_` gets a prefix param; RC callers unchanged); setting `bill_<p>_horga_last` (new settings
  `bill_ri_horga_last`, `bill_rd_horga_last`, editable on the same settings screen as `bill_rc_horga_last`);
  high-water script property `BILL_<P>_HW_<YYYYMM>`, committed only after the row is written (same as `billRcHwCommit_`).
- Number issued only on confirm. Never deleted; cancel keeps the number. Existing RC behaviour must not change (tests).

## B. Table `MoveInReceipts` (Cloudflare-only, in BILL_SHEETS → backup)
Separate from BillPayments (reports/allocations there assume invoices). Fields:
id, kind (RI|RD), status (รอชำระ|ออกแล้ว|ยกเลิก), docNo, tenancyId, room, payer (name snapshot), payDate,
lines JSON `[{key,label,satang,taxTag?}]` (satang may be negative; key e.g. rent, furniture, svc:<id>, deposit, booking_deduct, other),
amountSatang (sum, must be ≥ 0), forMonth (YYYY-MM, RI only = month of moveInDate), channel, accountId, slips, financeId,
replacesDocNo, note, confirmedBy/At, cancelledBy/At/Reason, history, updatedAt.
- Money integer satang everywhere. Optimistic concurrency via updatedAt like other Bill tables.
- Draft (รอชำระ) is editable; issued is locked (cancel + reissue with replacesDocNo, like RC).
- Actions (ADMIN for confirm/cancel; EDITOR may create/edit drafts): `movein.draft.save`, `movein.confirm`, `movein.cancel`, `movein.doc`, `movein.list` (by tenancyId).

## C. Money effects (risky — reviewer)
- RI confirm → `saveFinance_` kind 'รายรับค่าเช่า', note `"RI… ห้อง N"`, store financeId. Cancel → `deleteFinance_` first, restore on failure (copy `billPayCancel_` pattern).
- RD confirm → **no Finance row** (Finance only has รายรับ/รายจ่าย; a deposit row would be counted as income by the old Apps Script). RD lives only in MoveInReceipts.
- Invoice draft (`billInvDraft_`, BillInvoices.gs ~:336): skip a room for bill month X when a non-cancelled RI (issued or draft) exists with same tenancyId and forMonth = X; show reason "เก็บในใบ RI แล้ว". Utilities of month X (usage month) are billed normally in X+1.
- Reports (BillReport.gs): RI counted as income — rent/furniture lines VAT-exempt as rent; service lines via `billReportTagOf_` like INV lines. RD excluded from income, shown in a new section "เงินประกันรับ (ไม่นับเป็นรายรับ)" with totals per month (issued, not cancelled). Cash report: add RD receipts as a separate informational group, not in income totals. Horga RI/RD handling unchanged.

## D. Move-in wizard UI (Tenants.html, vacant room → button "เข้าพักรายเดือน")
Steps (one dialog, next/back, nothing saved until the step's save; resumable from the room):
1. ผู้เช่า — pick existing or new tenant (reuse 2a forms) + ID photo (section F).
2. สัญญา — template (2b), moveInDate, contractStart, months, deposit lines (multi, editable labels/amounts, default from room config if any else empty), optional "หักค่าจองห้องพัก" line (amount, date, ref) → creates/updates the Tenancy via `tenancySave_`. depositSatang = sum of deposit lines.
3. มิเตอร์แรกเข้า — elec + water reading → BillMeters type 'ตั้งต้น', month = month of moveInDate, readAt = moveInDate (via `billMeterSaveRoom_` path). Also write Tenancies.meterElecIn/WaterIn text.
4. สภาพห้อง — section E.
5. รับเงิน — two drafts built: RI (rent from room config `br.rentRoom` + `br.rentFurniture`, service lines from `billInvServiceLines_`) and RD (deposit lines − booking deduct). All lines editable/add/remove. Shows PromptPay QR for amount due (reuse 1d QR, account per room) + total. "ยืนยันรับเงิน" per receipt (date, channel, account, slip) → issue number.
- Must work 360–1920px. Labels like Horga.

## E. Room condition record
- Settings: master item list `room_asset_items` (Settings sheet key, JSON array of labels; default = Horga 16 items from HORGA-RESEARCH l.205) — owner editable in ตั้งค่าหอพัก.
- Table `RoomConditions` (Cloudflare-only, BILL_SHEETS): id, tenancyId, room, phase ('in' now, 'out' in 2e), items JSON `[{label, present:bool, ok:bool, note, photos:[blobRef]}]`, recordedAt/By, history, updatedAt.
- Photos via existing blob store (`saveBillFile_`, client-side compress ≤400KB); include table in orphan scan (`billImageRefsAmong_`). These photos DO go to Drive backup.
- Printable "บันทึกสภาพห้อง (แนบท้ายสัญญา)" A4 page, shown also on the signing page.

## F. ID-card photos (risky — reviewer, privacy)
- Store as blobs; reference in new Cloudflare-only table `TenantDocs`: id, tenantId, kind ('idcard'), blobRef, uploadedAt/By, deletedAt/By. (Not a column in Tenants.)
- ADMIN only, server-side (non-admin: no list, no fetch). Blob fetch for these refs must check ADMIN.
- **Excluded from Drive backup**: mark blobs (e.g. key prefix `pid_` or a private flag) so `doBillBackup` never sends them; TenantDocs rows are stripped from Drive backup like TENANT_PRIVATE_KEYS. Orphan purge must know these refs.
- Delete button (hard delete blob, keep row with deletedAt). Access log: each view/upload/delete appended to history.
- UI: in tenant form + wizard step 1; ID number displayed as last 4 digits only where shown outside the ADMIN edit form.

## G. Online signing (risky — reviewer, security)
- ADMIN creates a link for a tenancy: random token ≥128 bits (crypto), store only SHA-256 hash in table `SignLinks` (Cloudflare-only): id, tenancyId, tokenHash, createdAt/By, expiresAt (7 days), revokedAt, usedAt, signerName, signatureBlobRef, contractHash, conditionHash, userAgent, ipHash. One active link per tenancy (new one revokes old).
- Public routes (server.mjs + rent proxy): GET `/sign/<token>` page (new small `src/ui/Sign.html`), POST `/sign/api` actions `sign.view` / `sign.submit` only. No session, no other actions reachable. Rate-limit per IP hash (e.g. 20 req/10 min) and constant-time compare.
- `sign.view` returns the rendered contract (sanitised, 2b `contractRender_` with real values — it is the tenant's own data) + condition record, only while valid (not expired/revoked/used).
- `sign.submit`: consent checkbox + typed name + canvas signature PNG (≤200KB) → store blob, hashes of the exact contract HTML and condition record shown, mark used. Afterwards link shows "เซ็นแล้ว" only.
- Contract print: `{ลายเซ็นผู้เช่า}` field shows the signature image + signed date when signed (else blank line as now). Witness lines stay paper.
- ADMIN UI: in tenancy contract tab — "สร้างลิงก์เซ็นออนไลน์" (copy / share via LINE), status, revoke.
- Signature blobs go to Drive backup (part of contract); SignLinks backup keeps no token (hash only).

## H. Receipt documents (RI/RD)
Reuse 1e: `billDocHeader_`, A4 original+copy, mobile canvas PNG, share/download. Generalise receipt rows to a `lines` array (negatives shown with sign). Title: RI "ใบเสร็จรับเงิน (แรกเข้า)", RD "ใบรับเงินประกัน". ม.105 ทวิ fields as RC. Cancelled watermark. Draft = "ใบแจ้งยอดแรกเข้า" with QR, no number.

## Build order (builder = one Sonnet agent, tests first, no commits)
1. A + B (numbering, table, draft/confirm/cancel without Finance) → reviewer
2. C (Finance, INV skip, reports) → reviewer
3. D wizard + meter
4. H documents
5. E condition record
6. F ID photos → reviewer
7. G online signing → reviewer
Then Opus overall review → fixes → full test suite.

## Tests (minimum)
Numbering skips Horga + setting + HW, no gaps, cancel keeps number, RC unchanged; RD negative line, amount ≥0; RI Finance row + cancel removes; RD no Finance; INV skip only for that tenancy/month; reports RI income / RD excluded; non-admin cannot read ID photos; ID blobs never in Drive backup; sign token expiry/revoke/used/rate-limit/only sign actions public; signature appears in contract render.
