// Shared helpers for the WhatsApp Cloud API (Meta).
import { createClient } from 'npm:@supabase/supabase-js@2';

const GRAPH = 'https://graph.facebook.com/v21.0';

export const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

type SendResult = { ok: true; id?: string } | { ok: false; error: string };

async function post(body: unknown): Promise<{ ok: boolean; json: any }> {
  const res = await fetch(`${GRAPH}/${Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('WHATSAPP_TOKEN')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  return { ok: res.ok, json: await res.json().catch(() => ({})) };
}

/**
 * Send a text message. Free-form text only reaches someone who messaged us in
 * the last 24 h; outside that window Meta returns error 131047 and we fall back
 * to the approved template named in WHATSAPP_TEMPLATE (one {{1}} body variable).
 */
export async function sendWhatsApp(to: string, text: string): Promise<SendResult> {
  const r = await post({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text, preview_url: false } });
  if (r.ok) return { ok: true, id: r.json?.messages?.[0]?.id };

  const code = r.json?.error?.code;
  const template = Deno.env.get('WHATSAPP_TEMPLATE');
  if (code === 131047 && template) {
    const t = await post({
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: template,
        language: { code: Deno.env.get('WHATSAPP_TEMPLATE_LANG') ?? 'en' },
        // Template variables may not contain newlines.
        components: [{ type: 'body', parameters: [{ type: 'text', text: text.replace(/\s*\n\s*/g, ' · ').slice(0, 1000) }] }],
      },
    });
    if (t.ok) return { ok: true, id: t.json?.messages?.[0]?.id };
    return { ok: false, error: JSON.stringify(t.json?.error ?? t.json) };
  }
  return { ok: false, error: JSON.stringify(r.json?.error ?? r.json) };
}

/**
 * Audit log of WhatsApp traffic. Stores only a short label of what kind of
 * message it was (e.g. "cmd:jobs", "reply", "notify:payout_ready"), never the
 * text, so no PINs, payout references or private chats are kept.
 */
export async function logMessage(direction: 'in' | 'out', phone: string, label: string, profileId?: string | null, waId?: string) {
  await admin().from('whatsapp_messages').insert({
    direction, phone, body: label.slice(0, 40), profile_id: profileId ?? null, wa_message_id: waId ?? null,
  });
}

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
