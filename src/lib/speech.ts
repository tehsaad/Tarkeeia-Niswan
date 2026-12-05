// Speak instead of type. Uses the browser's own speech recognition (Chrome on
// Android and desktop, Edge, Safari). Nothing is recorded or stored by us: the
// browser turns speech into text, and the text goes into the field, where she
// can check and correct it before anything is sent.
import { Platform } from 'react-native';
import type { Lang } from '../i18n';

type Rec = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};

function ctor(): (new () => Rec) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => ctor() !== null;

/** Speech language for the app language. Urdu recognition also serves Punjabi, Pashto and Balochi speakers best. */
const SPEECH_LANG: Record<Lang, string> = { ur: 'ur-PK', en: 'en-US', pa: 'ur-PK', sd: 'ur-PK', ps: 'ur-PK', bal: 'ur-PK' };

export type SpeechError = 'denied' | 'no-speech' | 'network' | 'other';

/** Start listening. Returns a function that stops. */
export function listen(lang: Lang, h: {
  onText: (text: string, final: boolean) => void;
  onError: (e: SpeechError) => void;
  onEnd: () => void;
}): () => void {
  const C = ctor();
  if (!C) { h.onError('other'); h.onEnd(); return () => {}; }
  const r = new C();
  r.lang = SPEECH_LANG[lang] ?? 'ur-PK';
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  r.onresult = (e) => {
    let text = '', final = false;
    for (let i = 0; i < e.results.length; i++) { text += e.results[i][0].transcript; final = e.results[i].isFinal; }
    h.onText(text.trim(), final);
  };
  r.onerror = (e) => h.onError(
    e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied'
      : e.error === 'no-speech' ? 'no-speech'
        : e.error === 'network' ? 'network' : 'other');
  r.onend = () => h.onEnd();
  try { r.start(); } catch { h.onError('other'); h.onEnd(); }
  return () => { try { r.stop(); } catch { /* already stopped */ } };
}

const DIGIT_WORDS: Record<string, string> = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
  'صفر': '0', 'زیرو': '0', 'ایک': '1', 'دو': '2', 'تین': '3', 'چار': '4', 'پانچ': '5', 'چھ': '6', 'چھے': '6', 'سات': '7', 'آٹھ': '8', 'نو': '9',
};

const MULT: Record<string, number> = { 'ہزار': 1000, thousand: 1000, 'سو': 100, hundred: 100, 'لاکھ': 100000, lakh: 100000 };

/**
 * Spoken numbers to digits. A phone number said digit by digit stays a string of
 * digits ("zero three zero zero…" → "0300…"); an amount with hundreds or
 * thousands is added up ("چار ہزار پانچ سو" → "4500", "4 thousand" → "4000").
 */
export function spokenToDigits(text: string): string {
  const s = text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const words = s.toLowerCase().replace(/,/g, '').split(/\s+/).filter(Boolean)
    .map((w) => DIGIT_WORDS[w] ?? w);
  if (!words.some((w) => w in MULT)) return words.join('').replace(/\D/g, '');
  let total = 0, cur = 0;
  for (const w of words) {
    if (w in MULT) { const m = MULT[w]; if (m >= 1000) { total += (cur || 1) * m; cur = 0; } else cur = (cur || 1) * m; }
    else if (/^\d+$/.test(w)) cur += Number(w);
  }
  return String(total + cur);
}
