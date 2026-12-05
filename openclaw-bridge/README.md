# WhatsApp for the demo, free, through OpenClaw

No Meta account and no paid API. A PC runs [OpenClaw](https://docs.openclaw.ai)
linked to a normal WhatsApp number (as a "linked device", like WhatsApp Web).
This folder is an OpenClaw plugin that connects that number to the app's
backend on Supabase.

```
 Phone ⇄ WhatsApp ⇄ OpenClaw on the PC ── tarkeeia-bridge plugin ──HTTPS──▶ Supabase
                                                                   whatsapp-bridge function
```

- **Incoming:** each WhatsApp message goes to the `whatsapp-bridge` Edge
  Function, which runs the bot (`jobs`, `accept <code>`, `done <code>`,
  `paisa`, `help`, `stop`/`start`, and Urdu words) and returns the reply.
  OpenClaw's AI never sees the messages, so no AI model or key is needed.
- **Outgoing:** every 5 seconds the plugin collects queued alerts (welcome
  message on sign-up, job accepted, money held, work done, payout ready with
  the reference number) and sends them.
- People who are not registered get no reply to ordinary chats, only when they
  write a greeting such as "hi", "help" or "مدد". Their chats are not stored.
- Groups are ignored.

## Setup on the PC (about 10 minutes)

1. Install **Node.js 24 LTS** from https://nodejs.org (OpenClaw needs 24.16 or newer).
2. Get this folder onto the PC (clone the repository or download it as a ZIP).
3. Open a terminal in this folder and run:
   ```bash
   node setup.mjs
   ```
   It installs OpenClaw, adds WhatsApp and this plugin, asks for the
   **bridge key** (from the person who set up Supabase), shows a QR code, and
   starts OpenClaw in the background.
4. Scan the QR code with the phone that has the demo number:
   WhatsApp → Settings → **Linked devices** → **Link a device**.
5. Check: `openclaw logs --follow` should show
   `[tarkeeia] connected to Supabase bridge`. From another phone, send
   **help** to the demo number.

Keep the PC on, awake and online during the demo (turn off sleep). If it was
off, queued alerts are sent when it comes back.

## Good to know

- WhatsApp does not officially allow automated personal accounts. For a
  one-day demo with normal amounts of messages this is usually fine, but use a
  spare SIM if you can, not your main number.
- With this setup, the bot answers registered users on this number. If the
  number is also someone's personal WhatsApp, their friends who are registered
  in the app will get bot replies too.
- Switch back to Meta later: run
  `update private.settings set value = 'meta' where key = 'whatsapp_provider';`
  in Supabase (see `docs/WHATSAPP_SETUP.md`).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| `cannot reach the bridge: HTTP 401` | The bridge key is wrong. Run `node setup.mjs` again and paste it carefully. |
| `cannot reach the bridge: fetch failed` | The PC is offline or a firewall blocks `*.supabase.co`. |
| No reply to "help" | Run `openclaw channels status`; if WhatsApp is not connected, run `openclaw channels login --channel whatsapp` and scan again. |
| Background service failed | Keep `openclaw gateway run` open in a terminal instead. |
