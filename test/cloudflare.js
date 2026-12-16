/**
 * cloudflare.js — ทดสอบระบบฝั่ง Cloudflare (Durable Object + SQLite) คู่กับ Apps Script
 *
 * ฝั่ง Cloudflare  ใช้ server.js ตัวจริง บนฐานข้อมูล SQLite ของ Node (node:sqlite) แทนของ Cloudflare
 * ฝั่ง Apps Script ใช้โค้ด src/*.gs ตัวจริง บนตัวจำลอง test/mock-gas.js (แยกโลกกันด้วย vm)
 * ทั้งสองฝั่งคุยกันผ่านเส้นทางจริง: Cloudflare → doPost ของ Apps Script, Apps Script → /sync/apply
 *
 * รัน: node cloudflare/build.js && node test/cloudflare.js
 */
process.env.TZ = 'Asia/Bangkok';   // Apps Script ตั้งเขตเวลาของสคริปต์เป็นไทย — ตัวจำลองต้องเหมือนกัน
const fs = require('fs'), path = require('path'), vm = require('vm');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

process.removeAllListeners('warning');   // ไม่ต้องโชว์คำเตือน "SQLite ยังทดลองอยู่"

let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = want === undefined ? !!got : JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '\n      ได้: ' + JSON.stringify(got) + '\n      ควรได้: ' + JSON.stringify(want)); }
}
const section = t => console.log('\n── ' + t + ' ──');
const clone = v => JSON.parse(JSON.stringify(v));

/* ------------------------------------------------------------------ */
/*  Apps Script จำลอง (โลกแยก)                                         */
/* ------------------------------------------------------------------ */
const GAS_URL = 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTESTTEST/exec';
const GAS_URL2 = 'https://script.google.com/macros/s/AKfycbOTHEROTHEROTHEROTHEROTHER/exec';   // Apps Script อีกชุด (ทดสอบย้ายไป Drive ใหม่) — ตอบเหมือนชุดเดิม
const CF_ORIGIN = 'https://mcorner.example.workers.dev';
const net = { gasDown: false, cfDown: false, gasCalls: 0, cfCalls: 0 };

function makeGas() {
  const sandbox = { console, require, Buffer, module: { exports: {} }, setTimeout, clearTimeout };
  sandbox.global = sandbox;
  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, 'mock-gas.js'), 'utf8'), ctx, { filename: 'mock-gas.js' });
  const runSrc = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');
  const order = eval(runSrc.match(/const order = (\[[\s\S]*?\]);/)[1]);
  order.forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), ctx, { filename: f }));
  vm.runInContext('QUIET_ = true;', ctx);
  return ctx;
}
const gas = makeGas();
const G = code => vm.runInContext(code, gas);
G('setupSystem(); seedHistoricalData();');

// Apps Script → Cloudflare: UrlFetchApp ของจริงเป็นแบบรอผลในตัว — เรียก Durable Object ตรง ๆ แบบเดียวกัน
let cf = null;
const gasMockFetch = gas.UrlFetchApp;   // ตัวจำลองเดิม (รวมการอ่านรูปผ่าน Drive)
gas.UrlFetchApp = {
  fetch(url, opts) {
    if (String(url).indexOf(CF_ORIGIN) !== 0) return gasMockFetch.fetch(url, opts);
    net.cfCalls++;
    if (net.cfDown || !cf) throw new Error('Address unavailable: ' + url);
    const body = JSON.parse(opts.payload);
    const res = cf.handleSyncApply(body);
    if (net.cfReplyLost) throw new Error('Timeout: ' + url);   // Cloudflare ทำแล้ว แต่คำตอบหายระหว่างทาง
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(res) };
  }
};

// LINE ปลอม: api.line.me / api-data.line.me (ห้ามยิงของจริงเด็ดขาด) — บันทึกทุกคำขอ จำลอง 4xx/5xx/429 ได้
const line = { calls: [], secret: '0123456789abcdef0123456789abcdef', token: 'FAKE_LINE_TOKEN_' + 'a'.repeat(60), pushMode: 'ok', usage: 12, quotaDown: false, quotaType: 'limited', webhookTestFail: false, profileName: 'ผู้ดูแลทดสอบ' };
function lineMock(url, init) {
  const u = new URL(String(url)), method = (init && init.method) || 'GET', h = Object.assign({}, init && init.headers);
  const auth = String(h.Authorization || h.authorization || '');
  const body = init && init.body ? JSON.parse(init.body) : null;
  line.calls.push({ host: u.host, path: u.pathname, method, auth, body, retryKey: h['X-Line-Retry-Key'] || '' });
  const out = (status, obj) => new Response(JSON.stringify(obj || {}), { status, headers: { 'Content-Type': 'application/json' } });
  if (auth !== 'Bearer ' + line.token) return out(401, { message: 'Authentication failed. Confirm that the access token in the authorization header is valid.' });
  const p = u.pathname;
  if (p === '/v2/bot/info') return out(200, { userId: 'Ubotfake00000000000000000000000000', basicId: '@mcornertest', displayName: 'M Corner Test', chatMode: 'chat' });
  if (p === '/v2/bot/message/quota') return line.quotaDown ? out(500, { message: 'down' }) : out(200, line.quotaType === 'none' ? { type: 'none' } : { type: 'limited', value: 300 });
  if (p === '/v2/bot/message/quota/consumption') return line.quotaDown ? out(500, { message: 'down' }) : out(200, { totalUsage: line.usage });
  if (p === '/v2/bot/channel/webhook/endpoint') return out(200, {});
  if (p === '/v2/bot/channel/webhook/test') return out(200, line.webhookTestFail ? { success: false, timestamp: '2026-12-16T00:00:00Z', statusCode: 404, reason: 'COULD_NOT_CONNECT', detail: '404' } : { success: true, timestamp: '2026-12-16T00:00:00Z', statusCode: 200, reason: 'OK', detail: '200' });
  if (p.indexOf('/v2/bot/profile/') === 0) return out(200, { userId: p.slice(16), displayName: line.profileName });
  if (/^\/v2\/bot\/message\/\d+\/content$/.test(p)) {      // ดึงรูปที่ผู้เช่าส่งมา (3e) — line.content ตั้งโหมด/ชนิด/ไบต์ได้
    const c = line.content || { mode: 'fail' };
    if (c.mode === 'fail') return out(404, { message: 'not found' });
    if (c.mode === 'big') {                                     // สตรีมเกิน 10 MB ไม่มี content-length
      let n = 0; const chunk = new Uint8Array(1024 * 1024).fill(7);
      return new Response(new ReadableStream({ pull(ctl) { if (n++ > 11) ctl.close(); else ctl.enqueue(chunk); } }), { status: 200, headers: { 'Content-Type': c.mime || 'image/jpeg' } });
    }
    return new Response(c.bytes, { status: 200, headers: { 'Content-Type': c.mime } });
  }
  if (p === '/v2/bot/message/reply') return out(200, {});
  if (p === '/v2/bot/message/push') {
    if (line.pushMode === 'ok') return out(200, { sentMessages: [{ id: 'sm1' }] });
    if (line.pushMode === '429m') return out(429, { message: 'You have reached your monthly limit.' });
    const code = { '400': 400, '401': 401, '409': 409, '429': 429, '500': 500 }[line.pushMode] || 500;
    return out(code, { message: 'mock ' + code });
  }
  return out(404, { message: 'not found' });
}

// Cloudflare → Apps Script: fetch ไปที่ /exec = doPost
const realFetch = global.fetch;
global.fetch = async (url, init) => {
  if (/^https:\/\/api(-data)?\.line\.me\//.test(String(url))) return lineMock(url, init);
  if (String(url) === GAS_URL || String(url) === GAS_URL2) {
    net.gasCalls++;
    if (net.gasDown) throw new TypeError('fetch failed');
    const req = JSON.parse(init.body);
    if (req.op === 'billBackup') {
      (net.bbk = net.bbk || []).push({ kind: req.kind, n: (req.images || []).length, ids: (req.images || []).map(x => x.id), b64: (req.images || []).reduce((a, x) => a + x.data.length, 0), name: req.name, leak: /PID-/.test(init.body) });
      if (net.oldGas) return new Response(JSON.stringify({ ok: false, error: 'ไม่รู้จักคำสั่ง: billBackup' }), { status: 200 });   // Apps Script รุ่นเก่าตอบแบบนี้
    }
    if (net.exportFail && req.op === 'export') return new Response(JSON.stringify({ ok: false, error: 'หมดเวลา' }), { status: 200 });
    let sendBody = init.body, badFailed = [];
    if (net.badImg && req.op === 'billBackup' && req.kind === 'images') {   // รูปบางรูป Apps Script เขียนลง Drive ไม่ได้
      badFailed = req.images.filter(i => net.badImg.has(i.id)).map(i => ({ id: i.id, error: 'เขียนไฟล์ไม่ได้' }));
      sendBody = JSON.stringify(Object.assign({}, req, { images: req.images.filter(i => !net.badImg.has(i.id)) }));
    }
    const out = gas.doPost({ postData: { contents: sendBody } });
    if (net.gasReplyLost && req.op === 'apply') throw new DOMException('The operation timed out.', 'TimeoutError');
    let text = out.text;
    if (badFailed.length) { const j = JSON.parse(text); j.failed = (j.failed || []).concat(badFailed); text = JSON.stringify(j); }
    if (net.exportCorrupt && req.op === 'export') { const j = JSON.parse(text); j.sheets.Purchases.push(null); text = JSON.stringify(j); }
    return new Response(text, { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(url, init);
};

/* ------------------------------------------------------------------ */
/*  Cloudflare: Durable Object ตัวจริงบน SQLite ของ Node                */
/* ------------------------------------------------------------------ */
function sqlOn(db) {
  const stmts = new Map();
  const cursor = rows => ({ toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() });
  return {
    exec(q, ...b) {
      if (!b.length && /;\s*\S/.test(q.trim())) { db.exec(q); return cursor([]); }
      let st = stmts.get(q);
      if (!st) { st = db.prepare(q); stmts.set(q, st); }
      if (/^\s*SELECT/i.test(q)) return cursor(st.all(...b).map(r => Object.assign({}, r)));
      st.run(...b);
      return cursor([]);
    }
  };
}
function makeCtx(db) {
  const st = { alarm: null };
  const bg = [];
  const sql = sqlOn(db);
  return {
    bg, st,
    storage: {
      sql,
      transactionSync(fn) {
        db.exec('BEGIN');
        try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
      },
      getAlarm: async () => st.alarm,
      setAlarm: async t => { st.alarm = t; },
      deleteAlarm: async () => { st.alarm = null; }
    },
    waitUntil: p => bg.push(p)
  };
}

(async () => {
  const { MCornerAP } = await import(require('url').pathToFileURL(path.join(ROOT, 'cloudflare', 'server.mjs')).href);
  const dbFile = path.join(require('os').tmpdir(), 'mcorner-cf-test-' + process.pid + '.sqlite');
  try { fs.unlinkSync(dbFile); } catch (e) { /* ไม่มีก็ได้ */ }
  let db = new DatabaseSync(dbFile);
  let ctx = makeCtx(db);
  cf = new MCornerAP(ctx, {});
  const settle = async () => { for (let i = 0; i < 5; i++) { const b = ctx.bg.splice(0); await Promise.all(b); if (cf.delivering) await cf.delivering; } };

  const req = (p, body, method) => cf.fetch(new Request(CF_ORIGIN + p, body === undefined && method !== 'POST'
    ? { method: method || 'GET' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }));
  const post = async (p, body) => (await req(p, body)).json();
  const capi = async (action, payload) => { const r = await post('/api', { action, payload }); await settle(); return r; };
  const gapi = (action, payload) => clone(gas.api(action, payload));
  const adminKey = G("getSetting_('admin_token', '')");
  const gasRows = name => clone(G('readRows_(' + JSON.stringify(name) + ')')).map(r => { delete r._row; return r; });
  const cfRows = name => clone(cf.app.readRows(name)).map(r => { delete r._row; return r; });
  const S = clone(G('SHEETS'));

  /* ================================================================ */
  section('1. ก่อนเชื่อม');
  let r = await req('/');
  check('ยังไม่เชื่อม เปิดหน้าแรกพาไป /setup', [r.status, r.headers.get('location')], [302, CF_ORIGIN + '/setup']);
  check('หน้า /setup เปิดได้', (await (await req('/setup')).text()).indexOf('เชื่อมต่อและย้ายข้อมูล') > 0, true);
  check('ยังไม่เชื่อม เรียก /api ไม่ได้', (await post('/api', { action: 'app.bootstrap', payload: {} })).ok, false);
  check('ไอคอน PWA ส่งเป็น PNG', (await req('/icon-192.png')).headers.get('content-type'), 'image/png');
  check('manifest มีไอคอน 512', JSON.parse(await (await req('/manifest.webmanifest')).text()).icons.some(i => i.sizes === '512x512'), true);
  check('ลิงก์ Apps Script ผิดรูปแบบ ไม่ยอม', (await post('/setup/pair', { gasUrl: 'https://evil.example/exec', adminKey })).ok, false);
  check('กุญแจกู้ระบบผิด ไม่ยอม', (await post('/setup/pair', { gasUrl: GAS_URL, adminKey: 'wrong-key-xxxxxxxx' })).error, 'กุญแจกู้ระบบไม่ถูกต้อง');
  check('ยังไม่เชื่อม เพราะกุญแจผิด', (await post('/setup/status', {})).paired, false);

  /* ================================================================ */
  section('2. เชื่อมต่อและย้ายข้อมูล');
  r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
  check('เชื่อมสำเร็จ', r.ok, true);
  if (!r.ok) console.log(r);
  const names = Object.keys(S).map(k => S[k]).filter(n => n !== S.SESSIONS && !/^Bill/.test(n));   // ตาราง Bill* ไม่ซิงก์ — อย่าอ่านฝั่ง Apps Script (อ่านแล้วมันสร้างชีตให้)
  names.filter(n => n !== S.LOG).forEach(n => check('ย้ายครบ: ' + n + ' (' + gasRows(n).length + ' แถว)', cfRows(n), gasRows(n)));
  check('Apps Script จดรหัสลับและที่อยู่ Cloudflare', [!!G("props_().getProperty('SYNC_SECRET')"), G("props_().getProperty('CF_URL')")], [true, CF_ORIGIN]);
  check('ไม่มีอะไรค้างส่งหลังย้าย', cf.store.outboxCount(), 0);
  let v = await post('/setup/verify', { adminKey });
  check('ตรวจแล้วตรงกันทุกแผ่น', v.ok && v.sheets.every(s => s.same), true);
  check('ตัวเลขบนหน้าระบบตรงกันทุกตัว (' + (v.figures || []).length + ' ชุด)', v.ok && v.figures.every(f => f.same), true);
  check('ยอดหนี้หลักชำระแล้วตรงกัน 5,049,654', [Math.round(v.headline.cf.mainPaid), Math.round(v.headline.gas.mainPaid)], [5049654, 5049654]);
  check('กุญแจผิดตรวจไม่ได้', (await post('/setup/verify', { adminKey: 'nope' })).ok, false);
  check('วางลิงก์กู้ระบบทั้งเส้นแทนกุญแจได้', (await post('/setup/verify', { adminKey: '  ' + GAS_URL + '?key=' + adminKey + '  ' })).ok, true);

  /* ================================================================ */
  section('3. หน้าเว็บและล็อกอินบน Cloudflare');
  r = await req('/?key=' + adminKey);
  let page = await r.text();
  check('หน้าระบบเปิดได้', r.status, 200);
  check('ฝังกุญแจและสิทธิ์ผู้ดูแลลงหน้า', page.indexOf('var USER_ROLE  = "ผู้ดูแล"') > 0 && page.indexOf(adminKey) > 0, true);
  check('ไม่มีแท็ก template ค้าง', /<\?/.test(page), false);
  check('มี manifest + service worker', page.indexOf('/manifest.webmanifest') > 0 && page.indexOf("register('/sw.js')") > 0, true);
  check('ห้ามฝังในเว็บอื่น + ไม่ส่ง referrer', [r.headers.get('x-frame-options'), r.headers.get('referrer-policy')], ['DENY', 'no-referrer']);
  page = await (await req('/?key=<script>alert(1)</script>')).text();
  check('กุญแจแปลก ๆ ถูกกรองก่อนฝังลงหน้า', page.indexOf('<script>alert(1)') < 0 && page.indexOf('var USER_ROLE  = "none"') > 0, true);

  gapi('user.save', { _key: adminKey, record: { username: 'owner', name: 'เจ้าของ', role: 'ผู้ดูแล', password: 'Owner#2026pass' } });
  gapi('user.save', { _key: adminKey, record: { username: 'viewer', name: 'คนดู', role: 'ดูอย่างเดียว', password: 'Viewer#2026pass' } });
  gapi('user.save', { _key: adminKey, record: { username: 'editor', name: 'คนแก้', role: 'แก้ไขได้', password: 'Editor#2026pass' } });
  check('บัญชีที่สร้างใน Apps Script มาถึง Cloudflare ทันที', cfRows(S.USERS).map(u => u.username).sort(), gasRows(S.USERS).map(u => u.username).sort());
  let login = await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' });
  check('รหัสผ่านที่ตั้งใน Apps Script ล็อกอินบน Cloudflare ได้ (SHA-256 ตรงกันทุกบิต)', login.ok, true);
  const ses = login.ok ? login.data.session : '';
  check('รหัสผ่านผิดล็อกอินไม่ได้', (await capi('auth.login', { username: 'owner', password: 'wrong-pass' })).ok, false);
  const vses = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
  const eses = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
  check('การเข้าใช้งาน (Sessions) ไม่ข้ามไปอีกฝั่ง', gasRows(S.SESSIONS).some(x => JSON.stringify(x).indexOf(ses) >= 0), false);
  let boot = await capi('app.bootstrap', { _session: ses });
  check('bootstrap บน Cloudflare', [boot.ok, boot.data && boot.data.isAdmin, boot.data && boot.data.rooms.length], [true, true, 24]);
  check('bootstrap บน Cloudflare เปิดเมนูตั้งค่าบิล (billSettings)', boot.data && boot.data.billSettings, true);
  check('ลิงก์แชร์ชี้มาที่ Cloudflare', ((await capi('share.links', { _session: ses })).data || {}).viewUrl.indexOf(CF_ORIGIN + '?key=') === 0, true);
  check('ไม่ล็อกอินเรียกข้อมูลไม่ได้', (await capi('debt.summary', {})).needLogin, true);

  /* ================================================================ */
  section('4. ทุกคำสั่งอ่านข้อมูล: ผลตรงกับ Apps Script ทุกตัวอักษร');
  const gses = gapi('auth.login', { username: 'owner', password: 'Owner#2026pass' }).data.session;
  const year = new Date().getFullYear();
  const reads = [
    ['app.dashboard', { year }], ['app.dashboard', { year: 2025 }], ['calendar.month', { ym: year + '-03' }],
    ['debt.summary', { ledger: 'หนี้หลัก', year: 'all' }], ['debt.summary', { ledger: 'หนี้รอง', year: 2025 }],
    ['debt.overview', {}], ['debt.payments', { ledger: 'หนี้หลัก', year: 'all' }], ['debt.list', { ledger: 'หนี้หลัก' }],
    ['purchase.summary', { year: 2025 }], ['purchase.list', { year: 'all' }], ['purchase.expiring', { days: 400 }],
    ['ac.matrix', { year }], ['ac.list', { year: 'all' }], ['repair.matrix', { year }], ['repair.list', { year: 'all' }],
    ['building.summary', { year }], ['building.list', { year: 'all' }], ['room.list', {}], ['room.profile', { room: '201' }],
    ['asset.list', {}], ['finance.summary', { year: 2025 }], ['finance.list', { year: 'all' }],
    ['report.costPerRoom', { year: 2025 }], ['report.upcoming', { days: 90 }], ['app.search', { q: 'แอร์' }],
    ['notify.digest', {}], ['backup.csv', { sheet: S.PURCHASES }], ['user.list', {}]
  ];
  const strip = o => JSON.parse(JSON.stringify(o, (k, val) => (k === '_row' || k === 'exportedAt' ? undefined : val)));
  for (const [action, p] of reads) {
    const a = await capi(action, Object.assign({ _session: ses }, p));
    const b = gapi(action, Object.assign({ _session: gses }, p));
    check(action + ' ' + JSON.stringify(p), [a.ok, strip(a.data)], [b.ok, strip(b.data)]);
  }

  /* ================================================================ */
  section('5. แก้บน Cloudflare → ถึง Apps Script ทันที');
  const calls0 = net.gasCalls;
  let sv = await capi('purchase.save', { _session: ses, record: { buyDate: '2026-11-20', item: 'หลอดไฟ LED ทดสอบซิงก์', qty: 4, price: 89, category: 'เครื่องใช้ไฟฟ้า', shop: 'ร้านทดสอบ' } });
  check('บันทึกบน Cloudflare สำเร็จ', sv.ok, true);
  const pid = sv.data && sv.data.id;
  check('ส่งไป Apps Script แล้ว (ไม่ต้องรอ)', net.gasCalls > calls0, true);
  check('Apps Script มีรายการใหม่', gasRows(S.PURCHASES).some(x => x.id === pid && x.item === 'หลอดไฟ LED ทดสอบซิงก์'), true);
  check('แถวตรงกันทุกช่อง', gasRows(S.PURCHASES).find(x => x.id === pid), cfRows(S.PURCHASES).find(x => x.id === pid));
  check('ประวัติการแก้ไขไปถึงด้วย', gasRows(S.LOG).slice(-3).some(l => JSON.stringify(l).indexOf('หลอดไฟ LED ทดสอบซิงก์') >= 0), true);
  check('คิวว่าง', cf.store.outboxCount(), 0);
  sv = await capi('purchase.save', { _session: ses, record: Object.assign({}, cfRows(S.PURCHASES).find(x => x.id === pid), { price: 95 }) });
  check('แก้ราคาบน Cloudflare → Apps Script เห็นราคาใหม่', gasRows(S.PURCHASES).find(x => x.id === pid).price, 95);
  await capi('purchase.delete', { _session: ses, id: pid });
  check('ลบบน Cloudflare → Apps Script ลบตาม', gasRows(S.PURCHASES).some(x => x.id === pid), false);
  check('คนดูอย่างเดียวแก้บน Cloudflare ไม่ได้', (await capi('purchase.save', { _session: vses, record: { buyDate: '2026-11-20', item: 'x', price: 1 } })).ok, false);

  /* ================================================================ */
  section('6. แก้บน Apps Script → ถึง Cloudflare ทันที');
  const fin = gapi('finance.save', { _session: gses, record: { date: '2026-11-01', kind: 'ค่าไฟฟ้า', amount: 4321.5, note: 'จากฝั่ง Apps Script' } });
  check('บันทึกบน Apps Script สำเร็จ', fin.ok, true);
  check('Cloudflare มีรายการเดียวกันแล้ว', cfRows(S.FINANCE).find(x => x.id === fin.data.id), gasRows(S.FINANCE).find(x => x.id === fin.data.id));
  const ver0 = (await capi('app.version', { _session: ses })).data.version;
  gapi('finance.save', { _session: gses, record: Object.assign({}, gasRows(S.FINANCE).find(x => x.id === fin.data.id), { amount: 5000 }) });
  check('แก้บน Apps Script → ยอดบน Cloudflare เปลี่ยน', cfRows(S.FINANCE).find(x => x.id === fin.data.id).amount, 5000);
  check('รุ่นข้อมูลบน Cloudflare ขยับ (หน้าเว็บที่เปิดค้างโหลดใหม่เอง)', (await capi('app.version', { _session: ses })).data.version > ver0, true);
  gapi('finance.delete', { _session: gses, id: fin.data.id });
  check('ลบบน Apps Script → Cloudflare ลบตาม', cfRows(S.FINANCE).some(x => x.id === fin.data.id), false);
  check('Cloudflare ไม่ส่งของที่รับมากลับไปซ้ำ', cf.store.outboxCount(), 0);
  const st1 = gapi('settings.save', { _session: gses, values: { building_name: 'The M Corner (ซิงก์)', theme: 'มืด' } });
  check('แก้ตั้งค่าบน Apps Script', st1.ok, true);
  check('ตั้งค่ามาถึง Cloudflare', ['building_name', 'theme'].map(k => cfRows(S.SETTINGS).find(x => x.key === k).value), ['The M Corner (ซิงก์)', 'มืด']);
  check('หน้าเว็บบน Cloudflare ใช้ธีมใหม่ทันที', (await (await req('/')).text()).indexOf('var INIT_THEME = "มืด"') > 0, true);
  const st2 = await capi('settings.save', { _session: ses, values: { building_name: 'แก้จาก Cloudflare' } });
  check('แก้ตั้งค่าบน Cloudflare → Apps Script เห็น', [st2.ok, gasRows(S.SETTINGS).find(x => x.key === 'building_name').value], [true, 'แก้จาก Cloudflare']);

  /* ================================================================ */
  section('7. อีกฝั่งล่ม → เก็บเข้าคิวแล้วส่งเองเมื่อกลับมา');
  net.gasDown = true;
  sv = await capi('purchase.save', { _session: ses, record: { buyDate: '2026-11-21', item: 'ระหว่าง Apps Script ล่ม', qty: 1, price: 500 } });
  check('Apps Script ล่ม ผู้ใช้บนตัวหลักยังบันทึกได้', sv.ok, true);
  const offId = sv.data.id;
  await capi('purchase.save', { _session: ses, record: Object.assign({}, cfRows(S.PURCHASES).find(x => x.id === offId), { price: 550 }) });
  check('ค้างในคิว', cf.store.outboxCount() > 0, true);
  check('ตั้ง alarm ลองใหม่ไว้', ctx.st.alarm > Date.now(), true);
  const stat = await post('/setup/status', { adminKey });
  check('หน้าสถานะบอกว่ามีค้างส่งและสาเหตุ', [stat.pending > 0, /ติดต่อ Apps Script ไม่ได้/.test(stat.lastError)], [true, true]);
  check('ระหว่างนี้ Apps Script ยังไม่มีรายการ', gasRows(S.PURCHASES).some(x => x.id === offId), false);
  net.gasDown = false;
  await cf.alarm(); await settle();
  check('กลับมาแล้ว alarm ส่งครบ คิวว่าง', cf.store.outboxCount(), 0);
  check('Apps Script ได้ค่าล่าสุด (550) ตามลำดับ', (gasRows(S.PURCHASES).find(x => x.id === offId) || {}).price, 550);

  net.cfDown = true;
  const g2 = gapi('purchase.save', { _session: gses, record: { buyDate: '2026-11-21', item: 'ระหว่าง Cloudflare ล่ม', qty: 2, price: 120 } });
  check('Cloudflare ล่ม Apps Script ยังบันทึกได้', g2.ok, true);
  check('Apps Script เก็บเข้าคิวไว้', clone(G('syncStatus_()')).pending > 0, true);
  net.cfDown = false;
  check('ตัวตั้งเวลา syncRetry ส่งที่ค้าง', G('syncRetry()'), 'ข้อมูลตรงกันแล้ว');
  check('Cloudflare ได้รายการแล้ว', cfRows(S.PURCHASES).some(x => x.id === g2.data.id), true);

  /* ================================================================ */
  section('8. แก้แถวเดียวกันพร้อมกันสองฝั่ง → ลงเอยตรงกัน');
  const base = cfRows(S.PURCHASES).find(x => x.id === offId);
  net.gasDown = true;
  await capi('purchase.save', { _session: ses, record: Object.assign({}, base, { note: 'แก้จาก Cloudflare (ก่อน)' }) });
  await new Promise(res => setTimeout(res, 5));
  gapi('purchase.save', { _session: gses, record: Object.assign({}, gasRows(S.PURCHASES).find(x => x.id === offId), { note: 'แก้จาก Apps Script (หลังสุด)' }) });
  check('Cloudflare รับค่าที่ใหม่กว่า', cfRows(S.PURCHASES).find(x => x.id === offId).note, 'แก้จาก Apps Script (หลังสุด)');
  net.gasDown = false;
  await cf.alarm(); await settle();
  check('สองฝั่งตรงกันหลังส่งค้าง (ค่าใหม่สุดชนะ)', [gasRows(S.PURCHASES).find(x => x.id === offId).note, cfRows(S.PURCHASES).find(x => x.id === offId).note],
    ['แก้จาก Apps Script (หลังสุด)', 'แก้จาก Apps Script (หลังสุด)']);

  // Cloudflare ใหม่กว่า แต่ของเก่าจาก Apps Script มาถึงทีหลัง
  net.cfDown = true;
  gapi('purchase.save', { _session: gses, record: Object.assign({}, gasRows(S.PURCHASES).find(x => x.id === offId), { note: 'Apps Script (เก่า ส่งช้า)' }) });
  net.cfDown = false;
  await new Promise(res => setTimeout(res, 5));
  net.gasDown = true;
  await capi('purchase.save', { _session: ses, record: Object.assign({}, cfRows(S.PURCHASES).find(x => x.id === offId), { note: 'Cloudflare (ใหม่สุด)' }) });
  net.gasDown = false;
  G('syncRetry()');
  check('ของเก่าที่มาช้าไม่ทับของใหม่บน Cloudflare', cfRows(S.PURCHASES).find(x => x.id === offId).note, 'Cloudflare (ใหม่สุด)');
  await cf.alarm(); await settle();
  check('Apps Script ถูกแก้ให้ตามค่าใหม่สุด', gasRows(S.PURCHASES).find(x => x.id === offId).note, 'Cloudflare (ใหม่สุด)');

  // ลบบน Cloudflare แล้วอีกฝั่งส่งทั้งแผ่น (เก่ากว่า) มา — แถวที่ลบต้องไม่ฟื้น
  net.gasDown = true;
  await capi('purchase.delete', { _session: ses, id: g2.data.id });
  net.gasDown = false;
  cf.handleSyncApply({ secret: G("props_().getProperty('SYNC_SECRET')"), ops: [{ s: S.PURCHASES, all: gasRows(S.PURCHASES), t: Date.now() - 60000 }] });
  check('แถวที่ลบไปแล้วไม่ฟื้นจากข้อมูลเก่า', cfRows(S.PURCHASES).some(x => x.id === g2.data.id), false);
  await cf.alarm(); await settle();
  check('และ Apps Script ลบตาม', gasRows(S.PURCHASES).some(x => x.id === g2.data.id), false);

  /* ================================================================ */
  section('9. พิมพ์แก้ใน Google Sheet โดยตรง');
  const sh = gas.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S.ROOMS);
  const roomCol = clone(G('SCHEMA'))[S.ROOMS].findIndex(c => c.key === 'note') + 1;
  sh.getRange(3, roomCol).setValue('พิมพ์ในชีตเอง');
  const roomKey = gasRows(S.ROOMS)[1].room;
  G('syncOnEdit')({ range: { getSheet: () => sh } });
  check('แก้ในชีต → Cloudflare เห็น', cfRows(S.ROOMS).find(x => x.room === roomKey).note, 'พิมพ์ในชีตเอง');
  const before = gasRows(S.PURCHASES).length;
  gas.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S.PURCHASES).deleteRow(5);
  G('syncOnChange')({ changeType: 'REMOVE_ROW', source: { getActiveSheet: () => gas.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S.PURCHASES) } });
  check('ลบแถวในชีต → Cloudflare ลบตาม', cfRows(S.PURCHASES).length, before - 1);

  /* ================================================================ */
  section('10. งานที่ใช้ Drive/อีเมล: Cloudflare ส่งต่อให้ Apps Script ทำ');
  const png = 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'cloudflare', 'web', 'icon-192.png')).toString('base64');
  let up = await capi('file.upload', { _session: eses, bucket: 'purchase', files: [{ name: 'slip.png', dataUrl: png }] });
  check('แนบไฟล์ผ่าน Cloudflare สำเร็จ (ไปเก็บใน Drive)', up.ok && up.data.length === 1 && !!up.data[0].id, true);
  check('คนดูอย่างเดียวแนบไฟล์ไม่ได้', (await capi('file.upload', { _session: vses, files: [{ name: 'a.png', dataUrl: png }] })).ok, false);
  check('ไม่ล็อกอินแนบไฟล์ไม่ได้', (await capi('file.upload', { files: [{ name: 'a.png', dataUrl: png }] })).needLogin, true);
  const bk = await capi('backup.backupNow', { _session: ses });
  check('สำรองข้อมูลลง Drive ผ่าน Cloudflare', bk.ok, true);
  check('คนแก้ไขได้สั่งสำรองไม่ได้ (เฉพาะผู้ดูแล)', (await capi('backup.backupNow', { _session: eses })).ok, false);
  // อ่านรูปสลิป: Apps Script อ่านตัวอักษร · Cloudflare ตีความด้วยตัวแยกค่าของตัวเอง (แม้ Apps Script ยังเป็นโค้ดเก่า)
  gas.module.exports.store.ocrText = ['โอนเงินสำเร็จ', '18 ต.ค. 67 14:32 น.', 'ธ.กสิกรไทย',
    'เลขที่รายการ:', '015292143251ATF07188', 'จำนวน:', '1,500.00 บาท', 'ค่าธรรมเนียม:', '0.00 บาท'].join('\n');
  const realGuess = gas.ocrGuess_;
  gas.ocrGuess_ = () => ({ amount: null, date: '', items: [] });   // จำลอง Apps Script รุ่นเก่าที่ตีความสลิปไม่เป็น
  const ocrR = await capi('ocr.read', { _session: eses, dataUrl: 'data:image/png;base64,QUJD', context: 'finance' });
  gas.ocrGuess_ = realGuess;
  check('อ่านรูปสลิปผ่าน Cloudflare ได้', ocrR.ok, true);
  check('Cloudflare ตีความสลิปเอง: ยอด วันที่ เวลา ธนาคาร เลขอ้างอิง',
    ocrR.ok && [ocrR.data.guess.amount, ocrR.data.guess.date, ocrR.data.guess.time, ocrR.data.guess.bank, ocrR.data.guess.ref],
    [1500, '2024-10-18', '14:32', 'กสิกรไทย', '015292143251ATF07188']);
  check('คนดูอย่างเดียวอ่านรูปไม่ได้', (await capi('ocr.read', { _session: vses, dataUrl: 'data:image/png;base64,QUJD' })).ok, false);
  const fs1 = await capi('finance.save', { _session: ses, record: { date: '2024-10-18', kind: 'ค่าไฟฟ้า', amount: 1500,
    note: 'สลิปกสิกรไทย · อ้างอิง 015292143251ATF07188' } });
  const dupR = await capi('slip.check', { _session: ses, refs: ['015292143251ATF07188'] });
  check('เช็คสลิปซ้ำบน Cloudflare', dupR.ok && dupR.data.length === 1 && dupR.data[0].id === fs1.data.id, true);
  await capi('finance.delete', { _session: ses, id: fs1.data.id });

  check('Apps Script ไม่รับคำสั่งส่งต่อที่ไม่อยู่ในรายการ', clone(gas.syncHandle_({ op: 'api', secret: G("props_().getProperty('SYNC_SECRET')"), action: 'user.delete', role: 'ผู้ดูแล', payload: {} })).ok, false);
  check('Apps Script ไม่รับรหัสลับผิด', clone(gas.syncHandle_({ op: 'export', secret: 'x' })).ok, false);
  check('Cloudflare ไม่รับการเปลี่ยนแปลงที่รหัสลับผิด', (await post('/sync/apply', { secret: 'x', ops: [{ s: S.PURCHASES, k: 'A', r: null, t: Date.now() }] })).ok, false);

  /* ================================================================ */
  section('11. ปิดเปิดใหม่ (ข้อมูลอยู่ใน SQLite ไม่ใช่หน่วยความจำ)');
  net.gasDown = true;
  sv = await capi('ac.save', { _session: ses, record: { room: '305', bookDate: '2026-11-22', status: 'นัดหมายแล้ว', note: 'ค้างส่งก่อนรีสตาร์ต' } });
  check('บันทึกระหว่าง Apps Script ล่ม', sv.ok, true);
  const snapPurch = cfRows(S.PURCHASES), pendingBefore = cf.store.outboxCount();
  db.close();
  db = new DatabaseSync(dbFile);
  ctx = makeCtx(db);
  cf = new MCornerAP(ctx, {});
  check('ข้อมูลครบหลังรีสตาร์ต', cfRows(S.PURCHASES), snapPurch);
  check('คิวที่ค้างยังอยู่', cf.store.outboxCount(), pendingBefore);
  check('ล็อกอินค้างไว้ยังใช้ได้', (await capi('auth.me', { _session: ses })).data.signedIn, true);
  net.gasDown = false;
  await cf.alarm(); await settle();
  check('ส่งที่ค้างได้หลังรีสตาร์ต', [cf.store.outboxCount(), gasRows(S.AC_SERVICE).some(x => x.id === sv.data.id)], [0, true]);

  /* ================================================================ */
  section('12. ตรวจทั้งระบบอีกรอบหลังทุกอย่าง');
  v = await post('/setup/verify', { adminKey });
  check('ทุกแผ่นตรงกันทุกแถว', v.sheets.filter(s => !s.same).map(s => s.name + ': ' + s.diff.join(',')), []);
  check('ตัวเลขทุกชุดตรงกัน', v.figures.filter(f => !f.same).map(f => f.name), []);

  // ซ่อมด้วยการส่งทั้งชุด: ทำให้ Apps Script เพี้ยนเองแล้วกดซ่อม
  G("rewriteSheet_(SHEETS.ROOMS, readRows_(SHEETS.ROOMS).slice(0, 3))");
  v = await post('/setup/verify', { adminKey });
  check('ตรวจเจอว่าไม่ตรง', v.allSame, false);
  check('ปุ่มส่งทั้งชุดซ่อมได้', (await post('/setup/push', { adminKey })).ok, true);
  v = await post('/setup/verify', { adminKey });
  check('ตรงกันอีกครั้ง', v.allSame, true);

  /* ================================================================ */
  section('13. กันเดากุญแจที่ /setup');
  for (let i = 0; i < 8; i++) await post('/setup/verify', { adminKey: 'guess-' + i });
  r = await req('/setup/verify', { adminKey });
  check('ผิด 8 ครั้ง พักก่อน แม้กุญแจถูก', r.status, 429);
  cf.store.delProp('__setup_guard');

  /* ================================================================ */
  section('13b. กรณีพิเศษของการซิงก์ (จากรอบตรวจโค้ด)');
  const gstore = gas.module.exports.store;
  const logCount = (rows, text) => rows.filter(l => JSON.stringify(l).indexOf(text) >= 0).length;

  // ให้ออกจากระบบทุกเครื่อง: ต้องมีผลทั้งสองระบบ
  const gv = gapi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' }).data.session;
  const cv = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
  // (ตัวจำลอง Apps Script ถือว่าผู้เรียกเป็นเจ้าของชีตเสมอ จึงดูว่ายังเป็นบัญชี viewer อยู่ไหม แทนการดูว่าล็อกอินอยู่)
  check('ก่อน: คนดูล็อกอินอยู่ทั้งสองระบบ', [gapi('auth.me', { _session: gv }).data.username, (await capi('auth.me', { _session: cv })).data.username], ['viewer', 'viewer']);
  const so = await capi('user.signOutAll', { _session: ses, username: 'viewer' });
  check('สั่งออกทุกเครื่องบน Cloudflare สำเร็จ', so.ok, true);
  check('สั่งออกทุกเครื่องบน Cloudflare → Apps Script ก็ออกด้วย', [gapi('auth.me', { _session: gv }).data.username, (await capi('auth.me', { _session: cv })).data.signedIn], ['', false]);
  const gv2 = gapi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' }).data.session;
  const cv2 = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
  gapi('user.signOutAll', { _session: gses, username: 'viewer' });
  check('สั่งออกทุกเครื่องบน Apps Script → Cloudflare ก็ออกด้วย', (await capi('auth.me', { _session: cv2 })).data.signedIn, false);
  check('และฝั่ง Apps Script เองออกแล้ว', gapi('auth.me', { _session: gv2 }).data.username, '');
  check('รหัสการเข้าใช้งานไม่ข้ามระบบ', gasRows(S.SESSIONS).some(x => x.token === cv2) || cfRows(S.SESSIONS).some(x => x.token === gv2), false);

  // คำตอบหายระหว่างทาง → ส่งซ้ำ → อีกฝั่งต้องไม่ทำซ้ำ
  net.cfReplyLost = true;
  gapi('finance.save', { _session: gses, record: { date: '2026-11-02', kind: 'ค่าอินเทอร์เน็ต', amount: 599, note: 'ส่งซ้ำ-GAS' } });
  net.cfReplyLost = false;
  check('Apps Script คิดว่าส่งไม่สำเร็จ เก็บเข้าคิว', clone(G('syncStatus_()')).pending > 0, true);
  G('syncRetry()');
  check('Cloudflare ได้รายการครั้งเดียว ไม่ซ้ำ', cfRows(S.FINANCE).filter(x => x.note === 'ส่งซ้ำ-GAS').length, 1);
  check('ประวัติการแก้ไขบน Cloudflare ไม่งอกซ้ำ', logCount(cfRows(S.LOG), 'ส่งซ้ำ-GAS') <= 1 && logCount(cfRows(S.LOG), 'ค่าอินเทอร์เน็ต') === logCount(gasRows(S.LOG), 'ค่าอินเทอร์เน็ต'), true);

  net.gasReplyLost = true;
  const dup = await capi('building.save', { _session: ses, record: { zone: 'ดาดฟ้า', title: 'ส่งซ้ำ-CF', reportDate: '2026-11-20', cost: 100 } });
  check('บันทึกบน Cloudflare (คำตอบจาก Apps Script หาย)', dup.ok, true);
  check('Cloudflare ยังถือว่าค้างส่ง', cf.store.outboxCount() > 0, true);
  net.gasReplyLost = false;
  await cf.alarm(); await settle();
  check('ส่งซ้ำแล้วคิวว่าง', cf.store.outboxCount(), 0);
  check('Apps Script ได้ครั้งเดียว ประวัติไม่ซ้ำ', [gasRows(S.BUILDING_REPAIRS).filter(x => x.title === 'ส่งซ้ำ-CF').length,
    logCount(gasRows(S.LOG), 'ส่งซ้ำ-CF') === logCount(cfRows(S.LOG), 'ส่งซ้ำ-CF')], [1, true]);

  // การแก้บน Cloudflare ที่ยังค้างส่ง ต้องไม่ถูกทับด้วยชีตทั้งแผ่นจาก Apps Script
  net.gasDown = true;
  const pend = cfRows(S.PURCHASES)[0];
  await capi('purchase.save', { _session: ses, record: Object.assign({}, pend, { note: 'แก้บน CF ยังไม่ส่ง' }) });
  await new Promise(res => setTimeout(res, 5));
  const psh = gas.SpreadsheetApp.getActiveSpreadsheet().getSheetByName(S.PURCHASES);
  G('syncOnEdit')({ range: { getSheet: () => psh } });   // เจ้าของพิมพ์ในชีต → ส่งทั้งแผ่นมา (เวลาใหม่กว่า)
  check('การแก้ที่ค้างส่งบน Cloudflare ไม่ถูกทับ', cfRows(S.PURCHASES).find(x => x.id === pend.id).note, 'แก้บน CF ยังไม่ส่ง');
  net.gasDown = false;
  await cf.alarm(); await settle();
  check('ส่งแล้วสองฝั่งตรงกัน', gasRows(S.PURCHASES).find(x => x.id === pend.id).note, 'แก้บน CF ยังไม่ส่ง');

  // op เดียวที่พัง ต้องไม่ขวางทั้งชุด
  const secret = G("props_().getProperty('SYNC_SECRET')");
  const good = { s: S.SETTINGS, k: 'building_name', r: Object.assign({}, cfRows(S.SETTINGS).find(x => x.key === 'building_name'), { value: 'หลัง op พัง' }), t: Date.now() };
  r = cf.handleSyncApply({ secret, ops: [{ s: S.PURCHASES, all: [null], t: Date.now() }, good] });
  check('ชุดที่มี op พังยังรับได้ (ข้ามเฉพาะตัวที่พัง)', [r.ok, cfRows(S.SETTINGS).find(x => x.key === 'building_name').value], [true, 'หลัง op พัง']);
  check('จดสาเหตุไว้ให้เห็นในหน้าสถานะ', /ข้าม 1 รายการ/.test(cf.store.getProp('SYNC_LAST_ERROR') || ''), true);
  check('ข้อมูลรายการซื้อไม่เสีย', cfRows(S.PURCHASES).length > 90, true);
  await capi('settings.save', { _session: ses, values: { building_name: 'The M Corner AP' } });

  // โค้ดคนละรุ่น
  check('Cloudflare ปฏิเสธชุดที่รุ่นข้อมูลไม่ตรง', cf.handleSyncApply({ secret, schemaVersion: 999, ops: [] }).ok, false);
  check('Apps Script ปฏิเสธชุดที่รุ่นข้อมูลไม่ตรง', clone(gas.syncHandle_({ op: 'apply', secret, schemaVersion: 999, ops: [] })).ok, false);
  check('ชุดที่ไม่แนบรุ่น (โค้ดรุ่นแรก) ยังรับได้', cf.handleSyncApply({ secret, ops: [] }).ok, true);

  // คิวยาวด้วยภาษาไทย (ไบต์เกินที่ Script Properties รับ) ต้องไม่ทำให้การเปลี่ยนแปลงหาย
  const realGetProps = gas.PropertiesService.getScriptProperties;
  gas.PropertiesService = { getScriptProperties: () => {
    const p = realGetProps();
    return { getProperty: p.getProperty, deleteProperty: p.deleteProperty,
      setProperty: (k, v) => { if (Buffer.byteLength(String(v)) > 9216) throw new Error('Argument too large: value'); p.setProperty(k, v); } };
  } };
  net.cfDown = true;
  const thai = 'หมายเหตุภาษาไทยยาว ๆ สำหรับทดสอบคิว '.repeat(25);
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const x = gapi('repair.save', { _session: gses, record: { room: '201', reportDate: '2026-11-1' + i, items: 'คิวไทย ' + i, note: thai } });
    check('บันทึกบน Apps Script ระหว่าง Cloudflare ล่ม (' + (i + 1) + ')', x.ok, true);
    if (x.ok) ids.push(x.data.id);
  }
  check('ยังมีของรอส่ง (เป็นคิวหรือทั้งชีต)', clone(G('syncStatus_()')).pending > 0, true);
  net.cfDown = false;
  G('syncRetry()');
  check('Cloudflare ได้ครบทุกรายการ ไม่มีหาย', ids.every(id => cfRows(S.ROOM_REPAIRS).some(x => x.id === id)), true);
  gas.PropertiesService = { getScriptProperties: realGetProps };

  // ส่งจาก Apps Script ใช้ล็อกเสมอ
  const taken0 = gstore.locks.taken;
  G("syncDeliver_([])");
  check('ส่งข้อมูลจาก Apps Script ทำใต้ล็อก และคืนล็อกเสมอ', [gstore.locks.taken > taken0, gstore.locks.held], [true, 0]);

  // ระหว่างย้ายข้อมูลใหม่ ไม่รับการเขียน
  cf.pairing = true;
  check('ระหว่างย้ายข้อมูล /api ไม่รับ', (await post('/api', { action: 'purchase.delete', payload: { _session: ses, id: pend.id } })).ok, false);
  check('ระหว่างย้ายข้อมูล /sync/apply ไม่รับ', (await post('/sync/apply', { secret, ops: [] })).ok, false);
  cf.pairing = false;

  // ดึงข้อมูลใหม่แต่ขั้น export พลาด → การซิงก์ต้องเดินต่อได้ (ไม่ใช่รหัสลับคนละตัว)
  net.exportFail = true;
  r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
  net.exportFail = false;
  check('export พลาด แจ้งว่าข้อมูลเดิมยังอยู่', [r.ok, /ซิงก์ต่อ/.test(r.error || '')], [false, true]);
  const afterFail = gapi('finance.save', { _session: gses, record: { date: '2026-11-03', kind: 'ค่าเก็บขยะ', amount: 40, note: 'หลัง export พลาด' } });
  check('Apps Script → Cloudflare ยังซิงก์', cfRows(S.FINANCE).some(x => x.id === afterFail.data.id), true);
  const cfAfter = await capi('finance.save', { _session: ses, record: { date: '2026-11-04', kind: 'ค่าเก็บขยะ', amount: 41, note: 'CF หลัง export พลาด' } });
  check('Cloudflare → Apps Script ยังซิงก์', gasRows(S.FINANCE).some(x => x.id === cfAfter.data.id), true);

  // นำเข้าไม่ครบ → ไม่เปิดใช้บนข้อมูลครึ่ง ๆ กลาง ๆ แล้วจับคู่ใหม่ได้
  net.exportCorrupt = true;
  r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
  net.exportCorrupt = false;
  check('ข้อมูลที่ดึงมาเสีย → ไม่สำเร็จ', r.ok, false);
  check('และไม่ถือว่าเชื่อมแล้ว (ไม่เปิดระบบบนข้อมูลครึ่งเดียว)', (await post('/setup/status', {})).paired, false);
  r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
  check('จับคู่ใหม่ได้', r.ok, true);
  v = await post('/setup/verify', { adminKey });
  check('หลังจับคู่ใหม่ ข้อมูลตรงกันทั้งหมด', [v.allSame, v.sheets.filter(x => !x.same).map(x => x.name)], [true, []]);
  let ses2 = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
  check('ล็อกอินใหม่ได้หลังจับคู่ใหม่', !!ses2, true);

  /* ================================================================ */
  section('14b. ข้อมูลตั้งค่าบิล (มีแต่บน Cloudflare) ต้องไม่หายตอนเชื่อมต่อใหม่');
  {
    const bs = await capi('billRoom.save', { _session: ses2, rooms: ['111'], patch: { rentRoom: 2750 } });
    const ba = await capi('billAccount.save', { _session: ses2, record: { bank: 'ธนาคารทดสอบ', accountName: 'เอ็ม คอร์เนอร์', accountNo: '1234567890', promptpayType: 'ไม่มี' } });
    check('บันทึกตั้งค่าบิลได้ (ห้อง 111 + บัญชีรับเงิน)', [bs.ok, ba.ok], [true, true]);
    const billView = async () => {
      const g = await capi('billset.get', { _session: ses2 });
      const room = ((g.data || {}).rooms || []).find(x => String(x.room) === '111');
      const acc = ((g.data || {}).accounts || []).some(x => x.bank === 'ธนาคารทดสอบ');
      return [room && Number(room.rentRoom), acc];
    };
    check('เห็นค่าที่บันทึกไว้ก่อนเชื่อมใหม่', await billView(), [2750, true]);
    r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
    check('เชื่อมต่อใหม่สำเร็จ', r.ok, true);
    const ses3 = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const billView3 = async () => {
      const g = await capi('billset.get', { _session: ses3 });
      const room = ((g.data || {}).rooms || []).find(x => String(x.room) === '111');
      const acc = ((g.data || {}).accounts || []).some(x => x.bank === 'ธนาคารทดสอบ');
      return [room && Number(room.rentRoom), acc];
    };
    check('ข้อมูลตั้งค่าบิลยังอยู่หลังเชื่อมต่อใหม่', await billView3(), [2750, true]);

    net.exportCorrupt = true;
    r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
    net.exportCorrupt = false;
    check('นำเข้าล้มเหลว → ไม่สำเร็จ', r.ok, false);
    r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
    check('จับคู่ใหม่หลังล้มเหลวได้', r.ok, true);
    const ses4 = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const g4 = await capi('billset.get', { _session: ses4 });
    ses2 = ses4;
    check('ข้อมูลตั้งค่าบิลยังอยู่แม้นำเข้าล้มเหลวมาก่อน',
      [Number(((g4.data.rooms || []).find(x => String(x.room) === '111') || {}).rentRoom), (g4.data.accounts || []).some(x => x.bank === 'ธนาคารทดสอบ')], [2750, true]);

    v = await post('/setup/verify', { adminKey });
    check('ตรวจเทียบสองฝั่งไม่มีตาราง Bill', v.sheets.filter(s => /^Bill/.test(s.name)).length, 0);
    const pushed = [];
    const origPush = cf.store.pending.push.bind(cf.store.pending);
    cf.store.pending.push = ops => { pushed.push(...ops); return origPush(ops); };
    check('ส่งทั้งชุดสำเร็จ', (await post('/setup/push', { adminKey })).ok, true);
    cf.store.pending.push = origPush;
    check('ส่งทั้งชุดไม่มี op ของตาราง Bill', [pushed.length > 0, pushed.filter(o => /^Bill/.test(o.s)).length], [true, 0]);
    check('Apps Script ไม่มีชีต BillRooms/BillAccounts', G("SpreadsheetApp.getActiveSpreadsheet().getSheets().map(function(s){return s.getName();})").filter(n => /^Bill/.test(n)), []);
    const bk = await capi('backup.export', { _session: ses4 });
    check('สำรองข้อมูลบน Cloudflare มีตารางบิล', [bk.ok, !!(bk.data && bk.data.sheets && bk.data.sheets.BillRooms)], [true, true]);
  }

  /* ================================================================ */
  section('14c. รูปเปิดทีละรูป (ตาราง blobs) — ไม่โหลดทุกรูป ไม่หายตอนเชื่อมต่อใหม่');
  {
    const sqlN = q => cf.store.sql.exec(q).toArray()[0].n;
    const png = n => 'data:image/png;base64,' + Buffer.from('PNG-test-image-' + n).toString('base64');
    const ids = [];
    for (let i = 1; i <= 3; i++) {
      const up = await capi('billFile.save', { _session: ses2, dataUrl: png(i) });
      ids.push(up.data && up.data.id);
    }
    check('อัปโหลด 3 รูปได้รหัส IMG', ids.map(x => /^IMG/.test(x || '')), [true, true, true]);
    check('รูปไม่ลงชีต BillFiles (ไม่มีแถวข้อมูลใน cells)', sqlN("SELECT COUNT(*) AS n FROM cells WHERE sheet = 'BillFiles' AND r > 0"), 0);
    check('รูปลงตาราง blobs ครบ 3', sqlN('SELECT COUNT(*) AS n FROM blobs'), 3);
    const g2 = (await capi('billFile.get', { _session: ses2, id: ids[1] })).data || {};
    check('เปิดรูปที่ 2 ได้ตรงกับที่ส่ง', [g2.mime, g2.data], ['image/png', png(2).split(',')[1]]);

    // รูปรุ่น 1a ที่ยังอยู่ในชีต BillFiles (ใส่แถวตรง) ต้องยังเปิดได้
    cf.app.ensureAll();
    const addRow = (sheet, cells) => { const grid = cf.store.loadSheet(sheet); grid.push(cells); cf.store.touchSheet(sheet); cf.store.flush(); };
    const oldB64 = Buffer.from('OLD-1a-image').toString('base64');
    addRow('BillFiles', ['IMGold1a', 'image/png', oldB64, 12, cf.app.makeDate(0)]);
    const go = (await capi('billFile.get', { _session: ses2, id: 'IMGold1a' })).data || {};
    check('รูปเก่าแบบ 1a ในชีต BillFiles ยังเปิดได้', [go.mime, go.data], ['image/png', oldB64]);

    // แถว BillMeters ที่ใส่ไว้ก่อนจับคู่ ต้องอยู่รอด
    addRow('BillMeters', ['MTR-c1', '111', 'ไฟ', '2026-11', 'อ่านปกติ', 100, '', cf.app.makeDate(0), '', '', '', '', 'test', cf.app.makeDate(0)]);
    check('มีแถว BillMeters ก่อนจับคู่ใหม่', cf.app.readRows('BillMeters').map(x => x.id), ['MTR-c1']);

    // ผู้ดูอย่างเดียวห้ามเห็นรูป QR ของบัญชีรับเงิน
    const qa = await capi('billAccount.save', { _session: ses2, record: { bank: 'ธนาคารรูป', accountName: 'ทดสอบ', accountNo: '0000000000', promptpayType: 'ไม่มี', qrImage: ids[0] } });
    check('บัญชีรับเงินผูกรูป QR ได้', qa.ok, true);
    const vs = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
    const vq = await capi('billFile.get', { _session: vs, id: ids[0] });
    check('ผู้ดูอย่างเดียวขอรูป QR → ถูกปฏิเสธ', [vq.ok, /เปิดดูได้อย่างเดียว/.test(vq.error || '')], [false, true]);
    check('ผู้ดูอย่างเดียวยังเปิดรูปทั่วไปได้', (await capi('billFile.get', { _session: vs, id: ids[1] })).ok, true);

    cf.store.setProp('BILL_INV_HW_209901', '7');
    cf.store.setProp('BILL_RC_HW_209901', '5');
    cf.store.setProp('BILL_RB_HW_209901', '3');
    r = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
    check('เชื่อมต่อใหม่สำเร็จ (14c)', r.ok, true);
    const ses5 = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    ses2 = ses5;
    check('หลังจับคู่ใหม่ รูปใน blobs ยังครบ 3', sqlN('SELECT COUNT(*) AS n FROM blobs'), 3);
    const after = [];
    for (const id of ids) after.push(((await capi('billFile.get', { _session: ses5, id })).data || {}).data);
    check('หลังจับคู่ใหม่ เปิดรูปทั้ง 3 ได้ครบ', after, [1, 2, 3].map(i => png(i).split(',')[1]));
    check('หลังจับคู่ใหม่ ระดับเลขใบแจ้งหนี้สูงสุดไม่ถูกล้าง', cf.store.getProp('BILL_INV_HW_209901'), '7');
    check('หลังจับคู่ใหม่ ระดับเลขใบเสร็จสูงสุดไม่ถูกล้าง', cf.store.getProp('BILL_RC_HW_209901'), '5');
    check('หลังจับคู่ใหม่ ระดับเลขใบเสร็จค่าจอง (RB) สูงสุดไม่ถูกล้าง', cf.store.getProp('BILL_RB_HW_209901'), '3');
    check('หลังจับคู่ใหม่ แถว BillMeters ยังอยู่', cf.app.readRows('BillMeters').map(x => x.id), ['MTR-c1']);
    check('หลังจับคู่ใหม่ รูปเก่า 1a ยังอยู่', ((await capi('billFile.get', { _session: ses5, id: 'IMGold1a' })).data || {}).data, oldB64);
  }

  /* ================================================================ */
  section('14d. สำรองข้อมูลบิลลง Drive (alarm รายวัน · ส่งรูปเฉพาะที่ยังไม่เคยส่ง · Apps Script รุ่นเก่า)');
  {
    const { nextBackupAt } = await import(require('url').pathToFileURL(path.join(ROOT, 'cloudflare', 'server.mjs')).href);
    const gst = gas.module.exports.store;
    const filesIn = n => (gst.folders.get(n) || []);
    const prop = k => cf.store.getProp(k);
    const b64 = n => 'QUFB'.repeat(Math.ceil(n / 4));   // base64 ที่ถอดได้จริง ยาว ~n ตัวอักษร
    let owner = ses2;
    const bkRun = async () => (await capi('backup.billRun', { _session: owner }));
    const bkStatus = async () => ((await capi('backup.billStatus', { _session: owner })).data || {});
    const dueNow = () => cf.store.setProp('__bbk_next', String(Date.now() - 1000));
    gst.folders.set('บิล', []); gst.folders.set('รูป', []);

    // เวลา: ตี 2 เวลาไทย = 19:00 UTC ของวันก่อนหน้า (คิดด้วยเลขล้วน ไม่บวกเขตเวลาซ้ำ)
    check('เวลาสำรอง: 01:59 ไทย → ตี 2 วันเดียวกัน', nextBackupAt(Date.UTC(2026, 11, 1, 18, 59), 2), Date.UTC(2026, 11, 1, 19, 0));
    check('เวลาสำรอง: ตี 2 พอดี → พรุ่งนี้ (ไม่ซ้ำรอบ)', nextBackupAt(Date.UTC(2026, 11, 1, 19, 0), 2), Date.UTC(2026, 11, 2, 19, 0));
    check('เวลาสำรอง: 03:00 ไทย → ตี 2 พรุ่งนี้', nextBackupAt(Date.UTC(2026, 11, 1, 20, 0), 2), Date.UTC(2026, 11, 2, 19, 0));
    check('เวลาสำรอง: ตั้งเที่ยงคืน 23:59 ไทย → อีก 1 นาที', nextBackupAt(Date.UTC(2026, 11, 1, 16, 59), 0), Date.UTC(2026, 11, 1, 17, 0));

    // ตั้งเวลาไว้แล้วตั้งแต่เปิดระบบ
    const next0 = Number(prop('__bbk_next'));
    check('ตั้งเวลาสำรองครั้งถัดไปไว้แล้ว: ตี 2 เวลาไทย ภายใน 24 ชม.', [next0 > Date.now(), next0 - Date.now() <= 86400000, (next0 + 7 * 3600000) % 86400000], [true, true, 2 * 3600000]);
    check('มี alarm ตั้งไว้', !!ctx.st.alarm, true);
    check('ยังไม่เคยสำรอง → สถานะว่าง', [(await bkStatus()).lastOk, (await bkStatus()).pendingImages], ['', 3]);

    // สิทธิ์: เฉพาะผู้ดูแล
    const noRun = [];
    for (const [who, s] of [['ผู้ดู', vses], ['ผู้แก้', eses]]) {
      for (const a of ['backup.billStatus', 'backup.billRun']) noRun.push((await capi(a, { _session: s })).ok);
    }
    check('ผู้ดู/ผู้แก้ ดูสถานะหรือสั่งสำรองบิลไม่ได้', noRun, [false, false, false, false]);
    check('ไม่ล็อกอิน → ให้ล็อกอินก่อน', (await capi('backup.billRun', {})).needLogin, true);
    check('ยังไม่มีการสำรองเกิดขึ้นจากการสั่งที่ถูกปฏิเสธ', (net.bbk || []).length, 0);

    // สั่งสำรองตอนนี้ (ผู้ดูแล)
    const errBefore = prop('SYNC_LAST_ERROR');
    const t0 = new Date();
    net.bbk = [];
    let br = await bkRun();
    const t1 = new Date();
    check('สั่งสำรองบิลตอนนี้ สำเร็จ', [br.ok, br.data.lastOk !== '', br.data.lastError, br.data.pendingImages, br.data.oldScript], [true, true, '', 0, false]);
    check('ส่งไฟล์ข้อมูล 1 คำขอ + รูป 1 คำขอ (3 รูป)', net.bbk.map(x => [x.kind, x.n]), [['json', 0], ['images', 3]]);
    const jf = filesIn('บิล');
    check('ไฟล์ข้อมูลอยู่ใน "บิล" ชื่อ bill-YYYY-MM-DD-HHmm.json', [jf.length, /^bill-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(jf[0] && jf[0].getName())], [1, true]);
    const stampOf = d => { const p = n => String(n).padStart(2, '0'); return 'bill-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json'; };
    check('ชื่อไฟล์เป็นเวลาไทยปัจจุบัน (ไม่เลื่อนเขตเวลาซ้ำ)', [stampOf(t0), stampOf(t1)].indexOf(jf[0].getName()) >= 0, true);
    const dumpTxt = Buffer.from(jf[0]._blob.b).toString('utf8');
    const dumped = JSON.parse(dumpTxt);
    check('ไฟล์ข้อมูลมีครบทุกตาราง BILL_SHEETS และไม่มีตารางอื่น', Object.keys(dumped.sheets).sort(), cf.app.billSheets().filter(n => n !== 'TenantDocs').sort());   // TenantDocs (รูปบัตร) ไม่ไปกับไฟล์สำรอง
    check('ไฟล์ข้อมูลไม่มีแถวลับ (กุญแจกู้ระบบ/รหัสประตู/กุญแจแชร์)', [dumpTxt.indexOf(adminKey) < 0, dumped.billSettings.every(r => ['door_code', 'admin_code', 'admin_token', 'view_token'].indexOf(r.key) < 0), dumped.billSettings.length > 0], [true, true, true]);
    check('ไฟล์ข้อมูลมีตั้งค่าบิล (ที่อยู่ในชีต Settings)', dumped.billSettings.some(r => r.key === 'bill_name'), true);
    const imgs = filesIn('รูป');
    check('รูป 3 รูปอยู่ใน "รูป" เป็นไฟล์รูปจริง ชื่อ <รหัส>.png', [imgs.length, imgs.every(f => /^IMG[\w-]+\.png$/.test(f.getName())), Buffer.from(imgs[0]._blob.b).toString('utf8').indexOf('PNG-test-image-') === 0], [3, true, true]);
    check('จดว่ารูปส่งแล้ว (blobBackedUp) ครบ 3', cf.store.rows('SELECT id FROM blobs').every(b => cf.store.blobBackedUp(b.id)), true);
    check('สำรองไม่แตะ outbox / ข้อผิดพลาดซิงก์', [cf.store.outboxCount(), prop('SYNC_LAST_ERROR'), prop('__fail_count')], [0, errBefore, null]);
    const next1 = Number(prop('__bbk_next'));
    check('สำรองสำเร็จ → นัดรอบหน้าตี 2 วันถัดไป', [next1 > Date.now(), (next1 + 7 * 3600000) % 86400000], [true, 2 * 3600000]);

    // ไฟล์ข้อมูลนำกลับเข้าระบบด้วยปุ่มกู้คืนเดิมได้
    const imp = await capi('backup.import', { _session: owner, data: dumped, mode: 'merge' });
    check('ไฟล์สำรองบิลกู้คืนผ่าน backup.import เดิมได้', [imp.ok, cf.app.billSheets().filter(n => n !== 'TenantDocs').every(n => n in (imp.data || {}))], [true, true]);

    // ออกบิลพร้อมกันผ่าน Durable Object (คำสั่งเขียนทำทีละคำขอ) → เลขต่อเนื่อง ไม่ซ้ำ ไม่ขาด
    {
      for (const rm of ['111', '112']) {
        await capi('room.save', { _session: owner, record: { room: rm, floor: 1, status: 'มีผู้เช่า', rent: 2750 } });
        await capi('billRoom.save', { _session: owner, rooms: [rm], patch: { rentRoom: 2750, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
      }
      const g0 = await capi('billInv.get', { _session: owner, month: '2033-04' });
      const tot0 = {}; g0.data.rooms.forEach(r => { tot0[r.room] = r.total; });
      const iss = (rooms) => capi('billInv.issue', { _session: owner, month: '2033-04', rooms, expect: Object.fromEntries(rooms.map(r => [r, tot0[r]])) });
      const [a, b, c] = await Promise.all([iss(['111']), iss(['112']), iss(['111'])]);
      const got = [a, b, c].map(r => r.ok && r.data.results[0]);
      const nos = got.filter(r => r.ok).map(r => r.docNo).sort();
      check('ออกบิลพร้อมกัน 3 คำสั่ง (2 ห้อง ห้อง 111 ซ้ำ): สำเร็จ 2 ใบ เลขต่อเนื่อง ไม่ซ้ำ', [got.filter(r => r.ok).length, nos], [2, ['INV203304000001', 'INV203304000002']]);
      check('แถวบิลเดือนนั้นมี 2 แถว ทุกแถวมีเลข', cf.app.readRows('BillInvoices').filter(r => r.month === '2033-04').map(r => r.docNo).sort(), ['INV203304000001', 'INV203304000002']);
      const cx = await capi('billInv.cancel', { _session: owner, id: cf.app.readRows('BillInvoices').filter(r => r.docNo === 'INV203304000002')[0].id, reason: 'ทดสอบยกเลิก' });
      const [d1, d2] = await Promise.all([iss(['112']), iss(['112'])]);
      check('ยกเลิกแล้วออกใหม่พร้อมกัน: ได้ใบเดียว เลขถัดไป 000003 (ไม่ใช้เลขที่ยกเลิก)', [cx.ok, [d1, d2].map(r => r.data.results[0]).filter(r => r.ok).map(r => r.docNo)], [true, ['INV203304000003']]);
    }

    // นำเข้าประวัติ Horga ผ่าน Worker จริง (1f): เลขเอกสารถัดไปต้องข้ามเลข Horga
    {
      const hi = (docNo, st) => ({ docNo, date: '2034-02-03', room: '111', customer: 'ผู้เช่าทดสอบ', lines: [{ label: 'ค่าเช่าห้อง', satang: 275000 }], totalSatang: 275000, vatSatang: 0, netSatang: 275000, horgaStatus: st, elecPrev: '10', elecCur: '' });
      const ob0 = cf.store.outboxCount();
      const hr1 = await capi('horga.import', { _session: owner, kind: 'invoices', rows: [hi('INV203402000015', 'ค้างชำระ'), hi('INV203402000016', 'ชำระเงินแล้ว'), { docNo: 'bad' }] });
      check('horga.import ผ่าน Worker: เพิ่ม 2 ข้าม 1', [hr1.ok, hr1.data.added, hr1.data.skipped.length], [true, 2, 1]);
      const hr2 = await capi('horga.import', { _session: owner, kind: 'invoices', rows: [hi('INV203402000015', 'ชำระเงินแล้ว'), hi('INV203402000016', 'ชำระเงินแล้ว')] });
      check('horga.import ซ้ำผ่าน Worker: อัปเดตสถานะ 1 ไม่เปลี่ยน 1', [hr2.data.added, hr2.data.updated, hr2.data.unchanged], [0, 1, 1]);
      const obDelta = cf.store.outboxCount() - ob0;
      const hs = await capi('horga.summary', { _session: owner });
      check('horga.summary ผ่าน Worker: เลขสูงสุด + ค่าเสนอ', [hs.ok, hs.data.invoices.maxDocNo, hs.data.seeds.inv.suggested], [true, 'INV203402000016', 'INV203402000016']);
      check('horga.* ผู้ดูอย่างเดียวถูกปฏิเสธ', (await capi('horga.summary', { _session: (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session })).ok, false);
      await capi('room.save', { _session: owner, record: { room: '112', floor: 1, status: 'มีผู้เช่า', rent: 2750 } });
      const hg = await capi('billInv.get', { _session: owner, month: '2034-02' });
      const hiss = await capi('billInv.issue', { _session: owner, month: '2034-02', rooms: ['112'], expect: { '112': hg.data.rooms.filter(r => r.room === '112')[0].total } });
      check('ออกบิลจริงหลังนำเข้า: เลขต่อจากเลข Horga สูงสุด', hiss.ok && hiss.data.results[0].docNo, 'INV203402000017');
      check('ตาราง Horga ไม่เข้าคิวซิงก์ (นำเข้า+ตั้งค่าเลขไม่เพิ่มคิวส่ง)', obDelta, 0);
    }

    // รอบถัดไป: ส่งเฉพาะรูปที่เพิ่มใหม่ ไม่ส่งซ้ำของเดิม
    cf.store.blobPut('IMG-new-1', 'image/jpeg', b64(400), 300);
    cf.store.blobPut('IMG-new-2', 'image/webp', b64(400), 300);
    net.bbk = [];
    await bkRun();
    const imgReq = net.bbk.filter(x => x.kind === 'images');
    check('รอบถัดไปส่งเฉพาะรูปใหม่ 2 รูป (ไม่ส่งซ้ำ 3 รูปเดิม)', [imgReq.length, imgReq[0].ids], [1, ['IMG-new-1', 'IMG-new-2']]);
    check('ใน Drive รวม 5 รูป ชื่อเดิมไม่ซ้ำ', [filesIn('รูป').length, filesIn('รูป').map(f => f.getName()).filter(n => /^IMG-new/.test(n)).sort()], [5, ['IMG-new-1.jpg', 'IMG-new-2.webp']]);
    net.bbk = [];
    await bkRun();
    check('ไม่มีรูปใหม่ → ไม่ส่งคำขอรูปเลย (มีแต่ไฟล์ข้อมูล)', net.bbk.map(x => x.kind), ['json']);
    check('ลบรูป → ลบรายการ "ส่งแล้ว" ด้วย (ไม่สะสม)', [cf.store.blobDelete('IMG-new-1'), cf.store.blobBackedUp('IMG-new-1'), cf.store.blobBackedUp('IMG-new-2'), cf.store.blobBackedUp('ไม่มีรหัสนี้')], [true, false, true, false]);
    cf.store.blobDelete('IMG-new-2');

    // ขนาดต่อคำขอ ≤ ~5 MB (base64) · รูปเดี่ยวใหญ่กว่านั้นส่งเดี่ยว
    const LIM = 5 * 1024 * 1024;
    cf.store.blobPut('IMG-big-1', 'image/png', b64(2400000), 1);
    cf.store.blobPut('IMG-big-2', 'image/png', b64(2400000), 1);
    cf.store.blobPut('IMG-big-3', 'image/png', b64(2400000), 1);
    cf.store.blobPut('IMG-big-4', 'image/png', b64(6000000), 1);
    net.bbk = [];
    await bkRun();
    const bigReq = net.bbk.filter(x => x.kind === 'images');
    check('รูป 2.4MB x3 + 6MB x1 แบ่งเป็น 3 คำขอ [2,1,1]', bigReq.map(x => x.n), [2, 1, 1]);
    check('คำขอที่มีหลายรูปไม่เกิน 5 MB', bigReq.filter(x => x.n > 1).every(x => x.b64 <= LIM), true);
    check('รูปใหญ่ 6MB ถูกส่งเดี่ยวและสำเร็จ', [bigReq[2].ids, cf.store.blobBackedUp('IMG-big-4'), (await bkStatus()).pendingImages], [['IMG-big-4'], true, 0]);
    ['IMG-big-1', 'IMG-big-2', 'IMG-big-3', 'IMG-big-4'].forEach(id => cf.store.blobDelete(id));

    // เวลาของรอบหมด → ที่เหลือทยอยส่งต่อ ไม่ใช่ล้มเหลว
    cf.bbk.budget = 0;
    cf.store.blobPut('IMG-slow-1', 'image/png', b64(400), 1);
    net.bbk = [];
    br = await bkRun();
    check('หมดเวลาของรอบ: ไม่ถือว่าล้มเหลว รูปที่เหลือรอทำต่อใน ~2 นาที', [br.ok, br.data.lastError, br.data.pendingImages, br.data.continuing, Number(prop('__bbk_next')) - Date.now() <= 120000 && Number(prop('__bbk_next')) - Date.now() > 100000], [true, '', 1, true, true]);
    cf.bbk.budget = 45000;
    net.bbk = [];
    const nJson = filesIn('บิล').length;
    dueNow(); await cf.alarm(); await settle();
    check('ถึงเวลาแล้ว alarm ทำต่อ: ส่งเฉพาะรูปที่เหลือ ไม่สร้างไฟล์ข้อมูลซ้ำ', [net.bbk.map(x => x.kind), (await bkStatus()).pendingImages, filesIn('บิล').length], [['images'], 0, nJson]);
    cf.store.blobDelete('IMG-slow-1');

    // alarm: ยังไม่ถึงเวลา = ไม่สำรอง · ถึงเวลา = สำรองเอง
    net.bbk = [];
    await cf.alarm(); await settle();
    check('alarm ก่อนถึงเวลา ไม่เริ่มสำรอง', net.bbk.length, 0);
    dueNow();
    await cf.alarm(); await settle();
    check('alarm ตอนถึงเวลา เริ่มสำรองเอง (ไฟล์ข้อมูล)', net.bbk.map(x => x.kind), ['json']);
    check('สำรองตามเวลาเสร็จ → นัดรอบหน้าเป็นพรุ่งนี้ตี 2', [Number(prop('__bbk_next')) > Date.now(), (Number(prop('__bbk_next')) + 7 * 3600000) % 86400000], [true, 2 * 3600000]);

    // ล้มเหลว → ลองใหม่ทุก 1 ชั่วโมง · outbox ไม่ถูกกระทบ
    cf.store.blobPut('IMG-fail-1', 'image/png', b64(400), 1);
    ctx.st.alarm = null;
    net.gasDown = true;
    const failBefore = Number(prop('__fail_count') || 0);
    br = await bkRun();
    const wait1 = Number(prop('__bbk_next')) - Date.now();
    check('Apps Script ล่ม: บันทึกข้อผิดพลาด รูปยังไม่ถูกจดว่าส่ง', [br.ok, /ติดต่อ Apps Script ไม่ได้/.test(br.data.lastError), br.data.oldScript, cf.store.blobBackedUp('IMG-fail-1')], [true, true, false, false]);
    check('ล้มเหลว → ลองใหม่ในอีก 1 ชั่วโมง (alarm ตามนั้น)', [wait1 > 3500000 && wait1 <= 3600000, ctx.st.alarm - Date.now() > 3500000 && ctx.st.alarm - Date.now() <= 3600000], [true, true]);
    check('การสำรองล้มเหลวไม่นับเป็นซิงก์พัง', [Number(prop('__fail_count') || 0), cf.store.outboxCount()], [failBefore, 0]);
    // ระหว่างล่ม มีการแก้ข้อมูล → outbox ค้าง แล้ว alarm ต้องส่ง outbox ไม่ติดคิวรอการสำรอง
    await capi('purchase.save', { _session: owner, record: { buyDate: '2026-11-22', item: 'ระหว่างสำรองบิล', qty: 1, price: 70 } });
    check('ระหว่างล่ม outbox ค้าง', cf.store.outboxCount() > 0, true);
    dueNow(); ctx.st.alarm = null;
    await cf.alarm(); await settle();
    check('alarm ตอนล่ม: outbox ลองใหม่ภายใน 5 นาที (ไม่ถูกเลื่อนไปรอการสำรอง 1 ชม.)', ctx.st.alarm - Date.now() <= 5 * 60000 + 1000, true);
    net.gasDown = false;
    await cf.alarm(); await settle();
    check('กลับมาแล้ว alarm ส่ง outbox ครบ', cf.store.outboxCount(), 0);
    dueNow();
    net.bbk = [];
    await cf.alarm(); await settle();
    check('ครบ 1 ชม. ลองใหม่สำเร็จ: ล้างข้อผิดพลาด ส่งรูปที่ค้าง', [(await bkStatus()).lastError, (await bkStatus()).pendingImages, net.bbk.map(x => x.kind).join()], ['', 0, 'json,images']);
    cf.store.blobDelete('IMG-fail-1');

    // Apps Script รุ่นเก่า (ยังไม่มีคำสั่ง billBackup) → สถานะ "รออัปเดต" ไม่ใช่ซิงก์พัง ไม่แตะ outbox
    cf.store.blobPut('IMG-old-1', 'image/png', b64(400), 1);
    net.oldGas = true;
    const errB = prop('SYNC_LAST_ERROR');
    await capi('purchase.save', { _session: owner, record: { buyDate: '2026-11-23', item: 'ก่อนสำรองกับ Apps Script เก่า', qty: 1, price: 80 } });
    br = await bkRun();
    check('Apps Script เก่า: สถานะ "รออัปเดต Apps Script"', [br.ok, br.data.oldScript, /รออัปเดต Apps Script/.test(br.data.lastError)], [true, true, true]);
    check('Apps Script เก่า: ไม่แตะ SYNC_LAST_ERROR / __fail_count / outbox ยังส่งปกติ', [prop('SYNC_LAST_ERROR'), prop('__fail_count'), cf.store.outboxCount()], [errB, null, 0]);
    check('Apps Script เก่า: ยังไม่จดว่ารูปส่งแล้ว', cf.store.blobBackedUp('IMG-old-1'), false);
    const wait6 = Number(prop('__bbk_next')) - Date.now();
    check('Apps Script เก่า: เช็กซ้ำทุก 6 ชั่วโมง ไม่ใช่ทุกชั่วโมง', wait6 > 5.9 * 3600000 && wait6 <= 6 * 3600000, true);
    check('ซิงก์ข้อมูลอื่นยังทำงานกับ Apps Script เก่า', gasRows(S.PURCHASES).some(x => x.item === 'ก่อนสำรองกับ Apps Script เก่า'), true);
    net.oldGas = false;
    br = await bkRun();
    check('อัปเดต Apps Script แล้ว กดสำรองใหม่ → สำเร็จ ล้างสถานะ "รออัปเดต"', [br.data.oldScript, br.data.lastError, br.data.pendingImages], [false, '', 0]);
    cf.store.blobDelete('IMG-old-1');

    // พังกลางทาง (โยน error ก่อนส่ง) → นัดลองใหม่ ~1 ชม. ไม่วนทุกวินาที
    {
      const orig = cf.app.billBackupDump;
      cf.app.billBackupDump = () => { throw new Error('ทดสอบพัง'); };
      ctx.st.alarm = null;
      const rr = await bkRun();
      cf.app.billBackupDump = orig;
      const w = Number(prop('__bbk_next')) - Date.now();
      check('เตรียมข้อมูลพัง: บันทึกข้อผิดพลาด และนัดลองใหม่ ~1 ชม. (ไม่ใช่ 1 วินาที)', [/ทดสอบพัง/.test(rr.data.lastError), w > 3500000 && w <= 3600000, ctx.st.alarm - Date.now() > 3500000], [true, true, true]);
      dueNow(); await cf.alarm(); await settle();
      check('alarm ตอนพัง: ไม่วนซ้ำทันที (นัดถัดไปยังห่าง ~1 ชม.)', Number(prop('__bbk_next')) - Date.now() > 3500000, true);
      br = await bkRun();
      check('หายพังแล้วสำรองสำเร็จ กลับเป็นรอบรายวัน', [br.data.lastError, (Number(prop('__bbk_next')) + 7 * 3600000) % 86400000], ['', 2 * 3600000]);
    }

    // เปลี่ยนชั่วโมงสำรองในตั้งค่า → นัดใหม่ทันที
    {
      await capi('settings.save', { _session: owner, values: { backup_hour: '5' } });
      check('เปลี่ยน backup_hour เป็น 5 → นัดใหม่เป็นตี 5 ไทยทันที', (Number(prop('__bbk_next')) + 7 * 3600000) % 86400000, 5 * 3600000);
      dueNow(); prop('__bbk_hour');
      cf.store.setProp('__bbk_next', String(Date.now() + 3600000)); cf.store.delProp('__bbk_hour');   // อยู่ในสถานะรอลองใหม่
      await capi('settings.save', { _session: owner, values: { backup_hour: '6' } });
      check('ระหว่างรอลองใหม่ ไม่ปรับนัดตามชั่วโมงใหม่', Number(prop('__bbk_next')) - Date.now() > 3500000 && Number(prop('__bbk_next')) - Date.now() <= 3600000, true);
      await capi('settings.save', { _session: owner, values: { backup_hour: '2' } });
      br = await bkRun();
      check('สำรองสำเร็จแล้วใช้ชั่วโมงตามตั้งค่า (ตี 2)', (Number(prop('__bbk_next')) + 7 * 3600000) % 86400000, 2 * 3600000);
    }
    // เปลี่ยน backup_hour จากฝั่ง Apps Script (ซิงก์มา) → นัดใหม่ทันทีเช่นกัน
    {
      gapi('settings.save', { _key: adminKey, values: { backup_hour: '4' } }); await settle();
      check('backup_hour เปลี่ยนที่ Apps Script → นัดใหม่เป็นตี 4 ทันที', (Number(prop('__bbk_next')) + 7 * 3600000) % 86400000, 4 * 3600000);
      gapi('settings.save', { _key: adminKey, values: { backup_hour: '2' } }); await settle();
      check('ตั้งกลับเป็นตี 2', (Number(prop('__bbk_next')) + 7 * 3600000) % 86400000, 2 * 3600000);
    }

    // รูปเสียรูปเดียว: ไม่ขวางไฟล์ข้อมูลรายวัน · ครบ 5 ครั้งแล้วข้าม (ไม่นับว่าสำรองแล้ว)
    {
      cf.store.blobPut('IMG-bad-1', 'image/png', b64(400), 1);
      cf.store.blobPut('IMG-good-1', 'image/png', b64(400), 1);
      net.badImg = new Set(['IMG-bad-1']);
      net.bbk = [];
      br = await bkRun();
      check('รูปเสีย: ส่งรูปดีได้ รูปเสียค้าง + บอกข้อผิดพลาด', [br.data.lastError !== '', cf.store.blobBackedUp('IMG-good-1'), cf.store.blobBackedUp('IMG-bad-1'), br.data.pendingImages], [true, true, false, 1]);
      net.bbk = []; dueNow(); await cf.alarm(); await settle();
      check('รอบที่สอง (ภายใน 20 ชม.): ไม่ส่งไฟล์ข้อมูลซ้ำ ลองเฉพาะรูปที่ค้าง', net.bbk.map(x => x.kind), ['images']);
      cf.store.setProp('__bbk_cont', String(Date.now() - 21 * 3600000));
      net.bbk = []; dueNow(); await cf.alarm(); await settle();
      check('ไฟล์ข้อมูลเก่ากว่า 20 ชม. → ส่งใหม่ แม้รูปเสียยังค้าง', net.bbk.map(x => x.kind), ['json', 'images']);
      for (let i = 0; i < 2; i++) { dueNow(); await cf.alarm(); await settle(); }   // ครั้งที่ 4 และ 5
      net.bbk = []; dueNow(); await cf.alarm(); await settle();
      const sb = await bkStatus();
      check('ครบ 5 ครั้ง → ข้ามรูปเสีย: สำรองสำเร็จ ไม่มี error แสดง "ส่งไม่ได้ 1 รูป"', [sb.lastError, sb.pendingImages, sb.skippedImages, sb.lastOk !== ''], ['', 0, 1, true]);
      check('รูปที่ถูกข้ามไม่ถูกนับว่าสำรองแล้ว (งานล้างรูปกำพร้าจะไม่ลบ)', [cf.store.blobBackedUp('IMG-bad-1'), net.bbk.length], [false, 0]);
      br = await bkRun();
      check('กดสำรองเองเป็นการลองใหม่: ล้างตัวนับ (รูปเสียลองอีก)', [br.data.lastError !== '', br.data.skippedImages], [true, 0]);
      net.badImg = null;
      br = await bkRun();
      check('Drive หายเสียแล้ว → ส่งรูปที่ค้างสำเร็จ', [br.data.lastError, br.data.pendingImages, cf.store.blobBackedUp('IMG-bad-1')], ['', 0, true]);
      cf.store.blobDelete('IMG-bad-1'); cf.store.blobDelete('IMG-good-1');
    }

    // ย้ายไป Apps Script (Drive) ชุดใหม่ → ส่งรูปทั้งหมดใหม่ · ชุดเดิม (ลิงก์เดิม) ไม่ล้าง
    {
      cf.store.blobPut('IMG-rp-1', 'image/png', b64(400), 1);
      await bkRun();
      check('ก่อนย้าย: รูปถูกจดว่าส่งแล้ว', cf.store.blobBackedUp('IMG-rp-1'), true);
      let pr = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
      check('เชื่อมใหม่ด้วยลิงก์เดิม: รายการ "ส่งแล้ว" ยังอยู่', [pr.ok, cf.store.blobBackedUp('IMG-rp-1')], [true, true]);
      pr = await post('/setup/pair', { gasUrl: GAS_URL2, adminKey });
      const stR = cf.store;
      check('ย้ายไป Apps Script ชุดใหม่: ล้างรายการส่งแล้ว/สถานะเก่า ส่งรูปใหม่ทั้งหมด', [pr.ok, stR.blobBackedUp('IMG-rp-1'), stR.getProp('__bbk_cont'), stR.getProp('__bbk_file'), stR.getProp('__bbk_ok'), stR.blobPendingCount() === stR.blobCount()], [true, false, null, null, null, true]);
      pr = await post('/setup/pair', { gasUrl: GAS_URL, adminKey });
      check('ย้ายกลับ (ทดสอบ) สำเร็จ', pr.ok, true);
      ses2 = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
      owner = ses2;
      await bkRun();
      check('หลังย้าย สำรองใหม่ได้ครบ', [(await bkStatus()).pendingImages, cf.store.blobBackedUp('IMG-rp-1')], [0, true]);
      cf.store.blobDelete('IMG-rp-1');
    }

    // หน้า "สำรองข้อมูล" แสดงการ์ดนี้เฉพาะเว็บ Cloudflare (ซ่อนบน Apps Script) และเรียกคำสั่งที่มีจริง
    const views = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'Views.html'), 'utf8');
    check('หน้ารายงาน/สำรองข้อมูล: การ์ดสำรองบิลขึ้นเฉพาะ billSettings(Cloudflare) + ผู้ดูแล', /S\.boot\.billSettings && S\.boot\.isAdmin\) \? callApi\('backup\.billStatus'/.test(views), true);
    check('Apps Script จริงไม่มีคำสั่ง backup.billStatus/billRun', ['backup.billStatus', 'backup.billRun'].map(a => gapi(a, { _key: adminKey }).ok), [false, false]);

    // ===== B4 ล้างรูปกำพร้าบนตัวหลัก: ไม่มีที่อ้างถึง + เก่ากว่า 30 วัน + สำรองลง Drive แล้ว =====
    {
      const DAY = 86400000;
      const has = id => !!cf.store.blobGet(id);
      const mk = (id, ageDays, sent) => {
        cf.store.blobPut(id, 'image/png', b64(400), 1);
        cf.store.sql.exec('UPDATE blobs SET at = ? WHERE id = ?', Date.now() - ageDays * DAY, id);
        if (sent) cf.store.blobMarkSent([id]);
      };
      const addRow2 = (sheet, cells) => { const grid = cf.store.loadSheet(sheet); grid.push(cells); cf.store.touchSheet(sheet); cf.store.flush(); };
      const mrow = (id, photo, history) => [id, '111', 'ไฟ', '2026-10', 'ประจำเดือน', 50, '', cf.app.makeDate(0), '', photo, '', history, 'test', cf.app.makeDate(0)];
      const pending0 = await bkStatus();
      check('B4 เริ่มต้น: ไม่มีรูปค้างส่ง (ทุกรูปสำรองแล้ว)', pending0.pendingImages, 0);
      mk('IMG-b4-orphan', 31, true);
      mk('IMG-b4-meter', 31, true);
      mk('IMG-b4-hist', 31, true);
      mk('IMG-b4-util', 31, true);
      mk('IMG-b4-qr', 31, true);
      mk('IMG-b4-logo', 31, true);
      mk('IMG-b4-sig', 31, true);
      mk('IMG-b4-young', 10, true);
      mk('IMG-b4-unsent', 31, false);
      cf.app.ensureAll();
      addRow2('BillMeters', mrow('MTR-b4a', 'IMG-b4-meter', ''));
      addRow2('BillMeters', mrow('MTR-b4b', '', JSON.stringify([{ at: '2026-10-05', photo: 'IMG-b4-hist', value: 40 }])));
      addRow2('BillUtilities', ['UTL-b4', '2026-10', 'ไฟ', '', 100000, 300, '', '', '', 'IMG-b4-util', '', cf.app.makeDate(0)]);
      addRow2('BillAccounts', ['ACC-b4', 'ธนาคารทดสอบ', '', 'ชื่อทดสอบ', '', 'ไม่มี', '', 'IMG-b4-qr', '', false, false, 1, '', cf.app.makeDate(0)]);
      addRow2('BillFiles', ['IMGold-b4-orphan', 'image/png', Buffer.from('x').toString('base64'), 1, cf.app.makeDate(0)]);
      const sv = await capi('billBuilding.save', { _session: owner, values: { bill_logo: 'IMG-b4-logo', bill_signature: 'IMG-b4-sig' } });
      check('B4 ตั้งโลโก้/ลายเซ็นเป็นรูปทดสอบได้', sv.ok, true);

      const logN = () => JSON.stringify(cf.app.readRows('ActivityLog')).split('ล้างรูปที่ไม่ได้ใช้').length - 1;
      const log0 = logN();
      const n1 = cf.cleanupOrphanBlobs();
      check('B4 ล้าง: ลบเฉพาะรูปกำพร้าที่เก่า+สำรองแล้ว 1 รูป', [n1, has('IMG-b4-orphan')], [1, false]);
      check('B4 รูปที่มีที่อ้างถึงอยู่ครบ (ไฟ/ประวัติแก้/บิลสาธารณูปโภค/QR/โลโก้/ลายเซ็น)',
        ['IMG-b4-meter', 'IMG-b4-hist', 'IMG-b4-util', 'IMG-b4-qr', 'IMG-b4-logo', 'IMG-b4-sig'].map(has), [true, true, true, true, true, true]);
      check('B4 รูปอายุไม่ถึง 30 วันอยู่ · รูปที่ยังไม่สำรองอยู่', [has('IMG-b4-young'), has('IMG-b4-unsent')], [true, true]);
      check('B4 รูปรุ่นเก่าในชีต BillFiles ไม่ถูกแตะ', !!cf.app.findRow('BillFiles', 'IMGold-b4-orphan'), true);
      check('B4 บันทึกจำนวนที่ลบลงประวัติการแก้ไข', logN() - log0, 1);
      check('B4 ล้างซ้ำ ไม่มีอะไรเหลือให้ลบ → 0 และไม่เพิ่มบรรทัดประวัติ', [cf.cleanupOrphanBlobs(), logN() - log0], [0, 1]);

      // อ่านที่อ้างถึงไม่ได้ → ไม่ลบอะไรเลย
      mk('IMG-b4-orphan2', 32, true);
      const origRefs = cf.app.billImageRefsAmong;
      cf.app.billImageRefsAmong = () => { throw new Error('ทดสอบอ่านตารางไม่ได้'); };
      const nErr = cf.cleanupOrphanBlobs();
      cf.app.billImageRefsAmong = origRefs;
      check('B4 ตรวจที่อ้างถึงไม่ได้ (error) → ไม่ลบอะไรเลย', [nErr, has('IMG-b4-orphan2')], [0, true]);

      // ได้ค่า null/ค่าแปลกกลับมา → ไม่ลบอะไรเลย
      for (const bad of [null, undefined, 0, 'x']) {
        cf.app.billImageRefsAmong = () => bad;
        const nBad = cf.cleanupOrphanBlobs();
        cf.app.billImageRefsAmong = origRefs;
        check('B4 ตัวสแกนคืนค่า ' + String(bad) + ' → ไม่ลบอะไรเลย', [nBad, has('IMG-b4-orphan2')], [0, true]);
      }

      // สำรองล้มเหลว / Apps Script เก่า → ไม่ล้าง
      net.gasDown = true;
      let rb = await bkRun();
      check('B4 สำรองล้มเหลว (Apps Script ล่ม) → ไม่ล้างรูป', [rb.data.lastError !== '', has('IMG-b4-orphan2')], [true, true]);
      net.gasDown = false;
      net.oldGas = true;
      await bkRun();
      check('B4 Apps Script รุ่นเก่า → ไม่ล้างรูป', has('IMG-b4-orphan2'), true);
      net.oldGas = false;

      // สำรองสำเร็จครบ → ล้างต่อท้ายอัตโนมัติ (รูป unsent จะถูกส่งก่อน แต่ยังอายุเกิน 30 วัน + ไม่มีที่อ้างถึง จึงถูกล้างด้วยหลังส่งแล้ว)
      cf.store.blobDelete('IMG-b4-unsent');
      const log1 = logN();
      rb = await bkRun();
      check('B4 สำรองสำเร็จ → ล้างรูปกำพร้าต่อท้าย (รูป IMG-b4-orphan2 หาย)', [rb.data.lastError, has('IMG-b4-orphan2')], ['', false]);
      check('B4 หลังสำรองสำเร็จ รูปที่มีที่อ้างถึง/อายุไม่ถึงยังอยู่', ['IMG-b4-meter', 'IMG-b4-hist', 'IMG-b4-util', 'IMG-b4-qr', 'IMG-b4-logo', 'IMG-b4-sig', 'IMG-b4-young'].map(has), [true, true, true, true, true, true, true]);
      check('B4 รอบสำรองบันทึกจำนวนที่ลบ', logN() - log1, 1);

      // เอาที่อ้างถึงออก → ครั้งถัดไปลบได้ (ลบแถวมิเตอร์ที่อ้างรูป)
      const mrowFound = cf.app.findRow('BillMeters', 'MTR-b4a');
      cf.store.touchSheet('BillMeters');
      const grid = cf.store.loadSheet('BillMeters');
      const gi = grid.findIndex(r => r && r[0] === 'MTR-b4a');
      grid.splice(gi, 1); cf.store.touchSheet('BillMeters'); cf.store.flush();
      check('B4 (เตรียม) ลบแถวมิเตอร์ที่อ้างรูปแล้ว', [!!mrowFound, cf.cleanupOrphanBlobs(), has('IMG-b4-meter')], [true, 1, false]);

      await capi('billBuilding.save', { _session: owner, values: { bill_logo: '', bill_signature: '' } });
      ['IMG-b4-hist', 'IMG-b4-util', 'IMG-b4-qr', 'IMG-b4-logo', 'IMG-b4-sig', 'IMG-b4-young'].forEach(id => cf.store.blobDelete(id));
    }

    // ===== 2c-6 รูปบัตรประชาชน PID-: ไม่ออกไป Drive · ล้างกำพร้าแยกต่างหาก =====
    {
      const DAY = 86400000;
      const has = id => !!cf.store.blobGet(id);
      const mkP = (id, ageDays) => { cf.store.blobPut(id, 'image/png', b64(400), 1); cf.store.sql.exec('UPDATE blobs SET at = ? WHERE id = ?', Date.now() - ageDays * DAY, id); };
      const addRow2 = (sheet, cells) => { const grid = cf.store.loadSheet(sheet); grid.push(cells); cf.store.touchSheet(sheet); cf.store.flush(); };
      const drow = (id, ref, deletedAt) => [id, 'TN-x', 'idcard', ref, 'image/png', 1, '2026-12-01', 'test', deletedAt, deletedAt ? 'test' : '', '[]', '2026-12-01'];
      cf.app.ensureAll();
      mkP('PID-live', 5); mkP('PID-dead', 5); mkP('PID-gone', 5); mkP('PID-young', 0);
      addRow2('TenantDocs', drow('TDC-live', 'PID-live', ''));
      addRow2('TenantDocs', drow('TDC-gone', 'PID-gone', '2026-12-02'));   // ลบแล้วแต่รูปค้าง (ลบพลาด)

      check('PID: ไม่อยู่ในรายการรูปรอส่ง Drive (blobPending)', cf.store.blobPending(500).some(x => /^PID-/.test(x.id)), false);
      // ล้าง: ตรวจที่อ้างถึงไม่ได้ → ไม่ลบอะไร
      const origT = cf.app.tenantDocRefsAmong;
      cf.app.tenantDocRefsAmong = () => { throw new Error('ทดสอบ'); };
      const e1 = cf.cleanupOrphanBlobs();
      cf.app.tenantDocRefsAmong = () => null;
      const e2 = cf.cleanupOrphanBlobs();
      cf.app.tenantDocRefsAmong = origT;
      check('PID: ตรวจที่อ้างถึงไม่ได้ (error/ค่าแปลก) → ไม่ลบรูปบัตรเลย', [e1, e2, has('PID-dead'), has('PID-gone')], [0, 0, true, true]);
      cf.cleanupOrphanBlobs();
      check('PID: ล้างกำพร้า → ลบรูปไม่มีแถว + รูปของแถวที่ลบแล้ว · เก็บรูปที่ใช้งานอยู่ + รูปอายุไม่ถึง 1 วัน', [has('PID-dead'), has('PID-gone'), has('PID-live'), has('PID-young')], [false, false, true, true]);
      // สำรองลง Drive: ไม่มีรหัส/ข้อมูลรูปบัตรรั่วทั้งไฟล์ข้อมูลและชุดรูป
      net.bbk = [];
      const brp = await bkRun();
      check('PID: สำรองลง Drive ไม่รั่ว (ไฟล์ข้อมูลและชุดรูป) · รูปบัตรไม่ถูกนับว่าสำรองแล้ว', [brp.ok, net.bbk.length > 0, net.bbk.some(x => x.leak), net.bbk.some(x => (x.ids || []).some(i => /^PID-/.test(i))), cf.store.blobBackedUp('PID-live'), has('PID-live'), has('PID-young')], [true, true, false, false, false, true, true]);
      // รีวิว F ข้อ 2: alarm รายวันล้างรูปบัตรกำพร้าเอง ไม่ต้องรอสำรอง Drive สำเร็จ
      mkP('PID-dead2', 5);
      net.gasDown = true;
      await cf.alarm(); await settle();
      net.gasDown = false;
      check('PID: alarm ล้างรูปบัตรกำพร้าเอง (แม้ Drive ล่ม) · รูปที่ใช้งานอยู่ยังอยู่', [has('PID-dead2'), has('PID-live')], [false, true]);
      ['PID-live', 'PID-young'].forEach(id => cf.store.blobDelete(id));
      cf.app.ensureAll();
    }
  }

  /* ================================================================ */
  section('15. เว็บบิลค่าเช่า (M Corner Rent) — เว็บแยก ข้อมูลชุดเดียวกัน');
  {
    const rentWorker = (await import(require('url').pathToFileURL(path.join(ROOT, 'rent', 'server.mjs')).href)).default;
    const RENT = 'https://rent.example.workers.dev';
    const env = { MAIN: { fetch: r => cf.fetch(r) }, MAIN_ORIGIN: CF_ORIGIN };
    const rget = (p, init) => rentWorker.fetch(new Request(RENT + p, init), env);
    cf.env.RENT_URL = RENT;

    let r = await rget('/');
    let page = await r.text();
    check('เปิดเว็บบิลค่าเช่าได้', r.status, 200);
    check('เป็นหน้าของเว็บบิลค่าเช่า (ชื่อ + เมนูค่าเช่า)', /<title>M Corner Rent<\/title>/.test(page) && page.indexOf('ROUTES.rentHome') > 0, true);
    check('มีลิงก์กลับไประบบหลัก', page.indexOf('var MAIN_URL = "' + CF_ORIGIN + '"') > 0, true);
    check('ไม่มีแท็ก template ค้าง', /<\?/.test(page), false);
    page = await (await rget('/?key=' + adminKey)).text();
    check('ลิงก์กุญแจใช้กับเว็บบิลค่าเช่าได้', page.indexOf('var USER_ROLE  = "ผู้ดูแล"') > 0, true);
    const mf = await (await rget('/manifest.webmanifest')).json();
    check('ติดตั้งเป็นแอปแยกได้ (manifest ของตัวเอง)', [mf.short_name, mf.start_url], ['M Rent', '/']);
    check('ไอคอนของตัวเอง', (await rget('/icon-192.png')).headers.get('content-type'), 'image/png');
    check('service worker โหลดได้', (await rget('/sw.js')).status, 200);
    const post2 = (action, payload) => rget('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload }) }).then(x => x.json());
    const boot = await post2('app.bootstrap', { _session: ses2 });
    check('ใช้บัญชีผู้ใช้เดียวกับระบบหลัก', [boot.ok, boot.data && boot.data.isAdmin], [true, true]);
    const rooms = await post2('room.list', { _session: ses2 });
    check('เห็นห้องชุดเดียวกับระบบหลัก', JSON.stringify(rooms.data), JSON.stringify((await capi('room.list', { _session: ses2 })).data));
    // ใบแจ้งหนี้สำหรับพิมพ์ + ป้ายส่งแล้ว ผ่าน Worker และเว็บบิลค่าเช่า (ข้อมูลชุดเดียวกัน)
    {
      const g33 = await capi('billInv.get', { _session: ses2, month: '2033-04' });
      const issued33 = g33.data.rooms.filter(x => x.status === 'ออกแล้ว')[0];
      check('มีบิลที่ออกแล้วของเดือน 2033-04 ให้ทดสอบ', !!issued33, true);
      const docW = await capi('billInv.doc', { _session: ses2, month: '2033-04' });
      const docR = await post2('billInv.doc', { _session: ses2, month: '2033-04' });
      check('billInv.doc ผ่าน Worker และเว็บบิลค่าเช่า ได้ข้อมูลชุดเดียวกัน', [docW.ok, docR.ok, JSON.stringify(docR.data) === JSON.stringify(docW.data), docW.data.bills.some(b => b.docNo === issued33.invoice.docNo && !b.isDraft)], [true, true, true, true]);
      const mk = await post2('billInv.markSent', { _session: ses2, id: issued33.invoice.id, sent: true });
      const afterW = await capi('billInv.doc', { _session: ses2, month: '2033-04' });
      check('billInv.markSent ผ่านเว็บบิลค่าเช่า → ระบบหลักเห็นป้ายส่งแล้ว (เวลาตรงกัน)', [mk.ok, !!afterW.data.bills.filter(b => b.room === issued33.room)[0].sentAt, afterW.data.bills.filter(b => b.room === issued33.room)[0].sentAt === cf.app.readRows('BillInvoices').filter(r => r.id === issued33.invoice.id)[0].sentAt], [true, true, true]);
      const un = await capi('billInv.markSent', { _session: ses2, id: issued33.invoice.id, sent: false });
      check('ยกเลิกป้ายส่งแล้วผ่านระบบหลัก', [un.ok, (await post2('billInv.doc', { _session: ses2, month: '2033-04' })).data.bills.filter(b => b.room === issued33.room)[0].sentAt], [true, '']);
      const noAuth = await post2('billInv.markSent', { id: issued33.invoice.id, sent: true });
      check('ไม่ล็อกอินเรียก billInv.markSent / billInv.doc ไม่ได้', [noAuth.ok, (await post2('billInv.doc', { month: '2033-04' })).ok], [false, false]);
    }
    check('หน้าตั้งค่าการเชื่อมต่อเข้าจากเว็บนี้ไม่ได้', (await rget('/setup')).status, 404);
    check('ช่องทางซิงก์เข้าจากเว็บนี้ไม่ได้', (await rget('/sync/apply', { method: 'POST', body: '{}' })).status, 404);
    check('ระบบหลักมีลิงก์ไปเว็บบิลค่าเช่า', (await (await req('/')).text()).indexOf('var RENT_URL = "' + RENT + '"') > 0, true);
    r = await req('/rent');
    check('เปิด /rent ที่ระบบหลักตรง ๆ → พาไปเว็บบิลค่าเช่า', [r.status, r.headers.get('location')], [302, RENT + '/']);

    // เปิดด้วยเบราว์เซอร์จริง: ล็อกอิน → หน้าภาพรวมค่าเช่า
    const { chromium, devices } = require('playwright');
    const browser = await chromium.launch();
    // ส่งคำขอของเบราว์เซอร์ไปที่ worker จริง (เว็บบิลค่าเช่า → rent/server.mjs · ระบบหลัก → Durable Object)
    const routeTo = (bctx, re, handle) => bctx.route(re, async route => {
      const q = route.request();
      const u = new URL(q.url());
      const res = await handle(u.pathname + u.search,
        { method: q.method(), headers: q.headers(), body: q.method() === 'POST' ? q.postData() : undefined });
      route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
    });
    const login = async (pg, user, pass) => {
      await pg.waitForSelector('#authRoot input', { timeout: 20000 });
      await (await pg.$$('#authRoot input'))[0].fill(user);
      await pg.fill('#authRoot input[type=password]', pass);
      await pg.keyboard.press('Enter');
    };
    const loginAsOwner = pg => login(pg, 'owner', 'Owner#2026pass');
    const noOverflow = pg => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    // การ์ดห้องที่เลขห้องตรงเป๊ะ (ไม่ใช่แค่มีตัวเลขนี้อยู่ในข้อความ)
    const roomCard = (pg, no) => pg.locator('#view .bs-grid .room').filter({ has: pg.locator('.no', { hasText: new RegExp('^' + no + '$') }) });
    const phone = Object.assign({}, devices['iPhone 13'], { viewport: { width: 360, height: 740 } });
    // รูปทดสอบ (สร้างในเครื่อง): PNG จุดสุ่ม 2,000×2,000 ใหญ่กว่าเพดาน 400 KB หลายเท่า · PNG เล็ก · ไฟล์ .pdf ปลอม
    const makePng = (w, h) => {
      const zlib = require('zlib');
      const crcTab = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
      const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = crcTab[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
      const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
      const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
      const raw = Buffer.alloc((w * 3 + 1) * h);
      let s = 987654321;
      for (let y = 0; y < h; y++) { const o = y * (w * 3 + 1); for (let i = 0; i < w * 3; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; raw[o + 1 + i] = (s >>> 16) & 0xFC; } }
      return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
    };
    const BIG_PNG = makePng(2000, 2000), SMALL_PNG = makePng(48, 48);
    const FAKE_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
    // QR พร้อมเพย์สมมติ (เบอร์ 0800000099 ไม่ใช่เบอร์จริง) — ใส่ผ่านตัวอ่านจำลอง window.jsQR ในเบราว์เซอร์
    const tlv = (t, v) => t + String(v.length).padStart(2, '0') + v;
    const QR_PP = tlv('00', '01') + tlv('01', '11') + tlv('29', tlv('00', 'A000000677010111') + tlv('01', '0066800000099')) + tlv('58', 'TH') + '6304ABCD';

    /* ===== 2e: alarm จบการเข้าพักที่ถึงวันย้ายออก — ต้อง commit (ไม่หายหลังโหลดฐานข้อมูลใหม่) ===== */
    {
      const dd = n => new Date(Date.now() + n * 864e5 + 7 * 36e5).toISOString().slice(0, 10);
      const AE_ROOM = (() => { const act = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room))); const r = cf.app.readRows('Rooms').map(x => String(x.room)).filter(x => !act.has(x)); return r[r.length - 1]; })();
      const aeT = (await capi('tenancy.save', { _session: ses2, record: { room: AE_ROOM, tenant: { name: 'ผู้เช่าครบวันย้ายออก', phone: '0811110001' }, moveInDate: dd(-60), contractStart: dd(-60), contractMonths: 12 } })).data.tenancy;
      await capi('tenancy.end', { _session: ses2, id: aeT.id, moveOutDate: dd(3), reason: 'ทดสอบ alarm' });
      const planned = cf.app.readRows('Tenancies').filter(t => t.id === aeT.id)[0];
      check('2e: แจ้งย้ายล่วงหน้า → ยังใช้งาน มีวันย้ายออก', [planned.status, planned.moveOutDate], ['active', dd(3)]);
      // ย้อนวันที่ในฐานข้อมูลให้ถึงกำหนด (จำลองว่าเวลาผ่านไป) แล้วโหลดฐานข้อมูลใหม่
      cf.store.sql.exec("UPDATE cells SET v = REPLACE(v, ?, ?) WHERE sheet = 'Tenancies' AND v LIKE ?", dd(3), dd(-1), '%' + aeT.id + '%');
      cf.store.reset(); cf.boot();
      await cf.alarm(); await settle();
      cf.store.reset(); cf.boot();                                   // ถ้า alarm ไม่ commit การจบการเข้าพักจะหายตรงนี้
      const ended = cf.app.readRows('Tenancies').filter(t => t.id === aeT.id)[0];
      check('2e: alarm จบการเข้าพักที่ถึงวันย้ายออก และ commit ลงฐานข้อมูล (หลังโหลดใหม่ยังจบอยู่)', [ended.status, ended.moveOutDate, String(ended.history).includes('auto')], ['ended', dd(-1), true]);
      await capi('tenancy.remove', { _session: ses2, id: aeT.id, reason: 'เก็บกวาดเทสต์ alarm 2e' });
    }

    /* ===== 2c-7 เซ็นสัญญาออนไลน์: เส้นทางสาธารณะ /sign (ระบบหลัก + เว็บบิลค่าเช่า) + หน้าเซ็นบนมือถือ 360px ===== */
    {
      const SG_ROOM = (() => { const act = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room))); const r = cf.app.readRows('Rooms').map(x => String(x.room)).filter(x => !act.has(x)); return r[r.length - 1]; })();
      const sgT = (await capi('tenancy.save', { _session: ses2, record: { room: SG_ROOM, tenant: { name: 'ผู้เช่าเซ็นออนไลน์', phone: '0811110000' }, moveInDate: '2026-12-01', contractStart: '2026-12-01', contractMonths: 12 } })).data.tenancy;
      const sgTok = (await capi('signLink.issue', { _session: ses2, tenancyId: sgT.id })).data.token;
      const withIp = (ip, p, body) => cf.fetch(new Request(CF_ORIGIN + p, body === undefined ? { headers: { 'cf-connecting-ip': ip } } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip }, body: JSON.stringify(body) }));
      const rpost = (p, body, ip) => rget(p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip || '203.0.113.20' }, body: JSON.stringify(body) });

      const gp = await withIp('203.0.113.10', '/sign/' + sgTok);
      const gt = await gp.text();
      check('หน้า /sign/<กุญแจ>: 200 · no-referrer · noindex · no-store · CSP จำกัด', [gp.status, gp.headers.get('referrer-policy'), /noindex/.test(gp.headers.get('x-robots-tag') || ''), gp.headers.get('cache-control'), /default-src 'none'/.test(gp.headers.get('content-security-policy') || ''), /frame-ancestors 'none'/.test(gp.headers.get('content-security-policy') || '')], [200, 'no-referrer', true, 'no-store', true, true]);
      check('หน้าเซ็นเป็นหน้าเปล่าคงที่: ไม่มีกุญแจ/ข้อมูลห้อง/โค้ดของแอปหลัก · มี meta noindex+no-referrer · เล็ก', [gt.indexOf(sgTok) < 0, gt.indexOf('ผู้เช่าเซ็นออนไลน์') < 0, /callApi|S\.boot|PAGES = \[|admin_token/.test(gt), /name="robots" content="noindex/.test(gt), /name="referrer" content="no-referrer"/.test(gt), gt.length < 20000], [true, true, false, true, true, true]);
      check('/sign ที่ไม่มีกุญแจ/มีหลายส่วน → ไม่พบ', [(await withIp('203.0.113.10', '/sign')).status, (await withIp('203.0.113.10', '/sign/a/b')).status, (await withIp('203.0.113.10', '/sign/%3Cscript%3E')).status], [404, 404, 404]);
      const vmain = await withIp('203.0.113.10', '/sign/api', { action: 'sign.view', token: sgTok });
      const vj = await vmain.json();
      check('POST /sign/api sign.view (ระบบหลัก): ได้สัญญาของห้องนี้ · ไม่มี no-store ผิด · noindex', [vmain.status, vj.ok, vj.data.room, vj.data.contractHtml.indexOf('ผู้เช่าเซ็นออนไลน์') >= 0, vmain.headers.get('cache-control'), /noindex/.test(vmain.headers.get('x-robots-tag') || '')], [200, true, SG_ROOM, true, 'no-store', true]);
      const others = [];
      for (const a of ['billFile.get', 'auth.me', 'auth.login', 'tenancy.list', 'signLink.issue', 'signLink.status', 'tenantDoc.list', 'app.bootstrap', 'sign.admin']) {
        const r = await withIp('203.0.113.11', '/sign/api', { action: a, token: sgTok, payload: {}, id: 'x', tenancyId: sgT.id, _session: ses2, _key: adminKey });
        others.push([r.status, (await r.json()).ok]);
      }
      check('ทาง /sign/api รับแค่ 2 คำสั่ง: อย่างอื่นทั้งหมดถูกปฏิเสธ (แม้ส่ง session เจ้าของมาด้วย)', others, others.map(() => [404, false]));
      check('/api ปกติเรียก sign.view/sign.submit ไม่ได้ (ไม่อยู่ในระบบคำสั่งหลัก)', [(await capi('sign.view', { token: sgTok })).ok, (await capi('sign.submit', { token: sgTok })).ok], [false, false]);

      // เว็บบิลค่าเช่า ต้องส่งต่อ /sign ด้วย (และเฉพาะรูปแบบที่ถูกต้อง)
      const rp = await rget('/sign/' + sgTok, { headers: { 'cf-connecting-ip': '203.0.113.12' } });
      check('เว็บบิลค่าเช่าส่งต่อ GET /sign/<กุญแจ> ได้ (หัวความปลอดภัยครบ)', [rp.status, rp.headers.get('referrer-policy'), /noindex/.test(rp.headers.get('x-robots-tag') || ''), (await rp.text()).indexOf('เซ็นสัญญาเช่า') > 0], [200, 'no-referrer', true, true]);
      const rv = await (await rpost('/sign/api', { action: 'sign.view', token: sgTok })).json();
      check('เว็บบิลค่าเช่าส่งต่อ POST /sign/api ได้', [rv.ok, rv.data.room], [true, SG_ROOM]);
      check('เว็บบิลค่าเช่าไม่ส่งต่อเส้นทางอื่นใต้ /sign', [(await rget('/sign/' + sgTok + '/x')).status, (await rget('/sign/')).status, (await rpost('/sign/other', {})).status, (await rget('/sign/api/x')).status, (await rget('/sign/a%20b')).status], [404, 404, 404, 404, 404]);

      // จำกัดความถี่ต่อ IP ผ่าน HTTP (IP เฉพาะของเทสต์นี้)
      const RL = '198.51.100.200', wr = [];
      for (let i = 0; i < 20; i++) wr.push((await withIp(RL, '/sign/api', { action: 'sign.view', token: 'Z'.repeat(32) })).status);
      const blocked = await withIp(RL, '/sign/api', { action: 'sign.view', token: sgTok });
      check('เดากุญแจผิดครบ 20 ครั้งจาก IP เดียว → 429 แม้กุญแจถูก (เก็บแค่แฮช IP) · IP อื่นใช้ได้', [wr.every(x => x === 404), blocked.status, (await blocked.json()).ok, (await withIp('198.51.100.201', '/sign/api', { action: 'sign.view', token: sgTok })).status, cf.app.readRows('SignLinks').every(r => !String(r.ipHash).includes(RL))], [true, 429, false, 200, true]);

      // หน้าเซ็นบนมือถือ 360px (ผ่านเว็บบิลค่าเช่า)
      const sctx = await browser.newContext(phone);
      const sp = await sctx.newPage(), serrs = [], reqs = [];
      sp.on('pageerror', e => serrs.push(String(e)));
      sp.on('request', q => reqs.push(q.url()));
      await routeTo(sctx, /^https:\/\/rent\.example\.workers\.dev\//, (pth, init) => rget(pth, Object.assign({}, init, { headers: Object.assign({}, init.headers, { 'cf-connecting-ip': '203.0.113.77' }) })));
      await sp.goto(RENT + '/sign/' + sgTok);
      await sp.waitForSelector('#cons', { timeout: 20000 }).catch(() => {});
      check('360px: หน้าเซ็นแสดงสัญญา + บันทึกสภาพห้อง + ช่องเซ็น · ไม่ล้นด้านข้าง', [await noOverflow(sp), await sp.$$eval('.doc', e => e.length), /ผู้เช่าเซ็นออนไลน์/.test(await sp.innerText('.doc')), await sp.$$('#pad').then(a => a.length), new RegExp('ห้อง ' + SG_ROOM).test(await sp.innerText('#ttl'))], [0, 1, true, 1, true]);
      check('360px: ไม่มีเมนู/ล็อกอินของแอปหลักในหน้าเซ็น · ไม่เรียก /api ปกติ', [await sp.$$eval('.nav-item, #authRoot, .brand', e => e.length), reqs.some(u => /\/api$/.test(u) && !/\/sign\/api$/.test(u))], [0, false]);
      await sp.click('#go');
      check('360px: กดเซ็นโดยไม่ติ๊กยอมรับ → ขึ้นข้อความเตือน', /ติ๊กยอมรับ/.test(await sp.innerText('#msg')), true);
      await sp.check('#cons'); await sp.fill('#nm', 'ผู้เช่าเซ็นออนไลน์');
      await sp.click('#go');
      check('360px: ยังไม่วาดลายเซ็น → เตือน', /วาดลายเซ็น/.test(await sp.innerText('#msg')), true);
      const bb = await sp.$eval('#pad', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      await sp.mouse.move(bb.x + 20, bb.y + 40); await sp.mouse.down(); await sp.mouse.move(bb.x + bb.w / 2, bb.y + bb.h - 30, { steps: 8 }); await sp.mouse.move(bb.x + bb.w - 20, bb.y + 30, { steps: 8 }); await sp.mouse.up();
      await sp.click('#go');
      await sp.waitForFunction(() => /เซ็นแล้ว/.test(document.getElementById('root').innerText), null, { timeout: 15000 }).catch(() => {});
      await settle();
      const doneRow = cf.app.readRows('SignLinks').filter(r => r.usedAt)[0];
      check('360px: เซ็นสำเร็จ → ขึ้น "เซ็นแล้ว" · สัญญาหายจากหน้า · บันทึกลายเซ็น+ชื่อ+แฮช', [/เซ็นแล้ว/.test(await sp.innerText('#root')), await sp.$$('.doc').then(a => a.length), doneRow && doneRow.signerName, !!(doneRow && doneRow.signatureBlobRef && doneRow.contractHash && doneRow.conditionHash)], [true, 0, 'ผู้เช่าเซ็นออนไลน์', true]);
      await sp.reload(); await sp.waitForFunction(() => /เซ็นแล้ว/.test(document.getElementById('root').innerText), null, { timeout: 15000 }).catch(() => {});
      check('360px: เปิดลิงก์ที่ใช้แล้วอีกครั้ง → เห็นแค่ "เซ็นแล้ว" ไม่มีสัญญา', [await sp.$$('.doc').then(a => a.length), /เซ็นแล้ว/.test(await sp.innerText('#root')), await noOverflow(sp)], [0, true, 0]);
      check('360px: หน้าเซ็นไม่มี JS error', serrs, []);
      await sctx.close();
      // ผู้ดูแลเห็นลายเซ็นในสัญญา
      const rcd = await capi('contract.render', { _session: ses2, tenancyId: sgT.id });
      check('หลังเซ็น: สัญญาฝั่งผู้ดูแลมีลายเซ็น + วันที่', [rcd.ok, /ct-sigimg" alt="ลายเซ็นผู้เช่า"/.test(rcd.data.html), rcd.data.html.indexOf('เซ็นออนไลน์เมื่อ') >= 0], [true, true, true]);
      // เก็บกวาด
      await capi('tenancy.end', { _session: ses2, id: sgT.id, moveOutDate: '2026-12-02' });
      await capi('tenancy.remove', { _session: ses2, id: sgT.id, reason: 'เก็บกวาดเทสต์ 2c-7' });
      { cf.store.touchSheet('Tenants'); const tg = cf.store.loadSheet('Tenants');
        for (let i = tg.length - 1; i >= 1; i--) if (tg[i] && /ผู้เช่าเซ็นออนไลน์/.test(tg[i].join('|'))) tg.splice(i, 1);
        cf.store.flush(); }

      /* ---- 2c-8 รอบแก้สุดท้าย ข้อ 12: สัญญาถูกแก้ระหว่างที่ผู้เช่ากำลังอ่าน → 409 → หน้าโหลดฉบับล่าสุดให้เอง ---- */
      {
        const t2 = (await capi('tenancy.save', { _session: ses2, record: { room: SG_ROOM, tenant: { name: 'ผู้เช่าเซ็นรอบสอง', phone: '0811110001' }, moveInDate: '2026-12-02', contractStart: '2026-12-02', contractMonths: 12 } })).data.tenancy;
        const tok2 = (await capi('signLink.issue', { _session: ses2, tenancyId: t2.id })).data.token;
        const c2 = await browser.newContext(phone), p2 = await c2.newPage(), e2 = [];
        p2.on('pageerror', e => e2.push(String(e)));
        await routeTo(c2, /^https:\/\/rent\.example\.workers\.dev\//, (pth, init) => rget(pth, Object.assign({}, init, { headers: Object.assign({}, init.headers, { 'cf-connecting-ip': '203.0.113.78' }) })));
        await p2.goto(RENT + '/sign/' + tok2);
        await p2.waitForSelector('#cons', { timeout: 20000 }).catch(() => {});
        check('360px: หน้าเซ็นเปิดครั้งแรกยังไม่มีข้อความแจ้งสัญญาเปลี่ยน', (await p2.$$('#notice')).length, 0);
        await p2.check('#cons'); await p2.fill('#nm', 'ผู้เช่าเซ็นรอบสอง');
        await p2.locator('#pad').scrollIntoViewIfNeeded();
        const bb2 = await p2.$eval('#pad', e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
        await p2.mouse.move(bb2.x + 20, bb2.y + 40); await p2.mouse.down(); await p2.mouse.move(bb2.x + bb2.w / 2, bb2.y + bb2.h - 30, { steps: 8 }); await p2.mouse.move(bb2.x + bb2.w - 20, bb2.y + 30, { steps: 8 }); await p2.mouse.up();
        await capi('contract.saveRoomText', { _session: ses2, tenancyId: t2.id, html: '<p>ข้อความใหม่หลังผู้เช่าเปิดอ่านแล้ว</p>' });
        await p2.click('#go');
        await p2.waitForSelector('#notice', { timeout: 15000 }).catch(() => {});
        await settle();
        check('360px: สัญญาถูกแก้ระหว่างอ่าน → กดเซ็นแล้วหน้าโหลดฉบับล่าสุดเอง + ข้อความแจ้งภาษาไทย · ไม่เซ็นให้', [/แก้ไขหลังจากที่คุณเปิดอ่าน/.test(await p2.innerText('#notice').catch(() => '')), /ข้อความใหม่หลังผู้เช่าเปิดอ่านแล้ว/.test(await p2.innerText('#root')), cf.app.readRows('SignLinks').filter(r => String(r.tenancyId) === t2.id && r.usedAt).length], [true, true, 0]);
        check('360px: โหลดใหม่แล้วต้องติ๊กยอมรับ/วาดลายเซ็นใหม่ · ไม่ล้นจอ · ไม่มี JS error', [await p2.isChecked('#cons'), await noOverflow(p2), e2], [false, 0, []]);
        await c2.close();
        await capi('tenancy.end', { _session: ses2, id: t2.id, moveOutDate: '2026-12-02' });
        await capi('tenancy.remove', { _session: ses2, id: t2.id, reason: 'เก็บกวาดเทสต์ 2c-8' });
        { cf.store.touchSheet('Tenants'); const tg2 = cf.store.loadSheet('Tenants');
          for (let i = tg2.length - 1; i >= 1; i--) if (tg2[i] && /ผู้เช่าเซ็นรอบสอง/.test(tg2[i].join('|'))) tg2.splice(i, 1);
          cf.store.flush(); }
      }
    }
    for (const [name, opt] of [['คอม', { viewport: { width: 1366, height: 900 } }], ['มือถือ 360px', phone]]) {
      const isPhone = name !== 'คอม';
      const bctx = await browser.newContext(opt);
      const pg = await bctx.newPage();
      const errs = [];
      pg.on('pageerror', e => errs.push(String(e)));
      await routeTo(bctx, /^https:\/\/rent\.example\.workers\.dev\//, rget);
      await bctx.route(/fonts\.(googleapis|gstatic)/, rt => rt.abort());
      await pg.goto(RENT + '/');
      await loginAsOwner(pg);
      const ok = await pg.waitForFunction(() => /อัตราเข้าพัก/.test(document.getElementById('view')?.innerText), null, { timeout: 30000 }).then(() => true, () => false);
      check(name + ': ล็อกอินแล้วเห็นภาพรวมค่าเช่า + ผังห้อง', ok, true);
      // หลังล็อกอินครั้งแรกระบบถามว่าจะตั้ง PIN ไหม — ตอบ "ไว้ก่อน" แบบผู้ใช้จริง
      await pg.getByText('ไว้ก่อน').click({ timeout: 5000 }).catch(() => {});
      const nav = await pg.$$eval('.nav-item', els => els.map(e => e.innerText.trim()));
      check(name + ': เมนูเฉพาะงานค่าเช่า 13 หน้า (รวมรายงานสรุป · จองห้อง) (มี "ตั้งค่าหอพัก" "จดมิเตอร์" และ "บิลค่าเช่า")', [nav.length, nav.some(t => /ตั้งค่าหอพัก/.test(t)), nav.some(t => /จดมิเตอร์/.test(t))], [13, true, true]);
      check(name + ': หัวข้อ "ระบบ" ในเมนูขึ้นครั้งเดียว', await pg.$$eval('.nav-sec', els => els.filter(e => e.textContent.trim() === 'ระบบ').length), 1);
      check(name + ': ชื่อเว็บที่หัวเมนู', /M Corner Rent/.test(await pg.innerText('.brand')), true);
      check(name + ': ผังห้องครบ 24 ห้อง', (await pg.$$('#view .room')).length, 24);
      await pg.evaluate(() => go('finance'));
      await pg.waitForFunction(() => /รายรับ/.test(document.getElementById('view')?.innerText), null, { timeout: 15000 }).catch(() => {});
      check(name + ': เปิดหน้ารายรับ-รายจ่ายของระบบหลักได้', /รายรับ/.test(await pg.innerText('#view')), true);
      await pg.evaluate(() => go('rentHome'));
      await pg.waitForTimeout(800);
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'rent-' + (isPhone ? 'phone' : 'desk') + '.png') });
      check(name + ': จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);

      /* ---- ตั้งค่าบิล: เมนู → แท็บค่าเช่าห้อง → เลือกหลายห้อง → บันทึก ---- */
      // ตั้งค่าเริ่มก่อนทุกรอบ ให้ทั้งรอบคอมและมือถือพิสูจน์การแก้จากหน้าเว็บจริง (ไม่ใช่ค่าที่ค้างจากรอบก่อน)
      await capi('billBuilding.save', { _session: ses2, values: { bill_due_day: '10' } });
      await capi('billRoom.save', { _session: ses2, rooms: ['111'], patch: { rentRoom: 2750, rentFurniture: 0 } });
      if (isPhone) await pg.click('#tab-more');            // มือถือ: เมนูอยู่ในลิ้นชัก "เพิ่มเติม"
      await pg.click('#nav-billSettings', { timeout: 5000 }).catch(() => {});
      const opened = await pg.waitForSelector('#view .bs-tabs', { timeout: 15000 }).then(() => true, () => false);
      check(name + ': กดเมนู "ตั้งค่าหอพัก" แล้วเห็นแถบแท็บ', [opened, await pg.innerText('#pageTitle')], [true, 'ตั้งค่าหอพัก']);
      check(name + ': ตั้งค่าหอพัก — ลำดับแท็บเหมือน Horga', await pg.$$eval('#bsTabs .bs-tab', e => e.map(x => x.innerText.trim())), ['ข้อมูลหอพัก', 'บิล', 'ค่าน้ำ-ค่าไฟ', 'ค่าเช่าห้อง', 'ค่าบริการ-ส่วนลด', 'ค่าปรับ', 'บัญชีธนาคาร', 'บิลไฟ-ประปา', 'LINE OA', 'สัญญาเช่า']);
      check(name + ': ตั้งค่าหอพัก — "ข้อมูลหอพัก" มีวันทำบิล/วันสิ้นสุดชำระ · แท็บ "บิล" มีผู้ออกบิล/เลข Horga', [await pg.$$eval('#view dt', e => e.map(x => x.innerText)).then(a => a.some(t => /วันทำบิล/.test(t)) && a.some(t => /วันสิ้นสุดชำระ/.test(t))), await (async () => { await pg.click('.bs-tab[data-bs-tab="bill"]'); return pg.$$eval('#view dt', e => e.map(x => x.innerText)).then(a => a.some(t => /ชื่อที่แสดงบนบิล/.test(t)) && a.some(t => /Horga/.test(t))); })()], [true, true]);
      await pg.click('.bs-tab[data-bs-tab="info"]').catch(() => {});
      await pg.click('.bs-tab[data-bs-tab="rent"]').catch(() => {});
      await pg.waitForSelector('#view .bs-grid .room', { timeout: 10000 }).catch(() => {});
      check(name + ': แท็บค่าเช่าห้องเห็นการ์ด 24 ห้อง', (await pg.$$('#view .bs-grid .room')).length, 24);
      await roomCard(pg, '111').click({ timeout: 5000 }).catch(() => {});
      await pg.click('.bs-floor[data-floor="2"] >> text=เลือกทั้งชั้น', { timeout: 5000 }).catch(() => {});
      check(name + ': แตะ 111 + "เลือกทั้งชั้น" ชั้น 2 → แถบล่าง "เลือก 6 ห้อง"',
        /เลือก 6 ห้อง/.test(await pg.innerText('.bs-bar', { timeout: 3000 }).catch(() => '')), true);
      check(name + ': ห้องที่เลือกมีเครื่องหมายบนการ์ด', (await pg.$$('#view .room.bs-on')).length, 6);
      await pg.click('.bs-bar >> text=กำหนดค่าเช่า', { timeout: 5000 }).catch(() => {});
      await pg.fill('#f_rentRoom', '2600', { timeout: 5000 }).catch(() => {});
      await pg.fill('#f_rentFurniture', '1200', { timeout: 5000 }).catch(() => {});
      await pg.click('#bsSave', { timeout: 5000 }).catch(() => {});
      const shows3800 = await pg.waitForFunction(() => {
        const c = [...document.querySelectorAll('#view .bs-grid .room')].find(e => e.querySelector('.no').textContent.trim() === '111');
        return !!c && /3,800/.test(c.innerText) && !document.getElementById('modalRoot').innerHTML;
      }, null, { timeout: 15000 }).then(() => true, () => false);
      check(name + ': กรอกค่าห้อง 2600 เฟอร์ฯ 1200 แล้วบันทึก → การ์ด 111 โชว์ 3,800', shows3800, true);
      const gs = (await capi('billset.get', { _session: ses2 })).data || { rooms: [] };
      const r212 = gs.rooms.find(x => String(x.room) === '212') || {};
      check(name + ': ห้องทั้งชั้น 2 ได้ค่าเดียวกัน และค่าเช่าในทะเบียนห้องตามมา (212)',
        [Number(r212.rentRoom), Number(r212.rentFurniture), Number(r212.rent), r212.rentMismatch], [2600, 1200, 3800, false]);
      check(name + ': บันทึกแล้วยังเลือกห้องเดิมไว้ (ตั้งน้ำแล้วตั้งไฟต่อได้)', /เลือก 6 ห้อง/.test(await pg.innerText('.bs-bar').catch(() => '')), true);
      check(name + ': แท็บค่าเช่าห้อง — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);

      // เลื่อนลงสุด: การ์ดแถวสุดท้ายต้องไม่ถูกแถบล่างบัง · มือถือ: แถบล่างต้องไม่ทับแถบเมนูล่าง
      await pg.click('.bs-bar >> text=ล้าง', { timeout: 5000 });
      check(name + ': ปุ่ม "ล้าง" ที่แถบล่างเคลียร์ห้องที่เลือก', /เลือก 0 ห้อง/.test(await pg.innerText('.bs-bar')), true);
      {   // ห้องที่ยังไม่เคยตั้งค่าเช่าแยก (ไม่มีแถว BillRooms): ฟอร์มค่าเช่าเตือนว่าค่าห้องเริ่มจากยอดรวมในทะเบียน
        await pg.evaluate(() => { BS.data.rooms.forEach(r => { if (String(r.room) === '516') r.hasRow = false; }); });
        await roomCard(pg, '516').click({ timeout: 5000 });
        await pg.click('.bs-bar >> text=กำหนดค่าเช่า', { timeout: 5000 });
        const freshNote = await pg.innerText('[data-bs-fresh-note]', { timeout: 3000 }).catch(() => '');
        check(name + ': ฟอร์มค่าเช่าห้องที่ยังไม่เคยตั้งแยก → เตือนให้ลดค่าห้องตอนแยกค่าเฟอร์นิเจอร์',
          [/516/.test(freshNote), /ค่าเช่ารวมในทะเบียนห้อง/.test(freshNote), /ลดค่าห้อง/.test(freshNote)], [true, true, true]);
        await pg.evaluate(() => closeModal());
        await pg.evaluate(() => { BS.data.rooms.forEach(r => { r.hasRow = true; }); });
        await pg.click('.bs-bar >> text=ล้าง', { timeout: 5000 });
        await roomCard(pg, '111').click({ timeout: 5000 });
        await pg.click('.bs-bar >> text=กำหนดค่าเช่า', { timeout: 5000 });
        check(name + ': ห้องที่เคยตั้งค่าเช่าแล้ว → ไม่มีข้อความเตือนนี้', await pg.locator('[data-bs-fresh-note]').count(), 0);
        await pg.evaluate(() => closeModal());
        await pg.click('.bs-bar >> text=ล้าง', { timeout: 5000 });
      }
      await roomCard(pg, '514').click({ timeout: 5000 }).catch(() => {});
      await pg.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await pg.waitForTimeout(250);
      const cover = await pg.evaluate(() => {
        const rooms = document.querySelectorAll('#view .bs-grid .room');
        const bar = document.querySelector('.bs-bar');
        if (!rooms.length || !bar) return null;
        const tab = document.getElementById('tabBar').getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        return { last: rooms[rooms.length - 1].getBoundingClientRect().bottom, barTop: b.top, barBottom: b.bottom,
                 tabTop: tab.height ? tab.top : innerHeight };
      });
      check(name + ': เลื่อนสุดแล้วการ์ดแถวสุดท้ายไม่ถูกแถบล่างบัง', !!cover && cover.last < cover.barTop, true);
      await pg.evaluate(() => window.scrollTo(0, 0));
      await pg.waitForTimeout(150);
      const top = await pg.evaluate(() => {
        const bar = document.querySelector('.bs-bar');
        const tab = document.getElementById('tabBar').getBoundingClientRect();
        const b = bar ? bar.getBoundingClientRect() : null;
        return b && { top: b.top, bottom: b.bottom, tabTop: tab.height ? tab.top : innerHeight };
      });
      check(name + ': แถบล่างค้างอยู่ในจอ (เห็นได้ทั้งตอนอยู่บนสุด) และไม่ทับแถบเมนูล่าง',
        !!top && top.top < top.tabTop && top.bottom <= top.tabTop + 1, true);
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'billset-rent-' + (isPhone ? 'phone' : 'desk') + '.png'), fullPage: isPhone });

      // แท็บข้อมูลหอ: แก้วันครบกำหนดเป็น 5 → โหลดหน้าใหม่ยังเป็น 5
      await pg.click('.bs-tab[data-bs-tab="info"]').catch(() => {});
      await pg.click('[data-bs-edit="cycle"]', { timeout: 5000 }).catch(() => {});
      await pg.fill('#f_bill_due_day', '5', { timeout: 5000 }).catch(() => {});
      await pg.click('#bsSave', { timeout: 5000 }).catch(() => {});
      await pg.waitForFunction(() => !document.getElementById('modalRoot').innerHTML, null, { timeout: 15000 }).catch(() => {});
      check(name + ': แท็บข้อมูลหอ — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      await pg.reload();
      await pg.waitForSelector('#view .bs-tabs', { timeout: 20000 }).catch(() => {});
      await pg.click('.bs-tab[data-bs-tab="info"]').catch(() => {});
      const due = await pg.innerText('[data-bs-k="bill_due_day"]', { timeout: 5000 }).catch(() => '');
      check(name + ': แก้วันครบกำหนดเป็น 5 แล้วบันทึก → โหลดใหม่ยังเป็น 5',
        [/(^|\D)5(\D|$)/.test(due), ((await capi('billset.get', { _session: ses2 })).data || { building: {} }).building.bill_due_day], [true, '5']);
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'billset-info-' + (isPhone ? 'phone' : 'desk') + '.png'), fullPage: isPhone });

      /* ---- แท็บค่าน้ำ-ค่าไฟ / ค่าบริการ-ส่วนลด / ค่าปรับ (ไม่กลืน error — ล้มตรงไหนให้เห็นตรงนั้น) ---- */
      const MODAL_GONE = () => !document.getElementById('modalRoot').innerHTML;
      const modalClosed = () => pg.waitForFunction(MODAL_GONE, null, { timeout: 15000 });
      const pickMethod = (page, mname) => page.locator('#modalRoot .bs-opt')
        .filter({ hasText: new RegExp('^\\s*' + mname.replace(/[()]/g, '\\$&') + '\\s*$') }).click({ timeout: 5000 });
      const cardText = async (page, no) => (await roomCard(page, no).innerText({ timeout: 5000 })).replace(/\s+/g, ' ');
      const setup = (await capi('billset.get', { _session: ses2 })).data;
      // เริ่มจากสภาพสะอาดทุกรอบ (คอม + มือถือ ใช้ข้อมูลชุดเดียวกัน)
      for (const sv of setup.services) await capi('billService.delete', { _session: ses2, id: sv.id });
      await capi('billBuilding.save', { _session: ses2, values: { bill_late_mode: 'ดอกเบี้ยผิดนัด', bill_late_interest: '5', bill_late_daily: '0', bill_late_cap: '0', bill_late_tiers: '[]' } });
      await capi('billRoom.save', { _session: ses2, rooms: ['511'], patch: { lateFeeMode: '' } });
      await capi('billRoom.save', { _session: ses2, rooms: ['115'], patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}', elecMethod: 'ไม่เก็บ', elecRate: '', elecParams: '{}' } });

      // --- ค่าน้ำ-ค่าไฟ ---
      await pg.click('.bs-tab[data-bs-tab="utility"]', { timeout: 5000 });
      await pg.waitForFunction(() => document.querySelectorAll('#view .bs-grid .room').length === 24, null, { timeout: 10000 });
      check(name + ': แท็บค่าน้ำ-ค่าไฟ เห็นการ์ด 24 ห้อง ทุกใบมี 💧 และ ⚡', await pg.$$eval('#view .bs-grid .room', els => els.every(e => /💧/.test(e.innerText) && /⚡/.test(e.innerText))), true);
      check(name + ': แท็บค่าน้ำ-ค่าไฟ — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      await roomCard(pg, '115').click({ timeout: 5000 });
      await pg.click('.bs-bar >> text=กำหนดค่าน้ำ', { timeout: 5000 });
      check(name + ': กำหนดค่าน้ำ — รายการวิธีคิดครบตามที่เซิร์ฟเวอร์ส่ง (' + setup.methods.length + ' แบบ รวมรายหัว)',
        await pg.$$eval('#modalRoot .bs-opt', els => els.map(e => e.textContent.trim())), setup.methods);
      await pickMethod(pg, 'เหมาจ่ายรายเดือน');
      await pg.fill('#bsu_flat', '100', { timeout: 5000 });
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '115' && /100 บาท\/เดือน/.test(e.innerText)), null, { timeout: 15000 });
      check(name + ': น้ำเหมาจ่ายรายเดือน 100 → การ์ด 115 โชว์ "100 บาท/เดือน"', /💧 100 บาท\/เดือน/.test(await cardText(pg, '115')), true);
      check(name + ': บันทึกน้ำแล้วยังเลือกห้อง 115 ไว้ (ตั้งไฟต่อได้)', /เลือก 1 ห้อง/.test(await pg.innerText('.bs-bar')), true);

      await pg.click('.bs-bar >> text=กำหนดค่าไฟ', { timeout: 5000 });
      check(name + ': กำหนดค่าไฟ — ไม่มีวิธี "เหมาจ่ายรายหัว"', (await pg.$$eval('#modalRoot .bs-opt', els => els.map(e => e.textContent.trim()))).length, setup.methods.length - 1);
      await pickMethod(pg, 'คิดตามจริง');
      await pg.fill('#bsu_rate', '8.5', { timeout: 5000 });
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '115' && /8\.50 บาท\/หน่วย/.test(e.innerText)), null, { timeout: 15000 });
      let g115 = ((await capi('billset.get', { _session: ses2 })).data.rooms.find(x => String(x.room) === '115')) || {};
      check(name + ': ไฟคิดตามจริง 8.5 → การ์ด 115 โชว์ "8.50 บาท/หน่วย" และเก็บในระบบ',
        [/⚡ 8\.50 บาท\/หน่วย/.test(await cardText(pg, '115')), g115.elecMethod, Number(g115.elecRate), JSON.parse(g115.waterParams).flat], [true, 'คิดตามจริง', 8.5, 100]);

      // ขั้นบันได: เพิ่ม/ลบช่วงได้
      await pg.click('.bs-bar >> text=กำหนดค่าน้ำ', { timeout: 5000 });
      check(name + ': เปิดน้ำอีกครั้งเห็นวิธีที่ตั้งไว้ (เหมาจ่ายรายเดือน) พร้อมยอด 100',
        [await pg.$eval('#modalRoot .bs-opt.on', e => e.textContent.trim()), await pg.inputValue('#bsu_flat')], ['เหมาจ่ายรายเดือน', '100']);
      await pickMethod(pg, 'คิดตามจริง (แบบขั้นบันได)');
      check(name + ': วิธีขั้นบันไดเริ่มด้วย 1 ช่วง', await pg.$$eval('#modalRoot .bs-tier', e => e.length), 1);
      await pg.click('#bsTierAdd', { timeout: 5000 });
      check(name + ': กด "เพิ่มช่วง" → 2 ช่วง', await pg.$$eval('#modalRoot .bs-tier', e => e.length), 2);
      await pg.click('#bsTierDel_1', { timeout: 5000 });
      check(name + ': กดลบช่วงที่ 2 → เหลือ 1 ช่วง', await pg.$$eval('#modalRoot .bs-tier', e => e.length), 1);
      await pg.click('#bsTierAdd', { timeout: 5000 });
      await pg.fill('#bst_to_0', '10');
      await pg.fill('#bst_val_0', '5');
      await pg.fill('#bst_val_1', '7');
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '115' && /ขั้นบันได 2 ช่วง/.test(e.innerText)), null, { timeout: 15000 });
      g115 = ((await capi('billset.get', { _session: ses2 })).data.rooms.find(x => String(x.room) === '115')) || {};
      check(name + ': ขั้นบันไดบันทึกแล้ว (1–10 หน่วยละ 5, 11 ขึ้นไปหน่วยละ 7)',
        [g115.waterMethod, JSON.parse(g115.waterParams).tiers], ['คิดตามจริง (แบบขั้นบันได)', [{ from: 1, to: 10, rate: 5 }, { from: 11, to: null, rate: 7 }]]);

      // ดูตัวอย่างการคำนวณ: เหมา 25 ถึง 5 หน่วย เกินคิดหน่วยละ 150 ใช้ 6 หน่วย = 175 (ข้อความมาจากเซิร์ฟเวอร์ ไม่ได้คิดในเบราว์เซอร์)
      await pg.click('.bs-bar >> text=กำหนดค่าน้ำ', { timeout: 5000 });
      await pickMethod(pg, 'คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)');
      await pg.fill('#bsu_minFlat', '25');
      await pg.fill('#bsu_minUnits', '5');
      await pg.fill('#bsu_rate', '150');
      await pg.fill('#bsu_units', '6');
      await pg.click('#modalRoot >> text=ดูตัวอย่างการคำนวณ', { timeout: 5000 });
      await pg.waitForFunction(() => /175/.test((document.getElementById('bsuOut') || {})?.innerText || ''), null, { timeout: 10000 });
      check(name + ': ดูตัวอย่างการคำนวณ (บวกส่วนต่าง 25 / 5 หน่วย / 150 / ใช้ 6) โชว์ 175', /175/.test(await pg.innerText('#bsuOut')), true);
      check(name + ': ดูตัวอย่างแล้วยังไม่บันทึกอะไร', ((await capi('billset.get', { _session: ses2 })).data.rooms.find(x => String(x.room) === '115') || {}).waterMethod, 'คิดตามจริง (แบบขั้นบันได)');
      await pg.click('#modalRoot >> text=ยกเลิก', { timeout: 5000 });

      // --- ค่าบริการ-ส่วนลด ---
      await pg.click('.bs-tab[data-bs-tab="service"]', { timeout: 5000 });
      await pg.waitForSelector('#bsSvcAdd', { timeout: 10000 });
      check(name + ': แท็บค่าบริการ ยังไม่มีรายการ → ไม่มีผังห้อง', [await pg.$$eval('#view .bs-svc', e => e.length), await pg.$$eval('#view .bs-grid .room', e => e.length)], [0, 0]);
      await pg.click('#bsSvcAdd', { timeout: 5000 });
      await pg.fill('#f_name', 'ค่าบริการสาธารณูปโภคส่วนกลาง');
      await pg.click('#bsPartAdd', { timeout: 5000 });
      await pg.fill('#bsp_name_0', 'น้ำ');
      await pg.fill('#bsp_amt_0', '100');
      await pg.check('#bsp_water_0');
      await pg.click('#bsPartAdd', { timeout: 5000 });
      await pg.fill('#bsp_name_1', 'เน็ต');
      await pg.fill('#bsp_amt_1', '200');
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.waitForFunction(() => document.querySelectorAll('#view .bs-svc').length === 1 && document.querySelectorAll('#view .bs-grid .room').length === 24, null, { timeout: 15000 });
      const svc = ((await capi('billset.get', { _session: ses2 })).data.services || [])[0] || {};
      check(name + ': เพิ่มค่าบริการ + รายการย่อย (น้ำ 100 ติ๊กเป็นค่าน้ำ / เน็ต 200)',
        [svc.name, JSON.parse(svc.parts)], ['ค่าบริการสาธารณูปโภคส่วนกลาง', [{ name: 'น้ำ', amount: 100, isWater: true }, { name: 'เน็ต', amount: 200, isWater: false }]]);
      for (const no of ['111', '112', '114']) await roomCard(pg, no).click({ timeout: 5000 });
      await pg.click('.bs-bar >> text=ตั้งยอดค่าบริการ', { timeout: 5000 });
      check(name + ': ฟอร์มตั้งยอดเติมผลรวมรายการย่อย 300 ให้เอง', await pg.inputValue('#f_amount'), '300');
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.click('.bs-bar >> text=ล้าง', { timeout: 5000 });
      await roomCard(pg, '115').click({ timeout: 5000 });
      await pg.click('.bs-bar >> text=ตั้งยอดค่าบริการ', { timeout: 5000 });
      await pg.fill('#f_amount', '450');
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '115' && /450/.test(e.innerText)), null, { timeout: 15000 });
      const rs = (await capi('billset.get', { _session: ses2 })).data.roomServices.map(x => String(x.room) + '=' + Number(x.amount)).sort();
      check(name + ': ผูก 300 ให้ 111,112,114 และ 450 ให้ 115', rs, ['111=300', '112=300', '114=300', '115=450']);
      check(name + ': ห้อง 115 (450) มีป้าย "ยอดไม่เท่ารายการย่อย" ห้อง 111 (300) ไม่มี',
        [/ยอดไม่เท่ารายการย่อย/.test(await cardText(pg, '115')), /ยอดไม่เท่ารายการย่อย/.test(await cardText(pg, '111')), /300/.test(await cardText(pg, '111'))], [true, false, true]);
      check(name + ': แท็บค่าบริการ — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      // เอาออกจากห้อง
      await pg.click('.bs-bar >> text=ล้าง', { timeout: 5000 });
      await roomCard(pg, '115').click({ timeout: 5000 });
      await pg.click('.bs-bar >> text=เอาออกจากห้อง', { timeout: 5000 });
      await pg.click('#cfmBtn', { timeout: 5000 });
      await pg.waitForFunction(() => /ไม่ผูก/.test([...document.querySelectorAll('#view .bs-grid .room')].find(e => e.querySelector('.no').textContent.trim() === '115')?.innerText), null, { timeout: 15000 });
      check(name + ': เอาค่าบริการออกจากห้อง 115 → เหลือ 3 ห้อง', (await capi('billset.get', { _session: ses2 })).data.roomServices.length, 3);

      // --- ค่าปรับ ---
      await pg.click('.bs-tab[data-bs-tab="late"]', { timeout: 5000 });
      await pg.waitForSelector('[data-bs-edit="late"]', { timeout: 10000 });
      check(name + ': ค่าปรับเริ่มต้น "ดอกเบี้ยผิดนัด" 5% ต่อปี และไม่มีข้อความเตือนสัญญา',
        [/ดอกเบี้ยผิดนัด/.test(await pg.innerText('#bsLateSummary')), /5(\.0+)?\s*%/.test(await pg.innerText('#bsLateSummary')), /ต้องเขียนข้อค่าปรับในสัญญาก่อน/.test(await pg.innerText('#view'))], [true, true, false]);
      await pg.click('[data-bs-edit="late"]', { timeout: 5000 });
      await pg.selectOption('#f_bill_late_mode', 'รายวัน');
      check(name + ': เปลี่ยนเป็น "รายวัน" → เห็นข้อความเตือน "ต้องเขียนข้อค่าปรับในสัญญาก่อน"', /ต้องเขียนข้อค่าปรับในสัญญาก่อน/.test(await pg.innerText('#modalRoot')), true);
      await pg.selectOption('#f_bill_late_mode', 'ดอกเบี้ยผิดนัด');
      check(name + ': กลับเป็น "ดอกเบี้ยผิดนัด" → ข้อความเตือนหาย', /ต้องเขียนข้อค่าปรับในสัญญาก่อน/.test(await pg.innerText('#modalRoot')), false);
      await pg.fill('#bsl_overdue', '10000');
      await pg.fill('#bsl_days', '30');
      await pg.click('#modalRoot >> text=ดูตัวอย่างการคำนวณ', { timeout: 5000 });
      await pg.waitForFunction(() => /41\.10/.test((document.getElementById('bslOut') || {})?.innerText || ''), null, { timeout: 10000 });
      check(name + ': ตัวอย่างค่าปรับดอกเบี้ย (ค้าง 10,000 เลย 30 วัน) = 41.10', /41\.10/.test(await pg.innerText('#bslOut')), true);
      await pg.selectOption('#f_bill_late_mode', 'รายวัน');
      await pg.fill('#bsl_daily', '20');
      await pg.fill('#bsl_cap', '200');
      await pg.click('#bsSave', { timeout: 5000 });
      await modalClosed();
      await pg.waitForFunction(() => /ต้องเขียนข้อค่าปรับในสัญญาก่อน/.test(document.getElementById('view')?.innerText), null, { timeout: 15000 });
      const lb = (await capi('billset.get', { _session: ses2 })).data.building;
      check(name + ': บันทึกค่าปรับรายวัน 20/วัน เพดาน 200 → การ์ดค่าปรับโชว์ข้อความเตือนสัญญา', [lb.bill_late_mode, Number(lb.bill_late_daily), Number(lb.bill_late_cap)], ['รายวัน', 20, 200]);
      // ขั้นบันไดของค่าปรับ
      await pg.click('[data-bs-edit="late"]', { timeout: 5000 });
      await pg.selectOption('#f_bill_late_mode', 'ขั้นบันได');
      await pg.click('#bsTierAdd', { timeout: 5000 });
      await pg.fill('#bst_to_0', '5');
      await pg.fill('#bst_val_0', '20');
      await pg.fill('#bst_val_1', '50');
      await pg.fill('#bsl_overdue', '1000');
      await pg.fill('#bsl_days', '8');
      await pg.click('#modalRoot >> text=ดูตัวอย่างการคำนวณ', { timeout: 5000 });
      await pg.waitForFunction(() => /250\.00/.test((document.getElementById('bslOut') || {})?.innerText || ''), null, { timeout: 10000 });
      check(name + ': ตัวอย่างค่าปรับขั้นบันได (1–5 วัน 20/วัน, 6 วันขึ้นไป 50/วัน, เลย 8 วัน) = 250', /250\.00/.test(await pg.innerText('#bslOut')), true);
      await pg.click('#modalRoot >> text=ยกเลิก', { timeout: 5000 });
      // คืนค่าเริ่มต้นให้รอบถัดไป
      await capi('billBuilding.save', { _session: ses2, values: { bill_late_mode: 'ดอกเบี้ยผิดนัด', bill_late_daily: '0', bill_late_cap: '0' } });
      // ผังห้อง: ยกเว้นค่าปรับห้อง 511 / คืนให้ใช้ค่าทั้งตึก
      await roomCard(pg, '511').click({ timeout: 5000 });
      await pg.click('.bs-bar >> text=ไม่คิดค่าปรับห้องนี้', { timeout: 5000 });
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '511' && /ยกเว้น/.test(e.innerText)), null, { timeout: 15000 });
      check(name + ': "ไม่คิดค่าปรับห้องนี้" → การ์ด 511 โชว์ "ยกเว้น" (lateFeeMode ปิด)',
        [/ยกเว้น/.test(await cardText(pg, '511')), ((await capi('billset.get', { _session: ses2 })).data.rooms.find(x => String(x.room) === '511') || {}).lateFeeMode], [true, 'ปิด']);
      await pg.click('.bs-bar >> text=ใช้ค่าทั้งตึก', { timeout: 5000 });
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '511' && !/ยกเว้น/.test(e.innerText)), null, { timeout: 15000 });
      check(name + ': "ใช้ค่าทั้งตึก" → คืนเป็นว่าง',
        [/ยกเว้น/.test(await cardText(pg, '511')), ((await capi('billset.get', { _session: ses2 })).data.rooms.find(x => String(x.room) === '511') || {}).lateFeeMode], [false, '']);
      check(name + ': แท็บค่าปรับ — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      // เปิดแท็บเอง: ค่าบริการ/ค่าปรับ/น้ำไฟ ทุกแท็บไม่ล้นแม้มีรายการเยอะ + สลับแท็บล้างห้องที่เลือก
      await roomCard(pg, '511').click({ timeout: 5000 });
      await pg.click('.bs-tab[data-bs-tab="utility"]', { timeout: 5000 });
      check(name + ': สลับแท็บแล้วล้างห้องที่เลือก', /เลือก 0 ห้อง/.test(await pg.innerText('.bs-bar')), true);
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'billset-utility-' + (isPhone ? 'phone' : 'desk') + '.png'), fullPage: isPhone });
      {   // กล่อง "การเตือนตอนจดมิเตอร์" (3 ช่อง ค่าเริ่ม 50/30/5) · แก้แล้วคำเตือนพุ่งในหน้าจดมิเตอร์เปลี่ยนตาม
        await pg.waitForSelector('#bsMeterBox', { timeout: 10000 }).catch(() => {});
        const bxv = async () => pg.evaluate(() => ['bsm_spike_pct', 'bsm_spike_min', 'bsm_vacant_max'].map(i => (document.getElementById(i) || {}).value));
        check(name + ': แท็บค่าน้ำ-ค่าไฟมีกล่อง "การเตือนตอนจดมิเตอร์" 3 ช่อง ค่าเริ่ม 50 / 30 / 5',
          [/การเตือนตอนจดมิเตอร์/.test(await pg.innerText('#view')), await bxv()], [true, ['50', '30', '5']]);
        check(name + ': กล่องเตือนมิเตอร์ — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
        const wm = async () => ((await capi('billMeter.get', { _session: ses2, kind: 'ไฟ', month: '2026-09' })).data || {});
        const w114 = async () => ((await wm()).rooms.find(r => r.room === '114') || {});
        const wsave = async (month, value) => { const r = await capi('billMeter.save', { _session: ses2, entries: [{ room: '114', kind: 'ไฟ', month, type: 'ประจำเดือน', base: '', value }] }); return r; };
        await capi('billRoom.save', { _session: ses2, rooms: ['114'], patch: { elecMethod: 'คิดตามจริง', elecRate: 6.5 } });
        for (const [m, v] of [['2026-05', 1000], ['2026-06', 1100], ['2026-07', 1200], ['2026-08', 1300], ['2026-09', 1460]]) await wsave(m, v);
        const hasSpike = async () => ((await w114()).warnings || []).some(x => x.code === 'spike');
        const spikeDefault = await hasSpike();
        await pg.fill('#bsm_spike_pct', '80');
        await pg.click('#bsMeterSave', { timeout: 5000 });
        await pg.waitForFunction(() => /บันทึกแล้ว/.test(document.getElementById('toastRoot')?.innerText), null, { timeout: 10000 }).catch(() => {});
        const s80 = (await wm()).settings || {};
        const spike80 = await hasSpike();
        check(name + ': แก้ "สูงกว่าเฉลี่ยกี่ %" เป็น 80 แล้วบันทึก → billMeter.get คืน 80 (อีก 2 ค่าเดิม) และคำเตือนพุ่ง (ใช้ 60% เหนือเฉลี่ย) หายไป',
          [spikeDefault, s80.spikePct, s80.spikeMin, s80.vacantMax, spike80, (await bxv())[0]], [true, 80, 30, 5, false, '80']);
        await pg.fill('#bsm_spike_pct', '-3');
        await pg.click('#bsMeterSave', { timeout: 5000 });
        await pg.waitForTimeout(600);
        check(name + ': ใส่ค่าติดลบ → ไม่บันทึก (ยังเป็น 80)', ((await wm()).settings || {}).spikePct, 80);
        await capi('billBuilding.save', { _session: ses2, values: { bill_meter_spike_pct: '50' } });
        for (const m of ['2026-09', '2026-08', '2026-07', '2026-06', '2026-05']) {
          const r = ((await capi('billMeter.get', { _session: ses2, kind: 'ไฟ', month: m })).data.rooms.find(x => x.room === '114') || {});
          if (r.id) await capi('billMeter.delete', { _session: ses2, id: r.id, reason: 'ล้างข้อมูลทดสอบ' });
        }
        await pg.evaluate(() => load({ quiet: true }));
        await pg.waitForSelector('#bsMeterBox', { timeout: 10000 }).catch(() => {});
        check(name + ': คืนค่า 50 แล้วกล่องโชว์ 50 อีกครั้ง', (await bxv())[0], '50');
      }
      await pg.click('.bs-tab[data-bs-tab="rent"]', { timeout: 5000 });

      /* ---- รูปภาพ (โลโก้/ลายเซ็น) · บัญชีรับเงิน · บิลไฟ-ประปา — เลขทุกตัวที่ใช้ทดสอบเป็นเลขสมมติ ---- */
      let imgPosts = 0;
      pg.on('request', q => { if (q.method() === 'POST' && /billFile\.save/.test(q.postData() || '')) imgPosts++; });
      const toastText = () => pg.evaluate(() => [...document.querySelectorAll('.toast')].map(e => e.textContent).join(' | '));
      const clearToasts = () => pg.evaluate(() => { document.getElementById('toastRoot').innerHTML = ''; });
      const fileInfo = async id => { const f = (await capi('billFile.get', { _session: ses2, id })).data || {}; return { mime: f.mime, n: f.data ? Buffer.from(f.data, 'base64').length : -1 }; };
      const until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 20000)) { const v = await fn(); if (v) return v; await pg.waitForTimeout(250); } return null; };
      const setupNow = async () => (await capi('billset.get', { _session: ses2 })).data;
      {   // เริ่มจากสภาพสะอาดทุกรอบ
        const cur = await setupNow();
        await capi('billRoom.save', { _session: ses2, rooms: cur.rooms.map(x => String(x.room)), patch: { accountId: '' } });
        for (const a of cur.accounts) await capi('billAccount.delete', { _session: ses2, id: a.id });
        for (const u of cur.utilities) await capi('billUtility.delete', { _session: ses2, id: u.id });
        await capi('billBuilding.save', { _session: ses2, values: { bill_logo: '', bill_signature: '' } });
      }

      // --- ข้อมูลหอ: โลโก้ + ลายเซ็น ---
      await pg.click('.bs-tab[data-bs-tab="bill"]', { timeout: 5000 });
      await pg.waitForSelector('#bsImgIn_bill_logo', { state: 'attached', timeout: 10000 });
      await pg.setInputFiles('#bsImgIn_bill_logo', { name: 'logo.png', mimeType: 'image/png', buffer: BIG_PNG });
      const logoId = await until(async () => (await setupNow()).building.bill_logo);
      await pg.setInputFiles('#bsImgIn_bill_signature', { name: 'sign.png', mimeType: 'image/png', buffer: SMALL_PNG });
      const sigId = await until(async () => (await setupNow()).building.bill_signature);
      const logoF = logoId ? await fileInfo(logoId) : { n: -1 };
      check(name + ': อัปโหลดโลโก้ (PNG 2,000×2,000) → ถูกย่อ ไม่เกิน 200 KB · ลายเซ็นบันทึกเป็นรหัสรูป',
        [BIG_PNG.length > 400 * 1024, /^IMG/.test(logoId || ''), logoF.n > 0 && logoF.n <= 200 * 1024, /^IMG/.test(sigId || '')], [true, true, true, true]);
      check(name + ': แท็บข้อมูลหอ (มีรูป) — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      await pg.reload();
      await pg.waitForSelector('#view .bs-tabs', { timeout: 20000 });
      await pg.click('.bs-tab[data-bs-tab="bill"]');
      const picsOk = await pg.waitForFunction(() => {
        const i = [...document.querySelectorAll('#view img.bs-pic')];
        return i.length >= 2 && i.every(x => x.complete && x.naturalWidth > 0);
      }, null, { timeout: 15000 }).then(() => true, () => false);
      check(name + ': โหลดหน้าใหม่ ยังเห็นรูปโลโก้และลายเซ็น', picsOk, true);
      await clearToasts();
      let before = imgPosts;
      await pg.setInputFiles('#bsImgIn_bill_logo', { name: 'ใบเสร็จ.pdf', mimeType: 'application/pdf', buffer: FAKE_PDF });
      await pg.waitForSelector('.toast.err', { timeout: 5000 }).catch(() => {});
      check(name + ': อัปโหลดไฟล์ .pdf เป็นโลโก้ → เตือนว่าไม่ใช่รูป และไม่ส่งอะไรไปเซิร์ฟเวอร์', [/ไม่ใช่รูป/.test(await toastText()), imgPosts - before], [true, 0]);
      await clearToasts();
      await pg.setInputFiles('#bsImgIn_bill_logo', { name: 'x.heic', mimeType: 'image/heic', buffer: Buffer.from('not really an image') });
      await pg.waitForSelector('.toast.err', { timeout: 5000 }).catch(() => {});
      check(name + ': รูปที่เบราว์เซอร์เปิดไม่ได้ (เช่น HEIC) → เตือนเป็นภาษาไทย ไม่ส่งไปเซิร์ฟเวอร์', [/เปิดรูปนี้ไม่ได้/.test(await toastText()), imgPosts - before], [true, 0]);
      const shrinkErr = await pg.evaluate(async () => {
        const thai = f => bsShrinkImage(f, 1000).then(() => 'resolved', e => /[ก-๙]/.test(e.message));
        return [await thai(new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })), await thai(new File(['zzz'], 'b.png', { type: 'image/png' }))];
      });
      check(name + ': bsShrinkImage — ไฟล์ที่ไม่ใช่รูป/เปิดไม่ได้ ถูกปฏิเสธด้วยข้อความไทย', shrinkErr, [true, true]);

      // --- บัญชีรับเงิน ---
      await pg.evaluate(q => { window.__qr = q; window.jsQR = function () { return window.__qr ? { data: window.__qr } : null; }; }, QR_PP);
      await pg.click('.bs-tab[data-bs-tab="account"]', { timeout: 5000 });
      await pg.waitForSelector('#bsAccAdd', { timeout: 10000 });
      check(name + ': แท็บบัญชีรับเงิน — ยังไม่มีบัญชี เห็นผังห้อง 24 ห้อง', [(await pg.$$('.bs-acc')).length, (await pg.$$('#view .bs-grid .room')).length], [0, 24]);
      await pg.click('#bsAccAdd');
      await pg.fill('#bsa_bank', 'ธนาคารทดสอบ ก');
      await pg.fill('#bsa_branch', 'สาขาทดสอบ');
      await pg.fill('#bsa_name', 'บัญชีทดสอบ ก');
      await pg.fill('#bsa_no', '0011223344');
      await pg.selectOption('#bsa_type', 'เบอร์โทร');
      await pg.fill('#bsa_pp', '0000000123');
      await pg.check('#bsa_def');
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForSelector('.bs-acc', { timeout: 10000 });
      let acct = await pg.innerText('.bs-acc');
      check(name + ': เพิ่มบัญชี → การ์ดโชว์ "•••• 3344" กับพร้อมเพย์ "•••• 0123" ไม่โชว์เลขเต็ม',
        [/•••• 3344/.test(acct), /•••• 0123/.test(acct), /0011223344|0000000123/.test(acct)], [true, true, false]);
      await pg.click('[data-bs-acc-edit]');
      check(name + ': ตอนกดแก้ไข ช่องเลขที่บัญชีโชว์เลขเต็ม', await pg.inputValue('#bsa_no'), '0011223344');
      await pg.click('#modalRoot >> text=ยกเลิก');

      // บัญชีที่สอง: อัปโหลดรูป QR เดิม → ระบบบอกชนิด + เติมพร้อมเพย์ให้
      await pg.click('#bsAccAdd');
      await pg.fill('#bsa_bank', 'ธนาคารทดสอบ ข');
      await pg.fill('#bsa_name', 'บัญชีทดสอบ ข');
      await pg.fill('#bsa_no', '0055667788');
      check(name + ': บัญชีใหม่ — ประเภทพร้อมเพย์เริ่มที่ "ไม่มี"', await pg.inputValue('#bsa_type'), 'ไม่มี');
      await clearToasts();
      await pg.evaluate(() => { window.__qr = null; });
      await pg.setInputFiles('#bsa_qrfile', { name: 'blank.png', mimeType: 'image/png', buffer: SMALL_PNG });
      const noQr = await pg.waitForFunction(() => /ไม่พบ QR/.test((document.getElementById('bsa_qrmsg') || {})?.innerText || ''), null, { timeout: 15000 }).then(() => true, () => false);
      check(name + ': รูปที่ไม่มี QR → ขึ้น "ไม่พบ QR" และไม่เติมพร้อมเพย์', [noQr, await pg.inputValue('#bsa_type')], [true, 'ไม่มี']);
      before = imgPosts;
      await pg.setInputFiles('#bsa_qrfile', { name: 'q.pdf', mimeType: 'application/pdf', buffer: FAKE_PDF });
      await pg.waitForSelector('.toast.err', { timeout: 5000 }).catch(() => {});
      check(name + ': ไฟล์ .pdf เป็นรูป QR → เตือนว่าไม่ใช่รูป', [/ไม่ใช่รูป/.test(await toastText()), imgPosts - before], [true, 0]);
      await pg.evaluate(q => { window.__qr = q; }, QR_PP);
      await pg.setInputFiles('#bsa_qrfile', { name: 'qr.png', mimeType: 'image/png', buffer: BIG_PNG });
      const gotKind = await pg.waitForFunction(() => /พร้อมเพย์ธรรมดา/.test((document.getElementById('bsa_qrmsg') || {})?.innerText || ''), null, { timeout: 30000 }).then(() => true, () => false);
      check(name + ': อัปโหลดรูป QR → บอกชนิด "พร้อมเพย์ธรรมดา" และเติมเบอร์โทร/พร้อมเพย์ให้ (แก้ได้)',
        [gotKind, await pg.inputValue('#bsa_type'), await pg.inputValue('#bsa_pp')], [true, 'เบอร์โทร', '0800000099']);
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForFunction(() => document.querySelectorAll('.bs-acc').length === 2, null, { timeout: 15000 });
      const accs = (await setupNow()).accounts;
      const accA = accs.find(a => a.accountName === 'บัญชีทดสอบ ก') || {}, accB = accs.find(a => a.accountName === 'บัญชีทดสอบ ข') || {};
      const qrF = accB.qrImage ? await fileInfo(accB.qrImage) : { n: -1 };
      check(name + ': บันทึกบัญชีที่มี QR → เก็บชนิดและรูป (ถูกย่อ ไม่เกิน 200 KB)',
        [accB.qrKind, accB.promptpayType, accB.promptpayId, /^IMG/.test(accB.qrImage || ''), qrF.n > 0 && qrF.n <= 200 * 1024],
        ['พร้อมเพย์ธรรมดา', 'เบอร์โทร', '0800000099', true, true]);
      const qrShown = await pg.waitForFunction(() => { const i = document.querySelector('.bs-acc img.bs-pic'); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }).then(() => true, () => false);
      check(name + ': การ์ดบัญชีโชว์รูป QR และชนิด', [qrShown, /พร้อมเพย์ธรรมดา/.test(await pg.innerText('.bs-acc[data-acc-id="' + accB.id + '"]'))], [true, true]);
      check(name + ': แท็บบัญชีรับเงิน — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'billset-account-' + (isPhone ? 'phone' : 'desk') + '.png'), fullPage: isPhone });

      // ผูกบัญชีกับห้อง 111, 112 แล้วผังห้องแสดงชื่อบัญชี
      await roomCard(pg, '111').click({ timeout: 5000 });
      await roomCard(pg, '112').click({ timeout: 5000 });
      await pg.click('.bs-bar >> text=ผูกบัญชี', { timeout: 5000 });
      await pg.selectOption('#bsa_pick', accA.id);
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForFunction(() => [...document.querySelectorAll('#view .bs-grid .room')].some(e => e.querySelector('.no').textContent.trim() === '111' && /บัญชีทดสอบ ก/.test(e.innerText)), null, { timeout: 15000 });
      const g2 = await setupNow();
      const cls = async no => (await roomCard(pg, no).getAttribute('class')) || '';
      check(name + ': เลือก 111,112 → "ผูกบัญชี" → การ์ดห้องโชว์ชื่อบัญชี (ห้อง 115 ยังไม่ผูก)',
        [/บัญชีทดสอบ ก/.test(await cardText(pg, '111')), /บัญชีทดสอบ ก/.test(await cardText(pg, '112')), /บัญชีทดสอบ/.test(await cardText(pg, '115')),
         ['111', '112', '115'].map(n => (g2.rooms.find(x => String(x.room) === n) || {}).accountId === accA.id)],
        [true, true, false, [true, true, false]]);
      check(name + ': ผังห้องสีตามบัญชี — ห้องที่ผูกสีเดียวกัน ต่างจากห้องที่ยังไม่ผูก',
        [/bs-a0/.test(await cls('111')), /bs-a0/.test(await cls('112')), /bs-a-none/.test(await cls('115'))], [true, true, true]);

      // ลบบัญชี: ที่ยังผูกกับห้อง → ลบไม่ได้ บอกชื่อห้อง · ที่ไม่ผูก → ลบได้
      await clearToasts();
      await pg.click('[data-bs-acc-del="' + accA.id + '"]');
      await pg.click('#cfmBtn');
      await pg.waitForSelector('.toast.err', { timeout: 8000 }).catch(() => {});
      check(name + ': ลบบัญชีที่ยังผูกห้อง → ไม่ให้ลบ บอกว่าผูกกับห้อง 111, 112', /ยังผูกกับห้อง 111, 112/.test(await toastText()), true);
      await clearToasts();
      await pg.click('[data-bs-acc-del="' + accB.id + '"]');
      await pg.click('#cfmBtn');
      await pg.waitForFunction(() => document.querySelectorAll('.bs-acc').length === 1, null, { timeout: 15000 });
      check(name + ': ลบบัญชีที่ไม่ได้ผูกห้อง → เหลือ 1 บัญชี', (await setupNow()).accounts.length, 1);
      // เอาห้องออกจากบัญชี (ห้องยังเลือกอยู่หลังบันทึก) แล้วลบได้
      await pg.click('.bs-bar >> text=ผูกบัญชี', { timeout: 5000 });
      await pg.selectOption('#bsa_pick', '');
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForFunction(() => ![...document.querySelectorAll('#view .bs-grid .room')].some(e => /บัญชีทดสอบ ก/.test(e.innerText)), null, { timeout: 15000 });
      await pg.click('[data-bs-acc-del="' + accA.id + '"]');
      await pg.click('#cfmBtn');
      await pg.waitForFunction(() => document.querySelectorAll('.bs-acc').length === 0, null, { timeout: 15000 });
      check(name + ': เอาห้องออกจากบัญชีแล้วลบบัญชีได้ → ไม่เหลือบัญชี', (await setupNow()).accounts.length, 0);

      // --- บิลไฟ-ประปา ---
      {   // ตั้งค่าน้ำ: ให้ยอดค่าน้ำที่จะเก็บทั้งตึกเป็น 400 พอดี (ห้องที่มีผู้เช่า 1 ห้องเหมา + ส่วนน้ำของค่าบริการที่มีอยู่) · อีก 1 ห้องคิดตามจริง (ยังไม่รวม) · ห้องอื่นไม่เก็บ
        const cur = await setupNow();
        const all = cur.rooms.map(x => String(x.room));
        await capi('billRoom.save', { _session: ses2, rooms: all, patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}' } });
        const occ = cur.rooms.filter(x => x.status === 'มีผู้เช่า').map(x => String(x.room));
        check(name + ': มีห้องที่มีผู้เช่าอย่างน้อย 2 ห้องสำหรับทดสอบ', occ.length >= 2, true);
        const e0 = (await capi('billWater.check', { _session: ses2, month: '2026-11' })).data.expectedSatang;
        check(name + ': ค่าน้ำจากค่าบริการที่มีอยู่ไม่เกิน 400 บาท (เหลือให้ห้องเหมาได้)', e0 <= 40000, true);
        await capi('billRoom.save', { _session: ses2, rooms: [occ[0]], patch: { waterMethod: 'เหมาจ่ายรายเดือน', waterRate: '', waterParams: JSON.stringify({ flat: (40000 - e0) / 100 }) } });
        await capi('billRoom.save', { _session: ses2, rooms: [occ[1]], patch: { waterMethod: 'คิดตามจริง', waterRate: 10, waterParams: '{}' } });
      }
      await pg.click('.bs-tab[data-bs-tab="bills"]', { timeout: 5000 });
      await pg.waitForSelector('#bsBillMonth', { timeout: 10000 });
      {   // ยังไม่มีบิลเลย → เดือนตั้งต้น = เดือนก่อนหน้า (บิลน้ำ-ไฟมาถึงเดือนถัดจากเดือนที่ใช้)
        const noBillsYet = await pg.evaluate(() => !(BS.data.utilities || []).length);
        const defMonth = await pg.inputValue('#bsBillMonth');
        const expectPrev = await pg.evaluate(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); });
        check(name + ': ยังไม่มีบิล → เดือนตั้งต้นเป็นเดือนก่อนหน้า', [noBillsYet, defMonth], [true, expectPrev]);
        check(name + ': เดือนก่อนหน้าข้ามปีได้ (ม.ค. → ธ.ค. ปีก่อน)', await pg.evaluate(() => [bsPrevMonth('2027-01-15'), bsPrevMonth('2026-03-31'), bsPrevMonth('2026-12-01')]), ['2026-12', '2026-02', '2026-11']);
      }
      await pg.fill('#bsBillMonth', '2026-11');
      await pg.waitForSelector('[data-bs-add="ไฟ"]', { timeout: 10000 });
      check(name + ': แท็บบิลไฟ-ประปา — ยังไม่มีบิล', (await pg.$$('.bs-bill')).length, 0);
      await pg.click('[data-bs-add="ไฟ"]');
      await pg.fill('#bsb_total', '3589');
      await pg.fill('#bsb_units', '320');
      await pg.fill('#bsb_from', '2026-10-05');
      await pg.fill('#bsb_to', '2026-11-04');
      await pg.fill('#bsb_tariff', 'ประเภททดสอบ 1.1');
      await pg.fill('#bsb_meter', 'มิเตอร์ทดสอบ 001');
      check(name + ': ฟอร์มบิลไฟ — กรอกยอด 3,589 / 320 หน่วย → เห็นราคาต่อหน่วยทันที', /11\.22 บาท\/หน่วย/.test(await pg.innerText('#bsbUnit')), true);
      await pg.setInputFiles('#bsb_photofile', { name: 'bill.png', mimeType: 'image/png', buffer: BIG_PNG });
      const prevOk = await pg.waitForFunction(() => { const i = document.querySelector('#bsbPhotoPrev img'); return !!i && i.naturalWidth > 0; }, null, { timeout: 30000 }).then(() => true, () => false);
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForSelector('.bs-bill[data-kind="ไฟ"]', { timeout: 15000 });
      check(name + ': บันทึกบิลไฟ 3,589 บาท 320 หน่วย → การ์ดโชว์ "11.22 บาท/หน่วย"', /11\.22 บาท\/หน่วย/.test(await pg.innerText('.bs-bill[data-kind="ไฟ"]')), true);
      const eu = ((await setupNow()).utilities.filter(u => u.kind === 'ไฟ')[0]) || {};
      const euF = eu.photo ? await fileInfo(eu.photo) : { n: -1 };
      check(name + ': บิลไฟที่บันทึก — เดือน/ยอด/หน่วย/ประเภท/รูป (ถูกย่อ ไม่เกิน 400 KB)',
        [prevOk, eu.month, Number(eu.total), Number(eu.units), eu.periodFrom, eu.tariffType, euF.n > 0 && euF.n <= 400 * 1024],
        [true, '2026-11', 3589, 320, '2026-10-05', 'ประเภททดสอบ 1.1', true]);
      // เดือนเดียวมีหลายบิลได้
      await pg.click('[data-bs-add="ไฟ"]');
      await pg.fill('#bsb_total', '1000');
      await pg.fill('#bsb_units', '100');
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForFunction(() => document.querySelectorAll('.bs-bill[data-kind="ไฟ"]').length === 2, null, { timeout: 15000 });
      check(name + ': เดือนเดียวกันมีบิลไฟได้หลายใบ → เห็น 2 ใบ', (await pg.$$('.bs-bill[data-kind="ไฟ"]')).length, 2);
      await pg.click('.bs-bill[data-kind="ไฟ"] >> nth=1 >> [data-bs-bill-del]');
      await pg.click('#cfmBtn');
      await pg.waitForFunction(() => document.querySelectorAll('.bs-bill[data-kind="ไฟ"]').length === 1, null, { timeout: 15000 });
      check(name + ': ลบบิลที่ซ้ำ → เหลือ 1 ใบ', (await setupNow()).utilities.length, 1);

      // บิลน้ำ 350 บาท เทียบกับค่าน้ำที่จะเก็บทั้งตึก 400 บาท → แดง
      const waterBox = () => pg.evaluate(() => { const b = document.getElementById('bsWaterBox'); return b ? { t: b.innerText.replace(/\s+/g, ' '), bad: b.classList.contains('bad') } : null; });
      // กล่องเทียบค่าน้ำโหลดข้อมูลแยกหลังวาดหน้า (ขึ้น "กำลังเทียบ…" ก่อน) — รอให้โหลดเสร็จก่อนอ่านข้อความ
      const waterBoxSettled = async () => { await pg.waitForFunction(() => { const b = document.getElementById('bsWaterBox'); return !b || !/กำลังเทียบ/.test(b.innerText); }, null, { timeout: 15000 }).catch(() => {}); return waterBox(); };
      const isRed = () => pg.evaluate(() => {
        const b = document.getElementById('bsWaterBox'); if (!b) return false;
        const p = document.createElement('span'); p.style.color = 'var(--danger)'; document.body.appendChild(p);
        const r = getComputedStyle(p).color === getComputedStyle(b).color; p.remove(); return r;
      });
      await pg.click('[data-bs-add="น้ำ"]');
      await pg.fill('#bsb_total', '350');
      await pg.fill('#bsb_units', '25');
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForFunction(() => { const b = document.getElementById('bsWaterBox'); return !!b && /350/.test(b.innerText); }, null, { timeout: 15000 });
      let wb = await waterBox();
      check(name + ': ค่าน้ำที่จะเก็บ 400 > บิลประปา 350 → กล่องเทียบค่าน้ำแดง และบอกยอดทั้งสองฝั่ง',
        [/ค่าน้ำที่จะเก็บทั้งตึก 400(\.00)? บาท/.test(wb.t), /บิลการประปา 350(\.00)? บาท/.test(wb.t), wb.bad, await isRed()], [true, true, true, true]);
      check(name + ': กล่องเทียบค่าน้ำบอก "ยังไม่รวม 1 ห้อง" (ห้องที่คิดตามหน่วย)', /ยังไม่รวม 1 ห้อง/.test(wb.t), true);
      {
        const occNow = (await setupNow()).rooms.filter(x => x.status === 'มีผู้เช่า').map(x => String(x.room));
        check(name + ': กล่องเทียบค่าน้ำบอกเลขห้องที่ยังไม่รวม', wb.t.indexOf('ยังไม่รวม 1 ห้อง: ' + occNow[1]) >= 0, true);
      }
      await pg.click('.bs-bill[data-kind="น้ำ"] [data-bs-bill-edit]');
      await pg.fill('#bsb_total', '450');
      await pg.click('#bsSave');
      await modalClosed();
      await pg.waitForFunction(() => { const b = document.getElementById('bsWaterBox'); return !!b && /450/.test(b.innerText); }, null, { timeout: 15000 });
      wb = await waterBox();
      check(name + ': แก้บิลน้ำเป็น 450 → กล่องไม่แดงแล้ว', [wb.bad, await isRed()], [false, false]);
      await pg.fill('#bsBillMonth', '2026-10');
      await pg.waitForFunction(() => document.querySelectorAll('.bs-bill').length === 0, null, { timeout: 10000 });
      check(name + ': เปลี่ยนไปดูเดือนอื่น → ไม่เห็นบิลของเดือน 2026-11 และกล่องบอกว่ายังไม่ได้ใส่บิลน้ำ',
        [(await pg.$$('.bs-bill')).length, /ยังไม่ได้ใส่บิลน้ำ/.test((await waterBoxSettled() || {}).t || '')], [0, true]);
      await pg.fill('#bsBillMonth', '2026-11');
      await pg.waitForSelector('.bs-bill[data-kind="น้ำ"]', { timeout: 10000 });
      await pg.click('.bs-bill[data-kind="น้ำ"] [data-bs-bill-del]');
      await pg.click('#cfmBtn');
      await pg.waitForFunction(() => document.querySelectorAll('.bs-bill[data-kind="น้ำ"]').length === 0, null, { timeout: 15000 });
      check(name + ': ลบบิลน้ำ → กล่องเทียบค่าน้ำบอกว่ายังไม่ได้ใส่บิลน้ำ ไม่แดง',
        await (async () => { const wbs = await waterBoxSettled() || {}; return [/ยังไม่ได้ใส่บิลน้ำ/.test(wbs.t || ''), wbs.bad]; })().then(r => r), [true, false]);
      check(name + ': แท็บบิลไฟ-ประปา — จอไม่ล้นด้านข้าง', await noOverflow(pg), 0);
      if (!isPhone) {   // จอกว้าง 1920px: ทุกแท็บไม่ล้น และเนื้อหาอยู่กลางจอไม่เกิน 1320px
        await pg.setViewportSize({ width: 1920, height: 1000 });
        const wide = [];
        for (const t of ['info', 'bill', 'rent', 'utility', 'service', 'late', 'account', 'bills']) {
          await pg.click('.bs-tab[data-bs-tab="' + t + '"]', { timeout: 5000 });
          await pg.waitForTimeout(200);
          wide.push([t, await noOverflow(pg)]);
        }
        check(name + ': จอ 1920px — ทุกแท็บของตั้งค่าบิลไม่ล้นด้านข้าง', wide, ['info', 'bill', 'rent', 'utility', 'service', 'late', 'account', 'bills'].map(t => [t, 0]));
        const wBox = await pg.evaluate(() => { const r = document.querySelector('#view').getBoundingClientRect(); return { w: Math.round(r.width), l: Math.round(r.left) }; });
        check(name + ': จอ 1920px — เนื้อหาไม่กว้างเกิน 1320px', wBox.w <= 1320, true);
        await pg.setViewportSize({ width: 1366, height: 900 });
        await pg.click('.bs-tab[data-bs-tab="bills"]', { timeout: 5000 });
      }
      if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'billset-bills-' + (isPhone ? 'phone' : 'desk') + '.png'), fullPage: isPhone });
      {   // คืนสภาพ
        const cur = await setupNow();
        for (const u of cur.utilities) await capi('billUtility.delete', { _session: ses2, id: u.id });
        await capi('billRoom.save', { _session: ses2, rooms: cur.rooms.map(x => String(x.room)), patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}' } });
      }

      {   // เหมาจ่ายรายหัวที่ยังไม่มีจำนวนคน: การ์ดบอก · ฟอร์มไม่ยอมบันทึกจนกว่าจะกรอก · กล่องเทียบค่าน้ำนับห้องนี้เป็น "ยังไม่รวม"
        const occ2 = (await setupNow()).rooms.filter(x => x.status === 'มีผู้เช่า').map(x => String(x.room));
        const hr = occ2[0];
        await capi('billRoom.save', { _session: ses2, rooms: [hr], patch: { waterMethod: 'เหมาจ่ายรายหัว', waterRate: '', waterParams: JSON.stringify({ perHead: 100 }), persons: '' } });
        await pg.evaluate(() => load({ quiet: true }));
        await pg.click('.bs-tab[data-bs-tab="utility"]', { timeout: 5000 });
        await pg.waitForSelector('#view .bs-grid .room', { timeout: 10000 });
        check(name + ': การ์ดห้องเหมาจ่ายรายหัวที่ไม่มีจำนวนคน โชว์ "ยังไม่ใส่จำนวนคน"', /ยังไม่ใส่จำนวนคน/.test(await roomCard(pg, hr).innerText()), true);
        await roomCard(pg, hr).click({ timeout: 5000 });
        await pg.click('.bs-bar >> text=กำหนดค่าน้ำ', { timeout: 5000 });
        await pg.click('#bsuOpts .bs-opt[data-m="เหมาจ่ายรายหัว"]', { timeout: 5000 });
        await pg.fill('#bsu_perHead', '100');
        await clearToasts();
        await pg.click('#bsSave');
        await pg.waitForSelector('.toast.err', { timeout: 8000 }).catch(() => {});
        check(name + ': เลือกเหมาจ่ายรายหัวโดยไม่กรอกจำนวนคน → แจ้งเตือนภาษาไทย ฟอร์มยังเปิดอยู่',
          [/จำนวนคนในห้อง: กรุณากรอก/.test(await toastText()), (await toastText()).indexOf(hr) >= 0, await pg.evaluate(() => !!document.getElementById('modalRoot').innerHTML)], [true, true, true]);
        await pg.fill('#bsu_persons', '2');
        await pg.click('#bsSave');
        await modalClosed();
        await pg.waitForFunction(no => { const c = [...document.querySelectorAll('#view .bs-grid .room')].find(e => e.querySelector('.no').textContent.trim() === no); return !!c && !/ยังไม่ใส่จำนวนคน/.test(c.innerText); }, hr, { timeout: 15000 }).catch(() => {});
        check(name + ': กรอก 2 คนแล้วบันทึก → การ์ดไม่เตือนแล้ว และเก็บจำนวนคนที่ห้อง',
          [/ยังไม่ใส่จำนวนคน/.test(await roomCard(pg, hr).innerText()), Number(((await setupNow()).rooms.find(x => String(x.room) === hr) || {}).persons)], [false, 2]);
        await pg.click('.bs-bar >> text=ล้าง', { timeout: 5000 }).catch(() => {});
        await capi('billRoom.save', { _session: ses2, rooms: [hr], patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}', persons: '' } });
      }

      // ฟอร์มห้องบน Cloudflare: ช่องค่าเช่าเป็นข้อความ + ลิงก์ไปแก้ที่แท็บค่าเช่าห้อง (ราคาจริงอยู่ที่ตั้งค่าบิล)
      await pg.evaluate(() => formRoom({ room: '111', floor: 1, status: 'มีผู้เช่า', rent: 3800 }));
      const rentBox = await pg.evaluate(() => { const el = document.getElementById('f_rent'); return el ? [el.tagName, el.textContent.trim()] : null; });
      check(name + ': ฟอร์มห้อง — ช่องค่าเช่าเป็นข้อความ ไม่ใช่ช่องกรอก', rentBox, ['DIV', '3,800 บาท']);
      check(name + ': ลิงก์ในฟอร์มห้องเขียนว่า "แก้ที่ ตั้งค่าหอพัก › ค่าเช่าห้อง"', await pg.locator('#modalRoot a', { hasText: 'แก้ที่ ตั้งค่าหอพัก › ค่าเช่าห้อง' }).count(), 1);
      await pg.click('#modalRoot >> text=ค่าเช่าห้อง →', { timeout: 5000 }).catch(() => {});
      await pg.waitForSelector('.bs-tab.on[data-bs-tab="rent"]', { timeout: 10000 }).catch(() => {});
      check(name + ': ลิงก์ในฟอร์มห้องพาไปแท็บค่าเช่าห้อง',
        [await pg.$eval('.bs-tab.on', e => e.dataset.bsTab).catch(() => ''), await pg.evaluate(() => !document.getElementById('modalRoot').innerHTML)], ['rent', true]);
      {   /* ---- จดมิเตอร์ (เฟส 1b): ตารางรายชั้น · เลขตั้งต้น · บันทึกทั้งหน้าแยกรายห้อง · มิเตอร์วน · เปลี่ยนมิเตอร์ · แก้เลขต้องมีเหตุผล · พิมพ์ใบจด ---- */
        const MM = '2026-11';
        const mget = async (m, kind) => (await capi('billMeter.get', { _session: ses2, kind: kind || 'ไฟ', month: m || MM })).data;
        const mrow = async (room, m) => (await mget(m)).rooms.find(r => r.room === room);
        const msave = e => capi('billMeter.save', { _session: ses2, entries: e.map(x => Object.assign({ kind: 'ไฟ', month: MM, type: 'ประจำเดือน', base: '' }, x)) });
        const mwipe = async () => {
          for (let n = 0; n < 4; n++) {
            let any = false;
            for (const m of ['2026-10', '2026-11', '2026-12']) {
              const ids = [];
              (await mget(m)).rooms.forEach(r => { if (r.id) ids.push(r.id); if (r.start) ids.push(r.start.id); if (r.change) ids.push(r.change.oldId); });
              for (const id of ids) { any = true; await capi('billMeter.delete', { _session: ses2, id, reason: 'ล้างข้อมูลทดสอบ' }); }
            }
            if (!any) break;
          }
        };
        const mopen = async (month, kind) => {
          await pg.evaluate(([m, k]) => { MT.kind = k || 'ไฟ'; MT.month = m; MT.edits = {}; MT.results = {}; MT.msg = ''; MT.mode = 'table'; go('meters'); }, [month, kind || 'ไฟ']);
          await pg.waitForSelector('#view .mt-row[data-room="111"]', { timeout: 15000 });
          await pg.waitForFunction(m => !!document.querySelector('#view .mt-head') && MT.month === m, month, { timeout: 5000 }).catch(() => {});
        };
        const inp = (room, f) => 'input[data-mt-room="' + room + '"][data-mt-f="' + f + '"]';
        const modalOpen = () => pg.evaluate(() => !!document.getElementById('modalRoot').innerHTML);
        const modalGone = () => pg.waitForFunction(() => !document.getElementById('modalRoot').innerHTML, null, { timeout: 15000 }).catch(() => {});
        const origEl = ((await capi('billset.get', { _session: ses2 })).data.rooms || []).filter(r => ['111', '112', '114'].indexOf(String(r.room)) >= 0);
        const allRooms = ((await capi('billset.get', { _session: ses2 })).data.rooms || []).map(r => String(r.room));
        await mwipe();
        await pg.evaluate(() => { IV.month = '2026-12'; IV.monthPicked = true; IV.edit = null; go('invoices'); });
        await pg.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
        check(name + ': เว็บบิลค่าเช่า — หน้าออกบิลเปิดได้ 24 ห้อง · ใบสรุปพิมพ์ 24 แถว · จอไม่ล้น',
          [(await pg.$$('#view .iv-row')).length, (await pg.$$('#ivPrintSheet tbody tr')).length, await noOverflow(pg)], [24, 24, 0]);
        await capi('billRoom.save', { _session: ses2, rooms: allRooms, patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}' } });
        await capi('billRoom.save', { _session: ses2, rooms: ['111', '112', '114'], patch: { elecMethod: 'คิดตามจริง', elecRate: 6.5 } });
        await msave([{ room: '111', month: '2026-10', value: 4512 }, { room: '114', month: '2026-10', value: 4500 }]);

        check(name + ': จดมิเตอร์ — รอบที่เปิดให้เอง = เดือนของ (วันนี้ − 15 วัน) และป้ายเดือนเป็น พ.ศ.',
          await pg.evaluate(() => [mtDefaultMonth(new Date('2026-12-01')), mtDefaultMonth(new Date('2027-01-01')), mtDefaultMonth(new Date('2026-11-30')), mtMonthLabel('2026-11')]),
          ['2026-11', '2026-12', '2026-11', 'พ.ย. 2569']);
        await pg.evaluate(() => { MT.month = ''; });
        await clearToasts();
        await pg.click(isPhone ? '#tab-meters' : '#nav-meters', { timeout: 5000 });
        await pg.waitForSelector('#view .mt-head', { timeout: 15000 }).catch(() => {});
        check(name + ': กดเมนู "จดมิเตอร์" แล้วเปิดหน้า (ชื่อหน้า + หัวหน้า)', [await pg.innerText('#pageTitle'), (await pg.$$('#view .mt-head')).length], ['จดมิเตอร์', 1]);

        await mopen(MM);
        const head = await pg.innerText('#view .mt-head');
        check(name + ': หัวหน้าบอกรอบ พ.ย. 2569 และ "ขึ้นบิลเดือน ธ.ค. 2569"', [/พ\.ย\. 2569/.test(head), /ขึ้นบิลเดือน ธ\.ค\. 2569/.test(head)], [true, true]);
        await mopen('2026-12');
        await pg.click('#mtNext');
        await pg.waitForFunction(() => /ม\.ค\. 2570/.test(document.querySelector('#view .mt-head')?.innerText), null, { timeout: 10000 }).catch(() => {});
        const head2 = await pg.innerText('#view .mt-head');
        check(name + ': ปุ่ม › ข้ามปี ธ.ค. 2569 → ม.ค. 2570 (ขึ้นบิลเดือน ก.พ. 2570)', [/ม\.ค\. 2570/.test(head2), /ขึ้นบิลเดือน ก\.พ\. 2570/.test(head2)], [true, true]);
        await pg.click('#mtPrev');
        await pg.waitForFunction(() => /ธ\.ค\. 2569/.test(document.querySelector('#view .mt-head')?.innerText), null, { timeout: 10000 }).catch(() => {});
        check(name + ': ปุ่ม ‹ ย้อนกลับข้ามปี ม.ค. 2570 → ธ.ค. 2569', /ธ\.ค\. 2569/.test(await pg.innerText('#view .mt-head')), true);

        await mopen(MM);
        check(name + ': จดมิเตอร์ — ตารางครบ 24 ห้อง · จอไม่ล้นด้านข้าง', [(await pg.$$('#view .mt-row')).length, await noOverflow(pg)], [24, 0]);
        if (!isPhone) {
          await pg.setViewportSize({ width: 1920, height: 1000 });
          await pg.waitForTimeout(200);
          const wBox2 = await pg.evaluate(() => Math.round(document.querySelector('#view').getBoundingClientRect().width));
          check(name + ': จดมิเตอร์ จอ 1920px — ไม่ล้นด้านข้าง และเนื้อหาไม่กว้างเกิน 1320px', [await noOverflow(pg), wBox2 <= 1320], [0, true]);
          await pg.setViewportSize({ width: 1366, height: 900 });
        }
        check(name + ': ห้อง 111 มีเลขเดือนก่อนแล้ว (ไม่มีช่องเลขตั้งต้น) · ห้อง 112 ยังไม่มี → มีช่อง "เลขตั้งต้น"',
          [await pg.locator(inp('111', 'start')).count(), await pg.locator(inp('112', 'start')).count(), /เลขตั้งต้น/.test(await pg.getAttribute(inp('112', 'start'), 'placeholder'))], [0, 1, true]);
        await pg.fill(inp('111', 'cur'), '4630');
        await pg.press(inp('111', 'cur'), 'Enter');
        check(name + ': พิมพ์เลข 111 แล้วกด Enter → โฟกัสไปช่องของห้องถัดไป (112) · แถบล่าง "บันทึก (1 ห้อง)"',
          [await pg.evaluate(() => [document.activeElement.dataset.mtRoom, document.activeElement.dataset.mtF]), /บันทึก \(1 ห้อง\)/.test(await pg.innerText('.mt-bar'))], [['112', 'start'], true]);
        await pg.fill(inp('112', 'start'), '9950');
        await pg.fill(inp('112', 'cur'), '30');
        check(name + ': กรอกห้อง 112 (เลขถอยหลัง) ด้วย → แถบล่าง "บันทึก (2 ห้อง)"', /บันทึก \(2 ห้อง\)/.test(await pg.innerText('.mt-bar')), true);
        await pg.click('#mtSave');
        await pg.waitForFunction(() => /ต้องแก้ 1 ห้อง/.test((document.getElementById('mtMsg') || {})?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
        check(name + ': บันทึกทั้งหน้า → "บันทึกแล้ว 1 ห้อง · ต้องแก้ 1 ห้อง"', /บันทึกแล้ว 1 ห้อง · ต้องแก้ 1 ห้อง/.test(await pg.innerText('#mtMsg')), true);
        const r111 = await mrow('111');
        check(name + ': ห้อง 111 บันทึกแล้ว หน่วย 118 ค่าไฟ 767.00 · ห้อง 112 ไม่ถูกเก็บ (ล้มทั้งห้อง)', [r111.cur, r111.units, r111.charge.satang, (await mrow('112')).cur], [4630, 118, 76700, null]);
        const errBtns = await pg.$$eval('.mt-row[data-room="112"] .mt-err button', els => els.map(e => e.textContent.trim()));
        check(name + ': แถว 112 ที่ผิดมีข้อความสีแดงและปุ่ม "มิเตอร์เต็ม" "เปลี่ยนมิเตอร์" "แก้เลข"',
          [['มิเตอร์เต็ม', 'เปลี่ยนมิเตอร์', 'แก้เลข'].every(t => errBtns.indexOf(t) >= 0), /เลขน้อยกว่าเลขก่อน/.test(await pg.innerText('.mt-row[data-room="112"] .mt-err'))], [true, true]);
        check(name + ': แถว 111 ที่บันทึกแล้วไม่ค้างข้อความผิด · แถบล่างเหลือ "บันทึก (1 ห้อง)" (112)', [(await pg.$$('.mt-row[data-room="111"] .mt-err')).length, /บันทึก \(1 ห้อง\)/.test(await pg.innerText('.mt-bar'))], [0, true]);

        await pg.click('.mt-row[data-room="112"] .mt-err button:text-is("มิเตอร์เต็ม")');
        await pg.waitForSelector('#mt_roll', { timeout: 5000 });
        check(name + ': หน้าต่างมิเตอร์วน เสนอเลขที่วนกลับเป็น 10,000 (9,950 → 10 ยกกำลัง 4)', await pg.inputValue('#mt_roll'), '10000');
        await pg.fill('#mt_roll', '10000');
        check(name + ': มิเตอร์วน โชว์หน่วยที่คิดใหม่ 80 ก่อนยืนยัน', /80/.test(await pg.innerText('#mtRollU')), true);
        await pg.click('#mtDlgOk');
        await modalGone();
        await pg.waitForFunction(() => !document.querySelector('.mt-row[data-room="112"] .mt-err'), null, { timeout: 15000 }).catch(() => {});
        const r112 = await mrow('112');
        check(name + ': กด "มิเตอร์วน" ใส่ 10000 → บันทึกได้ หน่วย 80 (เลขตั้งต้น 9,950 ถูกเก็บด้วย)', [r112.units, r112.prev, r112.rolloverAt], [80, 9950, 10000]);

        // แถวที่บันทึกเป็นมิเตอร์วนไว้ แล้วแก้เลขเป็นเลขปกติ (9,990 ≥ เลขก่อน 9,950) → หน้าต้องทิ้งเลขวนกลับเดิม ไม่บวกเพิ่ม 10,000 หน่วย
        await mopen(MM);
        await pg.fill(inp('112', 'cur'), '9990');
        check(name + ': แก้แถวมิเตอร์วนเป็น 9,990 → ตัวอย่างหน่วยเป็น 40 (ไม่ใช่ 10,040)', (await pg.innerText('.mt-row[data-room="112"] .mt-un')).trim(), '40');
        await pg.click('#mtSave');
        await pg.waitForSelector('#mt_reason', { timeout: 5000 }).catch(() => {});
        await pg.fill('#mt_reason', 'อ่านเลขผิด');
        await pg.click('#mtDlgOk');
        await modalGone();
        await pg.waitForFunction(() => !document.getElementById('mtSave') || document.getElementById('mtSave').disabled, null, { timeout: 15000 }).catch(() => {});
        const r112c = await mrow('112');
        check(name + ': บันทึกแล้ว หน่วย 40 ไม่มีเลขที่วนกลับค้าง ไม่มีข้อความผิด', [r112c.cur, r112c.units, r112c.rolloverAt, await pg.locator('.mt-row[data-room="112"] .mt-err').count()], [9990, 40, null, 0]);
        // มิเตอร์หมุนครบรอบใช้ได้เฉพาะเลขที่น้อยกว่าเลขก่อน: 111 (4,512 → 4,630) เปิดหน้าต่างไม่ได้
        await pg.click('.mt-more[data-room="111"]');
        await clearToasts();
        await pg.click('#modalRoot >> text=มิเตอร์เต็ม');
        await pg.waitForSelector('.toast.err', { timeout: 5000 }).catch(() => {});
        check(name + ': เลข 4,630 มากกว่าเลขก่อน → กด "มิเตอร์เต็ม" ไม่เปิดหน้าต่าง มีข้อความไทยบอก', [await pg.locator('#mt_roll').count(), /น้อยกว่าเลขก่อน/.test(await toastText())], [0, true]);
        await pg.evaluate(() => closeModal());

        if (process.env.SHOTS) await pg.screenshot({ path: path.join(process.env.SHOTS, 'meters-' + (isPhone ? 'phone' : 'desk') + '.png'), fullPage: isPhone });
        // เปลี่ยนมิเตอร์ (114: เดือนก่อน 4,500 → ถอด 4,600 → ใหม่ 0 → 25 = 100 + 25)
        await pg.click('.mt-more[data-room="114"]');
        await pg.click('#modalRoot >> text=เปลี่ยนมิเตอร์');
        await pg.fill('#mt_oldEnd', '4600');
        await pg.fill('#mt_newStart', '0');
        await pg.fill('#mt_chgDate', '2026-11-15');
        await pg.fill('#mt_cur', '25');
        check(name + ': เปลี่ยนมิเตอร์ — หน้าต่างโชว์หน่วยรวม 125 ก่อนยืนยัน', /125/.test(await pg.innerText('#mtChgU')), true);
        await pg.click('#mtDlgOk');
        await modalGone();
        await pg.waitForFunction(() => /125/.test((document.querySelector('.mt-row[data-room="114"] .mt-un') || {})?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
        const r114 = await mrow('114');
        check(name + ': เปลี่ยนมิเตอร์แล้ว หน่วยตรงกับ billMeter.get (125) และเก็บคู่ถอด/ใหม่',
          [r114.units, r114.change && r114.change.oldEnd, r114.change && r114.change.newStart, await pg.innerText('.mt-row[data-room="114"] .mt-un')], [125, 4600, 0, '125']);

        // หัวหน้า/กล่องสรุป ตรงกับ summary · บิลการไฟฟ้าน้อยกว่าหน่วยรวม → เตือน
        const ub = (await capi('billUtility.save', { _session: ses2, record: { month: MM, kind: 'ไฟ', total: 500, units: 100 } })).data;
        await pg.evaluate(() => load({ quiet: true }));
        await pg.waitForFunction(() => /เกิน/.test((document.querySelector('#view .mt-sum') || {})?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
        const sm = (await mget()).summary;
        const prog = await pg.innerText('#view .mt-prog');
        check(name + ': หัวหน้าแสดง "จดแล้ว x/y" และ "ยังไม่ได้จด n ห้อง" ตรงกับ summary',
          [prog.match(/จดแล้ว (\d+)\/(\d+)/).slice(1).map(Number), Number((prog.match(/ยังไม่ได้จด (\d+) ห้อง/) || [0, -1])[1])], [[sm.done, sm.total], sm.missing.length]);
        const sumTxt = await pg.innerText('#view .mt-sum');
        check(name + ': กล่องสรุปมีหน่วยรวม (' + sm.unitsTotal + ') เทียบบิลการไฟฟ้า (100) และเตือนเมื่อเกิน',
          [sumTxt.indexOf(String(sm.unitsTotal)) >= 0, /100/.test(sumTxt), /เกิน/.test(sumTxt), sm.overBill], [true, true, true, true]);
        if (ub && ub.id) await capi('billUtility.delete', { _session: ses2, id: ub.id });

        // แก้เลขที่บันทึกแล้ว → ต้องกรอกเหตุผล (ถามครั้งเดียวในหน้าต่างเดียว)
        await mopen(MM);
        await pg.fill(inp('111', 'cur'), '4640');
        await pg.click('#mtSave');
        await pg.waitForSelector('#mt_reason', { timeout: 5000 }).catch(() => {});
        await pg.click('#mtDlgOk').catch(() => {});
        await pg.waitForTimeout(300);
        check(name + ': แก้เลขที่บันทึกแล้ว ไม่กรอกเหตุผล → หน้าต่างยังเปิด ยังไม่บันทึก', [await modalOpen(), (await mrow('111')).cur], [true, 4630]);
        await pg.fill('#mt_reason', 'พิมพ์ผิด');
        await pg.click('#mtDlgOk');
        await modalGone();
        await pg.waitForFunction(() => !document.getElementById('mtSave') || document.getElementById('mtSave').disabled, null, { timeout: 15000 }).catch(() => {});
        const r111b = await mrow('111');
        check(name + ': กรอกเหตุผลแล้วบันทึก → เลข 4,640 และประวัติเก็บเหตุผล', [r111b.cur, (r111b.history[0] || {}).reason], [4640, 'พิมพ์ผิด']);
        await pg.click('.mt-more[data-room="111"]');
        await pg.click('#modalRoot >> text=ประวัติ');
        check(name + ': เมนู ⋯ › ประวัติ เห็นเหตุผล "พิมพ์ผิด" และเลขจาก → เป็น', [/พิมพ์ผิด/.test(await pg.innerText('#modalRoot')), /4,630/.test(await pg.innerText('#modalRoot')), /4,640/.test(await pg.innerText('#modalRoot'))], [true, true, true]);
        await pg.evaluate(() => closeModal());
        await pg.click('.mt-more[data-room="111"]');
        await pg.click('#modalRoot >> text=ลบเลขรอบนี้');
        await pg.waitForSelector('#mt_reason', { timeout: 8000 }).catch(() => {});
        check(name + ': ลบเลข — หน้าต่างยืนยันบอกผลกับรอบถัดไปและมีช่องเหตุผล', [/รอบถัดไป/.test(await pg.innerText('#modalRoot')), (await pg.$$('#mt_reason')).length], [true, 1]);
        await pg.evaluate(() => closeModal());

        // ใบจดมิเตอร์ (พิมพ์)
        await pg.evaluate(() => { window.__pr = 0; window.print = () => { window.__pr++; }; });
        await pg.click('#mtPrint');
        await pg.emulateMedia({ media: 'print' });
        const sheet = await pg.innerText('#mtPrintSheet').catch(() => '');
        check(name + ': ปุ่มพิมพ์ใบจด → หน้าพิมพ์มีเลขเดือนก่อนของ 111 (4,512) และช่องว่างให้เขียน · ตารางหน้าจอไม่ถูกพิมพ์',
          [await pg.evaluate(() => window.__pr), await pg.isVisible('#mtPrintSheet'), /4,512/.test(sheet), (await pg.$$('#mtPrintSheet .mt-blank')).length >= 24, await pg.isVisible('#view .mt-screen')], [1, true, true, true, false]);
        await pg.emulateMedia({ media: null });

        // เตือนก่อนออกจากหน้าเมื่อมีที่ยังไม่บันทึก
        await pg.fill(inp('111', 'cur'), '4650');
        await pg.evaluate(() => go('rentHome'));
        check(name + ': ออกจากหน้าโดยมีเลขที่ยังไม่บันทึก → ถามก่อน (ยังอยู่หน้าเดิม)', [await pg.evaluate(() => S.page), /ยังไม่ได้บันทึก/.test(await pg.innerText('#modalRoot'))], ['meters', true]);
        await pg.evaluate(() => closeModal());
        await pg.evaluate(() => { MT.edits = {}; });

        // แท็บน้ำ: ขึ้นเมื่อมีห้องที่ค่าน้ำคิดตามหน่วยเท่านั้น
        await mopen(MM);
        check(name + ': ไม่มีห้องที่ค่าน้ำคิดตามหน่วย → ไม่มีแท็บ "น้ำ"', await pg.locator('#view .mt-tab[data-mt-kind="น้ำ"]').count(), 0);
        await capi('billRoom.save', { _session: ses2, rooms: ['111'], patch: { waterMethod: 'คิดตามจริง', waterRate: 18 } });
        await mopen(MM);
        check(name + ': มีห้องที่ค่าน้ำคิดตามหน่วย → แท็บ "น้ำ" ขึ้น', await pg.locator('#view .mt-tab[data-mt-kind="น้ำ"]').count(), 1);
        await pg.click('#view .mt-tab[data-mt-kind="น้ำ"]');
        await pg.waitForFunction(() => MT.kind === 'น้ำ' && MT.data && MT.data.kind === 'น้ำ', null, { timeout: 10000 }).catch(() => {});
        check(name + ': กดแท็บ "น้ำ" → โหลดรอบน้ำ (แท็บน้ำสว่าง · ตารางยังครบ 24 ห้อง)', [await pg.getAttribute('#view .mt-tab[data-mt-kind="น้ำ"]', 'aria-selected'), (await pg.$$('#view .mt-row')).length], ['true', 24]);
        await capi('billRoom.save', { _session: ses2, rooms: ['111'], patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}' } });
        await pg.evaluate(() => { MT.kind = 'ไฟ'; });

        /* ---- โหมดทีละห้อง (มือถือ) · แนบรูป · คิวค้างส่งในเครื่อง · รูปใหญ่ + ช่องกรอก (คอม) ---- */
        {
          let netBlocked = false, dropResp = false, hang = false;
          const hangWait = [];
          // เน็ตหลุดจำลอง: ปิดเฉพาะคำสั่งเขียนเลข/รูป (ถ้าตัดทั้งหมด หน้าโหลดใหม่ไม่ขึ้น)
          await bctx.route(/^https:\/\/rent\.example\.workers\.dev\/api/, async rt => {
            const body = rt.request().postData() || '';
            if (dropResp && /billMeter\.save/.test(body)) {   // คำสั่งถึงเซิร์ฟเวอร์และบันทึกแล้ว แต่คำตอบหายระหว่างทาง
              await rget('/api', { method: 'POST', headers: rt.request().headers(), body });
              return rt.abort('connectionreset');
            }
            if (hang && /billMeter\.save/.test(body)) {   // ค้างเงียบ: ไม่ตอบ ไม่ตัด จนกว่าการทดสอบจะปล่อย
              await new Promise(res => hangWait.push(res));
              try { await rt.abort('timedout'); } catch (e) { /* ไม่เป็นไร */ }
              return;
            }
            return (netBlocked && /billMeter\.save|billFile\.save/.test(body)) ? rt.abort('internetdisconnected') : rt.fallback();
          });
          const mrows = r => cf.app.readRows('BillMeters').filter(x => String(x.room) === String(r) && x.month === MM && x.kind === 'ไฟ' && x.type === 'ประจำเดือน').length;
          await mwipe();
          const oth = (await mget()).rooms.map(r => r.room).filter(r => ['111', '112', '114'].indexOf(r) < 0);
          const [pA, pB, rX, rY, rZ, rD] = oth;
          const seedPhoto = async () => (await capi('billFile.save', { _session: ses2, dataUrl: 'data:image/png;base64,' + SMALL_PNG.toString('base64') })).data.id;
          await msave([{ room: '111', month: '2026-10', value: 4512 }, { room: '114', month: '2026-10', value: 4500 }, { room: '112', month: '2026-10', value: 3000 }, { room: rD, month: '2026-10', value: 1000 }]);
          await msave([{ room: '112', value: 3100 }]);
          for (const rm of [pA, pB]) await msave([{ room: rm, value: '', photo: await seedPhoto() }]);
          const card = () => pg.evaluate(() => ({ mode: MT.mode, room: MT.cardRoom }));
          const copen = async () => {
            await pg.evaluate(m => { MT.kind = 'ไฟ'; MT.month = m; MT.edits = {}; MT.results = {}; MT.msg = ''; MT.mode = ''; MT.cardRoom = ''; go('meters'); }, MM);
            await pg.waitForSelector('#view .mt-card', { timeout: 15000 });
          };
          const stOf = r => pg.getAttribute('.mt-rb[data-mt-rb="' + r + '"]', 'data-st');
          if (isPhone) {
            await copen();
            check(name + ': จดมิเตอร์ — เปิดบนมือถือเป็นโหมดทีละห้อง มีปุ่มห้อง 24 ห้อง และปุ่ม "ดูเป็นตาราง" · จอไม่ล้น',
              [(await card()).mode, (await pg.$$('#view .mt-rb')).length, await pg.locator('#view button', { hasText: 'ดูเป็นตาราง' }).count(), await noOverflow(pg)], ['card', 24, 1, 0]);
            check(name + ': ปุ่มห้องมี 3 สี — จดแล้ว (112) · มีรูปรอกรอก (' + pA + ') · ยังไม่จด (111)', [await stOf('112'), await stOf(pA), await stOf('111')], ['done', 'photo', 'miss']);
            check(name + ': โหมดทีละห้อง เปิดที่ห้องแรกที่ยังไม่จด (111)', (await card()).room, '111');
            await pg.fill(inp('111', 'cur'), '4630');
            check(name + ': ปุ่มบันทึกเขียนว่า "บันทึก แล้วไปห้อง 112"', /บันทึก แล้วไปห้อง 112/.test(await pg.innerText('#mtCardSave')), true);
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => MT.cardRoom === '112', null, { timeout: 15000 }).catch(() => {});
            check(name + ': บันทึกแล้วเซิร์ฟเวอร์มีเลข 4,630 และหน้าย้ายไปห้อง 112', [(await mrow('111')).cur, (await card()).room, await pg.getAttribute('.mt-rb[data-mt-rb="111"]', 'data-st')], [4630, '112', 'done']);

            const shoot = async files => { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#mtShoot')]); await fc.setFiles(files); };
            const photoState = r => pg.waitForFunction(x => { const b = document.querySelector('.mt-rb[data-mt-rb="' + x + '"]'); return !!b && b.dataset.st === 'photo'; }, r, { timeout: 20000 }).catch(() => {});
            await pg.evaluate(r => mtCardGo(r), rX);
            await shoot(path.join(ROOT, 'test', 'fixtures', 'slip-kplus.png'));
            await photoState(rX);
            const rxr = await mrow(rX);
            const phBytes = async id => Buffer.from((await capi('billFile.get', { _session: ses2, id })).data.data, 'base64').length;
            check(name + ': แนบรูปโดยไม่กรอกเลข → บันทึกได้ (มีรูป ไม่มีเลข) ปุ่มห้องเป็นสี "มีรูปรอกรอก" ขนาดไม่เกิน 400 KB',
              [rxr.cur, !!rxr.photo, await stOf(rX), rxr.photo ? (await phBytes(rxr.photo)) <= 400 * 1024 : false], [null, true, 'photo', true]);

            const bigB64 = await pg.evaluate(async () => {
              const c = document.createElement('canvas'); c.width = 4000; c.height = 3000;
              const x = c.getContext('2d'); let s = 12345;
              const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
              for (let i = 0; i < 30000; i++) { x.fillStyle = 'rgb(' + (rnd() * 255 | 0) + ',' + (rnd() * 255 | 0) + ',' + (rnd() * 255 | 0) + ')'; x.fillRect(rnd() * 4000, rnd() * 3000, 10 + rnd() * 50, 10 + rnd() * 50); }
              const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.95));
              return await new Promise(r => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.readAsDataURL(b); });
            });
            const bigBuf = Buffer.from(bigB64, 'base64');
            await pg.evaluate(r => mtCardGo(r), rY);
            await shoot({ name: 'big.jpg', mimeType: 'image/jpeg', buffer: bigBuf });
            await photoState(rY);
            const ryr = await mrow(rY);
            const ryd = ryr.photo ? (await capi('billFile.get', { _session: ses2, id: ryr.photo })).data : null;
            const rySide = ryd ? await pg.evaluate(d => new Promise(res => { const im = new Image(); im.onload = () => res(Math.max(im.naturalWidth, im.naturalHeight)); im.onerror = () => res(-1); im.src = 'data:' + d.mime + ';base64,' + d.data; }), ryd) : -1;
            check(name + ': รูปใหญ่ (JPEG 4000px เกิน 400 KB) → ย่อก่อนส่ง ไม่เกิน 400 KB ด้านยาวไม่เกิน 1600px',
              [bigBuf.length > 400 * 1024, ryd ? Buffer.from(ryd.data, 'base64').length <= 400 * 1024 : false, rySide > 0 && rySide <= 1600], [true, true, true]);

            await pg.evaluate(r => mtCardGo(r), rZ);
            await clearToasts();
            await shoot({ name: 'a.pdf', mimeType: 'application/pdf', buffer: FAKE_PDF });
            await pg.waitForSelector('.toast.err', { timeout: 8000 }).catch(() => {});
            check(name + ': ไฟล์ที่ไม่ใช่รูป → ข้อความไทย ปุ่มถ่ายรูปไม่ค้าง และไม่มีรูปถูกเก็บ',
              [/ไม่ใช่รูป/.test(await toastText()), await pg.locator('#mtShoot').isDisabled(), (await mrow(rZ)).photo], [true, false, '']);

            // สลับดูเป็นตาราง / กลับทีละห้อง
            await pg.click('#view button:text("ดูเป็นตาราง")');
            await pg.waitForSelector('#view .mt-row', { timeout: 5000 }).catch(() => {});
            check(name + ': กด "ดูเป็นตาราง" → ตาราง 24 ห้อง · กดกลับ → ทีละห้อง', [(await pg.$$('#view .mt-row')).length, await pg.evaluate(() => MT.mode)], [24, 'table']);
            await pg.click('#view button:text("ดูทีละห้อง")');
            await pg.waitForSelector('#view .mt-card', { timeout: 5000 }).catch(() => {});
            check(name + ': กลับมาโหมดทีละห้อง', await pg.evaluate(() => MT.mode), 'card');

            // เน็ตหลุด: ค้างในเครื่อง → โหลดหน้าใหม่ยังอยู่ → ต่อเน็ตแล้วส่งเอง
            netBlocked = true;
            await pg.evaluate(() => mtCardGo('114'));
            await pg.fill(inp('114', 'cur'), '4580');
            await pg.click('#mtCardSave');
            await pg.waitForSelector('#mtQBadge', { timeout: 15000 }).catch(() => {});
            check(name + ': เน็ตหลุดแล้วบันทึก → ป้าย "รอส่ง 1 ห้อง" · เซิร์ฟเวอร์ยังไม่มีเลข', [/รอส่ง 1 ห้อง/.test(await pg.innerText('#view').catch(() => '')), (await mrow('114')).cur], [true, null]);
            await pg.reload();
            await pg.getByText('ไว้ก่อน').click({ timeout: 4000 }).catch(() => {});
            await pg.waitForFunction(() => typeof go === 'function' && document.getElementById('view'), null, { timeout: 30000 }).catch(() => {});
            await pg.evaluate(m => { MT.month = m; go('meters'); }, MM);
            await pg.waitForSelector('#view .mt-head', { timeout: 20000 }).catch(() => {});
            await pg.waitForTimeout(500);
            check(name + ': โหลดหน้าใหม่ → ป้าย "รอส่ง 1 ห้อง" ยังอยู่', /รอส่ง 1 ห้อง/.test(await pg.innerText('#view').catch(() => '')), true);
            netBlocked = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            check(name + ': ต่อเน็ตแล้วส่งเอง → ป้ายหาย และเซิร์ฟเวอร์มีเลข 4,580 (แถวเดียว)', [await pg.locator('#mtQBadge').count(), (await mrow('114')).cur, mrows('114')], [0, 4580, 1]);

            // ชนกัน: ค้างเลข A ระหว่างนั้นมีคนบันทึกเลข B ห้องเดียวกัน → ถามก่อน ไม่ทับเงียบ ๆ
            await pg.waitForSelector('#view .mt-card', { timeout: 10000 }).catch(() => {});
            netBlocked = true;
            await pg.evaluate(r => mtCardGo(r), rD);
            await pg.fill(inp(rD, 'cur'), '1050');
            await pg.click('#mtCardSave');
            await pg.waitForSelector('#mtQBadge', { timeout: 15000 }).catch(() => {});
            await msave([{ room: rD, value: 1040 }]);
            netBlocked = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForSelector('#mtQLocal', { timeout: 20000 }).catch(() => {});
            const dlg = await pg.innerText('#modalRoot').catch(() => '');
            check(name + ': ชนกัน → หน้าต่างถาม "มีเลข 1,040 บันทึกไว้แล้ว — ใช้เลขไหน" · เซิร์ฟเวอร์ยังเป็น 1,040', [/1,040/.test(dlg), /1,050/.test(dlg), /ใช้เลขไหน/.test(dlg), (await mrow(rD)).cur], [true, true, true, 1040]);
            await pg.click('#mtQLocal');
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            const rdr = await mrow(rD);
            check(name + ': เลือกเลขในเครื่อง → เซิร์ฟเวอร์เป็น 1,050 · ประวัติเก็บเหตุผล · ป้ายหาย', [rdr.cur, (rdr.history[0] || {}).reason, await pg.locator('#mtQBadge').count()], [1050, 'เลือกใช้เลขจากเครื่องที่ส่งค้าง', 0]);
            // รูปตอนเน็ตหลุด: เก็บรูปในเครื่อง (IndexedDB) → ต่อเน็ตแล้วอัปโหลด + บันทึกเอง
            const rQ = oth[6];
            netBlocked = true;
            await pg.evaluate(r => mtCardGo(r), rQ);
            await shoot({ name: 'q.png', mimeType: 'image/png', buffer: SMALL_PNG });
            await pg.waitForSelector('#mtQBadge', { timeout: 15000 }).catch(() => {});
            check(name + ': แนบรูปตอนเน็ตหลุด → ป้าย "รอส่ง 1 ห้อง" · เซิร์ฟเวอร์ยังไม่มีรูป', [/รอส่ง 1 ห้อง/.test(await pg.innerText('#view')), (await mrow(rQ)).photo], [true, '']);
            netBlocked = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            await photoState(rQ);
            check(name + ': ต่อเน็ตแล้ว รูปที่ค้างถูกอัปโหลดและบันทึก (ปุ่มห้องเป็นสี "มีรูปรอกรอก")', [!!(await mrow(rQ)).photo, await stOf(rQ)], [true, 'photo']);
            // คำตอบหายระหว่างทาง (เซิร์ฟเวอร์บันทึกแล้ว) → ส่งซ้ำต้องไม่ชนกันและไม่เกิดแถวซ้ำ · ทั้งแบบเลขอย่างเดียวและเลข + รูปใหม่
            const rL1 = oth[7], rL2 = oth[8];
            dropResp = true;
            await pg.evaluate(r => mtCardGo(r), rL1);
            await pg.fill(inp(rL1, 'cur'), '500');
            await pg.click('#mtCardSave');
            await pg.waitForSelector('#mtQBadge', { timeout: 15000 }).catch(() => {});
            await pg.evaluate(r => mtCardGo(r), rL2);
            await pg.fill(inp(rL2, 'cur'), '600');
            await shoot({ name: 'l.png', mimeType: 'image/png', buffer: SMALL_PNG });
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => /รอส่ง 2 ห้อง/.test((document.getElementById('mtQBadge') || {})?.innerText || ''), null, { timeout: 15000 }).catch(() => {});
            check(name + ': คำตอบหาย → ป้าย "รอส่ง 2 ห้อง" (เซิร์ฟเวอร์บันทึกไปแล้วทั้งสองห้อง)', [/รอส่ง 2 ห้อง/.test(await pg.innerText('#view')), (await mrow(rL1)).cur, (await mrow(rL2)).cur], [true, 500, 600]);
            dropResp = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            check(name + ': ส่งซ้ำหลังคำตอบหาย → ไม่ถามชนกัน ป้ายหาย เลขเดิม มีแถวเดียวต่อห้อง และรูปยังอยู่',
              [await pg.locator('#mtQLocal').count(), await pg.locator('#mtQBadge').count(), (await mrow(rL1)).cur, (await mrow(rL2)).cur, mrows(rL1), mrows(rL2), !!(await mrow(rL2)).photo], [0, 0, 500, 600, 1, 1, true]);

            // รูปตอนเน็ตหลุด แล้วพิมพ์เลขห้องเดียวกัน (ยังหลุด) → รูปต้องไม่หาย · โหลดหน้าใหม่ → รูปมาจาก IndexedDB · ต่อเน็ตแล้วส่งครบ
            const rP = oth[9];
            netBlocked = true;
            await pg.evaluate(r => mtCardGo(r), rP);
            await shoot({ name: 'p.png', mimeType: 'image/png', buffer: SMALL_PNG });
            await pg.waitForSelector('#mtQBadge', { timeout: 15000 }).catch(() => {});
            await pg.evaluate(r => mtCardGo(r), rP);
            await pg.fill(inp(rP, 'cur'), '700');
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => { try { const q = JSON.parse(localStorage.getItem('mt-queue-v1') || '[]'); return q.length === 1 && q[0].entries.some(e => e.value === '700'); } catch (e) { return false; } }, null, { timeout: 15000 }).catch(() => {});
            const q1 = await pg.evaluate(() => JSON.parse(localStorage.getItem('mt-queue-v1') || '[]'));
            check(name + ': แนบรูปแล้วพิมพ์เลขห้องเดียวกันตอนเน็ตหลุด → คิวยังมีรายการเดียว มีทั้งเลข 700 และรูป', [q1.length, q1[0] && q1[0].entries.some(e => e.value === '700' && !!e.pk)], [1, true]);
            await pg.reload();
            await pg.getByText('ไว้ก่อน').click({ timeout: 4000 }).catch(() => {});
            await pg.waitForFunction(() => typeof go === 'function' && document.getElementById('view'), null, { timeout: 30000 }).catch(() => {});
            await pg.evaluate(m => { MT.month = m; go('meters'); }, MM);
            await pg.waitForSelector('#view .mt-head', { timeout: 20000 }).catch(() => {});
            const idbHas = await pg.evaluate(() => new Promise(res => { const q = indexedDB.open('mt-photos', 1); q.onsuccess = () => { const g = q.result.transaction('p').objectStore('p').count(); g.onsuccess = () => res(g.result); g.onerror = () => res(-1); }; q.onerror = () => res(-1); }));
            check(name + ': โหลดหน้าใหม่ → รูปที่ค้างอยู่ใน IndexedDB จริง และตัวแปรสำรองในหน้าว่าง', [idbHas >= 1, await pg.evaluate(() => Object.keys(MT_PH_MEM).length)], [true, 0]);
            netBlocked = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            const rpr = await mrow(rP);
            check(name + ': ต่อเน็ตแล้ว รูปจาก IndexedDB ถูกแนบ และเลข 700 ถูกบันทึก (แถวเดียว)', [rpr.cur, !!rpr.photo, mrows(rP)], [700, true, 1]);

            // F2: รายการค้างที่มีรูปถูกเซิร์ฟเวอร์ตีกลับรายห้อง (เลขน้อยกว่าเลขก่อน) → เจ้าของแก้เลขในตาราง → รูปต้องไปอยู่บนเซิร์ฟเวอร์ ไม่หายเงียบ ๆ
            const rF = oth[12];
            await msave([{ room: rF, month: '2026-10', value: 1000 }]);
            netBlocked = true;
            await pg.evaluate(() => { MT.msg = ''; });
            await pg.evaluate(r => mtCardGo(r), rF);
            await pg.fill(inp(rF, 'cur'), '900');
            await shoot({ name: 'f.png', mimeType: 'image/png', buffer: SMALL_PNG });
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => /เก็บไว้ในเครื่อง/.test(MT.msg || ''), null, { timeout: 15000 }).catch(() => {});
            netBlocked = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => /ต้องดู 1/.test((document.getElementById('mtQBadge') || {})?.innerText || ''), null, { timeout: 20000 }).catch(() => {});
            check(name + ': ค้างเลข 900 + รูป → ส่งแล้วเซิร์ฟเวอร์ตีกลับ (เลขน้อยกว่าเลขก่อน) → ป้าย "ต้องดู 1" · เซิร์ฟเวอร์ยังไม่มีเลข',
              [/ต้องดู 1/.test(await pg.innerText('#view').catch(() => '')), (await mrow(rF)).cur], [true, null]);
            await pg.evaluate(r => mtCardGo(r), rF);
            await pg.fill(inp(rF, 'cur'), '1100');
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            const rfr = await mrow(rF);
            check(name + ': แก้เลขเป็น 1,100 ในโหมดทีละห้อง → เซิร์ฟเวอร์มีเลข 1,100 และรูปที่ค้างไว้ยังติดมาด้วย (แถวเดียว) ป้ายหาย', [rfr.cur, !!rfr.photo, mrows(rF), await pg.locator('#mtQBadge').count()], [1100, true, 1, 0]);

            // F2: ชนกัน → เลือก "ใช้เลขที่บันทึกไว้แล้ว" โดยเครื่องมีรูปค้าง → เลขบนระบบคงเดิม แต่รูปต้องไปอยู่บนแถวนั้น
            const rS = oth[13];
            netBlocked = true;
            await pg.evaluate(() => { MT.msg = ''; });
            await pg.evaluate(r => mtCardGo(r), rS);
            await pg.fill(inp(rS, 'cur'), '300');
            await shoot({ name: 's.png', mimeType: 'image/png', buffer: SMALL_PNG });
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => /เก็บไว้ในเครื่อง/.test(MT.msg || ''), null, { timeout: 15000 }).catch(() => {});
            await msave([{ room: rS, value: 280 }]);
            netBlocked = false;
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForSelector('#mtQServer', { timeout: 20000 }).catch(() => {});
            await pg.click('#mtQServer');
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            await pg.waitForTimeout(500);
            const rsr = await mrow(rS);
            check(name + ': ชนกัน เลือก "ใช้เลขที่บันทึกไว้แล้ว" → เลขบนระบบยัง 280 · รูปในเครื่องไม่หาย ถูกแนบเข้าแถวนั้น (แถวเดียว) ป้ายหาย', [rsr.cur, !!rsr.photo, mrows(rS), await pg.locator('#mtQBadge').count()], [280, true, 1, 0]);

            // F3: คำขอค้างเงียบ (สัญญาณอ่อน) → เลขถูกเก็บในเครื่องก่อนส่ง · ปุ่มขึ้น "กำลังส่ง" · กด Enter ซ้ำมีข้อความ · หมดเวลาแล้วค้างคิว ส่งเองทีหลัง
            await pg.evaluate(() => { MT_SEND_TIMEOUT_MS = 2500; });
            const rH = oth[10], rR = oth[11];
            const qHas = v => pg.evaluate(x => { try { return JSON.parse(localStorage.getItem('mt-queue-v1') || '[]').some(i => i.entries.some(e => e.value === x)); } catch (e) { return false; } }, v);
            hang = true;
            await pg.evaluate(r => mtCardGo(r), rH);
            await pg.fill(inp(rH, 'cur'), '812');
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('mt-queue-v1') || '[]').some(i => i.entries.some(e => e.value === '812')); } catch (e) { return false; } }, null, { timeout: 5000 }).catch(() => {});
            await clearToasts();
            await pg.press(inp(rH, 'cur'), 'Enter');
            check(name + ': ส่งค้างอยู่ → เลข 812 ถูกเก็บในเครื่องแล้ว (ก่อนส่งสำเร็จ) · เซิร์ฟเวอร์ยังไม่มี · ปุ่มขึ้น "กำลังส่ง" · Enter ซ้ำมีข้อความบอก',
              [await qHas('812'), (await mrow(rH)).cur, /กำลังส่ง/.test(await pg.innerText('#mtCardSave').catch(() => '')), /กำลังส่ง/.test(await toastText())], [true, null, true, true]);
            await pg.waitForFunction(() => !MT.busy, null, { timeout: 15000 }).catch(() => {});
            check(name + ': ครบเวลา → ไม่ค้าง (MT.busy ปิด) · เลข 812 ยังอยู่ในคิว · ป้าย "รอส่ง"', [await pg.evaluate(() => !!MT.busy), await qHas('812'), /รอส่ง/.test(await pg.innerText('#view').catch(() => ''))], [false, true, true]);
            hang = false; hangWait.splice(0).forEach(f => f());
            await pg.waitForTimeout(1000);
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            check(name + ': ต่อได้แล้วส่งเอง → เซิร์ฟเวอร์มีเลข 812 (แถวเดียว) คิวว่าง', [(await mrow(rH)).cur, mrows(rH), await qHas('812')], [812, 1, false]);

            // F3: โหลดหน้าใหม่ระหว่างส่งค้าง → เลขยังอยู่ในคิว
            hang = true;
            await pg.evaluate(r => mtCardGo(r), rR);
            await pg.fill(inp(rR, 'cur'), '913');
            await pg.click('#mtCardSave');
            await pg.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('mt-queue-v1') || '[]').some(i => i.entries.some(e => e.value === '913')); } catch (e) { return false; } }, null, { timeout: 5000 }).catch(() => {});
            await pg.reload();
            await pg.getByText('ไว้ก่อน').click({ timeout: 4000 }).catch(() => {});
            await pg.waitForFunction(() => typeof go === 'function' && document.getElementById('view'), null, { timeout: 30000 }).catch(() => {});
            await pg.evaluate(m => { MT.month = m; go('meters'); }, MM);
            await pg.waitForSelector('#view .mt-head', { timeout: 20000 }).catch(() => {});
            check(name + ': โหลดหน้าใหม่ระหว่างส่งค้าง → ป้าย "รอส่ง 1 ห้อง" ยังอยู่ เลข 913 อยู่ในคิว เซิร์ฟเวอร์ยังไม่มี', [/รอส่ง 1 ห้อง/.test(await pg.innerText('#view').catch(() => '')), await qHas('913'), (await mrow(rR)).cur], [true, true, null]);
            hang = false; hangWait.splice(0).forEach(f => f());
            await pg.waitForTimeout(1000);
            await pg.evaluate(() => window.dispatchEvent(new Event('online')));
            await pg.waitForFunction(() => !document.getElementById('mtQBadge'), null, { timeout: 20000 }).catch(() => {});
            check(name + ': ต่อเน็ตแล้วส่งเอง → เซิร์ฟเวอร์มีเลข 913 (แถวเดียว)', [(await mrow(rR)).cur, mrows(rR)], [913, 1]);
            check(name + ': ไม่มี JS error ในโหมดทีละห้อง', errs, []);
          } else {
            await mopen(MM);
            await pg.click('.mt-ph.hot[data-mt-photo="' + pA + '"]');
            await pg.waitForSelector('#mt_phv', { timeout: 8000 }).catch(() => {});
            await pg.waitForFunction(() => { const i = document.getElementById('mtPhImg'); return !!i && i.complete && i.naturalWidth > 0; }, null, { timeout: 10000 }).catch(() => {});
            check(name + ': กดรูปของห้องที่มีรูปรอกรอก → เห็นรูปใหญ่และช่องกรอก (ห้อง ' + pA + ')',
              [await pg.evaluate(() => { const i = document.getElementById('mtPhImg'); return !!i && i.naturalWidth > 0; }), /ห้อง/.test(await pg.innerText('#modalRoot')), (await pg.innerText('#modalRoot')).indexOf(pA) >= 0], [true, true, true]);
            await pg.fill('#mt_phv', '1500');
            await pg.press('#mt_phv', 'Enter');
            await pg.waitForFunction(r => (document.querySelector('#modalRoot') || {})?.innerText.indexOf(r) >= 0 && !!document.getElementById('mt_phv') && document.getElementById('mt_phv').value === '', pB, { timeout: 15000 }).catch(() => {});
            check(name + ': Enter → บันทึกเลข 1,500 แล้วไปห้องถัดไปที่มีรูปรอกรอก (' + pB + ')', [(await mrow(pA)).cur, (await pg.innerText('#modalRoot')).indexOf(pB) >= 0], [1500, true]);
            await pg.evaluate(() => closeModal());
            check(name + ': ไม่มี JS error ตอนเปิดรูปรอกรอก', errs, []);
          }
          netBlocked = false;
        }

        await mwipe();
        for (const r of origEl) await capi('billRoom.save', { _session: ses2, rooms: [String(r.room)], patch: { elecMethod: r.elecMethod || 'ไม่เก็บ', elecRate: r.elecRate === undefined ? '' : r.elecRate, elecParams: r.elecParams || '{}' } });
      }
      check(name + ': ไม่มี JS error', errs, []);
      await bctx.close();

      /* ---- ระบบหลักบน Cloudflare ก็มีเมนู "ตั้งค่าบิล" หน้าเดียวกัน ---- */
      const mctx = await browser.newContext(opt);
      const mp = await mctx.newPage();
      const merrs = [];
      mp.on('pageerror', e => merrs.push(String(e)));
      await routeTo(mctx, /^https:\/\/mcorner\.example\.workers\.dev\//, (p, init) => cf.fetch(new Request(CF_ORIGIN + p, init)));
      await mctx.route(/fonts\.(googleapis|gstatic)/, rt => rt.abort());
      await mp.goto(CF_ORIGIN + '/');
      await loginAsOwner(mp);
      await mp.waitForFunction(() => /หนี้/.test(document.getElementById('view')?.innerText), null, { timeout: 30000 }).catch(() => {});
      await mp.getByText('ไว้ก่อน').click({ timeout: 5000 }).catch(() => {});
      const mnav = await mp.$$eval('.nav-item', els => els.map(e => e.innerText.trim()));
      check(name + ': ระบบหลักบน Cloudflare มีเมนู "ตั้งค่าบิล"', mnav.some(t => /ตั้งค่าหอพัก/.test(t)), true);
      check(name + ': ระบบหลัก — หัวข้อ "ระบบ" ในเมนูขึ้นครั้งเดียว', await mp.$$eval('.nav-sec', els => els.filter(e => e.textContent.trim() === 'ระบบ').length), 1);
      if (isPhone) await mp.click('#tab-more');
      await mp.click('#nav-billSettings', { timeout: 5000 }).catch(() => {});
      await mp.waitForSelector('#view .bs-tabs', { timeout: 15000 }).catch(() => {});
      await mp.click('.bs-tab[data-bs-tab="rent"]').catch(() => {});
      await mp.waitForSelector('#view .bs-grid .room', { timeout: 10000 }).catch(() => {});
      check(name + ': ระบบหลัก — แท็บค่าเช่าห้องเห็นการ์ด 24 ห้อง (ข้อมูลชุดเดียวกัน: 111 = 3,800)',
        [(await mp.$$('#view .bs-grid .room')).length, /3,800/.test(await roomCard(mp, '111').innerText().catch(() => ''))], [24, true]);
      check(name + ': ระบบหลัก — มีเมนู "จดมิเตอร์"', mnav.some(t => /จดมิเตอร์/.test(t)), true);
      await mp.evaluate(() => { MT.mode = 'table'; go('meters'); });
      await mp.waitForSelector('#view .mt-head', { timeout: 15000 }).catch(() => {});
      check(name + ': ระบบหลัก — หน้าจดมิเตอร์เปิดได้ มี "ขึ้นบิลเดือน" และตาราง 24 ห้อง · จอไม่ล้น',
        [/ขึ้นบิลเดือน/.test(await mp.innerText('#view .mt-head').catch(() => '')), (await mp.$$('#view .mt-row')).length, await noOverflow(mp)], [true, 24, 0]);
      check(name + ': ระบบหลัก — จอไม่ล้นด้านข้าง', await noOverflow(mp), 0);
      /* ---- หน้าออกบิล (เฟส 1c) ---- */
      await mp.evaluate(() => { IV.month = '2026-12'; IV.monthPicked = true; IV.edit = null; go('invoices'); });
      await mp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
      check(name + ': ระบบหลัก — หน้าออกบิลเปิดได้ มีหัว "บิล ธ.ค. 2569" และตาราง 24 ห้อง · จอไม่ล้น',
        [/บิล ธ\.ค\. 2569/.test(await mp.innerText('#view .iv-head').catch(() => '')), (await mp.$$('#view .iv-row')).length, await noOverflow(mp)], [true, 24, 0]);
      check(name + ': ระบบหลัก — ออกบิลมีเมนู · ปุ่มออกทุกห้องที่พร้อม · ใบสรุปพิมพ์ 24 แถว',
        [mnav.some(t => /บิลค่าเช่า/.test(t)), (await mp.$$('#ivIssueAll')).length, (await mp.$$('#ivPrintSheet tbody tr')).length], [true, 1, 24]);
      {   /* ---- 1f+: คอลัมน์ ชิปกรอง ค้นหา ตัวเลือกใบสรุป ---- */
        let ivRoomNo0;
        check(name + ': บิลค่าเช่า — หัวคอลัมน์ ห้อง · ผู้เช่า · เลขที่เอกสาร · ยอดรวม · สถานะ', (await mp.$$eval('.iv-hd > div', e => e.slice(0, 5).map(x => x.innerText.trim().replace(/ \(บาท\)/, '')))), ['ห้อง', 'ผู้เช่า', 'เลขที่เอกสาร', 'ยอดรวม', 'สถานะ']);
        check(name + ': บิลค่าเช่า — ชิปกรอง ทั้งหมด · จ่ายแล้ว · ค้าง · ยังไม่ส่ง + ช่องค้นหา + ปุ่ม "ส่งบิล"', [await mp.$$eval('#ivFilter .chip', e => e.map(x => x.innerText.trim())), (await mp.$$('#ivQ')).length, (await mp.innerText('#ivSendAll')).replace(/^\S+\s*/, '')], [['ทั้งหมด', 'จ่ายแล้ว', 'ค้าง', 'ยังไม่ส่ง'], 1, 'ส่งบิล']);
        ivRoomNo0 = await mp.evaluate(() => IV.data.rooms[0].room);
        await mp.fill('#ivQ', String(ivRoomNo0));
        check(name + ': บิลค่าเช่า — ค้นหาเลขห้อง กรองเหลือห้องนั้น', await mp.$$eval('#view .iv-row:not([hidden])', e => e.map(x => x.getAttribute('data-room'))), [String(ivRoomNo0)]);
        await mp.fill('#ivQ', '');
        await mp.click('#ivFilter .chip[data-iv-f="paid"]');
        check(name + ': บิลค่าเช่า — ชิป "จ่ายแล้ว" ยังไม่ออกบิล → ไม่มีแถว', await mp.$$eval('#view .iv-row:not([hidden])', e => e.length), 0);
        await mp.click('#ivFilter .chip[data-iv-f="all"]');
        check(name + ': บิลค่าเช่า — ชิป "ทั้งหมด" กลับมา 24 ห้อง · ตัวเลือกใบสรุป มียอดรวม/ไม่มียอดรวม', [await mp.$$eval('#view .iv-row:not([hidden])', e => e.length), await mp.$$eval('#ivPrintMode option', e => e.map(x => x.innerText.trim()))], [24, ['มียอดรวม', 'ไม่มียอดรวม']]);
        await mp.selectOption('#ivPrintMode', 'nototal');
        check(name + ': ใบสรุปบิล "ไม่มียอดรวม" ซ่อนแถวรวม (ยอดรายห้องยังอยู่)', await mp.evaluate(() => getComputedStyle(document.querySelector('#ivPrintSheet tfoot')).display === 'none' && getComputedStyle(document.querySelector('#ivPrintSheet tbody td.r')).display !== 'none'), true);
        await mp.selectOption('#ivPrintMode', 'total');
        const vpI = mp.viewportSize();
        await mp.setViewportSize({ width: 360, height: 800 });
        check(name + ': บิลค่าเช่า 360px — ไม่ล้นจอ', await noOverflow(mp), 0);
        if (vpI) await mp.setViewportSize(vpI);
      }
      const ivRoomNo = await mp.evaluate(() => (IV.data.rooms.filter(r => r.status !== 'ห้องว่าง')[0] || {}).room);
      await mp.click('.iv-open[data-room="' + ivRoomNo + '"]');
      await mp.waitForSelector('#modalRoot .iv-modal', { timeout: 5000 }).catch(() => {});
      check(name + ': หน้าต่างรายละเอียดห้องเปิดได้ มีตัวแก้รายการเพิ่ม/บันทึกร่าง · จอไม่ล้น',
        [(await mp.$$('#modalRoot .iv-modal')).length, (await mp.$$('#ivExAdd')).length, (await mp.$$('#ivSave')).length, await noOverflow(mp)], [1, 1, 1, 0]);
      const XSS = '<img src=x onerror="window.__ivxss=1">';
      await mp.click('#ivExAdd');
      await mp.fill('.iv-ex-l', XSS);
      await mp.fill('.iv-ex-a', '12.50');
      await mp.fill('#ivNote', 'บรรทัดหนึ่ง\n<b>บรรทัดสอง</b>');
      check(name + ': แก้แล้วมีงานค้าง (กันออกจากหน้าโดยไม่บันทึก)', await mp.evaluate(() => ivDirty()), true);
      await mp.click('#ivSave');
      await mp.waitForFunction(() => !ivDirty() && /12\.50/.test(document.getElementById('modalRoot')?.innerText), null, { timeout: 8000 }).catch(() => {});
      const ivTxt = await mp.innerText('#modalRoot').catch(() => '');
      check(name + ': บันทึกร่างแล้วเห็นรายการเพิ่ม 12.50 · ข้อความ HTML ถูก escape (ไม่รันสคริปต์ แสดงเป็นตัวอักษร)',
        [/12\.50/.test(ivTxt), ivTxt.indexOf('<img src=x') >= 0, await mp.evaluate(() => window.__ivxss === undefined), (await mp.$$('#modalRoot img')).length], [true, true, true, 0]);
      check(name + ': ไม่มีงานค้างหลังบันทึก · ยังไม่ออกบิลจึงไม่มีปุ่มยกเลิกบิล', [await mp.evaluate(() => ivDirty()), (await mp.$$('#ivCancel')).length], [false, 0]);
      // ปุ่ม × / พื้นหลัง / Esc ต้องผ่านการเช็กงานค้างเหมือนปุ่มปิด
      await mp.fill('#ivNote', 'พิมพ์ค้างไว้');
      await mp.click('#modalRoot .x');
      const ivg1 = [(await mp.$$('#modalRoot #cfmBtn')).length, await mp.evaluate(() => ivDirty())];
      await mp.click('#cfmNo');
      const ivg2 = [(await mp.$$('#modalRoot .iv-modal')).length, await mp.inputValue('#ivNote')];
      await mp.keyboard.press('Escape');
      const ivg3 = (await mp.$$('#modalRoot #cfmBtn')).length;
      await mp.click('#cfmBtn');
      const ivg4 = [(await mp.$$('#modalRoot .iv-modal')).length, await mp.evaluate(() => IV.edit === null)];
      check(name + ': กด × แล้วมีงานค้าง → ถามก่อน · ไม่ยอมทิ้ง = หน้าต่างเดิมกลับมา ข้อความยังอยู่ · Esc ถามเหมือนกัน · ยอมทิ้งแล้วปิดจริง',
        [ivg1, ivg2, ivg3, ivg4], [[1, true], [1, 'พิมพ์ค้างไว้'], 1, [0, true]]);
      await mp.evaluate(() => { closeModal(); IV.edit = null; });
      check(name + ': ร่างถูกเก็บฝั่งเซิร์ฟเวอร์ (รายการเพิ่ม 1)', await mp.evaluate(room => ivRoom(room).extras.length, ivRoomNo), 1);
      await capi('billInv.saveDraft', { _session: ses2, month: '2026-12', room: ivRoomNo, extras: [], note: '' });
      await mp.evaluate(() => { IV.month = '2026-12'; go('invoices'); });
      await mp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
      /* ---- ดู/พิมพ์บิล (เฟส 1d) ---- */
      const docN = await mp.evaluate(() => IV.data.rooms.filter(r => r.status === 'พร้อมออก' || r.status === 'ออกแล้ว').length);
      check(name + ': ปุ่ม 👁 ดูบิล มีเฉพาะห้องที่พร้อมออก/ออกแล้ว', await mp.$$eval('.iv-eye', e => e.length), docN);
      if (docN) {
        await mp.click('.iv-eye >> nth=0');
        await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
        const docInfo = await mp.evaluate(() => ({ sheets: document.querySelectorAll('#idocRoot .idoc-sheet').length, wm: document.querySelectorAll('#idocRoot .idoc-wm').length, draft: IDOC.data.bills[0].isDraft,
          inside: [].every.call(document.querySelectorAll('#idocRoot .idoc-sheet'), s => s.getBoundingClientRect().right <= innerWidth + 1), due: !!document.querySelector('#idocRoot .idoc-due') }));
        check(name + ': หน้าดูบิลเปิดได้ มีแผ่น A4 · ลายน้ำ "ร่าง" เฉพาะบิลร่าง · มีวันครบกำหนด · แผ่นไม่ล้นจอ', [docInfo.sheets >= 1, (docInfo.wm > 0) === docInfo.draft, docInfo.due, docInfo.inside, await noOverflow(mp)], [true, true, true, true, 0]);
        await mp.click('#idocModePng');
        await mp.waitForSelector('#idocPngImg', { timeout: 15000 }).catch(() => {});
        check(name + ': รูปมือถือ (Canvas) กว้าง 1080px · ไม่ล้นจอ', [await mp.evaluate(() => { var i = document.getElementById('idocPngImg'); return i ? i.naturalWidth : 0; }), await noOverflow(mp)], [1080, 0]);
        await mp.click('#idocClose');
        check(name + ': ปิดหน้าดูบิลแล้วกลับหน้าเดิม', [(await mp.$$('#idocRoot')).length, await mp.evaluate(() => document.body.classList.contains('idoc-open'))], [0, false]);
        await mp.click('#ivDocAll');
        await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
        check(name + ': ดูบิลทั้งตึก — จอไม่ล้น', [(await mp.$$('#idocRoot .idoc-sheet')).length >= docN, await noOverflow(mp)], [true, 0]);
        await mp.click('#idocClose');
        // บิลร่าง: ไม่มี QR (SVG/รูป) · มีข้อความแทน · ปุ่มส่ง/ดาวน์โหลดปิด
        const hasDraft = await mp.evaluate(() => IDOC.data.bills.some(b => b.isDraft));
        // บัญชีพร้อมเพย์สมมติ (เลขปลอม) ให้บิลร่างมีบัญชี — ลบทิ้งท้ายการทดสอบ
        const accD = await capi('billAccount.save', { _session: ses2, record: { bank: 'ธนาคารทดสอบ', accountName: 'ทดสอบ', accountNo: '1112223334', promptpayType: 'เบอร์โทร', promptpayId: '0812345678', isDefault: true } });
        const draftAcc = accD.ok ? accD.data.id : '';
        if (hasDraft) {
          await mp.evaluate(() => { IDOC.queue = null; return idocOpen(IDOC.data.month, null); });
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
          await mp.evaluate(() => { IDOC.queue = null; IDOC.mode = 'a4'; IDOC.pick = IDOC.data.bills.filter(b => b.isDraft)[0].room; idocRender(); });
          const dsh = await mp.evaluate(() => { var rm = IDOC.pick; var sh = document.querySelector('#idocRoot .idoc-sheet[data-room="' + rm + '"]'); var b = idocBill(rm);
            return { svg: sh.querySelectorAll('svg.idoc-qr').length, img: sh.querySelectorAll('.idoc-qrimg').length, ph: /QR ชำระเงินจะแสดงเมื่อออกบิลแล้ว/.test(sh.innerText), qr: b.pay.qr, qrImage: b.pay.qrImage || '',
              dl: document.getElementById('idocDownload').disabled, sh: document.getElementById('idocShare') ? document.getElementById('idocShare').disabled : true, cp: document.getElementById('idocCopy') ? document.getElementById('idocCopy').disabled : true }; });
          check(name + ': บิลร่างไม่มี QR (SVG/รูป) มีข้อความแทน · ปุ่มแชร์/คัดลอก/ดาวน์โหลดปิด', [dsh.svg, dsh.img, dsh.ph, dsh.qr, dsh.qrImage, dsh.dl, dsh.sh, dsh.cp], [0, 0, true, null, '', true, true, true]);
        }
        await mp.click('#idocClose');
        check(name + ': หน้าออกบิลมีป้าย ยังไม่ส่ง/ส่งแล้ว และปุ่มส่งบิลทั้งตึก', [(await mp.$$('#ivSendAll')).length, await mp.evaluate(() => document.querySelectorAll('#view .iv-sent, #view .iv-unsent').length === IV.data.rooms.filter(r => r.status === 'ออกแล้ว').length)], [1, true]);
        // ออกบิล 1 ห้อง แล้วทดสอบป้ายส่งแล้ว + โหมดส่งทั้งตึก
        // ใช้เดือนอื่น (2027-03) เพื่อไม่ไปแตะบิลเดือนที่ใช้ทดสอบส่วนอื่น · ท้ายสุดยกเลิกบิลทดสอบ
        const g27 = await capi('billInv.get', { _session: ses2, month: '2027-03' });
        const rr27 = g27.data.rooms.filter(r => r.status === 'พร้อมออก')[0];
        const readyRoom = rr27 ? rr27.room : '';
        let issuedId = '';
        if (readyRoom) {
          const is1 = await capi('billInv.issue', { _session: ses2, month: '2027-03', rooms: [readyRoom], expect: { [readyRoom]: rr27.total } });
          issuedId = is1.ok && is1.data.results[0].id;
          check(name + ': ออกบิลทดสอบ (เดือน 2027-03) สำเร็จ', !!issuedId, true);
          await mp.evaluate(() => { IV.month = '2027-03'; IV.monthPicked = true; go('invoices'); });
          await mp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
          await mp.click('#ivSendAll');
          await mp.waitForSelector('#idocRoot #idocTitle', { timeout: 15000 }).catch(() => {});
          const qt = await mp.evaluate(() => ({ t: document.getElementById('idocTitle')?.innerText, n: IDOC.queue ? IDOC.queue.rooms.length : -1, mark: !!document.getElementById('idocMarkSent'), next: !!document.getElementById('idocNext') }));
          check(name + ': โหมดส่งทั้งตึก แสดง "ห้อง X (n/N)" · มีปุ่มข้าม/ทำป้าย', [/^ส่งบิล ห้อง \S+ \(1\/\d+\)$/.test(qt.t), qt.n >= 1, qt.mark, qt.next], [true, true, true, true]);
          await mp.click('#idocMarkSent');
          await mp.waitForFunction(() => document.getElementById('idocSent'), null, { timeout: 10000 }).catch(() => {});
          check(name + ': ทำป้ายว่าส่งแล้ว → ขึ้น "ส่งแล้ว" + ปุ่มถัดไป · เซิร์ฟเวอร์จดเวลา', [await mp.evaluate(() => !!document.getElementById('idocSent') && document.getElementById('idocNext')?.innerText), (cf.app.readRows('BillInvoices').filter(r => r.room === readyRoom && r.month === '2027-03' && r.status === 'ออกแล้ว')[0] || {}).sentAt !== ''], ['ถัดไป ›', true]);
          await mp.click('#idocNext');
          await mp.waitForTimeout(300);
          const fin = await mp.evaluate(() => IDOC.queue && IDOC.queue.done ? document.getElementById('idocQueueDone')?.innerText : (document.getElementById('idocTitle') || {})?.innerText);
          check(name + ': ครบคิว → สรุปส่งแล้ว/ข้าม', /ส่งแล้ว \d+ ห้อง · ข้าม \d+ ห้อง/.test(fin) || /\(\d+\/\d+\)/.test(fin), true);
          await mp.click('#idocClose');
          check(name + ': หน้าออกบิลเห็น "ส่งแล้ว" ของห้องที่เพิ่งจด', await mp.evaluate(r => /ส่งแล้ว/.test(document.querySelector('.iv-row[data-room="' + r + '"] .iv-wn')?.innerText), readyRoom), true);
          await capi('billInv.cancel', { _session: ses2, id: issuedId, reason: 'ล้างบิลทดสอบ' });
          await mp.evaluate(() => { IV.month = '2026-12'; IV.monthPicked = true; go('invoices'); });
          await mp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
        }
        /* ---- ตัวแก้ค่าปรับในหน้าต่างบิลร่าง (1e ขั้น 3) ---- */
        {
          const bset0 = (await capi('billset.get', { _session: ses2 })).data.building;
          await capi('billBuilding.save', { _session: ses2, values: { bill_late_mode: 'รายวัน', bill_late_daily: '50', bill_late_cap: '0' } });
          const g05 = await capi('billInv.get', { _session: ses2, month: '2033-05' });
          const lr = g05.ok && g05.data.rooms.filter(r => r.late && r.late.computedSatang > 0)[0];
          check(name + ': มีห้องที่มีค่าปรับในร่างเดือน 2033-05 ให้ทดสอบตัวแก้ค่าปรับ', !!lr, true);
          if (lr) {
            const C = lr.late.computedSatang, LR = lr.room;
            const lateNow = async () => (await capi('billInv.get', { _session: ses2, month: '2033-05' })).data.rooms.filter(r => r.room === LR)[0].late;
            for (const w of [360, 1280]) {
              await mp.setViewportSize({ width: w, height: 800 });
              await mp.evaluate(() => { IV.month = '2033-05'; IV.monthPicked = true; IV.edit = null; go('invoices'); });
              await mp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
              await mp.click('.iv-open[data-room="' + LR + '"]');
              await mp.waitForSelector('#modalRoot #ivLate', { timeout: 8000 }).catch(() => {});
              check(name + ' ' + w + 'px: หน้าต่างร่างมีกล่องค่าปรับ (ช่องยอด/ปุ่มใช้ยอดนี้/ยกเว้น) · ยังไม่ลด → ไม่มีปุ่มเต็มจำนวน · ไม่ล้นจอ',
                [Number(await mp.inputValue('#ivLateAmt')), (await mp.$$('#ivLateSave')).length, (await mp.$$('#ivLateWaive')).length, (await mp.$$('#ivLateFull')).length, await noOverflow(mp)], [C / 100, 1, 1, 0, 0]);
              await mp.click('#ivLateWaive');
              await mp.waitForFunction(() => { const e = document.getElementById('ivLateAmt'); return e && Number(e.value) === 0 && document.getElementById('ivLateFull'); }, null, { timeout: 8000 }).catch(() => {});
              const lw = await lateNow();
              check(name + ' ' + w + 'px: ยกเว้นทั้งหมด → เซิร์ฟเวอร์เรียกเก็บ 0 · ขึ้นปุ่ม "เรียกเต็มจำนวน"', [lw.appliedSatang, lw.reduced, (await mp.$$('#ivLateFull')).length], [0, true, 1]);
              await mp.fill('#ivLateAmt', '12.34');
              await mp.click('#ivLateSave');
              await mp.waitForFunction(() => { const e = document.getElementById('ivLateAmt'); return e && e.value === '12.34' && document.getElementById('ivLateFull'); }, null, { timeout: 8000 }).catch(() => {});
              const lp = await lateNow();
              check(name + ' ' + w + 'px: ใส่ยอดลด 12.34 บาท → เรียกเก็บตามนั้น', [lp.appliedSatang, lp.reduced], [Math.min(C, 1234), true]);
              await mp.fill('#ivLateAmt', 'abc');
              await mp.click('#ivLateSave');
              await mp.waitForTimeout(200);
              check(name + ' ' + w + 'px: ใส่ยอดที่ไม่ใช่ตัวเลข → ไม่ส่ง ยอดเดิมไม่เปลี่ยน', (await lateNow()).appliedSatang, Math.min(C, 1234));
              await mp.click('#ivLateFull');
              await mp.waitForFunction(() => !document.getElementById('ivLateFull'), null, { timeout: 8000 }).catch(() => {});
              const lf = await lateNow();
              check(name + ' ' + w + 'px: เรียกเต็มจำนวน → กลับเป็นยอดที่คำนวณ · ไม่มีปุ่มเต็มจำนวนแล้ว', [lf.appliedSatang, lf.reduced, (await mp.$$('#ivLateFull')).length], [C, false, 0]);
              await mp.evaluate(() => closeModal());
            }
            await mp.setViewportSize({ width: 1280, height: 800 });
          }
          await capi('billBuilding.save', { _session: ses2, values: { bill_late_mode: bset0.bill_late_mode, bill_late_daily: bset0.bill_late_daily, bill_late_cap: bset0.bill_late_cap } });
          await mp.evaluate(() => { IV.month = '2026-12'; IV.monthPicked = true; IV.edit = null; go('invoices'); });
          await mp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
        }
        /* ---- หน้า รับเงิน (เฟส 1e ขั้น 2) ---- */
        if (draftAcc && ivRoomNo) {
          const pr = await capi('billPay.record', { _session: ses2, room: ivRoomNo, payDate: '2026-12-01', amount: 12345, channel: 'โอน', accountId: draftAcc, slipRef: 'PYUI1234567890', confirm: false });
          const vp0 = mp.viewportSize();
          for (const w of [360, 1280]) {
            await mp.setViewportSize({ width: w, height: 800 });
            await mp.evaluate(() => { PY.f = null; PY.tab = 'pay'; go('payments'); });
            await mp.waitForSelector('#view .py-wrap', { timeout: 15000 }).catch(() => {});
            check(name + ' ' + w + 'px: หน้ารับเงิน — 4 แท็บ · แท็บรอตรวจมีจำนวน · ฟอร์มครบ · ไม่ล้นจอ', [await mp.$$eval('.py-wrap .bs-tab', e => e.map(x => x.innerText.trim())), (await mp.$$('#pyRoom, #pyAmt, #pyFull, #pyDate, #pyChan, #pyAcc, #pySlip, #pyConfirm')).length, await noOverflow(mp)], [['ค้างชำระ', 'รับชำระ', 'รอตรวจ (1)', 'ใบเสร็จ'], 8, 0]);
            await mp.click('#pyTab-pend');
            await mp.waitForSelector('.py-card', { timeout: 5000 }).catch(() => {});
            check(name + ' ' + w + 'px: แท็บรอตรวจ — การ์ด 1 ใบ มีปุ่มยืนยัน/แก้/ปฏิเสธ · ไม่ล้นจอ', [(await mp.$$('.py-card')).length, (await mp.$$('.py-card .btn')).length, await noOverflow(mp)], [1, 3, 0]);
          }
          if (vp0) await mp.setViewportSize(vp0);
          await mp.evaluate(() => { PY.tab = 'pay'; pyRerender(); });
          await mp.selectOption('#pyRoom', ivRoomNo);
          await mp.fill('#pyAmt', '1.50');
          check(name + ': ตัวอย่างการตัดบิลขึ้นก่อนกด', await mp.evaluate(() => document.getElementById('pyPrev').innerText.length > 10), true);
          await mp.click('#pyConfirm');
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
          const rcOpen = await mp.evaluate(() => { const b = IDOC.data && IDOC.data.bills[0]; const sh = document.querySelector('#idocRoot .idoc-sheet'); return b ? { no: b.docNo, kind: IDOC.kind, txt: sh ? sh.innerText : '', qr: document.querySelectorAll('#idocRoot svg.idoc-qr, #idocRoot .idoc-qrimg').length, tax: IDOC.data.header.taxId, sheets: document.querySelectorAll('#idocRoot .idoc-sheet').length, half: document.querySelectorAll('#idocRoot .idoc-half').length } : null; });
          const done = rcOpen && rcOpen.no;
          check(name + ': รับเงินสดจากหน้าจอ → เปิดใบเสร็จทันที เลข RC · หัว "ใบเสร็จรับเงิน" · ไม่มี QR · มีต้นฉบับ/สำเนา · ไม่มีหน้าต่าง "ออกใบเสร็จแล้ว"',
            [/^RC\d{12}$/.test(done || ''), rcOpen && rcOpen.kind, rcOpen && /ใบเสร็จรับเงิน/.test(rcOpen.txt) && rcOpen.txt.indexOf(done) >= 0, rcOpen && rcOpen.qr, rcOpen && (rcOpen.sheets + rcOpen.half) >= 2, (await mp.$$('#modalRoot .py-done')).length], [true, 'rcpt', true, 0, true, 0]);
          await mp.click('#idocModePng');
          await mp.waitForSelector('#idocPngImg', { timeout: 15000 }).catch(() => {});
          check(name + ': ใบเสร็จโหมดรูปมือถือ วาดเป็นรูปได้ · ปุ่มดาวน์โหลดใช้ได้ (ไม่มีป้ายส่งแล้ว/ส่งทีละห้อง)', [(await mp.$$('#idocPngImg')).length, await mp.evaluate(() => document.getElementById('idocDownload').disabled), (await mp.$$('#idocQueue, #idocMarkSent')).length], [1, false, 0]);
          /* ---- ใบเสร็จแรกเข้า RI/RD + ใบแจ้งยอดแรกเข้า (เฟส 2c ขั้น 4) — ข้อมูลจำลองรูปแบบเดียวกับ movein.doc ---- */
          {
            const mi = await mp.evaluate(async () => {
              const hdr = IDOC.data.header, mat = []; for (let y = 0; y < 25; y++) { const r = []; for (let x = 0; x < 25; x++) r.push((x * 7 + y * 3 + x * y) % 3 === 0 ? 1 : 0); mat.push(r); }
              const base = { payer: 'ผู้เช่าทดสอบ', tenant: 'ผู้เช่าทดสอบ', room: '111', payDate: '2026-12-01', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'other', label: 'หักค่าจองห้องพัก', satang: -50000 }], amount: 250000, amountText: 'สองพันห้าร้อยบาทถ้วน', channel: 'เงินสด', note: '', receiver: 'ผู้รับ', replacesDocNo: '', cancelReason: '', remainingSatang: 250000, paidSatang: 0 };
              const recs = [
                Object.assign({}, base, { id: 'MI-A', kind: 'RD', docNo: 'RD202612000001', status: 'ออกแล้ว', cancelled: false, notice: false, title: 'ใบรับเงินประกัน', pay: null }),
                Object.assign({}, base, { id: 'MI-B', kind: 'RI', docNo: 'RI202612000001', status: 'ยกเลิก', cancelled: true, notice: false, title: 'ใบเสร็จรับเงิน (แรกเข้า)', cancelReason: 'ทดสอบ', pay: null }),
                Object.assign({}, base, { id: 'MI-C', kind: 'RI', docNo: '', status: 'รอชำระ', cancelled: false, notice: true, title: 'ใบแจ้งยอดแรกเข้า', payDate: '', channel: '', pay: { mode: 'promptpay', qr: { matrix: mat }, bank: 'ธนาคารทดสอบ', accountName: 'หอพัก', accountNo: '1234566789' } })
              ];
              const bills = idocMoveInBills(recs);
              IDOC.kind = 'rcpt'; IDOC.data = { month: '', header: hdr, bills: bills, skipped: [], warnings: [] }; IDOC.mode = 'a4'; IDOC.pngs = {}; IDOC.queue = null; IDOC.blobs = {}; IDOC.blobReady = {};
              const out = {};
              ['MI-A', 'MI-B', 'MI-C'].forEach(k => { const b = idocBill(k); const d = document.createElement('div'); d.innerHTML = idocSheetHtml(b); out[k] = { txt: d.innerText || d.textContent, qr: d.querySelectorAll('svg.idoc-qr').length, wm: [].map.call(d.querySelectorAll('.idoc-wm'), x => x.textContent), sheets: d.querySelectorAll('.idoc-sheet').length, neg: d.querySelectorAll('td.neg').length, send: idocCanSend(b) }; });
              const cv = await idocPng(idocBill('MI-C')), cv2 = await idocPng(idocBill('MI-A'));
              out.png = [cv.width, cv.height > 800, cv2.width, cv2.height > 800];
              return out;
            });
            check(name + ': 2c — ใบรับเงินประกัน RD: หัวเอกสาร · บรรทัดติดลบมีเครื่องหมาย − · ไม่มี QR · ต้นฉบับ+สำเนา · ส่งได้', [/ใบรับเงินประกัน/.test(mi['MI-A'].txt), /RD202612000001/.test(mi['MI-A'].txt), /−500\.00/.test(mi['MI-A'].txt), mi['MI-A'].neg >= 1, mi['MI-A'].qr, mi['MI-A'].wm, mi['MI-A'].sheets >= 1, mi['MI-A'].send], [true, true, true, true, 0, [], true, true]);
            check(name + ': 2c — ใบที่ยกเลิก: ลายน้ำ "ยกเลิก" · ส่งไม่ได้', [mi['MI-B'].wm.length > 0 && mi['MI-B'].wm.every(x => x === 'ยกเลิก'), mi['MI-B'].send, /ถูกยกเลิกแล้ว/.test(mi['MI-B'].txt)], [true, false, true]);
            check(name + ': 2c — ใบแจ้งยอดแรกเข้า (ร่าง): หัว · "ยังไม่ออกเลขที่" · มี QR · ไม่มีลายน้ำ · ส่งได้ · ไม่มี "รวมรับเงิน"', [/ใบแจ้งยอดแรกเข้า/.test(mi['MI-C'].txt), /ยังไม่ออกเลขที่/.test(mi['MI-C'].txt), mi['MI-C'].qr >= 1, mi['MI-C'].wm.length, mi['MI-C'].send, /รวมรับเงิน/.test(mi['MI-C'].txt)], [true, true, true, 0, true, false]);
            check(name + ': 2c — รูปมือถือ (Canvas) กว้าง 1080px วาดได้ทั้งใบแจ้งยอดมี QR และใบ RD', mi.png, [1080, true, 1080, true]);
            await mp.evaluate(() => idocClose());
          }
          /* ---- บันทึกสภาพห้อง (เฟส 2c ส่วน E) — ข้อมูลจำลองรูปแบบเดียวกับ roomCond.get ---- */
          {
            const rm = await mp.evaluate(() => {
              const items = ['แอร์', 'ตู้เสื้อผ้า', 'เตียง 5 ฟุต'].map((l, i) => ({ label: l, present: i !== 2, ok: i === 0, note: i === 1 ? 'มีรอยขีด <b>x</b>' : '', photos: [] }));
              const data = { tenancyId: 'TC-X', room: '111', phase: 'in', saved: false, record: null, items: items, tenant: 'ผู้เช่าทดสอบ', moveInDate: '2026-12-01', header: { name: 'หอพักทดสอบ', address: 'ที่อยู่', signer: 'ผู้ให้เช่า' } };
              const h = document.createElement('div'); h.id = 'rmcTestHost'; document.getElementById('view').appendChild(h);
              RMC.host = h; RMC.data = data; RMC.items = JSON.parse(JSON.stringify(items)); RMC.tenancyId = 'TC-X'; RMC.phase = 'in'; rmcRender();
              const ed = { rows: h.querySelectorAll('.rmc-it').length, notes: h.querySelectorAll('.rmc-note').length, save: !!h.querySelector('#rmcSave'), print: !!h.querySelector('#rmcPrint'), addPhoto: h.querySelectorAll('.rmc-ph .btn').length };
              rmcSet(0, 'present', false);
              ed.afterOff = [h.querySelectorAll('.rmc-it.off').length, RMC.items[0].ok];
              RMC.data = Object.assign({}, data, { header: null }); rmcRender();
              ed.viewer = [h.querySelectorAll('input:not([disabled])').length, !!h.querySelector('#rmcSave'), h.querySelectorAll('.rmc-ph').length];
              const d = document.createElement('div'); d.innerHTML = rmcA4Html(data, {});
              const sheet = d.innerText;
              h.parentNode.removeChild(h);
              return { ed: ed, sheet: sheet, rows: d.querySelectorAll('tbody tr').length, xss: d.querySelectorAll('b').length, lines: rmcItemsToLines('["ก","ข"]') + '|' + rmcItemsToLines('ค\nง') };
            });
            check(name + ': 2c — ตัวแก้ไขสภาพห้อง: 3 รายการ · ช่องหมายเหตุ/ปุ่มบันทึก/พิมพ์/เพิ่มรูปครบ · เอา "มีในห้อง" ออก = ขึ้นสีจาง และสภาพดีถูกปิด', [rm.ed.rows, rm.ed.notes, rm.ed.save, rm.ed.print, rm.ed.addPhoto, rm.ed.afterOff], [3, 3, true, true, 3, [2, false]]);
            check(name + ': 2c — ผู้ดูอย่างเดียว: ไม่มีช่องกรอก/ปุ่มบันทึก/ปุ่มรูป', rm.ed.viewer, [0, false, 0]);
            check(name + ': 2c — A4 บันทึกสภาพห้อง: หัวเรื่อง · ห้อง/ผู้เช่า · 3 แถว · ✓ ✗ – · ข้อความหมายเหตุ escape (ไม่มีแท็ก b) · ช่องลงชื่อ', [/บันทึกสภาพห้อง \(แนบท้ายสัญญา\)/.test(rm.sheet), /ห้อง 111/.test(rm.sheet) && /ผู้เช่าทดสอบ/.test(rm.sheet), rm.rows, /✓/.test(rm.sheet) && /✗/.test(rm.sheet), /มีรอยขีด <b>x<\/b>/.test(rm.sheet), rm.xss, /ผู้ให้เช่า/.test(rm.sheet) && /ผู้เช่า/.test(rm.sheet)], [true, true, 3, true, true, 3, true]);
            check(name + ': 2c — แปลงค่าตั้ง JSON → หนึ่งบรรทัดต่อรายการ', rm.lines, 'ก\nข|ค\nง');
          }
          // แท็บ ใบเสร็จ: รายการ · เปิด · ยกเลิก (เหตุผล) · ออกใหม่แทน
          const rcRow = cf.app.readRows('BillPayments').filter(r => r.docNo === done)[0];
          await mp.evaluate(() => { PY.tab = 'rcpt'; PY.rcMonth = ''; return pyReload(); });
          await mp.waitForSelector('#pyRcList [data-rc]', { timeout: 10000 }).catch(() => {});
          check(name + ': แท็บใบเสร็จ มีใบที่เพิ่งออก + ตัวเลือกเดือน + ปุ่มเปิด/ยกเลิก', [(await mp.$$('#pyRcList [data-rc="' + done + '"]')).length, (await mp.$$('#pyRcMonth')).length, (await mp.$$('#pyRcList [data-rc="' + done + '"] [data-act="open"]')).length, (await mp.$$('#pyRcList [data-rc="' + done + '"] [data-act="cancel"]')).length], [1, 1, 1, 1]);
          await mp.click('#pyRcList [data-rc="' + done + '"] [data-act="open"]');
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
          check(name + ': เปิดใบเสร็จจากแท็บใบเสร็จได้ ไม่มีลายน้ำ', [await mp.evaluate(() => IDOC.data.bills[0].docNo), (await mp.$$('#idocRoot .idoc-wm')).length], [done, 0]);
          await mp.click('#idocClose');
          await mp.click('#pyRcList [data-rc="' + done + '"] [data-act="cancel"]');
          await mp.waitForSelector('#pyCxWhy', { timeout: 5000 }).catch(() => {});
          await mp.fill('#pyCxWhy', 'x');
          await mp.click('#pyCxGo');
          await mp.waitForTimeout(300);
          check(name + ': ยกเลิกใบเสร็จด้วยเหตุผลสั้นเกินไป → ปฏิเสธ ใบยังใช้งานอยู่', cf.app.readRows('BillPayments').filter(r => r.docNo === done)[0].status, 'ยืนยันแล้ว');
          await mp.fill('#pyCxWhy', 'ล้างรายการทดสอบหน้าจอ');
          await mp.click('#pyCxGo');
          await mp.waitForFunction(d => { const e = document.querySelector('#pyRcList [data-rc="' + d + '"] [data-act="repl"]'); return !!e; }, done, { timeout: 10000 }).catch(() => {});
          check(name + ': ยกเลิกใบเสร็จ → แถวเป็นยกเลิก มีปุ่ม "ออกใหม่แทน"', [cf.app.readRows('BillPayments').filter(r => r.docNo === done)[0].status, (await mp.$$('#pyRcList [data-rc="' + done + '"] [data-act="repl"]')).length], ['ยกเลิก', 1]);
          await mp.click('#pyRcList [data-rc="' + done + '"] [data-act="open"]');
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
          check(name + ': ใบที่ยกเลิก → ลายน้ำ "ยกเลิก" + เหตุผล · แชร์/ส่งไม่ได้', [await mp.evaluate(() => document.querySelector('#idocRoot .idoc-wm')?.innerText), await mp.evaluate(() => /ล้างรายการทดสอบหน้าจอ/.test(document.getElementById('idocBody').innerText)), await mp.evaluate(() => document.getElementById('idocDownload').disabled)], ['ยกเลิก', true, true]);
          await mp.click('#idocClose');
          await mp.click('#pyRcList [data-rc="' + done + '"] [data-act="repl"]');
          await mp.waitForSelector('#pyReplNote', { timeout: 5000 }).catch(() => {});
          check(name + ': "ออกใหม่แทน" → กลับแท็บรับเงิน กรอกห้อง/ยอดเดิม พร้อมข้อความอ้างเลขใบเดิม', [await mp.inputValue('#pyRoom'), await mp.inputValue('#pyAmt'), await mp.evaluate(() => PY.f.replacesDocNo), /ออกใบเสร็จใหม่แทนใบเลขที่/.test(await mp.innerText('#pyReplNote'))], [String(ivRoomNo), '1.50', done, true]);
          await mp.click('#pyConfirm');
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
          const rep = await mp.evaluate(() => ({ no: IDOC.data.bills[0].docNo, rep: IDOC.data.bills[0].replacesDocNo, txt: document.getElementById('idocBody').innerText }));
          check(name + ': ใบที่ออกแทน → เลขใหม่ · พิมพ์ "ออกแทนใบเลขที่ …" ตามเลขใบเดิม', [rep.no !== done, rep.rep, rep.txt.indexOf('ออกแทนใบเลขที่ ' + done) >= 0], [true, done, true]);
          await mp.click('#idocClose');
          const rcRow2 = cf.app.readRows('BillPayments').filter(r => r.docNo === rep.no)[0];
          if (rcRow2) await capi('billPay.cancel', { _session: ses2, id: rcRow2.id, reason: 'ล้างรายการทดสอบหน้าจอ' });
          // สีบนผังห้อง (ภาพรวมค่าเช่า = หน้าแรกของเว็บบิล)
          await mp.evaluate(() => go('rooms'));
          await mp.waitForSelector('#view .room', { timeout: 15000 }).catch(() => {});
          check(name + ': ผังห้องมีสีสถานะค้างชำระ (เขียว/เหลือง/แดง/เทา) ตามข้อมูลรับเงิน · ไม่ล้นจอ', [await mp.$$eval('#view .room', e => e.length > 0 && e.every(x => /s-(ok|warn|dgr|mute)/.test(x.className))), /สีสถานะค้างชำระ/.test(await mp.innerText('#view')), await noOverflow(mp)], [true, true, 0]);
          /* ---- เลือก "ชำระในนามผู้เช่า" (ผู้เช่าเดิมมีบิลค้างหลังเปลี่ยนผู้เช่า) ---- */
          {
            const gP = await capi('billInv.get', { _session: ses2, month: '2027-03' });
            const rP = gP.ok && gP.data.rooms.filter(r => r.status === 'พร้อมออก' && r.total > 0)[0];
            check(name + ': มีห้องพร้อมออกบิลให้ทดสอบตัวเลือกผู้จ่าย', !!rP, true);
            if (rP) {
              const R = rP.room, roomRec = () => { const x = Object.assign({}, cf.app.readRows('Rooms').filter(q => q.room === R)[0]); delete x._row; return x; };
              const rec0 = roomRec(), T1 = 'ผู้เช่าเดิมทดสอบหน้าจอ', T2 = 'ผู้เช่าใหม่ทดสอบหน้าจอ';
              await capi('room.save', { _session: ses2, record: Object.assign({}, rec0, { tenant: T1 }) });
              const isP = await capi('billInv.issue', { _session: ses2, month: '2027-03', rooms: [R], expect: { [R]: rP.total } });
              const invP = isP.ok && isP.data.results[0].id;
              const sv = await capi('room.save', { _session: ses2, record: Object.assign({}, rec0, { tenant: T2 }) });
              check(name + ': เตรียมห้องทดสอบ (ออกบิล + เปลี่ยนผู้เช่า)', [!!invP, sv.ok], [true, true]);
              if (invP && sv.ok) {
                const vpP = mp.viewportSize();
                await mp.evaluate(() => { PY.f = null; PY.tab = 'pay'; go('payments'); });
                await mp.waitForSelector('#view .py-wrap', { timeout: 15000 }).catch(() => {});
                await mp.selectOption('#pyRoom', R);
                await mp.waitForSelector('#pyPayer', { timeout: 8000 }).catch(() => {});
                check(name + ': ห้องที่มีบิลค้างของผู้เช่าเดิม → ช่อง "ชำระในนามผู้เช่า" แสดง · 2 ชื่อ (ปัจจุบันก่อน)', [(await mp.$$('#pyPayer')).length, await mp.$$eval('#pyPayer option', e => e.map(x => x.value))], [1, [T2, T1]]);
                await mp.setViewportSize({ width: 360, height: 800 });
                check(name + ' 360px: ช่องเลือกผู้จ่าย + คำอธิบาย ไม่ล้นจอ', await noOverflow(mp), 0);
                await mp.setViewportSize(vpP || { width: 1280, height: 800 });
                await mp.selectOption('#pyPayer', T1);
                await mp.fill('#pyAmt', (rP.total / 100).toFixed(2));
                await mp.click('#pyConfirm');
                await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 15000 }).catch(() => {});
                const rowP = cf.app.readRows('BillPayments').filter(r => r.room === R && r.status === 'ยืนยันแล้ว' && r.payDate >= '2026-01-01').sort((a, b) => String(a.docNo) < String(b.docNo) ? 1 : -1)[0];
                const alP = rowP ? JSON.parse(rowP.allocations).map(a => a.invId) : [];
                const oP = (await capi('billPay.outstanding', { _session: ses2 })).data.rooms.filter(r => r.room === R)[0];
                check(name + ': เลือกชื่อผู้เช่าเดิมแล้วรับเงิน → ตัดบิลเดิม · ผู้จ่ายเป็นชื่อเดิม · ผู้เช่าใหม่ไม่ได้เครดิต', [rowP && rowP.payer, alP, rowP && rowP.creditAdded, oP.credit, oP.otherTenant.length], [T1, [invP], 0, 0, 0]);
                await mp.click('#idocClose').catch(() => {});
                // ห้องที่ไม่มีผู้เช่าเดิม → ไม่แสดงช่อง
                const plain = await mp.evaluate(R0 => { const x = PY.data.out.rooms.filter(r => r.room !== R0 && r.roomStatus !== 'ว่าง' && (r.payerOptions || []).length <= 1)[0]; return x ? x.room : ''; }, R);
                await mp.evaluate(() => { PY.f = null; PY.tab = 'pay'; go('payments'); });
                await mp.waitForSelector('#pyRoom', { timeout: 10000 }).catch(() => {});
                if (plain) await mp.selectOption('#pyRoom', plain);
                await mp.waitForTimeout(200);
                check(name + ': ห้องที่ไม่มีผู้เช่าเดิม → ไม่แสดงช่อง "ชำระในนามผู้เช่า"', [!!plain, (await mp.$$('#pyPayer')).length], [true, 0]);
                // ล้างข้อมูลทดสอบ: ยกเลิกใบเสร็จ → ยกเลิกบิล → คืนชื่อผู้เช่า
                if (rowP) await capi('billPay.cancel', { _session: ses2, id: rowP.id, reason: 'ล้างรายการทดสอบหน้าจอ' });
              }
              if (invP) await capi('billInv.cancel', { _session: ses2, id: invP, reason: 'ล้างบิลทดสอบ' });
              await capi('room.save', { _session: ses2, record: rec0 });
              await mp.evaluate(() => { PY.f = null; PY.tab = 'pay'; go('payments'); });
              await mp.waitForSelector('#view .py-wrap', { timeout: 15000 }).catch(() => {});
            }
          }
          await capi('billPay.reject', { _session: ses2, id: pr.data.payment.id, reason: 'ล้างรายการทดสอบ' });
        }
        if (draftAcc) await capi('billAccount.delete', { _session: ses2, id: draftAcc });
      }
      {   /* ---- 1g: รายงานสรุป (ผู้ดูแล) ---- */
        const vpR = mp.viewportSize();
        check(name + ': ระบบหลัก — ผู้ดูแลเห็นเมนู "รายงานสรุป"', mnav.some(t => /รายงานสรุป/.test(t)), true);
        await mp.evaluate(() => { RP.tab = 'invoices'; go('billReports'); });
        await mp.waitForSelector('#view .rp-wrap', { timeout: 15000 }).catch(() => {});
        check(name + ': รายงานสรุป — แท็บครบ 4 แท็บ (บิลค่าเช่า · ค่าน้ำ-ค่าไฟ · เงินสดรับ-จ่ายรายวัน · ภาษี)', await mp.$$eval('#rpTabs .bs-tab', e => e.map(x => x.innerText.trim())), ['บิลค่าเช่า', 'ค่าน้ำ-ค่าไฟ', 'เงินสดรับ-จ่ายรายวัน', 'ภาษี']);
        for (const w of [360, 1280]) {
          await mp.setViewportSize({ width: w, height: 800 });
          const res = [];
          for (const t of ['invoices', 'utility', 'cash', 'tax']) {
            await mp.click('#rpTab-' + t);
            await mp.waitForFunction(tb => RP.tab === tb && RP.data && document.querySelector('#view .rp-wrap'), t, { timeout: 15000 }).catch(() => {});
            res.push([t, await mp.$$eval('#view .rp-t, #view .empty', e => e.length > 0), await noOverflow(mp)]);
          }
          check(name + ' ' + w + 'px: รายงานสรุป — ทุกแท็บมีตารางหรือข้อความว่าง · ไม่ล้นด้านข้าง', res, ['invoices', 'utility', 'cash', 'tax'].map(t => [t, true, 0]));
        }
        await mp.click('#rpTab-tax'); await mp.waitForFunction(() => RP.tab === 'tax' && RP.data && RP.data.months, null, { timeout: 15000 }).catch(() => {});
        const csv = await mp.evaluate(() => rpCsvText());
        check(name + ': รายงานสรุป — CSV ขึ้นต้น BOM และมีหัวคอลัมน์ไทย (เดือน · ครึ่งปี · ทั้งปี)', [csv.charCodeAt(0) === 0xFEFF, /เดือน,/.test(csv), /ภ\.ง\.ด\.94/.test(csv), /ภ\.ง\.ด\.90/.test(csv)], [true, true, true, true]);
        await mp.click('#rpTab-invoices'); await mp.waitForFunction(() => RP.tab === 'invoices' && RP.data && RP.data.columns, null, { timeout: 15000 }).catch(() => {});
        check(name + ': รายงานสรุป — CSV บิลค่าเช่าหัวคอลัมน์ ห้อง,ผู้เช่า,เลขที่เอกสาร', /ห้อง,ผู้เช่า,เลขที่เอกสาร/.test(await mp.evaluate(() => rpCsvText())), true);
        if (vpR) await mp.setViewportSize(vpR);
        await mp.evaluate(() => go('rooms'));
      }
      {   /* ---- 1f: นำเข้าจาก Horga + บัญชี (Horga) ---- */
        const { xlsx } = require('./horga-xlsx-lib.js');
        const vpH = mp.viewportSize();
        check(name + ': ระบบหลัก — ผู้ดูแลเห็นเมนู "นำเข้าจาก Horga" และ "บัญชี (Horga)"', [mnav.some(t => /นำเข้าจาก Horga/.test(t)), mnav.some(t => /บัญชี \(Horga\)/.test(t))], [true, true]);
        await mp.evaluate(() => go('horgaImport'));
        await mp.waitForSelector('#hgiDrop', { timeout: 15000 }).catch(() => {});
        const hres = [];
        for (const w of [360, 1280]) { await mp.setViewportSize({ width: w, height: 800 }); hres.push(await noOverflow(mp)); }
        check(name + ': หน้านำเข้าจาก Horga — ไม่ล้นด้านข้างที่ 360 และ 1280', hres, [0, 0]);
        if (vpH) await mp.setViewportSize(vpH);
        const invHead = ['วันที่', 'เลขที่เอกสาร', 'ห้อง', 'ชื่อลูกค้า', 'เลขมิเตอร์น้ำก่อนหน้า', 'เลขมิเตอร์น้ำล่าสุด', 'เลขมิเตอร์ไฟฟ้าก่อนหน้า', 'เลขมิเตอร์ไฟฟ้าล่าสุด', 'ค่าเช่าห้อง (non-vat)', 'ค่าไฟฟ้า (non-vat)', 'รวม', 'ภาษีมูลค่าเพิ่ม', 'รวมสุทธิ', 'สถานะ', 'หมายเหตุ'];
        const invFile = xlsx('รายงานใบแจ้งหนี้', [['รายงานใบแจ้งหนี้'], ['หอพักสมมติ'], [''], [''], invHead,
          ['05/01/2099', 'INV209901000001', { i: '111 ' }, 'ลูกค้าทดสอบ หนึ่ง', 0, 0, 100, 150, 2750, '1,234.50', '3,984.50', 0, '3,984.50', 'ค้างชำระ', ''],
          ['05/01/2099', 'INV209901000002', '112', 'ลูกค้าทดสอบ สอง', 0, 0, '', '', 2750, 0, 2750, 0, 2750, 'ชำระเงินแล้ว', ''],
          ['', '', '', '', '', '', '', '', '', '', 9999, 0, 9999, 'รวมค้างชำระ', '']]);
        const tHead = ['ชื่อห้อง', 'ชื่อ-นามสกุล', 'เบอร์โทร', 'หมายเลขบัตรประชาชน', 'วันที่เข้าพักตามสัญญาเช่า', 'วันสิ้นสุดสัญญาเช่า', 'อายุสัญญา'];
        const tenFile = xlsx('ข้อมูลผู้เช่า ', [['ข้อมูลผู้เช่า'], [''], tHead, [{ i: '111' }, 'ลูกค้าทดสอบ หนึ่ง', { i: '0899999991' }, '1234567890123', '01/01/2099', '31/12/2099', 12]]);
        await mp.setInputFiles('#hgiFile', [{ name: 'report-test.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: invFile },
          { name: 'renters-test.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: tenFile }, { name: 'bad.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('not a zip') }]);
        await mp.waitForFunction(() => HGI.files.length === 3 && HGI.files.every(f => f.state !== 'reading'), null, { timeout: 15000 }).catch(() => {});
        const cardTxt = await mp.innerText('#hgiCards');
        check(name + ': นำเข้าจาก Horga — พรีวิว: ใบแจ้งหนี้ 2 แถว เลขสูงสุด · ผู้เช่า 1 แถว · ไฟล์เสียแจ้งว่าอ่านไม่ได้', [/ใบแจ้งหนี้/.test(cardTxt) && /2 แถว/.test(cardTxt), /INV209901000002/.test(cardTxt), /ผู้เช่าปัจจุบัน/.test(cardTxt) && /1 แถว/.test(cardTxt), /อ่านไม่ได้/.test(cardTxt)], [true, true, true, true]);
        check(name + ': นำเข้าจาก Horga — ปุ่ม "นำเข้า" เปิดใช้ และยังไม่เขียนข้อมูลก่อนกด', [await mp.isEnabled('#hgiGo'), cf.app.readRows('HorgaInvoices').filter(r => r.docNo.indexOf('INV2099') === 0).length], [true, 0]);
        await mp.click('#hgiGo');
        await mp.waitForFunction(() => HGI.results && HGI.results.length === 2 && !HGI.running, null, { timeout: 30000 }).catch(() => {});
        const hr = cf.app.readRows('HorgaInvoices').filter(r => r.docNo.indexOf('INV2099') === 0);
        check(name + ': นำเข้าจาก Horga — เขียนใบแจ้งหนี้ 2 ใบ (สตางค์ถูก · ข้ามแถวสรุป) และผู้เช่า 1 แถว', [hr.length, hr.filter(r => r.docNo === 'INV209901000001').map(r => [r.room, r.totalSatang, r.month, r.elecCur])[0], cf.app.readRows('HorgaTenants').filter(r => r.id === '111|2099-01-01').length],
          [2, ['111', 398450, '2099-01', '150'], 1]);
        const resTxt = await mp.innerText('#hgiResult');
        check(name + ': นำเข้าจาก Horga — สรุปผล: เพิ่ม 2 · ผู้เช่าเพิ่ม 1 · เติมมิเตอร์', [/เพิ่ม 2 /.test(resTxt), /เพิ่ม 1 /.test(resTxt), /เติมเลขมิเตอร์ไฟ 1 /.test(resTxt)], [true, true, true]);
        const secTxt = await mp.innerText('#hgiSeeds');
        check(name + ': นำเข้าจาก Horga — ส่วนเลขเอกสารเสนอ INV209901000002 และปุ่มยืนยัน', [/INV209901000002/.test(secTxt), await mp.$$eval('#hgiSeedInv', e => e.length)], [true, 1]);
        await mp.click('#hgiSeedInv'); await mp.click('#cfmBtn');
        await mp.waitForFunction(() => !document.getElementById('hgiSeedInv'), null, { timeout: 15000 }).catch(() => {});
        check(name + ': นำเข้าจาก Horga — ยืนยันแล้วตั้ง bill_inv_horga_last', (cf.app.readRows('Settings').filter(r => r.key === 'bill_inv_horga_last')[0] || {}).value, 'INV209901000002');
        await capi('billBuilding.save', { _session: ses2, values: { bill_inv_horga_last: '' } });
        const roomTxt = await mp.innerText('#hgiRooms');
        check(name + ': นำเข้าจาก Horga — ส่วนเทียบผู้เช่ากับผังห้องแสดงห้อง 111', [/111/.test(roomTxt), /ลูกค้าทดสอบ หนึ่ง/.test(roomTxt)], [true, true]);
        check(name + ': นำเข้าจาก Horga — ไม่มี JS error', merrs, []);

        await mp.evaluate(() => go('horgaAccounts'));
        await mp.waitForSelector('#hgaBody tr', { timeout: 15000 }).catch(() => {});
        check(name + ': บัญชี (Horga) — แท็บ ใบแจ้งหนี้/ใบเสร็จรับเงิน และคอลัมน์ครบ', [await mp.$$eval('#hgaTabs .bs-tab', e => e.map(x => x.innerText.trim())), await mp.$$eval('#hgaTable thead tr:first-child th', e => e.map(x => x.innerText.trim()))],
          [['ใบแจ้งหนี้', 'ใบเสร็จรับเงิน'], ['วันที่', 'เลขที่เอกสาร', 'ประเภท', 'ห้อง', 'ชื่อลูกค้า', 'รวม', 'ภาษีมูลค่าเพิ่ม', 'รวมสุทธิ', 'สถานะ']]);
        await mp.fill('#hgaF-doc', 'INV2099');
        const gsr = await mp.$$eval('#hgaBody tr', e => e.map(x => x.innerText.replace(/\s+/g, ' ')));
        check(name + ': บัญชี (Horga) — กรองเลขเอกสารได้ · สถานะแสดงตามที่คำนวณ', [gsr.length, gsr.some(t => /ค้าง \(บิล Horga\)/.test(t)), gsr.some(t => /ชำระแล้ว \(Horga\)/.test(t))], [2, true, true]);
        await mp.click('#hgaBody a[data-doc="INV209901000001"]');
        await mp.waitForSelector('.modal', { timeout: 5000 }).catch(() => {});
        const mt = await mp.innerText('.modal');
        check(name + ': บัญชี (Horga) — กดเลขเอกสารเห็นรายละเอียด มีป้าย "นำเข้า" ไม่มี QR/ปุ่มรับเงิน', [/นำเข้า/.test(mt), /ค่าไฟฟ้า/.test(mt), /3,984\.50/.test(mt), await mp.locator('.modal canvas, .modal img, .modal [data-act="pay"]').count()], [true, true, true, 0]);
        await mp.click('.modal .btn');
        await mp.evaluate(() => { HGA.rows.push({ docNo: 'INV209901999999', date: '2099-01-05', type: 'ค่าเช่ารายเดือน', room: '1', customer: 'c', lines: [{ label: 'ค่าเช่าห้อง', satang: 300000 }], totalSatang: 350000, vatSatang: 0, netSatang: 350000, horgaStatus: 'ค้างชำระ', status: 'ค้าง (บิล Horga)' }); hgaOpen(HGA.rows.length - 1); });
        const gapTxt = await mp.innerText('#hgaGap').catch(() => '');
        check(name + ': บัญชี (Horga) — รายการไม่ตรงยอดรวม: ในรายละเอียดแสดงส่วนต่าง 500.00', [/ไม่ตรงกับยอดรวม/.test(gapTxt), /500.00/.test(gapTxt)], [true, true]);
        await mp.click('.modal .btn');
        for (const w of [360, 1280]) {
          await mp.setViewportSize({ width: w, height: 800 });
          check(name + ' ' + w + 'px: บัญชี (Horga) — ไม่ล้นด้านข้าง', await noOverflow(mp), 0);
        }
        await mp.click('#hgaTab-receipt'); await mp.waitForFunction(() => HGA.tab === 'receipt', null, { timeout: 10000 }).catch(() => {});
        await mp.waitForSelector('#hgaBody', { timeout: 10000 }).catch(() => {});
        check(name + ': บัญชี (Horga) — แท็บใบเสร็จรับเงินเปิดได้ · ตัวเลือกแบ่งหน้ามี "ทั้งหมด"', [await mp.$$eval('#hgaSize option', e => e.map(x => x.innerText.trim())), await mp.$$eval('#hgaBody', e => e.length)], [['10', '25', '50', '100', 'ทั้งหมด'], 1]);
        if (vpH) await mp.setViewportSize(vpH);
        { // เก็บกวาด: ลบแถวมิเตอร์ที่การนำเข้าเติมให้ ไม่ให้กระทบเทสต์ถัดไป
          cf.store.touchSheet('BillMeters'); const g = cf.store.loadSheet('BillMeters');
          for (let i = g.length - 1; i >= 0; i--) if (g[i] && String(g[i][1]) === '111' && String(g[i][3]).indexOf('2098-12') === 0) g.splice(i, 1);
          for (const nm of ['HorgaInvoices', 'HorgaReceipts', 'HorgaTenants']) {
            cf.store.touchSheet(nm); const hg = cf.store.loadSheet(nm);
            for (let i = hg.length - 1; i >= 1; i--) if (hg[i] && /INV2099|2099-/.test(hg[i].join('|'))) hg.splice(i, 1);
            cf.store.touchSheet(nm);
          }
          cf.store.touchSheet('BillMeters'); cf.store.flush();
        }
        await mp.evaluate(() => { HGA.tab = 'invoice'; go('rooms'); });
        check(name + ': บัญชี (Horga) — ไม่มี JS error', merrs, []);
      }
      {   /* ---- 2a: ผู้เช่า/สัญญาเช่า (หน้า "ผู้เช่า" · แท็บในหน้าต่างห้อง · ป้ายใกล้หมดสัญญา · ชำระในนาม) ---- */
        const vp2 = mp.viewportSize();
        const dIso = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
        const FULL = 'ผู้เช่าทดสอบ ยูไอ', TEL = '0812340515';
        check(name + ': 2a — ผู้ดูแลเห็นเมนู "ผู้เช่า"', mnav.some(t => /ผู้เช่า/.test(t)), true);
        const sv = await capi('tenancy.save', { _session: ses2, record: { room: '515', tenant: { name: FULL, nickname: 'ยูไอ', phone: TEL, idCard: '1111111111119', address: 'ที่อยู่ปลอม 2a ui' }, moveInDate: dIso(-20), contractStart: dIso(-20), contractMonths: 1, depositSatang: 300000 } });
        check(name + ': 2a — เตรียมข้อมูล: ผู้เข้าพัก 513 ใกล้หมดสัญญา', [sv.ok, sv.data.tenancy.contractStatus], [true, 'ใกล้หมดสัญญา']);
        // ป้ายบนผังห้อง/ภาพรวม
        await mp.evaluate(() => go('rooms')); await mp.waitForSelector('#view .grid, #view .rooms, #view', { timeout: 15000 }).catch(() => {});
        await mp.waitForSelector('#tnBanner', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — ผังห้อง: ป้าย "มีห้องที่ใกล้หมดสัญญาเช่า !" + ปุ่มไปหน้าผู้เช่า', [/มีห้องที่ใกล้หมดสัญญาเช่า !/.test(await mp.innerText('#tnBanner').catch(() => '')), await mp.$$eval('#tnBannerGo', e => e.length)], [true, 1]);
        await mp.click('#tnBannerGo');
        await mp.waitForSelector('#tnBody tr', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — กดป้ายไปหน้าผู้เช่า กรอง "ใกล้หมดสัญญา" ไว้แล้ว', [await mp.evaluate(() => S.page), await mp.$eval('#tnCs', e => e.value), (await mp.$$eval('#tnBody tr', e => e.map(x => x.innerText))).some(t => t.indexOf(FULL) >= 0)], ['tenants', 'ใกล้หมดสัญญา', true]);
        // หน้าผู้เช่า
        await mp.evaluate(() => { TN.cs = ''; load(); }); await mp.waitForFunction(() => document.getElementById('tnCs') && document.getElementById('tnCs').value === '', null, { timeout: 15000 }).catch(() => {});
        await mp.waitForSelector('#tnBody tr', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — ผู้เช่า: แท็บ ปัจจุบัน/เก่า และคอลัมน์ครบ',
          [(await mp.$$eval('#tnTabs .bs-tab', e => e.map(x => x.innerText.replace(/\s*\(\d+\)/, '').trim()))), await mp.$$eval('#tnTable thead th', e => e.map(x => x.innerText.trim()))],
          [['ผู้เช่าปัจจุบัน', 'ผู้เช่าเก่า'], ['ห้อง', 'ชื่อ-นามสกุล', 'ชื่อเล่น', 'เบอร์โทร', 'วันที่เข้าพัก', 'วันที่ทำสัญญา', 'สิ้นสุดสัญญา', 'สถานะสัญญา']]);
        const row513 = async () => (await mp.$$eval('#tnBody tr', e => e.map(x => x.innerText.replace(/\s+/g, ' ')))).filter(t => t.indexOf('515') === 0)[0] || '';
        check(name + ': 2a — แถวห้อง 513 แสดงชื่อเต็ม เบอร์ และป้าย ใกล้หมดสัญญา (ผู้ดูแล)', [await row513()].map(t => [t.indexOf(FULL) >= 0, t.indexOf(TEL) >= 0, t.indexOf('ใกล้หมดสัญญา') >= 0])[0], [true, true, true]);
        await mp.fill('#tnSearch', 'zzzz-ไม่มี');
        check(name + ': 2a — ค้นหาไม่เจอ → ว่าง · ค้นหา "ยูไอ" เจอ 513', [await mp.$$eval('#tnBody tr.tn-row', e => e.length), (await (async () => { await mp.fill('#tnSearch', 'ยูไอ'); return mp.$$eval('#tnBody tr.tn-row', e => e.length); })())], [0, 1]);
        await mp.fill('#tnSearch', '');
        await mp.selectOption('#tnCs', 'หมดสัญญาแล้ว');
        await mp.waitForFunction(() => TN.cs === 'หมดสัญญาแล้ว' && !document.querySelector('#view .spin'), null, { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — กรองสถานะสัญญา "หมดสัญญาแล้ว" ไม่มี 513', (await mp.$$eval('#tnBody tr', e => e.map(x => x.innerText))).some(t => t.indexOf(FULL) >= 0), false);
        await mp.evaluate(() => { TN.cs = ''; load(); }); await mp.waitForSelector('#tnBody tr.tn-row', { timeout: 15000 }).catch(() => {});
        const csv2 = await mp.evaluate(() => { var cap = ''; var B = window.Blob; window.Blob = function(parts){ cap = parts.join(''); return new B(parts, arguments[1]); }; try { tnCsv(); } finally { window.Blob = B; } return cap; });
        check(name + ': 2a — CSV (ผู้ดูแล): BOM + หัวคอลัมน์ไทย + มีแถว 513', [csv2.charCodeAt(0) === 0xFEFF, /ห้อง,"?ชื่อ-นามสกุล/.test(csv2.replace(/"/g, '')) || /ห้อง/.test(csv2), csv2.indexOf(FULL) >= 0, await mp.$$eval('#tnCsv', e => e.length)], [true, true, true, 1]);
        for (const w of [360, 1280, 1920]) {
          await mp.setViewportSize({ width: w, height: 800 });
          check(name + ' ' + w + 'px: 2a — หน้าผู้เช่าไม่ล้นด้านข้าง', await noOverflow(mp), 0);
        }
        // แผงย้ายข้อมูล (ผู้ดูแล)
        await mp.setViewportSize(vp2);
        check(name + ': 2a — แผงย้ายข้อมูลมีปุ่มดูตัวอย่าง (ผู้ดูแล)', await mp.$$eval('#tnMigPrev', e => e.length), 1);
        const before2a = JSON.stringify(cf.app.readRows('Tenancies').map(r => r.id));
        await mp.click('#tnMigPrev'); await mp.waitForSelector('#tnMigSum', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — ดูตัวอย่างแล้วขึ้นสรุป ไม่เขียนข้อมูล และมีปุ่มยืนยัน', [/ผลตัวอย่าง/.test(await mp.innerText('#tnMigBody').catch(() => '')), JSON.stringify(cf.app.readRows('Tenancies').map(r => r.id)) === before2a, await mp.$$eval('#tnMigGo', e => e.length)], [true, true, 1]);
        await mp.evaluate(() => {   // ยอดก่อน≠หลัง ต้องขึ้นสีแดง + ปุ่มยืนยันถูกล็อกจนกว่าจะรับทราบ
          TN.mig = { counts: { tenants: 1, tenancies: 1, fromHorga: 1, fromRooms: 0, invoicesLinked: 1, paymentsLinked: 0 }, current: [], conflicts: [], mismatches: [], roomsSkipped: [], unlinkedInvoices: [{ id: 'x', docNo: 'INV-X', room: '999', month: '2099-01', status: 'ออกแล้ว' }], unlinkedPayments: [],
            balances: [{ room: '999', before: { outstanding: 100000, credit: 0, lateFee: 0 }, after: { outstanding: 0, credit: 0, lateFee: 0 }, same: false }, { room: '998', before: { outstanding: 5000, credit: 0, lateFee: 0 }, after: { outstanding: 5000, credit: 0, lateFee: 0 }, same: true }],
            diffRooms: ['999'], balanced: false, alreadyMigrated: false };
          document.getElementById('tnMig').outerHTML = tnMigHtml();
        });
        const diffColor = await mp.$eval('#tnMig .tn-diff', e => getComputedStyle(e).color).catch(() => '');
        check(name + ': 2a — ย้ายข้อมูล: ห้องที่ยอดต่างขึ้นสีแดง · ห้องเท่ากันไม่แดง · ปุ่มยืนยันล็อกจนกว่าจะติ๊กรับทราบ', [await mp.$$eval('#tnMig .tn-diff', e => e.length), /^rgb\(179, 38, 30\)/.test(diffColor), await mp.$eval('#tnMigGo', e => e.disabled), await (async () => { await mp.check('#tnMigAck'); return mp.$eval('#tnMigGo', e => e.disabled); })()], [1, true, true, false]);
        check(name + ': 2a — ย้ายข้อมูล: แสดงบิลที่ผูกไม่ได้', /INV-X/.test(await mp.innerText('#tnMigBody')), true);
        await mp.evaluate(() => { TN.mig = null; });
        // 2a-r3: ตัวเลือกผู้จ่ายของรายการรอตรวจ + ป้ายผู้เช่าที่ย้ายออก + แผงย้ายข้อมูลหลังย้ายแล้ว
        check(name + ': 2a-r3 — รายการรอตรวจที่ผู้จ่ายไม่อยู่ในตัวเลือก: เพิ่มตัวเลือกที่บันทึกไว้ ไม่ตกไปตัวเลือกแรก', await mp.evaluate(() => {
          var r = { tenant: 'A', tenancyId: 't1', payerChoices: [{ name: 'A', tenancyId: 't1' }, { name: 'B', tenancyId: 't2' }] };
          PY.stat = { t1: 'active', t2: 'ended' };
          var p = { payer: 'Z', payerTenancyId: 'tz' };
          var ch = pyChoices(r, p), base = pyChoices(r);
          return [ch.length, pyPendKey(p, r), /ตามที่บันทึกไว้/.test(ch[2].label), /ผู้เช่าปัจจุบัน/.test(base[0].label), /ผู้เช่าปัจจุบัน/.test(base[1].label), /ย้ายออกแล้ว/.test(base[1].label)];
        }), [3, 'tz', true, true, false, true]);
        check(name + ': 2a-r3 — ผู้เช่าล่าสุดที่ย้ายออกแล้วไม่ถูกป้ายว่าปัจจุบัน', await mp.evaluate(() => {
          var r = { tenant: '', tenancyId: 't2', payerChoices: [{ name: 'B', tenancyId: 't2' }] }; PY.stat = { t2: 'ended' };
          var l = pyChoices(r)[0].label; return [/ผู้เช่าปัจจุบัน/.test(l), /ย้ายออกแล้ว/.test(l)];
        }), [false, true]);
        check(name + ': 2a-r3b — ไม่มีตัวเลือกตรงกับที่เลือก (ห้องว่าง/ชื่อซ้ำ) → ขึ้น "— เลือกผู้จ่าย —" และยืนยันโดยไม่ส่งผู้จ่าย', await mp.evaluate(() => {
          PY.stat = {};
          var vacant = { room: '999', tenant: '', tenancyId: '', payerChoices: [{ name: 'A', tenancyId: 't1' }, { name: 'B', tenancyId: 't2' }] };
          var dup = { room: '998', tenant: 'A', tenancyId: '', payerChoices: [{ name: 'A', tenancyId: 't1' }, { name: 'A', tenancyId: 't2' }] };
          var okR = { room: '997', tenant: 'A', tenancyId: 't1', payerChoices: [{ name: 'A', tenancyId: 't1' }, { name: 'B', tenancyId: 't2' }] };
          var o1 = pyPayerOpts(pyChoices(vacant, {}), pyPendKey({}, vacant)), o2 = pyPayerOpts(pyChoices(dup, {}), pyPendKey({}, dup)), o3 = pyPayerOpts(pyChoices(okR, {}), pyPendKey({}, okR));
          var sent = null, oa = window.callApi, oc = window.confirmAction, op = window.pyPendById, orr = window.pyRoomRow;
          window.pyPendById = function(){ return { id: 'x', room: '999', amount: 100, payer: '' }; };
          window.pyRoomRow = function(){ return vacant; };
          var sel = document.createElement('select'); sel.id = 'pyPp-x'; sel.innerHTML = '<option value="" selected>—</option><option value="t1">A</option>'; document.body.appendChild(sel);
          window.confirmAction = function(m, f){ f(); }; window.callApi = function(a, b){ sent = b; return Promise.reject(new Error('x')); };
          pyConfirmPend('x'); sel.remove(); window.callApi = oa; window.confirmAction = oc; window.pyPendById = op; window.pyRoomRow = orr;
          return [/— เลือกผู้จ่าย —/.test(o1), /— เลือกผู้จ่าย —/.test(o2), /— เลือกผู้จ่าย —/.test(o3), Object.keys(sent || {}).sort().join(',')];
        }), [true, true, false, 'id']);
        check(name + ': 2a-r3 — ข้อความยืนยันย้ายข้อมูล ไม่อ้างว่ายอดเท่าเดิมเมื่อรับทราบความต่าง · ส่ง previewKey', await mp.evaluate(() => {
          var sent = null, msgs = [], oc = window.confirmAction, oa = window.callApi;
          window.confirmAction = function(m, f){ msgs.push(m); f(); };
          window.callApi = function(a, p){ sent = p; return Promise.reject(new Error('x')); };
          TN.mig = { previewKey: 'k1' };
          var old = document.getElementById('tnMigAck'); if (old) old.id = 'tnMigAckOld';
          var box = document.createElement('input'); box.type = 'checkbox'; box.id = 'tnMigAck'; box.checked = true; document.body.appendChild(box);
          tnMigApply(); box.checked = false; tnMigApply(); box.remove();
          window.confirmAction = oc; window.callApi = oa; TN.mig = null;
          return [sent && sent.previewKey, /ยอดค้าง\/เครดิต\/ค่าปรับของบางห้องต่างกัน/.test(msgs[0]), /ยอดค้าง\/เครดิต\/ค่าปรับเท่าเดิม/.test(msgs[1])];
        }), ['k1', true, true]);

        // หน้าต่างห้อง: แท็บ ผู้เช่า · สัญญาเช่า · ชำระเงิน
        await mp.evaluate(() => { go('rooms'); }); await mp.waitForSelector('#tnBanner', { timeout: 15000 }).catch(() => {});
        await mp.evaluate(() => openRoom('515'));
        await mp.waitForSelector('#tnrTabs', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — หน้าต่างห้อง: แท็บ ห้อง · ผู้เช่า · สัญญาเช่า · ชำระเงิน · ย้ายออก (ผู้ดูแล · มีผู้เช่า) · จองห้อง', await mp.$$eval('#tnrTabs .bs-tab', e => e.map(x => x.innerText.trim())), ['ห้อง', 'ผู้เช่า', 'สัญญาเช่า', 'ชำระเงิน', 'ย้ายออก', 'ย้ายห้อง', 'จองห้อง']);
        await mp.click('#tnrTab-tenant');
        const tp = await mp.innerText('#tnrPane-tenant');
        check(name + ': 2a — แท็บผู้เช่า: ผู้ดูแลเห็นข้อมูลเต็มตามป้าย Horga + ปุ่มแก้ไข/เพิ่มผู้พักร่วม', [tp.indexOf(FULL) >= 0, /เลขบัตรประชาชน/.test(tp), tp.indexOf('1111111111119') < 0 && /1119/.test(tp), /ที่อยู่/.test(tp), await mp.$$eval('#tnrEditTenant, #tnrAddCo', e => e.length)], [true, true, true, true, 2]);
        // 2c-6: ฟอร์มแก้ไขผู้เช่า (ผู้ดูแล) เห็นเลขเต็ม + ส่วนรูปบัตร แนบ/เปิดดู/ลบได้
        await mp.click('#tnrEditTenant');
        await mp.waitForSelector('.tdi-file', { state: 'attached', timeout: 10000 }).catch(() => {});
        check(name + ': 2c-6 — ฟอร์มแก้ไขผู้เช่า: เลขบัตรเต็มอยู่ในช่องกรอก · มีส่วนรูปบัตร', [await mp.$eval('#f_idCard', e => e.value), await mp.$$eval('.tdi-file', e => e.length)], ['1111111111119', 1]);
        await mp.setInputFiles('.tdi-file', { name: 'id.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
        await mp.waitForSelector('.tdi-view', { timeout: 15000 }).catch(() => {});
        check(name + ': 2c-6 — แนบรูปบัตรแล้วขึ้นในรายการ (ยังไม่แสดงรูปเอง)', [await mp.$$eval('.tdi-view', e => e.length), await mp.$$eval('.tdi-img img', e => e.length)], [1, 0]);
        await mp.click('.tdi-view');
        await mp.waitForSelector('.tdi-img img', { timeout: 10000 }).catch(() => {});
        check(name + ': 2c-6 — เปิดดูแล้วขึ้นรูป', await mp.$$eval('.tdi-img img', e => e.map(x => /^data:image\//.test(x.src))), [true]);
        await mp.click('.tdi-del'); await mp.waitForFunction(() => /กดอีกครั้ง/.test((document.querySelector('.tdi-del') || {}).innerText || ''), null, { timeout: 5000 }).catch(() => {});
        await mp.click('.tdi-del');
        await mp.waitForFunction(() => !document.querySelector('.tdi-view'), null, { timeout: 10000 }).catch(() => {});
        check(name + ': 2c-6 — ลบ (กด 2 ครั้ง) แล้วรายการว่าง', await mp.$$eval('.tdi-view', e => e.length), 0);
        await mp.click('#tnfCancel');
        await mp.waitForSelector('#tnrTabs', { timeout: 15000 }).catch(() => {});
        await mp.click('#tnrTab-contract');
        const cp = await mp.innerText('#tnrPane-contract');
        check(name + ': 2a — แท็บสัญญาเช่า: วันที่/ระยะ/สถานะ/เงินประกัน + ปุ่ม แก้ไขข้อมูลสัญญา · ต่อสัญญา · บันทึกวันย้ายออก', [/ใกล้หมดสัญญา/.test(cp), /3,000\.00/.test(cp), await mp.$$eval('#tnrEditC, #tnrRenew, #tnrEnd', e => e.map(x => x.innerText.replace(/\s+/g, ' ').trim()))],
          [true, true, ['✏️ แก้ไขข้อมูลสัญญา', '🔁 ต่อสัญญา', '🚪 บันทึกวันย้ายออก']]);
        await mp.click('#tnrTab-pay');
        check(name + ': 2a — แท็บชำระเงิน: มียอดค้าง/เครดิต (ยังไม่มีบิล)', [/ค้างชำระ/.test(await mp.innerText('#tnrPane-pay')), /เครดิต/.test(await mp.innerText('#tnrPane-pay'))], [true, true]);
        for (const w of [360, 1280]) {
          await mp.setViewportSize({ width: w, height: 800 });
          check(name + ' ' + w + 'px: 2a — หน้าต่างห้องไม่ล้นด้านข้าง', await noOverflow(mp), 0);
        }
        await mp.setViewportSize(vp2);
        // ฟอร์มห้องเดิม: ชื่อ/เบอร์/วันเข้าอยู่ แก้ไม่ได้เมื่อมีทะเบียนผู้เช่า
        await mp.click('#tnrTab-room');
        await mp.getByText('✏️ แก้ไขข้อมูลห้อง').click({ timeout: 5000 });
        await mp.waitForSelector('#f_floor', { timeout: 5000 }).catch(() => {});
        check(name + ': 2a — ฟอร์มห้อง: ชื่อ/เบอร์/วันเข้าอยู่ แก้ไม่ได้ (ข้อความอย่างเดียว) · ช่องอื่นยังแก้ได้', [await mp.$eval('#f_tenant', e => e.tagName), await mp.$eval('#f_phone', e => e.tagName), await mp.$eval('#f_moveIn', e => e.tagName), await mp.$eval('#f_floor', e => e.tagName), await mp.$eval('#f_note', e => e.tagName)], ['DIV', 'DIV', 'DIV', 'INPUT', 'TEXTAREA']);
        await mp.evaluate(() => closeModal());
        // ต่อสัญญา → เปิดฟอร์ม → บันทึก (ค่าเริ่ม: ต่อจากวันสิ้นสุด · ระยะเท่าเดิม)
        await mp.evaluate(() => openRoom('515', 'contract')); await mp.waitForSelector('#tnrRenew', { timeout: 15000 }).catch(() => {});
        await mp.click('#tnrRenew'); await mp.waitForSelector('#tnfSave', { timeout: 5000 }).catch(() => {});
        await mp.click('#tnfSave');
        await mp.waitForSelector('#tnrRenew', { timeout: 15000 }).catch(() => {});
        const t513 = () => cf.app.readRows('Tenancies').filter(r => r.room === '515')[0] || {};
        check(name + ': 2a — ต่อสัญญาจากหน้าต่างห้อง: เก็บรอบใน terms 2 รอบ และกลับมาที่แท็บสัญญาเช่า', [JSON.parse(t513().terms || '[]').length, await mp.$eval('#tnrPane-contract', e => !e.hidden)], [2, true]);
        // ชื่อในผังห้องไม่ตรง → ป้ายเตือน + ใช้ชื่อจากผู้เช่า (ผู้ดูแล)
        await capi('room.save', { _session: ses2, record: { room: '515', tenant: 'ชื่ออื่นในผังห้อง' } });
        await mp.evaluate(() => openRoom('515', 'tenant')); await mp.waitForSelector('#tnrMismatch', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — ชื่อในผังห้องไม่ตรง: ขึ้นป้ายเตือน + ปุ่ม "ใช้ชื่อจากผู้เช่า"', [/ชื่อในผังห้อง/.test(await mp.innerText('#tnrMismatch').catch(() => '')), await mp.$$eval('#tnrSync', e => e.map(x => x.innerText.trim()))], [true, ['ใช้ชื่อจากผู้เช่า']]);
        await mp.click('#tnrSync');
        await mp.waitForFunction(() => !document.getElementById('tnrMismatch'), null, { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — กด "ใช้ชื่อจากผู้เช่า" แล้วผังห้องตรงกับผู้เช่า ป้ายหาย', [cf.app.readRows('Rooms').filter(r => r.room === '515')[0].tenant, await mp.$$eval('#tnrMismatch', e => e.length)], [FULL, 0]);
        // ห้องว่าง: ปุ่ม "บันทึกผู้เข้าพัก (ยังไม่ออกใบเสร็จ)" · บันทึกจากฟอร์ม
        await mp.evaluate(() => openRoom('512', 'tenant')); await mp.waitForSelector('#tnrNew', { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — ห้องว่าง: มีปุ่ม "บันทึกผู้เข้าพัก (ยังไม่ออกใบเสร็จ)"', (await mp.innerText('#tnrNew').catch(() => '')).trim(), 'บันทึกผู้เข้าพัก (ยังไม่ออกใบเสร็จ)');
        await mp.click('#tnrNew'); await mp.waitForSelector('#f_name', { timeout: 5000 }).catch(() => {});
        await mp.fill('#f_name', 'ผู้เข้าพักใหม่ 512'); await mp.fill('#f_phone', '0899990512'); await mp.fill('#f_moveInDate', dIso(0));
        await mp.click('#tnfSave');
        await mp.waitForFunction(() => !document.getElementById('tnrNew'), null, { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — บันทึกผู้เข้าพัก 512: สร้างแล้ว ผังห้องเป็นมีผู้เช่า', [cf.app.readRows('Tenancies').filter(r => r.room === '512' && r.status === 'active').length, cf.app.readRows('Rooms').filter(r => r.room === '512')[0].status], [1, 'มีผู้เช่า']);
        // ADMIN: บันทึกวันย้ายออก (512)
        await mp.evaluate(() => openRoom('512', 'contract')); await mp.waitForSelector('#tnrEnd', { state: 'visible', timeout: 15000 }).catch(() => {});
        await mp.click('#tnrEnd'); await mp.waitForSelector('#f_moveOutDate', { timeout: 5000 }).catch(() => {});
        await mp.fill('#f_moveOutDate', dIso(0)); await mp.click('#tnfSave');
        await mp.waitForFunction(() => !document.getElementById('tnrEnd'), null, { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — บันทึกวันย้ายออก (ผู้ดูแล): การเข้าพักจบ ห้อง 512 กลับเป็นว่าง', [cf.app.readRows('Tenancies').filter(r => r.room === '512')[0].status, cf.app.readRows('Rooms').filter(r => r.room === '512')[0].status], ['ended', 'ว่าง']);
        await mp.evaluate(() => closeModal());

        /* ---- เข้าพักรายเดือน (เฟส 2c ขั้น D) — ห้อง 512 ว่างอยู่ · ทำครบทุกขั้นที่จอ 360px ---- */
        {
          const MR = '512', wvp = mp.viewportSize(), WZN = 'ผู้เช่าวิซาร์ด ' + name;
          await capi('billRoom.save', { _session: ses2, rooms: [MR], patch: { rentRoom: 3200, rentFurniture: 300 } });
          await mp.setViewportSize({ width: 360, height: 800 });
          await mp.evaluate(r => openRoom(r, 'tenant'), MR); await mp.waitForSelector('#tnrMoveIn', { timeout: 15000 }).catch(() => {});
          check(name + ' 360px: 2c-D — ห้องว่างมีปุ่ม "เข้าพักรายเดือน" คู่กับปุ่มบันทึกผู้เข้าพักเดิม · ไม่ล้นจอ', [(await mp.innerText('#tnrMoveIn').catch(() => '')).trim(), (await mp.$$('#tnrNew')).length, await noOverflow(mp)], ['🏠 เข้าพักรายเดือน', 1, 0]);
          await mp.click('#tnrMoveIn'); await mp.waitForSelector('#miwStepper', { timeout: 15000 }).catch(() => {});
          check(name + ' 360px: 2c-D — ขั้นตอน 5 ขั้น (ผู้เช่า · สัญญา · มิเตอร์แรกเข้า · สภาพห้อง · รับเงิน) · ขั้น 3-5 ปิดไว้จนกว่าจะมีการเข้าพัก · ไม่ล้นจอ',
            [await mp.$$eval('#miwStepper .miw-st', e => e.map(x => x.innerText.replace(/\s+/g, ' ').trim())), await mp.$$eval('#miwStepper .miw-st', e => e.map(x => x.disabled)), await noOverflow(mp)],
            [['1. ผู้เช่า', '2. สัญญา', '3. มิเตอร์แรกเข้า', '4. สภาพห้อง', '5. รับเงิน'], [false, false, true, true, true], 0]);
          // ขั้น 1: ผู้เช่าใหม่
          await mp.click('#miwNext'); await mp.waitForTimeout(200);
          check(name + ' 360px: 2c-D — ไม่กรอกชื่อ → ไม่ไปต่อ (ยังอยู่ขั้น 1)', [await mp.evaluate(() => MIW.step), cf.app.readRows('Tenants').filter(r => r.name === WZN).length], [1, 0]);
          await mp.fill('#f_name', WZN); await mp.fill('#f_phone', '0877770512');
          check(name + ' 360px: 2c-D — ขั้น 1 ไม่ล้นจอ (ฟอร์มผู้เช่า)', await noOverflow(mp), 0);
          await mp.click('#miwNext'); await mp.waitForSelector('#f_moveInDate', { timeout: 5000 }).catch(() => {});
          check(name + ' 360px: 2c-D — ขั้น 1 ไม่บันทึกอะไร (ยังไม่มีผู้เช่า/การเข้าพัก) · ขึ้นขั้น 2', [cf.app.readRows('Tenants').filter(r => r.name === WZN).length, cf.app.readRows('Tenancies').filter(r => r.room === MR && r.status === 'active').length, await mp.evaluate(() => MIW.step)], [0, 0, 2]);
          // ขั้น 2: สัญญา + เงินประกัน + หักค่าจอง
          await mp.fill('#f_moveInDate', dIso(0)); await mp.fill('#f_contractStart', dIso(0)); await mp.fill('#f_contractMonths', '12');
          await mp.fill('#miwDepL0', 'เงินประกัน'); await mp.fill('#miwDepA0', '3000');
          await mp.click('#miwDepAdd'); await mp.fill('#miwDepL1', 'ค่าคีย์การ์ด'); await mp.fill('#miwDepA1', '200');
          await mp.fill('#miwBkAmt', '500'); await mp.fill('#miwBkNote', 'จอง 1 ธ.ค.');
          check(name + ' 360px: 2c-D — ขั้น 2: สรุปเงินประกันรวม 3,200 · หักค่าจอง 500 · ต้องรับจริง 2,700 · ไม่ล้นจอ', [await mp.innerText('#miwDepTot'), (await mp.$$('#miwTpl')).length, await noOverflow(mp)], ['รวมเงินประกัน 3,200.00 บาท · หักค่าจอง 500.00 · ต้องรับจริง 2,700.00 บาท', 1, 0]);
          await mp.fill('#miwBkAmt', '9999'); await mp.click('#miwNext'); await mp.waitForTimeout(300);
          check(name + ' 360px: 2c-D — หักค่าจองเกินเงินประกัน → ไม่บันทึก', [cf.app.readRows('Tenancies').filter(r => r.room === MR && r.status === 'active').length, await mp.evaluate(() => MIW.step)], [0, 2]);
          await mp.fill('#miwBkAmt', '500'); await mp.click('#miwNext'); await mp.waitForSelector('#miwElec', { timeout: 15000 }).catch(() => {});
          const ten = cf.app.readRows('Tenancies').filter(r => r.room === MR && r.status === 'active')[0] || {};
          const rd0 = cf.app.readRows('MoveInReceipts').filter(r => r.tenancyId === ten.id && r.kind === 'RD')[0] || {};
          check(name + ' 360px: 2c-D — บันทึกสัญญา: สร้างผู้เช่า+การเข้าพักพร้อมกัน · เงินประกัน 3,200 · ร่างใบ RD ยอด 2,700 (มีบรรทัดหักค่าจองติดลบ)', [cf.app.readRows('Tenants').filter(r => r.name === WZN).length, Number(ten.depositSatang), ten.moveInDate, rd0.status, Number(rd0.amountSatang), JSON.parse(rd0.lines || '[]').map(l => l.key + ':' + l.satang)], [1, 320000, dIso(0), 'รอชำระ', 270000, ['deposit:300000', 'deposit:20000', 'other:-50000']]);
          // ขั้น 3: มิเตอร์
          check(name + ' 360px: 2c-D — ขั้น 3 มีช่องเลขไฟ/น้ำ + ปุ่มข้าม · ไม่ล้นจอ', [(await mp.$$('#miwElec, #miwWater, #miwSkip')).length, await noOverflow(mp)], [3, 0]);
          await mp.fill('#miwElec', '1500'); await mp.fill('#miwWater', '30'); await mp.click('#miwNext');
          await mp.waitForSelector('#miwCondHost .rmc-it', { timeout: 15000 }).catch(() => {});
          const mrows = cf.app.readRows('BillMeters').filter(r => r.room === MR);
          const ten2 = cf.app.readRows('Tenancies').filter(r => r.id === ten.id)[0];
          check(name + ' 360px: 2c-D — มิเตอร์แรกเข้า: จุด "ตั้งต้น" ไฟ 1500/น้ำ 30 เดือนของวันเข้าพัก วันอ่าน = วันเข้าพัก · จดลงสัญญา', [mrows.map(r => [r.kind, r.type, Number(r.value), r.month, r.readAt].join('|')).sort(), ten2.meterElecIn, ten2.meterWaterIn], [['น้ำ|ตั้งต้น|30|' + dIso(0).slice(0, 7) + '|' + dIso(0), 'ไฟ|ตั้งต้น|1500|' + dIso(0).slice(0, 7) + '|' + dIso(0)], '1500', '30']);
          // ขั้น 4: สภาพห้อง
          check(name + ' 360px: 2c-D — ขั้น 4 แสดงรายการทรัพย์สิน 16 รายการ · ปุ่มบันทึก/พิมพ์ · ไม่ล้นจอ', [(await mp.$$('#miwCondHost .rmc-it')).length, (await mp.$$('#rmcSave, #miwCondPrint')).length, await noOverflow(mp)], [16, 2, 0]);
          await mp.click('#rmcSave'); await mp.waitForFunction(() => RMC.data && RMC.data.saved, null, { timeout: 15000 }).catch(() => {});
          check(name + ' 360px: 2c-D — บันทึกสภาพห้อง: เก็บ 16 รายการ ช่วง in', [cf.app.readRows('RoomConditions').filter(r => r.tenancyId === ten.id && r.phase === 'in').length, JSON.parse((cf.app.readRows('RoomConditions').filter(r => r.tenancyId === ten.id)[0] || { items: '[]' }).items).length], [1, 16]);
          // ขั้น 5: รับเงิน
          await mp.click('#miwNext'); await mp.waitForSelector('#miwCard_RI', { timeout: 15000 }).catch(() => {});
          const ri0 = cf.app.readRows('MoveInReceipts').filter(r => r.tenancyId === ten.id && r.kind === 'RI')[0] || {};
          check(name + ' 360px: 2c-D — ขั้น 5: สร้างร่าง RI ให้เอง (ค่าเช่า 3,200 + เฟอร์ฯ 300 = 3,500) · มีใบ RD ร่างจากขั้น 2 · ปุ่มยืนยัน/QR/บันทึกร่าง · ไม่ล้นจอ',
            [ri0.status, Number(ri0.amountSatang), JSON.parse(ri0.lines || '[]').map(l => l.key), (await mp.$$('#miwCard_RI, #miwCard_RD')).length, (await mp.$$('#miwConfirm_RI, #miwConfirm_RD, #miwQr_RI, #miwSave_RD')).length, await noOverflow(mp)],
            ['รอชำระ', 350000, ['rent', 'furniture'], 2, 4, 0]);
          // แก้บรรทัด RI แล้วบันทึกร่าง
          await mp.fill('#miwA_RI_0', '3100'); await mp.click('#miwSave_RI');
          await mp.waitForFunction(id => { const r = MIW.rc.RI && MIW.rc.RI.rec; return r && r.amountSatang === 340000; }, null, { timeout: 15000 }).catch(() => {});
          check(name + ' 360px: 2c-D — แก้ค่าเช่าเป็น 3,100 → บันทึกร่างได้ ยอด 3,400', Number(cf.app.readRows('MoveInReceipts').filter(r => r.id === ri0.id)[0].amountSatang), 340000);
          await mp.fill('#miwA_RI_0', 'abc'); await mp.click('#miwSave_RI'); await mp.waitForTimeout(300);
          check(name + ' 360px: 2c-D — จำนวนเงินผิดรูปแบบ → ไม่บันทึก ยอดเดิมคงอยู่', Number(cf.app.readRows('MoveInReceipts').filter(r => r.id === ri0.id)[0].amountSatang), 340000);
          await mp.fill('#miwA_RI_0', '3200');
          // ใบแจ้งยอด + QR (ร่าง)
          await mp.click('#miwQr_RI'); await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {});
          check(name + ' 360px: 2c-D — เปิดใบแจ้งยอดแรกเข้าจากวิซาร์ด (ร่างถูกบันทึกก่อน เป็น 3,500)', [await mp.evaluate(() => IDOC.data.bills[0].title), await mp.evaluate(() => IDOC.data.bills[0].amount), Number(cf.app.readRows('MoveInReceipts').filter(r => r.id === ri0.id)[0].amountSatang)], ['ใบแจ้งยอดแรกเข้า', 350000, 350000]);
          await mp.click('#idocClose'); await mp.waitForSelector('#miwCard_RI', { timeout: 5000 }).catch(() => {});
          // ยืนยันรับเงิน RI (เงินสด วันนี้)
          await mp.fill('#miwDate_RI', dIso(0)); await mp.click('#miwConfirm_RI');
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {});
          const riDone = cf.app.readRows('MoveInReceipts').filter(r => r.id === ri0.id)[0];
          check(name + ' 360px: 2c-D — ยืนยันรับเงิน RI: ออกเลข RI เปิดใบเสร็จทันที · รายรับค่าเช่าลง Finance', [riDone.status, /^RI\d{12}$/.test(riDone.docNo), await mp.evaluate(() => IDOC.data.bills[0].docNo) === riDone.docNo, cf.app.readRows('Finance').filter(f => String(f.note || '').indexOf(riDone.docNo) === 0).length], ['ออกแล้ว', true, true, 1]);
          await mp.click('#idocClose'); await mp.waitForSelector('#miwCard_RI .b.ok', { timeout: 10000 }).catch(() => {});
          check(name + ' 360px: 2c-D — หลังออก RI: การ์ดแสดงเลขที่ + ปุ่มเปิดใบเสร็จ · RD ยังเป็นร่าง · ไม่ล้นจอ', [/RI\d{12}/.test(await mp.innerText('#miwCard_RI')), (await mp.$$('#miwOpenDoc_RI')).length, (await mp.$$('#miwConfirm_RD')).length, await noOverflow(mp)], [true, 1, 1, 0]);
          // RD โอน: ต้องเลือกบัญชี
          await mp.selectOption('#miwChan_RD', 'โอน');
          await mp.click('#miwConfirm_RD'); await mp.waitForTimeout(300);
          check(name + ' 360px: 2c-D — รับ RD แบบโอนโดยไม่เลือกบัญชี → ไม่ออกเลข', cf.app.readRows('MoveInReceipts').filter(r => r.id === rd0.id)[0].status, 'รอชำระ');
          await mp.selectOption('#miwChan_RD', 'เงินสด'); await mp.fill('#miwDate_RD', dIso(0)); await mp.click('#miwConfirm_RD');
          await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {});
          const rdDone = cf.app.readRows('MoveInReceipts').filter(r => r.id === rd0.id)[0];
          check(name + ' 360px: 2c-D — ยืนยัน RD: เลข RD · ไม่ลง Finance · ใบมีบรรทัดหักค่าจองติดลบ', [rdDone.status, /^RD\d{12}$/.test(rdDone.docNo), cf.app.readRows('Finance').filter(f => String(f.note || '').indexOf(rdDone.docNo) >= 0).length, await mp.evaluate(() => IDOC.data.bills[0].lines.map(l => l.satang))], ['ออกแล้ว', true, 0, [300000, 20000, -50000]]);
          await mp.click('#idocClose'); await mp.waitForTimeout(300);
          check(name + ' 360px: 2c-D — ออกครบทั้งสองใบ: ขั้นตอนทั้ง 5 ติ๊กเสร็จ', await mp.$$eval('#miwStepper .miw-st.done', e => e.length), 5);
          // เปิดห้องใหม่: ทำต่อได้ (ขั้นสุดท้าย) + แท็บชำระเงินแสดงใบ
          await mp.click('#miwClose'); await mp.waitForSelector('#tnrTabs', { timeout: 15000 }).catch(() => {});
          check(name + ' 360px: 2c-D — ปิดวิซาร์ดกลับหน้าต่างห้อง · แท็บผู้เช่ามีปุ่ม "ขั้นตอนเข้าพัก" แทนปุ่มเริ่ม', [(await mp.$$('#tnrMoveInResume')).length, (await mp.$$('#tnrMoveIn')).length], [1, 0]);
          await mp.click('#tnrTab-pay');
          check(name + ' 360px: 2c-D — แท็บชำระเงินแสดงใบ RI/RD ที่ออกแล้ว พร้อมปุ่มเปิดใบเสร็จ · ไม่ล้นจอ', [(await mp.$$('#tnrMiTable tbody tr')).length, (await mp.$$('#tnrMiTable [data-mi-open]')).length, /RI\d{12}/.test(await mp.innerText('#tnrMiTable')), await noOverflow(mp)], [2, 2, true, 0]);
          await mp.click('#tnrMiTable [data-mi-open]'); await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {});
          check(name + ' 360px: 2c-D — เปิดใบจากแท็บชำระเงิน', (await mp.$$('#idocRoot .idoc-sheet')).length > 0, true);
          await mp.click('#idocClose');
          await mp.click('#tnrTab-tenant'); await mp.click('#tnrMoveInResume'); await mp.waitForSelector('#miwStepper', { timeout: 15000 }).catch(() => {});
          check(name + ' 360px: 2c-D — เปิดขั้นตอนเข้าพักซ้ำ: เริ่มที่ขั้นรับเงิน (ขั้นก่อนหน้าเสร็จหมดแล้ว) · ไม่ล้นจอ', [await mp.evaluate(() => MIW.step), await mp.$$eval('#miwStepper .miw-st.done', e => e.length), await noOverflow(mp)], [5, 5, 0]);
          for (const w of [768, 1280, 1920]) {
            await mp.setViewportSize({ width: w, height: 900 });
            check(name + ' ' + w + 'px: 2c-D — วิซาร์ดขั้นรับเงินไม่ล้นจอ', await noOverflow(mp), 0);
          }
          await mp.evaluate(() => closeModal());
          // เก็บกวาด: ยกเลิกใบ + จบการเข้าพัก (ห้อง 512 กลับเป็นว่าง)
          await capi('movein.cancel', { _session: ses2, id: ri0.id, reason: 'ล้างข้อมูลทดสอบ' });
          await capi('movein.cancel', { _session: ses2, id: rd0.id, reason: 'ล้างข้อมูลทดสอบ' });
          await capi('tenancy.end', { _session: ses2, id: ten.id, moveOutDate: dIso(0), reason: 'ล้างข้อมูลทดสอบ' });

          /* ---- 2c-8 รอบแก้สุดท้าย (หน้าจอ): ออกแทนอ้างเลขเดิม · ล้างบรรทัดเงินประกัน = ยกเลิกร่าง RD · ยอด 0 ถามก่อน · จบการเข้าพักเตือนร่าง ---- */
          {
            const rooms = () => cf.app.readRows('MoveInReceipts');
            const E = (await capi('tenancy.save', { _session: ses2, record: { room: MR, tenant: { name: 'ผู้เช่ารอบแก้ ' + name, phone: '0866660512' }, moveInDate: dIso(0), contractStart: dIso(0), contractMonths: 12, depositSatang: 100000 } })).data.tenancy;
            await capi('movein.draft.save', { _session: ses2, record: { tenancyId: E.id, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 100000 }] } });
            await capi('movein.draft.save', { _session: ses2, record: { tenancyId: E.id, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 320000 }] } });
            const riE = rooms().filter(r => r.tenancyId === E.id && r.kind === 'RI')[0];
            await capi('movein.confirm', { _session: ses2, id: riE.id, payDate: dIso(0), channel: 'เงินสด', expectUpdatedAt: riE.updatedAt });
            const riE2 = rooms().filter(r => r.id === riE.id)[0];
            await capi('movein.cancel', { _session: ses2, id: riE.id, reason: 'ทดสอบออกแทน' });
            // วิซาร์ด: ขั้น 5 สร้างร่าง RI ใหม่เอง ต้องอ้างเลขที่ยกเลิกล่าสุด
            await mp.evaluate(r => openRoom(r, 'tenant'), MR); await mp.waitForSelector('#tnrMoveInResume', { timeout: 15000 }).catch(() => {});
            await mp.click('#tnrMoveInResume'); await mp.waitForSelector('#miwStepper', { timeout: 15000 }).catch(() => {});
            await mp.evaluate(() => miwGo(5)); await mp.waitForSelector('#miwCard_RI', { timeout: 15000 }).catch(() => {});
            const riNew = rooms().filter(r => r.tenancyId === E.id && r.kind === 'RI' && r.status === 'รอชำระ')[0] || {};
            check(name + ' 360px: 2c-8 — ออกแทนจากวิซาร์ด: ร่าง RI ใหม่อ้างเลขใบที่ยกเลิกล่าสุด', [riE2.status, riNew.replacesDocNo], ['ออกแล้ว', riE2.docNo]);
            // ขั้น 2: ล้างบรรทัดเงินประกันทั้งหมด → ร่าง RD ถูกยกเลิก
            await mp.evaluate(() => miwGo(2)); await mp.waitForSelector('#miwDepL0', { timeout: 15000 }).catch(() => {});
            await mp.fill('#miwDepL0', ''); await mp.fill('#miwDepA0', '');
            await mp.click('#miwNext'); await mp.waitForTimeout(800); await settle();
            check(name + ' 360px: 2c-8 — ล้างบรรทัดเงินประกันทั้งหมดที่ขั้น 2: ร่าง RD ถูกยกเลิก · เงินประกันในการเข้าพักว่าง', [rooms().filter(r => r.tenancyId === E.id && r.kind === 'RD').map(r => r.status), String(cf.app.readRows('Tenancies').filter(r => r.id === E.id)[0].depositSatang || '')], [['ยกเลิก'], '']);
            // RD ยอดรวม 0: ยืนยันต้องถามก่อน (ปฏิเสธ → ไม่ออกเลข · ตอบตกลง → ออกเลข)
            await capi('movein.draft.save', { _session: ses2, record: { tenancyId: E.id, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 50000 }, { key: 'other', label: 'หักค่าจองห้องพัก', satang: -50000 }] } });
            await mp.evaluate(() => miwGo(5)); await mp.waitForSelector('#miwCard_RD', { timeout: 15000 }).catch(() => {});
            let asked = [];
            mp.once('dialog', async d => { asked.push(d.message()); await d.dismiss(); });
            await mp.fill('#miwDate_RD', dIso(0)); await mp.click('#miwConfirm_RD'); await mp.waitForTimeout(500);
            const rdZ1 = rooms().filter(r => r.tenancyId === E.id && r.kind === 'RD' && r.status === 'รอชำระ')[0];
            check(name + ' 360px: 2c-8 — RD ยอด 0: ถาม "ใช้เลขใบเสร็จ 1 เลข" · กดยกเลิก → ไม่ออกเลข', [asked.length, /ยอด 0 บาท จะใช้เลขใบเสร็จ 1 เลข/.test(asked[0] || ''), !!rdZ1], [1, true, true]);
            mp.once('dialog', async d => { asked.push(d.message()); await d.accept(); });
            await mp.click('#miwConfirm_RD'); await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {}); await settle();
            const rdZ2 = rooms().filter(r => r.id === (rdZ1 || {}).id)[0] || {};
            check(name + ' 360px: 2c-8 — RD ยอด 0: กดตกลง → ออกเลข RD · ยอด 0 · เลขเงินประกันลงข้อมูลการเข้าพัก', [rdZ2.status, Number(rdZ2.amountSatang), cf.app.readRows('Tenancies').filter(r => r.id === E.id)[0].depositDocNo === rdZ2.docNo], ['ออกแล้ว', 0, true]);
            await mp.click('#idocClose').catch(() => {}); await mp.evaluate(() => closeModal());
            // จบการเข้าพัก: ร่างค้าง → หน้าต่างเตือน + ยกเลิกอัตโนมัติ
            await capi('movein.draft.save', { _session: ses2, record: { tenancyId: E.id, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 100 }] } });
            await mp.evaluate(r => openRoom(r, 'contract'), MR); await mp.waitForSelector('#tnrEnd', { timeout: 15000 }).catch(() => {});
            await mp.click('#tnrEnd'); await mp.waitForSelector('#f_moveOutDate', { timeout: 5000 }).catch(() => {});
            await mp.waitForSelector('#tnrEndDraftWarn', { timeout: 10000 }).catch(() => {});
            check(name + ' 360px: 2c-8 — กรอกวันย้ายออก: มีข้อความเตือนว่ามีร่างใบที่จะถูกยกเลิก · ไม่ล้นจอ', [(await mp.$$('#tnrEndDraftWarn')).length, /ร่าง/.test(await mp.innerText('#tnrEndDraftWarn').catch(() => '')), await noOverflow(mp)], [1, true, 0]);
            await mp.fill('#f_moveOutDate', dIso(0)); await mp.click('#tnfSave');
            await mp.waitForFunction(() => !document.getElementById('f_moveOutDate'), null, { timeout: 15000 }).catch(() => {}); await settle();
            check(name + ' 360px: 2c-8 — จบการเข้าพักแล้ว: ร่างค้างถูกยกเลิก · ใบ RD ที่ออกแล้วไม่ถูกแตะ', [rooms().filter(r => r.tenancyId === E.id && r.status === 'รอชำระ').length, rooms().filter(r => r.id === (rdZ1 || {}).id)[0].status], [0, 'ออกแล้ว']);
            await mp.evaluate(() => closeModal());
          }
          /* ---- 2d: จองห้อง — ปฏิทิน · ฟอร์มจอง · รับค่าจอง/ใบ RB · แท็บจองห้องในหน้าต่างห้อง · ยกเลิกการจอง ---- */
          {
            const bks = () => cf.app.readRows('Bookings');
            const Ebk = (await capi('tenancy.save', { _session: ses2, record: { room: MR, tenant: { name: 'ผู้จองหน้าจอ ' + name, phone: '0866660514' }, moveInDate: dIso(-3), contractStart: dIso(-3), contractMonths: 12 } })).data.tenancy;
            await capi('tenancy.end', { _session: ses2, id: Ebk.id, moveOutDate: dIso(0), reason: 'เตรียมทดสอบจอง' });
            await mp.evaluate(() => { BK.month = ''; go('booking'); });
            await mp.waitForSelector('#bkCal', { timeout: 30000 }).catch(() => {});
            check(name + ' 360px: 2d — หน้า "จองห้อง": มีปฏิทิน · สรุปวันนี้ 3 กล่อง · ปุ่มเพิ่มการจอง · ไม่ล้นจอ',
              [(await mp.$$('#bkCal')).length, (await mp.$$('#bkSummary .bk-sum')).length, (await mp.$$('#bkAdd')).length, await noOverflow(mp), (await mp.$$eval('#bkCal tbody tr', e => e.length)) >= 24], [1, 3, 1, 0, true]);
            await mp.click('#bkAdd'); await mp.waitForSelector('#bkfTn', { timeout: 15000 }).catch(() => {});
            const chanV = await mp.$eval('#bkfChan option:nth-child(2)', e => e.value).catch(() => '');
            await mp.selectOption('#bkfTn', Ebk.tenantId); await mp.selectOption('#bkfChan', chanV); await mp.selectOption('#bkfRoom', MR);
            await mp.fill('#bkfMoveIn', dIso(5)); await mp.fill('#bkfFee', '500');
            check(name + ' 360px: 2d — ฟอร์มจอง: ช่องครบตามลำดับ Horga · ไม่ล้นจอ', [await mp.$$eval('#modalRoot .bk-f > span', e => e.map(x => x.innerText.trim())), await noOverflow(mp)],
              [['ผู้จอง *', 'วันที่จอง', 'ช่องทางการจอง *', 'วันที่เข้าพัก *', 'ห้อง *', 'ค่าจอง (บาท)', 'หมายเหตุ'], 0]);
            await mp.click('#bkfSave'); await mp.waitForFunction(() => !document.getElementById('bkfSave'), null, { timeout: 15000 }).catch(() => {}); await settle();
            const bkRow = bks().filter(b => String(b.room) === String(MR) && b.status === 'จอง')[0] || {};
            const rbRow = cf.app.readRows('MoveInReceipts').filter(r => r.bookingId === bkRow.id && r.kind === 'RB')[0] || {};
            check(name + ' 360px: 2d — บันทึกการจองจากฟอร์ม: มีการจอง · ร่างใบ RB 500 บาท', [bkRow.expectedMoveIn, Number(bkRow.feeSatang), rbRow.status, Number(rbRow.amountSatang)], [dIso(5), 50000, 'รอชำระ', 50000]);
            await mp.waitForSelector('#bkCal .bk-b', { timeout: 8000 }).catch(() => {});
            check(name + ' 360px: 2d — ปฏิทิน: วันเข้าพักที่จองขึ้นช่องสีจอง', (await mp.$$eval('#bkCal .bk-b', e => e.length)) > 0, true);
            await mp.evaluate(id => bkOpen(id), bkRow.id); await mp.waitForSelector('#bkRbConfirm', { timeout: 15000 }).catch(() => {});
            check(name + ' 360px: 2d — รายละเอียดการจอง: ปุ่มรับค่าจอง · แก้ไข · เข้าพักรายเดือน · ยกเลิกการจอง · ไม่ล้นจอ',
              [(await mp.$$('#bkRbConfirm, #bkEdit, #bkMoveIn, #bkCancel')).length, await noOverflow(mp)], [4, 0]);
            await mp.click('#bkRbConfirm'); await mp.waitForSelector('#bkcGo', { timeout: 15000 }).catch(() => {});
            await mp.click('#bkcGo'); await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {}); await settle();
            const rbDone = cf.app.readRows('MoveInReceipts').filter(r => r.id === rbRow.id)[0] || {};
            check(name + ' 360px: 2d — รับค่าจอง: ออกเลข RB · ไม่ลง Finance', [rbDone.status, /^RB\d+/.test(String(rbDone.docNo)), String(rbDone.financeId || '')], ['ออกแล้ว', true, '']);
            await mp.click('#idocClose').catch(() => {}); await mp.evaluate(() => closeModal());
            await mp.evaluate(r => openRoom(r, 'book'), MR); await mp.waitForSelector('#tnrPane-book:not([hidden]) #bkTable', { timeout: 15000 }).catch(() => {});
            check(name + ' 360px: 2d — แท็บ "จองห้อง" ในหน้าต่างห้อง: แสดงรายการจองของห้องครบทุกสถานะ · ปุ่มเพิ่ม/เข้าพักรายเดือน · ไม่ล้นจอ',
              [(await mp.$$('#tnrPane-book .bk-row')).length, (await mp.$$('#bkRoomAdd, #bkRoomMoveIn')).length, await noOverflow(mp)], [bks().filter(b => String(b.room) === String(MR)).length, 2, 0]);
            await mp.evaluate(() => closeModal());
            await mp.evaluate(id => bkOpen(id), bkRow.id); await mp.waitForSelector('#bkCancel', { timeout: 15000 }).catch(() => {});
            await mp.click('#bkCancel'); await mp.waitForSelector('#bkxGo', { timeout: 15000 }).catch(() => {});
            await mp.fill('#bkxReason', 'ทดสอบยกเลิกจากหน้าจอ'); await mp.click('#bkxGo');
            await mp.waitForFunction(() => !document.getElementById('bkxGo'), null, { timeout: 15000 }).catch(() => {}); await settle();
            const bkC = bks().filter(b => b.id === bkRow.id)[0] || {};
            check(name + ' 360px: 2d — ยกเลิกการจองจากหน้าจอ (คืนเต็มจำนวน): สถานะ ยกเลิก · คืน 500 · ไม่ยึด', [bkC.status, Number(bkC.refundSatang), Number(bkC.forfeitSatang)], ['ยกเลิก', 50000, 0]);
            await mp.evaluate(() => closeModal());
            const unusedUi = await mp.evaluate(() => {
              const sv = [MIW.booking, MIW.rc]; MIW.booking = { rb: { amountSatang: 100000, docNo: 'RB000', label: 'หักค่าจองห้องพัก (RB000)' } };
              MIW.rc = { RI: { rec: null, lines: [{ key: 'rent', label: 'ค่าเช่า', baht: '3000' }, { key: 'booking_deduct', label: 'x', baht: '-400' }] }, RD: null };
              const r = [miwBkUnused(), /ค่าจองที่ยังไม่ได้หัก ฿600.00/.test(miwBkUnusedHtml()), /miwBkAddRem/.test(miwBkUnusedHtml())];
              MIW.booking = sv[0]; MIW.rc = sv[1]; return r;
            });
            check(name + ' 360px: 2d — วิซาร์ดขั้น 5: คำนวณ "ค่าจองที่ยังไม่ได้หัก" = ค่าจอง − บรรทัดหักในใบ (600) · มีปุ่มเพิ่มบรรทัดหักส่วนที่เหลือ', unusedUi, [60000, true, true]);
          }
          /* ---- 2e: แท็บ "ย้ายออก" — ร่าง RO · พิมพ์ · ออกใบ · คืนเงินประกัน ที่จอ 360px ---- */
          {
            const mo = () => cf.app.readRows('MoveInReceipts').filter(r => r.kind === 'RO');
            for (const t0 of cf.app.readRows('Tenancies').filter(r => r.room === MR && r.status === 'ended')) await capi('tenancy.remove', { _session: ses2, id: t0.id, reason: 'เก็บกวาดก่อนเทสต์ 2e' });
            const Emo = (await capi('tenancy.save', { _session: ses2, record: { room: MR, tenant: { name: 'ผู้ย้ายออกหน้าจอ ' + name, phone: '0866660516' }, moveInDate: dIso(-40), contractStart: dIso(-40), contractMonths: 12, depositSatang: 300000 } })).data.tenancy;
            await mp.evaluate(r => openRoom(r, 'moveout'), MR); await mp.waitForSelector('#tnmoHost .tn-h', { timeout: 20000 }).catch(() => {});
            check(name + ' 360px: 2e — แท็บ "ย้ายออก" ในหน้าต่างห้อง (ผู้ดูแล): มีแท็บ · หัวขั้นตอน 4 ขั้น · ปุ่มผู้เช่าย้ายออก/ผู้เช่าหนี · ปุ่มเคลียร์บิลและย้ายออก · ไม่ล้นจอ',
              [(await mp.$$eval('#tnrTabs .bs-tab', e => e.map(x => x.innerText.trim()))).includes('ย้ายออก'), await mp.$$eval('#tnmoHost .tn-h', e => e.length), /ขั้นตอนการย้ายออกจะมี 4 ขั้นตอน/.test(await mp.innerText('#tnmoHost')),
                (await mp.$$('#tnmoConfirm')).length, await noOverflow(mp)], [true, 4, true, 1, 0]);
            await mp.evaluate(() => { TNMO.lines = [{ key: 'custom', label: 'ค่าซ่อมทดสอบ', baht: '200' }]; return tnmoSave(); });
            await mp.waitForSelector('#tnmoSummary .tn-kv', { timeout: 15000 }).catch(() => {}); await settle();
            const ro1 = mo().filter(r => r.tenancyId === Emo.id)[0] || {}, rm1 = JSON.parse(ro1.meta || '{}');
            check(name + ' 360px: 2e — บันทึกร่างจากหน้าจอ: ร่าง RO ยอด 200 · คืนผู้เช่า 2,800 · สรุปแสดงยอดคืน · ไม่ล้นจอ',
              [ro1.status, Number(ro1.amountSatang), rm1.refundSatang, /2,800\.00/.test(await mp.innerText('#tnmoSummary')), await noOverflow(mp)], ['รอชำระ', 20000, 280000, true, 0]);
            await mp.evaluate(() => tnmoPrint()); await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {}); await settle();
            check(name + ' 360px: 2e — พิมพ์ใบย้ายออก (ร่าง): ชื่อ "ใบแจ้งยอดย้ายออก" · มีเงินประกันคืนผู้เช่า', [/ใบแจ้งยอดย้ายออก/.test(await mp.innerText('#idocRoot')), /เงินประกันคืนผู้เช่า/.test(await mp.innerText('#idocRoot'))], [true, true]);
            await mp.click('#idocClose').catch(() => {}); await mp.evaluate(() => closeModal());
            await mp.evaluate(r => openRoom(r, 'moveout'), MR); await mp.waitForSelector('#tnmoConfirm', { timeout: 20000 }).catch(() => {});
            await mp.click('#tnmoConfirm'); await mp.waitForSelector('#tnfSave', { timeout: 15000 }).catch(() => {});
            await mp.click('#tnfSave'); await mp.waitForFunction(() => !document.getElementById('tnfSave'), null, { timeout: 20000 }).catch(() => {}); await settle();
            const ro2 = mo().filter(r => r.tenancyId === Emo.id)[0] || {};
            check(name + ' 360px: 2e — เคลียร์บิลและย้ายออก: ออกเลข RO · ออกแล้ว · การเข้าพักจบ', [ro2.status, /^RO\d+/.test(String(ro2.docNo)), cf.app.readRows('Tenancies').filter(r => r.id === Emo.id)[0].status], ['ออกแล้ว', true, 'ended']);
            await mp.waitForSelector('#tnmoHost .tn-kv', { timeout: 15000 }).catch(() => {});
            check(name + ' 360px: 2e — หลังออกใบ: แท็บยังอยู่ แสดงสรุป · ปุ่มบันทึกคืนเงินประกัน · ไม่มีปุ่มเคลียร์ซ้ำ · ไม่ล้นจอ', [(await mp.$$('#tnmoConfirm')).length, /บันทึกการคืนเงินประกัน/.test(await mp.innerText('#tnmoSummary')), await noOverflow(mp)], [0, true, 0]);
            await mp.evaluate(() => tnmoPrint()); await mp.waitForSelector('#idocRoot .idoc-sheet', { timeout: 20000 }).catch(() => {}); await settle();
            const idt = await mp.innerText('#idocRoot');
            check(name + ' 360px: 2e — ใบย้ายออกที่ออกแล้ว: ชื่อ "ใบเสร็จรับเงิน (ย้ายออก)" · สรุปเงินประกัน · ชื่อไฟล์ใบย้ายออก', [/ใบเสร็จรับเงิน \(ย้ายออก\)/.test(idt), /เงินประกันคืนผู้เช่า/.test(idt), await mp.evaluate(() => idocFileName({ kind: 'RO', roomNo: '512' }))], [true, true, 'ใบย้ายออก-512.png']);
            await mp.click('#idocClose').catch(() => {}); await mp.evaluate(() => closeModal());
            await mp.evaluate(r => openRoom(r, 'moveout'), MR); await mp.waitForSelector('#tnmoSummary', { timeout: 20000 }).catch(() => {});
            await mp.evaluate(() => tnmoRefundAsk()); await mp.waitForSelector('#tnfSave', { timeout: 15000 }).catch(() => {});
            await mp.click('#tnfSave'); await mp.waitForFunction(() => !document.getElementById('tnfSave'), null, { timeout: 20000 }).catch(() => {}); await settle();
            const rm3 = JSON.parse((mo().filter(r => r.tenancyId === Emo.id)[0] || {}).meta || '{}');
            check(name + ' 360px: 2e — บันทึกการคืนเงินประกันจากหน้าจอ: มี meta.refund ช่องทางเงินสด', [!!rm3.refund, rm3.refund && rm3.refund.channel], [true, 'เงินสด']);
            await mp.evaluate(() => closeModal());
            // จบการเข้าพักโดยไม่มี RO (ถึงวันย้ายออก/จบด้วยมือ): ยังเห็นแท็บ + ป้ายเตือน + ออกใบได้
            await capi('tenancy.remove', { _session: ses2, id: Emo.id, reason: 'เก็บกวาดก่อนเทสต์ 2e ต่อ' });
            const Epd = (await capi('tenancy.save', { _session: ses2, record: { room: MR, tenant: { name: 'ผู้จบไม่มีใบ ' + name, phone: '0866660517' }, moveInDate: dIso(-30), contractStart: dIso(-30), contractMonths: 12, depositSatang: 100000 } })).data.tenancy;
            await capi('tenancy.end', { _session: ses2, id: Epd.id, moveOutDate: dIso(-1), reason: 'ทดสอบ' });
            await mp.evaluate(r => openRoom(r, 'moveout'), MR); await mp.waitForSelector('#tnmoPending', { timeout: 20000 }).catch(() => {});
            check(name + ' 360px: 2e — จบการเข้าพักแล้วไม่มี RO: แท็บยังขึ้น · ป้ายยังไม่สรุปเงินประกัน · ช่องวันที่ล็อก · ปุ่มออกใบใช้ได้ · ไม่ล้นจอ',
              [(await mp.$$eval('#tnrTabs .bs-tab', e => e.map(x => x.innerText.trim()))).includes('ย้ายออก'), (await mp.$$('#tnmoPending')).length, await mp.$eval('#tnmoDate', e => e.disabled), await mp.$eval('#tnmoConfirm', e => e.disabled), await noOverflow(mp)], [true, 1, true, false, 0]);
            await mp.evaluate(() => closeModal());
          }
          /* ---- 2f: แท็บ "ย้ายห้อง" — เลือกห้อง · กรอกมิเตอร์ · ยืนยัน · ประวัติ · ยกเลิก ที่จอ 360px/1920px ---- */
          {
            const trs = () => cf.app.readRows('RoomTransfers');
            for (const t0 of cf.app.readRows('Tenancies').filter(r => r.room === MR && r.status !== 'active')) await capi('tenancy.remove', { _session: ses2, id: t0.id, reason: 'เก็บกวาดก่อนเทสต์ 2f' }).catch(() => {});
            const Xtn = (await capi('tenancy.save', { _session: ses2, record: { room: MR, tenant: { name: 'ผู้ย้ายห้องหน้าจอ ' + name, phone: '0866660518' }, moveInDate: dIso(-20), contractStart: dIso(-20), contractMonths: 12, depositSatang: 300000 } })).data.tenancy;
            {   // ป้ายผังห้อง + ปฏิทิน ของการย้ายห้องที่กำหนดไว้
              const dst = (await capi('transfer.get', { _session: ses2, tenancyId: Xtn.id })).data.rooms.filter(r => r.selectable)[0].room;
              const sv = await capi('transfer.save', { _session: ses2, tenancyId: Xtn.id, toRoom: dst, moveDate: dIso(3) });
              await mp.evaluate(() => go('rooms')); await mp.waitForSelector('.xf-tag', { timeout: 20000 }).catch(() => {}); await settle();
              const tags = await mp.$$eval('.xf-tag', e => e.map(x => x.innerText.trim()));
              const dd = dIso(3).slice(8, 10) + '/' + dIso(3).slice(5, 7);
              check(name + ' 360px: 2f — ผังห้อง: ป้าย "ย้ายห้อง dd/mm" ที่ห้องเดิม · "กันไว้ย้ายห้อง dd/mm" ที่ห้องปลายทาง · ไม่ล้นจอ', [tags.includes('ย้ายห้อง ' + dd), tags.includes('กันไว้ย้ายห้อง ' + dd), await noOverflow(mp)], [true, true, 0]);
              await mp.evaluate(() => { BK.month = ''; go('booking'); }); await mp.waitForSelector('#bkCal', { timeout: 30000 }).catch(() => {}); await settle();
              const titles = await mp.$$eval('#bkCal td', e => e.map(x => x.title));
              check(name + ' 360px: 2f — ปฏิทิน: ช่อง "กันไว้ย้ายห้อง (จากห้อง ' + MR + ')" · ช่อง "ย้ายห้องออก" · คำอธิบายสี · ไม่ล้นจอ',
                [titles.some(t => t.includes('กันไว้ย้ายห้อง (จากห้อง ' + MR + ')')), titles.some(t => t.includes('ย้ายห้องออก (ไปห้อง ' + dst + ')')), (await mp.$$('.bk-legend .bk-x')).length, await noOverflow(mp)], [true, true, 1, 0]);
              await capi('transfer.cancel', { _session: ses2, id: sv.data.transfer.id });
            }
            await mp.evaluate(r => openRoom(r, 'transfer'), MR); await mp.waitForSelector('#tnxHost .tn-h', { timeout: 20000 }).catch(() => {});
            check(name + ' 360px: 2f — แท็บ "ย้ายห้อง" (ผู้ดูแล): มีแท็บ · หัวขั้นตอน · ปุ่มเลือกห้องใหม่ · ไม่ล้นจอ',
              [(await mp.$$eval('#tnrTabs .bs-tab', e => e.map(x => x.innerText.trim()))).includes('ย้ายห้อง'), /ขั้นตอนการย้ายห้อง 4 ขั้นตอน/.test(await mp.innerText('#tnxHost')), (await mp.$$('#tnxRooms .tnx-room')).length > 0, await noOverflow(mp)], [true, true, true, 0]);
            const dest = await mp.$eval('#tnxRooms .tnx-room:not([disabled])', e => e.getAttribute('data-room')).catch(() => '');
            await mp.evaluate(r => tnxPickRoom(r), dest); await mp.waitForSelector('#tnxConfirm', { timeout: 20000 }).catch(() => {}); await settle();
            check(name + ' 360px: 2f — เลือกห้องใหม่แล้วเห็นขั้น 2-4: ตารางค่าใช้จ่าย · ช่องมิเตอร์ห้องใหม่ · สรุป · ปุ่มยืนยัน · ไม่ล้นจอ',
              [!!dest, (await mp.$$('#tnxLines, #tnxSummary, #tnxConfirm, #tnxAssetsOut')).length, await noOverflow(mp)], [true, 4, 0]);
            await mp.setViewportSize({ width: 1920, height: 1000 }); await settle();
            check(name + ' 1920px: 2f — แท็บย้ายห้องไม่ล้นจอ', [await noOverflow(mp)], [0]);
            await mp.setViewportSize(wvp || vp2); await settle();
            await mp.click('#tnxConfirm'); await settle();
            check(name + ' 360px: 2f — กดยืนยันโดยไม่กรอกค่าไฟ/ไม่ติ๊ก "ไม่คิดค่าไฟ": ไม่ย้าย (ยังไม่มีแถวย้ายห้อง)', [trs().filter(r => r.fromTenancyId === Xtn.id && r.status === 'เสร็จ').length], [0]);
            await mp.check('#tnx-noElec').catch(() => {});
            if (await mp.$('#tnx-noWater')) await mp.check('#tnx-noWater');
            await mp.fill('#tnxDepNew', '').catch(() => {});
            await mp.click('#tnxConfirm'); await mp.waitForSelector('#cfmBtn', { timeout: 15000 }).catch(() => {});
            await mp.click('#cfmBtn'); await mp.waitForFunction(() => !document.getElementById('cfmBtn'), null, { timeout: 20000 }).catch(() => {});
            await mp.waitForTimeout(1500); await settle();
            const done = trs().filter(r => r.fromTenancyId === Xtn.id && r.status === 'เสร็จ')[0] || {};
            check(name + ' 360px: 2f — ยืนยันย้ายห้องจากหน้าจอ: แถวย้ายห้องเสร็จ · ห้องเดิมว่าง · ห้องใหม่มีผู้เช่า', [done.status, done.toRoom, cf.app.readRows('Tenancies').filter(r => r.room === MR && r.status === 'active').length, cf.app.readRows('Tenancies').filter(r => r.room === dest && r.status === 'active').length], ['เสร็จ', dest, 0, 1]);
            await mp.evaluate(r => openRoom(r, 'transfer'), dest); await mp.waitForSelector('#tnxHost .tn-h', { timeout: 20000 }).catch(() => {}); await settle();
            check(name + ' 360px: 2f — หลังย้าย: ห้องใหม่แสดงประวัติการย้ายห้อง · ปุ่มยกเลิกการย้ายห้อง · ไม่ล้นจอ',
              [/ประวัติการย้ายห้อง/.test(await mp.innerText('#tnxHost')), (await mp.$$('#tnxHost button.dgr')).length, await noOverflow(mp)], [true, 1, 0]);
            await mp.evaluate(r => openRoom(r, 'tenant'), dest); await mp.waitForSelector('#tnrRoomHist', { timeout: 15000 }).catch(() => {}); await settle();
            check(name + ' 360px: 2f — แท็บผู้เช่า: การ์ดประวัติห้อง (ย้ายห้อง) แสดงห้องเดิม → ห้องปัจจุบัน', [await mp.$$eval('#tnrRoomHist li', e => e.length)], [2]);
            await mp.evaluate(() => closeModal());
            await capi('transfer.cancel', { _session: ses2, id: done.id, reason: 'เก็บกวาดเทสต์ 2f' });
            for (const t1 of cf.app.readRows('Tenancies').filter(r => r.room === MR || r.room === dest)) await capi('tenancy.remove', { _session: ses2, id: t1.id, reason: 'เก็บกวาดหลังเทสต์ 2f' }).catch(() => {});
          }
          await mp.setViewportSize(wvp || vp2);
        }

        // เฟส 3a: แท็บ LINE OA ในตั้งค่าหอพัก (ผู้ดูแล)
        await mp.evaluate(() => go('billSettings')); await mp.waitForFunction(() => S.page === 'billSettings' && typeof BS !== 'undefined' && BS.data && document.querySelector('#view .bs-tab[data-bs-tab="line"]'), null, { timeout: 45000 }).catch(() => {});
        await mp.evaluate(() => bsTab('line')); await mp.waitForSelector('#bsLnBody .bs-kv', { timeout: 15000 }).catch(() => {});
        const lnTxt = await mp.innerText('#bsLnBody').catch(() => '');
        check(name + ': 3a — แท็บ LINE OA: ยังไม่ได้เชื่อม · มีปุ่มตั้ง secret/token · แม่แบบข้อความ 13 ชุด · ไม่มีคำว่า Horga', [/ยังไม่ได้เชื่อม/.test(lnTxt), (await mp.$$('#bsLnKeys')).length, (await mp.$$('#bsLnBody .bs-ln-tpl')).length, /horga/i.test(lnTxt)], [true, 1, 13, false]);
        check(name + ': 3a — แท็บ LINE OA ไม่ล้นจอด้านข้าง', await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true);
        await mp.click('#bsLnKeys'); await mp.waitForSelector('#bsLnToken', { timeout: 5000 }).catch(() => {});
        check(name + ': 3a — ช่อง secret/token เป็นแบบรหัสผ่าน (ไม่โชว์ตัวอักษร)', [await mp.getAttribute('#bsLnSecret', 'type'), await mp.getAttribute('#bsLnToken', 'type')], ['password', 'password']);
        await mp.evaluate(() => closeModal());
        await mp.click('[data-bs-edit="bill_line_tpl_bill"]'); await mp.waitForSelector('#f_bill_line_tpl_bill', { timeout: 5000 }).catch(() => {});
        check(name + ': 3a — แก้ข้อความแม่แบบ: มีช่องข้อความ + ปุ่มข้อความมาตรฐาน', [(await mp.inputValue('#f_bill_line_tpl_bill')).indexOf('{ห้อง}') >= 0, (await mp.$$('#bsLnTplDef')).length], [true, 1]);
        await mp.evaluate(() => closeModal());
        await mp.evaluate(() => bsTab('info'));
        // เฟส 3b: ผูก LINE กับผู้เช่า — การ์ด LINE ในหน้าต่างห้อง · ใบผูก LINE (พิมพ์) · จุด LINE บนผังห้อง
        {
          const nodeCrypto = require('crypto');
          const act3 = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room)));
          const R3 = G('ROOMS').filter(x => !act3.has(String(x))).pop();
          await capi('line.settings.save', { _session: ses2, secret: line.secret, token: line.token });
          const t3 = (await capi('tenancy.save', { _session: ses2, record: { room: R3, tenant: { name: 'ผู้เช่าผูก LINE ' + name, phone: '0877770001' }, moveInDate: dIso(-5), contractStart: dIso(-5), contractMonths: 12 } })).data.tenancy;
          const c3 = (await capi('line.code.create', { _session: ses2, tenancyId: t3.id })).data.code;
          const U3b = 'U' + 'd3'.repeat(16), raw3 = JSON.stringify({ destination: 'U', events: [{ type: 'message', mode: 'active', timestamp: Date.now(), source: { type: 'user', userId: U3b }, webhookEventId: 'ui3b-' + name, replyToken: 'rt-ui3b', message: { id: 'm1', type: 'text', text: c3 } }] });
          await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': nodeCrypto.createHmac('sha256', line.secret).update(raw3).digest('base64') }, body: raw3 })); await settle();
          await mp.evaluate(r => openRoom(r, 'tenant'), R3); await mp.waitForSelector('#lnList .ln-row', { timeout: 20000 }).catch(() => {}); await settle();
          check(name + ': 3b — หน้าต่างห้อง: การ์ด LINE มีป้าย "LINE ✓ 1" · รายชื่อ 1 บัญชี + ปุ่มยกเลิกผูก · ปุ่มสร้างรหัส/พิมพ์ใบผูก · ไม่ล้นจอ',
            [(await mp.innerText('#lnBadge')).trim(), (await mp.$$('#lnList .lnUnlink')).length, (await mp.$$('#lnNewBtn, #lnPrintBtn')).length, await noOverflow(mp)], ['LINE ✓ 1', 1, 2, 0]);
          check(name + ': 3b — การ์ด LINE (ผู้ดูแล) ไม่โชว์ userId', (await mp.innerText('#lnCard')).indexOf(U3b) < 0, true);
          await mp.click('#lnNewBtn'); await mp.waitForSelector('#lnCode', { timeout: 15000 }).catch(() => {}); await settle();
          const shown = (await mp.innerText('#lnCode').catch(() => '')).trim();
          check(name + ': 3b — กดสร้างรหัสผูก: แสดงรหัส 8 หลักครั้งเดียว + ปุ่มยกเลิกรหัส', [/^\d{8}$/.test(shown), (await mp.$$('#lnRevokeBtn')).length], [true, 1]);
          await mp.click('#lnPrintBtn'); await mp.waitForSelector('#lnSheet', { timeout: 15000 }).catch(() => {}); await settle();
          const sheet = await mp.evaluate(() => { const s = document.getElementById('lnSheet'); if (!s) return null; const b = s.getBoundingClientRect(); return { right: b.right, left: b.left, w: innerWidth, qr: !!s.querySelector('svg.ln-qr path'), code: document.getElementById('lnSheetCode').innerText.trim(), steps: s.querySelectorAll('ol.ln-steps li').length, txt: s.innerText }; });
          check(name + ': 3b — ใบผูก LINE: มี QR · รหัสตรงกับที่สร้าง · 3 ขั้นตอน · ไม่ล้นจอ · ไม่มีชื่อระบบอื่น', [!!sheet, sheet && sheet.qr, sheet && sheet.code === shown, sheet && sheet.steps, sheet && sheet.right <= sheet.w + 1 && sheet.left >= -1, sheet && /Horga/i.test(sheet.txt), await noOverflow(mp)], [true, true, true, 3, true, false, 0]);
          await mp.evaluate(() => lnPrintClose());
          check(name + ': 3b — ปิดใบผูกแล้วกลับสู่หน้าเดิม', [await mp.$('#lnRoot') === null, await mp.evaluate(() => document.body.classList.contains('ln-open'))], [true, false]);
          await mp.evaluate(() => closeModal());
          await mp.evaluate(() => go('rooms')); await mp.waitForSelector('.ln-dot', { timeout: 20000 }).catch(() => {}); await settle();
          check(name + ': 3b — ผังห้อง: มีจุด LINE ที่ห้องที่ผูกแล้ว · ไม่ล้นจอ', [(await mp.$$('.ln-dot')).length >= 1, await noOverflow(mp)], [true, 0]);
          await mp.evaluate(r => openRoom(r, 'tenant'), R3); await mp.waitForSelector('#lnList .lnUnlink', { timeout: 20000 }).catch(() => {});
          await mp.click('#lnList .lnUnlink'); await mp.waitForSelector('#cfmBtn', { timeout: 10000 }).catch(() => {}); await mp.click('#cfmBtn'); await settle(); await mp.waitForTimeout(800);
          check(name + ': 3b — กดยกเลิกผูกจากหน้าจอ: ลิงก์เป็น unlinked · ป้ายเปลี่ยนเป็น "ยังไม่ผูก"', [cfRows('LineLinks').filter(l => l.tenancyId === t3.id).map(l => l.status)], [['unlinked']]);
          await mp.evaluate(r => openRoom(r, 'tenant'), R3); await mp.waitForSelector('#lnBadge', { timeout: 20000 }).catch(() => {}); await settle();
          check(name + ': 3b — เปิดหน้าต่างห้องใหม่หลังเลิกผูก: ป้ายเป็น "ยังไม่ผูก"', (await mp.innerText('#lnBadge').catch(() => '')).trim(), 'ยังไม่ผูก');
          await mp.evaluate(() => closeModal());
          await capi('tenancy.remove', { _session: ses2, id: t3.id, reason: 'เก็บกวาดหลังเทสต์ 3b' });
          await capi('line.settings.clear', { _session: ses2 });
          line.calls.length = 0;                       // เริ่มส่วน LINE 3a ด้วยบันทึกการเรียก LINE ที่ว่าง
        }
        // ตั้งค่าหอพัก: จำนวนวันแจ้งเตือนใกล้หมดสัญญา
        await mp.evaluate(() => go('billSettings')); await mp.waitForFunction(() => S.page === 'billSettings' && typeof BS !== 'undefined' && BS.data && document.querySelector('#view .bs-tab[data-bs-tab="info"]'), null, { timeout: 45000 }).catch(() => {}); await mp.evaluate(() => bsTab('info'));
        check(name + ': 2b — ตั้งค่าหอพัก › ข้อมูลหอพัก: ช่องจำนวนวันแจ้งเตือนใกล้หมดสัญญาย้ายไปแท็บ "สัญญาเช่า" แล้ว', [await mp.$$eval('#view [data-bs-edit="tenancy"]', e => e.length), /จำนวนวันการแจ้งเตือนใกล้หมดสัญญา/.test(await mp.innerText('#view'))], [0, false]);
        await mp.evaluate(() => bsTab('contract')); await mp.waitForSelector('[data-bs-edit="tenancy"]', { timeout: 45000 }).catch(() => {});
        check(name + ': 2a — ตั้งค่าหอพัก › สัญญาเช่า: มีช่อง "จำนวนวันการแจ้งเตือนใกล้หมดสัญญา" = 60 วัน', [/จำนวนวันการแจ้งเตือนใกล้หมดสัญญา/.test(await mp.innerText('#view')), /60 วัน/.test(await mp.innerText('#view'))], [true, true]);
        await mp.click('[data-bs-edit="tenancy"]', { timeout: 30000 }); await mp.waitForSelector('#f_tenancy_expiry_warn_days', { timeout: 5000 }).catch(() => {});
        await mp.fill('#f_tenancy_expiry_warn_days', '45'); await mp.click('#bsSave');
        await mp.waitForFunction(() => !document.getElementById('f_tenancy_expiry_warn_days'), null, { timeout: 15000 }).catch(() => {});
        check(name + ': 2a — บันทึกจำนวนวันแจ้งเตือนจากหน้าเว็บ → ค่าตั้งเปลี่ยนเป็น 45', (cf.app.readRows('Settings').filter(r => r.key === 'tenancy_expiry_warn_days')[0] || {}).value, '45');
        await capi('billBuilding.save', { _session: ses2, values: { tenancy_expiry_warn_days: '60' } });

        // ===== 2b: แท็บ "สัญญาเช่า" ในตั้งค่าหอพัก · ตัวแก้ข้อความ · หน้าพิมพ์ · แท็บสัญญาเช่าในหน้าต่างห้อง =====
        {
          await mp.waitForSelector('#ctEd-tpl', { timeout: 45000 }).catch(() => {});
          await mp.waitForFunction(() => CT.ready === true, null, { timeout: 30000 }).catch(() => {});
          const ed = '#ctEd-tpl';
          check(name + ': 2b — แท็บ "สัญญาเช่า" ในตั้งค่าหอพัก: อยู่ในแถบแท็บ · ข้อความเตือน สคบ. 2568 · แม่แบบเริ่มต้นของระบบ (ยังไม่บันทึก)',
            [(await mp.$$eval('#bsTabs .bs-tab', e => e.map(x => x.innerText.trim()))).pop(), /สคบ\. 2568/.test(await mp.innerText('#view')), await mp.$$eval('#ctVirtual', e => e.length), /สัญญาเช่าห้องพัก/.test(await mp.innerText(ed)), cf.app.readRows('ContractTemplates').length],
            ['สัญญาเช่า', true, 1, true, 0]);
          const fcount = await mp.$$eval('#ctFields-tpl .ct-fld', e => e.length);
          check(name + ': 2b — กล่อง "คลิกเพื่อใส่ข้อมูล": ปุ่มช่องมาจากรายการของเซิร์ฟเวอร์ (31 ช่อง) · ช่องแรกตามลำดับ Horga', [fcount, await mp.$eval('#ctFields-tpl .ct-fld', e => e.innerText.trim())], [31, 'ชื่อหอพัก']);
          check(name + ': 2b — แท็บสัญญาเช่า: จอไม่ล้นด้านข้าง · แถบเครื่องมือห่อบรรทัด', [await noOverflow(mp), await mp.$eval('#ctBar-tpl', e => e.scrollWidth <= e.clientWidth + 1)], [0, true]);
          // พิมพ์ข้อความใหม่ + แทรกช่อง ณ เคอร์เซอร์
          await mp.click(ed); await mp.keyboard.press('Control+A'); await mp.keyboard.type('ข้อตกลงทดสอบ ');
          await mp.click('[data-ct-field="ชื่อผู้พักร่วม"]');
          check(name + ': 2b — กดปุ่มช่อง: แทรก {ชื่อผู้พักร่วม} ที่ตำแหน่งเคอร์เซอร์ (ต่อท้ายข้อความที่พิมพ์)', (await mp.innerText(ed)).replace(/\s+/g, ' ').trim(), 'ข้อตกลงทดสอบ {ชื่อผู้พักร่วม}');
          // ตัวหนา (เลือกทั้งหมด) — ข้อความที่พิมพ์ทับอยู่ใน <h2> (หนาอยู่แล้ว) จึงตั้งเป็นย่อหน้าธรรมดาก่อน ไม่งั้นปุ่มจะสลับปิดตัวหนา
          await mp.evaluate(() => { const el = document.getElementById('ctEd-tpl'); el.innerHTML = '<p>' + el.textContent + '</p>'; });
          await mp.evaluate(() => { const el = document.getElementById('ctEd-tpl'), r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ctSaveRange('tpl'); });
          await mp.click('[data-ct-cmd="bold"]');
          check(name + ': 2b — ปุ่มตัวหนา: ข้อความที่เลือกกลายเป็นตัวหนา', /<b[ >]|font-weight:\s*(bold|700)/.test(await mp.$eval(ed, e => e.innerHTML)), true);
          // ตาราง: แทรก 2×2 · เพิ่ม/ลบแถว (เคอร์เซอร์ในช่อง)
          await mp.evaluate(() => { const el = document.getElementById('ctEd-tpl'), r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ctSaveRange('tpl'); });
          await mp.click('#ctTbl-tpl');
          const rows = () => mp.$$eval('#ctEd-tpl table.ct-tbl tr', e => e.length);
          check(name + ': 2b — แทรกตาราง 2×2', await rows(), 2);
          const toCell = () => mp.evaluate(() => { const td = document.querySelector('#ctEd-tpl table td'), r = document.createRange(); r.selectNodeContents(td); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ctSaveRange('tpl'); });
          await toCell(); await mp.click('#ctRowAdd-tpl'); const r3 = await rows();
          await toCell(); await mp.click('#ctRowDel-tpl'); const r2 = await rows();
          check(name + ': 2b — ปุ่ม + แถว / − แถว: 3 แถว แล้วกลับเป็น 2 แถว', [r3, r2], [3, 2]);
          // วาง (paste): ไม่เหลือสคริปต์/ลิงก์/รูป/ตัวจัดวางแปลก ๆ ที่ฝั่งหน้าเว็บ
          await mp.evaluate(() => {
            const el = document.getElementById('ctEd-tpl'); el.focus();
            const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ctSaveRange('tpl');
            const dt = new DataTransfer();
            dt.setData('text/html', '<p onclick="window.__xss=1" style="text-align:center;position:fixed">วางข้อความ<script>window.__xss=2<\/script><img src=x onerror="window.__xss=3"><a href="javascript:window.__xss=4">ลิงก์</a><b style="font-weight:bold;color:red">หนา</b></p>');
            dt.setData('text/plain', 'วางข้อความ');
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          });
          const ph = await mp.$eval(ed, e => e.innerHTML);
          check(name + ': 2b — วางจากที่อื่น: ตัด script/img/ลิงก์/onclick/position ออก เก็บข้อความและการจัดวางพื้นฐาน · ไม่มีโค้ดรัน', [/onclick|<script|<img|href|position|color/.test(ph), /วางข้อความ/.test(ph), /หนา/.test(ph), /text-align:\s*center/.test(ph), await mp.evaluate(() => typeof window.__xss)], [false, true, true, true, 'undefined']);
          await mp.evaluate(() => { const el = document.getElementById('ctEd-tpl'); const ps = el.querySelectorAll('p'); const last = ps[ps.length - 1]; if (last && /วางข้อความ/.test(last.textContent)) last.parentNode.removeChild(last); });
          // วางตาราง: ตารางที่วางได้ class ct-tbl (มีเส้นขอบเหมือนตารางที่แทรกเอง)
          await mp.evaluate(() => {
            const el = document.getElementById('ctEd-tpl'); el.focus();
            const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); ctSaveRange('tpl');
            const dt = new DataTransfer(); dt.setData('text/html', '<table><tr><td>PASTEDCELL</td></tr></table>'); dt.setData('text/plain', 'PASTEDCELL');
            el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
          });
          check(name + ': 2b — วางตาราง: ตารางที่วางได้ class ct-tbl', await mp.evaluate(() => { const td = [].filter.call(document.querySelectorAll('#ctEd-tpl td'), x => /PASTEDCELL/.test(x.textContent))[0]; const tb = td && td.closest('table'); const c = tb ? tb.className : 'none'; if (tb) tb.parentNode.removeChild(tb); return c; }), 'ct-tbl');
          // บันทึกแม่แบบแรก (สร้างจากแม่แบบเริ่มต้น → เป็นค่าเริ่มต้น)
          await mp.fill('#ctName', 'แม่แบบทดสอบ UI'); await mp.click('#ctSave');
          await mp.waitForFunction(() => { const o = document.querySelector('#ctSel option:checked'); return o && /แม่แบบทดสอบ UI/.test(o.textContent) && !document.getElementById('ctVirtual'); }, null, { timeout: 20000 }).catch(() => {});
          const tr1 = cf.app.readRows('ContractTemplates');
          check(name + ': 2b — บันทึกสัญญา: เก็บแม่แบบแรกเป็นค่าเริ่มต้น · มีช่อง/ตาราง · เซิร์ฟเวอร์กรองแล้ว (ไม่มีสคริปต์)', [tr1.length, tr1[0] && tr1[0].name, tr1[0] && tr1[0].isDefault, /\{ชื่อผู้พักร่วม\}/.test((tr1[0] || {}).html || ''), /ct-tbl/.test((tr1[0] || {}).html || ''), /<script|onclick|<img|href/i.test((tr1[0] || {}).html || '')],
            [1, 'แม่แบบทดสอบ UI', true, true, true, false]);
          // โหลดกลับ: เปลี่ยนแท็บแล้วกลับมา ข้อความยังอยู่
          await mp.evaluate(() => bsTab('info')); await mp.evaluate(() => bsTab('contract')); await mp.waitForFunction(() => CT.ready === true && document.querySelector('#ctSel option:checked'), null, { timeout: 20000 }).catch(() => {});
          await mp.waitForFunction(() => /ข้อตกลงทดสอบ/.test((document.getElementById('ctEd-tpl') || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {});
          check(name + ': 2b — โหลดกลับ: ข้อความ/ช่อง/ตารางที่บันทึกไว้อยู่ครบ', [/ข้อตกลงทดสอบ/.test(await mp.innerText(ed)), /\{ชื่อผู้พักร่วม\}/.test(await mp.innerText(ed)), await rows()], [true, true, 2]);
          // ตัวอย่าง: ข้อมูลสมมติ · หัวหน้าต่างไม่มีข้อมูลส่วนตัว
          await mp.click('#ctPreview'); await mp.waitForSelector('#ctSheet', { timeout: 15000 }).catch(() => {});
          const pvt = await mp.innerText('#ctSheet'), titleOpen = await mp.title();
          check(name + ': 2b — ดูตัวอย่าง: เติมด้วยข้อมูลตัวอย่างปลอม · ขึ้นข้อความว่าเป็นข้อมูลสมมติ · หัวหน้าต่างเป็น "สัญญาเช่า"', [/นางสาวตัวอย่าง ร่วมพัก/.test(pvt), pvt.indexOf('{ชื่อผู้พักร่วม}') < 0, await mp.$$eval('#ctPrevNote', e => e.length), titleOpen], [true, true, 1, 'สัญญาเช่า']);
          if (isPhone) check(name + ': 2b — หน้าตัวอย่างบนจอแคบ: แผ่น A4 ย่อพอดีจอ ไม่ล้น', await mp.$eval('#ctSheet', e => e.getBoundingClientRect().right <= innerWidth + 1 && document.getElementById('ctRoot').scrollWidth <= innerWidth + 1), true);
          await mp.click('#ctClose');
          check(name + ': 2b — ปิดหน้าตัวอย่าง: หน้าต่างกลับเป็นชื่อเดิม', [await mp.$$eval('#ctRoot', e => e.length), (await mp.title()) === titleOpen], [0, false]);
          // ประวัติรุ่นก่อน: บันทึกอีกครั้ง → มี 1 รุ่น · ดู · กู้คืน
          await mp.click(ed); await mp.keyboard.press('Control+End'); await mp.keyboard.type(' ท้ายเอกสารรุ่นสอง');
          await mp.click('#ctSave'); await mp.waitForSelector('#ctHist', { timeout: 20000 }).catch(() => {});
          check(name + ': 2b — บันทึกรอบสอง: มีปุ่ม "ประวัติรุ่นก่อน (1)"', (await mp.innerText('#ctHist').catch(() => '')).replace(/\s+/g, ' '), '🕘 ประวัติรุ่นก่อน (1)');
          await mp.click('#ctHist'); await mp.waitForSelector('[data-ct-hview="0"]', { timeout: 10000 }).catch(() => {});
          await mp.click('[data-ct-hview="0"]'); await mp.waitForSelector('#ctHView:not([hidden])', { timeout: 10000 }).catch(() => {});
          const hv = await mp.innerText('#ctHView').catch(() => '');
          check(name + ': 2b — ประวัติ › ดู: เห็นข้อความรุ่นก่อน (ไม่มีท้ายเอกสารรุ่นสอง)', [/ข้อตกลงทดสอบ/.test(hv), /ท้ายเอกสารรุ่นสอง/.test(hv)], [true, false]);
          await mp.click('[data-ct-hrest="0"]');
          await mp.waitForFunction(() => !document.getElementById('ctHView') && document.getElementById('ctStatus') && /ยังไม่ได้บันทึก/.test(document.getElementById('ctStatus').textContent), null, { timeout: 10000 }).catch(() => {});
          check(name + ': 2b — ประวัติ › กู้คืน: ข้อความรุ่นก่อนกลับมาในตัวแก้ (ยังไม่บันทึก)', [/ท้ายเอกสารรุ่นสอง/.test(await mp.innerText(ed)), /ยังไม่ได้บันทึก/.test(await mp.innerText('#ctStatus'))], [false, true]);
          // เพิ่ม Template · ตั้งค่าเริ่มต้น · ลบ
          await mp.click('#ctAdd'); await mp.waitForSelector('#ctSel option[value="__new"]', { timeout: 10000 }).catch(() => {});
          const nm = await mp.inputValue('#ctName');
          await mp.click('#ctSave');
          await mp.waitForFunction(() => !document.querySelector('#ctSel option[value="__new"]'), null, { timeout: 20000 }).catch(() => {});
          const tr2 = cf.app.readRows('ContractTemplates');
          check(name + ': 2b — เพิ่ม Template: สร้างชุดที่สอง (ไม่แย่งค่าเริ่มต้น) ชื่อเริ่มต้น "Template ที่ 2"', [tr2.length, nm, tr2.filter(r => r.isDefault === true).length], [2, 'Template ที่ 2', 1]);
          await mp.click('#ctDefault'); await mp.waitForFunction(() => !document.getElementById('ctDefault'), null, { timeout: 15000 }).catch(() => {});
          const tr3 = cf.app.readRows('ContractTemplates'), newId = tr3.filter(r => r.name === 'Template ที่ 2')[0].id, oldId = tr3.filter(r => r.name === 'แม่แบบทดสอบ UI')[0].id;
          check(name + ': 2b — ตั้งเป็นค่าเริ่ม: ค่าเริ่มต้นย้ายมาที่ชุดใหม่ (ชุดเดียวเสมอ)', [tr3.filter(r => r.isDefault === true).map(r => r.id)], [[newId]]);
          check(name + ': 2b — แถบเลือก Template แสดง "(ค่าเริ่มต้น)" ที่ชุดใหม่', (await mp.$$eval('#ctSel option', e => e.map(x => x.textContent))).filter(t => /ค่าเริ่มต้น/.test(t)), ['Template ที่ 2 (ค่าเริ่มต้น)']);
          // เปลี่ยนแม่แบบตอนมีข้อความที่ยังไม่บันทึก แล้วกด "ยกเลิก": ตัวแก้คงเดิม ช่องเลือกกลับมาเป็นชุดเดิม
          await mp.click(ed); await mp.keyboard.press('Control+End'); await mp.keyboard.type(' DRAFTZ');
          await mp.selectOption('#ctSel', oldId); await mp.waitForSelector('#cfmNo', { timeout: 10000 }).catch(() => {});
          await mp.click('#cfmNo'); await mp.waitForFunction(() => !document.getElementById('cfmNo'), null, { timeout: 5000 }).catch(() => {});
          check(name + ': 2b — เปลี่ยนแม่แบบแล้วกดยกเลิก: ข้อความที่พิมพ์ไม่หาย · ช่องเลือกกลับเป็นชุดเดิม · ยังนับว่าไม่ได้บันทึก', [/DRAFTZ/.test(await mp.innerText(ed)), await mp.$eval('#ctSel', e => e.value), await mp.evaluate(() => CT.dirty)], [true, newId, true]);
          // แม่แบบใหม่ที่ยังไม่บันทึก: สลับแท็บไปมาแล้วต้องกลับมา (ไม่หาย)
          await mp.click('#ctAdd'); await mp.waitForSelector('#ctSel option[value="__new"]', { timeout: 10000 }).catch(() => {});
          await mp.fill('#ctName', 'ร่างที่ยังไม่บันทึก');
          await mp.evaluate(() => bsTab('info')); await mp.evaluate(() => bsTab('contract'));
          await mp.waitForFunction(() => CT.ready === true && document.querySelector('#ctSel option[value="__new"]'), null, { timeout: 20000 }).catch(() => {});
          check(name + ': 2b — แม่แบบใหม่ที่ยังไม่บันทึก: สลับแท็บแล้วกลับมา ชื่อและข้อความยังอยู่', [await mp.$eval('#ctName', e => e.value), /DRAFTZ/.test(await mp.innerText(ed)), await mp.evaluate(() => CT.cur.isNew === true && CT.dirty === true)], ['ร่างที่ยังไม่บันทึก', true, true]);
          await mp.selectOption('#ctSel', newId); await mp.click('#cfmBtn');
          await mp.waitForFunction((id) => document.getElementById('ctSel') && document.getElementById('ctSel').value === id && !document.querySelector('#ctSel option[value="__new"]'), newId, { timeout: 15000 }).catch(() => {});
          check(name + ': 2b — ทิ้งร่างแล้วกลับชุดเดิม: ข้อความ DRAFTZ หาย · ไม่เหลือร่างค้าง', [/DRAFTZ/.test(await mp.innerText(ed)), await mp.evaluate(() => CT.dirty === false && CT.draft === null)], [false, true]);
          // ไม่มีค่าเริ่มต้นในรายการ: ใช้ชุดแรกในรายการ ไม่เรียก get โดยไม่มี id · แท็บยังมีปุ่ม เพิ่ม Template
          const fb = await mp.evaluate(async () => {
            const orig = window.callApi, gets = [];
            window.callApi = function(a, p){
              if (a === 'contractTpl.get') gets.push(p && p.id);
              const r = orig.apply(this, arguments);
              return a === 'contractTpl.list' ? r.then(x => Object.assign({}, x, { defaultId: '' })) : r;
            };
            try { CT.curId = null; CT.draft = null; ctAfter(); await new Promise(res => { const t0 = Date.now(), iv = setInterval(() => { if (CT.ready === true || Date.now() - t0 > 15000) { clearInterval(iv); res(); } }, 50); }); }
            finally { window.callApi = orig; }
            return { gets: gets, first: CT.list[0].id, add: !!document.getElementById('ctAdd'), err: !!document.getElementById('ctErr') };
          });
          check(name + ': 2b — ไม่มีค่าเริ่มต้น: โหลดชุดแรกในรายการ (get มี id เสมอ) · มีปุ่ม + เพิ่ม Template · ไม่ขึ้นข้อผิดพลาด', [fb.gets.length > 0 && fb.gets.every(x => !!x), fb.gets[0] === fb.first, fb.add, fb.err], [true, true, true, false]);
          // ห้อง: เลือกแม่แบบ + พิมพ์ + แก้ข้อความเฉพาะห้อง (ชุดเก่า "แม่แบบทดสอบ UI" ถูกห้อง 515 เลือกใช้)
          await mp.evaluate(() => openRoom('515', 'contract')); await mp.waitForSelector('#ctRoomSel', { timeout: 20000 }).catch(() => {});
          check(name + ': 2b — หน้าต่างห้อง › สัญญาเช่า: มีส่วนเลือกแม่แบบ + ปุ่ม พิมพ์สัญญาเช่า · แก้ไขข้อความสัญญาห้อง 515 (ผู้ดูแล)',
            [await mp.$$eval('#ctRoomSel option', e => e.length), (await mp.innerText('#ctRoomPrint')).trim(), (await mp.innerText('#ctRoomEdit')).replace(/\s+/g, ' ').trim()], [3, '🖨️ พิมพ์สัญญาเช่า', '✏️ แก้ไขข้อความสัญญาห้อง 515']);
          for (const w of [360, 1280]) { await mp.setViewportSize({ width: w, height: 800 }); check(name + ' ' + w + 'px: 2b — แท็บสัญญาเช่าในหน้าต่างห้องไม่ล้นด้านข้าง', await noOverflow(mp), 0); }
          await mp.setViewportSize(vp2);
          await mp.selectOption('#ctRoomSel', oldId);
          await mp.waitForFunction(() => { const s = document.getElementById('ctRoomSel'); return s && !s.closest('[hidden]'); }, null, { timeout: 15000 }).catch(() => {});
          await mp.waitForSelector('#ctRoomPrint', { timeout: 15000 }).catch(() => {});
          const tn515 = () => cf.app.readRows('Tenancies').filter(r => r.room === '515' && r.status === 'active')[0] || {};
          check(name + ': 2b — เลือกแม่แบบของห้อง: บันทึกที่การเข้าพัก', tn515().templateId, oldId);
          await mp.click('#ctRoomEdit'); await mp.waitForSelector('#ctEd-room', { timeout: 15000 }).catch(() => {});
          check(name + ': 2b — แก้ไขข้อความสัญญาห้อง: ตั้งต้นจากแม่แบบที่เลือก (ยังเป็นช่อง {…})', /ข้อตกลงทดสอบ/.test(await mp.innerText('#ctEd-room')), true);
          await mp.click('#ctEd-room'); await mp.keyboard.press('Control+A');
          await mp.keyboard.type('สัญญาห้อง {หมายเลขห้องพัก} ผู้เช่า {ชื่อผู้เช่า} {ช่องไม่มีจริง}');
          const bu = () => mp.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
          check(name + ': 2b — ข้อความห้องที่ยังไม่บันทึก: มีคำเตือนก่อนปิดแท็บ/รีเฟรช (beforeunload)', await bu(), true);
          await mp.keyboard.press('Escape');
          check(name + ': 2b — แก้ข้อความห้องแล้วกด Esc: ถามก่อน ไม่ปิดเงียบ ๆ (ตัวแก้ยังอยู่)', [await mp.$$eval('#ctRoomAsk', e => e.length), await mp.$$eval('#ctEd-room', e => e.length)], [1, 1]);
          await mp.click('#ctRoomKeep');
          await mp.evaluate(() => document.querySelector('#modalRoot .ov').click());
          check(name + ': 2b — คลิกพื้นหลังตอนยังไม่บันทึก: ถามก่อนเช่นกัน · "แก้ต่อ" ปิดแถบถาม ข้อความยังอยู่', [await mp.$$eval('#ctRoomAsk', e => e.length), await mp.$$eval('#ctEd-room', e => e.length)], [1, 1]);
          await mp.click('#ctRoomKeep');
          check(name + ': 2b — กด "แก้ต่อ": แถบถามหาย ข้อความที่พิมพ์ยังอยู่', [await mp.$$eval('#ctRoomAsk', e => e.length), /ช่องไม่มีจริง/.test(await mp.innerText('#ctEd-room'))], [0, true]);
          await mp.click('#ctRoomSave');
          await mp.waitForSelector('#ctRoomBadge', { timeout: 20000 }).catch(() => {});
          check(name + ': 2b — บันทึกแล้ว: ไม่มีคำเตือนก่อนปิดหน้า', await bu(), false);
          check(name + ': 2b — บันทึกข้อความเฉพาะห้อง: เก็บที่การเข้าพัก · ขึ้นป้าย "ใช้ข้อความเฉพาะห้องนี้" + ปุ่ม กลับไปใช้แม่แบบ', [/\{หมายเลขห้องพัก\}/.test(tn515().contractHtml || ''), (await mp.innerText('#ctRoomBadge').catch(() => '')).trim(), await mp.$$eval('#ctRoomReset', e => e.length)], [true, 'ใช้ข้อความเฉพาะห้องนี้', 1]);
          // พิมพ์สัญญาห้อง: เติมข้อมูลจริง (ผู้ดูแล) · รายการไม่รู้จักช่องขึ้นบนจอ แต่ไม่ถูกพิมพ์
          await mp.click('#ctRoomPrint'); await mp.waitForSelector('#ctSheet', { timeout: 15000 }).catch(() => {});
          const sh = await mp.innerText('#ctSheet'), tt = await mp.title();
          check(name + ': 2b — พิมพ์สัญญาห้อง 515: เติมเลขห้อง/ชื่อผู้เช่า · ช่องที่ไม่รู้จักคงเดิม + เตือนบนจอ', [/สัญญาห้อง 515/.test(sh), sh.indexOf(FULL) >= 0, sh.indexOf('{ช่องไม่มีจริง}') >= 0, /ไม่รู้จักช่อง/.test(await mp.innerText('#ctUnk').catch(() => ''))], [true, true, true, true]);
          check(name + ': 2b — หัวหน้าต่างตอนพิมพ์ไม่มีชื่อ/เลขบัตร/ที่อยู่ของผู้เช่า', [tt, tt.indexOf(FULL) < 0, /\d{10}/.test(tt)], ['สัญญาเช่า', true, false]);
          await mp.emulateMedia({ media: 'print' });
          const pr = await mp.evaluate(() => {
            const g = (sel, p) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).getPropertyValue(p) : 'none-el'; };
            return { notes: g('#ctRoot .ct-notes', 'display'), bar: g('#ctRoot .ct-pbar', 'display'), app: g('.app', 'display'), pad: g('#ctSheet', 'padding-top'), page: g('#ctSheet', 'page'), sign: g('#ctSheet table', 'break-inside') };
          });
          await mp.emulateMedia({ media: null });
          check(name + ': 2b — โหมดพิมพ์: ซ่อนรายการช่องที่ไม่มีข้อมูล/แถบปุ่ม/หน้าเว็บ · แผ่นไม่มีขอบในตัว (ใช้ขอบ 2 ซม. ของหน้ากระดาษ A4 แนวตั้ง) · ตารางไม่ขาดกลางหน้า',
            [pr.notes, pr.bar, pr.app, pr.pad, pr.page], ['none', 'none', 'none', '0px', 'ctpage']);
          check(name + ': 2b — หน้าพิมพ์: ตารางไม่ถูกตัดกลางหน้า (break-inside)', pr.sign === 'avoid' || pr.sign === 'none-el', true);
          const ps = await mp.evaluate(() => {
            let seen = null; window.print = function(){ const s = document.getElementById('ctPageStyle'); seen = s ? s.textContent : null; };
            ctDoPrint(); const during = document.getElementById('ctPageStyle') ? 1 : 0;
            window.dispatchEvent(new Event('afterprint')); const after = document.getElementById('ctPageStyle') ? 1 : 0;
            ctDoPrint(); ctPrintClose(); const closed = document.getElementById('ctPageStyle') ? 1 : 0;
            delete window.print; document.title = document.title;
            return { seen, during, after, closed };
          });
          check(name + ': 2b — สั่งพิมพ์สัญญา: ใส่กฎ @page A4 แนวตั้ง ขอบ 2 ซม. ชั่วคราว (ไม่พึ่ง named page) · ลบออกหลังพิมพ์/ปิดหน้า', [/A4 portrait/.test(ps.seen || ''), /2cm/.test(ps.seen || ''), ps.during, ps.after, ps.closed], [true, true, 1, 0, 0]);
          await mp.click('#ctRoomPrint'); await mp.waitForSelector('#ctSheet', { timeout: 15000 }).catch(() => {});
          await mp.setViewportSize({ width: 360, height: 800 });
          await mp.waitForTimeout(400);   // รอเลย์เอาต์หลังย่อจอ (กันผลแกว่ง)
          check(name + ' 360px: 2b — หน้าพิมพ์สัญญาไม่ล้นด้านข้าง', [await noOverflow(mp), await mp.$eval('#ctSheet', e => e.getBoundingClientRect().right <= innerWidth + 1)], [0, true]);
          await mp.setViewportSize(vp2);
          await mp.keyboard.press('Escape');
          check(name + ': 2b — กด Esc ในหน้าพิมพ์: ปิดเฉพาะหน้าพิมพ์ หน้าต่างห้องข้างล่างยังเปิดอยู่', [await mp.$$eval('#ctRoot', e => e.length), await mp.$$eval('#ctRoomPrint', e => e.length)], [0, 1]);
          // ผู้ที่ไม่ใช่ผู้ดูแล: เห็นแค่ปุ่มพิมพ์ (ไม่มีเลือกแม่แบบ/แก้ข้อความ)
          await mp.evaluate(() => { S.boot.isAdmin = false; ctRoomInit(); });
          await mp.waitForFunction(() => document.getElementById('ctRoomPrint') && !document.getElementById('ctRoomSel'), null, { timeout: 10000 }).catch(() => {});
          check(name + ': 2b — ผู้แก้ไข (ไม่ใช่ผู้ดูแล): ไม่มีเลือกแม่แบบ/แก้ข้อความห้อง/กลับไปใช้แม่แบบ · พิมพ์ได้', [await mp.$$eval('#ctRoomSel, #ctRoomEdit, #ctRoomReset', e => e.length), await mp.$$eval('#ctRoomPrint', e => e.length)], [0, 1]);
          await mp.evaluate(() => { S.boot.isAdmin = true; ctRoomInit(); });
          await mp.waitForSelector('#ctRoomReset', { timeout: 10000 }).catch(() => {});
          // กลับไปใช้แม่แบบ
          await mp.click('#ctRoomReset'); await mp.click('#cfmBtn');
          await mp.waitForFunction(() => !document.getElementById('ctRoomBadge') && document.getElementById('ctRoomPrint'), null, { timeout: 20000 }).catch(() => {});
          check(name + ': 2b — กลับไปใช้แม่แบบ: ล้างข้อความเฉพาะห้อง ป้ายหาย', [tn515().contractHtml || '', await mp.$$eval('#ctRoomBadge', e => e.length)], ['', 0]);
          await mp.evaluate(() => closeModal());
          // ลบแม่แบบ: ชุดที่ห้อง 515 เลือกใช้ → ซ่อนแทน · ชุดที่ไม่มีใครใช้ → ลบจริง
          await capi('contract.setTemplate', { _session: ses2, tenancyId: tn515().id, templateId: '' });
          await mp.evaluate(() => go('billSettings')); await mp.waitForFunction(() => S.page === 'billSettings' && typeof BS !== 'undefined' && BS.data, null, { timeout: 45000 }).catch(() => {});
          await mp.evaluate(() => bsTab('contract')); await mp.waitForFunction(() => CT.ready === true && document.querySelector('#ctSel option:checked'), null, { timeout: 20000 }).catch(() => {});
          await mp.selectOption('#ctSel', oldId); await mp.waitForFunction((id) => document.getElementById('ctSel') && document.getElementById('ctSel').value === id && document.getElementById('ctRemove'), oldId, { timeout: 15000 }).catch(() => {});
          await mp.click('#ctRemove'); await mp.click('#cfmBtn');
          await mp.waitForFunction(() => !/แม่แบบทดสอบ UI/.test((document.getElementById('ctSel') || { innerText: '' }).innerText), null, { timeout: 20000 }).catch(() => {});
          check(name + ': 2b — ลบแม่แบบที่ไม่มีห้องใช้: ลบจริง · เหลือชุดค่าเริ่มต้นชุดเดียว', [cf.app.readRows('ContractTemplates').map(r => r.name)], [['Template ที่ 2']]);
          check(name + ': 2b — แท็บสัญญาเช่าหลังทดสอบ: จอไม่ล้นด้านข้าง', await noOverflow(mp), 0);
          // ซ่อนชุดสุดท้ายที่มองเห็นไม่ได้ (มีชุดซ่อนอยู่อีกชุด): ขึ้นข้อความชัดเจน · แท็บยังมีปุ่ม + เพิ่ม Template
          const hidId = (await capi('contractTpl.save', { _session: ses2, name: 'ชุดซ่อนทดสอบ', html: '<p>h</p>' })).data.template.id;
          await capi('contractTpl.save', { _session: ses2, id: hidId, name: 'ชุดซ่อนทดสอบ', html: '<p>h</p>', archived: true });
          await mp.evaluate(() => bsTab('info')); await mp.evaluate(() => bsTab('contract'));
          await mp.waitForFunction(() => CT.ready === true && document.getElementById('ctRemove'), null, { timeout: 20000 }).catch(() => {});
          await mp.click('#ctRemove'); await mp.click('#cfmBtn');
          await mp.waitForFunction(() => [].some.call(document.querySelectorAll('.toast'), t => /อย่างน้อย 1 ชุด/.test(t.textContent)), null, { timeout: 10000 }).catch(() => {});
          check(name + ': 2b — ลบ/ซ่อนชุดสุดท้ายที่มองเห็น (มีชุดซ่อนอยู่): ถูกปฏิเสธพร้อมข้อความ · ข้อมูลไม่เปลี่ยน · ยังมีปุ่ม + เพิ่ม Template',
            [await mp.evaluate(() => [].some.call(document.querySelectorAll('.toast'), t => /อย่างน้อย 1 ชุด/.test(t.textContent))), cf.app.readRows('ContractTemplates').length, await mp.$$eval('#ctAdd', e => e.length)], [true, 2, 1]);
          for (const r of cf.app.readRows('ContractTemplates').sort((a, b) => (b.archived === true) - (a.archived === true))) await capi('contractTpl.remove', { _session: ses2, id: r.id });
          check(name + ': 2b — ล้างแม่แบบหลังทดสอบ (ให้รอบถัดไปเริ่มจากแม่แบบเริ่มต้นของระบบ)', cf.app.readRows('ContractTemplates').length, 0);
        }


        // จ่ายบิล: ตัวเลือก "ชำระในนาม" แยกตามการเข้าพัก (ชื่อ + ช่วงวันที่) และส่ง payerTenancyId
        await mp.evaluate(() => go('payments')); await mp.waitForSelector('#view .bs-tabs', { timeout: 15000 }).catch(() => {});
        const pyRes = await mp.evaluate(() => {
          var row = { room: '515', tenant: 'ก', tenancyId: 'T2', outstanding: 0, credit: 0, invoices: [], payerOptions: ['ก'], payerChoices: [{ name: 'ก', tenancyId: 'T2' }, { name: 'ก', tenancyId: 'T1' }] };
          PY.rng = { T1: '1 ม.ค. – 30 มิ.ย.', T2: '1 ก.ค. – ปัจจุบัน' };
          PY.data = { out: { rooms: [row] }, list: [], set: {} }; PY.f = pyBlank(); PY.f.room = '515'; PY.f.amount = '100';
          var tmp = document.createElement('div'); tmp.innerHTML = pyPreviewHtml();
          var opts = [].map.call(tmp.querySelectorAll('#pyPayer option'), function(o){ return o.value + '|' + o.textContent; });
          var cur0 = [PY.f.payer, PY.f.payerTid];
          pyPickPayer('T1');
          var picked = [PY.f.payer, PY.f.payerTid];
          var sent = null, orig = window.callApi;
          window.callApi = function(a, p){ sent = { a: a, p: p }; return Promise.reject(new Error('stop')); };
          try { PY.f.payDate = '2026-01-01'; pySubmit(false); } finally { setTimeout(function(){ window.callApi = orig; }, 50); }
          return new Promise(function(res){ setTimeout(function(){ res({ opts: opts, cur0: cur0, picked: picked, sent: sent }); }, 30); });
        });
        check(name + ': 2a — จ่ายบิล: ตัวเลือก "ชำระในนาม" แสดงชื่อ + ช่วงวันที่ แยกตามการเข้าพัก (ผู้เช่าปัจจุบันก่อน)', pyRes.opts, ['T2|ก · 1 ก.ค. – ปัจจุบัน (ผู้เช่าปัจจุบัน)', 'T1|ก · 1 ม.ค. – 30 มิ.ย.']);
        check(name + ': 2a — จ่ายบิล: เลือกการเข้าพักเก่า → ส่ง payer + payerTenancyId · ค่าเริ่มไม่ส่ง', [pyRes.cur0, pyRes.picked, pyRes.sent && pyRes.sent.a, pyRes.sent && pyRes.sent.p.payerTenancyId, pyRes.sent && pyRes.sent.p.payer], [['', ''], ['ก', 'T1'], 'billPay.record', 'T1', 'ก']);

        // ผู้ดูอย่างเดียว: ข้อมูลส่วนบุคคลถูกปิดบัง · ไม่มี CSV/แผงย้ายข้อมูล/ปุ่มแก้
        if (!isPhone) {
          const v2 = await browser.newContext(opt), vp3 = await v2.newPage(), v2errs = [];
          vp3.on('pageerror', e => v2errs.push(String(e)));
          await routeTo(v2, /^https:\/\/rent\.example\.workers\.dev\//, rget);
          await v2.route(/fonts\.(googleapis|gstatic)/, rt => rt.abort());
          await vp3.goto(RENT + '/');
          await login(vp3, 'viewer', 'Viewer#2026pass');
          await vp3.waitForFunction(() => /อัตราเข้าพัก/.test(document.getElementById('view')?.innerText), null, { timeout: 30000 }).catch(() => {});
          await vp3.getByText('ไว้ก่อน').click({ timeout: 5000 }).catch(() => {});
          await vp3.waitForSelector('#tnBanner', { timeout: 15000 }).catch(() => {});
          check('ผู้ดูอย่างเดียว: 2a — ภาพรวมค่าเช่าเห็นป้ายใกล้หมดสัญญา + เมนูผู้เช่า', [await vp3.$$eval('#tnBanner', e => e.length), (await vp3.$$eval('.nav-item', e => e.map(x => x.innerText.trim()))).some(t => /ผู้เช่า/.test(t))], [1, true]);
          await vp3.evaluate(() => go('tenants')); await vp3.waitForSelector('#tnBody tr.tn-row', { timeout: 15000 }).catch(() => {});
          const vrow = (await vp3.$$eval('#tnBody tr', e => e.map(x => x.innerText.replace(/\s+/g, ' ')))).filter(t => t.indexOf('515') === 0)[0] || '';
          check('ผู้ดูอย่างเดียว: 2a — หน้าผู้เช่า: ชื่อถูกย่อ เบอร์เห็น 4 ตัวท้าย · ไม่มี CSV/แผงย้ายข้อมูล', [vrow.indexOf(FULL) >= 0, vrow.indexOf(TEL) >= 0, /•••0515/.test(vrow), await vp3.$$eval('#tnCsv, #tnMig', e => e.length)], [false, false, true, 0]);
          await vp3.evaluate(() => openRoom('515', 'tenant')); await vp3.waitForSelector('#tnrTabs', { timeout: 15000 }).catch(() => {});
          const vtxt = await vp3.innerText('#tnrPane-tenant');
          check('ผู้ดูอย่างเดียว: 2a — แท็บผู้เช่าในหน้าต่างห้อง ไม่มีบัตร/ที่อยู่/ปุ่มแก้ และไม่มีข้อมูลเต็มใน DOM', [/1111111111119|ที่อยู่ปลอม|ผู้เช่าทดสอบ ยูไอ/.test(await vp3.$eval('#tnrPane-tenant', e => e.innerHTML)), await vp3.$$eval('#tnrEditTenant, #tnrAddCo, #tnrNew, #tnrEditC, #tnrRenew, #tnrEnd', e => e.length), /ปิดบัง/.test(vtxt)], [false, 0, true]);
          check('ผู้ดูอย่างเดียว: 2a — ไม่มี JS error', v2errs, []);
          await v2.close();
        }

        // เก็บกวาด: ลบการเข้าพักทดสอบ (ห้องกลับเป็นว่าง) · ผู้เช่า (คน) ที่สร้างไว้ลบออกจากตาราง
        for (const rm of ['515', '512']) for (const t of cf.app.readRows('Tenancies').filter(r => r.room === rm)) {
          if (t.status === 'active') await capi('tenancy.end', { _session: ses2, id: t.id, moveOutDate: dIso(0) });
          await capi('tenancy.remove', { _session: ses2, id: t.id, reason: 'เก็บกวาดเทสต์ 2a' });
        }
        { cf.store.touchSheet('Tenants'); const tg = cf.store.loadSheet('Tenants');
          for (let i = tg.length - 1; i >= 1; i--) if (tg[i] && /ยูไอ|ผู้เข้าพักใหม่ 512/.test(tg[i].join('|'))) tg.splice(i, 1);
          cf.store.touchSheet('Tenants'); cf.store.flush(); }
        check(name + ': 2a — เก็บกวาดแล้ว ตารางการเข้าพักว่าง · ห้อง 513 ว่าง', [cf.app.readRows('Tenancies').length, cf.app.readRows('Rooms').filter(r => r.room === '515')[0].status], [0, 'ว่าง']);
        await mp.evaluate(() => go('rooms'));
        check(name + ': 2a — ไม่มี JS error', merrs, []);
      }
      check(name + ': ระบบหลัก — หน้าออกบิลไม่มี JS error และจอไม่ล้น', [merrs, await noOverflow(mp)], [[], 0]);
      check(name + ': ระบบหลัก — ไม่มี JS error', merrs, []);
      await mctx.close();

      if (!isPhone) {
        /* ---- ผู้ดูอย่างเดียว: ดูได้ แต่ไม่มีปุ่มแก้/แถบเลือกห้อง · เลขผู้เสียภาษีโชว์แค่ 4 ตัวท้าย ---- */
        await capi('billBuilding.save', { _session: ses2, values: { bill_tax_id: '0000000004324' } });   // เลขทดสอบ ไม่ใช่เลขจริง
        const vAcc = (await capi('billAccount.save', { _session: ses2, record: { bank: 'ธนาคารทดสอบ ค', accountName: 'บัญชีทดสอบ ค', accountNo: '0099887766', promptpayType: 'ไม่มี' } })).data;
        const vUtil = (await capi('billUtility.save', { _session: ses2, record: { month: '2026-11', kind: 'น้ำ', total: 100, units: 10 } })).data;
        const vctx = await browser.newContext(opt);
        const vp = await vctx.newPage();
        const verrs = [];
        vp.on('pageerror', e => verrs.push(String(e)));
        await routeTo(vctx, /^https:\/\/rent\.example\.workers\.dev\//, rget);
        await vctx.route(/fonts\.(googleapis|gstatic)/, rt => rt.abort());
        await vp.goto(RENT + '/');
        await login(vp, 'viewer', 'Viewer#2026pass');
        await vp.waitForFunction(() => /อัตราเข้าพัก/.test(document.getElementById('view')?.innerText), null, { timeout: 30000 }).catch(() => {});
        await vp.getByText('ไว้ก่อน').click({ timeout: 5000 }).catch(() => {});
        await vp.click('#nav-billSettings', { timeout: 5000 }).catch(() => {});
        await vp.waitForSelector('#view .bs-tabs', { timeout: 15000 }).catch(() => {});
        await vp.click('.bs-tab[data-bs-tab="bill"]', { timeout: 5000 }).catch(() => {});
        const vinfo = await vp.innerText('#view').catch(() => '');
        check('ผู้ดูอย่างเดียว: ไม่เห็นเมนู "รายงานสรุป" และเข้าทาง #billReports ไม่ได้', [(await vp.$$eval('.nav-item', e => e.map(x => x.innerText.trim()))).some(t => /รายงานสรุป/.test(t)), await vp.evaluate(() => { go('billReports'); return S.page; })], [false, 'rentHome']);
        await vp.evaluate(() => go('billSettings')); await vp.waitForSelector('#view .bs-tabs', { timeout: 15000 }).catch(() => {});
        check('ผู้ดูอย่างเดียว: เปิดตั้งค่าบิลได้ ไม่มีปุ่มแก้ไข และเลขผู้เสียภาษีโชว์แค่ 4 ตัวท้าย',
          [(await vp.$$('#view [data-bs-edit]')).length, /•••• 4324/.test(vinfo), vinfo.indexOf('0000000004324') >= 0], [0, true, false]);
        check('ผู้ดูอย่างเดียว: ไม่เห็นแท็บ "สัญญาเช่า" ในตั้งค่าหอพัก', (await vp.$$('.bs-tab[data-bs-tab="contract"]')).length, 0);
        check('ผู้ดูอย่างเดียว: ไม่เห็นแท็บ "LINE OA" (เฉพาะผู้ดูแล)', (await vp.$$('.bs-tab[data-bs-tab="line"]')).length, 0);
        await vp.click('.bs-tab[data-bs-tab="rent"]').catch(() => {});
        await vp.waitForSelector('#view .bs-grid .room', { timeout: 10000 }).catch(() => {});
        await roomCard(vp, '111').click({ timeout: 5000 }).catch(() => {});
        check('ผู้ดูอย่างเดียว: แท็บค่าเช่าห้องดูได้ 24 ห้อง แต่แตะเลือกไม่ได้ ไม่มีแถบล่าง/ปุ่มเลือกทั้งชั้น',
          [(await vp.$$('#view .bs-grid .room')).length, (await vp.$$('#view .room.bs-on')).length, (await vp.$$('.bs-bar')).length,
           /เลือกทั้งชั้น/.test(await vp.innerText('#view').catch(() => ''))], [24, 0, 0, false]);
        for (const t of ['utility', 'service', 'late']) {
          await vp.click('.bs-tab[data-bs-tab="' + t + '"]', { timeout: 5000 });
          await vp.waitForSelector('#view .bs-grid .room', { timeout: 10000 });
          await roomCard(vp, '111').click({ timeout: 5000 });
          check('ผู้ดูอย่างเดียว: แท็บ ' + t + ' ดูได้ ไม่มีแถบล่าง/ปุ่มเพิ่ม-แก้-ลบ และแตะเลือกไม่ได้',
            [(await vp.locator('.bs-bar').count()), (await vp.locator('#view [data-bs-edit], #bsSvcAdd, #view .bs-svc .btn').count()), (await vp.locator('#view .room.bs-on').count())], [0, 0, 0]);
        }
        await vp.click('.bs-tab[data-bs-tab="utility"]', { timeout: 5000 });
        await vp.waitForSelector('#bsMeterBox', { timeout: 10000 }).catch(() => {});
        check('ผู้ดูอย่างเดียว: กล่องเตือนมิเตอร์เห็นค่า (50 / 30 / 5) แต่ไม่มีช่องกรอกและไม่มีปุ่มบันทึก',
          [/50/.test(await vp.innerText('#bsMeterBox')), await vp.locator('#bsMeterBox input, #bsMeterBox button').count()], [true, 0]);
        // บัญชีรับเงิน/บิลไฟ-ประปา/รูป: ผู้ดูอย่างเดียวเห็นเลขแค่ 4 ตัวท้าย ไม่เห็นรูป QR ไม่มีปุ่มแก้
        await vp.click('.bs-tab[data-bs-tab="account"]', { timeout: 5000 });
        await vp.waitForSelector('.bs-acc', { timeout: 10000 });
        const vacc = await vp.innerText('#view');
        check('ผู้ดูอย่างเดียว: แท็บบัญชีรับเงินเห็น "•••• 7766" ไม่เห็นเลขเต็ม ไม่มีปุ่มเพิ่ม/แก้/ลบ/แถบล่าง/รูป QR',
          [/•••• 7766/.test(vacc), vacc.indexOf('0099887766') >= 0,
           await vp.locator('#bsAccAdd, [data-bs-acc-edit], [data-bs-acc-del], .bs-bar, img[data-bs-img]').count()], [true, false, 0]);
        await vp.click('.bs-tab[data-bs-tab="bills"]', { timeout: 5000 });
        await vp.waitForSelector('#bsBillMonth', { timeout: 10000 });
        await vp.waitForSelector('.bs-bill', { timeout: 10000 }).catch(() => {});
        check('ผู้ดูอย่างเดียว: แท็บบิลไฟ-ประปาดูบิลได้ ไม่มีปุ่มเพิ่ม/แก้/ลบ',
          [(await vp.$$('.bs-bill')).length > 0, await vp.locator('[data-bs-add], [data-bs-bill-edit], [data-bs-bill-del]').count()], [true, 0]);
        await vp.click('.bs-tab[data-bs-tab="bill"]', { timeout: 5000 });
        check('ผู้ดูอย่างเดียว: แท็บข้อมูลหอไม่มีปุ่มอัปโหลดรูป', await vp.locator('#view [data-bs-up], #view input[type=file]').count(), 0);
        await capi('billUtility.delete', { _session: ses2, id: vUtil.id });
        await capi('billAccount.delete', { _session: ses2, id: vAcc.id });
        {   // สิทธิ์: คนแก้ไขได้บันทึกค่าตั้งบิลได้ · ผู้ดูอย่างเดียวบันทึกไม่ได้
          const eses2 = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
          const vses2 = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
          const edRoom = await capi('billRoom.save', { _session: eses2, rooms: ['111'], patch: { note: 'คนแก้ไขทดสอบ' } });
          const edBuild = await capi('billBuilding.save', { _session: eses2, values: { bill_phone: '020000000' } });
          const edGet = await capi('billset.get', { _session: eses2 });
          check('คนแก้ไขได้: billRoom.save / billBuilding.save สำเร็จ และเปิดตั้งค่าบิลแก้ได้ (canEdit)', [edRoom.ok, edBuild.ok, edGet.data && edGet.data.canEdit], [true, true, true]);
          const vRoom = await capi('billRoom.save', { _session: vses2, rooms: ['111'], patch: { note: 'คนดูพยายามแก้' } });
          const vBuild = await capi('billBuilding.save', { _session: vses2, values: { bill_phone: '029999999' } });
          const after = (await capi('billset.get', { _session: ses2 })).data;
          check('ผู้ดูอย่างเดียว: billRoom.save / billBuilding.save ถูกปฏิเสธ ค่าไม่ถูกแก้',
            [vRoom.ok, vBuild.ok, (after.rooms.find(x => String(x.room) === '111') || {}).note, after.building.bill_phone], [false, false, 'คนแก้ไขทดสอบ', '020000000']);
          await capi('billRoom.save', { _session: ses2, rooms: ['111'], patch: { note: '' } });
          await capi('billBuilding.save', { _session: ses2, values: { bill_phone: '' } });
        }
        await vp.evaluate(() => go('meters'));
        await vp.waitForSelector('#view .mt-row', { timeout: 15000 }).catch(() => {});
        check('ผู้ดูอย่างเดียว: หน้าจดมิเตอร์ดูได้ 24 ห้อง แต่ไม่มีช่องกรอก ไม่มีปุ่มบันทึก และไม่มีเมนูแก้ใน ⋯',
          [(await vp.$$('#view .mt-row')).length, (await vp.$$('#view input')).length, (await vp.$$('#mtSave')).length, (await vp.$$('.mt-bar')).length], [24, 0, 0, 0]);
        await vp.click('.mt-more').catch(() => {});
        const vmenu = await vp.innerText('#modalRoot').catch(() => '');
        check('ผู้ดูอย่างเดียว: เมนู ⋯ มีแต่ "ประวัติ" (ไม่มีลบ/เปลี่ยนมิเตอร์)', [/ประวัติ/.test(vmenu), /ลบเลข|เปลี่ยนมิเตอร์|มิเตอร์หมุน/.test(vmenu)], [true, false]);
        await vp.evaluate(() => closeModal());
        await vp.evaluate(() => { IV.month = '2026-12'; IV.monthPicked = true; go('invoices'); });
        await vp.waitForSelector('#view .iv-row', { timeout: 15000 }).catch(() => {});
        const vOpen = await vp.evaluate(() => (IV.data.rooms.filter(r => r.status !== 'ห้องว่าง')[0] || {}).room);
        check('ผู้ดูอย่างเดียว: หน้าออกบิลดูได้ 24 ห้อง แต่ไม่มีปุ่มออกบิล/ออกทุกห้อง',
          [(await vp.$$('#view .iv-row')).length, (await vp.$$('#ivIssueAll')).length, await vp.evaluate(() => IV.data.canEdit)], [24, 0, false]);
        await vp.click('.iv-open[data-room="' + vOpen + '"]');
        await vp.waitForSelector('#modalRoot .iv-modal', { timeout: 5000 }).catch(() => {});
        check('ผู้ดูอย่างเดียว: หน้าต่างห้องไม่มีช่องแก้ ไม่มีปุ่มบันทึกร่าง/ออกบิล/ยกเลิกบิล',
          [(await vp.$$('#modalRoot .iv-modal')).length, (await vp.$$('#ivSave')).length, (await vp.$$('#ivIssueOne')).length, (await vp.$$('#ivCancel')).length, (await vp.$$('#modalRoot input, #modalRoot textarea')).length], [1, 0, 0, 0, 0]);
        await vp.evaluate(() => closeModal());
        check('ผู้ดูอย่างเดียว: ไม่มี JS error', verrs, []);
        await vctx.close();
        await capi('billBuilding.save', { _session: ses2, values: { bill_tax_id: '' } });
      }
    }
    await browser.close();
    cf.env.RENT_URL = '';
  }

  /* ================================================================ */
  section('16. LINE OA (เฟส 3a) — ตั้งค่า · webhook · ส่งทดสอบ · โควตา · คิวส่ง');
  {
    const crypto = require('crypto');
    // เข้าสู่ระบบใหม่ (การเข้าใช้งานของส่วนก่อนหน้าอาจหมดอายุ/ถูกออกจากระบบไปแล้ว)
    const ses = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const eses = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
    const vses = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
    const gses = gapi('auth.login', { username: 'owner', password: 'Owner#2026pass' }).data.session;
    const LINE_HOOK = CF_ORIGIN + '/line/webhook';
    const lcalls = (p, m) => line.calls.filter(c => (!p || c.path === p) && (!m || c.method === m));
    const lhook = async (events, opts) => {
      opts = opts || {};
      const raw = opts.raw !== undefined ? opts.raw : JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events });
      const headers = { 'Content-Type': 'application/json' };
      const sig = opts.sig !== undefined ? opts.sig : crypto.createHmac('sha256', opts.secret || line.secret).update(raw).digest('base64');
      if (sig !== null) headers['x-line-signature'] = sig;
      const res = await cf.fetch(new Request(LINE_HOOK, { method: 'POST', headers, body: raw }));
      await settle();
      return res;
    };
    const ADM1 = 'U' + 'a1'.repeat(16), ADM2 = 'U' + 'b2'.repeat(16);
    const ltext = (userId, text, id, extra) => Object.assign({ type: 'message', mode: 'active', timestamp: Date.now(), source: { type: 'user', userId },
      webhookEventId: id, deliveryContext: { isRedelivery: false }, replyToken: 'rt-' + id, message: { id: 'm-' + id, type: 'text', text } }, extra || {});
    const msgs = () => cfRows('LineMessages');

    /* ---------- สิทธิ์ + ก่อนตั้งค่า ---------- */
    let L = await capi('line.settings.get', { _session: ses });
    check('ยังไม่ตั้งค่า: ไม่มี secret/token และบอกที่อยู่ webhook ของ Cloudflare', [L.ok, L.data.hasSecret, L.data.hasToken, L.data.bot, L.data.webhookUrl], [true, false, false, null, LINE_HOOK]);
    check('ผู้แก้ไข/ผู้ดู/คนไม่ล็อกอิน เปิดหน้า LINE ไม่ได้', [(await capi('line.settings.get', { _session: eses })).ok, (await capi('line.settings.get', { _session: vses })).ok, (await capi('line.settings.get', {})).ok], [false, false, false]);
    check('ผู้แก้ไขส่งทดสอบ/ตั้ง webhook/ล้างค่าไม่ได้', [(await capi('line.test', { _session: eses })).ok, (await capi('line.webhook.setup', { _session: eses })).ok, (await capi('line.settings.clear', { _session: eses })).ok, (await capi('line.admin.code', { _session: eses })).ok], [false, false, false, false]);
    check('ยังไม่ตั้ง LINE: webhook ตอบ 401 เนื้อหาว่าง', await (async () => { const x = await lhook([]); return [x.status, await x.text()]; })(), [401, '']);
    check('Apps Script ไม่มีหน้าตั้งค่า LINE (มีเฉพาะ Cloudflare)', gapi('line.settings.get', { _session: gses }).ok, false);

    /* ---------- บันทึก secret/token ---------- */
    const nCalls0 = line.calls.length;
    r = await capi('line.settings.save', { _session: ses, secret: line.secret, token: 'BAD' + 'x'.repeat(50) });
    check('token ผิด → ไม่บันทึกอะไรเลย (ทั้ง token และ secret)', [r.ok, cf.store.getProp('LINE_ACCESS_TOKEN'), cf.store.getProp('LINE_CHANNEL_SECRET')], [false, null, null]);
    check('token ผิดรูปแบบ (มีช่องว่าง) ไม่ยิงไป LINE', [(await capi('line.settings.save', { _session: ses, token: 'has space in token ' + 'x'.repeat(40) })).ok, line.calls.length - nCalls0 === 1], [false, true]);
    check('บันทึกด้วยบัญชีผู้แก้ไขไม่ได้', (await capi('line.settings.save', { _session: eses, secret: line.secret, token: line.token })).ok, false);
    r = await capi('line.settings.save', { _session: ses, secret: line.secret, token: line.token });
    check('บันทึก secret + token ที่ถูกต้อง', r.ok, true);
    const respText = JSON.stringify(r);
    check('คำตอบไม่มี secret/token และบอกชื่อบอท + ลิงก์เพิ่มเพื่อน', [respText.indexOf(line.token) < 0 && respText.indexOf(line.secret) < 0, r.data.hasSecret, r.data.hasToken, r.data.bot.displayName, r.data.bot.basicId, r.data.addFriendUrl],
      [true, true, true, 'M Corner Test', '@mcornertest', 'https://line.me/R/ti/p/%40mcornertest']);
    check('จำที่อยู่ Cloudflare ไว้สร้างลิงก์สาธารณะ', cf.store.getProp('LINE_PUBLIC_ORIGIN'), CF_ORIGIN);
    check('ตรวจ token ด้วย /v2/bot/info แล้วดึงโควตา', [lcalls('/v2/bot/info').length >= 1, lcalls('/v2/bot/message/quota').length >= 1, lcalls('/v2/bot/message/quota/consumption').length >= 1], [true, true, true]);
    check('โควตา: จำกัด 300 ใช้ไปแล้ว 12 (จาก LINE)', [r.data.quota.limit, r.data.quota.used, r.data.quota.source, r.data.quota.remaining], [300, 12, 'line', 288]);
    check('secret/token ไม่ถูกซิงก์ไป Apps Script และไม่อยู่ในประวัติการแก้ไข', [G("props_().getProperty('LINE_ACCESS_TOKEN')"), G("props_().getProperty('LINE_CHANNEL_SECRET')"),
      JSON.stringify(gasRows(S.LOG)).indexOf(line.token) < 0 && JSON.stringify(cfRows(S.LOG)).indexOf(line.secret) < 0], [null, null, true]);
    const nCalls1 = line.calls.length;
    r = await capi('line.settings.save', { _session: ses, secret: '', token: '' });
    check('เว้นช่องว่าง = ใช้ค่าเดิม (ไม่ยิงไป LINE)', [r.ok, r.data.hasToken, r.data.hasSecret, line.calls.length], [true, true, true, nCalls1]);
    check('settings.get ก็ไม่เคยส่ง secret/token กลับ', JSON.stringify((await capi('line.settings.get', { _session: ses })).data).indexOf(line.token) < 0, true);

    /* ---------- webhook: ลายเซ็น ---------- */
    let x = await lhook([], {});
    check('webhook ลายเซ็นถูก → 200', x.status, 200);
    x = await lhook([], { sig: 'AAAA' + crypto.createHmac('sha256', line.secret).update('x').digest('base64').slice(4) });
    check('ลายเซ็นผิด → 401 เนื้อหาว่าง', [x.status, await x.text()], [401, '']);
    check('ไม่มีหัวลายเซ็น → 401', (await lhook([], { sig: null })).status, 401);
    check('เซ็นด้วย secret อื่น → 401', (await lhook([], { secret: 'f'.repeat(32) })).status, 401);
    const nBefore = line.calls.length;
    x = await lhook([ltext(ADM1, 'ADM000000', 'bad1')], { sig: crypto.createHmac('sha256', line.secret).update('อย่างอื่น').digest('base64') });
    check('ลายเซ็นไม่ตรงเนื้อหา → ไม่ประมวลผลเหตุการณ์ ไม่ตอบกลับ LINE', [x.status, lcalls('/v2/bot/message/reply').length, line.calls.length === nBefore], [401, 0, true]);
    x = await lhook(null, { raw: 'x'.repeat(1100000) });
    check('เนื้อหาเกิน 1 MB → 413', x.status, 413);
    check('JSON เสียแต่ลายเซ็นถูก → 200 ไม่พัง', (await lhook(null, { raw: '{not json' })).status, 200);
    check('GET /line/webhook ใช้ไม่ได้', (await req('/line/webhook')).status, 404);
    const rentW = (await import(require('url').pathToFileURL(path.join(ROOT, 'rent', 'server.mjs')).href)).default;
    check('เว็บบิลค่าเช่าไม่ส่งต่อ /line/webhook ไประบบหลัก', (await rentW.fetch(new Request('https://rent.example.workers.dev/line/webhook', { method: 'POST', body: '{}' }), { MAIN: { fetch: () => { throw new Error('ห้ามส่งต่อ'); } } })).status, 404);

    /* ---------- ผูกผู้ดูแล ---------- */
    r = await capi('line.admin.code', { _session: ses });
    const adminCode = r.ok ? r.data.code : '';
    check('สร้างรหัสผูกผู้ดูแล ADM+6 หลัก อายุ 10 นาที', [/^ADM\d{6}$/.test(adminCode), r.data && r.data.minutes], [true, 10]);
    check('รหัสผูกผู้ดูแลไม่ได้เก็บเป็นข้อความธรรมดา', JSON.stringify(Array.from(cf.store.loadProps().entries())).indexOf(adminCode) < 0, true);
    const nRep0 = lcalls('/v2/bot/message/reply').length;
    await lhook([Object.assign(ltext(ADM2, adminCode, 'grp1'), { source: { type: 'group', groupId: 'Cgroup', userId: ADM2 } })]);
    check('ข้อความในกลุ่ม/ห้องแชต ถูกข้าม (ไม่ผูก ไม่ตอบ)', [lcalls('/v2/bot/message/reply').length, JSON.parse(cf.store.getProp('LINE_ADMIN_USERS') || '[]').length], [nRep0, 0]);
    await lhook([ltext(ADM1, adminCode.toLowerCase(), 'e1')]);
    let rep = lcalls('/v2/bot/message/reply').slice(-1)[0] || {};
    check('พิมพ์รหัส → ผูกเป็นผู้ดูแล ตอบกลับด้วย replyToken (ฟรี)', [lcalls('/v2/bot/message/reply').length, rep.body && rep.body.replyToken, /ผูกบัญชีผู้ดูแลแล้ว/.test(rep.body && rep.body.messages[0].text)], [nRep0 + 1, 'rt-e1', true]);
    L = await capi('line.settings.get', { _session: ses });
    check('รายชื่อผู้ดูแลเห็นแค่ชื่อที่แสดง (ไม่เห็น userId)', [L.data.adminUsers.map(a => a.displayName), JSON.stringify(L.data).indexOf(ADM1) < 0], [['ผู้ดูแลทดสอบ'], true]);
    check('ดึงชื่อจาก /v2/bot/profile', lcalls('/v2/bot/profile/' + ADM1).length, 1);
    await lhook([ltext(ADM1, adminCode, 'e1')]);
    check('เหตุการณ์ซ้ำ (webhookEventId เดิม) ไม่ถูกทำซ้ำ', lcalls('/v2/bot/message/reply').length, nRep0 + 1);
    await lhook([ltext(ADM2, adminCode, 'e2')]);
    check('รหัสใช้ได้ครั้งเดียว: คนที่สองใช้รหัสเดิมไม่ได้', JSON.parse(cf.store.getProp('LINE_ADMIN_USERS')).map(a => a.userId), [ADM1]);
    await lhook([ltext(ADM2, 'สวัสดีครับ', 'e3')]);
    check('ข้อความธรรมดา (ยังไม่ใช่รหัส) ไม่ตอบ', lcalls('/v2/bot/message/reply').length, nRep0 + 2);   // ครั้งที่ 2 = ตอบ "รหัสไม่ถูกต้อง" ของ e2
    r = await capi('line.admin.code', { _session: ses });
    const code2 = r.data.code;
    const pr = JSON.parse(cf.store.getProp('LINE_ADMIN_CODE')); pr.exp = Date.now() - 1000; cf.store.setProp('LINE_ADMIN_CODE', JSON.stringify(pr));
    await lhook([ltext(ADM2, code2, 'e4')]);
    check('รหัสหมดอายุ → ผูกไม่ได้', JSON.parse(cf.store.getProp('LINE_ADMIN_USERS')).length, 1);
    r = await capi('line.admin.code', { _session: ses });
    const code3 = r.data.code;
    for (let i = 0; i < 5; i++) await lhook([ltext('U' + String(i).repeat(32), 'ADM' + String(100000 + i), 'w' + i)]);
    await lhook([ltext(ADM2, code3, 'e5')]);
    check('ใส่รหัสผิดครบ 5 ครั้ง → รหัสนั้นถูกเผา แม้ใส่ถูกก็ผูกไม่ได้', JSON.parse(cf.store.getProp('LINE_ADMIN_USERS')).length, 1);
    for (let i = 0; i < 8; i++) await lhook([ltext(ADM2, 'ADM99999' + i, 'rl' + i)]);
    const repN = lcalls('/v2/bot/message/reply').length;
    await lhook([ltext(ADM2, 'ADM999990', 'rl-last')]);
    check('คนเดิมเดารหัสผิดเกิน 5 ครั้งต่อชั่วโมง → เงียบ ไม่ตอบอีก', lcalls('/v2/bot/message/reply').length, repN);

    /* ---------- ส่งทดสอบ + คิว LineMessages ---------- */
    const push0 = lcalls('/v2/bot/message/push').length;
    r = await capi('line.test', { _session: ses });
    check('ส่งข้อความทดสอบถึงผู้ดูแล 1 คน', [r.ok, r.data && r.data.sent, r.data && r.data.failed, lcalls('/v2/bot/message/push').length - push0], [true, 1, 0, 1]);
    let pc = lcalls('/v2/bot/message/push').slice(-1)[0], rows = msgs().filter(m => m.kind === 'test');
    check('push ถึงผู้ดูแลถูกคน ข้อความ text + มี Bearer + X-Line-Retry-Key เป็น UUID เดียวกับรหัสแถวในล็อก', [pc.body.to, pc.body.messages[0].type, pc.auth === 'Bearer ' + line.token, /^[0-9a-f-]{36}$/.test(pc.retryKey), rows.length === 1 && rows[0].id === pc.retryKey],
      [ADM1, 'text', true, true, true]);
    check('ล็อกบันทึกว่าส่งแล้ว (สถานะ/วัน/ชนิด)', [rows[0].status, rows[0].kind, /^\d{4}-\d\d-\d\d$/.test(rows[0].day), !!rows[0].sentAt, rows[0].userId], ['sent', 'test', true, true, ADM1]);
    check('ข้อความทดสอบไม่พูดถึง Horga', /horga/i.test(pc.body.messages[0].text), false);

    line.pushMode = '500';
    r = await capi('line.test', { _session: ses });
    rows = msgs().filter(m => m.kind === 'test');
    const stuck = rows[rows.length - 1];
    check('LINE ขัดข้อง (500) → ค้างในคิว นับครั้งที่ลอง ไม่ล้มทันที', [r.ok, stuck.status, Number(stuck.attempts), /LINE ขัดข้อง/.test(stuck.error)], [true, 'queued', 1, true]);
    const firstKey = lcalls('/v2/bot/message/push').slice(-1)[0].retryKey;
    check('ยังไม่ถึงเวลาลองใหม่ → รอบ alarm ไม่ส่งซ้ำ', await (async () => { const n = lcalls('/v2/bot/message/push').length; await cf.deliverLine(); return lcalls('/v2/bot/message/push').length - n; })(), 0);
    line.pushMode = 'ok';
    await cf.deliverLine({ now: Date.now() + 3600000 });
    await settle();
    const again = lcalls('/v2/bot/message/push').slice(-1)[0];
    check('ลองใหม่ด้วย X-Line-Retry-Key เดิม (กันส่งซ้ำ) แล้วสำเร็จ', [again.retryKey, msgs().filter(m => m.id === stuck.id)[0].status, Number(msgs().filter(m => m.id === stuck.id)[0].attempts)], [firstKey, 'sent', 2]);

    line.pushMode = '409';
    await capi('line.test', { _session: ses });
    check('LINE ตอบ 409 (เคยรับด้วยรหัสนี้แล้ว) = ถือว่าส่งแล้ว', msgs().filter(m => m.kind === 'test').slice(-1)[0].status, 'sent');
    line.pushMode = '400';
    await capi('line.test', { _session: ses });
    let last = msgs().filter(m => m.kind === 'test').slice(-1)[0];
    check('LINE ตอบ 400 → ล้มเหลวถาวร ไม่ลองซ้ำ + เหตุผลภาษาไทย', [last.status, /400/.test(last.error)], ['failed', true]);
    line.pushMode = '429';
    r = await capi('line.test', { _session: ses });
    last = msgs().filter(m => m.kind === 'test').slice(-1)[0];
    check('LINE ตอบ 429 → รอลองใหม่ + เหตุผลโควตาเต็ม/ส่งถี่', [last.status, /โควตา/.test(last.error)], ['queued', true]);
    line.pushMode = '401';
    await cf.deliverLine({ now: Date.now() + 3600000 });
    last = msgs().filter(m => m.id === last.id)[0];
    check('LINE ตอบ 401 (token ใช้ไม่ได้) → ล้มเหลว บอกให้ตรวจ token', [last.status, /Token/i.test(last.error)], ['failed', true]);
    line.pushMode = '500';
    await capi('line.test', { _session: ses });
    const flaky = msgs().filter(m => m.kind === 'test').slice(-1)[0];
    for (let i = 1; i <= 15; i++) await cf.deliverLine({ now: Date.now() + i * 3600000 });
    check('ขัดข้องชั่วคราว: ยังลองซ้ำอยู่หลัง 16 ครั้ง (ราว 5.5 ชั่วโมง) ไม่ล้มก่อนเวลา', [msgs().filter(m => m.id === flaky.id)[0].status, Number(msgs().filter(m => m.id === flaky.id)[0].attempts)], ['queued', 16]);
    await cf.deliverLine({ now: Date.now() + 16 * 3600000 });
    check('ลองครบ 17 ครั้ง (ราว 6 ชั่วโมง) ยังไม่สำเร็จ → ล้มเหลวพร้อมเหตุผล (ไม่วนไม่จบ)', [msgs().filter(m => m.id === flaky.id)[0].status, Number(msgs().filter(m => m.id === flaky.id)[0].attempts), /ลองส่งซ้ำนานกว่า 6 ชั่วโมง/.test(msgs().filter(m => m.id === flaky.id)[0].error)], ['failed', 17, true]);
    line.pushMode = 'ok';
    check('ล็อกรองรับ alarm: มีงานค้าง → ตั้ง alarm ลองใหม่', await (async () => { line.pushMode = '500'; ctx.st.alarm = null; await capi('line.test', { _session: ses }); const a = ctx.st.alarm; line.pushMode = 'ok'; await cf.deliverLine({ now: Date.now() + 3600000 }); return !!a; })(), true);

    /* ---------- โควตา ---------- */
    line.quotaDown = true;
    r = await capi('line.quota.refresh', { _session: ses });
    const sentThisMonth = msgs().filter(m => m.status === 'sent' && m.kind !== 'reply' && m.day.slice(0, 7) === G('todayIso_()').slice(0, 7)).length;
    check('ดึงโควตาจาก LINE ไม่ได้ → ใช้ตัวนับในระบบ เทียบค่าสำรอง 300', [r.ok, r.data.quota.source, r.data.quota.limit, r.data.quota.used], [true, 'local', 300, sentThisMonth]);
    line.quotaDown = false;
    r = await capi('line.quota.refresh', { _session: ses });
    check('ดึงโควตาจาก LINE ได้ → ใช้ตัวเลขจาก LINE', [r.data.quota.source, r.data.quota.used], ['line', line.usage]);
    line.usage = 300;
    const pushFull = lcalls('/v2/bot/message/push').length;
    r = await capi('line.test', { _session: ses });
    check('โควตาเต็ม → ไม่ส่ง บอกชัด ไม่ยิง push', [r.ok, /โควตา/.test(r.error || ''), lcalls('/v2/bot/message/push').length], [false, true, pushFull]);
    line.usage = 12;
    await capi('line.quota.refresh', { _session: ses });
    line.quotaType = 'none';
    r = await capi('line.quota.refresh', { _session: ses });
    check('แพ็กเกจไม่จำกัด (type none) → ไม่มีเพดาน', [r.data.quota.unlimited, r.data.quota.limit], [true, null]);
    line.quotaType = 'limited';
    await capi('line.quota.refresh', { _session: ses });

    /* ---------- ตั้ง webhook ให้อัตโนมัติ ---------- */
    r = await capi('line.webhook.setup', { _session: ses });
    const put = lcalls('/v2/bot/channel/webhook/endpoint', 'PUT').slice(-1)[0], tst = lcalls('/v2/bot/channel/webhook/test').slice(-1)[0];
    check('ตั้ง webhook ที่ LINE = ที่อยู่ Cloudflare + /line/webhook แล้วทดสอบ', [r.ok, put && put.body.endpoint, tst && tst.body.endpoint, r.data && r.data.test && r.data.test.success], [true, LINE_HOOK, LINE_HOOK, true]);
    line.webhookTestFail = true;
    r = await capi('line.webhook.setup', { _session: ses });
    check('LINE ทดสอบ webhook ไม่ผ่าน → รายงานเหตุผล', [r.ok, r.data.test.success, typeof r.data.test.reason], [true, false, 'string']);
    line.webhookTestFail = false;

    /* ---------- ค่าตั้ง bill_line_* + ข้อความแม่แบบ ---------- */
    const def = clone(G('billBuildingValues_()'));
    check('ค่าเริ่มต้นตามแผน', ['bill_line_auto_receipt', 'bill_line_remind_before_on', 'bill_line_remind_before_days', 'bill_line_remind_after_on', 'bill_line_remind_after_days', 'bill_line_remind_hour', 'bill_line_link_days', 'bill_line_quota_warn_pct', 'bill_line_quota_fallback', 'bill_line_bind_code_days'].map(k => def[k]),
      ['1', '1', '3', '1', '1', '9', '90', '80', '300', '14']);
    const tplKeys = ['bill', 'receipt', 'remind_before', 'remind_after', 'slip_ack', 'linked', 'welcome', 'latest_bill', 'no_bill', 'admin_bound', 'code_wrong'].map(k => 'bill_line_tpl_' + k);
    check('มีแม่แบบข้อความครบทุกชนิด ไม่ว่าง ไม่ยาวเกิน 5000 ไม่พูดถึง Horga', tplKeys.every(k => def[k] && def[k].length < 5000 && !/horga/i.test(def[k])), true);
    check('แม่แบบบิลมีตัวแทนที่ ห้อง/ยอด/ลิงก์', ['{ห้อง}', '{ยอด}', '{ลิงก์}'].every(p => def.bill_line_tpl_bill.indexOf(p) >= 0), true);
    check('แทนที่ตัวแทนข้อความ: ไม่รู้จัก = คงไว้ · ค่าที่ใส่ไม่ถูกขยายซ้ำ', G("lineRender_('ห้อง {ห้อง} {ไม่รู้จัก} {ชื่อ}', {'ห้อง':'111','ชื่อ':'{ห้อง}'})"), 'ห้อง 111 {ไม่รู้จัก} {ห้อง}');
    check('ข้อความยาวเกิน 5000 ตัวอักษรถูกตัด', G("lineRender_('ก'.repeat(6000), {}).length"), 5000);
    check('บันทึกค่าตั้ง LINE ผ่านหน้าตั้งค่าเดิม (เวลาส่ง 10 โมง)', (await capi('billBuilding.save', { _session: ses, values: { bill_line_remind_hour: '10', bill_line_remind_before_days: '2' } })).ok, true);
    check('ซิงก์ค่าตั้งไป Apps Script ตามปกติ', [G("getSetting_('bill_line_remind_hour', '')"), G("getSetting_('bill_line_remind_before_days', '')")], ['10', '2']);
    await capi('billBuilding.save', { _session: ses, values: { bill_line_remind_hour: '9', bill_line_remind_before_days: '3' } });
    check('เวลาส่งต้องเป็น 0–23', [(await capi('billBuilding.save', { _session: ses, values: { bill_line_remind_hour: '24' } })).ok, (await capi('billBuilding.save', { _session: ses, values: { bill_line_remind_hour: '-1' } })).ok], [false, false]);
    check('ค่าเปิด/ปิดต้องเป็น 0 หรือ 1 · เปอร์เซ็นต์ 1–100 · โควตาสำรอง ≥ 0', [(await capi('billBuilding.save', { _session: ses, values: { bill_line_auto_receipt: '2' } })).ok, (await capi('billBuilding.save', { _session: ses, values: { bill_line_quota_warn_pct: '101' } })).ok, (await capi('billBuilding.save', { _session: ses, values: { bill_line_quota_fallback: '-5' } })).ok], [false, false, false]);
    check('แม่แบบยาวเกิน 5000 ตัวอักษรบันทึกไม่ได้', (await capi('billBuilding.save', { _session: ses, values: { bill_line_tpl_bill: 'ก'.repeat(5001) } })).ok, false);
    r = await capi('billBuilding.save', { _session: ses, values: { bill_line_tpl_no_bill: 'บรรทัดแรก\nบรรทัดสอง {ห้อง}' } });
    check('แม่แบบเก็บการขึ้นบรรทัดใหม่ได้', [r.ok, G("billBuildingValues_().bill_line_tpl_no_bill")], [true, 'บรรทัดแรก\nบรรทัดสอง {ห้อง}']);
    await capi('billBuilding.save', { _session: ses, values: { bill_line_tpl_no_bill: def.bill_line_tpl_no_bill } });

    /* ---------- ล้างค่า / จับคู่ใหม่ / สำรอง ---------- */
    const dump = cf.app.billBackupDump();
    const dumpTxt = JSON.stringify(dump);
    check('ไฟล์สำรองลง Drive: มีล็อกข้อความ แต่ไม่มี userId/ชื่อ LINE และไม่มี secret/token', [!!dump.sheets.LineMessages, dump.sheets.LineMessages.every(m => m.userId === '' && m.displayName === ''), dumpTxt.indexOf(ADM1) < 0 && dumpTxt.indexOf(line.token) < 0 && dumpTxt.indexOf(line.secret) < 0, dump.privacy.LineMessages], [true, true, true, 'stripped']);
    check('ตาราง LineMessages ไม่ถูกซิงก์ไป Apps Script', [G("SYNC_SKIP.indexOf('LineMessages') >= 0"), G("hostSheets_().indexOf('LineMessages') < 0")], [true, true]);
    {
      const { Store } = await import(require('url').pathToFileURL(path.join(ROOT, 'cloudflare', 'server.mjs')).href);
      const s2 = new Store(sqlOn(new DatabaseSync(':memory:')), null);
      ['LINE_CHANNEL_SECRET', 'LINE_ACCESS_TOKEN', 'LINE_ADMIN_USERS', 'LINE_QUOTA', 'DOC_IP_SALT', 'DOC_SALT', 'FOO_BAR', 'SYNC_SECRET'].forEach(k => s2.setProp(k, 'v'));
      s2.wipeData([]);
      check('จับคู่ใหม่/ล้างข้อมูลแล้ว ค่า LINE_* และ DOC_* ยังอยู่ (ค่าอื่นถูกล้าง)', ['LINE_CHANNEL_SECRET', 'LINE_ACCESS_TOKEN', 'LINE_ADMIN_USERS', 'LINE_QUOTA', 'DOC_IP_SALT', 'DOC_SALT', 'FOO_BAR', 'SYNC_SECRET'].map(k => s2.getProp(k) !== null), [true, true, true, true, true, true, false, true]);
    }
    r = await capi('line.admin.remove', { _session: ses, id: (await capi('line.settings.get', { _session: ses })).data.adminUsers[0].id });
    check('ลบผู้ดูแล LINE ออกจากรายชื่อได้', [r.ok, JSON.parse(cf.store.getProp('LINE_ADMIN_USERS')).length], [true, 0]);
    r = await capi('line.test', { _session: ses });
    check('ไม่มีผู้ดูแลผูกอยู่ → ส่งทดสอบไม่ได้ บอกให้สร้างรหัสผูกก่อน', [r.ok, /ผูก/.test(r.error || '')], [false, true]);
    r = await capi('line.settings.clear', { _session: ses });
    check('ล้างค่า: ลบ secret/token/ข้อมูลบอท/โควตาที่จำไว้ (ล็อกข้อความยังอยู่)', [r.ok, cf.store.getProp('LINE_ACCESS_TOKEN'), cf.store.getProp('LINE_CHANNEL_SECRET'), cf.store.getProp('LINE_BOT'), cf.store.getProp('LINE_QUOTA'), msgs().length > 0], [true, null, null, null, null, true]);
    check('ล้างค่าแล้ว webhook ตอบ 401', (await lhook([])).status, 401);
    check('ล้างค่าแล้วส่งทดสอบไม่ได้', (await capi('line.test', { _session: ses })).ok, false);
  }

  /* ================================================================ */
  section('17. LINE OA (เฟส 3b) — ผูกบัญชี LINE กับผู้เช่า · รหัส 6 หลัก · follow/unfollow · สายย้ายห้อง · เลิกผูกอัตโนมัติ');
  {
    const crypto = require('crypto');
    const ses = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const eses = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
    const vses = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
    const lcalls = (p, m) => line.calls.filter(c => (!p || c.path === p) && (!m || c.method === m));
    const lhook = async (events) => {
      const raw = JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events });
      const sig = crypto.createHmac('sha256', line.secret).update(raw).digest('base64');
      const res = await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': sig }, body: raw }));
      await settle();
      return res;
    };
    let evN = 0;
    const base = (userId, extra) => Object.assign({ mode: 'active', timestamp: Date.now(), source: { type: 'user', userId }, webhookEventId: 'b3-' + (++evN), deliveryContext: { isRedelivery: false }, replyToken: 'rt-b3-' + evN }, extra);
    const say = (userId, text) => lhook([base(userId, { type: 'message', message: { id: 'm' + evN, type: 'text', text } })]);
    const lastReply = () => { const c = lcalls('/v2/bot/message/reply'); const x = c[c.length - 1]; return x ? x.body.messages[0].text : ''; };
    const nReply = () => lcalls('/v2/bot/message/reply').length;
    const baseL = new Set(cfRows('LineLinks').map(l => l.id)), baseC = new Set(cfRows('LineBindCodes').map(c => c.id));      // ไม่นับแถวที่ส่วนอื่นของเทสต์สร้างไว้
    const links = () => cfRows('LineLinks').filter(l => !baseL.has(l.id));
    const codes = () => cfRows('LineBindCodes').filter(c => !baseC.has(c.id));
    const tIso = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
    const U1 = 'U' + 'c1'.repeat(16), U2 = 'U' + 'c2'.repeat(16), U3 = 'U' + 'c3'.repeat(16), U4 = 'U' + 'c4'.repeat(16);
    const act = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room)));
    const free = G('ROOMS').filter(x => !act.has(String(x)));
    const [RA, RB, RC, RD] = free.slice(-4);
    for (const rm of [RC, RD]) { const rr = cf.app.readRows('Rooms').filter(x => String(x.room) === rm)[0]; if (rr) { delete rr._row; await capi('room.save', { _session: ses, record: Object.assign({}, rr, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' }) }); } }
    const mk = async (room, name) => (await capi('tenancy.save', { _session: ses, record: { room, tenant: { name, phone: '0899990000' }, moveInDate: tIso(-10), contractStart: tIso(-10), contractMonths: 12 } })).data.tenancy;

    await capi('line.settings.save', { _session: ses, secret: line.secret, token: line.token });
    line.profileName = 'ผู้เช่าทดสอบ 3b';
    cf.store.setProp('LINE_RL', '{}');
    const tA = await mk(RA, 'ผู้เช่าห้อง A 3b'), tB = await mk(RB, 'ผู้เช่าห้อง B 3b');
    check('เตรียมข้อมูล: ห้องว่าง 4 ห้อง · สร้างการเข้าพัก 2 ราย', [!!(RA && RB && RC && RD), !!tA.id, !!tB.id], [true, true, true]);

    /* ---------- สิทธิ์ ---------- */
    const denied = async (session) => [(await capi('line.code.create', { _session: session, tenancyId: tA.id })).ok, (await capi('line.links.list', { _session: session })).ok, (await capi('line.code.revoke', { _session: session, tenancyId: tA.id })).ok, (await capi('line.link.unlink', { _session: session, id: 'x' })).ok];
    check('ผู้แก้ไข/ผู้ดู/คนไม่ล็อกอิน สร้าง-ยกเลิกรหัส ดูรายชื่อ เลิกผูก ไม่ได้', [await denied(eses), await denied(vses), await denied('bad')], [[false, false, false, false], [false, false, false, false], [false, false, false, false]]);
    check('Apps Script ไม่มีคำสั่งผูก LINE (Cloudflare เท่านั้น)', gapi('line.links.list', { _session: gapi('auth.login', { username: 'owner', password: 'Owner#2026pass' }).data.session }).ok, false);

    /* ---------- สร้างรหัส ---------- */
    r = await capi('line.code.create', { _session: ses, tenancyId: tA.id });
    check('สร้างรหัสผูก: รหัส 8 หลัก · ลิงก์เพิ่มเพื่อน · QR · ไม่มีเลขท้าย · ห้อง', [r.ok, /^\d{8}$/.test(r.data.code), r.data.addFriendUrl, Array.isArray(r.data.qr.matrix) && r.data.qr.matrix.length >= 21, r.data.codeLast2 === undefined, r.data.room],
      [true, true, 'https://line.me/R/ti/p/%40mcornertest', true, true, RA]);
    const codeA1 = r.data.code;
    {
      const jsQR = require(path.join(ROOT, 'cloudflare', 'node_modules', 'jsqr'));
      const m = r.data.qr.matrix, n = m.length, S = 6, Q = 4, W = (n + 2 * Q) * S, px = new Uint8ClampedArray(W * W * 4).fill(255);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) for (let yy = 0; yy < S; yy++) for (let xx = 0; xx < S; xx++) { const o = (((y + Q) * S + yy) * W + (x + Q) * S + xx) * 4; px[o] = px[o + 1] = px[o + 2] = 0; }
      const dec = jsQR(px, W, W);
      check('QR เพิ่มเพื่อนสแกนได้และชี้ไปลิงก์เพิ่มเพื่อนของบอท', dec && dec.data, 'https://line.me/R/ti/p/%40mcornertest');
    }
    let rowA = codes().filter(x => x.tenancyId === tA.id);
    check('ตารางรหัส: เก็บแฮช (ไม่ใช่รหัสจริง) · ไม่เก็บเลขท้าย · หมดอายุ = ค่าตั้งต้น 14 วัน · ยังไม่ถูกยกเลิก', [rowA.length, rowA[0].codeHash.length >= 40, JSON.stringify(rowA).indexOf(codeA1) < 0, 'codeLast2' in rowA[0], Math.round((rowA[0].expiresAt - Date.now()) / 864e5), rowA[0].revokedAt],
      [1, true, true, false, 14, '']);
    const L0 = await capi('line.links.list', { _session: ses, room: RA });
    check('รายการ: มีรหัสที่ใช้งานอยู่ 1 ชุด (ไม่เห็นรหัสจริง ไม่มีเลขท้าย) · ยังไม่มีลิงก์', [L0.ok, L0.data.codes.length, 'codeLast2' in L0.data.codes[0], JSON.stringify(L0.data).indexOf(codeA1) < 0, L0.data.links.length], [true, 1, false, true, 0]);
    r = await capi('line.code.create', { _session: ses, tenancyId: tA.id });
    const codeA2 = r.data.code;
    check('สร้างรหัสใหม่ = ยกเลิกรหัสเก่าของการเข้าพักเดิม (ใช้งานได้ชุดเดียว)', [codes().filter(x => x.tenancyId === tA.id && !x.revokedAt).length, codes().filter(x => x.tenancyId === tA.id).length, codeA2 !== codeA1], [1, 2, true]);
    r = await capi('line.code.create', { _session: ses, tenancyId: tB.id });
    const codeB = r.data.code;
    check('รหัสของแต่ละการเข้าพักไม่ซ้ำกันในรหัสที่ใช้งานอยู่', new Set([codeA2, codeB]).size, 2);
    check('สร้างรหัสให้การเข้าพักที่ไม่มี/จบแล้วไม่ได้', [(await capi('line.code.create', { _session: ses, tenancyId: 'nope' })).ok], [false]);

    /* ---------- ผูกผ่านแชต ---------- */
    const wrongText = cf.app.lineMessage('code_wrong', {});
    let n0 = nReply();
    await say(U1, codeA1);
    check('รหัสเก่า (ถูกยกเลิกแล้ว) → ตอบ "รหัสไม่ถูกต้อง" ทั่วไป ไม่บอกเหตุผล · ไม่มีลิงก์', [nReply() - n0, lastReply() === wrongText, links().length], [1, true, 0]);
    n0 = nReply();
    await say(U1, ' ' + codeA2 + ' ');
    check('รหัสใหม่ (ใส่ช่องว่างหน้า-หลังได้) → ผูกสำเร็จ ตอบข้อความ "ผูกแล้ว" มีเลขห้อง', [nReply() - n0, lastReply().indexOf(RA) >= 0, lastReply() === cf.app.lineMessage('linked', { 'ห้อง': RA })], [1, true, true]);
    let ln = links();
    check('สร้างลิงก์: active · userId · ห้อง · การเข้าพัก · ผู้เช่า · ผูกเมื่อ', [ln.length, ln[0].status, ln[0].userId, ln[0].room, ln[0].tenancyId, ln[0].tenantId === tA.tenantId, !!ln[0].linkedAt, ln[0].by], [1, 'active', U1, RA, tA.id, true, true, 'line']);
    check('ดึงชื่อจาก /v2/bot/profile ใส่ลิงก์', [lcalls('/v2/bot/profile/' + U1).length, links()[0].displayName], [1, 'ผู้เช่าทดสอบ 3b']);
    n0 = nReply();
    await say(U1, codeA2);
    check('ใส่รหัสซ้ำคนเดิม ไม่เพิ่มลิงก์ (หนึ่งบัญชีต่อสายการเข้าพัก)', [links().length, nReply() - n0], [1, 1]);
    await say(U2, codeA2);
    check('คนที่สอง (เช่น ผู้พักร่วม) ใช้รหัสเดิมผูกได้ → การเข้าพักเดียวมีหลายบัญชี', [links().filter(l => l.tenancyId === tA.id && l.status === 'active').length], [2]);
    check('ผู้รับของการเข้าพัก = ลิงก์ active ทั้งสอง', cf.app.lineRecipients(tA.id).map(l => l.userId).sort(), [U1, U2].sort());

    /* ---------- รหัสผิด / จำกัดอัตรา ---------- */
    cf.store.setProp('LINE_RL', '{}');
    n0 = nReply();
    for (let i = 0; i < 5; i++) await say(U3, String(10000000 + i));
    check('ใส่รหัสผิด 5 ครั้ง: ตอบ "รหัสไม่ถูกต้อง" ทุกครั้ง', [nReply() - n0, lastReply() === wrongText], [5, true]);
    n0 = nReply();
    await say(U3, codeB);
    check('ผิดเกิน 5 ครั้งต่อชั่วโมง → เงียบ (แม้ใส่รหัสถูก) ไม่ผูก', [nReply() - n0, links().filter(l => l.userId === U3).length], [0, 0]);
    cf.store.setProp('LINE_RL', '{}');
    for (const t of ['12345', '123456', '1234567', '123456789', 'รหัส 12345678', '๑๒๓๔๕๖๗๘', 'abc12345', '']) await say(U4, t);
    check('ข้อความที่ไม่ใช่ตัวเลข 8 หลักพอดี (รวม OTP 6 หลัก) ไม่ถูกตีเป็นรหัส (ไม่ตอบ ไม่นับผิด)', [nReply() - n0, links().filter(l => l.userId === U4).length], [0, 0]);
    check('รหัสที่หมดอายุไม่ผ่าน (เทียบเวลา)', [!!cf.app.lineBindMatch(codeA2, Date.now()), !!cf.app.lineBindMatch(codeA2, Date.now() + 15 * 864e5)], [true, false]);
    await say(U3, codeB);
    check('ผูกห้อง B ได้หลังรีเซ็ตตัวนับ (คนละการเข้าพัก/ห้อง)', [links().filter(l => l.userId === U3 && l.status === 'active').map(l => l.room)], [[RB]]);

    /* ---------- follow / unfollow ---------- */
    n0 = nReply();
    await lhook([base(U4, { type: 'follow' })]);
    check('follow → ตอบข้อความต้อนรับ (ขอรหัสผูก)', [nReply() - n0, lastReply() === cf.app.lineMessage('welcome', {})], [1, true]);
    await lhook([base(U1, { type: 'unfollow', replyToken: undefined })]);
    check('unfollow → ลิงก์ของคนนั้นเป็น blocked (ไม่ส่ง) · ของคนอื่นไม่กระทบ', [links().filter(l => l.userId === U1).map(l => l.status), links().filter(l => l.userId === U2).map(l => l.status)], [['blocked'], ['active']]);
    check('ผู้รับของการเข้าพักไม่รวมคนที่ blocked', cf.app.lineRecipients(tA.id).map(l => l.userId), [U2]);
    cf.store.setProp('LINE_RL', '{}');
    n0 = nReply();
    await lhook([base(U1, { type: 'follow' })]);
    check('เพิ่มเพื่อนกลับ: ยังไม่ผูกจนกว่าจะใส่รหัส (ยังเป็น blocked)', [links().filter(l => l.userId === U1)[0].status], ['blocked']);
    await say(U1, codeA2);
    check('เพิ่มเพื่อนกลับ + ใส่รหัสถูก → active เดิม (ไม่เพิ่มแถวใหม่)', [links().filter(l => l.userId === U1).map(l => l.status), cf.app.lineRecipients(tA.id).length], [['active'], 2]);
    await lhook([{ type: 'unfollow', mode: 'active', timestamp: 1, source: { type: 'group', groupId: 'Cxx', userId: U2 }, webhookEventId: 'b3-grp' }]);
    check('unfollow จากกลุ่ม ไม่แตะลิงก์', links().filter(l => l.userId === U2)[0].status, 'active');

    /* ---------- ข้อมูลส่วนบุคคล ---------- */
    const lst = await capi('line.links.list', { _session: ses, room: RA });
    check('ADMIN เห็นรายการลิงก์พร้อมชื่อ/userId · กรองตามห้องได้', [lst.ok, lst.data.links.length, lst.data.links.every(l => l.room === RA), lst.data.links.some(l => l.userId === U1)], [true, 2, true, true]);
    const bd = await capi('line.badges', { _session: vses });
    check('ป้ายจำนวนลิงก์: ผู้ดูก็เห็นจำนวน (ห้อง A = 2, ห้อง B = 1) แต่ไม่มี userId/ชื่อ', [bd.ok, bd.data.rooms[RA], bd.data.rooms[RB], JSON.stringify(bd).indexOf(U1) < 0 && JSON.stringify(bd).indexOf('ผู้เช่าทดสอบ 3b') < 0], [true, 2, 1, true]);
    const vroom = await capi('tenancy.listRoom', { _session: vses, room: RA });
    check('หน้าผู้เช่า (ผู้ดู): มีจำนวน LINE ที่ผูก แต่ไม่มี userId/ชื่อ LINE', [vroom.ok, vroom.data.active.lineLinked, JSON.stringify(vroom).indexOf(U1) < 0 && JSON.stringify(vroom).indexOf('ผู้เช่าทดสอบ 3b') < 0], [true, 2, true]);

    /* ---------- เลิกผูกโดยผู้ดูแล / ยกเลิกรหัส ---------- */
    const idU2 = links().filter(l => l.userId === U2)[0].id;
    r = await capi('line.link.unlink', { _session: ses, id: idU2 });
    const u2 = links().filter(l => l.userId === U2)[0];
    check('ผู้ดูแลยกเลิกผูกรายบัญชี → unlinked + เหตุผล + เวลา · คนอื่นยังอยู่', [r.ok, u2.status, u2.unlinkReason, !!u2.unlinkedAt, cf.app.lineRecipients(tA.id).map(l => l.userId)], [true, 'unlinked', 'ผู้ดูแลยกเลิก', true, [U1]]);
    n0 = nReply();
    await say(U2, codeA2);
    check('หลังผู้ดูแลยกเลิกผูก รหัสเดิมของสายนี้ถูกยกเลิกด้วย → คนเดิมผูกกลับเองไม่ได้', [links().filter(l => l.userId === U2).map(l => l.status), !!cf.app.lineBindMatch(codeA2, Date.now()), codes().filter(x => x.tenancyId === tA.id && !x.revokedAt).length, cf.app.lineRecipients(tA.id).length], [['unlinked'], false, 0, 1]);
    r = await capi('line.code.create', { _session: ses, tenancyId: tA.id });
    const codeA3 = r.data.code;
    await say(U2, codeA3);
    check('สร้างรหัสใหม่แล้วผูกใหม่ได้ (แถวใหม่ เก็บประวัติเดิม)', [links().filter(l => l.userId === U2).map(l => l.status).sort(), cf.app.lineRecipients(tA.id).length], [['active', 'unlinked'], 2]);
    r = await capi('line.code.revoke', { _session: ses, tenancyId: tA.id });
    check('ยกเลิกรหัส → ใช้ไม่ได้อีก', [r.ok, r.data.revoked, !!cf.app.lineBindMatch(codeA3, Date.now())], [true, 1, false]);

    /* ---------- สายย้ายห้อง ---------- */
    const rTr = await capi('transfer.confirm', { _session: ses, tenancyId: tA.id, toRoom: RC, moveDate: tIso(0), noElec: true, noWater: true });
    check('ย้ายห้อง A → C สำเร็จ (เตรียมทดสอบสาย)', [rTr.ok, rTr.ok ? rTr.data.transfer.status : rTr.error], [true, 'เสร็จ']);
    const newTn = rTr.ok ? cf.app.readRows('Tenancies').filter(t => t.room === RC && t.status === 'active')[0] : null;
    check('หลังย้ายห้อง: ลิงก์ยัง active (ไม่ต้องแก้ข้อมูล) · ผู้รับของการเข้าพักใหม่ = คนเดิม · ป้ายห้อง = ห้องใหม่', [links().filter(l => l.tenancyId === tA.id && l.status === 'active').length, newTn ? cf.app.lineRecipients(newTn.id).length : -1, (await capi('line.badges', { _session: ses })).data.rooms[RC], (await capi('line.badges', { _session: ses })).data.rooms[RA]], [2, 2, 2, undefined]);
    r = await capi('line.code.create', { _session: ses, tenancyId: newTn && newTn.id });
    const codeC = r.data.code;
    await say(U4, codeC);
    check('ผูกด้วยรหัสของห้องใหม่ → ลิงก์ผูกกับการเข้าพักใหม่ ผู้รับของสายเพิ่มเป็น 3', [r.ok, links().filter(l => l.userId === U4)[0].tenancyId === (newTn && newTn.id), cf.app.lineRecipients(tA.id).length], [true, true, 3]);
    const trId = rTr.ok ? rTr.data.transfer.id : '';
    r = await capi('transfer.cancel', { _session: ses, id: trId, reason: 'ทดสอบยกเลิกการย้ายเพื่อดูลิงก์' });
    check('ยกเลิกการย้ายห้อง → ลิงก์ที่ผูกไว้กับการเข้าพักใหม่ (U4) ย้ายกลับมาที่การเข้าพักเดิม · รหัสที่ใช้อยู่ของห้องใหม่ย้ายตามมา', [r.ok, links().filter(l => l.status === 'active' && (l.tenancyId === tA.id)).length, cf.app.lineRecipients(tA.id).length, links().filter(l => l.userId === U4)[0].tenancyId === tA.id, links().filter(l => l.userId === U4)[0].room === RA, codes().filter(x => x.tenancyId === tA.id && !x.revokedAt && !x.revokedAt).length, !!(cf.app.lineBindMatch(codeC, Date.now()) || {}).tenancyId && cf.app.lineBindMatch(codeC, Date.now()).tenancyId === tA.id], [true, 3, 3, true, true, 1, true]);

    /* ---------- เลิกผูกอัตโนมัติเมื่อย้ายออก ---------- */
    const before = links().filter(l => l.tenancyId === tB.id && l.status === 'active').length;
    r = await capi('tenancy.end', { _session: ses, id: tB.id, moveOutDate: tIso(0), reason: 'ทดสอบเลิกผูก' });
    const lb = links().filter(l => l.tenancyId === tB.id);
    check('จบการเข้าพักที่ไม่มีการย้ายต่อ → ลิงก์เป็น unlinked เหตุผล "ย้ายออก" · รหัสที่ยังเหลือถูกยกเลิก', [r.ok, before, lb.map(l => l.status), lb.map(l => l.unlinkReason), codes().filter(x => x.tenancyId === tB.id && !x.revokedAt).length], [true, 1, ['unlinked'], ['ย้ายออก'], 0]);
    check('การเข้าพักที่จบแล้วไม่มีผู้รับ · สร้างรหัสไม่ได้', [cf.app.lineRecipients(tB.id).length, (await capi('line.code.create', { _session: ses, tenancyId: tB.id })).ok], [0, false]);
    await capi('line.code.create', { _session: ses, tenancyId: tA.id });
    r = await capi('tenancy.end', { _session: ses, id: tA.id, moveOutDate: tIso(0), reason: 'ทดสอบเลิกผูก 2' });
    check('จบการเข้าพัก A (ไม่ย้ายต่อ) → ทุกลิงก์ของ A ที่ active เป็น unlinked', [r.ok, links().filter(l => l.tenancyId === tA.id && l.status === 'active').length, links().filter(l => l.tenancyId === tA.id && l.unlinkReason === 'ย้ายออก').length], [true, 0, 3]);
    check('ไม่มีลิงก์ค้างที่การเข้าพักห้อง C ที่เป็นโมฆะ (ย้ายกลับไปห้อง A แล้ว)', links().filter(l => l.tenancyId === (newTn && newTn.id) && l.status === 'active').length, 0);

    /* ---------- สำรอง ---------- */
    const dump = cf.app.billBackupDump(), dtxt = JSON.stringify(dump);
    check('ไฟล์สำรอง Drive: มีตารางลิงก์/รหัส แต่ userId/ชื่อ/แฮชรหัส ว่าง', [dump.sheets.LineLinks.length > 0, dump.sheets.LineLinks.every(l => l.userId === '' && l.displayName === ''), dump.sheets.LineBindCodes.length > 0, dump.sheets.LineBindCodes.every(c => c.codeHash === ''), [U1, U2, U3, U4].every(u => dtxt.indexOf(u) < 0), dtxt.indexOf('ผู้เช่าทดสอบ 3b') < 0, dump.privacy.LineLinks, dump.privacy.LineBindCodes],
      [true, true, true, true, true, true, 'stripped', 'stripped']);
    {
      const keep = JSON.stringify(links());
      const rs = await capi('backup.import', { _session: ses, data: dump, mode: 'merge' }).catch(() => ({ ok: false }));
      check('กู้ไฟล์สำรองไม่ทับลิงก์/รหัสจริงด้วยแถวที่ถูกลบข้อมูล', [JSON.stringify(links()) === keep, codes().every(c => c.codeHash.length >= 40)], [true, true]);
    }
    {
      const ex = await capi('backup.export', { _session: ses }), xt = JSON.stringify(ex);
      check('ส่งออกด้วยมือ (backup.export): ไม่มี userId/ชื่อ LINE ใน LineLinks/LineMessages · ไม่มี LineBindCodes', [ex.ok, ex.data.sheets.LineLinks.length > 0, ex.data.sheets.LineLinks.every(l => l.userId === '' && l.displayName === ''), ex.data.sheets.LineMessages.every(m => m.userId === '' && m.displayName === ''), 'LineBindCodes' in ex.data.sheets, [U1, U2, U3, U4].every(u => xt.indexOf(u) < 0)], [true, true, true, true, false, true]);
      const csv = await capi('backup.csv', { _session: ses, sheet: 'LineLinks' }), csvB = await capi('backup.csv', { _session: ses, sheet: 'LineBindCodes' });
      check('ส่งออก CSV: LineLinks ไม่มี userId · LineBindCodes ส่งออกไม่ได้', [csv.ok, JSON.stringify(csv).indexOf(U1) < 0, csvB.ok], [true, true, false]);
    }
    {
      const stream = n => new ReadableStream({ start(c) { const chunk = new Uint8Array(65536).fill(120); for (let i = 0; i < n; i += 65536) c.enqueue(chunk); c.close(); } });
      const big = await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'x-line-signature': 'AAAA' }, body: stream(1300000), duplex: 'half' }));
      check('webhook แบบ chunked ไม่มี content-length เกิน 1 MB → 413 (นับไบต์เอง)', big.status, 413);
    }
    {
      cf.store.setProp('LINE_ADMIN_USERS', JSON.stringify([{ userId: 'U' + 'e5'.repeat(16), displayName: 'ผู้ดูแลทดสอบ', addedAt: 'x' }]));
      line.pushMode = 'ok';
      const before = new Set(cfRows('LineMessages').map(m => m.id));
      await Promise.all([capi('line.test', { _session: ses }), capi('line.test', { _session: ses }), capi('line.test', { _session: ses })]); await settle();
      const mine = cfRows('LineMessages').filter(m => !before.has(m.id));
      check('เข้าคิวพร้อมกันหลายคำสั่งระหว่างกำลังส่ง: ไม่มีข้อความตกค้างในคิว (ทุกข้อความถูกส่ง)', [mine.length, mine.filter(m => m.status === 'sent').length], [3, 3]);
      cf.store.setProp('LINE_ADMIN_USERS', '[]');
    }
    check('ตารางผูก LINE ไม่ถูกซิงก์ไป Apps Script', [G("SYNC_SKIP.indexOf('LineLinks') >= 0"), G("SYNC_SKIP.indexOf('LineBindCodes') >= 0"), G("hostSheets_().indexOf('LineLinks') < 0")], [true, true, true]);
    for (const t of cf.app.readRows('Tenancies').filter(t => t.status === 'active' && [RA, RB, RC, RD].includes(t.room))) await capi('tenancy.end', { _session: ses, id: t.id, moveOutDate: tIso(0), reason: 'เก็บกวาดเทสต์ 3b' });
  }


  /* ================================================================ */
  section('18. LINE OA (เฟส 3c) — ลิงก์ดูเอกสารสาธารณะ /d/<token> + ส่งใบแจ้งหนี้ทาง LINE');
  {
    const crypto = require('crypto');
    const ses = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const eses = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
    const vses = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
    const lcalls = (p) => line.calls.filter(c => c.path === p);
    const pushes = () => lcalls('/v2/bot/message/push');
    const lhook = async (events) => {
      const raw = JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events });
      const sig = crypto.createHmac('sha256', line.secret).update(raw).digest('base64');
      await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': sig }, body: raw }));
      await settle();
    };
    let evN = 0;
    const say = (userId, text) => lhook([{ mode: 'active', timestamp: Date.now(), source: { type: 'user', userId }, webhookEventId: 'c3-' + (++evN), deliveryContext: { isRedelivery: false }, replyToken: 'rt-c3-' + evN, type: 'message', message: { id: 'mc' + evN, type: 'text', text } }]);
    const tIso = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
    const U1 = 'U' + 'd1'.repeat(16), U2 = 'U' + 'd2'.repeat(16), U3 = 'U' + 'd3'.repeat(16);
    const MON = '2036-03';
    const act = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room)));
    const free = G('ROOMS').filter(x => !act.has(String(x)));
    const [RA, RB, RC, RD] = free.slice(-4);
    for (const rm of [RA, RB, RC, RD]) { const rr = cf.app.readRows('Rooms').filter(x => String(x.room) === rm)[0]; if (rr) { delete rr._row; await capi('room.save', { _session: ses, record: Object.assign({}, rr, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' }) }); } }
    const mk = async (room, name) => (await capi('tenancy.save', { _session: ses, record: { room, tenant: { name, phone: '0899990000' }, moveInDate: tIso(-40), contractStart: tIso(-40), contractMonths: 12 } })).data.tenancy;
    await capi('line.settings.save', { _session: ses, secret: line.secret, token: line.token });
    cf.store.setProp('LINE_RL', '{}');
    line.pushMode = 'ok'; line.usage = 12; line.quotaType = 'limited'; line.quotaDown = false;
    const tA = await mk(RA, 'ผู้เช่าห้อง A 3c'), tB = await mk(RB, 'ผู้เช่าห้อง B 3c'), tC = await mk(RC, 'ผู้เช่าห้อง C 3c');
    for (const rm of [RA, RB, RC, RD]) await capi('billRoom.save', { _session: ses, rooms: [rm], patch: { rentRoom: 2750, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
    const bind = async (t, uid) => { const c = (await capi('line.code.create', { _session: ses, tenancyId: t.id })).data.code; await say(uid, c); };
    await bind(tA, U1); await bind(tA, U2); await bind(tC, U3);       // ห้อง A ผูก 2 บัญชี · ห้อง B ไม่ผูก · ห้อง C ผูก 1 บัญชี
    check('เตรียมข้อมูล: ผูก LINE ห้อง A 2 บัญชี · ห้อง C 1 บัญชี · ห้อง B ไม่ผูก', [cf.app.lineRecipients(tA.id).length, cf.app.lineRecipients(tB.id).length, cf.app.lineRecipients(tC.id).length], [2, 0, 1]);
    const g0 = await capi('billInv.get', { _session: ses, month: MON });
    const tot0 = {}; g0.data.rooms.forEach(x => { tot0[x.room] = x.total; });
    const iss = async rooms => capi('billInv.issue', { _session: ses, month: MON, rooms, expect: Object.fromEntries(rooms.map(x => [x, tot0[x]])) });
    r = await iss([RA, RB, RC]);
    const invOf = room => cfRows('BillInvoices').filter(x => x.month === MON && x.room === room)[0];
    check('ออกบิลเดือนทดสอบ 3 ห้อง (ห้อง D ไว้เป็นร่าง)', [r.ok, !!invOf(RA).docNo, !!invOf(RC).docNo], [true, true, true]);
    const iA = invOf(RA), iB = invOf(RB), iC = invOf(RC);
    const DAYS = ((cfRows('Settings').filter(x => x.key === 'bill_line_link_days')[0] || {}).value) || '90';

    /* ---------- สิทธิ์ ---------- */
    r = await capi('line.bill.preview', { _session: vses, month: MON });
    check('ผู้ดูส่งบิลทาง LINE ไม่ได้ (preview/send/revoke) · คนไม่ล็อกอินก็ไม่ได้', [r.ok, (await capi('line.bill.send', { _session: vses, month: MON, invoiceIds: [iA.id] })).ok, (await capi('line.bill.preview', { month: MON })).ok, (await capi('line.doclink.revoke', { _session: eses, kind: 'INV', refId: iA.id })).ok], [false, false, false, false]);

    /* ---------- ตรวจรายการก่อนส่ง ---------- */
    r = await capi('line.bill.preview', { _session: eses, month: MON });
    const pv = r.ok && r.data.items;
    const it = room => pv.filter(x => x.room === room)[0] || {};
    check('preview (ผู้แก้ไข): ห้อง A ส่งได้ 2 ผู้รับ · ห้อง C 1 · ห้อง B "ยังไม่ผูก LINE" · รวม 3 ข้อความ · โควตาพอ', [r.ok, it(RA).willSend, it(RA).recipients, it(RC).recipients, it(RB).willSend, it(RB).reason, r.data.messages, r.data.enough], [true, true, 2, 1, false, 'ยังไม่ผูก LINE', 3, true]);
    check('preview: ห้อง D (ยังไม่ออกบิล) ไม่อยู่ในรายการ · ยอดคงเหลือตรงยอดบิล', [!!pv.filter(x => x.room === RD).length, it(RA).remaining, it(RA).total], [false, Math.round(Number(iA.total)), Math.round(Number(iA.total))]);

    /* ---------- โควตาไม่พอ = ปฏิเสธทั้งชุด ---------- */
    line.usage = 299;
    const pq0 = pushes().length;
    r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iA.id, iC.id] });
    check('โควตาเหลือ 1 แต่ต้องใช้ 3 → ปฏิเสธทั้งชุด ไม่มีข้อความเข้าคิว ไม่มีป้ายส่งแล้ว', [r.ok, /โควตา/.test(r.error || ''), pushes().length - pq0, !!invOf(RA).sentAt, cfRows('DocLinks').length], [false, true, 0, false, 0]);
    line.usage = 12;

    /* ---------- ส่งจริง ---------- */
    const p0 = pushes().length;
    r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iA.id, iB.id, iC.id] });
    check('ส่งบิล 3 ห้อง: สำเร็จ · ส่ง 3 ข้อความ (ห้อง A 2 คน + ห้อง C) · ห้อง B ข้าม', [r.ok, r.data && r.data.sent, r.data && r.data.failed, pushes().length - p0, r.data && r.data.skipped.map(x => x.room)], [true, 3, 0, 3, [RB]]);
    const pl = pushes().slice(p0);
    check('ผู้รับถูกคน: U1 U2 (ห้อง A) และ U3 (ห้อง C)', pl.map(x => x.body.to).sort(), [U1, U2, U3].sort());
    const txtA = pl.filter(x => x.body.to === U1)[0].body.messages[0].text;
    const urlA = (/https:\/\/\S+\/d\/([A-Za-z0-9]{32})/.exec(txtA) || [])[0]; let tokA = (/\/d\/([A-Za-z0-9]{32})/.exec(txtA) || [])[1];
    check('ข้อความมีเลขที่บิล ชื่อ ห้อง ยอด และลิงก์ /d/<token 32 ตัว> · ไม่มีคำว่า Horga', [txtA.indexOf(iA.docNo) >= 0, txtA.indexOf('ผู้เช่าห้อง A 3c') >= 0, !!urlA, /\/d\/[A-Za-z0-9]{32}/.test(txtA), /horga/i.test(txtA)], [true, true, true, true, false]);
    check('ผู้รับห้อง A ทั้งสองคนได้ลิงก์เดียวกัน (สร้างลิงก์ต่อบิล ไม่ใช่ต่อคน)', [pl.filter(x => x.body.to === U2)[0].body.messages[0].text === txtA], [true]);
    const dl = cfRows('DocLinks').filter(x => x.refId === iA.id);
    check('ตาราง DocLinks: 1 แถวต่อบิลที่ส่ง · เก็บแฮชไม่ใช่ token · ชนิด INV · หมดอายุตามค่าตั้ง', [cfRows('DocLinks').length, dl.length, dl[0].kind, dl[0].tokenHash !== tokA && !String(dl[0].tokenHash).includes(tokA), Math.abs((Number(dl[0].expiresAt) - Date.now()) / 864e5 - Number(DAYS)) < 1, dl[0].revokedAt], [2, 1, 'INV', true, true, '']);
    check('ป้ายส่งแล้วที่บิล A, C (sentBy = ผู้ส่ง) · บิล B ไม่มีป้าย', [!!invOf(RA).sentAt, invOf(RA).sentBy, !!invOf(RC).sentAt, !!invOf(RB).sentAt], [true, 'editor', true, false]);
    check('ประวัติบิล A: "ส่งบิลทาง LINE" ครั้งเดียว (ไม่ซ้ำตามจำนวนผู้รับ)', [JSON.parse(invOf(RA).history || '[]').filter(h => /ส่งบิลทาง LINE/.test(h.action)).length], [1]);
    check('แถวคิว LineMessages: ชนิด bill · อ้างบิล INV · ส่งแล้ว 3', [cfRows('LineMessages').filter(m => m.kind === 'bill' && m.refKind === 'INV' && m.status === 'sent' && [iA.id, iC.id].includes(m.refId)).length], [3]);

    /* ---------- ข้าม/ส่งซ้ำ ---------- */
    r = await capi('line.bill.preview', { _session: eses, month: MON });
    check('บิลที่ส่งแล้ว: preview ไม่ส่งซ้ำ (เหตุผล "ส่งแล้ว") · ส่ง 0 ข้อความ', [r.data.items.filter(x => x.room === RA)[0].willSend, /ส่งแล้ว/.test(r.data.items.filter(x => x.room === RA)[0].reason), r.data.messages], [false, true, 0]);
    r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iA.id] });
    check('ส่งซ้ำโดยไม่ติ๊ก resend → ปฏิเสธ ไม่มีข้อความเพิ่ม', [r.ok, pushes().length - p0], [false, 3]);
    r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iA.id], resend: true });
    check('ส่งซ้ำ (resend:true): ส่งเพิ่ม 2 ข้อความ · ลิงก์ใหม่ · ลิงก์รอบก่อนเลิกใช้ทันที · ประวัติ "ส่งบิลซ้ำทาง LINE"', [r.ok, pushes().length - p0, cfRows('DocLinks').filter(x => x.refId === iA.id).length, cfRows('DocLinks').filter(x => x.refId === iA.id && !x.revokedAt).length, JSON.parse(invOf(RA).history || '[]').filter(h => /ส่งบิลซ้ำทาง LINE/.test(h.action)).length], [true, 5, 2, 1, 1]);
    const tokA1 = tokA; tokA = (/\/d\/([A-Za-z0-9]{32})/.exec(pushes().slice(-1)[0].body.messages[0].text) || [])[1];
    check('ลิงก์รอบแรกของบิล A ใช้ไม่ได้แล้ว (ตอบเหมือนลิงก์ไม่มีอยู่)', [(await cf.fetch(new Request(CF_ORIGIN + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.9' }, body: JSON.stringify({ action: 'doc.view', token: tokA1 }) }))).status, tokA1 !== tokA], [404, true]);

    /* ---------- หน้าลิงก์สาธารณะ ---------- */
    const getD = tok => cf.fetch(new Request(CF_ORIGIN + '/d/' + tok, { headers: { 'cf-connecting-ip': '198.51.100.7' } }));
    const postD = (body, ip) => cf.fetch(new Request(CF_ORIGIN + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip || '198.51.100.7' }, body: JSON.stringify(body) }));
    let g = await getD(tokA); const gh = await g.text();
    check('GET /d/<token>: 200 หน้าคงที่ · ไม่เก็บแคช · ไม่ส่ง referrer · noindex · CSP เข้ม (img-src data: เท่านั้น)', [g.status, g.headers.get('cache-control'), g.headers.get('referrer-policy'), /noindex/.test(g.headers.get('x-robots-tag') || ''), /default-src 'none'/.test(g.headers.get('content-security-policy')), /img-src data:/.test(g.headers.get('content-security-policy'))], [200, 'no-store', 'no-referrer', true, true, true]);
    check('หน้า /d/ ไม่มีข้อมูลบิลฝังอยู่ในหน้า (ขอผ่าน POST) · ไม่มี token · มีปุ่มพิมพ์/PDF · ใช้ตัววาดเดียวกับหน้าหลัก', [gh.indexOf(iA.docNo) < 0, gh.indexOf(tokA) < 0, /window\.print/.test(gh), /function idocSheetHtml/.test(gh), /\.idoc-sheet\{position:relative/.test(gh), /name="viewport"/.test(gh)], [true, true, true, true, true, true]);
    const dead = await (await getD('nonexistenttoken00000000000000')).status;
    check('GET /d/ ที่รูปแบบไม่ถูกต้อง = 404 ปกติ', [(await cf.fetch(new Request(CF_ORIGIN + '/d/a/b'))).status], [404]);
    r = await postD({ action: 'doc.view', token: tokA }); const j = await r.json();
    const jt = JSON.stringify(j);
    check('POST /d/api doc.view: ได้ข้อมูลบิลฉบับเดียว (เลขที่ ห้อง ชื่อ ยอด คงเหลือ) + QR พร้อมเพย์ + บัญชี', [r.status, j.ok, j.data.bill.docNo, j.data.bill.room, j.data.bill.tenant, j.data.bill.remainingSatang, !!(j.data.bill.pay && j.data.bill.pay.mode)], [200, true, iA.docNo, RA, 'ผู้เช่าห้อง A 3c', Math.round(Number(iA.total)), true]);
    check('ข้อมูลสาธารณะไม่มีเบอร์โทร ไม่มีผู้เช่า/ห้องอื่น ไม่มีรหัสภายใน (tenancyId/sentAt/key)', [jt.indexOf('0899990000') < 0, jt.indexOf('ผู้เช่าห้อง B 3c') < 0, jt.indexOf('ผู้เช่าห้อง C 3c') < 0, jt.indexOf(iA.tenancyId) < 0, jt.indexOf(U1) < 0, 'sentAt' in j.data.bill, 'tenancyId' in j.data.bill], [true, true, true, true, true, false, false]);
    check('รูป (โลโก้/ลายเซ็น/QR) ถ้ามี เป็น data URL ทั้งหมด', [Object.values(j.data.images || {}).every(v => /^data:image\//.test(v))], [true]);
    check('นับการเปิดดู: views เพิ่ม · มีเวลาเปิดล่าสุด', [Number(cfRows('DocLinks').filter(x => x.refId === iA.id && x.kind === 'INV').sort((a, b) => b.views - a.views)[0].views) >= 1, !!cfRows('DocLinks').filter(x => x.views > 0)[0].lastViewAt], [true, true]);
    check('action อื่นนอกจาก doc.view ใช้ไม่ได้ (เช่น billInv.get, auth.login, doc.list)', [(await (await postD({ action: 'billInv.get', token: tokA, month: MON })).status), (await (await postD({ action: 'auth.login', token: tokA })).status), (await (await postD({ action: 'doc.list', token: tokA })).status)], [404, 404, 404]);

    /* ---------- ลิงก์ที่ใช้ไม่ได้ ตอบเหมือนกันหมด ---------- */
    const deadBody = async (body, ip) => { const x = await postD(body, ip || '198.51.100.8'); return x.status + '|' + (await x.text()); };
    const unknown = await deadBody({ action: 'doc.view', token: 'Zz9' + 'x'.repeat(29) });
    const badShape = await deadBody({ action: 'doc.view', token: 'bad token!' });
    check('token ไม่มีอยู่/รูปแบบผิด → 404 ข้อความทั่วไป "ลิงก์นี้ใช้ไม่ได้แล้ว" เหมือนกัน', [unknown.split('|')[0], unknown === badShape, /ลิงก์นี้ใช้ไม่ได้แล้ว/.test(unknown)], ['404', true, true]);
    // หมดอายุ
    r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iC.id], resend: true });
    const tokC = (/\/d\/([A-Za-z0-9]{32})/.exec(pushes().slice(-1)[0].body.messages[0].text) || [])[1];
    check('ลิงก์ห้อง C ใช้ได้ก่อนหมดอายุ', [(await postD({ action: 'doc.view', token: tokC })).status], [200]);
    { const grid = cf.store.loadSheet('DocLinks'); const col = G("SCHEMA['DocLinks'].map(function(c){return c.key;}).indexOf('expiresAt')"); const ix = G("SCHEMA['DocLinks'].map(function(c){return c.key;}).indexOf('refId')");
      cf.store.touchSheet('DocLinks'); grid.forEach(row => { if (row && row[ix] === iC.id) row[col] = Date.now() - 1000; }); cf.store.flush(); }
    const expired = await deadBody({ action: 'doc.view', token: tokC });
    check('ลิงก์หมดอายุ → ตอบเหมือนลิงก์ไม่มีอยู่ทุกไบต์', [expired === unknown], [true]);
    // ยกเลิกลิงก์ (ผู้ดูแล)
    r = await capi('line.doclink.revoke', { _session: ses, kind: 'INV', refId: iA.id });
    check('ผู้ดูแลยกเลิกลิงก์ของบิล A: ยกเลิกลิงก์ล่าสุดที่ยังใช้ได้ 1 ลิงก์ (ลิงก์รอบก่อนถูกเลิกไปแล้วตอนส่งรอบใหม่)', [r.ok, r.data && r.data.revoked, cfRows('DocLinks').filter(x => x.refId === iA.id && x.revokedAt).length], [true, 1, 2]);
    check('ลิงก์ที่ถูกยกเลิก → ตอบเหมือนลิงก์ไม่มีอยู่', [await deadBody({ action: 'doc.view', token: tokA }) === unknown], [true]);
    // บิลยกเลิก / กลับเป็นร่าง
    await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iC.id], resend: true });
    const tokC2 = (/\/d\/([A-Za-z0-9]{32})/.exec(pushes().slice(-1)[0].body.messages[0].text) || [])[1];
    check('ลิงก์ใหม่ของบิล C ใช้ได้', [(await postD({ action: 'doc.view', token: tokC2 })).status], [200]);
    r = await capi('billInv.cancel', { _session: ses, id: iC.id, reason: 'ทดสอบ 3c' });
    check('ยกเลิกบิล C แล้ว ลิงก์ที่ส่งไปแล้วใช้ไม่ได้ ตอบเหมือนลิงก์ไม่มีอยู่', [r.ok, await deadBody({ action: 'doc.view', token: tokC2 }) === unknown], [true, true]);
    r = await capi('line.bill.preview', { _session: eses, month: MON });
    check('preview: บิลที่ยกเลิกแล้วส่งไม่ได้ (เหตุผล "ยกเลิกแล้ว")', [r.data.items.filter(x => x.room === RC)[0].willSend, r.data.items.filter(x => x.room === RC)[0].reason], [false, 'ยกเลิกแล้ว']);

    /* ---------- จำกัดอัตรา ---------- */
    G('DOC_RATE_ = {}');
    let last = 0; for (let i = 0; i < 22; i++) last = (await postD({ action: 'doc.view', token: 'Rl' + String(i).padStart(2, '0') + 'y'.repeat(28) }, '203.0.113.99')).status;
    check('เดา token ผิดเกิน 20 ครั้ง/10 นาทีจาก IP เดียว → 429 · IP อื่นยังใช้ได้', [last, (await postD({ action: 'doc.view', token: tokA }, '203.0.113.5')).status], [429, 404]);
    G('DOC_RATE_ = {}');

    /* ---------- ห้องที่ผู้เช่าไม่ตรง / บิลเก่าไม่มี tenancyId ---------- */
    {
      // บิลเก่า (ไม่มี tenancyId) ของห้อง D: ผู้เช่าปัจจุบันชื่อตรง → ส่งได้ · ชื่อไม่ตรง → ส่งไม่ได้
      const tD = await mk(RD, 'ผู้เช่าห้อง D 3c');
      await bind(tD, 'U' + 'd4'.repeat(16));
      await capi('billRoom.save', { _session: ses, rooms: [RD], patch: { rentRoom: 2750, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
      const gD = await capi('billInv.get', { _session: ses, month: MON });
      await capi('billInv.issue', { _session: ses, month: MON, rooms: [RD], expect: { [RD]: gD.data.rooms.filter(x => x.room === RD)[0].total } });
      const iD = invOf(RD);
      const rowsBefore = cf.store.loadSheet('BillInvoices'); const hdr = G("SCHEMA['BillInvoices'].map(function(c){return c.key;})");
      const setCell = (key, val) => { const grid = cf.store.loadSheet('BillInvoices'); cf.store.touchSheet('BillInvoices'); grid.forEach(row => { if (row && row[hdr.indexOf('id')] === iD.id) row[hdr.indexOf(key)] = val; }); cf.store.flush(); };
      setCell('tenancyId', '');
      r = await capi('line.bill.preview', { _session: eses, month: MON });
      const d1 = r.data.items.filter(x => x.room === RD)[0];
      check('บิลเก่าไม่มี tenancyId + ผู้เช่าปัจจุบันชื่อตรงกับในบิล → ใช้การเข้าพักปัจจุบันของห้อง ส่งได้', [d1.willSend, d1.recipients, d1.tenancyId], [true, 1, tD.id]);
      setCell('tenant', 'คนอื่นที่ไม่ใช่ผู้เช่าปัจจุบัน');
      r = await capi('line.bill.preview', { _session: eses, month: MON });
      const d2 = r.data.items.filter(x => x.room === RD)[0];
      check('บิลเก่าไม่มี tenancyId + ชื่อผู้เช่าในบิลไม่ตรงกับผู้เช่าปัจจุบัน → ส่งไม่ได้ (ไม่ส่งผิดคน)', [d2.willSend, d2.canSend, /ไม่ตรง/.test(d2.reason)], [false, false, true]);
      r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [iD.id] });
      check('ส่งบิลที่ไม่ตรงกับผู้เช่าปัจจุบันตรง ๆ → ปฏิเสธ ไม่มีข้อความออก', [r.ok, pushes().filter(x => x.body.to === 'U' + 'd4'.repeat(16)).length], [false, 0]);
    }

    /* ---------- ผ่านเว็บบิลค่าเช่า (m-corner-rent) ---------- */
    {
      const rentWorker = (await import(require('url').pathToFileURL(path.join(ROOT, 'rent', 'server.mjs')).href)).default;
      const RENT = 'https://rent.example.workers.dev';
      const env = { MAIN: { fetch: x => cf.fetch(x) }, MAIN_ORIGIN: CF_ORIGIN };
      const rr = await rentWorker.fetch(new Request(RENT + '/d/' + tokA, { headers: { 'cf-connecting-ip': '198.51.100.20' } }), env);
      const rp = await rentWorker.fetch(new Request(RENT + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.20' }, body: JSON.stringify({ action: 'doc.view', token: 'Zz9' + 'x'.repeat(29) }) }), env);
      check('เว็บบิลค่าเช่าส่งต่อ /d/<token> และ /d/api ไปตัวหลัก (หน้าเดียวกัน ตอบลิงก์เสียเหมือนกัน)', [rr.status, (await rr.text()).indexOf('doc.view') > 0, rp.status, /ลิงก์นี้ใช้ไม่ได้แล้ว/.test(await rp.text())], [200, true, 404, true]);
      check('เว็บบิลค่าเช่าไม่ส่งต่อเส้นทางอื่นใต้ /d', [(await rentWorker.fetch(new Request(RENT + '/d/' + tokA + '/x'), env)).status, (await rentWorker.fetch(new Request(RENT + '/d/'), env)).status, (await rentWorker.fetch(new Request(RENT + '/d/other', { method: 'POST', body: '{}' }), env)).status].every(s => s !== 200), true);
    }

    /* ---------- สำรอง/ส่งออก ---------- */
    {
      const ex = await capi('backup.export', { _session: ses });
      const exs = JSON.stringify(ex);
      check('ส่งออก/สำรอง: ไม่มีแฮช token ของ DocLinks (ไม่ส่งออก/ตัดค่า)', [cfRows('DocLinks').length > 0, cfRows('DocLinks').some(x => exs.indexOf(String(x.tokenHash)) >= 0)], [true, false]);
      check('DocLinks ไม่ซิงก์ไป Apps Script', [G("SYNC_SKIP.indexOf('DocLinks') >= 0"), G("hostSheets_().indexOf('DocLinks') < 0")], [true, true]);
    }

    for (const t of cf.app.readRows('Tenancies').filter(t => t.status === 'active' && [RA, RB, RC, RD].includes(t.room))) await capi('tenancy.end', { _session: ses, id: t.id, moveOutDate: tIso(0), reason: 'ทดสอบ 3c' });
    line.calls.length = 0;
  }

  /* ================================================================ */
  section('19. LINE OA (เฟส 3d) — ใบเสร็จอัตโนมัติ · เตือนรายวัน · ลิงก์ใบเสร็จ /d/ · ตัวกันเดารหัส · หน้าจอจริง');
  {
    const crypto = require('crypto');
    const ses = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const eses = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
    const lcalls = (p) => line.calls.filter(c => c.path === p);
    const pushes = () => lcalls('/v2/bot/message/push');
    const lhook = async (events) => {
      const raw = JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events });
      const sig = crypto.createHmac('sha256', line.secret).update(raw).digest('base64');
      await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': sig }, body: raw }));
      await settle();
    };
    let evN = 0;
    const say = (userId, text) => lhook([{ mode: 'active', timestamp: Date.now(), source: { type: 'user', userId }, webhookEventId: 'd3-' + (++evN), deliveryContext: { isRedelivery: false }, replyToken: 'rt-d3-' + evN, type: 'message', message: { id: 'md' + evN, type: 'text', text } }]);
    const tIso = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
    const U1 = 'U' + 'f1'.repeat(16), U2 = 'U' + 'f2'.repeat(16), U3 = 'U' + 'f3'.repeat(16);
    const MON = '2036-04';
    const act = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room)));
    const free = G('ROOMS').filter(x => !act.has(String(x)));
    const [R1, R2, R3, R4] = free.slice(-4);
    for (const rm of [R1, R2, R3, R4]) { const rr = cf.app.readRows('Rooms').filter(x => String(x.room) === rm)[0]; if (rr) { delete rr._row; await capi('room.save', { _session: ses, record: Object.assign({}, rr, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' }) }); } }
    const mk = async (room, name) => (await capi('tenancy.save', { _session: ses, record: { room, tenant: { name, phone: '0899990000' }, moveInDate: tIso(-40), contractStart: tIso(-40), contractMonths: 12, depositSatang: 100000 } })).data.tenancy;
    const setLine = (k, v) => capi('billBuilding.save', { _session: ses, values: { [k]: v } });
    await capi('line.settings.save', { _session: ses, secret: line.secret, token: line.token });
    cf.store.setProp('LINE_RL', '{}');
    line.pushMode = 'ok'; line.usage = 12; line.quotaType = 'limited'; line.quotaDown = false;
    cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 12, err: '', fetchedAt: Date.now() }));
    const t1 = await mk(R1, 'ผู้เช่าห้อง 1 3d'), t2 = await mk(R2, 'ผู้เช่าห้อง 2 3d'), t3 = await mk(R3, 'ผู้เช่าห้อง 3 3d'), t4 = await mk(R4, 'ผู้เช่าห้อง 4 3d');
    const bind = async (t, uid) => { const c = (await capi('line.code.create', { _session: ses, tenancyId: t.id })).data.code; await say(uid, c); };
    await bind(t1, U1); await bind(t2, U2); await bind(t3, U3);
    check('เตรียมข้อมูล: ผูก LINE ห้อง 1-3 · ห้อง 4 ไม่ผูก', [cf.app.lineRecipients(t1.id).length, cf.app.lineRecipients(t2.id).length, cf.app.lineRecipients(t3.id).length, cf.app.lineRecipients(t4.id).length], [1, 1, 1, 0]);
    for (const rm of [R1, R2, R3, R4]) await capi('billRoom.save', { _session: ses, rooms: [rm], patch: { rentRoom: 2750, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
    const g0 = await capi('billInv.get', { _session: ses, month: MON });
    const tot0 = {}; g0.data.rooms.forEach(x => { tot0[x.room] = x.total; });
    r = await capi('billInv.issue', { _session: ses, month: MON, rooms: [R1, R2, R4], expect: { [R1]: tot0[R1], [R2]: tot0[R2], [R4]: tot0[R4] } });
    const invOf = room => cfRows('BillInvoices').filter(x => x.month === MON && x.room === room)[0];
    check('ออกบิลเดือนทดสอบ ห้อง 1 2 4', [r.ok, !!invOf(R1).docNo, !!invOf(R4).docNo], [true, true, true]);
    const msgs = () => cfRows('LineMessages');
    const tokOf = text => (/\/d\/([A-Za-z0-9]{32})/.exec(text || '') || [])[1];
    const postD = (body, ip) => cf.fetch(new Request(CF_ORIGIN + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': ip || '198.51.100.31' }, body: JSON.stringify(body) }));
    const lastTo = uid => { const a = pushes().filter(x => x.body.to === uid); return a.length ? a[a.length - 1].body.messages[0].text : ''; };

    /* ---------- ตัวกันเดารหัส (แก้ผลตรวจ 3b) ---------- */
    {
      cf.store.setProp('LINE_RL', '{}');
      const n0 = lcalls('/v2/bot/message/reply').length;
      await say('U' + 'a0'.repeat(16), '123456'); await say('U' + 'a0'.repeat(16), '1234567'); await say('U' + 'a0'.repeat(16), '123456789');
      check('ข้อความตัวเลข 6/7/9 หลัก (เช่น OTP) ไม่ถูกตีเป็นรหัสผูก: ไม่ตอบ ไม่นับผิด', [lcalls('/v2/bot/message/reply').length - n0, cf.store.getProp('LINE_RL')], [0, '{}']);
      for (let i = 0; i < 30; i++) await say('U' + String(i).padStart(2, '0') + 'b0'.repeat(15), String(20000000 + i));
      const gd = (await capi('line.settings.get', { _session: ses })).data.bindGuard;
      check('รหัสผิดรวมทุกคน 30 ครั้ง/ชั่วโมง → ตัวกันบล็อกทั้งหมด · แจ้งเตือนในหน้า LINE', [gd.blocked, gd.n >= 30], [true, true]);
      const c4 = (await capi('line.code.create', { _session: ses, tenancyId: t4.id })).data.code;
      const nr = lcalls('/v2/bot/message/reply').length;
      await say('U' + 'c9'.repeat(16), c4);
      check('ระหว่างถูกบล็อก ใส่รหัสถูกก็เมินเงียบ ๆ ไม่ผูก ไม่ตอบ', [lcalls('/v2/bot/message/reply').length - nr, cfRows('LineLinks').filter(l => l.userId === 'U' + 'c9'.repeat(16)).length], [0, 0]);
      await capi('line.code.revoke', { _session: ses, tenancyId: t4.id });
      // ตัดเฉพาะรายการที่หมดอายุ: รายการที่ยังบล็อกอยู่ต้องไม่หาย (เดิมตัดเหลือ 200 ล่าสุด)
      const big = {}; for (let i = 0; i < 260; i++) big['Ufill' + i] = { n: 5, since: Date.now() - 60000 }; big['Uold'] = { n: 5, since: Date.now() - 4000000 };
      cf.store.setProp('LINE_RL', JSON.stringify(big));
      await say('U' + 'd9'.repeat(16), '30000001');
      const rl = JSON.parse(cf.store.getProp('LINE_RL'));
      check('LINE_RL ตัดเฉพาะรายการหมดอายุ: 260 รายการที่ยังบล็อกอยู่ไม่ถูกทิ้ง · รายการเก่าเกิน 1 ชม. ถูกตัด', [Object.keys(rl).filter(k => k.startsWith('Ufill')).length, 'Uold' in rl], [260, false]);
      cf.store.setProp('LINE_RL', '{}');
    }

    /* ---------- ใบเสร็จอัตโนมัติ ---------- */
    const p0 = pushes().length;
    await capi('movein.draft.save', { _session: ses, record: { tenancyId: t1.id, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 100000 }] } });
    await capi('movein.draft.save', { _session: ses, record: { tenancyId: t1.id, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 320000 }] } });
    const mi = kind => cfRows('MoveInReceipts').filter(x => x.tenancyId === t1.id && x.kind === kind)[0];
    check('ร่างใบ (ยังไม่ยืนยัน) ไม่ส่งอะไรทาง LINE', pushes().length - p0, 0);
    for (const k of ['RD', 'RI']) { const d = mi(k); await capi('movein.confirm', { _session: ses, id: d.id, payDate: tIso(0), channel: 'เงินสด', expectUpdatedAt: d.updatedAt }); }
    const rcvMsgs = msgs().filter(m => m.kind === 'receipt' && m.tenancyId === t1.id);
    check('ยืนยัน RD + RI → ใส่คิวใบเสร็จ 2 ข้อความถึงผู้เช่าห้อง 1 · ส่งแล้ว · อ้างใบ (RD/RI) · by = auto', [rcvMsgs.length, rcvMsgs.map(m => m.refKind).sort(), rcvMsgs.map(m => m.status), rcvMsgs.map(m => m.by), pushes().length - p0], [2, ['RD', 'RI'], ['sent', 'sent'], ['auto', 'auto'], 2]);
    const txtRI = pushes().slice(p0).map(x => x.body.messages[0].text).filter(x => x.indexOf(mi('RI').docNo) >= 0)[0] || '';
    check('ข้อความใบเสร็จมีเลขที่ ยอด ชื่อ ห้อง ลิงก์ /d/ · ไม่มีคำว่า Horga', [txtRI.indexOf(mi('RI').docNo) >= 0, txtRI.indexOf('3,200') >= 0, txtRI.indexOf('ผู้เช่าห้อง 1 3d') >= 0, !!tokOf(txtRI), /horga/i.test(txtRI)], [true, true, true, true, false]);
    const tokRI = tokOf(txtRI), tokRD = tokOf(pushes().slice(p0).map(x => x.body.messages[0].text).filter(x => x.indexOf(mi('RD').docNo) >= 0)[0]);
    let jv = await (await postD({ action: 'doc.view', token: tokRI })).json();
    check('ลิงก์ใบเสร็จ RI เปิดได้ใน /d/: ชนิด RI · เลขที่ · ห้อง · รายการ · ไม่มีเบอร์/รหัสภายใน', [jv.ok, jv.data.kind, jv.data.bill.docNo, jv.data.bill.roomNo, jv.data.bill.lines.length, JSON.stringify(jv).indexOf('0899990000') < 0, JSON.stringify(jv).indexOf(t1.id) < 0], [true, 'RI', mi('RI').docNo, R1, 1, true, true]);
    jv = await (await postD({ action: 'doc.view', token: tokRD })).json();
    check('ลิงก์ใบเงินประกัน RD เปิดได้', [jv.ok, jv.data.kind, jv.data.bill.docNo], [true, 'RD', mi('RD').docNo]);

    // RC
    const q0 = pushes().length;
    r = await capi('billPay.record', { _session: ses, room: R2, payDate: tIso(0), amount: invOf(R2) ? Number(invOf(R2).total) : 2750, channel: 'เงินสด', confirm: true });
    const rcRow = cfRows('BillPayments').filter(x => x.room === R2 && x.docNo)[0];
    const rcMsg = msgs().filter(m => m.kind === 'receipt' && m.refKind === 'RC' && m.refId === (rcRow && rcRow.id));
    check('รับเงิน (RC) → ใบเสร็จถึงผู้เช่าห้อง 2 ทันทีหลังบันทึก', [r.ok, rcMsg.length, rcMsg[0] && rcMsg[0].status, pushes().length - q0, (pushes()[pushes().length - 1] || { body: {} }).body.to], [true, 1, 'sent', 1, U2]);
    const tokRC = tokOf(lastTo(U2));
    jv = await (await postD({ action: 'doc.view', token: tokRC })).json();
    check('ลิงก์ RC เปิดได้ใน /d/ (ชนิด RC · เลขที่ · ยอด) · ไม่มีรหัสบิลภายใน', [jv.ok, jv.data.kind, jv.data.bill.docNo, jv.data.bill.amount, JSON.stringify(jv.data.bill.allocations).indexOf('invId') < 0], [true, 'RC', rcRow.docNo, Math.round(Number(rcRow.amount)), true]);
    r = await capi('billPay.cancel', { _session: ses, id: rcRow.id, reason: 'ทดสอบ 3d ยกเลิกใบเสร็จ' });
    const rcDead = await postD({ action: 'doc.view', token: tokRC });
    check('ยกเลิกใบเสร็จ RC → ลิงก์ถูกยกเลิก (revokedAt) และเปิดไม่ได้ (404)', [r.ok, cfRows('DocLinks').filter(x => x.refId === rcRow.id).every(x => !!x.revokedAt), rcDead.status], [true, true, 404]);

    // RO (การเข้าพักจบแล้ว ลิงก์ LINE ถูกเลิก — ต้องยังส่งใบ RO ให้ผู้รับที่จดไว้ก่อนจบ)
    const o0 = pushes().length;
    r = await capi('moveout.draft.save', { _session: ses, tenancyId: t3.id, mode: 'normal', moveOutDate: tIso(0), lines: [] });
    const roId = r.ok && (r.data.receipt || r.data).id;
    r = await capi('moveout.confirm', { _session: ses, id: roId, payDate: tIso(0) });
    const roMsg = msgs().filter(m => m.kind === 'receipt' && m.refKind === 'RO');
    check('ยืนยันใบย้ายออก RO → ส่งถึงผู้เช่าที่ผูกไว้ก่อนจบการเข้าพัก (แม้ลิงก์ถูกเลิกหลังจากนั้น)', [r.ok, roMsg.length, roMsg[0] && roMsg[0].userId === U3, cfRows('LineLinks').filter(l => l.tenancyId === t3.id).map(l => l.status), pushes().length - o0], [true, 1, true, ['unlinked'], 1]);
    const tokRO = tokOf(lastTo(U3));
    jv = await (await postD({ action: 'doc.view', token: tokRO })).json();
    check('ลิงก์ RO เปิดได้ใน /d/ (ชนิด RO · มีสรุปเงินประกัน)', [jv.ok, jv.data.kind, !!jv.data.bill.roInfo], [true, 'RO', true]);

    // ปิดใบเสร็จอัตโนมัติ / โควตาเต็ม / ห้องไม่ผูก
    await setLine('bill_line_auto_receipt', '0');
    const z0 = pushes().length, zc = msgs().length;
    await capi('billPay.record', { _session: ses, room: R4, payDate: tIso(0), amount: 1000, channel: 'เงินสด', confirm: true });
    check('ปิด "ส่งใบเสร็จอัตโนมัติ" → รับเงินแล้วไม่ส่งอะไร ไม่มีแถวในคิว', [pushes().length - z0, msgs().length - zc], [0, 0]);
    await setLine('bill_line_auto_receipt', '1');
    await capi('billPay.record', { _session: ses, room: R4, payDate: tIso(0), amount: 1000, channel: 'เงินสด', confirm: true });
    check('ห้องที่ไม่ได้ผูก LINE → ไม่มีข้อความ ไม่มีแถวในคิว (ไม่ทำให้รับเงินล้ม)', [pushes().length - z0, msgs().length - zc], [0, 0]);
    cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 300, err: '', fetchedAt: Date.now() }));
    const y0 = pushes().length;
    await capi('billPay.record', { _session: ses, room: R2, payDate: tIso(0), amount: 500, channel: 'เงินสด', confirm: true });
    const skip = msgs().filter(m => m.kind === 'receipt' && m.status === 'skipped');
    check('โควตาเต็ม → ไม่ส่ง · บันทึกแถว "ข้าม" เหตุผลโควตาเต็ม · รับเงินสำเร็จ', [pushes().length - y0, skip.length, skip[0] && skip[0].error], [0, 1, 'โควตาเต็ม']);
    cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 12, err: '', fetchedAt: Date.now() }));

    /* ---------- กันกดส่งซ้ำ (แก้ผลตรวจ 3c) ---------- */
    {
      const ii = invOf(R1);
      // จำลองข้อความของบิลที่ยังค้างในคิว (กำลังลองส่งใหม่)
      cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 12, err: '', fetchedAt: Date.now() }));
      line.pushMode = '500';
      r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [ii.id] });
      const q = msgs().filter(m => m.kind === 'bill' && m.refId === ii.id);
      check('ส่งบิลตอน LINE ขัดข้อง → ข้อความค้างคิว (รอลองใหม่) · ยังไม่มีป้ายส่งแล้ว', [r.ok, q.map(m => m.status), !!invOf(R1).sentAt], [true, ['queued'], false]);
      r = await capi('line.bill.preview', { _session: eses, month: MON });
      const it1 = r.data.items.filter(x => x.room === R1)[0];
      check('บิลที่ยังมีข้อความรอส่ง = "กำลังส่ง": ไม่ส่งซ้ำ (เว้นแต่ resend) · นับในโควตาที่รออยู่', [it1.willSend, it1.sending, /กำลังส่ง/.test(it1.reason)], [false, true, true]);
      r = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [ii.id] });
      check('กดส่งซ้ำระหว่างรอคิว → ปฏิเสธ ไม่เพิ่มข้อความ', [r.ok, msgs().filter(m => m.kind === 'bill' && m.refId === ii.id).length], [false, 1]);
      line.pushMode = 'ok';
      await cf.deliverLine({ now: Date.now() + 3600000 });
      await settle();
      check('LINE กลับมาปกติ → ข้อความที่ค้างส่งสำเร็จ · ป้ายส่งแล้ว', [msgs().filter(m => m.kind === 'bill' && m.refId === ii.id).map(m => m.status), !!invOf(R1).sentAt], [['sent'], true]);
    }
    {
      const ii = invOf(R2);
      line.pushMode = 'ok';
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [ii.id], resend: true });
      const tA = tokOf(lastTo(U2));
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [ii.id], resend: true });
      const tB = tokOf(lastTo(U2));
      check('ส่งบิลรอบใหม่: ลิงก์เก่าตาย (404) ลิงก์ล่าสุดใช้ได้', [tA !== tB, (await postD({ action: 'doc.view', token: tA }, '198.51.100.40')).status, (await postD({ action: 'doc.view', token: tB }, '198.51.100.40')).status, cfRows('DocLinks').filter(x => x.refId === ii.id && !x.revokedAt).length], [true, 404, 200, 1]);
    }

    /* ---------- เตือนรายวัน (นาฬิกาปลอม) ---------- */
    {
      const inv1 = invOf(R1), inv2 = invOf(R2), inv4 = invOf(R4);
      const due = inv1.dueDate;
      const thMs = (iso, hour) => Date.parse(iso + 'T00:00:00Z') - 7 * 3600000 + hour * 3600000;
      const dayAdd = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
      const runAt = async (iso, hour, extra) => { const rr = cf.app.lineRemindRun(Object.assign({ nowMs: thMs(iso, hour) }, extra || {})); cf.commit(); await cf.deliverLine(); await settle(); return rr; };
      const kinds = () => msgs().filter(m => /^remind_/.test(m.kind));
      // ห้อง 2: จ่ายครบแล้ว (RC ที่ยกเลิกไปแล้ว → รับใหม่เต็มยอด) ห้อง 4: ไม่ผูก LINE · ห้อง 1: เคยส่งแล้ว ยังค้าง
      await capi('billPay.record', { _session: ses, room: R2, payDate: tIso(0), amount: Number(inv2.total), channel: 'เงินสด', confirm: true });
      check('มีบิลทดสอบ: ห้อง 1 ส่งแล้ว+ค้าง · ห้อง 2 ส่งแล้ว+จ่ายครบ · ห้อง 4 ไม่ผูก LINE/ไม่เคยส่ง', [!!invOf(R1).sentAt, !!invOf(R2).sentAt, !!invOf(R4).sentAt, !!due], [true, true, false, true]);
      const bday = dayAdd(due, -3), aday = dayAdd(due, 1);
      let rr = await runAt(bday, 8);
      check('ก่อนชั่วโมงที่ตั้ง (ตี 8 < 9 โมง) → ยังไม่ทำงาน', [rr.ran, kinds().length], [false, 0]);
      const k0 = pushes().length;
      rr = await runAt(bday, 9);
      check('วันครบกำหนด −3 เวลา 9 โมง → เตือนก่อนครบกำหนดเฉพาะห้อง 1 (ห้อง 2 จ่ายครบ · ห้อง 4 ไม่เคยส่ง/ไม่ผูก)', [rr.ran, kinds().map(m => m.kind + ':' + m.room + ':' + m.status)], [true, ['remind_before:' + R1 + ':sent']]);
      const kt = lastTo(U1);
      check('ข้อความเตือนมีเลขที่ ยอดคงเหลือ วันครบกำหนด และลิงก์ใหม่ที่เปิดได้', [kt.indexOf(inv1.docNo) >= 0, !!tokOf(kt), (await postD({ action: 'doc.view', token: tokOf(kt) }, '198.51.100.41')).status, pushes().length - k0], [true, true, 200, 1]);
      rr = await runAt(bday, 15);
      check('รันซ้ำวันเดียวกัน → ไม่ซ้ำ (kind, ใบ, วัน) · ไม่ส่งเพิ่ม', [kinds().length, pushes().length - k0], [1, 1]);
      rr = await runAt(dayAdd(due, -2), 10); rr = await runAt(dayAdd(due, -1), 10);
      check('วันอื่นที่ไม่ตรงกฎ (−2, −1) ไม่ส่ง', kinds().length, 1);
      rr = await runAt(aday, 9);
      check('วันครบกำหนด +1 → เตือนหลังครบกำหนดห้อง 1', kinds().map(m => m.kind + ':' + m.status).sort(), ['remind_after:sent', 'remind_before:sent']);
      rr = await runAt(dayAdd(due, 2), 9); rr = await runAt(dayAdd(due, 5), 9);
      check('ไม่ย้อนส่งวันที่พลาด (+2, +5 ไม่มีอะไรออก)', kinds().length, 2);
      await setLine('bill_line_remind_before_on', '0');
      const before = kinds().length;
      rr = await runAt(bday, 11, {});
      check('ปิดเตือนก่อนครบกำหนด → ไม่ส่งแม้ถึงวัน', kinds().length - before, 0);
      await setLine('bill_line_remind_before_on', '1');
      // จ่ายแล้วหลังส่งบิล → ไม่เตือน
      await capi('billPay.record', { _session: ses, room: R1, payDate: tIso(0), amount: Number(inv1.total), channel: 'เงินสด', confirm: true });
      const bday2 = dayAdd(due, -2); await setLine('bill_line_remind_before_days', '2');
      const b2 = kinds().length;
      rr = await runAt(bday2, 9);
      check('ชำระครบแล้ว → ไม่เตือน', kinds().length - b2, 0);
      // โควตาเต็ม → บันทึกข้าม
      await capi('billPay.cancel', { _session: ses, id: cfRows('BillPayments').filter(x => x.room === R1 && x.status === 'ยืนยันแล้ว' && Number(x.amount) === Number(inv1.total))[0].id, reason: 'ทดสอบ 3d เตือนโควตา' });
      cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 300, err: '', fetchedAt: Date.now() }));
      const sk0 = pushes().length;
      rr = await runAt(bday2, 10);
      const sk = kinds().filter(m => m.status === 'skipped');
      check('โควตาเต็ม → เตือนไม่ส่ง บันทึกแถว "ข้าม" เหตุผลโควตาเต็ม', [pushes().length - sk0, sk.length, sk[0] && sk[0].error], [0, 1, 'โควตาเต็ม']);
      cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 12, err: '', fetchedAt: Date.now() }));
      await setLine('bill_line_remind_before_days', '3');
    }

    /* ---------- นัดงานเตือน (alarm) ---------- */
    {
      await cf.armLineRemind();
      const nx = Number(cf.store.getProp('__line_next') || 0);
      check('นัดงานเตือนครั้งถัดไปเป็นเวลาในอนาคต ตรงชั่วโมงที่ตั้ง (เวลาไทย)', [nx > Date.now(), nx - Date.now() <= 86400000 + 1000, new Date(nx + 7 * 3600000).getUTCHours(), new Date(nx + 7 * 3600000).getUTCMinutes()], [true, true, 9, 0]);
      await setLine('bill_line_remind_hour', '14');
      await cf.armLineRemind();
      check('เปลี่ยนชั่วโมงเตือนในตั้งค่า → นัดใหม่ตามชั่วโมงใหม่', new Date(Number(cf.store.getProp('__line_next')) + 7 * 3600000).getUTCHours(), 14);
      cf.store.setProp('__line_next', '1');
      await cf.alarm(); await settle();
      const n2 = Number(cf.store.getProp('__line_next'));
      check('ถึงเวลานัด: alarm ทำงานเตือนแล้วนัดวันถัดไป', [n2 > Date.now(), n2 !== 1], [true, true]);
      await setLine('bill_line_remind_hour', '9');
      cf.store.setProp('__line_next', '0');
    }

    /* ---------- หน้าจอจริง (Chromium): ลิงก์สาธารณะ /d/ ทุกโหมดสำเนา ทุกชนิดใบเสร็จ + หน้าบิลปุ่ม LINE ---------- */
    {
      const { chromium, devices } = require('playwright');
      const browser = await chromium.launch();
      const routeTo = (bctx) => bctx.route(/^https:\/\/mcorner\.example\.workers\.dev\//, async route => {
        const q = route.request(), u = new URL(q.url());
        const res = await cf.fetch(new Request(CF_ORIGIN + u.pathname + u.search, { method: q.method(), headers: q.headers(), body: q.method() === 'POST' ? q.postData() : undefined }));
        route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
      });
      const phoneDev = Object.assign({}, devices['iPhone 13'], { viewport: { width: 360, height: 740 } });
      const profiles = [['จอคอม', { viewport: { width: 1280, height: 800 } }], ['มือถือ 360px', phoneDev]];
      // โทเคนของทุกชนิด: INV (ห้อง 1) RC RI RD RO
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [invOf(R1).id], resend: true });
      const tokInv = tokOf(lastTo(U1));
      const tokens = { INV: tokInv, RC: tokRC, RI: tokRI, RD: tokRD, RO: tokRO };
      // RC ที่ยกเลิกไปแล้วใช้ไม่ได้ → ขอลิงก์ใหม่จากใบที่ยังใช้ได้ผ่านการรับเงินใหม่ (ผู้เช่าห้อง 2 ผูกไว้)
      await capi('billPay.record', { _session: ses, room: R2, payDate: tIso(0), amount: 700, channel: 'เงินสด', confirm: true });
      tokens.RC = tokOf(lastTo(U2));
      // RI/RD/RO ยังใช้ได้ถ้าไม่ถูกยกเลิก (ลิงก์ล่าสุดของแต่ละใบ)
      const modes = ['ต้นฉบับ+สำเนาใน 1 แผ่น', 'ต้นฉบับอย่างเดียว', 'ต้นฉบับและสำเนาแยกแผ่น'];
      for (const [pname, opts] of profiles) {
        const bctx = await browser.newContext(opts);
        await routeTo(bctx);
        const pg = await bctx.newPage();
        const errs = []; pg.on('pageerror', e => errs.push(String(e)));
        for (const mode of modes) {
          await setLine('bill_copy_mode', mode);
          for (const [kind, tok] of Object.entries(tokens)) {
            await pg.goto(CF_ORIGIN + '/d/' + tok);
            await pg.waitForSelector('#dpBody .idoc-sheet, #dpBody .dp-msg', { timeout: 15000 }).catch(() => {});
            const st = await pg.evaluate(() => ({ sheets: document.querySelectorAll('#dpBody .idoc-sheet').length, msg: (document.querySelector('#dpBody .dp-msg') || {}).innerText || '', over: document.documentElement.scrollWidth - innerWidth, print: !!document.getElementById('dpPrint') && document.getElementById('dpPrint').style.display !== 'none', text: document.body.innerText.length }));
            check(pname + ' · โหมดสำเนา "' + mode + '" · ' + kind + ': วาดเอกสารได้ (ไม่มี "เปิดเอกสารไม่สำเร็จ") · มีปุ่มพิมพ์ · ไม่ล้นข้าง', [st.sheets > 0, /เปิดเอกสารไม่สำเร็จ|ใช้ไม่ได้/.test(st.msg), st.print, st.over <= 0], [true, false, true, true]);
          }
        }
        check(pname + ': หน้า /d/ ไม่มี JS error', errs, []);
        await pg.goto(CF_ORIGIN + '/d/' + 'z'.repeat(32));
        await pg.waitForSelector('#dpBody .dp-msg', { timeout: 15000 }).catch(() => {});
        check(pname + ': ลิงก์เสีย → ข้อความ "ลิงก์นี้ใช้ไม่ได้แล้ว" ไม่ล้นข้าง', [/ลิงก์นี้ใช้ไม่ได้แล้ว/.test(await pg.innerText('#dpBody')), (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0], [true, true]);
        await bctx.close();
      }
      await setLine('bill_copy_mode', 'ต้นฉบับ+สำเนาใน 1 แผ่น');

      // หน้าบิลค่าเช่า: ปุ่มส่งทาง LINE + กล่องยืนยัน
      for (const [pname, opts] of profiles) {
        const bctx = await browser.newContext(opts);
        await routeTo(bctx);
        await bctx.route(/fonts\.(googleapis|gstatic)/, rt => rt.abort());
        const pg = await bctx.newPage();
        const errs = []; pg.on('pageerror', e => errs.push(String(e)));
        await pg.goto(CF_ORIGIN + '/');
        await pg.waitForSelector('#authRoot input', { timeout: 20000 });
        await (await pg.$$('#authRoot input'))[0].fill('owner');
        await pg.fill('#authRoot input[type=password]', 'Owner#2026pass');
        await pg.keyboard.press('Enter');
        await pg.waitForFunction(() => typeof IV !== 'undefined' && !!document.getElementById('view') && document.getElementById('view').innerText.length > 50, null, { timeout: 30000 }).catch(() => {});
        await pg.getByText('ไว้ก่อน').click({ timeout: 3000 }).catch(() => {});
        await pg.evaluate(m => { IV.month = m; IV.monthPicked = true; go('invoices'); }, MON);
        await pg.waitForSelector('#view .iv-row', { timeout: 20000 }).catch(() => {});
        const info = await pg.evaluate(() => ({ all: !!document.getElementById('ivLineAll'), dis: (document.getElementById('ivLineAll') || {}).disabled, rows: document.querySelectorAll('#view .iv-line').length, over: document.documentElement.scrollWidth - innerWidth }));
        check(pname + ': หน้าบิลค่าเช่า มีปุ่ม "ส่งบิลทาง LINE (ทั้งตึก)" และปุ่ม "ส่ง LINE" รายห้อง (' + info.rows + ' ใบที่ออกแล้ว) · ไม่ล้นข้าง', [info.all, info.dis, info.rows, info.over <= 0], [true, false, 3, true]);
        await pg.click('#ivLineAll');
        await pg.waitForSelector('#ivLineGo', { timeout: 15000 }).catch(() => {});
        const dlg = await pg.evaluate(() => ({ txt: document.getElementById('modalRoot').innerText, go: !!document.getElementById('ivLineGo'), left: (document.getElementById('ivLineLeft') || {}).innerText || '', ok: document.querySelectorAll('#ivLineOk > div').length, no: document.querySelectorAll('#ivLineNo > div').length, over: document.documentElement.scrollWidth - innerWidth, mw: (document.querySelector('#modalRoot .modal') || { getBoundingClientRect: () => ({ right: 0 }) }).getBoundingClientRect().right <= innerWidth + 1 }));
        check(pname + ': กล่องยืนยันส่ง LINE: แสดงห้องที่จะส่ง/ไม่ส่งพร้อมเหตุผล · จำนวนข้อความเทียบโควตา · ไม่ล้นข้าง', [dlg.go, dlg.ok >= 0, /ห้องที่ไม่ส่ง/.test(dlg.txt), /ยังไม่ผูก LINE/.test(dlg.txt), /โควตาที่เหลือ/.test(dlg.txt), dlg.over <= 0, dlg.mw], [true, true, true, true, true, true, true]);
        await pg.evaluate(() => closeModal());
        await pg.click('#view .iv-line >> nth=0');
        await pg.waitForSelector('#ivLineRe', { timeout: 15000 }).catch(() => {});
        check(pname + ': ปุ่ม "ส่ง LINE" รายห้อง → กล่องยืนยันมีตัวเลือกส่งซ้ำ ไม่ล้นข้าง', [await pg.evaluate(() => !!document.getElementById('ivLineRe')), (await pg.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0], [true, true]);
        await pg.evaluate(() => closeModal());
        check(pname + ': หน้าบิลไม่มี JS error', errs, []);
        await bctx.close();
      }
      await browser.close();
    }

    for (const t of cf.app.readRows('Tenancies').filter(t => t.status === 'active' && [R1, R2, R3, R4].includes(t.room))) await capi('tenancy.end', { _session: ses, id: t.id, moveOutDate: tIso(0), reason: 'ทดสอบ 3d' });
    line.calls.length = 0;
  }

  /* ================================================================ */
  section('20. LINE OA (เฟส 3e/3f) — สลิปจาก LINE · พิมพ์ "บิล" · ประวัติการส่ง · ป้ายโควตา · หน้าจอจริง');
  {
    const crypto = require('crypto');
    const ses = (await capi('auth.login', { username: 'owner', password: 'Owner#2026pass' })).data.session;
    const eses = (await capi('auth.login', { username: 'editor', password: 'Editor#2026pass' })).data.session;
    const vs = (await capi('auth.login', { username: 'viewer', password: 'Viewer#2026pass' })).data.session;
    const lcalls = (p) => line.calls.filter(c => c.path === p);
    const pushes = () => lcalls('/v2/bot/message/push');
    const replies = () => lcalls('/v2/bot/message/reply');
    const lhook = async (events) => {
      const raw = JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events });
      const sig = crypto.createHmac('sha256', line.secret).update(raw).digest('base64');
      await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': sig }, body: raw }));
      await settle();
    };
    let evN = 0;
    const evBase = (userId) => ({ mode: 'active', timestamp: Date.now(), source: { type: 'user', userId }, webhookEventId: 'e3-' + (++evN), deliveryContext: { isRedelivery: false }, replyToken: 'rt-e3-' + evN });
    const say = (userId, text) => lhook([Object.assign(evBase(userId), { type: 'message', message: { id: 'm' + (700000 + evN), type: 'text', text } })]);
    let midN = 910000;
    const sendImg = (userId, mid, extra) => lhook([Object.assign(evBase(userId), { type: 'message', message: Object.assign({ id: mid || String(++midN), type: 'image', contentProvider: { type: 'line' } }, extra || {}) }, {})]);
    const tIso = n => new Date(Date.now() + 7 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
    const U1 = 'U' + 'e1'.repeat(16), U2 = 'U' + 'e2'.repeat(16), U9 = 'U' + 'e9'.repeat(16);
    const MON = '2036-07';
    const slips = () => cfRows('LineSlips');
    const lastReply = () => { const a = replies(); return a.length ? a[a.length - 1].body.messages[0].text : ''; };
    const tokOf = text => (/\/d\/([A-Za-z0-9]{32})/.exec(text || '') || [])[1];
    const act = new Set(cf.app.readRows('Tenancies').filter(t => t.status === 'active').map(t => String(t.room)));
    const [R1, R2] = G('ROOMS').filter(x => !act.has(String(x))).slice(-2);
    for (const rm of [R1, R2]) { const rr = cf.app.readRows('Rooms').filter(x => String(x.room) === rm)[0]; if (rr) { delete rr._row; await capi('room.save', { _session: ses, record: Object.assign({}, rr, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' }) }); } }
    const mk = async (room, name) => (await capi('tenancy.save', { _session: ses, record: { room, tenant: { name, phone: '0899990000' }, moveInDate: tIso(-40), contractStart: tIso(-40), contractMonths: 12, depositSatang: 100000 } })).data.tenancy;
    await capi('line.settings.save', { _session: ses, secret: line.secret, token: line.token });
    cf.store.setProp('LINE_RL', '{}'); cf.store.setProp('LINE_KW', '{}');
    line.pushMode = 'ok'; line.usage = 12; line.quotaType = 'limited'; line.quotaDown = false;
    cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage: 12, err: '', fetchedAt: Date.now() }));
    const t1 = await mk(R1, 'ผู้เช่าห้อง 1 3e'), t2 = await mk(R2, 'ผู้เช่าห้อง 2 3e');
    const bind = async (t, uid) => { const c = (await capi('line.code.create', { _session: ses, tenancyId: t.id })).data.code; await say(uid, c); };
    await bind(t1, U1); await bind(t2, U2);
    check('เตรียมข้อมูล: ผูก LINE ห้อง 1-2', [cf.app.lineRecipients(t1.id).length, cf.app.lineRecipients(t2.id).length], [1, 1]);
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    line.content = { mode: 'ok', mime: 'image/png', bytes: PNG };

    /* ---------- 3e: รูปจากผู้เช่า ---------- */
    const baseSlips = slips().length, c0 = line.calls.length;
    await sendImg(U9);
    check('รูปจากคนที่ยังไม่ผูกบัญชี: ตอบให้ผูกก่อน · ไม่ดึงรูป · ไม่เก็บอะไร', [/ผูกบัญชี/.test(lastReply()), lcalls('/v2/bot/message/' + midN + '/content').length, slips().length - baseSlips], [true, 0, 0]);
    check('คำตอบใช้ reply token (ฟรี) ไม่ push', [pushes().length, line.calls.slice(c0).some(c => c.path === '/v2/bot/message/reply' && c.body.replyToken === 'rt-e3-' + evN)], [0, true]);
    await sendImg(U1);
    const s1 = slips().filter(s => s.userId === U1)[0], mid1 = String(midN);
    check('รูปจากผู้เช่าที่ผูกแล้ว: ดึงจาก api-data.line.me ด้วย token · จดแถว LineSlips รอตรวจ ผูกห้อง/การเข้าพัก',
      [lcalls('/v2/bot/message/' + mid1 + '/content').length, lcalls('/v2/bot/message/' + mid1 + '/content')[0].host, lcalls('/v2/bot/message/' + mid1 + '/content')[0].auth === 'Bearer ' + line.token, !!s1, s1 && s1.status, s1 && s1.room, s1 && s1.tenancyId === t1.id, s1 && /^LSL-/.test(s1.blobId), s1 && s1.note],
      [1, 'api-data.line.me', true, true, 'รอตรวจ', R1, true, true, '']);
    check('ตอบผู้เช่า "ได้รับสลิปแล้ว" ด้วย reply token ไม่มีการ push', [/ได้รับสลิป/.test(lastReply()), pushes().length], [true, 0]);
    const blob1 = cf.store.blobGet(s1.blobId);
    check('รูปเก็บในตารางรูป (LSL-…) ชนิด image/png ตรงกับที่ดึงมา', [blob1 && blob1.mime, blob1 && Buffer.from(blob1.data, 'base64').equals(PNG)], ['image/png', true]);
    const fg = async (sess, id) => await capi('billFile.get', sess ? { _session: sess, id } : { id });
    check('billFile.get: ผู้ดูแล/ผู้แก้ไขเปิดได้ · ผู้ดูอย่างเดียว/ไม่ล็อกอิน เปิดไม่ได้', [(await fg(ses, s1.blobId)).ok, (await fg(eses, s1.blobId)).ok, (await fg(vs, s1.blobId)).ok, (await fg(null, s1.blobId)).ok], [true, true, false, false]);
    check('LSL- ใช้เป็นโลโก้/รูปในตั้งค่าบิลไม่ได้', (await capi('billBuilding.save', { _session: ses, values: { bill_logo: s1.blobId } })).ok, false);
    check('LSL- ไม่ถูกเลือกส่งลง Drive (blobPending) · ไฟล์สำรอง Drive/ส่งออกไม่มี userId ของ LINE', [cf.store.blobPending(10000).some(x => /^LSL-/.test(x.id)), JSON.stringify(cf.app.billBackupDump()).indexOf(U1) < 0, JSON.stringify((await capi('backup.export', { _session: ses })).data).indexOf(U1) < 0], [false, true, true]);
    const csv = await capi('backup.csv', { _session: ses, sheet: 'LineSlips' });
    check('ส่งออก CSV ของ LineSlips ไม่มี userId', [csv.ok, JSON.stringify(csv).indexOf(U1) < 0], [true, true]);
    const dumpSl = cf.app.billBackupDump().sheets.LineSlips || [];
    check('ไฟล์สำรอง Drive: มีแถวสลิปแต่ userId/ชื่อว่าง · ไม่มีรูป LSL- ใน BillFiles', [dumpSl.length >= 1, dumpSl.every(r => r.userId === '' && r.displayName === ''), (cf.app.billBackupDump().sheets.BillFiles || []).some(r => /^LSL-/.test(r.id))], [true, true, false]);
    // webhook ซ้ำ (รหัสข้อความเดิม คนละ event) ไม่ทำแถวซ้ำ
    const n1 = slips().length;
    await sendImg(U1, mid1);
    check('รหัสข้อความรูปเดิมส่งซ้ำ → ไม่สร้างแถวซ้ำ', slips().length, n1);
    // รูปจากภายนอก LINE ไม่ดึง
    await sendImg(U1, String(++midN), { contentProvider: { type: 'external', originalContentUrl: 'https://example.com/x.jpg' } });
    check('รูปที่ผู้ให้บริการภายนอก (external) ไม่ดึง ไม่เก็บ', slips().length, n1);

    /* ดึงรูปไม่สำเร็จ / ชนิด / ขนาด */
    line.content = { mode: 'fail' };
    await sendImg(U1); const mFail = String(midN);
    const sFail = slips().filter(s => s.messageId === mFail)[0];
    check('ดึงรูปไม่สำเร็จ (404): ยังเก็บแถวไว้ มีหมายเหตุ "ดึงรูปไม่สำเร็จ" · ตอบผู้เช่าให้ส่งใหม่', [!!sFail, sFail && sFail.blobId, sFail && sFail.status, sFail && /ดึงรูปไม่สำเร็จ/.test(sFail.note), /ไม่สำเร็จ/.test(lastReply())], [true, '', 'รอตรวจ', true, true]);
    const lst = await capi('line.slip.list', { _session: eses });
    const lf = lst.data.slips.filter(x => x.id === sFail.id)[0];
    check('line.slip.list: แถวที่ดึงรูปไม่ได้ขึ้นเป็น failed · ผู้แก้ไขไม่เห็นชื่อ LINE · ไม่มี userId', [lst.ok, lf && lf.failed, lf && lf.name, JSON.stringify(lst).indexOf(U1) < 0], [true, true, '', true]);
    check('ชื่อ LINE เห็นเฉพาะผู้ดูแล · ผู้ดูอย่างเดียวเรียกรายการไม่ได้', [(await capi('line.slip.list', { _session: ses })).data.slips.some(x => x.name), (await capi('line.slip.list', { _session: vs })).ok], [true, false]);
    line.content = { mode: 'ok', mime: 'image/png', bytes: PNG };
    const rt = await capi('line.slip.retry', { _session: eses, id: sFail.id });
    const sFail2 = slips().filter(s => s.id === sFail.id)[0];
    check('ลองดึงรูปใหม่: สำเร็จ → มีรูป ล้างหมายเหตุ · ยังเป็น รอตรวจ', [rt.ok, /^LSL-/.test(sFail2.blobId), sFail2.note, sFail2.status], [true, true, '', 'รอตรวจ']);
    check('ลองดึงรูปใหม่ซ้ำหลังมีรูปแล้ว → ปฏิเสธ · ผู้ดูอย่างเดียวทำไม่ได้', [(await capi('line.slip.retry', { _session: eses, id: sFail.id })).ok, (await capi('line.slip.retry', { _session: vs, id: sFail.id })).ok], [false, false]);
    for (const [label, mode, errRe] of [['ไม่ใช่รูป (text/html)', { mime: 'text/html', bytes: Buffer.from('<html>x</html>') }, /ไม่ใช่รูปภาพ/], ['ชนิดรูปที่ไม่รองรับ (svg)', { mime: 'image/svg+xml', bytes: Buffer.from('<svg/>') }, /ไม่รองรับ/], ['ใหญ่เกิน 10 MB (สตรีมไม่มี content-length)', { mode: 'big', mime: 'image/jpeg' }, /ใหญ่เกิน/]]) {
      line.content = Object.assign({ mode: 'ok' }, mode);
      await sendImg(U1); const mm = String(midN);
      const row = slips().filter(s => s.messageId === mm)[0];
      check('ดึงรูป ' + label + ' → ไม่เก็บรูป แต่เก็บแถวพร้อมเหตุผล', [!!row, row && row.blobId, row && errRe.test(row.note)], [true, '', true]);
    }
    // รูปใหญ่กว่าแถวเดียวของ SQLite (≈3 MB) เก็บแบ่งชิ้น/เปิดคืนได้ตรงทุกไบต์
    const big = Buffer.alloc(3 * 1024 * 1024); for (let i = 0; i < big.length; i++) big[i] = (i * 31 + (i >> 8)) & 255;
    line.content = { mode: 'ok', mime: 'image/jpeg', bytes: big };
    await sendImg(U1); const mBig = String(midN);
    const sBig = slips().filter(s => s.messageId === mBig)[0];
    const gb = await fg(ses, sBig.blobId);
    check('รูป 3 MB: เก็บแบ่งชิ้น (หลายแถว) แล้วเปิดคืนได้ตรงทุกไบต์ผ่าน billFile.get', [cf.store.blobChunkCount(sBig.blobId) > 1, gb.ok && Buffer.from(gb.data.data, 'base64').equals(big)], [true, true]);
    // ปิดรายการ "ไม่ใช่สลิป" → ลบรูปรวมทุกชิ้น
    const nb0 = cf.store.blobCount();
    const rj = await capi('line.slip.reject', { _session: eses, id: sBig.id });
    check('"ไม่ใช่สลิป": ปิดรายการ ลบรูปทุกชิ้นทิ้ง · เปิดรูปไม่ได้อีก · ปิดซ้ำไม่ได้', [rj.ok, slips().filter(s => s.id === sBig.id)[0].status, slips().filter(s => s.id === sBig.id)[0].blobId, cf.store.blobCount() < nb0 - 1, (await fg(ses, sBig.blobId)).ok, (await capi('line.slip.reject', { _session: eses, id: sBig.id })).ok], [true, 'ไม่ใช่สลิป', '', true, false, false]);
    check('ผู้ดูอย่างเดียวปิดรายการไม่ได้ · บันทึกรับเงินจากสลิปที่ปิดแล้วไม่ได้', [(await capi('line.slip.reject', { _session: vs, id: sFail2.id })).ok, (await capi('billPay.record', { _session: ses, room: R1, payDate: tIso(0), amount: 100, channel: 'เงินสด', lineSlipId: sBig.id })).ok], [false, false]);
    // กันท่วม: รอตรวจค้างเกิน 20 รูปต่อคน → เมิน
    line.content = { mode: 'ok', mime: 'image/png', bytes: PNG };
    for (let i = 0; i < 24; i++) await sendImg(U2);
    check('ผู้เช่าส่งรูปท่วม: เก็บรอตรวจไม่เกิน 20 รูปต่อคน', slips().filter(s => s.userId === U2 && s.status === 'รอตรวจ').length, 20);
    for (const s of slips().filter(s => s.userId === U2 && s.status === 'รอตรวจ')) await capi('line.slip.reject', { _session: ses, id: s.id });

    /* ---------- 3e: บันทึกรับเงินจากสลิป LINE (ไม่ยืนยันเงินเอง) ---------- */
    await capi('billRoom.save', { _session: ses, rooms: [R1, R2], patch: { rentRoom: 2750, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
    const acc = await capi('billAccount.save', { _session: ses, record: { bank: 'ธนาคารทดสอบ', accountName: 'ทดสอบ 3e', accountNo: '9990001112', promptpayType: '', promptpayId: '', isDefault: false } });
    const accId = acc.ok ? acc.data.id : '';
    check('เตรียมบัญชีทดสอบ', acc.ok, true);
    const slipOf = id => slips().filter(s => s.id === id)[0];
    const before = cfRows('BillPayments').length;
    const bad = await capi('billPay.record', { _session: eses, room: R1, payDate: tIso(0), amount: -5, channel: 'โอน', accountId: accId, lineSlipId: sFail2.id });
    check('บันทึกพลาด (ยอดผิด) → สลิปยังเป็น รอตรวจ ไม่มีรายการรับเงินเพิ่ม', [bad.ok, slipOf(sFail2.id).status, cfRows('BillPayments').length - before], [false, 'รอตรวจ', 0]);
    const noImg = slips().filter(s => !s.blobId && s.status === 'รอตรวจ')[0];
    check('สลิปที่ยังไม่มีรูป (ดึงไม่สำเร็จ) บันทึกรับเงินไม่ได้', (await capi('billPay.record', { _session: eses, room: R1, payDate: tIso(0), amount: 100, channel: 'โอน', accountId: accId, lineSlipId: noImg.id })).ok, false);
    const rec = await capi('billPay.record', { _session: eses, room: R1, payDate: tIso(0), amount: 10000, channel: 'โอน', accountId: accId, slipRef: 'LNSLIP12345678', lineSlipId: sFail2.id, confirm: true });
    const pay1 = rec.ok ? cfRows('BillPayments').filter(p => p.id === rec.data.payment.id)[0] : null;
    check('บันทึกจากสลิป LINE (แม้ส่ง confirm=true) → เป็น "รอตรวจ" เสมอ ไม่ออกเลขใบเสร็จ · แนบรูป LSL- ของผู้เช่า', [rec.ok, pay1 && pay1.status, pay1 && pay1.docNo, pay1 && String(pay1.slips).indexOf(sFail2.blobId) >= 0], [true, 'รอตรวจ', '', true]);
    const ss = slipOf(sFail2.id);
    check('สลิปปิดเป็น "บันทึกแล้ว" พร้อมรหัสรายการรับเงิน (ในคำขอเดียวกัน)', [ss.status, ss.paymentId === rec.data.payment.id], ['บันทึกแล้ว', true]);
    const rec2 = await capi('billPay.record', { _session: eses, room: R1, payDate: tIso(0), amount: 10000, channel: 'โอน', accountId: accId, slipRef: 'LNSLIP22222222', lineSlipId: sFail2.id });
    check('บันทึกสลิปเดิมซ้ำไม่ได้ (กันบันทึกสองรอบ) · ไม่มีรายการเพิ่ม', [rec2.ok, cfRows('BillPayments').length - before], [false, 1]);
    const pl = await capi('billPay.list', { _session: eses });
    const pv = (pl.data.payments || []).filter(p => p.id === rec.data.payment.id)[0];
    check('billPay.list (ผู้แก้ไข): รายการมีรหัสรูป LSL- · เปิดรูปผ่าน billFile.get ได้ · ผู้ดูอย่างเดียวไม่เห็นรหัสรูป', [pv && pv.slips[0] === sFail2.blobId, (await fg(eses, pv.slips[0])).ok, ((await capi('billPay.list', { _session: vs })).data.payments || []).every(p => (p.slips || []).length === 0)], [true, true, true]);
    check('ยืนยันเงินยังเป็นมือเสมอ: ยืนยันรายการนี้ออกใบเสร็จตามปกติ', (await capi('billPay.confirm', { _session: eses, id: rec.data.payment.id })).ok, true);
    check('รายการที่ยืนยันแล้วรูปยังเปิดได้', (await fg(eses, sFail2.blobId)).ok, true);
    const bk = JSON.stringify(cf.app.billBackupDump());
    check('ไฟล์สำรอง Drive หลังบันทึก: รหัสรูป LSL- ในแถวรับเงินมี (เป็นแค่รหัส) แต่ตัวรูปไม่อยู่ · ไม่มี userId', [bk.indexOf(sFail2.blobId) >= 0, cf.store.blobPending(10000).some(x => x.id === sFail2.blobId), bk.indexOf(U1) < 0], [true, false, true]);

    /* ---------- 3e: พิมพ์ "บิล" ---------- */
    cf.store.setProp('LINE_KW', '{}');
    const nr0 = replies().length, pu0 = pushes().length;
    await say(U9, 'บิล');
    await say(U1, 'สวัสดี');
    await say(U1, 'ขอดูบิลหน่อย');
    check('คนที่ยังไม่ผูกพิมพ์ "บิล" · ข้อความอื่น ๆ: ไม่ตอบ', replies().length - nr0, 0);
    await say(U1, 'บิล');
    check('ผูกแล้วพิมพ์ "บิล" ตอนไม่มีบิลค้าง → ตอบว่าไม่มีบิลค้างของห้อง (reply ฟรี ไม่ push)', [replies().length - nr0, /ไม่มีใบแจ้งหนี้ค้างชำระ/.test(lastReply()), lastReply().indexOf(R1) >= 0, pushes().length - pu0], [1, true, true, 0]);
    const g0 = await capi('billInv.get', { _session: ses, month: MON });
    const tot0 = {}; g0.data.rooms.forEach(x => { tot0[x.room] = x.total; });
    const iss = await capi('billInv.issue', { _session: ses, month: MON, rooms: [R1], expect: { [R1]: tot0[R1] } });
    const inv1 = cfRows('BillInvoices').filter(x => x.month === MON && x.room === R1)[0];
    check('ออกบิลห้อง 1 เดือนทดสอบ', [iss.ok, !!inv1.docNo], [true, true]);
    cf.store.setProp('LINE_KW', '{}');
    await say(U1, 'ดูบิล');
    const tk = tokOf(lastReply());
    check('พิมพ์ "ดูบิล" → ตอบลิงก์ดูใบแจ้งหนี้ฉบับล่าสุดที่ค้าง (เลขที่/ยอด/ลิงก์ /d/)', [/ใบแจ้งหนี้ล่าสุด/.test(lastReply()), lastReply().indexOf(inv1.docNo) >= 0, !!tk, pushes().length - pu0], [true, true, true, 0]);
    const dv = await cf.fetch(new Request(CF_ORIGIN + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.77' }, body: JSON.stringify({ action: 'doc.view', token: tk }) }));
    const dvj = await dv.json();
    check('ลิงก์ที่ตอบเปิดดูบิลได้ (ถูกเลขที่)', [dvj.ok, JSON.stringify(dvj).indexOf(inv1.docNo) >= 0], [true, true]);
    const nr1 = replies().length;
    await say(U1, 'บิล');
    check('พิมพ์ซ้ำถี่ ๆ ภายใน 20 วินาที: ไม่ตอบ (กันสร้างลิงก์ท่วม)', replies().length - nr1, 0);
    cf.store.setProp('LINE_KW', '{}');
    await say(U2, 'บิล');
    check('ผู้เช่าห้องอื่นพิมพ์ "บิล": ไม่เห็นบิลของห้อง 1 (ตอบว่าไม่มีบิลค้างของห้อง 2)', [/ไม่มีใบแจ้งหนี้ค้างชำระ/.test(lastReply()), lastReply().indexOf(R2) >= 0, lastReply().indexOf(inv1.docNo) < 0], [true, true, true]);

    /* ---------- 3f: ประวัติ · ส่งใหม่ · โควตา ---------- */
    const quotaProp = (usage) => cf.store.setProp('LINE_QUOTA', JSON.stringify({ ok: true, type: 'limited', limit: 300, usage, err: '', fetchedAt: Date.now() }));
    quotaProp(12);
    let st = await capi('line.status', { _session: eses });
    check('line.status: ใช้ 12/300 → ปกติ (ไม่มีป้าย)', [st.ok, st.data.configured, st.data.quota.level], [true, true, 'ok']);
    quotaProp(250); st = await capi('line.status', { _session: eses });
    check('ใช้ 250/300 (83% ≥ 80%) → เหลือง', [st.data.quota.level, st.data.quota.pct], ['warn', 83]);
    quotaProp(300); st = await capi('line.status', { _session: eses });
    check('ใช้ 300/300 → แดง (เต็ม)', [st.data.quota.level, st.data.quota.remaining], ['full', 0]);
    quotaProp(12);
    check('ผู้ดูอย่างเดียวเรียก line.status ไม่ได้', (await capi('line.status', { _session: vs })).ok, false);
    // ส่งบิลไม่สำเร็จ (LINE ปฏิเสธ 400) → ล้มเหลวพร้อมเหตุผลไทย
    line.pushMode = '400';
    const sf = await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
    const failed = cfRows('LineMessages').filter(m => m.refId === inv1.id && m.status === 'failed')[0];
    check('LINE ปฏิเสธ (400): ข้อความ failed พร้อมเหตุผลภาษาไทย', [sf.ok, !!failed, failed && /ปฏิเสธ/.test(failed.error)], [true, true, true]);
    const lg = await capi('line.log.list', { _session: eses, status: 'failed' });
    const lrow = lg.data.rows.filter(r => r.id === failed.id)[0];
    check('line.log.list (ผู้แก้ไข): แถวที่ล้มเหลวมีเลขที่เอกสาร/เหตุผล/ปุ่มส่งใหม่ · ชื่อเป็น "ผู้เช่า" · ไม่มี userId', [lg.ok, lrow && lrow.doc === inv1.docNo, lrow && lrow.canResend, lrow && lrow.who, JSON.stringify(lg).indexOf(U1) < 0], [true, true, true, 'ผู้เช่า', true]);
    const lgA = await capi('line.log.list', { _session: ses, status: 'failed' });
    check('ผู้ดูแลเห็นชื่อ LINE ในประวัติ', lgA.data.rows.filter(r => r.id === failed.id)[0].who, line.profileName);
    const month = String(failed.at).slice(0, 7);
    const lgF = await capi('line.log.list', { _session: eses, month, room: R1, kind: 'bill', status: 'failed' });
    const lgNo = await capi('line.log.list', { _session: eses, room: R2 + 'x' });
    check('กรองเดือน/ห้อง/ประเภท/สถานะ ได้ · ห้องที่ไม่มี = ว่าง · เดือนผิดรูปแบบ/ผู้ดูอย่างเดียว ปฏิเสธ', [lgF.data.rows.length >= 1, lgF.data.rows.every(r => r.room === R1 && r.kind === 'bill' && r.status === 'failed'), lgNo.data.rows.length, (await capi('line.log.list', { _session: eses, month: '2036/01' })).ok, (await capi('line.log.list', { _session: vs })).ok], [true, true, 0, false, false]);
    check('สรุปจำนวนตามสถานะในผลค้นหา', [typeof lg.data.counts.failed, lg.data.counts.failed >= 1], ['number', true]);
    // ส่งใหม่
    line.pushMode = 'ok'; quotaProp(300); line.usage = 300;
    const rf = await capi('line.log.retry', { _session: eses, id: failed.id });
    check('โควตาเต็ม: ส่งใหม่ไม่ได้ (ปฏิเสธ มีเหตุผล)', [rf.ok, /โควตา/.test(rf.error || '')], [false, true]);
    const pq0 = pushes().length;
    check('โควตาเต็ม: ส่งบิลทาง LINE จากปุ่มถูกปิดกั้น · ไม่ push', [(await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true })).ok, pushes().length - pq0], [false, 0]);
    line.usage = 12; quotaProp(12);
    await capi('line.quota.refresh', { _session: ses });
    const p0 = pushes().length;
    const rf2 = await capi('line.log.retry', { _session: eses, id: failed.id });
    const oldF = cfRows('LineMessages').filter(m => m.id === failed.id)[0];
    const newM = rf2.ok ? cfRows('LineMessages').filter(m => m.id === rf2.data.id)[0] : null;
    check('ส่งใหม่: สร้างแถวใหม่ (รหัสใหม่ ไม่ใช้ retry key เดิม) ส่งสำเร็จ · แถวเดิมจำว่าส่งใหม่แล้ว', [rf2.ok, !!newM, newM && newM.id !== failed.id, newM && newM.status, pushes().length - p0, oldF.resentId === (newM && newM.id)], [true, true, true, 'sent', 1, true]);
    const pr = pushes()[pushes().length - 1];
    check('push ของการส่งใหม่ใช้ retry key = รหัสแถวใหม่', pr.retryKey, newM.id);
    check('ส่งใหม่ซ้ำแถวเดิมไม่ได้ · แถวที่ส่งแล้วส่งใหม่ไม่ได้ · ผู้ดูอย่างเดียวทำไม่ได้', [(await capi('line.log.retry', { _session: eses, id: failed.id })).ok, (await capi('line.log.retry', { _session: eses, id: newM.id })).ok, (await capi('line.log.retry', { _session: vs, id: failed.id })).ok], [false, false, false]);
    // ลิงก์ในข้อความถูกยกเลิกแล้ว → ส่งใหม่ไม่ได้ · ผู้รับเลิกผูกแล้ว → ไม่ได้
    line.pushMode = '400';
    await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
    const failed2 = cfRows('LineMessages').filter(m => m.refId === inv1.id && m.status === 'failed' && !m.resentId)[0];
    await capi('line.doclink.revoke', { _session: ses, kind: 'INV', refId: inv1.id });
    line.pushMode = 'ok';
    const rf3 = await capi('line.log.retry', { _session: eses, id: failed2.id });
    check('ลิงก์ในข้อความถูกยกเลิกแล้ว → ส่งใหม่ไม่ได้ บอกให้ส่งบิลใหม่', [rf3.ok, /ลิงก์/.test(rf3.error || '')], [false, true]);
    const lk = cfRows('LineLinks').filter(l => l.userId === U1 && l.status === 'active')[0];
    await capi('line.link.unlink', { _session: ses, id: lk.id });
    check('ผู้รับเลิกผูก LINE แล้ว → ส่งใหม่ไม่ได้', [(await capi('line.log.retry', { _session: eses, id: failed2.id })).ok], [false]);
    await bind(t1, U1);
    const skipRow = cfRows('LineMessages').filter(m => m.status === 'skipped')[0];
    check('แถวที่ถูกข้าม/ส่งแล้ว ไม่มีปุ่มส่งใหม่', (await capi('line.log.list', { _session: eses })).data.rows.filter(r => r.status !== 'failed').every(r => !r.canResend), true);
    void skipRow;

    /* ---------- แก้ผลตรวจ: M1 RO หลังจบการเข้าพัก · M2/L2 webhook · M3 ตัดลิงก์ในไฟล์สำรอง · L1 ใช้ลิงก์เดิม · L4 ล้างรูป · L6 โควตารายเดือน ---------- */
    {
      const U3 = 'U' + 'e3'.repeat(16);
      const lastTo = (uid) => { const a = pushes().filter(c => c.body.to === uid); return a.length ? a[a.length - 1].body.messages[0].text : ''; };
      {
        line.pushMode = '400';
        await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
        await settle();
        line.pushMode = 'ok';
        const fr = cfRows('LineMessages').filter(m => m.refId === inv1.id && m.status === 'failed' && !m.resentId).pop();
        cf.app.updateRow('LineMessages', fr._row, Object.assign({}, fr, { text: String(fr.text).replace(/\/d\/[A-Za-z0-9]{20,64}/, '/d/…') }));
        const rr0 = await capi('line.log.retry', { _session: eses, id: fr.id });
        check('D1: ข้อความจากไฟล์สำรอง (ลิงก์ถูกตัดเป็น /d/…) ส่งใหม่ไม่ได้ · บอกให้ส่งจากหน้าบิล', [rr0.ok, /ส่งใหม่จากหน้าบิลแทน/.test(String(rr0.error || ''))], [false, true]);
      }
      // L1: ส่งบิลด้วยปุ่ม → ลิงก์ใหม่ · พิมพ์ "บิล" ใช้ลิงก์เดิม (ไม่เลิกลิงก์) · ส่งบิลด้วยปุ่มอีกรอบ → เลิกลิงก์เก่า
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
      const tokB = tokOf(lastTo(U1));
      cf.store.setProp('LINE_KW', '{}');
      await say(U1, 'บิล');
      check('L1: พิมพ์ "บิล" ใช้ลิงก์เดิมของใบแจ้งหนี้ (ไม่ออกลิงก์ใหม่ ไม่เลิกลิงก์เดิม)', [tokOf(lastReply()) === tokB, !!tokB, cfRows('DocLinks').filter(d => d.refId === inv1.id && !d.revokedAt).length >= 1], [true, true, true]);
      const dv0 = await (await cf.fetch(new Request(CF_ORIGIN + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.78' }, body: JSON.stringify({ action: 'doc.view', token: tokB }) }))).json();
      check('L1: ลิงก์เดิมยังเปิดได้', dv0.ok, true);
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
      const dv1 = await (await cf.fetch(new Request(CF_ORIGIN + '/d/api', { method: 'POST', headers: { 'Content-Type': 'application/json', 'cf-connecting-ip': '198.51.100.79' }, body: JSON.stringify({ action: 'doc.view', token: tokB }) }))).json();
      check('L1: ส่งบิลด้วยปุ่มซ้ำ → ลิงก์เก่าถูกเลิก (มีเฉพาะการส่งด้วยปุ่มที่เลิกลิงก์)', dv1.ok, false);

      // M3: ไม่มี /d/<token> ในไฟล์สำรอง/ส่งออก/CSV
      const tokRe = /\/d\/[A-Za-z0-9]{20,}/;
      const csvM = await capi('backup.csv', { _session: ses, sheet: 'LineMessages' });
      check('M3: ข้อความ LINE ในไฟล์สำรอง Drive / ส่งออก / CSV ไม่มีลิงก์ /d/<token> (แทนด้วย /d/…)', [tokRe.test(JSON.stringify(cf.app.billBackupDump().sheets.LineMessages)), tokRe.test(JSON.stringify((await capi('backup.export', { _session: ses })).data)), tokRe.test(JSON.stringify(csvM)), /\/d\/…/.test(JSON.stringify(cf.app.billBackupDump().sheets.LineMessages))], [false, false, false, true]);
      check('M3: ตัวข้อความในตารางจริงยังมีลิงก์ครบ (ไม่ถูกตัดที่ต้นทาง)', cfRows('LineMessages').some(m => tokRe.test(m.text)), true);

      // M1/L5: ผู้เช่าห้อง 2 มีคนผูก 2 บัญชี: U2 (ค้างผูก) · U3 (ผู้ดูแลเลิกผูกก่อน) → จบการเข้าพักก่อนออกใบ RO → ใบ RO ส่งถึง U2 เท่านั้น
      await bind(t2, U3);
      const lk3 = cfRows('LineLinks').filter(l => l.userId === U3 && l.status === 'active')[0];
      await capi('line.link.unlink', { _session: ses, id: lk3.id });
      const rEnd = await capi('tenancy.end', { _session: ses, id: t2.id, moveOutDate: tIso(0), reason: 'ทดสอบ M1' });
      check('M1: จบการเข้าพักก่อน (ลิงก์ถูกเลิกเพราะย้ายออก)', [rEnd.ok, cfRows('LineLinks').filter(l => l.tenancyId === t2.id && l.userId === U2)[0].unlinkReason], [true, 'ย้ายออก']);
      line.pushMode = '400';
      const dr = await capi('moveout.draft.save', { _session: ses, tenancyId: t2.id, mode: 'normal', moveOutDate: tIso(0), lines: [] });
      const roId = dr.ok && (dr.data.receipt || dr.data).id;
      const p0 = pushes().length;
      const cr = await capi('moveout.confirm', { _session: ses, id: roId, payDate: tIso(0) });
      const roRows = cfRows('LineMessages').filter(m => m.kind === 'receipt' && m.refKind === 'RO' && m.room === R2);
      check('M1: ออกใบ RO หลังจบการเข้าพักไปแล้ว → ส่ง LINE ถึงบัญชีที่เลิกเพราะย้ายออก (U2) ไม่ส่งถึง U3 ที่ผู้ดูแลเลิกเอง', [cr.ok, roRows.length, roRows[0] && roRows[0].userId === U2, roRows.some(m => m.userId === U3), pushes().length - p0], [true, 1, true, false, 1]);
      check('L6/L5: ใบ RO ส่งไม่สำเร็จ (LINE ปฏิเสธ 400) → แถว failed', roRows[0] && roRows[0].status, 'failed');
      line.pushMode = 'ok';
      const rr = await capi('line.log.retry', { _session: eses, id: roRows[0].id });
      check('L5: ส่งใหม่ใบ RO ที่ล้มเหลวได้ (ผู้รับที่จดไว้ตอนย้ายออก) → ส่งสำเร็จ', [rr.ok, cfRows('LineMessages').filter(m => m.id === roRows[0].id)[0].resentId ? 'resent' : ''], [true, 'resent']);

      // L6: 429 โควตารายเดือนเต็ม → ล้มเหลวถาวร ไม่ลองซ้ำ 6 ชั่วโมง · 429 ธรรมดา → รอลองใหม่
      line.pushMode = '429m';
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
      await settle();
      const m429 = cfRows('LineMessages').filter(m => m.refId === inv1.id && /โควตาเต็ม/.test(m.error || '')).pop();
      check('L6: 429 "monthly limit" → failed ทันที เหตุผล "โควตาเต็ม" (ไม่รอลองใหม่)', [!!m429, m429 && m429.status, m429 && m429.attempts], [true, 'failed', 1]);
      line.pushMode = '429';
      await capi('line.bill.send', { _session: eses, month: MON, invoiceIds: [inv1.id], resend: true });
      await settle();
      const q429 = cfRows('LineMessages').filter(m => m.refId === inv1.id).pop();
      check('L6: 429 ธรรมดา (ส่งถี่) ยังรอลองใหม่ ไม่ล้มเหลวถาวร', q429.status, 'queued');
      line.pushMode = 'ok';
      for (const m of cfRows('LineMessages').filter(m => m.status === 'queued')) { cf.app.api && 0; }
      await cf.deliverLine({ now: Date.now() + 7 * 3600e3 });
      await settle();

      // M2/L2: webhook ตอบ 200 ทันที · แต่ละเหตุการณ์แยก try/catch · จดว่าเสร็จก็ต่อเมื่อทำสำเร็จ
      const seen = () => JSON.parse(cf.store.getProp('LINE_SEEN') || '{}');
      const orig = cf.app.lineWebhookEvent;
      let throwFor = 'e3-fail';
      cf.app.lineWebhookEvent = (ev) => { if (ev.webhookEventId === throwFor) throw new Error('จำลองพัง'); return orig(ev); };
      cf.store.setProp('LINE_KW', '{}');
      const evBad = Object.assign(evBase(U1), { webhookEventId: 'e3-fail', type: 'message', message: { id: '5551', type: 'text', text: 'บิล' } });
      const evOk = Object.assign(evBase(U1), { webhookEventId: 'e3-okay', type: 'message', message: { id: '5552', type: 'text', text: 'บิล' } });
      const nrep = replies().length;
      const raw = JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events: [evBad, evOk] });
      const resp = await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': crypto.createHmac('sha256', line.secret).update(raw).digest('base64') }, body: raw }));
      await settle();
      check('M2: ตอบ 200 · เหตุการณ์แรกพังไม่ฉุดเหตุการณ์ที่สอง (ยังตอบ) · เหตุการณ์ที่พังไม่ถูกจดว่าเสร็จ (L2) · อันที่สำเร็จถูกจด', [resp.status, replies().length - nrep, 'e3-fail' in seen(), 'e3-okay' in seen()], [200, 1, false, true]);
      throwFor = '';
      cf.store.setProp('LINE_KW', '{}');
      const raw2 = JSON.stringify({ destination: 'Ubotfake00000000000000000000000000', events: [evBad, evOk] });
      await cf.fetch(new Request(CF_ORIGIN + '/line/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-line-signature': crypto.createHmac('sha256', line.secret).update(raw2).digest('base64') }, body: raw2 }));
      await settle();
      check('L2: LINE ส่งเหตุการณ์ที่เคยพังซ้ำ → ประมวลผลใหม่ได้ (ตอบ 1) · เหตุการณ์ที่เสร็จแล้วไม่ทำซ้ำ', [replies().length - nrep, 'e3-fail' in seen()], [2, true]);
      cf.app.lineWebhookEvent = orig;
      // ดึงรูปทำหลังตอบข้อความ: ส่งข้อความ + รูปในคำขอเดียว → reply ของข้อความมาก่อน reply "ได้รับสลิป"
      line.content = { mode: 'ok', mime: 'image/png', bytes: PNG };
      cf.store.setProp('LINE_KW', '{}');
      const nstart = line.calls.length;
      await lhook([Object.assign(evBase(U9), { type: 'message', message: { id: '5553', type: 'image', contentProvider: { type: 'line' } } }), Object.assign(evBase(U1), { type: 'message', message: { id: '5554', type: 'image', contentProvider: { type: 'line' } } }), Object.assign(evBase(U1), { type: 'message', message: { id: '5555', type: 'text', text: 'บิล' } })]);
      const seq = line.calls.slice(nstart).map(c => c.path.indexOf('/content') > 0 ? 'content' : c.path.split('/').pop());
      check('M2: คำตอบข้อความทุกอันส่งก่อน แล้วค่อยดึงรูป (ลำดับ reply, reply, content, reply)', seq.filter(x => ['reply', 'content'].includes(x)).join(','), 'reply,reply,content,reply');

      // L4: ล้างรูป LSL-
      const mkSlip = async () => { await sendImg(U1); return slips().filter(s => s.messageId === String(midN))[0]; };
      const sOld = await mkSlip(), sPay = await mkSlip(), sKeep = await mkSlip();
      const farDay = new Date(Date.now() + 7 * 3600e3 + 200 * 864e5).toISOString().slice(0, 10);
      const agedDay = new Date(Date.now() + 7 * 3600e3 + 100 * 864e5).toISOString().slice(0, 10);
      const accs = cfRows('BillAccounts').filter(a => a.accountName === 'ทดสอบ 3e');
      const aid = accs.length ? accs[0].id : accId;
      const recA = await capi('billPay.record', { _session: eses, room: R1, payDate: tIso(0), amount: 5000, channel: 'โอน', accountId: aid, slipRef: 'LNCLEAN00000001', lineSlipId: sPay.id });
      const recB = await capi('billPay.record', { _session: eses, room: R1, payDate: tIso(0), amount: 5000, channel: 'โอน', accountId: aid, slipRef: 'LNCLEAN00000002', lineSlipId: sKeep.id });
      await capi('billPay.reject', { _session: eses, id: recA.data.payment.id, reason: 'ทดสอบล้างรูป' });
      check('L4: ยังไม่ถึงกำหนด → ไม่ลบอะไร', [cf.app.lineSlipCleanup(), cf.store.blobExists(sOld.blobId), cf.store.blobExists(sPay.blobId)], [0, true, true]);
      check('L4: เลย 90 วัน: สลิปค้างรอตรวจถูกปิดเป็น "หมดอายุ" + ลบรูป · รูปของรายการ "รอตรวจ" (sKeep) ไม่ถูกลบ', [cf.app.lineSlipCleanup(agedDay) >= 1, slips().filter(s => s.id === sOld.id)[0].status, cf.store.blobExists(sOld.blobId), cf.store.blobExists(sKeep.blobId), slips().filter(s => s.id === sKeep.id)[0].status], [true, 'หมดอายุ', false, true, 'บันทึกแล้ว']);
      check('L4: รายการปฏิเสธไม่ถึง 180 วัน (agedDay=100 วัน) ยังเก็บรูป', cf.store.blobExists(sPay.blobId), true);
      cf.app.lineSlipCleanup(farDay);
      check('L4: เลย 180 วัน: รูปของรายการที่ถูกปฏิเสธถูกลบ · รูปของรายการรอตรวจ/ยืนยันแล้วไม่ถูกลบ', [cf.store.blobExists(sPay.blobId), cf.store.blobExists(sKeep.blobId), cf.store.blobExists(sFail2.blobId)], [false, true, true]);
      void recB; void sOld;
    }

    /* ---------- หน้าจอจริง (Chromium) ---------- */
    {
      const fs = require('fs');
      const { chromium, devices } = require('playwright');
      const browser = await chromium.launch();
      const routeTo = (bctx) => bctx.route(/^https:\/\/mcorner\.example\.workers\.dev\//, async route => {
        const q = route.request(), u = new URL(q.url());
        const res = await cf.fetch(new Request(CF_ORIGIN + u.pathname + u.search, { method: q.method(), headers: q.headers(), body: q.method() === 'POST' ? q.postData() : undefined }));
        route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
      });
      const phoneDev = Object.assign({}, devices['iPhone 13'], { viewport: { width: 360, height: 740 } });
      const profiles = [['จอคอม', { viewport: { width: 1280, height: 800 } }], ['มือถือ 360px', phoneDev]];
      line.content = { mode: 'ok', mime: 'image/png', bytes: fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'slip-kplus.png')) };
      for (const [pname, opts] of profiles) {
        // สลิปจริงจากผู้เช่าเข้ามาใหม่ทุกรอบ
        cf.store.setProp('LINE_RL', '{}');
        await sendImg(U1);
        const mine = slips().filter(s => s.messageId === String(midN))[0];
        const bctx = await browser.newContext(opts);
        await routeTo(bctx);
        await bctx.route(/fonts\.(googleapis|gstatic)/, rt => rt.abort());
        const pg = await bctx.newPage();
        const errs = []; pg.on('pageerror', e => errs.push(String(e)));
        const over = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        await pg.goto(CF_ORIGIN + '/');
        await pg.waitForSelector('#authRoot input', { timeout: 20000 });
        await (await pg.$$('#authRoot input'))[0].fill('owner');
        await pg.fill('#authRoot input[type=password]', 'Owner#2026pass');
        await pg.keyboard.press('Enter');
        await pg.waitForFunction(() => typeof IV !== 'undefined' && !!document.getElementById('view') && document.getElementById('view').innerText.length > 50, null, { timeout: 30000 }).catch(() => {});
        await pg.getByText('ไว้ก่อน').click({ timeout: 3000 }).catch(() => {});

        // ป้ายโควตาบนหน้าบิลค่าเช่า (เหลือง/แดง/ปกติ)
        for (const [usage, want] of [[12, 0], [250, 1], [300, 1]]) {
          quotaProp(usage);
          await pg.evaluate(m => { IV.month = m; IV.monthPicked = true; go('invoices'); }, MON);
          await pg.waitForSelector('#view .iv-row', { timeout: 20000 }).catch(() => {});
          await pg.waitForTimeout(200);
          const b = await pg.evaluate(() => { const e = document.getElementById('lnQuotaBanner'); return e ? { cls: e.className, txt: e.innerText } : null; });
          check(pname + ': หน้าบิลค่าเช่า โควตา ' + usage + '/300 → ' + (usage === 12 ? 'ไม่มีป้าย' : usage === 250 ? 'ป้ายเหลือง' : 'ป้ายแดง "เต็มแล้ว"'),
            [!!b === !!want, usage === 12 ? true : (usage === 250 ? /warn/.test(b.cls) && /83%/.test(b.txt) : /bad/.test(b.cls) && /เต็มแล้ว/.test(b.txt)), (await over()) <= 0], [true, true, true]);
        }
        quotaProp(250);

        // หน้าจ่ายบิล: ส่วน "สลิปจาก LINE รอตรวจ"
        await pg.evaluate(() => { PY.tab = 'pend'; go('payments'); });
        await pg.waitForSelector('#pyLsl', { timeout: 20000 }).catch(() => {});
        await pg.waitForSelector('#pyLsl img', { timeout: 20000 }).catch(() => {});
        const li = await pg.evaluate(() => ({ head: (document.querySelector('#pyLsl .bs-note') || {}).innerText || '', cards: document.querySelectorAll('#pyLsl .py-card').length, img: !!document.querySelector('#pyLsl img') && document.querySelector('#pyLsl img').naturalWidth > 0, tab: (document.getElementById('pyTab-pend') || {}).innerText || '' }));
        check(pname + ': หน้าจ่ายบิล มีส่วน "สลิปจาก LINE รอตรวจ (n)" · แสดงรูปจริง · แท็บรอตรวจนับรวม · ไม่ล้นข้าง', [/สลิปจาก LINE รอตรวจ \(\d+\)/.test(li.head), li.cards >= 1, li.img, /\(\d+\)/.test(li.tab), (await over()) <= 0], [true, true, true, true, true]);
        await pg.evaluate(id => pyLslOpen(id), mine.id);
        await pg.waitForFunction(() => PY.f && PY.f.slipRef && PY.f.slipRef.length >= 8, null, { timeout: 25000 }).catch(() => {});
        const sc = await pg.evaluate(() => ({ ref: PY.f.slipRef, room: PY.f.room, tab: PY.tab, banner: !!document.getElementById('pyLslNote'), up: !!document.getElementById('pySlip'), confirmBtn: !!document.getElementById('pyConfirm'), save: !!document.getElementById('pyPending'), img: !!document.querySelector('#pyLslNote img') }));
        check(pname + ': เปิดตรวจสลิป LINE → ฟอร์มรับชำระกรอกห้อง · สแกน QR ในรูปได้เลขอ้างอิง · มีรูปในฟอร์ม · ไม่มีปุ่มยืนยันเลย/อัปโหลดซ้ำ · ไม่ล้นข้าง',
          [sc.ref.length >= 8, sc.room === R1, sc.tab, sc.banner, sc.up, sc.confirmBtn, sc.save, await over() <= 0], [true, true, 'pay', true, false, false, true, true]);
        await pg.fill('#pyAmt', '2750.00');
        await pg.evaluate(r => { PY.f.slipRef = r; }, 'LNUI' + Date.now());      // รูปตัวอย่างเดียวกันทั้งสองจอ — เลขอ้างอิงต้องไม่ซ้ำกัน
        await pg.evaluate(a => { PY.f.accountId = a; }, accId);
        const nPay = cfRows('BillPayments').length;
        await pg.click('#pyPending');
        await pg.waitForFunction(() => PY.tab === 'pend' && !PY.busy, null, { timeout: 25000 }).catch(() => {});
        await pg.waitForTimeout(300);
        const nowSlip = slips().filter(s => s.id === mine.id)[0], newPay = cfRows('BillPayments').slice(nPay)[0];
        check(pname + ': กดบันทึก → รายการ "รอตรวจ" ใหม่ (รูปจาก LINE) · สลิปปิดเป็น "บันทึกแล้ว" · ไม่มีรายการรอตรวจซ้ำ',
          [cfRows('BillPayments').length - nPay, newPay && newPay.status, newPay && String(newPay.slips).indexOf(mine.blobId) >= 0, nowSlip.status, nowSlip.paymentId === (newPay && newPay.id), await pg.evaluate(id => !document.getElementById('pyl-' + id), mine.id)], [1, 'รอตรวจ', true, 'บันทึกแล้ว', true, true]);
        const pendImg = await pg.evaluate(() => { const e = document.querySelector('#view .py-lsl-img img'); return e ? e.naturalWidth > 0 : null; });
        check(pname + ': รายการรอตรวจที่แนบรูป LINE โชว์รูปได้ · ไม่ล้นข้าง', [pendImg, (await over()) <= 0], [true, true]);
        // ไม่ใช่สลิป จากหน้าจอ
        await sendImg(U1);
        const mine2 = slips().filter(s => s.messageId === String(midN))[0];
        await pg.evaluate(() => { go('payments'); });
        await pg.waitForSelector('#pyl-' + mine2.id, { timeout: 20000 });
        await pg.evaluate(id => pyLslReject(id), mine2.id);
        await pg.waitForSelector('#modalRoot button', { timeout: 5000 }).catch(() => {});
        await pg.evaluate(() => { const bs = Array.from(document.querySelectorAll('#modalRoot button')); const b = bs.filter(x => /ตกลง|ยืนยัน|ใช่|ปิดรายการ/.test(x.innerText)).pop() || bs.pop(); if (b) b.click(); });
        await pg.waitForFunction(id => !document.getElementById('pyl-' + id), mine2.id, { timeout: 15000 }).catch(() => {});
        check(pname + ': ปุ่ม "ไม่ใช่สลิป" → ปิดรายการ ลบรูป', [slips().filter(s => s.id === mine2.id)[0].status, slips().filter(s => s.id === mine2.id)[0].blobId], ['ไม่ใช่สลิป', '']);

        // แท็บ LINE ในตั้งค่าบิล: ป้ายโควตา + ประวัติการส่ง
        for (const [usage, want] of [[250, 'warn'], [300, 'bad']]) {
          quotaProp(usage);
          await pg.evaluate(() => { BS.tab = 'line'; go('billSettings'); });
          await pg.waitForSelector('#lnLogTable', { timeout: 20000 }).catch(() => {});
          await pg.waitForTimeout(200);
          const lt = await pg.evaluate(() => { const e = document.getElementById('lnQuotaBanner'); return { b: e ? e.className : '', rows: document.querySelectorAll('#lnLogTable tbody tr').length, sum: (document.getElementById('lnLogSum') || {}).innerText || '', resend: document.querySelectorAll('[data-ln-resend]').length }; });
          check(pname + ': แท็บ LINE โควตา ' + usage + '/300 → ป้าย ' + (want === 'warn' ? 'เหลือง' : 'แดง') + ' · มีตารางประวัติการส่ง · ไม่ล้นข้าง', [new RegExp(want).test(lt.b), lt.rows >= 1, /ทั้งหมด \d+ รายการ/.test(lt.sum), (await over()) <= 0], [true, true, true, true]);
        }
        await pg.selectOption('#lnLogStatus', 'failed');
        await pg.click('#lnLogSearch');
        await pg.waitForFunction(() => Array.from(document.querySelectorAll('#lnLogTable tbody tr')).every(tr => /ส่งไม่สำเร็จ/.test(tr.innerText)), null, { timeout: 15000 }).catch(() => {});
        const fl = await pg.evaluate(() => ({ rows: document.querySelectorAll('#lnLogTable tbody tr').length, allFail: Array.from(document.querySelectorAll('#lnLogTable tbody tr')).every(tr => /ส่งไม่สำเร็จ/.test(tr.innerText)), resend: document.querySelectorAll('[data-ln-resend]').length }));
        check(pname + ': กรองสถานะ "ส่งไม่สำเร็จ" → เหลือเฉพาะแถวที่ล้มเหลว มีปุ่ม "ส่งใหม่" · ไม่ล้นข้าง', [fl.rows >= 1, fl.allFail, fl.resend >= 1, (await over()) <= 0], [true, true, true, true]);
        check(pname + ': ไม่มี JS error', errs, []);
        await bctx.close();
      }
      await browser.close();
      line.content = { mode: 'ok', mime: 'image/png', bytes: PNG };
    }
    await capi('billAccount.delete', { _session: ses, id: accId });
    for (const t of cf.app.readRows('Tenancies').filter(t => t.status === 'active' && [R1, R2].includes(t.room))) await capi('tenancy.end', { _session: ses, id: t.id, moveOutDate: tIso(0), reason: 'ทดสอบ 3e/3f' });
    quotaProp(12); line.usage = 12;
    line.calls.length = 0;
  }

  /* ================================================================ */
  section('14. เวลาไทยบน Cloudflare (เครื่องเป็น UTC) ตรงกับ Apps Script');
  const probe = `
    const app = (await import(${JSON.stringify(require('url').pathToFileURL(path.join(ROOT, 'cloudflare', 'dist', 'app.mjs')).href)})).createApp({});
    const D = app.internals.Date, U = app.internals.Utilities, out = [];
    for (const t of T) {
      const d = new D(t);
      out.push([d.getFullYear(), d.getMonth(), d.getDate(), d.getDay(), d.getHours(), d.getMinutes(), String(d),
        U.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss')]);
      const e = new D(d.getFullYear(), d.getMonth(), d.getDate()); out.push(e.getTime());
      const f = new D(t); f.setDate(f.getDate() + 40); f.setHours(0, 0, 0, 0); out.push(f.getTime());
      const g = new D(t); g.setMonth(g.getMonth() + 13); out.push(g.getTime());
    }
    out.push(new D('2026-03-05T08:30').getTime(), new D('2026-03-05').getTime(), new D(2569, 6, 1).getTime(), new D(99, 0, 1).getTime());
    out.push(U.computeDigest(U.DigestAlgorithm.SHA_256, 'ทดสอบ ภาษาไทย 🏢 ' + 'x'.repeat(200)));
    console.log(JSON.stringify(out));`;
  const T = [];
  for (let i = 0; i < 400; i++) T.push(Date.UTC(2020, 0, 1) + i * 3 * 86400000 + (i * 7919 % 86400) * 1000);
  T.push(Date.UTC(2026, 11, 31, 17, 30), Date.UTC(2026, 11, 31, 16, 59, 59), Date.UTC(2027, 1, 28, 18));
  const want = [];
  for (const t of T) {
    const d = new Date(t);
    const p = n => String(n).padStart(2, '0');
    want.push([d.getFullYear(), d.getMonth(), d.getDate(), d.getDay(), d.getHours(), d.getMinutes(), String(d).replace(/\([^)]*\)$/, '(Indochina Time)'),
      d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds())]);
    want.push(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime());
    const f = new Date(t); f.setDate(f.getDate() + 40); f.setHours(0, 0, 0, 0); want.push(f.getTime());
    const g = new Date(t); g.setMonth(g.getMonth() + 13); want.push(g.getTime());
  }
  want.push(new Date('2026-03-05T08:30').getTime(), new Date('2026-03-05').getTime(), new Date(2569, 6, 1).getTime(), new Date(99, 0, 1).getTime());
  want.push(Array.from(require('crypto').createHash('sha256').update('ทดสอบ ภาษาไทย 🏢 ' + 'x'.repeat(200), 'utf8').digest()).map(b => (b > 127 ? b - 256 : b)));
  const got = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', 'const T = ' + JSON.stringify(T) + ';' + probe],
    { env: Object.assign({}, process.env, { TZ: 'UTC' }), encoding: 'utf8' }));
  const bad = [];
  want.forEach((w, i) => { if (JSON.stringify(w) !== JSON.stringify(got[i])) bad.push({ i, want: w, got: got[i] }); });
  check('วันที่/เวลา ' + want.length + ' แบบ บนเครื่อง UTC ได้ผลเหมือน Apps Script เวลาไทยทุกตัว', bad.slice(0, 3), []);

  console.log('\n════════════════════════════\nผ่าน ' + pass + ' · ไม่ผ่าน ' + fail);
  db.close();
  try { fs.unlinkSync(dbFile); } catch (e) { /* ช่างมัน */ }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
