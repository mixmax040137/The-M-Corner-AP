/**
 * BillDoc.gs — ข้อมูลพร้อมวาดของใบแจ้งหนี้ (เฟส 1d ขั้น 3) · หน้าเว็บไม่คิดเงินเอง วาดจากข้อมูลชุดนี้อย่างเดียว
 *   billBahtText_(satang)  ยอดเป็นตัวหนังสือภาษาไทย
 *   billInvDoc_(p)         { month, rooms?, role } → { month, header, bills:[...], skipped:[...] }
 * บิล "ออกแล้ว" ใช้รายการ/ยอดที่ถ่ายสำเนาไว้ตอนออกเท่านั้น · บิลร่างใช้ผลคำนวณสด (isDraft:true)
 * ไม่ส่งเลขบัตร/เบอร์ผู้เช่า (ระบบไม่มีข้อมูลนี้) · ดูได้เฉพาะผู้แก้ไขขึ้นไป (มีเลขบัญชีเต็ม)
 */

var BILL_DOC_DIGITS = ['ศูนย์', 'หนึ่ง', 'สอง', 'สาม', 'สี่', 'ห้า', 'หก', 'เจ็ด', 'แปด', 'เก้า'];
var BILL_DOC_PLACES = ['', 'สิบ', 'ร้อย', 'พัน', 'หมื่น', 'แสน'];
var BILL_DOC_DRAFT_QR = 'QR ชำระเงินจะแสดงเมื่อออกบิลแล้ว';
var BILL_DOC_NO_DUE = 'ไม่มียอดต้องชำระ';
var BILL_DOC_PAID = 'ชำระแล้ว';
var BILL_DOC_TRANSFER_HINT = 'กรุณาโอนตามยอดในบิล';

/** จำนวนเต็ม 1–999,999 → คำอ่านไทย (hasHigher = มีหลักล้านนำหน้า ให้หลักหน่วย 1 อ่าน "เอ็ด") */
function billDocBelowMillion_(n, hasHigher) {
  var out = '', digits = String(n), len = digits.length;
  for (var i = 0; i < len; i++) {
    var d = Number(digits.charAt(i)), p = len - 1 - i;
    if (d === 0) continue;
    if (p === 0) {
      out += (d === 1 && (len > 1 || hasHigher)) ? 'เอ็ด' : BILL_DOC_DIGITS[d];
    } else if (p === 1) {
      out += d === 1 ? 'สิบ' : (d === 2 ? 'ยี่สิบ' : BILL_DOC_DIGITS[d] + 'สิบ');
    } else {
      out += BILL_DOC_DIGITS[d] + BILL_DOC_PLACES[p];
    }
  }
  return out;
}

/** จำนวนเต็มไม่ติดลบ → คำอ่านไทย (รองรับหลักล้านซ้อน) */
function billDocInt_(n) {
  if (n === 0) return BILL_DOC_DIGITS[0];
  if (n >= 1000000) {
    var high = Math.floor(n / 1000000), low = n % 1000000;
    return billDocInt_(high) + 'ล้าน' + (low ? billDocBelowMillion_(low, true) : '');
  }
  return billDocBelowMillion_(n, false);
}

/** สตางค์ (จำนวนเต็ม) → "…บาทถ้วน" / "…บาท…สตางค์" / "…สตางค์" (ไม่ถึงบาท) */
function billBahtText_(satang) {
  if (typeof satang !== 'number' || Math.floor(satang) !== satang || !isFinite(satang)) throw new Error('ยอดเงินต้องเป็นสตางค์จำนวนเต็ม');
  var neg = satang < 0, s = Math.abs(satang);
  var baht = Math.floor(s / 100), st = s % 100;
  var t;
  if (baht === 0 && st > 0) t = billDocInt_(st) + 'สตางค์';
  else t = billDocInt_(baht) + 'บาท' + (st ? billDocInt_(st) + 'สตางค์' : 'ถ้วน');
  return (neg ? 'ลบ' : '') + t;
}

/** บัญชีของห้อง: accountId ของห้อง → ไม่มี/ไม่พบ ใช้บัญชีหลัก (isDefault) */
function billDocPickAccount_(accounts, accountId) {
  var acc = null;
  if (accountId) accounts.forEach(function (a) { if (String(a.id) === String(accountId)) acc = a; });
  if (!acc) accounts.forEach(function (a) { if (!acc && a.isDefault === true) acc = a; });
  return acc;
}

/**
 * กล่องชำระเงินของบิลหนึ่งใบ — totalSatang = ยอดที่ยังต้องชำระ (บิลที่ออกแล้ว = ยอดบิล − ที่ชำระแล้ว) · paidInFull = ชำระครบแล้ว (ไม่มี QR ขึ้น "ชำระแล้ว") · mode: 'promptpay' (QR จากตาราง) | 'image' (รูป QR ที่อัปโหลด) | 'account' (เลขบัญชีอย่างเดียว) | 'none'
 */
function billDocPay_(acc, totalSatang, room, isDraft, paidInFull) {
  var warn = [];
  if (!acc) {
    return { mode: 'none', warning: 'ห้อง ' + room + ': ยังไม่มีบัญชีธนาคาร (ตั้งบัญชีหลักหรือเลือกบัญชีของห้องในตั้งค่าหอพัก)' };
  }
  if (acc.hideFromTenant === true) {
    return { mode: 'none', hidden: true, warning: 'ห้อง ' + room + ': บัญชีที่ใช้ตั้งไว้ "ซ่อนจากผู้เช่า" จึงไม่แสดงบัญชี/QR บนบิล' };
  }
  var pay = {
    mode: 'account', bank: acc.bank || '', branch: acc.branch || '', accountName: acc.accountName || '', accountNo: acc.accountNo || '',
    qr: null, qrImage: '', hint: '', warning: ''
  };
  // ไม่มียอดต้องชำระ / บิลร่าง → ไม่ให้มี QR ที่สแกนจ่ายได้จริง (ทั้งพร้อมเพย์และรูป QR ที่อัปโหลด) · เลขบัญชียังโชว์ได้
  if (!(totalSatang > 0) || isDraft) {
    pay.placeholder = !(totalSatang > 0) ? (paidInFull ? BILL_DOC_PAID : BILL_DOC_NO_DUE) : BILL_DOC_DRAFT_QR;
    return pay;
  }
  var ppType = String(acc.promptpayType || '');
  if (ppType && ppType !== 'ไม่มี' && acc.promptpayId) {
    if (totalSatang > 0) {
      try {
        var payload = billPpPayload_(ppType, acc.promptpayId, totalSatang);
        pay.mode = 'promptpay';
        pay.qr = { matrix: billQrMatrix_(payload) };
        return pay;
      } catch (e) {
        pay.warning = 'ห้อง ' + room + ': สร้าง QR พร้อมเพย์ไม่ได้ (' + e.message + ')';
      }
    }
  }
  if (acc.qrImage) {
    pay.mode = 'image'; pay.qrImage = String(acc.qrImage); pay.hint = BILL_DOC_TRANSFER_HINT;
  } else if (!pay.accountNo) {
    pay.mode = 'none';
    pay.warning = pay.warning || 'ห้อง ' + room + ': บัญชีธนาคารยังไม่มีเลขบัญชีหรือพร้อมเพย์';
  }
  return pay;
}

function billDocHeader_(vals) {
  return {
    name: vals.bill_name, businessType: vals.bill_business_type, taxId: vals.bill_tax_id, address: vals.bill_address,
    phone: vals.bill_phone, email: vals.bill_email, logo: vals.bill_logo, signature: vals.bill_signature, signer: vals.bill_signer,
    copyMode: vals.bill_copy_mode, footer: vals.bill_footer_invoice, nonVatNote: vals.bill_non_vat_note
  };
}

/** p = { month, rooms?: [ห้อง], role } — ผู้แก้ไขขึ้นไปเท่านั้น */
function billInvDoc_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูใบแจ้งหนี้สำหรับพิมพ์ได้เฉพาะผู้แก้ไขขึ้นไป');
  var draft = billInvDraft_(p.month, p.role);
  var vals = billBuildingValues_();
  var want = null;
  if (p.rooms !== undefined && p.rooms !== null) {
    if (!Array.isArray(p.rooms)) throw new Error('ห้อง: ต้องเป็นรายการ');
    want = {};
    p.rooms.forEach(function (r) { want[String(r)] = true; });
  }
  var billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS);
  var paidMap = billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS));
  var bills = [], skipped = [], warnings = [];
  draft.rooms.forEach(function (r) {
    if (want && !want[r.key]) return;
    if (r.ended && r.status !== 'ออกแล้ว' && !want) return;                       // ร่างของผู้เช่าที่ย้ายออกแล้ว: เปิดดูเมื่อเลือกเองเท่านั้น
    if (r.status === 'ห้องว่าง') return;
    var issued = r.status === 'ออกแล้ว';
    if (!issued && r.status !== BILL_INV_READY) { skipped.push({ room: r.room, reason: r.reasons.join(' · ') || r.status }); return; }
    var inv = r.invoice || {};
    var acc = billDocPickAccount_(accounts, billRooms[r.room] ? billRooms[r.room].accountId : '');
    // บิลที่ออกแล้ว: QR/ยอดชำระ = ยอดบิล − ที่รับชำระแล้ว (ใบเสร็จที่ยืนยัน) · ชำระครบ → ไม่มี QR
    var paid = issued ? Math.min(Math.max(0, paidMap[inv.id] || 0), Math.max(0, r.total)) : 0;
    var remaining = issued ? Math.max(0, r.total - paid) : r.total;
    var pay = billDocPay_(acc, remaining, r.room, !issued, issued && r.total > 0 && remaining <= 0);
    if (pay.warning) warnings.push(pay.warning);
    bills.push({
      room: r.room, key: r.key, ended: !!r.ended, floor: r.floor, tenant: r.tenant, month: draft.month, usageMonth: draft.usageMonth,
      isDraft: !issued, status: issued ? 'ออกแล้ว' : 'ร่าง', invoiceId: inv.id || '',
      docNo: issued ? inv.docNo : '', issueDate: issued ? inv.issueDate : draft.issueDateIfToday, dueDate: issued ? inv.dueDate : draft.dueDate,
      lines: r.lines, subtotal: r.subtotal, roundAdjust: r.roundAdjust, total: r.total, totalText: billBahtText_(r.total),
      paidSatang: paid, remainingSatang: remaining, remainingText: billBahtText_(remaining),
      note: r.note || '', prevDue: r.prevDueText || '', sentAt: inv.sentAt || '', pay: pay
    });
  });
  return { month: draft.month, header: billDocHeader_(vals), bills: bills, skipped: skipped, warnings: warnings };
}

/**
 * ใบเสร็จรับเงิน (เฟส 1e) — p = { ids:[รหัสใบรับเงิน], role } · ผู้แก้ไขขึ้นไปเท่านั้น · ไม่มี QR
 * ออกได้เฉพาะใบ "ยืนยันแล้ว" (มีเลขที่) หรือ "ยกเลิก" ที่เคยมีเลขที่ (วาดลายน้ำ "ยกเลิก") · แสดงชื่อบัญชีรับเงิน ไม่แสดงเลขเต็ม
 * ม.105 ทวิ: ชื่อ+เลขผู้เสียภาษีผู้ออก · เลขที่ · วันที่ · จำนวนเงิน · อ้างเลขใบที่ออกแทน
 */
function billPayDoc_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูใบเสร็จสำหรับพิมพ์ได้เฉพาะผู้แก้ไขขึ้นไป');
  if (!Array.isArray(p.ids) || !p.ids.length) throw new Error('ต้องระบุใบเสร็จที่จะดู');
  if (p.ids.length > 100) throw new Error('ดูใบเสร็จได้ครั้งละไม่เกิน 100 ใบ');
  var vals = billBuildingValues_();
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS);
  var receipts = [], skipped = [];
  p.ids.forEach(function (id) {
    var r = findRow_(SHEETS.BILL_PAYMENTS, String(id));
    if (!r) { skipped.push({ id: String(id), reason: 'ไม่พบใบรับเงิน' }); return; }
    if (!r.docNo) { skipped.push({ id: r.id, reason: 'ใบรับเงินนี้ยังไม่มีเลขที่ใบเสร็จ (' + r.status + ')' }); return; }
    var acc = null;
    accounts.forEach(function (a) { if (r.accountId && String(a.id) === String(r.accountId)) acc = a; });
    var allocs = billPayAllocs_(r).map(function (a) {
      return { invId: a.invId, docNo: String(a.docNo || ''), month: String(a.month || ''), satang: Math.round(billNum_(a.satang)) };
    });
    var credit = Math.round(billNum_(r.creditAdded));
    var amount = Math.round(billNum_(r.amount));
    var room = findRow_(SHEETS.ROOMS, String(r.room), 'room');
    receipts.push({
      id: r.id, docNo: String(r.docNo), status: r.status, cancelled: r.status === 'ยกเลิก',
      room: String(r.room), tenant: room ? String(room.tenant || room.name || '') : '', payer: String(r.payer || ''),
      payDate: String(r.payDate), amount: amount, amountText: billBahtText_(amount),
      allocations: allocs, creditAdded: credit,
      channel: String(r.channel), accountName: acc ? String(acc.accountName || '') : '', bank: acc ? String(acc.bank || '') : '',
      replacesDocNo: String(r.replacesDocNo || ''),
      cancelReason: r.status === 'ยกเลิก' ? String(r.cancelReason || '') : '', cancelledAt: r.status === 'ยกเลิก' ? String(r.cancelledAt || '') : '',
      note: String(r.note || ''), receiver: String(vals.bill_signer || '')
    });
  });
  var header = billDocHeader_(vals);
  header.footer = vals.bill_footer_receipt;
  var warnings = [];
  if (!String(vals.bill_name || '').trim()) warnings.push('ยังไม่ได้ตั้ง "ชื่อผู้ออกบิล" ในตั้งค่าหอพัก — ใบเสร็จต้องมีชื่อผู้ออก (ม.105 ทวิ)');
  if (!String(vals.bill_tax_id || '').trim()) warnings.push('ยังไม่ได้ตั้ง "เลขประจำตัวผู้เสียภาษี" ในตั้งค่าหอพัก — ใบเสร็จต้องมีเลขผู้ออก (ม.105 ทวิ)');
  return { header: header, receipts: receipts, skipped: skipped, warnings: warnings };
}

/**
 * ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c) — p = { ids:[รหัสใบ MoveInReceipts], role } · ผู้แก้ไขขึ้นไปเท่านั้น (เหมือน billPay.doc)
 * ใบที่ออกแล้ว/ยกเลิกที่เคยมีเลข → เอกสารมีเลขที่ · ร่าง "รอชำระ" → ใบแจ้งยอดแรกเข้า (notice) ไม่มีเลขที่ มี QR พร้อมเพย์ตามยอดรวม (บัญชีของห้อง)
 * ร่างที่ยกเลิกโดยไม่เคยมีเลข → ข้าม · ยอดรวมเป็นสตางค์ · บรรทัดติดลบ (หักค่าจอง) ส่งมาตามจริง
 */
function moveInDoc_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ดูใบสำหรับพิมพ์ได้เฉพาะผู้แก้ไขขึ้นไป');
  if (!Array.isArray(p.ids) || !p.ids.length) throw new Error('ต้องระบุใบที่จะดู');
  if (p.ids.length > 100) throw new Error('ดูใบได้ครั้งละไม่เกิน 100 ใบ');
  var vals = billBuildingValues_();
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS);
  var billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var receipts = [], skipped = [], warnings = [];
  p.ids.forEach(function (id) {
    var r = findRow_(SHEETS.MOVEIN_RECEIPTS, String(id));
    if (!r) { skipped.push({ id: String(id), reason: 'ไม่พบใบนี้' }); return; }
    if (r.status === 'ยกเลิก' && !r.docNo) { skipped.push({ id: r.id, reason: 'ร่างที่ยกเลิกแล้ว ไม่มีเลขที่' }); return; }
    if (r.kind === 'RO' && p.role !== ROLE.ADMIN) { skipped.push({ id: r.id, reason: 'ใบย้ายออก: ดูได้เฉพาะผู้ดูแล' }); return; }   // RO มีรายละเอียดการเงิน/ข้อมูลส่วนตัว — ผู้ดูแลเท่านั้น
    var notice = r.status === 'รอชำระ';
    var amount = Math.round(billNum_(r.amountSatang));
    var roExtra = 0, roInfo = null;
    if (r.kind === 'RO') {
      var roMeta = billInvParse_(r.meta, {}) || {};
      roExtra = Math.max(0, Math.round(billNum_(roMeta.extraDueSatang)));
      var mt = function (x) { return x ? { before: x.before === undefined ? null : x.before, after: x.after === undefined ? null : x.after, units: x.units === undefined ? null : x.units } : null; };
      roInfo = {                                    // ใบย้ายออก: เลขมิเตอร์ + สรุปเงินประกัน (ผู้ดูแลเท่านั้นถึงตรงนี้)
        mode: String(roMeta.mode || ''), moveOutDate: String(roMeta.moveOutDate || ''), elec: mt(roMeta.elec), water: mt(roMeta.water),
        depositSatang: Math.round(billNum_(roMeta.depositSatang)), deductedSatang: Math.round(billNum_(roMeta.deductedSatang)), fromDepositSatang: Math.round(billNum_(roMeta.fromDepositSatang)),
        extraDueSatang: roExtra, extraPaid: roMeta.extraPaid === true, forfeitSatang: Math.round(billNum_(roMeta.forfeitSatang)), refundSatang: Math.round(billNum_(roMeta.refundSatang)),
        deductedRc: Array.isArray(roMeta.deductedRc) ? roMeta.deductedRc.map(function (x) { return { docNo: String(x.docNo || ''), satang: Math.round(billNum_(x.satang)) }; }) : []
      };
    }
    var lines = billInvParse_(r.lines, []).map(function (l) { return { key: String(l.key || ''), label: String(l.label || ''), satang: Math.round(billNum_(l.satang)) }; });
    var acc = null;
    accounts.forEach(function (a) { if (r.accountId && String(a.id) === String(r.accountId)) acc = a; });
    var pay = null;
    if (notice) {
      if (r.kind !== 'RO' || roExtra > 0) {                   // RO ร่าง: QR ตามยอดเรียกเก็บเพิ่มเท่านั้น (ไม่มียอด = ไม่มี QR)
        pay = billDocPay_(billDocPickAccount_(accounts, billRooms[String(r.room)] ? billRooms[String(r.room)].accountId : ''), r.kind === 'RO' ? roExtra : amount, String(r.room), false, false);
        if (pay.warning) warnings.push(pay.warning);
      }
    }
    var room = findRow_(SHEETS.ROOMS, String(r.room), 'room');
    receipts.push({
      id: r.id, kind: r.kind, docNo: String(r.docNo || ''), status: r.status, cancelled: r.status === 'ยกเลิก', notice: notice,
      title: r.kind === 'RO' ? (notice ? 'ใบแจ้งยอดย้ายออก' : 'ใบเสร็จรับเงิน (ย้ายออก)') : r.kind === 'RB' ? (notice ? 'ใบแจ้งยอดค่าจอง' : 'ใบเสร็จรับเงิน (ค่าจองห้อง)') : (notice ? 'ใบแจ้งยอดแรกเข้า' : (r.kind === 'RD' ? 'ใบรับเงินประกัน' : 'ใบเสร็จรับเงิน (แรกเข้า)')),
      room: String(r.room), tenant: r.kind === 'RO' ? String(r.payer || '') : r.kind === 'RB' ? (p.role === ROLE.ADMIN ? String(r.payer || '') : horgaMaskName_(r.payer)) : (room ? String(room.tenant || room.name || '') : ''), bookingId: String(r.bookingId || ''), payer: r.kind === 'RB' && p.role !== ROLE.ADMIN ? horgaMaskName_(r.payer) : String(r.payer || ''),
      payDate: String(r.payDate || ''), forMonth: String(r.forMonth || ''), lines: lines, amount: amount, amountText: billBahtText_(amount),
      remainingSatang: amount, paidSatang: 0, pay: pay,
      channel: String(r.channel || ''), accountName: acc ? String(acc.accountName || '') : '', bank: acc ? String(acc.bank || '') : '',
      replacesDocNo: String(r.replacesDocNo || ''),
      cancelReason: r.status === 'ยกเลิก' ? String(r.cancelReason || '') : '', cancelledAt: r.status === 'ยกเลิก' ? String(r.cancelledAt || '') : '',
      note: String(r.note || ''), receiver: String(vals.bill_signer || ''), roInfo: roInfo
    });
  });
  var header = billDocHeader_(vals);
  header.footer = vals.bill_footer_receipt;
  if (!String(vals.bill_name || '').trim()) warnings.push('ยังไม่ได้ตั้ง "ชื่อผู้ออกบิล" ในตั้งค่าหอพัก — ใบเสร็จต้องมีชื่อผู้ออก (ม.105 ทวิ)');
  if (!String(vals.bill_tax_id || '').trim()) warnings.push('ยังไม่ได้ตั้ง "เลขประจำตัวผู้เสียภาษี" ในตั้งค่าหอพัก — ใบเสร็จต้องมีเลขผู้ออก (ม.105 ทวิ)');
  return { header: header, receipts: receipts, skipped: skipped, warnings: warnings };
}
