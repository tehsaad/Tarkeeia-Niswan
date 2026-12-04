-- WhatsApp integration
-- 1. Opt-in flag on profiles (no message is ever sent without it).
-- 2. A notifications outbox, filled by triggers when jobs / payouts change.
--    A Database Webhook on INSERT into notifications calls the
--    `whatsapp-notify` Edge Function, which sends the message.
-- 3. A log of inbound / outbound WhatsApp messages (service role only).

alter table public.profiles
  add column if not exists whatsapp_opt_in boolean not null default false;

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  job_id      uuid references public.jobs (id) on delete cascade,
  kind        text not null,
  body        text not null,
  channel     text not null default 'whatsapp',
  status      text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index notifications_profile_idx on public.notifications (profile_id, created_at desc);

create table public.whatsapp_messages (
  id          uuid primary key default gen_random_uuid(),
  direction   text not null check (direction in ('in', 'out')),
  phone       text not null,
  profile_id  uuid references public.profiles (id) on delete set null,
  body        text,
  wa_message_id text,
  created_at  timestamptz not null default now()
);

alter table public.notifications     enable row level security;
alter table public.whatsapp_messages enable row level security;
create policy "notifications: own" on public.notifications for select using (profile_id = auth.uid());
-- whatsapp_messages: no policies → only the service role (Edge Functions) can read/write.

-- Short code shown in WhatsApp so a worker can type "accept 3f9a2c".
create or replace function public.job_code(p_id uuid) returns text
language sql immutable as $$ select left(replace(p_id::text, '-', ''), 6) $$;

create or replace function public._notify(p_profile uuid, p_job uuid, p_kind text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_profile is null then return; end if;
  insert into public.notifications (profile_id, job_id, kind, body, status)
  select p_profile, p_job, p_kind, p_body,
         case when p.whatsapp_opt_in then 'pending' else 'skipped' end
    from public.profiles p where p.id = p_profile;
end $$;

-- ------------------------------------------------------------ job events
create or replace function public._on_job_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rs text := 'Rs ' || to_char(new.wage_pkr, 'FM999,999,999');
  code text := public.job_code(new.id);
  w record;
begin
  if tg_op = 'INSERT' then
    -- Tell opted-in workers in the same city who have this skill (max 50).
    for w in
      select id from public.profiles
       where role = 'worker' and whatsapp_opt_in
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
        'A worker accepted "' || new.title || '". Open the app and pay ' || rs ||
        ' into escrow so she can start.');
      perform public._notify(new.worker_id, new.id, 'job_assigned',
        'آپ نے کام لے لیا: ' || new.title || E'\n' ||
        'You took "' || new.title || '". Wait for the customer to pay into escrow before you start.');
    when 'funded' then
      perform public._notify(new.worker_id, new.id, 'job_funded',
        'رقم محفوظ ہے، آپ کام شروع کر سکتی ہیں۔' || E'\n' ||
        rs || ' is held safely for "' || new.title || '". You can start the work.' || E'\n' ||
        'When finished, reply "done ' || code || '".');
    when 'completed' then
      perform public._notify(new.customer_id, new.id, 'job_completed',
        'The worker says "' || new.title || '" is finished. Open the app to check and release payment.');
    when 'disputed' then
      perform public._notify(new.customer_id, new.id, 'job_disputed',
        'A problem was reported on "' || new.title || '". The money stays held until it is resolved.');
      perform public._notify(new.worker_id, new.id, 'job_disputed',
        'شکایت درج ہو گئی۔ رقم محفوظ رہے گی۔' || E'\n' ||
        'A problem was reported on "' || new.title || '". The money stays held until it is resolved.');
    when 'cancelled' then
      perform public._notify(new.worker_id, new.id, 'job_cancelled',
        'The customer cancelled "' || new.title || '".');
    else null;
  end case;
  return new;
end $$;

create trigger jobs_notify
  after insert or update of status on public.jobs
  for each row execute function public._on_job_change();

-- --------------------------------------------------------- payout ready
create or replace function public._on_payout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public._notify(new.worker_id, new.job_id, 'payout_ready',
      'آپ کی رقم Rs ' || new.amount_pkr || ' تیار ہے۔' || E'\n' ||
      'اپنا اصل شناختی کارڈ لے کر قریبی JazzCash یا Easypaisa ایجنٹ کے پاس جائیں۔' || E'\n' ||
      'حوالہ نمبر / Reference: ' || new.reference_code || E'\n' ||
      'Your Rs ' || new.amount_pkr || ' is ready. Take your original CNIC to a JazzCash or Easypaisa agent. ' ||
      'Pay only the official fee. Only you can collect it.');
  end if;
  return new;
end $$;

create trigger payouts_notify
  after insert on public.payouts
  for each row execute function public._on_payout();

revoke all on function public._notify(uuid, uuid, text, text) from public, anon, authenticated;

-- -------------------------------------------- actions from the WhatsApp bot
-- Called only by the whatsapp-webhook Edge Function (service role), after it
-- has matched the sender's WhatsApp number to a profile.
create or replace function public.wa_accept_job(p_worker uuid, p_code text) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  if not exists (select 1 from public.profiles where id = p_worker and role = 'worker') then
    raise exception 'Only workers can accept jobs';
  end if;
  update public.jobs set worker_id = p_worker, status = 'assigned', updated_at = now()
   where id = (select id from public.jobs where status = 'open' and public.job_code(id) = lower(p_code) limit 1)
     and status = 'open'
  returning * into r;
  if r.id is null then raise exception 'No open job with that code'; end if;
  return r;
end $$;

create or replace function public.wa_mark_done(p_worker uuid, p_code text) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  update public.jobs set status = 'completed', updated_at = now()
   where worker_id = p_worker and status = 'funded' and public.job_code(id) = lower(p_code)
  returning * into r;
  if r.id is null then raise exception 'No funded job of yours with that code'; end if;
  return r;
end $$;

revoke all on function public.wa_accept_job(uuid, text), public.wa_mark_done(uuid, text)
  from public, anon, authenticated;
grant execute on function public.wa_accept_job(uuid, text), public.wa_mark_done(uuid, text) to service_role;
