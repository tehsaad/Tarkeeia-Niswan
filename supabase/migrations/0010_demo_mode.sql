-- Try-it-now demo, with no sign-up. The `demo` Edge Function makes a fresh
-- pair of accounts for each visitor: a woman worker and a small business in
-- the same city. The visitor can switch between the two sides and run a whole
-- job: post, accept, pay into escrow, finish, release, collect.
--
-- * private.demo_pairs  which profiles are demo accounts, and their pair.
--   Not exposed to the API; only SECURITY DEFINER functions read it.
-- * A demo pair sees only its own open jobs, and real users never see demo
--   jobs. Nothing a demo account does is ever sent on WhatsApp.

create table if not exists private.demo_pairs (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  pair       uuid not null,
  side       text not null check (side in ('worker', 'business')),
  created_at timestamptz not null default now()
);
create index if not exists demo_pairs_pair_idx on private.demo_pairs (pair);
create index if not exists demo_pairs_created_idx on private.demo_pairs (created_at);

-- The caller's demo pair, or null for a real account.
create or replace function public._demo_pair(p_profile uuid) returns uuid
language sql stable security definer set search_path = public, private as $$
  select pair from private.demo_pairs where profile_id = p_profile
$$;
revoke all on function public._demo_pair(uuid) from public, anon;
grant execute on function public._demo_pair(uuid) to authenticated, service_role;

-- Open jobs: a real worker sees real jobs; a demo worker sees her pair's jobs.
drop policy if exists "jobs: read" on public.jobs;
create policy "jobs: read" on public.jobs for select to authenticated using (
  customer_id = (select auth.uid()) or worker_id = (select auth.uid())
  or (status = 'open' and (select public._my_role()) = 'worker'
      and public._demo_pair(customer_id) is not distinct from (select public._demo_pair(auth.uid())))
);

-- A demo worker may only accept her pair's jobs (and a real worker no demo job).
create or replace function public.accept_job(p_job uuid) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  if public._my_role() is distinct from 'worker' then raise exception 'Only workers can accept jobs'; end if;
  update public.jobs set worker_id = auth.uid(), status = 'assigned', updated_at = now()
   where id = p_job and status = 'open'
     and public._demo_pair(customer_id) is not distinct from public._demo_pair(auth.uid())
  returning * into r;
  if r.id is null then raise exception 'Job is no longer open'; end if;
  return r;
end $$;

-- Never message anyone about a demo account or a demo job.
create or replace function public._notify(p_profile uuid, p_job uuid, p_kind text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_profile is null then return; end if;
  if public._demo_pair(p_profile) is not null then return; end if;
  if p_job is not null and exists (
    select 1 from public.jobs j where j.id = p_job and public._demo_pair(j.customer_id) is not null
  ) then return; end if;
  insert into public.notifications (profile_id, job_id, kind, body, status)
  select p_profile, p_job, p_kind, p_body,
         case when p.whatsapp_opt_in then 'pending' else 'skipped' end
    from public.profiles p where p.id = p_profile;
end $$;
revoke all on function public._notify(uuid, uuid, text, text) from public, anon, authenticated;

-- The other side of the caller's pair (Edge Function, service role only).
create or replace function public.demo_partner(p_profile uuid) returns uuid
language sql stable security definer set search_path = public, private as $$
  select b.profile_id from private.demo_pairs a
    join private.demo_pairs b on b.pair = a.pair and b.profile_id <> a.profile_id
   where a.profile_id = p_profile
$$;

-- How many demo pairs were made in the last hour (abuse limit).
create or replace function public.demo_recent() returns int
language sql stable security definer set search_path = public, private as $$
  select (count(*) / 2)::int from private.demo_pairs where created_at > now() - interval '1 hour'
$$;

-- Register a new pair and give it a little history to look at.
create or replace function public.demo_seed(p_pair uuid, p_worker uuid, p_business uuid, p_city text)
returns void language plpgsql security definer set search_path = public, private as $$
declare j uuid;
begin
  insert into private.demo_pairs (profile_id, pair, side)
  values (p_worker, p_pair, 'worker'), (p_business, p_pair, 'business');

  -- Two open jobs from the business, for the worker to find.
  insert into public.jobs (customer_id, title, description, category, city, wage_pkr, scheduled_on) values
    (p_business, 'مٹھائی کے 200 ڈبے پیک کرنا · Pack 200 sweet boxes', 'Packing for a wedding order at the shop. Tea and lunch provided.', 'Other', p_city, 2500, current_date + 1),
    (p_business, '30 اسکول یونیفارم کی سلائی · Stitch 30 school uniforms', 'Shirts are cut; stitching and buttons only. Work from home.', 'Tailoring', p_city, 6000, current_date + 3);

  -- One finished job, so the worker has money ready to collect.
  insert into public.jobs (customer_id, worker_id, title, description, category, city, wage_pkr, status, scheduled_on)
  values (p_business, p_worker, 'عید آرڈرز کے لیے کچن میں مدد · Kitchen help for Eid orders', 'Two days of kitchen help.', 'Cooking', p_city, 3000, 'released', current_date - 2)
  returning id into j;
  insert into public.escrow_transactions (job_id, amount_pkr, fee_pkr, status, settled_at)
  values (j, 3000, 30, 'released', now());
  insert into public.payouts (job_id, worker_id, amount_pkr, reference_code)
  values (j, p_worker, 3000, lpad((floor(random() * 1e10))::bigint::text, 10, '0'));
end $$;

revoke all on function public.demo_partner(uuid), public.demo_recent(), public.demo_seed(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.demo_partner(uuid), public.demo_recent(), public.demo_seed(uuid, uuid, uuid, text)
  to service_role;
