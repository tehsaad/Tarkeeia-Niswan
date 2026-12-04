# WhatsApp setup

What it does:
- **Alerts:** job accepted, money held in escrow, work done, payout ready (with the reference number), disputes, cancellations, and new jobs in a worker's city that match her skills.
- **Bot:** a worker can use the platform from WhatsApp alone: `jobs`, `accept <code>`, `done <code>`, `paisa`, `help`, `stop` / `start`. Urdu words (کام، قبول، مکمل، پیسے، مدد) work too.
- Messages go only to people who switched on "WhatsApp updates" in the app (or sent `start`).

How it works: triggers on `jobs` and `payouts` write rows into `notifications` → a Database Webhook calls the
`whatsapp-notify` Edge Function → Meta WhatsApp Cloud API. Incoming messages hit `whatsapp-webhook`.

Project ref below: `ndufsisstcfvorshepao`.

## 1. Database
SQL Editor → run `supabase/migrations/0002_whatsapp.sql`.

## 2. Meta (WhatsApp Cloud API)
1. developers.facebook.com → My Apps → Create app → type **Business** → add the **WhatsApp** product.
2. WhatsApp → API Setup: note the **Phone number ID** and generate an **access token**
   (the temporary one lasts 24 h; for the demo create a permanent System User token in Business Settings).
3. In test mode you can only message up to 5 numbers you add under "To". Add your team's phones.
4. App settings → Basic: note the **App secret**.

## 3. Deploy the Edge Functions
With the Supabase CLI, from the repo root:
```bash
npx supabase login
npx supabase functions deploy whatsapp-webhook --project-ref ndufsisstcfvorshepao
npx supabase functions deploy whatsapp-notify --project-ref ndufsisstcfvorshepao
npx supabase secrets set --project-ref ndufsisstcfvorshepao \
  WHATSAPP_TOKEN=... WHATSAPP_PHONE_NUMBER_ID=... WHATSAPP_APP_SECRET=... \
  WHATSAPP_VERIFY_TOKEN=<any random string> WEBHOOK_SECRET=<another random string> \
  APP_URL=https://tarkeeia-niswan.vercel.app
```
`supabase/config.toml` turns off JWT checks for both functions; each checks its own secret instead.

## 4. Connect Meta → webhook
WhatsApp → Configuration → Webhook:
- Callback URL: `https://ndufsisstcfvorshepao.supabase.co/functions/v1/whatsapp-webhook`
- Verify token: the `WHATSAPP_VERIFY_TOKEN` you chose
- Then **Manage → subscribe to `messages`**.

## 5. Connect database → notify function
Supabase → Database → Webhooks → Create:
- Table `notifications`, event **Insert**, type **HTTP Request**, method POST
- URL `https://ndufsisstcfvorshepao.supabase.co/functions/v1/whatsapp-notify`
- HTTP header `x-webhook-secret` = the `WEBHOOK_SECRET` you chose

## 6. Messages outside the 24-hour window (optional for the demo)
WhatsApp only lets a business send free text within 24 h of the person's last message. For alerts
after that, create a message template (category **Utility**), for example named `job_update` with body
`{{1}}`, get it approved, and set `WHATSAPP_TEMPLATE=job_update` (and `WHATSAPP_TEMPLATE_LANG`, default `en`).
For the demo: have each test phone send "hi" to the number first.

## Check it
- Send "help" to the WhatsApp number → you get the menu (the number must match a profile's phone, e.g. 923001234567).
- `select kind, status, error from notifications order by created_at desc limit 20;` shows each alert as sent / failed / skipped.
