-- _demo_pair(uuid) told any signed-in user whether an arbitrary account is a
-- demo account, and its pair id. The jobs read policy now uses a yes/no helper
-- that only compares against the caller, and _demo_pair is service/definer-only.
create or replace function public._same_demo_scope(p_other uuid)
returns boolean language sql stable security definer set search_path = public, private as $$
  select not (public._demo_pair(p_other) is distinct from public._demo_pair(auth.uid()))
$$;
revoke all on function public._same_demo_scope(uuid) from public, anon;
grant execute on function public._same_demo_scope(uuid) to authenticated;

drop policy if exists "jobs: read" on public.jobs;
create policy "jobs: read" on public.jobs for select to authenticated using (
  customer_id = (select auth.uid())
  or worker_id = (select auth.uid())
  or (status = 'open' and (select public._my_role()) = 'worker' and public._same_demo_scope(customer_id))
);

revoke all on function public._demo_pair(uuid) from public, anon, authenticated;
grant execute on function public._demo_pair(uuid) to service_role;
