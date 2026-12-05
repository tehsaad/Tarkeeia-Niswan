export type Role = 'worker' | 'customer' | 'admin';
export type JobStatus = 'open' | 'assigned' | 'funded' | 'completed' | 'released' | 'disputed' | 'cancelled';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  phone: string | null;
  phone_verified: boolean;
  city: string | null;
  skills: string[];
  cnic_last4: string | null;
  language: string;
  whatsapp_opt_in: boolean;
  verified: boolean;
  account_type: 'individual' | 'business';
  business_name: string | null;
  area: string | null;
  discoverable: boolean;
  payout_method: PayoutMethod;
}

export type PayoutMethod = 'cnic_cash' | 'mobile_wallet';
/** Funding of a job: the buyer reports, only the backend confirms. */
export type FundingStatus = 'reported' | 'held' | 'released' | 'refunded' | 'disputed' | 'void';
/** Payout: cash goes pending → ready → collected; wallet goes pending → paid. */
export type PayoutStatus = 'pending' | 'ready' | 'collected' | 'paid' | 'on_hold' | 'cancelled';

/** Payment state of one of my jobs (my_job_payments): safe for both sides, no reference numbers. */
export interface JobPayment {
  job_id: string;
  funding: FundingStatus | null;
  funding_simulated: boolean | null;
  reported_at: string | null;
  funding_confirmed_at: string | null;
  payout_id: string | null;
  payout: PayoutStatus | null;
  payout_method: PayoutMethod | null;
  payout_simulated: boolean | null;
  approved_at: string | null;
  ready_at: string | null;
  paid_at: string | null;
  collected_at: string | null;
}

export interface PaymentConfig {
  mode: 'simulation' | 'live';
  demo: boolean;
  collection: { title: string; number: string; bank: string } | null;
}

export interface NearbyJob {
  id: string; title: string; description: string | null; category: string; city: string; area: string | null;
  wage_pkr: number; scheduled_on: string | null; created_at: string; same_area: boolean; skill_match: boolean;
}

export interface WorkerMatch {
  id: string; first_name: string; skills: string[]; city: string; area: string | null; verified: boolean;
  jobs_done: number; same_area: boolean;
}

export interface Agent { id: string; name: string; city: string; area: string; landmark: string | null; verified: boolean; demo: boolean }

export interface Job {
  id: string;
  customer_id: string;
  worker_id: string | null;
  title: string;
  description: string | null;
  category: string;
  city: string;
  area?: string | null;
  wage_pkr: number;
  status: JobStatus;
  scheduled_on: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payout {
  id: string;
  job_id: string;
  amount_pkr: number;
  method: PayoutMethod;
  reference_code: string | null;
  status: PayoutStatus;
  simulated: boolean;
  created_at: string;
  ready_at: string | null;
  paid_at: string | null;
  collected_at: string | null;
}

export const CATEGORIES = ['Cleaning', 'Cooking', 'Tailoring', 'Embroidery', 'Childcare', 'Beauty', 'Tutoring', 'Other'];

export interface AdminOverview {
  mode?: 'simulation' | 'live';
  funding_reported?: { job_id: string; title: string; city: string; amount: number; reported_at: string; simulated: boolean }[];
  stages: Record<JobStatus, number>;
  collected: number;
  escrow_held: { amount: number; jobs: number };
  payouts_ready: { amount: number; count: number; stale: number };
  disputes: { job_id: string; title: string; city: string; amount: number; reason: string; created_at: string; raised_by: 'customer' | 'worker' }[];
  unverified: { id: string; name: string; city: string | null; skills: string[]; cnic_last4: string | null; created_at: string }[];
  payouts: { name: string; city: string | null; amount: number; method: string; status: PayoutStatus; simulated?: boolean; created_at: string }[];
}
