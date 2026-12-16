/**
 * Line.gs — LINE OA อัตโนมัติ (เฟส 3a: ตั้งค่า · webhook · ส่งทดสอบ · โควตา · คิวข้อความ)
 *
 * ทำงานบน Cloudflare อย่างเดียว · โค้ดชุดนี้ "ไม่เรียกเครือข่ายเอง" (UrlFetchApp ใช้ไม่ได้บน Cloudflare)
 *   - ทุกการเรียก LINE API อยู่ใน cloudflare/server.mjs (lineApi) — ที่นี่แค่ตัดสินใจ/จดข้อมูล แล้วคืนคำสั่งให้ server.mjs ทำ
 *   - ข้อความที่จะ push เขียนเป็นแถวในตาราง LineMessages (สถานะ queued) ก่อน · server.mjs ส่งหลังบันทึกสำเร็จ
 *     แล้วจดผลกลับ (sent / queued ลองใหม่ / failed) · id ของแถว = X-Line-Retry-Key (ส่งซ้ำด้วยรหัสเดิมไม่ซ้ำที่ปลายทาง)
 *
 * ความลับ (script property · ไม่ซิงก์ ไม่ลงไฟล์สำรอง ไม่ส่งกลับหน้าเว็บ ไม่ลงประวัติการแก้ไข):
 *   LINE_CHANNEL_SECRET · LINE_ACCESS_TOKEN
 * ข้อมูลอื่นของ LINE (script property เช่นกัน):
 *   LINE_ADMIN_USERS [{userId,displayName,addedAt}] · LINE_PUBLIC_ORIGIN · LINE_BOT {displayName,basicId} · LINE_QUOTA
 *   LINE_ADMIN_CODE {hash,exp,bad} · LINE_SEEN {webhookEventId:ms} · LINE_RL {userId:{n,since}} · LINE_CODE_SALT · DOC_IP_SALT
 * ค่าตั้งที่ไม่ลับ = Settings คีย์ bill_line_* (แก้ในหน้าตั้งค่า ซิงก์ตามปกติ)
 */

var LINE_PROP = {
  SECRET: 'LINE_CHANNEL_SECRET', TOKEN: 'LINE_ACCESS_TOKEN', ADMINS: 'LINE_ADMIN_USERS', ORIGIN: 'LINE_PUBLIC_ORIGIN',
  BOT: 'LINE_BOT', QUOTA: 'LINE_QUOTA', ADMIN_CODE: 'LINE_ADMIN_CODE', SEEN: 'LINE_SEEN', RATE: 'LINE_RL',
  CODE_SALT: 'LINE_CODE_SALT', IP_SALT: 'DOC_IP_SALT', KW: 'LINE_KW'
};
var LINE_QUOTA_TTL_MS = 10 * 60 * 1000;       // โควตาที่ถามจาก LINE จำไว้ไม่เกิน 10 นาที
var LINE_ADMIN_CODE_MS = 10 * 60 * 1000;      // รหัสผูกผู้ดูแลอายุ 10 นาที ใช้ได้ครั้งเดียว
var LINE_ADMIN_CODE_BAD_MAX = 5;              // เดารหัสผิดครบกี่ครั้ง รหัสนั้นถูกเผา
var LINE_BAD_GLOBAL_PER_HOUR = 30;            // รหัสผิดรวมทุกคนเกินนี้ต่อชั่วโมง = เมินการใส่รหัสทั้งหมดจนครบชั่วโมง (กันเดาสุ่มหลาย LINE)
var LINE_RATE_ALL = '*';                      // คีย์นับรวมทุกคนใน LINE_RL (userId ของ LINE ขึ้นต้นด้วย U จึงไม่ชน)
var LINE_BIND_CODE_LEN = 8;                   // รหัสผูกของผู้เช่า 8 หลัก
var LINE_BAD_PER_HOUR = 5;                    // ผู้ใช้หนึ่งคนใส่รหัสผิดได้กี่ครั้งต่อชั่วโมง (เกินแล้วเงียบ)
var LINE_SEEN_MAX = 500;                      // จำ webhookEventId ล่าสุดไว้กี่รายการ
var LINE_SEEN_MS = 7 * 24 * 3600 * 1000;      // ... และนานแค่ไหน
var LINE_TEXT_MAX = 5000;                     // เพดานข้อความของ LINE
var LINE_RETRY_MAX_MS = 30 * 60 * 1000;      // ช่วงรอระหว่างการลองใหม่ ไม่เกิน 30 นาที (ลองซ้ำรวมราว 6 ชั่วโมงก่อนตัดว่าล้มเหลว)
var LINE_MAX_ATTEMPTS = 17;                   // ส่งไม่สำเร็จ (ชั่วคราว) ลองได้กี่ครั้งก่อนตัดว่าล้มเหลว
var LINE_RETRY_BASE_MS = 60 * 1000;           // รอก่อนลองใหม่: 1 นาที · 2 นาที ...
var LINE_QUEUE_BATCH = 50;                    // ส่งต่อรอบกี่ข้อความ
var LINE_TEST_TEXT = 'ทดสอบการเชื่อมต่อ LINE จากระบบ {หอพัก} — ถ้าเห็นข้อความนี้ แสดงว่าระบบส่งข้อความถึงคุณได้ตามปกติครับ';
var LINE_TEMPLATE_KEYS = ['bill', 'receipt', 'remind_before', 'remind_after', 'slip_ack', 'linked', 'welcome', 'latest_bill', 'no_bill', 'admin_bound', 'code_wrong', 'slip_unlinked', 'slip_fail'];

/* ------------------------------------------------------------------ */
/*  ตัวช่วย                                                             */
/* ------------------------------------------------------------------ */

function lineProp_(k) {
  var v = props_().getProperty(k);
  return v === null || v === undefined ? '' : String(v);
}

function lineJsonProp_(k, fallback) {
  try {
    var v = JSON.parse(lineProp_(k));
    return v === null || v === undefined ? fallback : v;
  } catch (e) { return fallback; }
}

function lineSetJson_(k, v) { props_().setProperty(k, JSON.stringify(v)); }

function lineNowMs_() { return new Date().getTime(); }

/** ค่าสุ่มประจำระบบ (สร้างครั้งแรกที่ใช้) */
function lineSalt_(key) {
  var s = lineProp_(key);
  if (!s) { s = randomString_('abcdefghijklmnopqrstuvwxyz0123456789', 32); props_().setProperty(key, s); }
  return s;
}

function lineCodeHash_(code) { return sha256_('lineadm|' + lineSalt_(LINE_PROP.CODE_SALT) + '|' + String(code)); }

/** รหัสอ้างอิงผู้ดูแล (ไม่ใช่ userId) ที่ส่งให้หน้าเว็บใช้ตอนกดลบ */
function lineAdminKey_(userId) { return sha256_('lineadmkey|' + String(userId)).replace(/[^A-Za-z0-9]/g, '').slice(0, 12); }

function lineAdminList_() {
  var list = lineJsonProp_(LINE_PROP.ADMINS, []);
  return Array.isArray(list) ? list.filter(function (a) { return a && a.userId; }) : [];
}

function lineCleanName_(v) {
  return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
}

/** ตัวเลขจำนวนเต็มจากค่าตั้ง (ผิดรูป = ค่าสำรอง) */
function lineIntSetting_(key, fallback) {
  var n = toNumber_(billBuildingValues_()[key]);
  return n === null || n === undefined || isNaN(n) ? fallback : Math.floor(n);
}

/* ------------------------------------------------------------------ */
/*  ข้อความแม่แบบ                                                       */
/* ------------------------------------------------------------------ */

function lineDefaultTemplate_(key) {
  var k = 'bill_line_tpl_' + key;
  var d = DEFAULT_SETTINGS.filter(function (x) { return x.key === k; })[0];
  return d ? String(d.value) : '';
}

function lineTemplateText_(key) {
  var v = String(billBuildingValues_()['bill_line_tpl_' + key] || '');
  return v.trim() ? v : lineDefaultTemplate_(key);
}

/** แทนตัวแทน {…} ทีเดียวทั้งข้อความ — ตัวที่ไม่รู้จักคงไว้ · ค่าที่ใส่เป็นข้อความล้วน ไม่ถูกขยายซ้ำ · ยาวสุด 5000 ตัวอักษร */
function lineRender_(tpl, vars) {
  vars = vars || {};
  var out = String(tpl === null || tpl === undefined ? '' : tpl).replace(/\{([^{}\n]{1,40})\}/g, function (m, k) {
    if (!Object.prototype.hasOwnProperty.call(vars, k)) return m;
    var v = vars[k];
    return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
  });
  return out.length > LINE_TEXT_MAX ? out.slice(0, LINE_TEXT_MAX) : out;
}

function lineBaseVars_() {
  var b = billBuildingValues_();
  return { 'หอพัก': String(b.bill_name || getSetting_('building_name', '') || '') };
}

/** ข้อความจากแม่แบบ (key = bill|receipt|...) พร้อมตัวแทนที่ */
function lineMessage_(key, vars) {
  return lineRender_(lineTemplateText_(key), Object.assign(lineBaseVars_(), vars || {}));
}

/** ตรวจ/ทำความสะอาดแม่แบบก่อนบันทึก (เก็บการขึ้นบรรทัดใหม่ไว้) */
function lineCleanTemplate_(raw, label) {
  var s = String(raw === null || raw === undefined ? '' : raw).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (!s) throw new Error(label + ': ห้ามเว้นว่าง (ถ้าอยากใช้ข้อความเดิมให้กด "ใช้ข้อความมาตรฐาน")');
  if (s.length > LINE_TEXT_MAX) throw new Error(label + ': ยาวเกินไป (ไม่เกิน ' + LINE_TEXT_MAX + ' ตัวอักษร)');
  return s;
}

/** ค่าตั้งแบบ 0/1, จำนวนเต็มช่วงที่กำหนด (ใช้จาก billCleanBuildingValue_) */
function lineCleanSetting_(key, v, label) {
  var n;
  switch (key) {
    case 'bill_line_auto_receipt': case 'bill_line_remind_before_on': case 'bill_line_remind_after_on':
      if (v !== '0' && v !== '1') throw new Error(label + ': ต้องเป็น 1 (เปิด) หรือ 0 (ปิด)');
      return v;
    case 'bill_line_remind_before_days': case 'bill_line_remind_after_days': return lineCleanInt_(v, label, 0, 60);
    case 'bill_line_remind_hour': return lineCleanInt_(v, label, 0, 23);
    case 'bill_line_link_days': case 'bill_line_bind_code_days': return lineCleanInt_(v, label, 1, 365);
    case 'bill_line_quota_warn_pct': return lineCleanInt_(v, label, 1, 100);
    case 'bill_line_quota_fallback': return lineCleanInt_(v, label, 0, 1000000);
  }
  return null;
}

function lineCleanInt_(v, label, min, max) {
  var n = toNumber_(v);
  if (n === null || n === undefined || isNaN(n) || Math.floor(n) !== n || n < min || n > max) throw new Error(label + ': ต้องเป็นจำนวนเต็ม ' + min + '–' + max);
  return String(n);
}

/* ------------------------------------------------------------------ */
/*  โควตา                                                               */
/* ------------------------------------------------------------------ */

/** ข้อความที่ส่งสำเร็จเดือนนี้ (เวลาไทย) นับจากล็อกของเรา — ใช้เมื่อถาม LINE ไม่ได้ · reply ไม่นับ (ฟรี) */
function lineLocalCount_() {
  var month = todayIso_().slice(0, 7);
  return readRows_(SHEETS.LINE_MESSAGES).filter(function (r) {
    return r.status === 'sent' && r.kind !== 'reply' && String(r.day || '').slice(0, 7) === month;
  }).length;
}

/** { source:'line'|'local', limit, used, remaining, pct, unlimited, needsRefresh, fetchedAt, warnPct } */
function lineQuotaState_() {
  var c = lineJsonProp_(LINE_PROP.QUOTA, null), now = lineNowMs_();
  var fresh = !!(c && c.ok && now - Number(c.fetchedAt || 0) <= LINE_QUOTA_TTL_MS);
  var out = { source: 'local', unlimited: false, limit: lineIntSetting_('bill_line_quota_fallback', 300), used: lineLocalCount_(), needsRefresh: !fresh,
    fetchedAt: c ? Number(c.fetchedAt || 0) : 0, error: c && !c.ok ? String(c.err || '') : '', warnPct: lineIntSetting_('bill_line_quota_warn_pct', 80) };
  if (fresh) {
    out.source = 'line';
    out.unlimited = c.type === 'none';
    out.limit = out.unlimited ? null : Number(c.limit || 0);
    out.used = Number(c.usage || 0);
  }
  out.remaining = out.unlimited ? null : Math.max(0, out.limit - out.used);
  out.pct = out.unlimited || !out.limit ? 0 : Math.min(100, Math.round(out.used * 100 / out.limit));
  out.level = out.unlimited ? 'ok' : (out.remaining <= 0 ? 'full' : (out.pct >= out.warnPct ? 'warn' : 'ok'));   // ok | warn (เหลือง ≥ เกณฑ์เตือน) | full (แดง 100%)
  return out;
}

/** server.mjs จดผลที่ถามจาก LINE · q = { ok, type, limit, usage, err } */
function lineStoreQuota_(q) {
  q = q || {};
  lineSetJson_(LINE_PROP.QUOTA, {
    ok: q.ok === true, type: q.type === 'none' ? 'none' : 'limited', limit: Number(q.limit) || 0, usage: Number(q.usage) || 0,
    err: String(q.err || '').slice(0, 200), fetchedAt: lineNowMs_()
  });
  return lineQuotaState_();
}

/** server.mjs จดข้อมูลบอทที่ได้จาก /v2/bot/info */
function lineStoreBot_(bot) {
  bot = bot || {};
  lineSetJson_(LINE_PROP.BOT, { displayName: lineCleanName_(bot.displayName), basicId: lineCleanName_(bot.basicId) });
}

/* ------------------------------------------------------------------ */
/*  ตั้งค่า (หน้าเว็บ · ผู้ดูแลเท่านั้น)                                  */
/* ------------------------------------------------------------------ */

function lineSettingsGet_() {
  requireBillHost_();
  var bot = lineJsonProp_(LINE_PROP.BOT, null);
  var origin = (lineProp_(LINE_PROP.ORIGIN) || String(webAppUrl_() || '')).replace(/\/+$/, '');
  var basic = bot && bot.basicId ? String(bot.basicId) : '';
  var code = lineJsonProp_(LINE_PROP.ADMIN_CODE, null);
  var defaults = {};
  LINE_TEMPLATE_KEYS.forEach(function (k) { defaults['bill_line_tpl_' + k] = lineDefaultTemplate_(k); });
  return {
    hasSecret: !!lineProp_(LINE_PROP.SECRET),
    hasToken: !!lineProp_(LINE_PROP.TOKEN),
    bot: bot ? { displayName: String(bot.displayName || ''), basicId: basic } : null,
    webhookUrl: origin ? origin + '/line/webhook' : '',
    addFriendUrl: basic ? 'https://line.me/R/ti/p/' + encodeURIComponent(basic) : '',
    quota: lineQuotaState_(),
    bindGuard: lineRateGuard_(),
    adminUsers: lineAdminList_().map(function (a) { return { id: lineAdminKey_(a.userId), displayName: String(a.displayName || '') || 'ผู้ดูแล' }; }),
    adminCodePending: !!(code && Number(code.exp) > lineNowMs_()),
    templateDefaults: defaults
  };
}

/** p = { secret?, token? } — ว่าง = คงค่าเดิม · server.mjs ตรวจ token กับ LINE ก่อนเรียกที่นี่ */
function lineSettingsSave_(p) {
  requireBillHost_();
  p = p || {};
  var secret = String(p.secret === null || p.secret === undefined ? '' : p.secret).trim();
  var token = String(p.token === null || p.token === undefined ? '' : p.token).trim();
  if (secret && !/^[A-Za-z0-9]{16,64}$/.test(secret)) throw new Error('Channel secret ไม่ถูกต้อง — ต้องเป็นตัวอักษรหรือตัวเลข 16–64 ตัว ไม่มีช่องว่าง');
  if (token && !/^[A-Za-z0-9+\/=_.\-]{40,500}$/.test(token)) throw new Error('Channel access token ไม่ถูกต้อง — ต้องไม่มีช่องว่างและยาวพอ (คัดลอกจากหน้า Messaging API ของ LINE Developers)');
  if (!secret && !token) return lineSettingsGet_();
  if (secret) props_().setProperty(LINE_PROP.SECRET, secret);
  if (token) {
    props_().setProperty(LINE_PROP.TOKEN, token);
    props_().deleteProperty(LINE_PROP.BOT);
    props_().deleteProperty(LINE_PROP.QUOTA);
  }
  var origin = String(webAppUrl_() || '').replace(/\/+$/, '');
  if (origin) props_().setProperty(LINE_PROP.ORIGIN, origin);
  lineSalt_(LINE_PROP.CODE_SALT);
  lineSalt_(LINE_PROP.IP_SALT);
  logActivity_('แก้ไขการเชื่อมต่อ LINE OA', [secret ? 'Channel secret' : '', token ? 'Access token' : ''].filter(Boolean).join(', '), '');   // บันทึกเฉพาะชื่อช่อง ไม่มีค่า
  return lineSettingsGet_();
}

function lineSettingsClear_() {
  requireBillHost_();
  [LINE_PROP.SECRET, LINE_PROP.TOKEN, LINE_PROP.BOT, LINE_PROP.QUOTA, LINE_PROP.ADMIN_CODE].forEach(function (k) { props_().deleteProperty(k); });
  logActivity_('ล้างการเชื่อมต่อ LINE OA', '', '');
  return lineSettingsGet_();
}

/** แผนตั้ง webhook อัตโนมัติ — server.mjs เรียก LINE ต่อ */
function lineWebhookPlan_() {
  requireBillHost_();
  if (!lineProp_(LINE_PROP.TOKEN)) throw new Error('ยังไม่ได้ตั้ง Channel access token');
  var origin = (lineProp_(LINE_PROP.ORIGIN) || String(webAppUrl_() || '')).replace(/\/+$/, '');
  if (!/^https:\/\//.test(origin)) throw new Error('ที่อยู่เว็บต้องเป็น https:// (ตอนนี้เปิดจากที่อยู่ที่ LINE เรียกไม่ได้)');
  return { endpoint: origin + '/line/webhook' };
}

/* ------------------------------------------------------------------ */
/*  ผู้ดูแล (เจ้าของหอ) — ผูกด้วยรหัสพิมพ์ในแชต                           */
/* ------------------------------------------------------------------ */

function lineAdminCodeIssue_() {
  requireBillHost_();
  if (!lineProp_(LINE_PROP.SECRET) || !lineProp_(LINE_PROP.TOKEN)) throw new Error('ตั้ง Channel secret และ Access token ก่อน');
  var code = 'ADM' + randomString_('0123456789', 6);
  var exp = lineNowMs_() + LINE_ADMIN_CODE_MS;
  lineSetJson_(LINE_PROP.ADMIN_CODE, { hash: lineCodeHash_(code), exp: exp, bad: 0 });
  return { code: code, minutes: Math.round(LINE_ADMIN_CODE_MS / 60000), expiresAt: new Date(exp).toISOString() };
}

function lineAdminRemove_(id) {
  requireBillHost_();
  var list = lineAdminList_(), keep = list.filter(function (a) { return lineAdminKey_(a.userId) !== String(id || ''); });
  if (keep.length === list.length) throw new Error('ไม่พบผู้ดูแลคนนี้');
  lineSetJson_(LINE_PROP.ADMINS, keep);
  logActivity_('นำผู้ดูแล LINE ออก', '', '');
  return { removed: 1 };
}

function lineAdminAdd_(userId) {
  var list = lineAdminList_();
  if (list.some(function (a) { return a.userId === userId; })) return;
  list.push({ userId: userId, displayName: '', addedAt: nowStamp_() });
  lineSetJson_(LINE_PROP.ADMINS, list);
  logActivity_('ผูกผู้ดูแล LINE', '', '');
}

/** server.mjs ดึงชื่อจาก /v2/bot/profile แล้วมาจดไว้ */
function lineAdminSetName_(userId, name) {
  var list = lineAdminList_();
  list.forEach(function (a) { if (a.userId === userId) a.displayName = lineCleanName_(name); });
  lineSetJson_(LINE_PROP.ADMINS, list);
}

/* ------------------------------------------------------------------ */
/*  Webhook (server.mjs ตรวจลายเซ็นแล้วเท่านั้นจึงเรียกที่นี่)              */
/* ------------------------------------------------------------------ */

/** เหตุการณ์นี้เคยเห็นแล้วไหม (ถ้ายังไม่เคย จดไว้) */
/** เหตุการณ์นี้ประมวลผลเสร็จไปแล้วหรือยัง (อ่านอย่างเดียว) */
function lineSeenHas_(id) { return Object.prototype.hasOwnProperty.call(lineJsonProp_(LINE_PROP.SEEN, {}), String(id)); }

/** จดว่าประมวลผลเสร็จแล้ว (เรียกหลังทำสำเร็จทั้งหมด — พังกลางทาง LINE ส่งซ้ำมาแล้วทำใหม่ได้) */
function lineSeen_(id) {
  var seen = lineJsonProp_(LINE_PROP.SEEN, {}), now = lineNowMs_();
  if (Object.prototype.hasOwnProperty.call(seen, id)) return true;
  seen[id] = now;
  var ids = Object.keys(seen).filter(function (k) { return now - Number(seen[k]) <= LINE_SEEN_MS; });
  ids.sort(function (a, b) { return Number(seen[b]) - Number(seen[a]); });
  var out = {};
  ids.slice(0, LINE_SEEN_MAX).forEach(function (k) { out[k] = seen[k]; });
  lineSetJson_(LINE_PROP.SEEN, out);
  return false;
}

/** ใส่รหัสผิดเกินกี่ครั้งต่อชั่วโมงแล้วหรือยัง */
function lineRateBlocked_(userId) {
  var rl = lineJsonProp_(LINE_PROP.RATE, {}), now = lineNowMs_(), r = rl[userId], g = rl[LINE_RATE_ALL];
  if (g && now - Number(g.since) < 3600000 && Number(g.n) >= LINE_BAD_GLOBAL_PER_HOUR) return true;
  return !!(r && now - Number(r.since) < 3600000 && Number(r.n) >= LINE_BAD_PER_HOUR);
}

/** สถานะตัวกันเดารหัสรวม (ไว้เตือนในหน้า LINE) → { blocked, n, until(ms) } */
function lineRateGuard_() {
  var g = lineJsonProp_(LINE_PROP.RATE, {})[LINE_RATE_ALL], now = lineNowMs_();
  var live = !!(g && now - Number(g.since) < 3600000);
  return { blocked: live && Number(g.n) >= LINE_BAD_GLOBAL_PER_HOUR, n: live ? Number(g.n) : 0, limit: LINE_BAD_GLOBAL_PER_HOUR, until: live ? Number(g.since) + 3600000 : 0 };
}

function lineRateMark_(userId, ok) {
  var rl = lineJsonProp_(LINE_PROP.RATE, {}), now = lineNowMs_(), out = {};
  Object.keys(rl).forEach(function (k) { if (now - Number(rl[k].since) < 3600000) out[k] = rl[k]; });      // ตัดเฉพาะรายการที่หมดชั่วโมงแล้ว — รายการที่ยังบล็อกอยู่ไม่ถูกทิ้ง
  if (!ok) {
    [userId, LINE_RATE_ALL].forEach(function (k) {
      var r = out[k];
      if (!r) r = out[k] = { n: 0, since: now };
      r.n = Number(r.n) + 1;
    });
  } else delete out[userId];
  lineSetJson_(LINE_PROP.RATE, out);
}

/** พิมพ์รหัสผูกผู้ดูแลในแชต */
function lineAdminBind_(userId, code, replyToken, out) {
  if (lineRateBlocked_(userId)) return;       // ผิดเกินกำหนด: เงียบจนกว่าจะครบชั่วโมง
  var rec = lineJsonProp_(LINE_PROP.ADMIN_CODE, null), now = lineNowMs_();
  var good = !!(rec && Number(rec.exp) > now && Number(rec.bad || 0) < LINE_ADMIN_CODE_BAD_MAX && safeEqual_(String(rec.hash || ''), lineCodeHash_(code)));
  if (good) {
    props_().deleteProperty(LINE_PROP.ADMIN_CODE);   // ใช้ได้ครั้งเดียว
    lineAdminAdd_(userId);
    lineRateMark_(userId, true);
    out.profile = { userId: userId, kind: 'admin' };
    if (replyToken) out.replies.push({ replyToken: replyToken, text: lineMessage_('admin_bound', {}) });
    return;
  }
  lineRateMark_(userId, false);
  if (rec) {
    rec.bad = Number(rec.bad || 0) + 1;
    if (rec.bad >= LINE_ADMIN_CODE_BAD_MAX || Number(rec.exp) <= now) props_().deleteProperty(LINE_PROP.ADMIN_CODE);
    else lineSetJson_(LINE_PROP.ADMIN_CODE, rec);
  }
  if (replyToken) out.replies.push({ replyToken: replyToken, text: lineMessage_('code_wrong', {}) });
}

/**
 * เหตุการณ์จาก webhook หนึ่งรายการ → { replies:[{replyToken,text}], profile:{userId}|null, ignored:'' }
 * ไม่มีการเรียกเครือข่าย — server.mjs เป็นคนตอบกลับ (reply = ฟรี) และดึงชื่อโปรไฟล์ตามที่บอก
 * รับเฉพาะแชตส่วนตัว (source.type = user) · กรองเหตุการณ์ซ้ำด้วย webhookEventId
 */
function lineWebhookEvent_(ev) {
  var out = { replies: [], profile: null, ignored: '' };
  if (!ev || typeof ev !== 'object') { out.ignored = 'bad'; return out; }
  var src = ev.source || {};
  if (src.type !== 'user' || !src.userId || typeof src.userId !== 'string') { out.ignored = 'source'; return out; }
  if (ev.webhookEventId && lineSeenHas_(String(ev.webhookEventId))) { out.ignored = 'dup'; return out; }
  var token = ev.replyToken ? String(ev.replyToken) : '';
  if (ev.type === 'message' && ev.message && ev.message.type === 'text') {
    var text = String(ev.message.text || '').trim().slice(0, 200);
    if (/^ADM\d{6}$/i.test(text)) lineAdminBind_(String(src.userId), text.toUpperCase(), token, out);
    else if (/^\d{8}$/.test(text)) lineBindChat_(String(src.userId), text, token, out);
    else if (/^(ดู)?บิล$/.test(text)) lineKeywordBill_(String(src.userId), token, out);
    else out.ignored = 'text';
    return out;
  }
  if (ev.type === 'message' && ev.message && ev.message.type === 'image') { lineSlipEvent_(String(src.userId), ev, token, out); return out; }
  if (ev.type === 'follow') {
    if (token) out.replies.push({ replyToken: token, text: lineMessage_('welcome', {}) });
    return out;
  }
  if (ev.type === 'unfollow') {
    if (hostSheets_().indexOf(SHEETS.LINE_LINKS) >= 0) lineLinksBlock_(String(src.userId));
    return out;
  }
  out.ignored = 'type';
  return out;
}

/* ------------------------------------------------------------------ */
/*  ผูกบัญชี LINE กับผู้เช่า (เฟส 3b)                                     */
/* ------------------------------------------------------------------ */

var LINE_LINK_ACTIVE = 'active', LINE_LINK_UNLINKED = 'unlinked', LINE_LINK_BLOCKED = 'blocked';
var LINE_BIND_TRIES = 40;                       // สุ่มรหัสไม่ให้ซ้ำกับรหัสที่ยังใช้งานได้ ลองกี่ครั้ง

function lineBindHash_(code) { return sha256_('linkbind|' + lineSalt_(LINE_PROP.CODE_SALT) + '|' + String(code)); }

function lineLinkRows_() { return hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0 ? [] : readRows_(SHEETS.LINE_LINKS); }

function lineAddFriendUrl_() {
  var bot = lineJsonProp_(LINE_PROP.BOT, null), basic = bot && bot.basicId ? String(bot.basicId) : '';
  return basic ? 'https://line.me/R/ti/p/' + encodeURIComponent(basic) : '';
}

/**
 * รหัสการเข้าพักทั้งสายย้ายห้อง (เก่า → ใหม่) ที่มี tenancyId นี้อยู่ด้วย · ไม่มีการย้ายห้อง = [tenancyId]
 * fresh = ล้างแคชสายก่อน (ตอนหลังแก้ตารางการเข้าพักในคำขอเดียวกัน)
 */
function lineChainIds_(tenancyId, fresh) {
  var id = String(tenancyId || '');
  if (!id) return [];
  if (fresh) transferChainReset_();
  var idx = transferChainIndex_(), ids = [id], cur = id, g = 0;
  while (idx.from[cur] && g++ < 50) { cur = idx.from[cur]; ids.unshift(cur); }
  cur = id; g = 0;
  while (idx.to[cur] && g++ < 50) { cur = idx.to[cur]; ids.push(cur); }
  return ids;
}

/** การเข้าพักที่ยัง active ในสายของ tenancyId (ไม่มี = null) */
function lineChainActive_(tenancyId, fresh) {
  var ids = lineChainIds_(tenancyId, fresh), found = null;
  readRows_(SHEETS.TENANCIES).forEach(function (t) { if (!found && t.status === TENANCY_ACTIVE && ids.indexOf(String(t.id)) >= 0) found = t; });
  return found;
}

/** ผู้รับข้อความของการเข้าพัก = ลิงก์ active ที่อยู่ในสายย้ายห้องเดียวกัน (ใช้ใน 3c-3e) */
function lineRecipients_(tenancyId) {
  var ids = lineChainIds_(tenancyId);
  return lineLinkRows_().filter(function (l) { return l.status === LINE_LINK_ACTIVE && ids.indexOf(String(l.tenancyId)) >= 0; });
}

/** รหัสผูกที่ใช้งานได้ ณ เวลา nowMs (ไม่ถูกยกเลิก ไม่หมดอายุ) */
function lineBindLive_(nowMs) {
  if (hostSheets_().indexOf(SHEETS.LINE_BIND_CODES) < 0) return [];
  return readRows_(SHEETS.LINE_BIND_CODES).filter(function (r) { return !r.revokedAt && Number(r.expiresAt) > nowMs; });
}

/** รหัส 8 หลัก → แถวรหัสที่ใช้งานได้ หรือ null (เทียบทุกแถวแบบเวลาคงที่) */
function lineBindMatch_(code, nowMs) {
  var h = lineBindHash_(code), found = null;
  lineBindLive_(nowMs).forEach(function (r) { if (safeEqual_(String(r.codeHash || ''), h) && !found) found = r; });
  return found;
}

function lineBindRevokeRows_(rows, stamp) {
  rows.forEach(function (r) { updateRow_(SHEETS.LINE_BIND_CODES, r._row, Object.assign({}, r, { revokedAt: stamp })); });
}

/** สร้างรหัสผูกให้การเข้าพัก (ADMIN) — รหัสเก่าของการเข้าพักนี้ถูกยกเลิก · คืนรหัสจริงครั้งเดียว */
function lineCodeCreate_(p) {
  requireBillHost_();
  var tn = findRow_(SHEETS.TENANCIES, String(p && p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  if (tn.status !== TENANCY_ACTIVE) throw new Error('การเข้าพักนี้จบแล้ว — สร้างรหัสผูก LINE ไม่ได้');
  if (!lineProp_(LINE_PROP.TOKEN)) throw new Error('ยังไม่ได้ตั้งค่า LINE OA — ไปที่ ตั้งค่าบิล > LINE OA ก่อน');
  var url = lineAddFriendUrl_();
  if (!url) throw new Error('ยังไม่ทราบรหัสบอท LINE — กด "บันทึกและตรวจสอบ" ที่หน้า ตั้งค่าบิล > LINE OA ก่อน');
  var now = lineNowMs_(), stamp = nowStamp_(), live = lineBindLive_(now);
  var days = lineIntSetting_('bill_line_bind_code_days', 14);
  if (days < 1) days = 1;
  var used = {};
  live.forEach(function (r) { if (String(r.tenancyId) !== String(tn.id)) used[String(r.codeHash)] = true; });
  var code = '', hash = '';
  for (var i = 0; i < LINE_BIND_TRIES; i++) {
    var c = randomString_('0123456789', LINE_BIND_CODE_LEN), h = lineBindHash_(c);
    if (!used[h]) { code = c; hash = h; break; }
  }
  if (!code) throw new Error('สุ่มรหัสไม่สำเร็จ — ลองกดอีกครั้ง');
  lineBindRevokeRows_(live.filter(function (r) { return String(r.tenancyId) === String(tn.id); }), stamp);
  var row = insertRow_(SHEETS.LINE_BIND_CODES, {
    id: uid_('LB'), tenancyId: String(tn.id), room: String(tn.room), codeHash: hash,
    expiresAt: now + days * 86400000, createdAt: stamp, createdBy: String(p.by || ''), revokedAt: ''
  });
  var bot = lineJsonProp_(LINE_PROP.BOT, null);
  return { id: row.id, tenancyId: String(tn.id), room: String(tn.room), code: code, expiresAt: Number(row.expiresAt),
    addFriendUrl: url, botName: bot && bot.displayName ? String(bot.displayName) : '', qr: { matrix: billQrMatrix_(url) } };
}

function lineCodeRevoke_(p) {
  requireBillHost_();
  var tid = String(p && p.tenancyId || ''), stamp = nowStamp_();
  var rows = lineBindLive_(lineNowMs_()).filter(function (r) { return String(r.tenancyId) === tid; });
  lineBindRevokeRows_(rows, stamp);
  return { revoked: rows.length };
}

/** รายการลิงก์ + รหัสที่ยังใช้งานได้ (ADMIN เท่านั้น — มี userId/ชื่อ) p = { room? } */
function lineLinksList_(p) {
  requireBillHost_();
  var room = p && p.room ? String(p.room) : '', now = lineNowMs_();
  var tids = {};
  if (room) readRows_(SHEETS.TENANCIES).forEach(function (t) { if (String(t.room) === room) lineChainIds_(t.id).forEach(function (x) { tids[x] = true; }); });
  var inRoom = function (tenancyId) { return !room || tids[String(tenancyId)]; };
  var links = lineLinkRows_().filter(function (l) { return inRoom(l.tenancyId); }).sort(function (a, b) {
    return String(a.linkedAt) < String(b.linkedAt) ? 1 : (String(a.linkedAt) > String(b.linkedAt) ? -1 : 0);
  }).map(function (l) {
    return { id: l.id, userId: String(l.userId), displayName: String(l.displayName || ''), tenantId: String(l.tenantId), tenancyId: String(l.tenancyId), room: String(l.room),
      status: l.status, linkedAt: String(l.linkedAt || ''), unlinkedAt: String(l.unlinkedAt || ''), unlinkReason: String(l.unlinkReason || ''), by: String(l.by || '') };
  });
  var codes = lineBindLive_(now).filter(function (r) { return inRoom(r.tenancyId); }).map(function (r) {
    return { id: r.id, tenancyId: String(r.tenancyId), room: String(r.room), expiresAt: Number(r.expiresAt), createdAt: String(r.createdAt || '') };
  });
  return { links: links, codes: codes };
}

function lineLinkUnlink_(p) {
  requireBillHost_();
  var row = findRow_(SHEETS.LINE_LINKS, String(p && p.id || ''));
  if (!row) throw new Error('ไม่พบการผูก LINE นี้');
  if (row.status === LINE_LINK_UNLINKED) return { id: row.id, status: row.status };
  var stamp = nowStamp_();
  var saved = updateRow_(SHEETS.LINE_LINKS, row._row, Object.assign({}, row, { status: LINE_LINK_UNLINKED, unlinkedAt: stamp, unlinkReason: 'ผู้ดูแลยกเลิก' }));
  // ยกเลิกรหัสผูกที่ยังใช้ได้ของทั้งสายการเข้าพักด้วย — ไม่งั้นคนเดิมพิมพ์รหัสเก่าผูกกลับได้เอง
  var chain = lineChainIds_(row.tenancyId, true);
  lineBindRevokeRows_(lineBindLive_(lineNowMs_()).filter(function (r) { return chain.indexOf(String(r.tenancyId)) >= 0; }), stamp);
  try { logActivity_('ยกเลิกผูก LINE', row.room, String(row.tenancyId)); } catch (e) { console.error('line log -> ' + e); }
  return { id: saved.id, status: saved.status };
}

/** จำนวนลิงก์ active ต่อการเข้าพัก/ห้อง — ทุกบทบาทเห็น (ไม่มี userId/ชื่อ) */
function lineBadges_() {
  requireBillHost_();
  var links = lineLinkRows_().filter(function (l) { return l.status === LINE_LINK_ACTIVE; });
  var out = { rooms: {}, tenancies: {} };
  if (!links.length) return out;
  var byId = {};
  readRows_(SHEETS.TENANCIES).forEach(function (t) { byId[String(t.id)] = t; });
  links.forEach(function (l) {
    var ids = lineChainIds_(l.tenancyId), cur = null;
    ids.forEach(function (x) { var t = byId[x]; if (t && t.status === TENANCY_ACTIVE && !cur) cur = t; });
    if (!cur) return;
    out.rooms[String(cur.room)] = (out.rooms[String(cur.room)] || 0) + 1;
    out.tenancies[String(cur.id)] = (out.tenancies[String(cur.id)] || 0) + 1;
  });
  return out;
}

/** ใส่จำนวนลิงก์ (lineLinked) ลงมุมมองการเข้าพักของห้องหนึ่ง — ไม่มี userId/ชื่อ */
function lineDecorateViews_(views) {
  var b = hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0 ? { tenancies: {} } : lineBadges_();
  (views || []).forEach(function (v) {
    var n = 0;
    lineChainIds_(v.id).forEach(function (x) { if (b.tenancies[x]) n += b.tenancies[x]; });
    v.lineLinked = v.status === TENANCY_ACTIVE ? n : 0;
  });
  return views;
}

/**
 * การเข้าพักจบ/ถูกลบ: ถ้าไม่เหลือการเข้าพักที่ active ในสายย้ายห้อง → ลิงก์ของสายนี้เป็น unlinked (เหตุผลที่ระบุ) และรหัสผูกถูกยกเลิก
 * ย้ายห้อง (ยังมีการเข้าพักใหม่ active) และยกเลิกการย้ายห้อง ไม่แตะลิงก์ · พังต้องไม่ขวางการย้ายออก (ผู้เรียกครอบ try)
 */
function lineLinksOnTenancyEnd_(tenancyId, reason) {
  if (hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0) return 0;
  var ids = lineChainIds_(tenancyId, true);
  if (lineChainActive_(tenancyId, false)) return 0;
  var stamp = nowStamp_(), n = 0;
  lineLinkRows_().forEach(function (l) {
    if (l.status === LINE_LINK_UNLINKED || ids.indexOf(String(l.tenancyId)) < 0) return;
    updateRow_(SHEETS.LINE_LINKS, l._row, Object.assign({}, l, { status: LINE_LINK_UNLINKED, unlinkedAt: stamp, unlinkReason: reason }));
    n++;
  });
  lineBindRevokeRows_(lineBindLive_(lineNowMs_()).filter(function (r) { return ids.indexOf(String(r.tenancyId)) >= 0; }), stamp);
  return n;
}

/**
 * ย้ายลิงก์ LINE + รหัสผูกที่ใช้อยู่ จากการเข้าพักหนึ่งกลับไปอีกอันหนึ่ง (ยกเลิกการย้ายห้อง: การเข้าพักใหม่เป็นโมฆะ)
 * ลิงก์ซ้ำ (คนเดียวกันมีลิงก์ active ที่ปลายทางอยู่แล้ว) ปิดอันที่ย้ายมา
 */
function lineRepoint_(fromId, toId) {
  if (hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0 || !fromId || !toId || String(fromId) === String(toId)) return 0;
  var to = findRow_(SHEETS.TENANCIES, String(toId));
  if (!to) return 0;
  var stamp = nowStamp_(), n = 0, have = {};
  lineLinkRows_().forEach(function (l) { if (String(l.tenancyId) === String(toId) && l.status === LINE_LINK_ACTIVE) have[String(l.userId)] = true; });
  lineLinkRows_().forEach(function (l) {
    if (String(l.tenancyId) !== String(fromId) || l.status === LINE_LINK_UNLINKED) return;
    if (l.status === LINE_LINK_ACTIVE && have[String(l.userId)]) { updateRow_(SHEETS.LINE_LINKS, l._row, Object.assign({}, l, { status: LINE_LINK_UNLINKED, unlinkedAt: stamp, unlinkReason: 'ซ้ำหลังยกเลิกการย้ายห้อง' })); return; }
    updateRow_(SHEETS.LINE_LINKS, l._row, Object.assign({}, l, { tenancyId: String(toId), room: String(to.room), tenantId: String(to.tenantId) }));
    if (l.status === LINE_LINK_ACTIVE) have[String(l.userId)] = true;
    n++;
  });
  lineBindLive_(lineNowMs_()).forEach(function (r) {
    if (String(r.tenancyId) === String(fromId)) updateRow_(SHEETS.LINE_BIND_CODES, r._row, Object.assign({}, r, { tenancyId: String(toId), room: String(to.room) }));
  });
  return n;
}

/** ผู้ใช้เลิกเป็นเพื่อน (unfollow): ลิงก์ active ของคนนี้ → blocked (ไม่ส่ง) · ผูกใหม่ได้เมื่อเพิ่มเพื่อนกลับ + ใส่รหัสถูก */
function lineLinksBlock_(userId) {
  var n = 0;
  lineLinkRows_().forEach(function (l) {
    if (String(l.userId) !== String(userId) || l.status !== LINE_LINK_ACTIVE) return;
    updateRow_(SHEETS.LINE_LINKS, l._row, Object.assign({}, l, { status: LINE_LINK_BLOCKED }));
    n++;
  });
  return n;
}

/** ชื่อใน LINE ที่ดึงจาก profile (ตั้งให้ทุกลิงก์ของ userId นี้) */
function lineLinkSetName_(userId, name) {
  var nm = lineCleanName_(name);
  lineLinkRows_().forEach(function (l) {
    if (String(l.userId) === String(userId) && String(l.displayName || '') !== nm) updateRow_(SHEETS.LINE_LINKS, l._row, Object.assign({}, l, { displayName: nm }));
  });
}

/** ผู้เช่าพิมพ์รหัส 8 หลักในแชต → ผูกบัญชี · ผิดเกินกำหนดต่อชั่วโมง = เงียบ */
function lineBindChat_(userId, code, replyToken, out) {
  if (hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0) { out.ignored = 'text'; return; }
  if (lineRateBlocked_(userId)) { out.ignored = 'rate'; return; }
  var wrong = function () {
    lineRateMark_(userId, false);
    if (replyToken) out.replies.push({ replyToken: replyToken, text: lineMessage_('code_wrong', {}) });
  };
  var rec = lineBindMatch_(code, lineNowMs_());
  var tn = rec ? lineChainActive_(rec.tenancyId, false) : null;
  if (!rec || !tn) { wrong(); return; }
  var ids = lineChainIds_(tn.id), mine = lineLinkRows_().filter(function (l) { return String(l.userId) === userId && ids.indexOf(String(l.tenancyId)) >= 0; });
  var live = mine.filter(function (l) { return l.status === LINE_LINK_ACTIVE; })[0], blocked = mine.filter(function (l) { return l.status === LINE_LINK_BLOCKED; })[0];
  if (!live) {
    if (blocked) updateRow_(SHEETS.LINE_LINKS, blocked._row, Object.assign({}, blocked, { status: LINE_LINK_ACTIVE, linkedAt: nowStamp_(), unlinkedAt: '', unlinkReason: '', tenancyId: String(tn.id), room: String(tn.room) }));
    else insertRow_(SHEETS.LINE_LINKS, { id: uid_('LL'), userId: userId, displayName: '', tenantId: String(tn.tenantId), tenancyId: String(tn.id), room: String(tn.room),
      status: LINE_LINK_ACTIVE, linkedAt: nowStamp_(), unlinkedAt: '', unlinkReason: '', by: 'line' });
    try { logActivity_('ผู้เช่าผูก LINE', tn.room, String(tn.id)); } catch (e) { console.error('line log -> ' + e); }
  }
  lineRateMark_(userId, true);
  out.profile = { userId: userId, kind: 'link' };
  if (replyToken) out.replies.push({ replyToken: replyToken, text: lineMessage_('linked', { 'ห้อง': String(tn.room) }) });
}

/* ------------------------------------------------------------------ */
/*  คิวข้อความ (LineMessages)                                           */
/* ------------------------------------------------------------------ */

/** เพิ่มข้อความเข้าคิวส่ง (queued) — ใช้ภายในธุรกรรมเดียวกับงานที่ทำให้เกิดข้อความ */
function lineQueueAdd_(p) {
  requireBillHost_();
  var text = String(p.text === null || p.text === undefined ? '' : p.text);
  if (text.length > LINE_TEXT_MAX) text = text.slice(0, LINE_TEXT_MAX);
  var stamp = nowStamp_();
  if (typeof HOST !== 'undefined' && HOST && typeof HOST.lineKick === 'function') HOST.lineKick();   // Cloudflare: ส่งหลังบันทึกสำเร็จ
  return insertRow_(SHEETS.LINE_MESSAGES, {
    id: Utilities.getUuid(), at: stamp, kind: String(p.kind || ''), refKind: String(p.refKind || ''), refId: String(p.refId || ''), room: String(p.room || ''),
    tenancyId: String(p.tenancyId || ''), userId: String(p.userId || ''), displayName: lineCleanName_(p.displayName), text: text,
    status: p.status || 'queued', error: String(p.error || ''), sentAt: '', by: String(p.by || ''), day: String(p.day || '') || todayIso_(), attempts: 0, nextAt: null, updatedAt: stamp, batch: String(p.batch || '')
  });
}

/** กดส่งทดสอบ: ใส่คิวถึงผู้ดูแลทุกคน (ตรวจโควตาก่อน) · server.mjs ส่งต่อ */
function lineTestQueue_(p) {
  requireBillHost_();
  if (!lineProp_(LINE_PROP.TOKEN)) throw new Error('ยังไม่ได้ตั้ง Channel access token');
  var admins = lineAdminList_();
  if (!admins.length) throw new Error('ยังไม่มีผู้ดูแลที่ผูก LINE — กด "สร้างรหัสผูกผู้ดูแล" แล้วพิมพ์รหัสในแชตของบอทก่อน');
  var q = lineQuotaState_();
  if (!q.unlimited && q.remaining < admins.length) throw new Error('โควตาข้อความ LINE เดือนนี้ไม่พอ (เหลือ ' + q.remaining + ' ข้อความ)');
  var text = lineRender_(LINE_TEST_TEXT, lineBaseVars_());
  var ids = admins.map(function (a) {
    return lineQueueAdd_({ kind: 'test', userId: a.userId, displayName: a.displayName, text: text, by: String((p && p.by) || '') }).id;
  });
  return { ids: ids };
}

/** ข้อความที่ถึงเวลาส่ง (queued และพ้น nextAt) เก่าสุดก่อน */
function lineQueuePending_(nowMs) {
  nowMs = nowMs || lineNowMs_();
  return readRows_(SHEETS.LINE_MESSAGES).filter(function (r) {
    return r.status === 'queued' && (r.nextAt === null || r.nextAt === '' || Number(r.nextAt) <= nowMs);
  }).sort(function (a, b) { return String(a.at) < String(b.at) ? -1 : (String(a.at) > String(b.at) ? 1 : 0); })
    .slice(0, LINE_QUEUE_BATCH)
    .map(function (r) { return { id: r.id, userId: r.userId, text: r.text, attempts: Number(r.attempts) || 0, kind: r.kind }; });
}

/**
 * จดผลการส่ง · r = { sent:true } | { retry:true, error } (ชั่วคราว: 429/5xx/เครือข่าย) | { error } (ถาวร)
 * retry ครบ LINE_MAX_ATTEMPTS ครั้งแล้วถือว่าล้มเหลว
 */
function lineMarkResult_(id, r, nowMs) {
  var row = findRow_(SHEETS.LINE_MESSAGES, id);
  if (!row || row.status === 'sent') return null;
  nowMs = nowMs || lineNowMs_();
  var next = Object.assign({}, row), attempts = (Number(row.attempts) || 0) + 1;
  next.attempts = attempts;
  next.updatedAt = nowStamp_();
  if (r && r.sent) {
    next.status = 'sent'; next.error = ''; next.sentAt = nowStamp_(); next.day = todayIso_(); next.nextAt = null;
  } else if (r && r.retry && attempts < LINE_MAX_ATTEMPTS) {
    next.status = 'queued'; next.error = String(r.error || '').slice(0, 300); next.nextAt = nowMs + Math.min(LINE_RETRY_MAX_MS, LINE_RETRY_BASE_MS * Math.pow(2, attempts - 1));
  } else {
    next.status = 'failed'; next.nextAt = null;
    next.error = (r && r.retry ? 'ลองส่งซ้ำนานกว่า 6 ชั่วโมงแล้วยังไม่สำเร็จ: ' : '') + String((r && r.error) || 'ส่งไม่สำเร็จ').slice(0, 250);
  }
  var saved = updateRow_(SHEETS.LINE_MESSAGES, row._row, next);
  if (r && r.sent) { try { lineBillAfterSent_(saved); } catch (e) { console.error('line mark sent -> ' + e); } }   // ส่งบิลสำเร็จ → ป้าย "ส่งแล้ว" ที่บิล
  return saved;
}

/** ตัดลิงก์ /d/<token> ออกจากข้อความ LINE ที่ติดไปกับไฟล์สำรอง/ส่งออก (ลิงก์ = กุญแจเปิดเอกสาร) */
function lineStripDocUrls_(text) {
  return String(text === null || text === undefined ? '' : text).replace(/\/d\/[A-Za-z0-9]{20,64}/g, '/d/…');
}
