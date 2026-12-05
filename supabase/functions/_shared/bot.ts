// The WhatsApp bot, shared by the Meta webhook and the OpenClaw bridge.
// A worker can use the platform from WhatsApp alone:
//   jobs / کام        → open jobs in her city, each with a 6-letter code
//   accept <code>     → take a job
//   done <code>       → say the work is finished
//   paisa / پیسے      → simulated payouts (amounts only, no reference numbers)
//   stop / start      → turn WhatsApp updates off / on
//   help / مدد        → menu
import { admin, logMessage } from './whatsapp.ts';

export type Reply = { text: string | null; profileId: string | null };
const say = (text: string, profileId: string | null = null): Reply => ({ text, profileId });
const GREETINGS = /^(hi|hello|salam|salaam|assalam|aoa|help|menu|start|jobs?|kaam|kam|paisa|tarkeeia|taraqqi|مدد|کام|سلام|السلام|پیسے|ہیلو)/i;

/** WhatsApp numbers as stored on profiles: digits only, 92XXXXXXXXXX. */
export function normalizePhone(raw: string): string {
  const d = raw.split('@')[0].split(':')[0].replace(/\D/g, '');
  if (d.startsWith('92')) return d;
  if (d.startsWith('0')) return '92' + d.slice(1);
  return d;
}

const KNOWN = new Set(['stop', 'start', 'بند', 'چالو', 'jobs', 'job', 'kaam', 'kam', 'کام', 'accept', 'qubool', 'قبول',
  'done', 'mukammal', 'مکمل', 'paisa', 'paise', 'pay', 'payout', 'money', 'پیسے', 'رقم', 'help', 'مدد']);
const PILOT = '\n\nپائلٹ: ایسکرو اور ادائیگیاں فرضی ہیں، کوئی اصل رقم نہیں۔\nPilot: escrow and payouts are simulated; no real money moves.';

const APP_URL = Deno.env.get('APP_URL') ?? 'https://taraqqi-e-niswan.vercel.app';
const rs = (n: number) => 'Rs ' + n.toLocaleString('en-PK');
const code = (id: string) => id.replace(/-/g, '').slice(0, 6);

const MENU =
  'ترقیِ نسواں · Taraqqi-e-Niswan\n' +
  '• "jobs" یا "کام" – نئے کام دیکھیں / see open jobs\n' +
  '• "accept 3f9a2c" – کام لیں / take a job\n' +
  '• "done 3f9a2c" – کام مکمل / work finished\n' +
  '• "paisa" یا "پیسے" – اپنی رقم / your payouts\n' +
  '• "stop" / "start" – پیغامات بند / چالو\n' +
  `App: ${APP_URL}`;

/** Answer one incoming message. Returns the reply text (or null for silence). */
export async function handle(from: string, text: string, opts: { quietForStrangers?: boolean } = {}): Promise<Reply> {
  const db = admin();
  // Only a number proven by a WhatsApp PIN is linked to an account.
  const { data: me } = await db.from('profiles').select('id, role, city')
    .eq('phone', from).eq('phone_verified', true).maybeSingle();

  if (!me) {
    // On a personal number (OpenClaw), stay quiet for (and do not store) ordinary
    // chats from people who are not registered; answer only when they ask for the bot.
    if (opts.quietForStrangers && !GREETINGS.test(text.trim())) return { text: null, profileId: null };
    await logMessage('in', from, 'stranger', null);
    return say(
      'السلام علیکم! آپ ابھی رجسٹرڈ نہیں ہیں۔ اس نمبر سے ایپ میں اکاؤنٹ بنائیں:\n' +
      `Salaam! This number is not registered yet. Sign up in the app with this mobile number: ${APP_URL}`);
  }

  const [cmd, arg] = text.trim().toLowerCase().split(/\s+/, 2);
  await logMessage('in', from, 'cmd:' + (KNOWN.has(cmd) ? cmd : 'other'), me.id);

  if (['stop', 'بند'].includes(cmd)) {
    await db.from('profiles').update({ whatsapp_opt_in: false }).eq('id', me.id);
    return say('پیغامات بند کر دیے گئے۔ Updates turned off. Send "start" to turn them on again.', me.id);
  }
  if (['start', 'چالو'].includes(cmd)) {
    await db.from('profiles').update({ whatsapp_opt_in: true }).eq('id', me.id);
    return say('پیغامات چالو ہیں۔ Updates turned on.', me.id);
  }

  if (me.role === 'customer') {
    const { data: jobs } = await db.from('jobs').select('id, title, status, wage_pkr')
      .eq('customer_id', me.id).order('created_at', { ascending: false }).limit(5);
    const list = (jobs ?? []).map((j) => `• ${j.title} · ${rs(j.wage_pkr)} · ${j.status}`).join('\n') || 'No jobs yet.';
    return say(`Your recent jobs:\n${list}\n\nPost and pay for jobs in the app: ${APP_URL}`, me.id);
  }

  if (['jobs', 'job', 'kaam', 'kam', 'کام'].includes(cmd)) {
    // Real workers see only real jobs (never demo ones), in their own city.
    const { data: jobs } = await db.rpc('wa_open_jobs', { p_worker: me.id });
    if (!jobs?.length) return say('ابھی کوئی نیا کام نہیں۔ No open jobs in your city right now.', me.id);
    const list = jobs.map((j) => `• ${j.title} · ${rs(j.wage_pkr)} · ${j.category}\n  code: ${code(j.id)}`).join('\n');
    return say(`نئے کام / Open jobs:\n${list}\n\nکام لینے کے لیے لکھیں / To take one, reply: accept <code>`, me.id);
  }

  if (['accept', 'qubool', 'قبول'].includes(cmd)) {
    if (!arg) return say('Write the code too, e.g. "accept 3f9a2c".', me.id);
    const { data: job, error } = await db.rpc('wa_accept_job', { p_worker: me.id, p_code: arg });
    if (error) return say('یہ کام دستیاب نہیں۔ That job is no longer open. Send "jobs" to see others.', me.id);
    return say(
      `شکریہ! آپ نے "${job.title}" لے لیا (${rs(job.wage_pkr)})۔\n` +
      'گاہک ایپ میں تصدیق کرے گا۔ کام اور اجرت گاہک سے براہِ راست طے کریں۔\n' +
      'Done. The customer will confirm in the app. Agree the work and pay directly with the customer.' + PILOT, me.id);
  }

  if (['done', 'mukammal', 'مکمل'].includes(cmd)) {
    if (!arg) return say('Write the code too, e.g. "done 3f9a2c".', me.id);
    const { data: job, error } = await db.rpc('wa_mark_done', { p_worker: me.id, p_code: arg });
    if (error) return say('This code does not match a paid job of yours.', me.id);
    return say(`شکریہ! "${job.title}" مکمل۔ گاہک کی تصدیق کے بعد آپ کی رقم تیار ہوگی۔\nThanks! We've asked the customer to confirm.` + PILOT, me.id);
  }

  if (['paisa', 'paise', 'pay', 'payout', 'money', 'پیسے', 'رقم'].includes(cmd)) {
    // No reference numbers on WhatsApp, and never an instruction to visit an agent.
    const { data: ps } = await db.from('payouts').select('amount_pkr').eq('worker_id', me.id).eq('status', 'ready');
    if (!ps?.length) return say('ابھی کوئی ادائیگی نہیں۔ No payouts yet.' + PILOT, me.id);
    const list = ps.map((p) => `• ${rs(p.amount_pkr)}`).join('\n');
    return say(
      `فرضی ادائیگیاں / Simulated payouts:\n${list}\n\n` +
      'کسی ایجنٹ کے پاس نہ جائیں، یہ اصل رقم نہیں ہے۔\n' +
      'Do not go to an agent: this is not real money yet.' + PILOT, me.id);
  }

  return say(MENU, me.id);
}

