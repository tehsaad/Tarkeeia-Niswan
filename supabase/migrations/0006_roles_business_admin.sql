-- New UI: admin role, worker verification, business accounts, job dates,
-- Balochi as a language, and the admin dashboard's functions.

-- ------------------------------------------------------------- profiles
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('worker', 'customer', 'admin'));
alter table public.profiles drop constraint profiles_language_check;
alter table public.profiles add constraint profiles_language_check check (language in ('ur', 'en', 'pa', 'sd', 'ps', 'bal'));

alter table public.profiles
  add column verified      boolean not null default false,
  add column account_type  text not null default 'individual' check (account_type in ('individual', 'business')),
  add column business_name text check (length(business_name) <= 120);

-- Sign-up may not make anyone an admin or self-verify.
drop policy "own profile: insert" on public.profiles;
create policy "own profile: insert" on public.profiles for insert to authenticated
  with check (id = (select auth.uid()) and role in ('worker', 'customer') and not verified);

grant update (account_type, business_name) on public.profiles to authenticated;

-- ------------------------------------------------------------------ jobs
alter table public.jobs add column scheduled_on date;

drop function public.post_job(text, text, text, text, integer);
create function public.post_job(
  p_title text, p_description text, p_category text, p_city text, p_wage_pkr integer, p_scheduled_on date default null
) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare r public.jobs;
begin
  if public._my_role() is distinct from 'customer' then raise exception 'Only customers can post jobs'; end if;
  insert into public.jobs (customer_id, title, description, category, city, wage_pkr, scheduled_on)
  values (auth.uid(), p_title, p_description, p_category, p_city, p_wage_pkr, p_scheduled_on)
  returning * into r;
  return r;
end $$;
revoke execute on function public.post_job(text, text, text, text, integer, date) from public, anon;
grant execute on function public.post_job(text, text, text, text, integer, date) to authenticated;

-- ----------------------------------------------------------------- admin
create function public._is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'admin')
$$;
revoke execute on function public._is_admin() from public, anon;
grant execute on function public._is_admin() to authenticated;

-- Everything the admin dashboard shows, in one call.
create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public._is_admin() then raise exception 'Admins only'; end if;
  return jsonb_build_object(
    'stages', (select jsonb_object_agg(s::text, coalesce(c, 0)) from unnest(enum_range(null::public.job_status)) s
                 left join (select status, count(*) c from public.jobs group by status) j on j.status = s),
    'collected', (select count(*) from public.payouts where status = 'collected'),
    'escrow_held', (select jsonb_build_object('amount', coalesce(sum(amount_pkr), 0), 'jobs', count(*))
                      from public.escrow_transactions where status in ('held', 'disputed')),
    'payouts_ready', (select jsonb_build_object('amount', coalesce(sum(amount_pkr), 0), 'count', count(*),
                        'stale', count(*) filter (where created_at < now() - interval '7 days'))
                        from public.payouts where status = 'ready'),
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
        select jsonb_build_object('ref', p.reference_code, 'name', w.full_name, 'city', w.city, 'amount', p.amount_pkr,
               'method', p.method, 'status', p.status, 'created_at', p.created_at) x
          from public.payouts p join public.profiles w on w.id = p.worker_id
         order by p.created_at desc limit 10) t), '[]')
  );
end $$;

-- Decide a dispute: release the money to the worker, or refund the customer.
create function public.admin_resolve_dispute(p_job uuid, p_release boolean) returns public.jobs
language plpgsql security definer set search_path = public as $$
declare j public.jobs;
begin
  if not public._is_admin() then raise exception 'Admins only'; end if;
  update public.jobs set status = case when p_release then 'released' else 'cancelled' end::public.job_status,
         updated_at = now()
   where id = p_job and status = 'disputed'
  returning * into j;
  if j.id is null then raise exception 'No open dispute on this job'; end if;
  update public.escrow_transactions set status = case when p_release then 'released' else 'refunded' end,
         settled_at = now() where job_id = j.id;
  update public.disputes set status = 'resolved' where job_id = j.id and status = 'open';
  if p_release then
    insert into public.payouts (job_id, worker_id, amount_pkr, reference_code)
    values (j.id, j.worker_id, j.wage_pkr, lpad((floor(random() * 1e10))::bigint::text, 10, '0'));
  end if;
  return j;
end $$;

create function public.admin_verify_worker(p_worker uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public._is_admin() then raise exception 'Admins only'; end if;
  update public.profiles set verified = true where id = p_worker and role = 'worker';
end $$;

revoke execute on function public.admin_overview(), public.admin_resolve_dispute(uuid, boolean),
  public.admin_verify_worker(uuid) from public, anon;
grant execute on function public.admin_overview(), public.admin_resolve_dispute(uuid, boolean),
  public.admin_verify_worker(uuid) to authenticated;
