-- WhatsApp through OpenClaw (free): a PC runs OpenClaw linked to a WhatsApp
-- number with a small plugin. The plugin asks the `whatsapp-bridge` Edge
-- Function for replies to incoming messages and polls it for queued alerts.
--
-- * private.settings  'whatsapp_provider' = 'openclaw' | 'meta'. With
--   'openclaw' the pg_net trigger no longer calls whatsapp-notify (Meta);
--   pending notifications wait for the bridge to collect them.
-- * private.bridge_keys  sha-256 hashes of the bridge's key (never the key).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.settings (key text primary key, value text not null);
create table if not exists private.bridge_keys (
  key_hash   text primary key,
  label      text,
  created_at timestamptz not null default now(),
  last_used  timestamptz
);
insert into private.settings values ('whatsapp_provider', 'openclaw')
  on conflict (key) do update set value = excluded.value;

-- Only call Meta when Meta is the provider.
create or replace function public._send_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'pending' and new.channel = 'whatsapp'
     and coalesce((select value from private.settings where key = 'whatsapp_provider'), 'meta') = 'meta' then
    perform net.http_post(
      url     := 'https://ndufsisstcfvorshepao.supabase.co/functions/v1/whatsapp-notify',
      body    := jsonb_build_object('id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return new;
end $$;

-- Is this the bridge's key? (Edge Function, service role only.)
create or replace function public.bridge_check(p_hash text) returns boolean
language sql security definer set search_path = public, private as $$
  with hit as (
    update private.bridge_keys set last_used = now() where key_hash = p_hash returning 1
  ) select exists (select 1 from hit)
$$;

-- Claim up to p_limit pending WhatsApp alerts for opted-in people with a phone.
-- A claim that was never acknowledged is retried after 5 minutes.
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
     order by n.created_at
     limit least(greatest(p_limit, 1), 50)
     for update skip locked
  )
  update public.notifications n set sent_at = now()
    from c, public.profiles p
   where n.id = c.id and p.id = n.profile_id
  returning n.id, p.phone, n.body, n.profile_id;
end $$;

create or replace function public.bridge_ack(p_id uuid, p_ok boolean, p_error text default null)
returns void language sql security definer set search_path = public as $$
  update public.notifications
     set status = case when p_ok then 'sent' else 'failed' end,
         sent_at = now(), error = case when p_ok then null else left(p_error, 1000) end
   where id = p_id and status = 'pending';
$$;

revoke all on function public.bridge_check(text), public.bridge_claim(int), public.bridge_ack(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.bridge_check(text), public.bridge_claim(int), public.bridge_ack(uuid, boolean, text)
  to service_role;

-- Onboarding: welcome message on WhatsApp when someone signs up with updates on.
create or replace function public._on_profile_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(new.id, null, 'welcome',
    case when new.role = 'worker' then
      'السلام علیکم ' || new.full_name || '! ترقیِ نسواں میں خوش آمدید۔' || E'\n' ||
      'نئے کام دیکھنے کے لیے "کام" لکھیں، اپنی رقم کے لیے "پیسے"، مدد کے لیے "مدد"۔' || E'\n\n' ||
      'Welcome to Tarkeeia Niswan! Reply "jobs" to see open work, "paisa" for your money, "help" for the menu.'
    else
      'Welcome to Tarkeeia Niswan, ' || coalesce(new.business_name, new.full_name) || '! ' ||
      'We will message you here when a worker accepts your job and when work is done. Reply "help" any time.'
    end);
  return new;
end $$;
revoke all on function public._on_profile_created() from public, anon, authenticated;

drop trigger if exists profiles_welcome on public.profiles;
create trigger profiles_welcome
  after insert on public.profiles
  for each row execute function public._on_profile_created();
