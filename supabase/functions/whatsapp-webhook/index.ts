// WhatsApp Cloud API webhook: verification (GET) and incoming messages (POST).
// A worker can use the platform from WhatsApp alone:
//   jobs / کام        → open jobs in her city, each with a 6-letter code
//   accept <code>     → take a job
//   done <code>       → say the work is finished
//   paisa / پیسے      → payouts ready to collect, with reference numbers
//   stop / start      → turn WhatsApp updates off / on
//   help / مدد        → menu
import { admin, json, logMessage, sendWhatsApp } from '../_shared/whatsapp.ts';

const APP_URL = Deno.env.get('APP_URL') ?? 'https://tarkeeia-niswan.vercel.app';
const rs = (n: number) => 'Rs ' + n.toLocaleString('en-PK');
const code = (id: string) => id.replace(/-/g, '').slice(0, 6);

const MENU =
  'ترقیِ نسواں · Tarkeeia Niswan\n' +
  '• "jobs" یا "کام" – نئے کام دیکھیں / see open jobs\n' +
  '• "accept 3f9a2c" – کام لیں / take a job\n' +
  '• "done 3f9a2c" – کام مکمل / work finished\n' +
  '• "paisa" یا "پیسے" – اپنی رقم / your payouts\n' +
  '• "stop" / "start" – پیغامات بند / چالو\n' +
  `App: ${APP_URL}`;

async function verifySignature(req: Request, raw: string): Promise<boolean> {
  const secret = Deno.env.get('WHATSAPP_APP_SECRET');
  if (!secret) return false;
  const header = req.headers.get('x-hub-signature-256') ?? '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)));
  const hex = 'sha256=' + Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length !== header.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ header.charCodeAt(i);
  return diff === 0;
}

async function reply(to: string, text: string, profileId?: string | null) {
  const r = await sendWhatsApp(to, text);
  if (r.ok) await logMessage('out', to, text, profileId, r.id);
  else console.error('send failed', r.error);
}

async function handle(from: string, text: string) {
  const db = admin();
  const { data: me } = await db.from('profiles').select('*').eq('phone', from).maybeSingle();
  await logMessage('in', from, text, me?.id);

  if (!me) {
    return reply(from,
      'السلام علیکم! آپ ابھی رجسٹرڈ نہیں ہیں۔ اس نمبر سے ایپ میں اکاؤنٹ بنائیں:\n' +
      `Salaam! This number is not registered yet. Sign up in the app with this mobile number: ${APP_URL}`);
  }

  const [cmd, arg] = text.trim().toLowerCase().split(/\s+/, 2);

  if (['stop', 'بند'].includes(cmd)) {
    await db.from('profiles').update({ whatsapp_opt_in: false }).eq('id', me.id);
    return reply(from, 'پیغامات بند کر دیے گئے۔ Updates turned off. Send "start" to turn them on again.', me.id);
  }
  if (['start', 'چالو'].includes(cmd)) {
    await db.from('profiles').update({ whatsapp_opt_in: true }).eq('id', me.id);
    return reply(from, 'پیغامات چالو ہیں۔ Updates turned on.', me.id);
  }

  if (me.role === 'customer') {
    const { data: jobs } = await db.from('jobs').select('id, title, status, wage_pkr')
      .eq('customer_id', me.id).order('created_at', { ascending: false }).limit(5);
    const list = (jobs ?? []).map((j) => `• ${j.title} · ${rs(j.wage_pkr)} · ${j.status}`).join('\n') || 'No jobs yet.';
    return reply(from, `Your recent jobs:\n${list}\n\nPost and pay for jobs in the app: ${APP_URL}`, me.id);
  }

  if (['jobs', 'job', 'kaam', 'kam', 'کام'].includes(cmd)) {
    let q = db.from('jobs').select('id, title, category, city, wage_pkr').eq('status', 'open')
      .order('created_at', { ascending: false }).limit(5);
    if (me.city) q = q.ilike('city', me.city);
    const { data: jobs } = await q;
    if (!jobs?.length) return reply(from, 'ابھی کوئی نیا کام نہیں۔ No open jobs in your city right now.', me.id);
    const list = jobs.map((j) => `• ${j.title} · ${rs(j.wage_pkr)} · ${j.category}\n  code: ${code(j.id)}`).join('\n');
    return reply(from, `نئے کام / Open jobs:\n${list}\n\nکام لینے کے لیے لکھیں / To take one, reply: accept <code>`, me.id);
  }

  if (['accept', 'qubool', 'قبول'].includes(cmd)) {
    if (!arg) return reply(from, 'Write the code too, e.g. "accept 3f9a2c".', me.id);
    const { data: job, error } = await db.rpc('wa_accept_job', { p_worker: me.id, p_code: arg });
    if (error) return reply(from, 'یہ کام دستیاب نہیں۔ That job is no longer open. Send "jobs" to see others.', me.id);
    return reply(from,
      `شکریہ! آپ نے "${job.title}" لے لیا (${rs(job.wage_pkr)})۔\n` +
      'جب گاہک رقم جمع کرائے گا تو ہم آپ کو بتائیں گے۔ ابھی کام شروع نہ کریں۔\n' +
      "Done. We'll tell you when the customer has put the money in escrow. Don't start before that.", me.id);
  }

  if (['done', 'mukammal', 'مکمل'].includes(cmd)) {
    if (!arg) return reply(from, 'Write the code too, e.g. "done 3f9a2c".', me.id);
    const { data: job, error } = await db.rpc('wa_mark_done', { p_worker: me.id, p_code: arg });
    if (error) return reply(from, 'This code does not match a paid job of yours.', me.id);
    return reply(from, `شکریہ! "${job.title}" مکمل۔ گاہک کی تصدیق کے بعد آپ کی رقم تیار ہوگی۔\nThanks! We've asked the customer to confirm and release your payment.`, me.id);
  }

  if (['paisa', 'paise', 'pay', 'payout', 'money', 'پیسے', 'رقم'].includes(cmd)) {
    const { data: ps } = await db.from('payouts').select('amount_pkr, reference_code, status')
      .eq('worker_id', me.id).eq('status', 'ready');
    if (!ps?.length) return reply(from, 'ابھی کوئی رقم تیار نہیں۔ No payout ready yet.', me.id);
    const list = ps.map((p) => `• ${rs(p.amount_pkr)} · ref ${p.reference_code}`).join('\n');
    return reply(from,
      `آپ کی تیار رقم / Ready to collect:\n${list}\n\n` +
      'اپنا اصل شناختی کارڈ لے کر JazzCash یا Easypaisa ایجنٹ کے پاس جائیں۔ صرف سرکاری فیس دیں۔\n' +
      'Take your original CNIC to a JazzCash or Easypaisa agent. Pay only the official fee.', me.id);
  }

  return reply(from, MENU, me.id);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);

  // Meta's one-time webhook verification.
  if (req.method === 'GET') {
    if (url.searchParams.get('hub.mode') === 'subscribe' &&
        url.searchParams.get('hub.verify_token') === Deno.env.get('WHATSAPP_VERIFY_TOKEN')) {
      return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
    }
    return new Response('forbidden', { status: 403 });
  }
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const raw = await req.text();
  if (!(await verifySignature(req, raw))) return json({ error: 'bad signature' }, 401);

  const body = JSON.parse(raw);
  const jobs: Promise<unknown>[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      for (const m of change.value?.messages ?? []) {
        const text = m.type === 'text' ? m.text?.body
          : m.type === 'button' ? m.button?.text
          : m.type === 'interactive' ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title)
          : null;
        if (m.from) jobs.push(handle(m.from, text ?? 'help').catch((e) => console.error(e)));
      }
    }
  }
  await Promise.all(jobs);
  // Always 200 so Meta does not retry.
  return json({ ok: true });
});
