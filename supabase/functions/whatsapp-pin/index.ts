// "Send PIN on WhatsApp" for the sign-in and create-account pages.
//   POST {action: "send",   phone}        → {ok} | {ok: false, reason: "phone" | "wait" | "limit"}
//   POST {action: "verify", phone, pin}   → {ok, access_token, refresh_token} | {ok: false, reason: "pin"}
// A correct PIN signs in once (creating the account if the number is new) and
// is then void. It never becomes a password. The verified number is bound to
// the account server-side (profiles.phone, phone_verified).
// Only a hash of each PIN is stored; the message text is blanked once sent,
// used or expired.
import { normalizePhone } from '../_shared/bot.ts';
import { createClient } from 'npm:@supabase/supabase-js@2';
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

function randomSecret() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

/** A session for this account from a one-time magic-link token (no email is sent). */
async function sessionFor(email: string) {
  const { data, error } = await admin().auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data?.properties?.hashed_token) throw new Error(error?.message ?? 'no token');
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: v, error: e2 } = await anon.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' });
  if (e2 || !v.session) throw new Error(e2?.message ?? 'no session');
  return { access_token: v.session.access_token, refresh_token: v.session.refresh_token };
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
      `Taraqqi-e-Niswan: your PIN is ${pin}. It works for 10 minutes. Never share it with anyone.`;
    const { data, error } = await db.rpc('pin_request', { p_phone: phone, p_code_hash: await hash(phone, pin), p_body: body });
    if (error) { console.error('pin_request:', error.message); return reply({ ok: false, reason: 'error' }, 500); }
    return reply(data === 'ok' ? { ok: true } : { ok: false, reason: data });
  }

  if (b.action === 'verify') {
    const pin = typeof b.pin === 'string' ? b.pin.trim() : '';
    if (!/^\d{6}$/.test(pin)) return reply({ ok: false, reason: 'pin' });
    // Single use, 10-minute expiry, 5 tries: enforced atomically in pin_verify.
    const { data: ok } = await db.rpc('pin_verify', { p_phone: phone, p_code_hash: await hash(phone, pin) });
    if (ok !== true) return reply({ ok: false, reason: 'pin' });

    try {
      const email = `${phone}@phone.tarkeeia.app`;
      const { data: uid } = await db.rpc('pin_auth_user', { p_email: email });
      // The PIN is never a password. The account's password is a random secret
      // nobody knows, replaced at every sign-in, so only a fresh PIN signs in.
      const secret = randomSecret();
      let id = uid as string | null;
      if (id) {
        const meta = { tn_phone_verified: phone, tn_rotate_at: Math.floor(Date.now() / 1000) };
        const m = await db.auth.admin.updateUserById(id, { app_metadata: meta });
        if (m.error) throw new Error(m.error.message);
        const pw = await db.auth.admin.updateUserById(id, { password: secret });
        if (pw.error) throw new Error(pw.error.message);
      } else {
        const c = await db.auth.admin.createUser({ email, password: secret, email_confirm: true, app_metadata: { tn_phone_verified: phone } });
        if (c.error || !c.data.user) throw new Error(c.error?.message ?? 'createUser failed');
        id = c.data.user.id;
      }
      // Bind the verified number to this account (and to no other).
      const bind = await db.rpc('pin_bind_phone', { p_uid: id, p_phone: phone });
      if (bind.error) throw new Error(bind.error.message);
      return reply({ ok: true, created: !uid, ...(await sessionFor(email)) });
    } catch (e) {
      console.error('whatsapp-pin verify:', (e as Error).message);
      return reply({ ok: false, reason: 'error' }, 500);
    }
  }

  return reply({ error: 'unknown action' }, 400);
});
