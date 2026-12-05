# Security remediation report — Taraqqi-e-Niswan

Date: 5 December 2026. Scope: Supabase database (migrations, RLS, grants, functions), Edge Functions, the
WhatsApp bot and bridge, and the Expo web client. No new features were added. All tests used synthetic
accounts; no real user data and no real money were used, and no WhatsApp message was sent.

## Summary

| Area | Status |
|---|---|
| WhatsApp PIN used as a permanent password | Fixed, tested |
| Phone ownership and binding | Fixed, tested |
| RLS, grants, SECURITY DEFINER audit | Fixed, tested |
| Service-role RPCs | Restricted, tested |
| Profile field exposure | Fixed (column grants + `my_profile()`), tested |
| Raw messages, PINs, payout references in logs | Fixed; existing rows scrubbed |
| WhatsApp default and shared devices | Default off; partial (see risks) |
| CNIC on demo users | Removed; real workers' full CNIC stored encrypted (0014) |
| Simulated escrow/payout labelling | Labelled in UI, bot and notifications |
| Atomic transitions, idempotency, disputes | Fixed, tested |
| Demo isolation, expiry and cleanup | Fixed, tested; hourly job scheduled |
| Secret scanning (all history) | Clean |
| Dependency scanning | 3 moderate, build-time only (see risks) |
| Negative authorization tests | 81/81 (HTTP), 27/27 + 14/14 (SQL) and the `_demo_pair` refusal check pass |

## Confirmed vulnerabilities and fixes

1. **The WhatsApp PIN became the account's permanent password.** Signing in set the password to the PIN,
   so the PIN worked again for anyone who later saw it.
   *Fix:* `whatsapp-pin` verifies the PIN once and returns a session directly; the password is rotated to a
   random 32-byte secret the user never sees. `pin_verify` marks the PIN used and blanks its stored body.
   PINs expire after 10 minutes and lock after 5 wrong tries (atomic update). A trigger on `auth.users`
   refuses password changes on phone accounts unless the server stamped `tn_rotate_at` in the last 120 s.
   Legacy phone-account passwords were rotated to random values.
2. **User-entered phone numbers were trusted.** A client could put any number in `profiles.phone`. That
   number then received WhatsApp notifications and welcome messages, and was linked to the bot.
   *Fix:* the phone is taken only from the server-verified identity (`app_metadata.tn_phone_verified`, which
   must equal the sign-in address). `profiles.phone` and `phone_verified` are not client-writable (column
   grants). The `tn_profile_guard` trigger derives them, and `pin_bind_phone` (service role only) binds a
   number after a PIN check. Unverified numbers were cleared. A unique index covers verified phones.
3. **Table-wide insert/update grants on `profiles`.** Clients could set `verified`, `phone` or
   `phone_verified`. *Fix:* column-level insert, update and select grants.
4. **Counterparties could read sensitive fields.** Through RLS, the other party to a job could read
   `phone`, `cnic_last4` and `whatsapp_opt_in`. *Fix:* the select grant covers non-sensitive columns only.
   Own sensitive fields come from `my_profile()`. The client uses minimal projections (`id, full_name`).
5. **Default EXECUTE on functions for `anon` and `authenticated`.** *Fix:* revoked all function privileges
   from API roles, then granted back the seven client RPCs explicitly. Default privileges were changed so
   new functions are not exposed. Service functions (`bridge_claim`, `pin_*`, `wa_*`, `demo_*`, `_notify`)
   are granted to `service_role` only.
6. **Raw WhatsApp bodies were logged,** including PINs and payout references. *Fix:* `whatsapp_messages`
   stores a short label only (`cmd:jobs`, `reply`, `notify:payout`). Existing bodies were redacted, as were
   PIN notification bodies and payout references in old notifications.
7. **Payout references used `random()`.** *Fix:* `_payout_ref()` uses `gen_random_bytes`.
8. **Real users were told to collect cash that does not exist.** *Fix:* the payout and funded notifications,
   the bot (`paisa`) and the UI (Collect, Money tab, JobCard, landing page) say "simulated, not real money"
   and tell real users not to go to an agent. `simulate_cash_collected` works only for demo accounts.
9. **Demo data was mixed with real users.** The bot listed demo jobs to real workers, and `wa_accept_job`
   could take a demo job. *Fix:* `wa_open_jobs` and `wa_accept_job` exclude demo jobs, and a job code must
   match exactly one job. `_notify` skips demo accounts and demo jobs. Demo accounts carry
   `app_metadata.tn_demo`, have no phone or CNIC, and cannot sign up or change email into the reserved domains.
10. **Demo accounts never expired.** *Fix:* `demo_cleanup(24)` runs on each demo start and hourly (pg_cron
    job `tn-housekeeping`), with `security_housekeeping()` (blanks unsent PINs older than 10 minutes).
11. **Non-idempotent money steps and weak disputes.** *Fix:* `fund_escrow` and `release_payment` are
    idempotent and state-checked in one statement. Payouts are unique per job (`on conflict do nothing`). A
    dispute needs a 3–1000 character reason, and only one open dispute is allowed per job (partial unique
    index). `post_job` validates category, lengths, city and date.
12. **`_demo_pair(uuid)` was callable by any signed-in user,** revealing whether any account is a demo
    account. *Fix (migration 0013):* the jobs read policy uses `_same_demo_scope()`, which only compares
    against the caller. `_demo_pair` is now service-role and definer-only; the HTTP suite was rerun
    (75/75) and a direct call as `authenticated` is refused.
13. **WhatsApp was on by default.** *Fix:* off by default in the UI. The database forces it off for demo
    and unverified profiles. The switch is shown only to verified phone accounts.

## Full CNIC storage (added after the remediation, migration 0014)

Workers now give their full 13-digit CNIC, which cash collection against her own CNIC needs. How it is protected:
- It is stored only in `private.identities`, a table the API cannot reach. It is encrypted with pgcrypto,
  using a key generated inside the database and kept in Supabase Vault. A keyed hash makes sure one
  CNIC can belong to only one account.
- `profiles` keeps only the last 4 digits, copied by the server. Values sent by the app are ignored.
- The worker sets it with `set_my_cnic()` and sees it masked (`my_cnic_masked()`). Once she is verified,
  she cannot change it herself. There are 10 tries per hour; refusals count too, so nobody can quickly test
  which CNICs are registered.
- Only admins can see the full number (`admin_worker_cnic()`, "Show CNIC", which hides again after 30 s),
  and every look is logged in `private.cnic_access_log`.
- Demo accounts never store a CNIC. The CNIC field has no voice input, so the number is never sent to a
  speech service.
- Tests: `tests/security/cnic.sql` **14/14 pass** (format, server-copied last 4, masking, admin-only
  reading, access log, encryption at rest, uniqueness, lock after verification, try limit, demo and anon
  refusals). The HTTP suite gained 6 CNIC checks: **81/81 pass**. The profile form was tested end to end
  in a browser with a throwaway account and a fake CNIC, and the account was deleted afterwards.
- Remaining risk: the key is in the same project as the data, so anyone with database-owner access can
  decrypt. Encryption protects backups, logs and accidental exposure, not a full project compromise.
  Workers who signed up earlier have only the last 4 digits and are asked to add the full CNIC in their
  profile.

## Affected files

- `supabase/migrations/0011_security_hardening.sql`, `0012_cleanup_schedule_and_rename.sql`, `0013_demo_scope_helper.sql`, `0014_full_cnic.sql` (new, applied)
- `supabase/functions/whatsapp-pin`, `demo`, `whatsapp-bridge`, `whatsapp-notify`, `whatsapp-webhook`,
  `_shared/bot.ts`, `_shared/whatsapp.ts` (all deployed)
- `src/lib/api.ts`, `src/lib/types.ts`, `src/screens/AuthScreen.tsx`, `ProfileSetup.tsx`, `ProfileTab.tsx`,
  `Collect.tsx`, `WorkerApp.tsx`, `BusinessApp.tsx`, `AdminApp.tsx`, `Landing.tsx`, `src/components/*`, `App.tsx`
- `tests/security/negative-auth.mjs`, `tests/security/negative_auth.sql` (new)

## Test results

- **HTTP suite** (`tests/security/negative-auth.mjs`, live API, fresh synthetic demo pairs): **75/75 passed**.
  It covers cross-account reads and writes on every table, column-level refusals, every service-only RPC
  as anon and authenticated, state-machine misuse, idempotent retries, dispute rules, demo email changes,
  reserved-domain signups, wrong PINs, the bridge key and demo switch tokens.
- **SQL suite** (`tests/security/negative_auth.sql`, synthetic users impersonated via `request.jwt.claims`,
  rolled back): **27/27 passed**. It covers phone binding, mismatched stamps, PIN single-use, lockout and
  expiry, password and email guards, demo isolation in the app and the bot, the notification gating, the
  bridge, and demo cleanup. A follow-up query confirmed no synthetic rows remained.
- **Secret scan:** every commit on all three remote branches (18 commits). It looked for JWTs, Supabase secret
  and publishable keys, AWS, GitHub, Meta (`EAA…`), Vercel and `sk-` keys, private keys, and bare 32–64
  character hex strings, plus an exact match for the bridge key. **No findings.** The working tree was
  also clean.
- **Dependency scan:** `npm audit` reports **3 moderate** issues, all in `minimatch` via
  `@expo/fingerprint` → `expo`, a build-time tool that is not in the web bundle. The only automatic fix
  downgrades Expo (breaking), so it was not applied. `openclaw-bridge` has no dependencies.
- **Type check:** `tsc --noEmit` clean. A local web build was checked in Playwright: desktop dashboard,
  simulated labels, masked payout reference, PIN-first sign-in, and language switching in all six languages.

## Unresolved risks

1. **Translations** for Punjabi, Sindhi, Pashto and Balochi cover about 80 core strings and are drafts.
   They need native-speaker review. Untranslated text falls back to Urdu, and the app says so.
2. **PIN send abuse** is limited by rate limits (5 per hour per number, 120 per hour overall), not by a
   CAPTCHA. Someone can still trigger PIN messages to a number they do not own, within those limits.
3. **The PIN text sits in `notifications`** until the bridge sends it or it expires (10 minutes, then it is
   blanked). Bodies of other notifications (job updates) are still stored in `notifications`.
4. **`whatsapp-webhook` bundles its own copy of the bot.** It is functionally equivalent to
   `_shared/bot.ts` but must be redeployed when the bot changes.
5. **Shared devices:** there is a sign-out hint, but no idle auto-logout.
6. **Legacy phone accounts** must sign in again with a fresh PIN; their old passwords no longer work.
7. **The new length checks are `NOT VALID`.** They apply to new rows only; existing rows were not re-validated.
8. **Payments are simulated.** Real escrow and payouts would need a licensed partner and a fresh review.
9. **The build-time `minimatch` advisory** stays open until Expo ships an update.
10. **A real WhatsApp round trip was not re-tested,** because that would message a real number. The bridge
    key check was verified live, and the PIN error paths were tested.
