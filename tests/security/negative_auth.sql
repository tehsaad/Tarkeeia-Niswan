-- Database-level negative authorization tests with synthetic users.
-- Run as the database owner (Supabase SQL editor or MCP execute_sql). Every
-- change is made inside a block that is rolled back at the end, so nothing is
-- left behind. Returns one row per test: name, pass, detail.
create or replace function pg_temp.tn_security_tests() returns table (name text, pass boolean, detail text)
language plpgsql as $fn$
declare
  res text[] := '{}';
  w uuid := gen_random_uuid();   -- synthetic real (non-demo) worker, email account
  c uuid := gen_random_uuid();   -- synthetic real customer
  c2 uuid := gen_random_uuid();  -- second synthetic customer
  pv uuid := gen_random_uuid();  -- synthetic phone account, verified
  pm uuid := gen_random_uuid();  -- synthetic phone account, stamp does not match
  dj uuid; dcode text; rj uuid; n int; ok boolean; msg text; r record;
begin
  -- T25 first, while no other deferred checks are pending.
    begin
      insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, created_at, updated_at)
      values ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated', '923009990099@phone.tarkeeia.app', '{}', now(), now());
      set constraints all immediate;
      res := res || array['T25 unverified phone-domain account cannot be created', 'false', 'created'];
    exception when insufficient_privilege then res := res || array['T25 unverified phone-domain account cannot be created', 'true', sqlerrm]; end;
    set constraints all deferred;

  begin  -- everything below is rolled back
    insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', w,  'authenticated', 'authenticated', 'tn-sectest-w@example.invalid',  '{}', '{}', now(), now()),
           ('00000000-0000-0000-0000-000000000000', c,  'authenticated', 'authenticated', 'tn-sectest-c@example.invalid',  '{}', '{}', now(), now()),
           ('00000000-0000-0000-0000-000000000000', c2, 'authenticated', 'authenticated', 'tn-sectest-c2@example.invalid', '{}', '{}', now(), now()),
           ('00000000-0000-0000-0000-000000000000', pv, 'authenticated', 'authenticated', '923009990001@phone.tarkeeia.app', '{"tn_phone_verified":"923009990001"}', '{}', now(), now()),
           ('00000000-0000-0000-0000-000000000000', pm, 'authenticated', 'authenticated', '923009990002@phone.tarkeeia.app', '{"tn_phone_verified":"923009990003"}', '{}', now(), now());

    -- T1: a profile's phone is never taken from the client.
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
    begin
      insert into public.profiles (id, role, full_name, city, phone) values (w, 'worker', 'Synthetic W', 'Lahore', '923001234567');
      res := res || array['T1 client cannot write profiles.phone', 'false', 'insert with phone was allowed'];
    exception when insufficient_privilege then
      res := res || array['T1 client cannot write profiles.phone', 'true', 'permission denied'];
    end;
    insert into public.profiles (id, role, full_name, city, whatsapp_opt_in, cnic_last4) values (w, 'worker', 'Synthetic W', 'Lahore', true, '1234');
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    insert into public.profiles (id, role, full_name, city) values (c, 'customer', 'Synthetic C', 'Lahore');
    perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
    insert into public.profiles (id, role, full_name, city) values (c2, 'customer', 'Synthetic C2', 'Lahore');
    perform set_config('request.jwt.claims', json_build_object('sub', pv, 'role', 'authenticated')::text, true);
    insert into public.profiles (id, role, full_name, city, whatsapp_opt_in) values (pv, 'worker', 'Synthetic PV', 'Lahore', true);
    perform set_config('request.jwt.claims', json_build_object('sub', pm, 'role', 'authenticated')::text, true);
    insert into public.profiles (id, role, full_name, city, whatsapp_opt_in) values (pm, 'worker', 'Synthetic PM', 'Lahore', true);
    perform set_config('role', 'none', true);

    select * into r from public.profiles where id = w;
    res := res || array['T2 email account gets no phone and no WhatsApp', (r.phone is null and not r.phone_verified and not r.whatsapp_opt_in)::text, coalesce(r.phone, 'null')];
    select * into r from public.profiles where id = pv;
    res := res || array['T3 verified phone account is bound server-side', (r.phone = '923009990001' and r.phone_verified and r.whatsapp_opt_in)::text, coalesce(r.phone, 'null')];
    select * into r from public.profiles where id = pm;
    res := res || array['T4 mismatched verification stamp binds nothing', (r.phone is null and not r.phone_verified)::text, coalesce(r.phone, 'null')];

    -- T5: owner cannot read counterparty sensitive columns (real users).
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    rj := (public.post_job('Synthetic test job', '', 'Cleaning', 'Lahore', 1500, null)).id;
    perform set_config('request.jwt.claims', json_build_object('sub', pv, 'role', 'authenticated')::text, true);
    perform public.accept_job(rj);
    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    begin
      perform phone from public.profiles where id = pv;
      res := res || array['T5 customer cannot read worker phone', 'false', 'phone readable'];
    exception when insufficient_privilege then
      res := res || array['T5 customer cannot read worker phone', 'true', 'permission denied'];
    end;
    select count(*) into n from public.profiles where id = pv;
    res := res || array['T6 customer still sees worker name (job party)', (n = 1)::text, n::text];

    -- T7: another customer cannot fund, cancel or release this job.
    perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
    begin perform public.fund_escrow(rj); res := res || array['T7 other customer cannot fund', 'false', 'funded'];
    exception when others then res := res || array['T7 other customer cannot fund', 'true', sqlerrm]; end;
    begin perform public.cancel_job(rj); res := res || array['T8 other customer cannot cancel', 'false', 'cancelled'];
    exception when others then res := res || array['T8 other customer cannot cancel', 'true', sqlerrm]; end;
    select count(*) into n from public.jobs where id = rj;
    res := res || array['T9 other customer cannot see the job', (n = 0)::text, n::text];

    -- T10-12: real workers never see or take demo jobs.
    perform set_config('role', 'none', true);
    select j.id into dj from public.jobs j join private.demo_pairs d on d.profile_id = j.customer_id where j.status = 'open' limit 1;
    dcode := public.job_code(dj);
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', w, 'role', 'authenticated')::text, true);
    select count(*) into n from public.jobs j where j.id = dj;
    res := res || array['T10 real worker cannot see demo jobs', (n = 0)::text, n::text];
    begin perform public.accept_job(dj); res := res || array['T11 real worker cannot accept demo job', 'false', 'accepted'];
    exception when others then res := res || array['T11 real worker cannot accept demo job', 'true', sqlerrm]; end;
    perform set_config('role', 'none', true);
    begin perform public.wa_accept_job(pv, dcode); res := res || array['T12 WhatsApp accept cannot take demo job', 'false', 'accepted'];
    exception when others then res := res || array['T12 WhatsApp accept cannot take demo job', 'true', sqlerrm]; end;
    select count(*) into n from public.wa_open_jobs(pv) o join private.demo_pairs d on true join public.jobs j on j.id = o.id and j.customer_id = d.profile_id;
    res := res || array['T13 WhatsApp job list excludes demo jobs', (n = 0)::text, n::text];

    -- T14-16: messages only to verified, opted-in, non-demo numbers.
    delete from public.notifications where profile_id in (w, pv, pm);
    perform public._notify(w, null, 'test', 'x');
    perform public._notify(pv, null, 'test', 'x');
    select status into msg from public.notifications where profile_id = w and kind = 'test';
    res := res || array['T14 unverified account is never queued', (msg = 'skipped')::text, coalesce(msg, 'none')];
    select status into msg from public.notifications where profile_id = pv and kind = 'test';
    res := res || array['T15 verified opted-in account is queued', (msg = 'pending')::text, coalesce(msg, 'none')];
    perform public._notify((select profile_id from private.demo_pairs limit 1), null, 'test', 'x');
    select count(*) into n from public.notifications n2 join private.demo_pairs d on d.profile_id = n2.profile_id where n2.kind = 'test';
    res := res || array['T16 demo account is never queued', (n = 0)::text, n::text];
    insert into public.notifications (profile_id, kind, body, status) values (w, 'forced', 'x', 'pending');
    select count(*) into n from public.bridge_claim(50) b where b.profile_id = w;
    res := res || array['T17 bridge never sends to an unverified number', (n = 0)::text, n::text];

    -- T18-22: PIN rules (single use, 5 tries, expiry).
    delete from private.pin_codes where phone in ('923009990011', '923009990012', '923009990013');
    insert into private.pin_codes (phone, code_hash, expires_at) values ('923009990011', 'good', now() + interval '10 minutes');
    for i in 1..5 loop perform public.pin_verify('923009990011', 'bad'); end loop;
    res := res || array['T18 PIN locked after 5 wrong tries', (not public.pin_verify('923009990011', 'good'))::text, ''];
    insert into private.pin_codes (phone, code_hash, expires_at) values ('923009990012', 'good', now() + interval '10 minutes');
    ok := public.pin_verify('923009990012', 'good');
    res := res || array['T19 correct PIN works once', ok::text, ''];
    res := res || array['T20 used PIN cannot be reused', (not public.pin_verify('923009990012', 'good'))::text, ''];
    insert into private.pin_codes (phone, code_hash, expires_at) values ('923009990013', 'good', now() - interval '1 second');
    res := res || array['T21 expired PIN is refused', (not public.pin_verify('923009990013', 'good'))::text, ''];
    res := res || array['T22 pin_request rejects non-Pakistani numbers', (public.pin_request('12345', 'x', 'x') = 'phone')::text, ''];

    -- T23-25: auth guards.
    begin
      update auth.users set encrypted_password = 'x' where id = pv;
      res := res || array['T23 phone account password cannot be set without a fresh PIN', 'false', 'changed'];
    exception when insufficient_privilege then res := res || array['T23 phone account password cannot be set without a fresh PIN', 'true', sqlerrm]; end;
    begin
      update auth.users set email = '923001234567@phone.tarkeeia.app' where id = w;
      res := res || array['T24 email cannot move into the phone domain', 'false', 'changed'];
    exception when insufficient_privilege then res := res || array['T24 email cannot move into the phone domain', 'true', sqlerrm]; end;

    -- T26: the server keeps phone fields even when the owner updates the row.
    update public.profiles set phone = '923000000000', phone_verified = true where id = w;
    select * into r from public.profiles where id = w;
    res := res || array['T26 phone fields survive an update without binding', (r.phone is null and not r.phone_verified)::text, coalesce(r.phone, 'null')];

    -- T27: demo accounts older than 24 hours are deleted with their data.
    update private.demo_pairs set created_at = now() - interval '25 hours'
     where pair = (select pair from private.demo_pairs order by created_at limit 1);
    select count(*) into n from private.demo_pairs where created_at < now() - interval '24 hours';
    ok := public.demo_cleanup(24) = n;
    select count(*) into n from private.demo_pairs where created_at < now() - interval '24 hours';
    res := res || array['T27 demo cleanup removes expired pairs', (ok and n = 0)::text, n::text];

    raise exception 'tn_rollback';
  exception when raise_exception then
    if sqlerrm <> 'tn_rollback' then res := res || array['harness', 'false', sqlerrm]; end if;
  end;
  perform set_config('role', 'none', true);
  for i in 0 .. array_length(res, 1) / 3 - 1 loop
    name := res[i * 3 + 1]; pass := res[i * 3 + 2]::boolean; detail := res[i * 3 + 3];
    return next;
  end loop;
end $fn$;

select * from pg_temp.tn_security_tests();
