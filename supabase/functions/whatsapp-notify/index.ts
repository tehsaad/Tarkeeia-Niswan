// Sends one queued notification over WhatsApp.
// Triggered by a Supabase Database Webhook on INSERT into public.notifications,
// with the HTTP header `x-webhook-secret: <WEBHOOK_SECRET>`.
import { admin, json, logMessage, sendWhatsApp } from '../_shared/whatsapp.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const secret = Deno.env.get('WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return json({ error: 'unauthorized' }, 401);

  const payload = await req.json().catch(() => null);
  const n = payload?.record;
  if (payload?.table !== 'notifications' || !n?.id) return json({ error: 'bad payload' }, 400);
  if (n.status !== 'pending' || n.channel !== 'whatsapp') return json({ skipped: true });

  const db = admin();
  const { data: p } = await db.from('profiles').select('phone, whatsapp_opt_in').eq('id', n.profile_id).maybeSingle();
  if (!p?.phone || !p.whatsapp_opt_in) {
    await db.from('notifications').update({ status: 'skipped', error: 'no phone or not opted in' }).eq('id', n.id);
    return json({ skipped: true });
  }

  const r = await sendWhatsApp(p.phone, n.body);
  if (r.ok) {
    await db.from('notifications').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', n.id);
    await logMessage('out', p.phone, n.body, n.profile_id, r.id);
    return json({ sent: true });
  }
  await db.from('notifications').update({ status: 'failed', error: r.error.slice(0, 1000) }).eq('id', n.id);
  return json({ sent: false, error: r.error }, 502);
});
