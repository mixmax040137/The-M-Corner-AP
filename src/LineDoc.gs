/**
 * LineDoc.gs — ลิงก์ดูเอกสารสาธารณะ (/d/<token>) + ส่งใบแจ้งหนี้ทาง LINE (เฟส 3 ขั้น 3c)
 *
 * ลิงก์สาธารณะ (DocLinks · Cloudflare เท่านั้น · ไม่ซิงก์):
 *   token 32 ตัวอักษรสุ่ม เก็บแต่แฮช sha256('doc|'+token) · เทียบแบบเวลาคงที่ทุกแถว · หมดอายุตาม bill_line_link_days
 *   ทางเปิดสาธารณะทางเดียว docPublic_ (action doc.view เท่านั้น ไม่ผ่านระบบสิทธิ์) — คืนข้อมูลของเอกสารฉบับเดียวเท่านั้น
 *   ใช้ไม่ได้ (ไม่มี/หมดอายุ/ถูกยกเลิก/เอกสารถูกยกเลิก/ยังเป็นร่าง) ตอบข้อความเดียวกันหมด · จำกัดจำนวนคำขอต่อ IP
 * ส่งบิลทาง LINE: line.bill.preview / line.bill.send (ผู้แก้ไขขึ้นไป) → ใส่คิว LineMessages (ส่งจริงโดย server.mjs หลังบันทึก)
 *   ผู้รับ = ลิงก์ active ในสายย้ายห้องของการเข้าพักของบิล (lineRecipients_)
 *   บิลเก่าที่ไม่มี tenancyId: ใช้ "การเข้าพักปัจจุบันของห้อง" เฉพาะเมื่อผู้เช่าตรงกับผู้เช่าในบิล (billSameParty_) ไม่ตรง = ส่งไม่ได้
 */

var DOC_PROP = { IP_SALT: 'DOC_IP_SALT' };
var DOC_KINDS = ['INV', 'RC', 'RI', 'RD', 'RO', 'RB'];
var DOC_TOKEN_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
var DOC_TOKEN_LEN = 32;
var DOC_RATE_WINDOW_MS = 10 * 60 * 1000;
var DOC_FAIL_MAX = 20;           // ลิงก์ผิด/ใช้ไม่ได้ ต่อ IP ต่อ 10 นาที
var DOC_REQ_MAX = 300;           // ทุกคำขอ ต่อ IP ต่อ 10 นาที
var DOC_RATE_ = {};
var DOC_RATE_MAX_KEYS = 5000;
var DOC_MSG_BAD = 'ลิงก์นี้ใช้ไม่ได้แล้ว';
var DOC_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

function docHash_(token) { return sha256_('doc|' + String(token)); }
function docNowMs_() { return new Date().getTime(); }

function docRowsOf_(kind, refId) {
  if (hostSheets_().indexOf(SHEETS.DOC_LINKS) < 0) return [];
  return readRows_(SHEETS.DOC_LINKS).filter(function (r) { return String(r.kind) === String(kind) && String(r.refId) === String(refId); });
}

/** active | revoked | expired */
function docState_(row) {
  if (row.revokedAt) return 'revoked';
  if (Number(row.expiresAt) <= docNowMs_()) return 'expired';
  return 'active';
}

/** หาแถวจาก token — เทียบทุกแถวด้วยเวลาคงที่ ไม่หยุดเมื่อเจอ */
function docFind_(token) {
  token = String(token || '');
  if (!/^[A-Za-z0-9]{20,64}$/.test(token)) return null;
  var h = docHash_(token), found = null;
  readRows_(SHEETS.DOC_LINKS).forEach(function (r) { if (r.tokenHash && safeEqual_(String(r.tokenHash), h)) found = r; });
  return found;
}

/** สร้างลิงก์ใหม่ให้เอกสาร (แต่ละรอบที่ส่งได้ token ใหม่ — ลิงก์เก่ายังใช้ได้จนหมดอายุ/ถูกยกเลิก) → { id, token, expiresAt, url } */
function docLinkIssue_(kind, refId, room, by) {
  requireBillHost_();
  if (DOC_KINDS.indexOf(String(kind)) < 0) throw new Error('ชนิดเอกสารไม่ถูกต้อง');
  var origin = (lineProp_(LINE_PROP.ORIGIN) || String(webAppUrl_() || '')).replace(/\/+$/, '');
  if (!origin) throw new Error('ยังไม่ทราบที่อยู่เว็บของระบบสำหรับสร้างลิงก์ — เปิดหน้า ตั้งค่าบิล > LINE OA แล้วกด "บันทึกและตรวจสอบ" ก่อน');
  var days = lineIntSetting_('bill_line_link_days', 90);
  if (days < 1) days = 1;
  var token = randomString_(DOC_TOKEN_ABC, DOC_TOKEN_LEN), exp = docNowMs_() + days * 86400000;
  var row = insertRow_(SHEETS.DOC_LINKS, {
    id: uid_('DL'), tokenHash: docHash_(token), kind: String(kind), refId: String(refId), room: String(room || ''), expiresAt: exp,
    createdAt: nowStamp_(), createdBy: String(by || ''), revokedAt: '', lastViewAt: '', views: 0
  });
  return { id: row.id, token: token, expiresAt: exp, url: origin + '/d/' + token };
}

/**
 * ลิงก์ของเอกสาร: ใช้ลิงก์ล่าสุดที่เคยส่งไปในข้อความ (ยังไม่ยกเลิก ไม่หมดอายุ และเหลือ ≥ 7 วัน) ถ้ามี · ไม่มีก็ออกใหม่โดยไม่เลิกลิงก์เก่า
 * (ตัว token เก็บแค่แฮช จึงหยิบกลับจากข้อความที่ส่งไปแล้ว) — มีแต่ "ส่งบิลด้วยปุ่ม" (line.bill.send) ที่เลิกลิงก์เก่า
 */
function docLinkReuse_(kind, refId, room, by) {
  var now = docNowMs_(), best = null;
  if (hostSheets_().indexOf(SHEETS.LINE_MESSAGES) >= 0) {
    readRows_(SHEETS.LINE_MESSAGES).forEach(function (m) {
      if (String(m.refId) !== String(refId) || !m.text) return;
      var mt = /https?:\/\/[^\s\/]+\/d\/([A-Za-z0-9]{32})/.exec(String(m.text));
      if (!mt) return;
      var dl = docFind_(mt[1]);
      if (!dl || dl.revokedAt || String(dl.refId) !== String(refId) || Number(dl.expiresAt) - now < 7 * 86400000) return;
      if (!best || Number(dl.expiresAt) > best.exp) best = { id: String(dl.id), url: mt[0], exp: Number(dl.expiresAt) };
    });
  }
  return best ? { id: best.id, url: best.url, expiresAt: best.exp } : docLinkIssue_(kind, refId, room, by);
}

/** ยกเลิกลิงก์ทั้งหมดของเอกสาร (ผู้ดูแล) p = { kind, refId } */
function docLinkRevoke_(p) {
  requireBillHost_();
  var rows = docRowsOf_(p && p.kind, p && p.refId).filter(function (r) { return !r.revokedAt; }), stamp = nowStamp_();
  rows.forEach(function (r) { updateRow_(SHEETS.DOC_LINKS, r._row, Object.assign({}, r, { revokedAt: stamp })); });
  try { logActivity_('ยกเลิกลิงก์ดูเอกสาร', rows.length ? String(rows[0].room) : '', String(p && p.kind) + ' ' + String(p && p.refId)); } catch (e) { console.error('doc log -> ' + e); }
  return { revoked: rows.length };
}

/* ---------------- ทางสาธารณะ ---------------- */

function docIpHash_(ip) { return sha256_(lineSalt_(DOC_PROP.IP_SALT) + '|' + String(ip || '')).replace(/[^A-Za-z0-9]/g, '').slice(0, 22); }

function docRatePrune_(now) {
  var cut = now - DOC_RATE_WINDOW_MS;
  Object.keys(DOC_RATE_).forEach(function (k) {
    var e = DOC_RATE_[k], last = 0;
    e.req.concat(e.fail).forEach(function (x) { if (x > last) last = x; });
    if (last <= cut) delete DOC_RATE_[k];
  });
  if (Object.keys(DOC_RATE_).length > DOC_RATE_MAX_KEYS) DOC_RATE_ = {};
}

/** นับคำขอต่อ IP · คืน false = เกินกำหนด · failed = true ใช้บันทึกลิงก์ผิด */
function docRateOk_(ipHash, failed) {
  var now = docNowMs_();
  if (Object.keys(DOC_RATE_).length >= 200) docRatePrune_(now);
  var e = DOC_RATE_[ipHash];
  if (!e) e = DOC_RATE_[ipHash] = { req: [], fail: [] };
  var cut = now - DOC_RATE_WINDOW_MS;
  e.req = e.req.filter(function (x) { return x > cut; });
  e.fail = e.fail.filter(function (x) { return x > cut; });
  if (failed) { e.fail.push(now); return true; }
  if (e.fail.length >= DOC_FAIL_MAX || e.req.length >= DOC_REQ_MAX) return false;
  e.req.push(now);
  return true;
}

function docFail_(msg, status) { return { ok: false, error: msg, status: status || 404 }; }

/** รูป (โลโก้ ลายเซ็น QR บัญชี) เป็น data URL — เฉพาะรหัสที่ระบุ ไม่มีรูปบัตร */
function docImages_(ids) {
  var out = {};
  ids.forEach(function (id) {
    id = String(id || '');
    if (!id || out[id] !== undefined || billBlobIsPrivate_(id)) return;
    var f = billBlobGet_(id);
    if (f && f.mime && f.data) out[id] = 'data:' + f.mime + ';base64,' + f.data;
  });
  return out;
}

/** ข้อมูลของใบแจ้งหนี้ใบเดียว (ใช้ข้อมูลชุดเดียวกับหน้าพิมพ์) — ใช้ไม่ได้ (ไม่ใช่ใบที่ออกแล้ว) = null */
function docInvView_(inv) {
  if (!inv || inv.status !== 'ออกแล้ว') return null;
  var d = billInvDoc_({ month: String(inv.month), role: ROLE.ADMIN });
  var b = d.bills.filter(function (x) { return String(x.invoiceId) === String(inv.id) && x.status === 'ออกแล้ว'; })[0];
  if (!b) return null;
  var h = d.header;
  var ids = [h.logo, h.signature];
  if (b.pay && b.pay.qrImage) ids.push(b.pay.qrImage);
  return {
    kind: 'INV',
    header: { name: h.name, address: h.address, taxId: h.taxId, phone: h.phone, email: h.email, logo: h.logo, signature: h.signature, signer: h.signer, copyMode: h.copyMode, footer: h.footer, nonVatNote: h.nonVatNote },
    bill: {
      room: b.room, tenant: b.tenant, month: b.month, isDraft: false, status: b.status, docNo: b.docNo, issueDate: b.issueDate, dueDate: b.dueDate,
      lines: b.lines, subtotal: b.subtotal, roundAdjust: b.roundAdjust, total: b.total, totalText: b.totalText,
      paidSatang: b.paidSatang, remainingSatang: b.remainingSatang, remainingText: b.remainingText, note: b.note, prevDue: b.prevDue, pay: b.pay
    },
    images: docImages_(ids)
  };
}

/** ใบเสร็จ RC (BillPayments) → ข้อมูลพร้อมวาด · ยังไม่ออกเลข/ยกเลิก = null */
function docRcView_(pay) {
  if (!pay || pay.status !== 'ยืนยันแล้ว' || !pay.docNo) return null;
  var d = billPayDoc_({ ids: [String(pay.id)], role: ROLE.ADMIN }), r = d.receipts[0];
  if (!r || r.cancelled) return null;
  var bill = Object.assign({}, r, { isRcpt: true, isDraft: false, room: r.id, roomNo: r.room, invoiceId: '', lines: [], note: r.note || '' });
  bill.allocations = (bill.allocations || []).map(function (a) { return { docNo: a.docNo, month: a.month, satang: a.satang }; });   // ไม่ส่งรหัสบิลภายใน
  return docReceiptWrap_('RC', d.header, bill);
}

/** ใบ RI/RD/RO (MoveInReceipts) → ข้อมูลพร้อมวาด · ร่าง/ยกเลิก/RB = null */
function docMoveInView_(row) {
  if (!row || row.status !== 'ออกแล้ว' || !row.docNo || row.kind === 'RB') return null;
  var d = moveInDoc_({ ids: [String(row.id)], role: ROLE.ADMIN }), r = d.receipts[0];
  if (!r || r.cancelled || r.notice) return null;
  var bill = Object.assign({ allocations: [], creditAdded: 0 }, r, { isRcpt: true, isMoveIn: true, isDraft: false, room: r.id, roomNo: r.room, invoiceId: '', note: r.note || '' });
  return docReceiptWrap_(String(row.kind), d.header, bill);
}

function docReceiptWrap_(kind, h, bill) {
  var ids = [h.logo, h.signature];
  return {
    kind: kind,
    header: { name: h.name, address: h.address, taxId: h.taxId, phone: h.phone, email: h.email, logo: h.logo, signature: h.signature, signer: h.signer, copyMode: h.copyMode, footer: h.footer, nonVatNote: h.nonVatNote },
    bill: bill,
    images: docImages_(ids)
  };
}

/** เอกสารของลิงก์ → ข้อมูลพร้อมวาด หรือ null (ใช้ไม่ได้) */
function docViewFor_(row) {
  var kind = String(row.kind), id = String(row.refId);
  if (kind === 'INV') return docInvView_(findRow_(SHEETS.BILL_INVOICES, id));
  if (kind === 'RC') return docRcView_(findRow_(SHEETS.BILL_PAYMENTS, id));
  if (kind === 'RI' || kind === 'RD' || kind === 'RO') {
    var m = findRow_(SHEETS.MOVEIN_RECEIPTS, id);
    return m && String(m.kind) === kind ? docMoveInView_(m) : null;
  }
  return null;
}

/** ยกเลิกลิงก์ทั้งหมดของเอกสาร (ตามรหัสแถวเอกสาร) — ใช้ตอนยกเลิกบิล/ใบเสร็จ และตอนส่งรอบใหม่ (ลิงก์เก่าเลิกใช้) */
function docLinksRevokeRef_(refId, exceptId) {
  if (hostSheets_().indexOf(SHEETS.DOC_LINKS) < 0) return 0;
  var stamp = nowStamp_(), n = 0;
  readRows_(SHEETS.DOC_LINKS).forEach(function (r) {
    if (String(r.refId) !== String(refId) || r.revokedAt || String(r.id) === String(exceptId || '')) return;
    updateRow_(SHEETS.DOC_LINKS, r._row, Object.assign({}, r, { revokedAt: stamp }));
    n++;
  });
  return n;
}

/** ทางเดียวที่เปิดสาธารณะ: body = { action:'doc.view', token } · ctx = { ip } */
function docPublic_(body, ctx) {
  body = body && typeof body === 'object' ? body : {};
  ctx = ctx || {};
  if (String(body.action || '') !== 'doc.view') return docFail_('ไม่รู้จักคำสั่ง', 404);
  if (!onCloudflare_()) return docFail_(DOC_MSG_BAD, 404);
  runMigrations_();
  var ip = docIpHash_(ctx.ip);
  if (!docRateOk_(ip, false)) return docFail_('ส่งคำขอถี่เกินไป — รอสักครู่แล้วลองใหม่', 429);
  syncBegin_();
  try {
    var row = docFind_(body.token);
    if (!row || docState_(row) !== 'active') { docRateOk_(ip, true); return docFail_(DOC_MSG_BAD, 404); }
    var data = docViewFor_(row);
    if (!data) { docRateOk_(ip, true); return docFail_(DOC_MSG_BAD, 404); }
    try { updateRow_(SHEETS.DOC_LINKS, row._row, Object.assign({}, row, { lastViewAt: nowStamp_(), views: (Number(row.views) || 0) + 1 })); } catch (e0) { console.error('doc view count -> ' + e0); }
    return { ok: true, data: data };
  } catch (e) {
    console.error('doc.view -> ' + e + ' @ ' + (e && e.stack));
    return docFail_(DOC_MSG_BAD, 404);
  } finally {
    try { syncEnd_(); } catch (e2) { console.error('sync -> ' + e2); }
  }
}

/* ---------------- ส่งใบแจ้งหนี้ทาง LINE ---------------- */

function lineThaiMonth_(ym) {
  var m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  return m ? DOC_MONTHS[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543) : String(ym || '');
}

function lineMoneyText_(satang) {
  var s = Math.round(Number(satang) || 0), neg = s < 0;
  s = Math.abs(s);
  var baht = String(Math.floor(s / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ','), st = s % 100;
  return (neg ? '-' : '') + baht + (st ? '.' + (st < 10 ? '0' + st : st) : '');
}

/**
 * ผู้รับของบิลหนึ่งใบ → { tenancyId, recipients:[ลิงก์], reason } (reason ไม่ว่าง = ส่งไม่ได้)
 * บิลที่มี tenancyId → ผู้รับของสายย้ายห้องของการเข้าพักนั้น · บิลเก่า (ไม่มี tenancyId) → การเข้าพักปัจจุบันของห้อง ถ้าผู้เช่าตรงกัน (billSameParty_)
 */
function lineBillWho_(inv, tenants) {
  var tid = String(inv.tenancyId || '');
  if (!tid) {
    var cur = readRows_(SHEETS.TENANCIES).filter(function (t) { return String(t.room) === String(inv.room) && t.status === TENANCY_ACTIVE; })[0];
    if (!cur) return { tenancyId: '', recipients: [], reason: 'ห้องนี้ไม่มีผู้เช่าปัจจุบัน' };
    if (!billSameParty_(billPartyInv_(inv), tenancyParty_(cur, tenants))) return { tenancyId: '', recipients: [], reason: 'ผู้เช่าในบิลไม่ตรงกับผู้เช่าปัจจุบันของห้อง' };
    tid = String(cur.id);
  }
  var rec = lineRecipients_(tid);
  return { tenancyId: tid, recipients: rec, reason: rec.length ? '' : 'ยังไม่ผูก LINE' };
}

/** รายการใบแจ้งหนี้ของเดือน (ออกแล้ว/ยกเลิก) พร้อมสถานะส่งได้/ไม่ได้ · p = { month, rooms?, invoiceIds?, resend?, role } */
function lineBillPlan_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('ส่งบิลทาง LINE ได้เฉพาะผู้แก้ไขขึ้นไป');
  var month = String(p.month || '');
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('เดือนบิลไม่ถูกต้อง');
  var wantRooms = Array.isArray(p.rooms) ? p.rooms.map(String) : null, wantIds = Array.isArray(p.invoiceIds) ? p.invoiceIds.map(String) : null;
  var tenants = tenantMap_(), paid = billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS)), resend = p.resend === true || p.resend === 'true';
  var inflight = {};           // บิลที่ยังมีข้อความรอส่ง/รอลองใหม่ในคิว = กำลังส่ง (กันกดซ้ำ)
  if (hostSheets_().indexOf(SHEETS.LINE_MESSAGES) >= 0) readRows_(SHEETS.LINE_MESSAGES).forEach(function (m) { if (m.status === 'queued' && m.kind === 'bill' && m.refKind === 'INV') inflight[String(m.refId)] = (inflight[String(m.refId)] || 0) + 1; });
  var items = [];
  readRows_(SHEETS.BILL_INVOICES).forEach(function (inv) {
    if (String(inv.month) !== month) return;
    if (wantRooms && wantRooms.indexOf(String(inv.room)) < 0) return;
    if (wantIds && wantIds.indexOf(String(inv.id)) < 0) return;
    var total = Math.round(billNum_(inv.total)), pd = Math.min(Math.max(0, paid[inv.id] || 0), Math.max(0, total)), remaining = Math.max(0, total - pd);
    var it = { invoiceId: String(inv.id), room: String(inv.room), tenant: String(inv.tenant || ''), docNo: String(inv.docNo || ''), total: total, remaining: remaining,
      sent: !!inv.sentAt, sentAt: String(inv.sentAt || ''), recipients: 0, tenancyId: '', canSend: false, willSend: false, reason: '' };
    if (inv.status === 'ยกเลิก') it.reason = 'ยกเลิกแล้ว';
    else if (inv.status !== 'ออกแล้ว') it.reason = 'ยังไม่ได้ออกบิล';
    else if (!(remaining > 0)) it.reason = total > 0 ? 'ชำระครบแล้ว' : 'ยอดไม่เกิน 0';
    else {
      var who = lineBillWho_(inv, tenants);
      it.tenancyId = who.tenancyId; it.recipients = who.recipients.length; it.reason = who.reason;
      if (!who.reason) {
        it.canSend = true;
        it.sending = !!inflight[it.invoiceId];
        if (it.sending && !resend) it.reason = 'กำลังส่งอยู่ (รอคิว) — รอสักครู่';
        else if (it.sent && !resend) it.reason = 'ส่งแล้ว (ไม่ได้เลือกส่งซ้ำ)'; else it.willSend = true;
      }
    }
    items.push(it);
  });
  items.sort(function (a, b) { return a.room < b.room ? -1 : (a.room > b.room ? 1 : 0); });
  var need = 0;
  items.forEach(function (i) { if (i.willSend) need += i.recipients; });
  var q = lineQuotaState_(), queued = hostSheets_().indexOf(SHEETS.LINE_MESSAGES) < 0 ? 0 : readRows_(SHEETS.LINE_MESSAGES).filter(function (r) { return r.status === 'queued'; }).length;
  var left = q.unlimited ? null : Math.max(0, q.remaining - queued);
  return { month: month, items: items, messages: need, quota: { unlimited: !!q.unlimited, level: q.level, remaining: left, limit: q.limit, used: q.used, pct: q.pct, warnPct: q.warnPct, source: q.source }, enough: q.unlimited || need <= left };
}

function lineBillPreview_(p) { return lineBillPlan_(p); }

/** ส่งบิลทาง LINE: ตรวจโควตาทั้งชุดก่อน (ไม่พอ = ปฏิเสธทั้งชุด) → สร้างลิงก์ + ใส่คิวต่อผู้รับ · p = { month, invoiceIds, resend?, by, role } */
function lineBillSend_(p) {
  requireBillHost_();
  p = p || {};
  if (!lineProp_(LINE_PROP.TOKEN)) throw new Error('ยังไม่ได้ตั้งค่า LINE OA — ไปที่ ตั้งค่าบิล > LINE OA ก่อน');
  if (!Array.isArray(p.invoiceIds) || !p.invoiceIds.length) throw new Error('ต้องเลือกบิลที่จะส่ง');
  if (lineQuotaState_().level === 'full') throw new Error('โควตาข้อความ LINE เดือนนี้เต็มแล้ว (100%) — ส่งทาง LINE ไม่ได้ ใช้ปุ่มแชร์/คัดลอกลิงก์แทน');
  var plan = lineBillPlan_(p);
  if (!plan.messages) throw new Error('ไม่มีบิลที่ส่งได้ในรายการที่เลือก' + (plan.items.length ? ' — ' + plan.items.map(function (i) { return 'ห้อง ' + i.room + ': ' + i.reason; }).slice(0, 3).join(' · ') : ''));
  if (!plan.enough) throw new Error('โควตาข้อความ LINE เดือนนี้ไม่พอ: ต้องใช้ ' + plan.messages + ' ข้อความ เหลือ ' + plan.quota.remaining + ' ข้อความ — ลดจำนวนบิล หรือใช้ปุ่มแชร์บิลแทน');
  var batch = uid_('LBT'), by = String(p.by || ''), sent = [], skipped = [];
  plan.items.forEach(function (it) {
    if (!it.willSend) { skipped.push({ invoiceId: it.invoiceId, room: it.room, reason: it.reason }); return; }
    var inv = findRow_(SHEETS.BILL_INVOICES, it.invoiceId);
    var link = docLinkIssue_('INV', it.invoiceId, it.room, by);
    docLinksRevokeRef_(it.invoiceId, link.id);       // ลิงก์ในข้อความรอบก่อนเลิกใช้ — ใช้ได้เฉพาะลิงก์ล่าสุด
    var text = lineMessage_('bill', { 'ห้อง': it.room, 'ชื่อ': it.tenant, 'เดือน': lineThaiMonth_(inv.month), 'เลขที่': it.docNo, 'ยอด': lineMoneyText_(it.remaining),
      'วันครบกำหนด': contractThaiDate_(String(inv.dueDate)), 'ลิงก์': link.url, 'เอกสาร': it.docNo });
    lineBillRecipientsNow_(it, inv).forEach(function (l) {
      lineQueueAdd_({ kind: 'bill', refKind: 'INV', refId: it.invoiceId, room: it.room, tenancyId: String(l.tenancyId), userId: String(l.userId), displayName: String(l.displayName || ''), text: text, by: by, batch: batch });
    });
    sent.push({ invoiceId: it.invoiceId, room: it.room, recipients: it.recipients });
  });
  return { batch: batch, queued: sent, skipped: skipped, messages: plan.messages };
}

/** ผู้รับ ณ ตอนนี้ของบิลหนึ่งใบ (เรียกซ้ำตอนใส่คิวเพื่อให้ตรงกับที่ตรวจแล้ว) */
function lineBillRecipientsNow_(it, inv) {
  return lineBillWho_(inv, tenantMap_()).recipients;
}

/**
 * ส่งสำเร็จอย่างน้อย 1 ผู้รับ → ใส่ป้าย "ส่งแล้ว" ที่บิล (ครั้งเดียวต่อชุดการส่ง) — เรียกจาก lineMarkResult_ ในธุรกรรมเดียวกัน
 * ชุดเดิมที่มีผู้รับสำเร็จก่อนแล้วจะไม่ทำซ้ำ (ไม่เพิ่มประวัติ "ส่งซ้ำ" ตามจำนวนผู้รับ)
 */
function lineBillAfterSent_(msg) {
  if (!msg || msg.kind !== 'bill' || msg.refKind !== 'INV' || !msg.refId) return;
  var earlier = readRows_(SHEETS.LINE_MESSAGES).some(function (r) {
    return r.status === 'sent' && String(r.id) !== String(msg.id) && String(r.refId) === String(msg.refId) && String(r.kind) === 'bill' && String(r.batch || '') === String(msg.batch || '');
  });
  if (earlier) return;
  var inv = findRow_(SHEETS.BILL_INVOICES, String(msg.refId));
  if (!inv || inv.status !== 'ออกแล้ว') return;
  var nowIso = new Date().toISOString(), again = !!inv.sentAt, by = String(msg.by || '');
  updateRow_(SHEETS.BILL_INVOICES, inv._row, Object.assign({}, inv, { sentAt: nowIso, sentBy: by, updatedAt: nowIso,
    history: billInvPushHist_(inv, { at: nowIso, by: by, action: again ? 'ส่งบิลซ้ำทาง LINE' : 'ส่งบิลทาง LINE', docNo: inv.docNo }) }));
  try { logActivity_('ส่งบิลทาง LINE', inv.room, inv.docNo); } catch (e) { console.error('line log -> ' + e); }
}

/* ------------------------------------------------------------------ */
/*  ใบเสร็จอัตโนมัติ (เฟส 3 ขั้น 3d)                                      */
/* ------------------------------------------------------------------ */

function lineSettingOn_(key) { return String(billBuildingValues_()[key]) === '1'; }

/** โควตาที่ใช้ได้ตอนนี้ (หักข้อความที่รอส่งในคิวแล้ว) · null = ไม่จำกัด */
function lineQuotaLeft_() {
  var q = lineQuotaState_();
  if (q.unlimited) return null;
  var queued = readRows_(SHEETS.LINE_MESSAGES).filter(function (r) { return r.status === 'queued'; }).length;
  return Math.max(0, q.remaining - queued);
}

/** มีข้อความชนิด/เอกสาร/วัน/ผู้รับนี้ในคิวหรือส่งแล้วหรือถูกข้ามแล้วหรือไม่ (กันส่งซ้ำ) */
/** (เตือนรายวัน เก็บวันที่ของรอบไว้ใน batch เป็น R|วันที่ เพราะคอลัมน์ day ถูกเขียนทับเป็นวันที่ส่งจริงตอนส่งสำเร็จ) */
function lineAlreadyQueued_(kind, refId, day, userId) {
  return readRows_(SHEETS.LINE_MESSAGES).some(function (m) {
    return m.kind === kind && String(m.refId) === String(refId) && (day === null || String(m.batch) === 'R|' + day) && (userId === null || String(m.userId) === userId) &&
      (m.status === 'sent' || m.status === 'queued' || m.status === 'skipped');
  });
}

/**
 * ใส่ข้อความ (หรือบันทึก "ข้าม โควตาเต็ม") ให้ผู้รับของเอกสารหนึ่งใบ · ใช้ร่วมกันระหว่างใบเสร็จอัตโนมัติและการเตือน
 * p = { kind, refKind, refId, room, tenancyId, recipients, textFn(link)→text, by, day, linkKind, linkRefId, left(โควตาที่เหลือ|null), dedupeDay|null }
 * คืน { queued, skipped, left }
 */
function lineSendDoc_(p) {
  var rec = p.recipients || [], out = { queued: 0, skipped: 0, left: p.left };
  var fresh = rec.filter(function (l) { return !lineAlreadyQueued_(p.kind, p.refId, p.dedupeDay === undefined ? null : p.dedupeDay, String(l.userId)); });
  if (!fresh.length) return out;
  if (p.left !== null && p.left !== undefined && fresh.length > p.left) {
    fresh.forEach(function (l) {
      lineQueueAdd_({ kind: p.kind, refKind: p.refKind, refId: p.refId, room: p.room, tenancyId: String(l.tenancyId || p.tenancyId), userId: String(l.userId), displayName: String(l.displayName || ''),
        text: '', status: 'skipped', error: 'โควตาเต็ม', by: p.by, day: p.day, batch: p.dedupeDay ? 'R|' + p.dedupeDay : '' });
      out.skipped++;
    });
    return out;
  }
  var link = docLinkReuse_(p.linkKind, p.linkRefId, p.room, p.by);       // เตือน/ใบเสร็จอัตโนมัติ: ใช้ลิงก์เดิมที่ยังเหลือ ≥ 7 วัน ไม่เลิกลิงก์เก่า
  var text = p.textFn(link.url);
  fresh.forEach(function (l) {
    lineQueueAdd_({ kind: p.kind, refKind: p.refKind, refId: p.refId, room: p.room, tenancyId: String(l.tenancyId || p.tenancyId), userId: String(l.userId), displayName: String(l.displayName || ''),
      text: text, by: p.by, day: p.day, batch: p.dedupeDay ? 'R|' + p.dedupeDay : '' });
    out.queued++;
  });
  if (out.left !== null && out.left !== undefined) out.left -= out.queued;
  return out;
}

/** ผู้รับที่ "จดไว้ก่อน" (RO: การเข้าพักจบแล้วลิงก์จะถูกเลิก — ต้องเก็บผู้รับไว้ก่อนจบ) */
function lineCaptureRecipients_(tenancyId) {
  if (!tenancyId || hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0) return [];
  var seen = {}, out = [];
  lineRecipients_(String(tenancyId)).concat(lineEndedLinks_(String(tenancyId))).forEach(function (l) {
    if (seen[String(l.userId)]) return;
    seen[String(l.userId)] = 1;
    out.push({ userId: String(l.userId), displayName: String(l.displayName || ''), tenancyId: String(l.tenancyId) });
  });
  return out;
}

/** ลิงก์ที่ถูกเลิกเพราะ "จบการเข้าพัก (ย้ายออก)" ในสายเดียวกัน — ใช้ส่งใบ RO ตามหลังการจบ (ไม่รวมที่ผู้ดูแลเลิกเอง/ถูกบล็อก) */
function lineEndedLinks_(tenancyId) {
  var ids = lineChainIds_(tenancyId);
  return lineLinkRows_().filter(function (l) { return l.status === LINE_LINK_UNLINKED && String(l.unlinkReason) === 'ย้ายออก' && ids.indexOf(String(l.tenancyId)) >= 0; });
}

/**
 * ออกใบเสร็จแล้ว → ใส่ข้อความ "ใบเสร็จ" เข้าคิว (ส่งจริงหลังบันทึกสำเร็จโดย server.mjs)
 * prefix RC|RI|RD|RO · RB (ค่าจอง ยังไม่มีผู้เช่า) ข้าม · pre = ผู้รับที่จดไว้ก่อน (RO) · ไม่เคยทำให้ขั้นตอนหลักล้ม
 */
function lineAutoReceipt_(prefix, docNo, pre) {
  try {
    if (prefix === 'RB' || !docNo) return 0;
    if (hostSheets_().indexOf(SHEETS.LINE_MESSAGES) < 0 || hostSheets_().indexOf(SHEETS.DOC_LINKS) < 0) return 0;
    if (!lineProp_(LINE_PROP.TOKEN) || !lineSettingOn_('bill_line_auto_receipt')) return 0;
    var tid = '', room = '', refId = '', who = '', amountSatang = 0, dateIso = '', recipients = [];
    if (prefix === 'RC') {
      var pay = readRows_(SHEETS.BILL_PAYMENTS).filter(function (r) { return String(r.docNo) === String(docNo) && r.status === 'ยืนยันแล้ว'; })[0];
      if (!pay || String(pay.channel) === MOVEOUT_DEDUCT_CHANNEL) return 0;        // หักจากเงินประกัน: ใบ RO เป็นตัวแจ้ง
      var w = lineBillWho_({ room: pay.room, tenant: pay.payer, tenancyId: pay.payerTenancyId }, tenantMap_());
      tid = w.tenancyId; recipients = w.recipients;
      room = String(pay.room); refId = String(pay.id); who = String(pay.payer || ''); amountSatang = Math.round(billNum_(pay.amount)); dateIso = String(pay.payDate || '');
    } else {
      var m = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(function (r) { return String(r.docNo) === String(docNo) && String(r.kind) === prefix && r.status === 'ออกแล้ว'; })[0];
      if (!m) return 0;
      tid = String(m.tenancyId || ''); recipients = pre || lineRecipients_(tid);
      room = String(m.room); refId = String(m.id); amountSatang = Math.round(billNum_(m.amountSatang)); dateIso = String(m.payDate || '');
      var tn = findRow_(SHEETS.TENANCIES, tid), tnt = tn ? tenantMap_()[String(tn.tenantId)] : null;
      who = tnt ? tenText_(tnt.name) : String(m.payer || '');
    }
    if (!recipients || !recipients.length) return 0;
    var res = lineSendDoc_({
      kind: 'receipt', refKind: prefix, refId: refId, room: room, tenancyId: tid, recipients: recipients, by: 'auto', day: todayIso_(), dedupeDay: null,
      linkKind: prefix, linkRefId: refId, left: lineQuotaLeft_(),
      textFn: function (url) { return lineMessage_('receipt', { 'ห้อง': room, 'ชื่อ': who, 'เลขที่': String(docNo), 'ยอด': lineMoneyText_(amountSatang), 'ลิงก์': url, 'เอกสาร': String(docNo), 'เดือน': lineThaiMonth_(dateIso.slice(0, 7)) }); }
    });
    return res.queued;
  } catch (e) { console.error('line auto receipt -> ' + e); return 0; }
}

/* ------------------------------------------------------------------ */
/*  ข้อความเตือนก่อน/หลังครบกำหนดรายวัน                                    */
/* ------------------------------------------------------------------ */

/** วันที่ (ปฏิทิน) ↔ เลขวัน — คำนวณเองไม่พึ่ง Date (Cloudflare ทับ Date เป็นเวลาไทย) */
function lineDayNum_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return NaN;
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  y -= mo <= 2 ? 1 : 0;
  var era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5) + d - 1, doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function lineThaiIso_(ms) {
  var t = Math.floor((ms + 7 * 3600000) / 86400000), z = t + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
  var yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365), y = yoe + era * 400, doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  var mp = Math.floor((5 * doy + 2) / 153), d = doy - Math.floor((153 * mp + 2) / 5) + 1, mo = mp + (mp < 10 ? 3 : -9);
  y += mo <= 2 ? 1 : 0;
  return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
}

/**
 * งานเตือนรายวัน · p = { nowMs?, force? }
 * ใบแจ้งหนี้ที่ออกแล้ว + เคยส่งแล้ว (sentAt) + ยังค้าง: วันนี้ = วันครบกำหนด − N → เตือนก่อน · วันนี้ = วันครบกำหนด + N → เตือนหลัง
 * ไม่ย้อนส่งวันที่ผ่านมา · ซ้ำไม่ได้ (kind, refId, day) · โควตาเต็ม = บันทึก "ข้าม"
 * ยังไม่ถึงชั่วโมงที่ตั้ง (เวลาไทย) = ไม่ทำ (force ข้ามข้อนี้)
 */
function lineRemindRun_(p) {
  requireBillHost_();
  p = p || {};
  var out = { ran: false, queued: 0, skipped: 0, bills: 0 };
  if (hostSheets_().indexOf(SHEETS.LINE_MESSAGES) < 0 || !lineProp_(LINE_PROP.TOKEN)) return out;
  var nowMs = p.nowMs || lineNowMs_(), today = lineThaiIso_(nowMs), hour = Math.floor(((nowMs + 7 * 3600000) % 86400000) / 3600000);
  if (!p.force && hour < lineIntSetting_('bill_line_remind_hour', 9)) return out;
  var onB = lineSettingOn_('bill_line_remind_before_on'), onA = lineSettingOn_('bill_line_remind_after_on');
  out.ran = true;
  if (!onB && !onA) return out;
  var nb = lineIntSetting_('bill_line_remind_before_days', 3), na = lineIntSetting_('bill_line_remind_after_days', 1), tnum = lineDayNum_(today);
  var tenants = tenantMap_(), paid = billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS)), left = lineQuotaLeft_();
  readRows_(SHEETS.BILL_INVOICES).forEach(function (inv) {
    if (inv.status !== 'ออกแล้ว' || !inv.sentAt) return;
    var due = lineDayNum_(inv.dueDate);
    if (isNaN(due)) return;
    var kind = onB && due - tnum === nb ? 'remind_before' : (onA && tnum - due === na ? 'remind_after' : '');
    if (!kind) return;
    var total = Math.round(billNum_(inv.total)), remaining = Math.max(0, total - Math.min(Math.max(0, paid[inv.id] || 0), Math.max(0, total)));
    if (!(remaining > 0)) return;
    var who = lineBillWho_(inv, tenants);
    if (who.reason || !who.recipients.length) return;
    if (readRows_(SHEETS.LINE_MESSAGES).some(function (m) { return m.kind === kind && String(m.refId) === String(inv.id) && String(m.batch) === 'R|' + today && (m.status === 'sent' || m.status === 'queued' || m.status === 'skipped'); })) return;
    out.bills++;
    var res = lineSendDoc_({
      kind: kind, refKind: 'INV', refId: String(inv.id), room: String(inv.room), tenancyId: who.tenancyId, recipients: who.recipients, by: 'auto', day: today, dedupeDay: today,
      linkKind: 'INV', linkRefId: String(inv.id), left: left,
      textFn: function (url) { return lineMessage_(kind, { 'ห้อง': String(inv.room), 'ชื่อ': String(inv.tenant || ''), 'เดือน': lineThaiMonth_(inv.month), 'เลขที่': String(inv.docNo), 'ยอด': lineMoneyText_(remaining), 'วันครบกำหนด': contractThaiDate_(String(inv.dueDate)), 'ลิงก์': url, 'เอกสาร': String(inv.docNo) }); }
    });
    out.queued += res.queued; out.skipped += res.skipped; left = res.left;
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  เฟส 3e — สลิปที่ผู้เช่าส่งมาทาง LINE + พิมพ์ "บิล"                     */
/*  ตารางสลิป LineSlips อยู่บน Cloudflare อย่างเดียว · รูปอยู่ในตารางรูป รหัส LSL-… (ผู้แก้ไขขึ้นไปเปิดได้ ไม่ส่งลง Drive ไม่เปิดสาธารณะ) */
/*  ไม่ยืนยันเงินอัตโนมัติ: สลิปจาก LINE → เจ้าของเปิดดู → บันทึกเป็น "รอตรวจ" → ยืนยันเองเหมือนเดิม */
/* ------------------------------------------------------------------ */

var LINE_SLIP_MAX_BYTES = 10 * 1024 * 1024;       // รูปที่ดึงจาก LINE ไม่เกิน 10 MB (นับไบต์ตอนดึง)
var LINE_SLIP_PENDING_MAX = 20;                   // ผู้เช่าหนึ่งคนมีสลิปรอตรวจค้างได้ไม่เกินนี้ (กันส่งรูปท่วม)
var LINE_SLIP_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
var LINE_SLIP_WAIT = 'รอตรวจ', LINE_SLIP_DONE = 'บันทึกแล้ว', LINE_SLIP_NOT = 'ไม่ใช่สลิป';
var LINE_KW_COOLDOWN_MS = 20000;                  // พิมพ์ "บิล" ซ้ำถี่เกินไป = ไม่ตอบ (กันสร้างลิงก์ท่วม)

function lineNeedEditor_(role, what) {
  if (roleRank_(role) < roleRank_(ROLE.EDITOR)) throw new Error(what + ' ได้เฉพาะผู้แก้ไขขึ้นไป');
}

/** ลิงก์ active ของบัญชี LINE นี้ (ถ้ามีหลายอัน เลือกอันที่การเข้าพักยังอยู่) */
function lineActiveLink_(userId) {
  var found = null;
  lineLinkRows_().forEach(function (l) {
    if (l.status !== LINE_LINK_ACTIVE || String(l.userId) !== String(userId)) return;
    if (!found || (!lineChainActive_(found.tenancyId, false) && lineChainActive_(l.tenancyId, false))) found = l;
  });
  return found;
}

/** ผู้เช่าส่งรูปมาทาง LINE: ผูกแล้ว → จดแถว LineSlips (รอตรวจ) แล้วให้ server.mjs ไปดึงรูป · ยังไม่ผูก → ตอบให้ผูกก่อน ไม่เก็บอะไร */
function lineSlipEvent_(userId, ev, token, out) {
  if (hostSheets_().indexOf(SHEETS.LINE_SLIPS) < 0 || hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0) { out.ignored = 'image'; return; }
  var link = lineActiveLink_(userId);
  if (!link) {
    if (token) out.replies.push({ replyToken: token, text: lineMessage_('slip_unlinked', {}) });
    out.ignored = 'unlinked';
    return;
  }
  var mid = String(ev.message.id || '');
  if (!/^\d{1,30}$/.test(mid)) { out.ignored = 'image'; return; }
  var cp = ev.message.contentProvider;
  if (cp && cp.type && cp.type !== 'line') { out.ignored = 'image'; return; }      // รูปที่อยู่ภายนอก LINE ไม่ดึง
  var mine = readRows_(SHEETS.LINE_SLIPS).filter(function (r) { return String(r.userId) === userId || String(r.messageId) === mid; });
  if (mine.some(function (r) { return String(r.messageId) === mid; })) { out.ignored = 'dup'; return; }
  if (mine.filter(function (r) { return r.status === LINE_SLIP_WAIT; }).length >= LINE_SLIP_PENDING_MAX) { out.ignored = 'slipcap'; return; }
  var tn = lineChainActive_(link.tenancyId, false);
  var stamp = nowStamp_();
  var row = insertRow_(SHEETS.LINE_SLIPS, { id: uid_('LS'), at: stamp, userId: userId, displayName: lineCleanName_(link.displayName),
    tenancyId: String(tn ? tn.id : link.tenancyId), room: String(tn ? tn.room : link.room), messageId: mid, blobId: '', status: LINE_SLIP_WAIT,
    paymentId: '', by: '', note: 'กำลังดึงรูป', updatedAt: stamp });
  out.slip = { id: row.id, messageId: mid, replyToken: token };
}

/** server.mjs ดึงรูปสำเร็จ → เก็บรูป (LSL-…) แล้วคืนข้อความตอบ "ได้รับสลิป" p = { id, mime, data (base64), size } */
function lineSlipAttach_(p) {
  requireBillHost_();
  var row = findRow_(SHEETS.LINE_SLIPS, String(p && p.id));
  if (!row || row.status !== LINE_SLIP_WAIT || row.blobId) throw new Error('ไม่พบสลิปที่รอรับรูป');
  var mime = String(p.mime || '').toLowerCase().split(';')[0].trim();
  if (LINE_SLIP_MIMES.indexOf(mime) < 0) throw new Error('ชนิดไฟล์ไม่รองรับ (รับเฉพาะรูป JPEG/PNG/WebP/GIF)');
  var size = Math.floor(Number(p.size) || 0);
  if (size <= 0 || size > LINE_SLIP_MAX_BYTES) throw new Error('รูปใหญ่เกิน ' + Math.floor(LINE_SLIP_MAX_BYTES / 1048576) + ' MB');
  var blobId = billBlobPut_(mime, String(p.data), size, 'LSL');
  updateRow_(SHEETS.LINE_SLIPS, row._row, Object.assign({}, row, { blobId: blobId, note: '', updatedAt: nowStamp_() }));
  try { logActivity_('รับสลิปทาง LINE', row.room, String(row.id)); } catch (e) { console.error('line slip log -> ' + e); }
  return { reply: lineMessage_('slip_ack', { 'ห้อง': String(row.room) }) };
}

/** ดึงรูปไม่สำเร็จ — เก็บแถวไว้พร้อมเหตุผล (ผู้ดูแลเห็น "ดึงรูปไม่สำเร็จ" และกดลองใหม่ได้) */
function lineSlipFail_(p) {
  requireBillHost_();
  var row = findRow_(SHEETS.LINE_SLIPS, String(p && p.id));
  if (!row || row.status !== LINE_SLIP_WAIT || row.blobId) return { reply: '' };
  var why = String((p && p.reason) || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 150);
  updateRow_(SHEETS.LINE_SLIPS, row._row, Object.assign({}, row, { note: 'ดึงรูปไม่สำเร็จ' + (why ? ' — ' + why : ''), updatedAt: nowStamp_() }));
  return { reply: lineMessage_('slip_fail', { 'ห้อง': String(row.room) }) };
}

/** ผู้ดูแล: สลิปที่รอตรวจ (ไม่มี userId · ชื่อ LINE เฉพาะ ADMIN) p = { role } */
function lineSlipList_(p) {
  requireBillHost_();
  lineNeedEditor_(p && p.role, 'ดูสลิปจาก LINE');
  var admin = p.role === ROLE.ADMIN;
  var rows = readRows_(SHEETS.LINE_SLIPS).filter(function (r) { return r.status === LINE_SLIP_WAIT; });
  rows.sort(function (a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : 0); });
  return { slips: rows.slice(0, 100).map(function (r) {
    return { id: String(r.id), at: String(r.at), room: String(r.room), tenancyId: String(r.tenancyId), name: admin ? String(r.displayName || '') : '',
      blobId: String(r.blobId || ''), failed: !r.blobId && /ไม่สำเร็จ/.test(String(r.note || '')), note: String(r.note || '') };
  }), total: rows.length };
}

/** ลองดึงรูปใหม่ (server.mjs ทำต่อ) p = { id, role } → { id, messageId } */
function lineSlipRetryPrep_(p) {
  requireBillHost_();
  lineNeedEditor_(p && p.role, 'ดึงรูปสลิปใหม่');
  var row = findRow_(SHEETS.LINE_SLIPS, String(p && p.id));
  if (!row) throw new Error('ไม่พบสลิปนี้');
  if (row.status !== LINE_SLIP_WAIT || row.blobId) throw new Error('สลิปนี้มีรูปแล้วหรือดำเนินการไปแล้ว');
  return { id: String(row.id), messageId: String(row.messageId) };
}

/** "ไม่ใช่สลิป": ปิดรายการ + ลบรูปทิ้ง (ไม่เก็บรูปที่ไม่เกี่ยวข้องไว้) p = { id, by, role } */
function lineSlipReject_(p) {
  requireBillHost_();
  lineNeedEditor_(p && p.role, 'ปิดสลิปจาก LINE');
  var row = findRow_(SHEETS.LINE_SLIPS, String(p && p.id));
  if (!row) throw new Error('ไม่พบสลิปนี้');
  if (row.status !== LINE_SLIP_WAIT) throw new Error('สลิปนี้ดำเนินการไปแล้ว (' + row.status + ')');
  if (row.blobId) billBlobDelete_(row.blobId);
  updateRow_(SHEETS.LINE_SLIPS, row._row, Object.assign({}, row, { status: LINE_SLIP_NOT, blobId: '', by: String(p.by || ''), updatedAt: nowStamp_() }));
  try { logActivity_('ปิดสลิปจาก LINE (ไม่ใช่สลิป)', row.room, String(row.id)); } catch (e) { console.error('line slip log -> ' + e); }
  return { id: String(row.id) };
}

/** ตรวจก่อนบันทึกรับเงินจากสลิป LINE (billPayRecord_ เรียก) — คืนแถวสลิป */
function lineSlipForRecord_(id) {
  var row = findRow_(SHEETS.LINE_SLIPS, String(id));
  if (!row) throw new Error('ไม่พบสลิปจาก LINE นี้');
  if (row.status !== LINE_SLIP_WAIT) throw new Error('สลิปนี้ดำเนินการไปแล้ว (' + row.status + ') — บันทึกซ้ำไม่ได้');
  if (!row.blobId) throw new Error('สลิปนี้ยังไม่มีรูป (ดึงรูปไม่สำเร็จ) — กดลองดึงรูปใหม่ก่อน');
  return row;
}

/** บันทึกรับเงินสำเร็จแล้ว → ปิดสลิป (อยู่คำขอเดียวกับการสร้างรายการรับเงิน จึงไม่มีทางบันทึกซ้ำ) */
function lineSlipMarkRecorded_(row, paymentId, by) {
  updateRow_(SHEETS.LINE_SLIPS, row._row, Object.assign({}, row, { status: LINE_SLIP_DONE, paymentId: String(paymentId), by: String(by || ''), updatedAt: nowStamp_() }));
}

/* ---------------- พิมพ์ "บิล" / "ดูบิล" ---------------- */

/** ใบแจ้งหนี้ที่ออกแล้วและยังค้างล่าสุดของสายการเข้าพักนี้ (ไม่มี = null) → { inv, remaining } */
function lineLatestUnpaid_(tenancyId) {
  var ids = lineChainIds_(tenancyId), tenants = tenantMap_(), paid = billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS)), best = null;
  readRows_(SHEETS.BILL_INVOICES).forEach(function (inv) {
    if (inv.status !== 'ออกแล้ว') return;
    var total = Math.round(billNum_(inv.total)), rem = total - Math.min(Math.max(0, paid[inv.id] || 0), Math.max(0, total));
    if (!(rem > 0)) return;
    var tid = String(inv.tenancyId || '');
    if (tid) { if (ids.indexOf(tid) < 0) return; }
    else if (ids.indexOf(String(lineBillWho_(inv, tenants).tenancyId)) < 0) return;
    var key = String(inv.month) + '|' + String(inv.docNo);
    if (!best || key > best.key) best = { key: key, inv: inv, remaining: rem };
  });
  return best;
}

function lineKeywordBill_(userId, token, out) {
  out.ignored = 'text';
  if (!token || hostSheets_().indexOf(SHEETS.LINE_LINKS) < 0 || hostSheets_().indexOf(SHEETS.DOC_LINKS) < 0) return;
  var link = lineActiveLink_(userId);
  if (!link) return;                                     // ยังไม่ผูก = ไม่ตอบ (ไม่เปิดเผยข้อมูลบิลให้คนนอก)
  var kw = lineJsonProp_(LINE_PROP.KW, {}), now = lineNowMs_(), keep = {};
  if (kw[userId] && now - Number(kw[userId]) < LINE_KW_COOLDOWN_MS) return;
  Object.keys(kw).forEach(function (k) { if (now - Number(kw[k]) < 3600000) keep[k] = kw[k]; });
  keep[userId] = now;
  lineSetJson_(LINE_PROP.KW, keep);
  var tn = lineChainActive_(link.tenancyId, false), room = String(tn ? tn.room : link.room);
  var hit = lineLatestUnpaid_(link.tenancyId);
  if (!hit) { out.replies.push({ replyToken: token, text: lineMessage_('no_bill', { 'ห้อง': room }) }); out.ignored = ''; return; }
  var inv = hit.inv, l;
  try { l = docLinkReuse_('INV', String(inv.id), String(inv.room), 'line'); } catch (e) { console.error('line keyword link -> ' + e); return; }
  out.replies.push({ replyToken: token, text: lineMessage_('latest_bill', { 'ห้อง': String(inv.room), 'ชื่อ': String(inv.tenant || ''), 'เดือน': lineThaiMonth_(inv.month), 'เลขที่': String(inv.docNo),
    'ยอด': lineMoneyText_(hit.remaining), 'วันครบกำหนด': contractThaiDate_(String(inv.dueDate)), 'ลิงก์': l.url, 'เอกสาร': String(inv.docNo) }) });
  out.ignored = '';
}

/* ------------------------------------------------------------------ */
/*  เฟส 3f — ประวัติการส่ง LINE · ส่งใหม่ · ป้ายโควตา                      */
/* ------------------------------------------------------------------ */

/** สถานะโควตาสำหรับป้ายเตือน (ปกติ/เหลือง/แดง) — ใช้ทั้งหน้าบิลและแท็บ LINE */
function lineStatus_(p) {
  requireBillHost_();
  var q = lineQuotaState_(), left = lineQuotaLeft_();
  return { configured: !!lineProp_(LINE_PROP.TOKEN), quota: { level: q.level, pct: q.pct, used: q.used, limit: q.limit, remaining: q.remaining, left: left,
    warnPct: q.warnPct, unlimited: !!q.unlimited, source: q.source } };
}

function lineLogLabels_() {
  var m = {};
  readRows_(SHEETS.BILL_INVOICES).forEach(function (r) { if (r.docNo) m['INV|' + r.id] = String(r.docNo); });
  readRows_(SHEETS.BILL_PAYMENTS).forEach(function (r) { if (r.docNo) m['RC|' + r.id] = String(r.docNo); });
  readRows_(SHEETS.MOVEIN_RECEIPTS).forEach(function (r) { if (r.docNo) m[String(r.kind) + '|' + r.id] = String(r.docNo); });
  return m;
}

var LINE_LOG_MAX = 300;

/** ประวัติการส่ง (ผู้แก้ไขขึ้นไป · ชื่อ LINE เห็นเฉพาะ ADMIN) p = { month?, room?, kind?, status?, role } */
function lineLogList_(p) {
  requireBillHost_();
  p = p || {};
  lineNeedEditor_(p.role, 'ดูประวัติการส่ง LINE');
  var admin = p.role === ROLE.ADMIN, month = String(p.month || ''), room = String(p.room || ''), kind = String(p.kind || ''), st = String(p.status || '');
  if (month && !/^\d{4}-\d{2}$/.test(month)) throw new Error('เดือนไม่ถูกต้อง');
  var labels = lineLogLabels_(), counts = { queued: 0, sent: 0, failed: 0, skipped: 0 }, rows = [];
  readRows_(SHEETS.LINE_MESSAGES).forEach(function (r) {
    if (month && String(r.at).slice(0, 7) !== month) return;
    if (room && String(r.room) !== room) return;
    if (kind && String(r.kind) !== kind) return;
    if (st && String(r.status) !== st) return;
    if (counts[r.status] !== undefined) counts[r.status]++;
    rows.push(r);
  });
  rows.sort(function (a, b) { return a.at < b.at ? 1 : (a.at > b.at ? -1 : (a.id < b.id ? 1 : -1)); });
  var shown = rows.slice(0, LINE_LOG_MAX).map(function (r) {
    return { id: String(r.id), at: String(r.at), kind: String(r.kind), refKind: String(r.refKind || ''), room: String(r.room || ''),
      who: admin ? String(r.displayName || '') || 'ผู้เช่า' : 'ผู้เช่า', doc: labels[String(r.refKind) + '|' + String(r.refId)] || '',
      status: String(r.status), error: String(r.error || ''), attempts: Number(r.attempts) || 0, sentAt: String(r.sentAt || ''),
      canResend: r.status === 'failed' && !r.resentId, resent: !!r.resentId };
  });
  return { rows: shown, counts: counts, total: rows.length, truncated: rows.length > shown.length };
}

/** ส่งใหม่ (เฉพาะข้อความที่ส่งไม่สำเร็จ) = สร้างแถวใหม่ ไม่ใช้รหัสส่งซ้ำเดิม p = { id, by, role } */
function lineLogResend_(p) {
  requireBillHost_();
  p = p || {};
  lineNeedEditor_(p.role, 'ส่งข้อความ LINE ใหม่');
  if (!lineProp_(LINE_PROP.TOKEN)) throw new Error('ยังไม่ได้ตั้งค่า LINE OA — ไปที่ ตั้งค่าบิล > LINE OA ก่อน');
  var row = findRow_(SHEETS.LINE_MESSAGES, String(p.id));
  if (!row) throw new Error('ไม่พบข้อความนี้');
  if (row.status !== 'failed') throw new Error('ส่งใหม่ได้เฉพาะข้อความที่ส่งไม่สำเร็จ (ที่ถูกข้ามเพราะโควตาเต็ม ให้ส่งบิล/ใบเสร็จใหม่จากหน้าเอกสาร)');
  if (row.resentId) throw new Error('ข้อความนี้ถูกส่งใหม่ไปแล้ว');
  if (/\/d\/…/.test(String(row.text || ''))) throw new Error('ข้อความเก่าจากไฟล์สำรอง (ลิงก์ถูกตัดออกแล้ว) ส่งใหม่จากหน้าบิลแทน');
  if (row.kind !== 'test') {
    var still = row.tenancyId ? lineRecipients_(String(row.tenancyId)).concat(row.kind === 'receipt' && row.refKind === 'RO' ? lineEndedLinks_(String(row.tenancyId)) : []).some(function (l) { return String(l.userId) === String(row.userId); }) : false;
    if (!still) throw new Error('ผู้รับนี้ไม่ได้ผูก LINE อยู่แล้ว (เลิกผูกหรือย้ายออก) — ส่งใหม่ไม่ได้');
  }
  var tk = /\/d\/([A-Za-z0-9]{20,64})/.exec(String(row.text || ''));
  if (tk) {
    var dl = docFind_(tk[1]);
    if (!dl || dl.revokedAt || Number(dl.expiresAt) <= docNowMs_()) throw new Error('ลิงก์ในข้อความนี้หมดอายุหรือถูกยกเลิกแล้ว — ให้ส่งบิล/ใบเสร็จใหม่จากหน้าของเอกสารแทน');
  }
  var left = lineQuotaLeft_();
  if (left !== null && left < 1) throw new Error('โควตาข้อความ LINE เดือนนี้เต็มแล้ว — ส่งใหม่ไม่ได้ (ใช้ปุ่มแชร์แทน)');
  var added = lineQueueAdd_({ kind: row.kind, refKind: row.refKind, refId: row.refId, room: row.room, tenancyId: row.tenancyId, userId: row.userId, displayName: row.displayName,
    text: row.text, by: String(p.by || '') });
  updateRow_(SHEETS.LINE_MESSAGES, row._row, Object.assign({}, row, { resentId: added.id, updatedAt: nowStamp_() }));
  try { logActivity_('ส่งข้อความ LINE ใหม่', String(row.room || ''), String(row.id)); } catch (e) { console.error('line log -> ' + e); }
  return { id: added.id };
}

/**
 * ล้างรูป LSL- ที่ไม่มีใครต้องใช้แล้ว (เรียกจาก alarm รายวัน) → จำนวนที่แก้
 *  - สลิปที่ค้าง "รอตรวจ" เกิน 90 วัน → ปิดเป็น "หมดอายุ" แล้วลบรูป
 *  - สลิปที่บันทึกเป็นรายการรับเงินซึ่งถูกยกเลิก/ปฏิเสธไปเกิน 180 วัน → ลบรูป
 *  - ไม่ลบรูปที่รายการรับเงิน "รอตรวจ" หรือ "ยืนยันแล้ว" ยังอ้างถึงอยู่
 */
var LINE_SLIP_WAIT_DAYS = 90, LINE_SLIP_DEAD_DAYS = 180;
function lineSlipCleanup_(todayOverride) {
  if (hostSheets_().indexOf(SHEETS.LINE_SLIPS) < 0) return 0;
  var today = lineDayNum_(todayOverride || todayIso_()), n = 0, pays = readRows_(SHEETS.BILL_PAYMENTS), payById = {}, live = {};
  pays.forEach(function (p) {
    payById[String(p.id)] = p;
    if (p.status === 'รอตรวจ' || p.status === 'ยืนยันแล้ว') (Array.isArray(p.slips) ? p.slips : splitList_(p.slips)).forEach(function (s) { live[String(s)] = true; });
  });
  var age = function (iso) { var d = lineDayNum_(String(iso || '').slice(0, 10)); return isNaN(d) ? 0 : today - d; };
  readRows_(SHEETS.LINE_SLIPS).forEach(function (r) {
    if (!r.blobId || live[String(r.blobId)]) return;
    var rowNow = r;
    if (r.status === LINE_SLIP_WAIT && age(r.at) > LINE_SLIP_WAIT_DAYS) {
      billBlobDelete_(r.blobId);
      updateRow_(SHEETS.LINE_SLIPS, rowNow._row, Object.assign({}, rowNow, { status: 'หมดอายุ', blobId: '', note: 'ค้างรอตรวจเกิน ' + LINE_SLIP_WAIT_DAYS + ' วัน', updatedAt: nowStamp_() }));
      n++;
    } else if (r.status === LINE_SLIP_DONE) {
      var p = payById[String(r.paymentId)];
      if (p && (p.status === 'ยกเลิก' || p.status === 'ปฏิเสธ') && age(p.cancelledAt || p.updatedAt) > LINE_SLIP_DEAD_DAYS) {
        billBlobDelete_(r.blobId);
        updateRow_(SHEETS.LINE_SLIPS, rowNow._row, Object.assign({}, rowNow, { blobId: '', note: 'ลบรูป (รายการรับเงิน' + p.status + 'เกิน ' + LINE_SLIP_DEAD_DAYS + ' วัน)', updatedAt: nowStamp_() }));
        n++;
      }
    }
  });
  return n;
}
