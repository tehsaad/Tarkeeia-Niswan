-- Fill a whole form by speaking. The `voice-fill` Edge Function sends her
-- recording and the form's schema to our n8n workflow, which returns the
-- values; the app shows them for confirmation and only then saves them, under
-- her own login and row-level security. Nothing here stores audio or text:
-- we keep only a timestamp per call, to limit how often one account can call.

create table if not exists private.voice_calls (
  id         bigserial primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists voice_calls_user_idx on private.voice_calls (user_id, created_at);

-- True (and the call is counted) if this account made fewer than p_max calls in the last hour.
create or replace function public.voice_call_allowed(p_user uuid, p_max int) returns boolean
language plpgsql security definer set search_path = public, private as $$
begin
  delete from private.voice_calls where created_at < now() - interval '1 day';
  if (select count(*) from private.voice_calls where user_id = p_user and created_at > now() - interval '1 hour') >= p_max then
    return false;
  end if;
  insert into private.voice_calls (user_id) values (p_user);
  return true;
end $$;
revoke all on function public.voice_call_allowed(uuid, int) from public, anon, authenticated;
grant execute on function public.voice_call_allowed(uuid, int) to service_role;
