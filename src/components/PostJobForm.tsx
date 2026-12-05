import { useState } from 'react';
import { VoiceHint } from './Mic';
import { View } from 'react-native';
import { CATEGORY_LABELS, useLang } from '../i18n';
import * as api from '../lib/api';
import { CATEGORIES } from '../lib/types';
import { fee } from './JobCard';
import { Button, Chips, ErrorText, Field, Txt } from './ui';
import { rs } from '../theme';

const isoDay = (offset: number) => {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

export default function PostJobForm({ city: defaultCity, category: initialCat, onPosted }: {
  city: string; category?: string; onPosted: () => void;
}) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState(initialCat ?? CATEGORIES[0]);
  const [city, setCity] = useState(defaultCity);
  const [wage, setWage] = useState('');
  const [day, setDay] = useState<string>('any');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const days = [
    { key: 'any', label: t('کوئی بھی دن', 'Any day') },
    { key: isoDay(0), label: t('آج', 'Today') },
    { key: isoDay(1), label: t('کل', 'Tomorrow') },
    ...[2, 3, 4, 5, 6].map((n) => ({
      key: isoDay(n),
      label: new Date(isoDay(n)).toLocaleDateString(t('ur-PK', 'en-GB'), { weekday: 'short', day: 'numeric' }),
    })),
  ];

  const w = parseInt(wage, 10);
  const submit = async () => {
    setErr(null);
    if (title.trim().length < 3) return setErr(t('کام کا مختصر نام لکھیں', 'Add a short title'));
    if (!city.trim()) return setErr(t('شہر لکھیں', 'Add the city'));
    if (!(w >= 100)) return setErr(t('اجرت کم از کم 100 روپے ہو', 'Wage must be at least Rs 100'));
    setBusy(true);
    try {
      await api.postJob({ title: title.trim(), description: desc.trim(), category: cat, city: city.trim(), wage_pkr: w, scheduled_on: day === 'any' ? null : day });
      onPosted();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <View style={{ gap: 14 }}>
      <Txt variant="display" size={24}>{t('نیا کام پوسٹ کریں', 'Post a job')}</Txt>
      <VoiceHint />
      <Chips options={CATEGORIES.map((c) => ({ key: c, label: t(...CATEGORY_LABELS[c]) }))} value={[cat]} onChange={(v) => setCat(v[0])} />
      <Field label={t('کام کا نام', 'Title')} placeholder={t('مثلاً: 5 جوڑوں کی سلائی', 'e.g. Stitch 5 suits')} value={title} onChangeText={setTitle} />
      <Field label={t('تفصیل', 'Details')} multiline value={desc} onChangeText={setDesc} />
      <Field label={t('شہر', 'City')} value={city} onChangeText={setCity} />
      <Txt variant="label">{t('کس دن؟', 'Which day?')}</Txt>
      <Chips options={days} value={[day]} onChange={(v) => setDay(v[0])} />
      <Field label={t('اجرت (روپے)', 'Wage (PKR)')} ltr keyboardType="number-pad" value={wage} onChangeText={setWage} />
      {w >= 100 ? (
        <Txt variant="muted">{t(`کارکن کو پوری ${rs(w)} ملیں گے۔ منتقلی کی فیس ${rs(fee(w))} آپ دیں گے۔`, `She gets the full ${rs(w)}. You pay the ${rs(fee(w))} transfer fee.`)}</Txt>
      ) : null}
      <Txt variant="small">{t('رقم تب جمع ہوتی ہے جب کوئی کارکن کام قبول کر لے، اور آپ کی تصدیق پر جاری ہوتی ہے۔', 'You pay into escrow only after a worker accepts. She is paid when you confirm.')}{' '}{t('(پائلٹ: ادائیگیاں فرضی ہیں)', '(Pilot: payments are simulated)')}</Txt>
      <ErrorText msg={err} />
      <Button title={t('کام پوسٹ کریں', 'Post job')} onPress={submit} busy={busy} />
    </View>
  );
}
