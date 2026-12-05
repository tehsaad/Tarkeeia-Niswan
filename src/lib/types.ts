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
}

export interface Job {
  id: string;
  customer_id: string;
  worker_id: string | null;
  title: string;
  description: string | null;
  category: string;
  city: string;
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
  method: string;
  reference_code: string;
  status: 'ready' | 'collected';
  created_at: string;
}

export const CATEGORIES = ['Cleaning', 'Cooking', 'Tailoring', 'Embroidery', 'Childcare', 'Beauty', 'Tutoring', 'Other'];

export interface AdminOverview {
  stages: Record<JobStatus, number>;
  collected: number;
  escrow_held: { amount: number; jobs: number };
  payouts_ready: { amount: number; count: number; stale: number };
  disputes: { job_id: string; title: string; city: string; amount: number; reason: string; created_at: string; raised_by: 'customer' | 'worker' }[];
  unverified: { id: string; name: string; city: string | null; skills: string[]; cnic_last4: string | null; created_at: string }[];
  payouts: { ref: string; name: string; city: string | null; amount: number; method: string; status: 'ready' | 'collected'; created_at: string }[];
}
