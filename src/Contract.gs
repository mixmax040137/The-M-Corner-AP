/**
 * Contract.gs — แม่แบบสัญญาเช่า (ContractTemplates) + พิมพ์สัญญา (เฟส 2b: ฝั่งเซิร์ฟเวอร์)
 * ตารางอยู่บน Cloudflare อย่างเดียว (ไม่ซิงก์) · ไม่พึ่ง Apps Script รุ่นใหม่
 *
 * ความปลอดภัย (ขั้นเสี่ยง): ข้อความสัญญาเป็น HTML ที่ผู้ดูแลพิมพ์/วางเอง
 *   • กรองที่เซิร์ฟเวอร์ทุกครั้งที่บันทึก "และทุกครั้งที่เติมข้อมูลพิมพ์" (กันข้อมูลที่ถูกกู้จากไฟล์สำรองข้ามตัวกรอง)
 *   • ตัวกรองเขียนเอง แบบ whitelist: อ่านเป็นโทเคนแล้ว "สร้าง HTML ใหม่" จากแท็ก/แอตทริบิวต์ที่ยอมรับเท่านั้น — ไม่เคยคัดลอกข้อความดิบจากต้นฉบับไปใส่ผลลัพธ์
 *   • ข้อความธรรมดาถอดรหัส entity ครั้งเดียวแล้ว escape ใหม่ (& < >) → กรองซ้ำได้ผลเดิม (idempotent)
 *   • ค่าที่เติมในช่อง {…} ถูก escape ก่อนแทรกเสมอ
 */

var CONTRACT_HTML_MAX = 200 * 1024;          // ตัวอักษรของข้อความสัญญาหนึ่งชุด
var CONTRACT_ROW_BYTES = 1500000;            // ไบต์ UTF-8 รวมของข้อความ + ประวัติรุ่นก่อน (JSON ที่เก็บจริง) ในแถวเดียว (แถว SQLite ≤ 2 MB)
var CONTRACT_HISTORY_MAX = 10;
var CONTRACT_TPL_MAX = 50;
var CONTRACT_MAX_DEPTH = 40;
var CONTRACT_BLANK = '........................';

/** แท็กที่ยอมรับ (font แปลงเป็น span) · ที่เหลือตัดแท็กทิ้งเหลือข้อความ */
var CONTRACT_TAGS = { p: 1, br: 1, b: 1, strong: 1, i: 1, em: 1, u: 1, s: 1, h1: 1, h2: 1, h3: 1, h4: 1, ul: 1, ol: 1, li: 1,
  table: 1, thead: 1, tbody: 1, tr: 1, th: 1, td: 1, span: 1, div: 1, blockquote: 1, hr: 1, font: 1 };
var CONTRACT_VOID = { br: 1, hr: 1 };
/** ตัดทั้งแท็กและเนื้อหาข้างใน */
var CONTRACT_SKIP = { script: 1, style: 1, iframe: 1, object: 1, svg: 1, math: 1, a: 1, form: 1, textarea: 1, select: 1, button: 1,
  noscript: 1, template: 1, applet: 1, head: 1, title: 1, frameset: 1, frame: 1, xmp: 1, noembed: 1, noframes: 1, audio: 1, video: 1, canvas: 1, plaintext: 1 };
/** เนื้อหาเป็นข้อความดิบ — หาแท็กปิดตัวแรก (ไม่นับซ้อน) */
var CONTRACT_RAW = { script: 1, style: 1, textarea: 1, title: 1, xmp: 1, noscript: 1, noembed: 1, noframes: 1, plaintext: 1, iframe: 1 };

var CONTRACT_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', deg: '°',
  times: '×', middot: '·', ndash: '–', mdash: '—', hellip: '…', bull: '•', laquo: '«', raquo: '»' };
var CONTRACT_CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‎‏‪-‮⁦-⁩﻿]/g;
var CONTRACT_FONT_SIZES = ['10px', '13px', '16px', '18px', '24px', '32px', '48px'];

/** ตัวพิมพ์เล็กเฉพาะ A-Z (ไม่เปลี่ยนความยาวข้อความเหมือน toLowerCase ของยูนิโค้ด) */
function contractLower_(s) {
  return s.replace(/[A-Z]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 32); });
}

/** ถอดรหัส entity (ชื่อที่รู้จัก + เลขฐาน 10/16) · ไม่รู้จัก = คงเดิม · เลขนอกช่วง/ตัวควบคุม = ตัดทิ้ง */
function contractDecode_(s) {
  return String(s).replace(/&(#[xX][0-9a-fA-F]{1,6}|#[0-9]{1,7}|[A-Za-z][A-Za-z0-9]{1,8});?/g, function (all, body) {
    if (body.charAt(0) === '#') {
      var hex = body.charAt(1) === 'x' || body.charAt(1) === 'X';
      var cp = hex ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!(cp > 0) || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return '';
      return String.fromCodePoint(cp);
    }
    var k = contractLower_(body);
    return Object.prototype.hasOwnProperty.call(CONTRACT_ENTITIES, k) ? CONTRACT_ENTITIES[k] : all;
  });
}

/** ข้อความธรรมดา → escape (& < >) · nbsp เก็บเป็น &nbsp; */
function contractEsc_(s) {
  return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/ /g, '&nbsp;');
}

/** ข้อความระหว่างแท็ก (ดิบจากต้นฉบับ) → ถอดรหัสครั้งเดียว + ตัดตัวควบคุม + escape ใหม่ */
function contractText_(raw) {
  return contractEsc_(contractDecode_(raw).replace(CONTRACT_CTRL, ''));
}

/* ------------------------------------------------------------------ */
/*  ตัวอ่านแท็ก                                                          */
/* ------------------------------------------------------------------ */

/**
 * อ่านแอตทริบิวต์ต่อจากชื่อแท็ก (เริ่มที่ pos) → { attrs: [{ name, value }], end } · end = ตำแหน่งหลัง '>' · อ่านไม่จบ (ไม่มี '>'/เครื่องหมายคำพูดไม่ปิด) → null
 */
function contractParseAttrs_(s, pos) {
  var n = s.length, i = pos, attrs = [];
  for (;;) {
    while (i < n && /[\s\/]/.test(s.charAt(i))) i++;
    if (i >= n) return null;
    if (s.charAt(i) === '>') return { attrs: attrs, end: i + 1 };
    var ns = i;
    while (i < n && !/[\s=>\/]/.test(s.charAt(i))) i++;
    var name = contractLower_(s.slice(ns, i));
    if (i === ns) { i++; continue; }      // ตัวอักษรแปลก (เช่น "=") ที่ไม่ใช่ชื่อ ข้ามไป
    while (i < n && /\s/.test(s.charAt(i))) i++;
    var value = '';
    if (s.charAt(i) === '=') {
      i++;
      while (i < n && /\s/.test(s.charAt(i))) i++;
      var q = s.charAt(i);
      if (q === '"' || q === "'") {
        var close = s.indexOf(q, i + 1);
        if (close < 0) return null;
        value = s.slice(i + 1, close);
        i = close + 1;
      } else {
        var vs = i;
        while (i < n && !/[\s>]/.test(s.charAt(i))) i++;
        value = s.slice(vs, i);
      }
    }
    if (attrs.length < 40) attrs.push({ name: name, value: value });
  }
}

/** ค่า style ที่ผ่านตัวกรอง (ตัวพิมพ์เล็ก ไม่มีช่องว่างเกิน) · ไม่ผ่านทั้งหมด = '' */
var CONTRACT_LEN_RE = /^-?\d{1,3}(\.\d{1,2})?(px|pt|em|rem|%)?$/;
var CONTRACT_COLOR_RE = /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgb\(\d{1,3},\d{1,3},\d{1,3}\)|rgba\(\d{1,3},\d{1,3},\d{1,3},(0|1|0?\.\d{1,3}|1\.0)\)|[a-z]{3,20})$/;
function contractStyleValue_(prop, v) {
  switch (prop) {
    case 'font-weight': return /^(normal|bold|bolder|lighter|[1-9]00)$/.test(v) ? v : '';
    case 'font-style': return /^(normal|italic|oblique)$/.test(v) ? v : '';
    case 'text-decoration': return /^(none|(underline|line-through|overline)( (underline|line-through|overline)){0,2})$/.test(v) ? v : '';
    case 'text-align': return /^(left|right|center|justify|start|end)$/.test(v) ? v : '';
    case 'font-size':
      if (/^(xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)$/.test(v)) return v;
      return CONTRACT_LEN_RE.test(v) && v.charAt(0) !== '-' && v !== '0' ? v : '';
    case 'margin-left': return CONTRACT_LEN_RE.test(v) ? v : '';
    case 'padding-left': return CONTRACT_LEN_RE.test(v) && v.charAt(0) !== '-' ? v : '';
    case 'color':
    case 'background-color': return CONTRACT_COLOR_RE.test(v) ? v : '';
  }
  return '';
}

function contractStyle_(decoded) {
  var v = contractLower_(String(decoded));
  if (/\\|\/\*/.test(v)) return '';
  var seen = {}, out = [];
  v.split(';').forEach(function (decl) {
    var m = /^\s*([a-z-]+)\s*:\s*([^:]+?)\s*$/.exec(decl);
    if (!m) return;
    var val = m[2].replace(/\s+/g, ' ');
    if (/^(rgb|rgba)\(/.test(val)) val = val.replace(/\s+/g, '');
    val = contractStyleValue_(m[1], val);
    if (!val || seen[m[1]]) return;
    seen[m[1]] = true;
    out.push(m[1] + ':' + val + ';');
  });
  var css = out.join('');
  return /^[a-z0-9#%.,():; \-]*$/.test(css) ? css : '';
}

/** แอตทริบิวต์ที่ยอมรับของแท็กหนึ่ง → ข้อความ ` class="…" colspan=… style="…"` (ผลลัพธ์ประกอบจากค่าที่ตรวจแล้วเท่านั้น) */
function contractAttrs_(tag, attrs) {
  var style = '', cls = '', colspan = '', rowspan = '';
  attrs.forEach(function (a) {
    var val = contractDecode_(a.value).replace(CONTRACT_CTRL, '');
    if (a.name === 'style') {
      style += contractStyle_(val);
    } else if (a.name === 'class') {
      var keep = [];
      val.split(/\s+/).forEach(function (c) {
        c = contractLower_(c);
        if (/^ct-[a-z0-9_-]{1,40}$/.test(c) && keep.indexOf(c) < 0) keep.push(c);
      });
      if (keep.length) cls = keep.join(' ');
    } else if ((a.name === 'colspan' || a.name === 'rowspan') && (tag === 'td' || tag === 'th')) {
      var m = /^\s*([1-9]\d?)\s*$/.exec(val);
      if (m) { if (a.name === 'colspan') colspan = m[1]; else rowspan = m[1]; }
    } else if (tag === 'font' && a.name === 'color') {
      style = contractStyle_('color:' + val) + style;
    } else if (tag === 'font' && a.name === 'size') {
      var z = /^\s*([1-7])\s*$/.exec(val);
      if (z) style = 'font-size:' + CONTRACT_FONT_SIZES[Number(z[1]) - 1] + ';' + style;
    }
  });
  return (cls ? ' class="' + cls + '"' : '') + (colspan ? ' colspan="' + colspan + '"' : '') + (rowspan ? ' rowspan="' + rowspan + '"' : '') +
    (style ? ' style="' + style + '"' : '');
}

/** ข้ามเนื้อหาของแท็กที่ตัดทิ้ง (เริ่มที่ pos = หลังแท็กเปิด) → ตำแหน่งหลังแท็กปิด · ไม่พบแท็กปิด = ตัดถึงท้ายข้อความ */
function contractSkipContent_(low, name, pos) {
  var n = low.length;
  if (CONTRACT_RAW[name]) {
    var from = pos;
    for (;;) {
      var at = low.indexOf('</' + name, from);
      if (at < 0) return n;
      var ch = low.charAt(at + 2 + name.length);
      if (ch === '' || /[\s\/>]/.test(ch)) {
        var gt = low.indexOf('>', at);
        return gt < 0 ? n : gt + 1;
      }
      from = at + 2;
    }
  }
  var re = new RegExp('<(/?)' + name + '(?![a-z0-9])', 'g'), depth = 1, m;
  re.lastIndex = pos;
  while ((m = re.exec(low))) {
    if (m[1] === '/') depth--; else depth++;
    if (depth === 0) {
      var gt2 = low.indexOf('>', m.index);
      return gt2 < 0 ? n : gt2 + 1;
    }
  }
  return n;
}

/**
 * กรองข้อความสัญญา (HTML) → HTML ที่ปลอดภัย · เกิน 200 KB → error · null/ว่าง → ''
 * ผลลัพธ์: เฉพาะแท็กใน CONTRACT_TAGS + แอตทริบิวต์ style(กรองแล้ว)/class(ct-*)/colspan/rowspan · ข้อความ escape แล้ว · แท็กปิดครบ
 */
function contractSanitize_(input) {
  var s = input === null || input === undefined ? '' : String(input);
  if (s.length > CONTRACT_HTML_MAX) throw new Error('ข้อความสัญญายาวเกินไป (ไม่เกิน ' + Math.floor(CONTRACT_HTML_MAX / 1024) + ' KB) — ตัดข้อความแล้วลองใหม่');
  s = s.replace(CONTRACT_CTRL, '');
  var low = contractLower_(s), n = s.length, i = 0, out = [], stack = [];
  while (i < n) {
    var lt = s.indexOf('<', i);
    if (lt < 0) { out.push(contractText_(s.slice(i))); break; }
    if (lt > i) out.push(contractText_(s.slice(i, lt)));
    i = lt;
    var c1 = s.charAt(i + 1);
    if (c1 === '!') {                                   // ความเห็น/doctype/CDATA: ตัดทิ้งทั้งก้อน (ไม่เคยคัดลอกไปผลลัพธ์)
      if (s.substr(i, 4) === '<!--') {
        var e1 = s.indexOf('-->', i + 4), e2 = s.indexOf('--!>', i + 4);
        var e = e1 < 0 ? e2 : (e2 < 0 ? e1 : Math.min(e1, e2));
        i = e < 0 ? n : e + (s.substr(e, 3) === '-->' ? 3 : 4);
      } else {
        var g = s.indexOf('>', i);
        i = g < 0 ? n : g + 1;
      }
      continue;
    }
    if (c1 === '?') { var g2 = s.indexOf('>', i); i = g2 < 0 ? n : g2 + 1; continue; }
    var closing = c1 === '/';
    var p = i + (closing ? 2 : 1);
    var nm = /^[A-Za-z][A-Za-z0-9]*/.exec(s.slice(p, p + 40));
    if (!nm) { out.push('&lt;'); i++; continue; }       // "<" ที่ไม่ใช่แท็ก = ข้อความ (ไม่สแกนไปข้างหน้า)
    var tag = contractLower_(nm[0]);
    var parsed = contractParseAttrs_(s, p + nm[0].length);
    if (!parsed) { out.push(contractText_(s.slice(i))); break; }   // แท็กไม่จบ (ไม่มี '>'/เครื่องหมายคำพูดไม่ปิดถึงท้ายข้อความ) = ที่เหลือทั้งหมดเป็นข้อความ — เบราว์เซอร์ก็ทิ้งแท็กที่ค้างถึงท้ายไฟล์ · ทำให้ตัวกรองเป็นเวลาเชิงเส้น (ไม่สแกนซ้ำจากทุก '<')
    i = parsed.end;
    if (closing) {
      if (!CONTRACT_TAGS[tag] || CONTRACT_VOID[tag]) continue;
      var want = tag === 'font' ? 'span' : tag, at = stack.lastIndexOf(want);
      if (at < 0) continue;
      while (stack.length > at) out.push('</' + stack.pop() + '>');
      continue;
    }
    if (CONTRACT_SKIP[tag]) { i = contractSkipContent_(low, tag, i); continue; }
    if (!CONTRACT_TAGS[tag]) continue;                  // แท็กไม่รู้จัก: ตัดแท็ก เก็บข้อความข้างใน
    if (CONTRACT_VOID[tag]) { out.push('<' + tag + contractAttrs_(tag, parsed.attrs) + '>'); continue; }
    if (stack.length >= CONTRACT_MAX_DEPTH) continue;
    var emit = tag === 'font' ? 'span' : tag;
    out.push('<' + emit + contractAttrs_(tag, parsed.attrs) + '>');
    stack.push(emit);
  }
  while (stack.length) out.push('</' + stack.pop() + '>');
  var html = contractJoinFields_(out.join(''));
  if (html.length > CONTRACT_HTML_MAX) throw new Error('ข้อความสัญญายาวเกินไป (ไม่เกิน ' + Math.floor(CONTRACT_HTML_MAX / 1024) + ' KB) — ตัดข้อความแล้วลองใหม่');
  return html;
}

/**
 * ชื่อช่อง {…} ที่ถูกแท็กตกแต่งคั่นกลาง (เช่น {ชื่อ<b>ผู้เช่า</b>}) → ลอกแท็กในปีกกาออกให้เหลือ {ชื่อผู้เช่า}
 * ทำเฉพาะเมื่อแท็กในปีกกาเปิด-ปิดครบคู่ในตัวเอง (ไม่ทำให้โครงสร้างแท็กเสีย) · ทำงานบนผลลัพธ์ที่กรองแล้ว จึงกรองซ้ำได้ผลเดิม
 */
function contractJoinFields_(html) {
  return html.replace(/{([^{}]{1,300})}/g, function (all, inner) {
    if (inner.indexOf('<') < 0) return all;
    var depth = [], ok = true, re = /<(\/?)([a-z0-9]+)(?: [^>]*)?>/g, m;
    while ((m = re.exec(inner))) {
      if (CONTRACT_VOID[m[2]]) continue;
      if (m[1] === '/') { if (depth.pop() !== m[2]) { ok = false; break; } } else depth.push(m[2]);
    }
    if (!ok || depth.length) return all;
    var plain = inner.replace(/<[^>]*>/g, '');
    return plain.length <= 60 ? '{' + plain + '}' : all;
  });
}

/** ข้อความล้วน (ไม่รวมแท็ก) ว่างหรือไม่ */
function contractIsBlank_(html) {
  return !String(html || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, '');
}

/* ------------------------------------------------------------------ */
/*  ช่องข้อมูล {…}                                                      */
/* ------------------------------------------------------------------ */

/** รายการช่อง (ที่เดียวของระบบ): ลำดับ/ชื่อตรง Horga 25 ช่อง + "ช่องเพิ่มเติม" ต่อท้าย · sample = ข้อมูลตัวอย่างปลอมสำหรับปุ่มดูตัวอย่าง */
var CONTRACT_FIELDS = [
  ['ชื่อหอพัก', 'main', 'หอพักตัวอย่าง'], ['ที่อยู่หอพัก', 'main', '99 ถนนตัวอย่าง แขวงทดสอบ เขตสมมติ กรุงเทพฯ 10000'],
  ['วันที่ปัจจุบัน', 'main', '5 ธันวาคม 2569'], ['เดือน/ปีปัจจุบัน', 'main', 'ธันวาคม 2569'],
  ['ชื่อผู้เช่า', 'main', 'นายตัวอย่าง ทดสอบดี'], ['ที่อยู่ผู้เช่า', 'main', '12 หมู่ 3 ตำบลตัวอย่าง อำเภอสมมติ จังหวัดทดสอบ 10000'],
  ['หมายเลขบัตรประชาชนผู้เช่า', 'main', '1-2345-67890-12-3'], ['เบอร์โทรผู้เช่า', 'main', '080-000-0000'],
  ['หมายเลขห้องพัก', 'main', '101'], ['หมายเลขชั้นของห้องพัก', 'main', '1'], ['ระยะเวลาสัญญา', 'main', '12 เดือน'],
  ['วันที่เริ่มต้นสัญญา', 'main', '1 มกราคม 2570'], ['วันที่สิ้นสุดสัญญา', 'main', '31 ธันวาคม 2570'],
  ['เงินประกันห้อง', 'main', '4,300'], ['เงินประกันห้องภาษาไทย', 'main', 'สี่พันสามร้อยบาทถ้วน'],
  ['ค่าเช่าห้อง', 'main', '4,300'], ['ค่าเช่าห้องภาษาไทย', 'main', 'สี่พันสามร้อยบาทถ้วน'],
  ['ค่าเช่าเฟอร์นิเจอร์', 'main', '800'], ['ค่าเช่าเฟอร์นิเจอร์ภาษาไทย', 'main', 'แปดร้อยบาทถ้วน'],
  ['ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์', 'main', '3,500'], ['ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์ภาษาไทย', 'main', 'สามพันห้าร้อยบาทถ้วน'],
  ['วันที่สิ้นสุดการชำระเงิน', 'main', 'วันที่ 10 ของทุกเดือน'],
  ['เลขมิเตอร์ไฟฟ้าเข้าพัก', 'main', '1234'], ['เลขมิเตอร์น้ำเข้าพัก', 'main', '56'], ['ลายเซ็นผู้เช่า', 'main', '', 'html'],
  ['ชื่อผู้พักร่วม', 'extra', 'นางสาวตัวอย่าง ร่วมพัก'], ['ค่าไฟต่อหน่วย', 'extra', '8 บาทต่อหน่วย'], ['ค่าน้ำ', 'extra', 'เหมาจ่ายเดือนละ 150 บาท'],
  ['ค่าบริการรายเดือน', 'extra', 'ค่าอินเทอร์เน็ต 200 บาท', 'html'], ['ชื่อผู้ให้เช่า', 'extra', 'ผู้ให้เช่า ตัวอย่าง'], ['ลายเซ็นผู้ให้เช่า', 'extra', '', 'html']
];

function contractFieldKnown_(name) {
  for (var i = 0; i < CONTRACT_FIELDS.length; i++) if (CONTRACT_FIELDS[i][0] === name) return true;
  return false;
}

/** รายการช่องให้หน้าเว็บ (EDITOR ขึ้นไป) — ปุ่มแทรกช่องมาจากที่นี่ที่เดียว */
function contractFields_(role) {
  requireBillHost_();
  contractNeedEditor_(role);
  return { fields: CONTRACT_FIELDS.map(function (f) { return { name: f[0], token: '{' + f[0] + '}', group: f[1] }; }) };
}

function contractNeedEditor_(role) {
  if (roleRank_(role) < roleRank_(ROLE.EDITOR)) throw new Error('ต้องเป็นผู้แก้ไขขึ้นไปจึงใช้แม่แบบสัญญาได้');
}
function contractNeedAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่จัดการแม่แบบ/ข้อความสัญญาได้');
}

/** ชื่อช่อง {…} ในข้อความ (เฉพาะที่ไม่มีแท็กคั่นกลาง) */
function contractFieldNames_(html) {
  var out = [], m, re = /\{([^{}<>]{1,60})\}/g;
  while ((m = re.exec(String(html || '')))) {
    var k = m[1].replace(/^\s+|\s+$/g, '');
    if (out.indexOf(k) < 0) out.push(k);
  }
  return out;
}

function contractUnknownWarn_(html) {
  return contractFieldNames_(html).filter(function (k) { return !contractFieldKnown_(k); }).map(function (k) { return 'ไม่รู้จักช่อง {' + k + '} — จะแสดงตามที่พิมพ์'; });
}

/** เติมช่อง: vals[ชื่อ] = { t: ข้อความธรรมดา } | { h: HTML ที่ประกอบเอง } | ว่าง/ไม่มี = ขาด · ช่องไม่รู้จักคงเดิม */
function contractFill_(html, vals) {
  var missing = [], unknown = [];
  var out = String(html || '').replace(/\{([^{}<>]{1,60})\}/g, function (all, raw) {
    var key = raw.replace(/^\s+|\s+$/g, '');
    if (!contractFieldKnown_(key)) { if (unknown.indexOf(key) < 0) unknown.push(key); return all; }
    var v = Object.prototype.hasOwnProperty.call(vals, key) ? vals[key] : null;
    if (v && v.h !== undefined && v.h !== null && v.h !== '') return v.h;
    if (v && v.t !== undefined && v.t !== null && String(v.t).replace(/\s+/g, '') !== '') return contractEsc_(v.t);
    if (missing.indexOf(key) < 0) missing.push(key);
    return CONTRACT_BLANK;
  });
  return { html: out, missing: missing, unknown: unknown };
}

/* ------------------------------------------------------------------ */
/*  ค่าที่เติม                                                          */
/* ------------------------------------------------------------------ */

var CONTRACT_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

/** YYYY-MM-DD → "5 ธันวาคม 2569" (พ.ศ.) · ไม่ใช่วันที่ → '' */
function contractThaiDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  var mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return d + ' ' + CONTRACT_MONTHS[mo - 1] + ' ' + (Number(m[1]) + 543);
}
function contractThaiMonth_(iso) {
  var m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return '';
  return CONTRACT_MONTHS[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543);
}

/** สตางค์ → "4,300" (ไม่มีเศษ) หรือ "4,300.50" · ไม่ใช่ตัวเลข → '' */
function contractMoney_(sat) {
  if (sat === null || sat === undefined || sat === '') return '';
  var n = Math.round(Number(sat));
  if (!isFinite(n)) return '';
  var t = billMoneyText_(n);
  return n % 100 === 0 ? t.replace(/\.00$/, '') : t;
}

function contractPersonName_(tn) {
  if (!tn) return '';
  var prefix = String(tn.prefix || '').trim(), name = String(tn.name || '').trim();
  if (!name) return '';
  if (!prefix) return name;
  return /^[฀-๿]+$/.test(prefix) ? prefix + name : prefix + ' ' + name;
}

/** วิธีคิดค่าไฟ/น้ำของห้อง → ข้อความ · ไม่มีค่าตั้ง = '' (ขึ้นว่าขาด) */
function contractUtilText_(br, side) {
  if (!br) return '';
  var m = String(br[side + 'Method'] || '').trim();
  if (!m) return '';
  var cfg = billRoomCfg_(br, side), num = function (v) { return contractMoney_(bahtToSatang_(v)); };
  if (m === BILL_NO_METHOD) return side === 'elec' ? 'ไม่คิดค่าไฟ' : 'ไม่คิดค่าน้ำ';
  if (m === 'อ้างอิงตามใบแจ้งหนี้') return side === 'elec' ? 'ตามบิลการไฟฟ้า' : 'ตามบิลการประปา';
  if (m === BILL_FLAT_METHOD) return billHas_(cfg.flat) ? 'เหมาจ่ายเดือนละ ' + num(cfg.flat) + ' บาท' : '';
  if (m === BILL_HEAD_METHOD) return billHas_(cfg.perHead) ? 'เหมาจ่ายหัวละ ' + num(cfg.perHead) + ' บาทต่อเดือน' : '';
  if (m === BILL_TIER_METHOD) return 'คิดตามจริงแบบขั้นบันได';
  return billHas_(cfg.rate) ? num(cfg.rate) + ' บาทต่อหน่วย' : '';
}

/** รายการค่าบริการ/ส่วนลดของห้อง → HTML (บรรทัดละรายการ) · ไม่มี = '-' */
function contractServicesHtml_(room) {
  var disc = billDiscountKind_(), svc = {};
  readRows_(SHEETS.BILL_SERVICES).forEach(function (s) { if (s.active !== false) svc[String(s.id)] = s; });
  var lines = readRows_(SHEETS.BILL_ROOM_SERVICES).filter(function (rs) { return String(rs.room) === room && svc[String(rs.serviceId)]; })
    .sort(function (a, b) { return billNum_(svc[String(a.serviceId)].order) - billNum_(svc[String(b.serviceId)].order); })
    .map(function (rs) {
      var s = svc[String(rs.serviceId)], amt = Math.abs(bahtToSatang_(rs.amount));
      return contractEsc_(s.name) + ' ' + (s.kind === disc ? '-' : '') + contractMoney_(amt) + ' บาท';
    });
  return lines.length ? lines.join('<br>') : '-';
}

function contractSignatureImg_() {
  var id = String(billBuildingValues_().bill_signature || '').trim();
  if (!id) return '';
  var f = billBlobGet_(id);
  if (!f || !/^image\/(png|jpeg|webp)$/.test(String(f.mime)) || !/^[A-Za-z0-9+\/]+={0,2}$/.test(String(f.data || ''))) return '';
  return '<img class="ct-sigimg" alt="ลายเซ็น" src="data:' + f.mime + ';base64,' + f.data + '">';
}

function contractSignBlock_(role, name, img) {
  return (img || '') + '<span class="ct-sign">ลงชื่อ ' + CONTRACT_BLANK + ' ' + role + '<br>( ' + (name ? contractEsc_(name) : CONTRACT_BLANK) + ' )</span>';
}

/** ค่าของการเข้าพักหนึ่ง (admin = เห็นเต็ม · คนอื่น = ปิดบังตามกติกา 2a) */
function contractValues_(t, admin, forSigning) {
  var tenants = tenantMap_(), tn = tenants[String(t.tenantId)] || null, b = billBuildingValues_();
  var roomRow = findRow_(SHEETS.ROOMS, t.room, 'room'), br = findRow_(SHEETS.BILL_ROOMS, t.room, 'room');
  var coIds = billInvParse_(t.coTenantIds, []);
  if (!Array.isArray(coIds)) coIds = [];
  var coNames = coIds.map(function (id) { var c = tenants[String(id)]; return c ? (admin ? contractPersonName_(c) : horgaMaskName_(c.name)) : ''; }).filter(String);
  var mask = '••••••••';
  var tenantName = !tn ? '' : (admin ? contractPersonName_(tn) : horgaMaskName_(tn.name));
  // ค่าเช่า: ช่องว่างในตั้งค่าบิล = ไม่มีข้อมูล (ไม่ใช่ 0) · ไม่มีแถวตั้งค่าบิล → ใช้ค่าเช่าในทะเบียนห้องเหมือน billRoomView_ (ค่าเฟอร์นิเจอร์ 0)
  var rent = null, furn = null;
  if (br) { rent = billHas_(br.rentRoom) ? bahtToSatang_(br.rentRoom) : null; furn = billHas_(br.rentFurniture) ? bahtToSatang_(br.rentFurniture) : null; }
  else if (roomRow && billHas_(roomRow.rent)) { rent = bahtToSatang_(roomRow.rent); furn = 0; }
  var both = rent === null ? null : rent + (furn || 0);
  var landlord = String(b.bill_signer || '').trim() || String(b.bill_name || '').trim();
  var dueDay = Number(b.bill_due_day);
  var v = {};
  var T = function (k, text) { v[k] = { t: text }; };
  T('ชื่อหอพัก', b.bill_name); T('ที่อยู่หอพัก', b.bill_address);
  T('วันที่ปัจจุบัน', contractThaiDate_(todayIso_())); T('เดือน/ปีปัจจุบัน', contractThaiMonth_(todayIso_()));
  T('ชื่อผู้เช่า', tenantName);
  T('ที่อยู่ผู้เช่า', admin ? (tn ? tn.address : '') : mask);
  if (admin) T('หมายเลขบัตรประชาชนผู้เช่า', tn ? tn.idCard : ''); else v['หมายเลขบัตรประชาชนผู้เช่า'] = { h: CONTRACT_BLANK };   // ไม่ใช่ผู้ดูแล: ไม่ให้เลขบัตรแม้แต่บางส่วน (เหมือน 2a) — เว้นจุดไข่ปลา ไม่นับเป็นช่องขาด
  T('เบอร์โทรผู้เช่า', admin ? (tn ? tn.phone : '') : horgaMaskDigits_(tn ? tn.phone : ''));
  T('หมายเลขห้องพัก', t.room); T('หมายเลขชั้นของห้องพัก', roomRow && roomRow.floor !== null && roomRow.floor !== undefined ? String(roomRow.floor) : '');
  T('ระยะเวลาสัญญา', t.contractMonths ? t.contractMonths + ' เดือน' : '');
  T('วันที่เริ่มต้นสัญญา', contractThaiDate_(t.contractStart)); T('วันที่สิ้นสุดสัญญา', contractThaiDate_(t.contractEnd));
  var dep = t.depositSatang === '' || t.depositSatang === null || t.depositSatang === undefined ? null : Number(t.depositSatang);
  T('เงินประกันห้อง', dep === null ? '' : contractMoney_(dep)); T('เงินประกันห้องภาษาไทย', dep === null ? '' : billBahtText_(dep));
  T('ค่าเช่าห้อง', both === null ? '' : contractMoney_(both)); T('ค่าเช่าห้องภาษาไทย', both === null ? '' : billBahtText_(both));
  T('ค่าเช่าเฟอร์นิเจอร์', furn === null ? '' : contractMoney_(furn)); T('ค่าเช่าเฟอร์นิเจอร์ภาษาไทย', furn === null ? '' : billBahtText_(furn));
  T('ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์', rent === null ? '' : contractMoney_(rent)); T('ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์ภาษาไทย', rent === null ? '' : billBahtText_(rent));
  T('วันที่สิ้นสุดการชำระเงิน', dueDay >= 1 && dueDay <= 31 ? 'วันที่ ' + dueDay + ' ของทุกเดือน' : '');
  T('เลขมิเตอร์ไฟฟ้าเข้าพัก', t.meterElecIn); T('เลขมิเตอร์น้ำเข้าพัก', t.meterWaterIn);
  v['ลายเซ็นผู้เช่า'] = { h: signTenantBlock_(t.id, tenantName, forSigning) };   // เซ็นออนไลน์แล้ว = รูปลายเซ็น + วันที่ (Sign.gs)
  T('ชื่อผู้พักร่วม', coNames.length ? coNames.join(', ') : '-');
  T('ค่าไฟต่อหน่วย', contractUtilText_(br, 'elec')); T('ค่าน้ำ', contractUtilText_(br, 'water'));
  v['ค่าบริการรายเดือน'] = { h: contractServicesHtml_(String(t.room)) };
  T('ชื่อผู้ให้เช่า', landlord);
  v['ลายเซ็นผู้ให้เช่า'] = { h: contractSignBlock_('ผู้ให้เช่า', landlord, contractSignatureImg_()) };
  return v;
}

/** ค่าตัวอย่างปลอมสำหรับปุ่ม "ดูตัวอย่าง" (ไม่แตะข้อมูลจริง) */
function contractSampleValues_() {
  var v = {};
  CONTRACT_FIELDS.forEach(function (f) { v[f[0]] = f[3] === 'html' ? { h: contractEsc_(f[2]) } : { t: f[2] }; });
  v['ลายเซ็นผู้เช่า'] = { h: contractSignBlock_('ผู้เช่า', 'นายตัวอย่าง ทดสอบดี') };
  v['ลายเซ็นผู้ให้เช่า'] = { h: contractSignBlock_('ผู้ให้เช่า', 'ผู้ให้เช่า ตัวอย่าง') };
  return v;
}

/* ------------------------------------------------------------------ */
/*  แม่แบบ (ContractTemplates)                                           */
/* ------------------------------------------------------------------ */

/** แม่แบบเริ่มต้น (ข้อความกลาง ๆ ไม่ใช่ข้อความทางกฎหมาย — เจ้าของวางข้อความจริงทับ) */
function contractStarterHtml_() {
  return '<h2 style="text-align:center;">สัญญาเช่าห้องพัก</h2>' +
    '<p style="text-align:right;">วันที่ {วันที่ปัจจุบัน}</p>' +
    '<p>สัญญานี้ทำขึ้นระหว่าง {ชื่อหอพัก} ที่อยู่ {ที่อยู่หอพัก} ซึ่งต่อไปนี้เรียกว่า "ผู้ให้เช่า" กับ {ชื่อผู้เช่า} บัตรประชาชนเลขที่ {หมายเลขบัตรประชาชนผู้เช่า} ที่อยู่ {ที่อยู่ผู้เช่า} โทร {เบอร์โทรผู้เช่า} ซึ่งต่อไปนี้เรียกว่า "ผู้เช่า"</p>' +
    '<p>ข้อ 1. ผู้ให้เช่าตกลงให้เช่าห้องพักเลขที่ {หมายเลขห้องพัก} ชั้น {หมายเลขชั้นของห้องพัก} มีกำหนด {ระยะเวลาสัญญา} ตั้งแต่ {วันที่เริ่มต้นสัญญา} ถึง {วันที่สิ้นสุดสัญญา}</p>' +
    '<p>ข้อ 2. ค่าเช่าเดือนละ {ค่าเช่าห้อง} บาท ({ค่าเช่าห้องภาษาไทย}) ชำระภายใน {วันที่สิ้นสุดการชำระเงิน} · เงินประกัน {เงินประกันห้อง} บาท ({เงินประกันห้องภาษาไทย})</p>' +
    '<p>ข้อ 3. ค่าไฟฟ้า {ค่าไฟต่อหน่วย} · ค่าน้ำ {ค่าน้ำ}</p>' +
    '<p>(ข้อความข้อตกลงอื่น ๆ — วางข้อความสัญญาจริงของหอพักทับตรงนี้ แล้วตรวจให้เป็นไปตามประกาศ สคบ. 2568)</p>' +
    '<table><tbody><tr><td style="text-align:center;">{ลายเซ็นผู้ให้เช่า}</td><td style="text-align:center;">{ลายเซ็นผู้เช่า}</td></tr></tbody></table>';
}

var CONTRACT_STARTER_NAME = 'Template ที่ 1';

function contractTplRows_() { return readRows_(SHEETS.CONTRACT_TEMPLATES); }

function contractTplDefaultOf_(rows) {
  var live = rows.filter(function (r) { return r.archived !== true; });
  return live.filter(function (r) { return r.isDefault === true; })[0] || live[0] || null;
}

function contractTplHistory_(row) {
  var h = billInvParse_(row ? row.history : '', []);
  return Array.isArray(h) ? h : [];
}

function contractTplUseCount_(id) {
  return readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.templateId || '') === String(id); }).length;
}

function contractTplView_(r, withHtml, uses) {
  var hist = contractTplHistory_(r);
  var o = {
    id: r.id, name: r.name, isDefault: r.isDefault === true, archived: r.archived === true, size: String(r.html || '').length,
    createdAt: r.createdAt || '', updatedAt: r.updatedAt || '', updatedBy: r.updatedBy || '', inUse: uses === undefined ? contractTplUseCount_(r.id) : uses,
    history: hist.map(function (h, i) { return { index: i, at: h.at || '', by: h.by || '', size: String(h.html || '').length }; })
  };
  if (withHtml) o.html = contractSanitize_(r.html || '');   // กรองซ้ำตอนส่งให้หน้าแก้ (ข้อมูลที่กู้จากไฟล์สำรองอาจไม่เคยผ่านตัวกรอง)
  return o;
}

/** รายการแม่แบบ (ไม่มีข้อความ) · ยังไม่มีเลย → แสดงแม่แบบเริ่มต้นที่ยังไม่บันทึก (virtual) — ไม่เขียนข้อมูลตอนอ่าน */
function contractTplList_(role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var rows = contractTplRows_(), uses = {};
  readRows_(SHEETS.TENANCIES).forEach(function (t) { if (t.templateId) uses[String(t.templateId)] = (uses[String(t.templateId)] || 0) + 1; });
  var def = contractTplDefaultOf_(rows);
  var list = rows.map(function (r) { return contractTplView_(r, false, uses[String(r.id)] || 0); });
  var virtual = !rows.length;
  if (virtual) list = [{ id: '', name: CONTRACT_STARTER_NAME, isDefault: true, archived: false, size: contractStarterHtml_().length, createdAt: '', updatedAt: '', updatedBy: '', inUse: 0, history: [], virtual: true }];
  return { templates: list, defaultId: def ? def.id : '', virtual: virtual };
}

function contractTplGet_(p, role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var id = p && p.id ? String(p.id) : '';
  if (!id) {
    if (contractTplRows_().length) throw new Error('ไม่พบแม่แบบนี้');
    return { template: { id: '', name: CONTRACT_STARTER_NAME, isDefault: true, archived: false, html: contractStarterHtml_(), history: [], virtual: true, inUse: 0, size: 0 } };
  }
  var row = findRow_(SHEETS.CONTRACT_TEMPLATES, id);
  if (!row) throw new Error('ไม่พบแม่แบบนี้');
  var out = { template: contractTplView_(row, true) };
  if (p.historyIndex !== undefined && p.historyIndex !== null && p.historyIndex !== '') {
    var h = contractTplHistory_(row)[Number(p.historyIndex)];
    if (!h) throw new Error('ไม่พบรุ่นก่อนหน้านี้');
    out.historyHtml = contractSanitize_(h.html);
    out.historyAt = h.at || '';
  }
  out.unknownFields = contractUnknownWarn_(row.html);
  return out;
}

/** ตัดประวัติรุ่นก่อนให้แถวไม่เกินงบ (เก่าสุดออกก่อน) · ใหม่สุดอยู่ท้าย */
/** ความยาวไบต์ UTF-8 ของข้อความ (ภาษาไทย 3 ไบต์/ตัว) */
function contractBytes_(s) {
  s = String(s === null || s === undefined ? '' : s);
  var n = 0;
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xFC00) === 0xDC00) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

/** ตัดประวัติรุ่นก่อนให้แถวไม่เกินงบไบต์ (เก่าสุดออกก่อน · ใหม่สุดอยู่ท้าย) · ข้อความปัจจุบันอย่างเดียวเกินงบ = ปฏิเสธชัดเจน */
function contractHistoryTrim_(hist, html) {
  hist = hist.slice(Math.max(0, hist.length - CONTRACT_HISTORY_MAX));
  var base = contractBytes_(html);
  if (base > CONTRACT_ROW_BYTES) throw new Error('ข้อความสัญญาใหญ่เกินไปสำหรับเก็บ (เกิน ' + Math.floor(CONTRACT_ROW_BYTES / 1024) + ' KB) — ตัดข้อความแล้วลองใหม่');
  while (hist.length && base + contractBytes_(JSON.stringify(hist)) > CONTRACT_ROW_BYTES) hist.shift();
  return hist;
}

/** ดูตัวอย่างข้อความที่ยังไม่บันทึก (หรือแม่แบบที่มี) ด้วยข้อมูลตัวอย่างปลอม */
function contractTplPreview_(p, role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var html;
  if (p && p.html !== undefined && p.html !== null) html = contractSanitize_(p.html);
  else if (p && p.id) { var row = findRow_(SHEETS.CONTRACT_TEMPLATES, p.id); if (!row) throw new Error('ไม่พบแม่แบบนี้'); html = contractSanitize_(row.html); }
  else html = contractStarterHtml_();
  var r = contractFill_(html, contractSampleValues_());
  return { html: r.html, unknown: r.unknown, warnings: contractUnknownWarn_(html) };
}

/** ผู้ดูแลเท่านั้น · p = { id?, name, html, isDefault?, archived? } · มี id = แก้ (เก็บข้อความรุ่นก่อน 10 รุ่น) · ไม่มี id = สร้างใหม่ */
function contractTplSave_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  p = p || {};
  var name = billCleanText_(p.name, 'ชื่อแม่แบบ', 80, true);
  var html = contractSanitize_(p.html);
  var nowIso = new Date().toISOString(), rows = contractTplRows_(), row = null, saved;
  if (p.id) { row = findRow_(SHEETS.CONTRACT_TEMPLATES, p.id); if (!row) throw new Error('ไม่พบแม่แบบนี้'); }
  var clearOthers = function (keepId) {
    rows.forEach(function (r) {
      if (String(r.id) !== String(keepId) && r.isDefault === true) updateRow_(SHEETS.CONTRACT_TEMPLATES, r._row, Object.assign({}, r, { isDefault: false }));
    });
  };
  if (!row) {
    if (rows.length >= CONTRACT_TPL_MAX) throw new Error('แม่แบบมีได้ไม่เกิน ' + CONTRACT_TPL_MAX + ' ชุด — ลบหรือซ่อนชุดที่ไม่ใช้ก่อน');
    var first = !rows.filter(function (r) { return r.archived !== true; }).length;
    var makeDef = first || p.isDefault === true;
    saved = insertRow_(SHEETS.CONTRACT_TEMPLATES, { id: uid_('CT'), name: name, html: html, isDefault: makeDef, archived: false,
      createdAt: nowIso, createdBy: by, updatedAt: nowIso, updatedBy: by, history: '[]' });
    if (makeDef) clearOthers(saved.id);
    logActivity_('สร้างแม่แบบสัญญา', saved.id, name);
  } else {
    var hist = contractTplHistory_(row);
    if (String(row.html || '') !== html) hist.push({ at: nowIso, by: by, html: String(row.html || '') });
    hist = contractHistoryTrim_(hist, html);
    var archived = p.archived === undefined || p.archived === null ? row.archived === true : p.archived === true;
    var isDef = row.isDefault === true;
    if (archived && isDef) throw new Error('ซ่อนแม่แบบค่าเริ่มต้นไม่ได้ — ตั้งแม่แบบอื่นเป็นค่าเริ่มต้นก่อน');
    if (p.isDefault === true) { if (archived) throw new Error('แม่แบบที่ซ่อนอยู่ตั้งเป็นค่าเริ่มต้นไม่ได้'); isDef = true; }
    saved = updateRow_(SHEETS.CONTRACT_TEMPLATES, row._row, Object.assign({}, row, { name: name, html: html, archived: archived, isDefault: isDef,
      updatedAt: nowIso, updatedBy: by, history: JSON.stringify(hist) }));
    if (isDef) clearOthers(saved.id);
    logActivity_('แก้แม่แบบสัญญา', saved.id, name);
  }
  return { template: contractTplView_(saved, true), warnings: contractUnknownWarn_(html) };
}

/** ลบได้เฉพาะแม่แบบที่ไม่มีการเข้าพักอ้างถึง · ที่ถูกใช้อยู่ = ซ่อนแทน · ค่าเริ่มต้น (ขณะมีแม่แบบอื่น) ลบ/ซ่อนไม่ได้ */
function contractTplRemove_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var row = findRow_(SHEETS.CONTRACT_TEMPLATES, p && p.id);
  if (!row) throw new Error('ไม่พบแม่แบบนี้');
  var all = contractTplRows_(), wasLive = row.archived !== true;
  var others = all.filter(function (r) { return String(r.id) !== String(row.id) && r.archived !== true; });
  var LAST = 'ต้องมีแม่แบบที่ไม่ซ่อนอย่างน้อย 1 ชุด — เพิ่มแม่แบบใหม่หรือเลิกซ่อนชุดอื่นก่อน';
  if (wasLive && !others.length && all.length > 1) throw new Error(LAST);   // เหลือแต่ชุดที่ซ่อน = ไม่มีแม่แบบให้ใช้
  if (row.isDefault === true && others.length) throw new Error('นี่คือแม่แบบค่าเริ่มต้น — ตั้งแม่แบบอื่นเป็นค่าเริ่มต้นก่อนจึงจะลบ/ซ่อนได้');
  if (contractTplUseCount_(row.id) > 0) {
    if (wasLive && !others.length) throw new Error(LAST);   // ชุดสุดท้ายที่มองเห็นและยังมีห้องใช้อยู่ ซ่อนไม่ได้
    updateRow_(SHEETS.CONTRACT_TEMPLATES, row._row, Object.assign({}, row, { archived: true, isDefault: false, updatedAt: new Date().toISOString(), updatedBy: by }));
    logActivity_('ซ่อนแม่แบบสัญญา', row.id, row.name);
    return { removed: false, archived: true, id: row.id };
  }
  deleteRow_(SHEETS.CONTRACT_TEMPLATES, row._row, row);
  logActivity_('ลบแม่แบบสัญญา', row.id, row.name);
  return { removed: true, archived: false, id: row.id };
}

function contractTplSetDefault_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var row = findRow_(SHEETS.CONTRACT_TEMPLATES, p && p.id);
  if (!row) throw new Error('ไม่พบแม่แบบนี้');
  if (row.archived === true) throw new Error('แม่แบบที่ซ่อนอยู่ตั้งเป็นค่าเริ่มต้นไม่ได้');
  contractTplRows_().forEach(function (r) {
    var want = String(r.id) === String(row.id);
    if ((r.isDefault === true) !== want) updateRow_(SHEETS.CONTRACT_TEMPLATES, r._row, Object.assign({}, r, { isDefault: want, updatedAt: want ? new Date().toISOString() : r.updatedAt, updatedBy: want ? by : r.updatedBy }));
  });
  logActivity_('ตั้งแม่แบบสัญญาค่าเริ่มต้น', row.id, row.name);
  return { defaultId: row.id };
}

/* ------------------------------------------------------------------ */
/*  สัญญาของการเข้าพัก                                                    */
/* ------------------------------------------------------------------ */

/** ข้อความที่ใช้กับการเข้าพักนี้: ข้อความเฉพาะห้อง > แม่แบบที่เลือก > แม่แบบค่าเริ่มต้น > แม่แบบเริ่มต้น (ยังไม่บันทึก) */
function contractPick_(t) {
  var own = String(t.contractHtml || '');
  if (!contractIsBlank_(own)) return { html: own, templateId: String(t.templateId || ''), name: 'ข้อความเฉพาะห้องนี้', overridden: true };
  var rows = contractTplRows_(), row = null;
  if (t.templateId) row = rows.filter(function (r) { return String(r.id) === String(t.templateId); })[0] || null;
  if (!row) row = contractTplDefaultOf_(rows);
  if (!row) return { html: contractStarterHtml_(), templateId: '', name: CONTRACT_STARTER_NAME, overridden: false };
  return { html: String(row.html || ''), templateId: row.id, name: row.name, overridden: false };
}

/** สัญญาที่เติมข้อมูลแล้วของการเข้าพัก (EDITOR ขึ้นไป · ไม่ใช่ผู้ดูแล = ค่าปิดบัง) */
function contractRender_(p, role) {
  requireBillHost_();
  contractNeedEditor_(role);
  var t = findRow_(SHEETS.TENANCIES, p && p.tenancyId);
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  var admin = role === ROLE.ADMIN, pick = contractPick_(t);
  var src = contractSanitize_(pick.html), res = contractFill_(src, contractValues_(t, admin));
  return { tenancyId: t.id, room: t.room, source: src, html: res.html, missing: res.missing, unknown: res.unknown, masked: !admin,
    maskedFields: admin ? [] : ['ชื่อผู้เช่า', 'ที่อยู่ผู้เช่า', 'หมายเลขบัตรประชาชนผู้เช่า', 'เบอร์โทรผู้เช่า', 'ชื่อผู้พักร่วม'],
    templateId: pick.templateId, templateName: pick.name, overridden: pick.overridden };
}

function contractTenancyOf_(id) {
  var t = findRow_(SHEETS.TENANCIES, id);
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  return t;
}

function contractTenancyOut_(row, role, warnings) {
  return { tenancy: tenancyView_(row, tenantMap_(), role, todayIso_(), tenancyWarnDays_()), warnings: warnings || [] };
}

/** บันทึกข้อความสัญญาเฉพาะห้อง (ผู้ดูแล) · ข้อความว่างไม่ได้ — ใช้ "กลับไปใช้แม่แบบ" */
function contractSaveRoomText_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var t = contractTenancyOf_(p && p.tenancyId);
  var html = contractSanitize_(p && p.html);
  if (contractIsBlank_(html)) throw new Error('ข้อความสัญญาว่างเปล่า — ถ้าต้องการใช้แม่แบบ ให้กด "กลับไปใช้แม่แบบ"');
  var nowIso = new Date().toISOString();
  var merged = Object.assign({}, t, { contractHtml: html, contractHtmlAt: nowIso, contractHtmlBy: by, updatedAt: nowIso, updatedBy: by,
    history: tenPush_(t, { at: nowIso, by: by, action: 'แก้ข้อความสัญญาเฉพาะห้อง' }) });
  var saved = updateRow_(SHEETS.TENANCIES, t._row, merged);
  logActivity_('แก้ข้อความสัญญาเฉพาะห้อง', saved.room, saved.id);
  return contractTenancyOut_(saved, role, contractUnknownWarn_(html));
}

function contractResetRoomText_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var t = contractTenancyOf_(p && p.tenancyId);
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, t._row, Object.assign({}, t, { contractHtml: '', contractHtmlAt: '', contractHtmlBy: '', updatedAt: nowIso, updatedBy: by,
    history: tenPush_(t, { at: nowIso, by: by, action: 'กลับไปใช้แม่แบบสัญญา' }) }));
  logActivity_('กลับไปใช้แม่แบบสัญญา', saved.room, saved.id);
  return contractTenancyOut_(saved, role);
}

/** เลือกแม่แบบของการเข้าพัก (ผู้ดูแล) · templateId ว่าง = ใช้ค่าเริ่มต้น · แม่แบบที่ซ่อนอยู่เลือกใหม่ไม่ได้ */
function contractSetTemplate_(p, role, by) {
  requireBillHost_();
  contractNeedAdmin_(role);
  var t = contractTenancyOf_(p && p.tenancyId);
  var tid = p && p.templateId ? String(p.templateId) : '';
  if (tid) {
    var row = findRow_(SHEETS.CONTRACT_TEMPLATES, tid);
    if (!row) throw new Error('ไม่พบแม่แบบที่เลือก');
    if (row.archived === true && String(t.templateId || '') !== tid) throw new Error('แม่แบบนี้ถูกซ่อนไว้ — เลือกแม่แบบอื่น');
  }
  var nowIso = new Date().toISOString();
  var saved = updateRow_(SHEETS.TENANCIES, t._row, Object.assign({}, t, { templateId: tid, updatedAt: nowIso, updatedBy: by,
    history: tenPush_(t, { at: nowIso, by: by, action: 'เลือกแม่แบบสัญญา', templateId: tid }) }));
  logActivity_('เลือกแม่แบบสัญญา', saved.room, saved.id);
  return contractTenancyOut_(saved, role);
}
