-- Fixes from Supabase's security and performance advisors.

-- 1. Signed-out visitors (anon) may not call any app function. Signed-in users
--    keep the job actions; each one checks auth.uid() and the caller's role.
revoke execute on function
  public.post_job(text, text, text, text, integer),
  public.accept_job(uuid),
  public.fund_escrow(uuid),
  public.mark_completed(uuid),
  public.release_payment(uuid),
  public.raise_dispute(uuid, text),
  public.cancel_job(uuid),
  public.simulate_cash_collected(uuid)
from public, anon;
grant execute on function
  public.post_job(text, text, text, text, integer),
  public.accept_job(uuid),
  public.fund_escrow(uuid),
  public.mark_completed(uuid),
  public.release_payment(uuid),
  public.raise_dispute(uuid, text),
  public.cancel_job(uuid),
  public.simulate_cash_collected(uuid)
to authenticated;

-- Trigger functions are not an API: nobody calls them directly.
revoke execute on function public._on_job_change(), public._on_payout()
  from public, anon, authenticated;

alter function public.job_code(uuid) set search_path = '';

-- 2. Policies: only for signed-in users, and auth.uid() evaluated once per query.
drop policy "own profile: read"   on public.profiles;
drop policy "job party profiles"  on public.profiles;
drop policy "own profile: insert" on public.profiles;
drop policy "own profile: update" on public.profiles;
create policy "profiles: own or job party" on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (select 1 from public.jobs j
              where (j.customer_id = (select auth.uid()) and j.worker_id = profiles.id)
                 or (j.worker_id = (select auth.uid()) and j.customer_id = profiles.id))
);
create policy "own profile: insert" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated
  using (id = (select auth.uid()));

drop policy "jobs: read" on public.jobs;
create policy "jobs: read" on public.jobs for select to authenticated using (
  customer_id = (select auth.uid()) or worker_id = (select auth.uid())
  or (status = 'open' and (select public._my_role()) = 'worker')
);

drop policy "escrow: parties read" on public.escrow_transactions;
create policy "escrow: parties read" on public.escrow_transactions for select to authenticated using (
  exists (select 1 from public.jobs j where j.id = job_id
            and (j.customer_id = (select auth.uid()) or j.worker_id = (select auth.uid())))
);

drop policy "payouts: worker reads" on public.payouts;
create policy "payouts: worker reads" on public.payouts for select to authenticated
  using (worker_id = (select auth.uid()));

drop policy "disputes: parties read" on public.disputes;
create policy "disputes: parties read" on public.disputes for select to authenticated using (
  exists (select 1 from public.jobs j where j.id = job_id
            and (j.customer_id = (select auth.uid()) or j.worker_id = (select auth.uid())))
);

drop policy "notifications: own" on public.notifications;
create policy "notifications: own" on public.notifications for select to authenticated
  using (profile_id = (select auth.uid()));

-- 3. Indexes for foreign keys.
create index if not exists disputes_job_idx          on public.disputes (job_id);
create index if not exists disputes_raised_by_idx    on public.disputes (raised_by);
create index if not exists notifications_job_idx     on public.notifications (job_id);
create index if not exists payouts_worker_idx        on public.payouts (worker_id);
create index if not exists whatsapp_messages_profile_idx on public.whatsapp_messages (profile_id);
