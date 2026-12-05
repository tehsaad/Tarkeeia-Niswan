# Implementation progress log: Softcom '27 finalization

Branch: `submission`. Started 5 December 2026. Newest entries at the bottom of each section.

## Environment

| Item | Value |
| --- | --- |
| Container | Linux 6.18 (cloud session), Node v22.23.5, Playwright 1.63.0 with Chromium |
| Local database | Docker `supabase/postgres:15.8.1.060` on port 54329 (has `auth`, `vault`, `pg_net`, `pg_cron`, `pgsodium`) |
| Staging | None. Supabase branching needs a paid plan, and the owner will not pay. Production project `ndufsisstcfvorshepao` is the only hosted database |
| Production web | https://taraqqi-e-niswan.vercel.app (Vercel project `taraqqi-e-niswan`) |

## Before editing

- `git status`: clean on `submission` at `8a1241d`.
- No `AGENTS.md` and no CodeGraph index in the repository. Read: `README.md`, `REPORT.md`,
  `docs/SECURITY_REMEDIATION.md`, `docs/WHATSAPP_SETUP.md`, `docs/Taraqqi_e_Niswan_Submission.docx`.
- Briefs: the official PDFs uploaded earlier in this session (`Softcom27_Inclusion_and_Accessibility.pdf`,
  `Softcom27_Jugaad_2_0.pdf`) were read in full. A web search found no public copy.

## Baseline checks (before any change)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `SUPABASE_URL=… SUPABASE_ANON_KEY=… node tests/security/negative-auth.mjs` (live API, synthetic demo pairs) | 81/81 passed |
| Apply `supabase/migrations/0001…0015` in order to a fresh local DB (`psql -v ON_ERROR_STOP=1 -f`) | all 15 applied, no errors |
| Function drift check: md5 of every `public`/`private` function body, local vs production | 48 functions; only `pin_request` differs, by a code comment. No drift |
| Live grants on `public` tables | `authenticated` has SELECT only (plus column grants on `profiles`); RLS on for all 7 tables |

## Flow trace (what actually runs)

Buyer (web, `BusinessApp` → `JobCard`) and worker (web, `WorkerApp` → `JobCard`, `Collect`), plus the WhatsApp bot
(`_shared/bot.ts` via `whatsapp-bridge` for OpenClaw; `whatsapp-webhook` for Meta, unused).

1. `post_job` (buyer) → job `open`. Trigger `_on_job_change` queues WhatsApp alerts to opted-in real workers in the city.
2. `accept_job` (worker app) or `wa_accept_job` (bot, `accept <code>`) → `assigned`.
3. `fund_escrow` (buyer) → `funded` at once, and inserts `escrow_transactions` with status `held`.
4. `mark_completed` (worker app) or `wa_mark_done` (bot) → `completed`.
5. `release_payment` (buyer) → `released`, escrow `released`, and inserts a payout with status `ready`.
6. `simulate_cash_collected` (demo worker only) → payout `collected`.
7. `raise_dispute` (either party, only while `funded`/`completed`) → `disputed`. `admin_resolve_dispute` then releases or refunds.

`CustomerApp.tsx` (individual customers) uses the same `JobCard`.

## Defects found during the trace (before fixes)

| # | Severity | Defect |
| --- | --- | --- |
| D1 | High | The buyer marks a job **funded** by themselves (`fund_escrow`). No backend confirmation exists, so the worker is told the money is held when nothing confirms it. |
| D2 | High | `release_payment` creates a payout that is immediately `ready`. Release approval, disbursement and confirmation are one step, and there is no wallet route. A payout could be presented as payable without any confirmation. |
| D3 | High | A dispute cannot stop a payout once release is approved: `raise_dispute` only accepts `funded`/`completed`. |
| D4 | Medium | The buyer cannot see payout progress (RLS on `payouts` lets only the worker read it). |
| D5 | Medium | A lost response on `post_job` followed by a retry creates a duplicate job. `accept_job` and `mark_completed` raise errors on a retry after success, so the app reports a failure that did not happen. |
| D6 | Medium | Buyers cannot find workers, and workers see all open jobs with only a city filter in the app. There is no area and no skill ranking. |
| D7 | Low | The migrations never revoke write grants on `jobs`, `payouts`, `escrow_transactions`, `disputes`, `notifications` or `whatsapp_messages`. Production has none (checked), but a fresh project with default privileges gets INSERT/UPDATE (still blocked by RLS, which has no write policies). |
| D8 | Medium | Weak connectivity: there are no drafts, nothing marks data as stale, and a failed request shows a raw error message even when the write succeeded. |

## Work log

### 5 December 2026

| Step | Result |
| --- | --- |
| Migration `0016_payment_flow.sql` on local DB (0001–0016) | applied, no errors |
| `tests/security/payments.sql` (local, rolled back) | 69/69 passed |
| `tests/security/negative_auth.sql` (local, rolled back) | 27/27 passed |
| `tests/security/cnic.sql` (local, rolled back) | 14/14 passed |
| `tests/migration/legacy_upgrade.sh` (throwaway DB, 0016 applied twice) | 10/10 passed |
| `tests/migration/concurrency.sh` (12 parallel sessions per case) | 9/9 passed |
| `npx tsc --noEmit` / `npx expo export -p web` | clean / built |
| 0016 applied to production (`payment_flow`); before it: 2 real profiles, 0 real jobs, all payment rows demo | success |
| Client commit `095f71b` promoted to production (`dpl_Csv9Czi6kmPmd93ihqYLTbyirhnN`) right after the migration | deployed |
| `tests/security/negative-auth.mjs` against production (synthetic demo pairs) | 86/86 passed (3 old tests rewritten for the confirmed-funding model, 5 added) |

Defects D1–D8 are addressed in code. D1–D5 and D7 are covered by the tests above; D6 (matching) by payments.sql N1–N13.

### Not done yet (session ended at the owner's request)

- WhatsApp `paisa` command change is in `supabase/functions/_shared/bot.ts` but the `whatsapp-bridge` and `whatsapp-webhook` functions were **not redeployed**; production still sends the old wording.
- The SQL suites were not rerun on production itself (only locally); the HTTP suite was run on production.
- Playwright weak-network tests (offline, throttled, lost response), the manual Urdu RTL/screen-reader pass and contrast checks: not run.
- README, REPORT.md, demo walkthrough and SECURITY_REMEDIATION.md not yet updated for the new payment states.
- Demo video link in REPORT.md is still a placeholder.
