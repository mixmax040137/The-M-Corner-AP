/**
 * RoomCondition.gs — บันทึกสภาพห้อง (แนบท้ายสัญญา) (เฟส 2c ส่วน E)
 * รายการทรัพย์สินกลางอยู่ในค่าตั้ง room_asset_items (JSON รายชื่อ · เจ้าของแก้ในตั้งค่าหอพัก) · บันทึกจริงอยู่ในตาราง RoomConditions
 * (Cloudflare อย่างเดียว · อยู่ใน BILL_SHEETS จึงเข้าไฟล์สำรอง) · หนึ่งแถวต่อ (การเข้าพัก, phase) · phase 'in' = ตอนเข้า · 'out' = ตอนย้ายออก (เฟส 2e)
 * รูปถ่ายใช้ที่เก็บรูปเดิม (billFile.save → รหัสรูป) ย่อที่เบราว์เซอร์ไม่เกิน 400 KB · รหัสรูปอยู่ในแถว จึงถูกนับในการสแกนรูปกำพร้า (billImageRefsAmong_)
 * ไม่มีข้อมูลส่วนบุคคลของผู้เช่าในบันทึก — ชื่อผู้เช่าส่งให้เฉพาะผู้แก้ไขขึ้นไปตอนอ่านเพื่อพิมพ์
 */

var ROOM_COND_PHASES = ['in', 'out'];
var ROOM_COND_ITEMS_MAX = 80;
var ROOM_COND_LABEL_MAX = 60;
var ROOM_COND_NOTE_MAX = 200;
var ROOM_COND_PHOTOS_MAX = 5;
var ROOM_COND_HISTORY_MAX = 30;
var ROOM_COND_PHOTO_RE = /^[A-Za-z0-9_-]{4,60}$/;

/**
 * รายชื่อทรัพย์สิน: รับอาร์เรย์ · ข้อความ JSON อาร์เรย์ · หรือข้อความหนึ่งบรรทัดต่อหนึ่งรายการ → อาร์เรย์ชื่อที่ไม่ซ้ำ (เว้นว่าง/ซ้ำถูกตัดทิ้ง)
 * เกินจำนวน/ยาวเกิน → error
 */
function roomCondCleanLabels_(v) {
  var list;
  if (Array.isArray(v)) list = v;
  else {
    var s = String(v === null || v === undefined ? '' : v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) === '[') {
      try { list = JSON.parse(s); } catch (e) { throw new Error('รายการทรัพย์สิน: รูปแบบไม่ถูกต้อง'); }
      if (!Array.isArray(list)) throw new Error('รายการทรัพย์สิน: รูปแบบไม่ถูกต้อง');
    } else list = s.split(/\r?\n/);
  }
  var out = [], seen = {};
  list.forEach(function (x) {
    if (typeof x !== 'string') throw new Error('รายการทรัพย์สิน: ต้องเป็นข้อความ');
    var t = x.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    if (!t || seen[t]) return;
    if (t.length > ROOM_COND_LABEL_MAX) throw new Error('รายการทรัพย์สิน: ชื่อยาวเกินไป (ไม่เกิน ' + ROOM_COND_LABEL_MAX + ' ตัวอักษร)');
    seen[t] = true; out.push(t);
  });
  if (out.length > ROOM_COND_ITEMS_MAX) throw new Error('รายการทรัพย์สิน: มีได้ไม่เกิน ' + ROOM_COND_ITEMS_MAX + ' รายการ');
  return out;
}

/** รายการทรัพย์สินกลางที่ตั้งไว้ (ว่าง/เสีย → ใช้ค่าเริ่มต้นจาก DEFAULT_SETTINGS) */
function roomAssetItems_() {
  var list = [];
  try { list = roomCondCleanLabels_(billBuildingValues_().room_asset_items); } catch (e) { list = []; }
  if (!list.length) {
    var d = DEFAULT_SETTINGS.filter(function (x) { return x.key === 'room_asset_items'; })[0];
    list = d ? roomCondCleanLabels_(d.value) : [];
  }
  return list;
}

function roomCondBlank_(labels) {
  return labels.map(function (l) { return { label: l, present: true, ok: true, note: '', photos: [] }; });
}

function roomCondPush_(row, entry) {
  var hist = billInvParse_(row ? row.history : '', []);
  if (!Array.isArray(hist)) hist = [];
  hist.push(entry);
  return JSON.stringify(hist.length > ROOM_COND_HISTORY_MAX ? hist.slice(hist.length - ROOM_COND_HISTORY_MAX) : hist);
}

/** ตรวจรายการที่ส่งมาบันทึก → [{label, present, ok, note, photos}] */
function roomCondCleanItems_(v) {
  var list = Array.isArray(v) ? v : billInvParse_(v, null);
  if (!Array.isArray(list) || !list.length) throw new Error('บันทึกสภาพห้อง: ต้องมีรายการอย่างน้อย 1 รายการ');
  if (list.length > ROOM_COND_ITEMS_MAX) throw new Error('บันทึกสภาพห้อง: มีได้ไม่เกิน ' + ROOM_COND_ITEMS_MAX + ' รายการ');
  var out = [], seen = {};
  list.forEach(function (x, i) {
    x = x || {};
    var label = billCleanText_(x.label, 'รายการที่ ' + (i + 1) + ' ชื่อ', ROOM_COND_LABEL_MAX, true);
    if (seen[label]) throw new Error('บันทึกสภาพห้อง: รายการ "' + label + '" ซ้ำกัน');
    seen[label] = true;
    var photos = Array.isArray(x.photos) ? x.photos : [];
    if (photos.length > ROOM_COND_PHOTOS_MAX) throw new Error(label + ': แนบรูปได้ไม่เกิน ' + ROOM_COND_PHOTOS_MAX + ' รูป');
    photos = photos.map(function (p) {
      p = String(p === null || p === undefined ? '' : p).trim();
      if (!ROOM_COND_PHOTO_RE.test(p)) throw new Error(label + ': รหัสรูปไม่ถูกต้อง');
      return p;
    });
    out.push({
      label: label, present: x.present === true || x.present === 'true', ok: x.ok === true || x.ok === 'true',
      note: billCleanText_(x.note, label + ' หมายเหตุ', ROOM_COND_NOTE_MAX, false), photos: photos
    });
  });
  return out;
}

function roomCondView_(r, canEdit) {
  var items = billInvParse_(r.items, []);
  if (!Array.isArray(items)) items = [];
  if (!canEdit) items = items.map(function (x) { return { label: x.label, present: x.present === true, ok: x.ok === true, note: x.note || '', photos: [] }; });
  return {
    id: r.id, tenancyId: String(r.tenancyId), room: String(r.room), phase: r.phase, items: items,
    recordedAt: String(r.recordedAt || ''), recordedBy: canEdit ? String(r.recordedBy || '') : '', updatedAt: String(r.updatedAt || '')
  };
}

function roomCondFind_(tenancyId, phase) {
  return readRows_(SHEETS.ROOM_CONDITIONS).filter(function (r) { return String(r.tenancyId) === String(tenancyId) && r.phase === phase; })[0] || null;
}

function roomCondPhase_(v) {
  var ph = String(v === undefined || v === null || v === '' ? 'in' : v).trim();
  if (ROOM_COND_PHASES.indexOf(ph) < 0) throw new Error('ช่วงบันทึก: ต้องเป็น in หรือ out');
  return ph;
}

/**
 * p = { tenancyId, phase?: 'in'|'out', role } → { record|null, items (บันทึกจริงถ้ามี ไม่งั้นรายการกลางที่ยังไม่บันทึก), saved, room, tenant, header }
 * ผู้ดูอย่างเดียว: ไม่มีชื่อผู้เช่า/ผู้บันทึก/รูป/หัวเอกสาร
 */
function roomCondGet_(p) {
  requireBillHost_();
  p = p || {};
  var tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  var phase = roomCondPhase_(p.phase);
  var canEdit = roleRank_(p.role) >= roleRank_(ROLE.EDITOR);
  var rec = roomCondFind_(tn.id, phase);
  var view = rec ? roomCondView_(rec, canEdit) : null;
  var tenant = '';
  if (canEdit) { var t = findRow_(SHEETS.TENANTS, tn.tenantId); tenant = t ? String(t.name || '') : ''; }
  return {
    tenancyId: String(tn.id), room: String(tn.room), phase: phase, saved: !!rec, record: view,
    items: view ? view.items : roomCondBlank_(roomAssetItems_()),
    tenant: tenant, moveInDate: String(tn.moveInDate || ''), header: canEdit ? billDocHeader_(billBuildingValues_()) : null
  };
}

/** p = { tenancyId, phase?, items, expectUpdatedAt? (บังคับเมื่อแก้บันทึกที่มีอยู่), by, role } — ผู้แก้ไขขึ้นไป */
function roomCondSave_(p) {
  requireBillHost_();
  p = p || {};
  if (roleRank_(p.role) < roleRank_(ROLE.EDITOR)) throw new Error('บัญชีนี้เปิดดูได้อย่างเดียว จึงแก้ไขข้อมูลไม่ได้');
  var tn = findRow_(SHEETS.TENANCIES, String(p.tenancyId || ''));
  if (!tn) throw new Error('ไม่พบการเข้าพักนี้');
  var phase = roomCondPhase_(p.phase);
  var items = roomCondCleanItems_(p.items);
  var old = roomCondFind_(tn.id, phase);
  var nowIso = new Date().toISOString(), by = String(p.by || '');
  if (old) {
    if (p.expectUpdatedAt === undefined || p.expectUpdatedAt === null || String(p.expectUpdatedAt) === '') throw new Error('ต้องส่ง expectUpdatedAt (เวลาแก้ไขล่าสุดของบันทึกที่เห็นบนจอ) — โหลดบันทึกใหม่แล้วลองอีกครั้ง');
    if (String(p.expectUpdatedAt) !== String(old.updatedAt || '')) throw new Error('บันทึกนี้ถูกแก้ไขไปแล้วโดยผู้อื่น กรุณาโหลดใหม่ก่อนบันทึก');
  }
  var oldPhotos = {};
  if (old) (billInvParse_(old.items, []) || []).forEach(function (x) { (x.photos || []).forEach(function (r) { oldPhotos[r] = true; }); });
  var newPhotos = {};
  items.forEach(function (x) {
    x.photos.forEach(function (r) {
      if (newPhotos[r]) throw new Error('บันทึกสภาพห้อง: รูปเดียวกันถูกใช้ซ้ำ');
      newPhotos[r] = true;
      if (billBlobIsPrivate_(r)) throw new Error('รหัสรูปไม่ถูกต้อง (' + x.label + ')');   // รูปบัตรประชาชนห้ามไปโผล่ในบันทึกสภาพห้อง
      if (!oldPhotos[r] && !billBlobGet_(r)) throw new Error('ไม่พบรูปที่แนบ (' + x.label + ') — อัปโหลดใหม่');
    });
  });
  var saved;
  if (old) {
    saved = updateRow_(SHEETS.ROOM_CONDITIONS, old._row, Object.assign({}, old, {
      items: JSON.stringify(items), recordedBy: by, updatedAt: nowIso,
      history: roomCondPush_(old, { at: nowIso, by: by, action: 'แก้บันทึกสภาพห้อง', items: items.length })
    }));
  } else {
    saved = insertRow_(SHEETS.ROOM_CONDITIONS, {
      id: uid_('RCD'), tenancyId: String(tn.id), room: String(tn.room), phase: phase, items: JSON.stringify(items),
      recordedAt: nowIso, recordedBy: by, history: roomCondPush_(null, { at: nowIso, by: by, action: 'บันทึกสภาพห้อง', items: items.length }), updatedAt: nowIso
    });
  }
  Object.keys(oldPhotos).forEach(function (r) { if (!newPhotos[r]) { try { billBlobDelete_(r); } catch (e) { console.error('roomCond drop photo -> ' + e); } } });
  logActivity_('บันทึกสภาพห้อง', String(tn.room), phase + ' · ' + items.length + ' รายการ');
  return { record: roomCondView_(saved, true) };
}
