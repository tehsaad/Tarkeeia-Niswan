-- Send each new pending notification to the whatsapp-notify Edge Function.
-- Replaces the dashboard "Database Webhook" step: pg_net posts only the row id,
-- and the function loads and claims the row itself, so no shared secret is needed.

create extension if not exists pg_net with schema extensions;

create or replace function public._send_notification() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.status = 'pending' and new.channel = 'whatsapp' then
    perform net.http_post(
      url     := 'https://ndufsisstcfvorshepao.supabase.co/functions/v1/whatsapp-notify',
      body    := jsonb_build_object('id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return new;
end $$;

revoke all on function public._send_notification() from public, anon, authenticated;

create trigger notifications_send
  after insert on public.notifications
  for each row execute function public._send_notification();
