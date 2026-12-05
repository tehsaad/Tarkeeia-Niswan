// Fill a whole form by speaking.
//   POST {action: "status"}  → {ok, configured}: is the n8n workflow set up?
//   POST {form, lang, audio: {mime: "audio/wav", base64}, schema, context}
//     with the signed-in user's Authorization header.
//     Sends the recording and the form's JSON schema to the n8n workflow
//     (N8N_VOICE_URL, protected by the X-Tarkeeia-Key header = N8N_VOICE_KEY),
//     and returns {ok, transcript, data, missing}. Nothing is saved here: the app
//     shows the values, and saves them only when she confirms.
// No audio or text is stored. At most 30 calls per account per hour.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const FORMS = new Set(['job', 'profile']);
const LANGS = new Set(['ur', 'en', 'pa', 'sd', 'ps', 'bal']);
const MAX_AUDIO_B64 = 4_000_000; // about 2 minutes of 16 kHz mono WAV
const MAX_PER_HOUR = 30;

type Schema = { type?: string; properties?: Record<string, unknown>; required?: string[] };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return reply({ error: 'method not allowed' }, 405);
  const url = Deno.env.get('N8N_VOICE_URL');
  const key = Deno.env.get('N8N_VOICE_KEY');
  const b = await req.json().catch(() => ({}));
  if (b.action === 'status') return reply({ ok: true, configured: !!(url && key) });
  if (!url || !key) return reply({ ok: false, reason: 'not_configured' });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: u } = await db.auth.getUser(jwt);
  if (!u?.user) return reply({ ok: false, reason: 'auth' }, 401);

  const schema = b.schema as Schema;
  const audio = b.audio as { mime?: string; base64?: string } | undefined;
  if (!FORMS.has(b.form) || !LANGS.has(b.lang) || !schema?.properties || JSON.stringify(schema).length > 8000
    || audio?.mime !== 'audio/wav' || typeof audio.base64 !== 'string' || audio.base64.length < 1000 || audio.base64.length > MAX_AUDIO_B64) {
    return reply({ ok: false, reason: 'bad_request' }, 400);
  }
  const { data: allowed } = await db.rpc('voice_call_allowed', { p_user: u.user.id, p_max: MAX_PER_HOUR });
  if (!allowed) return reply({ ok: false, reason: 'limit' });

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  const weekday = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long' });
  let out: { transcript?: unknown; data?: unknown; missing?: unknown };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Tarkeeia-Key': key },
      body: JSON.stringify({
        form: b.form, lang: b.lang, audio: { mime: 'audio/wav', base64: audio.base64 }, schema,
        context: { today, weekday, timezone: 'Asia/Karachi', city: String(b.context?.city ?? '').slice(0, 60) },
      }),
      signal: AbortSignal.timeout(50_000),
    });
    if (!res.ok) { console.error('voice-fill: workflow status', res.status); return reply({ ok: false, reason: 'workflow' }, 502); }
    out = await res.json();
  } catch (e) {
    console.error('voice-fill:', (e as Error).message);
    return reply({ ok: false, reason: 'workflow' }, 502);
  }
  if (!out || typeof out.data !== 'object' || out.data === null) return reply({ ok: false, reason: 'workflow' }, 502);

  // Return only the fields this form asked for.
  const data: Record<string, unknown> = {};
  for (const k of Object.keys(schema.properties)) {
    const v = (out.data as Record<string, unknown>)[k];
    if (v !== undefined && v !== null && v !== '') data[k] = v;
  }
  const missing = Array.isArray(out.missing) ? out.missing.filter((k) => typeof k === 'string' && k in schema.properties!) : [];
  return reply({ ok: true, transcript: String(out.transcript ?? '').slice(0, 1500), data, missing });
});
