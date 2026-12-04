-- Tarkeeia Niswan MVP schema
-- Customers post jobs and fund them into a (simulated) escrow.
-- Workers accept jobs, mark them done, and collect cash against their CNIC.
-- Every state change goes through a SECURITY DEFINER function so that the
-- rules below hold no matter what the client sends.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- profiles
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  role         text not null check (role in ('worker', 'customer')),
  full_name    text not null,
  phone        text not null,
  city         text,
  skills       text[] not null default '{}',
  -- Only the last 4 digits are kept in the app. The full CNIC is handled by
  -- the licensed payout partner, never stored here.
  cnic_last4   text check (cnic_last4 ~ '^[0-9]{4}$'),
  language     text not null default 'ur' check (language in ('ur', 'en', 'pa', 'sd', 'ps')),
  created_at   timestamptz not null default now()
);

-- -------------------------------------------------------------------- jobs
create type public.job_status as enum (
  'open',       -- posted, waiting for a worker
  'assigned',   -- a worker accepted, customer must fund escrow
  'funded',     -- money held in escrow, work can start
  'completed',  -- worker says the work is done
  'released',   -- customer confirmed, payout ready for cash collection
  'disputed',
  'cancelled'
);

create table public.jobs (
  id           uuid primary key default gen_random_uuid(),
  customer_id  uuid not null references public.profiles (id),
  worker_id    uuid references public.profiles (id),
  title        text not null check (length(title) between 3 and 120),
  description  text,
  category     text not null,
  city         text not null,
  wage_pkr     integer not null check (wage_pkr between 100 and 500000),
  status       public.job_status not null default 'open',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index jobs_status_idx on public.jobs (status);
create index jobs_customer_idx on public.jobs (customer_id);
create index jobs_worker_idx on public.jobs (worker_id);

-- ----------------------------------------------------------------- escrow
-- SIMULATION: in production a licensed bank / EMI holds these funds.
create table public.escrow_transactions (
  id           uuid primary key default gen_random_uuid(),
  job_id       uuid not null unique references public.jobs (id) on delete cascade,
  amount_pkr   integer not null,
  -- Transfer fee is paid by the customer, so the worker gets her full wage.
  fee_pkr      integer not null default 0,
  status       text not null default 'held' check (status in ('held', 'released', 'refunded', 'disputed')),
  funded_at    timestamptz not null default now(),
  settled_at   timestamptz
);

-- ---------------------------------------------------------------- payouts
-- SIMULATION of CNIC-based over-the-counter cash collection.
create table public.payouts (
  id              uuid primary key default gen_random_uuid(),
  job_id          uuid not null unique references public.jobs (id) on delete cascade,
  worker_id       uuid not null references public.profiles (id),
  amount_pkr      integer not null,
  method          text not null default 'cnic_cash' check (method in ('cnic_cash', 'mobile_wallet')),
  reference_code  text not null,
  status          text not null default 'ready' check (status in ('ready', 'collected')),
  created_at      timestamptz not null default now(),
  collected_at    timestamptz
);

-- --------------------------------------------------------------- disputes
create table public.disputes (
  id          uuid primary key default gen_random_uuid(),
  job_id      uuid not null references public.jobs (id) on delete cascade,
  raised_by   uuid not null references public.profiles (id),
  reason      text not null,
  status      text not null default 'open' check (status in ('open', 'resolved')),
  created_at  timestamptz not null default now()
);

-- ===================================================================== RLS
-- SECURITY DEFINER so policies can check the caller's role without
-- recursing through the profiles policies.
create or replace function public._my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

alter table public.profiles            enable row level security;
alter table public.jobs                enable row level security;
alter table public.escrow_transactions enable row level security;
alter table public.payouts             enable row level security;
alter table public.disputes            enable row level security;

create policy "own profile: read"   on public.profiles for select using (id = auth.uid());
create policy "own profile: insert" on public.profiles for insert with check (id = auth.uid());
create policy "own profile: update" on public.profiles for update using (id = auth.uid());
-- Parties to a job can see each other's name / phone / city.
create policy "job party profiles" on public.profiles for select using (
  exists (select 1 from public.jobs j
          where (j.customer_id = auth.uid() and j.worker_id = profiles.id)
             or (j.worker_id = auth.uid() and j.customer_id = profiles.id))
);

-- Jobs: open jobs are visible to every worker; otherwise only to the parties.
create policy "jobs: read" on public.jobs for select using (
  customer_id = auth.uid() or worker_id = auth.uid()
  or (status = 'open' and public._my_role() = 'worker')
);
-- Inserts/updates happen only through the functions below.

create policy "escrow: parties read" on public.escrow_transactions for select using (
  exists (select 1 from public.jobs j where j.id = job_id and (j.customer_id = auth.uid() or j.worker_id = auth.uid()))
);
create policy "payouts: worker reads" on public.payouts for select using (worker_id = auth.uid());
create policy "disputes: parties read" on public.disputes for select using (
  exists (select 1 from public.jobs j where j.id = job_id and (j.customer_id = auth.uid() or j.worker_id = auth.uid()))
);

-- =============================================================== functions

create or replace function public.post_job(
  p_title text, p_description text, p_category text, p_city text, p_wage_pkr integer
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  if public._my_role() is distinct from 'customer' then raise exception 'Only customers can post jobs'; end if;
  insert into public.jobs (customer_id, title, description, category, city, wage_pkr)
  values (auth.uid(), p_title, p_description, p_category, p_city, p_wage_pkr)
  returning * into r;
  return r;
end $$;

create or replace function public.accept_job(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  if public._my_role() is distinct from 'worker' then raise exception 'Only workers can accept jobs'; end if;
  update public.jobs set worker_id = auth.uid(), status = 'assigned', updated_at = now()
   where id = p_job and status = 'open'
  returning * into r;
  if r.id is null then raise exception 'Job is no longer open'; end if;
  return r;
end $$;

-- SIMULATED payment: in production this is called by the payment partner's
-- webhook after the customer's card / wallet / bank payment clears.
create or replace function public.fund_escrow(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  update public.jobs set status = 'funded', updated_at = now()
   where id = p_job and customer_id = auth.uid() and status = 'assigned'
  returning * into r;
  if r.id is null then raise exception 'Job cannot be funded now'; end if;
  insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr)
  values (r.id, r.wage_pkr, greatest(20, round(r.wage_pkr * 0.01)));
  return r;
end $$;

create or replace function public.mark_completed(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  update public.jobs set status = 'completed', updated_at = now()
   where id = p_job and worker_id = auth.uid() and status = 'funded'
  returning * into r;
  if r.id is null then raise exception 'Job cannot be marked completed now'; end if;
  return r;
end $$;

create or replace function public.release_payment(p_job uuid) returns public.payouts
language plpgsql security definer set search_path = public as $$
declare j public.jobs; p public.payouts;
begin
  update public.jobs set status = 'released', updated_at = now()
   where id = p_job and customer_id = auth.uid() and status = 'completed'
  returning * into j;
  if j.id is null then raise exception 'Payment cannot be released now'; end if;
  update public.escrow_transactions set status = 'released', settled_at = now() where job_id = j.id;
  insert into public.payouts (job_id, worker_id, amount_pkr, reference_code)
  values (j.id, j.worker_id, j.wage_pkr, lpad((floor(random() * 1e10))::bigint::text, 10, '0'))
  returning * into p;
  return p;
end $$;

create or replace function public.raise_dispute(p_job uuid, p_reason text) returns public.disputes
language plpgsql security definer set search_path = public as $$
declare j public.jobs; d public.disputes;
begin
  update public.jobs set status = 'disputed', updated_at = now()
   where id = p_job and (customer_id = auth.uid() or worker_id = auth.uid())
     and status in ('funded', 'completed')
  returning * into j;
  if j.id is null then raise exception 'Dispute cannot be raised now'; end if;
  update public.escrow_transactions set status = 'disputed' where job_id = j.id;
  insert into public.disputes (job_id, raised_by, reason) values (j.id, auth.uid(), p_reason)
  returning * into d;
  return d;
end $$;

create or replace function public.cancel_job(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  update public.jobs set status = 'cancelled', updated_at = now()
   where id = p_job and customer_id = auth.uid() and status in ('open', 'assigned')
  returning * into r;
  if r.id is null then raise exception 'Job cannot be cancelled now'; end if;
  return r;
end $$;

-- SIMULATED agent confirmation (in production: the payout partner's webhook
-- after the agent verifies CNIC + biometrics).
create or replace function public.simulate_cash_collected(p_payout uuid) returns public.payouts
language plpgsql security definer set search_path = public as $$
declare p public.payouts;
begin
  update public.payouts set status = 'collected', collected_at = now()
   where id = p_payout and worker_id = auth.uid() and status = 'ready'
  returning * into p;
  if p.id is null then raise exception 'Payout not found or already collected'; end if;
  return p;
end $$;

revoke all on function public._my_role() from public;
grant execute on function public._my_role() to authenticated;
grant execute on function
  public.post_job(text, text, text, text, integer),
  public.accept_job(uuid), public.fund_escrow(uuid), public.mark_completed(uuid),
  public.release_payment(uuid), public.raise_dispute(uuid, text), public.cancel_job(uuid),
  public.simulate_cash_collected(uuid)
to authenticated;
