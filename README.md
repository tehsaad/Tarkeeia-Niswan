# Taraqqi-e-Niswan | ترقیِ نسواں

Direct access to work and transparent wage tracking for home-based women in Pakistan.

Softcom '27 Hackathon · Team Credimus · Selected track: Inclusion and Accessibility

[Live project](https://taraqqi-e-niswan.vercel.app) · [Watch the demo on YouTube](https://www.youtube.com/watch?v=StHn2_IFDmU&t=2s) · [GitHub repository](https://github.com/tehsaad/Tarkeeia-Niswan) · [Technical report](REPORT.md)

> **Submission status:** CashUI remained in our remote development workspace due to the hackathon time constraint. It was not pushed, deployed or tested before submission and remains part of our planned payment workflow. The submitted prototype simulates wage funding, release and cash collection. No real money moves and no demonstration reference is redeemable at an agent.

## The problem

Home-based and daily-wage workers can face delayed wages, deductions by middlemen and non-payment. Conventional job and payment platforms can exclude people who do not have a bank account, read slowly, share a basic phone or speak a local language rather than English.

Our target user is Shazia, a 34-year-old home-based tailor in Lahore who speaks Urdu and Punjabi, reads Urdu slowly, shares an Android phone with her family and has no bank account. She needs to understand the agreed wage, accept suitable work and track payment status independently. Small businesses and households are the buyers. Buyers are responsible for all pickup, delivery and logistics.

## Try the project (no sign-up required for the demo)

- [Try as a worker](https://taraqqi-e-niswan.vercel.app/?demo=worker)
- [Try as a business](https://taraqqi-e-niswan.vercel.app/?demo=business)

Use the sample accounts and role-switching bar to demonstrate the core journey:

1. The business posts a job with an agreed wage.
2. The worker accepts the job.
3. The business simulates funding before work begins.
4. The worker marks the work complete; the business approves simulated release.
5. The worker views a demonstration collection reference and Urdu collection guidance.

Disputes are supported in the documented prototype. Demo funds and collection references are not real: do not visit an agent to redeem them.

## Accessibility and inclusion

- Urdu-first, right-to-left interface, with English and draft Punjabi, Sindhi, Pashto and Balochi translations.
- Voice input and spoken collection guidance, alongside touch and text alternatives. PIN and CNIC fields exclude microphone input.
- Mobile number and six-digit PIN authentication; WhatsApp-based one-time PIN recovery is documented.
- Familiar WhatsApp channel for alerts and job actions, with a lightweight no-install web experience.
- Large targets and contrast designed toward WCAG AA. Full conformance, independent two-minute user testing and measured low-end-device/weak-network performance remain unverified.

## Implementation status

| Capability | Submission status |
|---|---|
| Worker and business roles, job posting and acceptance | Implemented; core journey shown in recorded demo |
| Urdu/RTL interface and voice controls | Shown in demo; independent accessibility testing pending |
| Disputes, admin dashboard, database security controls | Documented implementation |
| WhatsApp alerts, job actions and one-time PINs | Documented OpenClaw implementation; delivery not independently re-tested |
| Wage funding, release and cash collection | Simulated; no actual transfer |
| CashUI | Remote work, unpushed and untested due to time constraints |
| Direct JazzCash wallet payout and genuine agent cash-out | Planned, subject to provider approval and integration |
| Nearby matching by area, skills and availability | Planned enhancement to documented city-based discovery |
| Offline recovery and weak-network resilience | Planned improvements; testing pending |
| Official WhatsApp Business API chatbot | Planned after funding |

## Technical architecture

- **Frontend:** Expo / React Native, TypeScript; web deployment on Vercel.
- **Backend:** Supabase Auth, Postgres, row-level security and Deno Edge Functions.
- **Messaging:** OpenClaw WhatsApp Web bridge (`openclaw-bridge/`) running on a connected PC and communicating with the `whatsapp-bridge` Edge Function.
- **Payments:** Simulated job and payment states; no connected live payment provider.

### Planned payment workflow for workers without bank accounts

The proposed production model uses a temporary collection arrangement managed by a licensed payment partner. A buyer funds the agreed wage; authorized provider confirmation establishes funding. After work completion and release approval, the worker receives payment through her eligible JazzCash wallet or collects cash from a participating JazzCash agent, subject to identity verification, eligibility and agent availability. The buyer covers disclosed transfer fees under the proposed model.

CashUI will distinguish awaiting confirmation, funded, work completed, release approved, payout pending, ready to collect, paid/collected and dispute or failure states. A buyer's screenshot or a worker's button press must never establish actual settlement. Before handling real funds, implement and test authenticated provider callbacks, atomic server-side transitions, duplicate/replay prevention, reconciliation, dispute holds, secure recovery and privacy protections. Provider arrangements are not finalized.

## Security and reported tests

The team's submission report documents row-level security, caller-checked database functions, verified phone binding, expiring one-time PINs, encrypted CNIC storage, restricted access, demo isolation and secret handling. See [security remediation](docs/SECURITY_REMEDIATION.md) and [REPORT.md](REPORT.md) for details and limitations.

| Historical team-reported check | Result |
|---|---|
| HTTP negative authorization | 81/81 pass |
| SQL phone binding, PIN and demo isolation | 27/27 pass |
| SQL CNIC storage | 14/14 pass |
| TypeScript type check | Clean |

These 122 passing security checks are historical reported results, not new test runs. They do not establish CashUI correctness, production payment security, real WhatsApp delivery or full accessibility conformance.

## Roadmap

1. Complete, push and test CashUI; audit funding, release and payout authorization, including retries and disputes.
2. Validate the Urdu core task with target users and improve shared-phone privacy, screen-reader support and touch alternatives.
3. Improve nearby worker/buyer matching while keeping precise home addresses private and logistics with buyers.
4. Preserve drafts and reconcile interrupted operations on reconnect; measure network and device requirements.
5. After funding, establish a regulated payment-provider integration and migrate messaging to an official WhatsApp Business Platform (Cloud API) chatbot.
6. Pilot with consenting workers and buyers; measure wage receipt, delays, completion and repeat usage.

## Acknowledgements

We acknowledge OpenClaw and its contributors for enabling the low-cost WhatsApp Web bridge used during the hackathon. The current setup depends on a connected PC and is not intended as permanent production messaging infrastructure. After securing funding, we plan to upgrade to an official WhatsApp Business API chatbot with consent, supported message templates, authenticated webhooks and delivery tracking.

## Submission links

- **Team:** Credimus
- **Track:** Inclusion and Accessibility (Jugaad 2.0 is a secondary design lens, not a second selected track.)
- **Repository:** https://github.com/tehsaad/Tarkeeia-Niswan
- **Deployment:** https://taraqqi-e-niswan.vercel.app
- **YouTube demo:** https://www.youtube.com/watch?v=StHn2_IFDmU&t=2s
- **Google Drive demo:** pending; the organizers require an anyone-with-the-link viewer link in the submission document.

Built by Team Credimus for Softcom '27.
