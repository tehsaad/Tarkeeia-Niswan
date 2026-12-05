-- Payment-flow tests (migration 0016) with synthetic users. Run as the database
-- owner; everything is rolled back. One row per test: name, pass, detail.
-- Covers: funding needs backend confirmation, actor permissions, invalid
-- transitions, both payout routes, premature "Paid", duplicate payouts,
-- retries after a lost response, disputes before and after release approval,
-- demo isolation of the simulator, nearby matching and private fields.
create or replace function pg_temp.tn_as(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create or replace function pg_temp.tn_owner() returns void language sql as $$ select set_config('role', 'none', true) $$;
create or replace function pg_temp.tn_err(q text) returns text language plpgsql as $$
begin execute q; return null; exception when others then return sqlerrm; end $$;

create or replace function pg_temp.tn_payment_tests() returns table (name text, pass boolean, detail text)
language plpgsql as $fn$
declare
  res text[] := '{}';
  b uuid := gen_random_uuid(); w uuid := gen_random_uuid(); w2 uuid := gen_random_uuid(); b2 uuid := gen_random_uuid();
  ad uuid := gen_random_uuid(); db uuid := gen_random_uuid(); dw uuid := gen_random_uuid(); pr uuid := gen_random_uuid();
  j1 uuid; j2 uuid; j3 uuid; j4 uuid; jd uuid; jd2 uuid; k uuid := gen_random_uuid();
  r jsonb; e text; t text; n int; p uuid; ok boolean;
begin
  begin
    insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    select '00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', m,
           case when m like '%@demo.tarkeeia.app' then '{"tn_demo":true}' else '{}' end::jsonb, '{}', now(), now()
      from (values (b,'tn-pay-b@example.invalid'), (w,'tn-pay-w@example.invalid'), (w2,'tn-pay-w2@example.invalid'),
                   (b2,'tn-pay-b2@example.invalid'), (ad,'tn-pay-ad@example.invalid'),
                   (db,'tn-pay-db@demo.tarkeeia.app'), (dw,'tn-pay-dw@demo.tarkeeia.app')) v(u, m);
    insert into public.profiles (id, role, full_name, city, area, skills) values
      (b,  'customer', 'Synthetic Buyer', 'Lahore', 'Gulberg', '{}'),
      (b2, 'customer', 'Synthetic Buyer Two', 'Lahore', 'Gulberg', '{}'),
      (w,  'worker',   'Synthetic Worker', 'Lahore', 'Gulberg', '{Tailoring}'),
      (w2, 'worker',   'Other Worker', 'Lahore', 'Model Town', '{Cooking}'),
      (ad, 'admin',    'Synthetic Admin', 'Lahore', null, '{}'),
      (db, 'customer', 'Demo Buyer', 'Lahore', 'Gulberg', '{}'),
      (dw, 'worker',   'Demo Worker', 'Lahore', 'Gulberg', '{Tailoring}');
    insert into private.demo_pairs (profile_id, pair, side) values (db, pr, 'business'), (dw, pr, 'worker');

    -- ---------------------------------------------------------- funding needs backend confirmation
    perform pg_temp.tn_as(b);
    j1 := (public.post_job('Stitch 10 suits', 'synthetic', 'Tailoring', 'Lahore', 2000, null, 'Gulberg', k)).id;
    t := (public.post_job('Stitch 10 suits', 'synthetic', 'Tailoring', 'Lahore', 2000, null, 'Gulberg', k)).id::text;
    res := res || array['P1 post_job retry with same key returns the same job', (t = j1::text)::text, t];
    e := pg_temp.tn_err(format($q$select public.post_job('x job', '', 'Tailoring', 'Lahore', 500, null, 'House 12 Street 4', null)$q$));
    res := res || array['P2 area with a house number is refused', (e like 'Area:%')::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select public.report_funding(%L)', j1));
    res := res || array['P3 cannot report payment before a worker accepts', (e is not null)::text, coalesce(e,'accepted')];

    perform pg_temp.tn_as(w);
    perform public.accept_job(j1);
    t := (public.accept_job(j1)).status::text;
    res := res || array['P4 accept retry after success returns the job', (t = 'assigned')::text, t];
    e := pg_temp.tn_err(format('select public.report_funding(%L)', j1));
    res := res || array['P5 worker cannot report payment', (e is not null)::text, coalesce(e,'accepted')];

    perform pg_temp.tn_as(b);
    r := public.report_funding(j1);
    res := res || array['P6 buyer report sets Awaiting confirmation, not funded',
      (r->>'funding' = 'reported' and r->>'job_status' = 'assigned' and (r->>'simulated')::boolean)::text, r::text];
    r := public.report_funding(j1);
    res := res || array['P7 duplicate report is idempotent', (r->>'funding' = 'reported')::text, r::text];
    e := pg_temp.tn_err(format('select public.confirm_funding(%L, %L)', j1, 'admin'));
    res := res || array['P8 buyer cannot call confirm_funding', (e like '%permission denied%')::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select private._confirm_funding(%L, %L, null)', j1, 'admin'));
    res := res || array['P9 buyer cannot reach private confirmation', (e like '%permission denied%')::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select public.admin_confirm_funding(%L)', j1));
    res := res || array['P10 buyer cannot use admin confirmation', (e like 'Admins only%')::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', j1, 'confirm_funding'));
    res := res || array['P11 simulator refused for a real account', (e like '%demo accounts only%')::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(w);
    e := pg_temp.tn_err(format('select public.mark_completed(%L)', j1));
    res := res || array['P12 work cannot be marked done before funding is confirmed', (e is not null)::text, coalesce(e,'accepted')];

    perform pg_temp.tn_as(ad);
    r := public.admin_confirm_funding(j1);
    res := res || array['P13 admin confirmation marks it funded (simulated)',
      (r->>'funding' = 'held' and r->>'job_status' = 'funded' and r->>'confirmed_by' = 'admin' and (r->>'simulated')::boolean)::text, r::text];
    r := public.admin_confirm_funding(j1);
    res := res || array['P14 duplicate confirmation changes nothing', (r->>'funding' = 'held')::text, r::text];
    perform pg_temp.tn_owner();
    e := pg_temp.tn_err(format('select public.confirm_funding(%L, %L, %L)', j1, 'provider', 'BANK-1'));
    res := res || array['P15 confirmation with a different reference is refused', (e like '%different reference%')::text, coalesce(e,'accepted')];

    -- ---------------------------------------------------------- work, release approval, payout separation
    perform pg_temp.tn_as(b);
    e := pg_temp.tn_err(format('select public.approve_release(%L)', j1));
    res := res || array['P16 release cannot be approved before work is done', (e is not null)::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(w);
    perform public.mark_completed(j1);
    t := (public.mark_completed(j1)).status::text;
    res := res || array['P17 mark-done retry after success returns the job', (t = 'completed')::text, t];
    e := pg_temp.tn_err(format('select public.approve_release(%L)', j1));
    res := res || array['P18 worker cannot approve release', (e like 'Not your job%')::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(b2);
    e := pg_temp.tn_err(format('select public.approve_release(%L)', j1));
    res := res || array['P19 another buyer cannot approve release', (e like 'Not your job%')::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(b);
    r := public.approve_release(j1);
    res := res || array['P20 release approval creates a pending payout, not paid',
      (r->>'payout' = 'pending' and r->>'paid_at' is null and (r->>'simulated')::boolean)::text, r::text];
    r := public.approve_release(j1);
    perform pg_temp.tn_owner();
    select count(*) into n from public.payouts where job_id = j1;
    res := res || array['P21 approving twice makes exactly one payout', (n = 1 and r->>'payout' = 'pending')::text, n::text];
    select id into p from public.payouts where job_id = j1;
    e := pg_temp.tn_err(format('select public.confirm_payout(%L, %L, %L)', p, 'ready', 'X'));
    res := res || array['P22 provider cannot confirm a simulated real payout', (e like '%simulated payout%')::text, coalesce(e,'accepted')];

    perform pg_temp.tn_as(w);
    e := pg_temp.tn_err(format('select public.confirm_payout(%L, %L)', p, 'paid'));
    res := res || array['P23 worker cannot confirm her own payout', (e like '%permission denied%')::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', j1, 'payout_ready'));
    res := res || array['P24 simulator refused for a real payout', (e like '%demo accounts only%')::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select public.set_payout_method(%L, %L)', 'mobile_wallet', p));
    res := res || array['P25 wallet needs a WhatsApp-verified number', (e like 'Wallet payouts need%')::text, coalesce(e,'accepted')];
    select count(*) into n from public.payouts where job_id = j1 and status = 'pending';
    res := res || array['P26 real payout stays pending (no premature Ready/Paid)', (n = 1)::text, n::text];

    -- ---------------------------------------------------------- cross-user reads
    perform pg_temp.tn_as(w2);
    select count(*) into n from public.payouts where job_id = j1;
    res := res || array['P27 another worker cannot read the payout', (n = 0)::text, n::text];
    select count(*) into n from public.my_job_payments() where job_id = j1;
    res := res || array['P28 another worker sees no payment state', (n = 0)::text, n::text];
    perform pg_temp.tn_as(b);
    select count(*) into n from public.payouts where job_id = j1;
    res := res || array['P29 buyer cannot read the payout row (reference stays private)', (n = 0)::text, n::text];
    select count(*) into n from public.my_job_payments() where job_id = j1 and payout = 'pending' and funding = 'released';
    res := res || array['P30 buyer sees release approval and payout status separately', (n = 1)::text, n::text];
    e := pg_temp.tn_err('select provider_ref from public.payouts limit 1');
    res := res || array['P31 provider reference column is not readable', (e like '%permission denied%')::text, coalesce(e,'readable')];
    e := pg_temp.tn_err(format('update public.payouts set status = %L where job_id = %L', 'paid', j1));
    res := res || array['P32 direct table write is refused', (e like '%permission denied%')::text, coalesce(e,'accepted')];

    -- ---------------------------------------------------------- disputes
    perform pg_temp.tn_as(w);
    perform public.raise_dispute(j1, 'Customer has not paid');
    perform pg_temp.tn_owner();
    select status into t from public.payouts where job_id = j1;
    res := res || array['P33 dispute after release approval puts the payout on hold', (t = 'on_hold')::text, t];
    perform pg_temp.tn_as(w);
    perform public.raise_dispute(j1, 'Customer has not paid');
    perform pg_temp.tn_owner();
    select count(*) into n from public.disputes where job_id = j1;
    res := res || array['P34 repeated dispute is idempotent', (n = 1)::text, n::text];
    perform pg_temp.tn_as(ad);
    perform public.admin_resolve_dispute(j1, true);
    perform pg_temp.tn_owner();
    select status into t from public.payouts where job_id = j1;
    res := res || array['P35 resolving for release restores the payout status', (t = 'pending')::text, t];

    -- refund path before release
    perform pg_temp.tn_as(b);
    j2 := (public.post_job('Cook for 20', '', 'Cooking', 'Lahore', 1500, null, 'Model Town', null)).id;
    perform pg_temp.tn_as(w2); perform public.accept_job(j2);
    perform pg_temp.tn_as(b); perform public.report_funding(j2);
    perform pg_temp.tn_as(ad); perform public.admin_confirm_funding(j2);
    perform pg_temp.tn_as(b); perform public.raise_dispute(j2, 'Worker did not come');
    perform pg_temp.tn_as(w2);
    e := pg_temp.tn_err(format('select public.mark_completed(%L)', j2));
    res := res || array['P36 disputed job cannot be marked done', (e is not null)::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(ad); perform public.admin_resolve_dispute(j2, false);
    perform pg_temp.tn_owner();
    select e2.status || '/' || j.status into t from public.escrow_transactions e2 join public.jobs j on j.id = e2.job_id where j.id = j2;
    res := res || array['P37 refund resolution: funding refunded, job cancelled', (t = 'refunded/cancelled')::text, t];
    select count(*) into n from public.payouts where job_id = j2;
    res := res || array['P38 refund creates no payout', (n = 0)::text, n::text];

    -- cancel with unconfirmed report voids it
    perform pg_temp.tn_as(b);
    j3 := (public.post_job('Clean house', '', 'Cleaning', 'Lahore', 800, null, null, null)).id;
    perform pg_temp.tn_as(w); perform public.accept_job(j3);
    perform pg_temp.tn_as(b); perform public.report_funding(j3); perform public.cancel_job(j3);
    perform pg_temp.tn_owner();
    select status into t from public.escrow_transactions where job_id = j3;
    res := res || array['P39 cancelling voids an unconfirmed payment report', (t = 'void')::text, t];
    perform pg_temp.tn_as(ad);
    e := pg_temp.tn_err(format('select public.admin_confirm_funding(%L)', j3));
    res := res || array['P40 a voided report cannot be confirmed', (e is not null)::text, coalesce(e,'accepted')];

    -- ---------------------------------------------------------- demo: both payout routes through the simulator
    perform pg_temp.tn_as(db);
    jd := (public.post_job('Demo stitching', '', 'Tailoring', 'Lahore', 3000, null, 'Gulberg', null)).id;
    jd2 := (public.post_job('Demo cooking', '', 'Cooking', 'Lahore', 2000, null, 'Gulberg', null)).id;
    perform pg_temp.tn_as(w);
    e := pg_temp.tn_err(format('select public.accept_job(%L)', jd));
    res := res || array['P41 real worker cannot accept a demo job', (e is not null)::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(dw); perform public.accept_job(jd); perform public.accept_job(jd2);
    perform pg_temp.tn_as(db); perform public.report_funding(jd); perform public.report_funding(jd2);
    r := public.demo_simulate(jd, 'confirm_funding');
    res := res || array['P42 demo simulator confirms demo funding, labelled simulation',
      (r->>'funding' = 'held' and r->>'confirmed_by' = 'simulation')::text, r::text];
    perform public.demo_simulate(jd2, 'confirm_funding');
    perform pg_temp.tn_as(dw); perform public.mark_completed(jd); perform public.mark_completed(jd2);
    perform public.set_payout_method('mobile_wallet');          -- default for new payouts
    perform pg_temp.tn_as(db); perform public.approve_release(jd);
    perform pg_temp.tn_as(dw);
    select id into p from public.payouts where job_id = jd;
    select method into t from public.payouts where id = p;
    res := res || array['P43 payout uses the worker''s chosen route (wallet)', (t = 'mobile_wallet')::text, t];
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', jd, 'payout_collected'));
    res := res || array['P44 a wallet payout can never be "collected"', (e is not null)::text, coalesce(e,'accepted')];
    select status into t from public.payouts where id = p;
    res := res || array['P45 wallet shows pending until confirmed', (t = 'pending')::text, t];
    r := public.demo_simulate(jd, 'payout_paid');
    res := res || array['P46 wallet becomes Paid only on (simulated) confirmation',
      (r->>'payout' = 'paid' and r->>'paid_at' is not null)::text, r::text];
    e := pg_temp.tn_err(format('select public.set_payout_method(%L, %L)', 'cnic_cash', p));
    res := res || array['P47 route cannot change after the payout is sent', (e like '%already been sent%')::text, coalesce(e,'accepted')];
    perform pg_temp.tn_as(db);
    e := pg_temp.tn_err(format('select public.raise_dispute(%L, %L)', jd, 'Changed my mind'));
    perform pg_temp.tn_owner();
    select p2.status || '/' || j.status into t from public.payouts p2 join public.jobs j on j.id = p2.job_id where j.id = jd;
    res := res || array['P48 dispute after a confirmed payout is refused and status preserved',
      (e like '%already complete%' and t = 'paid/released')::text, coalesce(e,'accepted') || ' ' || t];

    perform pg_temp.tn_as(dw); perform public.set_payout_method('cnic_cash');
    perform pg_temp.tn_as(db); perform public.approve_release(jd2);
    perform pg_temp.tn_as(dw);
    select id into p from public.payouts where job_id = jd2;
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', jd2, 'payout_paid'));
    res := res || array['P49 a cash payout can never be "paid"', (e is not null)::text, coalesce(e,'accepted')];
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', jd2, 'payout_collected'));
    res := res || array['P50 cash cannot be collected before it is ready', (e is not null)::text, coalesce(e,'accepted')];
    r := public.demo_simulate(jd2, 'payout_ready');
    select reference_code into t from public.payouts where id = p;
    res := res || array['P51 cash: Ready to collect, with a reference', (r->>'payout' = 'ready' and t ~ '^\d{10}$')::text, r::text];
    perform pg_temp.tn_as(db); perform public.raise_dispute(jd2, 'Wrong amount');
    perform pg_temp.tn_as(dw);
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', jd2, 'payout_collected'));
    res := res || array['P52 a ready payout on hold cannot be collected', (e like '%on hold%')::text, coalesce(e,'accepted')];
    perform pg_temp.tn_owner();
    update public.profiles set role = 'admin' where id = ad;
    perform pg_temp.tn_as(ad); perform public.admin_resolve_dispute(jd2, true);
    perform pg_temp.tn_as(dw);
    select status into t from public.payouts where id = p;
    res := res || array['P53 resolved dispute returns it to Ready to collect', (t = 'ready')::text, t];
    r := public.demo_simulate(jd2, 'payout_collected');
    res := res || array['P54 cash: Collected only on (simulated) agent confirmation',
      (r->>'payout' = 'collected' and r->>'collected_at' is not null)::text, r::text];
    r := public.demo_simulate(jd2, 'payout_collected');
    res := res || array['P55 duplicate collection confirmation is idempotent', (r->>'payout' = 'collected')::text, r::text];
    perform pg_temp.tn_as(w2);
    e := pg_temp.tn_err(format('select public.demo_simulate(%L, %L)', jd2, 'payout_ready'));
    res := res || array['P56 a real account cannot drive the demo simulator', (e like '%demo accounts only%')::text, coalesce(e,'accepted')];

    -- ---------------------------------------------------------- nearby matching
    perform pg_temp.tn_as(b);
    j4 := (public.post_job('Embroider 5 dupattas', '', 'Embroidery', 'Karachi', 1200, null, 'Clifton', null)).id;
    perform public.post_job('Tailor near Gulberg', '', 'Tailoring', 'Lahore', 900, null, 'Gulberg', null);
    perform public.post_job('Tailor in Model Town', '', 'Tailoring', 'Lahore', 900, null, 'Model Town', null);
    perform pg_temp.tn_as(w);
    select title into t from public.nearby_jobs() limit 1;
    res := res || array['N1 same area and skill rank first', (t = 'Tailor near Gulberg')::text, coalesce(t, 'none')];
    select count(*) into n from public.nearby_jobs() where id = j4;
    res := res || array['N2 other cities are excluded by default', (n = 0)::text, n::text];
    select count(*) into n from public.nearby_jobs('Karachi', null) where id = j4;
    res := res || array['N3 manual city choice finds that city''s jobs', (n = 1)::text, n::text];
    select title into t from public.nearby_jobs(null, 'Model Town') limit 1;
    res := res || array['N4 manual area choice changes the ranking', (t = 'Tailor in Model Town')::text, coalesce(t, 'none')];
    select count(*) into n from public.nearby_jobs() where title like 'Demo%';
    res := res || array['N5 real worker never sees demo jobs', (n = 0)::text, n::text];
    perform pg_temp.tn_as(b);
    select count(*) into n from public.find_workers();
    select first_name into t from public.find_workers(null, null, 'Tailoring') limit 1;
    res := res || array['N6 buyer finds real workers in the city, first name only', (n = 2 and t = 'Synthetic')::text, n || ' ' || coalesce(t,'')];
    select count(*) into n from information_schema.routines r join information_schema.parameters p2 on p2.specific_name = r.specific_name
     where r.routine_name = 'find_workers' and p2.parameter_mode = 'OUT' and p2.parameter_name in ('phone', 'cnic_last4', 'full_name', 'phone_verified');
    res := res || array['N7 find_workers returns no phone, CNIC or full name', (n = 0)::text, n::text];
    perform pg_temp.tn_owner(); update public.profiles set discoverable = false where id = w2; perform pg_temp.tn_as(b);
    select count(*) into n from public.find_workers() where id = w2;
    res := res || array['N8 a worker who switched off listing is not shown', (n = 0)::text, n::text];
    select count(*) into n from public.find_workers() where id = dw;
    res := res || array['N9 demo workers are not shown to real buyers', (n = 0)::text, n::text];
    perform pg_temp.tn_as(w);
    select count(*) into n from public.find_workers();
    res := res || array['N10 workers cannot list other workers', (n = 0)::text, n::text];
    perform pg_temp.tn_as(dw);
    select count(*) into n from public.payout_agents where demo;
    res := res || array['N11 demo account sees only labelled demo shops', (n >= 1)::text, n::text];
    perform pg_temp.tn_as(w);
    select count(*) into n from public.payout_agents where demo;
    res := res || array['N12 real worker never sees demo shops as real', (n = 0)::text, n::text];
    perform set_config('role', 'anon', true);
    e := pg_temp.tn_err('select public.nearby_jobs()');
    res := res || array['N13 anon cannot call nearby_jobs', (e like '%permission denied%')::text, coalesce(e,'accepted')];

    raise exception 'tn_rollback';
  exception when raise_exception then
    if sqlerrm <> 'tn_rollback' then res := res || array['harness', 'false', sqlerrm]; end if;
  end;
  perform set_config('role', 'none', true);
  for i in 0 .. array_length(res, 1) / 3 - 1 loop name := res[i*3+1]; pass := res[i*3+2]::boolean; detail := res[i*3+3]; return next; end loop;
end $fn$;

select * from pg_temp.tn_payment_tests();
