# Phase 2e — Move-out, RO receipt, asset check, multiple bills per month (v1.22.0)

Approved by owner 15 Dec 2569. Workers: read CLAUDE.md, this spec, and the 2c/2d specs. Money = integer satang. All new data in Cloudflare-only tables (no new columns in synced sheets; SCHEMA_VERSION stays 10). No Apps Script dependency.

## Owner decisions (do not re-ask)
1. Horga-like 4-step move-out tab; buttons "ผู้เช่าย้ายออก" / "ผู้เช่าหนี".
2. Last month rent = full month on the normal INV (no proration). Owner may add lines/discount in RO by hand.
3. Deposit is not income when received. Deducted/forfeited deposit = income. Refunded part = not income, not expense (Horga logs refund as expense — we do NOT).
4. RO charges + forfeited deposit → Finance `รายรับอื่น ๆ` (like 2d forfeit), NOT counted in VAT threshold; shown separately like Horga RO ("ไม่นับ (ตรวจกับนักบัญชี)").
5. Abscond: forfeit remaining deposit (default all, amount editable ≤ remaining). Unpaid bills above the deposit stay open on that tenancyId.
6. Future move-out date allowed; room stays occupied until that date; calendar shows "กำลังจะย้ายออก".
7. Everything owner-editable (prices, item lists, labels). No สคบ. caps/warnings.

## Data
- `MoveInReceipts` gains kind `RO` (add to `MOVEIN_KINDS`, Config.gs:91; label in Config.gs:587) and a new column `meta` (JSON, RO only). Cloudflare-only table → new column is safe.
- RO `lines`: `{key, label, satang}`; keys: `elec`, `water`, `clean_<n>` (preset items), `asset_<n>` (damaged assets), `custom`, `discount` (negative). `amountSatang` = sum ≥ 0 (existing `moveInCleanLines_` rule holds).
- RO `meta`: `{mode:'normal'|'abscond', moveOutDate, elec:{before,after,units,rateNote}, water:{...}|null, depositSatang, depositSource:'RD'|'tenancy', deductedRc:[{docNo,satang}], fromDepositSatang, extraDueSatang, forfeitSatang, refundSatang, refund:{date,channel,note,by,at}|null, financeIds:[...]}`. All derived amounts are recomputed server-side on save/confirm; client values ignored.
- Deposit amount D = sum of `deposit` lines of issued RD for the tenancy; if none, `Tenancies.depositSatang` (Horga-imported). Shown read-only in tab with source.
- `BillMeters`: new type `ย้ายออก` in `BILL_METER_TYPES` (Config.gs:84). Row: room, kind ไฟ (and น้ำ if room has water meter), month = move-out month, readAt = moveOutDate, note = tenancyId.
- Tenancies: reuse `moveOutDate`, `endReason` ('ย้ายออก' | 'หนี'); add `roId` (Tenancies is Cloudflare-only).
- Settings (DEFAULT_SETTINGS + BillSettings validation + BillSettings.html):
  - `bill_ro_horga_last` (same pattern as `bill_rb_horga_last`).
  - `bill_moveout_items` JSON `[{label, baht}]` default `[{"label":"ค่าทำความสะอาด","baht":0},{"label":"ค่าล้างแอร์","baht":0}]` — Horga "ตั้งค่ารายการใบเสร็จย้ายออก".
  - `room_asset_prices` JSON `{label: baht}` (penalty per asset label; keep `room_asset_items` format unchanged). Edited next to the asset list.

## Server (new `src/MoveOut.gs`, ADMIN only; add `moveout\.` to ADMIN_ONLY_ACTIONS; `requireBillHost_()` first)
- `moveout.get {tenancyId}` → contract info (contractStart/End, status text "ยังไม่หมดสัญญา"/"หมดสัญญาแล้ว", deposit D + source), open invoices via `billPayOpenInvoices_` with `tenancyParty_` (BillPayments.gs:126), credit, RC-from-deposit already made, room conditions in/out, RO draft/issued, suggested meter start (latest start point before move-out date, see Meter) and preset items.
- Step 1 `moveout.deduct {tenancyId, invoiceId, satang}` → issues an RC through the normal payment-confirm path with internal channel `หักเงินประกัน` (NOT added to `BILL_PAY_CHANNELS` user list; accepted only from this action). Finance row as usual (`รายรับค่าเช่า`), channel `หักเงินประกัน`. Must not exceed D − (already deducted) − (RO from-deposit part if RO issued). Cancel via normal RC cancel. Report cash calc + `billPayFinanceDriftCalc_` must treat this channel as non-cash (show separately).
- Step 2 reuse `roomcond.get/save` phase `out` (already supported). Damaged = `present:false || ok:false`; UI pre-fills RO `asset_<n>` lines from `room_asset_prices` (editable).
- Step 3/4 `moveout.draft.save {tenancyId, mode, moveOutDate, meterElecAfter, meterWaterAfter?, lines, forfeitSatang?, note}` → creates/updates RO draft (one live RO per tenancy). Server computes elec line from meter (see Meter) unless owner overrides satang (keep `elec` line label with before/after/units). Computes: `avail = D − ΣdeductedRc`; `fromDeposit = min(amount, avail)`; `extraDue = amount − fromDeposit`; normal: `refund = avail − fromDeposit`, `forfeit = 0`; abscond: `forfeit = clamp(input ?? avail − fromDeposit, 0, avail − fromDeposit)`, `refund = avail − fromDeposit − forfeit`. Draft with extraDue > 0 shows PromptPay QR for extraDue (existing draft-QR path).
- `moveout.confirm {id, channel?, accountId?, payDate}` → number via `billDocNextNo_('RO', month(payDate))` + `billDocHwCommit_`; Finance rows (write Finance first, row second, delete Finance on failure — Booking.gs pattern): (a) fromDeposit>0 → `รายรับอื่น ๆ` channel `หักเงินประกัน` note `RO… ห้อง …`; (b) extraDue>0 → `รายรับอื่น ๆ` channel cash/`โอน QR` (requires channel); (c) forfeit>0 → `รายรับอื่น ๆ` `หักเงินประกัน` note `ยึดเงินประกัน RO…`. Store ids in `meta.financeIds`. Then: save `ย้ายออก` meter rows, set tenancy `moveOutDate`, `endReason`, `roId`; if moveOutDate ≤ today → end tenancy now (existing `tenancyEnd_` internals: status, `tenancySyncRoomRow_`, `moveInCancelDrafts_`); else keep active (planned).
  - Abscond mode allows extraDue > 0 without payment: extraDue is NOT income; it stays as unpaid text on RO ("ค้างชำระ") — no Finance row (b). Unpaid INVs simply stay open.
- `moveout.cancel {id}` (RO) → status ยกเลิก, keep number, delete all `meta.financeIds` (restore on failure), delete its `ย้ายออก` meter rows, clear tenancy `roId`; if tenancy already ended by this RO → reopen to active only if room has no other active tenancy (else refuse cancel with message). RC-from-deposit are separate receipts (cancel individually).
- `moveout.refund {id, date, channel, note}` → records refund paid in `meta.refund` (no Finance). Editable/clearable.
- `movein.doc` (BillDoc.gs:204) handles RO: title "ใบเสร็จรับเงิน (ย้ายออก)", plus meta for doc: meter before/after/units, deposit summary block (เงินประกัน D · หักบิลค้าง (RC list) · หักค่าใช้จ่ายย้ายออก · ยึด · **คืนผู้เช่า** / **เรียกเก็บเพิ่ม**). QR only when status รอชำระ and extraDue > 0 (amount = extraDue).
- `moveInDraftSave_` / `moveInConfirm_` must keep rejecting RO (RO only via moveout.*). Existing active-tenancy checks stay for RI/RD.

## Meter split (electricity, water same if metered)
- `billMeterUnits_` (BillMeterCalc.gs:38-84): treat `ย้ายออก` as a start point (like `ตั้งต้น`): usage for a month = monthly reading − latest start point in/before that month (latest of ตั้งต้น/ประจำเดือน/ย้ายออก by readAt). So the next room bill (new tenant or none) never re-charges the old tenant's units.
- RO elec units = after − start, start = latest start point (ตั้งต้น/ประจำเดือน/ย้ายออก) with readAt ≤ moveOutDate for that room. Price: same per-unit pricing/rounding the invoice uses for that room (`billRoomCfg_` + `billMeterRound_` helpers; do not invent a rate table). Rollover (meter replaced) → refuse auto and let owner type satang.
- Edge: if the monthly reading of the move-out month was already taken after the move-out date, the old tenant's INV may already cover it — server warns in `moveout.get` (“มีเลขประจำเดือนหลังวันย้ายออกแล้ว”); owner decides.

## Future move-out date + auto end (2a leftover)
- `tenancy.end` (Tenancy.gs:542-559): allow future `moveOutDate` (remove :551 block). Future → status stays `active`, room stays occupied; tenant list/room shows "กำลังจะย้ายออก <date>". Clearing the date undoes the plan.
- `tenancyAutoEnd_()` : for active tenancies with `moveOutDate ≤ today` → end (same as tenancyEnd_). Call lazily at start of: tenants list, bill draft, calendar, move-in save, moveout.get; and from the Cloudflare daily alarm if one exists. Idempotent.
- New tenancy for the room still refused while another is active (unchanged); after auto-end it is allowed.
- Calendar (BookingCalendar.gs:27-38): active with moveOutDate → occupied `to = moveOutDate` + segment `{type:'moving_out'}` label "กำลังจะย้ายออก"; Booking.html renders it (distinct color + legend).

## Multiple bills per month + last-month bill for ended tenancy
- Key changes from (month, room) to (month, room, tenancyId) in `billInvActive_` (BillInvoices.gs:81) and all call sites (:317, :477, :606, `billInvLatestCancelled_`, replacedBy at :624, Issue `expect/base` maps :592-607). Legacy invoices without tenancyId: treat tenancyId '' as its own key and keep old behaviour (one per room-month).
- `billInvDraft_`: per room, rows = current party (as now) + each ended tenancy whose range intersects bill month B (moveOutDate ≥ first day of B and moveInDate ≤ last day of B) and that has no live invoice for B. Ended rows flagged `ended:true`, default not selected for "issue all"; owner ticks to include. Ended tenancy rows use that tenancy's room config/rent (same `billRoomCfg_`) and usage month B−1 units computed only if the tenancy covered that usage (else no utility lines).
- RI-skip rule (:288-351) already per tenancyId — keep.
- `billInvSaveDraft_`/`billInvIssue_` accept explicit `tenancyId` (must be the room's current party or an ended tenancy intersecting B). Vacant-room guard (:345, :475) bypassed only for that.
- UI (bill pages) maps keyed by room → key by invoice key `room|tenancyId`. Two rows for one room show tenant name.

## UI
- `ui/Tenants.html` room view: new tab **ย้ายออก** (after ชำระเงิน; ADMIN only; hidden when no tenancy). Header "ขั้นตอนการย้ายออกจะมี 4 ขั้นตอน", contract box, buttons ผู้เช่าย้ายออก / ผู้เช่าหนี, then STEP 1–4 as Horga (labels per docs/HORGA-RESEARCH.md §6 "แท็บย้ายออก"). Step 2 opens the room-condition editor (phase out) side-by-side with phase in. Summary box: วันที่ย้ายออก*, รายการชำระสำเร็จ, รายการหักจากเงินประกัน, ยอดเงินประกันคืนผู้เช่า / เรียกเก็บเพิ่ม, buttons พิมพ์ใบย้ายออก / เคลียร์บิลค้างชำระและย้ายออก, then "บันทึกการคืนเงินประกัน". Existing `tnrFormEnd` stays (end without RO, now with future-date allowed).
- `ui/InvoiceDoc.html`: RO title/filename "ใบย้ายออก", meter row, deposit summary in A4 (`idocRcptHtml`) and canvas (`idocPaintRcpt`).
- Settings page: `bill_ro_horga_last`, move-out item presets, asset prices.
- Reports (`BillReport.gs` + Reports.html): new block "ย้ายออก" (RO list: room, tenant, date, charges, from deposit, extra, forfeit, refund, refund-paid) and "เงินประกัน" (received RD / deducted (RC หักเงินประกัน + RO) / forfeited / refunded / still held). New RO grouped with Horga RO as not counted for VAT. Deduct-from-deposit Finance rows are income but non-cash (separate line in cash section).
- Must fit 360–1920px.

## 2f readiness
Keep step-2/step-3 logic as reusable functions (`moveOutCalc_(tenancy, input)`, meter start lookup) so room-move can carry charges to the next bill instead of issuing RO.

## Tests
- `test/run.js` new sections `2e-1`…: numbering RO (Horga skip, horga_last, HW, cancel keeps number), money math (normal/abscond/extra due/forfeit clamp), Finance rows + cancel reversal, deduct RC limit, meter split (no double count next bill), future move-out + auto end + calendar segment, two invoices same room-month, ended-tenancy last bill, legacy no-tenancyId invoices unchanged, permission (non-ADMIN refused).
- `test/cloudflare.js`: UI tab smoke, RO doc render, update tenancy.end tests (:1190, :1217, :3042) for future date.
