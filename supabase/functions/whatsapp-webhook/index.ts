// WhatsApp Cloud API (Meta) webhook: verification (GET) and incoming messages (POST).
// The bot itself is in ../_shared/bot.ts (also used by the OpenClaw bridge).
import { handle } from '../_shared/bot.ts';
import { json, logMessage, sendWhatsApp } from '../_shared/whatsapp.ts';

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

async function answer(from: string, text: string) {
  const r = await handle(from, text);
  if (!r.text) return;
  const s = await sendWhatsApp(from, r.text);
  if (s.ok) await logMessage('out', from, 'reply', r.profileId, s.id);
  else console.error('send failed', s.error);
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
        if (m.from) jobs.push(answer(m.from, text ?? 'help').catch((e) => console.error(e)));
      }
    }
  }
  await Promise.all(jobs);
  // Always 200 so Meta does not retry.
  return json({ ok: true });
});
