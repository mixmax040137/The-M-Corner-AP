// หน้ารายการงาน (ประวัติงาน): งานใหม่ · เปิด · ทำสำเนา · ลบ
import { h, setKids, btn, toast, confirmBox } from '../core/ui.js';
import { icon } from '../core/icons.js';
import { db } from './db.js';
import { counts } from './send.js';
import { removeJobFiles } from './files.js';

export const STATUS_TH = {
  draft: ['ร่าง', ''], ready: ['พร้อมส่ง', ''], sending: ['กำลังส่ง', 'ok'], paused: ['หยุดชั่วคราว', 'warn'], 'paused-auth': ['รอเชื่อมบัญชีใหม่', 'warn'],
  'paused-quota': ['รอโควตาวันถัดไป', 'warn'], scheduled: ['ตั้งเวลาไว้', ''], stopped: ['หยุดเพราะผิดพลาด', 'err'], done: ['เสร็จแล้ว', 'ok'],
};

export function newJob(settings, name) {
  return {
    name: name || 'งานส่งอีเมล ' + new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }),
    eventName: '', step: 1, maxStep: 1, status: 'draft', provider: 'google', dryRun: false,
    recipients: [], headers: [], columnMap: {}, docType: 'A', pagesPer: 1, cMode: 'word',
    template: { subject: '', body: '', signature: '' }, cc: '', bcc: '', replyTo: settings.replyTo || '', fromName: settings.fromName || '',
    attach: { mode: 'file', limitMB: settings.attachLimitMB || 18, linkAccess: settings.linkAccess || 'recipient', pdfPassword: false, passwordHint: '', passwordCol: '', passwordTake: 'all', convertDocx: false },
    throttle: { min: settings.minDelay ?? 2, max: settings.maxDelay ?? 5 }, gates: {}, log: [],
  };
}

let st;
export async function mount(el, app) {
  st = { app, el, list: h('div.pr-stack') };
  el.append(
    h('section.card', h('div.row.wrap',
      btn('งานใหม่', async () => { const j = await db.put('jobs', newJob(app.settings)); app.go('job', { j: j.id }); }, { ic: 'plus', kind: 'primary big' }),
      h('span.spacer'),
      h('span.muted.small', 'ระหว่างส่งต้องเปิดแท็บนี้ค้างไว้ — ถ้าปิดไป เปิดใหม่แล้วกดส่งต่อได้ ฉบับที่ส่งแล้วจะไม่ถูกส่งซ้ำ'))),
    st.list);
  db.onChange((t) => { if ((t === 'jobs' || t === '*') && !el.hidden) draw(); });
}
export async function show() { await draw(); }

async function draw() {
  const jobs = (await db.list('jobs')).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  if (!jobs.length) return setKids(st.list, h('section.card', h('div.muted', 'ยังไม่มีงาน — กด “งานใหม่” เพื่อเริ่ม (ลองด้วยข้อมูลตัวอย่างได้ ไม่มีการส่งจริงจนกว่าคุณจะกดยืนยัน)')));
  setKids(st.list, ...jobs.map((j) => {
    const c = counts(j);
    const [label, tone] = STATUS_TH[j.status] || [j.status, ''];
    const when = j.status === 'scheduled' && j.scheduleAt ? ' · เริ่ม ' + new Date(j.scheduleAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
      : j.status === 'paused-quota' && j.resumeAt ? ' · ส่งต่อ ' + new Date(j.resumeAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    return h('section.card.ms-job', { 'data-job': j.id },
      h('div.row.wrap',
        h('div', { style: { flex: '1', minWidth: '220px' } },
          h('h3.card-title', j.name, h('span.badge' + (tone ? '.' + tone : ''), label), j.dryRun ? h('span.badge', 'ทดลอง (ไม่ส่งจริง)') : null),
          h('div.muted.small', `ผู้รับ ${c.total} · ส่งแล้ว ${c.sent} · ล้มเหลว ${c.failed} · ข้าม ${c.skipped}${c.bounced ? ' · ตีกลับ ' + c.bounced : ''}${when} · แก้ไขล่าสุด ${new Date(j.updatedAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`)),
        btn('เปิด', () => st.app.go('job', { j: j.id }), { ic: 'pen', kind: 'primary sm' }),
        btn('ทำสำเนา', async () => {
          const copy = { ...structuredClone(j), id: undefined, createdAt: undefined, name: j.name + ' (สำเนา)', status: 'draft', step: 2, maxStep: 2, gates: {}, log: [], scheduleAt: '', resumeAt: '', driveFolderId: '', startedAt: '', finishedAt: '', closed: false, closedAt: '', docs: [], docSource: '', matchedAt: '', cTemplate: '', cTemplateOrig: '', lastDry: null, bounceCheckedAt: '', dryRun: false };
          copy.recipients = copy.recipients.map((r) => ({ ...r, status: 'pending', docKey: '', fileName: '', attachName: '', fileHash: '', matchLevel: '', matchScore: 0, candidates: [], confirmed: false, sentAt: '', providerId: '', error: '', msgId: '', driveLink: '', driveFileId: '', bounced: false, bounceInfo: '', fileRemoved: false, contactRecorded: false, attemptAt: '' }));
          const saved = await db.put('jobs', copy);
          toast('ทำสำเนางานแล้ว — เลือกเอกสารใหม่ในขั้นที่ 2', 'ok');
          st.app.go('job', { j: saved.id });
        }, { ic: 'copy', kind: 'sm' }),
        btn('', async () => {
          if (st.app.running.has(j.id)) return toast('งานนี้กำลังส่งอยู่ หยุดก่อนจึงลบได้', 'warn');
          if (!(await confirmBox(`ลบงาน “${j.name}” และไฟล์ชั่วคราวของงาน? (รายงานของงานนี้จะหายไปด้วย — ส่งออก Excel เก็บไว้ก่อนถ้าต้องการ)`, { ok: 'ลบงาน', danger: true }))) return;
          await removeJobFiles(j.id);
          if (st.app.live) st.app.live.delete(j.id);
          await db.remove('jobs', j.id);
        }, { ic: 'trash', kind: 'icon-only sm', title: 'ลบงาน' })));
  }));
}

