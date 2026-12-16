/* =====================================================================
   rent/server.mjs — เว็บ "M Corner Rent" (ระบบบิลค่าเช่า) · https://m-corner-rent.mcorner-ap.workers.dev

   เว็บนี้ไม่มีข้อมูลของตัวเอง — ส่งทุกคำขอต่อไปให้ระบบหลัก (m-corner-ap) ผ่าน service binding
   ข้อมูล บัญชีผู้ใช้ และการสำรองลง Google Sheet จึงเป็นชุดเดียวกันเสมอ ไม่ต้องซิงก์ระหว่างสองเว็บ
   ระบบหลักเป็นคนเลือกว่าจะแสดงเมนูแบบไหน (หน้า /rent = เมนูงานค่าเช่า)

   เปิดให้ผ่านเฉพาะเส้นทางที่หน้าเว็บบิลค่าเช่าใช้ — หน้าตั้งค่าการเชื่อมต่อ (/setup) และช่องทางซิงก์ (/sync/*)
   ของระบบหลักเข้าจากเว็บนี้ไม่ได้
   ===================================================================== */

/** เส้นทางของเว็บนี้ → เส้นทางในระบบหลัก */
export const ROUTE_MAP = {
  'GET /': '/rent',
  'GET /manifest.webmanifest': '/rent/manifest.webmanifest',
  'GET /favicon.svg': '/rent/favicon.svg',
  'GET /icon-192.png': '/rent/icon-192.png',
  'GET /icon-512.png': '/rent/icon-512.png',
  'GET /apple-touch-icon.png': '/rent/apple-touch-icon.png',
  'GET /sw.js': '/sw.js',
  'GET /healthz': '/healthz',
  'POST /api': '/api'
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method === 'HEAD' ? 'GET' : request.method;
    const path = url.pathname.replace(/\/+$/, '') || '/';
    // หน้าเซ็นสัญญาออนไลน์ (สาธารณะ ใช้กุญแจในลิงก์) — ส่งต่อเฉพาะ GET /sign/<กุญแจ> และ POST /sign/api
    const signTarget = (method === 'GET' && /^\/(sign|d)\/[A-Za-z0-9]{1,64}$/.test(path)) || (method === 'POST' && (path === '/sign/api' || path === '/d/api')) ? path : '';
    const target = signTarget || ROUTE_MAP[method + ' ' + path];
    if (!target) {
      return new Response('ไม่พบหน้านี้', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const main = String(env.MAIN_ORIGIN || 'https://m-corner-ap.mcorner-ap.workers.dev').replace(/\/+$/, '');
    const headers = new Headers(request.headers);
    headers.set('X-Via-Rent', '1');
    const forwarded = new Request(main + target + url.search, {
      method: request.method,
      headers,
      body: method === 'GET' ? undefined : await request.arrayBuffer(),   // อ่านทั้งก้อน (JSON/ไฟล์แนบไม่เกินไม่กี่ MB) ใช้ได้ทั้ง Cloudflare และ Node
      redirect: 'manual'
    });
    return env.MAIN.fetch(forwarded);
  }
};
