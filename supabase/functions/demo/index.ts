// "Try it now" without signing up.
//   POST {action: "start", side: "worker" | "business"}
//     Makes a fresh pair of demo accounts (a woman worker and a small business
//     in Lahore), gives them a little history, and returns a session for the
//     chosen side: {ok, access_token, refresh_token}.
//   POST {action: "switch"}   with the visitor's own Authorization header
//     Returns a session for the other side of the same pair.
// Demo accounts have no password, phone or CNIC, and are deleted after 24 hours. Their jobs are seen only
// by their own pair, and nothing they do is ever sent on WhatsApp
// (migrations 0010, 0011). At most 150 pairs are made per hour.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

const CITY = 'Lahore';
const MAX_PER_HOUR = 150;

/** A session for this account, made from a one-time magic-link token (no email is sent). */
async function sessionFor(email: string) {
  const db = admin();
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email });
  if (error || !data?.properties?.hashed_token) throw new Error(error?.message ?? 'no token');
  const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: v, error: e2 } = await anon.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: 'magiclink' });
  if (e2 || !v.session) throw new Error(e2?.message ?? 'no session');
  return { access_token: v.session.access_token, refresh_token: v.session.refresh_token };
}

async function makeUser(email: string) {
  const { data, error } = await admin().auth.admin.createUser({ email, email_confirm: true, user_metadata: { demo: true }, app_metadata: { tn_demo: 'true' } });
  if (error || !data.user) throw new Error(error?.message ?? 'createUser failed');
  return data.user.id;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'method not allowed' }, 405);
  const b = await req.json().catch(() => ({}));
  const db = admin();

  try {
    if (b.action === 'start') {
      const side = b.side === 'business' ? 'business' : 'worker';
      // Demo accounts last 24 hours; clear out expired ones first.
      await db.rpc('demo_cleanup', { p_hours: 24 });
      const { data: recent } = await db.rpc('demo_recent');
      if ((recent ?? 0) >= MAX_PER_HOUR) return reply({ ok: false, reason: 'busy' });

      const pair = crypto.randomUUID();
      const tag = pair.slice(0, 8);
      const wEmail = `demo-${tag}-worker@demo.tarkeeia.app`;
      const bEmail = `demo-${tag}-business@demo.tarkeeia.app`;
      const [wid, bid] = await Promise.all([makeUser(wEmail), makeUser(bEmail)]);
      try {
        // Demo accounts have no phone number and no CNIC, and are never messaged.
        const { error: pe } = await db.from('profiles').insert([
          { id: wid, role: 'worker', account_type: 'individual', business_name: null, full_name: 'Ayesha Bibi (demo)', city: CITY,
            skills: ['Tailoring', 'Cooking', 'Other'], cnic_last4: null, language: 'ur', verified: true, whatsapp_opt_in: false },
          { id: bid, role: 'customer', account_type: 'business', business_name: 'Noor Sweets (demo)', full_name: 'Bilal Ahmed (demo)',
            city: CITY, skills: [], cnic_last4: null, language: 'ur', verified: false, whatsapp_opt_in: false },
        ]);
        if (pe) throw new Error(pe.message);
        const { error: se } = await db.rpc('demo_seed', { p_pair: pair, p_worker: wid, p_business: bid, p_city: CITY });
        if (se) throw new Error(se.message);
      } catch (e) {
        // Do not leave half-made accounts behind.
        await Promise.all([db.auth.admin.deleteUser(wid), db.auth.admin.deleteUser(bid)]);
        throw e;
      }
      return reply({ ok: true, ...(await sessionFor(side === 'worker' ? wEmail : bEmail)) });
    }

    if (b.action === 'switch') {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: u } = await db.auth.getUser(jwt);
      if (!u?.user) return reply({ ok: false, reason: 'auth' }, 401);
      const { data: partner } = await db.rpc('demo_partner', { p_profile: u.user.id });
      if (!partner) return reply({ ok: false, reason: 'not_demo' });
      const { data: p } = await db.auth.admin.getUserById(partner as string);
      if (!p?.user?.email) return reply({ ok: false, reason: 'not_demo' });
      return reply({ ok: true, ...(await sessionFor(p.user.email)) });
    }

    return reply({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error('demo:', (e as Error).message);
    return reply({ ok: false, reason: 'error' }, 500);
  }
});
