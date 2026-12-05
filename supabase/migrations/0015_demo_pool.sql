-- Faster "Try it now": a few demo pairs are made ahead of time and handed out
-- at once. A pair in the pool has claimed_at = null and no session; claiming it
-- restarts its 24-hour clock. The `demo` Edge Function tops the pool up in the
-- background after each claim. Pool pairs are isolated like any other demo pair.
alter table private.demo_pairs add column if not exists claimed_at timestamptz;
update private.demo_pairs set claimed_at = created_at where claimed_at is null;

-- Hand out one ready pair, or nothing if the pool is empty. Safe under concurrency.
create or replace function public.demo_claim() returns uuid
language plpgsql security definer set search_path = public, private as $$
declare p uuid;
begin
  select pair into p from private.demo_pairs
   where claimed_at is null and created_at > now() - interval '20 hours'
   order by created_at limit 1 for update skip locked;
  if p is null then return null; end if;
  update private.demo_pairs set claimed_at = now(), created_at = now() where pair = p;
  return p;
end $$;

create or replace function public.demo_pool_size() returns int
language sql stable security definer set search_path = public, private as $$
  select (count(*) / 2)::int from private.demo_pairs where claimed_at is null and created_at > now() - interval '20 hours'
$$;

-- Pairs made for the pool start unclaimed.
create or replace function public.demo_seed(p_pair uuid, p_worker uuid, p_business uuid, p_city text, p_claimed boolean)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform public.demo_seed(p_pair, p_worker, p_business, p_city);
  update private.demo_pairs set claimed_at = case when p_claimed then now() end where pair = p_pair;
end $$;

-- Only claimed pairs count towards the hourly limit.
create or replace function public.demo_recent() returns integer
language sql stable security definer set search_path = public, private as $$
  select (count(*) / 2)::int from private.demo_pairs where claimed_at > now() - interval '1 hour'
$$;

revoke all on function public.demo_claim(), public.demo_pool_size(), public.demo_seed(uuid, uuid, uuid, text, boolean), public.demo_recent()
  from public, anon, authenticated;
grant execute on function public.demo_claim(), public.demo_pool_size(), public.demo_seed(uuid, uuid, uuid, text, boolean), public.demo_recent()
  to service_role;
