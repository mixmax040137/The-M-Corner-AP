/**
 * BillMeterCalc.gs — สูตรกลางของการจดมิเตอร์ (ฟังก์ชันล้วน ไม่อ่าน/เขียนข้อมูล)
 * คิดหน่วยที่ใช้ของรอบเดือน · คำเตือนตอนจดเลข · เดือนบวก/ลบ
 * ตัวเลขเกณฑ์เตือนรับจากค่าตั้งของเจ้าของ (Settings) ผ่าน ctx ไม่ฝังในโค้ด
 */

/** 'YYYY-MM' บวก n เดือน (n ติดลบได้ · ข้ามปีได้) */
function billMonthAdd_(month, n) {
  var p = String(month).split('-');
  var idx = Number(p[0]) * 12 + (Number(p[1]) - 1) + Number(n);
  var y = Math.floor(idx / 12), m = idx - y * 12 + 1;
  return y + '-' + (m < 10 ? '0' : '') + m;
}

/** จำนวนเดือนจาก from ถึง to (to − from) */
function billMonthDiff_(from, to) {
  var a = String(from).split('-'), b = String(to).split('-');
  return (Number(b[0]) * 12 + Number(b[1])) - (Number(a[0]) * 12 + Number(a[1]));
}

/** 'YYYY-MM' → 'พ.ย. 2569' (ปี พ.ศ.) */
function billMonthThai_(month) {
  var p = String(month).split('-');
  return TH_MONTH_NAMES[Number(p[1]) - 1] + ' ' + (Number(p[0]) + 543);
}

/** วิธีคิดค่าน้ำ-ไฟที่ต้องใช้หน่วยจากมิเตอร์ (ไม่เก็บ/เหมารายเดือน/เหมารายหัว = ไม่ใช้) */
function billMethodUsesUnits_(method) {
  return method !== BILL_NO_METHOD && method !== BILL_FLAT_METHOD && method !== BILL_HEAD_METHOD;
}

function billMeterHasValue_(v) { return v !== '' && v !== null && v !== undefined; }

/**
 * กุญแจเรียงจุดอ่าน: เดือน | กลุ่ม | วันที่อ่าน | ลำดับในวัน
 * ย้ายออก (เฟส 2e) อยู่กลุ่มเดียวกับ ตั้งต้น (กลุ่ม 0 = จุดเริ่มนับ) แล้วเรียงตามวันที่อ่าน — วันเดียวกัน ย้ายออกมาก่อน ตั้งต้น (ผู้เช่าเก่าออก แล้วผู้เช่าใหม่เข้า)
 */
function billMeterSortKey_(p) {
  var ti = BILL_METER_TYPES.indexOf(p.type);
  var out = p.type === 'ย้ายออก';
  var grp = out ? 0 : ti;
  var at = String(p.readAt || '').slice(0, 10);
  return String(p.month) + '|' + grp + '|' + (grp === 0 ? (at || String(p.month) + '-99') : '') + '|' + (out ? 0 : 1);     // ไม่มีวันที่อ่าน = ท้ายสุดของเดือน (ไม่ใช่ต้นเดือน)
}

/**
 * หน่วยที่ใช้ของรอบ month จากจุดอ่านเลขของห้องเดียว ชนิดเดียว (ลำดับในอาร์เรย์ไม่สำคัญ)
 * คืน {cur, prev, prevFrom, units, months, negative, text}
 */
function billMeterUnits_(points, month) {
  var res = { cur: null, prev: null, prevFrom: null, units: null, months: 0, negative: false, text: '' };
  var curType = BILL_METER_TYPES.indexOf('ประจำเดือน');
  var list = [];
  (points || []).forEach(function (p) {
    var ti = BILL_METER_TYPES.indexOf(p.type);
    if (ti < 0 || !billMeterHasValue_(p.value)) return;     // จุดที่ยังไม่มีเลข ไม่นับ
    list.push({ p: p, ord: p.type === 'ย้ายออก' ? 0 : ti, key: billMeterSortKey_(p) });     // ย้ายออก = จุดเริ่มนับเหมือน ตั้งต้น
  });
  list.sort(function (a, b) { return a.key < b.key ? -1 : a.key > b.key ? 1 : 0; });
  var curKey = String(month) + '|' + curType;
  var cur = null, priorIdx = -1, i;
  for (i = 0; i < list.length; i++) if (String(list[i].p.month) === String(month) && list[i].ord === curType) cur = list[i];
  if (cur) res.cur = billNum_(cur.p.value);
  for (i = 0; i < list.length; i++) {
    if (list[i].key >= curKey) break;
    if (list[i].ord === 0 || list[i].ord === curType) priorIdx = i;   // ตั้งต้น หรือ ประจำเดือน
  }
  if (priorIdx < 0) { if (cur) res.text = 'ใส่เลขตั้งต้นก่อน'; return res; }
  var prior = list[priorIdx];
  res.prev = billNum_(prior.p.value);
  res.prevFrom = prior.ord === 0 ? 'ตั้งต้น' : String(prior.p.month);
  res.months = billMonthDiff_(prior.p.month, month) + (prior.ord === 0 ? 1 : 0);
  if (!cur) return res;   // ยังไม่มีเลขรอบนี้ — บอกได้แค่เลขก่อน
  // ไล่จุดตั้งแต่จุดก่อน → (ถอด/ใหม่ ที่คั่นอยู่) → cur
  var chain = [prior];
  for (i = priorIdx + 1; i < list.length && list[i].key < curKey; i++) chain.push(list[i]);
  chain.push(cur);
  var total = 0;
  for (i = 1; i < chain.length; i++) {
    var a = chain[i - 1], b = chain[i];
    if (a.p.type === 'ถอดมิเตอร์เก่า' && b.p.type === 'มิเตอร์ใหม่') continue;   // ช่วงเปลี่ยนเครื่อง ไม่นับ
    var av = billNum_(a.p.value), bv = billNum_(b.p.value), roll = billNum_(b.p.rolloverAt);
    var d = roll > 0 ? roll - av + bv : bv - av;
    if (d < 0) res.negative = true;
    total += d;
  }
  res.units = total;
  res.text = res.negative ? 'เลขน้อยกว่าเลขก่อน'
    : res.prev + ' → ' + res.cur + ' = ' + total + ' หน่วย' + (res.months > 1 ? ' (รวม ' + res.months + ' เดือน)' : '');
  return res;
}

/**
 * คำเตือนของห้องหนึ่งในรอบนี้ · info = ผลของ billMeterUnits_
 * ctx = {occupied, history[] (หน่วยรอบก่อน ๆ ล่าสุดก่อน), spikePct, spikeMin, vacantMax, startDiff}
 * คืน [{code, text}] · code: negative spike zero vacant gap start-diff
 */
function billMeterRoomWarnings_(info, ctx) {
  var out = [];
  if (!info) return out;
  if (info.negative) { out.push({ code: 'negative', text: 'เลขน้อยกว่าเลขก่อน — เลือกมิเตอร์วน/เปลี่ยนมิเตอร์/แก้เลข' }); return out; }
  var units = info.units;
  if (units === null || units === undefined) {
    if (ctx.startDiff !== null && ctx.startDiff !== undefined && ctx.startDiff !== 0) {
      out.push({ code: 'start-diff', text: 'เลขตั้งต้นต่างจากเลขเดือนก่อน ' + Math.abs(ctx.startDiff) + ' หน่วย' });
    }
    return out;
  }
  var months = info.months || 1;
  if (months <= 1) {
    var vals = [];
    (ctx.history || []).forEach(function (h) {
      if (vals.length < 3 && h !== null && h !== undefined && h !== '') vals.push(billNum_(h));
    });
    if (vals.length) {
      var avg = vals.reduce(function (s, v) { return s + v; }, 0) / vals.length;
      if (units > avg * (1 + billNum_(ctx.spikePct) / 100) && units - avg >= billNum_(ctx.spikeMin)) {
        out.push({ code: 'spike', text: 'สูงกว่าปกติ (เฉลี่ย ' + Math.round(avg) + ' หน่วย)' });
      }
    }
  }
  if (ctx.occupied && units === 0) out.push({ code: 'zero', text: 'ห้องมีผู้เช่าแต่ใช้ 0 หน่วย' });
  if (!ctx.occupied && units > billNum_(ctx.vacantMax)) out.push({ code: 'vacant', text: 'ห้องว่างแต่ใช้ ' + units + ' หน่วย' });
  if (months > 1) out.push({ code: 'gap', text: 'เลขก่อนห่างกัน ' + months + ' เดือน — หน่วยนี้รวมหลายเดือน' });
  if (ctx.startDiff !== null && ctx.startDiff !== undefined && ctx.startDiff !== 0) {
    out.push({ code: 'start-diff', text: 'เลขตั้งต้นต่างจากเลขเดือนก่อน ' + Math.abs(ctx.startDiff) + ' หน่วย' });
  }
  return out;
}
