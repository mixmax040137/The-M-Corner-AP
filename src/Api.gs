/**
 * Api.gs — ประตูเดียวที่หน้าเว็บเรียกเข้ามา
 *
 * ฝั่งหน้าเว็บ:  google.script.run.withSuccessHandler(cb).api('debt.summary', {ledger:'หนี้หลัก'})
 * ทุก action ผ่านการตรวจสิทธิ์ก่อนเสมอ
 */

/**
 * คำสั่งที่เขียนลงชีต — ทำทีละคำสั่งเท่านั้น
 * ชีตไม่มี transaction ถ้าสองคนบันทึก/ลบพร้อมกัน เลขแถวที่อ่านไว้จะเลื่อน
 * และการล้างรายการหมดอายุตอนล็อกอินก็ลบแถวเหมือนกัน — ให้รอคิวกันทีละคน
 * (คำสั่งอ่านไม่ต้องรอ หน้าเว็บจึงไม่ช้าลง)
 */
var WRITE_ACTIONS = /\.(save|delete|savePayment|deletePayment|reconcile|setStatus|bulkBook|toggle|import|backupNow|rotateToken|send|login|unlock|logout|setPin|forgetDevice|forgetAllDevices|changePassword|resetPin|signOutAll|saveDraft|issue|cancel|markSent|record|confirm|reject|edit|setLate|applyDocSeeds|applyRoom|renew|addCo|end|remove|migrateApply|syncRoom|setDefault|saveRoomText|resetRoomText|setTemplate|openLogged|deduct|refund|offset)$/;

function api(action, payload) {
  payload = payload || {};
  REQUEST_ACTOR_ = null;
  syncBegin_();          // จดทุกแถวที่คำสั่งนี้เขียน แล้วส่งให้อีกฝั่งตอนจบ (Sync.gs)
  try {
    // หน้าเว็บที่เปิดค้างไว้ตั้งแต่ก่อน deploy เรียกตรงมาที่นี่โดยไม่ผ่าน doGet
    // ต้องย้ายข้อมูลให้ทันก่อน ไม่งั้นโค้ดใหม่อ่านชีตโครงเก่า (ย้ายแล้ว = อ่าน property ครั้งเดียว)
    runMigrations_();
    var run = function () {
      var role = requireRole_(action, payload);
      var fn = API_ROUTES[action];
      if (!fn) throw new Error('ไม่รู้จักคำสั่ง: ' + action);
      var data = fn(payload, role);
      return data;
    };
    if (!WRITE_ACTIONS.test(String(action))) return { ok: true, data: run() };
    return { ok: true, data: withScriptLock_(function () {
      var data = run();
      SpreadsheetApp.flush();   // เขียนให้ถึงชีตจริงก่อนปล่อยให้คนถัดไปอ่าน
      return data;
    }, 25000) };
  } catch (e) {
    console.error(action + ' -> ' + e);
    return {
      ok: false,
      error: String(e && e.message ? e.message : e),
      // หน้าเว็บใช้ธงนี้เด้งกลับไปหน้าล็อกอินแทนที่จะขึ้นข้อความเฉย ๆ
      needLogin: /เข้าสู่ระบบก่อน/.test(String(e && e.message ? e.message : e))
    };
  } finally {
    try { syncEnd_(); } catch (e2) { console.error('sync -> ' + e2); }   // ซิงก์พลาดต้องไม่ทำให้คำสั่งหลักพัง
  }
}

var API_ROUTES = {

  /* ---------- ระบบ ---------- */
  'app.bootstrap': function (p, role) {
    return {
      app: { name: APP.NAME, subtitle: APP.SUBTITLE, version: APP.VERSION },
      user: whoAmI(p),
      canEdit: roleRank_(role) >= roleRank_(ROLE.EDITOR),
      isAdmin: role === ROLE.ADMIN,
      // เมนู "ตั้งค่าบิล" มีเฉพาะบน Cloudflare (ตาราง Bill* อยู่ที่นั่นอย่างเดียว) — เว็บ Apps Script ซ่อนเมนูนี้
      billSettings: onCloudflare_(),
      floors: FLOORS,
      rooms: ROOMS,
      schema: {
        purchaseCategories: fieldOptions_(SHEETS.PURCHASES, 'category'),
        repairCategories: fieldOptions_(SHEETS.ROOM_REPAIRS, 'category'),
        repairStatuses: fieldOptions_(SHEETS.ROOM_REPAIRS, 'status'),
        priorities: fieldOptions_(SHEETS.ROOM_REPAIRS, 'priority'),
        acStatuses: fieldOptions_(SHEETS.AC_SERVICE, 'status'),
        buildingZones: fieldOptions_(SHEETS.BUILDING_REPAIRS, 'zone'),
        buildingStatuses: fieldOptions_(SHEETS.BUILDING_REPAIRS, 'status'),
        roomStatuses: fieldOptions_(SHEETS.ROOMS, 'status'),
        debtStatuses: fieldOptions_(SHEETS.DEBTS, 'status'),
        payChannels: fieldOptions_(SHEETS.DEBT_PAYMENTS, 'channel'),
        assetStatuses: fieldOptions_(SHEETS.ASSETS, 'status'),
        financeKinds: fieldOptions_(SHEETS.FINANCE, 'kind'),
        financeChannels: fieldOptions_(SHEETS.FINANCE, 'channel'),
        incomeKinds: INCOME_KINDS
      },
      settings: {
        acCycleMonths: Number(getSetting_('ac_cycle_months', 6)),
        warrantyAlertDays: Number(getSetting_('warranty_alert_days', 30)),
        overdueAlertDays: Number(getSetting_('overdue_alert_days', 7)),
        buildingName: getSetting_('building_name', APP.NAME),
        refreshSeconds: Number(getSetting_('refresh_seconds', 300)),
        theme: getSetting_('theme', 'ตามเครื่อง'),
        startPage: getSetting_('start_page', 'แดชบอร์ด'),
        dateFormat: getSetting_('date_format', 'ค.ศ. (2026)'),
        currency: getSetting_('currency', 'บาท'),
        defaultDueDay: Number(getSetting_('default_due_day', 20)),
        ocrEnabled: String(getSetting_('ocr_enabled', 'เปิด')).indexOf('เปิด') === 0,
        ocrAutofill: ocrAutofillMode_(),
        shareLinkEnabled: shareLinkEnabled_()
      },
      version: dataVersion_(),
      sheetUrl: role === ROLE.ADMIN ? getSpreadsheet_().getUrl() : ''
    };
  },

  /** เบามาก — หน้าเว็บเรียกถี่ ๆ เพื่อดูว่าข้อมูลเปลี่ยนหรือยัง */
  'app.version': function () { return { version: dataVersion_() }; },

  'app.dashboard': function (p) { return dashboard_(p.year); },

  /** เบา — หน้าเว็บเรียกบ่อยเพื่ออัปเดตตัวเลขบนเมนูและกล่องแจ้งเตือน */
  'calendar.month': function (p) { return calendarMonth_(p.ym); },
  'app.alerts': function (p) { return alertCenter_(p); },
  // ไม่ได้เขียนชีต (เก็บใน Script Properties) จึงไม่ต้องเข้าคิวเขียน และไม่ทำให้เครื่องอื่นโหลดใหม่
  'app.alertsSeen': function (p) { return markAlertsSeen_(p); },
  'sync.status': function () { return syncStatus_(); },
  'app.search': function (p) { return globalSearch_(p.q); },
  // สลิปนี้เคยบันทึกแล้วหรือยัง (ปุ่มสแกนสลิปเรียกหลังอ่าน QR/เลขอ้างอิงได้)
  'slip.check': function (p) { return slipSeen_(p.refs, p.exceptId); },

  /* ---------- หนี้ (ใช้ร่วมกันทั้งหนี้หลักและหนี้รอง) ---------- */
  'debt.summary': function (p) { return debtSummary_(p.ledger || LEDGER_MAIN, p.year); },
  'debt.overview': function () { return debtOverview_(); },
  'debt.payments': function (p) { return ledgerPayments_(p.ledger || LEDGER_MAIN, p.year); },
  'debt.list': function (p) { return listDebts_(p.ledger); },
  'debt.save': function (p) { return saveDebt_(p.record); },
  'debt.delete': function (p) { return deleteDebt_(p.id); },
  'debt.savePayment': function (p) { return saveDebtPayment_(p.record); },
  'debt.deletePayment': function (p) { return deleteDebtPayment_(p.id); },
  'debt.reconcile': function (p) { return reconcileDebt_(p.record || p); },

  /* ---------- รายการซื้อของ ---------- */
  'purchase.summary': function (p) { return purchaseSummary_(p.year); },
  'purchase.list': function (p) { return listPurchases_(p.year, p); },
  'purchase.save': function (p) { return savePurchase_(p.record); },
  'purchase.delete': function (p) { return deletePurchase_(p.id); },
  'purchase.expiring': function (p) { return expiringWarranties_(p.days); },

  /* ---------- ล้างแอร์ ---------- */
  'ac.matrix': function (p) { return acMatrix_(p.year); },
  'ac.list': function (p) { return listAcService_(p.year, p.room); },
  'ac.save': function (p) { return saveAcService_(p.record); },
  'ac.setStatus': function (p) { return setAcStatus_(p); },
  'ac.delete': function (p) { return deleteAcService_(p.id); },
  'ac.bulkBook': function (p) { return bulkBookAc_(p); },

  /* ---------- ซ่อมแซมตามห้อง ---------- */
  'repair.matrix': function (p) { return repairMatrix_(p.year); },
  'repair.list': function (p) { return listRoomRepairs_(p.year, p.room, p.status); },
  'repair.save': function (p) { return saveRoomRepair_(p.record); },
  'repair.delete': function (p) { return deleteRoomRepair_(p.id); },
  'repair.toggle': function (p) { return toggleRepairItem_(p); },

  /* ---------- ซ่อมแซมตึกโดยรวม ---------- */
  'building.summary': function (p) { return buildingSummary_(p.year); },
  'building.list': function (p) { return listBuildingRepairs_(p.year, p.zone, p.status); },
  'building.save': function (p) { return saveBuildingRepair_(p.record); },
  'building.delete': function (p) { return deleteBuildingRepair_(p.id); },

  /* ---------- ห้อง / ทรัพย์สิน ---------- */
  'room.list': function () { return listRooms_(); },
  'room.profile': function (p) { return roomProfile_(p.room); },
  'room.save': function (p) { return saveRoom_(p.record); },
  'room.setCooling': function (p) { return setRoomCooling_(p.room, p.cooling); },
  'asset.list': function (p) { return listAssets_(p.room); },
  'asset.save': function (p) { return saveAsset_(p.record); },
  'asset.delete': function (p) { return deleteAsset_(p.id); },

  /* ---------- ไฟล์แนบ ---------- */
  'file.upload': function (p) { return uploadFiles_(p); },
  'file.trash': function (p) { return trashFile_(p.id); },

  /* ---------- รายรับ-รายจ่ายรายเดือน ---------- */
  'finance.summary': function (p) { return financeSummary_(p.year); },
  'finance.list': function (p) { return listFinance_(p.year, p.kind); },
  'finance.save': function (p) { if (typeof billPayFinanceGuard_ === 'function') billPayFinanceGuard_(p.record && p.record.id); return saveFinance_(p.record); },
  'finance.delete': function (p) { if (typeof billPayFinanceGuard_ === 'function') billPayFinanceGuard_(p.id); return deleteFinance_(p.id); },

  /* ---------- รายงาน ---------- */
  'report.costPerRoom': function (p) { return costPerRoom_(p.year); },
  'report.upcoming': function (p) { return upcomingSchedule_(p.days); },

  /* ---------- สำรองข้อมูล ---------- */
  'backup.export': function () { return exportAll_(); },
  'backup.csv': function (p) { return exportCsv_(p.sheet); },
  'backup.import': function (p) { return importAll_(p); },
  'backup.sheets': function () {
    return hostSheets_().filter(function (n) { return n !== SHEETS.BILL_FILES; });   // รูปภาพส่งออก CSV ไม่มีประโยชน์
  },

  /* ---------- การแจ้งเตือน ---------- */
  'notify.digest': function () { return buildDigest_(); },
  'notify.send': function () { return sendDigestNow(); },

  /* ---------- ลิงก์แชร์ ---------- */
  'share.links': function (p, role) {
    if (role !== ROLE.ADMIN) return { base: '', appUrl: '', adminUrl: '', viewUrl: '', shareEnabled: false };
    var base = webAppUrl_();
    return {
      base: base,
      appUrl: base,
      adminUrl: base ? base + '?key=' + getSetting_('admin_token', '') : '',
      viewUrl: base ? base + '?key=' + getSetting_('view_token', '') : '',
      shareEnabled: shareLinkEnabled_()
    };
  },
  'share.rotateToken': function () { return rotateViewToken_(); },

  /* ---------- สำรองข้อมูลลง Drive ---------- */
  'backup.backupNow': function () { return backupToDrive_(); },
  'backup.history': function (p, role) { return role === ROLE.ADMIN ? listBackups_() : []; },

  /* ---------- เข้าสู่ระบบ ---------- */

  // เปิดให้เรียกได้ก่อนล็อกอิน (ดู PUBLIC_ACTIONS ใน Auth.gs)
  'auth.ping': function () { return { ok: true, app: APP.NAME }; },
  'auth.me': function (p) { return whoAmI(p); },
  'auth.login': function (p) { return login_(p.username, p.password); },
  'auth.unlock': function (p) { return unlockWithPin_(p.device, p.pin); },

  // ต้องล็อกอินอยู่แล้ว
  'auth.logout': function (p) { return revokeSession_(p._session); },
  'auth.setPin': function (p) { return setPin_(p._session, p.pin, p.device); },
  'auth.forgetDevice': function (p) { return forgetDevice_(p.device); },
  'auth.forgetAllDevices': function (p) { return forgetAllDevices_(p.username || actorUsername_(p)); },
  'auth.changePassword': function (p) {
    var me = actorUsername_(p);
    if (!me) throw new Error('บัญชีนี้เข้าผ่านลิงก์ จึงไม่มีรหัสผ่านให้เปลี่ยน');
    var ok = changePassword_(me, p.oldPassword, p.newPassword);
    // เปลี่ยนรหัสผ่าน (มักเพราะสงสัยว่ามีคนรู้) → ออกจากระบบทุกเครื่องอื่น
    // เครื่องที่กดเปลี่ยนยังอยู่ต่อ ทั้งการเข้าใช้งานและ PIN ของเครื่องนั้น (หน้าเว็บส่ง _device มา)
    var n = revokeAllSessions_(me, [p._session, p._device]);
    if (n) logActivity_('ออกจากระบบเครื่องอื่นหลังเปลี่ยนรหัสผ่าน', me, n + ' รายการ');
    return ok;
  },
  'auth.devices': function (p) {
    var me = actorUsername_(p);
    return me ? listDevices_(me) : [];
  },

  /* ---------- จัดการผู้ใช้ (ผู้ดูแลเท่านั้น) ---------- */
  'user.list': function () { return listUsers_(); },
  'user.save': function (p, role) { return saveUser_(p.record, role); },
  'user.delete': function (p, role) { return deleteUser_(p.username, role, actorUsername_(p)); },
  'user.resetPin': function (p) { return forgetAllDevices_(p.username); },
  'user.signOutAll': function (p) { return revokeAllSessions_(p.username); },

  /* ---------- ตั้งค่า ---------- */
  'settings.list': function (p, role) { return listSettings_(role); },
  'settings.save': function (p) { return saveSettings_(p.values); },

  /* ---------- ตั้งค่าบิล (Cloudflare อย่างเดียว) ---------- */
  'billset.get': function (p, role) { return billSettingsAll_(role); },
  'billBuilding.save': function (p) { return saveBillBuilding_(p.values); },
  'billRoom.save': function (p) { return saveBillRooms_({ rooms: p.rooms, patch: p.patch }); },
  'billService.save': function (p) { return saveBillService_(p.record); },
  'billService.delete': function (p) { return deleteBillService_(p.id); },
  'billRoomService.save': function (p) { return saveBillRoomServices_({ rooms: p.rooms, serviceId: p.serviceId, amount: p.amount }); },
  'billAccount.save': function (p) { return saveBillAccount_(p.record); },
  'billAccount.delete': function (p) { return deleteBillAccount_(p.id); },
  'billUtility.save': function (p) { return saveBillUtility_(p.record); },
  'billUtility.delete': function (p) { return deleteBillUtility_(p.id); },
  'billFile.save': function (p) { return saveBillFile_({ dataUrl: p.dataUrl }); },
  'billFile.get': function (p, role) { return billFile_(p.id, role); },
  'billWater.check': function (p) { return billWaterCheck_(p.month); },
  'billQr.kind': function (p) { return billQrKind_(p.payload); },
  'billCalc.preview': function (p) { return billCalcPreview_(p); },

  /* ---------- จดมิเตอร์ (Cloudflare อย่างเดียว) ---------- */
  'billMeter.get': function (p, role) { return billMeterRound_(p.kind || 'ไฟ', p.month, role); },
  'billMeter.save': function (p, role) { return saveBillMeters_({ entries: p.entries, by: actorUsername_(p), role: role }); },
  'billMeter.delete': function (p, role) { return deleteBillMeter_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'billMeter.effect': function (p) { return billMeterEffect_(p.id); },

  /* ---------- ออกบิล (Cloudflare อย่างเดียว) ---------- */
  'billInv.get': function (p, role) { return billInvDraft_(p.month, role); },
  'billInv.saveDraft': function (p, role) { return billInvSaveDraft_({ month: p.month, room: p.room, tenancyId: p.tenancyId, extras: p.extras, note: p.note, base: p.base, by: actorUsername_(p), role: role }); },
  'billInv.setLate': function (p, role) { return billInvSaveDraft_({ month: p.month, room: p.room, tenancyId: p.tenancyId, late: p.satang, base: p.base, by: actorUsername_(p), role: role }); },
  'billInv.issue': function (p, role) { return billInvIssue_({ month: p.month, rooms: p.rooms, expect: p.expect, base: p.base, by: actorUsername_(p), role: role }); },
  'billInv.doc': function (p, role) { return billInvDoc_({ month: p.month, rooms: p.rooms, role: role }); },
  'billInv.markSent': function (p, role) { return billInvMarkSent_({ id: p.id, sent: p.sent, by: actorUsername_(p), role: role }); },
  'billInv.cancel': function (p, role) { return billInvCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },

  /* ---------- รับเงิน/ใบเสร็จ (Cloudflare อย่างเดียว) ---------- */
  'billPay.record': function (p, role) { return billPayRecord_({ room: p.room, payDate: p.payDate, amount: p.amount, channel: p.channel, accountId: p.accountId, slipRef: p.slipRef, slips: p.slips, note: p.note, payer: p.payer, payerTenancyId: p.payerTenancyId, confirm: p.confirm, replacesDocNo: p.replacesDocNo, lineSlipId: p.lineSlipId, by: actorUsername_(p), role: role }); },
  'billPay.confirm': function (p, role) { return billPayConfirm_({ id: p.id, payer: p.payer, payerTenancyId: p.payerTenancyId, by: actorUsername_(p), role: role }); },
  'billPay.edit': function (p, role) { return billPayEdit_({ id: p.id, room: p.room, amount: p.amount, payDate: p.payDate, channel: p.channel, accountId: p.accountId, note: p.note, payer: p.payer, payerTenancyId: p.payerTenancyId, by: actorUsername_(p), role: role }); },
  'billPay.reject': function (p, role) { return billPayReject_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'billPay.cancel': function (p, role) { return billPayCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'billPay.match': function (p) { return billPayMatch_({ amount: p.amount, payDate: p.payDate, accountId: p.accountId }); },
  'billPay.doc': function (p, role) { return billPayDoc_({ ids: p.ids, role: role }); },
  'billPay.list': function (p, role) { return billPayList_({ month: p.month, room: p.room, status: p.status, role: role }); },
  'billPay.outstanding': function (p, role) { return billPayOutstanding_({ role: role }); },

  /* ---------- ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c · Cloudflare อย่างเดียว) ---------- */
  'movein.draft.save': function (p, role) { return moveInDraftSave_({ record: p.record, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'movein.confirm': function (p, role) { return moveInConfirm_({ id: p.id, payDate: p.payDate, channel: p.channel, accountId: p.accountId, slips: p.slips, note: p.note, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'movein.cancel': function (p, role) { return moveInCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'movein.doc': function (p, role) { return moveInDoc_({ ids: p.ids, role: role }); },
  'roomCond.get': function (p, role) { return roomCondGet_({ tenancyId: p.tenancyId, phase: p.phase, role: role }); },
  'roomCond.save': function (p, role) { return roomCondSave_({ tenancyId: p.tenancyId, phase: p.phase, items: p.items, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  /* ---------- LINE OA (เฟส 3 · Cloudflare อย่างเดียว · ผู้ดูแลเท่านั้น) — ส่วนที่ต้องเรียก LINE ทำใน server.mjs แล้วค่อยมาเรียกคำสั่งเหล่านี้ ---------- */
  'line.settings.get': function (p) { return lineSettingsGet_(); },
  'line.settings.save': function (p) { return lineSettingsSave_({ secret: p.secret, token: p.token }); },
  'line.settings.clear': function (p) { return lineSettingsClear_(); },
  'line.test': function (p) { return lineTestQueue_({ by: actorUsername_(p) }); },
  'line.webhook.setup': function (p) { return lineWebhookPlan_(); },
  'line.quota.refresh': function (p) { requireBillHost_(); return { quota: lineQuotaState_() }; },
  'line.admin.code': function (p) { return lineAdminCodeIssue_(); },
  'line.admin.remove': function (p) { return lineAdminRemove_(p.id); },
  'line.links.list': function (p) { return lineLinksList_({ room: p.room }); },
  'line.code.create': function (p) { return lineCodeCreate_({ tenancyId: p.tenancyId, by: actorUsername_(p) }); },
  'line.code.revoke': function (p) { return lineCodeRevoke_({ tenancyId: p.tenancyId }); },
  'line.link.unlink': function (p) { return lineLinkUnlink_({ id: p.id }); },
  'line.badges': function (p) { return lineBadges_(); },
  'line.bill.preview': function (p, role) { return lineBillPreview_({ month: p.month, rooms: p.rooms, invoiceIds: p.invoiceIds, resend: p.resend, role: role }); },
  'line.bill.send': function (p, role) { return lineBillSend_({ month: p.month, invoiceIds: p.invoiceIds, resend: p.resend, by: actorUsername_(p), role: role }); },
  'line.status': function (p, role) { lineNeedEditor_(role, 'ดูสถานะโควตา LINE'); return lineStatus_(); },
  'line.slip.list': function (p, role) { return lineSlipList_({ role: role }); },
  'line.slip.retry': function (p, role) { return lineSlipRetryPrep_({ id: p.id, role: role }); },
  'line.slip.reject': function (p, role) { return lineSlipReject_({ id: p.id, by: actorUsername_(p), role: role }); },
  'line.log.list': function (p, role) { return lineLogList_({ month: p.month, room: p.room, kind: p.kind, status: p.status, role: role }); },
  'line.log.retry': function (p, role) { return lineLogResend_({ id: p.id, by: actorUsername_(p), role: role }); },
  'line.doclink.revoke': function (p) { return docLinkRevoke_({ kind: p.kind, refId: p.refId }); },

  'signLink.issue': function (p, role) { return signLinkIssue_({ tenancyId: p.tenancyId, by: actorUsername_(p), role: role }); },
  'signLink.status': function (p, role) { return signLinkStatus_({ tenancyId: p.tenancyId, role: role }); },
  'signLink.cancel': function (p, role) { return signLinkRevoke_({ tenancyId: p.tenancyId, by: actorUsername_(p), role: role }); },
  'tenantDoc.list': function (p, role) { return tenantDocList_({ tenantId: p.tenantId, role: role }); },
  'tenantDoc.save': function (p, role) { return tenantDocSave_({ tenantId: p.tenantId, kind: p.kind, dataUrl: p.dataUrl, by: actorUsername_(p), role: role }); },
  'tenantDoc.openLogged': function (p, role) { return tenantDocOpen_({ id: p.id, by: actorUsername_(p), role: role }); },
  'tenantDoc.delete': function (p, role) { return tenantDocDelete_({ id: p.id, by: actorUsername_(p), role: role }); },
  'movein.prefill': function (p, role) { return moveInPrefill_({ room: p.room, tenancyId: p.tenancyId, bookingId: p.bookingId, role: role }); },
  'movein.meter.save': function (p, role) { return moveInMeters_({ tenancyId: p.tenancyId, elec: p.elec, water: p.water, by: actorUsername_(p), role: role }); },
  'movein.list': function (p, role) { return moveInList_({ tenancyId: p.tenancyId, bookingId: p.bookingId, room: p.room, kind: p.kind, status: p.status, role: role }); },

  /* ---------- จองห้อง + ใบเสร็จค่าจอง RB (เฟส 2d · Cloudflare อย่างเดียว) ---------- */
  'booking.list': function (p, role) { return bookingList_({ room: p.room, status: p.status, from: p.from, to: p.to, role: role }); },
  'booking.get': function (p, role) { return bookingGet_({ id: p.id, role: role }); },
  'booking.calendar': function (p, role) { return bookingCalendar_({ from: p.from, to: p.to, role: role }); },
  'booking.settle': function (p, role) { return bookingSettle_({ id: p.id, refundSatang: p.refundSatang, refundDate: p.refundDate, refundChannel: p.refundChannel, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'booking.cancel': function (p, role) { return bookingCancel_({ id: p.id, reason: p.reason, refundSatang: p.refundSatang, refundDate: p.refundDate, refundChannel: p.refundChannel, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  'booking.save': function (p, role) { return bookingSave_({ record: p.record, expectUpdatedAt: p.expectUpdatedAt, by: actorUsername_(p), role: role }); },
  /* ---------- ย้ายออก RO (เฟส 2e · ผู้ดูแลเท่านั้น · Cloudflare อย่างเดียว) ---------- */
  'moveout.get': function (p, role) { return moveOutGet_({ tenancyId: p.tenancyId, moveOutDate: p.moveOutDate, role: role }); },
  'moveout.deduct': function (p, role) { return moveOutDeduct_({ tenancyId: p.tenancyId, invoiceId: p.invoiceId, satang: p.satang, by: actorUsername_(p), role: role }); },
  'moveout.draft.save': function (p, role) { return moveOutDraftSave_({ input: p, by: actorUsername_(p), role: role }); },
  'moveout.confirm': function (p, role) { return moveOutConfirm_({ id: p.id, channel: p.channel, accountId: p.accountId, payDate: p.payDate, slips: p.slips, note: p.note, by: actorUsername_(p), role: role }); },
  'moveout.cancel': function (p, role) { return moveOutCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); },
  'moveout.refund': function (p, role) { return moveOutRefund_({ id: p.id, date: p.date, channel: p.channel, note: p.note, clear: p.clear, by: actorUsername_(p), role: role }); },
  /* ---------- ย้ายห้อง (เฟส 2f · ผู้ดูแลเท่านั้น · Cloudflare อย่างเดียว) ---------- */
  'transfer.get': function (p, role) { return transferGet_({ input: p, role: role }); },
  'transfer.save': function (p, role) { return transferSave_({ input: p, by: actorUsername_(p), role: role }); },
  'transfer.confirm': function (p, role) { transferChainReset_(); try { return transferConfirm_({ input: p, by: actorUsername_(p), role: role }); } finally { transferChainReset_(); } },
  'transfer.cancel': function (p, role) { transferChainReset_(); try { return transferCancel_({ id: p.id, reason: p.reason, by: actorUsername_(p), role: role }); } finally { transferChainReset_(); } },
  'transfer.offset': function (p, role) { return transferOffset_({ id: p.id, invoiceId: p.invoiceId, satang: p.satang, by: actorUsername_(p), role: role }); },
  'transfer.refund': function (p, role) { return transferRefund_({ id: p.id, date: p.date, channel: p.channel, note: p.note, clear: p.clear, by: actorUsername_(p), role: role }); },
  'transfer.carry.save': function (p, role) { return transferCarrySave_({ input: p, by: actorUsername_(p), role: role }); },

  /* ---------- ผู้เช่า/การเข้าพัก (เฟส 2a · Cloudflare อย่างเดียว) ---------- */
  'tenant.list': function (p, role) { return tenantList_({ scope: p.scope, q: p.q, contractStatus: p.contractStatus }, role); },
  'tenant.get': function (p, role) { return tenantGet_({ id: p.id }, role); },
  'tenant.save': function (p, role) { return tenantSave_({ record: p.record }, role, actorUsername_(p)); },
  'tenancy.listRoom': function (p, role) { return tenancyListRoom_({ room: p.room, tenancyId: p.tenancyId }, role); },
  'tenancy.save': function (p, role) { return tenancySave_({ record: p.record }, role, actorUsername_(p)); },
  'tenancy.renew': function (p, role) { return tenancyRenew_({ id: p.id, months: p.months, start: p.start }, role, actorUsername_(p)); },
  'tenancy.addCo': function (p, role) { return tenancyAddCo_({ tenancyId: p.tenancyId, tenantId: p.tenantId, tenant: p.tenant }, role, actorUsername_(p)); },
  'tenancy.end': function (p, role) { return tenancyEnd_({ id: p.id, moveOutDate: p.moveOutDate, reason: p.reason, clear: p.clear }, role, actorUsername_(p)); },
  'tenancy.remove': function (p, role) { return tenancyRemove_({ id: p.id, reason: p.reason }, role, actorUsername_(p)); },
  'tenancy.syncRoom': function (p, role) { return tenancySyncRoom_({ room: p.room }, role, actorUsername_(p)); },
  'contractTpl.list': function (p, role) { return contractTplList_(role); },
  'contractTpl.get': function (p, role) { return contractTplGet_({ id: p.id, historyIndex: p.historyIndex }, role); },
  'contractTpl.fields': function (p, role) { return contractFields_(role); },
  'contractTpl.preview': function (p, role) { return contractTplPreview_({ id: p.id, html: p.html }, role); },
  'contractTpl.save': function (p, role) { return contractTplSave_({ id: p.id, name: p.name, html: p.html, isDefault: p.isDefault, archived: p.archived }, role, actorUsername_(p)); },
  'contractTpl.remove': function (p, role) { return contractTplRemove_({ id: p.id }, role, actorUsername_(p)); },
  'contractTpl.setDefault': function (p, role) { return contractTplSetDefault_({ id: p.id }, role, actorUsername_(p)); },
  'contract.render': function (p, role) { return contractRender_({ tenancyId: p.tenancyId }, role); },
  'contract.saveRoomText': function (p, role) { return contractSaveRoomText_({ tenancyId: p.tenancyId, html: p.html }, role, actorUsername_(p)); },
  'contract.resetRoomText': function (p, role) { return contractResetRoomText_({ tenancyId: p.tenancyId }, role, actorUsername_(p)); },
  'contract.setTemplate': function (p, role) { return contractSetTemplate_({ tenancyId: p.tenancyId, templateId: p.templateId }, role, actorUsername_(p)); },
  'tenancy.migratePreview': function () { return tenancyMigratePreview_(); },
  'tenancy.migrateApply': function (p, role) { return tenancyMigrateApply_({ acceptDifferences: p.acceptDifferences, previewKey: p.previewKey }, role, actorUsername_(p)); },

  /* ---------- รายงานสรุป (Cloudflare อย่างเดียว · ผู้ดูแลเท่านั้น · อ่านอย่างเดียว) ---------- */
  'horga.import': function (p) { return horgaImport_({ kind: p.kind, rows: p.rows, by: actorUsername_(p) }); },
  'horga.summary': function () { return horgaSummary_(); },
  'horga.rooms': function () { return horgaRooms_(); },
  'horga.applyRoom': function (p) { return horgaApplyRoom_({ room: p.room }); },
  'horgaView.tenants': function (p, role) { return horgaViewTenants_(role); },
  'horgaView.docs': function (p) { return horgaViewDocs_({ type: p.type, from: p.from, to: p.to, q: p.q }); },
  'horga.applyDocSeeds': function (p) { return horgaApplyDocSeeds_({ inv: p.inv, rc: p.rc }); },
  'billReport.invoices': function (p) { return billReportInvoices_({ month: p.month }); },
  'billReport.utility': function (p) { return billReportUtility_({ month: p.month }); },
  'billReport.cash': function (p) { return billReportCash_({ month: p.month }); },
  'billReport.tax': function (p) { return billReportTax_({ year: p.year }); },

  /* ---------- อ่านข้อความจากรูป ---------- */
  'ocr.read': function (p) { return ocrRead_(p); }
};

/** ชื่อผู้ใช้ของคนที่กำลังเรียก (ว่างถ้าเข้าผ่านลิงก์) */
function actorUsername_(payload) {
  return resolveActor_(payload).username || '';
}

/** ดึงตัวเลือก dropdown จาก SCHEMA เพื่อให้หน้าเว็บกับชีตใช้ชุดเดียวกันเสมอ */
function fieldOptions_(sheetName, key) {
  var cols = SCHEMA[sheetName] || [];
  for (var i = 0; i < cols.length; i++) {
    if (cols[i].key === key) return cols[i].options || [];
  }
  return [];
}
