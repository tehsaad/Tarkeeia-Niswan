import { supabase } from './supabase';
import type { AdminOverview, Job, Payout, Profile, Role } from './types';

// Workers may have no email, so the default sign-in is phone number + 6-digit PIN
// (email + password is also offered).
// The phone is mapped to a synthetic email; no SMS provider is needed for the MVP.
// (Later: WhatsApp / SMS OTP.)
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('92')) return digits;
  if (digits.startsWith('0')) return '92' + digits.slice(1);
  return '92' + digits;
}
const phoneEmail = (phone: string) => `${normalizePhone(phone)}@phone.tarkeeia.app`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check<R extends { data: any; error: { message: string } | null }>(res: R): NonNullable<R['data']> {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export async function signIn(phone: string, pin: string) {
  check(await supabase.auth.signInWithPassword({ email: phoneEmail(phone), password: pin }));
}

export async function signUp(phone: string, pin: string) {
  const data = check(await supabase.auth.signUp({ email: phoneEmail(phone), password: pin }));
  if (!data.session) {
    throw new Error('Account created but not signed in. Turn off "Confirm email" in Supabase Auth settings.');
  }
}

// A PIN sent on WhatsApp (through the OpenClaw bridge). The `whatsapp-pin`
// Edge Function checks it, then sets it as the account's password (creating the
// account if this number is new), so the normal phone + PIN sign-in follows.
export type PinSendResult = { ok: boolean; reason?: 'phone' | 'wait' | 'limit' };
export async function sendWhatsAppPin(phone: string): Promise<PinSendResult> {
  const { data, error } = await supabase.functions.invoke('whatsapp-pin', { body: { action: 'send', phone: normalizePhone(phone) } });
  if (error) throw new Error(error.message);
  return data as PinSendResult;
}
export async function signInWithWhatsAppPin(phone: string, pin: string) {
  const { data, error } = await supabase.functions.invoke('whatsapp-pin', { body: { action: 'verify', phone: normalizePhone(phone), pin } });
  if (error) throw new Error(error.message);
  if (!data?.ok) throw new Error('WRONG_PIN');
  await signIn(phone, pin);
}

// Try-it-now demo, no sign-up (the `demo` Edge Function). Each visitor gets a
// fresh, private pair: a worker and a business, and can switch between them.
export type DemoSide = 'worker' | 'business';
async function demoCall(body: Record<string, string>) {
  const { data, error } = await supabase.functions.invoke('demo', { body });
  if (error || !data?.ok) throw new Error(data?.reason === 'busy' ? 'DEMO_BUSY' : 'DEMO_FAILED');
  check(await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token }));
}
export const startDemo = (side: DemoSide) => demoCall({ action: 'start', side });
export const switchDemoSide = () => demoCall({ action: 'switch' });
export const isDemoEmail = (email?: string | null) => !!email?.endsWith('@demo.tarkeeia.app');

// Email + password, for people who have an email address.
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

export async function signInEmail(email: string, password: string) {
  check(await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
}

export async function signUpEmail(email: string, password: string) {
  if (!isEmail(email)) throw new Error('Enter a valid email address');
  if (email.trim().toLowerCase().endsWith('@phone.tarkeeia.app')) throw new Error('Use "Mobile + PIN" for a phone account');
  const data = check(await supabase.auth.signUp({ email: email.trim().toLowerCase(), password }));
  if (!data.session) throw new Error('Account created. Check your email to confirm it, then sign in.');
}

// Sends a reset link that opens this app; App.tsx then shows NewPassword.
export async function sendPasswordReset(email: string) {
  if (!isEmail(email)) throw new Error('Enter your email address first');
  const redirectTo = typeof window !== 'undefined' && window.location ? window.location.origin : undefined;
  check(await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo }));
}

export async function updatePassword(password: string) {
  check(await supabase.auth.updateUser({ password }));
}

export const signOut = () => supabase.auth.signOut();

export async function getMyProfile(): Promise<Profile | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  return check(await supabase.from('profiles').select('*').eq('id', u.user.id).maybeSingle()) as Profile | null;
}

export async function createProfile(p: {
  role: Role; full_name: string; phone: string; city: string; skills: string[]; cnic_last4: string | null;
  whatsapp_opt_in: boolean; language: string; account_type: 'individual' | 'business'; business_name: string | null;
}) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error('Not signed in');
  check(await supabase.from('profiles').insert({ id: u.user.id, ...p, phone: normalizePhone(p.phone) }));
}

export async function setWhatsAppOptIn(id: string, on: boolean) {
  check(await supabase.from('profiles').update({ whatsapp_opt_in: on }).eq('id', id));
}

export async function listMyJobs(profile: Profile): Promise<Job[]> {
  const col = profile.role === 'customer' ? 'customer_id' : 'worker_id';
  return check(
    await supabase.from('jobs').select('*').eq(col, profile.id).order('created_at', { ascending: false }),
  ) as Job[];
}

export async function listOpenJobs(): Promise<Job[]> {
  return check(
    await supabase.from('jobs').select('*').eq('status', 'open').order('created_at', { ascending: false }),
  ) as Job[];
}

export async function listMyPayouts(): Promise<Payout[]> {
  return check(await supabase.from('payouts').select('*').order('created_at', { ascending: false })) as Payout[];
}

export async function getCounterparty(id: string): Promise<Pick<Profile, 'full_name' | 'phone' | 'city'> | null> {
  return check(await supabase.from('profiles').select('full_name, phone, city').eq('id', id).maybeSingle());
}

const rpc = async (fn: string, args: Record<string, unknown>) => check(await supabase.rpc(fn, args));

export const postJob = (j: {
  title: string; description: string; category: string; city: string; wage_pkr: number; scheduled_on?: string | null;
}) =>
  rpc('post_job', {
    p_title: j.title, p_description: j.description, p_category: j.category, p_city: j.city, p_wage_pkr: j.wage_pkr,
    p_scheduled_on: j.scheduled_on ?? null,
  });
export const acceptJob = (id: string) => rpc('accept_job', { p_job: id });
export const fundEscrow = (id: string) => rpc('fund_escrow', { p_job: id });
export const markCompleted = (id: string) => rpc('mark_completed', { p_job: id });
export const releasePayment = (id: string) => rpc('release_payment', { p_job: id });
export const cancelJob = (id: string) => rpc('cancel_job', { p_job: id });
export const raiseDispute = (id: string, reason: string) => rpc('raise_dispute', { p_job: id, p_reason: reason });
export const simulateCollected = (id: string) => rpc('simulate_cash_collected', { p_payout: id });

export async function setLanguage(id: string, language: string) {
  check(await supabase.from('profiles').update({ language }).eq('id', id));
}

// Names of the people on the other side of my jobs (RLS shows only job parties).
export async function getNames(ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const rows = check(await supabase.from('profiles').select('id, full_name').in('id', uniq)) as { id: string; full_name: string }[];
  return Object.fromEntries(rows.map((r) => [r.id, r.full_name]));
}

export const adminOverview = async () => (await rpc('admin_overview', {})) as AdminOverview;
export const adminResolveDispute = (job: string, release: boolean) => rpc('admin_resolve_dispute', { p_job: job, p_release: release });
export const adminVerifyWorker = (id: string) => rpc('admin_verify_worker', { p_worker: id });
