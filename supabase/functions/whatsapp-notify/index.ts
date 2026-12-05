// Sends one queued notification over WhatsApp.
// Called by the `notifications_send` trigger (pg_net) on INSERT into
// public.notifications, with body {"id": "<notification id>"}.
//
// It trusts nothing in the request but the id: it loads the row itself and
// claims it atomically (pending + sent_at null), so a caller can only cause a
// message that is already queued to be sent, and never twice.
import { admin, json, logMessage, sendWhatsApp } from '../_shared/whatsapp.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const payload = await req.json().catch(() => null);
  const id = payload?.id ?? payload?.record?.id;
  if (typeof id !== 'string' || !UUID.test(id)) return json({ error: 'bad payload' }, 400);

  const db = admin();
  const { data: n } = await db.from('notifications')
    .update({ sent_at: new Date().toISOString() })
    .eq('id', id).eq('status', 'pending').eq('channel', 'whatsapp').is('sent_at', null)
    .select('id, profile_id, body, kind').maybeSingle();
  if (!n) return json({ skipped: true });

  const { data: p } = await db.from('profiles').select('phone, phone_verified, whatsapp_opt_in').eq('id', n.profile_id).maybeSingle();
  if (!p?.phone || !p.phone_verified || !p.whatsapp_opt_in) {
    await db.from('notifications').update({ status: 'skipped', error: 'no verified phone or not opted in' }).eq('id', n.id);
    return json({ skipped: true });
  }

  const r = await sendWhatsApp(p.phone, n.body);
  if (r.ok) {
    await db.from('notifications').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', n.id);
    await logMessage('out', p.phone, 'notify:' + n.kind, n.profile_id, r.id);
    return json({ sent: true });
  }
  await db.from('notifications').update({ status: 'failed', error: r.error.slice(0, 1000) }).eq('id', n.id);
  return json({ sent: false, error: r.error }, 502);
});
