/**
 * BillInvoices.gs — ใบแจ้งหนี้รายห้องรายเดือน (เฟส 1c ขั้นที่ 1: ตัวคำนวณร่าง + บันทึกรายการที่เจ้าของเพิ่ม)
 * ตารางอยู่บน Cloudflare อย่างเดียว (BillInvoices ไม่ซิงก์) · เงินเป็นสตางค์จำนวนเต็ม
 * สูตรอยู่ที่ BillCalc.gs · ค่าไฟ/ค่าน้ำตามหน่วยมาจากสรุปรอบมิเตอร์ (billMeterRound_) ตัวเดียว · ค่าห้องอ่านผ่าน billRoomCfg_ เท่านั้น
 * บิลเดือน X = ค่าห้อง/เฟอร์นิเจอร์/ค่าบริการของเดือน X + ค่าไฟ(และค่าน้ำตามหน่วย)ของเดือนใช้งาน X−1
 * ขั้นนี้ยังไม่มี: เลขเอกสาร · ออกบิล · ยกเลิก (ขั้นถัดไป)
 */

var BILL_INV_EXTRA_KINDS = ['extra', 'discount', 'carry'];
var BILL_INV_EXTRA_MAX = 20;
var BILL_INV_EXTRA_MAX_BAHT = 10000000;
var BILL_INV_NOTE_MAX = 500;
/** สคบ.: วันออกบิลต้องห่างวันครบกำหนดอย่างน้อยกี่วัน (ต่ำกว่านี้เตือน ไม่บล็อก) */
var BILL_INV_MIN_GAP_DAYS = 3;
var BILL_INV_READY = 'พร้อมออก';
var BILL_INV_INCOMPLETE = 'ไม่สมบูรณ์';
var BILL_INV_VACANT = 'ห้องว่าง';

/* ------------------------------------------------------------------ */
/*  ตัวช่วยวันที่ (คิดเป็นข้อความ ไม่พึ่ง Date เพื่อไม่ให้เขตเวลาเพี้ยน)            */
/* ------------------------------------------------------------------ */

function billInvDaysIn_(y, m) {
  if (m === 2) return (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28;
  return [4, 6, 9, 11].indexOf(m) >= 0 ? 30 : 31;
}

/** เลขวันนับต่อเนื่อง (ใช้หาจำนวนวันระหว่างสองวัน) */
function billInvDayNum_(y, m, d) {
  var a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

function billInvPad_(n) { return (n < 10 ? '0' : '') + n; }

/** วันที่ day ของเดือน 'YYYY-MM' (ถ้าเดือนนั้นมีวันน้อยกว่า ใช้วันสุดท้าย) → {iso, y, m, d} */
function billInvDate_(month, day) {
  var p = String(month).split('-'), y = Number(p[0]), m = Number(p[1]);
  var d = Math.min(Math.max(1, Math.floor(billNum_(day)) || 1), billInvDaysIn_(y, m));
  return { iso: y + '-' + billInvPad_(m) + '-' + billInvPad_(d), y: y, m: m, d: d };
}

/** 'YYYY-MM' → 'MM/YYYY' (ป้ายบนบรรทัดบิล แบบ Horga) */
function billInvMonthLabel_(month) {
  var p = String(month).split('-');
  return p[1] + '/' + p[0];
}

/**
 * วันออกบิล/วันครบกำหนดตั้งต้นของเดือนบิล
 * ออกบิล = วันที่ bill_issue_day ของเดือนก่อนเดือนบิล (เดือนสั้นกว่าใช้วันสุดท้าย) · ครบกำหนด = วันที่ bill_due_day ของเดือนบิล (แบบ Horga: บิล พ.ย. ออก 31/10 ครบ 10/11)
 */
function billInvDates_(month, vals) {
  var issue = billInvDate_(billMonthAdd_(month, -1), vals.bill_issue_day);
  var due = billInvDate_(month, vals.bill_due_day);
  var gap = billInvDayNum_(due.y, due.m, due.d) - billInvDayNum_(issue.y, issue.m, issue.d);
  var warn = gap < BILL_INV_MIN_GAP_DAYS
    ? 'วันทำบิล ' + issue.iso + ' ห่างวันสิ้นสุดชำระ ' + due.iso + ' เพียง ' + gap + ' วัน (ควรอย่างน้อย ' + BILL_INV_MIN_GAP_DAYS + ' วัน ตามประกาศ สคบ.) — ปรับได้ที่ ตั้งค่าหอพัก'
    : '';
  // วันออกบิลจริงตอนกดออก = ไม่ก่อนวันนี้ (ไม่ย้อนวันที่) · ถ้าช้าจนผู้เช่ามีเวลาจ่ายน้อยกว่าเกณฑ์ → เตือน
  var today = todayIso_();
  var effIso = today > issue.iso ? today : issue.iso;
  var ep = effIso.split('-');
  var effGap = billInvDayNum_(due.y, due.m, due.d) - billInvDayNum_(Number(ep[0]), Number(ep[1]), Number(ep[2]));
  var late = effIso > issue.iso && effGap < BILL_INV_MIN_GAP_DAYS
    ? 'ออกบิลช้า ผู้เช่ามีเวลาจ่ายไม่ถึง ' + BILL_INV_MIN_GAP_DAYS + ' วัน — ควรเลื่อนวันสิ้นสุดชำระในตั้งค่าหอพักก่อน'
    : '';
  return { issueDate: issue.iso, dueDate: due.iso, gapDays: gap, warning: warn, effIssueDate: effIso, effGapDays: effGap, lateWarning: late };
}

/* ------------------------------------------------------------------ */
/*  ตัวช่วยแถวบิล                                                       */
/* ------------------------------------------------------------------ */

function billInvParse_(s, fallback) {
  if (s === null || s === undefined || s === '') return fallback;
  try { var v = JSON.parse(String(s)); return v === null || v === undefined ? fallback : v; } catch (e) { return fallback; }
}

/** แถวที่ยังใช้งานอยู่ของห้อง/เดือน (ร่าง หรือ ออกแล้ว) — ยกเลิกแล้วไม่นับ · 1 ห้อง 1 บิลที่ใช้งานอยู่ต่อเดือน */
function billInvActive_(rows, month, room, tenancyId) {
  var found = null;
  rows.forEach(function (r) {
    if (String(r.month) !== month || String(r.room) !== String(room) || r.status === 'ยกเลิก') return;
    if (!billInvTidMatch_(r, tenancyId)) return;
    if (!found || r.status === 'ออกแล้ว') found = r;
  });
  return found;
}

/**
 * บิลของห้อง/เดือนเดียวกันมีได้หลายใบเมื่อเป็นคนละการเข้าพัก (เฟส 2e: ผู้เช่าเก่าย้ายออกกลางเดือน + ผู้เช่าใหม่เข้า) — กุญแจ = (เดือน, ห้อง, tenancyId)
 * tenancyId ไม่ส่ง (undefined) = แบบเดิม (ทุกใบของห้อง/เดือน) · บิลเดิมที่ไม่มี tenancyId ('') ถือเป็นของทุกคน = ห้อง/เดือนละใบเหมือนเดิม
 */
function billInvTidMatch_(r, tenancyId) {
  if (tenancyId === undefined) return true;
  var rt = String(r.tenancyId || ''), k = String(tenancyId || '');
  return rt === k || rt === '';
}

/** กุญแจแถวบนหน้าบิล: แถวผู้เช่าปัจจุบัน = เลขห้องเดิม · แถวผู้เช่าที่ย้ายออกแล้ว = ห้อง|tenancyId */
function billInvRowKey_(room, endedTenancyId) { return endedTenancyId ? String(room) + '|' + String(endedTenancyId) : String(room); }

/**
 * การเข้าพักที่จบแล้วซึ่งช่วงเวลาทับเดือนบิล month (ย้ายออกตั้งแต่วันที่ 1 และเข้าพักไม่เกินวันสุดท้ายของเดือน) ของห้อง room · ไม่รวม exceptTid
 */
function billInvEndedTenancies_(month, room, exceptTid, tenancyRows) {
  var first = month + '-01', last = billInvDate_(month, 31).iso;
  return (tenancyRows || readRows_(SHEETS.TENANCIES)).filter(function (t) {
    if (t.status !== TENANCY_ENDED || tenancyVoid_(t) || String(t.room) !== String(room) || String(t.id) === String(exceptTid || '')) return false;
    var mo = tenText_(t.moveOutDate), mi = tenText_(t.moveInDate || t.contractStart);
    return tenIsDate_(mo) && mo >= first && (!tenIsDate_(mi) || mi <= last);
  });
}

function billInvSummary_(row) {
  return {
    id: row.id, status: row.status, docNo: row.docNo || '', issueDate: row.issueDate || '', dueDate: row.dueDate || '',
    note: row.note || '', extras: billInvSplitExtras_(billInvParse_(row.extras, [])).normal, issuedBy: row.issuedBy || '', issuedAt: row.issuedAt || '',
    updatedAt: row.updatedAt || '', sentAt: row.sentAt || '', sentBy: row.sentBy || ''
  };
}

/* ------------------------------------------------------------------ */
/*  ตัวคำนวณร่างของห้องเดียว                                             */
/* ------------------------------------------------------------------ */

function billInvLine_(key, kind, label, detail, satang) {
  return { key: key, kind: kind, label: label, detail: detail || '', satang: Math.round(satang) };
}

function billInvUtilLine_(side, kindKey, usageLabel, br, mr, lines, reasons) {
  var name = side === 'elec' ? 'ไฟฟ้า' : 'น้ำประปา';
  var res = billUtilRoomCharge_(side, br, mr);
  if (res.state === 'skip') return;
  if (res.state === 'unset' || res.state === 'missing') { reasons.push(res.reason); return; }
  var detail = res.text;
  if (br[side + 'Method'] && billMethodUsesUnits_(br[side + 'Method']) && mr && mr.units !== null && mr.units !== undefined) {
    detail = 'เลขมิเตอร์ ' + mr.prev + ' → ' + mr.cur + ' (' + billUnitsText_(mr.units) + ' หน่วย)' +
      (mr.months > 1 ? ' รวม ' + mr.months + ' เดือน' : '') + ' · ' + res.text;
  }
  var line = billInvLine_(kindKey, kindKey, 'ค่า' + name + ' เดือน ' + usageLabel, detail, res.satang);
  // ข้อมูลโครงสร้างสำหรับพิมพ์บิล: เลขมิเตอร์ก่อน/หลัง หน่วย วิธีคิด (ที่มาราคา) ราคาต่อหน่วยเมื่อมีราคาเดียว (บิลที่ออกก่อน 1d ไม่มีฟิลด์นี้ — แสดงเท่าที่มี)
  var method = br[side + 'Method'];
  if (method && billMethodUsesUnits_(method) && mr && mr.units !== null && mr.units !== undefined) {
    line.meter = { prev: mr.prev, cur: mr.cur, units: mr.units, months: mr.months || 1 };
    line.method = method;
    line.priceText = res.text;
    var cfg = billRoomCfg_(br, side);
    if ((method === 'คิดตามจริง' || method === 'คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)' || method === 'คิดตามจริง (ขั้นต่ำเป็นยูนิต)') && billHas_(cfg.rate)) line.unitPrice = billMoneyText_(billRateSatang_(cfg.rate));
  }
  lines.push(line);
}

function billInvServiceLines_(room, services, allServices, roomServices, lines, reasons) {
  var disc = billDiscountKind_();
  roomServices.forEach(function (rs) {
    if (String(rs.room) !== room || services[String(rs.serviceId)]) return;
    var gone = allServices[String(rs.serviceId)];
    reasons.push('ห้องนี้ผูกค่าบริการ/ส่วนลดที่ถูกปิดหรือลบ: ' + (gone ? gone.name : rs.serviceId) + ' — แก้ที่ตั้งค่าหอพักก่อน');
  });
  roomServices.filter(function (rs) { return String(rs.room) === room && services[String(rs.serviceId)]; })
    .sort(function (a, b) { return billNum_(services[String(a.serviceId)].order) - billNum_(services[String(b.serviceId)].order); })
    .forEach(function (rs) {
      var s = services[String(rs.serviceId)], sign = s.kind === disc ? -1 : 1;
      var kind = s.kind === disc ? 'discount' : 'service';
      var total = Math.abs(bahtToSatang_(rs.amount));      // เครื่องหมายมาจากชนิด (ส่วนลด = ลบ) ที่เดียว ไม่ติดลบซ้ำ
      var parts = billInvParse_(s.parts, []);
      if (!Array.isArray(parts) || !parts.length) {
        if (total) lines.push(billInvLine_('svc-' + s.id, kind, s.name, '', sign * total));
        return;
      }
      var split = billSplitParts_(parts, total);
      parts.forEach(function (part, i) {
        if (!split[i]) return;
        var label = parts.length > 1 ? s.name + ' · ' + part.name : s.name;
        lines.push(billInvLine_('svc-' + s.id + '-' + i, kind, label, '', sign * split[i]));
      });
    });
}

/** รายการที่เจ้าของเพิ่ม (extras JSON) → บรรทัดบิล */
function billInvExtraLines_(extras, lines) {
  extras.forEach(function (x, i) {
    lines.push(billInvLine_('extra-' + i, x.kind, x.label, '', x.satang));
  });
}

/** ปัดเศษ + รวมยอด → {subtotal, roundAdjust, total} (บรรทัดถูกแก้เป็นยอดหลังปัดถ้าเลือกปัดทุกรายการ) */
function billInvTotals_(lines, mode) {
  var raw = 0;
  lines.forEach(function (l) { raw += l.satang; });
  var r = billRoundBill_(lines.map(function (l) { return l.satang; }), mode);
  lines.forEach(function (l, i) { if (r.lines[i] !== l.satang) { l.rawSatang = l.satang; l.satang = r.lines[i]; } });
  return { subtotal: raw, roundAdjust: r.adjust, total: r.total };
}

/* ------------------------------------------------------------------ */
/*  ค่าปรับชำระล่าช้า · เครดิตยกมา · ยอดค้างเดิม (เฟส 1e ขั้น 3)               */
/* ------------------------------------------------------------------ */

/** extras ในแถวร่างมีรายการพิเศษ kind 'late' = เจ้าของลด/ยกเว้นค่าปรับ {kind:'late', srcInvId, satang} · แยกออกจากรายการที่เจ้าของเพิ่มเอง */
function billInvSplitExtras_(raw) {
  var list = Array.isArray(raw) ? raw : [], normal = [], late = null;
  list.forEach(function (x) {
    if (x && x.kind === 'late') late = x; else normal.push(x);
  });
  return { normal: normal, late: late };
}

function billInvLateCfg_(vals) {
  return { interest: billNum_(vals.bill_late_interest), daily: billNum_(vals.bill_late_daily), cap: billNum_(vals.bill_late_cap), tiers: billInvParse_(vals.bill_late_tiers, []) };
}

/**
 * ฐานคิดค่าปรับของบิลต้นทาง = ยอดบิล − บรรทัดค่าปรับ (key 'late') ที่บิลนั้นเก็บไว้ — กันดอกเบี้ยทบต้น (ค่าปรับเดือนก่อนไม่ถูกนำมาคิดค่าปรับซ้ำ)
 * บรรทัดเครดิตยกมา (ติดลบ) ยังนับ: ฐาน = ยอดที่ผู้เช่าค้างจริงของบิลนั้น ไม่ใช่ยอดก่อนหักเครดิต
 */
function billInvLateBase_(src) {
  var total = Math.round(billNum_(src.total)), lines = billInvParse_(src.lines, []);
  if (Array.isArray(lines)) lines.forEach(function (l) { if (l && l.key === 'late') total -= Math.round(billNum_(l.satang)); });
  return total;
}

/**
 * ค่าปรับของบิลต้นทางหนึ่งใบ (ออกแล้ว) คิดถึงวัน endIso (ถ้าจ่ายครบแล้ว คิดถึงวันที่จ่ายครบ)
 * วันเลยกำหนด = dueDate+1 ถึงวันสิ้นสุด · ดอกเบี้ยผิดนัดคิดเป็นช่วงตามยอดคงเหลือจริง (แบ่งจ่ายแล้วยอดลด) · แบบอื่นคิดตามจำนวนวันรวม
 * @return {{srcInvId, srcDocNo, days, satang, mode, remaining, paidOn}|null}  null = ไม่มีค่าปรับให้คิด (ไม่มีบิล/ยอด ≤ 0/ปิด)
 */
function billInvLateFor_(src, mode, cfg, payRows, endIso) {
  var total = billInvLateBase_(src);
  if (!(total > 0) || BILL_LATE_MODES.indexOf(mode) < 0 || mode === 'ปิด') return null;
  var dueN = billPayDayNum_(src.dueDate), endN = billPayDayNum_(endIso);
  if (dueN === null || endN === null) return null;
  var events = [];
  payRows.forEach(function (r) {
    if (r.status !== 'ยืนยันแล้ว') return;
    var sat = 0;
    billPayAllocs_(r).forEach(function (a) { if (a.invId === src.id) sat += Math.round(billNum_(a.satang)); });
    var n = billPayDayNum_(r.payDate);
    if (sat > 0 && n !== null) events.push({ n: n, sat: sat, id: String(r.id), date: String(r.payDate) });
  });
  events.sort(function (a, b) { return a.n - b.n || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
  var bal = total, paidOn = '';
  events.forEach(function (e) { if (!paidOn) { bal -= e.sat; if (bal <= 0) paidOn = e.date; } });
  bal = total;
  if (paidOn) { var paidN = billPayDayNum_(paidOn); if (paidN <= endN) endN = paidN; else paidOn = ''; }     // ไม่คิดเกินวันออกบิล แม้จ่ายครบทีหลัง
  var sm = String(src.month).split('-'), dim = billInvDaysIn_(Number(sm[0]), Number(sm[1]));
  var days = Math.max(0, endN - dueN), fee = 0;
  if (mode === 'ดอกเบี้ยผิดนัด') {
    var cur = dueN, raw = 0, rate = billNum_(cfg.interest) / 100;
    events.forEach(function (e) {
      var at = Math.min(e.n, endN);
      if (bal > 0 && at > cur) { raw += bal * rate * (at - cur) / 365; cur = at; }
      bal -= e.sat;
    });
    if (bal > 0 && endN > cur) raw += bal * rate * (endN - cur) / 365;
    fee = Math.ceil(billClean_(raw));     // รวมทุกช่วงก่อน แล้วปัดขึ้นครั้งเดียว
  } else {
    fee = billLateFee_(mode, cfg, total, days, dim);
  }
  return { srcInvId: src.id, srcDocNo: String(src.docNo), days: days, satang: fee, mode: mode, paidOn: paidOn };
}

/** โหมดค่าปรับของห้อง: ค่าของห้อง → ค่าทั้งตึก */
function billInvLateMode_(br, vals) {
  return br && br.lateFeeMode ? String(br.lateFeeMode) : String(vals.bill_late_mode);
}

/** บิลเดือน month ของห้อง → ค่าปรับจากบิลเดือนก่อนหน้า (ออกแล้ว ไม่ยกเลิก) ของห้องเดียวกันเท่านั้น · tenant = ชื่อ หรือ ฝ่าย {name, tenancyId} */
function billInvLate_(room, month, br, vals, invRows, payRows, endIso, tenant) {
  var prevMonth = billMonthAdd_(month, -1), src = null;
  invRows.forEach(function (r) {
    // บิลของผู้เช่าเดิมไม่คิดค่าปรับให้ผู้เช่าใหม่ · ย้ายห้อง (เฟส 2f): บิลสุดท้ายของห้องเดิมในสายเดียวกันนับเป็นบิลเดือนก่อนของห้องใหม่
    if (r.status === 'ออกแล้ว' && String(r.month) === prevMonth && billPayRoomOk_(r.room, room, billPartyInv_(r), tenant) && (tenant === undefined || billSameParty_(billPartyInv_(r), tenant))) src = r;
  });
  return src ? billInvLateFor_(src, billInvLateMode_(br, vals), billInvLateCfg_(vals), payRows, endIso) : null;
}

/** บิลอื่นของห้องที่ยังค้าง (เดือนก่อนหน้าเดือนนี้) — แสดงเป็นข้อความ ไม่รวมในยอดบิล */
function billInvPrevDue_(room, month, invRows, payRows, tenant) {
  var list = billPayOpenInvoices_(room, invRows, payRows, tenant).filter(function (o) { return String(o.inv.month) < month; })
    .map(function (o) { return { invId: o.inv.id, docNo: o.inv.docNo, month: o.inv.month, remaining: o.remaining }; });
  var sum = 0;
  list.forEach(function (x) { sum += x.remaining; });
  return { list: list, satang: sum, text: list.length ? 'มียอดค้างเดิม ' + billMoneyText_(sum) + ' บาท (' + list.map(function (x) { return x.docNo; }).join(', ') + ')' : '' };
}

/* ------------------------------------------------------------------ */
/*  ย้ายห้อง (เฟส 2f): เดือนที่ย้าย + รายการยกยอด                              */
/* ------------------------------------------------------------------ */

/** การเข้าพัก tn ย้ายห้องมา และเดือนเข้าพัก = เดือนบิล month → ค่าห้องเดือนนี้คิดที่ห้องเดิมแล้ว (ไม่มี INV ของเดือนนี้) */
function billInvTransferCover_(tn, month) {
  if (!tn || !String(tn.movedFromTenancyId || '')) return false;
  var mi = tenText_(tn.moveInDate || tn.contractStart);
  return tenIsDate_(mi) && mi.slice(0, 7) === month;
}

/**
 * รายการยกยอดที่รออยู่ของการเข้าพัก ที่ร่างบิลเดือน month ต้องดึงเข้า — เฉพาะ "เดือนแรกที่ยังไม่ออกบิล" นับจากเดือนถัดจากเดือนที่ย้ายเข้า
 * (เดือนแรกออกบิลไปแล้วก็ไปเดือนถัดไป) · ไม่มี/ไม่ใช่เดือนนั้น → []
 */
function billInvCarryFor_(tn, month, invRows, carryPending) {
  if (!tn || !carryPending || !carryPending[String(tn.id)] || !carryPending[String(tn.id)].length) return [];
  var mi = tenText_(tn.moveInDate || tn.contractStart);
  var first = tenIsDate_(mi) ? billMonthAdd_(mi.slice(0, 7), 1) : month;
  // ทุกเดือนตั้งแต่เดือนถัดจากเดือนที่ย้ายเข้า (ไม่ต้องรอให้เดือนก่อนหน้าออกบิลครบ) · ใบที่ออกแล้วใบแรกเก็บรายการไป ที่เหลือเห็นว่าใช้แล้ว
  if (month < first) return [];
  return carryPending[String(tn.id)];
}

/** รายการยกยอดที่รอทั้งหมด → { tenancyId: [แถว...] } (ไม่มีตาราง/ไม่มีรายการ = {}) */
function billInvCarryPendingMap_() {
  var out = {};
  if (hostSheets_().indexOf(SHEETS.BILL_CARRY_LINES) < 0) return out;
  var pend = transferCarryRows_();
  if (!pend.length) return out;
  var used = transferCarryUsedMap_('');
  pend.forEach(function (c) {
    if (c.status !== 'รอ' || used[String(c.id)]) return;
    (out[String(c.tenancyId)] = out[String(c.tenancyId)] || []).push(c);
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  ร่างของทั้งตึก                                                      */
/* ------------------------------------------------------------------ */

function billInvDraft_(month, role) {
  requireBillHost_();
  tenancyAutoEnd_();
  month = billMeterCheckMonth_(month);
  var usageMonth = billMonthAdd_(month, -1);
  var usageLabel = billInvMonthLabel_(usageMonth), billLabel = billInvMonthLabel_(month);
  var vals = billBuildingValues_();
  var warnings = [];
  var mode = vals.bill_round_total;
  if (BILL_ROUND_MODES.indexOf(mode) < 0) {
    warnings.push('การปัดเศษยอดบิลในตั้งค่าหอพักไม่ถูกต้อง ("' + mode + '") — ระบบไม่ปัดเศษให้ชั่วคราว');
    mode = 'ไม่ปัด';
  }
  var dates = billInvDates_(month, vals);
  if (dates.warning) warnings.push(dates.warning);

  var billRooms = {};
  readRows_(SHEETS.BILL_ROOMS).forEach(function (r) { billRooms[String(r.room)] = r; });
  var services = {}, allServices = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { allServices[String(s.id)] = s; if (s.active !== false) services[String(s.id)] = s; });
  var roomServices = readRows_(SHEETS.BILL_ROOM_SERVICES);
  var invRows = readRows_(SHEETS.BILL_INVOICES);
  var payRows = readRows_(SHEETS.BILL_PAYMENTS);
  // ใบแรกเข้า RI (เฟส 2c) ที่ออกแล้ว เก็บค่าเช่าเดือนเข้าพักไปแล้ว (ร่างยังไม่ถือ — แค่เตือน) → ห้องนั้นไม่ออก INV ของเดือนนั้น
  var riCover = {}, riDraftBy = {};
  if (hostSheets_().indexOf(SHEETS.MOVEIN_RECEIPTS) >= 0) {
    readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (m) {
      if (m.kind !== 'RI' || String(m.forMonth) !== month || !m.tenancyId) return;
      if (m.status === 'ออกแล้ว') riCover[String(m.tenancyId)] = m;           // ใบ RI ที่ออกแล้วเท่านั้นที่ถือว่าเก็บค่าเช่าเดือนนี้แล้ว
      else if (m.status === 'รอชำระ') riDraftBy[String(m.tenancyId)] = m;    // ร่างยังไม่ชำระ: ห้องยังออกบิลได้ — แค่เตือน
    });
  }
  var parties = billCurrentParties_();      // ห้อง → ผู้เช่าปัจจุบันตามการเข้าพัก (ว่าง = ใช้ชื่อใน Rooms แบบเดิม)
  var elecRound = billMeterRound_('ไฟ', usageMonth, role);
  var elecBy = {};
  elecRound.rooms.forEach(function (x) { elecBy[x.room] = x; });
  var waterRound = null, waterBy = {};

  var roomRows = readRows_(SHEETS.ROOMS).slice().sort(function (a, b) {
    var fa = billNum_(a.floor), fb = billNum_(b.floor);
    if (fa !== fb) return fa - fb;
    return String(a.room) < String(b.room) ? -1 : String(a.room) > String(b.room) ? 1 : 0;
  });
  var summary = { ready: 0, incomplete: 0, vacant: 0, issued: 0, totalSatang: 0, ended: { ready: 0, incomplete: 0, issued: 0, totalSatang: 0 } };      // ended = แถวของผู้เช่าเดิม (ออกจากห้องแล้ว) นับแยก ไม่รวมใน ready/ยอดรวมของห้องปัจจุบัน

  var tnRows = readRows_(SHEETS.TENANCIES), tenantsMap = tenantMap_();
  var carryPend = billInvCarryPendingMap_();
  // endedTn = การเข้าพักที่จบแล้วแต่ทับเดือนบิลนี้ (ผู้เช่าเก่าย้ายออกกลางเดือน) → แถวเพิ่มของห้องเดียวกัน (เฟส 2e)
  var buildRow = function (rr, party, endedTn) {
    var room = String(rr.room), sm = endedTn ? summary.ended : summary;
    var out = { room: room, key: billInvRowKey_(room, endedTn ? endedTn.id : ''), ended: !!endedTn, floor: rr.floor, tenant: party.name || '', tenancyId: party.tenancyId, occupied: !!endedTn || rr.status === BILL_OCCUPIED, status: '', reasons: [], lines: [], subtotal: 0, roundAdjust: 0, total: 0, invoice: null, extras: [], note: '', warnings: [], cancelled: [], late: null, credit: 0, creditApplied: 0, prevDue: [], prevDueText: '' };
    invRows.forEach(function (r) {
      if (String(r.month) === month && String(r.room) === room && r.status === 'ยกเลิก' && billInvTidMatch_(r, party.tenancyId)) out.cancelled.push({ id: r.id, docNo: r.docNo || '', cancelledAt: r.cancelledAt || '', cancelReason: r.cancelReason || '', replacedBy: r.replacedBy || '' });
    });
    var row = billInvActive_(invRows, month, room, party.tenancyId);
    if (row) out.invoice = billInvSummary_(row);
    var lateOv = null;
    var tenantNow = row && row.status === 'ออกแล้ว' ? billPartyInv_(row) : party;       // ยอดค้าง/ค่าปรับ/เครดิตคิดเฉพาะของผู้เช่าคนนี้ (การเข้าพักนี้)
    if (out.occupied || (row && row.status === 'ออกแล้ว')) {
      var pd = billInvPrevDue_(room, month, invRows, payRows, tenantNow);
      out.prevDue = pd.list; out.prevDueText = pd.text;
    }

    if (row && row.status === 'ออกแล้ว') {
      out.status = 'ออกแล้ว';
      out.tenant = row.tenant || out.tenant;
      out.tenancyId = String(row.tenancyId || '');
      out.lines = billInvParse_(row.lines, []);
      out.subtotal = billNum_(row.subtotal); out.roundAdjust = billNum_(row.roundAdjust); out.total = billNum_(row.total);
      out.extras = billInvSplitExtras_(billInvParse_(row.extras, [])).normal; out.note = row.note || '';
      sm.issued++; sm.totalSatang += out.total;
      return out;
    }
    if (row) { var sx = billInvSplitExtras_(billInvParse_(row.extras, [])); out.extras = sx.normal; lateOv = sx.late; out.note = row.note || ''; }
    else {
      // ยกเลิกแล้วออกใหม่: ยกรายการเพิ่ม/หมายเหตุจากบิลที่ยกเลิกล่าสุดมาเป็นตั้งต้น (ไม่ต้องกรอกซ้ำ)
      var seed = billInvLatestCancelled_(invRows, month, room, party.tenancyId);
      if (seed && out.occupied) {
        var sx2 = billInvSplitExtras_(billInvParse_(seed.extras, [])); out.extras = sx2.normal; lateOv = sx2.late; out.note = seed.note || '';
        if (out.extras.length || out.note) out.seededFrom = seed.docNo || '';
      }
    }
    if (!out.occupied) { out.status = BILL_INV_VACANT; summary.vacant++; return out; }
    var cover = out.tenancyId ? riCover[String(out.tenancyId)] : null;
    if (cover) {                                  // ไม่นับเป็น "ไม่สมบูรณ์" — ไม่ใช่ความผิดพลาดที่ต้องแก้
      out.status = BILL_INV_INCOMPLETE; out.reasons.push('เก็บในใบ RI แล้ว'); out.coveredByRi = String(cover.docNo || cover.id);
      summary.coveredRi = (summary.coveredRi || 0) + 1;
      return out;
    }
    var tnSelf = endedTn || (out.tenancyId ? tnRows.filter(function (t) { return String(t.id) === String(out.tenancyId); })[0] : null);
    if (billInvTransferCover_(tnSelf, month)) {   // ย้ายห้องมาในเดือนนี้: ค่าห้องเดือนนี้คิดที่ห้องเดิมแล้ว (แถวผู้เช่าเดิมของห้องเดิมออกได้เต็มเดือน)
      out.status = BILL_INV_INCOMPLETE; out.reasons.push('ย้ายห้องเดือนนี้ — ค่าห้องคิดที่ห้องเดิม'); out.coveredByTransfer = true;
      summary.coveredTransfer = (summary.coveredTransfer || 0) + 1;
      return out;
    }
    if (out.tenancyId && riDraftBy[String(out.tenancyId)]) out.warnings.push('ห้อง ' + room + ': มีร่าง RI ยังไม่ชำระ (เดือน ' + month + ') — ห้องนี้ยังออกบิลได้ ถ้าเก็บค่าเช่าเดือนนี้ในบิลนี้ ให้ยกเลิกร่าง RI');
    if (out.prevDue.length && out.extras.some(function (x) { return x && x.kind === 'carry'; })) {
      out.warnings.push('ห้อง ' + room + ': มีรายการ "ยอดค้างยกมา" ที่กรอกเอง แต่ระบบพบบิลเดิมที่ยังค้างอยู่ (' + out.prevDueText + ') — ระวังเก็บเงินซ้ำ');
    }

    var br = billRooms[room] || null;
    var lines = out.lines, reasons = out.reasons;
    if (!br) {
      reasons.push('ยังไม่ได้ตั้งค่าห้องนี้ในตั้งค่าหอพัก (ค่าเช่า วิธีคิดค่าน้ำ-ค่าไฟ)');
    } else {
      var rent = bahtToSatang_(br.rentRoom), furn = bahtToSatang_(br.rentFurniture);
      if (!(rent > 0)) reasons.push('ยังไม่ได้ตั้งค่าเช่าห้อง');
      else lines.push(billInvLine_('rent', 'rent', 'ค่าเช่าห้อง ' + room + ' เดือน ' + billLabel, '', rent));
      if (furn > 0) lines.push(billInvLine_('furniture', 'furniture', 'ค่าเฟอร์นิเจอร์ห้อง ' + room + ' เดือน ' + billLabel, '', furn));
      // ผู้เช่าที่ย้ายออกแล้ว: คิดค่าน้ำ-ไฟเฉพาะเมื่อเข้าพักก่อนต้นเดือนบิล (ครอบเดือนที่ใช้) ไม่งั้นมีแต่ค่าเช่า
      // ผู้เช่าปัจจุบันที่เข้าพักตั้งแต่ต้นเดือนบิลเป็นต้นไป ก็ไม่ได้อยู่ครอบเดือนที่ใช้เช่นกัน → ไม่มีบรรทัดน้ำ-ไฟ (ค่าเช่าเต็มเดือนยังคิด — เจ้าของตัดสินใจเอง)
      var utilTn = endedTn || (party.tenancyId ? tnRows.filter(function (t) { return String(t.id) === String(party.tenancyId); })[0] : null);
      var utilIn = utilTn ? tenText_(utilTn.moveInDate || utilTn.contractStart) : '';
      var utilOk = !utilTn ? true : (tenIsDate_(utilIn) ? utilIn < month + '-01' : !endedTn);
      if (utilOk) {
        billInvUtilLine_('elec', 'elec', usageLabel, br, elecBy[room], lines, reasons);
        if (br.waterMethod && billMethodUsesUnits_(br.waterMethod) && !waterRound) {
          waterRound = billMeterRound_('น้ำ', usageMonth, role);
          waterRound.rooms.forEach(function (x) { waterBy[x.room] = x; });
        }
        billInvUtilLine_('water', 'water', usageLabel, br, waterBy[room], lines, reasons);
      }
    }
    billInvServiceLines_(room, services, allServices, roomServices, lines, reasons);
    billInvCarryFor_(tnSelf, month, invRows, carryPend).forEach(function (c) {       // รายการยกยอดจากการย้ายห้อง (ก่อนรายการที่เจ้าของเพิ่มเอง)
      var cl = billInvLine_('carry-' + c.id, 'extra', String(c.label), 'ยกยอดจากการย้ายห้อง', Math.round(billNum_(c.amountSatang)));
      cl.carryId = String(c.id);
      lines.push(cl);
    });
    billInvExtraLines_(out.extras, lines);
    // ค่าปรับชำระล่าช้าจากบิลเดือนก่อน (คำนวณสด · เจ้าของลด/ยกเว้นได้ด้วย billInv.setLate)
    var late = billInvLate_(room, month, br, vals, invRows, payRows, dates.effIssueDate, tenantNow);
    if (late) {
      var applied = late.satang;
      if (lateOv && lateOv.srcInvId !== late.srcInvId) out.warnings.push('ห้อง ' + room + ': ค่าปรับที่เคยลด/ยกเว้นถูกล้างเพราะบิลต้นทางออกใหม่');
      if (lateOv && lateOv.srcInvId === late.srcInvId) applied = Math.min(late.satang, Math.max(0, Math.round(billNum_(lateOv.satang))));
      out.late = { srcInvId: late.srcInvId, srcDocNo: late.srcDocNo, days: late.days, mode: late.mode, computedSatang: late.satang, appliedSatang: applied, paidOn: late.paidOn, reduced: applied < late.satang };
      if (late.satang > 0 && applied > 0) {
        var ll = billInvLine_('late', 'late', 'ค่าปรับชำระล่าช้า บิล ' + late.srcDocNo + ' (' + late.days + ' วัน)',
          (late.mode) + (late.paidOn ? ' · จ่ายครบเมื่อ ' + late.paidOn : ' · ยังไม่จ่ายครบ คิดถึงวันทำบิล') + (applied < late.satang ? ' · ลดจาก ' + billMoneyText_(late.satang) + ' บาท' : ''), applied);
        lines.push(ll);
      }
      if (late.satang > 0 && payRows.some(function (r) { return r.status === 'รอตรวจ' && String(r.room) === room; })) {
        out.warnings.push('ห้อง ' + room + ' มีสลิปรอตรวจ — ยืนยัน/ปฏิเสธก่อนออกบิล เพื่อให้ค่าปรับและยอดค้างถูกต้อง');
      }
    }
    if (!lines.length && !reasons.length) reasons.push('ไม่มีรายการในบิล');

    var t = billInvTotals_(lines, mode);
    // เครดิตยกมา: หักหลังปัดเศษ · ไม่เกินยอดบิล · โหมดปัดเป็นบาทเต็ม → หักเป็นบาทเต็ม (เศษสตางค์ค้างเป็นเครดิตต่อ) · ใส่เมื่อบิลสมบูรณ์เท่านั้น
    out.credit = Math.max(0, billPayCredit_(room, invRows, payRows, '', tenantNow));
    if (billPayTenantChange_(room, tenantNow, invRows, payRows).changed) {
      out.tenantChanged = true;
      out.warnings.push('ห้อง ' + room + ': ' + BILL_TENANT_CHANGED_WARN);
    }
    if (!reasons.length && t.total > 0 && out.credit > 0) {
      var cr = Math.min(out.credit, t.total);
      if (mode !== 'ไม่ปัด' && cr < t.total) cr = Math.floor(cr / 100) * 100;
      if (cr > 0) {
        lines.push(billInvLine_(BILL_CREDIT_LINE_KEY, 'credit', 'เครดิตยกมา', 'หักจากเงินที่จ่ายเกินไว้', -cr));
        t.subtotal -= cr; t.total -= cr; out.creditApplied = cr;
      }
    }
    out.subtotal = t.subtotal; out.roundAdjust = t.roundAdjust; out.total = t.total;
    if (t.total === 0 && !reasons.length && !out.creditApplied) { out.warnings.push('ยอดรวมเป็น 0 บาท'); warnings.push('ห้อง ' + room + ': ยอดรวมเป็น 0 บาท'); }
    if (t.total < 0) {
      var negCarry = lines.filter(function (l) { return l.carryId && l.satang < 0; })[0];
      reasons.push(negCarry ? 'ยอดรวมติดลบ เพราะรายการยกยอดจากการย้ายห้อง "' + negCarry.label + '" — แก้ยอดรายการนี้ที่หน้าการย้ายห้อง (ย้ายห้อง → รายการยกยอด) หรือลบรายการ' : 'ยอดรวมติดลบ (ส่วนลดมากกว่ายอดบิล)');
    }
    if (reasons.length) { out.status = BILL_INV_INCOMPLETE; sm.incomplete++; }
    else { out.status = BILL_INV_READY; sm.ready++; sm.totalSatang += out.total; }
    return out;
  };
  var rooms = [];
  roomRows.forEach(function (rr) {
    var room = String(rr.room), party = billVacantParty_(rr, billPartyCurrent_(room, rr, parties));
    rooms.push(buildRow(rr, party, null));
    billInvEndedTenancies_(month, room, party.tenancyId, tnRows).sort(function (a, b) { return String(a.moveOutDate) < String(b.moveOutDate) ? -1 : String(a.moveOutDate) > String(b.moveOutDate) ? 1 : 0; })
      .forEach(function (t) { rooms.push(buildRow(rr, tenancyParty_(t, tenantsMap), t)); });
  });

  var waterCheck = null;
  try {
    waterCheck = billWaterCheck_(usageMonth);
    if (waterCheck.over) warnings.push('ค่าน้ำรวมที่จะเก็บ (' + billMoneyText_(waterCheck.expectedSatang) + ' บาท) เกินบิลการประปา (' + billMoneyText_(waterCheck.billSatang) + ' บาท)');
  } catch (e) { waterCheck = null; }

  return {
    month: month, usageMonth: usageMonth, canEdit: roleRank_(role) >= roleRank_(ROLE.EDITOR),
    issueDate: dates.issueDate, dueDate: dates.dueDate, dueGapDays: dates.gapDays, dueGapWarning: dates.warning,
    issueDateIfToday: dates.effIssueDate, dueGapIfToday: dates.effGapDays, lateWarning: dates.lateWarning,
    roundMode: mode, warnings: warnings, waterCheck: waterCheck, summary: summary, rooms: rooms
  };
}

/**
 * ห้องว่างที่ผู้เช่าล่าสุดจบการเข้าพักแล้ว (ย้ายออก/ย้ายห้อง): แถวหลักของห้องไม่ใช่ของผู้เช่าคนนั้นอีก — บิลเดือนสุดท้ายของเขาไปอยู่แถวผู้เช่าเดิม (ended)
 * (ถ้าไม่ตัด แถวหลักจะแย่งรหัสการเข้าพักนั้นไว้ แล้วแถวผู้เช่าเดิมไม่โผล่)
 */
function billVacantParty_(roomRow, party) {
  // เฉพาะการเข้าพักที่จบด้วยการย้ายห้อง (มีการเข้าพักถัดไปในสาย) — ย้ายออกแบบ 2e และบิลเดิมทำงานเหมือนเดิมทุกอย่าง
  if (party && party.ended && party.tenancyId && transferChainHasDescendant_(party.tenancyId) && roomRow && roomRow.status !== BILL_OCCUPIED) return { name: '', tenancyId: '' };
  return party;
}

/** แถวที่ยกเลิกล่าสุดของห้อง/เดือน (ไม่มี → null) */
function billInvLatestCancelled_(rows, month, room, tenancyId) {
  var prev = null;
  rows.forEach(function (r) {
    if (r.status === 'ยกเลิก' && String(r.month) === month && String(r.room) === String(room) && billInvTidMatch_(r, tenancyId) &&
        (!prev || String(r.cancelledAt) > String(prev.cancelledAt))) prev = r;
  });
  return prev;
}

/* ------------------------------------------------------------------ */
/*  บันทึกร่าง (รายการที่เจ้าของเพิ่ม + หมายเหตุ)                          */
/* ------------------------------------------------------------------ */

function billInvCleanExtras_(raw) {
  if (!Array.isArray(raw)) throw new Error('รายการเพิ่มเติม: ต้องเป็นรายการ');
  if (raw.length > BILL_INV_EXTRA_MAX) throw new Error('รายการเพิ่มเติม: ใส่ได้ไม่เกิน ' + BILL_INV_EXTRA_MAX + ' รายการ');
  return raw.map(function (x, i) {
    var at = 'รายการเพิ่มเติมที่ ' + (i + 1);
    if (!x || typeof x !== 'object') throw new Error(at + ': ข้อมูลไม่ถูกต้อง');
    var kind = String(x.kind === undefined || x.kind === null ? '' : x.kind).trim();
    if (BILL_INV_EXTRA_KINDS.indexOf(kind) < 0) throw new Error(at + ': ประเภทต้องเป็น ' + BILL_INV_EXTRA_KINDS.join(' / '));
    var label = billCleanText_(x.label, at + ' ชื่อรายการ', 100, true);
    var amt = billCleanNumber_(x.amount, at + ' จำนวนเงิน', 0, null);
    if (amt === null || !(amt > 0)) throw new Error(at + ' จำนวนเงิน: ต้องมากกว่า 0' + (kind === 'discount' ? ' (ส่วนลดใส่เป็นจำนวนบวก ระบบหักให้เอง)' : ''));
    if (amt > BILL_INV_EXTRA_MAX_BAHT) throw new Error(at + ' จำนวนเงิน: ต้องไม่เกิน ' + billMoneyText_(BILL_INV_EXTRA_MAX_BAHT * 100) + ' บาท');
    var satang = bahtToSatang_(amt);
    return { kind: kind, label: label, satang: kind === 'discount' ? -satang : satang };
  });
}

/** หมายเหตุหลายบรรทัด: เก็บการขึ้นบรรทัด ตัดช่องว่างหัวท้าย/ท้ายบรรทัด จำกัดความยาว */
function billInvCleanNote_(v) {
  var s = String(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/^\s+|\s+$/g, '');
  if (s.length > BILL_INV_NOTE_MAX) throw new Error('หมายเหตุ: ยาวเกินไป (ไม่เกิน ' + BILL_INV_NOTE_MAX + ' ตัวอักษร)');
  return s;
}

function billInvSaveDraft_(p) {
  requireBillHost_();
  p = p || {};
  var month = billMeterCheckMonth_(p.month);
  var room = String(p.room === undefined || p.room === null ? '' : p.room).trim();
  var roomRow = findRow_(SHEETS.ROOMS, room, 'room');
  if (!room || !roomRow) throw new Error('ห้อง: ไม่พบห้องนี้ในทะเบียนห้อง');
  var rt = billInvResolveParty_(month, room, roomRow, p.tenancyId);      // แถวผู้เช่าปัจจุบัน หรือผู้เช่าที่ย้ายออกแล้วซึ่งทับเดือนนี้ (ส่ง tenancyId มา)
  var partyNow = rt.party, rowKey = rt.key;
  if (!rt.ended && roomRow.status !== BILL_OCCUPIED) throw new Error('ห้อง ' + room + ' ไม่มีผู้เช่า — ไม่มีบิลให้แก้');
  var rows = readRows_(SHEETS.BILL_INVOICES);
  var found = billInvActive_(rows, month, room, partyNow.tenancyId);
  if (found && found.status === 'ออกแล้ว') throw new Error('บิลห้อง ' + room + ' เดือนนี้ออกแล้ว แก้ไม่ได้ — ต้องยกเลิกบิลก่อนจึงจะแก้ได้');

  // กันบันทึกชนกัน: หน้าจอส่งเวลาแก้ล่าสุดที่โหลดมา (ไม่มีแถว = ว่าง) · ไม่ตรง → ไม่เขียน ส่งข้อมูลปัจจุบันกลับ
  if (p.base !== undefined && p.base !== null && String(p.base) !== String(found ? found.updatedAt || '' : '')) {
    var cur = billInvDraft_(month, p.role);
    return { conflict: true, current: cur.rooms.filter(function (r) { return r.key === rowKey; })[0], draft: cur };
  }
  var hasExtras = p.extras !== undefined && p.extras !== null;
  var hasNote = p.note !== undefined && p.note !== null;
  var oldSplit = billInvSplitExtras_(found ? billInvParse_(found.extras, []) : []);
  var extras = hasExtras ? billInvCleanExtras_(p.extras) : oldSplit.normal;
  var lateEntry = oldSplit.late;                                   // การลด/ยกเว้นค่าปรับเดิมคงอยู่เมื่อแก้อย่างอื่น
  if (p.late !== undefined && p.late !== null) {
    var cur0 = billInvDraft_(month, p.role), d0 = cur0.rooms.filter(function (r) { return r.key === rowKey; })[0];
    if (!d0 || !d0.late || !(d0.late.computedSatang > 0)) throw new Error('ห้อง ' + room + ': ไม่มีค่าปรับให้ลด/ยกเว้นในบิลเดือนนี้');
    var want = Number(p.late);
    if (!isFinite(want) || Math.floor(want) !== want || want < 0) throw new Error('ค่าปรับที่เรียกเก็บ: ต้องเป็นจำนวนสตางค์เต็ม ตั้งแต่ 0 ขึ้นไป');
    if (want > d0.late.computedSatang) throw new Error('ค่าปรับที่เรียกเก็บ: เพิ่มเกินที่คำนวณได้ (' + billMoneyText_(d0.late.computedSatang) + ' บาท) ไม่ได้ — ลดหรือยกเว้นได้อย่างเดียว');
    lateEntry = want === d0.late.computedSatang ? null : { kind: 'late', srcInvId: d0.late.srcInvId, satang: want };
  }
  var note = hasNote ? billInvCleanNote_(p.note) : (found ? String(found.note || '') : '');
  if (!found && !extras.length && !lateEntry && !note && !billInvLatestCancelled_(rows, month, room, partyNow.tenancyId)) return billInvDraft_(month, p.role);     // ไม่มีอะไรให้เก็บ ไม่สร้างแถวเปล่า

  var nowIso = new Date().toISOString();
  var hist = found ? billInvParse_(found.history, []) : [];
  hist.push({ at: nowIso, by: String(p.by || ''), action: p.late !== undefined && p.late !== null ? 'ลด/ยกเว้นค่าปรับ' : 'แก้ร่าง', extras: extras.length });
  if (hist.length > 30) hist = hist.slice(hist.length - 30);
  var obj = {
    id: found ? found.id : uid_('BI'), month: month, room: room, tenant: partyNow.name || '', tenancyId: partyNow.tenancyId, status: 'ร่าง',
    docNo: '', issueDate: '', dueDate: '', lines: '', extras: JSON.stringify(lateEntry ? extras.concat([lateEntry]) : extras), note: note,
    subtotal: 0, roundAdjust: 0, total: 0, issuedBy: '', issuedAt: '', cancelReason: '', cancelledBy: '', cancelledAt: '', replacedBy: '',
    history: JSON.stringify(hist), updatedAt: nowIso
  };
  if (found) updateRow_(SHEETS.BILL_INVOICES, found._row, obj); else insertRow_(SHEETS.BILL_INVOICES, obj);
  logActivity_('แก้ร่างบิล', room, month + ' · เพิ่มเติม ' + extras.length + ' รายการ');
  return billInvDraft_(month, p.role);
}

/**
 * ผู้เช่าที่บิลแถวนี้เป็นของ: ไม่ส่ง tenancyId (หรือตรงผู้เช่าปัจจุบัน) = แถวปกติ · ส่งรหัสการเข้าพักที่จบแล้วและทับเดือนบิล = แถวผู้เช่าที่ย้ายออก (ข้ามเงื่อนไขห้องว่าง)
 * → { party, ended, key } · รหัสที่ไม่ใช่สองแบบนี้ → error
 */
function billInvResolveParty_(month, room, roomRow, tenancyId) {
  var cur = billVacantParty_(roomRow, billPartyCurrent_(room, roomRow, billCurrentParties_()));
  var tid = String(tenancyId === undefined || tenancyId === null ? '' : tenancyId).trim();
  if (!tid || tid === String(cur.tenancyId || '')) return { party: cur, ended: false, key: String(room) };
  var t = billInvEndedTenancies_(month, room, cur.tenancyId).filter(function (x) { return String(x.id) === tid; })[0];
  if (!t) throw new Error('ห้อง ' + room + ': การเข้าพักนี้ไม่ใช่ผู้เช่าปัจจุบัน และไม่ได้อยู่ในช่วงเดือน ' + month + ' — ออกบิลให้ไม่ได้');
  return { party: tenancyParty_(t, tenantMap_()), ended: true, key: billInvRowKey_(room, tid) };
}

/* ------------------------------------------------------------------ */
/*  เลขเอกสาร                                                           */
/* ------------------------------------------------------------------ */

var BILL_INV_NO_RE = /^INV(\d{4})(0[1-9]|1[0-2])(\d{6})$/;
var BILL_INV_SEQ_MAX = 999999;

/** เลขลำดับของ docNo ถ้าเป็นของเดือนบิล month ('YYYY-MM') · ไม่ใช่ → null */
function billInvSeqOf_(docNo, month) {
  var m = BILL_INV_NO_RE.exec(String(docNo || ''));
  if (!m || m[1] + '-' + m[2] !== month) return null;
  return Number(m[3]);
}

/**
 * ระดับเลขสูงสุดที่เคยออกของเดือนบิล — เก็บเป็นค่าของระบบ (Script Property) ไม่อยู่ในตารางที่กู้คืนจากไฟล์สำรองได้
 * จึงไม่ลดลงแม้กู้ไฟล์สำรองเก่า (เลขที่ให้ผู้เช่าไปแล้วต้องไม่ถูกใช้ซ้ำ) · ล้างข้อมูลตอนจับคู่ใหม่ก็ไม่ลบ (server.mjs wipeData)
 */
function billInvHwKey_(month) { return 'BILL_INV_HW_' + String(month).replace('-', ''); }
function billInvHwGet_(month) {
  // อ่านไม่ได้ต้อง error (ห้ามถือว่า 0 — ไม่งั้นเลขอาจซ้ำ) · ไม่มีค่า = 0
  return Math.max(0, Math.floor(Number(PropertiesService.getScriptProperties().getProperty(billInvHwKey_(month))) || 0));
}
function billInvHwSet_(month, seq) {
  if (seq > billInvHwGet_(month)) PropertiesService.getScriptProperties().setProperty(billInvHwKey_(month), String(seq));
}

/**
 * เลขถัดไปของเดือนบิล = มากสุดของ (ทุกแถวของเดือนนั้นที่มี docNo รวมที่ยกเลิก, ค่าตั้ง bill_inv_horga_last ถ้าเป็นเดือนเดียวกัน) + 1
 * ต้องเรียกและเขียนในคำสั่ง api() เดียวกัน (ทำทีละคำขอ จึงไม่ซ้ำ ไม่ขาด) · เต็ม 999999 → error
 */
function billInvNextNo_(month, rows) {
  var max = 0;
  (rows || readRows_(SHEETS.BILL_INVOICES)).forEach(function (r) {
    var n = billInvSeqOf_(r.docNo, month);
    if (n !== null && n > max) max = n;
  });
  var hMax = horgaMaxSeq_('invoices', month);   // เลขที่นำเข้าจาก Horga (เฟส 1f)
  if (hMax > max) max = hMax;
  var seed = billInvSeqOf_(billBuildingValues_().bill_inv_horga_last, month);
  if (seed !== null && seed > max) max = seed;
  var hw = billInvHwGet_(month);
  if (hw > max) max = hw;
  if (max + 1 > BILL_INV_SEQ_MAX) throw new Error('เลขที่ใบแจ้งหนี้ของเดือน ' + month + ' เต็มแล้ว (เกิน ' + BILL_INV_SEQ_MAX + ')');
  var p = month.split('-'), seq = String(max + 1);
  while (seq.length < 6) seq = '0' + seq;
  return 'INV' + p[0] + p[1] + seq;
}

/* ------------------------------------------------------------------ */
/*  ออกบิล                                                              */
/* ------------------------------------------------------------------ */

function billInvPushHist_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  hist.push(entry);
  return JSON.stringify(hist.length > 30 ? hist.slice(hist.length - 30) : hist);
}

/**
 * ออกบิลตามห้องที่เลือก (rooms) พร้อมยอดที่เห็นบนจอ (expect = { ห้อง: สตางค์ }) · คำนวณใหม่ที่เซิร์ฟเวอร์ทุกห้อง ไม่ตรง → conflict ไม่ออกเลข
 * เลขเอกสารออกเรียงตามลำดับห้อง · สำเร็จบางห้องได้ (คืนผลรายห้อง) · base = { ห้อง: เวลาแก้ล่าสุดของร่างที่หน้าจอเห็น }
 */
function billInvIssue_(p) {
  requireBillHost_();
  p = p || {};
  var month = billMeterCheckMonth_(p.month);
  var draft = billInvDraft_(month, p.role);
  var byRoom = {};
  draft.rooms.forEach(function (r) { byRoom[r.key] = r; });             // กุญแจแถว: ผู้เช่าปัจจุบัน = เลขห้อง · ผู้เช่าที่ย้ายออกแล้ว = ห้อง|tenancyId
  if (!Array.isArray(p.rooms) || !p.rooms.length) throw new Error('ห้อง: กรุณาเลือกอย่างน้อย 1 ห้อง');
  var want = {};
  p.rooms.forEach(function (r) { want[String(r)] = true; });
  Object.keys(want).forEach(function (r) { if (!byRoom[r]) throw new Error('ห้อง ' + r.split('|')[0] + ': ไม่พบห้อง/ผู้เช่านี้ในรายการบิลของเดือนนี้'); });
  var targets = draft.rooms.map(function (r) { return r.key; }).filter(function (r) { return want[r]; });
  var expect = p.expect && typeof p.expect === 'object' ? p.expect : {};
  var base = p.base && typeof p.base === 'object' ? p.base : {};
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var results = targets.map(function (rkey) {
    var d = byRoom[rkey], room = d.room;
    try {
      if (d.status === 'ออกแล้ว') return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ออกบิลไปแล้ว (เลขที่ ' + d.invoice.docNo + ')' };
      if (d.coveredByTransfer) return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ย้ายห้องเดือน ' + month + ' — ค่าห้องเดือนนี้คิดที่ห้องเดิมแล้ว ออกบิล INV ของห้องนี้ไม่ได้' };
      if (d.coveredByRi) return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': เก็บในใบ RI แล้ว (' + d.coveredByRi + ') เดือน ' + month + ' — ออกบิล INV ซ้ำไม่ได้ · ยกเลิกใบ RI ก่อนถ้าจะออกบิลแทน' };
      if (d.status !== BILL_INV_READY) return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ออกบิลไม่ได้ — ' + (d.reasons.join(' · ') || d.status), reasons: d.reasons };
      // ยืนยันยอดที่เจ้าของเห็นบนจอ: ยอดคำนวณใหม่ต้องตรงเป๊ะ ไม่งั้นไม่ออกเลข
      if (!billHasKey_(expect, rkey) || Math.round(Number(expect[rkey])) !== d.total) {
        return { room: room, key: rkey, ok: false, conflict: true, error: 'ห้อง ' + room + ': ยอดเปลี่ยนไปจากที่เห็น (มีการแก้เลขมิเตอร์/ค่าตั้ง) — โหลดใหม่แล้วตรวจอีกครั้ง' };
      }
      var rows = readRows_(SHEETS.BILL_INVOICES);
      var found = billInvActive_(rows, month, room, d.tenancyId || '');
      if (billHasKey_(base, rkey) && String(base[rkey] || '') !== String(found ? found.updatedAt || '' : '')) {
        return { room: room, key: rkey, ok: false, conflict: true, error: 'ห้อง ' + room + ': มีคนแก้ร่างบิลไปก่อนแล้ว — โหลดหน้าใหม่แล้วดูอีกครั้ง' };
      }
      var docNo = billInvNextNo_(month, rows);
      var obj = {
        id: found ? found.id : uid_('BI'), month: month, room: room, tenant: d.tenant, tenancyId: d.tenancyId || '', status: 'ออกแล้ว', docNo: docNo,
        issueDate: draft.issueDateIfToday, dueDate: draft.dueDate, lines: JSON.stringify(d.lines),
        extras: JSON.stringify(d.extras), note: d.note,
        subtotal: d.subtotal, roundAdjust: d.roundAdjust, total: d.total,
        issuedBy: by, issuedAt: nowIso, cancelReason: '', cancelledBy: '', cancelledAt: '', replacedBy: '',
        history: billInvPushHist_(found, { at: nowIso, by: by, action: 'ออกบิล', docNo: docNo }), updatedAt: nowIso
      };
      var saved = found ? updateRow_(SHEETS.BILL_INVOICES, found._row, obj) : insertRow_(SHEETS.BILL_INVOICES, obj);
      // ใบนี้ออกแล้วจริง — งานเสริมต่อไปนี้พลาดได้ ต้องไม่ทำให้รายงานว่าออกไม่สำเร็จ (ไม่งั้นกดซ้ำแล้วได้อีกเลข)
      try { billInvHwSet_(month, billInvSeqOf_(docNo, month)); } catch (e1) { console.error('billInv hw -> ' + e1); }
      // บิลใบก่อนที่ยกเลิกไป → ชี้มาที่ใบใหม่
      var prev = null;
      rows.forEach(function (r) {
        if (r.status === 'ยกเลิก' && String(r.month) === month && String(r.room) === room && billInvTidMatch_(r, d.tenancyId || '') && !r.replacedBy &&
            (!prev || String(r.cancelledAt) > String(prev.cancelledAt))) prev = r;
      });
      try { if (prev) updateRow_(SHEETS.BILL_INVOICES, prev._row, Object.assign({}, prev, { replacedBy: saved.id })); } catch (e2) { console.error('billInv replacedBy -> ' + e2); }
      try { logActivity_('ออกบิล', room, docNo + ' · ' + month); } catch (e3) { console.error('billInv log -> ' + e3); }
      return { room: room, key: rkey, ok: true, id: saved.id, docNo: docNo, total: d.total };
    } catch (err) {
      return { room: room, key: rkey, ok: false, error: 'ห้อง ' + room + ': ' + err.message };
    }
  });
  var after = null;
  try { after = billInvDraft_(month, p.role); } catch (e4) { console.error('billInv draft -> ' + e4); }
  return { results: results, draft: after };
}

/* ------------------------------------------------------------------ */
/*  ยกเลิกบิล (ผู้ดูแลเท่านั้น — กำหนดที่ ADMIN_ONLY_ACTIONS)                 */
/* ------------------------------------------------------------------ */

function billInvCancel_(p) {
  requireBillHost_();
  p = p || {};
  var row = findRow_(SHEETS.BILL_INVOICES, p.id);
  if (!row) throw new Error('ไม่พบบิลนี้');
  var reason = billCleanText_(p.reason, 'เหตุผลที่ยกเลิก', 200, true);
  if (reason.length < 3) throw new Error('เหตุผลที่ยกเลิก: ต้องยาวอย่างน้อย 3 ตัวอักษร');
  if (row.status === 'ยกเลิก') throw new Error('บิลนี้ยกเลิกไปแล้ว');
  if (row.status !== 'ออกแล้ว') throw new Error('ยกเลิกได้เฉพาะบิลที่ออกแล้ว (ร่างไม่ต้องยกเลิก)');
  var lockNo = billPayLockOf_(row.id);
  if (lockNo) throw new Error('ยกเลิกบิลไม่ได้: มีการรับเงินตัดบิลนี้แล้ว — ยกเลิกใบเสร็จ ' + lockNo + ' ก่อน');
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var obj = Object.assign({}, row, {
    status: 'ยกเลิก', cancelReason: reason, cancelledBy: by, cancelledAt: nowIso, updatedAt: nowIso,
    history: billInvPushHist_(row, { at: nowIso, by: by, action: 'ยกเลิก', docNo: row.docNo, reason: reason })
  });
  updateRow_(SHEETS.BILL_INVOICES, row._row, obj);       // เลขเอกสารคงอยู่ ไม่ลบแถว ไม่นำเลขกลับมาใช้
  try { docLinksRevokeRef_(row.id); } catch (eDl) { console.error('docLinks revoke -> ' + eDl); }      // ยกเลิกเอกสาร → ลิงก์ดูเอกสารทางสาธารณะเลิกใช้ทันที
  logActivity_('ยกเลิกบิล', row.room, row.docNo + ' · ' + reason);
  return billInvDraft_(String(row.month), p.role);
}

/* ------------------------------------------------------------------ */
/*  ป้าย "ส่งแล้ว" (ส่งบิลให้ผู้เช่าผ่าน LINE ฯลฯ — ระบบแค่จดว่าส่งแล้วเมื่อไร)      */
/* ------------------------------------------------------------------ */

/** p = { id, sent: true|false, by, role } — ผู้แก้ไขขึ้นไป · เฉพาะบิล "ออกแล้ว" · ส่งซ้ำ = อัปเดตเวลา */
function billInvMarkSent_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  var row = findRow_(SHEETS.BILL_INVOICES, p.id);
  if (!row) throw new Error('ไม่พบบิลนี้');
  if (p.sent !== true && p.sent !== false && p.sent !== 'true' && p.sent !== 'false') throw new Error('ต้องระบุว่าส่งแล้วหรือยกเลิกป้ายส่งแล้ว');
  var sent = p.sent === true || p.sent === 'true';
  if (row.status === 'ยกเลิก') throw new Error('บิลนี้ยกเลิกแล้ว ใส่ป้ายส่งแล้วไม่ได้');
  if (row.status !== 'ออกแล้ว') throw new Error('ใส่ป้ายส่งแล้วได้เฉพาะบิลที่ออกแล้ว (ร่างยังไม่ได้ออกเลขที่)');
  if (!sent && !row.sentAt) return billInvDraft_(String(row.month), p.role);     // ยังไม่มีป้ายอยู่แล้ว — ไม่ต้องเขียนอะไร
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  var again = sent && !!row.sentAt;
  var obj = Object.assign({}, row, {
    sentAt: sent ? nowIso : '', sentBy: sent ? by : '', updatedAt: nowIso,
    history: billInvPushHist_(row, { at: nowIso, by: by, action: sent ? (again ? 'ส่งบิลซ้ำ' : 'ส่งบิล') : 'ยกเลิกป้ายส่งแล้ว', docNo: row.docNo })
  });
  updateRow_(SHEETS.BILL_INVOICES, row._row, obj);
  logActivity_(sent ? 'ส่งบิล' : 'ยกเลิกป้ายส่งบิล', row.room, row.docNo);
  return billInvDraft_(String(row.month), p.role);
}
