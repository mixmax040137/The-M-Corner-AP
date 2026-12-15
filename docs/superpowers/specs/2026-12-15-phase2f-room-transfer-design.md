# Phase 2f — Room transfer (ย้ายห้อง) (v1.23.0)

Owner approved 15 Dec 2569. Last phase of phase 2. Builds on 2a (Tenants/Tenancies), 2b (contracts),
2c (move-in, meters, RD), 2d (bookings), 2e (move-out calc, asset check, multi-bill per room-month).

## Goals / rules
1. Same tenant (by `tenantId`) moves from room A to room B. Horga-like UI: button "ย้ายห้อง" in the room's tenant tab.
2. Destination list = all rooms; selectable only if vacant on the move date (vacant now, or active tenancy whose
   endDate ≤ move date) AND no booking (2d `Bookings` status `จอง`) for that room, AND no other pending transfer into it.
   Labels: "ว่าง", "ว่างวันที่ dd/mm/yyyy", "มีผู้เช่า", "มีการจอง", "กันไว้ย้ายห้อง".
3. No RO is issued. Old-room final charges are **carried as lines on the next INV of the new tenancy**.
4. No double rent in the move month: the month of the move is billed by the old tenancy (its INV/RI already covers it).
   The new tenancy's first billing month = month after the move date. No RI for the new tenancy. If rents differ,
   no automatic difference — owner may add a manual carry line.
5. Deposit moves with the tenant. Difference handling (see Deposit).
6. Outstanding bills of the old tenancy stay owed by the same tenant; payable from the new room; late fees unchanged.
7. Everything owner-editable; money in integer satang; no สคบ. caps/warnings; no Apps Script dependence;
   no new columns in synced sheets (Rooms etc.); SCHEMA_VERSION unchanged.
8. New document numbers: only RD (extra deposit) via existing `billDocNextNo_('RD')` — main server only, cancel not delete.

## Data model (Cloudflare-only tables)
- New tenancy row for room B, same `tenantId`, with `movedFromTenancyId` = old tenancy id.
  Old tenancy: ended at move date with `endReason` = `ย้ายห้อง` (or equivalent field) and `movedToTenancyId`.
  Add columns to Cloudflare-only tables only (Tenancies), following existing column-add/upgrade pattern; must
  survive `test/upgrade.js`.
- Table `RoomTransfers` (Cloudflare-only, in automatic backup, personal data none): id, fromTenancyId, toTenancyId (blank
  while scheduled), fromRoom, toRoom, moveDate, status (`กำหนดไว้` scheduled / `เสร็จ` done / `ยกเลิก` cancelled),
  meta (JSON: meters, asset checks, charge lines, deposit decision), createdAt/By, doneAt/By, cancelledAt/By.
- Carry lines: table `BillCarryLines` (or reuse an existing pending-extra-line mechanism if Explore finds one):
  id, tenancyId, transferId, key (`move_elec`, `move_water`, `move_clean`, `move_aircon`, `move_damage:<item>`,
  `manual`), label, amountSatang (may be negative only for `manual` — a discount), status
  (`รอ` pending / `ใช้แล้ว` used + invoiceId / `ยกเลิก`). Invoice drafting for (month, room, tenancyId) pulls pending
  lines of that tenancy into the draft; issuing marks them used; cancelling the invoice returns them to pending.
  Owner can edit/delete pending lines in the transfer record and edit lines in the draft bill as usual.

## Flow (UI: new section in room tenant tab, `src/ui/...` — wizard like 2e move-out, 4 steps)
1. Pick destination + move date (default today). Future date allowed → creates `RoomTransfers` status `กำหนดไว้`
   (blocks destination in list/calendar/booking.save) and stops. On/after the date the room tab shows a banner
   "ถึงวันย้ายห้องแล้ว — ทำต่อ" which resumes at step 2. No automatic switch without meter readings.
   Cancel scheduled transfer allowed.
2. Old room: final meter (type `ย้ายออก`, reuse 2e meter split so the new tenant of room A starts from it),
   asset check (reuse 2e step), charges via reused `moveOutCalc_`-style function: electricity units since last
   billed reading × old room unit price (no minimum), water per room setting, cleaning/aircon from `bill_moveout_items`,
   damages from `room_asset_prices`. These become carry lines instead of RO lines. Old-tenancy unpaid bills: listed
   for info only (not deducted from deposit).
3. New room: start meter (2c style meter reading of type move-in), asset check at entry (2c `RoomConditions`),
   rent/utilities from room B settings (`billRoomCfg_`). Contract: "ใช้สัญญาเดิม" (copy templateId/contractHtml,
   contract start/end unchanged; room fields render from new tenancy) or "ทำสัญญาใหม่จากแม่แบบ" (2b picker).
4. Summary + confirm. Deposit section:
   - old deposit balance = deposits held for the old tenancy (RD deposit lines minus refunds/deductions so far) —
     transferred: new tenancy is treated as holding it (link via movedFromTenancyId; 2e move-out of the new tenancy
     must see the transferred amount).
   - new room deposit setting higher → optional "เก็บส่วนต่าง" → issue RD (deposit line) for the difference on the
     new tenancy (same RD flow as 2c, payment channel chosen).
   - lower → choose "คืนเงิน" (refund record like 2e, no doc no., Finance as 2e refund does) or "ลดในบิลถัดไป"
     (no carry line: `meta.deposit.offsetSatang` stays pending and the owner deducts it from an open invoice of the chain via an RC on channel `หักเงินประกัน`, same as 2e `moveOutDeduct_` — rent income at the RC date, deposit held reduced by the RC; shown as "ส่วนต่างเงินประกันรอหักบิล"). Default: คืนเงิน. Or "ไม่ปรับ" (keep as is).
   Confirm is atomic: end old tenancy (room A → vacant now, Rooms write-back), create new tenancy (room B occupied,
   Rooms write-back tenant/phone/moveIn/status), meters, conditions, carry lines, RD/refund, transfer status `เสร็จ`.
   Move date must be ≤ today at confirm.
- Cancel a done transfer: allowed only if no carry line is used yet and no INV/RC exists for the new tenancy and
  new tenancy has no RD issued (or its RD cancelled first); reverses everything (old tenancy active again, rooms restored,
  meters of the transfer removed, carry lines cancelled). Otherwise refuse with message.

## Party matching / reports
- Tenant identity: unpaid bills of the old tenancy belong to the same tenant. Party-matching (`billSameParty_` etc.)
  must treat tenancies in the same move chain (same tenantId) as the same party for paying/credit/late fees.
- Move-in/move-out reports: a tenancy with `movedFromTenancyId` is not a move-in; one ended by transfer is not a
  move-out. Show a separate count/list "ย้ายห้อง".
- Deposit reports (2e): deposit held moves to new tenancy; no income/refund recorded for the transfer itself.
  Carry lines inside INV count as normal bill income (owner approved) — incl. cleaning/damages.
- Tenant tab history: list of rooms with dates (chain via movedFrom/To).
- Calendar (2d) + room grid: scheduled transfer shown as reserved on destination from moveDate; old room vacant from moveDate.
- Booking.save must refuse a room with a scheduled transfer into it; transfer must refuse a booked room.

## Permissions
- ADMIN only for transfer actions (same as move-out). Read-only views follow existing rules; personal data hidden for non-ADMIN.

## Tests (write first)
Transfer immediate & scheduled; destination eligibility (vacant, ending-before-date, booked, reserved, occupied);
carry lines appear in next draft INV of new tenancy and marked used on issue, restored on INV cancel; no double rent
in move month; first INV month of new tenancy = month after move; meter split (new tenant of room A starts from final
reading; room B start reading used for its first bill); deposit transfer + RD difference + refund + negative carry;
old unpaid bills payable by same tenant from new room; reports don't count transfer as move-in/out; cancel transfer
rules; backup includes new tables; sync unaffected (no synced-sheet columns); 360–1920px UI no overflow.

## Implementation decisions (after Explore)
- Tenancies: append `movedFromTenancyId`, `movedToTenancyId` at END of SCHEMA (Config.gs ~584); expose in `tenancyView_`.
  Old tenancy ends via `tenancyEndApply_(row, moveDate, 'ย้ายห้อง', by, {movedToTenancyId})`. Do NOT set `moveOutDate`
  for a scheduled transfer (tenancyAutoEnd_ would end it as ย้ายออก). `tenancyDepositPending_` must exempt tenancies ended by transfer.
- New tables `RoomTransfers`, `BillCarryLines` in SHEETS + BILL_SHEETS + SCHEMA (update table-count asserts in tests).
- Actions `transfer.get`, `transfer.save` (create/resume scheduled), `transfer.confirm`, `transfer.cancel`, `transfer.carry.save`
  (edit/delete pending carry lines). Add `transfer\.` to ADMIN_ONLY_ACTIONS; verbs must match MUTATING/WRITE lists.
- No per-room deposit setting exists → wizard field "เงินประกันห้องใหม่" (default = transferred balance, owner edits).
  Diff > 0 → optional RD on new tenancy (reuse moveInDraftSave_/moveInConfirm_; make depositSatang accumulate / balance =
  inherited + own RD). Diff < 0 → refund record in transfer meta (like 2e refund, no Finance) or negative carry line, or none.
- Deposit balance (`moveOutDeposit_`/`moveOutDeducted_`) must follow the chain: new tenancy inherits old balance; 2e move-out
  of the new tenancy settles the whole chain. Deposit-held report counts each baht once.
- Move-month cover: a tenancy with `movedFromTenancyId` gets no INV for the month of its moveInDate (status like
  `coveredByRi`, label "ย้ายห้องเดือนนี้ — ค่าห้องคิดที่ห้องเดิม"). Old tenancy's ended row bills the move month (full month).
  Utility lines of the new tenancy start M+1 already (utilOk rule).
- Carry lines: pulled into `buildRow` of the new tenancy's first draft INV (BillInvoices.gs ~409) as their own line keys;
  "used" derived from issued non-cancelled invoices containing the carry line id (so INV cancel restores automatically).
- Party chain: `billSameParty_` treats tenancyIds with the same tenantId in one move chain as same party; open invoices,
  credit, payer choices, outstanding and `tenancyBills_` for the new room include the old room's invoices of the chain;
  late fee: previous-month due of the chain (old room's last bill) counts for the new room's next bill.
- Calendar: new segment types `transfer_in` (destination reserved from moveDate) and old room `moving_out` for scheduled transfers.
  bookingSave_/bookingCheckConvert_ refuse a room reserved by a scheduled transfer; transfer refuses a booked room.
- Reports: move-in/out lists exclude transfers; new "ย้ายห้อง" list/count. Tenant tab: room history via chain.
- UI: new tab/section "ย้ายห้อง" in Tenants.html room window (pattern of tnmoPane/TNMO wizard), ADMIN only.

## Code map (Explore, 15 Dec)
- Schemas: Tenancies Config.gs:555-585 · Tenants :524 · MoveInReceipts :586-615 · Bookings :616 · BillRooms :315-330 ·
  SHEETS :72 · BILL_SHEETS :76-80 · SCHEMA_VERSION :719. Upgrade: ensureSheet_ Util.gs:60 (remap by header).
- Permissions: MUTATING_ACTIONS Auth.gs:23 · ADMIN_ONLY_ACTIONS Auth.gs:29 · WRITE_ACTIONS Api.gs:14 · routes Api.gs:314-331.
- Tenancy.gs: tenancyView_ :217 · tenancyDepositPending_ :240 · tenancySyncRoomRow_ :269 · tenancySave_ :438 ·
  tenancyEnd_ :552 · tenancyPlanMoveOut_ :571 · tenancyAutoEnd_ :588 · tenancyEndApply_ :605 · tenancyBills_ :721.
- MoveOut.gs: presets :79 · asset prices :85 · moveOutDeposit_ :120 · moveOutDeducted_ :133 · meterStartFrom :146 ·
  utilCharge :164 · money :187 · cleanUserLines :208 · utilLine :231 · moveOutCalc_ :268 · damaged items :351 ·
  meterRowsSave :472 / Delete :499 · confirm :507 · cancel :574 · refund :635.
- MoveIn: moveInMeters_ MoveInWizard.gs:73 · saveBillMeters_ BillMeters.gs:328 · moveInDraftSave_ MoveIn.gs:144 ·
  moveInConfirm_ :221 (depositSatang :285) · moveInCancelDrafts_ :403 · billDocNextNo_ BillPayments.gs:46.
- RoomCondition.gs: roomCondFind_ :101 · roomCondSave_ :134. Meter split: BillMeterCalc.gs:38-91.
- BillInvoices.gs: active/tidMatch :81-99 · endedTenancies :107 · extraLines :183 · late :271 · prevDue :280 ·
  draft :292 (RI cover :315-323, :374-379; utilOk :394; buildRow ~:409) · partyCurrent :452 · saveDraft :510 ·
  issue :636 · cancel :700.
- BillPayments.gs party: billPartyInv_ :110 · billPartyPay_ :111 · billSameParty_ :116 · openInvoices :126 · credit :145 ·
  payerChoices :165 · resolvePayer :199 · outstanding :546 · match :616.
- Booking.gs: activeTenancy :94 · save conflict :201-214 · checkConvert :443. BookingCalendar.gs:11 (segments :28-50).
  ui/Booking.html colors :93-116.
- Reports: BillReport.gs billReportCashCalc_ :228-324 (RO :282, deposit held :293-319) · ui/Reports.html:148.
- UI: ui/Tenants.html room window :200-235 (tnRoomLoad :200, tab ids :213/:228) · move-out tnmoPane :546 / TNMO :536 ·
  Views.html:719 grid status · Rent.html menu :15-28.
- Backup: Backup.gs billBackupDump_ :253 (privacy strip :254-267) · wipe overrides.js:75 / server.mjs:966,992 · Sync.gs:28.
- Tests: run.js table count :43 · 2e-1 :6244 · 2e-2 :6584 · cloudflare.js backup tables :679, alarm :1123, Chromium 360px :3154.
- Pitfalls: unique function names across src/*.gs + src/ui/*.html; strict mode; new columns only at end of SCHEMA arrays.

- บิลเก่าที่ไม่มี `tenancyId` (ก่อนเฟส 2a) อยู่กับห้องเดิมต่อไป ไม่ย้ายตามผู้เช่าไปห้องใหม่ (ไม่ roll-over) · ผู้เช่าจ่ายบิลเก่านั้นได้ตามปกติที่ห้องเดิม
- Reversal never deletes the new tenancy: it is ended with endReason `ยกเลิกการย้ายห้อง` (moveOutDate = moveInDate, links cleared) and excluded from room history, tenant history, bills (ended rows), reports and the chain. Cancelled MoveInReceipts rows of the new tenancy do not block reversal (cancel the RD first). A confirm-failure never deletes a tenancy that has a numbered receipt (same void ending).
- `moveInDate` of a tenancy with `movedFromTenancyId` is locked in `tenancySave_`.
- Deposit-held report: transfers add no reductions except recorded refunds (from the refund date) and RC `หักเงินประกัน` (from the RC date).
- Old-room asset check is sent with `transfer.confirm` as `assetOut` (nothing saved before confirm).
