-- Full CNIC for workers (cash collection against her own CNIC needs the whole
-- number). It is kept out of every table the API can reach:
--   * private.identities holds it encrypted (pgcrypto, key in Supabase Vault)
--     plus a keyed hash so one CNIC can belong to only one account;
--   * profiles keeps only the last 4 digits, copied by the server;
--   * the owner sets it once with set_my_cnic() and sees it masked;
--   * only admins can read it whole (admin_worker_cnic), and each read is logged;
--   * demo accounts can never store one.

-- Encryption key, generated once inside the database and kept in Vault.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'tn_cnic_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'tn_cnic_key', 'Encrypts full CNIC numbers');
  end if;
end $$;

create or replace function private._cnic_key() returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'tn_cnic_key'
$$;
revoke all on function private._cnic_key() from public, anon, authenticated, service_role;

create table if not exists private.identities (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  cnic_enc   bytea not null,
  cnic_hash  text  not null unique,
  last4      text  not null check (last4 ~ '^\d{4}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists private.cnic_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists cnic_attempts_user_at on private.cnic_attempts (user_id, at);
create table if not exists private.cnic_access_log (
  admin_id   uuid not null,
  profile_id uuid not null,
  at         timestamptz not null default now()
);
revoke all on private.identities, private.cnic_attempts, private.cnic_access_log from public, anon, authenticated;

-- Set (or, until verified, correct) my own CNIC. Never raises for a refusal, so
-- the attempt counter is kept even when the answer is no; returns
-- {"ok":true,"last4":"1234"} or {"ok":false,"reason":"demo|limit|format|locked|taken"}.
create or replace function public.set_my_cnic(p_cnic text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  digits text := regexp_replace(coalesce(p_cnic, ''), '\D', '', 'g');
  k text := private._cnic_key();
  h text;
  u record;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select email, raw_app_meta_data into u from auth.users where id = uid;
  if lower(coalesce(u.email, '')) like '%@demo.tarkeeia.app' or u.raw_app_meta_data->>'tn_demo' = 'true'
     or exists (select 1 from private.demo_pairs where profile_id = uid) then
    return jsonb_build_object('ok', false, 'reason', 'demo');
  end if;
  if (select count(*) from private.cnic_attempts where user_id = uid and at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  insert into private.cnic_attempts (user_id) values (uid);
  if digits !~ '^\d{13}$' then return jsonb_build_object('ok', false, 'reason', 'format'); end if;
  if exists (select 1 from public.profiles where id = uid and verified)
     and exists (select 1 from private.identities where user_id = uid) then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;
  h := encode(extensions.hmac(digits, k, 'sha256'), 'hex');
  if exists (select 1 from private.identities where cnic_hash = h and user_id <> uid) then
    return jsonb_build_object('ok', false, 'reason', 'taken');
  end if;
  insert into private.identities (user_id, cnic_enc, cnic_hash, last4)
  values (uid, extensions.pgp_sym_encrypt(digits, k), h, right(digits, 4))
  on conflict (user_id) do update
    set cnic_enc = excluded.cnic_enc, cnic_hash = excluded.cnic_hash, last4 = excluded.last4, updated_at = now();
  update public.profiles set cnic_last4 = right(digits, 4) where id = uid;
  return jsonb_build_object('ok', true, 'last4', right(digits, 4));
end $$;

-- Masked for the owner: "•••••-••••••1-4" style, or null if none stored.
create or replace function public.my_cnic_masked() returns text
language sql stable security definer set search_path = '' as $$
  select '•••••-•••••' || left(last4, 3) || '-' || right(last4, 1)
    from private.identities where user_id = auth.uid()
$$;

-- Whole number, for an admin verifying a worker. Every read is logged.
create or replace function public.admin_worker_cnic(p_worker uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d text;
begin
  if not public._is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select extensions.pgp_sym_decrypt(cnic_enc, private._cnic_key()) into d from private.identities where user_id = p_worker;
  if d is null then return null; end if;
  insert into private.cnic_access_log (admin_id, profile_id) values (auth.uid(), p_worker);
  return left(d, 5) || '-' || substr(d, 6, 7) || '-' || right(d, 1);
end $$;

revoke all on function public.set_my_cnic(text), public.my_cnic_masked(), public.admin_worker_cnic(uuid) from public, anon;
grant execute on function public.set_my_cnic(text), public.my_cnic_masked(), public.admin_worker_cnic(uuid) to authenticated;

-- The last 4 digits on a new profile come from the stored CNIC, never the client.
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
    new.cnic_last4 := (select last4 from private.identities where user_id = new.id);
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

-- Old attempt rows are not needed after a day (rest as in 0011).
create or replace function public.security_housekeeping() returns void
language plpgsql security definer set search_path = public, private as $$
begin
  delete from private.pin_codes where expires_at < now() - interval '1 hour';
  update public.notifications set status = 'failed', body = '[PIN]', error = 'expired'
   where kind = 'pin' and status = 'pending' and created_at < now() - interval '10 minutes';
  update public.notifications set body = '[PIN]' where kind = 'pin' and body <> '[PIN]' and created_at < now() - interval '10 minutes';
  delete from public.whatsapp_messages where created_at < now() - interval '30 days';
  delete from private.cnic_attempts where at < now() - interval '1 day';
end $$;
revoke all on function public.security_housekeeping() from public, anon, authenticated;
grant execute on function public.security_housekeeping() to service_role;
