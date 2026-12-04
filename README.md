# Tarkeeia Niswan · ترقیِ نسواں

A job marketplace for women workers in Pakistan. Customers pay digitally into escrow; the worker
collects **cash against her own CNIC** at a JazzCash / Easypaisa agent, with no bank account,
wallet or smartphone needed.

MVP: Expo (React Native) app that runs on Android, iOS and the web, with a Supabase backend.

## Job flow

`open → assigned → funded → completed → released` (or `disputed` / `cancelled`)

1. Customer posts a job. 2. A worker accepts. 3. Customer pays into escrow (**simulated**; the fee is paid by
the customer). 4. Worker marks the work done. 5. Customer releases payment → a payout with a 10-digit reference
is created. 6. Worker collects cash at an agent (CNIC + fingerprint). The app reads the instructions aloud in Urdu.

All state changes run through Postgres functions in `supabase/migrations/0001_init.sql`, with row-level security,
so the rules hold whatever the client sends.

> **Simulation:** escrow and payout are simulated. In production a licensed bank / EMI must hold funds,
> and the payout partner's webhook confirms collection.

## Setup

1. **Supabase**: create a project, open SQL Editor, run `supabase/migrations/0001_init.sql`, then `0002_whatsapp.sql`.
   Then Authentication → Sign In / Providers → Email: turn **off** "Confirm email"
   (sign-in is phone number + 6-digit PIN, mapped to a synthetic email; no SMS provider needed for the MVP).
2. `cp .env.example .env` and fill in the URL and anon key (Project Settings → API).
3. `npm install` then `npm run web` (browser) or `npm start` (scan with Expo Go).

## Deploy the web app on Vercel

Import the GitHub repo in Vercel. `vercel.json` already sets the build (`expo export -p web`, output `dist`).
Add the two `EXPO_PUBLIC_SUPABASE_*` environment variables in the Vercel project settings, then deploy.

## Android APK

```bash
npx eas-cli@latest build -p android --profile preview
```

## WhatsApp

Job alerts and a WhatsApp bot for workers (`jobs`, `accept <code>`, `done <code>`, `paisa`).
Setup: [docs/WHATSAPP_SETUP.md](docs/WHATSAPP_SETUP.md).

## Roadmap

- WhatsApp: OTP login, Urdu voice notes, interactive buttons
- SMS / WhatsApp OTP instead of PIN
- Real payment partner (escrow) and CNIC payout integration
- Ratings, dispute resolution console, more languages (Punjabi, Sindhi, Pashto)
- UI/UX polish pass
