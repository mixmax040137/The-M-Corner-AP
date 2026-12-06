/**
 * verify-bundle.js — ตรวจว่าไฟล์ 2 ไฟล์ที่จะเอาไปวางใน Apps Script ใช้งานได้จริง
 *   1) โหลด build/Code.gs เข้า runtime จำลอง แล้วเช็คตรรกะสำคัญ
 *   2) เปิด build/Index.html ด้วย Chromium จริง โดยต่อ google.script.run เข้ากับ Code.gs ตัวเดียวกัน
 */
require('../test/mock-gas.js');
const fs = require('fs'), path = require('path'), vm = require('vm');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const OUT = process.env.TEST_OUT || require('os').tmpdir() + '/mcorner-test';
require('fs').mkdirSync(OUT, { recursive: true });

let pass = 0, fail = 0;
const check = (n, ok, extra) => {
  if (typeof ok !== 'boolean') throw new Error('check() รับได้เฉพาะ boolean — ข้อ: ' + n);
  if (ok) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (extra ? '  → ' + extra : '')); }
};

/* ---------- 1) ฝั่งเซิร์ฟเวอร์ ---------- */
console.log('\n── build/Code.gs ──');
vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'build', 'Code.gs'), 'utf8'), { filename: 'Code.gs' });
setupSystem();
seedHistoricalData();

check('นิยามชีตครบ 27 (13 เดิม + 14 ตาราง Bill/Horga ของ Cloudflare)', Object.keys(SHEETS).length === 27);
check('Apps Script เห็นเพียง 13 ชีต ไม่มีชื่อขึ้นต้น Bill', hostSheets_().length === 13 && !hostSheets_().some(n => /^bill/i.test(n)));
check('รายการซื้อ 94 รายการ', readRows_(SHEETS.PURCHASES).length === 94);
check('ยอดชำระหนี้ 5,049,654', Math.round(debtSummary_('หนี้หลัก', 'all').paid) === 5049654);
check('รายรับ-รายจ่าย 32 รายการ', readRows_(SHEETS.FINANCE).length === 32);
check('มีคำสั่ง API ครบ 139 คำสั่ง', Object.keys(API_ROUTES).length === 139);
check('มีบัญชีผู้ดูแลคนแรกให้ล็อกอิน', !!findUser_('admin'), true);
const adminKey = getSetting_('admin_token', ''), viewKey = getSetting_('view_token', '');
check('มีกุญแจผู้ดูแลและกุญแจแชร์', !!(adminKey && viewKey && adminKey !== viewKey), true);
// เปิดลิงก์เปล่า ๆ ต้องได้หน้าเว็บ (แล้วไปเจอหน้าล็อกอิน) ไม่ใช่หน้าปฏิเสธ
{
  const st = require('../test/mock-gas.js').store;
  const realUser = global.Session.getActiveUser;
  global.Session.getActiveUser = () => ({ getEmail: () => '' });   // คนนอกที่เปิดลิงก์มา ไม่ใช่เจ้าของชีต

  doGet({ parameter: {} });
  check('doGet ไม่มีกุญแจ → ยังเปิดหน้าเว็บได้ (ไปเจอหน้าล็อกอิน)', st.lastTemplate.role === 'none',
        'ได้บทบาท ' + st.lastTemplate.role);
  doGet({ parameter: { key: adminKey } });
  check('doGet ด้วยกุญแจกู้ระบบ → เข้าเป็นผู้ดูแล', st.lastTemplate.role === ROLE.ADMIN,
        'ได้บทบาท ' + st.lastTemplate.role);
  check('doGet ส่งธีมไปให้หน้าเว็บด้วย', typeof st.lastTemplate.theme === 'string', String(st.lastTemplate.theme));

  // กุญแจถูกฝังดิบ ๆ ในแท็ก script จึงต้องไม่มีอักขระที่หลุดออกจากเครื่องหมายคำพูดได้เลย
  doGet({ parameter: { key: '"></script><script>alert(1)//' } });
  check('doGet กรองอักขระอันตรายออกจากกุญแจก่อนฝังลงหน้า',
        !/[^A-Za-z0-9_-]/.test(st.lastTemplate.accessKey), String(st.lastTemplate.accessKey));

  global.Session.getActiveUser = realUser;
}
setSetting_('share_link_enabled', 'เปิด');

/* ---------- 1b) ไฟล์เดียวจบ ---------- */
console.log('\n── build/AllInOne.gs ──');
{
  const vmAll = require('vm').createContext(Object.assign({}, global, { console }));
  const allSrc = fs.readFileSync(path.join(ROOT, 'build', 'AllInOne.gs'), 'utf8');
  require('vm').runInContext(allSrc, vmAll, { filename: 'AllInOne.gs' });
  const embedded = vmAll.indexHtml_();
  const original = fs.readFileSync(path.join(ROOT, 'build', 'Index.html'), 'utf8');
  check('HTML ที่ฝังไว้ถอดกลับตรงกับต้นฉบับเป๊ะ', embedded === original,
        'ยาว ' + embedded.length + ' vs ' + original.length);
  check('มีทั้งโค้ดเซิร์ฟเวอร์และหน้าเว็บในไฟล์เดียว',
        typeof vmAll.START_HERE === 'function' && typeof vmAll.doGet === 'function' && embedded.length > 100000);
  check('ไม่เรียกไฟล์ HTML แยกอีกแล้ว', allSrc.indexOf("createTemplateFromFile('Index')") < 0);
}

/* ---------- 2) ฝั่งหน้าเว็บ ---------- */
(async () => {
  console.log('\n── build/Index.html ──');

  // ค่าก่อสร้างยังผ่อนอยู่ แสดงในหน้าหนี้สินด้วย (ก้อนเดียวกัน ตัวเลขเชื่อมกัน)
  { const b = readRows_(SHEETS.DEBTS).find(d => d.title.indexOf('ค่าก่อสร้าง') >= 0);
    saveDebt_(Object.assign({}, b, { alsoIn: 'หนี้รอง' })); }

  // งานซ่อมห้อง 211 ที่นัดไว้ปีหน้า — ต้องเห็นในหน้าปีนี้ (เคยหายจากหน้าจอจนผู้ใช้กรอกซ้ำ 3 ครั้ง)
  saveRoomRepair_({ room: '211', bookDate: (new Date().getFullYear() + 1) + '-01-01', items: '211 ย้ายออก | ทำความสะอาด' });

  // เตรียมคำตอบของทุกคำสั่งไว้ล่วงหน้า (เพราะเบราว์เซอร์คุยกับ Node ตรง ๆ ไม่ได้)
  const fx = {};
  const put = (a, p) => { fx[a + '|' + JSON.stringify(p || {})] = api(a, Object.assign({ _key: adminKey }, p)); };
  // ทุกปีที่มีข้อมูลจริง ไม่ใช่แค่ 2-3 ปีล่าสุด — ผู้ใช้เลือกปีไหนก็ได้จากช่องด้านบน
  // ถ้าเตรียมไว้ไม่ครบ ปีที่เหลือจะไม่เคยถูกทดสอบเลย
  const years = ['all'].concat(uniqueYears_(readRows_(SHEETS.FINANCE)
    .concat(readRows_(SHEETS.PURCHASES)).concat(readRows_(SHEETS.ROOM_REPAIRS))
    .concat(readRows_(SHEETS.AC_SERVICE)).concat(readRows_(SHEETS.DEBT_PAYMENTS)),
    ['date', 'buyDate', 'repairDate', 'bookDate', 'serviceDate', 'payDate']).map(String));
  put('app.bootstrap', {}); put('app.version', {});
  years.forEach(year => {
    put('app.dashboard', { year });
    ['หนี้หลัก', 'หนี้รอง'].forEach(l => { put('debt.summary', { ledger: l, year }); put('debt.payments', { ledger: l, year }); });
    put('purchase.summary', { year }); put('purchase.list', { year, category: '', q: '' });
    put('finance.summary', { year }); put('finance.list', { year, kind: '' });
    put('ac.matrix', { year }); put('repair.matrix', { year });
    put('building.summary', { year }); put('building.list', { year, zone: '', status: '' });
    put('report.costPerRoom', { year });
  });
  put('room.list', {}); put('report.upcoming', { days: 90 });
  // หน้ารายละเอียดรายห้อง — เดิมไม่มี fixture ให้ หน้านี้จึงไม่เคยถูกทดสอบเลย
  ['111', '212', '514'].forEach(room => { put('room.profile', { room }); put('asset.list', { room }); });
  put('backup.sheets', {}); put('share.links', {}); put('backup.history', {});
  // ใส่ค่าลับจำลอง เพื่อพิสูจน์ว่ามันไม่หลุดไปโผล่ในหน้าเว็บ
  const SECRET_PROBE = 'DOORCODE-999888-PROBE';
  setSetting_('door_code', SECRET_PROBE);
  setSetting_('admin_code', SECRET_PROBE + '-ADMIN');
  put('settings.list', {}); put('auth.devices', {}); put('user.list', {});
  put('app.alerts', {});
  // ปฏิทินงานรวม: เตรียมไว้ 2 ปีรอบเดือนนี้ ให้กดเลื่อนเดือนในตัวอย่างได้
  for (let k = -12; k <= 14; k++) { const d = new Date(new Date().getFullYear(), new Date().getMonth() + k, 1);
    put('calendar.month', { ym: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') }); }

  // auth.me ต้องตอบว่าล็อกอินแล้ว ไม่งั้นหน้าเว็บจะค้างอยู่ที่หน้าล็อกอิน
  // คำตอบปลอมของคำสั่งที่ "บันทึกข้อมูล" ไว้ทดสอบว่าหน้าเว็บจดรุ่นข้อมูลใหม่หลังบันทึก
  // (ไม่เรียก api จริง เพราะไม่อยากให้ข้อมูลทดสอบไปปนกับ fixture ชุดอื่น)
  fx['purchase.save|{"record":{"item":"ทดสอบ","price":1,"buyDate":"2026-01-01"}}'] =
    { ok: true, data: { id: 'PUR-TEST' } };

  // ห้องพัดลม: ตอบรับคำสั่งสลับแอร์/พัดลมของทุกห้อง
  ROOMS.forEach(function (room) { ['แอร์', 'พัดลม'].forEach(function (c) {
    fx['room.setCooling|' + JSON.stringify({ room: room, cooling: c })] = { ok: true, data: { room: room, cooling: c, changed: true } };
  }); });

  // เปลี่ยนสถานะล้างแอร์จากตาราง — เตรียมคำตอบไว้ทั้งกรณีสำเร็จและกรณีเติมวันที่ให้
  // เตรียมให้ทุกแถว เพราะไม่รู้ว่าหน้าเว็บจะเรียงแถวไหนขึ้นก่อนในปีที่เลือก
  readRows_(SHEETS.AC_SERVICE).forEach(function (r) {
    fx['ac.setStatus|' + JSON.stringify({ id: r.id, status: 'ยกเลิก' })] =
      { ok: true, data: { id: r.id, status: 'ยกเลิก' } };
    fx['ac.setStatus|' + JSON.stringify({ id: r.id, status: 'ดำเนินการแล้ว' })] =
      { ok: true, data: { id: r.id, status: 'ดำเนินการแล้ว', filledDate: '2026-09-07' } };
  });

  const meAdmin = api('auth.me', { _key: adminKey });
  const meViewer = api('auth.me', { _key: viewKey });
  fx['auth.me|{}'] = meAdmin;

  // เรนเดอร์ template แบบเดียวกับ Apps Script ของจริง:
  //   <?=  expr ?>  พิมพ์ค่าโดย escape HTML  (ถ้าใช้ในแท็ก script จะพัง เพราะ &quot; ไม่ถูกถอดกลับ)
  //   <?!= expr ?>  พิมพ์ค่าดิบ
  // จำลองให้ตรงจุดนี้สำคัญมาก — เคยพลาดมาแล้วจนกุญแจไม่ถึงหน้าเว็บ
  const tplVars = { appName: APP.NAME, subtitle: APP.SUBTITLE, version: APP.VERSION,
                    accessKey: adminKey, role: ROLE.ADMIN, theme: 'ตามเครื่อง' };
  const htmlEscape = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function renderTemplate(tpl, vars) {
    return tpl.replace(/<\?(!?)=\s*([\s\S]*?)\s*\?>/g, (m, force, expr) => {
      const val = Function('JSON', ...Object.keys(vars), 'return (' + expr + ')')(JSON, ...Object.values(vars));
      return force ? String(val) : htmlEscape(val);
    });
  }

  let html = renderTemplate(fs.readFileSync(path.join(ROOT, 'build', 'Index.html'), 'utf8'), tplVars);
  check('แทนค่า template ครบ ไม่มี <?= เหลือ', !/<\?/.test(html), (html.match(/<\?[^>]{0,40}/g) || []).join(' '));
  check('กุญแจถึงหน้าเว็บโดยไม่ถูก escape',
        html.indexOf('var ACCESS_KEY = "' + adminKey + '"') > 0 &&
        html.indexOf('&quot;') !== html.indexOf('var ACCESS_KEY'),
        (html.split('\n').find(l => l.includes('ACCESS_KEY')) || '').trim());

  const stub = `<script>
    var __FX__ = ${JSON.stringify(fx)};
    // google.script.run คืน object ใหม่ทุกครั้งที่ต่อ handler (ของจริงก็ทำแบบนี้)
    // ถ้าใช้ object เดียวร่วมกัน การเรียกพร้อมกันหลายคำสั่งจะทับ handler กันเอง
    function mkRunner(h){
      return {
        withSuccessHandler: function(cb){ return mkRunner({ s: cb, f: h.f }); },
        withFailureHandler: function(cb){ return mkRunner({ s: h.s, f: cb }); },
        api: function(a, p){
          var body = {}; Object.keys(p||{}).forEach(function(k){ if (k !== '_key' && k !== '_session') body[k] = p[k]; });
          var key = a + '|' + JSON.stringify(body);
          setTimeout(function(){
            var res = __FX__[key];
            if (res) h.s(res);
            else if (h.f) h.f(new Error('ไม่มี fixture: ' + key));
            else h.s({ ok:false, error:'ไม่มี fixture: ' + key });
          }, 10);
        }
      };
    }
    window.google = { script: { run: mkRunner({}) } };
  </script>`;
  const file = path.join(OUT, 'bundle-index.html');
  fs.writeFileSync(file, html.replace('</head>', stub + '</head>'));

  // เครื่องนี้มี chromium ติดตั้งไว้แล้ว ไม่ต้องให้ playwright ไปโหลดใหม่
  const CHROME = '/opt/pw-browsers/chromium';
  const b = await chromium.launch(fs.existsSync(CHROME) ? { executablePath: CHROME } : {});
  const pg = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/net::|ERR_/.test(m.text())) errs.push(m.text()); });
  await pg.goto(require('url').pathToFileURL(file).href);
  await pg.waitForTimeout(1200);

  check('ไม่มี JS error', errs.length === 0, errs.join(' | '));
  const vars = await pg.evaluate(() => ({
    key: typeof ACCESS_KEY !== 'undefined' ? ACCESS_KEY : null,
    role: typeof USER_ROLE !== 'undefined' ? USER_ROLE : null,
    edit: typeof canEdit === 'function' ? canEdit() : null
  }));
  check('ตัวแปรกุญแจถูกประกาศในหน้าเว็บ', vars.key === adminKey, 'ได้ ' + JSON.stringify(vars.key));
  check('บทบาทถูกส่งถึงหน้าเว็บ', vars.role === ROLE.ADMIN, 'ได้ ' + JSON.stringify(vars.role));
  check('canEdit() คืน true สำหรับผู้ดูแล', vars.edit === true, 'ได้ ' + JSON.stringify(vars.edit));
  check('CSS ถูกฝังมาด้วย', await pg.evaluate(() => getComputedStyle(document.querySelector('.nav')).width) !== 'auto');
  const navCount = await pg.$$eval('.nav-item', e => e.length);
  check('เมนู 12 หน้า', navCount === 12, 'ได้ ' + navCount);
  // ตั้งค่าบิลเก็บบน Cloudflare อย่างเดียว — เว็บ Apps Script (ตัวสำรอง) ต้องไม่มีเมนูนี้ และเข้าทาง #billSettings ไม่ได้
  {
    const navText = await pg.$$eval('.nav-item', e => e.map(x => x.innerText).join(' | '));
    check('เว็บ Apps Script ไม่มีเมนู "ตั้งค่าบิล"', !/ตั้งค่าบิล/.test(navText), navText);
    check('bootstrap ของ Apps Script บอกว่าไม่มีตั้งค่าบิล', await pg.evaluate(() => S.boot.billSettings) === false,
      String(await pg.evaluate(() => S.boot.billSettings)));
    await pg.evaluate(() => go('billSettings'));
    await pg.waitForTimeout(300);
    const at = await pg.evaluate(() => ({ page: S.page, title: document.getElementById('pageTitle').textContent }));
    check('เปิดหน้าตั้งค่าบิลบน Apps Script ไม่ได้ (พาไปหน้าแรกแทน)', at.page !== 'billSettings' && at.title !== 'ตั้งค่าบิล', JSON.stringify(at));
    check('เว็บ Apps Script ไม่มีเมนู "รายงานสรุป" และเข้าทาง #billReports ไม่ได้', await (async () => { const nav3 = await pg.$$eval('.nav-item', e => e.map(x => x.innerText).join(' | ')); await pg.evaluate(() => go('billReports')); await pg.waitForTimeout(300); return !/รายงานสรุป/.test(nav3) && (await pg.evaluate(() => S.page)) !== 'billReports'; })());
    check('รายงานสรุป: CSV มี BOM + หัวคอลัมน์ไทย + กันสูตร Excel ในข้อความ', await pg.evaluate(() => { RP.tab = 'cash'; RP.month = '2026-12'; RP.data = { head: { name: 'ทดสอบ', taxId: '' }, days: [{ date: '2026-12-01', items: [{ desc: '=HYPERLINK("x")', inSatang: 12345, outSatang: 0, balance: 12345 }] }], totalIn: 12345, totalOut: 0, balance: 12345, keepNote: 'เก็บเอกสารไว้ 5 ปี' }; const t = rpCsvText(); return t.charCodeAt(0) === 0xFEFF && /วันที่,รายการ,รับ,จ่าย,คงเหลือสะสม/.test(t) && t.indexOf("'=HYPERLINK") >= 0 && /123\.45/.test(t); }));
    check('เว็บ Apps Script ไม่มีเมนู "บิลค่าเช่า" และเข้าทาง #invoices ไม่ได้', await (async () => { const nav2 = await pg.$$eval('.nav-item', e => e.map(x => x.innerText).join(' | ')); await pg.evaluate(() => go('invoices')); await pg.waitForTimeout(300); return !/บิลค่าเช่า/.test(nav2) && (await pg.evaluate(() => S.page)) !== 'invoices'; })());
  }

  for (const p of ['dashboard','calendar','debtMain','debtSub','purchases','finance','ac','repairs','building','rooms','reports','settings']) {
    await pg.evaluate(x => go(x), p);
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const t = await pg.$eval('#view', e => e.innerText);
    check('หน้า ' + p.padEnd(10), t.length > 80 && !/โหลดข้อมูลไม่สำเร็จ|undefined/.test(t), t.slice(0, 80).replace(/\n/g, ' '));
  }
  await pg.evaluate(() => go('reports')); await pg.waitForTimeout(400);
  check('หน้ารายงานมีการ์ดลิงก์แชร์', (await pg.$eval('#view', e => e.innerText)).includes('ลิงก์แชร์'));

  // ทุกฟังก์ชันที่ปุ่มเรียกต้องมีอยู่จริง (กันกรณีลืมใส่ฟังก์ชันตอนรวมไฟล์)
  const missing = new Set();
  for (const p of ['dashboard','debtMain','purchases','finance','ac','repairs','building','rooms','reports']) {
    await pg.evaluate(x => go(x), p);
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const gone = await pg.evaluate(() => {
      const out = [];
      document.querySelectorAll('[onclick]').forEach(el => {
        // จับเฉพาะการเรียกฟังก์ชันระดับ global ไม่นับเมธอด เช่น this.select()
        (el.getAttribute('onclick') || '').replace(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g, (m, pre, fn) => {
          const kw = ['if','for','while','return','function','typeof','new','JSON','Number','String','Array','Object','catch','switch'];
          if (typeof window[fn] !== 'function' && kw.indexOf(fn) < 0) out.push(fn);
          return m;
        });
      });
      return out;
    });
    gone.forEach(f => missing.add(f));
  }
  check('ปุ่มทุกปุ่มเรียกฟังก์ชันที่มีอยู่จริง', missing.size === 0, [...missing].join(', '));
  await pg.screenshot({ path: OUT + '/bundle-reports.png' });

  // โหมดดูอย่างเดียว
  const ro = renderTemplate(fs.readFileSync(path.join(ROOT, 'build', 'Index.html'), 'utf8'),
                            Object.assign({}, tplVars, { accessKey: viewKey, role: ROLE.VIEWER }));
  const f2 = path.join(OUT, 'bundle-readonly.html');
  const fxRo = Object.assign({}, fx, {
    'auth.me|{}': meViewer,
    'app.bootstrap|{}': api('app.bootstrap', { _key: viewKey })
  });
  const stubRo = stub.replace(JSON.stringify(fx), JSON.stringify(fxRo));
  fs.writeFileSync(f2, ro.replace('</head>', stubRo + '</head>'));
  const pg2 = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  await pg2.goto(require('url').pathToFileURL(f2).href);
  await pg2.waitForTimeout(1000);
  await pg2.evaluate(() => go('purchases'));
  await pg2.waitForFunction(() => /856,404/.test(document.getElementById('view').innerText), { timeout: 5000 });
  const editBtns = await pg2.$$eval('#view [onclick]', els =>
    els.filter(e => /form[A-Z]|del[A-Z]/.test(e.getAttribute('onclick') || '')).length);
  check('โหมดดูอย่างเดียว: ไม่มีปุ่มแก้ไข/ลบเหลือ', editBtns === 0, 'ยังเหลือ ' + editBtns + ' ปุ่ม');
  check('โหมดดูอย่างเดียว: ยังเห็นข้อมูลครบ',
    (await pg2.$eval('#view', e => e.innerText)).includes('856,404'));
  await pg2.screenshot({ path: OUT + '/bundle-readonly.png' });

  /* ---------- หน้าล็อกอิน · PIN · ธีม ---------- */
  console.log('\n── หน้าล็อกอิน / PIN / ธีม ──');
  {
    // ยังไม่ได้ล็อกอิน — ต้องเจอหน้าล็อกอิน ไม่ใช่ข้อมูลหอพัก
    // ต้องปลอมเป็นคนนอกก่อน ไม่งั้นทางลัด "เจ้าของชีตเข้าได้เสมอ" จะทำให้ล็อกอินผ่านไปเลย
    const realUser3 = global.Session.getActiveUser;
    global.Session.getActiveUser = () => ({ getEmail: () => '' });
    const meNobody = api('auth.me', {});
    global.Session.getActiveUser = realUser3;
    check('ผู้ที่ยังไม่ล็อกอินได้ signedIn = false', meNobody.data.signedIn === false, JSON.stringify(meNobody.data));
    const fxOut = Object.assign({}, fx, { 'auth.me|{}': meNobody });
    const fOut = path.join(OUT, 'bundle-login.html');
    const stubOut = stub.replace(JSON.stringify(fx), JSON.stringify(fxOut));
    const outHtml = renderTemplate(fs.readFileSync(path.join(ROOT, 'build', 'Index.html'), 'utf8'),
                                   Object.assign({}, tplVars, { accessKey: '', role: 'none' }));
    fs.writeFileSync(fOut, outHtml.replace('</head>', stubOut + '</head>'));

    const p3 = await b.newPage({ viewport: { width: 500, height: 900 } });
    const errs3 = [];
    p3.on('pageerror', e => errs3.push(e.message));
    await p3.goto(require('url').pathToFileURL(fOut).href);
    await p3.waitForSelector('#lgGo', { timeout: 5000 }).catch(() => {});

    check('ยังไม่ล็อกอิน → เจอหน้าล็อกอิน', await p3.$('#lgGo') !== null);
    check('มีช่องชื่อผู้ใช้และรหัสผ่าน', (await p3.$('#lgUser')) !== null && (await p3.$('#lgPass')) !== null);
    check('หน้าล็อกอินไม่มี JS error', errs3.length === 0, errs3.join(' | '));
    check('ข้อมูลหอพักถูกบังไว้จนกว่าจะล็อกอิน',
          await p3.evaluate(() => document.body.classList.contains('locked')));

    // กรอกไม่ครบต้องเตือน ไม่ใช่ยิงคำสั่งไปเลย
    await p3.click('#lgGo');
    await p3.waitForTimeout(200);
    check('กรอกไม่ครบแล้วขึ้นข้อความเตือน',
          await p3.evaluate(() => { const e = document.getElementById('authErr'); return !!e && !e.hidden; }));

    // หน้า PIN
    await p3.evaluate(() => { AUTH.device = 'DEVTOKEN'; showPin(); });
    await p3.waitForTimeout(200);
    check('เปิดหน้า PIN ได้', await p3.$('#pinDots') !== null);
    check('มีจุดครบ 6 จุด', await p3.$$eval('#pinDots i', e => e.length) === 6);
    check('มีแป้นตัวเลขครบ 12 ปุ่ม', await p3.$$eval('.pin-k', e => e.length) === 12);
    await p3.evaluate(() => { pinPush('1'); pinPush('2'); pinPush('3'); });
    check('กดเลขแล้วจุดติดตามจำนวนที่กด',
          await p3.$$eval('#pinDots i.on', e => e.length) === 3);
    await p3.evaluate(() => pinBack());
    check('กดลบแล้วจุดลดลง', await p3.$$eval('#pinDots i.on', e => e.length) === 2);
    await p3.screenshot({ path: OUT + '/bundle-pin.png' });
    await p3.close();
  }

  {
    // ธีม — สลับได้จริงและมีผลกับสีพื้น
    const p4 = await b.newPage({ viewport: { width: 1200, height: 900 } });
    await p4.goto(require('url').pathToFileURL(file).href);
    await p4.waitForTimeout(900);
    const bgOf = () => p4.evaluate(() => getComputedStyle(document.body).backgroundColor);

    await p4.evaluate(() => setTheme('สว่าง', true));
    const light = await bgOf();
    check('เลือกธีมสว่างแล้วติดป้าย light',
          await p4.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light');

    await p4.evaluate(() => setTheme('มืด', true));
    const dark = await bgOf();
    check('เลือกธีมมืดแล้วติดป้าย dark',
          await p4.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark');
    check('สีพื้นหลังเปลี่ยนจริงเมื่อสลับธีม', light !== dark, light + ' vs ' + dark);

    await p4.evaluate(() => setTheme('ตามเครื่อง', true));
    check('เลือกตามเครื่องแล้วเอาป้ายออก',
          await p4.evaluate(() => document.documentElement.getAttribute('data-theme')) === null);

    await p4.evaluate(() => cycleTheme());
    check('ปุ่มสลับธีมบนแถบหัวใช้งานได้',
          await p4.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light');

    // หน้าตั้งค่า
    await p4.evaluate(() => setTheme('มืด', true));
    await p4.evaluate(() => go('settings'));
    await p4.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const txt = await p4.$eval('#view', e => e.innerText);
    check('หน้าตั้งค่ามีบัญชีของฉัน', txt.includes('บัญชีของฉัน'));
    check('หน้าตั้งค่ามีตัวเลือกธีม', await p4.$$eval('.theme-opt', e => e.length) === 3);
    check('ธีมที่ใช้อยู่ถูกไฮไลต์', await p4.$$eval('.theme-opt.on', e => e.length) === 1);
    check('หน้าตั้งค่ามีตารางผู้ใช้', txt.includes('ผู้ใช้ในระบบ'));
    const rawHtml = await p4.content();
    check('ค่ารหัสเข้าตึกไม่หลุดมาที่หน้าเว็บเลย', !rawHtml.includes(SECRET_PROBE), 'พบค่าลับในหน้า!');
    check('หน้าตั้งค่าบอกว่าค่าลับอยู่ในชีต', txt.includes('ไม่แสดงที่นี่เพื่อความปลอดภัย'));
    check('หน้าตั้งค่ามีปุ่มบันทึก', await p4.$$eval('#view [onclick*="saveSettingsForm"]', e => e.length) >= 1);
    await p4.screenshot({ path: OUT + '/bundle-settings-dark.png', fullPage: true });
    await p4.close();
  }

  /* ---------- เช็คลิสต์งานซ่อม ---------- */
  console.log('\n── เปลี่ยนสถานะล้างแอร์จากตารางตรง ๆ ──');
  {
    await pg.evaluate(() => { S.year = '2026'; go('ac'); });
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 });
    await pg.waitForTimeout(350);

    check('ช่องสถานะเป็นช่องเลือกได้ ไม่ต้องเปิดฟอร์ม',
      await pg.$$eval('.st-sel', e => e.length) > 0,
      await pg.$$eval('.st-sel', e => e.length));
    check('ตัวเลือกครบตามที่ระบบกำหนด',
      JSON.stringify(await pg.$eval('.st-sel', e => [].slice.call(e.options).map(o => o.value))) ===
      JSON.stringify(['นัดหมายแล้ว', 'ดำเนินการแล้ว', 'เลื่อนนัด', 'ยกเลิก']));
    check('มีสีตามสถานะเหมือนป้ายเดิม',
      /st-sel (ok|info|warn|dgr|mute)/.test(await pg.$eval('.st-sel', e => e.className)));
    check('จำค่าเดิมไว้เผื่อบันทึกไม่ผ่าน',
      !!(await pg.$eval('.st-sel', e => e.getAttribute('data-prev'))));
    check('ช่องเลือกกดโดนง่ายพอ (สูงอย่างน้อย 22px)',
      await pg.$eval('.st-sel', e => e.getBoundingClientRect().height) >= 22);

    // จับแถวแรกที่แสดงอยู่จริง (เตรียมคำตอบจำลองไว้ให้ทุกแถวแล้ว)
    const target = await pg.evaluate(() => {
      const sel = document.querySelector('.st-sel');
      if (!sel) return null;
      sel.id = 'acProbe';
      return { before: sel.value, cls: sel.className };
    });
    check('เจอแถวที่จะทดสอบ', !!target);

    if (target) {
      // ดักดูว่าส่งคำสั่งอะไรออกไปบ้าง — นี่คือสัญญาที่แท้จริงของฟีเจอร์นี้
      // (หลังบันทึกสำเร็จ ตารางจะถูกวาดใหม่ ปุ่มเดิมจึงหายไปตามปกติ)
      await pg.evaluate(() => {
        window.__calls = [];
        const real = window.callApi;
        window.callApi = function (a, p) { window.__calls.push({ a: a, p: p }); return real(a, p); };
      });
      // อ่านผลในจังหวะเดียวกับที่กด — โค้ดซิงโครนัสทำงานก่อนคำตอบจากเซิร์ฟเวอร์เสมอ
      // จึงวัดได้ว่า "ขยับทันที" จริงไหม โดยไม่ต้องแข่งกับการวาดตารางใหม่
      const mid = await pg.evaluate(() => {
        const s = document.getElementById('acProbe');
        const before = s.className;
        s.value = 'ยกเลิก';
        s.dispatchEvent(new Event('change', { bubbles: true }));
        return { before: before, cls: s.className, off: s.disabled };
      });
      check('กดเปลี่ยนแล้วสีขยับทันที ไม่ต้องรอเซิร์ฟเวอร์',
        mid.cls !== mid.before, mid.before + ' → ' + mid.cls);
      check('ระหว่างบันทึกล็อกช่องไว้ กันกดซ้ำ', mid.off === true, String(mid.off));

      await pg.waitForTimeout(900);
      const calls = await pg.evaluate(() => window.__calls);
      const sent = calls.filter(c => c.a === 'ac.setStatus')[0];
      check('ส่งคำสั่งเปลี่ยนสถานะออกไปจริง', !!sent, JSON.stringify(calls.map(c => c.a)));
      check('ส่งสถานะใหม่ไปถูกต้อง', !!sent && sent.p.status === 'ยกเลิก', sent && JSON.stringify(sent.p));
      check('ส่งรหัสรายการไปด้วย', !!sent && !!sent.p.id, sent && JSON.stringify(sent.p));
      check('บันทึกเสร็จแล้วดึงข้อมูลใหม่ให้ตัวเลขด้านบนตรง',
        calls.some(c => c.a === 'ac.matrix'), JSON.stringify(calls.map(c => c.a)));
    }

    // บันทึกไม่ผ่าน ต้องย้อนค่ากลับ ไม่ใช่ค้างค่าที่ยังไม่ได้บันทึก
    const rolled = await pg.evaluate(() => {
      const s = document.querySelector('.st-sel');
      s.id = 'acProbe2';
      s.setAttribute('data-prev', 'นัดหมายแล้ว');
      s.value = 'เลื่อนนัด';
      changeStatus('ac.setStatus', 'ไม่มีรหัสนี้', s);
      return true;
    });
    await pg.waitForTimeout(800);
    check('บันทึกไม่ผ่าน แล้วย้อนค่ากลับให้',
      await pg.evaluate(() => document.getElementById('acProbe2').value) === 'นัดหมายแล้ว',
      await pg.evaluate(() => document.getElementById('acProbe2').value));

    // คนที่ดูอย่างเดียวต้องไม่ได้ช่องเลือก
    check('คนที่เปิดดูอย่างเดียวเห็นเป็นป้ายธรรมดา',
      await pg.evaluate(() => {
        const real = window.CAN_EDIT;
        window.CAN_EDIT = false;
        const html = statusSelect({ id: 'X', status: 'ดำเนินการแล้ว' }, 'ac.setStatus', ['ดำเนินการแล้ว']);
        window.CAN_EDIT = real;
        return html.indexOf('<select') < 0 && html.indexOf('<span') === 0;
      }));

    check('หน้าล้างแอร์ไม่มี JS error', errs.length === 0, errs.join(' | '));
  }

  console.log('\n── ห้องพัดลม (ไม่มีแอร์) ──');
  {
    // หน้าเว็บทดสอบตอบจาก fixture ที่เตรียมไว้ (สถานะไม่เปลี่ยนตาม) — ตรวจหน้าจอด้วยข้อมูลชุดที่มีห้องพัดลม
    // และตรวจว่าปุ่มส่งคำสั่งถูกต้อง (ตรรกะฝั่งเซิร์ฟเวอร์ตรวจแล้วใน test/run.js)
    await pg.evaluate(() => { S.year = '2026'; go('ac'); });
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 });
    const room = await pg.evaluate(() => S.cache.ac.rooms[0].room);
    await pg.evaluate(r => openAcRoom(r), room);
    check('ห้องแอร์มีปุ่ม "ห้องนี้ไม่มีแอร์"', await pg.$$eval('#modalRoot button', b => b.some(x => /ห้องนี้ไม่มีแอร์/.test(x.innerText))));
    await pg.evaluate(() => { window.__calls = []; [...document.querySelectorAll('#modalRoot button')].find(x => /ห้องนี้ไม่มีแอร์/.test(x.innerText)).click(); });
    await pg.waitForTimeout(200);
    check('กดแล้วส่งคำสั่งตั้งเป็นห้องพัดลม',
      JSON.stringify((await pg.evaluate(() => window.__calls)).filter(c => c.a === 'room.setCooling').map(c => c.p)) ===
      JSON.stringify([{ room: room, cooling: 'พัดลม' }]));
    await pg.waitForTimeout(400);

    // แสดงผลเมื่อห้องนี้เป็นห้องพัดลม
    const view = await pg.evaluate(r => {
      const d = JSON.parse(JSON.stringify(S.cache.ac));
      const x = d.rooms.find(y => y.room === r);
      x.fan = true; x.state = 'ห้องพัดลม'; x.nextDue = '';
      d.fanRooms = [r]; d.acRooms = d.rooms.length - 1;
      S.cache.ac = d;
      document.getElementById('view').innerHTML = ROUTES.ac.render(d);
      const el = [...document.querySelectorAll('#view .room')].find(c => c.querySelector('.no').innerText.trim() === r);
      return { cls: el.className, txt: el.innerText, kpi: document.querySelector('#view .kpi').innerText };
    }, room);
    check('ผังล้างแอร์โชว์ "ห้องพัดลม"', /s-fan/.test(view.cls) && /ห้องพัดลม/.test(view.txt), JSON.stringify(view));
    check('ตัวเลขนับเฉพาะห้องแอร์ (23 ห้อง)', /\/23 ห้อง/.test(view.kpi) && /ห้องพัดลม 1 ห้อง/.test(view.kpi), view.kpi);
    await pg.screenshot({ path: OUT + '/bundle-ac-fan.png', fullPage: false });
    await pg.evaluate(() => { formBulkAc(); bulkPick('all'); });
    check('นัดหลายห้อง: ห้องพัดลมไม่ถูกเลือกเมื่อกด "ทั้งหมด"',
      await pg.evaluate(r => { const c = document.querySelector('.bk[value="' + r + '"]'); const all = document.querySelectorAll('.bk:checked').length; return !!c && !c.checked && all === 23; }, room));
    await pg.evaluate(() => closeModal());
    await pg.evaluate(r => openAcRoom(r), room);
    check('ห้องพัดลมมีปุ่ม "ติดตั้งแอร์แล้ว" และไม่มีปุ่มเพิ่มรอบล้าง',
      await pg.$$eval('#modalRoot button', b => b.some(x => /ติดตั้งแอร์แล้ว/.test(x.innerText)) && !b.some(x => /เพิ่มรอบการล้าง/.test(x.innerText))));
    await pg.evaluate(() => { window.__calls = []; [...document.querySelectorAll('#modalRoot button')].find(x => /ติดตั้งแอร์แล้ว/.test(x.innerText)).click(); });
    await pg.waitForTimeout(200);
    check('กดแล้วส่งคำสั่งตั้งเป็นห้องแอร์',
      JSON.stringify((await pg.evaluate(() => window.__calls)).filter(c => c.a === 'room.setCooling').map(c => c.p)) ===
      JSON.stringify([{ room: room, cooling: 'แอร์' }]));
    await pg.waitForTimeout(400);
    await pg.evaluate(r => formRoom({ room: r, status: 'มีผู้เช่า', cooling: 'พัดลม' }), room);
    check('ฟอร์มข้อมูลห้องมีช่อง "เครื่องปรับอากาศ" (แอร์/พัดลม)',
      await pg.evaluate(() => { const s = document.getElementById('f_cooling'); return !!s && [...s.options].map(o => o.value).join() === 'แอร์,พัดลม' && s.value === 'พัดลม'; }));
    await pg.evaluate(() => closeModal());
    check('ห้องพัดลมไม่มี JS error', errs.length === 0, errs.join(' | '));
  }

  console.log('\n── ปี ค.ศ. ทั้งระบบ ──');
  {
    await pg.evaluate(() => { S.year = '2026'; go('repairs'); });
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 });
    await pg.waitForTimeout(300);

    check('หน้าเว็บได้รับค่ารูปแบบปีมาด้วย',
      await pg.evaluate(() => (S.boot.settings || {}).dateFormat) === 'ค.ศ. (2026)');
    check('วันที่แสดงเป็น ค.ศ.', await pg.evaluate(() => thDate('2026-04-26')) === '26 เม.ย. 2026',
      await pg.evaluate(() => thDate('2026-04-26')));
    check('วันที่แบบสั้นก็เป็น ค.ศ.', await pg.evaluate(() => thDateShort('2026-04-26')) === '26/4/26',
      await pg.evaluate(() => thDateShort('2026-04-26')));
    check('ช่องเลือกปีไม่มีคำว่า พ.ศ.',
      !(await pg.evaluate(() => document.getElementById('yearSel').innerText)).includes('พ.ศ.'));

    // ไล่ทุกหน้าว่าไม่มีปี พ.ศ. โผล่ (ยกเว้นหน้าตั้งค่าที่มีชื่อตัวเลือก "พ.ศ. (2569)" อยู่)
    const leftover = [];
    for (const p of await pg.evaluate(() => PAGES.map(x => x.id))) {
      if (p === 'settings') continue;
      await pg.evaluate(x => { S.year = 'all'; go(x); }, p);
      await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 }).catch(() => {});
      await pg.waitForTimeout(110);
      const hits = await pg.evaluate(() => {
        const t = document.getElementById('view').innerText;
        // ชื่อร้าน "ฟาฮาน่า แมทเทรส 2560 จำกัด" เป็นชื่อบริษัท ไม่ใช่ปี จึงข้ามไป
        return (t.replace(/ฟาฮาน่า[^\n]*/g, '').match(/(?<![\d,.])(25[4-9]\d|260\d)(?![\d,.])/g) || []);
      });
      if (hits.length) leftover.push(p + ': ' + [...new Set(hits)].join(','));
    }
    check('ไม่มีปี พ.ศ. โผล่ในหน้าไหนเลย', leftover.length === 0, leftover.join(' | '));

    // สลับกลับเป็น พ.ศ. ได้จริง (ตัวเลือกในหน้าตั้งค่าต้องใช้งานได้ ไม่ใช่ปุ่มหลอก)
    const be = await pg.evaluate(() => {
      S.boot.settings.dateFormat = 'พ.ศ. (2569)';
      syncYearOptions([2026]);
      return { d: thDate('2026-04-26'), opt: document.getElementById('yearSel').innerText };
    });
    check('เลือก พ.ศ. แล้ววันที่เปลี่ยนตามจริง', be.d === '26 เม.ย. 2569', be.d);
    check('เลือก พ.ศ. แล้วช่องเลือกปีเปลี่ยนตาม', be.opt.includes('2569'), be.opt);
    await pg.evaluate(() => { S.boot.settings.dateFormat = 'ค.ศ. (2026)'; syncYearOptions([2026, 2025]); });
  }

  console.log('\n── ปีที่หน้านั้นไม่มีข้อมูล ──');
  {
    // แต่ละหน้ามีช่วงปีไม่เท่ากัน ถ้าปีที่ค้างอยู่ไม่มีในหน้าใหม่ ระบบจะปรับปีให้
    // แต่ต้องดึงข้อมูลใหม่ด้วย ไม่ใช่เอาข้อมูลปีเก่ามาโชว์ใต้ป้ายปีใหม่
    // เคยเกิดขึ้นจริง: หน้าบอก "ยอดซื้อ ปี 2026 = 0 บาท" ทั้งที่ปีนั้นซื้อจริง 28,676 บาท
    await pg.evaluate(() => { S.year = '2018'; go('purchases'); });
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 });
    await pg.waitForTimeout(600);
    const a = await pg.evaluate(() => ({
      sel: document.getElementById('yearSel').value,
      dataYear: String((S.cache.purchases || {}).selectedYear),
      kpi: (document.querySelector('.kpi') || {}).innerText.replace(/\n/g, ' ')
    }));
    check('เลือกปีที่หน้านั้นไม่มี แล้วป้ายกับข้อมูลยังตรงกัน', a.sel === a.dataYear,
      'ช่องบอกปี ' + a.sel + ' แต่ข้อมูลเป็นของปี ' + a.dataYear);
    check('ยอดที่แสดงเป็นยอดจริงของปีนั้น ไม่ใช่ศูนย์', !/\b0 ฿/.test(a.kpi), a.kpi);

    // สลับข้ามหน้าที่ช่วงปีต่างกัน
    await pg.evaluate(() => { S.year = '2020'; go('purchases'); });
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 });
    await pg.waitForTimeout(450);
    await pg.evaluate(() => go('finance'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 });
    await pg.waitForTimeout(600);
    const c = await pg.evaluate(() => ({
      sel: document.getElementById('yearSel').value,
      dataYear: String((S.cache.finance || {}).year)
    }));
    check('สลับข้ามหน้าที่ช่วงปีต่างกัน ป้ายกับข้อมูลยังตรงกัน', c.sel === c.dataYear,
      'ช่องบอกปี ' + c.sel + ' แต่ข้อมูลเป็นของปี ' + c.dataYear);
  }

  console.log('\n── ทุกปีในช่องเลือกปี ต้องเปิดได้จริง ──');
  {
    const years = await pg.evaluate(() =>
      [].slice.call(document.getElementById('yearSel').options).map(o => o.value));
    check('ช่องเลือกปีมีให้เลือกมากกว่า 1 ปี', years.length > 1, years.join(','));
    const broken = [];
    for (const y of years) {
      for (const page of ['finance', 'repairs', 'purchases']) {
        await pg.evaluate(([p, yr]) => { S.year = yr; go(p); }, [page, y]);
        await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 9000 }).catch(() => {});
        await pg.waitForTimeout(90);
        const t = await pg.evaluate(() => document.getElementById('view').innerText);
        if (/undefined|NaN|\[object Object\]|โหลดข้อมูลไม่สำเร็จ/.test(t)) broken.push(page + ' ปี ' + y);
      }
    }
    check('ทุกปี × ทุกหน้า เปิดได้ไม่มีค่าเพี้ยน (' + years.length + ' ปี)',
      broken.length === 0, broken.join(', '));
    await pg.evaluate(() => { S.year = '2026'; });
  }

  console.log('\n── จอมือถือ (ย่อหน้าต่างลง ไม่ได้โหลดหน้าใหม่) ──');
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.evaluate(() => { S.year = '2026'; go('finance'); });
  await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 8000 });
  await pg.waitForTimeout(350);

  check('ย่อหน้าต่างแล้วแถบล่างโผล่เอง ไม่ต้องโหลดใหม่',
    await pg.evaluate(() => getComputedStyle(document.getElementById('tabBar')).display !== 'none'));
  check('แท็บสูงพอให้นิ้วกด',
    await pg.evaluate(() => document.querySelector('.tab').getBoundingClientRect().height) >= 44);
  check('แท็บมาจากรายการหน้าชุดเดียวกับเมนูข้าง',
    await pg.evaluate(() => document.querySelectorAll('.tab').length === PAGES.filter(p => p.tab).length + 1));
  check('เมนูข้างถูกเก็บเป็นลิ้นชัก',
    await pg.evaluate(() => document.querySelector('.nav').getBoundingClientRect().left < 0));
  check('ตารางกลายเป็นการ์ดทีละรายการ',
    await pg.evaluate(() => getComputedStyle(document.querySelector('.t tbody tr')).display) === 'block');
  check('แต่ละช่องมีชื่อคอลัมน์กำกับ',
    await pg.evaluate(() => !!document.querySelector('.t tbody td[data-label]')));
  check('ตารางไม่ล้นจอแนวนอน',
    await pg.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
    await pg.evaluate(() => document.documentElement.scrollWidth + ' > ' + document.documentElement.clientWidth));
  check('ตัวเลขสรุปเรียง 2 ช่องต่อแถว ไม่ใช่ช่องเดียวจนกินทั้งจอ',
    await pg.evaluate(() => getComputedStyle(document.querySelector('.grid.g4')).gridTemplateColumns.split(' ').length) === 2);
  check('เนื้อหาเว้นที่ให้แถบล่าง ไม่โดนบัง',
    await pg.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.content')).paddingBottom)) >= 70);
  check('ช่องกรอกฟอนต์ 16px (iOS จะได้ไม่ซูมเองตอนแตะ)',
    await pg.evaluate(() => parseFloat(getComputedStyle(document.getElementById('yearSel')).fontSize)) >= 16);

  // กดแท็บต้องเปลี่ยนหน้าจริง ด้วย go() ตัวเดียวกับเมนูข้าง
  await pg.evaluate(() => document.getElementById('tab-repairs').click());
  await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 8000 });
  await pg.waitForTimeout(300);
  check('กดแท็บแล้วเปลี่ยนหน้าจริง', await pg.evaluate(() => S.page) === 'repairs');
  check('แท็บที่เปิดอยู่ถูกไฮไลต์',
    await pg.evaluate(() => document.getElementById('tab-repairs').classList.contains('on')));
  check('ตัวเลขงานค้างขึ้นบนแท็บด้วย',
    await pg.evaluate(() => { const e = document.getElementById('tabbadge-ac'); return !!e && e.style.display !== 'none'; }));

  // หน้าที่ไม่มีแท็บ: ปุ่ม "เพิ่มเติม" ต้องสว่างแทน และรับตัวเลขงานค้างของหน้าพวกนั้นมารวม
  await pg.evaluate(() => go('purchases'));
  await pg.waitForTimeout(450);
  check('หน้าที่ไม่มีแท็บ ปุ่ม "เพิ่มเติม" สว่างแทน',
    await pg.evaluate(() => document.getElementById('tab-more').classList.contains('on')));
  check('งานค้างของหน้าที่ไม่มีแท็บ มารวมที่ปุ่มเพิ่มเติม',
    await pg.evaluate(() => { ALERTS.counts = Object.assign({}, ALERTS.counts, { building: 3 }); paintBadges();
      const e = document.getElementById('tabbadge-more');
      return e.style.display !== 'none' && e.textContent === '3'; }));

  await pg.evaluate(() => { document.getElementById('tab-more').click(); });
  await pg.waitForTimeout(320);
  check('กดเพิ่มเติมแล้วลิ้นชักเมนูเปิด',
    await pg.evaluate(() => document.querySelector('.nav').classList.contains('open')));
  check('ลิ้นชักอยู่เหนือแถบล่าง ไม่โดนทับ',
    await pg.evaluate(() => Number(getComputedStyle(document.querySelector('.nav')).zIndex) >
                            Number(getComputedStyle(document.getElementById('tabBar')).zIndex)));
  await pg.evaluate(() => go('finance'));
  await pg.waitForTimeout(400);
  check('เลือกหน้าจากลิ้นชักแล้วลิ้นชักปิดเอง',
    await pg.evaluate(() => !document.querySelector('.nav').classList.contains('open')));

  // ฟอร์มบนมือถือ
  await pg.evaluate(() => { const b = document.querySelector('#view [onclick^="formFinance({"]'); if (b) b.click(); });
  await pg.waitForTimeout(350);
  check('เปิดฟอร์มจากการ์ดได้ และเป็นการแก้ของเดิม', await pg.evaluate(() => !!(FORM.rec || {}).id));
  check('ฟอร์มเต็มจอบนมือถือ',
    await pg.evaluate(() => { const r = document.querySelector('.modal').getBoundingClientRect();
      return r.width >= innerWidth - 1 && r.height >= innerHeight * 0.9; }));
  check('ปุ่มบันทึกติดขอบล่าง ไม่ต้องเลื่อนหา',
    await pg.evaluate(() => getComputedStyle(document.querySelector('.modal-f')).position) === 'sticky');
  await pg.evaluate(() => closeModal());

  // ขยายกลับ ต้องกลับเป็นหน้าเดสก์ท็อปเหมือนเดิมทันที
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.waitForTimeout(320);
  check('ขยายหน้าต่างกลับ แถบล่างหายไปเอง',
    await pg.evaluate(() => getComputedStyle(document.getElementById('tabBar')).display) === 'none');
  check('ขยายกลับแล้วเมนูข้างกลับมา',
    await pg.evaluate(() => document.querySelector('.nav').getBoundingClientRect().left >= 0));
  check('ขยายกลับแล้วตารางกลับเป็นตาราง',
    await pg.evaluate(() => getComputedStyle(document.querySelector('.t tbody tr')).display) !== 'block');
  check('หน้าจอมือถือไม่มี JS error', errs.length === 0, errs.join(' | '));

  console.log('\n── กราฟกำไรขาดทุน ──');
  await pg.evaluate(() => { S.year = '2026'; go('finance'); });
  await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 8000 });
  await pg.waitForTimeout(400);

  check('มีกราฟ 2 อัน (รายรับ-รายจ่าย + กำไรขาดทุน)',
    await pg.$$eval('.chart', e => e.length) === 2,
    await pg.$$eval('.chart', e => e.length));
  check('กราฟมีคำอธิบายสีครบทั้งสองเส้น', await pg.$$eval('.legend .k', e => e.length) >= 2);
  check('มีแท่งครบ 12 เดือน ทั้งสองกราฟ',
    await pg.$$eval('.chart .hit', e => e.length) === 24,
    await pg.$$eval('.chart .hit', e => e.length));
  check('เส้นตารางเป็นเส้นทึบ ไม่ใช่เส้นประ',
    await pg.$$eval('.chart .grid-l', els => els.every(e => !getComputedStyle(e).strokeDasharray.match(/[1-9]/))));
  check('ไม่ติดตัวเลขทุกแท่ง (ติดเฉพาะเดือนที่สูง/ต่ำสุด)',
    await pg.$$eval('.chart .dlab', e => e.length) <= 4,
    await pg.$$eval('.chart .dlab', e => e.length));
  check('ช่องรับการชี้กว้างพอให้กดโดน (เกิน 24px)',
    await pg.evaluate(() => document.querySelector('.chart .hit').getBoundingClientRect().width >= 24));
  check('กดด้วยแป้นพิมพ์ได้', await pg.evaluate(() => document.querySelector('.chart .hit').tabIndex === 0));

  // ชี้แล้วต้องขึ้นกล่องบอกค่า และต้องเป็นค่าของเดือนนั้นจริง
  await pg.evaluate(() => {
    const hit = document.querySelectorAll('.chart .hit')[1];
    const r = hit.getBoundingClientRect();
    hit.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  });
  await pg.waitForTimeout(200);
  const tip = await pg.evaluate(() => {
    const t = document.getElementById('chartTip');
    return { on: !!t && t.classList.contains('on'), text: t ? t.innerText.replace(/\n/g, ' ') : '' };
  });
  check('ชี้แล้วขึ้นกล่องบอกค่า', tip.on, JSON.stringify(tip));
  check('กล่องบอกค่าบอกทั้งรายรับและรายจ่าย',
    tip.text.includes('รายรับ') && tip.text.includes('รายจ่าย'), tip.text);
  check('กล่องบอกค่าตรงกับข้อมูลจริงของเดือนนั้น',
    tip.text.includes(await pg.evaluate(() => S.cache.finance.byMonth[1].label)), tip.text);

  // ตัวเลขทุกตัวต้องอ่านได้จากตารางด้วย ไม่ใช่ต้องชี้อย่างเดียว
  check('ทุกค่าอ่านได้จากตารางข้างล่างด้วย',
    (await pg.evaluate(() => document.getElementById('view').innerText)).includes('เทียบรายรับ / รายจ่าย'));

  await pg.evaluate(() => chartOut());
  check('เลื่อนเมาส์ออกแล้วกล่องหาย',
    await pg.evaluate(() => !document.getElementById('chartTip').classList.contains('on')));

  check('หน้ากราฟไม่มี JS error', errs.length === 0, errs.join(' | '));

  console.log('\n── หน้ารายละเอียดห้อง + ทะเบียนทรัพย์สิน ──');
  await pg.evaluate(() => go('rooms'));
  await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 8000 });
  await pg.waitForTimeout(250);
  await pg.evaluate(() => openRoom('111'));
  await pg.waitForTimeout(500);

  check('เปิดหน้ารายละเอียดห้องได้',
    /ห้อง 111/.test(await pg.evaluate(() => (document.querySelector('.modal-h h3') || {}).textContent || '')));
  check('มีตารางทรัพย์สินในห้อง',
    (await pg.evaluate(() => document.getElementById('modalRoot').innerText)).includes('ทรัพย์สินในห้อง'));
  check('มีปุ่มเพิ่มทรัพย์สิน',
    await pg.evaluate(() => !!document.querySelector('[onclick*="formAsset({room"]')));
  // ปุ่มดินสอต้องส่ง object ของทรัพย์สินชิ้นนั้นเข้าไป ไม่ใช่ปุ่ม "+ เพิ่ม" ที่ส่งแค่ห้อง
  const pencil = () => document.querySelectorAll('[onclick]').length &&
    [].slice.call(document.querySelectorAll('[onclick]'))
      .filter(function(e){ var o = e.getAttribute('onclick') || '';
        return o.indexOf('formAsset({') >= 0 && o.indexOf('id') >= 0; })[0];
  check('ทรัพย์สินแต่ละชิ้นแก้ไขได้', await pg.evaluate(`(${pencil})()`) !== undefined);

  await pg.evaluate(`(${pencil})().click()`);
  await pg.waitForTimeout(300);
  const asset = await pg.evaluate(() => ({
    id: (FORM.rec || {}).id || '',
    name: (document.getElementById('f_name') || {}).value || '',
    room: (document.getElementById('f_room') || {}).value || '',
    del: !!document.getElementById('fDel')
  }));
  check('แก้ทรัพย์สิน: จำรหัสเดิมไว้ (ไม่สร้างใหม่)', !!asset.id, JSON.stringify(asset));
  check('แก้ทรัพย์สิน: ข้อมูลเดิมถูกเติมลงฟอร์ม', !!asset.name, asset.name);
  check('แก้ทรัพย์สิน: ห้องถูกเลือกไว้ให้', asset.room === '111', asset.room);
  check('แก้ทรัพย์สิน: มีปุ่มลบให้', asset.del);
  await pg.evaluate(() => closeModal());

  await pg.evaluate(() => formAsset({ room: '111' }));
  await pg.waitForTimeout(250);
  const freshAsset = await pg.evaluate(() => ({
    id: (FORM.rec || {}).id || '',
    room: (document.getElementById('f_room') || {}).value || '',
    status: (document.getElementById('f_status') || {}).value || '',
    del: !!document.getElementById('fDel')
  }));
  check('เพิ่มทรัพย์สินใหม่: ไม่มีรหัสเดิมติดมา', !freshAsset.id, freshAsset.id);
  check('เพิ่มทรัพย์สินใหม่: ห้องกับสถานะตั้งให้แล้ว',
    freshAsset.room === '111' && freshAsset.status === 'ใช้งานปกติ', JSON.stringify(freshAsset));
  check('เพิ่มทรัพย์สินใหม่: ไม่มีปุ่มลบ', !freshAsset.del);
  await pg.evaluate(() => closeModal());

  console.log('\n── เช็คลิสต์งานซ่อม ──');
  {
    await pg.evaluate(() => go('repairs'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });

    // ในตารางต้องเป็นเช็คลิสต์ที่ติ๊กได้จริง ไม่ใช่ข้อความก้อนเดียว
    check('ตารางแสดงเป็นเช็คลิสต์', (await pg.$$eval('.todo-view', e => e.length)) > 0);
    check('มีช่องติ๊กให้กดจริง', (await pg.$$eval('.todo-line input[type=checkbox]', e => e.length)) > 0);
    check('มีแถบความคืบหน้า', (await pg.$$eval('.todo-bar', e => e.length)) > 0);
    check('บอกจำนวนที่เสร็จแล้ว',
      (await pg.$eval('.todo-meta', e => e.textContent)).includes('เสร็จแล้ว'));
    check('งานที่ติ๊กแล้วถูกขีดฆ่า', (await pg.$$eval('.todo-line.done', e => e.length)) > 0);

    // เปิดฟอร์มแก้ไข ต้องได้เช็คลิสต์ที่แก้ได้ พร้อมประเภทงานรายข้อ
    await pg.evaluate(() => {
      var btn = Array.prototype.slice.call(document.querySelectorAll('#view [onclick]'))
        .filter(function(e){ return (e.getAttribute('onclick') || '').indexOf('formRepair({') === 0; })[0];
      btn.click();
    });
    await pg.waitForTimeout(300);
    check('ฟอร์มมีเช็คลิสต์', await pg.$('#f_items .todo-row') !== null);
    const rowCount = await pg.$$eval('#f_items .todo-row', e => e.length);
    check('เช็คลิสต์มีงานเดิมครบ', rowCount > 0, 'ได้ ' + rowCount + ' แถว');
    check('แต่ละงานเลือกประเภทของตัวเองได้',
      (await pg.$$eval('#f_items .todo-row select', e => e.length)) === rowCount);
    check('ตัวเลือกประเภทงานมาจากระบบจริง',
      (await pg.$$eval('#f_items .todo-row:first-child select option', e => e.length)) > 5);

    // เพิ่ม/ลบงานในฟอร์ม
    await pg.evaluate(() => { addTodo(); setTodo(FORM.todo.length - 1, 'name', 'เปลี่ยนหลอดไฟ'); });
    await pg.waitForTimeout(120);
    check('เพิ่มงานในฟอร์มได้',
      (await pg.$$eval('#f_items .todo-row', e => e.length)) === rowCount + 1);
    check('งานใหม่ยังไม่ติ๊ก', await pg.evaluate(() => FORM.todo[FORM.todo.length - 1].done) === false);

    await pg.evaluate(() => setTodo(FORM.todo.length - 1, 'category', 'ระบบไฟฟ้า'));
    check('เลือกประเภทงานรายข้อได้',
      await pg.evaluate(() => FORM.todo[FORM.todo.length - 1].category) === 'ระบบไฟฟ้า');

    check('แปลงเป็นข้อความสำหรับเก็บลงชีตได้ถูกรูปแบบ',
      await pg.evaluate(() => formatTodoText(FORM.todo).split('\n').pop()) === '[ ] เปลี่ยนหลอดไฟ | ระบบไฟฟ้า');

    // อ่านค่าจากฟอร์มด้วยเส้นทางเดียวกับตอนกดบันทึกจริง ๆ
    const saved = await pg.evaluate(() => {
      try {
        return readForm(FORM.specs, 'repair').then(
          function(o){ return { ok: true, items: o.items }; },
          function(e){ return { ok: false, items: String(e && e.message || e) }; });
      } catch (e) { return { ok: false, items: String(e && e.message || e) }; }
    });
    check('กดบันทึกแล้วอ่านเช็คลิสต์ออกมาได้ ไม่พัง', saved.ok, saved.items);
    check('ค่าที่จะเก็บลงชีตคือเช็คลิสต์ทั้งชุด',
      saved.ok && saved.items.split('\n').length === rowCount + 1, saved.items);

    await pg.evaluate(() => delTodo(FORM.todo.length - 1));
    await pg.waitForTimeout(120);
    check('ลบงานออกจากเช็คลิสต์ได้',
      (await pg.$$eval('#f_items .todo-row', e => e.length)) === rowCount);

    // ติ๊กในฟอร์มต้องขีดฆ่าให้เห็น
    await pg.evaluate(() => setTodo(0, 'done', false));
    await pg.waitForTimeout(120);
    check('ติ๊กออกแล้วไม่ขีดฆ่า',
      (await pg.$eval('#f_items .todo-row', e => e.className)).indexOf('done') < 0);
    await pg.evaluate(() => setTodo(0, 'done', true));
    await pg.waitForTimeout(120);
    check('ติ๊กแล้วขีดฆ่า',
      (await pg.$eval('#f_items .todo-row', e => e.className)).indexOf('done') >= 0);

    // วางทีเดียวหลายงาน
    await pg.evaluate(() => {
      FORM.todo = []; redrawTodo();
      pasteTodo();
      document.getElementById('todoPasteBox').value = '1.ยาแนวห้องน้ำ 2.เก็บสีผนัง 3.เปลี่ยนก๊อกน้ำ';
      applyPastedTodo();
    });
    await pg.waitForTimeout(200);
    check('วางแบบ "1.x 2.y" ทีเดียวได้ 3 งาน',
      (await pg.$$eval('#f_items .todo-row', e => e.length)) === 3);
    check('ตัดเลขลำดับออกให้',
      await pg.evaluate(() => FORM.todo[0].name) === 'ยาแนวห้องน้ำ');

    await pg.evaluate(() => closeModal());
  }

  /* ---------- บิลเดียวหลายรายการ (ซื้อออนไลน์) ---------- */
  console.log('\n── กรอกบิลหลายรายการ ──');
  {
    await pg.evaluate(() => go('purchases'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    await pg.evaluate(() => formPurchase(null));
    await pg.waitForTimeout(300);

    check('ฟอร์มซื้อของมีตารางรายการในบิล', await pg.$('#f_lines') !== null);
    check('เริ่มต้นยังไม่มีรายการย่อย', await pg.$$eval('#f_lines .line-row', e => e.length) === 0);

    // กรอกสามรายการเหมือนสั่งของออนไลน์จริง
    await pg.evaluate(() => {
      addLine(); setLine(0, 'name', 'ปั๊มน้ำ 750W'); setLine(0, 'qty', 1); setLine(0, 'unit', 'เครื่อง'); setLine(0, 'price', 4250);
      addLine(); setLine(1, 'name', 'สายไฟ VAF 2x1.5'); setLine(1, 'qty', 20); setLine(1, 'unit', 'เมตร'); setLine(1, 'price', 17.5);
      addLine(); setLine(2, 'name', 'เทปพันสายไฟ'); setLine(2, 'qty', 3); setLine(2, 'unit', 'ม้วน'); setLine(2, 'price', 15);
    });
    await pg.waitForTimeout(150);
    check('เพิ่มรายการย่อยได้ 3 แถว', await pg.$$eval('#f_lines .line-row', e => e.length) === 3);
    check('ราคารวมคิดให้อัตโนมัติ (4250+350+45)',
      await pg.evaluate(() => Number(document.getElementById('f_price').value)) === 4645);
    check('ช่องราคารวมถูกล็อกไม่ให้พิมพ์ทับ',
      await pg.evaluate(() => document.getElementById('f_price').readOnly) === true);

    // ใส่ค่าส่งกับส่วนลด
    await pg.evaluate(() => {
      document.getElementById('f_shipping').value = '60';
      document.getElementById('f_discount').value = '100';
      recalcBill();
    });
    check('บวกค่าส่ง หักส่วนลด แล้วยอดถูก (4645+60−100)',
      await pg.evaluate(() => Number(document.getElementById('f_price').value)) === 4605);

    // ลบรายการกลางออก ยอดต้องคิดใหม่
    await pg.evaluate(() => delLine(1));
    await pg.waitForTimeout(120);
    check('ลบรายการย่อยแล้วยอดคิดใหม่ (4250+45+60−100)',
      await pg.evaluate(() => Number(document.getElementById('f_price').value)) === 4255);
    check('เหลือ 2 แถว', await pg.$$eval('#f_lines .line-row', e => e.length) === 2);

    // แปลงกลับเป็นข้อความที่จะเก็บลงชีต — ต้องตรงรูปแบบเดียวกับฝั่งเซิร์ฟเวอร์
    check('แปลงเป็นข้อความสำหรับเก็บลงชีตได้ถูกรูปแบบ',
      await pg.evaluate(() => formatLinesText(FORM.lines)) ===
      'ปั๊มน้ำ 750W | 1 | เครื่อง | 4250\nเทปพันสายไฟ | 3 | ม้วน | 15');

    // วางทีเดียวหลายรายการ
    await pg.evaluate(() => { FORM.lines = []; redrawLines(); });
    await pg.evaluate(() => {
      pasteLines();
      document.getElementById('pasteBox').value =
        'พัดลมโคจร | 3 | ตัว | 890\nหลอดไฟ LED 9W 145\nสวิตช์ไฟ | 5 | อัน | 45';
      applyPastedLines();
    });
    await pg.waitForTimeout(200);
    check('วางทีเดียวได้ 3 รายการ', await pg.$$eval('#f_lines .line-row', e => e.length) === 3);
    const guessed = await pg.evaluate(() => [FORM.lines[1].name, FORM.lines[1].price]);
    check('บรรทัดที่ไม่มี | ระบบแยกชื่อกับราคาให้เอง',
      guessed[0] === 'หลอดไฟ LED 9W' && guessed[1] === 145, JSON.stringify(guessed));
    // ค่าส่ง/ส่วนลดจากขั้นก่อนหน้ายังอยู่ ต้องถูกคิดรวมด้วย
    check('ยอดจากการวาง รวมค่าส่งกับส่วนลดที่ยังค้างอยู่ (2670+145+225+60−100)',
      await pg.evaluate(() => Number(document.getElementById('f_price').value)) === 3000);
    await pg.evaluate(() => {
      document.getElementById('f_shipping').value = '';
      document.getElementById('f_discount').value = '';
      recalcBill();
    });
    check('ล้างค่าส่งกับส่วนลดแล้วเหลือค่าสินค้าล้วน (2670+145+225)',
      await pg.evaluate(() => Number(document.getElementById('f_price').value)) === 3040);

    await pg.evaluate(() => closeModal());

    // บิลที่บันทึกไว้แล้วต้องกางดูรายการย่อยได้ในตาราง
    await pg.evaluate(() => go('purchases'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const hasToggle = await pg.evaluate(() => {
      // ยัดบิลตัวอย่างเข้าไปในผลลัพธ์แล้ววาดใหม่ เพื่อดูว่าปุ่มกางทำงาน
      var d = S.cache.purchases;
      d.items[0].bill = { count: 2, shipping: 60, discount: 0,
        lines: [{ name:'ปั๊มน้ำ', qty:1, unit:'เครื่อง', unitPrice:4250, total:4250 },
                { name:'สายไฟ', qty:20, unit:'เมตร', unitPrice:17.5, total:350 }] };
      document.getElementById('view').innerHTML = ROUTES.purchases.render(d);
      var btn = document.querySelector('.bill-toggle');
      if (!btn) return 'ไม่มีปุ่มกางดู';
      var box = document.getElementById(btn.getAttribute('onclick').match(/'([^']+)'/)[1]);
      var before = box.hidden;
      btn.click();
      return before === true && box.hidden === false ? 'ok' : 'กดแล้วไม่กาง';
    });
    check('บิลหลายรายการกางดูในตารางได้', hasToggle === 'ok', hasToggle);
    check('รายการย่อยแสดงครบทุกบรรทัด',
      await pg.$$eval('.bill-line', e => e.length) === 2);
  }

  /* ---------- ปุ่มแก้ไขต้องแก้ของเดิม ไม่ใช่สร้างใหม่ ----------
     เคยพลาดมาแล้ว: ประกาศ attr() ชื่อซ้ำใน Settings.html ไปทับของ Views.html
     ทำให้ปุ่มแก้ไขได้ข้อความแทน object → ฟอร์มขึ้นว่าง → กดบันทึกกลายเป็นรายการใหม่
  --------------------------------------------------------------- */
  console.log('\n── ปุ่มแก้ไขทุกโมดูล ──');
  {
    // หน้า, ฟังก์ชันฟอร์ม, ช่องที่ต้องมีค่าเดิมขึ้นมา
    const cases = [
      ['debtMain',  'formDebt',        'f_title'],
      ['debtMain',  'formDebtPayment', 'f_payDate'],
      ['purchases', 'formPurchase',    'f_item'],
      ['ac',        'formAc',          'f_room'],
      ['repairs',   'formRepair',      'f_items'],
      ['building',  'formBuilding',    'f_title'],
      ['finance',   'formFinance',     'f_amount']
    ];

    for (const [pageId, fn, probe] of cases) {
      await pg.evaluate(x => go(x), pageId);
      await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });

      // หาปุ่มดินสอของฟอร์มนั้นในตาราง แล้วกดจริง ๆ เหมือนผู้ใช้
      // ต้องเป็นปุ่มที่ส่ง object ของรายการเข้าไป (ดินสอ) ไม่ใช่ปุ่ม "+ เพิ่ม" ที่ส่ง null
      const clicked = await pg.evaluate(f => {
        var btn = Array.prototype.slice.call(document.querySelectorAll('#view [onclick]'))
          .filter(function(e){ return (e.getAttribute('onclick') || '').indexOf(f + '({') === 0; })[0];
        if (!btn) return 'ไม่เจอปุ่มดินสอที่ส่งข้อมูลรายการ';
        btn.click();
        return 'ok';
      }, fn);
      if (clicked !== 'ok') { check(fn + ': มีปุ่มแก้ไขให้กด', false, clicked); continue; }
      await pg.waitForTimeout(250);

      const got = await pg.evaluate(id => {
        // ช่องธรรมดาอ่านจาก .value ส่วนช่องเช็คลิสต์เป็น <div> อ่านจากข้อความข้างใน
        var el = document.getElementById(id);
        return {
          title: (document.querySelector('.modal-h h3') || {}).textContent || '',
          probe: !el ? undefined : (el.value !== undefined ? el.value : el.innerText),
          recId: (FORM.rec || {}).id || ''
        };
      }, probe);

      check(fn + ': หัวฟอร์มขึ้นว่า "แก้ไข" ไม่ใช่ "เพิ่ม/บันทึก"',
            /แก้ไข|ข้อมูลห้อง/.test(got.title), got.title);
      check(fn + ': ข้อมูลเดิมถูกเติมลงฟอร์ม',
            got.probe !== undefined && String(got.probe).trim() !== '', JSON.stringify(got.probe));
      check(fn + ': จำรหัสรายการเดิมไว้ (กดบันทึกแล้วจะแก้ทับ ไม่สร้างใหม่)',
            !!got.recId, JSON.stringify(got.recId));
      await pg.evaluate(() => closeModal());
    }

    // ปรับยอดให้ตรงยอดจริง — ปุ่มบนการ์ดก้อนหนี้ เปิดฟอร์มแล้วส่งรหัสก้อนหนี้ไปด้วย
    await pg.evaluate(() => go('debtMain'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const settledBadge = await pg.evaluate(() => /ชำระครบแล้ว/.test(document.getElementById('view').innerText));
    check('ก้อนที่ตัดครบแล้วขึ้นว่า "ชำระครบแล้ว"', settledBadge);
    const rec = await pg.evaluate(() => {
      var btn = Array.prototype.slice.call(document.querySelectorAll('#view [onclick]'))
        .filter(function(e){ return (e.getAttribute('onclick') || '').indexOf('formReconcileDebt({') === 0; })[0];
      if (!btn) return { err: 'ไม่เจอปุ่มปรับยอด' };
      window.__calls = [];
      var real = window.callApi;
      window.callApi = function (a, p) { window.__calls.push({ a: a, p: p }); return real(a, p); };
      btn.click();
      var f = document.getElementById('f_actualRemaining');
      if (!f) return { err: 'ฟอร์มไม่มีช่องยอดคงเหลือจริง' };
      f.value = '6870000';
      document.getElementById('fSave').click();
      return { ok: true };
    });
    check('มีปุ่ม "ปรับยอดให้ตรง" และเปิดฟอร์มได้', !!rec.ok, rec.err);
    await pg.waitForTimeout(400);
    const recSent = (await pg.evaluate(() => window.__calls)).filter(c => c.a === 'debt.reconcile')[0];
    check('ส่งคำสั่งปรับยอดพร้อมรหัสก้อนหนี้และยอดจริง',
      !!recSent && !!recSent.p.record.debtId && Number(recSent.p.record.actualRemaining) === 6870000,
      recSent && JSON.stringify(recSent.p));
    await pg.evaluate(() => { try { closeModal(); } catch (e) {} });
    // ตัวหนังสือในการ์ดก้อนหนี้ต้องไม่ล้นขอบ (ป้าย "เป็นส่วนหนึ่งของ …" ชื่อยาวเคยล้นออกนอกการ์ด)
    for (const pid of ['debtMain', 'debtSub']) {
      await pg.evaluate(x => go(x), pid);
      await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
      const spill = await pg.evaluate(() => {
        var out = [];
        // บีบการ์ดให้แคบสุดเท่าที่เลย์เอาต์ยอม (240px) — จอผู้ใช้ที่เจอปัญหาการ์ดแคบระดับนี้
        var grid = document.querySelector('#view .grid.g-auto');
        if (grid) grid.style.gridTemplateColumns = 'repeat(auto-fill, 240px)';
        document.querySelectorAll('#view .grid.g-auto > .card').forEach(function (card) {
          var r = card.getBoundingClientRect();
          card.querySelectorAll('*').forEach(function (el) {
            var b = el.getBoundingClientRect();
            if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) out.push((el.textContent || '').trim().slice(0, 40));
          });
        });
        return out;
      });
      check(pid + ': ไม่มีตัวหนังสือล้นขอบการ์ดก้อนหนี้', spill.length === 0, spill.join(' | '));
    }
    await pg.evaluate(() => go('debtSub'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    await pg.evaluate(() => { var c = document.querySelector('#view .grid.g-auto'); if (c) c.scrollIntoView(); });
    const shared = await pg.evaluate(() => {
      var cards = Array.prototype.slice.call(document.querySelectorAll('#view .grid.g-auto > .card'));
      var b = cards.filter(function (c) { return /ค่าก่อสร้าง/.test(c.innerText); })[0];
      return {
        has: !!b,
        tag: b ? /ก้อนเดียวกับในหน้ารายการสรุปรวม/.test(b.innerText) : false,
        del: b ? !!b.querySelector('[onclick^="delDebt"]') : true,
        rows: document.querySelectorAll('#view table.t tbody tr').length,
        linked: /🔗 รายการสรุปรวม/.test(document.getElementById('view').innerText)
      };
    });
    check('หน้าหนี้สินมีการ์ดค่าก่อสร้างที่แสดงร่วม', shared.has);
    check('การ์ดบอกว่าเป็นก้อนเดียวกับหน้ารายการสรุปรวม', shared.tag);
    check('การ์ดที่ยืมมาแสดง ไม่มีปุ่มลบ (กันลบหายจากอีกหน้า)', !shared.del);
    check('รายการโอนของค่าก่อสร้างขึ้นในหน้าหนี้สินพร้อมป้าย 🔗', shared.linked, JSON.stringify(shared));
    await pg.screenshot({ path: OUT + '/bundle-debt.png' });

    // เลขห้องที่มีอักขระพิเศษ ต้องไม่หลุดออกไปรันโค้ด (ทั้งในข้อความและใน onclick)
    const xss = await pg.evaluate(() => {
      window.__pwned = 0;
      var evil = "1'\"><img src=x onerror=window.__pwned=1>";
      var box = document.createElement('div');
      box.innerHTML = roomFloors([{ room: evil, floor: 1 }], function (r) {
        return { cls: '', sub: '', onclick: 'window.__got=' + jsq(r.room) };
      });
      document.body.appendChild(box);
      var room = box.querySelector('.room');
      room.click();
      var res = { imgs: box.querySelectorAll('img').length, got: window.__got === evil, text: room.querySelector('.no').textContent === evil };
      box.remove();
      return res;
    });
    await pg.waitForTimeout(100);
    const pwned = await pg.evaluate(() => window.__pwned);
    check('เลขห้องมีโค้ดแฝง: ไม่กลายเป็นแท็ก HTML', xss.imgs === 0, JSON.stringify(xss));
    check('เลขห้องมีโค้ดแฝง: ไม่มีโค้ดไหนถูกรัน', pwned === 0);
    check('เลขห้องมีโค้ดแฝง: ปุ่มยังส่งค่าเดิมครบทุกตัวอักษร', xss.got && xss.text, JSON.stringify(xss));

    // งานที่นัดข้ามปีต้องเห็นในหน้าปีปัจจุบัน ทั้งในผังห้องและในตาราง พร้อมป้ายบอกปี
    await pg.evaluate(() => { S.year = String(new Date().getFullYear()); go('repairs'); });
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const cross = await pg.evaluate(() => {
      var card = Array.prototype.slice.call(document.querySelectorAll('#view .room'))
        .filter(function (e) { return e.querySelector('.no').textContent === '211'; })[0];
      var rows = Array.prototype.slice.call(document.querySelectorAll('#view table.t tbody tr'))
        .filter(function (tr) { return /211 ย้ายออก/.test(tr.innerText); });
      return { card: card ? card.innerText : '', rows: rows.length,
               tag: rows.length ? /ปี \d{4}/.test(rows[0].innerText) : false };
    });
    check('ผังห้อง: ห้อง 211 ขึ้นว่ามีงานค้าง (งานนัดปีหน้า)', /ค้าง/.test(cross.card), cross.card);
    check('ตารางปีนี้มีงานที่นัดปีหน้า', cross.rows === 1, JSON.stringify(cross));
    check('แถวนั้นมีป้ายบอกว่าเป็นของปีไหน', cross.tag, JSON.stringify(cross));

    // ---- ปฏิทินงานรวม ----
    await pg.evaluate(() => { S.calYm = ''; go('calendar'); });
    await pg.waitForFunction(() => !!document.querySelector('.cal'), { timeout: 5000 });
    const calNow = await pg.evaluate(() => ({
      title: document.getElementById('calTitle').textContent,
      days: document.querySelectorAll('.cal-c:not(.off)').length,
      today: document.querySelectorAll('.cal-c.today').length,
      evs: document.querySelectorAll('.cal-ev').length,
      rows: document.querySelectorAll('.cal-agenda .cal-row').length,
      expectDays: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate(),
      total: CAL.data.events.length
    }));
    check('ปฏิทิน: จำนวนช่องวันตรงกับเดือนจริง', calNow.days === calNow.expectDays, JSON.stringify(calNow));
    check('ปฏิทิน: เน้นวันนี้ไว้หนึ่งช่อง', calNow.today === 1);
    check('ปฏิทิน: รายการข้างล่างครบทุกเหตุการณ์ของเดือน', calNow.rows === calNow.total && calNow.total > 0, JSON.stringify(calNow));
    // เลื่อนไปเดือน ม.ค. ปีหน้า ต้องเห็นนัดซ่อมห้อง 211 โดยไม่ต้องแตะตัวเลือกปี
    const steps = await pg.evaluate(() => 12 - new Date().getMonth());
    for (let i = 0; i < steps; i++) {
      await pg.evaluate(() => calGo(1));
      await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    }
    const jan = await pg.evaluate(() => ({
      title: document.getElementById('calTitle').textContent,
      text: document.getElementById('view').innerText,
      back: /กลับมาเดือนนี้/.test(document.getElementById('view').innerText)
    }));
    check('ปฏิทิน: เลื่อนข้ามปีได้ต่อเนื่อง', /มกราคม/.test(jan.title) && jan.title.indexOf(String(new Date().getFullYear() + 1)) >= 0, jan.title);
    check('ปฏิทิน: เห็นนัดซ่อมห้อง 211 ของปีหน้า', /นัดซ่อม ห้อง 211/.test(jan.text));
    check('ปฏิทิน: มีปุ่มกลับมาเดือนนี้', jan.back);
    // ตัวกรองประเภทงาน
    const filtered = await pg.evaluate(() => { calToggle('repairs'); return /นัดซ่อม ห้อง 211/.test(document.querySelector('.cal-agenda') ? document.querySelector('.cal-agenda').innerText : ''); });
    check('ปฏิทิน: ปิดประเภท "ซ่อมห้อง" แล้วงานซ่อมหายจากรายการ', filtered === false);
    await pg.evaluate(() => calToggle('repairs'));
    // กดที่วัน: เห็นรายการของวันนั้น และปุ่มเพิ่มนัดใส่วันที่ให้เลย
    const dayIso = (new Date().getFullYear() + 1) + '-01-01';
    await pg.evaluate(iso => openCalDay(iso), dayIso);
    const dayModal = await pg.evaluate(() => ({
      title: document.querySelector('.modal-h h3').textContent,
      rows: document.querySelectorAll('.modal .cal-row').length,
      add: document.querySelectorAll('.modal-f [onclick*="formRepair"]').length
    }));
    check('ปฏิทิน: กดวันแล้วเห็นรายการของวันนั้น', dayModal.rows >= 1, JSON.stringify(dayModal));
    await pg.evaluate(() => document.querySelector('.modal-f [onclick*="formRepair"]').click());
    await pg.waitForTimeout(200);
    check('ปฏิทิน: ปุ่มเพิ่มนัดซ่อมใส่วันที่ของวันนั้นให้เลย',
      await pg.evaluate(() => (document.getElementById('f_bookDate') || {}).value) === dayIso);
    check('ปฏิทิน: เป็นฟอร์มเพิ่มใหม่ ไม่ใช่แก้ของเดิม', await pg.evaluate(() => !FORM.rec));
    await pg.evaluate(() => closeModal());
    // กดรายการแล้วไปหน้างานนั้น
    await pg.evaluate(() => calOpen('repairs', CAL.data.ym + '-01', 'due'));
    await pg.waitForTimeout(400);
    check('ปฏิทิน: กดรายการแล้วไปหน้างานซ่อม ในปีปัจจุบัน',
      await pg.evaluate(() => S.page === 'repairs' && S.year === String(new Date().getFullYear())));
    await pg.evaluate(() => { S.calYm = ''; go('calendar'); });
    await pg.waitForFunction(() => !!document.querySelector('.cal'), { timeout: 5000 });
    await pg.screenshot({ path: OUT + '/bundle-calendar.png' });
    // ช่องวันที่ในฟอร์มตั้งต้นเป็น "วันนี้" ตามเวลาในเครื่อง ไม่ใช่ UTC
    check('today() ใช้วันที่ตามเวลาในเครื่อง', await pg.evaluate(() => {
      var d = new Date(); return today() === d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }));

    // กดปุ่ม "เพิ่มรายการ" ต้องได้ฟอร์มเปล่าและไม่มีรหัสเดิม
    await pg.evaluate(() => go('finance'));
    await pg.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    await pg.evaluate(() => formFinance(null));
    await pg.waitForTimeout(200);
    const fresh = await pg.evaluate(() => ({
      title: (document.querySelector('.modal-h h3') || {}).textContent || '',
      recId: (FORM.rec || {}).id || ''
    }));
    check('กดเพิ่มรายการใหม่: หัวฟอร์มไม่ใช่ "แก้ไข"', !/แก้ไข/.test(fresh.title), fresh.title);
    check('กดเพิ่มรายการใหม่: ไม่มีรหัสเดิมติดมา', !fresh.recId, JSON.stringify(fresh.recId));
    await pg.evaluate(() => closeModal());
  }

  /* ---------- การรีเฟรชอัตโนมัติต้องไม่รบกวนการกรอกข้อมูล ---------- */
  console.log('\n── การรีเฟรชอัตโนมัติ ──');
  {
    const p5 = await b.newPage({ viewport: { width: 1300, height: 900 } });
    const errs5 = [];
    p5.on('pageerror', e => errs5.push(e.message));
    await p5.goto(require('url').pathToFileURL(file).href);
    await p5.waitForTimeout(1000);

    check('ค่าตั้งต้นรีเฟรชคือ 5 นาที',
      await p5.evaluate(() => S.boot.settings.refreshSeconds) === 300);
    check('ตัวบอกสถานะเริ่มที่ "ซิงก์แล้ว"',
      (await p5.$eval('#liveDot', e => e.textContent)).includes('ซิงก์แล้ว'));
    check('คำอธิบายบอกรอบเป็นนาที ไม่ใช่วินาที',
      (await p5.$eval('#liveDot [title]', e => e.getAttribute('title'))).includes('ทุก 5 นาที'));

    // กำลังพิมพ์อยู่ในช่องค้นหา = ยุ่ง ห้ามโหลดทับ
    await p5.focus('#searchBox');
    check('พิมพ์อยู่ในช่องกรอก = ถือว่ากำลังยุ่ง', await p5.evaluate(() => userIsBusy()) === true);
    await p5.evaluate(() => document.activeElement.blur());
    check('ไม่ได้พิมพ์อะไร = ว่าง โหลดได้', await p5.evaluate(() => userIsBusy()) === false);

    // เปิดฟอร์มค้างไว้ = ยุ่ง
    await p5.evaluate(() => go('purchases'));
    await p5.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    await p5.evaluate(() => formPurchase());
    await p5.waitForTimeout(300);
    check('เปิดฟอร์มค้างไว้ = ถือว่ากำลังยุ่ง', await p5.evaluate(() => userIsBusy()) === true);

    // พิมพ์ข้อความค้างไว้ในฟอร์ม แล้วจำลองว่ามีข้อมูลใหม่เข้ามา
    await p5.evaluate(() => { document.getElementById('f_item').value = 'ปั๊มน้ำที่ยังกรอกไม่เสร็จ'; });
    const typed = await p5.evaluate(() => {
      S.version = 'เก่า';
      // จำลองรอบตรวจข้อมูลหนึ่งรอบ ตามตรรกะเดียวกับใน startPolling
      if (Date.now() >= S.selfChangeUntil && userIsBusy()) syncSet('pending');
      return document.getElementById('f_item').value;
    });
    check('มีข้อมูลใหม่ตอนกำลังกรอก → ข้อความที่พิมพ์ไว้ไม่หาย',
      typed === 'ปั๊มน้ำที่ยังกรอกไม่เสร็จ', typed);
    check('ขึ้นปุ่ม "มีข้อมูลใหม่" ให้กดเองแทนการโหลดทับ',
      (await p5.$eval('#liveDot', e => e.textContent)).includes('มีข้อมูลใหม่'));
    await p5.evaluate(() => closeModal());

    // กดบันทึกแล้วต้องจดรุ่นข้อมูลใหม่ไว้ ไม่งั้นจะโหลดซ้ำและขึ้นข้อความผิด ๆ
    const selfBefore = await p5.evaluate(() => S.selfChangeUntil);
    const saved = await p5.evaluate(() => callApi('purchase.save',
      { record: { item: 'ทดสอบ', price: 1, buyDate: '2026-01-01' } })
      .then(function(d){ return d.id; }).catch(function(e){ return 'ผิดพลาด: ' + e.message; }));
    check('คำสั่งบันทึกทำงานสำเร็จ', saved === 'PUR-TEST', saved);
    await p5.waitForTimeout(200);
    check('กดบันทึกแล้วระบบจำได้ว่าเป็นการแก้ของเราเอง',
      await p5.evaluate(() => S.selfChangeUntil) > selfBefore);
    check('ช่วงกันโหลดซ้ำหลังบันทึกยาวพอรองรับความหน่วงของ Drive',
      await p5.evaluate(() => S.selfChangeUntil - Date.now()) > 60000);
    check('คำสั่งที่แค่อ่านข้อมูล ไม่ถูกนับว่าเป็นการแก้',
      await p5.evaluate(() => CLIENT_MUTATING.test('purchase.list') === false &&
                              CLIENT_MUTATING.test('app.dashboard') === false &&
                              CLIENT_MUTATING.test('purchase.save') === true &&
                              CLIENT_MUTATING.test('file.upload') === true));
    check('หน้ารีเฟรชไม่มี JS error', errs5.length === 0, errs5.join(' | '));
    await p5.close();
  }

  /* ---------- ตัวบอกสถานะ + ซิงก์เงียบเบื้องหลัง ---------- */
  console.log('\n── ตัวบอกสถานะและการซิงก์เงียบ ──');
  {
    const p6 = await b.newPage({ viewport: { width: 1300, height: 900 } });
    const errs6 = [];
    p6.on('pageerror', e => errs6.push(e.message));
    await p6.goto(require('url').pathToFileURL(file).href);
    await p6.waitForTimeout(1000);
    await p6.evaluate(() => go('purchases'));
    await p6.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });

    const label = () => p6.$eval('#liveDot', e => e.textContent.trim());

    // สถานะแต่ละแบบต้องขึ้นข้อความให้ผู้ใช้เข้าใจ
    for (const [state, want] of [['saving','กำลังบันทึก'], ['saved','บันทึกแล้ว'],
                                 ['syncing','กำลังซิงก์'], ['offline','เชื่อมต่อไม่ได้'],
                                 ['paused','ไม่ตรวจอัตโนมัติ']]) {
      await p6.evaluate(st => { SYNC.state = ''; syncSet(st); }, state);
      check('สถานะ ' + state + ' ขึ้นว่า "' + want + '"', (await label()).includes(want), await label());
    }

    // สถานะที่ต้องให้ผู้ใช้จัดการ ต้องกดได้ และห้ามถูกสถานะทั่วไปมากลบ
    await p6.evaluate(() => { SYNC.state = ''; syncSet('pending'); });
    check('"มีข้อมูลใหม่" กดได้', await p6.$('#liveDot button') !== null);
    await p6.evaluate(() => syncSet('synced'));
    check('"มีข้อมูลใหม่" ไม่ถูกสถานะปกติมากลบทิ้ง', (await label()).includes('มีข้อมูลใหม่'), await label());
    await p6.evaluate(() => { SYNC.state = ''; syncSet('offline'); syncSet('syncing'); });
    check('"เชื่อมต่อไม่ได้" ก็ไม่ถูกกลบเหมือนกัน', (await label()).includes('เชื่อมต่อไม่ได้'), await label());
    await p6.evaluate(() => { SYNC.state = ''; syncSet('synced'); });

    // เน็ตหลุด ต้องแยกออกจาก "เซิร์ฟเวอร์ปฏิเสธคำสั่ง"
    check('แยกอาการเน็ตหลุดออกจากคำสั่งผิดได้',
      await p6.evaluate(() => isOfflineError(new Error('network error')) === true &&
                              isOfflineError(new Error('เฉพาะผู้ดูแลเท่านั้น')) === false));

    // ซิงก์เงียบ: ห้ามขึ้นวงกลมหมุนทับหน้า และห้ามเด้งกลับไปบนสุด
    await p6.evaluate(() => window.scrollTo(0, 400));
    await p6.waitForTimeout(80);
    const quiet = await p6.evaluate(async () => {
      var before = document.getElementById('view').innerHTML.length;
      var sawSpinner = false;
      var t = setInterval(function(){
        if (/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText)) sawSpinner = true;
      }, 10);
      await load({ quiet: true });
      clearInterval(t);
      return { sawSpinner: sawSpinner, y: window.scrollY, kept: document.getElementById('view').innerHTML.length > 0, before: before };
    });
    check('ซิงก์เงียบ: ไม่ขึ้นวงกลมหมุนทับหน้า', quiet.sawSpinner === false);
    check('ซิงก์เงียบ: ไม่เด้งกลับไปบนสุด', quiet.y === 400, 'อยู่ที่ ' + quiet.y);
    check('ซิงก์เงียบ: ข้อมูลยังอยู่ครบ', quiet.kept === true);
    check('ซิงก์เสร็จแล้วกลับไปสถานะปกติ', (await label()).includes('ซิงก์แล้ว'), await label());

    // โหลดแบบปกติ (ผู้ใช้เปลี่ยนหน้า) ยังต้องเห็นว่ากำลังโหลด
    const loud = await p6.evaluate(async () => {
      var sawSpinner = false;
      var t = setInterval(function(){
        if (/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText)) sawSpinner = true;
      }, 10);
      await load();
      clearInterval(t);
      return sawSpinner;
    });
    check('เปลี่ยนหน้าเอง: ยังเห็นว่ากำลังโหลด', loud === true);

    // แถวที่กางดูอยู่ ต้องยังกางอยู่หลังซิงก์
    const keptOpen = await p6.evaluate(async () => {
      var d = S.cache.purchases;
      d.items[0].bill = { count: 2, shipping: 0, discount: 0,
        lines: [{ name:'ก', qty:1, unit:'ชิ้น', unitPrice:10, total:10 },
                { name:'ข', qty:1, unit:'ชิ้น', unitPrice:20, total:20 }] };
      document.getElementById('view').innerHTML = ROUTES.purchases.render(d);
      var btn = document.querySelector('.bill-toggle');
      if (!btn) return 'ไม่มีบิลให้กาง';
      btn.click();
      var id = btn.getAttribute('onclick').match(/'([^']+)'/)[1];
      await load({ quiet: true });
      var after = document.getElementById(id);
      return after ? (after.hidden ? 'ถูกพับกลับ' : 'ยังกางอยู่') : 'หายไป';
    });
    check('รายการที่กางดูอยู่ ยังกางอยู่หลังซิงก์เงียบ', keptOpen === 'ยังกางอยู่', keptOpen);

    check('หน้าตัวบอกสถานะไม่มี JS error', errs6.length === 0, errs6.join(' | '));
    await p6.close();
  }

  /* ---------- ตัวเลขบนเมนู + กล่องแจ้งเตือน ---------- */
  console.log('\n── ศูนย์แจ้งเตือน ──');
  {
    const p7 = await b.newPage({ viewport: { width: 1300, height: 950 } });
    const errs7 = [];
    p7.on('pageerror', e => errs7.push(e.message));
    await p7.goto(require('url').pathToFileURL(file).href);
    await p7.waitForTimeout(1200);

    const real = api('app.alerts', { _key: adminKey }).data;

    check('ดึงข้อมูลแจ้งเตือนมาแล้วตอนเปิดระบบ',
      await p7.evaluate(() => (ALERTS.items || []).length) === real.items.length);

    // ตัวเลขบนเมนูต้องขึ้นครบทุกโมดูลที่มีงานค้าง ไม่ใช่แค่ 2 โมดูลเดิม
    const badges = await p7.evaluate(() => {
      var o = {};
      document.querySelectorAll('.nav-item .badge').forEach(function(el){
        if (el.style.display !== 'none') o[el.id.replace('badge-','')] = el.textContent;
      });
      return o;
    });
    ['repairs','ac','building'].forEach(function(m){
      if (real.counts[m] > 0) {
        check('เมนู "' + m + '" มีตัวเลขงานค้าง ' + real.counts[m],
          badges[m] === String(real.counts[m]), JSON.stringify(badges[m]));
      }
    });
    check('โมดูลที่ไม่มีงานค้าง ไม่ขึ้นตัวเลข',
      await p7.evaluate(() => {
        setBadge('rooms', 0);
        return document.getElementById('badge-rooms').style.display === 'none';
      }));
    check('ตัวเลขเกิน 99 ย่อเป็น 99+',
      await p7.evaluate(() => { setBadge('rooms', 150); return document.getElementById('badge-rooms').textContent; }) === '99+');
    await p7.evaluate(() => paintBadges());

    // ตัวเลขต้องอัปเดตได้แม้อยู่หน้าอื่น (ของเดิมอัปเดตแค่ตอนอยู่หน้าแดชบอร์ด)
    await p7.evaluate(() => go('purchases'));
    await p7.waitForFunction(() => !/กำลังโหลดข้อมูล/.test(document.getElementById('view').innerText), { timeout: 5000 });
    const liveOnOther = await p7.evaluate(async () => {
      document.getElementById('badge-ac').textContent = '999';
      await refreshAlerts();
      return document.getElementById('badge-ac').textContent;
    });
    check('อยู่หน้าอื่นตัวเลขก็ยังอัปเดตได้',
      liveOnOther === String(real.counts.ac || ''), liveOnOther);

    // กระดิ่งและกล่องแจ้งเตือน
    check('มีกระดิ่งบนแถบหัว', await p7.$('#bellBtn') !== null);
    if (real.total > 0) {
      check('กระดิ่งมีตัวเลขบอกจำนวนเรื่อง',
        (await p7.$eval('.bell-dot', e => e.textContent)) === String(real.total > 99 ? '99+' : real.total));
    }

    await p7.click('#bellBtn');
    await p7.waitForTimeout(250);
    check('กดกระดิ่งแล้วกล่องเปิด', await p7.$('#notifPanel') !== null);
    if (real.total > 0) {
      // เปิดดูแล้ว = เห็นแล้ว: ตัวเลขบนกระดิ่งหาย แต่รายการยังอยู่ครบ และติดป้าย "ใหม่" ให้รู้ว่าเรื่องไหนเพิ่งเข้ามา
      const opened = await p7.evaluate(() => ({
        dot: !!document.querySelector('.bell-dot'),
        items: document.querySelectorAll('.notif-item').length,
        fresh: document.querySelectorAll('.notif-item.is-new').length,
        head: document.querySelector('.notif-h').innerText,
        seenBadge: document.getElementById('badge-ac').classList.contains('seen')
      }));
      check('เปิดดูแล้ว ตัวเลขบนกระดิ่งหาย', !opened.dot);
      check('เปิดดูแล้ว รายการยังอยู่ในกล่อง', opened.items > 0, JSON.stringify(opened));
      check('รอบแรกทุกเรื่องติดป้ายใหม่', opened.fresh === opened.items, JSON.stringify(opened));
      check('หัวกล่องบอกจำนวนเรื่องใหม่และเรื่องค้าง', /ใหม่ \d+/.test(opened.head) && /ค้าง \d+ เรื่อง/.test(opened.head), opened.head);
      check('ตัวเลขบนเมนูยังอยู่ แต่จางลงเมื่อเห็นแล้ว', opened.seenBadge &&
        (await p7.evaluate(() => document.getElementById('badge-ac').style.display !== 'none')));
      // ปิดแล้วเปิดใหม่: ไม่มีป้ายใหม่แล้ว · โหลดหน้าใหม่ก็ยังจำได้
      await p7.evaluate(() => { closeNotif(); toggleNotif(); });
      await p7.waitForTimeout(250);
      check('เปิดรอบสอง ไม่มีป้ายใหม่ซ้ำ', await p7.evaluate(() => document.querySelectorAll('.notif-item.is-new').length) === 0);
      await p7.evaluate(() => closeNotif());
      await p7.reload(); await p7.waitForTimeout(1200);
      check('โหลดหน้าใหม่แล้วยังจำว่าเห็นแล้ว (ไม่มีตัวเลขบนกระดิ่ง)', await p7.$('.bell-dot') === null);
      // มีเรื่องใหม่เข้ามา 1 เรื่อง → ตัวเลขกลับมาเป็น 1
      await p7.evaluate(() => {
        var k = JSON.parse(localStorage.getItem(SEEN_LOCAL_KEY));
        localStorage.setItem(SEEN_LOCAL_KEY, JSON.stringify(k.slice(1)));
        paintBadges(); paintBell();
      });
      check('มีเรื่องใหม่ 1 เรื่อง ตัวเลขขึ้น 1', (await p7.$eval('.bell-dot', e => e.textContent)) === '1');
      await p7.click('#bellBtn'); await p7.waitForTimeout(250);
      check('เปิดดู: เรื่องใหม่ติดป้ายเรื่องเดียว', await p7.evaluate(() => document.querySelectorAll('.notif-item.is-new').length) === 1);
    }
    const panelText = await p7.$eval('#notifPanel', e => e.innerText);
    check('กล่องมีหัวข้อ "การแจ้งเตือน"', panelText.includes('การแจ้งเตือน'));
    if (real.total > 0) {
      check('กล่องแสดงรายการจริง', (await p7.$$eval('.notif-item', e => e.length)) > 0);
      check('รายการจัดกลุ่มตามประเภทงาน', (await p7.$$eval('.notif-sec', e => e.length)) > 0);
      check('รายการมีสีบอกความสำคัญ',
        await p7.$$eval('.notif-item', els => els.every(e => /l-(danger|warn|info)/.test(e.className))));
    }

    // กดที่รายการต้องพาไปหน้าที่เกี่ยวข้องและปิดกล่อง
    if (real.total > 0) {
      const jumped = await p7.evaluate(async () => {
        var it = document.querySelector('.notif-item');
        var mod = it.getAttribute('onclick').match(/["']([^"']+)["']/)[1];
        it.click();
        await new Promise(r => setTimeout(r, 400));
        return { page: S.page, closed: !document.getElementById('notifPanel'), want: mod };
      });
      check('กดรายการแล้วพาไปหน้าที่เกี่ยวข้อง', jumped.page === jumped.want, jumped.page + ' ควรเป็น ' + jumped.want);
      check('กดแล้วกล่องปิดเอง', jumped.closed === true);
    }

    // กดข้างนอกต้องปิด
    await p7.click('#bellBtn');
    await p7.waitForTimeout(200);
    await p7.click('#pageTitle');
    await p7.waitForTimeout(200);
    check('กดข้างนอกกล่องแล้วปิด', await p7.$('#notifPanel') === null);

    // ไม่มีงานค้างต้องขึ้นข้อความให้สบายใจ ไม่ใช่กล่องเปล่า
    // (เปิดกล่องก่อน แล้วค่อยล้างข้อมูล เพราะการเปิดจะดึงของล่าสุดมาทับ)
    await p7.evaluate(() => toggleNotif());
    await p7.waitForTimeout(250);
    await p7.evaluate(() => {
      ALERTS = { counts: {}, items: [], total: 0, urgent: 0, at: '' };
      paintBell(); renderNotifPanel();
    });
    await p7.waitForTimeout(150);
    check('ไม่มีงานค้าง → ขึ้นว่า "ไม่มีงานค้าง"',
      (await p7.$eval('#notifPanel', e => e.innerText)).includes('ไม่มีงานค้าง'));
    check('ไม่มีงานค้าง → กระดิ่งไม่มีตัวเลข', await p7.$('.bell-dot') === null);

    check('หน้าศูนย์แจ้งเตือนไม่มี JS error', errs7.length === 0, errs7.join(' | '));
    await p7.close();
  }

  /* ---------- สแกนสลิป: อ่าน QR จริงจากรูป + กรอกฟอร์มให้ ---------- */
  console.log('\n── สแกนสลิป ──');
  {
    const crypto = require('crypto');
    const FIX = path.join(ROOT, 'test', 'fixtures');
    const JSQR = path.join(ROOT, 'cloudflare', 'node_modules', 'jsqr', 'dist', 'jsQR.js');
    const forms = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'Forms.html'), 'utf8');
    const sri = (forms.match(/JSQR_SRI = '([^']+)'/) || [])[1];
    const url = (forms.match(/JSQR_URL = '([^']+)'/) || [])[1];
    if (!fs.existsSync(JSQR)) {
      check('มีตัวอ่าน QR สำหรับทดสอบ (cd cloudflare && npm install)', false);
    } else {
      check('ค่าแฮช (SRI) ของตัวอ่าน QR ตรงกับไฟล์จริง',
        sri === 'sha384-' + crypto.createHash('sha384').update(fs.readFileSync(JSQR)).digest('base64'), sri);
      const qrp = JSON.parse(fs.readFileSync(path.join(FIX, 'qr-payloads.json'), 'utf8'));
      // ผลอ่านตัวอักษรของสลิปตัวอย่าง — ใช้ตัวแยกค่าจริงฝั่งเซิร์ฟเวอร์ (ตัวอ่าน Drive ทดสอบในเบราว์เซอร์ไม่ได้)
      const slipText = ['โอนเงินสำเร็จ', '18 ต.ค. 67 14:32 น.', 'นาย สมชาย ใจดี', 'ธ.กสิกรไทย', 'xxx-x-x1234-x',
        'นาย มานะ รักงาน', 'ธ.ไทยพาณิชย์', 'xxx-x-x5678-x', 'เลขที่รายการ: 015292143251ATF07188',
        'จำนวน: 1,500.00 บาท', 'ค่าธรรมเนียม: 0.00 บาท'].join('\n');
      const slipOcr = { text: slipText, lines: ocrLines_(slipText), guess: ocrGuess_(ocrLines_(slipText), 'finance'), engine: 'test' };

      const p8 = await b.newPage({ viewport: { width: 1300, height: 950 } });
      const errs8 = [];
      p8.on('pageerror', e => errs8.push(e.message));
      await p8.route(url, r => r.fulfill({ path: JSQR, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' } }));
      await p8.goto(require('url').pathToFileURL(file).href);
      await p8.waitForTimeout(900);
      // ต่อคำสั่งที่ฟอร์มเรียกเข้าตัวจำลอง แล้วจดว่าส่งอะไรไปบ้าง
      await p8.evaluate(o => {
        window.__calls = [];
        window.__ocrMode = 'slip';
        var real = window.callApi;
        window.callApi = function(a, p){
          window.__calls.push({ a: a, p: p });
          if (a === 'ocr.read') return Promise.resolve(window.__ocrMode === 'slip' ? o : { text: '', lines: [], guess: {} });
          if (a === 'slip.check') return Promise.resolve((p.refs || []).indexOf('015292143251ATF07188') >= 0
            ? [{ label: 'รายรับ-รายจ่าย', id: 'FIN-OLD', title: 'ค่าไฟฟ้า', date: '2024-10-18' }] : []);
          if (a === 'file.upload') return Promise.resolve(p.files.map(function(f, i){ return { url: 'https://drive/f' + i, name: f.name }; }));
          if (a === 'finance.save') return Promise.resolve({ id: 'FIN-NEW', year: 2024 });
          return real(a, p);
        };
      }, slipOcr);

      // ปุ่มบนหน้า
      await p8.evaluate(() => go('dashboard')); await p8.waitForTimeout(500);
      check('หน้าแรกมีปุ่มสแกนสลิป', /สแกนสลิป/.test(await p8.$eval('#view', e => e.innerText)));
      await p8.evaluate(() => scanChooser()); await p8.waitForTimeout(150);
      check('กดแล้วเลือกได้ 4 แบบ (รายรับ-จ่าย · หนี้หลัก · หนี้รอง · ซื้อของ)', (await p8.$$('.scan-opt')).length === 4);
      await p8.evaluate(() => closeModal());
      await p8.evaluate(() => go('finance')); await p8.waitForTimeout(500);
      check('หน้ารายรับ-รายจ่ายมีปุ่มสแกนสลิป', /สแกนสลิป/.test(await p8.$eval('#view', e => e.innerText)));

      // สแกนสลิปในฟอร์มรายรับ-รายจ่าย
      await p8.evaluate(() => formFinance(null)); await p8.waitForTimeout(200);
      check('ฟอร์มมีปุ่มสแกนสลิปอยู่บนสุด', await p8.$('.modal-b > .scan-bar #scanPick') !== null);
      await p8.setInputFiles('#scanPick', path.join(FIX, 'slip-kplus.png'));
      await p8.waitForSelector('.scan-res', { timeout: 15000 });
      await p8.waitForTimeout(300);
      const got = await p8.evaluate(() => ({
        date: document.getElementById('f_date').value, amount: document.getElementById('f_amount').value,
        note: document.getElementById('f_note').value, extra: (FORM.extra.slips || []).length,
        qr: (OCR_LAST.scan.qr || []).map(q => q.type + ':' + q.bank + ':' + q.ref + ':' + q.crcOk),
        res: document.querySelector('.scan-res').innerText,
        ocrPayload: (__calls.filter(c => c.a === 'ocr.read')[0] || {}).p || {}
      }));
      check('อ่าน QR บนสลิปจากรูปจริงได้ (ธนาคาร + เลขอ้างอิง + checksum ถูก)',
        got.qr.join() === 'slip:กสิกรไทย:015292143251ATF07188:true', got.qr.join());
      check('กรอกวันที่จากสลิปให้ (ทับวันนี้ที่ตั้งไว้ตอนเปิดฟอร์ม)', got.date === '2024-10-18', got.date);
      check('กรอกยอดเงินจากสลิปให้', got.amount === '1500', got.amount);
      check('หมายเหตุมีธนาคาร เวลา และเลขอ้างอิง', /กสิกรไทย/.test(got.note) && /14:32/.test(got.note) && /015292143251ATF07188/.test(got.note), got.note);
      check('แนบรูปที่สแกนเป็นสลิปให้แล้ว', got.extra === 1);
      check('บอกว่ากรอกให้กี่ช่อง', /กรอกให้ \d ช่อง/.test(got.res), got.res.slice(0, 80));
      check('เตือนว่าสลิปนี้อาจเคยบันทึกแล้ว', /เคยบันทึกแล้ว/.test(got.res), got.res.slice(0, 200));
      check('ส่งรูปไปอ่านพร้อมบอกชนิดฟอร์ม', got.ocrPayload.context === 'finance' && /^data:image\//.test(got.ocrPayload.dataUrl || ''));

      // บันทึก → รูปที่สแกนถูกอัปโหลดและผูกกับรายการ
      await p8.click('#fSave');
      await p8.waitForTimeout(600);
      const saved = await p8.evaluate(() => ({
        up: (__calls.filter(c => c.a === 'file.upload')[0] || {}).p,
        rec: ((__calls.filter(c => c.a === 'finance.save')[0] || {}).p || {}).record
      }));
      check('บันทึกแล้วอัปโหลดรูปที่สแกน', !!(saved.up && saved.up.files.length === 1));
      check('รายการที่บันทึกผูกรูปสลิปและค่าที่อ่านได้',
        !!(saved.rec && saved.rec.slips && saved.rec.slips[0] === 'https://drive/f0' && saved.rec.amount === 1500 && saved.rec.date === '2024-10-18'),
        JSON.stringify(saved.rec || {}).slice(0, 200));

      // QR จ่ายบิล: ไม่มีตัวอักษรให้อ่านเลยก็ยังได้ยอดและหมวดจาก QR · ช่องที่พิมพ์เองไม่ถูกทับ
      await p8.evaluate(() => { window.__ocrMode = 'none'; formFinance(null); }); await p8.waitForTimeout(200);
      await p8.fill('#f_note', 'จดเอง');
      await p8.setInputFiles('#scanPick', path.join(FIX, 'bill-pea.png'));
      await p8.waitForSelector('.scan-res', { timeout: 15000 });
      const bill = await p8.evaluate(() => ({ amount: document.getElementById('f_amount').value,
        kind: document.getElementById('f_kind').value, note: document.getElementById('f_note').value }));
      check('QR จ่ายบิล: ได้ยอดเงินจาก QR', bill.amount === '2345.5', bill.amount);
      check('QR จ่ายบิล: เดาหมวดค่าไฟฟ้าจากชื่อผู้รับเงิน', bill.kind === 'ค่าไฟฟ้า', bill.kind);
      check('หมายเหตุที่พิมพ์ไว้ไม่ถูกลบ แต่ต่อท้าย Ref ของบิล', /^จดเอง\n/.test(bill.note) && /Ref1 020012345678/.test(bill.note), bill.note);
      await p8.evaluate(() => closeModal());

      await p8.evaluate(() => { window.__ocrMode = 'none'; formFinance(null); }); await p8.waitForTimeout(150);
      await p8.fill('#f_amount', '999');
      await p8.setInputFiles('#scanPick', path.join(FIX, 'bill-pea.png'));
      await p8.waitForSelector('.scan-res', { timeout: 15000 });
      check('ยอดที่ผู้ใช้พิมพ์เองไม่ถูกทับ', await p8.$eval('#f_amount', e => e.value) === '999');
      await p8.evaluate(() => closeModal());

      // แนบรูปใบเสร็จในช่อง "สลิป / ใบเสร็จ" → อ่านและกรอกให้ทันที ไม่ต้องกดปุ่มอะไรเพิ่ม
      await p8.evaluate(() => { window.__ocrMode = 'slip'; window.__calls = []; formFinance(null); }); await p8.waitForTimeout(200);
      await p8.setInputFiles('#f_slips', path.join(FIX, 'slip-kplus.png'));
      await p8.waitForSelector('#f_slips_ocr .scan-res', { timeout: 15000 });
      await p8.waitForTimeout(200);
      const att = await p8.evaluate(() => ({
        date: document.getElementById('f_date').value, amount: document.getElementById('f_amount').value,
        note: document.getElementById('f_note').value, extra: Object.keys(FORM.extra).length,
        res: document.querySelector('#f_slips_ocr .scan-res').innerText, ocr: __calls.filter(c => c.a === 'ocr.read').length
      }));
      check('แนบรูปใบเสร็จ → อ่านเองทันที', att.ocr === 1);
      check('แนบรูปใบเสร็จ → กรอกวันที่และยอดเงินให้เลย', att.date === '2024-10-18' && att.amount === '1500', att.date + ' / ' + att.amount);
      check('แนบรูปใบเสร็จ → หมายเหตุมีเลขอ้างอิงจาก QR', /015292143251ATF07188/.test(att.note), att.note);
      check('แนบเองแล้ว ไม่แนบซ้ำอีกรอบ', att.extra === 0);
      check('แนบรูปใบเสร็จ → เตือนสลิปซ้ำด้วย', /เคยบันทึกแล้ว/.test(att.res));
      await p8.evaluate(() => closeModal());

      // ช่องภาพสินค้าไม่ใช่ใบเสร็จ — ไม่อ่านเอง แต่มีปุ่มให้กด
      await p8.evaluate(() => { window.__calls = []; formPurchase(null); }); await p8.waitForTimeout(200);
      await p8.setInputFiles('#f_photos', path.join(FIX, 'slip-kplus.png'));
      await p8.waitForTimeout(400);
      check('ภาพสินค้า: ไม่อ่านเอง', await p8.evaluate(() => __calls.filter(c => c.a === 'ocr.read').length) === 0);
      check('ภาพสินค้า: มีปุ่มให้กดอ่านเอง', /อ่านยอดเงินและวันที่/.test(await p8.$eval('#f_photos_ocr', e => e.innerText)));
      await p8.click('#f_photos_ocr button');
      await p8.waitForSelector('#f_photos_ocr .scan-res', { timeout: 15000 });
      check('กดปุ่มแล้วอ่านและกรอกราคาให้', await p8.$eval('#f_price', e => e.value) === '1500');
      await p8.evaluate(() => closeModal());

      // ตั้งค่า "ให้กดเติมเอง" → อ่านแล้วแสดงค่า แต่ไม่กรอกเอง
      await p8.evaluate(() => { S.boot.settings.ocrAutofill = 'ให้กดเติมเอง'; formFinance(null); }); await p8.waitForTimeout(200);
      await p8.setInputFiles('#scanPick', path.join(FIX, 'slip-kplus.png'));
      await p8.waitForSelector('.scan-res', { timeout: 15000 });
      check('ให้กดเติมเอง: ไม่กรอกเอง', await p8.$eval('#f_amount', e => e.value) === '');
      await p8.evaluate(() => ocrApplyAll('scan'));
      check('ให้กดเติมเอง: กด "เติมทั้งหมด" แล้วกรอก', await p8.$eval('#f_amount', e => e.value) === '1500');
      await p8.evaluate(() => { S.boot.settings.ocrAutofill = 'เติมให้เลย'; closeModal(); });

      // ตัวแปล QR
      const qr = await p8.evaluate(q => ({
        crc: crc16('123456789'),
        bill: parseThaiQr(q.bill),
        bad: parseThaiQr(q.bill.slice(0, -1) + (q.bill.slice(-1) === '0' ? '1' : '0')),
        junk: parseThaiQr('https://example.com/x')
      }), qrp);
      check('CRC-16/CCITT-FALSE ตามมาตรฐาน (ค่าตรวจ 29B1)', qr.crc === '29B1', qr.crc);
      check('แปล QR จ่ายบิล: ยอด ชื่อ Ref1 Ref2', qr.bill.type === 'pay' && qr.bill.amount === 2345.5 &&
        qr.bill.name === 'PROVINCIAL ELECTRICITY' && qr.bill.ref1 === '020012345678' && qr.bill.ref2 === '112569' && qr.bill.crcOk === true);
      check('QR ที่อ่านเพี้ยน → รู้ว่า checksum ไม่ตรง', qr.bad.crcOk === false);
      check('QR ทั่วไป (ลิงก์) ไม่ถูกตีความเป็นเงิน', qr.junk.type === 'text');

      // ปุ่มสแกนในฟอร์มอื่น
      for (const f of ['formDebtPayment(null,"หนี้หลัก")', 'formPurchase(null)', 'formAc(null)', 'formRepair(null)', 'formBuilding(null)']) {
        await p8.evaluate(x => eval(x), f); await p8.waitForTimeout(120);
        check('ปุ่มสแกนสลิปในฟอร์ม ' + f.split('(')[0], await p8.$('#scanPick') !== null);
        await p8.evaluate(() => closeModal());
      }
      check('หน้าสแกนสลิปไม่มี JS error', errs8.length === 0, errs8.join(' | '));
      await p8.screenshot({ path: OUT + '/scan.png' });
      await p8.close();
    }
  }
  {
    // โหมดดูอย่างเดียว: ไม่มีปุ่มสแกน (บันทึกไม่ได้อยู่แล้ว)
    const p9 = await b.newPage({ viewport: { width: 1300, height: 900 } });
    await p9.goto(require('url').pathToFileURL(f2).href);
    await p9.waitForTimeout(900);
    await p9.evaluate(() => go('finance')); await p9.waitForTimeout(500);
    check('ดูอย่างเดียว: ไม่มีปุ่มสแกนสลิป', !/สแกนสลิป/.test(await p9.$eval('#view', e => e.innerText)));
    await p9.evaluate(() => go('dashboard')); await p9.waitForTimeout(500);
    check('ดูอย่างเดียว: หน้าแรกไม่มีปุ่มสแกนสลิป', !/สแกนสลิป/.test(await p9.$eval('#view', e => e.innerText)));
    await p9.close();
  }

  {
    // B2: ล้างรูปค้างในเครื่อง (IndexedDB mt-photos) ตอนเปิดหน้าจดมิเตอร์ · รูปที่คิวอ้างถึงต้องไม่ถูกลบ
    const p10 = await b.newPage({ viewport: { width: 1300, height: 900 } });
    await p10.goto(require('url').pathToFileURL(file).href);
    await p10.waitForTimeout(700);
    const r = await p10.evaluate(async () => {
      const DAY = 86400000, now = Date.now();
      const key = (room, days) => 'ph-ไฟ-2026-11-' + room + '-' + (now - days * DAY);
      const K = { oldFree: key('101', 40), oldQueued: key('102', 40), oldOrphan: key('103', 45), oldEdit: key('104', 50), fresh: key('105', 2), sent: key('106', 1), edge: key('107', 29) };
      for (const k of Object.values(K)) await mtPhotoPut(k, 'data:image/png;base64,AA==');
      window.localStorage.setItem('mt-queue-v1', JSON.stringify([
        { k: 'ไฟ|2026-11|102', room: '102', kind: 'ไฟ', month: '2026-11', at: 1, entries: [{ room: '102', kind: 'ไฟ', month: '2026-11', type: 'ประจำเดือน', value: '5', pk: K.oldQueued }] },
        { k: 'ไฟ|2026-11|103', room: '103', kind: 'ไฟ', month: '2026-11', at: 2, entries: [{ room: '103', kind: 'ไฟ', month: '2026-11', type: 'ประจำเดือน', value: '', pk: K.oldOrphan }] }
      ]));
      MT.edits = { '104': { pk: K.oldEdit } };
      mtSentMark(K.sent);
      const n = await mtPhotoClean(now);
      const left = {};
      for (const [name, k] of Object.entries(K)) left[name] = (await mtPhotoGet(k)) !== null;
      MT_PH_MEM = {};
      const left2 = {};
      for (const [name, k] of Object.entries(K)) left2[name] = (await mtPhotoGet(k)) !== null;
      window.localStorage.removeItem('mt-queue-v1'); MT.edits = {};
      for (const k of Object.values(K)) await mtPhotoDel(k);
      return { n, left2, sentList: mtSentRead() };
    });
    check('ล้างรูป: ลบรูปเก่า > 30 วันที่ไม่มีใครอ้างถึง และรูปที่ส่งแล้ว', r.left2.oldFree === false && r.left2.sent === false && r.n === 2, JSON.stringify(r));
    check('ล้างรูป: ไม่ลบรูปที่คิวอ้างถึง (รวมรูปกำพร้า) แม้เก่ากว่า 30 วัน', r.left2.oldQueued === true && r.left2.oldOrphan === true, JSON.stringify(r.left2));
    check('ล้างรูป: ไม่ลบรูปที่พิมพ์ค้างบนหน้าจอ และรูปใหม่/อายุ 29 วัน', r.left2.oldEdit === true && r.left2.fresh === true && r.left2.edge === true, JSON.stringify(r.left2));
    check('ล้างรูป: รายชื่อ "ส่งแล้ว" ถูกเคลียร์', r.sentList.length === 0, JSON.stringify(r.sentList));
    // ที่เก็บรูปใช้ไม่ได้ (โหมดส่วนตัว) → ไม่พัง ไม่ขวาง
    const bad = await p10.evaluate(async () => {
      const real = window.indexedDB.open;
      window.indexedDB.open = function(){ throw new Error('blocked'); };
      let out; try { out = await mtPhotoClean(); } catch (e) { out = 'THROW'; }
      window.indexedDB.open = real;
      return out;
    });
    check('ล้างรูป: IndexedDB ใช้ไม่ได้ → ข้ามเงียบ ๆ ไม่ error', bad === 0, String(bad));
    await p10.close();
  }

  console.log('\n════════════════════════════');
  console.log(`ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
  await b.close();
  process.exit(fail ? 1 : 0);
})();
