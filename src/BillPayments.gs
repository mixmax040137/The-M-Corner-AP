/**
 * BillPayments.gs — รับเงิน + ใบเสร็จรับเงิน RC (เฟส 1e ขั้นที่ 1)
 * ตารางอยู่บน Cloudflare อย่างเดียว (BillPayments ไม่ซิงก์) · เงินเป็นสตางค์จำนวนเต็ม · รายรับลงชีต Finance เดิม (หน่วยบาท)
 * หนึ่งแถว = การรับเงินหนึ่งครั้ง · ยอดชำระของบิลและเครดิตของห้อง "คำนวณสด" จากแถวที่ยืนยันแล้ว (ไม่เก็บซ้ำในแถวบิล)
 * เลขใบเสร็จออกตอนยืนยันเท่านั้น · ยกเลิกแทนการลบ · เลขไม่ถูกนำกลับมาใช้ (ดู billRcNextNo_)
 */

var BILL_PAY_CHANNELS = ['เงินสด', 'โอน'];
var BILL_PAY_SLIPS_MAX = 5;
var BILL_PAY_REF_RE = /^[A-Za-z0-9]{8,40}$/;
var BILL_RC_NO_RE = /^RC(\d{4})(0[1-9]|1[0-2])(\d{6})$/;
var BILL_RC_SEQ_MAX = 999999;
/** บรรทัด "เครดิตยกมา" ในบิล (ค่าตั้งเป็นสตางค์ติดลบ) — ตัวเดียวที่ขั้น 3 ต้องใช้ตอนหักเครดิต และที่นี่ใช้นับเครดิตที่ถูกใช้ไป */
var BILL_CREDIT_LINE_KEY = 'credit';

/* ------------------------------------------------------------------ */
/*  เลขใบเสร็จ (แบบเดียวกับ billInvNextNo_ — ใช้เดือนของวันที่รับเงิน)          */
/* ------------------------------------------------------------------ */

function billRcSeqOf_(docNo, month) { return billDocSeqOf_('RC', docNo, month); }

/** ลำดับของเลขเอกสารรูปแบบ <P>YYYYMM######  (P = RC/RI/RD) เมื่อเป็นเดือน month ('YYYY-MM') · ไม่ใช่ → null */
function billDocSeqOf_(prefix, docNo, month) {
  var m = new RegExp('^' + prefix + '(\\d{4})(0[1-9]|1[0-2])(\\d{6})$').exec(String(docNo || ''));
  if (!m || m[1] + '-' + m[2] !== month) return null;
  return Number(m[3]);
}

/** ระดับเลขสูงสุดที่เคยออกของเดือน — Script Property ไม่ลดลงแม้กู้ไฟล์สำรองเก่า/ล้างข้อมูลตอนจับคู่ใหม่ (แยกตามคำนำหน้า) */
function billDocHwKey_(prefix, month) { return 'BILL_' + prefix + '_HW_' + String(month).replace('-', ''); }
function billDocHwGet_(prefix, month) {
  return Math.max(0, Math.floor(Number(PropertiesService.getScriptProperties().getProperty(billDocHwKey_(prefix, month))) || 0));
}
function billDocHwSet_(prefix, month, seq) {
  if (seq > billDocHwGet_(prefix, month)) PropertiesService.getScriptProperties().setProperty(billDocHwKey_(prefix, month), String(seq));
}
function billRcHwKey_(month) { return billDocHwKey_('RC', month); }
function billRcHwGet_(month) { return billDocHwGet_('RC', month); }
function billRcHwSet_(month, seq) { billDocHwSet_('RC', month, seq); }

/**
 * เลขถัดไปของคำนำหน้า prefix (RC/RI/RD) = มากสุดของ (ทุกแถวของเดือนที่มี docNo รวมที่ยกเลิก,
 * เลขที่นำเข้าจาก Horga คำนำหน้าเดียวกัน, ค่าตั้ง bill_<p>_horga_last ถ้าเป็นเดือนเดียวกัน, high-water) + 1
 * rows = แถวของตารางที่ออกเลขนั้น (RC → BillPayments · RI/RD → MoveInReceipts) · ไม่ส่ง = อ่านเอง
 */
function billDocNextNo_(prefix, month, rows) {
  var max = 0;
  (rows || readRows_(prefix === 'RC' ? SHEETS.BILL_PAYMENTS : SHEETS.MOVEIN_RECEIPTS)).forEach(function (r) {
    var n = billDocSeqOf_(prefix, r.docNo, month);
    if (n !== null && n > max) max = n;
  });
  var hMax = horgaMaxSeq_('receipts', month, prefix);   // เลขที่นำเข้าจาก Horga (เฟส 1f)
  if (hMax > max) max = hMax;
  var seed = billDocSeqOf_(prefix, billBuildingValues_()['bill_' + prefix.toLowerCase() + '_horga_last'], month);
  if (seed !== null && seed > max) max = seed;
  var hw = billDocHwGet_(prefix, month);
  if (hw > max) max = hw;
  if (max + 1 > BILL_RC_SEQ_MAX) throw new Error('เลขที่เอกสาร ' + prefix + ' ของเดือน ' + month + ' เต็มแล้ว (เกิน ' + BILL_RC_SEQ_MAX + ')');
  var p = month.split('-'), seq = String(max + 1);
  while (seq.length < 6) seq = '0' + seq;
  return prefix + p[0] + p[1] + seq;
}

/** เลขใบเสร็จ RC ถัดไป (ใช้ billDocNextNo_) */
function billRcNextNo_(month, rows) { return billDocNextNo_('RC', month, rows); }

/** ขยับระดับเลขสูงสุดหลังเขียนแถวสำเร็จ (ผู้เรียกส่ง { prefix, docNo, month }) · เลขอยู่ในแถวแล้ว จึงไม่ให้ความผิดพลาดตรงนี้ทำให้ล้ม */
function billDocHwCommit_(prefix, done) {
  try { billDocHwSet_(prefix, done.month, billDocSeqOf_(prefix, done.docNo, done.month)); } catch (e) { console.error('billDocHw commit -> ' + e); }
  if (prefix !== 'RO') lineAutoReceipt_(prefix, done.docNo);      // ส่งใบเสร็จทาง LINE (ใส่คิวในธุรกรรมเดียวกัน · ส่งจริงหลังบันทึก) — RO ทำเองใน moveOutConfirm_ (ต้องจดผู้รับก่อนจบการเข้าพัก)
}

/* ------------------------------------------------------------------ */
/*  คำนวณสด: ยอดชำระของบิล · บิลค้าง · เครดิต                              */
/* ------------------------------------------------------------------ */

function billPayAllocs_(row) {
  var list = billInvParse_(row.allocations, []);
  return Array.isArray(list) ? list : [];
}

/** { รหัสบิล: สตางค์ที่ชำระแล้ว } จากแถว "ยืนยันแล้ว" */
function billPayPaidMap_(payRows) {
  var map = {};
  payRows.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว') return;
    billPayAllocs_(r).forEach(function (a) { map[a.invId] = (map[a.invId] || 0) + Math.round(billNum_(a.satang)); });
  });
  return map;
}

/** ข้อความเตือนเมื่อห้องเปลี่ยนผู้เช่า (ยอดค้าง/เครดิต/ค่าปรับผูกกับผู้เช่า ไม่ใช่ห้อง) */
var BILL_TENANT_CHANGED_WARN = 'ห้องนี้เปลี่ยนผู้เช่า — ยอดค้าง/เครดิตของผู้เช่าเดิมไม่ถูกนำมาคิด';

function billTenantNorm_(t) { return String(t === null || t === undefined ? '' : t).replace(/\s+/g, ' ').trim(); }

/** ผู้เช่าคนเดียวกัน (ตัดช่องว่างซ้ำ) · ฝั่งใดว่าง = ไม่รู้ผู้เช่า นับเป็นคนเดียวกัน (ไม่ซ่อนยอดค้าง) */
function billTenantSame_(a, b) {
  var x = billTenantNorm_(a), y = billTenantNorm_(b);
  return !x || !y || x === y;
}

/**
 * "ฝ่าย" (ผู้เช่า) ที่ใช้เทียบ = { name, tenancyId } · รับข้อความล้วน (= ชื่ออย่างเดียว แบบเดิม) หรือ object
 * บิล: { name: tenant, tenancyId } · ใบเสร็จ: { name: payer, tenancyId: payerTenancyId }
 */
function billPartyOf_(x) {
  if (x && typeof x === 'object') return { name: x.name === null || x.name === undefined ? '' : String(x.name), tenancyId: x.tenancyId ? String(x.tenancyId) : '' };
  return { name: x === null || x === undefined ? '' : String(x), tenancyId: '' };
}
function billPartyInv_(r) { return billPartyOf_({ name: r.tenant, tenancyId: r.tenancyId }); }
function billPartyPay_(r) { return billPartyOf_({ name: r.payer, tenancyId: r.payerTenancyId }); }

/**
 * ฝ่ายเดียวกันหรือไม่ — มีรหัสการเข้าพัก (tenancyId) ทั้งสองฝั่ง → เทียบรหัส · ไม่งั้น (ข้อมูลเดิมที่ยังไม่ผูก) เทียบชื่อแบบเดิม (billTenantSame_)
 */
function billSameParty_(a, b) {
  a = billPartyOf_(a); b = billPartyOf_(b);
  if (a.tenancyId && b.tenancyId) return a.tenancyId === b.tenancyId || transferChainSame_(a.tenancyId, b.tenancyId);     // ย้ายห้องต่อกัน (เฟส 2f) = ฝ่ายเดียวกัน
  return billTenantSame_(a.name, b.name);
}

/**
 * แถวบิล/ใบเสร็จนับเป็นของ "ห้อง room" หรือไม่ — ห้องเดียวกัน หรือ (เมื่อระบุฝ่าย tenant) เป็นของการเข้าพักก่อนหน้าในสายย้ายห้องเดียวกันของฝ่ายนั้น
 * (ย้ายห้องแล้วบิล/เครดิตห้องเดิมจ่ายจากห้องใหม่ได้ · ห้องเดิมไม่เห็นของห้องใหม่)
 */
function billPayRoomOk_(rowRoom, room, rowParty, tenant, both) {
  if (String(rowRoom) === String(room)) return true;
  if (tenant === undefined) return false;
  var t = billPartyOf_(tenant);
  if (!(t.tenancyId && rowParty && rowParty.tenancyId)) return false;
  return both ? transferChainSame_(rowParty.tenancyId, t.tenancyId) : transferChainAncestor_(rowParty.tenancyId, t.tenancyId);       // both = เครดิต (ใช้ไปแล้วที่ห้องไหนก็หักออกทั้งสายกันใช้ซ้ำ)
}

/**
 * บิลที่ออกแล้วของห้อง ยังเหลือยอด เรียงเดือนเก่าสุดก่อน (เดือนเท่ากันเรียง issuedAt) → [{inv, paid, remaining}]
 * tenant (ชื่อ หรือ ฝ่าย {name, tenancyId}) ระบุ → นับเฉพาะบิลที่ผู้เช่าตอนออกบิลเป็นคนเดียวกัน · otherOnly → กลับกัน (เฉพาะบิลของผู้เช่าคนอื่น) · ไม่ระบุ = ทั้งห้อง
 */
function billPayOpenInvoices_(room, invRows, payRows, tenant, otherOnly) {
  var paid = billPayPaidMap_(payRows), out = [];
  invRows.forEach(function (r) {
    if (r.status !== 'ออกแล้ว' || !billPayRoomOk_(r.room, room, billPartyInv_(r), tenant)) return;
    if (tenant !== undefined && billSameParty_(billPartyInv_(r), tenant) === !!otherOnly) return;
    var p = paid[r.id] || 0, remaining = Math.round(billNum_(r.total)) - p;
    if (remaining > 0) out.push({ inv: r, paid: p, remaining: remaining });
  });
  out.sort(function (a, b) {
    var m = String(a.inv.month).localeCompare(String(b.inv.month));
    return m || String(a.inv.issuedAt).localeCompare(String(b.inv.issuedAt)) || String(a.inv.id).localeCompare(String(b.inv.id));
  });
  return out;
}

/**
 * เครดิตของห้อง = Σ creditAdded (ยืนยันแล้ว) − Σ บรรทัด "เครดิตยกมา" (key 'credit') ในบิลที่ออกแล้วไม่ยกเลิก
 * tenant ระบุ → นับเฉพาะใบเสร็จที่ผู้จ่าย (payer) และบิลที่ผู้เช่าเป็นคนเดียวกัน · otherOnly → เฉพาะของผู้เช่าคนอื่น · ไม่ระบุ = ทั้งห้อง
 */
function billPayCredit_(room, invRows, payRows, exceptPayId, tenant, otherOnly) {
  var added = 0, used = 0;
  var pick = function (who) { return tenant === undefined || billSameParty_(who, tenant) !== !!otherOnly; };
  payRows.forEach(function (r) {
    if (r.status === 'ยืนยันแล้ว' && billPayRoomOk_(r.room, room, billPartyPay_(r), tenant, true) && r.id !== exceptPayId && pick(billPartyPay_(r))) added += Math.round(billNum_(r.creditAdded));
  });
  invRows.forEach(function (r) {
    if (r.status !== 'ออกแล้ว' || !billPayRoomOk_(r.room, room, billPartyInv_(r), tenant, true) || !pick(billPartyInv_(r))) return;
    var lines = billInvParse_(r.lines, []);
    if (!Array.isArray(lines)) return;
    lines.forEach(function (l) { if (l && l.key === BILL_CREDIT_LINE_KEY) used += -Math.round(billNum_(l.satang)); });
  });
  return added - used;      // ค่าดิบ (ติดลบได้ = ข้อมูลผิดปกติ) · ตอนแสดงใช้ max(0, …)
}

/**
 * ตัวเลือก "ชำระในนาม" ของห้อง (ฝ่าย = ชื่อ + การเข้าพัก) = ผู้เช่าปัจจุบัน + ผู้เช่าบนบิลที่ยังค้างอยู่ + ผู้ที่มีเครดิตเหลือ · ตัวแรก = ผู้เช่าปัจจุบัน (ถ้ามีชื่อ)
 * ผู้เช่าเดิมย้ายออกแล้วมาจ่ายค้าง / เจ้าของแก้การสะกดชื่อ → เลือกฝ่ายเดิมเพื่อตัดบิลเดิมได้ · การเข้าพักคนละรอบของคนชื่อเดียวกันแยกเป็นคนละตัวเลือก
 * @return {Array<{name:string, tenancyId:string}>}  name = ตัดช่องว่างซ้ำแล้ว
 */
function billPayerChoices_(room, current, invRows, payRows) {
  var seenName = {}, seenId = {}, out = [];
  var add = function (party) {
    party = billPartyOf_(party);
    var k = billTenantNorm_(party.name);
    if (!k) return;
    if (party.tenancyId) { if (seenId[party.tenancyId]) return; seenId[party.tenancyId] = true; }
    else if (seenName[k]) return;                        // ข้อมูลเดิมที่ยังไม่ผูก ซ้ำชื่อกับที่มีอยู่แล้ว
    seenName[k] = true;
    out.push({ name: k, tenancyId: party.tenancyId });
  };
  add(current);
  var curId = billPartyOf_(current).tenancyId;
  var inChain = function (party) { return !!(curId && party.tenancyId && transferChainSame_(curId, party.tenancyId)); };      // การเข้าพักก่อน/หลังในสายย้ายห้องเดียวกัน = ฝ่ายปัจจุบัน ไม่แยกตัวเลือก
  billPayOpenInvoices_(room, invRows, payRows).forEach(function (o) { var pi = billPartyInv_(o.inv); if (!inChain(pi) && !(pi.tenancyId && transferChainHasDescendant_(pi.tenancyId))) add(pi); });      // การเข้าพักที่ย้ายห้องต่อไปแล้วจ่ายที่ห้องปลายทาง ไม่แยกเป็นตัวเลือกที่ห้องเดิม
  var cands = [];
  payRows.forEach(function (r) { if (r.status === 'ยืนยันแล้ว' && String(r.room) === String(room) && Math.round(billNum_(r.creditAdded)) > 0) cands.push(billPartyPay_(r)); });
  cands.forEach(function (party) {
    var k = billTenantNorm_(party.name);
    if (!k || (party.tenancyId ? seenId[party.tenancyId] : seenName[k]) || inChain(party) || (party.tenancyId && transferChainHasDescendant_(party.tenancyId))) return;
    if (billPayCredit_(room, invRows, payRows, '', party) > 0) add(party);
  });
  return out;
}

/** ชื่อที่เลือก "ชำระในนามผู้เช่า" ได้ของห้อง (ไม่ซ้ำกัน) — ใช้แสดง/เข้ากันกับหน้าจอเดิม */
function billPayerOptions_(room, current, invRows, payRows) {
  var seen = {}, out = [];
  billPayerChoices_(room, current, invRows, payRows).forEach(function (c) { if (!seen[c.name]) { seen[c.name] = true; out.push(c.name); } });
  return out;
}

/**
 * ตรวจ "ชำระในนาม": ไม่ระบุ = ผู้เช่าปัจจุบัน · ต้องอยู่ในตัวเลือกของห้อง (billPayerChoices_) → { payer, payerTenancyId }
 * ระบุ tenancyId = เลือกการเข้าพักนั้นโดยตรง · ระบุแต่ชื่อ = ผู้เช่าปัจจุบัน ถ้าไม่ใช่ เลือกตัวเลือกแรกที่ชื่อตรง
 */
function billPayResolvePayer_(room, current, requestedName, requestedTenancyId, invRows, payRows) {
  current = billPartyOf_(current);
  var req = billTenantNorm_(requestedName), reqId = String(requestedTenancyId === null || requestedTenancyId === undefined ? '' : requestedTenancyId).trim();
  if (!req && !reqId) return { payer: current.name, payerTenancyId: current.tenancyId };
  var fail = 'ชำระในนามผู้เช่า: ต้องเป็นผู้เช่าปัจจุบันของห้อง ' + room + ' หรือผู้เช่าที่ยังมีบิลค้าง/เครดิตในห้องนี้';
  if (reqId) {
    if (reqId === current.tenancyId || transferChainAncestor_(reqId, current.tenancyId)) return { payer: current.name, payerTenancyId: current.tenancyId };      // ชื่อของการเข้าพักก่อนหน้าในสายย้ายห้อง = ผู้เช่าปัจจุบัน
    var byId = billPayerChoices_(room, current, invRows, payRows).filter(function (c) { return c.tenancyId === reqId; })[0];
    if (!byId) throw new Error(fail);
    return { payer: byId.name, payerTenancyId: byId.tenancyId };
  }
  if (req === billTenantNorm_(current.name)) return { payer: current.name, payerTenancyId: current.tenancyId };
  var byName = billPayerChoices_(room, current, invRows, payRows).filter(function (c) { return c.name === req; })[0];
  if (!byName) throw new Error(fail);
  return { payer: byName.name, payerTenancyId: byName.tenancyId };
}

/** ตรวจ "ชำระในนาม" แบบเดิม: คืนเฉพาะชื่อที่เก็บ */
function billPayCheckPayer_(room, current, requested, invRows, payRows) {
  return billPayResolvePayer_(room, current, requested, '', invRows, payRows).payer;
}

/** ห้องนี้เปลี่ยนผู้เช่าหรือไม่ = ยังมีบิลค้าง/เครดิตของผู้เช่าคนอื่น (ไม่ถูกนำมาคิดให้ผู้เช่าปัจจุบัน) → { changed, otherInvoices, otherCredit } */
function billPayTenantChange_(room, tenant, invRows, payRows) {
  var others = billPayOpenInvoices_(room, invRows, payRows, tenant, true);
  var oc = Math.max(0, billPayCredit_(room, invRows, payRows, '', tenant, true));
  return { changed: others.length > 0 || oc > 0, otherInvoices: others, otherCredit: oc };
}

/** เลขใบเสร็จของการรับเงินที่ยืนยันแล้วและตัดบิลนี้อยู่ · ไม่มี → '' (ใช้ล็อกการยกเลิกบิล) */
function billPayLockOf_(invId, payRows) {
  var found = '';
  (payRows || readRows_(SHEETS.BILL_PAYMENTS)).forEach(function (r) {
    if (found || r.status !== 'ยืนยันแล้ว') return;
    if (billPayAllocs_(r).some(function (a) { return a.invId === invId && Math.round(billNum_(a.satang)) > 0; })) found = String(r.docNo);
  });
  return found;
}

/* ------------------------------------------------------------------ */
/*  ตรวจข้อมูลเข้า                                                       */
/* ------------------------------------------------------------------ */

function billPayCleanAmount_(v) {
  var s = typeof v === 'string' ? v.trim() : v;
  if (s === '' || s === null || s === undefined || typeof s === 'boolean') throw new Error('ยอดเงิน: กรุณาระบุ');
  var n = Number(s);
  if (!isFinite(n) || Math.floor(n) !== n) throw new Error('ยอดเงิน: ต้องเป็นจำนวนสตางค์ที่เป็นเลขเต็ม');
  if (n <= 0) throw new Error('ยอดเงิน: ต้องมากกว่า 0');
  if (n > BILL_INV_EXTRA_MAX_BAHT * 100) throw new Error('ยอดเงิน: สูงเกินไป (ไม่เกิน ' + BILL_INV_EXTRA_MAX_BAHT + ' บาท)');
  return n;
}

function billPayCleanSlips_(v) {
  var list = splitList_(v === null || v === undefined ? '' : v).map(function (s) { return String(s).trim(); }).filter(String);
  if (list.length > BILL_PAY_SLIPS_MAX) throw new Error('รูปสลิป: แนบได้ไม่เกิน ' + BILL_PAY_SLIPS_MAX + ' รูป');
  list.forEach(function (s) { if (s.length > 300) throw new Error('รูปสลิป: ข้อมูลยาวเกินไป'); });
  return list;
}

function billPayCleanRef_(v) {
  var s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return '';
  if (!BILL_PAY_REF_RE.test(s)) throw new Error('เลขอ้างอิงสลิป: ต้องเป็นตัวอักษรอังกฤษ/ตัวเลข 8–40 ตัว');
  return s;
}

/** สลิปเลขอ้างอิงนี้ถูกใช้ไปแล้วหรือยัง (BillPayments ที่ไม่ใช่ ปฏิเสธ/ยกเลิก + slipSeen_ ของรายรับ-รายจ่ายเดิม) → error บอกว่าซ้ำกับอะไร */
function billPaySlipCheck_(ref, exceptId, payRows) {
  if (!ref) return;
  var low = ref.toLowerCase();
  payRows.forEach(function (r) {
    if (r.id === exceptId || r.status === 'ปฏิเสธ' || r.status === 'ยกเลิก') return;
    if (String(r.slipRef || '').toLowerCase() === low) {
      throw new Error('สลิปนี้ถูกบันทึกไว้แล้ว (' + (r.docNo ? 'ใบเสร็จ ' + r.docNo : 'รายการรอตรวจ ' + r.id) + ' ห้อง ' + r.room + ') — บันทึกซ้ำไม่ได้');
    }
  });
  var seen = slipSeen_(ref);
  if (seen.length) throw new Error('สลิปนี้ซ้ำกับรายการเดิมใน "' + seen[0].label + '" (' + (seen[0].title || seen[0].id) + ') — บันทึกซ้ำไม่ได้');
}

/** ช่องทาง โอน ต้องมีบัญชีที่มีจริง · เงินสด → ไม่มีบัญชี (คืนรหัสบัญชีที่ใช้) */
function billPayCheckAccount_(channel, accountId) {
  if (channel !== 'โอน') return '';
  accountId = String(accountId || '').trim();
  if (!accountId) throw new Error('บัญชีที่รับเงิน: กรุณาเลือกบัญชีสำหรับการโอน');
  if (!findRow_(SHEETS.BILL_ACCOUNTS, accountId)) throw new Error('บัญชีที่รับเงิน: ไม่พบบัญชีนี้');
  return accountId;
}

function billPayPush_(row, entry) { return billInvPushHist_(row, entry); }

/* ------------------------------------------------------------------ */
/*  ตัดบิล + ออกเลข + ลงรายรับ (เรียกในคำสั่งเดียว)                           */
/* ------------------------------------------------------------------ */

/**
 * ทำให้แถวเป็น "ยืนยันแล้ว" — คืน obj ใหม่ (ยังไม่เขียนแถวชำระ) และเขียนแถว Finance แล้ว
 * ผู้เรียกต้องลบ Finance (obj.financeId) ถ้าเขียนแถวชำระไม่สำเร็จ
 */
function billPayConfirmObj_(row, payRows, invRows, nowIso, by, action, opts) {
  opts = opts || {};                  // opts.onlyInvId = ตัดเฉพาะบิลนี้ · opts.finChannel = ช่องทางในชีต Finance (หักเงินประกัน เฟส 2e)
  var month = String(row.payDate).slice(0, 7);
  var remainingAmt = Math.round(billNum_(row.amount)), allocs = [];
  billPayOpenInvoices_(row.room, invRows, payRows.filter(function (r) { return r.id !== row.id; }), billPartyPay_(row)).forEach(function (o) {   // ตัดเฉพาะบิลของผู้เช่าคนที่จ่าย
    if (remainingAmt <= 0) return;
    if (opts.onlyInvId && String(o.inv.id) !== String(opts.onlyInvId)) return;
    var take = Math.min(remainingAmt, o.remaining);
    allocs.push({ invId: o.inv.id, docNo: String(o.inv.docNo), month: String(o.inv.month), satang: take });
    remainingAmt -= take;
  });
  var docNo = billRcNextNo_(month, payRows);        // ยังไม่ขยับระดับเลขสูงสุด — ผู้เรียกเรียก billRcHwCommit_ หลังเขียนแถวสำเร็จ (พลาดแล้วเลขไม่ขาด)
  var channelFin = opts.finChannel || (row.channel === 'เงินสด' ? 'เงินสด' : 'โอน QR');
  var fin = saveFinance_({
    date: row.payDate, flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: Math.round(billNum_(row.amount)) / 100,
    billMonth: allocs.length ? allocs[0].month : '', channel: channelFin, slips: Array.isArray(row.slips) ? row.slips : splitList_(row.slips),
    note: docNo + ' ห้อง ' + row.room + (row.slipRef ? ' ref ' + row.slipRef : '')
  });
  return {
    obj: Object.assign({}, row, {
      status: 'ยืนยันแล้ว', docNo: docNo, allocations: JSON.stringify(allocs), creditAdded: remainingAmt, financeId: fin.id,
      confirmedBy: by, confirmedAt: nowIso, updatedAt: nowIso,
      history: billPayPush_(row, { at: nowIso, by: by, action: action, docNo: docNo, amount: row.amount })
    }),
    docNo: docNo, month: month
  };
}

/** ขยับระดับเลขสูงสุดหลังเขียนแถวใบเสร็จสำเร็จ · เลขอยู่ในแถวแล้ว (billRcNextNo_ อ่านจากแถวด้วย) จึงไม่ให้ความผิดพลาดตรงนี้ทำให้รับเงินล้ม */
function billRcHwCommit_(done) { billDocHwCommit_('RC', done); }

/* ------------------------------------------------------------------ */
/*  มุมมองที่ส่งให้หน้าเว็บ                                               */
/* ------------------------------------------------------------------ */

function billPayView_(r, canEdit) {
  var out = {};
  Object.keys(r).forEach(function (k) { if (k !== '_row') out[k] = r[k]; });
  out.allocations = billPayAllocs_(r);
  out.history = billInvParse_(r.history, []);
  out.slips = canEdit ? (Array.isArray(r.slips) ? r.slips : splitList_(r.slips)) : [];
  if (!canEdit) {
    out.slipRef = ''; out.payer = ''; out.note = ''; out.financeId = '';
    out.confirmedBy = ''; out.cancelledBy = ''; out.cancelReason = '';
    out.history = out.history.map(function (h) { var c = Object.assign({}, h); c.by = ''; return c; });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  คำสั่ง                                                               */
/* ------------------------------------------------------------------ */

/** p = { room, payDate, amount(สตางค์), channel, accountId?, slipRef?, slips?, note?, confirm, replacesDocNo?, by, role } */
function billPayRecord_(p) {
  requireBillHost_();
  p = p || {};
  var room = cleanRoom_(p.room, true);
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  if (!roomRow) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var amount = billPayCleanAmount_(p.amount);
  var payDate = cleanDate_(p.payDate, 'วันที่รับเงิน', true);
  if (payDate > todayIso_()) throw new Error('วันที่รับเงิน: เป็นวันในอนาคตไม่ได้');
  var channel = String(p.channel || '').trim();
  if (BILL_PAY_CHANNELS.indexOf(channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  var accountId = billPayCheckAccount_(channel, p.accountId);
  var slipRef = billPayCleanRef_(p.slipRef);
  var lsRow = p.lineSlipId ? lineSlipForRecord_(p.lineSlipId) : null;      // สลิปจาก LINE (3e): รูป = รูปที่ผู้เช่าส่ง · บันทึกเป็น "รอตรวจ" เสมอ
  var slips = lsRow ? [String(lsRow.blobId)] : billPayCleanSlips_(p.slips);
  var note = billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  var payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var payerRes = billPayResolvePayer_(room, billPartyCurrent_(room, roomRow, billCurrentParties_()), p.payer, p.payerTenancyId, readRows_(SHEETS.BILL_INVOICES), payRows);
  var replaces = String(p.replacesDocNo || '').trim();
  if (replaces) {
    var okRep = payRows.some(function (r) { return r.docNo === replaces && r.status === 'ยกเลิก' && String(r.room) === room; });
    if (!okRep) throw new Error('ออกแทนใบเลขที่ ' + replaces + ': ต้องเป็นใบเสร็จที่ยกเลิกแล้วของห้อง ' + room);
    var dupRep = payRows.filter(function (r) { return r.replacesDocNo === replaces && r.status !== 'ปฏิเสธ' && r.status !== 'ยกเลิก'; })[0];
    if (dupRep) throw new Error('ใบเลขที่ ' + replaces + ' มีใบที่ออกแทนอยู่แล้ว (' + (dupRep.docNo || 'รายการรอตรวจ ' + dupRep.id) + ')');
  }
  billPaySlipCheck_(slipRef, '', payRows);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var confirm = (p.confirm === true || p.confirm === 'true') && !lsRow;
  if (confirm && slipRef && channel === 'โอน' && !replaces) throw new Error('สลิปที่มีเลขอ้างอิงต้องบันทึกเป็น "รอตรวจ" ก่อน แล้วกดยืนยันที่แท็บรอตรวจ (ตรวจยอดในแอปธนาคาร)');
  var row = {
    id: uid_('BP'), status: 'รอตรวจ', docNo: '', room: room, payer: payerRes.payer, payerTenancyId: payerRes.payerTenancyId, payDate: payDate, amount: amount,
    channel: channel, accountId: accountId, slipRef: slipRef, slips: slips, allocations: '[]', creditAdded: 0,
    replacesDocNo: replaces, financeId: '', note: note, confirmedBy: '', confirmedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '',
    history: '[]', updatedAt: nowIso
  };
  var saved, docNo = '', month = '';
  if (!confirm) {
    row.history = billPayPush_(null, { at: nowIso, by: by, action: 'บันทึกรอตรวจ', amount: amount });
    saved = insertRow_(SHEETS.BILL_PAYMENTS, row);
    if (lsRow) lineSlipMarkRecorded_(lsRow, saved.id, by);
    logActivity_('บันทึกรับเงินรอตรวจ', room, String(amount));
    return { payment: billPayView_(saved, true) };
  }
  var invRows = readRows_(SHEETS.BILL_INVOICES);
  var done = billPayConfirmObj_(row, payRows, invRows, nowIso, by, 'รับเงิน');
  try { saved = insertRow_(SHEETS.BILL_PAYMENTS, done.obj); } catch (e) {
    try { deleteFinance_(done.obj.financeId); } catch (e2) { console.error('billPay rollback -> ' + e2); }
    throw e;
  }
  billRcHwCommit_(done);
  docNo = done.docNo; month = done.month;
  try { logActivity_('รับเงิน', room, docNo + ' · ' + amount); } catch (e3) { console.error('billPay log -> ' + e3); }
  return { payment: billPayView_(saved, true) };
}

/** ยืนยันแถว "รอตรวจ" — ตัดบิล ออกเลข ลงรายรับ */
function billPayConfirm_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  if (row.status !== 'รอตรวจ') throw new Error('ยืนยันได้เฉพาะรายการ "รอตรวจ" (รายการนี้' + row.status + 'แล้ว)');
  if (!findRow_(SHEETS.ROOMS, row.room, 'room')) throw new Error('ห้อง ' + row.room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
  var payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES);
  billPaySlipCheck_(String(row.slipRef || ''), row.id, payRows);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var roomNow = findRow_(SHEETS.ROOMS, row.room, 'room');
  if ((p.payer !== undefined && p.payer !== null && billTenantNorm_(p.payer)) || (p.payerTenancyId !== undefined && p.payerTenancyId !== null && String(p.payerTenancyId).trim())) {
    var pr = billPayResolvePayer_(row.room, billPartyCurrent_(row.room, roomNow, billCurrentParties_()), p.payer, p.payerTenancyId, invRows, payRows);
    row = Object.assign({}, row, { payer: pr.payer, payerTenancyId: pr.payerTenancyId });
  }
  var done = billPayConfirmObj_(row, payRows, invRows, nowIso, by, 'ยืนยัน');
  var saved;
  try { saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, done.obj); } catch (e) {
    try { deleteFinance_(done.obj.financeId); } catch (e2) { console.error('billPay rollback -> ' + e2); }
    throw e;
  }
  billRcHwCommit_(done);
  try { logActivity_('ยืนยันรับเงิน', row.room, done.docNo + ' · ' + row.amount); } catch (e3) { console.error('billPay log -> ' + e3); }
  return { payment: billPayView_(saved, true) };
}

/** แก้รายการ "รอตรวจ": ห้อง ยอด วันที่ ช่องทาง บัญชี หมายเหตุ (ส่งเฉพาะช่องที่จะแก้) · ตรวจสลิปซ้ำใหม่โดยไม่นับตัวเอง */
function billPayEdit_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  if (row.status !== 'รอตรวจ') throw new Error('แก้ได้เฉพาะรายการ "รอตรวจ" — ใบเสร็จที่ออกแล้วให้ยกเลิกแล้วบันทึกใหม่');
  var has = function (k) { return p[k] !== undefined && p[k] !== null; };
  var keys = ['room', 'amount', 'payDate', 'channel', 'accountId', 'note', 'payer', 'payerTenancyId'].filter(has);
  if (!keys.length) throw new Error('ไม่มีช่องที่จะแก้');
  var obj = Object.assign({}, row), changes = [];
  if (has('room')) {
    var room = cleanRoom_(p.room, true), roomRow = findRow_(SHEETS.ROOMS, room, 'room');
    if (!roomRow) throw new Error('ห้อง ' + room + ': ไม่พบห้องนี้ในทะเบียนห้อง');
    obj.room = room; obj.payer = String(roomRow.tenant || '');
  }
  if (has('payer') || has('room') || has('payerTenancyId')) {
    var rr2 = findRow_(SHEETS.ROOMS, obj.room, 'room');
    var pr2 = billPayResolvePayer_(obj.room, billPartyCurrent_(obj.room, rr2, billCurrentParties_()), has('payer') ? p.payer : '', has('payerTenancyId') ? p.payerTenancyId : '', readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS));
    obj.payer = pr2.payer; obj.payerTenancyId = pr2.payerTenancyId;
  }
  if (has('amount')) obj.amount = billPayCleanAmount_(p.amount);
  if (has('payDate')) {
    obj.payDate = cleanDate_(p.payDate, 'วันที่รับเงิน', true);
    if (obj.payDate > todayIso_()) throw new Error('วันที่รับเงิน: เป็นวันในอนาคตไม่ได้');
  }
  if (has('channel')) {
    obj.channel = String(p.channel || '').trim();
    if (BILL_PAY_CHANNELS.indexOf(obj.channel) < 0) throw new Error('ช่องทางรับเงิน: ต้องเป็น เงินสด หรือ โอน');
  }
  obj.accountId = billPayCheckAccount_(obj.channel, has('accountId') ? p.accountId : row.accountId);
  if (has('note')) obj.note = billCleanText_(p.note, 'หมายเหตุ', BILL_INV_NOTE_MAX, false);
  keys.forEach(function (k) { if (String(obj[k]) !== String(row[k])) changes.push(k); });
  billPaySlipCheck_(String(row.slipRef || ''), row.id, readRows_(SHEETS.BILL_PAYMENTS));
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  obj.updatedAt = nowIso;
  obj.history = billPayPush_(row, { at: nowIso, by: by, action: 'แก้รายการรอตรวจ', fields: changes.join(',') });
  var saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, obj);
  logActivity_('แก้รายการรับเงินรอตรวจ', obj.room, changes.join(','));
  return { payment: billPayView_(saved, true) };
}

function billPayReject_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ปฏิเสธ', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ปฏิเสธ: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status !== 'รอตรวจ') throw new Error('ปฏิเสธได้เฉพาะรายการ "รอตรวจ" — ใบเสร็จที่ออกแล้วให้ใช้ ยกเลิกใบเสร็จ');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, Object.assign({}, row, {
    status: 'ปฏิเสธ', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
    history: billPayPush_(row, { at: nowIso, by: by, action: 'ปฏิเสธ', reason: reason })
  }));
  logActivity_('ปฏิเสธรายการรับเงิน', row.room, reason);
  return { payment: billPayView_(saved, true) };
}

/** ยกเลิกใบเสร็จที่ยืนยันแล้ว (ผู้ดูแลเท่านั้น — ADMIN_ONLY_ACTIONS) */
function billPayCancel_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_PAYMENTS, p.id);
  if (!row) throw new Error('ไม่พบรายการรับเงินนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status === 'ยกเลิก' || row.status === 'ปฏิเสธ') throw new Error('รายการนี้' + row.status + 'ไปแล้ว');
  if (row.status !== 'ยืนยันแล้ว') throw new Error('ยกเลิกได้เฉพาะใบเสร็จที่ยืนยันแล้ว (รายการรอตรวจให้ใช้ ปฏิเสธ)');
  var payRows = readRows_(SHEETS.BILL_PAYMENTS), invRows = readRows_(SHEETS.BILL_INVOICES);
  if (row.channel === MOVEOUT_DEDUCT_CHANNEL) {      // หักจากเงินประกัน (เฟส 2e): ถ้าออกใบย้ายออกแล้ว ยอดคืน/ยึดคิดจากยอดนี้ — ต้องยกเลิกใบย้ายออกก่อน
    var roHit = moveOutIssuedFor_(row.payerTenancyId);
    if (roHit) throw new Error('ยกเลิกไม่ได้: ใบย้ายออก ' + roHit.docNo + ' คิดยอดคืนเงินประกันจากรายการนี้แล้ว — ยกเลิกใบย้ายออกก่อน');
  }
  if (Math.round(billNum_(row.creditAdded)) > 0 && billPayCredit_(row.room, invRows, payRows, row.id, billPartyPay_(row)) < 0) {
    throw new Error('ยกเลิกไม่ได้: เครดิตจากใบเสร็จนี้ถูกนำไปหักในบิลของห้อง ' + row.room + ' แล้ว — ยกเลิกบิลที่ใช้เครดิตก่อน');
  }
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var finRow = row.financeId ? findRow_(SHEETS.FINANCE, row.financeId) : null;
  if (finRow) deleteFinance_(row.financeId);          // ลบรายรับก่อน — พลาดตรงนี้ = ไม่แตะใบเสร็จ (error ถึงผู้เรียก)
  var saved;
  try {
    saved = updateRow_(SHEETS.BILL_PAYMENTS, row._row, Object.assign({}, row, {
      status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
      history: billPayPush_(row, { at: nowIso, by: by, action: 'ยกเลิกใบเสร็จ', docNo: row.docNo, reason: reason })   // เลขคงอยู่ ไม่ลบแถว
    }));
  } catch (e) {
    if (finRow) {                                               // เขียนใบเสร็จไม่สำเร็จ → คืนรายรับที่ลบไป
      var back = Object.assign({}, finRow); delete back._row;
      try { insertRow_(SHEETS.FINANCE, back); } catch (e2) { console.error('billPay finance restore -> ' + e2); }
    }
    throw e;
  }
  try { docLinksRevokeRef_(row.id); } catch (eDl) { console.error('docLinks revoke -> ' + eDl); }      // ยกเลิกเอกสาร → ลิงก์ดูเอกสารทางสาธารณะเลิกใช้ทันที
  logActivity_('ยกเลิกใบเสร็จ', row.room, row.docNo + ' · ' + reason);
  return { payment: billPayView_(saved, true) };
}

/** p = { month?: 'YYYY-MM' (เดือนของวันที่รับเงิน), room?, status?, role } */
function billPayList_(p) {
  requireBillHost_();
  p = p || {};
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var month = String(p.month || '').trim(), room = String(p.room || '').trim(), status = String(p.status || '').trim();
  if (month && !BILL_MONTH_RE.test(month)) throw new Error('เดือน: ต้องเป็นรูปแบบ YYYY-MM');
  if (status && BILL_PAY_STATUSES.indexOf(status) < 0) throw new Error('สถานะ: ไม่ถูกต้อง');
  var rows = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) {
    return (!month || String(r.payDate).slice(0, 7) === month) && (!room || String(r.room) === room) && (!status || r.status === status);
  });
  rows.sort(function (a, b) { return String(b.payDate).localeCompare(String(a.payDate)) || String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  return { payments: rows.map(function (r) { return billPayView_(r, canEdit); }) };
}

/** รายห้อง: บิลค้าง (เลข เดือน ยอด ชำระแล้ว คงเหลือ วันเลยกำหนด) + เครดิต + จำนวนรอตรวจ */
function billPayOutstanding_(p) {
  requireBillHost_();
  var invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var today = todayIso_(), t = today.split('-');
  var todayNum = billInvDayNum_(Number(t[0]), Number(t[1]), Number(t[2]));
  var pending = {};
  payRows.forEach(function (r) { if (r.status === 'รอตรวจ') pending[r.room] = (pending[r.room] || 0) + 1; });
  var vals = billBuildingValues_(), lateCfg = billInvLateCfg_(vals), billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var parties = billCurrentParties_();
  var rooms = readRows_(SHEETS.ROOMS).map(function (rr) {
    var room = String(rr.room), outTotal = 0, lateTotal = 0;
    var lateMode = billInvLateMode_(billRooms[room], vals), tenantNow = billPartyCurrent_(room, rr, parties);
    var tch = billPayTenantChange_(room, tenantNow, invRows, payRows);
    // ย้ายห้องไปห้องอื่นแล้ว (เฟส 2f): ยอดค้าง/เครดิตของฝ่ายนี้ไปแสดงที่ห้องใหม่แทน — ไม่แสดงซ้ำสองห้อง (กันนับสองรอบ)
    var rolled = tenantNow.tenancyId ? transferChainActiveRoom_(tenantNow.tenancyId) : '';
    // บิล/ใบเสร็จเก่าที่ไม่มี tenancyId (ก่อนเฟส 2a) ไม่ตามไปห้องใหม่ → ยังแสดง/จ่ายได้ที่ห้องเดิม
    var legInv = rolled ? invRows.filter(function (r) { return !r.tenancyId; }) : invRows, legPay = rolled ? payRows.filter(function (r) { return !r.payerTenancyId; }) : payRows;
    var invoices = billPayOpenInvoices_(room, legInv, legPay, tenantNow).map(function (o) {
      var days = 0, d = String(o.inv.dueDate || '').split('-');
      if (d.length === 3) days = Math.max(0, todayNum - billInvDayNum_(Number(d[0]), Number(d[1]), Number(d[2])));
      outTotal += o.remaining;
      var lf = billInvLateFor_(o.inv, lateMode, lateCfg, payRows, today), est = lf ? lf.satang : 0;
      lateTotal += est;
      var fromRoom = String(o.inv.room) !== room ? { fromRoom: String(o.inv.room) } : {};      // บิลของห้องเดิมที่จ่ายจากห้องนี้ (ย้ายห้อง)
      return Object.assign(fromRoom, { lateFee: est, id: o.inv.id, docNo: o.inv.docNo, month: o.inv.month, total: Math.round(billNum_(o.inv.total)), paid: o.paid,
               remaining: o.remaining, dueDate: o.inv.dueDate || '', daysOverdue: days });
    });
    return {
      room: room, floor: rr.floor, roomStatus: rr.status, tenant: rr.tenant || '', invoices: invoices, outstanding: outTotal, lateFeeEst: lateTotal,
      credit: Math.max(0, billPayCredit_(room, legInv, legPay, '', tenantNow)), pending: pending[room] || 0, movedTo: rolled,
      tenancyId: tenantNow.tenancyId, tenancyTenant: tenantNow.tenancyId ? tenantNow.name : '',
      payerOptions: billPayerOptions_(room, tenantNow, invRows, payRows), payerChoices: billPayerChoices_(room, tenantNow, invRows, payRows), tenantChanged: tch.changed, tenantWarning: tch.changed ? BILL_TENANT_CHANGED_WARN : '',
      otherTenant: tch.otherInvoices.map(function (o) { return { docNo: o.inv.docNo, month: o.inv.month, remaining: o.remaining }; }), otherCredit: tch.otherCredit,
      overdue: invoices.some(function (i) { return i.daysOverdue > 0; })
    };
  });
  return { today: today, rooms: rooms, financeDrift: billPayFinanceDriftCalc_(payRows, readRows_(SHEETS.FINANCE), billMoveInRows_(), billBookingRows_()).map(function (d) { return d.docNo; }) };
}

/* ------------------------------------------------------------------ */
/*  จับคู่สลิป (ขั้น 2) — ฝั่งเซิร์ฟเวอร์ตัดสินทั้งหมด หน้าจอแค่แสดงผล            */
/* ------------------------------------------------------------------ */

/** วันที่ ISO → เลขวันต่อเนื่อง (ผิดรูปแบบ → null) */
function billPayDayNum_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? billInvDayNum_(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/**
 * บิลที่ออกแล้วและคงเหลือ == ยอดโอน (สตางค์ตรงเป๊ะ) · บัญชีของห้อง == บัญชีที่รับ (ถ้าระบุ) · payDate อยู่ในช่วง วันออกบิล−7 ถึง ครบกำหนด+60
 * p = { amount (สตางค์), payDate, accountId? } → { matches: [...เรียงตามความตรง], auto: ใบเดียวที่ตรง | null }
 */
function billPayMatch_(p) {
  requireBillHost_();
  p = p || {};
  var amount = billPayCleanAmount_(p.amount);
  var payDate = cleanDate_(p.payDate, 'วันที่รับเงิน', true);
  var accountId = String(p.accountId || '').trim();
  if (accountId && !findRow_(SHEETS.BILL_ACCOUNTS, accountId)) throw new Error('บัญชีที่รับเงิน: ไม่พบบัญชีนี้');
  var pay = billPayDayNum_(payDate);
  var invRows = readRows_(SHEETS.BILL_INVOICES), payRows = readRows_(SHEETS.BILL_PAYMENTS);
  var accounts = readRows_(SHEETS.BILL_ACCOUNTS), cfg = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { cfg[String(r.room)] = r; });
  var tenants = {}, parties = billCurrentParties_();
  readRows_(SHEETS.ROOMS).forEach(function (r) { tenants[String(r.room)] = billPartyCurrent_(r.room, r, parties); });
  var paid = billPayPaidMap_(payRows), out = [];
  invRows.forEach(function (inv) {
    if (inv.status !== 'ออกแล้ว') return;
    var remaining = Math.round(billNum_(inv.total)) - (paid[inv.id] || 0);
    if (remaining !== amount) return;
    var from = billPayDayNum_(inv.issueDate), to = billPayDayNum_(inv.dueDate);
    if (from === null || to === null || pay < from - 7 || pay > to + 60) return;
    var room = String(inv.room);
    var payRoom = room, payParty = tenants[room];
    // ผู้เช่าที่ย้ายห้อง (เฟส 2f): บิลห้องเดิมจ่ายจากห้องปัจจุบันของสายนั้น → เสนอในนามห้องนั้น
    var movedRoom = inv.tenancyId ? transferChainActiveRoom_(inv.tenancyId) : '';
    if (movedRoom && tenants[movedRoom] && billSameParty_(billPartyInv_(inv), tenants[movedRoom])) { payRoom = movedRoom; payParty = tenants[movedRoom]; }
    else if (!billSameParty_(billPartyInv_(inv), payParty)) return;       // บิลของผู้เช่าเดิม — ใบเสร็จของผู้เช่าปัจจุบันจะไม่ตัดบิลนี้ จึงไม่เสนอให้จับคู่
    var acc = billDocPickAccount_(accounts, cfg[payRoom] ? cfg[payRoom].accountId : '');
    var accId = acc ? String(acc.id) : '';
    if (accountId && accId !== accountId) return;
    out.push({
      room: payRoom, invRoom: room, tenant: (payParty && payParty.name) || '', invId: inv.id, docNo: inv.docNo, month: inv.month, remaining: remaining,
      issueDate: inv.issueDate, dueDate: inv.dueDate, roomAccountId: accId, accountMatch: accountId ? true : null,
      gap: Math.abs(pay - to)
    });
  });
  out.sort(function (a, b) { return a.gap - b.gap || String(a.room).localeCompare(String(b.room), 'th', { numeric: true }) || String(a.month).localeCompare(String(b.month)); });
  return { matches: out, auto: out.length === 1 ? out[0] : null };
}

/**
 * รายรับที่ผูกกับใบเสร็จ (BillPayments.financeId ของใบที่ไม่ยกเลิก) แก้/ลบจากหน้ารายรับ-รายจ่ายไม่ได้ — ยกเลิกที่หน้ารับเงิน
 * ใช้เฉพาะคำสั่ง API บน Cloudflare (ทางซิงก์ไม่ผ่านที่นี่ เพื่อไม่ให้ซิงก์ค้าง)
 */
function billPayFinanceGuard_(financeId) {
  if (!financeId || !onCloudflare_()) return;
  var hit = null;
  readRows_(SHEETS.BILL_PAYMENTS).concat(billMoveInRows_()).forEach(function (r) {
    if (r.status !== 'ยกเลิก' && String(r.financeId) === String(financeId) && r.docNo) hit = r;
  });
  if (hit) throw new Error('รายการนี้ผูกกับใบเสร็จ ' + hit.docNo + ' — ยกเลิกที่หน้าจ่ายบิล');
  billMoveInRows_().forEach(function (r) {
    if (r.kind === 'RO' && r.status !== 'ยกเลิก' && r.docNo && moveOutFinanceIds_(r).indexOf(String(financeId)) >= 0) throw new Error('รายการนี้ผูกกับใบย้ายออก ' + r.docNo + ' — ยกเลิกที่หน้าย้ายออก');
  });
  billBookingForfeitRows_().forEach(function (b) {
    if (String(b.forfeitFinanceId) === String(financeId)) throw new Error('รายการนี้คือค่าจองที่ยึดจากการยกเลิกการจองห้อง ' + b.room + ' — แก้/ลบที่หน้าจองห้องไม่ได้ (บันทึกตามการยกเลิกการจอง)');
  });
}

/**
 * ใบเสร็จที่ยืนยันแล้วแต่แถวรายรับ (Finance) หาย หรือยอด/วันที่ไม่ตรงกับใบเสร็จ — เกิดได้เมื่อ Apps Script รุ่นเก่าซิงก์การแก้/ลบแถวมาทับ
 * (ซิงก์ไม่ผ่าน billPayFinanceGuard_ จึงไม่ปฏิเสธ แต่เตือนให้ตรวจ) → [{ docNo, payDate, issue: 'missing'|'changed' }] · ฟังก์ชันบริสุทธิ์
 */
function billPayFinanceDriftCalc_(payRows, finRows, moveIns, bookings) {
  var fin = {}, out = [];
  finRows.forEach(function (f) { fin[String(f.id)] = f; });
  // ใบแรกเข้า RI (เฟส 2c) ตรวจแบบเดียวกัน: ออกแล้ว + มีรหัสรายรับ · ยอดอยู่ที่ amountSatang
  (moveIns || []).forEach(function (m) {            // RI ที่ออกแล้วแต่ไม่มีรหัสรายรับเลย = ผิดปกติ (ต่างจาก RC เก่าที่ไม่เคยมีรหัส) → เตือน ไม่ข้าม
    if (m.kind === 'RI' && m.status === 'ออกแล้ว' && m.docNo && !m.financeId) out.push({ docNo: String(m.docNo), payDate: String(m.payDate).slice(0, 10), issue: 'missing' });
  });
  // ค่าจองที่ยึด (เฟส 2d): แถวรายรับต้องมีและตรงยอด/วันที่ยกเลิก · ใช้เลขที่ใบ RB ที่ยึดเป็นป้ายเตือน
  var rbNo = {};
  (moveIns || []).forEach(function (m) { if (m.kind === 'RB' && m.docNo) rbNo[String(m.bookingId)] = String(m.docNo); });
  (moveIns || []).forEach(function (m) {             // ใบย้ายออก RO (เฟส 2e): แถวรายรับทุกแถวใน meta.financeIds ต้องยังอยู่
    if (m.kind !== 'RO' || m.status !== 'ออกแล้ว' || !m.docNo) return;
    var ids = [], mm = {};
    try { mm = billInvParse_(m.meta, {}) || {}; ids = mm.financeIds || []; } catch (e) { ids = []; }
    var pd = String(m.payDate).slice(0, 10);
    if (ids.some(function (id) { return !fin[String(id)]; })) { out.push({ docNo: String(m.docNo), payDate: pd, issue: 'missing' }); return; }
    // ยอด/วันที่ของแถวรายรับต้องตรงกับ meta ของใบ (เรียงตามที่เขียน: หักเงินประกัน · ส่วนที่เกิน (ถ้าได้รับแล้ว) · ยึด)
    var want = [];
    if (Math.round(billNum_(mm.fromDepositSatang)) > 0) want.push(Math.round(billNum_(mm.fromDepositSatang)));
    if (Math.round(billNum_(mm.extraDueSatang)) > 0 && mm.extraPaid) want.push(Math.round(billNum_(mm.extraDueSatang)));
    if (Math.round(billNum_(mm.forfeitSatang)) > 0) want.push(Math.round(billNum_(mm.forfeitSatang)));
    var bad = want.length !== ids.length;
    ids.forEach(function (id, i) { var f = fin[String(id)]; if (!bad && (bahtToSatang_(f.amount) !== want[i] || String(f.date || '').slice(0, 10) !== pd)) bad = true; });
    if (bad) out.push({ docNo: String(m.docNo), payDate: pd, issue: 'changed' });
  });
  var forfeits = (bookings || []).filter(function (b) { return b.forfeitFinanceId; }).map(function (b) {
    return { status: 'ยืนยันแล้ว', docNo: rbNo[String(b.id)] || ('ยึดค่าจองห้อง ' + b.room), financeId: b.forfeitFinanceId, payDate: fin[String(b.forfeitFinanceId)] ? String(fin[String(b.forfeitFinanceId)].date || '').slice(0, 10) : String(b.cancelledAt || '').slice(0, 10), amount: b.forfeitSatang };
  });
  var all = forfeits.concat(payRows).concat((moveIns || []).filter(function (m) { return m.status === 'ออกแล้ว' && m.financeId; }).map(function (m) {
    return { status: 'ยืนยันแล้ว', docNo: m.docNo, financeId: m.financeId, payDate: m.payDate, amount: m.kind === 'RI' ? moveInRowGross_(m) : m.amountSatang };   // รายรับของ RI = ยอดก่อนหักค่าจอง
  }));
  all.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว' || !r.docNo || !r.financeId) return;
    var f = fin[String(r.financeId)];
    if (!f) { out.push({ docNo: String(r.docNo), payDate: String(r.payDate).slice(0, 10), issue: 'missing' }); return; }
    if (bahtToSatang_(f.amount) !== Math.round(billNum_(r.amount)) || String(f.date || '').slice(0, 10) !== String(r.payDate).slice(0, 10)) {
      out.push({ docNo: String(r.docNo), payDate: String(r.payDate).slice(0, 10), issue: 'changed' });
    }
  });
  out.sort(function (a, b) { return a.docNo < b.docNo ? -1 : a.docNo > b.docNo ? 1 : 0; });
  return out;
}

/** ข้อความเตือนจากผลของ billPayFinanceDriftCalc_ (ว่าง = ไม่มีความผิดปกติ) */
function billPayFinanceDriftText_(list) {
  if (!list.length) return '';
  var nos = list.map(function (d) { return d.docNo + (d.issue === 'missing' ? ' (แถวรายรับหาย)' : ' (ยอด/วันที่ไม่ตรง)'); }).join(', ');
  return 'รายรับของใบเสร็จต่อไปนี้ถูกแก้หรือลบนอกหน้าจ่ายบิล (อาจมาจาก Apps Script รุ่นเก่า): ' + nos + ' — ตรวจที่หน้ารายรับ-รายจ่าย ยอดรายงานเงินสดอาจคลาดเคลื่อน';
}

/** รหัสรายรับ (Finance) ที่ผูกกับใบเสร็จ → เลขใบเสร็จ · ใช้แสดงป้าย RC ในหน้ารายรับ-รายจ่าย */
function billPayFinanceLinks_() {
  var out = {};
  if (!onCloudflare_()) return out;
  readRows_(SHEETS.BILL_PAYMENTS).concat(billMoveInRows_()).forEach(function (r) { if (r.status !== 'ยกเลิก' && r.financeId && r.docNo) out[String(r.financeId)] = String(r.docNo); });
  billBookingForfeitRows_().forEach(function (b) { out[String(b.forfeitFinanceId)] = 'ยึดค่าจอง'; });
  billMoveInRows_().forEach(function (r) { if (r.kind === 'RO' && r.status !== 'ยกเลิก' && r.docNo) moveOutFinanceIds_(r).forEach(function (id) { out[id] = String(r.docNo); }); });
  return out;
}

/** แถวการจองทั้งหมด — ไม่ใช่ Cloudflare/ยังไม่มีตาราง = ว่าง */
function billBookingRows_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.BOOKINGS) < 0) return [];
  return readRows_(SHEETS.BOOKINGS);
}

/** แถวใบแรกเข้า RI/RD (เฟส 2c) — ไม่ใช่ Cloudflare/ยังไม่มีตาราง = ว่าง */
function billMoveInRows_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) < 0) return [];
  return readRows_(SHEETS.MOVEIN_RECEIPTS);
}

/** เลข RC ที่ถูกอ้างในหมายเหตุรายรับ (Finance) แต่ไม่มีใบรับเงินเลขนั้นอยู่ — ใช้เตือนหลังกู้คืนข้อมูล */
function billRestoreOrphanRcs_() {
  if (!onCloudflare_() || hostSheets_().indexOf(SHEETS.BILL_PAYMENTS) < 0) return [];
  var have = {}, out = [];
  readRows_(SHEETS.BILL_PAYMENTS).concat(billMoveInRows_()).forEach(function (r) { if (r.docNo) have[String(r.docNo)] = true; });
  readRows_(SHEETS.FINANCE).forEach(function (f) {
    var m = /^(R[CI]\d{12})\b/.exec(String(f.note || ''));
    if (m && !have[m[1]]) out.push(m[1]);
  });
  return out;
}
