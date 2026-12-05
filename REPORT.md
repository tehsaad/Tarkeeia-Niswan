# Taraqqi-e-Niswan · ترقیِ نسواں: Submission Report

Softcom '27 Hackathon · Team Credimus · Track: Inclusion and Accessibility

- **Live app:** https://taraqqi-e-niswan.vercel.app (no sign-up needed)
- **Code:** https://github.com/tehsaad/Tarkeeia-Niswan
- **Demo video:** https://www.youtube.com/watch?v=StHn2_IFDmU&t=2s

## Submission status: important clarification

**CashUI:** Due to the hackathon time constraint, CashUI remained in our remote development workspace and was not pushed to the submitted GitHub repository or tested before the deadline. It is part of our planned payment workflow, but is not presented as a completed, deployed or verified feature.

The submitted prototype demonstrates a simulated wage-funding, release and cash-collection workflow. No real funds are transferred, no genuine payout token is issued, and no live payment-provider account is connected. The production payment model and the unfinished CashUI are described separately below.

## 1. The problem

Many women in Pakistan earn from home or by the day: stitching, cooking, cleaning, packing and embroidery. Some depend on middlemen (*thekedars*) and face wage deductions, delayed payments or non-payment. Many have no bank account, and many read slowly or not at all. Job and payment apps assume a bank account, fluent English and a password, so these women are left out and carry all the risk of each job.

## 2. Who it is for

Shazia, 34, a home-based tailor in Lahore. She speaks Urdu and Punjabi, reads Urdu slowly, shares one basic Android phone with her family, uses WhatsApp every day, and has no bank account. The other side is the small business or household that hires her, such as a sweet shop that needs 200 boxes packed before a wedding.

## 3. The one barrier we remove

The barrier we address is getting paid in full, safely, without a bank account or a middleman. The prototype demonstrates how a worker can understand the agreed wage and track simulated payment status; actual wage protection requires a regulated payment integration.

1. A business posts a job. Workers in that city are told on WhatsApp.
2. A worker takes it with one tap, or by replying `accept <code>` on WhatsApp.
3. The business simulates funding the agreed wage before work starts. The intended production model makes the buyer responsible for disclosed transfer fees.
4. She finishes and taps "done". The business approves simulated release.
5. She receives a demonstration collection reference and Urdu collection guidance. The reference is not redeemable at an agent.

Either party can report a dispute. In the proposed production flow, unresolved disputes pause any release or disbursement that can still be stopped. Buyers are responsible for all material pickup, delivery and logistics. Workers are not required to arrange transportation.

## 4. Designed for her conditions

- Urdu first, right to left, with Punjabi, Sindhi, Pashto, Balochi and English.
- No password to remember: a mobile number and a 6-digit PIN. A one-time PIN on WhatsApp if she forgets it.
- WhatsApp as a second way in: find jobs, accept, mark done and check money without opening the app.
- Speak instead of type: every text box has a microphone. Spoken Urdu numbers become digits. PIN and CNIC boxes have no microphone, so those numbers are never sent to a speech service.
- Voice out: collection steps are read aloud in Urdu.
- Large targets and strong contrast designed toward WCAG AA, with one main action per screen. Full accessibility conformance has not been independently established.
- Designed for inexpensive phones as a lightweight web app with no install; measured low-end-device and weak-network testing remains pending.

## 5. Try it (judges)

Open https://taraqqi-e-niswan.vercel.app and tap **Try as a worker** or **Try as a business**. You get your own private pair of sample accounts (Ayesha, a worker, and Noor Sweets, a business). Use the yellow bar to switch sides and run a whole job: post → accept → simulated funding → work done → simulated release → simulated collection.

Direct links: `/?demo=worker` and `/?demo=business`.

Demo accounts are walled off. They see only their own jobs, real users never see them, nothing they do is sent on WhatsApp, and they are deleted after 24 hours.

## 6. What is real and what is simulated

| Part | Status |
|---|---|
| Accounts, roles, jobs, the job flow, disputes, admin dashboard | Implemented, as documented in the submitted report (Supabase Postgres) |
| WhatsApp alerts, bot and one-time PINs | Implemented via OpenClaw (WhatsApp Web) on our own PC, without paid API charges; live delivery not re-tested for this revision |
| Escrow and cash payout | Simulated. No real money moves. Production needs a licensed bank or EMI partner |
| CashUI | Unpushed and untested remote development work; excluded from verified submission functionality |
| Direct JazzCash wallet payout and genuine agent cash-out | Proposed; provider integration and eligibility checks pending |
| Official WhatsApp Business API chatbot | Planned after funding |
| Proximity matching and robust reconnect recovery | Planned improvements; current discovery is documented at city level |

The app, the bot and the notifications all label these steps as simulated, and they tell real users not to go to an agent.

## 7. How it is built

- **App:** Expo (React Native) in TypeScript, for web, Android and iOS. The web app is deployed on Vercel.
- **Backend:** Supabase with Postgres, row-level security, Auth and Edge Functions (Deno). Every change to money or job state goes through a Postgres function that checks the caller.
- **WhatsApp:** a small OpenClaw plugin (`openclaw-bridge/`) on a PC linked to a WhatsApp number. It talks to the `whatsapp-bridge` Edge Function. The hackathon implementation uses no paid Meta API; the production plan is to migrate to the official WhatsApp Business Platform (Cloud API).
- **Speed:** demo accounts are prepared ahead of time, so "Try" opens a ready account in about 1.5 seconds. The home page appears at once, and app files are cached in the browser.

## 8. Security and privacy

The original submission report records a security review on 5 December 2026: [SECURITY_REMEDIATION.md](docs/SECURITY_REMEDIATION.md).

The documented controls are:

- Row-level security on every table, with column-level grants. People see only their own jobs and payouts, and the other party to a job sees only her name.
- The phone number comes only from a verified sign-in, never from what the app sends.
- WhatsApp PINs work once, expire in 10 minutes, lock after 5 wrong tries, and are never kept as a password.
- Full CNIC: stored encrypted (pgcrypto, key in Supabase Vault) in a table the API cannot reach. Profiles keep only the last 4 digits. Only admins can see the whole number, and every look is logged. One CNIC can belong to only one account. Demo accounts never store a CNIC.
- WhatsApp message logs keep only a short label, never the text, PINs or payout references.
- No secrets in the code or in git history (all commits scanned). The bridge key is stored only as a hash.

## 9. Tests

| Suite | Result |
|---|---|
| HTTP negative-authorization tests against the live API (`tests/security/negative-auth.mjs`) | 81 / 81 pass |
| SQL tests for phone binding, PINs, demo isolation and cleanup (`tests/security/negative_auth.sql`) | 27 / 27 pass |
| SQL tests for full-CNIC storage (`tests/security/cnic.sql`) | 14 / 14 pass |
| TypeScript type check (`tsc --noEmit`) | Clean |

The original submission reports 122 passing security checks (81 + 27 + 14) and a clean TypeScript check. These are historical team-reported results, retained from the original report, not fresh test runs. All reported tests used synthetic accounts and fake CNICs; no real user data, real money or real WhatsApp messages were used.

The later implementation progress log records that the repository checkout and Supabase connection were unavailable in that review environment. No new code changes, migrations or tests were performed there. The reported results do not cover unpushed CashUI, real payouts, end-to-end WhatsApp delivery, low-end-device performance or independent accessibility testing.

## 10. Limits, honestly

- Payments are simulated; this version has no real money or redeemable payout references.
- CashUI remained remote, unpushed and untested due to the time constraint.
- WhatsApp runs from one PC during the hackathon. If that PC is off, alerts and PINs wait in the queue.
- Workers are verified by an admin by hand.
- The Punjabi, Sindhi, Pashto and Balochi translations are drafts and need review by native speakers.
- The CNIC encryption key is in the same project as the data. It protects backups and accidental leaks, not a full takeover of the project.

## 11. Planned production payment workflow and security

The proposed model lets a worker receive her wage without requiring a bank account. A buyer funds the agreed wage through a temporary collection arrangement managed by a licensed payment partner. Provider confirmation, rather than a buyer's claim or screenshot, establishes that funding has settled. The worker completes the job, the buyer approves release, and the provider then disburses the wage through one of two routes:

- **JazzCash wallet:** for workers who have an eligible wallet in their own name.
- **Agent cash collection:** for workers without a wallet or bank account, at a participating JazzCash agent, subject to provider-supported identity verification, eligibility, agent availability and fees.

The account holder, provider arrangement and agent coverage have not been finalized. No worker should be directed to an agent using a simulated reference. The proposed CashUI will display the agreed wage, funding confirmation, release approval and final payout status separately, in plain Urdu and supported languages.

| Buyer and worker state | Meaning |
|---|---|
| Awaiting confirmation | Funding reported but not verified; work must not be represented as funded |
| Funded | Authorized provider confirmation received |
| Work completed | Worker reports completion; not a payment confirmation |
| Release approved | Buyer authorizes release; not proof of disbursement |
| Ready to collect | Provider confirms an eligible cash payout is available |
| Paid / Collected | Provider confirms successful wallet settlement or cash redemption |
| Disputed / Failed / Refunded | Explicit exception state with an appropriate resolution path |

Before real payments are enabled, enforce server-side permissions and valid transitions, verify provider callbacks, reconcile amounts and transaction references, prevent replay and duplicate payouts, and make updates atomic and safe to retry. Protect CNIC data and payout references, require provider-approved recipient verification, pause stoppable disbursements on dispute, and offer accessible recovery and support. Never mark a payout as paid solely because a user pressed a button. These are production requirements, not claims of completed implementation.

## 12. Alignment with Softcom '27

Our primary track is Inclusion and Accessibility. Urdu-first interaction, voice and touch alternatives, and a simulated no-bank-account wage workflow address the exclusion of home-based workers. The secondary Jugaad 2.0 design lens focuses on familiar WhatsApp access, basic phones, no-install web access and inexpensive infrastructure. A full independent two-minute task test and a reproducible weak-network demonstration remain pending.

| Judging criterion | Weight | Evidence and next step |
|---|---|---|
| Inclusion and Accessibility / Jugaad constraint fit | 25% | Local-language workflow and simulated payout guidance; validate independent use and connectivity constraints |
| Functionality | 20% | Recorded core job workflow; test CashUI and state transitions before claiming completion |
| Innovation | 15% | Combining local-language job access with wage-funding and cash-collection guidance |
| Impact / Potential | 15% | Direct work access and transparent wage tracking; validate outcomes with real workers |
| Technical Merit | 15% | Expo, Supabase, OpenClaw and reported security checks; audit new payment paths |
| Demo Clarity | 10% | Demonstrate one complete core task, distinguish simulation and provide clear narration/captions |

Weights follow the supplied participant briefs and are provisional. The submitted repository and deployment links are listed above; the final video link still needs to be supplied. The earlier reviewed MP4 was 9 minutes 49.63 seconds long but had no audio track; its separate narration SRT should be synchronized with audible narration for the final submission. For the optional Jugaad Lean Machine award, measure payload size, memory use, dependencies, network consumption and the lowest-spec device tested.

## 13. Prioritized roadmap

1. **P0: Complete CashUI.** Recover the remote changes, review them, push to the repository, and test buyer funding and both worker payout routes in simulation. Record the exact commit and test results.
2. **P0: Protect the payment lifecycle.** Enforce authorization, separate funding/release/settlement states, prevent duplicate or unauthorized transitions, isolate demo accounts and test disputes and lost responses.
3. **P0: Validate accessibility.** Independently test the Urdu/RTL core task within two minutes, with voice disabled as well as enabled; improve labels, focus, touch targets, contrast and confirmation messages. Protect shared-phone sessions and sensitive notifications.
4. **P1: Improve nearby matching.** Match workers and buyers by coarse area, skill and availability, with manual location selection and privacy protections. The buyer remains responsible for pickup and delivery.
5. **P1: Improve weak-network resilience.** Preserve drafts, mark stale information, reconcile uncertain actions after reconnect, and test interrupted requests on basic Android devices.
6. **After funding: Production integrations.** Establish a regulated payment-provider partnership and validate sandbox settlement before handling live funds. Migrate the OpenClaw WhatsApp bridge to an official WhatsApp Business API chatbot, with authenticated webhooks, consent, delivery tracking, secure PIN handling and consistent job/payment states across channels.
7. **Pilot and measure impact.** Test with consenting target workers and verified buyers, measuring task completion, wage receipt, payment delays, repeat usage and disputes. Validate regional translations with native speakers.

## 14. Acknowledgements

**OpenClaw:** We acknowledge the OpenClaw project and its contributors for enabling our low-cost WhatsApp Web bridge during the hackathon. It supports our documented job alerts, conversational job actions and one-time PIN workflows without requiring a paid API integration at the prototype stage. The current bridge depends on a connected PC and is not our intended permanent production messaging infrastructure.

**Future upgrade after funding:** We plan to migrate to an official WhatsApp Business Platform (Cloud API) chatbot to provide a supported, scalable and more reliable messaging channel. This upgrade is part of our roadmap and has not been completed. It will require provider onboarding, appropriate message templates and consent, operational funding, webhook security and end-to-end testing.

## 15. Team

Credimus
