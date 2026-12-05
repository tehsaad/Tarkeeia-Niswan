-- Security hardening (see docs/SECURITY_REMEDIATION.md).
--
--  A. Identity: phone accounts exist only after WhatsApp verification, a
--     WhatsApp PIN is never a password, and a profile's phone number is set
--     by the server from the verified identity, never by the client.
--  B. Profiles: other users see only non-sensitive columns; one's own phone,
--     CNIC digits and WhatsApp setting come from my_profile().
--  C. Money flows: atomic, idempotent transitions, unpredictable payout
--     references, one open dispute per job, validated input.
--  D. Messaging: WhatsApp only to verified, opted-in, non-demo numbers; no
--     raw messages, PINs or payout references kept in logs; every message
--     about escrow or payouts says that they are simulated.
--  E. Demo accounts: no phone, no CNIC, no messages, deleted after 24 hours.
--  F. No function is callable by API roles unless granted explicitly.

-- ===================================================================== A
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- A1. Reserved sign-in domains. <phone>@phone.tarkeeia.app accounts are made
-- only by the whatsapp-pin function, after a PIN check, which stamps
-- app_metadata.tn_phone_verified (app_metadata cannot be set by a user).
-- Demo accounts carry app_metadata.tn_demo. Checked at commit time, because
-- the Auth server writes app_metadata after the first INSERT.
create or replace function private.guard_reserved_email() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u record; e text; local text;
begin
  select email, raw_app_meta_data into u from auth.users where id = new.id;
  if not found then return null; end if;
  e := lower(coalesce(u.email, ''));
  local := split_part(e, '@', 1);
  if e like '%@phone.tarkeeia.app' and coalesce(u.raw_app_meta_data->>'tn_phone_verified', '') <> local then
    raise exception 'Phone accounts are created only after WhatsApp verification' using errcode = '42501';
  end if;
  if e like '%@demo.tarkeeia.app' and coalesce(u.raw_app_meta_data->>'tn_demo', '') <> 'true' then
    raise exception 'Reserved email domain' using errcode = '42501';
  end if;
  return null;
end $$;

drop trigger if exists tn_guard_reserved_email on auth.users;
create constraint trigger tn_guard_reserved_email
  after insert on auth.users deferrable initially deferred
  for each row execute function private.guard_reserved_email();

-- A2. No moving an account into or out of a reserved domain, and no password
-- change on a phone account unless the whatsapp-pin function has just
-- stamped app_metadata.tn_rotate_at (so a user cannot set a weak permanent PIN).
create or replace function private.guard_auth_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare reserved text := '@(phone|demo)\.tarkeeia\.app$';
begin
  if lower(coalesce(new.email, '')) is distinct from lower(coalesce(old.email, ''))
     and (lower(coalesce(new.email, '')) ~ reserved or lower(coalesce(old.email, '')) ~ reserved) then
    raise exception 'This account''s sign-in cannot be changed' using errcode = '42501';
  end if;
  if new.encrypted_password is distinct from old.encrypted_password
     and lower(coalesce(new.email, '')) like '%@phone.tarkeeia.app'
     and current_setting('tn.migrating', true) is distinct from '1'
     and coalesce((new.raw_app_meta_data->>'tn_rotate_at')::bigint, 0) < extract(epoch from now())::bigint - 120 then
    raise exception 'Phone accounts sign in with a WhatsApp PIN only' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists tn_guard_auth_update on auth.users;
create trigger tn_guard_auth_update
  before update of email, encrypted_password on auth.users
  for each row execute function private.guard_auth_update();

-- A3. Old phone accounts may have a PIN as their password: replace each with
-- a random secret nobody knows. They sign in again with a fresh WhatsApp PIN.
select set_config('tn.migrating', '1', true);
update auth.users
   set encrypted_password = extensions.crypt(encode(extensions.gen_random_bytes(32), 'hex'), extensions.gen_salt('bf'))
 where lower(email) like '%@phone.tarkeeia.app';
select set_config('tn.migrating', '0', true);

-- ===================================================================== B
alter table public.profiles alter column phone drop not null;
alter table public.profiles add column if not exists phone_verified boolean not null default false;

-- Existing numbers were typed by users: keep only those proven by the sign-in
-- identity (and even those stay unverified until the next WhatsApp PIN).
update public.profiles p set phone = null
 where not exists (select 1 from auth.users u where u.id = p.id
                    and lower(u.email) = p.phone || '@phone.tarkeeia.app');
update public.profiles set phone_verified = false, whatsapp_opt_in = false where not phone_verified;
create unique index if not exists profiles_verified_phone_uq on public.profiles (phone) where phone_verified;

-- B1. Server-set fields. Phone comes from the verified identity; demo
-- accounts get no phone, CNIC or WhatsApp; WhatsApp needs a verified phone.
create or replace function private.profile_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u record; e text; local text;
begin
  if tg_op = 'INSERT' then
    select email, raw_app_meta_data into u from auth.users where id = new.id;
    e := lower(coalesce(u.email, ''));
    local := split_part(e, '@', 1);
    if e like '%@phone.tarkeeia.app' and u.raw_app_meta_data->>'tn_phone_verified' = local then
      new.phone := local; new.phone_verified := true;
    else
      new.phone := null; new.phone_verified := false;
    end if;
    if e like '%@demo.tarkeeia.app' then
      new.cnic_last4 := null; new.whatsapp_opt_in := false;
    end if;
  else
    if current_setting('tn.bind_phone', true) is distinct from '1' then
      new.phone := old.phone; new.phone_verified := old.phone_verified;
    end if;
    if exists (select 1 from private.demo_pairs d where d.profile_id = new.id) then
      new.whatsapp_opt_in := false;
    end if;
  end if;
  if not new.phone_verified then new.whatsapp_opt_in := false; end if;
  return new;
end $$;

drop trigger if exists tn_profile_guard on public.profiles;
create trigger tn_profile_guard before insert or update on public.profiles
  for each row execute function private.profile_guard();

-- B2. Column-level access. Inserts and updates only name safe columns.
revoke insert, update, select on public.profiles from authenticated;
grant insert (id, role, full_name, city, skills, cnic_last4, language, whatsapp_opt_in, account_type, business_name)
  on public.profiles to authenticated;
grant update (full_name, city, skills, language, whatsapp_opt_in, account_type, business_name)
  on public.profiles to authenticated;
-- Other people (job parties) see only these. Not phone, CNIC or WhatsApp settings.
grant select (id, role, full_name, city, skills, verified, account_type, business_name, language, created_at)
  on public.profiles to authenticated;

alter table public.profiles add constraint profiles_name_len check (length(full_name) between 1 and 120) not valid;
alter table public.profiles add constraint profiles_city_len check (city is null or length(city) <= 80) not valid;

-- One's own full profile.
create or replace function public.my_profile() returns setof public.profiles
language sql stable security definer set search_path = public as $$
  select * from public.profiles where id = (select auth.uid())
$$;

-- whatsapp-pin, after a correct PIN: bind the number to this account only.
create or replace function public.pin_bind_phone(p_uid uuid, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_phone !~ '^923[0-9]{9}$' then raise exception 'bad phone'; end if;
  perform set_config('tn.bind_phone', '1', true);
  update public.profiles set phone = null, phone_verified = false, whatsapp_opt_in = false
   where phone = p_phone and id <> p_uid;
  update public.profiles set phone = p_phone, phone_verified = true where id = p_uid;
  perform set_config('tn.bind_phone', '0', true);
end $$;

-- ===================================================================== C
create or replace function public._payout_ref() returns text
language sql volatile set search_path = '' as $$
  select lpad((('x' || encode(extensions.gen_random_bytes(6), 'hex'))::bit(48)::bigint % 10000000000)::text, 10, '0')
$$;

create or replace function public.post_job(
  p_title text, p_description text, p_category text, p_city text, p_wage_pkr integer, p_scheduled_on date default null
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  if public._my_role() is distinct from 'customer' then raise exception 'Only customers can post jobs'; end if;
  if length(coalesce(p_description, '')) > 2000 then raise exception 'Description is too long'; end if;
  if length(trim(coalesce(p_city, ''))) not between 2 and 80 then raise exception 'Enter a city'; end if;
  if p_category is null or p_category <> all (array['Cleaning','Cooking','Tailoring','Embroidery','Childcare','Beauty','Tutoring','Other']) then
    raise exception 'Unknown category';
  end if;
  if p_scheduled_on is not null and p_scheduled_on < current_date then raise exception 'The date has passed'; end if;
  insert into public.jobs (customer_id, title, description, category, city, wage_pkr, scheduled_on)
  values (auth.uid(), trim(p_title), p_description, p_category, trim(p_city), p_wage_pkr, p_scheduled_on)
  returning * into r;
  return r;
end $$;

-- Idempotent: paying twice for the same job returns the job, holds nothing twice.
create or replace function public.fund_escrow(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  update public.jobs set status = 'funded', updated_at = now()
   where id = p_job and customer_id = auth.uid() and status = 'assigned'
  returning * into r;
  if r.id is null then
    select * into r from public.jobs where id = p_job and customer_id = auth.uid() and status = 'funded';
    if r.id is not null then return r; end if;
    raise exception 'Job cannot be funded now';
  end if;
  insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr)
  values (r.id, r.wage_pkr, greatest(20, round(r.wage_pkr * 0.01)));
  return r;
end $$;

-- Idempotent: releasing twice returns the one payout.
create or replace function public.release_payment(p_job uuid) returns public.payouts
language plpgsql security definer set search_path = public as $$
declare j public.jobs; p public.payouts;
begin
  update public.jobs set status = 'released', updated_at = now()
   where id = p_job and customer_id = auth.uid() and status = 'completed'
  returning * into j;
  if j.id is null then
    select p2.* into p from public.payouts p2 join public.jobs j2 on j2.id = p2.job_id
     where j2.id = p_job and j2.customer_id = auth.uid() and j2.status = 'released';
    if p.id is not null then return p; end if;
    raise exception 'Payment cannot be released now';
  end if;
  update public.escrow_transactions set status = 'released', settled_at = now() where job_id = j.id and status = 'held';
  insert into public.payouts (job_id, worker_id, amount_pkr, reference_code)
  values (j.id, j.worker_id, j.wage_pkr, public._payout_ref())
  returning * into p;
  return p;
end $$;

-- One open dispute per job, with a real reason.
create unique index if not exists disputes_one_open_uq on public.disputes (job_id) where status = 'open';
alter table public.disputes add constraint disputes_reason_len check (length(reason) between 3 and 1000) not valid;

create or replace function public.raise_dispute(p_job uuid, p_reason text) returns public.disputes
language plpgsql security definer set search_path = public as $$
declare j public.jobs; d public.disputes;
begin
  if length(trim(coalesce(p_reason, ''))) not between 3 and 1000 then
    raise exception 'Say in a few words what went wrong';
  end if;
  update public.jobs set status = 'disputed', updated_at = now()
   where id = p_job and (customer_id = auth.uid() or worker_id = auth.uid())
     and status in ('funded', 'completed')
  returning * into j;
  if j.id is null then raise exception 'Dispute cannot be raised now'; end if;
  update public.escrow_transactions set status = 'disputed' where job_id = j.id and status = 'held';
  insert into public.disputes (job_id, raised_by, reason) values (j.id, auth.uid(), trim(p_reason))
  returning * into d;
  return d;
end $$;

create or replace function public.admin_resolve_dispute(p_job uuid, p_release boolean) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare j public.jobs;
begin
  if not public._is_admin() then raise exception 'Admins only'; end if;
  update public.jobs set status = case when p_release then 'released' else 'cancelled' end::public.job_status,
         updated_at = now()
   where id = p_job and status = 'disputed'
  returning * into j;
  if j.id is null then raise exception 'No open dispute on this job'; end if;
  update public.escrow_transactions set status = case when p_release then 'released' else 'refunded' end,
         settled_at = now() where job_id = j.id and status = 'disputed';
  update public.disputes set status = 'resolved' where job_id = j.id and status = 'open';
  if p_release then
    insert into public.payouts (job_id, worker_id, amount_pkr, reference_code)
    values (j.id, j.worker_id, j.wage_pkr, public._payout_ref())
    on conflict (job_id) do nothing;
  end if;
  return j;
end $$;

-- Cash collection is a simulation. Only demo accounts may "collect", so no
-- real worker is ever shown money as collected that never existed.
create or replace function public.simulate_cash_collected(p_payout uuid) returns public.payouts
language plpgsql security definer set search_path = public as $$
declare p public.payouts;
begin
  if public._demo_pair(auth.uid()) is null then
    raise exception 'Pilot: payouts are simulated and cannot be collected yet';
  end if;
  update public.payouts set status = 'collected', collected_at = now()
   where id = p_payout and worker_id = auth.uid() and status = 'ready'
  returning * into p;
  if p.id is null then raise exception 'Payout not found or already collected'; end if;
  return p;
end $$;

-- WhatsApp bot: a real worker sees and takes only real jobs; a code must
-- match exactly one job.
create or replace function public.wa_open_jobs(p_worker uuid)
returns table (id uuid, title text, category text, city text, wage_pkr integer)
language sql stable security definer set search_path = public as $$
  select j.id, j.title, j.category, j.city, j.wage_pkr
    from public.jobs j, public.profiles w
   where w.id = p_worker and w.role = 'worker' and j.status = 'open'
     and (w.city is null or lower(j.city) = lower(w.city))
     and public._demo_pair(j.customer_id) is not distinct from public._demo_pair(p_worker)
   order by j.created_at desc limit 5
$$;

create or replace function public.wa_accept_job(p_worker uuid, p_code text) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs; ids uuid[];
begin
  if not exists (select 1 from public.profiles where id = p_worker and role = 'worker') then
    raise exception 'Only workers can accept jobs';
  end if;
  select array_agg(id) into ids from public.jobs
   where status = 'open' and public.job_code(id) = lower(p_code)
     and public._demo_pair(customer_id) is not distinct from public._demo_pair(p_worker);
  if coalesce(array_length(ids, 1), 0) <> 1 then raise exception 'No open job with that code'; end if;
  update public.jobs set worker_id = p_worker, status = 'assigned', updated_at = now()
   where id = ids[1] and status = 'open'
  returning * into r;
  if r.id is null then raise exception 'No open job with that code'; end if;
  return r;
end $$;

create or replace function public.wa_mark_done(p_worker uuid, p_code text) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs; ids uuid[];
begin
  select array_agg(id) into ids from public.jobs
   where worker_id = p_worker and status = 'funded' and public.job_code(id) = lower(p_code);
  if coalesce(array_length(ids, 1), 0) <> 1 then raise exception 'No funded job of yours with that code'; end if;
  update public.jobs set status = 'completed', updated_at = now()
   where id = ids[1] and status = 'funded'
  returning * into r;
  if r.id is null then raise exception 'No funded job of yours with that code'; end if;
  return r;
end $$;

-- ===================================================================== D
-- Queue a WhatsApp message only for a verified, opted-in, non-demo number.
create or replace function public._notify(p_profile uuid, p_job uuid, p_kind text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_profile is null then return; end if;
  if public._demo_pair(p_profile) is not null then return; end if;
  if p_job is not null and exists (
    select 1 from public.jobs j where j.id = p_job
       and (public._demo_pair(j.customer_id) is not null or public._demo_pair(j.worker_id) is not null)
  ) then return; end if;
  insert into public.notifications (profile_id, job_id, kind, body, status)
  select p_profile, p_job, p_kind, p_body,
         case when p.whatsapp_opt_in and p.phone_verified then 'pending' else 'skipped' end
    from public.profiles p where p.id = p_profile;
end $$;

-- Messages say plainly that escrow and payouts are simulated, and never send
-- anyone to an agent for money that does not exist.
create or replace function public._on_job_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rs text := 'Rs ' || to_char(new.wage_pkr, 'FM999,999,999');
  code text := public.job_code(new.id);
  pilot text := E'\n' || 'پائلٹ: ادائیگیاں فرضی ہیں، کوئی اصل رقم جمع نہیں ہوتی۔ / Pilot: payments are simulated; no real money is held.';
  w record;
begin
  if tg_op = 'INSERT' then
    for w in
      select id from public.profiles
       where role = 'worker' and whatsapp_opt_in and phone_verified
         and lower(coalesce(city, '')) = lower(new.city)
         and (new.category = any (skills) or cardinality(skills) = 0)
       limit 50
    loop
      perform public._notify(w.id, new.id, 'job_posted',
        'نیا کام: ' || new.title || ' · ' || rs || ' · ' || new.city || E'\n' ||
        'New job: ' || new.title || ' · ' || rs || E'\n' ||
        'Reply "accept ' || code || '" to take it.');
    end loop;
    return new;
  end if;

  if new.status is not distinct from old.status then return new; end if;

  case new.status
    when 'assigned' then
      perform public._notify(new.customer_id, new.id, 'job_assigned',
        'A worker accepted "' || new.title || '". Open the app to continue (simulated escrow of ' || rs || ').' || pilot);
      perform public._notify(new.worker_id, new.id, 'job_assigned',
        'آپ نے کام لے لیا: ' || new.title || E'\n' ||
        'You took "' || new.title || '". The customer will confirm in the app.' || pilot);
    when 'funded' then
      perform public._notify(new.worker_id, new.id, 'job_funded',
        'گاہک نے فرضی ایسکرو میں رقم دکھائی ہے۔' || E'\n' ||
        'The customer marked ' || rs || ' as held in simulated escrow for "' || new.title || '".' || E'\n' ||
        'Agree the work and payment directly with the customer before you start.' || E'\n' ||
        'When finished, reply "done ' || code || '".' || pilot);
    when 'completed' then
      perform public._notify(new.customer_id, new.id, 'job_completed',
        'The worker says "' || new.title || '" is finished. Open the app to confirm.' || pilot);
    when 'disputed' then
      perform public._notify(new.customer_id, new.id, 'job_disputed',
        'A problem was reported on "' || new.title || '". Our team will contact you.' || pilot);
      perform public._notify(new.worker_id, new.id, 'job_disputed',
        'شکایت درج ہو گئی۔' || E'\n' ||
        'A problem was reported on "' || new.title || '". Our team will contact you.' || pilot);
    when 'cancelled' then
      perform public._notify(new.worker_id, new.id, 'job_cancelled',
        'The customer cancelled "' || new.title || '".');
    else null;
  end case;
  return new;
end $$;

-- No reference number in messages (they are stored and shown on lock
-- screens), and no instruction to visit an agent.
create or replace function public._on_payout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public._notify(new.worker_id, new.job_id, 'payout_ready',
      'پائلٹ: آپ کی Rs ' || new.amount_pkr || ' کی ادائیگی فرضی ہے۔ کسی ایجنٹ کے پاس نہ جائیں، کوئی اصل رقم نہیں ہے۔' || E'\n' ||
      'Pilot: your Rs ' || new.amount_pkr || ' payout is simulated. Do not go to an agent; there is no real money to collect yet.');
  end if;
  return new;
end $$;

-- The bridge sends to verified, opted-in, non-demo profiles, and PINs only
-- while they are still valid.
create or replace function public.bridge_claim(p_limit int default 10)
returns table (id uuid, phone text, body text, profile_id uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with c as (
    select n.id from public.notifications n
      left join public.profiles p on p.id = n.profile_id
     where n.channel = 'whatsapp' and n.status = 'pending'
       and (n.sent_at is null or n.sent_at < now() - interval '5 minutes')
       and (case when n.kind = 'pin'
                 then n.phone is not null and n.created_at > now() - interval '10 minutes'
                 else p.phone_verified and p.whatsapp_opt_in and public._demo_pair(p.id) is null end)
     order by (n.kind = 'pin') desc, n.created_at
     limit least(greatest(p_limit, 1), 50)
     for update of n skip locked
  )
  update public.notifications n set sent_at = now()
    from c
   where n.id = c.id
  returning n.id,
            case when n.kind = 'pin' then n.phone
                 else (select p.phone from public.profiles p where p.id = n.profile_id) end,
            n.body, n.profile_id;
end $$;

create or replace function public.pin_request(p_phone text, p_code_hash text, p_body text)
returns text language plpgsql security definer set search_path = public, private as $$
declare r private.pin_codes; recent int;
begin
  if p_phone !~ '^923[0-9]{9}$' then return 'phone'; end if;
  select * into r from private.pin_codes where phone = p_phone for update;
  if found and r.last_sent > now() - interval '60 seconds' then return 'wait'; end if;
  if found and r.window_at > now() - interval '1 hour' and r.sends >= 5 then return 'limit'; end if;
  select count(*) into recent from public.notifications where kind = 'pin' and created_at > now() - interval '1 hour';
  if recent >= 120 then return 'limit'; end if;

  insert into private.pin_codes as c (phone, code_hash, expires_at, attempts, sends, window_at, last_sent)
  values (p_phone, p_code_hash, now() + interval '10 minutes', 0, 1, now(), now())
  on conflict (phone) do update set
    code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, last_sent = now(),
    sends     = case when c.window_at > now() - interval '1 hour' then c.sends + 1 else 1 end,
    window_at = case when c.window_at > now() - interval '1 hour' then c.window_at else now() end;

  -- Any older unsent PIN for this number is void.
  update public.notifications set status = 'failed', body = '[PIN]', error = 'superseded'
   where kind = 'pin' and phone = p_phone and status = 'pending';
  insert into public.notifications (profile_id, phone, kind, body, status)
  values (null, p_phone, 'pin', p_body, 'pending');
  return 'ok';
end $$;

-- Single use, 10 minutes, 5 wrong tries; the row lock makes each check atomic.
create or replace function public.pin_verify(p_phone text, p_code_hash text)
returns boolean language plpgsql security definer set search_path = public, private as $$
declare r private.pin_codes;
begin
  select * into r from private.pin_codes where phone = p_phone for update;
  if not found or r.expires_at < now() or r.attempts >= 5 then return false; end if;
  if r.code_hash <> p_code_hash then
    update private.pin_codes set attempts = attempts + 1 where phone = p_phone;
    return false;
  end if;
  update private.pin_codes set code_hash = 'used', expires_at = now(), attempts = 5 where phone = p_phone;
  update public.notifications set body = '[PIN]' where kind = 'pin' and phone = p_phone;
  return true;
end $$;

-- Scrub what is already stored.
update public.whatsapp_messages set body = '[redacted]';
update public.notifications set body = '[PIN]' where kind = 'pin';
update public.notifications set body = regexp_replace(body, '[0-9]{10}', '[redacted]', 'g') where kind = 'payout_ready';

-- ===================================================================== E
update public.profiles p set cnic_last4 = null, phone = null, phone_verified = false, whatsapp_opt_in = false
 where exists (select 1 from private.demo_pairs d where d.profile_id = p.id);

create or replace function public.demo_seed(p_pair uuid, p_worker uuid, p_business uuid, p_city text)
returns void language plpgsql security definer set search_path = public, private as $$
declare j uuid;
begin
  insert into private.demo_pairs (profile_id, pair, side)
  values (p_worker, p_pair, 'worker'), (p_business, p_pair, 'business');
  insert into public.jobs (customer_id, title, description, category, city, wage_pkr, scheduled_on) values
    (p_business, 'مٹھائی کے 200 ڈبے پیک کرنا · Pack 200 sweet boxes', 'Packing for a wedding order at the shop. Tea and lunch provided.', 'Other', p_city, 2500, current_date + 1),
    (p_business, '30 اسکول یونیفارم کی سلائی · Stitch 30 school uniforms', 'Shirts are cut; stitching and buttons only. Work from home.', 'Tailoring', p_city, 6000, current_date + 3);
  insert into public.jobs (customer_id, worker_id, title, description, category, city, wage_pkr, status, scheduled_on)
  values (p_business, p_worker, 'عید آرڈرز کے لیے کچن میں مدد · Kitchen help for Eid orders', 'Two days of kitchen help.', 'Cooking', p_city, 3000, 'released', current_date - 2)
  returning id into j;
  insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr, status, settled_at)
  values (j, 3000, 30, 'released', now());
  insert into public.payouts (job_id, worker_id, amount_pkr, reference_code)
  values (j, p_worker, 3000, public._payout_ref());
end $$;

-- Delete demo accounts older than p_hours, with everything they made.
create or replace function public.demo_cleanup(p_hours int default 24) returns int
language plpgsql security definer set search_path = public, private as $$
declare ids uuid[];
begin
  select array_agg(profile_id) into ids from private.demo_pairs
   where pair in (select pair from private.demo_pairs where created_at < now() - make_interval(hours => greatest(p_hours, 1)));
  if ids is null then return 0; end if;
  delete from public.jobs where customer_id = any (ids) or worker_id = any (ids);
  delete from public.notifications where profile_id = any (ids);
  delete from auth.users where id = any (ids);
  return array_length(ids, 1);
end $$;

-- Expired PINs and old message logs.
create or replace function public.security_housekeeping() returns void
language plpgsql security definer set search_path = public, private as $$
begin
  delete from private.pin_codes where expires_at < now() - interval '1 hour';
  update public.notifications set status = 'failed', body = '[PIN]', error = 'expired'
   where kind = 'pin' and status = 'pending' and created_at < now() - interval '10 minutes';
  update public.notifications set body = '[PIN]' where kind = 'pin' and body <> '[PIN]' and created_at < now() - interval '10 minutes';
  delete from public.whatsapp_messages where created_at < now() - interval '30 days';
end $$;

-- ===================================================================== F
revoke all on function
  public.my_profile(), public.pin_bind_phone(uuid, text), public._payout_ref(),
  public.wa_open_jobs(uuid), public.wa_accept_job(uuid, text), public.wa_mark_done(uuid, text),
  public.demo_cleanup(int), public.security_housekeeping(), public.demo_seed(uuid, uuid, uuid, text),
  public.bridge_claim(int), public.pin_request(text, text, text), public.pin_verify(text, text),
  public._notify(uuid, uuid, text, text), public._on_job_change(), public._on_payout(),
  public.post_job(text, text, text, text, integer, date), public.fund_escrow(uuid), public.release_payment(uuid),
  public.raise_dispute(uuid, text), public.admin_resolve_dispute(uuid, boolean), public.simulate_cash_collected(uuid),
  public.job_code(uuid)
from public, anon, authenticated;

grant execute on function public.my_profile(),
  public.post_job(text, text, text, text, integer, date), public.fund_escrow(uuid), public.release_payment(uuid),
  public.raise_dispute(uuid, text), public.admin_resolve_dispute(uuid, boolean), public.simulate_cash_collected(uuid)
to authenticated;

grant execute on function public.pin_bind_phone(uuid, text), public.wa_open_jobs(uuid),
  public.wa_accept_job(uuid, text), public.wa_mark_done(uuid, text), public.demo_cleanup(int),
  public.security_housekeeping(), public.demo_seed(uuid, uuid, uuid, text), public.bridge_claim(int),
  public.pin_request(text, text, text), public.pin_verify(text, text)
to service_role;

revoke all on function private.guard_reserved_email(), private.guard_auth_update(), private.profile_guard()
  from public, anon, authenticated;

-- New functions are not callable by API roles until granted on purpose.
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;
