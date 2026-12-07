# Phase 2d — Booking (RB receipt) + room calendar

Approved by owner 7 Dec 2026. Target version 1.21.0. SCHEMA_VERSION unchanged. Everything new lives on Cloudflare only
(new Cloudflare-only table + new fields on Cloudflare-only MoveInReceipts; no new columns in synced sheets; no dependency
on a newer Apps Script). Builds on 2a (Tenants/Tenancies), 2c (MoveInReceipts, `billDocNextNo_`, wizard, TenantDocs).

## Owner decisions
1. Booking fee is NOT income when received (no Finance row). Forfeit on cancel = income.
2. One open booking per room (status `จอง`). Booking an occupied room is allowed with a warning.
3. Forfeit counts as income in reports (own line "ยึดค่าจอง"), NOT counted toward VAT threshold (await accountant, like late fees).
4. Monthly bookings only (no daily booking).
5. No สคบ. 2568 enforcement/warnings.
6. Look/labels like Horga (docs/HORGA-RESEARCH.md §6 l.215–219, 230).

## A. Settings (owner-editable in ตั้งค่าหอพัก, Settings sheet keys — no new columns)
- `booking_fee_default` (baht, default empty = 0) — prefilled fee.
- `booking_channels` (JSON array of labels, default `["จองโดยตรงกับที่พัก"]`).
- `bill_rb_horga_last` (last RB number issued in Horga) next to `bill_rc/ri/rd_horga_last`.

## B. Table `Bookings` (Cloudflare-only, in BILL_SHEETS → backup; personal data handled like Tenancies)
id, room, tenantId (2a Tenants), bookedAt (YYYY-MM-DD), channel, expectedMoveIn (YYYY-MM-DD),
feeSatang (int ≥ 0), note, status (`จอง` | `เข้าพักแล้ว` | `ยกเลิก`), rbId (MoveInReceipts id or ''),
tenancyId (set on conversion), cancelledAt/By, cancelReason, refundSatang, refundDate, refundChannel,
forfeitSatang, forfeitFinanceId, history, updatedAt (optimistic concurrency like other Bill tables).
- Save rules: room exists; tenantId exists; at most one `จอง` booking per room (server check, also on update);
  fee integer satang ≥ 0; dates valid. Warning (not block) if room has an active tenancy. Status `จอง` editable;
  others locked. feeSatang cannot change once RB issued (cancel RB first).
- Actions: `booking.list` (filters: room, status, month range), `booking.get`, `booking.save` (EDITOR+),
  `booking.cancel` (ADMIN), `booking.calendar` (EDITOR+, see F). Non-ADMIN: tenant private fields masked like 2a.

## C. RB receipt (risky — reviewer: numbering)
- Stored in `MoveInReceipts` with kind `RB`, new field `bookingId` (tenancyId empty until conversion — then filled).
  Single line `{key:'booking', label:'ค่าจองห้องพัก', satang: feeSatang}` (label editable).
- Number via `billDocNextNo_('RB')` exactly like RI/RD: month of payDate, own rows incl. cancelled, Horga imported RB
  (HorgaReceipts docNo prefix RB), `bill_rb_horga_last`, high-water `BILL_RB_HW_<YYYYMM>` committed after write;
  data wipe must keep `BILL_RB_HW_*` (see commit 173f298 for RI/RD).
- Flow: booking.save with fee > 0 creates/updates an RB draft (รอชำระ) → `movein.confirm` (ADMIN) issues number
  (date, channel, account, slip). Draft doc = "ใบแจ้งยอดค่าจอง" with PromptPay QR (account per room, 1d), no number.
  Fee 0 → no RB.
- **No Finance row** for RB. Cancel RB (ADMIN, reason) allowed only while booking is `จอง` and not converted; keeps number.
- Doc title "ใบเสร็จรับเงิน (ค่าจองห้อง)", same header/A4 original+copy/mobile canvas/LINE share/cancel watermark as RI/RD.

## D. Convert to tenancy ("เข้าพักรายเดือน" on a `จอง` booking)
- Opens the 2c 5-step wizard prefilled: tenant = booking.tenantId, room, moveInDate = expectedMoveIn.
- Only allowed when the room has no active tenancy (wizard rule) — show clear message otherwise.
- If RB issued: RD gets line `{key:'booking_deduct', label:'หักค่าจองห้องพัก (RB… ลงวันที่ d/m/yyyy)', satang:-min(fee, depositSum)}`;
  if fee > deposit sum, remainder goes as a negative `booking_deduct` line on RI. Neither receipt total < 0.
  Contract fields "หักจากค่าจอง / เมื่อวันที่ / อ้างอิงใบเสร็จค่าจอง" filled from RB if 2b/2c has such fields.
  If RB not issued (draft/0): no deduct line.
- On tenancy creation (wizard step 2 save): booking.status → `เข้าพักแล้ว`, booking.tenancyId set, RB.tenancyId set.
  Idempotent; resumable wizard must not double-convert.
- The deduction is not income (it moves booking money to deposit/rent; RI income counts its net lines as today —
  reviewer: make sure report income for RI with negative booking_deduct line is net, and the booking money is
  not counted twice).

## E. Cancel booking (risky — reviewer: money)
- ADMIN, dialog: reason + "คืนเงินมัดจำจอง" amount (0..fee issued, default fee) + refund date/channel.
- forfeit = issuedFee − refund. If forfeit > 0 → `saveFinance_` kind `รายรับอื่น ๆ`, amount baht, date = cancel date,
  note `"ยึดค่าจอง RB… ห้อง N"`; store forfeitFinanceId. Failure → nothing saved (write Finance first, then booking; on
  booking write failure delete Finance row — copy `billPayCancel_` care).
- Refund part: only recorded on the booking (no Finance row — RB never was income).
- Booking with no issued RB: cancel = status only (refund/forfeit 0); any RB draft is cancelled.
- Cancelled booking cannot be reopened (create a new booking).
- Finance row created here is protected like RC rows (warn/deny edit/delete via the existing Finance drift guard if
  it is generic; otherwise note it).

## F. Calendar page "จองห้อง" (new `src/ui/Booking.html`, menu item in main web + Rent menu like Tenants)
- `booking.calendar(from, to)` returns per room: segments `{type, from, to, label, refId}` with types
  `occupied` (active tenancy from moveIn; open-ended), `ending` (last 30 days before tenancy contract end date, if set),
  `booked` (from expectedMoveIn of `จอง` booking, open-ended to range end), vacant = gaps. Tenant names only for ADMIN
  (others: room/status only).
- Desktop: grid rooms × days of month, prev/next month, today highlighted, coloured bars (green vacant, yellow booked,
  blue occupied, orange ending), click bar → booking/tenancy detail. Mobile (<768px): grid scrolls horizontally with
  sticky room column + toggle to card list per room. No horizontal page overflow 360–1920px, max width 1320px.
- "สรุปวันนี้": move-ins today (bookings expectedMoveIn = today), upcoming 7 days, overdue (`จอง` past expectedMoveIn,
  label "เลยวันเข้าพัก").
- Button "เพิ่มการจอง" + booking list (filters status). Booking form (Horga order): ผู้จอง (pick tenant or new via 2a form
  + ID photo 2c, ADMIN), วันที่จอง, ช่องทางการจอง*, วันที่เข้าพัก*, ห้อง* (all rooms; occupied marked), ค่าจอง, หมายเหตุ.
- Tenants.html room view: tab "จองห้อง" listing that room's bookings + "เพิ่มการจอง" + "เข้าพักรายเดือน" on open booking.

## G. Reports (BillReport.gs)
- New section "ค่าจองรับ (ไม่นับเป็นรายรับ)" per month: RB issued not cancelled (like RD deposit section).
- Forfeit: income line "ยึดค่าจอง" (from Bookings.forfeitSatang by cancel month, or the Finance row — avoid double count
  with Finance-based cash report); excluded from VAT threshold, listed under "ไม่นับ (ตรวจกับนักบัญชี)".
- Horga RB history: keep current handling (shown separately, not income).
- Cash report: RB as informational group, refunds shown as informational outflow.

## H. Backup / privacy
- Bookings in BILL_SHEETS backup; tenant private data stays in Tenants (Bookings only holds tenantId).
- Upgrade path: tables created on first use (like 2c); test/upgrade.js case with existing 2c data.

## Build order (one builder, tests first, no commits)
1. Settings keys + `Bookings` table + `booking.save/list/get` + overlap rule (tests).
2. RB numbering + draft/confirm/cancel via MoveInReceipts + docs (→ reviewer).
3. Cancel booking refund/forfeit + Finance (→ reviewer).
4. Conversion: wizard prefill + booking_deduct on RD/RI + status link (→ reviewer).
5. `booking.calendar` + Booking.html + Tenants tab + menu (main + Rent).
6. Reports + backup + upgrade test + verify-bundle/cloudflare UI tests (360/768/1920 no overflow).

## Tests (minimum)
Overlap blocked (same room second `จอง`), allowed after cancel/convert · occupied-room warning · RB number continues
after Horga RB + `bill_rb_horga_last` + HW, never reused after cancel · RB not in Finance · forfeit Finance row amount =
fee − refund, refund=fee → no Finance row, rollback on failure · conversion: RD deduct line + RI remainder when fee >
deposit, totals ≥ 0, booking→เข้าพักแล้ว once · RB cancel blocked after conversion · reports: RB section, forfeit line,
not VAT · calendar segments · non-ADMIN masking · existing RC/RI/RD tests unchanged.
