// Bridge for the OpenClaw plugin running on the demo PC (free WhatsApp via WhatsApp Web).
// Every request carries `x-bridge-key`; only its SHA-256 hash is stored (private.bridge_keys).
//
//   POST {action: "inbound", from, text}       → {reply: string | null}
//   POST {action: "outbox", limit?}            → {messages: [{id, to, text}]}   (claims them)
//   POST {action: "ack", id, ok, error?}       → {ok: true}
//   POST {action: "ping"}                      → {ok: true}
import { handle, normalizePhone } from '../_shared/bot.ts';
import { admin, json, logMessage } from '../_shared/whatsapp.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sha256(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return Array.from(d, (b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const key = req.headers.get('x-bridge-key') ?? '';
  const db = admin();
  if (key.length < 24) return json({ error: 'unauthorized' }, 401);
  const { data: okKey } = await db.rpc('bridge_check', { p_hash: await sha256(key) });
  if (okKey !== true) return json({ error: 'unauthorized' }, 401);

  const b = await req.json().catch(() => ({}));

  if (b.action === 'ping') return json({ ok: true });

  if (b.action === 'inbound') {
    if (typeof b.from !== 'string' || typeof b.text !== 'string') return json({ error: 'bad payload' }, 400);
    const from = normalizePhone(b.from);
    if (!/^\d{8,15}$/.test(from)) return json({ reply: null });
    const r = await handle(from, b.text.slice(0, 2000), { quietForStrangers: true });
    if (r.text) await logMessage('out', from, r.text, r.profileId);
    return json({ reply: r.text });
  }

  if (b.action === 'outbox') {
    const { data, error } = await db.rpc('bridge_claim', { p_limit: Number(b.limit) || 10 });
    if (error) return json({ error: error.message }, 500);
    const messages = (data ?? []).filter((m: { phone: string | null }) => m.phone)
      .map((m: { id: string; phone: string; body: string }) => ({ id: m.id, to: '+' + normalizePhone(m.phone), text: m.body }));
    return json({ messages });
  }

  if (b.action === 'ack') {
    if (typeof b.id !== 'string' || !UUID.test(b.id)) return json({ error: 'bad payload' }, 400);
    await db.rpc('bridge_ack', { p_id: b.id, p_ok: !!b.ok, p_error: b.error ? String(b.error) : null });
    if (b.ok) {
      const { data: n } = await db.from('notifications').select('profile_id, phone, body').eq('id', b.id).maybeSingle();
      const { data: p } = n?.profile_id ? await db.from('profiles').select('phone').eq('id', n.profile_id).maybeSingle() : { data: null };
      const to = n?.phone ?? p?.phone;
      if (n && to) await logMessage('out', to, n.body, n.profile_id); // PIN texts are already blanked to "[PIN]"
    }
    return json({ ok: true });
  }

  return json({ error: 'unknown action' }, 400);
});
