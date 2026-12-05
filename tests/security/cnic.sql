-- Full-CNIC storage tests (migration 0014) with synthetic users and fake CNICs
-- that start with 0 (no real CNIC does). Run as the database owner; everything
-- is rolled back. Returns one row per test: name, pass, detail.
create or replace function pg_temp.tn_cnic_tests() returns table (name text, pass boolean, detail text)
language plpgsql as $fn$
declare res text[] := '{}'; w uuid := gen_random_uuid(); w2 uuid := gen_random_uuid(); a uuid := gen_random_uuid();
  j jsonb; n int; t text; dm uuid;
begin
  begin
    insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      ('00000000-0000-0000-0000-000000000000', w,  'authenticated','authenticated','tn-cnic-w@example.invalid','{}','{}',now(),now()),
      ('00000000-0000-0000-0000-000000000000', w2, 'authenticated','authenticated','tn-cnic-w2@example.invalid','{}','{}',now(),now()),
      ('00000000-0000-0000-0000-000000000000', a,  'authenticated','authenticated','tn-cnic-a@example.invalid','{}','{}',now(),now());
    insert into public.profiles (id, role, full_name, city) values (a, 'admin', 'Synthetic Admin', 'Lahore');
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub', w, 'role','authenticated')::text, true);
    j := public.set_my_cnic('12345');
    res := res || array['C1 short CNIC refused', (j->>'reason' = 'format')::text, j::text];
    j := public.set_my_cnic('00000-0000001-1');
    res := res || array['C2 valid CNIC stored before profile exists', (j->>'ok' = 'true' and j->>'last4' = '0011')::text, j::text];
    insert into public.profiles (id, role, full_name, city, cnic_last4) values (w, 'worker', 'Synthetic W', 'Lahore', '9999');
    perform set_config('role','none',true);
    select cnic_last4 into t from public.profiles where id = w;
    res := res || array['C3 profile last4 comes from stored CNIC, not client', (t = '0011')::text, coalesce(t,'null')];
    perform set_config('role','authenticated',true);
    t := public.my_cnic_masked();
    res := res || array['C4 owner sees masked CNIC only', (t like '•••••-•••••%' and t not like '%0000001%')::text, t];
    begin perform public.admin_worker_cnic(w); res := res || array['C5 non-admin cannot read full CNIC','false','read'];
    exception when insufficient_privilege then res := res || array['C5 non-admin cannot read full CNIC','true',sqlerrm]; end;
    begin perform 1 from private.identities; res := res || array['C6 client cannot read identities table','false','read'];
    exception when insufficient_privilege then res := res || array['C6 client cannot read identities table','true','permission denied']; end;
    perform set_config('request.jwt.claims', json_build_object('sub', w2, 'role','authenticated')::text, true);
    j := public.set_my_cnic('0000000000011');
    res := res || array['C7 same CNIC refused on a second account', (j->>'reason' = 'taken')::text, j::text];
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role','authenticated')::text, true);
    t := public.admin_worker_cnic(w);
    res := res || array['C8 admin reads full CNIC', (t = '00000-0000001-1')::text, coalesce(t,'null')];
    perform set_config('role','none',true);
    select count(*) into n from private.cnic_access_log where profile_id = w and admin_id = a;
    res := res || array['C9 admin read is logged', (n = 1)::text, n::text];
    select count(*) into n from private.identities where user_id = w and position('0000000000011' in encode(cnic_enc,'escape')) = 0 and cnic_hash <> '0000000000011';
    res := res || array['C10 stored value is encrypted, not plain', (n = 1)::text, n::text];
    update public.profiles set verified = true where id = w;
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub', w, 'role','authenticated')::text, true);
    j := public.set_my_cnic('0000000000022');
    res := res || array['C11 verified worker cannot change CNIC', (j->>'reason' = 'locked')::text, j::text];
    perform set_config('request.jwt.claims', json_build_object('sub', w2, 'role','authenticated')::text, true);
    for i in 1..10 loop j := public.set_my_cnic('1'); end loop;
    res := res || array['C12 11th try in an hour is refused (refusals counted)', (j->>'reason' = 'limit')::text, j::text];
    perform set_config('role','none',true);
    -- A synthetic demo account, so the test does not depend on existing demo pairs.
    dm := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
      ('00000000-0000-0000-0000-000000000000', dm, 'authenticated','authenticated','tn-cnic-dm@demo.tarkeeia.app','{"tn_demo":true}','{}',now(),now());
    insert into public.profiles (id, role, full_name, city) values (dm, 'worker', 'Synthetic Demo', 'Lahore');
    insert into private.demo_pairs (profile_id, pair, side) values (dm, gen_random_uuid(), 'worker');
    perform set_config('role','authenticated',true);
    perform set_config('request.jwt.claims', json_build_object('sub', dm, 'role','authenticated')::text, true);
    j := public.set_my_cnic('0000000000033');
    res := res || array['C13 demo account cannot store a CNIC', (j->>'reason' = 'demo')::text, j::text];
    perform set_config('role','anon',true);
    begin perform public.set_my_cnic('0000000000044'); res := res || array['C14 anon cannot call set_my_cnic','false','called'];
    exception when insufficient_privilege then res := res || array['C14 anon cannot call set_my_cnic','true','permission denied']; end;
    raise exception 'tn_rollback';
  exception when raise_exception then
    if sqlerrm <> 'tn_rollback' then res := res || array['harness','false',sqlerrm]; end if;
  end;
  perform set_config('role','none',true);
  for i in 0 .. array_length(res,1)/3 - 1 loop name := res[i*3+1]; pass := res[i*3+2]::boolean; detail := res[i*3+3]; return next; end loop;
end $fn$;

select * from pg_temp.tn_cnic_tests();
