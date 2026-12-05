import { useEffect, useRef, useState } from 'react';
import { VoiceHint } from './Mic';
import { View } from 'react-native';
import { CATEGORY_LABELS, useLang } from '../i18n';
import * as api from '../lib/api';
import { isCoarseArea } from '../lib/areas';
import { clearDraft, newKey, readDraft, runAction, writeDraft } from '../lib/net';
import { CATEGORIES } from '../lib/types';
import { fee } from './JobCard';
import { PlacePicker } from './PlacePicker';
import { Button, Card, ErrorText, Field, Live, Row, Chips, Txt } from './ui';
import { rs } from '../theme';

type Draft = { title: string; desc: string; cat: string; city: string; area: string; wage: string; day: string; key: string };

const isoDay = (offset: number) => {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
};

/**
 * Post a job. What is typed is kept on the phone as a draft until the server
 * has the job, so a dropped connection or a closed tab loses nothing. Each
 * draft carries one key: sending it twice (a retry after a lost response)
 * gives back the same job, never a second one.
 */
export default function PostJobForm({ city: defaultCity, area: defaultArea, category: initialCat, onPosted, draftKey = 'job' }: {
  city: string; area?: string; category?: string; onPosted: () => void; draftKey?: string;
}) {
  const { t } = useLang();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [cat, setCat] = useState(initialCat ?? CATEGORIES[0]);
  const [city, setCity] = useState(defaultCity);
  const [area, setArea] = useState(defaultArea ?? '');
  const [wage, setWage] = useState('');
  const [day, setDay] = useState<string>('any');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const key = useRef(newKey());
  const loaded = useRef(false);

  useEffect(() => {
    readDraft<Draft>(draftKey).then((d) => {
      if (d) {
        setTitle(d.title); setDesc(d.desc); setCat(initialCat ?? d.cat); setCity(d.city || defaultCity); setArea(d.area);
        setWage(d.wage); setDay(d.day); key.current = d.key;
        if (d.title || d.wage) setNote(t('آپ کا پچھلا مسودہ واپس لایا گیا۔', 'Your earlier draft was restored.'));
      }
      loaded.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => {
    if (loaded.current) writeDraft(draftKey, { title, desc, cat, city, area, wage, day, key: key.current } satisfies Draft);
  }, [draftKey, title, desc, cat, city, area, wage, day]);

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
  const check = () => {
    setErr(null);
    if (title.trim().length < 3) return setErr(t('کام کا مختصر نام لکھیں', 'Add a short title'));
    if (!city.trim()) return setErr(t('شہر چنیں', 'Choose the city'));
    if (!isCoarseArea(area)) return setErr(t('علاقے میں صرف محلے کا نام لکھیں', 'Area must be a neighbourhood name only'));
    if (!(w >= 100)) return setErr(t('اجرت کم از کم 100 روپے ہو', 'Wage must be at least Rs 100'));
    setReview(true);
  };
  const submit = async () => {
    setErr(null); setBusy(true);
    const send = () => api.postJob({ title: title.trim(), description: desc.trim(), category: cat, city: city.trim(), area: area.trim() || null,
      wage_pkr: w, scheduled_on: day === 'any' ? null : day, client_key: key.current });
    try {
      // The server returns the existing job for a repeated key, so "check" is simply sending again.
      const r = await runAction(send, async () => false,
        () => setNote(t('کنکشن ٹوٹ گیا۔ پتہ نہیں کام پوسٹ ہوا یا نہیں۔ انٹرنیٹ آنے پر ہم دوبارہ دیکھیں گے؛ دوہرا کام نہیں بنے گا۔',
          'Connection lost. We do not know yet whether the job was posted. We will check when you are back online; it will not be posted twice.')));
      if (r === 'done') { await clearDraft(draftKey); key.current = newKey(); setReview(false); onPosted(); }
      else setNote(t('ابھی تصدیق نہیں ہو سکی۔ مسودہ محفوظ ہے؛ انٹرنیٹ آنے پر دوبارہ "پوسٹ کریں" دبائیں، دوہرا کام نہیں بنے گا۔',
        'Not confirmed yet. Your draft is saved; when you are online, press "Post job" again. It will not be posted twice.'));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (review) return (
    <View style={{ gap: 14 }}>
      <Txt variant="display" size={24}>{t('دیکھ لیں، پھر پوسٹ کریں', 'Check, then post')}</Txt>
      <Card>
        <Txt bold>{title.trim()}</Txt>
        <Txt>{t(...CATEGORY_LABELS[cat])} · {area.trim() ? `${area.trim()}, ` : ''}{city.trim()}</Txt>
        <Txt>{days.find((d) => d.key === day)?.label}</Txt>
        <Txt variant="num" bold size={22}>{t(`طے شدہ اجرت: ${rs(w)}`, `Agreed wage: ${rs(w)}`)}</Txt>
        <Txt variant="muted">{t(`آپ کل ${rs(w + fee(w))} دیں گے (فیس سمیت)۔`, `You will pay ${rs(w + fee(w))} in total, including the fee.`)}</Txt>
      </Card>
      {note ? <Live tone="warn">{note}</Live> : null}
      <ErrorText msg={err} />
      <Row gap={8} wrap>
        <Button title={t('کام پوسٹ کریں', 'Post job')} onPress={submit} busy={busy} />
        <Button variant="outline" title={t('واپس، تبدیل کریں', 'Back, edit')} onPress={() => setReview(false)} disabled={busy} />
      </Row>
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <Txt variant="display" size={24}>{t('نیا کام پوسٹ کریں', 'Post a job')}</Txt>
      <VoiceHint />
      <Chips options={CATEGORIES.map((c) => ({ key: c, label: t(...CATEGORY_LABELS[c]) }))} value={[cat]} onChange={(v) => setCat(v[0])} />
      <Field label={t('کام کا نام', 'Title')} placeholder={t('مثلاً: 5 جوڑوں کی سلائی', 'e.g. Stitch 5 suits')} value={title} onChangeText={setTitle} />
      <Field label={t('تفصیل', 'Details')} multiline value={desc} onChangeText={setDesc} />
      <PlacePicker value={{ city, area }} onChange={(p) => { setCity(p.city); setArea(p.area); }} />
      <Txt variant="label">{t('کس دن؟', 'Which day?')}</Txt>
      <Chips options={days} value={[day]} onChange={(v) => setDay(v[0])} />
      <Field label={t('اجرت (روپے)', 'Wage (PKR)')} ltr keyboardType="number-pad" value={wage} onChangeText={setWage} />
      {w >= 100 ? (
        <Txt variant="muted">{t(`کارکن کو پوری ${rs(w)} ملیں گے۔ منتقلی کی فیس ${rs(fee(w))} آپ دیں گے۔`, `She gets the full ${rs(w)}. You pay the ${rs(fee(w))} transfer fee.`)}</Txt>
      ) : null}
      <Txt variant="small">{t('رقم تب جمع ہوتی ہے جب کوئی کارکن کام قبول کر لے، اور آپ کی تصدیق پر جاری ہوتی ہے۔', 'You pay in only after a worker accepts. She is paid after the payment is confirmed and you approve release.')}{' '}{t('(پائلٹ: ادائیگیاں فرضی ہیں)', '(Pilot: payments are simulated)')}</Txt>
      {note ? <Live tone="info">{note}</Live> : null}
      <Txt variant="small">{t('آپ کا لکھا ہوا اس فون پر محفوظ رہتا ہے جب تک کام پوسٹ نہ ہو جائے۔', 'What you type is kept on this phone until the job is posted.')}</Txt>
      <ErrorText msg={err} />
      <Button title={t('آگے: دیکھ لیں', 'Next: review')} onPress={check} />
    </View>
  );
}
