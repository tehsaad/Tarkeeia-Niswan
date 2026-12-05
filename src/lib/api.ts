import { clearCaches } from './net';
import { supabase } from './supabase';
import type { Agent, AdminOverview, Job, JobPayment, NearbyJob, Payout, PaymentConfig, PayoutMethod, Profile, Role, WorkerMatch } from './types';

// Workers may have no email, so phone accounts sign in with a one-time PIN
// sent on WhatsApp. The PIN is never a password: the `whatsapp-pin` Edge
// Function checks it once and returns a session. Email + password is also offered.
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('92')) return digits;
  if (digits.startsWith('0')) return '92' + digits.slice(1);
  return '92' + digits;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function check<R extends { data: any; error: { message: string } | null }>(res: R): NonNullable<R['data']> {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

export type PinSendResult = { ok: boolean; reason?: 'phone' | 'wait' | 'limit' | 'error' };
export async function sendWhatsAppPin(phone: string): Promise<PinSendResult> {
  const { data, error } = await supabase.functions.invoke('whatsapp-pin', { body: { action: 'send', phone: normalizePhone(phone) } });
  if (error && !data) throw new Error(error.message);
  return data as PinSendResult;
}
/** Signs in (or creates the account for a new number) with a WhatsApp PIN, once. */
export async function signInWithWhatsAppPin(phone: string, pin: string) {
  const { data } = await supabase.functions.invoke('whatsapp-pin', { body: { action: 'verify', phone: normalizePhone(phone), pin } });
  if (!data?.ok) throw new Error(data?.reason === 'pin' || !data ? 'WRONG_PIN' : 'PIN_FAILED');
  check(await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token }));
}

// Try-it-now demo, no sign-up (the `demo` Edge Function). Each visitor gets a
// fresh, private pair: a worker and a business, and can switch between them.
export type DemoSide = 'worker' | 'business';
async function demoCall(body: Record<string, string>) {
  const { data, error } = await supabase.functions.invoke('demo', { body });
  if (error || !data?.ok) throw new Error(data?.reason === 'busy' ? 'DEMO_BUSY' : 'DEMO_FAILED');
  check(await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token }));
  markDemoTab();
}
/** A demo carries on only in the tab it was opened in (reloads included). */
const DEMO_TAB = 'tn.demoTab';
export function markDemoTab() { try { globalThis.sessionStorage?.setItem(DEMO_TAB, '1'); } catch { /* not web */ } }
export function isDemoTab() { try { return globalThis.sessionStorage?.getItem(DEMO_TAB) === '1'; } catch { return true; } }
export const startDemo = (side: DemoSide) => demoCall({ action: 'start', side });
/** Wakes the demo service in the background so "Try" opens quickly. */
export const warmDemo = () => { supabase.functions.invoke('demo', { body: { action: 'warm' } }).catch(() => {}); };
export const switchDemoSide = () => demoCall({ action: 'switch' });
export const isDemoEmail = (email?: string | null) => !!email?.endsWith('@demo.tarkeeia.app');

// Email + password, for people who have an email address.
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());

export async function signInEmail(email: string, password: string) {
  check(await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password }));
}

export async function signUpEmail(email: string, password: string) {
  if (!isEmail(email)) throw new Error('Enter a valid email address');
  if (/@(phone|demo)\.tarkeeia\.app$/.test(email.trim().toLowerCase())) throw new Error('Use "Mobile + PIN" for a phone account');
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

// On a shared phone, signing out also removes this person's saved screens and drafts.
export const signOut = async () => { await clearCaches(); return supabase.auth.signOut(); };

/**
 * The signed-in user from the stored session, without a network round trip.
 * The database checks the token on every request, so nothing is trusted here.
 */
export async function currentUser() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user ?? null;
}

/** The WhatsApp-verified number of the signed-in phone account, or null (email accounts). */
export async function verifiedPhone(): Promise<string | null> {
  const user = await currentUser();
  const m = user?.email?.match(/^(923\d{9})@phone\.tarkeeia\.app$/);
  return m ? m[1] : null;
}
export const formatPhone = (p: string) => '0' + p.slice(2, 5) + ' ' + p.slice(5);

export async function getMyProfile(): Promise<Profile | null> {
  if (!(await currentUser())) return null;
  // Own phone, CNIC digits and WhatsApp setting are readable only through my_profile().
  const rows = check(await supabase.rpc('my_profile')) as Profile[];
  return rows[0] ?? null;
}

export async function createProfile(p: {
  role: Role; full_name: string; city: string; skills: string[];
  whatsapp_opt_in: boolean; language: string; account_type: 'individual' | 'business'; business_name: string | null;
}) {
  const user = await currentUser();
  if (!user) throw new Error('Not signed in');
  // The phone number and CNIC digits are set by the server, never sent from here.
  check(await supabase.from('profiles').insert({ id: user.id, ...p }));
}

// Full CNIC (workers). Stored encrypted on the server; the app only ever gets
// the last 4 digits or a masked copy back. Admins can read it to verify.
export const formatCnic = (raw: string) => {
  const d = raw.replace(/\D/g, '').slice(0, 13);
  return d.length > 12 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};
export const isCnic = (v: string) => /^\d{13}$/.test(v.replace(/\D/g, ''));
export async function setMyCnic(cnic: string): Promise<string> {
  const r = check(await supabase.rpc('set_my_cnic', { p_cnic: cnic.replace(/\D/g, '') })) as { ok: boolean; reason?: string; last4?: string };
  if (!r.ok) throw new Error('CNIC_' + (r.reason ?? 'error'));
  return r.last4!;
}
export const myCnicMasked = async () => (check(await supabase.rpc('my_cnic_masked')) as string | null) ?? null;
export const adminWorkerCnic = async (id: string) => (await rpc('admin_worker_cnic', { p_worker: id })) as string | null;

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

const PAYOUT_COLS = 'id, job_id, amount_pkr, method, reference_code, status, simulated, created_at, ready_at, paid_at, collected_at';
export async function listMyPayouts(): Promise<Payout[]> {
  return check(await supabase.from('payouts').select(PAYOUT_COLS).order('created_at', { ascending: false })) as Payout[];
}

// Payments: the buyer reports, only the backend confirms; release approval and
// the payout are separate steps. See supabase/migrations/0016_payment_flow.sql.
export const myJobPayments = async () => (check(await supabase.rpc('my_job_payments')) as JobPayment[]) ?? [];
export const paymentConfig = async () => check(await supabase.rpc('payment_config')) as PaymentConfig;
export const reportFunding = (id: string) => rpc('report_funding', { p_job: id });
export const approveRelease = (id: string) => rpc('approve_release', { p_job: id });
export const setPayoutMethod = (method: PayoutMethod, payout?: string) =>
  rpc('set_payout_method', { p_method: method, p_payout: payout ?? null });
export type SimStep = 'confirm_funding' | 'payout_ready' | 'payout_collected' | 'payout_paid';
/** Demo accounts only: plays the bank or JazzCash. The server refuses it for real accounts. */
export const demoSimulate = (job: string, step: SimStep) => rpc('demo_simulate', { p_job: job, p_step: step });
export const adminConfirmFunding = (job: string) => rpc('admin_confirm_funding', { p_job: job });
export async function jobPayment(id: string): Promise<JobPayment | null> {
  return (await myJobPayments()).find((p) => p.job_id === id) ?? null;
}
export async function getJob(id: string): Promise<Job | null> {
  return (check(await supabase.from('jobs').select('*').eq('id', id).maybeSingle()) as Job | null) ?? null;
}

// Nearby matching on city, coarse area and skills. No addresses, phone numbers or CNICs.
export const nearbyJobs = async (city?: string | null, area?: string | null) =>
  (check(await supabase.rpc('nearby_jobs', { p_city: city || null, p_area: area || null })) as NearbyJob[]) ?? [];
export const findWorkers = async (city?: string | null, area?: string | null, skill?: string | null) =>
  (check(await supabase.rpc('find_workers', { p_city: city || null, p_area: area || null, p_skill: skill || null })) as WorkerMatch[]) ?? [];
export const listAgents = async (city: string) =>
  (check(await supabase.from('payout_agents').select('id, name, city, area, landmark, verified, demo').ilike('city', city)) as Agent[]) ?? [];
export async function updateMyPlace(id: string, fields: { city?: string; area?: string | null; discoverable?: boolean }) {
  check(await supabase.from('profiles').update(fields).eq('id', id));
}

const rpc = async (fn: string, args: Record<string, unknown>) => check(await supabase.rpc(fn, args));

/** Post a job. `client_key` makes a retry after a lost response return the same job. */
export const postJob = (j: {
  title: string; description: string; category: string; city: string; wage_pkr: number; scheduled_on?: string | null;
  area?: string | null; client_key?: string;
}) =>
  rpc('post_job', {
    p_title: j.title, p_description: j.description, p_category: j.category, p_city: j.city, p_wage_pkr: j.wage_pkr,
    p_scheduled_on: j.scheduled_on ?? null, p_area: j.area || null, p_client_key: j.client_key ?? null,
  }) as Promise<Job>;
export const acceptJob = (id: string) => rpc('accept_job', { p_job: id });
export const markCompleted = (id: string) => rpc('mark_completed', { p_job: id });
export const cancelJob = (id: string) => rpc('cancel_job', { p_job: id });
export const raiseDispute = (id: string, reason: string) => rpc('raise_dispute', { p_job: id, p_reason: reason });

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
