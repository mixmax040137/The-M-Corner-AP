/**
 * Sign.gs — เซ็นสัญญาออนไลน์ (เฟส 2c ส่วน G · ความปลอดภัยสูง)
 *
 * ผู้ดูแลสร้างลิงก์ของการเข้าพักหนึ่งรายการ → ผู้เช่าเปิดลิงก์ในมือถือ อ่านสัญญา + บันทึกสภาพห้อง → ติ๊กยอมรับ + พิมพ์ชื่อ + วาดลายเซ็น
 * กติกา:
 *  - กุญแจสุ่ม 32 ตัวอักษร (~186 บิต) จาก crypto · เก็บเฉพาะ SHA-256 ในตาราง SignLinks (ไม่เก็บกุญแจจริง · ดูกุญแจได้ครั้งเดียวตอนสร้าง)
 *  - เทียบกุญแจด้วย safeEqual_ (เวลาคงที่) · อายุ 7 วัน · ลิงก์ที่ใช้ได้มีหนึ่งอันต่อการเข้าพัก (อันใหม่ยกเลิกอันเก่า) · ใช้ได้ครั้งเดียว
 *  - ทางสาธารณะ (ไม่มี session) มีแค่ sign.view / sign.submit ผ่าน signPublic_ — ไม่เข้า API_ROUTES เลย
 *  - เห็นเฉพาะสัญญาของการเข้าพักนี้ + บันทึกสภาพห้อง (รูปผ่านกุญแจนี้เท่านั้น · ไม่เคยเป็นรูปบัตร PID-)
 *  - จำกัดความถี่ต่อ IP (เก็บเฉพาะแฮช) · ลายเซ็น PNG ≤ 200KB · เก็บแฮชของสัญญา/สภาพห้อง "ฉบับที่เห็นจริง" ตอนเซ็น
 *  - ลิงก์ที่เซ็นแล้วแสดงแค่ "เซ็นแล้ว"
 */

var SIGN_TTL_MS = 7 * 24 * 3600 * 1000;
var SIGN_SIG_MAX_BYTES = 200 * 1024;
var SIGN_RATE_WINDOW_MS = 10 * 60 * 1000;
var SIGN_FAIL_MAX = 20;          // กุญแจผิด/ใช้ไม่ได้ ต่อ IP ต่อ 10 นาที
var SIGN_REQ_MAX = 300;          // ทุกคำขอ ต่อ IP ต่อ 10 นาที (รูปสภาพห้องหลายรูปยังพอ)
var SIGN_TOKEN_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
var SIGN_TOKEN_LEN = 32;
var SIGN_RATE_ = {};
var SIGN_RATE_PRUNE_AT = 200;     // จำนวน IP ที่จำไว้ ถึงเท่านี้ค่อยกวาดรายการหมดอายุ
var SIGN_RATE_MAX_KEYS = 5000;

var SIGN_MSG_BAD = 'ลิงก์นี้ใช้ไม่ได้ (ไม่ถูกต้อง หมดอายุ หรือถูกยกเลิก) — ขอลิงก์ใหม่จากเจ้าของหอพัก';

function signAdmin_(role) {
  if (role !== ROLE.ADMIN) throw new Error('เฉพาะผู้ดูแลเท่านั้นที่จัดการลิงก์เซ็นสัญญาได้');
}

function signHash_(token) { return sha256_('sign|' + String(token)); }

function signNowMs_() { return new Date().getTime(); }

function signRowsOf_(tenancyId) {
  return readRows_(SHEETS.SIGN_LINKS).filter(function (r) { return String(r.tenancyId) === String(tenancyId); });
}

/** active | signed | revoked | expired */
function signState_(row) {
  if (row.usedAt) return 'signed';
  if (row.revokedAt) return 'revoked';
  if (new Date(String(row.expiresAt)).getTime() <= signNowMs_()) return 'expired';
  return 'active';
}

/** หาแถวจากกุญแจ — เทียบทุกแถวด้วยเวลาคงที่ ไม่หยุดเมื่อเจอ */
function signFind_(token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9]{20,64}$/.test(token)) return null;
  var h = signHash_(token), found = null;
  readRows_(SHEETS.SIGN_LINKS).forEach(function (r) { if (safeEqual_(String(r.tokenHash || ''), h) && r.tokenHash) found = r; });
  return found;
}

/* ---------------- ผู้ดูแล ---------------- */

/** p = { tenancyId, by, role } → { id, token, expiresAt } (กุญแจแสดงครั้งเดียว) */
function signLinkIssue_(p) {
  requireBillHost_();
  p = p || {};
  signAdmin_(p.role);
  var t = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  if (t.status !== TENANCY_ACTIVE) throw new Error('สร้างลิงก์ได้เฉพาะการเข้าพักที่ยังอยู่');
  var by = String(p.by || ''), nowIso = new Date().toISOString();
  signRowsOf_(t.id).forEach(function (r) {
    if (!r.usedAt && !r.revokedAt) updateRow_(SHEETS.SIGN_LINKS, r._row, Object.assign({}, r, { revokedAt: nowIso, revokedBy: by, updatedAt: nowIso }));
  });
  var token = randomString_(SIGN_TOKEN_ABC, SIGN_TOKEN_LEN);
  var expires = new Date(signNowMs_() + SIGN_TTL_MS).toISOString();
  var row = insertRow_(SHEETS.SIGN_LINKS, {
    id: uid_('SGN'), tenancyId: String(t.id), tokenHash: signHash_(token), createdAt: nowIso, createdBy: by, expiresAt: expires,
    revokedAt: '', revokedBy: '', usedAt: '', signerName: '', signatureBlobRef: '', contractHash: '', conditionHash: '', userAgent: '', ipHash: '', updatedAt: nowIso
  });
  logActivity_('สร้างลิงก์เซ็นสัญญาออนไลน์', 'ห้อง ' + t.room, '');
  return { id: row.id, token: token, expiresAt: expires };
}

function signLinkView_(r) {
  return { id: r.id, state: signState_(r), createdAt: String(r.createdAt || ''), createdBy: String(r.createdBy || ''), expiresAt: String(r.expiresAt || ''),
    usedAt: String(r.usedAt || ''), signerName: String(r.signerName || ''), hasSignature: !!r.signatureBlobRef };
}

/** p = { tenancyId, role } → { link: ล่าสุด|null, signed: ที่เซ็นแล้วล่าสุด|null } (ไม่มีกุญแจ) */
function signLinkStatus_(p) {
  requireBillHost_();
  p = p || {};
  signAdmin_(p.role);
  if (!findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''))) throw new Error('ไม่พบการเข้าพักนี้');
  var rows = signRowsOf_(p.tenancyId).sort(function (a, b) { return String(a.createdAt) < String(b.createdAt) ? -1 : (String(a.createdAt) > String(b.createdAt) ? 1 : 0); });
  var last = rows.length ? rows[rows.length - 1] : null;
  var signed = rows.filter(function (r) { return !!r.usedAt; });
  var sg = signed.length ? signed[signed.length - 1] : null;
  return { link: last ? signLinkView_(last) : null, signed: sg ? signLinkView_(sg) : null };
}

/** p = { tenancyId, by, role } — ยกเลิกลิงก์ที่ยังใช้ได้ */
function signLinkRevoke_(p) {
  requireBillHost_();
  p = p || {};
  signAdmin_(p.role);
  var t = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!t) throw new Error('ไม่พบการเข้าพักนี้');
  var nowIso = new Date().toISOString(), n = 0;
  signRowsOf_(t.id).forEach(function (r) {
    if (!r.usedAt && !r.revokedAt) { updateRow_(SHEETS.SIGN_LINKS, r._row, Object.assign({}, r, { revokedAt: nowIso, revokedBy: String(p.by || ''), updatedAt: nowIso })); n++; }
  });
  if (!n) throw new Error('ไม่มีลิงก์ที่ใช้งานอยู่ให้ยกเลิก');
  logActivity_('ยกเลิกลิงก์เซ็นสัญญาออนไลน์', 'ห้อง ' + t.room, '');
  return { revoked: n };
}

/* ---------------- ลายเซ็นในสัญญา ---------------- */

/** บล็อก {ลายเซ็นผู้เช่า}: ถ้าเซ็นออนไลน์แล้ว = รูปลายเซ็น + วันที่ · forSigning = หน้าเซ็น (ยังไม่เซ็น) แสดงช่องว่างเสมอ */
function signTenantBlock_(tenancyId, name, forSigning) {
  if (forSigning || !onCloudflare_()) return contractSignBlock_('ผู้เช่า', name);
  var done = signRowsOf_(tenancyId).filter(function (r) { return !!r.usedAt && r.signatureBlobRef; })
    .sort(function (a, b) { return String(a.usedAt) < String(b.usedAt) ? -1 : 1; });
  var r = done.length ? done[done.length - 1] : null;
  var f = r ? billBlobGet_(r.signatureBlobRef) : null;
  if (!f || f.mime !== 'image/png' || !/^[A-Za-z0-9+\/]+={0,2}$/.test(String(f.data || ''))) return contractSignBlock_('ผู้เช่า', name);
  var img = '<img class="ct-sigimg" alt="ลายเซ็นผู้เช่า" src="data:image/png;base64,' + f.data + '">';
  return contractSignBlock_('ผู้เช่า', name, img) + '<br><span class="ct-signdate">เซ็นออนไลน์เมื่อ ' + contractThaiDate_(String(r.usedAt).slice(0, 10)) + '</span>';
}

/* ---------------- ทางสาธารณะ ---------------- */

function signIpHash_(ip) {
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('SIGN_IP_SALT');
  if (!salt) { salt = randomString_(SIGN_TOKEN_ABC, 24); props.setProperty('SIGN_IP_SALT', salt); }
  return sha256_(salt + '|' + String(ip || '')).replace(/[^A-Za-z0-9]/g, '').slice(0, 22);
}

/** นับคำขอต่อ IP · คืน false = เกินกำหนด */
function signRatePrune_(now) {
  var cut = now - SIGN_RATE_WINDOW_MS, keys = Object.keys(SIGN_RATE_);
  keys.forEach(function (k) {
    var e = SIGN_RATE_[k], last = 0;
    e.req.concat(e.fail).forEach(function (x) { if (x > last) last = x; });
    if (last <= cut) delete SIGN_RATE_[k];
  });
  if (Object.keys(SIGN_RATE_).length > SIGN_RATE_MAX_KEYS) SIGN_RATE_ = {};   // เพดานหน่วยความจำ (IP แปลก ๆ ท่วม) — ยอมล้างทั้งหมดดีกว่าบวมไม่จบ
}

function signRateOk_(ipHash, failed) {
  var now = signNowMs_();
  if (Object.keys(SIGN_RATE_).length >= SIGN_RATE_PRUNE_AT) signRatePrune_(now);   // ล้างรายการเก่านอกหน้าต่างเวลาเป็นระยะ
  var e = SIGN_RATE_[ipHash];
  if (!e) e = SIGN_RATE_[ipHash] = { req: [], fail: [] };
  var cut = now - SIGN_RATE_WINDOW_MS;
  e.req = e.req.filter(function (x) { return x > cut; });
  e.fail = e.fail.filter(function (x) { return x > cut; });
  if (failed) { e.fail.push(now); return true; }
  if (e.fail.length >= SIGN_FAIL_MAX || e.req.length >= SIGN_REQ_MAX) return false;
  e.req.push(now);
  return true;
}

/** สัญญา + บันทึกสภาพห้อง ฉบับที่ผู้เช่าจะเห็น พร้อมแฮช (ลายเซ็นผู้เช่าเว้นว่าง) */
function signRender_(t) {
  var pick = contractPick_(t);
  var src = contractSanitize_(pick.html);
  var res = contractFill_(src, contractValues_(t, true, true));
  var rec = roomCondFind_(t.id, 'in');
  var cond = null;
  if (rec) {
    var items = billInvParse_(rec.items, []);
    cond = {
      items: (Array.isArray(items) ? items : []).map(function (x) {
        return { label: String(x.label || ''), present: x.present === true, ok: x.ok === true, note: String(x.note || ''),
          photos: (x.photos || []).filter(function (id) { return id && !billBlobIsPrivate_(id); }).map(String) };
      }),
      recordedAt: String(rec.recordedAt || ''), updatedAt: String(rec.updatedAt || '')
    };
  }
  return { contractHtml: res.html, contractHash: sha256_(res.html), condition: cond, conditionHash: sha256_(JSON.stringify(cond)) };
}

function signPhotoIds_(cond) {
  var out = {};
  if (cond) cond.items.forEach(function (x) { x.photos.forEach(function (id) { out[id] = true; }); });
  return out;
}

function signFail_(msg, status) { return { ok: false, error: msg, status: status || 0, changed: status === 409 }; }

/**
 * ทางเดียวที่เปิดสาธารณะ: body = { action: 'sign.view'|'sign.submit', token, ... } · ctx = { ip, ua }
 * ไม่ผ่าน api()/session · action อื่นถูกปฏิเสธทันที
 */
function signPublic_(body, ctx) {
  body = body && typeof body === 'object' ? body : {};
  ctx = ctx || {};
  var action = String(body.action || '');
  if (action !== 'sign.view' && action !== 'sign.submit') return signFail_('ไม่รู้จักคำสั่ง', 404);
  if (!onCloudflare_()) return signFail_('ใช้ไม่ได้บนระบบนี้', 404);
  runMigrations_();
  var ip = signIpHash_(ctx.ip);
  if (!signRateOk_(ip, false)) return signFail_('ส่งคำขอถี่เกินไป — รอสักครู่แล้วลองใหม่', 429);
  syncBegin_();
  try {
    var row = signFind_(body.token);
    if (!row) { signRateOk_(ip, true); return signFail_(SIGN_MSG_BAD, 404); }
    var st = signState_(row);
    if (st === 'signed') return { ok: true, data: { state: 'signed', signedAt: String(row.usedAt).slice(0, 10) } };
    if (st !== 'active') { signRateOk_(ip, true); return signFail_(SIGN_MSG_BAD, 404); }
    var t = findRow_(SHEETS.TENANCIES, row.tenancyId);
    if (!t || t.status !== TENANCY_ACTIVE) return signFail_(SIGN_MSG_BAD, 404);
    var view = signRender_(t);
    if (action === 'sign.view') return { ok: true, data: signViewOut_(body, row, t, view) };
    return signSubmit_(body, row, t, view, ip, ctx);
  } catch (e) {
    if (String(e && e.message) === 'ไม่พบรูป') return signFail_('ไม่พบรูป', 404);
    console.error('sign -> ' + e);
    return signFail_('ทำรายการไม่สำเร็จ — ลองใหม่อีกครั้ง', 500);
  } finally {
    try { syncEnd_(); } catch (e2) { console.error('sync -> ' + e2); }
  }
}

function signViewOut_(body, row, t, view) {
  if (body.photo !== undefined && body.photo !== null && body.photo !== '') {
    var id = String(body.photo);
    if (!signPhotoIds_(view.condition)[id] || billBlobIsPrivate_(id)) throw new Error('ไม่พบรูป');
    var f = billBlobGet_(id);
    if (!f || !/^image\/(png|jpeg|webp)$/.test(String(f.mime))) throw new Error('ไม่พบรูป');
    return { mime: f.mime, data: f.data };
  }
  var b = billBuildingValues_();
  return {
    state: 'ready', room: String(t.room), place: String(b.bill_name || ''), expiresAt: String(row.expiresAt),
    contractHtml: view.contractHtml, contractHash: view.contractHash, condition: view.condition, conditionHash: view.conditionHash
  };
}

function signSubmit_(body, row, t, view, ipHash, ctx) {
  if (body.consent !== true) return signFail_('กรุณาติ๊กยอมรับก่อนเซ็น', 400);
  var name = String(body.name == null ? '' : body.name).replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 100 || /[\u0000-\u001f<>]/.test(name)) return signFail_('กรุณาพิมพ์ชื่อ-นามสกุลให้ถูกต้อง (2–100 ตัวอักษร)', 400);
  var m = /^data:image\/png;base64,([A-Za-z0-9+\/]+={0,2})$/.exec(String(body.signature || ''));
  if (!m) return signFail_('ลายเซ็นต้องเป็นรูป PNG', 400);
  var b64 = m[1], pad = b64.match(/=+$/);
  if (b64.length % 4 !== 0 || b64.indexOf('iVBORw0KGgo') !== 0) return signFail_('ลายเซ็นไม่ถูกต้อง', 400);
  var size = Math.floor(b64.length * 3 / 4) - (pad ? pad[0].length : 0);
  if (size < 80) return signFail_('กรุณาวาดลายเซ็นก่อน', 400);
  if (size > SIGN_SIG_MAX_BYTES) return signFail_('ลายเซ็นใหญ่เกินไป (ไม่เกิน 200 KB)', 400);
  if (!safeEqual_(String(body.contractHash || ''), view.contractHash) || !safeEqual_(String(body.conditionHash || ''), view.conditionHash)) {
    return signFail_('เอกสารมีการแก้ไขหลังจากที่คุณเปิดอ่าน — โหลดหน้านี้ใหม่เพื่ออ่านฉบับล่าสุดก่อนเซ็น', 409);
  }
  var ref = billBlobPut_('image/png', b64, size, 'SIG');
  var nowIso = new Date().toISOString();
  try {
    updateRow_(SHEETS.SIGN_LINKS, row._row, Object.assign({}, row, {
      usedAt: nowIso, signerName: name, signatureBlobRef: ref, contractHash: view.contractHash, conditionHash: view.conditionHash,
      userAgent: String(ctx.ua || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 200), ipHash: ipHash, updatedAt: nowIso
    }));
  } catch (e) { try { billBlobDelete_(ref); } catch (e2) { console.error('sign rollback -> ' + e2); } throw e; }
  logActivity_('ผู้เช่าเซ็นสัญญาออนไลน์', 'ห้อง ' + t.room, '');
  return { ok: true, data: { state: 'signed', signedAt: nowIso.slice(0, 10) } };
}
