# Tarkeeia Niswan · ترقیِ نسواں

**Live:** https://tarkeeia-niswan.vercel.app · no sign-up needed: tap **Try as a worker** or **Try as a business**,
or open https://tarkeeia-niswan.vercel.app/?demo=worker or https://tarkeeia-niswan.vercel.app/?demo=business directly.

Softcom '27 Hackathon · Team **Credimus** · track: **Inclusion and Accessibility**

## The problem

Across Pakistan, millions of women earn from home or by the day: stitching, cooking, cleaning, packing,
embroidery. Most of them find work through a middleman (*thekedar*) who keeps part of the wage, pays late,
or does not pay at all. Many have no bank account, and many read slowly or not at all. Apps for jobs and
payments assume a bank account, fluent English and a password. These women are left out, and they bear
the risk of every job.

## Who it is for

**Shazia, 34, a home-based tailor in Lahore.** She speaks Urdu and Punjabi, reads Urdu slowly, shares one
basic Android phone with her family, uses WhatsApp every day, and has no bank account. She wants to take
work directly from local shops and homes, and to be sure she will be paid in full.

The other side is the small business or household that hires her, such as a sweet shop that needs 200 boxes
packed before a wedding.

## The one barrier we remove

**Getting paid in full, safely, without a bank account or a middleman.**

1. The business posts a job. Workers in that city are told on WhatsApp.
2. A worker takes it with one tap, or by replying `accept <code>` on WhatsApp.
3. The business pays the full wage into escrow **before** work starts. The transfer fee is paid by the
   business, so the worker always gets her full wage.
4. She finishes and taps "done". The business confirms and releases the money.
5. She gets a 10-digit reference number and collects **cash against her own CNIC** at any JazzCash or
   Easypaisa agent. The app **reads the steps aloud in Urdu**.

If anything goes wrong, either side can report a problem and the money stays held until our team decides.

## Designed for her conditions

- **Urdu first**, right-to-left, with Punjabi, Sindhi, Pashto, Balochi and English. Plain words, short sentences.
- **No password to remember**: sign in with a mobile number and a 6-digit PIN, and if she forgets it,
  **a new PIN arrives on WhatsApp**. Email sign-in is also offered.
- **WhatsApp as a second way in**: find jobs (`کام`), accept, mark done and check money (`پیسے`) without the app.
- **Speak instead of type**: every text box has a microphone button. Tap it and speak in Urdu (or English);
  the words appear in the box. Spoken numbers become digits, so "صفر تین صفر صفر…" fills in a phone number and
  "چار ہزار" fills in Rs 4000. PIN and password boxes have no microphone, because a PIN said aloud is not secret.
- **Fill a whole form in one go by speaking**: on *Post a job* and *Set up your profile*, one big mic records
  her, an n8n workflow (Gemini) turns the recording into the form's fields using the form's schema, and the app
  asks "Is this right?", reads it aloud if she wants, and saves to the database **only when she taps Yes**.
- **Voice out**: collection steps are read aloud in Urdu.
- **Large targets, strong contrast** (text colours checked to WCAG AA), one main action per screen.
- **Works on a cheap phone** as a light web app. No install needed.

## Try it (judges)

No account needed. On the home page, tap **Try as a worker** or **Try as a business**. You get your own
private pair of sample accounts (Ayesha, a worker, and Noor Sweets, a business, in Lahore). Use the yellow
bar at the top to **switch sides** and run a whole job:

1. As the business: **New job** → post it.
2. Switch to the worker: the job is under **Jobs** → **Accept**.
3. Switch to the business: **Pay into escrow**.
4. Switch to the worker: **Work is done**.
5. Switch to the business: **Release payment**.
6. Switch to the worker: **Money** → see the reference number, tap **Listen in Urdu**, then
   "The agent paid me (demo)".

The worker also starts with Rs 3,000 ready to collect. Demo accounts are walled off: they see only their own
jobs, real users never see them, and **nothing a demo account does is ever sent on WhatsApp**.

## What is real and what is simulated

| Part | Status |
| --- | --- |
| Accounts, jobs, roles, the whole job flow, disputes, admin dashboard | Real (Supabase, Postgres) |
| WhatsApp alerts, the WhatsApp bot and WhatsApp PINs | Real, sent through OpenClaw (WhatsApp Web) on our own PC, at no cost |
| Escrow and the cash payout | **Simulated.** In production a licensed bank / EMI holds the money and the payout partner confirms collection |

## Respect for her data

- Only the **last 4 digits** of the CNIC are kept. The full number stays with the licensed payout partner.
- PINs are stored only as salted hashes by Supabase Auth. WhatsApp PINs are hashed, expire in 10 minutes,
  allow 5 tries, and their message text is blanked once sent.
- **Row-level security** on every table: people see only their own jobs and payouts, and only the other
  party to a job can see her name and number.
- Every change of money or job state goes through a Postgres function that checks who is calling, so the
  rules hold whatever the app sends.
- No keys in the code: the app uses only Supabase's public anon key; server keys live in Supabase secrets.
  The WhatsApp bridge key is stored only as a SHA-256 hash.
- WhatsApp alerts are opt-in, and `stop` turns them off.

## How it is built

- **App:** Expo (React Native) for web, Android and iOS, in TypeScript. Deployed on Vercel.
- **Backend:** Supabase: Postgres with row-level security, Auth, and Edge Functions (Deno).
  - `supabase/migrations/`: schema, job flow functions, roles, WhatsApp queue, PINs, demo mode.
  - `supabase/functions/demo`: no-sign-up demo accounts.
  - `supabase/functions/voice-fill`: whole-form voice filling through n8n.
  - `supabase/functions/whatsapp-pin`: WhatsApp PIN sign-in.
  - `supabase/functions/whatsapp-bridge`: the link to OpenClaw (incoming messages, outgoing queue).
  - `supabase/functions/whatsapp-webhook`, `whatsapp-notify`: the same bot over Meta's Cloud API, if we ever pay for it.
- **WhatsApp:** `openclaw-bridge/` is a small OpenClaw plugin that runs on a PC linked to a WhatsApp number.
  It answers the bot and sends queued alerts and PINs. Setup: [docs/WHATSAPP_SETUP.md](docs/WHATSAPP_SETUP.md).

Job flow: `open → assigned → funded → completed → released` (or `disputed` / `cancelled`).

## Run it yourself

1. Create a Supabase project and run the files in `supabase/migrations/` in order.
2. `cp .env.example .env` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`.
3. `npm install`, then `npm run web` (browser) or `npm start` (Expo Go).
4. Deploy the Edge Functions in `supabase/functions/`. For WhatsApp, follow `docs/WHATSAPP_SETUP.md`.

On Vercel, `vercel.json` already sets the build (`expo export -p web`, output `dist`). Add the two
`EXPO_PUBLIC_SUPABASE_*` environment variables.

## Voice typing: why, and what if it goes wrong

- **Why:** for a woman who reads and writes slowly, typing a job title or her name is the hardest step. Speaking is not.
- **How:** the browser's own speech recognition (Chrome, Edge, Safari). We record and store nothing; the browser
  turns speech into text and the text goes into the box.
- **If it mishears:** nothing is sent automatically. She sees the words, and can tap the mic to say them again or
  correct them by typing.
- **If it is slow, offline or not supported:** the app says so in Urdu, and typing works as always. Where the
  browser has no speech recognition, the mic button is simply not shown.
- **Whole-form filling (n8n):** the app sends the recording and the form's JSON schema to the `voice-fill` Edge
  Function (signed-in users only, 30 calls an hour), which passes them to our n8n workflow. n8n only suggests
  values and never touches the database; the insert runs under her own login and row-level security after she
  confirms. Setup and the exact n8n prompt: [docs/N8N_VOICE_SETUP.md](docs/N8N_VOICE_SETUP.md). Until n8n is
  connected the big mic is hidden and the per-box mics still work.
- **If it were removed:** she could still type. Voice makes the app usable by more people; it does not hold it up.

## Limits, honestly

- Payments are simulated; there is no real money in this version.
- WhatsApp runs from one PC during the hackathon. If that PC is off, alerts and PINs wait in the queue.
- Worker verification is done by an admin by hand.

## Credits

Fonts: Noto Nastaliq Urdu, Noto Naskh Arabic and Figtree (Google Fonts, OFL). Illustrations and icons are our own.
