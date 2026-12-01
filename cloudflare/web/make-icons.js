/* สร้างไอคอน PNG จาก icon.svg ด้วย Chromium (รันครั้งเดียวตอนเปลี่ยนไอคอน: node cloudflare/web/make-icons.js) */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
(async () => {
  const browser = await chromium.launch();
  // ระบบหลัก (web/) และเว็บบิลค่าเช่า (web/rent/)
  for (const [dir, bg] of [[__dirname, '#1f2a44'], [path.join(__dirname, 'rent'), '#0f5c52']]) {
    const svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8');
    for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
      const page = await browser.newPage({ viewport: { width: size, height: size } });
      await page.setContent('<style>html,body{margin:0;background:' + bg + '}</style>' + svg.replace('<svg ', `<svg width="${size}" height="${size}" `));
      await page.screenshot({ path: path.join(dir, name), omitBackground: false });
      await page.close();
    }
  }
  await browser.close();
  console.log('สร้างไอคอนแล้ว');
})();
