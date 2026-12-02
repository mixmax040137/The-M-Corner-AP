/** ตัวจำลอง Google Apps Script runtime สำหรับทดสอบตรรกะฝั่งเซิร์ฟเวอร์ด้วย Node */
const store = { props: {}, sheets: new Map(), files: new Map() };

function fmt(d, tz, pattern) {
  const p = n => String(n).padStart(2, '0');
  return pattern
    .replace('yyyy', d.getFullYear())
    .replace('MM', p(d.getMonth() + 1))
    .replace('dd', p(d.getDate()))
    .replace('HH', p(d.getHours()))
    .replace('mm', p(d.getMinutes()))
    .replace('ss', p(d.getSeconds()));
}

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sheet.cell(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  setValues(m) {
    m.forEach((row, i) => row.forEach((v, j) => this.sheet.set(this.r + i, this.c + j, v)));
    touched();
    return this;
  }
  setValue(v) { this.sheet.set(this.r, this.c, v); touched(); return this; }
  getValue() { return this.sheet.cell(this.r, this.c); }
  clearContent() {
    for (let i = 0; i < this.nr; i++)
      for (let j = 0; j < this.nc; j++) this.sheet.set(this.r + i, this.c + j, '');
    touched();
    return this;
  }
  setNumberFormat() { return this; } setDataValidation() { return this; }
  setWrap() { return this; } setFontWeight() { return this; }
  setBackground() { return this; } setFontColor() { return this; }
  setVerticalAlignment() { return this; }
}

/**
 * ของจริง Google Drive จะขยับ "เวลาแก้ไขล่าสุด" ทุกครั้งที่มีการเขียนลงชีต
 * ตัวจำลองก็ต้องทำแบบเดียวกัน ไม่งั้นจะทดสอบเรื่องรุ่นข้อมูลไม่ได้เลย
 * (บวกทีละ 1 มิลลิวินาที เพื่อให้เขียนติด ๆ กันแล้วค่ายังต่างกันแน่นอน)
 */
function touched() {
  const now = Date.now();
  const prev = store.lastUpdated ? store.lastUpdated.getTime() : 0;
  store.lastUpdated = new Date(Math.max(now, prev + 1));
}

/**
 * เลียนแบบชีตจริงที่แปลงข้อความเองตอนเขียน: "7/2569" → วันที่ 1 ก.ค. 2569, "2565" → ตัวเลข
 * ถ้ามี ' นำหน้า ชีตเก็บส่วนที่เหลือเป็นข้อความตรง ๆ (และไม่เก็บ ' ไว้)
 */
function sheetsCoerce(v) {
  if (typeof v !== 'string') return v;
  if (v.charAt(0) === "'") return v.slice(1);
  let m = v.match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return new Date(Number(m[2]), Number(m[1]) - 1, 1);
  if (/^\d+$/.test(v) && v.length < 15) return Number(v);   // ชีตจริงตัดเลข 0 ข้างหน้าทิ้งด้วย
  return v;
}

class Sheet {
  constructor(name) { this.name = name; this.data = []; }
  getName() { return this.name; }
  cell(r, c) { const row = this.data[r - 1]; const v = row ? row[c - 1] : ''; return v === undefined ? '' : v; }
  set(r, c, v) { v = sheetsCoerce(v); while (this.data.length < r) this.data.push([]); const row = this.data[r - 1]; while (row.length < c) row.push(''); row[c - 1] = v; }
  getRange(r, c, nr = 1, nc = 1) { return new Range(this, r, c, nr, nc); }
  getLastRow() { let last = 0; this.data.forEach((row, i) => { if (row && row.some(v => v !== '' && v != null)) last = i + 1; }); return last; }
  getLastColumn() { return Math.max(0, ...this.data.map(r => (r ? r.length : 0))); }
  getMaxRows() { return Math.max(1000, this.data.length + 1); }
  appendRow(vals) { const r = this.getLastRow() + 1; vals.forEach((v, j) => this.set(r, j + 1, v)); touched(); }
  deleteRow(r) { this.data.splice(r - 1, 1); touched(); }
  setFrozenRows() { return this; } setColumnWidth() { return this; }
  copyTo(dest) { let nm = 'Copy of ' + this.name; const sh = { getName: () => nm, setName: n => { nm = n; return sh; } }; dest._add(sh); return sh; }
}

const spreadsheet = {
  getId: () => 'MOCK_SS',
  getUrl: () => 'https://docs.google.com/spreadsheets/d/MOCK_SS/edit',
  getOwner: () => ({ getEmail: () => 'owner@example.com' }),
  getSheets: () => Array.from(store.sheets.values()),
  getSheetByName: n => store.sheets.get(n) || null,
  insertSheet: n => { const s = new Sheet(n); store.sheets.set(n, s); return s; },
  deleteSheet: sh => { store.sheets.delete(sh.getName ? sh.getName() : String(sh)); },
  getSheets: () => Array.from(store.sheets.values())
};

global.SpreadsheetApp = {
  getActiveSpreadsheet: () => spreadsheet,
  openById: () => spreadsheet,
  newDataValidation: () => ({ requireValueInList: () => ({ setAllowInvalid: () => ({ build: () => ({}) }) }) }),
  getUi: () => { throw new Error('no ui'); }
  , flush: () => {}
  // ไฟล์ชีตใหม่ (ใช้ตอนทำสำเนาก่อนย้ายข้อมูล) — จดชื่อไฟล์และแผ่นที่ถูกคัดลอกเข้าไป
  , create: name => {
    const copy = { name, sheets: [{ getName: () => 'Sheet1' }] };
    (store.copies = store.copies || []).push(name);
    (store.copyDetail = store.copyDetail || []).push(copy);
    return {
      getId: () => 'COPY_' + name, getName: () => name,
      getSheets: () => copy.sheets.slice(),
      deleteSheet: sh => { copy.sheets = copy.sheets.filter(x => x !== sh); },
      _add: sh => { copy.sheets.push(sh); }
    };
  }
};
global.PropertiesService = {
  getScriptProperties: () => ({
    getProperty: k => (k in store.props ? store.props[k] : null),
    setProperty: (k, v) => { store.props[k] = v; },
    deleteProperty: k => { delete store.props[k]; }
  })
};
const crypto = require('crypto');
global.Utilities = {
  formatDate: fmt,
  formatString: (f, ...a) => { let i = 0; return f.replace(/%s/g, () => a[i++]); },
  base64Decode: s => Buffer.from(s, 'base64'),
  base64Encode: b => Buffer.from(b).toString('base64'),
  DigestAlgorithm: { SHA_256: 'sha256' },
  Charset: { UTF_8: 'utf8' },
  // Apps Script คืน byte แบบมีเครื่องหมาย (-128..127) ต้องเลียนแบบให้เหมือน
  computeDigest: (algo, text) =>
    Array.from(crypto.createHash(algo).update(String(text), 'utf8').digest())
         .map(b => (b > 127 ? b - 256 : b)),
  getUuid: () => crypto.randomUUID(),
  newBlob: (b, m, n) => ({
    b, m, n,
    getDataAsString: (cs) => Buffer.from(b).toString(cs ? String(cs).toLowerCase().replace('-', '') : 'utf8'),
    getBytes: () => b, getName: () => n, getContentType: () => m
  })
};
let fileSeq = 0;
store.folders = new Map();          // ชื่อโฟลเดอร์ -> รายชื่อไฟล์ข้างใน
const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
const mkFile = (name, folderName, parent, blob) => {
  const id = 'FILE' + (++fileSeq).toString().padStart(20, '0');
  const created = new Date(Date.now() + fileSeq * 1000);
  const f = {
    getId: () => id, getName: () => name, getMimeType: () => (blob && blob.m) || 'application/json', _blob: blob,
    getUrl: () => 'https://drive.google.com/file/d/' + id + '/view',
    getSize: () => (blob && blob.b ? blob.b.length : 2048), getDateCreated: () => created,
    getLastUpdated: () => store.lastUpdated || created,
    setSharing: () => f,
    getParents: () => iter(parent ? [parent] : []),
    getBlob: () => Utilities.newBlob(Buffer.from('mock'), 'image/jpeg', name),
    setTrashed: () => {
      const list = store.folders.get(folderName) || [];
      store.folders.set(folderName, list.filter(x => x !== f));
      return f;
    }
  };
  store.files.set(id, f);
  if (folderName) {
    const list = store.folders.get(folderName) || [];
    list.push(f); store.folders.set(folderName, list);
  }
  return f;
};
// โฟลเดอร์จำพ่อแม่ของตัวเองไว้ ระบบจะได้ไล่ตรวจได้ว่าไฟล์อยู่ในโฟลเดอร์ของระบบจริงไหม
const mkFolder = (name, parent) => { const me = {
  getId: () => 'FOLDER_' + name, getName: () => name,
  getUrl: () => 'https://drive.google.com/drive/folders/FOLDER_' + name,
  getParents: () => iter(parent ? [parent] : []),
  getFoldersByName: n => ({ hasNext: () => true, next: () => mkFolder(n, me) }),
  createFolder: n => mkFolder(n, me),
  createFile: blob => mkFile(blob.n, name, me, blob),
  getFilesByName: n => { const list = (store.folders.get(name) || []).filter(f => f.getName() === n); let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; },
  getFiles: () => {
    const list = (store.folders.get(name) || []).slice();
    let i = 0;
    return { hasNext: () => i < list.length, next: () => list[i++] };
  }
}; return me; };
global.DriveApp = {
  Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
  getFolderById: () => mkFolder('root'),
  getFoldersByName: () => ({ hasNext: () => true, next: () => mkFolder('root') }),
  createFolder: n => mkFolder(n),
  getFileById: (id) => store.files.get(id) || ({
    getLastUpdated: () => store.lastUpdated || new Date('2026-08-31T06:00:00Z'),
    getId: () => 'MOCK_SS',
    setTrashed: () => true,
    getBlob: () => Utilities.newBlob(Buffer.from(''), 'image/jpeg', 'mock.jpg'),
    makeCopy: (name, folder) => { (store.copies = store.copies || []).push(name); return { getName: () => name, getUrl: () => 'https://mock/copy' }; }
  })
};
// ล็อกของสคริปต์ — จดว่าถูกเรียกและคืนเสมอ (ทดสอบได้ว่าโค้ดคืนล็อกทุกครั้ง แม้เกิด error)
store.locks = { held: 0, taken: 0 };
global.LockService = {
  getScriptLock: () => ({
    waitLock: () => { store.locks.held++; store.locks.taken++; },
    tryLock: () => { store.locks.held++; store.locks.taken++; return true; },
    releaseLock: () => { if (store.locks.held > 0) store.locks.held--; }
  })
};
global.Session = {
  getActiveUser: () => ({ getEmail: () => 'owner@example.com' }),
  getEffectiveUser: () => ({ getEmail: () => 'owner@example.com' })
};
global.MailApp = { sendEmail: o => { store.lastMail = o; } };
const chain = () => {
  const o = {};
  ['timeBased','onWeekDay','atHour','everyDays','everyMinutes','inTimezone','forSpreadsheet','onEdit','onChange'].forEach(k => { o[k] = () => chain(); });
  o.create = () => {};
  return o;
};
global.ScriptApp = {
  getProjectTriggers: () => [], deleteTrigger: () => {},
  newTrigger: () => chain(),
  WeekDay: { MONDAY: 1 },
  getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/MOCK/exec' }),
  getOAuthToken: () => 'mock-oauth-token'
};
store.fetches = [];
global.UrlFetchApp = {
  fetch: (url, opts) => {
    store.fetches.push({ url, opts });
    // ปลอมการอัปโหลดเพื่อ OCR ของ Drive: ครั้งแรกคืน metadata ครั้งถัดไปคืนข้อความ
    if (String(url).indexOf('upload/drive') >= 0) {
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({
          id: 'OCRTMP', exportLinks: { 'text/plain': 'https://mock/export' }
        })
      };
    }
    return { getResponseCode: () => 200, getContentText: () => store.ocrText || '' };
  }
};
const htmlOut = (content) => ({
  getContent: () => content,
  setTitle() { return this; }, setFaviconUrl() { return this; },
  addMetaTag() { return this; }, setXFrameOptionsMode() { return this; }
});
global.ContentService = {
  MimeType: { JSON: 'application/json' },
  createTextOutput: (text) => ({ text, setMimeType() { return this; }, getContent() { return text; } })
};
global.HtmlService = {
  // เก็บค่าที่ถูกใส่ลง template ไว้ใน store เพื่อให้เทสต์ตรวจได้ว่า doGet ส่งอะไรไปหน้าเว็บ
  createTemplateFromFile: (name) => {
    const t = { evaluate: () => { store.lastTemplate = Object.assign({ _file: name }, t); return htmlOut('<template>'); } };
    return t;
  },
  createHtmlOutputFromFile: () => htmlOut(''),
  createHtmlOutput: (c) => htmlOut(c),
  XFrameOptionsMode: { ALLOWALL: 1 }
};

module.exports = { store, sheetsCoerce };
