// "Send PIN on WhatsApp" for the sign-in and create-account pages.
//   POST {action: "send",   phone}        → {ok} | {ok: false, reason: "phone" | "wait" | "limit"}
//   POST {action: "verify", phone, pin}   → {ok} | {ok: false, reason: "pin"}
// On a correct PIN the account for that phone is created if needed, and the
// PIN becomes its sign-in PIN, so the app then signs in with phone + PIN.
// Only a hash of each PIN is stored; the WhatsApp message is sent by the
// OpenClaw bridge and its text is blanked once sent.
import { normalizePhone } from '../_shared/bot.ts';
import { admin } from '../_shared/whatsapp.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function hash(phone: string, pin: string) {
  const pepper = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${phone}:${pin}:${pepper}`)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

function newPin() {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(n[0] % 1_000_000).padStart(6, '0');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'method not allowed' }, 405);

  const b = await req.json().catch(() => ({}));
  const phone = typeof b.phone === 'string' ? normalizePhone(b.phone) : '';
  // Pakistani mobile numbers: 92 3XX XXXXXXX.
  if (!/^923\d{9}$/.test(phone)) return reply({ ok: false, reason: 'phone' });
  const db = admin();

  if (b.action === 'send') {
    const pin = newPin();
    const body =
      `ترقیِ نسواں: آپ کا پن ${pin} ہے۔ یہ 10 منٹ تک چلے گا۔ یہ پن کسی کو نہ بتائیں۔\n` +
      `Tarkeeia Niswan: your PIN is ${pin}. It works for 10 minutes. Never share it with anyone.`;
    const { data, error } = await db.rpc('pin_request', { p_phone: phone, p_code_hash: await hash(phone, pin), p_body: body });
    if (error) return reply({ error: error.message }, 500);
    return reply(data === 'ok' ? { ok: true } : { ok: false, reason: data });
  }

  if (b.action === 'verify') {
    const pin = typeof b.pin === 'string' ? b.pin.trim() : '';
    if (!/^\d{6}$/.test(pin)) return reply({ ok: false, reason: 'pin' });
    const { data: ok } = await db.rpc('pin_verify', { p_phone: phone, p_code_hash: await hash(phone, pin) });
    if (ok !== true) return reply({ ok: false, reason: 'pin' });

    const email = `${phone}@phone.tarkeeia.app`;
    const { data: uid } = await db.rpc('pin_auth_user', { p_email: email });
    const res = uid
      ? await db.auth.admin.updateUserById(uid as string, { password: pin })
      : await db.auth.admin.createUser({ email, password: pin, email_confirm: true });
    if (res.error) return reply({ error: res.error.message }, 500);
    return reply({ ok: true, created: !uid });
  }

  return reply({ error: 'unknown action' }, 400);
});
