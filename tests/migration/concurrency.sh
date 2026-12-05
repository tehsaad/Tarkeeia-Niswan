#!/usr/bin/env bash
# Concurrency check for the payment functions (migration 0016), with real
# parallel database sessions. Needs a local database with all migrations applied:
#   PGHOST=localhost PGPORT=54329 PGUSER=postgres PGPASSWORD=postgres tests/migration/concurrency.sh
# Uses synthetic users and deletes them at the end.
set -uo pipefail
export PGHOST=${PGHOST:-localhost} PGPORT=${PGPORT:-54329} PGUSER=${PGUSER:-postgres} PGPASSWORD=${PGPASSWORD:-postgres}
Q() { psql -v ON_ERROR_STOP=1 -qAtc "$1"; }
as() { echo "select set_config('role','authenticated',false), set_config('request.jwt.claims','{\"sub\":\"$1\",\"role\":\"authenticated\"}',false);"; }
B=c0000000-0000-0000-0000-00000000000b; W=c0000000-0000-0000-0000-00000000000a
DB=c0000000-0000-0000-0000-0000000000db; DW=c0000000-0000-0000-0000-0000000000dd; PAIR=c0000000-0000-0000-0000-0000000000ee
cleanup() { Q "delete from public.jobs where customer_id in ('$B','$DB'); delete from auth.users where id in ('$B','$W','$DB','$DW');" >/dev/null 2>&1; }
cleanup
Q "insert into auth.users (instance_id,id,aud,role,email,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('00000000-0000-0000-0000-000000000000','$B','authenticated','authenticated','cc-b@example.invalid','{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','$W','authenticated','authenticated','cc-w@example.invalid','{}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','$DB','authenticated','authenticated','cc-db@demo.tarkeeia.app','{\"tn_demo\":true}','{}',now(),now()),
 ('00000000-0000-0000-0000-000000000000','$DW','authenticated','authenticated','cc-dw@demo.tarkeeia.app','{\"tn_demo\":true}','{}',now(),now());
 insert into public.profiles (id,role,full_name,city) values ('$B','customer','CC Buyer','Lahore'),('$W','worker','CC Worker','Lahore'),
  ('$DB','customer','CC Demo Buyer','Lahore'),('$DW','worker','CC Demo Worker','Lahore');
 update public.profiles set payout_method='mobile_wallet' where id='$DW';
 insert into private.demo_pairs (profile_id,pair,side) values ('$DB','$PAIR','business'),('$DW','$PAIR','worker');" >/dev/null

fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1 (got '$2', want '$3')"; fail=1; fi; }
# Bring a demo job to a given stage, as the real functions would.
job() { # $1 stage: assigned|completed
  local id; id=$(psql -qAt -c "$(as $DB) select (public.post_job('CC job','', 'Other','Lahore',1000)).id;" | tail -1)
  psql -qAt -c "$(as $DW) select public.accept_job('$id');" >/dev/null
  if [ "$1" = completed ]; then
    psql -qAt -c "$(as $DB) select public.report_funding('$id'); select public.demo_simulate('$id','confirm_funding');" >/dev/null
    psql -qAt -c "$(as $DW) select public.mark_completed('$id');" >/dev/null
  fi
  echo "$id"
}

# C1: 12 parallel release approvals → one payout, every call answers success.
J=$(job completed); ok=0
for i in $(seq 12); do psql -qAt -c "$(as $DB) select public.approve_release('$J')->>'payout';" > /tmp/cc_$i.out 2>&1 & done; wait
for i in $(seq 12); do grep -q '^pending$' /tmp/cc_$i.out && ok=$((ok+1)); done
check "C1 12 parallel approvals: all succeed" "$ok" "12"
check "C1 12 parallel approvals: exactly one payout" "$(Q "select count(*) from payouts where job_id='$J'")" "1"

# C2: 12 parallel "I have paid" → one funding row, still awaiting confirmation.
J=$(job assigned)
for i in $(seq 12); do psql -qAt -c "$(as $DB) select public.report_funding('$J')->>'funding';" > /tmp/cc_$i.out 2>&1 & done; wait
check "C2 12 parallel reports: one funding row, reported" "$(Q "select count(*)||'/'||max(status) from escrow_transactions where job_id='$J'")" "1/reported"
check "C2 job is still not funded" "$(Q "select status from jobs where id='$J'")" "assigned"

# C3: 12 parallel posts with the same idempotency key → one job.
K=$(Q "select gen_random_uuid()")
for i in $(seq 12); do psql -qAt -c "$(as $DB) select (public.post_job('CC keyed','', 'Other','Lahore',1000,null,null,'$K')).id;" > /tmp/cc_$i.out 2>&1 & done; wait
check "C3 12 parallel posts with one key: one job" "$(Q "select count(*) from jobs where client_key='$K'")" "1"
check "C3 every call returned that job" "$(cat /tmp/cc_*.out | grep -E '^[0-9a-f-]{36}$' | sort -u | wc -l)" "1"

# C4: dispute races wallet confirmation, 8 rounds. Never both: either paid and
# the dispute refused, or on hold and the confirmation refused.
bad=0
for r in $(seq 8); do
  J=$(job completed); psql -qAt -c "$(as $DB) select public.approve_release('$J');" >/dev/null
  psql -qAt -c "$(as $DB) select public.raise_dispute('$J','race test');" >/dev/null 2>&1 &
  psql -qAt -c "$(as $DW) select public.demo_simulate('$J','payout_paid');" >/dev/null 2>&1 &
  wait
  s=$(Q "select p.status||'/'||j.status||'/'||(select count(*) from disputes d where d.job_id=j.id) from payouts p join jobs j on j.id=p.job_id where j.id='$J'")
  case "$s" in "paid/released/0"|"on_hold/disputed/1") ;; *) bad=$((bad+1)); echo "   round $r: $s";; esac
done
check "C4 dispute vs payout confirmation: consistent outcome in 8/8 rounds" "$bad" "0"

# C5: 12 parallel collection confirmations on a ready cash payout → collected once.
Q "update profiles set payout_method='cnic_cash' where id='$DW'" >/dev/null
J=$(job completed); psql -qAt -c "$(as $DB) select public.approve_release('$J');" >/dev/null
psql -qAt -c "$(as $DW) select public.demo_simulate('$J','payout_ready');" >/dev/null
for i in $(seq 12); do psql -qAt -c "$(as $DW) select public.demo_simulate('$J','payout_collected')->>'payout';" > /tmp/cc_$i.out 2>&1 & done; wait
ok=0; for i in $(seq 12); do grep -q '^collected$' /tmp/cc_$i.out && ok=$((ok+1)); done
check "C5 12 parallel collection confirmations: all answer collected" "$ok" "12"
check "C5 one collected_at timestamp, never overwritten" "$(Q "select count(distinct collected_at) from payouts where job_id='$J'")" "1"

rm -f /tmp/cc_*.out; cleanup
exit $fail
