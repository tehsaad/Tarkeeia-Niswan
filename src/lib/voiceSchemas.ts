// The JSON schemas sent with a recording, so the n8n workflow knows exactly
// which fields each form has. Descriptions are written for the AI model: they
// say how people tend to say each thing, in Urdu or English.
import type { JsonSchema } from './voiceForm';
import { CATEGORIES } from './types';

export const JOB_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string', maxLength: 80, description: 'Short name of the work, in the words and language the speaker used, e.g. "10 کرتوں کی سلائی" or "Stitch 10 kurtas for Eid". Not a whole sentence.' },
    description: { type: 'string', maxLength: 400, description: 'Any extra details the speaker gave: what is ready, where the work happens, food, timing. Empty if none.' },
    category: { type: 'string', enum: CATEGORIES, description: 'Kind of work. سلائی/stitching → Tailoring, کڑھائی → Embroidery, کھانا/cooking → Cooking, صفائی/cleaning → Cleaning, بچوں کی دیکھ بھال → Childcare, بیوٹی/مہندی/parlour → Beauty, ٹیوشن/پڑھانا → Tutoring, anything else (packing etc.) → Other.' },
    city: { type: 'string', description: 'City in Pakistan, in English spelling, e.g. Lahore, Karachi, Faisalabad. Only if the speaker said one.' },
    wage_pkr: { type: 'integer', minimum: 100, maximum: 1000000, description: 'Total pay for the job in Pakistani rupees, as digits. "چار ہزار" → 4000, "ڈھائی ہزار" → 2500, "ڈیڑھ ہزار" → 1500, "پانچ سو" → 500.' },
    scheduled_on: { type: 'string', format: 'date', description: 'The day of the work as YYYY-MM-DD, worked out from context.today: "آج"/today, "کل"/tomorrow (the next day), "پرسوں" (two days ahead), or a weekday name (its next date). Leave out if no day was said.' },
  },
  required: ['title', 'category', 'city', 'wage_pkr'],
};

export const PROFILE_SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    role: { type: 'string', enum: ['worker', 'customer'], description: '"worker" if she wants to find work ("کام چاہیے", "میں درزن ہوں"); "customer" if they want to hire someone. Leave out if unclear.' },
    full_name: { type: 'string', maxLength: 80, description: 'The speaker\'s own full name, as said, in the script of the language spoken.' },
    phone: { type: 'string', pattern: '^03\\d{9}$', description: 'Pakistani mobile number as 11 digits starting 03, e.g. "صفر تین صفر صفر…" → "0300…". Change +92 or 92 at the start to 0.' },
    city: { type: 'string', description: 'City in Pakistan, in English spelling, e.g. Lahore.' },
    skills: { type: 'array', items: { type: 'string', enum: CATEGORIES }, description: 'Kinds of work she can do, mapped to these values (سلائی → Tailoring, کڑھائی → Embroidery, کھانا → Cooking, صفائی → Cleaning, بچے سنبھالنا → Childcare, بیوٹی/مہندی → Beauty, پڑھانا → Tutoring, other → Other).' },
    cnic_last4: { type: 'string', pattern: '^\\d{4}$', description: 'Only the LAST 4 digits of her CNIC (شناختی کارڈ). If she says the whole number, keep only the last 4 digits.' },
    account_type: { type: 'string', enum: ['individual', 'business'], description: '"business" if a customer is hiring for a shop or company, otherwise "individual".' },
    business_name: { type: 'string', maxLength: 80, description: 'Name of the shop or business, only for a business.' },
  },
  required: ['role', 'full_name', 'phone', 'city'],
};
