# WhatsApp setup

> **Current setup (free):** WhatsApp runs through OpenClaw on a PC. See
> [`openclaw-bridge/README.md`](../openclaw-bridge/README.md). Migration `0008` sets
> `private.settings.whatsapp_provider = 'openclaw'`, so the Meta path below is
> switched off. Set it back to `'meta'` to use the Meta Cloud API instead.

What it does:
- **Alerts:** job accepted, money held in escrow, work done, payout ready (with the reference number), disputes, cancellations, and new jobs in a worker's city that match her skills.
- **Bot:** a worker can use the platform from WhatsApp alone: `jobs`, `accept <code>`, `done <code>`, `paisa`, `help`, `stop` / `start`. Urdu words (کام، قبول، مکمل، پیسے، مدد) work too.
- Messages go only to people who switched on "WhatsApp updates" in the app (or sent `start`).

How it works: triggers on `jobs` and `payouts` write rows into `notifications` → a Database Webhook calls the
`whatsapp-notify` Edge Function → Meta WhatsApp Cloud API. Incoming messages hit `whatsapp-webhook`.

Project ref below: `ndufsisstcfvorshepao`.

## Already done (2026-12-04)
- Migrations `0002`–`0005` are applied to project `ndufsisstcfvorshepao`.
- Edge Functions `whatsapp-webhook` and `whatsapp-notify` are deployed (JWT check off; see below).
- Alerts are wired: the `notifications_send` trigger (migration `0003`, pg_net) posts each new
  pending notification's id to `whatsapp-notify`. No dashboard Database Webhook or shared secret is
  needed: the function loads and claims the row itself, so a caller can only send what is already queued.

To redeploy after a code change: `npx supabase functions deploy <name> --project-ref ndufsisstcfvorshepao`.

## 1. Meta (WhatsApp Cloud API)
1. developers.facebook.com → My Apps → Create app → type **Business** → add the **WhatsApp** product.
2. WhatsApp → API Setup: note the **Phone number ID** and generate an **access token**
   (the temporary one lasts 24 h; for the demo create a permanent System User token in Business Settings).
3. In test mode you can only message up to 5 numbers you add under "To". Add your team's phones.
4. App settings → Basic: note the **App secret**.

## 2. Edge Function secrets
Supabase dashboard → Edge Functions → Secrets (or `npx supabase secrets set --project-ref ndufsisstcfvorshepao ...`):
- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` from step 1
- `WHATSAPP_VERIFY_TOKEN`: any random string you make up (used once in step 3)
- optional: `APP_URL` (default https://taraqqi-e-niswan.vercel.app)

## 3. Connect Meta → webhook
WhatsApp → Configuration → Webhook:
- Callback URL: `https://ndufsisstcfvorshepao.supabase.co/functions/v1/whatsapp-webhook`
- Verify token: the `WHATSAPP_VERIFY_TOKEN` you chose
- Then **Manage → subscribe to `messages`**.

## 4. Messages outside the 24-hour window (optional for the demo)
WhatsApp only lets a business send free text within 24 h of the person's last message. For alerts
after that, create a message template (category **Utility**), for example named `job_update` with body
`{{1}}`, get it approved, and set `WHATSAPP_TEMPLATE=job_update` (and `WHATSAPP_TEMPLATE_LANG`, default `en`).
For the demo: have each test phone send "hi" to the number first.

## Check it
- Send "help" to the WhatsApp number → you get the menu (the number must match a profile's phone, e.g. 923001234567).
- `select kind, status, error from notifications order by created_at desc limit 20;` shows each alert as sent / failed / skipped.
