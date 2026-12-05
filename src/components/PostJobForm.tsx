import { useState } from 'react';
import { VoiceHint } from './Mic';
import { VoiceFormFill, type Values } from './VoiceForm';
import { JOB_SCHEMA } from '../lib/voiceSchemas';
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
  const current: Values = { title, description: desc, category: cat, city, wage_pkr: wage ? w : undefined, scheduled_on: day === 'any' ? undefined : day };

  // Shared by the typed form and by "Yes, save" after speaking.
  const save = async (v: Values) => {
    const title = String(v.title ?? '').trim(), city = String(v.city ?? '').trim();
    const wage = Math.round(Number(v.wage_pkr));
    if (title.length < 3) throw new Error(t('کام کا مختصر نام لکھیں', 'Add a short title'));
    if (!city) throw new Error(t('شہر لکھیں', 'Add the city'));
    if (!(wage >= 100)) throw new Error(t('اجرت کم از کم 100 روپے ہو', 'Wage must be at least Rs 100'));
    const category = CATEGORIES.includes(String(v.category)) ? String(v.category) : 'Other';
    const sched = /^\d{4}-\d{2}-\d{2}$/.test(String(v.scheduled_on ?? '')) ? String(v.scheduled_on) : null;
    await api.postJob({ title, description: String(v.description ?? '').trim(), category, city, wage_pkr: wage, scheduled_on: sched });
    onPosted();
  };
  const submit = async () => {
    setErr(null); setBusy(true);
    try { await save(current); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const fill = (v: Values) => {
    if (v.title) setTitle(String(v.title));
    if (v.description) setDesc(String(v.description));
    if (CATEGORIES.includes(String(v.category))) setCat(String(v.category));
    if (v.city) setCity(String(v.city));
    if (v.wage_pkr) setWage(String(Math.round(Number(v.wage_pkr))));
    if (v.scheduled_on) setDay(String(v.scheduled_on));
  };
  const dayLabel = (d: unknown) => days.find((x) => x.key === d)?.label
    ?? new Date(String(d)).toLocaleDateString(t('ur-PK', 'en-GB'), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={{ gap: 14 }}>
      <Txt variant="display" size={24}>{t('نیا کام پوسٹ کریں', 'Post a job')}</Txt>
      <VoiceFormFill form="job" schema={JOB_SCHEMA} current={current} context={{ city }} onFill={fill} onSave={save}
        example={t('کل لاہور میں دس کرتوں کی سلائی، کپڑا کٹا ہوا ہے، چار ہزار روپے', 'Stitch 10 kurtas in Lahore tomorrow, cloth is cut, four thousand rupees')}
        fields={[
          { key: 'title', label: t('کام کا نام', 'Title'), required: () => true },
          { key: 'category', label: t('قسم', 'Kind of work'), show: (v) => t(...(CATEGORY_LABELS[String(v)] ?? CATEGORY_LABELS.Other)) },
          { key: 'description', label: t('تفصیل', 'Details') },
          { key: 'city', label: t('شہر', 'City'), required: () => true },
          { key: 'scheduled_on', label: t('دن', 'Day'), show: dayLabel },
          { key: 'wage_pkr', label: t('اجرت', 'Wage'), show: (v) => rs(Number(v)), required: () => true },
        ]} fallback={<VoiceHint />} />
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
      <Txt variant="small">{t('رقم تب جمع ہوتی ہے جب کوئی کارکن کام قبول کر لے، اور آپ کی تصدیق پر جاری ہوتی ہے۔', 'You pay into escrow only after a worker accepts. She is paid when you confirm.')}</Txt>
      <ErrorText msg={err} />
      <Button title={t('کام پوسٹ کریں', 'Post job')} onPress={submit} busy={busy} />
    </View>
  );
}
