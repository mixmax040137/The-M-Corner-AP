// เครื่องมือ: L'Arts Mail Sender — ส่งอีเมลพร้อมเอกสารของแต่ละคน ทีละคน หลายร้อยฉบับในครั้งเดียว
// หน้าย่อยเปิดผ่าน #/mail-sender?s=<หน้า>&j=<id งาน>
import { h, setKids, btn, toast } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { db } from '../ms/db.js';
import { googleProvider, microsoftProvider } from '../ms/providers.js';
import { DEFAULTS, recoverJob, wait } from '../ms/send.js';

export const TOOL_ID = 'mail-sender';
const SCREENS = [
  { id: 'jobs', label: 'งานส่งอีเมล', icon: 'mail', load: () => import('../ms/ui-jobs.js') },
  { id: 'job', label: '', load: () => import('../ms/ui-wizard.js'), hidden: true },
  { id: 'contacts', label: 'สมุดรายชื่อ', icon: 'users', load: () => import('../ms/ui-contacts.js') },
  { id: 'templates', label: 'เทมเพลตอีเมล', icon: 'file', load: () => import('../ms/ui-templates.js') },
  { id: 'summary', label: 'สรุปรายเดือน', icon: 'table', load: () => import('../ms/ui-summary.js') },
  { id: 'settings', label: 'ตั้งค่าและคู่มือ', icon: 'gear', load: () => import('../ms/ui-settings.js') },
];

const parseHash = () => {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const q = new URLSearchParams(query);
  return { path, screen: q.get('s') || 'jobs', params: Object.fromEntries(q.entries()) };
};

export async function mount(root) {
  const settings = { ...DEFAULTS, linkAccess: 'recipient', ...(await db.getMeta('settings', {})) };
  const app = {
    settings,
    async saveSettings(patch) { Object.assign(settings, patch); await db.setMeta('settings', { ...settings }); app.google = googleProvider({ clientId: settings.googleClientId, loginHint: settings.testEmail }); app.microsoft = microsoftProvider({ clientId: settings.msClientId, tenant: settings.msTenant }); },
    google: googleProvider({ clientId: settings.googleClientId, loginHint: settings.testEmail }),
    microsoft: microsoftProvider({ clientId: settings.msClientId, tenant: settings.msTenant }),
    providerFor(job) { return job.provider === 'microsoft' ? app.microsoft : app.google; },
    go(screen, params = {}) { location.hash = '#/' + TOOL_ID + '?' + new URLSearchParams({ s: screen, ...params }); },
    running: new Map(), // jobId → AbortController
    banner: h('div.ms-banner', { hidden: true }),
  };
  // งานที่ค้าง “กำลังส่ง” ตอนปิดแอปครั้งก่อน → หยุดไว้ และแถวที่ค้าง → ไม่แน่ใจ
  for (const job of await db.list('jobs')) if (recoverJob(job)) await db.put('jobs', job, { silent: true });

  const nav = h('div.tabs.pr-nav', { role: 'tablist' });
  const body = h('div.pr-body');
  const mounted = new Map();
  for (const s of SCREENS.filter((x) => !x.hidden)) nav.append(h('button.tab', { type: 'button', role: 'tab', 'data-id': s.id, onclick: () => app.go(s.id) }, icon(s.icon), s.label));

  async function show() {
    const { path, screen, params } = parseHash();
    if (path !== TOOL_ID) return;
    const def = SCREENS.find((s) => s.id === screen) || SCREENS[0];
    for (const b of nav.children) b.setAttribute('aria-selected', b.dataset.id === (def.id === 'job' ? 'jobs' : def.id));
    for (const [k, v] of mounted) v.el.hidden = k !== def.id;
    let m = mounted.get(def.id);
    if (!m) {
      const el = h('div.pr-screen', h('div.muted', 'กำลังโหลด…'));
      body.append(el);
      m = { el, mod: null };
      mounted.set(def.id, m);
      try { m.mod = await def.load(); setKids(el); await m.mod.mount(el, app); }
      catch (e) { console.error(e); setKids(el, h('div.note.error', 'เปิดหน้านี้ไม่สำเร็จ: ' + e.message)); mounted.delete(def.id); return; }
    }
    m.el.hidden = false;
    if (m.mod && m.mod.show) await m.mod.show(params);
  }
  window.addEventListener('hashchange', show);

  // ---------- ตัวตั้งเวลา: งานที่ตั้งเวลาไว้ / ส่งต่อวันถัดไป (แท็บต้องเปิดอยู่) ----------
  const tick = async () => {
    const now = Date.now();
    for (const job of await db.list('jobs')) {
      const due = (job.status === 'scheduled' && job.scheduleAt && Date.parse(job.scheduleAt) <= now) || (job.status === 'paused-quota' && job.resumeAt && Date.parse(job.resumeAt) <= now);
      if (!due || app.running.has(job.id)) continue;
      const p = app.providerFor(job);
      if (job.dryRun || p.connected()) {
        const { startJob } = await import('../ms/ui-wizard.js');
        startJob(app, job.id, { auto: true });
      } else if (!job.waitingConnect) {
        job.waitingConnect = true;
        await db.put('jobs', job);
        setKids(app.banner, h('div.note.warn.row.wrap', icon('alert'), h('span', `ถึงเวลาส่งงาน “${job.name}” แล้ว แต่ต้องเชื่อมบัญชีอีกครั้ง (เบราว์เซอร์ไม่ยอมให้เปิดหน้าต่างเชื่อมบัญชีเองโดยไม่มีคนกด)`),
          btn('เชื่อมบัญชีและเริ่มส่ง', async () => { try { await p.connect(job.provider === 'google' ? ['send'] : undefined); app.banner.hidden = true; const { startJob } = await import('../ms/ui-wizard.js'); startJob(app, job.id, { auto: true }); } catch (e) { toast(e.message, 'error', 6000); } }, { kind: 'primary sm' })));
        app.banner.hidden = false;
        try { if ('Notification' in window && Notification.permission === 'granted') new Notification("L'Arts Mail Sender", { body: `ถึงเวลาส่งงาน “${job.name}” — กดเชื่อมบัญชีเพื่อเริ่ม` }); } catch { /* ignore */ }
      }
    }
  };
  (async () => { for (;;) { await wait(20000); try { await tick(); } catch (e) { console.error(e); } } })();
  window.addEventListener('beforeunload', (e) => { if (app.running.size) { e.preventDefault(); e.returnValue = ''; } });

  root.append(
    h('p.intro', 'ส่งอีเมลถึงหลายร้อยคน คนละฉบับ แนบเอกสารของแต่ละคน (เกียรติบัตร หนังสือรับรอง ฯลฯ) — เอกสารอ่านและเตรียมในเครื่อง ส่งตรงจากเบราว์เซอร์ไป Gmail / Outlook ไม่ผ่านเซิร์ฟเวอร์ของ M Hub'),
    app.banner, nav, body);
  await show();
}
