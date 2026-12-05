// Coarse areas (well-known neighbourhoods or towns) for matching nearby work.
// Only a neighbourhood is ever shared, never a street or house number; the
// server refuses any area with digits in it. Other cities can type an area.
export const AREAS: Record<string, string[]> = {
  Lahore: ['Gulberg', 'Model Town', 'Johar Town', 'Iqbal Town', 'Shadman', 'Samanabad', 'Township', 'Walled City', 'Cantt', 'DHA'],
  Karachi: ['Clifton', 'Saddar', 'Gulshan-e-Iqbal', 'North Nazimabad', 'Korangi', 'Lyari', 'Malir', 'Orangi'],
  Islamabad: ['G-Sectors', 'F-Sectors', 'I-Sectors', 'Bara Kahu', 'Tarnol'],
  Rawalpindi: ['Saddar', 'Satellite Town', 'Raja Bazaar', 'Chaklala', 'Westridge'],
  Faisalabad: ['Ghulam Muhammadabad', 'Madina Town', 'Peoples Colony', 'Jinnah Colony'],
  Peshawar: ['Hayatabad', 'University Town', 'Saddar', 'Gulbahar', 'Board'],
  Multan: ['Gulgasht', 'Cantt', 'Shah Rukn-e-Alam', 'Mumtazabad'],
  Mardan: ['Sheikh Maltoon', 'Par Hoti', 'Bagh-e-Iram'],
};
export const CITIES = Object.keys(AREAS);
export const areasFor = (city: string | null | undefined) =>
  AREAS[Object.keys(AREAS).find((c) => c.toLowerCase() === (city ?? '').trim().toLowerCase()) ?? ''] ?? [];
/** The same rule as the server: a neighbourhood name, not an address. */
export const isCoarseArea = (a: string) => a.trim().length === 0 || (a.trim().length >= 2 && a.trim().length <= 40 && !/\d/.test(a));
