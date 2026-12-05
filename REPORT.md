# Taraqqi-e-Niswan · ترقیِ نسواں — submission report

Softcom '27 Hackathon · Team **Credimus** · Track: **Inclusion and Accessibility**

- **Live app:** https://taraqqi-e-niswan.vercel.app (no sign-up needed)
- **Code:** https://github.com/tehsaad/Tarkeeia-Niswan
- **Demo video:** _link to be added_

## 1. The problem

Millions of women in Pakistan earn from home or by the day: stitching, cooking, cleaning, packing and
embroidery. Most find work through a middleman (*thekedar*) who keeps part of the wage, pays late, or does
not pay at all. Many have no bank account, and many read slowly or not at all. Job and payment apps assume a
bank account, fluent English and a password, so these women are left out and carry all the risk of each job.

## 2. Who it is for

**Shazia, 34, a home-based tailor in Lahore.** She speaks Urdu and Punjabi, reads Urdu slowly, shares one
basic Android phone with her family, uses WhatsApp every day, and has no bank account. The other side is the
small business or household that hires her, such as a sweet shop that needs 200 boxes packed before a wedding.

## 3. The one barrier we remove

**Getting paid in full, safely, without a bank account or a middleman.**

1. A business posts a job. Workers in that city are told on WhatsApp.
2. A worker takes it with one tap, or by replying `accept <code>` on WhatsApp.
3. The business pays the full wage into escrow before work starts and pays the transfer fee itself.
4. She finishes and taps "done". The business confirms and releases the money.
5. She gets a reference number to collect cash against her own CNIC at a JazzCash or Easypaisa agent.
   The steps are read aloud in Urdu.

If anything goes wrong, either side can report a problem, and the money stays held until our team decides.

## 4. Designed for her conditions

- **Urdu first**, right to left, with Punjabi, Sindhi, Pashto, Balochi and English.
- **No password to remember:** a mobile number and a 6-digit PIN. A one-time PIN on WhatsApp if she forgets it.
- **WhatsApp as a second way in:** find jobs, accept, mark done and check money without opening the app.
- **Speak instead of type:** every text box has a microphone. Spoken Urdu numbers become digits. PIN and CNIC
  boxes have no microphone, so those numbers are never sent to a speech service.
- **Voice out:** collection steps are read aloud in Urdu.
- **Large targets and strong contrast** (WCAG AA), one main action per screen.
- **Works on a cheap phone** as a light web app with no install.

## 5. Try it (judges)

Open https://taraqqi-e-niswan.vercel.app and tap **Try as a worker** or **Try as a business**. You get
your own private pair of sample accounts (Ayesha, a worker, and Noor Sweets, a business). Use the yellow bar
to switch sides and run a whole job: post → accept → pay into escrow → work done → release → collect.
Direct links: `/?demo=worker` and `/?demo=business`.

Demo accounts are walled off. They see only their own jobs, real users never see them, nothing they do is
sent on WhatsApp, and they are deleted after 24 hours.

## 6. What is real and what is simulated

| Part | Status |
| --- | --- |
| Accounts, roles, jobs, the job flow, disputes, admin dashboard | Real (Supabase Postgres) |
| WhatsApp alerts, bot and one-time PINs | Real, sent through OpenClaw (WhatsApp Web) on our own PC, at no cost |
| Escrow and cash payout | **Simulated.** No real money moves. Production needs a licensed bank or EMI partner |

The app, the bot and the notifications all label these steps as simulated, and they tell real users not to
go to an agent.

## 7. How it is built

- **App:** Expo (React Native) in TypeScript, for web, Android and iOS. The web app is deployed on Vercel.
- **Backend:** Supabase with Postgres, row-level security, Auth and Edge Functions (Deno).
  Every change to money or job state goes through a Postgres function that checks the caller.
- **WhatsApp:** a small OpenClaw plugin (`openclaw-bridge/`) on a PC linked to a WhatsApp number.
  It talks to the `whatsapp-bridge` Edge Function. No paid Meta API is needed.
- **Speed:** demo accounts are prepared ahead of time, so "Try" opens a ready account in about 1.5 seconds.
  The home page appears at once, and app files are cached in the browser.

## 8. Security and privacy

A full security review was done on 5 December 2026: [docs/SECURITY_REMEDIATION.md](docs/SECURITY_REMEDIATION.md).
Main points:

- Row-level security on every table, with column-level grants. People see only their own jobs and payouts,
  and the other party to a job sees only her name.
- The phone number comes only from a verified sign-in, never from what the app sends.
- WhatsApp PINs work once, expire in 10 minutes, lock after 5 wrong tries, and are never kept as a password.
- **Full CNIC:** stored encrypted (pgcrypto, key in Supabase Vault) in a table the API cannot reach.
  Profiles keep only the last 4 digits. Only admins can see the whole number, and every look is logged.
  One CNIC can belong to only one account. Demo accounts never store a CNIC.
- WhatsApp message logs keep only a short label, never the text, PINs or payout references.
- No secrets in the code or in git history (all commits scanned). The bridge key is stored only as a hash.

## 9. Tests

| Suite | Result |
| --- | --- |
| HTTP negative-authorization tests against the live API (`tests/security/negative-auth.mjs`) | 81 / 81 pass |
| SQL tests for phone binding, PINs, demo isolation and cleanup (`tests/security/negative_auth.sql`) | 27 / 27 pass |
| SQL tests for full-CNIC storage (`tests/security/cnic.sql`) | 14 / 14 pass |
| TypeScript type check (`tsc --noEmit`) | clean |

All tests use synthetic accounts and fake CNICs. No real user data, real money or real WhatsApp messages were used.

## 10. Limits, honestly

- Payments are simulated; this version has no real money.
- WhatsApp runs from one PC during the hackathon. If that PC is off, alerts and PINs wait in the queue.
- Workers are verified by an admin by hand.
- The Punjabi, Sindhi, Pashto and Balochi translations are drafts and need review by native speakers.
- The CNIC encryption key is in the same project as the data. It protects backups and accidental leaks,
  not a full takeover of the project.

## 11. Team

**Credimus**
