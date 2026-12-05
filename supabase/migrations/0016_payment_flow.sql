-- Payment flow: funding, work, release approval and payout are tracked separately.
--
-- Proposed production model: the buyer pays the agreed wage into a temporary
-- collection account. When the work is done and the buyer approves release,
-- the worker gets it in her own JazzCash wallet or collects cash at a
-- participating JazzCash shop.
--
-- No collection account and no verified provider integration exist yet, so
-- private.settings.payments_mode stays 'simulation'. In that mode:
--   * every funding record and payout is marked simulated = true;
--   * a buyer's "I have paid" only sets funding to 'reported' (Awaiting confirmation);
--   * only a backend confirmation sets it to 'held' (job 'funded'): the
--     service role (a future provider callback), an admin, or, for demo
--     accounts only, the demo simulator;
--   * payouts of real (non-demo) accounts never become Ready/Paid/Collected,
--     because no money exists to pay out. Demo payouts move only through the
--     clearly labelled simulator.
--
-- Job statuses keep their meaning for the app and the WhatsApp bot:
--   open → assigned → funded → completed → released (release approved) | disputed | cancelled
-- Funding:  escrow_transactions.status  reported → held → released | refunded | disputed | void
-- Payout:   payouts.status  pending → ready → collected   (cash at a JazzCash shop)
--                           pending → paid                (JazzCash wallet)
--                           on_hold (dispute) · cancelled (refund)
-- Every payment write locks the job row first, so concurrent requests run one
-- after another, and a retried request returns the current state instead of
-- failing or acting twice.

-- ---------------------------------------------------------------- settings
insert into private.settings (key, value) values ('payments_mode', 'simulation') on conflict (key) do nothing;

create or replace function private._payments_live() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from private.settings where key = 'payments_mode'), 'simulation') = 'live'
     and exists (select 1 from private.settings where key = 'collection_account')
$$;
create or replace function private._is_demo(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.demo_pairs where profile_id = p_profile)
$$;
revoke all on function private._payments_live(), private._is_demo(uuid) from public, anon, authenticated;
-- For RLS: answers only for the caller, so it reveals nothing about other accounts.
create or replace function public._i_am_demo() returns boolean
language sql stable security definer set search_path = '' as $$ select private._is_demo(auth.uid()) $$;
revoke all on function public._i_am_demo() from public, anon, authenticated;
grant execute on function public._i_am_demo() to authenticated;

-- ---------------------------------------------------------------- schema
-- Coarse area only (a neighbourhood or town), never a street address: no digits.
alter table public.profiles add column if not exists area text
  check (area is null or (length(area) between 2 and 40 and area !~ '[0-9]'));
alter table public.profiles add column if not exists discoverable boolean not null default true;
alter table public.profiles add column if not exists payout_method text not null default 'cnic_cash'
  check (payout_method in ('cnic_cash', 'mobile_wallet'));

alter table public.jobs add column if not exists area text
  check (area is null or (length(area) between 2 and 40 and area !~ '[0-9]'));
alter table public.jobs add column if not exists client_key uuid;
create unique index if not exists jobs_client_key_uq on public.jobs (customer_id, client_key) where client_key is not null;
create index if not exists jobs_open_city_idx on public.jobs (lower(city)) where status = 'open';

alter table public.escrow_transactions drop constraint if exists escrow_transactions_status_check;
alter table public.escrow_transactions add constraint escrow_transactions_status_check
  check (status in ('reported', 'held', 'released', 'refunded', 'disputed', 'void'));
alter table public.escrow_transactions alter column funded_at drop not null;
alter table public.escrow_transactions alter column funded_at drop default;
alter table public.escrow_transactions add column if not exists reported_at timestamptz;
alter table public.escrow_transactions add column if not exists confirmed_at timestamptz;
alter table public.escrow_transactions add column if not exists confirmed_by text
  check (confirmed_by in ('simulation', 'admin', 'provider'));
alter table public.escrow_transactions add column if not exists provider_ref text;
alter table public.escrow_transactions add column if not exists simulated boolean not null default true;
create unique index if not exists escrow_provider_ref_uq on public.escrow_transactions (provider_ref) where provider_ref is not null;

alter table public.payouts drop constraint if exists payouts_status_check;
alter table public.payouts add constraint payouts_status_check
  check (status in ('pending', 'ready', 'collected', 'paid', 'on_hold', 'cancelled'));
alter table public.payouts alter column status set default 'pending';
alter table public.payouts alter column reference_code drop not null;
alter table public.payouts add column if not exists simulated boolean not null default true;
alter table public.payouts add column if not exists ready_at timestamptz;
alter table public.payouts add column if not exists paid_at timestamptz;
alter table public.payouts add column if not exists confirmed_at timestamptz;
alter table public.payouts add column if not exists confirmed_by text
  check (confirmed_by in ('simulation', 'provider'));
alter table public.payouts add column if not exists provider_ref text;
alter table public.payouts add column if not exists held_from text check (held_from in ('pending', 'ready'));
alter table public.payouts add column if not exists updated_at timestamptz not null default now();
create unique index if not exists payouts_provider_ref_uq on public.payouts (provider_ref) where provider_ref is not null;
-- A wallet payout is never "collected", and a cash payout is never "paid".
alter table public.payouts drop constraint if exists payouts_route_status;
alter table public.payouts add constraint payouts_route_status check (
  (method = 'mobile_wallet' and status in ('pending', 'paid', 'on_hold', 'cancelled')) or
  (method = 'cnic_cash' and status in ('pending', 'ready', 'collected', 'on_hold', 'cancelled'))) not valid;

-- ---------------------------------------------------------------- legacy records
-- Before this migration every payment was simulated (no provider existed), so
-- legacy rows are marked simulated. Confirmed outcomes keep their status.
update public.escrow_transactions
   set reported_at = coalesce(reported_at, funded_at),
       confirmed_at = coalesce(confirmed_at, funded_at, settled_at, now()),
       confirmed_by = coalesce(confirmed_by, 'simulation'),
       simulated = true
 where confirmed_at is null;
update public.payouts
   set simulated = true,
       ready_at = coalesce(ready_at, created_at),
       confirmed_at = case when status = 'collected' then coalesce(confirmed_at, collected_at) else confirmed_at end,
       confirmed_by = case when status = 'collected' then coalesce(confirmed_by, 'simulation') else confirmed_by end
 where ready_at is null and status in ('ready', 'collected');
-- A real (non-demo) worker was never really "ready to collect": there was no money.
update public.payouts p set status = 'pending', ready_at = null
 where status = 'ready' and not private._is_demo(p.worker_id);
alter table public.payouts validate constraint payouts_route_status;

-- Agent shops for cash collection. Only verified shops guide real workers;
-- demo examples are visible to demo accounts only and say so.
create table if not exists public.payout_agents (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(name) between 2 and 120),
  city       text not null,
  area       text not null,
  landmark   text,
  verified   boolean not null default false,
  demo       boolean not null default false,
  source     text not null,
  checked_at timestamptz,
  check (not (verified and demo))
);
alter table public.payout_agents enable row level security;
revoke all on public.payout_agents from public, anon, authenticated;
grant select (id, name, city, area, landmark, verified, demo, checked_at) on public.payout_agents to authenticated;
drop policy if exists "agents: verified or demo example" on public.payout_agents;
create policy "agents: verified or demo example" on public.payout_agents for select to authenticated
  using ((verified and not demo) or (demo and (select public._i_am_demo())));
insert into public.payout_agents (name, city, area, landmark, demo, source)
select * from (values
  ('نمونہ دکان 1 (فرضی) · Example shop 1 (not real)', 'Lahore', 'Gulberg', 'Demo example, not a real shop', true, 'demo-seed'),
  ('نمونہ دکان 2 (فرضی) · Example shop 2 (not real)', 'Lahore', 'Model Town', 'Demo example, not a real shop', true, 'demo-seed'),
  ('نمونہ دکان 3 (فرضی) · Example shop 3 (not real)', 'Lahore', 'Johar Town', 'Demo example, not a real shop', true, 'demo-seed')
) v(name, city, area, landmark, demo, source)
where not exists (select 1 from public.payout_agents where source = 'demo-seed');

-- ---------------------------------------------------------------- grants (defence in depth)
-- All writes go through the functions below. Revoke table writes explicitly so
-- a fresh project with default privileges matches production.
revoke insert, update, delete, truncate on public.jobs, public.payouts, public.escrow_transactions,
  public.disputes, public.notifications, public.whatsapp_messages from anon, authenticated;
grant select (area) on public.jobs to authenticated;
grant select (area) on public.profiles to authenticated;
grant insert (area, discoverable), update (area, discoverable) on public.profiles to authenticated;
-- Funding: the provider reference stays server-side.
revoke select on public.escrow_transactions from authenticated;
grant select (id, job_id, amount_pkr, fee_pkr, status, funded_at, settled_at, reported_at, confirmed_at, confirmed_by, simulated)
  on public.escrow_transactions to authenticated;
revoke select on public.payouts from authenticated;
grant select (id, job_id, worker_id, amount_pkr, method, reference_code, status, created_at, collected_at,
  simulated, ready_at, paid_at, confirmed_at, confirmed_by, updated_at) on public.payouts to authenticated;

-- ---------------------------------------------------------------- helpers
create or replace function private._lock_job(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select * into j from public.jobs where id = p_job for update;
  if j.id is null then raise exception 'Job not found' using errcode = 'P0002'; end if;
  return j;
end $$;
revoke all on function private._lock_job(uuid) from public, anon, authenticated;

create or replace function private._funding_json(p_job uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('job_id', j.id, 'job_status', j.status, 'funding', e.status, 'simulated', coalesce(e.simulated, true),
         'reported_at', e.reported_at, 'confirmed_at', e.confirmed_at, 'confirmed_by', e.confirmed_by)
    from public.jobs j left join public.escrow_transactions e on e.job_id = j.id where j.id = p_job
$$;
create or replace function private._payout_json(p_payout uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('payout_id', p.id, 'job_id', p.job_id, 'payout', p.status, 'method', p.method,
         'simulated', p.simulated, 'ready_at', p.ready_at, 'paid_at', p.paid_at, 'collected_at', p.collected_at)
    from public.payouts p where p.id = p_payout
$$;
revoke all on function private._funding_json(uuid), private._payout_json(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- config for the apps
create or replace function public.payment_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'mode', case when private._payments_live() then 'live' else 'simulation' end,
    'demo', private._is_demo(auth.uid()),
    'collection', case when private._payments_live() and not private._is_demo(auth.uid())
                       then (select value::jsonb from private.settings where key = 'collection_account') end)
$$;

-- ---------------------------------------------------------------- funding
-- Buyer: "I have paid". Sets Awaiting confirmation; never marks the job funded.
create or replace function public.report_funding(p_job uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; e public.escrow_transactions; sim boolean;
begin
  j := private._lock_job(p_job);
  if j.customer_id is distinct from auth.uid() then raise exception 'Not your job' using errcode = '42501'; end if;
  select * into e from public.escrow_transactions where job_id = j.id;
  if e.id is not null and e.status in ('reported', 'held', 'released', 'disputed') then
    return private._funding_json(j.id);                       -- retry after a lost response
  end if;
  if j.status <> 'assigned' then raise exception 'Payment can be reported only after a worker accepts'; end if;
  sim := not private._payments_live() or private._is_demo(j.customer_id);
  insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr, status, reported_at, funded_at, simulated)
  values (j.id, j.wage_pkr, greatest(20, round(j.wage_pkr * 0.01)), 'reported', now(), null, sim)
  on conflict (job_id) do update set status = 'reported', reported_at = now(), funded_at = null,
    confirmed_at = null, confirmed_by = null, provider_ref = null, simulated = sim, amount_pkr = excluded.amount_pkr,
    fee_pkr = excluded.fee_pkr
  where public.escrow_transactions.status = 'void';
  return private._funding_json(j.id);
end $$;

-- Old clients call fund_escrow; it now only reports payment.
create or replace function public.fund_escrow(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  perform public.report_funding(p_job);
  select * into j from public.jobs where id = p_job;
  return j;
end $$;

-- The only way a job becomes funded.
create or replace function private._confirm_funding(p_job uuid, p_source text, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; e public.escrow_transactions;
begin
  if p_source not in ('simulation', 'admin', 'provider') then raise exception 'Unknown confirmation source'; end if;
  j := private._lock_job(p_job);
  select * into e from public.escrow_transactions where job_id = j.id for update;
  if e.id is null or e.status = 'void' then raise exception 'No payment has been reported for this job'; end if;
  if e.status <> 'reported' then
    if p_ref is not null and e.provider_ref is distinct from p_ref then
      raise exception 'Funding was already confirmed with a different reference';
    end if;
    return private._funding_json(j.id);                       -- duplicate confirmation
  end if;
  if j.status <> 'assigned' then raise exception 'Job is %; funding cannot be confirmed', j.status; end if;
  if p_source = 'provider' and e.simulated then raise exception 'A simulated payment cannot be confirmed by a provider'; end if;
  if p_source = 'simulation' and not private._is_demo(j.customer_id) then
    raise exception 'The simulator confirms demo payments only';
  end if;
  update public.escrow_transactions set status = 'held', confirmed_at = now(), funded_at = now(),
         confirmed_by = p_source, provider_ref = p_ref where id = e.id;
  update public.jobs set status = 'funded', updated_at = now() where id = j.id;
  return private._funding_json(j.id);
end $$;
revoke all on function private._confirm_funding(uuid, text, text) from public, anon, authenticated;

create or replace function public.confirm_funding(p_job uuid, p_source text, p_ref text default null) returns jsonb
language sql security definer set search_path = '' as $$ select private._confirm_funding(p_job, p_source, p_ref) $$;

create or replace function public.admin_confirm_funding(p_job uuid, p_ref text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public._is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if private._payments_live() and p_ref is null then raise exception 'Enter the bank or provider reference'; end if;
  return private._confirm_funding(p_job, 'admin', p_ref);
end $$;

-- ---------------------------------------------------------------- work
create or replace function public.accept_job(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = 'public' as $$
declare r public.jobs;
begin
  if public._my_role() is distinct from 'worker' then raise exception 'Only workers can accept jobs'; end if;
  update public.jobs set worker_id = auth.uid(), status = 'assigned', updated_at = now()
   where id = p_job and status = 'open'
     and public._demo_pair(customer_id) is not distinct from public._demo_pair(auth.uid())
  returning * into r;
  if r.id is null then
    select * into r from public.jobs where id = p_job and worker_id = auth.uid() and status <> 'cancelled';
    if r.id is not null then return r; end if;                -- retry after a lost response
    raise exception 'Job is no longer open';
  end if;
  return r;
end $$;

create or replace function public.mark_completed(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = 'public' as $$
declare r public.jobs;
begin
  update public.jobs set status = 'completed', updated_at = now()
   where id = p_job and worker_id = auth.uid() and status = 'funded'
  returning * into r;
  if r.id is null then
    select * into r from public.jobs where id = p_job and worker_id = auth.uid() and status in ('completed', 'released');
    if r.id is not null then return r; end if;
    raise exception 'Job cannot be marked completed now';
  end if;
  return r;
end $$;

create or replace function public.cancel_job(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  j := private._lock_job(p_job);
  if j.customer_id is distinct from auth.uid() then raise exception 'Not your job' using errcode = '42501'; end if;
  if j.status = 'cancelled' then return j; end if;
  if j.status not in ('open', 'assigned') then raise exception 'Job cannot be cancelled now'; end if;
  -- A reported but unconfirmed payment is void; a confirmed one would mean the job is funded.
  update public.escrow_transactions set status = 'void', settled_at = now() where job_id = j.id and status = 'reported';
  update public.jobs set status = 'cancelled', updated_at = now() where id = j.id returning * into j;
  return j;
end $$;

-- ---------------------------------------------------------------- release approval
create or replace function public.approve_release(p_job uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; e public.escrow_transactions; p public.payouts; m text;
begin
  j := private._lock_job(p_job);
  if j.customer_id is distinct from auth.uid() then raise exception 'Not your job' using errcode = '42501'; end if;
  if j.status = 'released' then
    select * into p from public.payouts where job_id = j.id;
    return private._payout_json(p.id);                        -- retry after a lost response
  end if;
  if j.status <> 'completed' then raise exception 'Release can be approved only after the work is marked done'; end if;
  select * into e from public.escrow_transactions where job_id = j.id for update;
  if e.status is distinct from 'held' then raise exception 'Funding is not confirmed'; end if;
  select payout_method into m from public.profiles where id = j.worker_id;
  update public.escrow_transactions set status = 'released', settled_at = now() where id = e.id;
  update public.jobs set status = 'released', updated_at = now() where id = j.id;
  insert into public.payouts (job_id, worker_id, amount_pkr, method, status, simulated)
  values (j.id, j.worker_id, j.wage_pkr, coalesce(m, 'cnic_cash'), 'pending', e.simulated)
  on conflict (job_id) do nothing;
  select * into p from public.payouts where job_id = j.id;
  return private._payout_json(p.id);
end $$;

create or replace function public.release_payment(p_job uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare p public.payouts;
begin
  perform public.approve_release(p_job);
  select * into p from public.payouts where job_id = p_job;
  return p;
end $$;

-- ---------------------------------------------------------------- payout route
-- The worker's choice: her JazzCash wallet (needs her WhatsApp-verified number)
-- or cash at a JazzCash shop with her CNIC. It can change until the payout is sent.
create or replace function public.set_payout_method(p_method text, p_payout uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; p public.payouts; j public.jobs; jid uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if me.id is null or me.role <> 'worker' then raise exception 'Only workers choose how they are paid' using errcode = '42501'; end if;
  if p_method not in ('cnic_cash', 'mobile_wallet') then raise exception 'Choose wallet or cash'; end if;
  if p_method = 'mobile_wallet' and not me.phone_verified and not private._is_demo(me.id) then
    raise exception 'Wallet payouts need your mobile number verified with a WhatsApp PIN';
  end if;
  update public.profiles set payout_method = p_method where id = me.id;
  if p_payout is not null then
    select job_id into jid from public.payouts where id = p_payout and worker_id = me.id;
    if jid is null then raise exception 'Payout not found' using errcode = '42501'; end if;
    j := private._lock_job(jid);
    select * into p from public.payouts where id = p_payout for update;
    if p.method <> p_method then
      if p.status not in ('pending', 'on_hold') or (p.status = 'on_hold' and p.held_from <> 'pending') then
        raise exception 'This payout has already been sent; the method cannot change';
      end if;
      update public.payouts set method = p_method, updated_at = now() where id = p.id;
    end if;
    return private._payout_json(p.id);
  end if;
  return jsonb_build_object('payout_method', p_method);
end $$;

-- Backend payout steps. Cash: pending → ready → collected. Wallet: pending → paid.
create or replace function private._advance_payout(p_payout uuid, p_to text, p_source text, p_ref text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.payouts; j public.jobs; jid uuid;
begin
  if p_source not in ('simulation', 'provider') then raise exception 'Unknown confirmation source'; end if;
  select job_id into jid from public.payouts where id = p_payout;
  if jid is null then raise exception 'Payout not found'; end if;
  j := private._lock_job(jid);
  select * into p from public.payouts where id = p_payout for update;
  if p.status = p_to then
    if p_ref is not null and p.provider_ref is distinct from p_ref and p_to <> 'ready' then
      raise exception 'Payout was already confirmed with a different reference';
    end if;
    return private._payout_json(p.id);                        -- duplicate confirmation
  end if;
  if j.status = 'disputed' or p.status = 'on_hold' then raise exception 'Payout is on hold because of a dispute'; end if;
  if p.status in ('paid', 'collected', 'cancelled') then raise exception 'Payout is already %', p.status; end if;
  if p_source = 'simulation' and not private._is_demo(p.worker_id) then
    raise exception 'The simulator handles demo payouts only';
  end if;
  if p_source = 'provider' and p.simulated then raise exception 'A simulated payout cannot be confirmed by a provider'; end if;
  if p.method = 'cnic_cash' and p.status = 'pending' and p_to = 'ready' then
    update public.payouts set status = 'ready', ready_at = now(), updated_at = now(),
           reference_code = coalesce(p_ref, public._payout_ref()) where id = p.id;
  elsif p.method = 'cnic_cash' and p.status = 'ready' and p_to = 'collected' then
    update public.payouts set status = 'collected', collected_at = now(), confirmed_at = now(), confirmed_by = p_source,
           provider_ref = p_ref, updated_at = now() where id = p.id;
  elsif p.method = 'mobile_wallet' and p.status = 'pending' and p_to = 'paid' then
    update public.payouts set status = 'paid', paid_at = now(), confirmed_at = now(), confirmed_by = p_source,
           provider_ref = p_ref, updated_at = now() where id = p.id;
  else
    raise exception 'A % payout cannot go from % to %', p.method, p.status, p_to;
  end if;
  return private._payout_json(p.id);
end $$;
revoke all on function private._advance_payout(uuid, text, text, text) from public, anon, authenticated;

create or replace function public.confirm_payout(p_payout uuid, p_to text, p_ref text default null) returns jsonb
language sql security definer set search_path = '' as $$ select private._advance_payout(p_payout, p_to, 'provider', p_ref) $$;

-- Demo simulator: plays the bank and JazzCash for demo accounts only.
create or replace function public.demo_simulate(p_job uuid, p_step text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; pid uuid;
begin
  if not private._is_demo(auth.uid()) then raise exception 'The simulator is for demo accounts only' using errcode = '42501'; end if;
  select * into j from public.jobs where id = p_job;
  if j.id is null or (j.customer_id is distinct from auth.uid() and j.worker_id is distinct from auth.uid()) then
    raise exception 'Not your job' using errcode = '42501';
  end if;
  if p_step = 'confirm_funding' then return private._confirm_funding(p_job, 'simulation', null); end if;
  select id into pid from public.payouts where job_id = p_job;
  if pid is null then raise exception 'No payout yet'; end if;
  if p_step = 'payout_ready' then return private._advance_payout(pid, 'ready', 'simulation', null); end if;
  if p_step = 'payout_collected' then return private._advance_payout(pid, 'collected', 'simulation', null); end if;
  if p_step = 'payout_paid' then return private._advance_payout(pid, 'paid', 'simulation', null); end if;
  raise exception 'Unknown step';
end $$;

-- Old clients: "The agent paid me (demo)".
create or replace function public.simulate_cash_collected(p_payout uuid) returns public.payouts
language plpgsql security definer set search_path = '' as $$
declare p public.payouts;
begin
  if not private._is_demo(auth.uid()) then
    raise exception 'Pilot: payouts are simulated and cannot be collected yet';
  end if;
  select * into p from public.payouts where id = p_payout and worker_id = auth.uid();
  if p.id is null then raise exception 'Payout not found'; end if;
  perform private._advance_payout(p_payout, 'collected', 'simulation', null);
  select * into p from public.payouts where id = p_payout;
  return p;
end $$;

-- ---------------------------------------------------------------- disputes
-- A dispute pauses the money while it can still be stopped: before release, or
-- after release approval while the payout is pending or ready to collect.
create or replace function public.raise_dispute(p_job uuid, p_reason text) returns public.disputes
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; d public.disputes; p public.payouts;
begin
  if length(trim(coalesce(p_reason, ''))) not between 3 and 1000 then
    raise exception 'Say in a few words what went wrong';
  end if;
  j := private._lock_job(p_job);
  if auth.uid() is null or (j.customer_id is distinct from auth.uid() and j.worker_id is distinct from auth.uid()) then
    raise exception 'Not your job' using errcode = '42501';
  end if;
  if j.status = 'disputed' then
    select * into d from public.disputes where job_id = j.id and status = 'open';
    if d.id is not null then return d; end if;                -- retry after a lost response
  end if;
  if j.status in ('funded', 'completed') then
    update public.escrow_transactions set status = 'disputed' where job_id = j.id and status = 'held';
  elsif j.status = 'released' then
    select * into p from public.payouts where job_id = j.id for update;
    if p.status in ('paid', 'collected') then
      raise exception 'This payment is already complete and cannot be stopped. Our team can still help.';
    end if;
    if p.status not in ('pending', 'ready') then raise exception 'Dispute cannot be raised now'; end if;
    update public.payouts set held_from = status, status = 'on_hold', updated_at = now() where id = p.id;
    update public.escrow_transactions set status = 'disputed' where job_id = j.id and status = 'released';
  else
    raise exception 'Dispute cannot be raised now';
  end if;
  update public.jobs set status = 'disputed', updated_at = now() where id = j.id;
  insert into public.disputes (job_id, raised_by, reason) values (j.id, auth.uid(), trim(p_reason)) returning * into d;
  return d;
end $$;

create or replace function public.admin_resolve_dispute(p_job uuid, p_release boolean) returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare j public.jobs; p public.payouts; e public.escrow_transactions; m text;
begin
  if not public._is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  j := private._lock_job(p_job);
  if j.status <> 'disputed' then raise exception 'No open dispute on this job'; end if;
  select * into p from public.payouts where job_id = j.id for update;
  select * into e from public.escrow_transactions where job_id = j.id for update;
  if p_release then
    update public.escrow_transactions set status = 'released', settled_at = now() where id = e.id;
    if p.id is not null then
      update public.payouts set status = coalesce(held_from, 'pending'), held_from = null, updated_at = now() where id = p.id;
    else
      select payout_method into m from public.profiles where id = j.worker_id;
      insert into public.payouts (job_id, worker_id, amount_pkr, method, status, simulated)
      values (j.id, j.worker_id, j.wage_pkr, coalesce(m, 'cnic_cash'), 'pending', coalesce(e.simulated, true))
      on conflict (job_id) do nothing;
    end if;
    update public.jobs set status = 'released', updated_at = now() where id = j.id returning * into j;
  else
    update public.escrow_transactions set status = 'refunded', settled_at = now() where id = e.id;
    update public.payouts set status = 'cancelled', held_from = null, updated_at = now() where id = p.id;
    update public.jobs set status = 'cancelled', updated_at = now() where id = j.id returning * into j;
  end if;
  update public.disputes set status = 'resolved' where job_id = j.id and status = 'open';
  return j;
end $$;

-- ---------------------------------------------------------------- reads for both apps
-- Payment state of my jobs, safe for both sides: no reference numbers here.
create or replace function public.my_job_payments()
returns table (job_id uuid, funding text, funding_simulated boolean, reported_at timestamptz, funding_confirmed_at timestamptz,
               payout_id uuid, payout text, payout_method text, payout_simulated boolean, approved_at timestamptz,
               ready_at timestamptz, paid_at timestamptz, collected_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select j.id, e.status, e.simulated, e.reported_at, e.confirmed_at,
         p.id, p.status, p.method, p.simulated, p.created_at, p.ready_at, p.paid_at, p.collected_at
    from public.jobs j
    left join public.escrow_transactions e on e.job_id = j.id
    left join public.payouts p on p.job_id = j.id
   where j.customer_id = auth.uid() or j.worker_id = auth.uid()
$$;

-- ---------------------------------------------------------------- jobs: post with idempotency key and area
drop function if exists public.post_job(text, text, text, text, integer, date);
create or replace function public.post_job(p_title text, p_description text, p_category text, p_city text, p_wage_pkr integer,
  p_scheduled_on date default null, p_area text default null, p_client_key uuid default null) returns public.jobs
language plpgsql security definer set search_path = 'public' as $$
declare r public.jobs; a text := nullif(trim(coalesce(p_area, '')), '');
begin
  if public._my_role() is distinct from 'customer' then raise exception 'Only customers can post jobs'; end if;
  if p_client_key is not null then
    select * into r from public.jobs where customer_id = auth.uid() and client_key = p_client_key;
    if r.id is not null then return r; end if;                -- retry after a lost response
  end if;
  if length(coalesce(p_description, '')) > 2000 then raise exception 'Description is too long'; end if;
  if length(trim(coalesce(p_city, ''))) not between 2 and 80 then raise exception 'Enter a city'; end if;
  if a is not null and (length(a) > 40 or a ~ '[0-9]') then raise exception 'Area: a neighbourhood name only, no house number'; end if;
  if p_category is null or p_category <> all (array['Cleaning','Cooking','Tailoring','Embroidery','Childcare','Beauty','Tutoring','Other']) then
    raise exception 'Unknown category';
  end if;
  if p_scheduled_on is not null and p_scheduled_on < current_date then raise exception 'The date has passed'; end if;
  insert into public.jobs (customer_id, title, description, category, city, area, wage_pkr, scheduled_on, client_key)
  values (auth.uid(), trim(p_title), p_description, p_category, trim(p_city), a, p_wage_pkr, p_scheduled_on, p_client_key)
  on conflict (customer_id, client_key) where client_key is not null do nothing
  returning * into r;
  if r.id is null then select * into r from public.jobs where customer_id = auth.uid() and client_key = p_client_key; end if;
  return r;
end $$;

-- ---------------------------------------------------------------- nearby matching
-- Worker → jobs. City (hers, or one she picks), ranked by same area and her skills.
-- No buyer details are returned; the exact place is agreed after acceptance.
create or replace function public.nearby_jobs(p_city text default null, p_area text default null)
returns table (id uuid, title text, description text, category text, city text, area text, wage_pkr integer,
               scheduled_on date, created_at timestamptz, same_area boolean, skill_match boolean)
language sql stable security definer set search_path = '' as $$
  with me as (
    select w.id, w.skills, coalesce(nullif(trim(p_city), ''), w.city) as city,
           coalesce(nullif(trim(p_area), ''), w.area) as area
      from public.profiles w where w.id = auth.uid() and w.role = 'worker'
  )
  select j.id, j.title, j.description, j.category, j.city, j.area, j.wage_pkr, j.scheduled_on, j.created_at,
         (j.area is not null and lower(j.area) = lower(coalesce(me.area, ''))) as same_area,
         (j.category = any (me.skills)) as skill_match
    from public.jobs j, me
   where j.status = 'open' and lower(j.city) = lower(coalesce(me.city, ''))
     and public._same_demo_scope(j.customer_id)
   order by same_area desc, skill_match desc, j.created_at desc
   limit 50
$$;

-- Buyer → workers. First name, skills, coarse area and a count of finished jobs:
-- never a phone number, CNIC or address. Workers can switch off being listed.
create or replace function public.find_workers(p_city text default null, p_area text default null, p_skill text default null)
returns table (id uuid, first_name text, skills text[], city text, area text, verified boolean, jobs_done integer,
               same_area boolean)
language sql stable security definer set search_path = '' as $$
  with me as (
    select c.id, coalesce(nullif(trim(p_city), ''), c.city) as city, coalesce(nullif(trim(p_area), ''), c.area) as area
      from public.profiles c where c.id = auth.uid() and c.role = 'customer'
  )
  select w.id, split_part(w.full_name, ' ', 1), w.skills, w.city, w.area, w.verified,
         (select count(*)::int from public.jobs d where d.worker_id = w.id and d.status = 'released'),
         (w.area is not null and lower(w.area) = lower(coalesce(me.area, '')))
    from public.profiles w, me
   where w.role = 'worker' and w.discoverable and lower(w.city) = lower(coalesce(me.city, ''))
     and (nullif(p_skill, '') is null or p_skill = any (w.skills))
     and public._same_demo_scope(w.id)
   order by 8 desc, w.verified desc, 7 desc
   limit 30
$$;

-- WhatsApp "jobs": same rules, nearest area first.
create or replace function public.wa_open_jobs(p_worker uuid)
returns table (id uuid, title text, category text, city text, wage_pkr integer)
language sql stable security definer set search_path = 'public' as $$
  select j.id, j.title, j.category, j.city, j.wage_pkr
    from public.jobs j, public.profiles w
   where w.id = p_worker and w.role = 'worker' and j.status = 'open'
     and (w.city is null or lower(j.city) = lower(w.city))
     and public._demo_pair(j.customer_id) is not distinct from public._demo_pair(p_worker)
   order by (j.area is not null and lower(j.area) = lower(coalesce(w.area, ''))) desc,
            (j.category = any (w.skills)) desc, j.created_at desc limit 5
$$;

-- ---------------------------------------------------------------- notifications
create or replace function public._on_job_change() returns trigger
language plpgsql security definer set search_path = 'public' as $$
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
        'نیا کام: ' || new.title || ' · ' || rs || ' · ' || new.city || coalesce(' · ' || new.area, '') || E'\n' ||
        'New job: ' || new.title || ' · ' || rs || E'\n' ||
        'Reply "accept ' || code || '" to take it.');
    end loop;
    return new;
  end if;
  if new.status is not distinct from old.status then return new; end if;
  case new.status
    when 'assigned' then
      perform public._notify(new.customer_id, new.id, 'job_assigned',
        'A worker accepted "' || new.title || '". Next: pay the agreed wage of ' || rs || ' in the app (simulated in the pilot).' || pilot);
      perform public._notify(new.worker_id, new.id, 'job_assigned',
        'آپ نے کام لے لیا: ' || new.title || ' · ' || rs || E'\n' ||
        'You took "' || new.title || '". Do not start until the app says the payment is confirmed.' || pilot);
    when 'funded' then
      perform public._notify(new.worker_id, new.id, 'job_funded',
        'رقم کی تصدیق ہو گئی (فرضی)۔ اب کام شروع کر سکتی ہیں۔' || E'\n' ||
        'Payment of ' || rs || ' confirmed (simulated) for "' || new.title || '". You can start.' || E'\n' ||
        'When finished, reply "done ' || code || '".' || pilot);
    when 'completed' then
      perform public._notify(new.customer_id, new.id, 'job_completed',
        'The worker says "' || new.title || '" is finished. Check it, then approve release in the app.' || pilot);
    when 'released' then
      perform public._notify(new.worker_id, new.id, 'job_released',
        'گاہک نے ' || rs || ' جاری کرنے کی منظوری دی۔ رقم ابھی بھیجی نہیں گئی۔' || E'\n' ||
        'The customer approved release of ' || rs || '. It has not been sent yet; see "Money" in the app.' || pilot);
    when 'disputed' then
      perform public._notify(new.customer_id, new.id, 'job_disputed',
        'A problem was reported on "' || new.title || '". The money is paused. Our team will contact you.' || pilot);
      perform public._notify(new.worker_id, new.id, 'job_disputed',
        'شکایت درج ہو گئی۔ رقم روک دی گئی ہے۔' || E'\n' ||
        'A problem was reported on "' || new.title || '". The money is paused. Our team will contact you.' || pilot);
    when 'cancelled' then
      perform public._notify(new.worker_id, new.id, 'job_cancelled', 'The customer cancelled "' || new.title || '".');
    else null;
  end case;
  return new;
end $$;

create or replace function public._on_funding() returns trigger
language plpgsql security definer set search_path = 'public' as $$
declare j public.jobs;
begin
  if new.status = 'reported' and (tg_op = 'INSERT' or old.status is distinct from 'reported') then
    select * into j from public.jobs where id = new.job_id;
    perform public._notify(j.worker_id, j.id, 'funding_reported',
      'گاہک کہتا ہے رقم جمع ہو گئی۔ تصدیق کا انتظار ہے، ابھی کام شروع نہ کریں۔' || E'\n' ||
      'The customer says they paid for "' || j.title || '". Awaiting confirmation: do not start yet.' ||
      case when new.simulated then E'\n' || 'Pilot: simulated, no real money.' else '' end);
  end if;
  return new;
end $$;
revoke all on function public._on_funding() from public, anon, authenticated;
drop trigger if exists escrow_notify on public.escrow_transactions;
create trigger escrow_notify after insert or update of status on public.escrow_transactions
  for each row execute function public._on_funding();

create or replace function public._on_payout() returns trigger
language plpgsql security definer set search_path = 'public' as $$
declare
  amt text := 'Rs ' || to_char(new.amount_pkr, 'FM999,999,999');
  sim text := case when new.simulated then E'\n' || 'پائلٹ: فرضی ادائیگی۔ کسی ایجنٹ کے پاس نہ جائیں۔ / Pilot: simulated payout. Do not go to an agent.' else '' end;
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then return new; end if;
  -- A new pending payout is announced by the job's "released" message.
  if new.status = 'ready' then
    perform public._notify(new.worker_id, new.job_id, 'payout_ready',
      'آپ کی ' || amt || ' نقد وصولی کے لیے تیار ہے۔ حوالہ نمبر ایپ میں ہے۔' || E'\n' ||
      'Your ' || amt || ' is ready to collect in cash. The reference number is in the app.' || sim);
  elsif new.status = 'paid' then
    perform public._notify(new.worker_id, new.job_id, 'payout_paid',
      amt || ' آپ کے جاز کیش والٹ میں بھیج دیے گئے۔ / ' || amt || ' was sent to your JazzCash wallet.' || sim);
  elsif new.status = 'collected' then
    perform public._notify(new.worker_id, new.job_id, 'payout_collected',
      amt || ' وصول ہو گئے۔ / ' || amt || ' collected.' || sim);
  elsif new.status = 'on_hold' then
    perform public._notify(new.worker_id, new.job_id, 'payout_on_hold',
      'شکایت کی وجہ سے آپ کی ادائیگی روکی گئی ہے۔ / Your payout is paused because of a dispute.' || sim);
  end if;
  return new;
end $$;
drop trigger if exists payouts_notify on public.payouts;
create trigger payouts_notify after insert or update of status on public.payouts
  for each row execute function public._on_payout();

-- ---------------------------------------------------------------- demo seed
-- Demo pairs: an area for matching, and a finished job whose simulated cash
-- payout is ready to collect.
create or replace function public.demo_seed(p_pair uuid, p_worker uuid, p_business uuid, p_city text)
returns void language plpgsql security definer set search_path = public, private as $$
declare j uuid;
begin
  insert into private.demo_pairs (profile_id, pair, side)
  values (p_worker, p_pair, 'worker'), (p_business, p_pair, 'business');
  update public.profiles set area = 'Gulberg' where id in (p_worker, p_business);
  insert into public.jobs (customer_id, title, description, category, city, area, wage_pkr, scheduled_on) values
    (p_business, 'مٹھائی کے 200 ڈبے پیک کرنا · Pack 200 sweet boxes', 'Packing for a wedding order at the shop. Tea and lunch provided.', 'Other', p_city, 'Gulberg', 2500, current_date + 1),
    (p_business, '30 اسکول یونیفارم کی سلائی · Stitch 30 school uniforms', 'Shirts are cut; stitching and buttons only. Work from home.', 'Tailoring', p_city, 'Model Town', 6000, current_date + 3);
  insert into public.jobs (customer_id, worker_id, title, description, category, city, area, wage_pkr, status, scheduled_on)
  values (p_business, p_worker, 'عید آرڈرز کے لیے کچن میں مدد · Kitchen help for Eid orders', 'Two days of kitchen help.', 'Cooking', p_city, 'Gulberg', 3000, 'released', current_date - 2)
  returning id into j;
  insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr, status, reported_at, funded_at, confirmed_at, confirmed_by, settled_at, simulated)
  values (j, 3000, 30, 'released', now() - interval '2 days', now() - interval '2 days', now() - interval '2 days', 'simulation', now(), true);
  insert into public.payouts (job_id, worker_id, amount_pkr, method, status, reference_code, ready_at, simulated)
  values (j, p_worker, 3000, 'cnic_cash', 'ready', public._payout_ref(), now(), true);
end $$;

-- ---------------------------------------------------------------- admin view
create or replace function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = 'public' as $$
begin
  if not public._is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'mode', case when private._payments_live() then 'live' else 'simulation' end,
    'stages', (select jsonb_object_agg(s::text, coalesce(c, 0)) from unnest(enum_range(null::public.job_status)) s
                 left join (select status, count(*) c from public.jobs group by status) j on j.status = s),
    'collected', (select count(*) from public.payouts where status in ('collected', 'paid')),
    'escrow_held', (select jsonb_build_object('amount', coalesce(sum(amount_pkr), 0), 'jobs', count(*))
                      from public.escrow_transactions where status in ('held', 'disputed')),
    'payouts_ready', (select jsonb_build_object('amount', coalesce(sum(amount_pkr), 0), 'count', count(*),
                        'stale', count(*) filter (where created_at < now() - interval '7 days'))
                        from public.payouts where status in ('pending', 'ready')),
    'funding_reported', coalesce((select jsonb_agg(x order by x->>'reported_at') from (
        select jsonb_build_object('job_id', j.id, 'title', j.title, 'city', j.city, 'amount', j.wage_pkr,
               'reported_at', e.reported_at, 'simulated', e.simulated) x
          from public.escrow_transactions e join public.jobs j on j.id = e.job_id
         where e.status = 'reported' and not private._is_demo(j.customer_id) limit 20) t), '[]'),
    'disputes', coalesce((select jsonb_agg(x order by x->>'created_at') from (
        select jsonb_build_object('job_id', j.id, 'title', j.title, 'city', j.city, 'amount', j.wage_pkr,
               'reason', d.reason, 'created_at', d.created_at,
               'raised_by', case when d.raised_by = j.customer_id then 'customer' else 'worker' end) x
          from public.disputes d join public.jobs j on j.id = d.job_id
         where d.status = 'open' and j.status = 'disputed' limit 20) t), '[]'),
    'unverified', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'city', city,
               'skills', skills, 'cnic_last4', cnic_last4, 'created_at', created_at) order by created_at)
          from (select * from public.profiles where role = 'worker' and not verified order by created_at limit 20) p), '[]'),
    'payouts', coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('name', w.full_name, 'city', w.city, 'amount', p.amount_pkr,
               'method', p.method, 'status', p.status, 'simulated', p.simulated, 'created_at', p.created_at) x
          from public.payouts p join public.profiles w on w.id = p.worker_id
         order by p.created_at desc limit 10) t), '[]')
  );
end $$;

-- ---------------------------------------------------------------- function grants
revoke all on function
  public.payment_config(), public.report_funding(uuid), public.fund_escrow(uuid), public.confirm_funding(uuid, text, text),
  public.admin_confirm_funding(uuid, text), public.accept_job(uuid), public.mark_completed(uuid), public.cancel_job(uuid),
  public.approve_release(uuid), public.release_payment(uuid), public.set_payout_method(text, uuid),
  public.confirm_payout(uuid, text, text), public.demo_simulate(uuid, text), public.simulate_cash_collected(uuid),
  public.raise_dispute(uuid, text), public.admin_resolve_dispute(uuid, boolean), public.my_job_payments(),
  public.post_job(text, text, text, text, integer, date, text, uuid), public.nearby_jobs(text, text),
  public.find_workers(text, text, text), public.wa_open_jobs(uuid), public._on_job_change(), public._on_payout(),
  public.demo_seed(uuid, uuid, uuid, text), public.admin_overview()
  from public, anon, authenticated;
grant execute on function
  public.payment_config(), public.report_funding(uuid), public.fund_escrow(uuid), public.admin_confirm_funding(uuid, text),
  public.accept_job(uuid), public.mark_completed(uuid), public.cancel_job(uuid), public.approve_release(uuid),
  public.release_payment(uuid), public.set_payout_method(text, uuid), public.demo_simulate(uuid, text),
  public.simulate_cash_collected(uuid), public.raise_dispute(uuid, text), public.admin_resolve_dispute(uuid, boolean),
  public.my_job_payments(), public.post_job(text, text, text, text, integer, date, text, uuid), public.nearby_jobs(text, text),
  public.find_workers(text, text, text), public.admin_overview()
  to authenticated;
grant execute on function public.confirm_funding(uuid, text, text), public.confirm_payout(uuid, text, text),
  public.wa_open_jobs(uuid), public.demo_seed(uuid, uuid, uuid, text) to service_role;
