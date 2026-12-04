export type Role = 'worker' | 'customer';
export type JobStatus = 'open' | 'assigned' | 'funded' | 'completed' | 'released' | 'disputed' | 'cancelled';

export interface Profile {
  id: string;
  role: Role;
  full_name: string;
  phone: string;
  city: string | null;
  skills: string[];
  cnic_last4: string | null;
  language: string;
  whatsapp_opt_in: boolean;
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
  created_at: string;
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

export const CATEGORIES = ['Tailoring', 'Cooking', 'Cleaning', 'Embroidery', 'Beauty', 'Tutoring', 'Childcare', 'Other'];
