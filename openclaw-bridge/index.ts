// Taraqqi-e-Niswan ⇄ WhatsApp, through OpenClaw on the demo PC.
//
// 1. Incoming: every WhatsApp direct message is claimed before OpenClaw's AI
//    sees it (no model, no cost). The text goes to the `whatsapp-bridge`
//    Supabase Edge Function, which runs the bot and returns the reply.
// 2. Outgoing: every few seconds the plugin collects queued alerts (welcome,
//    job accepted, money held, payout ready…) and sends them with
//    `openclaw message send`, then reports each as sent or failed.
//
// Config (plugins.entries.tarkeeia-bridge.config in openclaw.json), or env:
//   bridgeKey   / TARKEEIA_BRIDGE_KEY   (required)
//   bridgeUrl   / TARKEEIA_BRIDGE_URL   (default: the project's function URL)
//   pollSeconds / TARKEEIA_POLL_SECONDS (default 5)
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { definePluginEntry } from 'openclaw/plugin-sdk/plugin-entry';

const DEFAULT_URL = 'https://ndufsisstcfvorshepao.supabase.co/functions/v1/whatsapp-bridge';

type Msg = { id: string; to: string; text: string };

export default definePluginEntry({
  id: 'tarkeeia-bridge',
  name: 'Taraqqi-e-Niswan WhatsApp bridge',
  description: 'Answers WhatsApp messages with the Taraqqi-e-Niswan bot and sends its alerts.',
  register(api) {
    const cfg = (api.pluginConfig ?? {}) as { bridgeUrl?: string; bridgeKey?: string; pollSeconds?: number };
    const url = cfg.bridgeUrl || process.env.TARKEEIA_BRIDGE_URL || DEFAULT_URL;
    const key = cfg.bridgeKey || process.env.TARKEEIA_BRIDGE_KEY || '';
    const every = Math.max(2, Number(cfg.pollSeconds || process.env.TARKEEIA_POLL_SECONDS || 5)) * 1000;
    const log = api.logger;

    if (!key) {
      log.error('[tarkeeia] No bridge key. Set plugins.entries.tarkeeia-bridge.config.bridgeKey (see openclaw-bridge/README.md).');
      return;
    }

    const call = async (body: Record<string, unknown>) => {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-bridge-key': key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) throw new Error(`bridge ${body.action}: HTTP ${res.status} ${await res.text().catch(() => '')}`);
      return res.json();
    };

    // ---- 1. Incoming WhatsApp messages → bot reply, never the AI model.
    api.on('before_dispatch', async (event, ctx) => {
      const channel = ctx.channelId ?? event.channel;
      if (channel !== 'whatsapp') return; // other channels: leave to OpenClaw
      if (event.isGroup) return { handled: true }; // the bot does not talk in groups
      const from = ctx.senderId ?? event.senderId ?? ctx.conversationId ?? '';
      const text = (event.body ?? event.content ?? '').trim();
      if (!from || !text) return { handled: true };
      try {
        const { reply } = await call({ action: 'inbound', from, text });
        return reply ? { handled: true, text: reply } : { handled: true };
      } catch (e) {
        log.error(`[tarkeeia] inbound failed: ${(e as Error).message}`);
        return { handled: true }; // stay silent rather than let the AI answer
      }
    });

    // ---- 2. Queued alerts from Supabase → WhatsApp.
    // `openclaw message send` is run with this same Node and OpenClaw entry
    // script, without a shell, so message text is never interpreted.
    const entry = process.argv[1] && existsSync(process.argv[1]) ? process.argv[1] : null;
    const send = (m: Msg) => new Promise<void>((resolve, reject) => {
      const args = ['message', 'send', '--channel', 'whatsapp', '--target', m.to, '--message', m.text, '--json'];
      const child = entry ? spawn(process.execPath, [entry, ...args]) : spawn('openclaw', args, { shell: false });
      let out = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (out += d));
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(out.slice(-500) || `exit ${code}`))));
    });

    let timer: NodeJS.Timeout | undefined;
    let busy = false;
    let lastProblem = '';
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const { messages } = (await call({ action: 'outbox', limit: 10 })) as { messages: Msg[] };
        for (const m of messages) {
          try {
            await send(m);
            await call({ action: 'ack', id: m.id, ok: true });
            log.info(`[tarkeeia] sent alert to ${m.to.slice(0, 5)}…`);
          } catch (e) {
            await call({ action: 'ack', id: m.id, ok: false, error: (e as Error).message }).catch(() => {});
            log.warn(`[tarkeeia] alert to ${m.to.slice(0, 5)}… failed: ${(e as Error).message}`);
          }
          await new Promise((r) => setTimeout(r, 1500)); // pace sends like a person would
        }
        if (lastProblem) log.info('[tarkeeia] bridge reachable again');
        lastProblem = '';
      } catch (e) {
        const msg = (e as Error).message;
        if (msg !== lastProblem) log.warn(`[tarkeeia] outbox: ${msg} (will keep retrying)`);
        lastProblem = msg;
      } finally {
        busy = false;
      }
    };

    api.registerService({
      id: 'tarkeeia-outbox',
      async start() {
        await call({ action: 'ping' }).then(
          () => log.info('[tarkeeia] connected to Supabase bridge'),
          (e) => log.error(`[tarkeeia] cannot reach the bridge: ${(e as Error).message}`),
        );
        timer = setInterval(tick, every);
        setTimeout(tick, 3000);
      },
      stop() {
        if (timer) clearInterval(timer);
      },
    });
  },
});
