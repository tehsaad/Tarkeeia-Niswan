-- Hourly housekeeping (demo accounts older than 24 h, expired PINs, old
-- message logs) and the new display name, Taraqqi-e-Niswan, in the welcome text.

create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'tn-housekeeping';
select cron.schedule('tn-housekeeping', '17 * * * *',
  $$select public.demo_cleanup(24); select public.security_housekeeping();$$);

create or replace function public._on_profile_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._notify(new.id, null, 'welcome',
    case when new.role = 'worker' then
      'السلام علیکم ' || new.full_name || '! ترقیِ نسواں میں خوش آمدید۔' || E'\n' ||
      'نئے کام دیکھنے کے لیے "کام" لکھیں، مدد کے لیے "مدد"۔' || E'\n\n' ||
      'Welcome to Taraqqi-e-Niswan! Reply "jobs" to see open work, "help" for the menu.' || E'\n' ||
      'Pilot: escrow and payouts are simulated; no real money moves.'
    else
      'Welcome to Taraqqi-e-Niswan, ' || coalesce(new.business_name, new.full_name) || '! ' ||
      'We will message you here when a worker accepts your job. Reply "help" any time.' || E'\n' ||
      'Pilot: escrow and payouts are simulated; no real money moves.'
    end);
  return new;
end $$;
revoke all on function public._on_profile_created() from public, anon, authenticated;
