/**
 * MoveIn.gs — ใบเสร็จแรกเข้า RI / ใบรับเงินประกัน RD (เฟส 2c ขั้นที่ 1)
 * ตาราง MoveInReceipts อยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์ · อยู่ใน BILL_SHEETS จึงเข้าไฟล์สำรอง) · เงินเป็นสตางค์จำนวนเต็ม
 * ร่าง (รอชำระ) แก้ได้ · ออกแล้วล็อก (ยกเลิกแล้วออกใหม่โดยใส่ replacesDocNo) · เลขออกตอนยืนยันเท่านั้น · ยกเลิกแทนการลบ เลขคงอยู่
 * เลขเอกสาร = <RI|RD> + YYYYMM (เดือนของวันที่รับเงิน ค.ศ.) + ลำดับ 6 หลัก เริ่มใหม่ทุกเดือน (ดู billDocNextNo_ ใน BillPayments.gs)
 * RI ที่ยืนยัน → ลงรายรับค่าเช่าในชีต Finance (ยกเลิก = ลบแถวนั้นก่อน) · RD ไม่ลง Finance เด็ดขาด (เงินประกันไม่ใช่รายรับ) · รายงาน/ออกบิลดู BillReport.gs / BillInvoices.gs
 */

var MOVEIN_LINES_MAX = 30;
var MOVEIN_LABEL_MAX = 80;
var MOVEIN_TAG_MAX = 20;
var MOVEIN_KEY_RE = /^[A-Za-z0-9:_-]{1,40}$/;
var MOVEIN_HISTORY_MAX = 30;

function moveInPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > MOVEIN_HISTORY_MAX ? hist.slice(hist.length - MOVEIN_HISTORY_MAX) : hist);
}

/** สตางค์จำนวนเต็ม (ติดลบได้ ห้าม 0) · ค่าอื่น → error */
function moveInCleanSatang_(v, label) {
  var n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^-?\d+$/.test(v.trim())) n = Number(v.trim());
  else if (v === '' || v === null || v === undefined) throw new Error(label + ': กรุณาระบุจำนวนเงิน');
  else throw new Error(label + ': ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม');
  if (!isFinite(n) || Math.floor(n) !== n) throw new Error(label + ': ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม');
  if (n === 0) throw new Error(label + ': จำนวนเงินต้องไม่เป็น 0');
  if (Math.abs(n) > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error(label + ': สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

/** ตรวจบรรทัดรายการ → { lines, amount } (amount = ผลรวม ต้อง ≥ 0) */
function moveInCleanLines_(v) {
  var list = Array.isArray(v) ? v : billInvParse_(v, null);
  if (!Array.isArray(list) || !list.length) throw new Error('รายการ: ต้องมีอย่างน้อย 1 บรรทัด');
  if (list.length > MOVEIN_LINES_MAX) throw new Error('รายการ: มีได้ไม่เกิน ' + MOVEIN_LINES_MAX + ' บรรทัด');
  var out = [], sum = 0;
  list.forEach(function (l, i) {
    l = l || {};
    var n = 'รายการบรรทัดที่ ' + (i + 1);
    var label = billCleanText_(l.label, n + ' ชื่อ', MOVEIN_LABEL_MAX, true);
    var key = String(l.key === undefined || l.key === null || l.key === '' ? 'other' : l.key).trim();
    if (!MOVEIN_KEY_RE.test(key)) throw new Error(n + ': รหัสรายการไม่ถูกต้อง');
    var satang = moveInCleanSatang_(l.satang, n);
    var line = { key: key, label: label, satang: satang };
    var tag = billCleanText_(l.taxTag, n + ' ป้ายภาษี', MOVEIN_TAG_MAX, false);
    if (tag) line.taxTag = tag;
    out.push(line);
    sum += satang;
  });
  if (sum < 0) throw new Error('รายการ: ยอดรวมติดลบไม่ได้');
  return { lines: out, amount: sum };
}

/** ยอดรวมของใบก่อนหักค่าจอง (สตางค์) = ผลรวมบรรทัดที่ไม่ใช่ booking_deduct · RD: ยอดเงินประกันรับจริง · RI: ยอดค่าเช่าที่เป็นรายรับ */
function moveInGrossSatang_(lines) {
  var s = 0;
  (Array.isArray(lines) ? lines : billInvParse_(lines, [])).forEach(function (l) { if (l && l.key !== 'booking_deduct') s += Math.round(billNum_(l.satang)); });
  return s;
}

/** ยอดเงินประกันของใบ RD = ผลรวมบรรทัดที่ key = deposit เท่านั้น (บรรทัดอื่นเช่นส่วนลดไม่ลดเงินประกันตามสัญญา) */
function moveInDepositSatang_(lines) {
  var s = 0;
  (Array.isArray(lines) ? lines : billInvParse_(lines, [])).forEach(function (l) { if (l && l.key === 'deposit') s += Math.round(billNum_(l.satang)); });
  return s;
}

/** เงินประกันของการเข้าพักที่ย้ายห้องมา = ที่ตามมาจากห้องเดิม + Σ ใบ RD ของการเข้าพักนี้ที่ออกแล้วและไม่ยกเลิก */
function moveInTransferDeposit_(tenancyId) {
  var tn = findRow_(SHEETS.TENANCIES, tenancyId), sum = tn ? transferInheritedSatang_(tn) : 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) { if (r.kind === 'RD' && r.status === 'ออกแล้ว' && String(r.tenancyId) === String(tenancyId)) sum += moveInRowDeposit_(r); });
  return sum;
}

/** เงินประกันของแถว RD (ใช้ในรายงาน) · ไม่มีบรรทัดรายการ = ใช้ยอดรวมเดิม */
function moveInRowDeposit_(r) {
  var lines = billInvParse_(r.lines, []);
  return Array.isArray(lines) && lines.length ? moveInDepositSatang_(lines) : Math.round(billNum_(r.amountSatang));
}

/** ยอดที่หักเป็นค่าจองในใบ (สตางค์ เป็นบวก) */
function moveInBookingDeductSatang_(lines) {
  var s = 0;
  (Array.isArray(lines) ? lines : billInvParse_(lines, [])).forEach(function (l) { if (l && l.key === 'booking_deduct' && l.satang < 0) s += -Math.round(billNum_(l.satang)); });
  return s;
}

/** ยอดก่อนหักค่าจองของแถวใบ · ไม่มีบรรทัดรายการ (ข้อมูลเก่า/ตัวอย่าง) = ใช้ยอดรวมเดิม */
function moveInRowGross_(r) {
  var lines = billInvParse_(r.lines, []);
  return Array.isArray(lines) && lines.length ? moveInGrossSatang_(lines) : Math.round(billNum_(r.amountSatang));
}

function moveInView_(r, canEdit, admin) {
  var out = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') out[k] = r[k]; });
  out.lines = billInvParse_(r.lines, []);
  out.history = billInvParse_(r.history, []);
  if (r.kind === 'RB' && canEdit && admin === false) out.payer = horgaMaskName_(r.payer);     // ชื่อผู้จองในใบ RB: ผู้แก้ไขเห็นชื่อย่อ เหมือนในหน้าจอง
  out.slips = canEdit ? (Array.isArray(r.slips) ? r.slips : splitList_(r.slips)) : [];
  if (r.kind === 'RO') {                                 // ใบย้ายออก: รายละเอียดการเงินเห็นเฉพาะผู้ดูแล
    out.meta = admin === true ? billInvParse_(r.meta, {}) : {};
    if (admin !== true) { out.lines = []; out.payer = ''; out.note = ''; out.slips = []; out.amountSatang = 0; out.history = []; out.channel = ''; out.accountId = ''; out.financeId = ''; out.confirmedBy = ''; }
  } else delete out.meta;
  if (!canEdit) {
    out.payer = ''; out.note = ''; out.financeId = '';
    out.confirmedBy = ''; out.cancelledBy = ''; out.cancelReason = ''; out.createdBy = '';
    out.history = out.history.map(function (h) { var c = Object.assign({}, h); c.by = ''; return c; });
  }
  return out;
}

function moveInCheckFresh_(row, expect) {
  if (expect === undefined || expect === null || String(expect) === '') throw new Error('ต้องส่ง expectUpdatedAt (เวลาแก้ไขล่าสุดของใบที่เห็นบนจอ) — โหลดใบใหม่แล้วลองอีกครั้ง');
  if (String(expect) !== String(row.updatedAt || '')) {
    throw new Error('ใบนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนทำรายการ');
  }
}

function moveInSlipList_(v) { return billPayCleanSlips_(v); }

/**
 * ใบ RI ที่มีบรรทัดค่าเช่า/เฟอร์นิเจอร์ ห้ามซ้อนกับ INV ที่ออกแล้ว (ไม่ยกเลิก) ของการเข้าพักเดียวกันในเดือนเดียวกัน (กันเก็บค่าเช่าซ้ำ)
 * INV ไม่มีรหัสการเข้าพัก (บิลเก่า) → เทียบด้วยห้อง · ซ้อนกัน → error ภาษาไทยบอกทางแก้
 */
function moveInCheckInvOverlap_(tn, forMonth, lines) {
  var hasRent = lines.some(function (l) { return l.key === 'rent' || l.key === 'furniture'; });
  if (!hasRent || !forMonth) return;
  var hit = null;
  readRows_(SHEETS.BILL_INVOICES).forEach(function (r) {
    if (hit || r.status !== 'ออกแล้ว' || String(r.month) !== String(forMonth)) return;
    var same;
    if (String(r.tenancyId || '')) same = String(r.tenancyId) === String(tn.id);
    else {                       // บิลเก่าที่ยังไม่ผูกการเข้าพัก: ใช้ห้อง "และ" ชื่อผู้เช่าตรงกันเท่านั้น (ผู้เช่าคนก่อนในห้องเดียวกันไม่นับ)
      var tnT = findRow_(SHEETS.TENANTS, tn.tenantId);
      same = String(r.room) === String(tn.room) && !!tnT && !!billTenantNorm_(r.tenant) && billTenantNorm_(r.tenant) === billTenantNorm_(tnT.name);
    }
    if (same) hit = r;
  });
  if (hit) throw new Error('ห้อง ' + tn.room + ' ออกบิลค่าเช่าเดือน ' + forMonth + ' ไปแล้ว (' + (hit.docNo || hit.id) + ') — ถ้าจะเก็บค่าเช่าเดือนนี้ในใบ RI ให้ยกเลิกบิล ' + (hit.docNo || '') + ' ก่อน หรือเอาบรรทัดค่าเช่า/ค่าเฟอร์นิเจอร์ออกจากใบ RI');
}

/**
 * p = { record: { id?, tenancyId, kind: 'RI'|'RD', lines, payer?, payDate?, channel?, accountId?, slips?, note?, replacesDocNo? }, expectUpdatedAt?, by, role }
 * ไม่มี id = สร้างร่างใหม่ (หนึ่งการเข้าพักมีใบ RI/RD ที่ไม่ยกเลิกได้อย่างละหนึ่งใบ) · มี id = แก้ร่าง
 */
function moveInDraftSave_(p) {
  requireBillHost_();
  p = p || {};
  var rec = p.record || {};
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  var rows = readRows_(SHEETS.MOVEIN_RECEIPTS);
  var row = null;
  if (String(rec.kind || '') === 'RB') throw new Error('ใบ RB (ค่าจองห้อง) สร้างและแก้จากหน้าจองห้องเท่านั้น');
  if (String(rec.kind || '') === 'RO') throw new Error('ใบ RO (ย้ายออก) สร้างและแก้จากหน้าย้ายออกเท่านั้น');
  if (rec.id) {
    row = findRow_(SHEETS.MOVEIN_RECEIPTS, rec.id);
    if (!row) throw new Error('ไม่พบใบนี้');
    if (row.kind === 'RO') throw new Error('ใบ RO (ย้ายออก) แก้จากหน้าย้ายออกเท่านั้น');
    if (row.kind === 'RB') throw new Error('ใบ RB (ค่าจองห้อง) แก้จากหน้าจองห้องเท่านั้น');
    if (row.status !== 'รอชำระ') throw new Error('แก้ได้เฉพาะร่าง "รอชำระ" — ใบที่ออกแล้วให้ยกเลิกแล้วออกใหม่');
    moveInCheckFresh_(row, p.expectUpdatedAt);
    if (rec.kind && String(rec.kind) !== row.kind) throw new Error('เปลี่ยนชนิดใบไม่ได้ (สร้างใบใหม่แทน)');
    if (rec.tenancyId && String(rec.tenancyId) !== String(row.tenancyId)) throw new Error('เปลี่ยนการเข้าพักของใบไม่ได้ (สร้างใบใหม่แทน)');
  }
  var tenancyId = String(row ? row.tenancyId : (rec.tenancyId || '')).trim();
  var tn = tenancyId ? findRow_(SHEETS.TENANCIES, tenancyId) : null;
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (tn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว — บันทึกหรือแก้ใบแรกเข้า/เงินประกันไม่ได้');
  var kind = row ? row.kind : String(rec.kind || '').trim();
  if (kind !== 'RI' && kind !== 'RD') throw new Error('ชนิดใบ: ต้องเป็น RI หรือ RD');
  var forMonth = '';
  if (kind === 'RI') {
    forMonth = String(tn.moveInDate || '').slice(0, 7);
    if (!BILL_MONTH_RE.test(forMonth)) throw new Error('ใบเสร็จแรกเข้า: การเข้าพักนี้ยังไม่มีวันที่เข้าพัก — กรอกวันที่เข้าพักก่อน');
  }
  var replaces = row ? String(row.replacesDocNo || '') : String(rec.replacesDocNo || '').trim();
  if (!row) {
    var dup = rows.filter(function (r) { return String(r.tenancyId) === tenancyId && r.kind === kind && r.status !== 'ยกเลิก'; })[0];
    if (dup) throw new Error('การเข้าพักนี้มีใบ ' + kind + ' อยู่แล้ว (' + (dup.docNo || 'ร่างที่ยังไม่ออกเลข') + ') — แก้ใบเดิมหรือยกเลิกก่อน');
    if (replaces) {
      var okRep = rows.some(function (r) { return r.docNo === replaces && r.status === 'ยกเลิก' && r.kind === kind && String(r.tenancyId) === tenancyId; });
      if (!okRep) throw new Error('ออกแทนใบเลขที่ ' + replaces + ': ต้องเป็นใบ ' + kind + ' ที่ยกเลิกแล้วของการเข้าพักนี้');
      var dupRep = rows.filter(function (r) { return r.replacesDocNo === replaces && r.status !== 'ยกเลิก'; })[0];
      if (dupRep) throw new Error('ใบเลขที่ ' + replaces + ' มีใบที่ออกแทนอยู่แล้ว');
    }
  }
  var calc = moveInCleanLines_(rec.lines);
  if (kind === 'RI') moveInCheckInvOverlap_(tn, forMonth, calc.lines);
  bookingCheckDeductCap_(tn, calc.lines, row ? row.id : '');
  var payDate = cleanDate_(rec.payDate, 'วันที่รับเงิน', false);
  var channel = String(rec.channel === undefined || rec.channel === null ? '' : rec.channel).trim();
  if (channel && BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  var accountId = String(rec.accountId === undefined || rec.accountId === null ? '' : rec.accountId).trim();
  if (channel === 'โอน' && accountId && !findRow_(SHEETS.BILL_ACCOUNTS, accountId)) throw new Error('บัญชีที่รับเงิน: ไม่พบบัญชีนี้');
  if (channel !== 'โอน') accountId = '';
  var slips = moveInSlipList_(rec.slips);
  var note = billCleanText_(rec.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var payer = billCleanText_(rec.payer, 'ผู้จ่าย', 120, false);
  if (!payer) {
    var t = findRow_(SHEETS.TENANTS, tn.tenantId);
    payer = t ? String(t.name || '') : '';
  }
  var obj = {
    id: row ? row.id : uid_('MI'), kind: kind, status: 'รอชำระ', docNo: '', tenancyId: tenancyId, room: String(tn.room || ''), payer: payer,
    payDate: payDate, lines: JSON.stringify(calc.lines), amountSatang: calc.amount, forMonth: forMonth, channel: channel, accountId: accountId,
    slips: slips, financeId: '', replacesDocNo: replaces, note: note, confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    createdAt: row ? row.createdAt : nowIso, createdBy: row ? row.createdBy : by, updatedAt: nowIso
  };
  var saved;
  if (row) {
    obj.history = moveInPush_(row, { at: nowIso, by: by, action: 'แก้ร่าง', amount: calc.amount });
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, obj);
    logActivity_('แก้ร่างใบ ' + kind, obj.room, obj.id);
  } else {
    obj.history = moveInPush_(null, { at: nowIso, by: by, action: 'สร้างร่าง', amount: calc.amount });
    saved = insertRow_(SHEETS.MOVEIN_RECEIPTS, obj);
    logActivity_('สร้างร่างใบ ' + kind, obj.room, obj.id);
  }
  return { receipt: moveInView_(saved, true) };
}

/** p = { id, payDate, channel, accountId?, slips?, note?, expectUpdatedAt?, by, role } — ผู้ดูแลเท่านั้น · ออกเลขตอนนี้ */
function moveInConfirm_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ยืนยันรับเงินได้');
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row) throw new Error('ไม่พบใบนี้');
  if (row.kind === 'RO') throw new Error('ใบ RO (ย้ายออก) ยืนยันจากหน้าย้ายออกเท่านั้น');
  if (row.status !== 'รอชำระ') throw new Error('ยืนยันได้เฉพาะร่าง "รอชำระ" (ใบนี้' + row.status + 'แล้ว)');
  moveInCheckFresh_(row, p.expectUpdatedAt);
  var isRb = row.kind === 'RB';                  // RB = ค่าจองห้อง: ผูกกับการจอง ไม่ต้องมีการเข้าพัก · ไม่ลง Finance
  var tnC = null;
  if (isRb) {
    var bkC = bookingCheckRb_(row, 'confirm');
    if (Math.round(billNum_(bkC.feeSatang)) !== Math.round(billNum_(row.amountSatang))) throw new Error('ยอดในใบ RB ไม่ตรงกับค่าจองของการจอง — บันทึกการจองอีกครั้งเพื่อปรับร่าง');
  } else {
    tnC = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (!tnC) throw new Error('ไม่พบการเข้าพักของใบนี้');
    if (tnC.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบไปแล้ว — ยืนยันรับเงินไม่ได้ (ใบร่างถูกยกเลิกอัตโนมัติเมื่อจบการเข้าพัก)');
  }
  var forMonthC = row.kind === 'RI' ? String(tnC.moveInDate || '').slice(0, 7) : '';       // เดือนของ RI คิดใหม่จากวันที่เข้าพักปัจจุบันเสมอ (ไม่เชื่อค่าที่เก็บในร่าง)
  if (row.kind === 'RI' && !BILL_MONTH_RE.test(forMonthC)) throw new Error('ใบเสร็จแรกเข้า: การเข้าพักนี้ยังไม่มีวันที่เข้าพัก — กรอกวันที่เข้าพักก่อน');
  var payDate = cleanDate_(p.payDate !== undefined && p.payDate !== null && p.payDate !== '' ? p.payDate : row.payDate, 'วันที่รับเงิน', true);
  if (payDate > todayIso_()) throw new Error('วันที่รับเงิน: เป็นวันในอนาคตไม่ได้');
  var channel = String((p.channel !== undefined && p.channel !== null && p.channel !== '') ? p.channel : row.channel).trim();
  if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  var accountId = billPayCheckAccount_(channel, (p.accountId !== undefined && p.accountId !== null && p.accountId !== '') ? p.accountId : row.accountId);
  var slips = (p.slips !== undefined && p.slips !== null) ? moveInSlipList_(p.slips) : (Array.isArray(row.slips) ? row.slips : splitList_(row.slips));
  var note = (p.note !== undefined && p.note !== null) ? billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false) : String(row.note || '');
  var calc = moveInCleanLines_(row.lines);
  if (row.kind === 'RI' && calc.amount <= 0) throw new Error('ใบเสร็จแรกเข้า: ยอดรวมต้องมากกว่า 0');
  if (isRb && calc.amount <= 0) throw new Error('ใบเสร็จค่าจองห้อง: ยอดรวมต้องมากกว่า 0');
  if (row.kind === 'RI') moveInCheckInvOverlap_(tnC, forMonthC, calc.lines);
  if (!isRb) bookingCheckDeductCap_(tnC, calc.lines, row.id);
  if (!isRb) bookingCheckUnused_(tnC.id, row.id, calc.amount);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var month = payDate.slice(0, 7);
  var docNo = billDocNextNo_(row.kind, month, readRows_(SHEETS.MOVEIN_RECEIPTS));   // ยังไม่ขยับ high-water — ขยับหลังเขียนแถวสำเร็จ (พลาดแล้วเลขไม่ขาด)
  var fin = null;
  if (row.kind === 'RI') {                       // เฉพาะ RI ลงรายรับ · RD ไม่ลง Finance (เงินประกัน ไม่ใช่รายรับ)
    // ค่าเช่าที่หักจากค่าจอง (booking_deduct) เป็นรายรับ ณ วันที่ออก RI → รายรับ = ยอดรวมก่อนหักค่าจอง (ยอดสุทธิที่รับจริง + ส่วนที่หักจากค่าจอง)
    var bkRb = '', gross = moveInGrossSatang_(calc.lines);
    if (gross !== calc.amount && hostSheets_().indexOf(SHEETS.BOOKINGS) >= 0) {
      var bkOf = readRows_(SHEETS.BOOKINGS).filter(function (x) { return String(x.tenancyId) === String(tnC.id); })[0];
      var rbOf = bkOf ? bookingIssuedRb_(bkOf.id) : null;
      bkRb = rbOf ? String(rbOf.docNo) : '';
    }
    fin = saveFinance_({
      date: payDate, flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: gross / 100, billMonth: forMonthC,
      channel: channel === 'เงินสด' ? 'เงินสด' : 'โอน QR', slips: slips, note: docNo + ' ห้อง ' + row.room + (gross !== calc.amount ? ' (รวมหักค่าจอง' + (bkRb ? ' ' + bkRb : '') + ')' : '')
    });
  }
  var saved;
  try {
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ออกแล้ว', docNo: docNo, payDate: payDate, channel: channel, accountId: accountId, slips: slips, note: note,
      lines: JSON.stringify(calc.lines), amountSatang: calc.amount, forMonth: forMonthC, financeId: fin ? fin.id : '',
      confirmedBy: by, confirmedAt: nowIso, updatedAt: nowIso,
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยืนยันรับเงิน', docNo: docNo, amount: calc.amount })
    }));
  } catch (e) {
    if (fin) { try { deleteFinance_(fin.id); } catch (e2) { console.error('moveIn rollback -> ' + e2); } }
    throw e;
  }
  billDocHwCommit_(row.kind, { docNo: docNo, month: month });
  if (row.kind === 'RD') {                      // เลขที่ใบรับเงินประกัน + ยอดเงินประกันไปอยู่ที่สัญญา (หน้าสัญญา/แม่แบบสัญญาใช้ค่านี้)
    try { tenancySave_({ record: { id: tnC.id, depositDocNo: docNo, depositSatang: String(tnC.movedFromTenancyId || '') ? moveInTransferDeposit_(tnC.id) : moveInDepositSatang_(calc.lines) } }, ROLE.ADMIN, by); }
    catch (e) { console.error('moveIn deposit sync -> ' + e); }
  }
  try { logActivity_('ยืนยันใบ ' + row.kind, row.room, docNo + ' · ' + calc.amount); } catch (e) { console.error('moveIn log -> ' + e); }
  return { receipt: moveInView_(saved, true) };
}

/** p = { id, reason, by, role } — ผู้ดูแลเท่านั้น · ร่างหรือใบที่ออกแล้ว → "ยกเลิก" (เลขคงอยู่ ไม่ลบแถว) */
function moveInCancel_(p) {
  requireBillHost_();
  p = p || {};
  if (p.role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ยกเลิกได้');
  var row = findRow_(SHEETS.MOVEIN_RECEIPTS, p.id);
  if (!row) throw new Error('ไม่พบใบนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status === 'ยกเลิก') throw new Error('ใบนี้ยกเลิกไปแล้ว');
  if (row.kind === 'RO') throw new Error('ใบ RO (ย้ายออก) ยกเลิกจากหน้าย้ายออกเท่านั้น');
  if (row.kind === 'RB' && !p.fromBooking) bookingCheckRb_(row, 'cancel');   // ใบ RB ยกเลิกได้เฉพาะตอนการจองยังเป็น "จอง" (ยกเลิกการจองทั้งใบใช้ทางของมันเอง)
  if ((row.kind === 'RI' || row.kind === 'RD') && moveInBookingDeductSatang_(row.lines) > 0 && bookingSettledForTenancy_(row.tenancyId)) throw new Error('ตัดค่าจองคงเหลือแล้ว — ยกเลิกใบที่หักค่าจองไม่ได้');
  if (row.kind === 'RD' && row.tenancyId && onCloudflare_()) {         // เงินประกันที่ถูกหักบิล/มีใบย้ายออกอ้างอิงอยู่ → ยกเลิกใบรับเงินประกันไม่ได้
    if (moveOutDeducted_(row.tenancyId, readRows_(SHEETS.BILL_PAYMENTS), []).total > 0) throw new Error('มีใบเสร็จที่หักจากเงินประกันของการเข้าพักนี้แล้ว — ยกเลิกใบเสร็จเหล่านั้นก่อนจึงจะยกเลิกใบรับเงินประกันได้');
    if (moveOutLiveRo_(row.tenancyId)) throw new Error('การเข้าพักนี้มีใบย้ายออก (RO) อยู่ — ยกเลิกใบย้ายออกก่อนจึงจะยกเลิกใบรับเงินประกันได้');
  }
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var finRow = row.financeId ? findRow_(SHEETS.FINANCE, row.financeId) : null;
  if (finRow) deleteFinance_(row.financeId);          // ลบรายรับก่อน — พลาดตรงนี้ = ไม่แตะใบ (error ถึงผู้เรียก)
  var saved;
  try {
    saved = updateRow_(SHEETS.MOVEIN_RECEIPTS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      history: moveInPush_(row, { at: nowIso, by: by, action: 'ยกเลิกใบ', docNo: row.docNo, reason: reason })
    }));
  } catch (e) {
    if (finRow) {                                       // เขียนใบไม่สำเร็จ → คืนรายรับที่ลบไป
      var back = Object.assign({}, finRow); delete back._row;
      try { insertRow_(SHEETS.FINANCE, back); } catch (e2) { console.error('moveIn finance restore -> ' + e2); }
    }
    throw e;
  }
  if (row.kind === 'RD' && row.docNo) {          // ใบรับเงินประกันถูกยกเลิก → เอาเลขที่ออกจากสัญญา (ยอดเงินประกันไม่แตะ)
    var tnX = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (tnX && String(tnX.depositDocNo || '') === String(row.docNo)) {
      try { updateRow_(SHEETS.TENANCIES, tnX._row, Object.assign({}, tnX, { depositDocNo: '', updatedAt: nowIso, updatedBy: by, history: tenPush_(tnX, { at: nowIso, by: by, action: 'ล้างเลขที่ใบเสร็จเงินประกัน (ยกเลิกใบ ' + row.docNo + ')' }) })); }
      catch (e3) { console.error('moveIn deposit clear -> ' + e3); }
    }
  }
  if (row.kind === 'RD' && row.docNo) {        // การเข้าพักที่ย้ายห้องมา: ยอดเงินประกัน = ที่ตามมา + ใบ RD ที่ออกแล้วและยังไม่ยกเลิก (ตรงกับ moveOutDeposit_)
    var tnY = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (tnY && String(tnY.movedFromTenancyId || '')) {
      try { updateRow_(SHEETS.TENANCIES, tnY._row, Object.assign({}, findRow_(SHEETS.TENANCIES, row.tenancyId), { depositSatang: moveInTransferDeposit_(tnY.id) })); } catch (e4) { console.error('moveIn deposit resync -> ' + e4); }
    }
  }
  try { docLinksRevokeRef_(row.id); } catch (eDl) { console.error('docLinks revoke -> ' + eDl); }      // ยกเลิกเอกสาร → ลิงก์ดูเอกสารทางสาธารณะเลิกใช้ทันที
  logActivity_('ยกเลิกใบ ' + row.kind, row.room, (row.docNo || row.id) + ' · ' + reason);
  return { receipt: moveInView_(saved, true) };
}

/** p = { tenancyId?, bookingId?, room?, kind?, status?, role } */
function moveInList_(p) {
  requireBillHost_();
  p = p || {};
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var tid = String(p.tenancyId || '').trim(), bid = String(p.bookingId || '').trim(), room = String(p.room || '').trim(), kind = String(p.kind || '').trim(), status = String(p.status || '').trim();
  if (kind && MOVEIN_KINDS.indexOf(kind) < 0) throw new Error('ชนิดใบ: ไม่ถูกต้อง');
  if (status && MOVEIN_STATUSES.indexOf(status) < 0) throw new Error('สถานะ: ไม่ถูกต้อง');
  var rows = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) {
    return (!tid || String(r.tenancyId) === tid) && (!bid || String(r.bookingId) === bid) && (!room || String(r.room) === room) && (!kind || r.kind === kind) && (!status || r.status === status);
  });
  rows.sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  return { receipts: rows.map(function (r) { return moveInView_(r, canEdit, p.role === ROLE.ADMIN); }) };
}

/* ---------------- วันที่เข้าพักเปลี่ยนเดือน / จบการเข้าพัก (ตรวจรอบสุดท้าย เฟส 2c) ---------------- */

/** แผนเมื่อเดือนของวันที่เข้าพักเปลี่ยน — ตรวจครบก่อนเขียนอะไร: ใบ RI ที่ออกแล้ว = ห้าม · ร่าง RI = ตามเดือนใหม่ · มิเตอร์ตั้งต้นของขั้นตอนเข้าพัก = ย้ายตาม ไม่งั้นห้าม */
function moveInDatePlan_(tn, newMoveIn) {
  var oldM = String(tn.moveInDate || '').slice(0, 7), newM = String(newMoveIn || '').slice(0, 7);
  var plan = { changed: oldM !== newM, oldMonth: oldM, newMonth: newM, draft: null, meters: [] };
  if (!plan.changed) return plan;
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
      if (String(r.tenancyId) !== String(tn.id) || r.kind !== 'RI' || r.status === 'ยกเลิก') return;
      if (r.status === 'ออกแล้ว') throw new Error('ห้อง ' + tn.room + ' มีใบ RI ' + (r.docNo || '') + ' ออกแล้ว (เดือน ' + (r.forMonth || oldM) + ') — ยกเลิกใบ RI ก่อน จึงจะเปลี่ยนเดือนของวันที่เข้าพักได้');
      plan.draft = r;
    });
  }
  if (BILL_MONTH_RE.test(oldM) && hostSheets_().indexOf(SHEETS.BILL_METERS) >= 0) {
    var all = readRows_(SHEETS.BILL_METERS).filter(function (m) { return String(m.room) === String(tn.room); });
    var init = all.filter(function (m) { return String(m.month) === oldM && m.type === 'ตั้งต้น'; });
    if (init.length) {
      var isInit = function (m) { return init.indexOf(m) >= 0; };
      if (init.some(function (m) { return String(m.note || '') !== MOVEIN_METER_REASON; })) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ตั้งต้นของเดือน ' + oldM + ' ที่จดจากหน้าจดมิเตอร์ — ลบหรือย้ายเลขนั้นเองก่อน จึงจะเปลี่ยนเดือนของวันที่เข้าพักได้');
      if (all.some(function (m) { return !isInit(m) && String(m.month) >= oldM; })) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ของเดือน ' + oldM + ' เป็นต้นไปแล้ว — เปลี่ยนเดือนของวันที่เข้าพักไม่ได้ (เลขตั้งต้นจะเลื่อนตามไม่ได้)');
      if (!BILL_MONTH_RE.test(newM)) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ตั้งต้นของการเข้าพักนี้ — ต้องมีวันที่เข้าพัก');
      if (all.some(function (m) { return String(m.month) === newM && init.some(function (i) { return i.kind === m.kind; }); })) throw new Error('ห้อง ' + tn.room + ' มีเลขมิเตอร์ของเดือน ' + newM + ' อยู่แล้ว — ย้ายเลขตั้งต้นไปเดือนนั้นไม่ได้');
      plan.meters = init;
    }
  }
  return plan;
}

/** ทำตามแผนหลังบันทึกวันที่เข้าพักแล้ว → รายการเตือนสำหรับผู้ใช้ */
function moveInDateApply_(plan, saved, by) {
  var warns = [];
  if (!plan || !plan.changed) return warns;
  var nowIso = new Date().toISOString();
  if (plan.draft) {
    var d = findRow_(SHEETS.MOVEIN_RECEIPTS, plan.draft.id);
    if (d && d.status === 'รอชำระ') {
      updateRow_(SHEETS.MOVEIN_RECEIPTS, d._row, Object.assign({}, d, { forMonth: plan.newMonth, updatedAt: nowIso, history: moveInPush_(d, { at: nowIso, by: String(by || ''), action: 'เปลี่ยนเดือนตามวันที่เข้าพัก', to: plan.newMonth }) }));
      warns.push('ร่างใบ RI เปลี่ยนเป็นเดือน ' + plan.newMonth + ' ตามวันที่เข้าพักใหม่ — ตรวจชื่อรายการค่าเช่าในร่างอีกครั้ง');
    }
  }
  plan.meters.forEach(function (m) {
    var hist = billMeterParseHistory_(m.history);
    hist.push({ at: nowStamp_(), by: String(by || ''), from: Number(m.value), to: Number(m.value), reason: 'ย้ายเดือนตามวันที่เข้าพักใหม่ (' + plan.oldMonth + ' → ' + plan.newMonth + ')' });
    updateRow_(SHEETS.BILL_METERS, m._row, Object.assign({}, m, { month: plan.newMonth, readAt: String(saved.moveInDate), history: JSON.stringify(hist), updatedBy: String(by || ''), updatedAt: nowIso }));
  });
  if (plan.meters.length) warns.push('เลขมิเตอร์ตั้งต้นย้ายไปเดือน ' + plan.newMonth + ' ตามวันที่เข้าพักใหม่แล้ว');
  return warns;
}

/** จบการเข้าพัก → ร่าง RI/RD (ยังไม่มีเลขที่) ยกเลิกอัตโนมัติ · ใบที่ออกแล้วไม่แตะ → จำนวนที่ยกเลิก */
function moveInCancelDrafts_(tenancyId, by) {
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return 0;
  var nowIso = new Date().toISOString(), n = 0;
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) {
    if (String(r.tenancyId) !== String(tenancyId) || r.status !== 'รอชำระ' || r.kind === 'RO') return;      // ร่างใบย้ายออก (RO) ไม่ถูกยกเลิกตอนจบการเข้าพัก — ต้องออกใบหลังถึงวันย้ายออกได้
    updateRow_(SHEETS.MOVEIN_RECEIPTS, r._row, Object.assign({}, r, {
      status: 'ยกเลิก', cancelReason: 'จบการเข้าพัก — ยกเลิกร่างอัตโนมัติ', cancelledBy: String(by || ''), cancelledAt: nowIso, updatedAt: nowIso,
      history: moveInPush_(r, { at: nowIso, by: String(by || ''), action: 'ยกเลิกร่างอัตโนมัติ (จบการเข้าพัก)', reason: 'จบการเข้าพัก' })
    }));
    n++;
  });
  return n;
}

/** จำนวนร่างที่ค้างของการเข้าพัก — หน้าจอบันทึกวันย้ายออกใช้เตือน */
function moveInDraftCount_(tenancyId) {
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return 0;
  return readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return String(r.tenancyId) === String(tenancyId) && r.status === 'รอชำระ'; }).length;
}
