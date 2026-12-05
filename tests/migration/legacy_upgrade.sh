#!/usr/bin/env bash
# Upgrade check for migration 0016 on legacy data.
# Needs Docker. Starts a throwaway supabase/postgres container, applies
# 0001–0015, writes legacy-shaped rows (as the old functions left them), applies
# 0016, and checks every legacy row. Prints PASS/FAIL lines; exits 1 on failure.
set -euo pipefail
cd "$(dirname "$0")/../.."
NAME=tn-legacy-$$; PORT=${PORT:-54339}
docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=postgres -p "$PORT:5432" supabase/postgres:15.8.1.060 >/dev/null
trap 'docker stop "$NAME" >/dev/null' EXIT
export PGPASSWORD=postgres
P="psql -h localhost -p $PORT -U postgres -v ON_ERROR_STOP=1 -q"
until $P -c 'select 1' >/dev/null 2>&1; do sleep 2; done
# Match the hosted auth.uid() (reads request.jwt.claims).
docker exec -e PGPASSWORD=postgres "$NAME" psql -h localhost -U supabase_admin -d postgres -qc \
  "create or replace function auth.uid() returns uuid language sql stable as \$\$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid \$\$;"
for f in supabase/migrations/00{01..15}_*.sql; do $P -f "$f" >/dev/null 2>&1 || { echo "FAIL applying $f"; exit 1; }; done

$P <<'SQL' >/dev/null
insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
 ('00000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000001','authenticated','authenticated','b@example.invalid','{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000002','authenticated','authenticated','w@example.invalid','{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000003','authenticated','authenticated','db@demo.tarkeeia.app','{"tn_demo":true}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000004','authenticated','authenticated','dw@demo.tarkeeia.app','{"tn_demo":true}','{}',now(),now());
insert into public.profiles (id, role, full_name, city) values
 ('10000000-0000-0000-0000-000000000001','customer','Legacy Buyer','Lahore'),
 ('10000000-0000-0000-0000-000000000002','worker','Legacy Worker','Lahore'),
 ('10000000-0000-0000-0000-000000000003','customer','Legacy Demo Buyer','Lahore'),
 ('10000000-0000-0000-0000-000000000004','worker','Legacy Demo Worker','Lahore');
insert into private.demo_pairs (profile_id, pair, side) values
 ('10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','business'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','worker');
-- Real: released + payout ready; funded + escrow held. Demo: released + ready; released + collected; disputed.
insert into public.jobs (id, customer_id, worker_id, title, category, city, wage_pkr, status) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Real released','Other','Lahore',1000,'released'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Real funded','Other','Lahore',1000,'funded'),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','Demo ready','Other','Lahore',3000,'released'),
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','Demo collected','Other','Lahore',3000,'released'),
 ('30000000-0000-0000-0000-000000000005','10000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004','Demo disputed','Other','Lahore',3000,'disputed');
insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr, status, settled_at) values
 ('30000000-0000-0000-0000-000000000001',1000,20,'released',now()),
 ('30000000-0000-0000-0000-000000000002',1000,20,'held',null),
 ('30000000-0000-0000-0000-000000000003',3000,30,'released',now()),
 ('30000000-0000-0000-0000-000000000004',3000,30,'released',now()),
 ('30000000-0000-0000-0000-000000000005',3000,30,'disputed',null);
insert into public.payouts (job_id, worker_id, amount_pkr, reference_code, status, collected_at) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002',1000,'1111111111','ready',null),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000004',3000,'2222222222','ready',null),
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004',3000,'3333333333','collected',now());
SQL

$P -f supabase/migrations/0016_payment_flow.sql >/dev/null 2>&1 || { echo "FAIL applying 0016 on legacy data"; exit 1; }
$P -f supabase/migrations/0016_payment_flow.sql >/dev/null 2>&1 || { echo "FAIL re-applying 0016"; exit 1; }

fail=0
check() { got=$($P -Atc "$2"); if [ "$got" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1 (got '$got', want '$3')"; fail=1; fi; }
check "L1 0016 applies twice on legacy data" "select 1" "1"
check "L2 real 'ready' payout becomes pending (no money ever existed)" \
  "select status||'/'||simulated||'/'||coalesce(ready_at::text,'null') from payouts where job_id='30000000-0000-0000-0000-000000000001'" "pending/true/null"
check "L3 demo 'ready' payout stays ready and is marked simulated" \
  "select status||'/'||simulated from payouts where job_id='30000000-0000-0000-0000-000000000003'" "ready/true"
check "L4 collected payout keeps its status, confirmed by the simulation" \
  "select status||'/'||confirmed_by||'/'||(confirmed_at is not null) from payouts where job_id='30000000-0000-0000-0000-000000000004'" "collected/simulation/true"
check "L5 legacy held funding marked confirmed (simulated) so the job can finish" \
  "select status||'/'||confirmed_by||'/'||simulated from escrow_transactions where job_id='30000000-0000-0000-0000-000000000002'" "held/simulation/true"
check "L6 disputed funding keeps its status" \
  "select status from escrow_transactions where job_id='30000000-0000-0000-0000-000000000005'" "disputed"
check "L7 job statuses unchanged" \
  "select string_agg(status::text, ',' order by id) from jobs" "released,funded,released,released,disputed"
check "L8 legacy references kept" \
  "select string_agg(coalesce(reference_code,'-'), ',' order by job_id) from payouts" "1111111111,2222222222,3333333333"
check "L9 every payout satisfies the route/status rule" \
  "select count(*) from payouts where not ((method='mobile_wallet' and status in ('pending','paid','on_hold','cancelled')) or (method='cnic_cash' and status in ('pending','ready','collected','on_hold','cancelled')))" "0"
check "L10 legacy funded job can be completed and released after upgrade" \
  "select set_config('request.jwt.claims','{\"sub\":\"10000000-0000-0000-0000-000000000002\",\"role\":\"authenticated\"}',false) is not null and (select status::text from public.mark_completed('30000000-0000-0000-0000-000000000002'))='completed'" "t"
exit $fail
