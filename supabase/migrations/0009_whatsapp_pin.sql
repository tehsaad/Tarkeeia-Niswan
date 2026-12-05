-- "Send PIN on WhatsApp" for sign-in and sign-up.
-- The whatsapp-pin Edge Function makes a 6-digit PIN, stores only its hash
-- here, and queues a WhatsApp message (sent by the OpenClaw bridge). When the
-- person types the PIN, the function checks it and makes it their account PIN.

-- Messages can now go to a phone number with no profile yet (sign-up).
alter table public.notifications alter column profile_id drop not null;
alter table public.notifications add column if not exists phone text;
alter table public.notifications drop constraint if exists notifications_target_chk;
alter table public.notifications add constraint notifications_target_chk check (profile_id is not null or phone is not null);

create table if not exists private.pin_codes (
  phone      text primary key,
  code_hash  text not null,
  expires_at timestamptz not null,
  attempts   int not null default 0,
  sends      int not null default 0,
  window_at  timestamptz not null default now(),
  last_sent  timestamptz not null default now()
);

-- Queue a PIN. Returns 'ok', 'wait' (asked < 60 s ago) or 'limit' (too many).
create or replace function public.pin_request(p_phone text, p_code_hash text, p_body text)
returns text language plpgsql security definer set search_path = public, private as $$
declare r private.pin_codes; recent int;
begin
  select * into r from private.pin_codes where phone = p_phone for update;
  if found and r.last_sent > now() - interval '60 seconds' then return 'wait'; end if;
  if found and r.window_at > now() - interval '1 hour' and r.sends >= 5 then return 'limit'; end if;
  -- Protect the WhatsApp number: at most 120 PINs an hour in total.
  select count(*) into recent from public.notifications where kind = 'pin' and created_at > now() - interval '1 hour';
  if recent >= 120 then return 'limit'; end if;

  insert into private.pin_codes as c (phone, code_hash, expires_at, attempts, sends, window_at, last_sent)
  values (p_phone, p_code_hash, now() + interval '10 minutes', 0, 1, now(), now())
  on conflict (phone) do update set
    code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, last_sent = now(),
    sends     = case when c.window_at > now() - interval '1 hour' then c.sends + 1 else 1 end,
    window_at = case when c.window_at > now() - interval '1 hour' then c.window_at else now() end;

  insert into public.notifications (profile_id, phone, kind, body, status)
  values ((select id from public.profiles where phone = p_phone limit 1), p_phone, 'pin', p_body, 'pending');
  return 'ok';
end $$;

-- Check a PIN (5 tries per PIN). Returns true once, then the PIN is used up.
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
  delete from private.pin_codes where phone = p_phone;
  return true;
end $$;

-- Find the auth account behind a phone number (sign-in email is <phone>@phone.tarkeeia.app).
create or replace function public.pin_auth_user(p_email text) returns uuid
language sql security definer set search_path = public, auth as $$
  select id from auth.users where email = lower(p_email) limit 1
$$;

-- The bridge now also sends to bare phone numbers.
create or replace function public.bridge_claim(p_limit int default 10)
returns table (id uuid, phone text, body text, profile_id uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with c as (
    select n.id from public.notifications n
     where n.channel = 'whatsapp' and n.status = 'pending'
       and (n.sent_at is null or n.sent_at < now() - interval '5 minutes')
     order by (n.kind = 'pin') desc, n.created_at   -- PINs first
     limit least(greatest(p_limit, 1), 50)
     for update skip locked
  )
  update public.notifications n set sent_at = now()
    from c
   where n.id = c.id
  returning n.id, coalesce(n.phone, (select p.phone from public.profiles p where p.id = n.profile_id)), n.body, n.profile_id;
end $$;

-- Do not keep PINs once sent (or failed).
create or replace function public.bridge_ack(p_id uuid, p_ok boolean, p_error text default null)
returns void language sql security definer set search_path = public as $$
  update public.notifications
     set status = case when p_ok then 'sent' else 'failed' end,
         sent_at = now(), error = case when p_ok then null else left(p_error, 1000) end,
         body = case when kind = 'pin' then '[PIN]' else body end
   where id = p_id and status = 'pending';
$$;

revoke all on function public.pin_request(text, text, text), public.pin_verify(text, text), public.pin_auth_user(text),
  public.bridge_claim(int), public.bridge_ack(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.pin_request(text, text, text), public.pin_verify(text, text), public.pin_auth_user(text),
  public.bridge_claim(int), public.bridge_ack(uuid, boolean, text) to service_role;
