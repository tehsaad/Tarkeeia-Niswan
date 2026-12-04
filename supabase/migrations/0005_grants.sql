-- Newer Supabase projects do not grant table access to the API roles
-- automatically, so grant exactly what the app and Edge Functions need.
-- RLS policies still decide which rows each signed-in user sees.

-- Edge Functions (service role): full access.
grant select, insert, update, delete on all tables in schema public to service_role;

-- Signed-in app users: read through RLS; all writes to jobs, escrow, payouts
-- and disputes go through the SECURITY DEFINER functions.
grant select on public.profiles, public.jobs, public.escrow_transactions,
                public.payouts, public.disputes, public.notifications
  to authenticated;

-- Sign-up creates one's own profile (RLS: id = auth.uid()).
grant insert on public.profiles to authenticated;
-- Only these columns can be changed later: not role, phone or CNIC.
grant update (full_name, city, skills, language, whatsapp_opt_in) on public.profiles to authenticated;

-- Signed-out visitors get nothing.
revoke all on all tables in schema public from anon;
-- TRUNCATE ignores RLS; no app role needs it.
revoke truncate, trigger, references on all tables in schema public from authenticated;
