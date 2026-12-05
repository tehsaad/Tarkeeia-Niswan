import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { translate } from './translations';

// Urdu is the default. Every string in the app is written in Urdu and English
// (t('اردو', 'English')). Punjabi, Sindhi, Pashto and Balochi use their own
// text for the main screens (translations.ts) and Urdu for the rest.
export type Lang = 'ur' | 'en' | 'pa' | 'sd' | 'ps' | 'bal';

export const LANGS: { code: Lang; label: string }[] = [
  { code: 'ur', label: 'اردو' },
  { code: 'en', label: 'English' },
  { code: 'pa', label: 'پنجابی' },
  { code: 'sd', label: 'سنڌي' },
  { code: 'ps', label: 'پښتو' },
  { code: 'bal', label: 'بلوچی' },
];

type Ctx = {
  lang: Lang;
  rtl: boolean;
  setLang: (l: Lang) => void;
  t: (ur: string, en: string) => string;
};

const LangContext = createContext<Ctx>({ lang: 'ur', rtl: true, setLang: () => {}, t: (ur) => ur });
const KEY = 'tn.lang';

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('ur');

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => { if (v && LANGS.some((l) => l.code === v)) setLangState(v as Lang); }).catch(() => {});
  }, []);

  const rtl = lang !== 'en';

  // Web: set <html lang/dir>, and hand the choice to translate.js once it is added.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [lang, rtl]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(KEY, l).catch(() => {});
  }, []);

  const value = useMemo<Ctx>(() => ({
    lang, rtl, setLang,
    t: (ur: string, en: string) => (lang === 'en' ? en : lang === 'ur' ? ur : translate(lang, en) ?? ur),
  }), [lang, rtl, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

export const CATEGORY_LABELS: Record<string, [string, string]> = {
  Cleaning: ['صفائی', 'Cleaning'],
  Cooking: ['کھانا پکانا', 'Cooking'],
  Tailoring: ['سلائی', 'Tailoring'],
  Embroidery: ['کڑھائی', 'Embroidery'],
  Childcare: ['بچوں کی دیکھ بھال', 'Childcare'],
  Beauty: ['بیوٹی', 'Beauty'],
  Tutoring: ['ٹیوشن', 'Tutoring'],
  Other: ['دیگر', 'Other'],
};

export const STATUS_LABELS: Record<string, [string, string]> = {
  open: ['کھلا', 'Open'],
  assigned: ['رقم جمع کرانی ہے', 'Awaiting payment'],
  funded: ['فرضی ایسکرو', 'In escrow (simulated)'],
  completed: ['کام مکمل', 'Work done'],
  released: ['رقم جاری', 'Paid'],
  disputed: ['تنازع', 'Dispute'],
  cancelled: ['منسوخ', 'Cancelled'],
  ready: ['فرضی · تیار', 'Simulated · ready'],
  collected: ['وصول', 'Collected'],
};

/**
 * A two-language text such as "مٹھائی کے 200 ڈبے · Pack 200 sweet boxes": show only the
 * half in the reader's script, so Urdu and English words do not get mixed up.
 */
export function inScript(text: string, rtl: boolean): string {
  const parts = text.split(' · ');
  if (parts.length !== 2) return text;
  const arabic = (s: string) => /[\u0600-\u06FF]/.test(s);
  const [a, b] = parts;
  if (arabic(a) === arabic(b)) return text;
  return rtl ? (arabic(a) ? a : b) : (arabic(a) ? b : a);
}
