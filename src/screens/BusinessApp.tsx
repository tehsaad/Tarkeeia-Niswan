import { useEffect, useState } from 'react';
import { View } from 'react-native';
import JobCard, { fee } from '../components/JobCard';
import FindWorkers from '../components/FindWorkers';
import { NetBanner } from '../components/NetBanner';
import type { Place } from '../components/PlacePicker';
import PostJobForm from '../components/PostJobForm';
import { DashShell, Tab } from '../components/shell';
import { Card, ErrorText, Row, Stat, Txt } from '../components/ui';
import { useLoad } from '../hooks/useLoad';
import { inScript, useLang } from '../i18n';
import * as api from '../lib/api';
import type { Job, JobPayment, PaymentConfig, Profile } from '../lib/types';
import { colors, rs } from '../theme';
import About from './About';
import ProfileTab from './ProfileTab';

type K = 'overview' | 'post' | 'find' | 'bills' | 'me';
const HELD = ['funded', 'completed', 'disputed'];

export default function BusinessApp({ profile }: { profile: Profile }) {
  const { t, rtl } = useLang();
  const [tab, setTab] = useState<K>('overview');
  const [about, setAbout] = useState(false);
  const [prefill, setPrefill] = useState<{ skill?: string; place?: Place }>({});
  const { data, loading, err, reload, stale, updatedAt } = useLoad(async () => {
    const [jobs, payments, config] = await Promise.all([api.listMyJobs(profile), api.myJobPayments(), api.paymentConfig()]);
    return { jobs, payments, config };
  }, { jobs: [] as Job[], payments: [] as JobPayment[], config: null as PaymentConfig | null }, `buyer.${profile.id}`);
  const jobs = data.jobs;
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => { api.getNames(jobs.map((j) => j.worker_id ?? '')).then(setNames).catch(() => {}); }, [jobs]);

  if (about) return <About onBack={() => setAbout(false)} />;
  const tabs: Tab<K>[] = [
    { key: 'overview', label: t('جائزہ', 'Overview'), icon: 'chart' },
    { key: 'post', label: t('نیا کام', 'New job'), icon: 'plus' },
    { key: 'find', label: t('کارکن تلاش', 'Find workers'), icon: 'search' },
    { key: 'bills', label: t('بل', 'Bills'), icon: 'cash' },
    { key: 'me', label: t('اکاؤنٹ', 'Account'), icon: 'user' },
  ];

  const paid = jobs.filter((j) => j.status === 'released');
  const spend = paid.reduce((s, j) => s + j.wage_pkr + fee(j.wage_pkr), 0);
  // Counted as held only once the payment is confirmed, never on the buyer's own report.
  const held = jobs.filter((j) => HELD.includes(j.status) && data.payments.find((p) => p.job_id === j.id)?.funding === 'held');
  const heldSum = held.reduce((s, j) => s + j.wage_pkr + fee(j.wage_pkr), 0);
  const awaiting = jobs.filter((j) => j.status === 'completed' || j.status === 'assigned');
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const weekEnd = new Date(today); weekEnd.setDate(weekEnd.getDate() + 7);
  const week = jobs.filter((j) => j.scheduled_on && new Date(j.scheduled_on) >= today && new Date(j.scheduled_on) < weekEnd && j.status !== 'cancelled')
    .sort((a, b) => a.scheduled_on!.localeCompare(b.scheduled_on!));
  const favs = Object.entries(paid.reduce<Record<string, number>>((m, j) => (j.worker_id ? { ...m, [j.worker_id]: (m[j.worker_id] ?? 0) + 1 } : m), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 5);
  const months = paid.reduce<Record<string, Job[]>>((m, j) => { const k = j.updated_at.slice(0, 7); (m[k] ??= []).push(j); return m; }, {});
  const card = (j: Job) => <JobCard key={j.id} job={j} role="customer" otherName={j.worker_id ? names[j.worker_id] : undefined} onChange={reload}
    payment={data.payments.find((p) => p.job_id === j.id)} config={data.config} demo={!!data.config?.demo} />;
  const day = (d: string) => new Date(d).toLocaleDateString(t('ur-PK', 'en-GB'), { weekday: 'short', day: 'numeric', month: 'short' });

  let body;
  if (tab === 'overview') body = (
    <>
      <Txt variant="display" size={30}>{profile.business_name ?? profile.full_name}</Txt>
      <Row gap={12} wrap style={{ alignItems: 'stretch' }}>
        <Stat tone="dark" label={t('کل خرچ', 'Total spend')} value={rs(spend)} note={t(`${paid.length} کام مکمل`, `${paid.length} jobs paid`)} />
        <Stat label={data.config?.mode === 'live' ? t('محفوظ رقم', 'Held for work') : t('محفوظ رقم (فرضی)', 'Held for work (simulated)')} value={rs(heldSum)} note={t(`${held.length} کام`, `${held.length} jobs`)} />
        <Stat label={t('تصدیق کا انتظار', 'Awaiting you')} value={String(awaiting.length)} />
      </Row>
      {awaiting.length ? <><Txt variant="label">{t('آپ کا جواب چاہیے', 'Needs your action')}</Txt>{awaiting.map(card)}</> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        <Card style={{ flex: 2, minWidth: 300 }}>
          <Txt variant="title">{t('اس ہفتے', 'This week')}</Txt>
          {week.length ? week.map((j) => (
            <View key={j.id} style={{ borderTopWidth: 1, borderTopColor: colors.hair, paddingTop: 8, gap: 2 }}>
              <Txt bold>{inScript(j.title, rtl)}</Txt>
              <Row gap={12} wrap>
                <Txt variant="num" bold color={colors.primary}>{day(j.scheduled_on!)}</Txt>
                <Txt variant="muted">{j.worker_id ? names[j.worker_id] ?? '' : t('کارکن کا انتظار', 'No worker yet')}</Txt>
              </Row>
            </View>
          )) : <Txt variant="muted">{t('اگلے سات دن میں کوئی کام طے نہیں۔', 'Nothing scheduled in the next seven days.')}</Txt>}
        </Card>
        <Card style={{ flex: 1, minWidth: 240 }}>
          <Txt variant="title">{t('پسندیدہ کارکن', 'Regular workers')}</Txt>
          {favs.length ? favs.map(([id, n]) => (
            <Row key={id} style={{ justifyContent: 'space-between' }}>
              <Txt>{names[id] ?? '…'}</Txt><Txt variant="muted">{t(`${n} کام`, `${n} jobs`)}</Txt>
            </Row>
          )) : <Txt variant="muted">{t('مکمل کاموں کے بعد یہاں نظر آئیں گی۔', 'Workers appear here after paid jobs.')}</Txt>}
        </Card>
      </View>
      <Txt variant="label">{t('تمام کام', 'All jobs')}</Txt>
      {jobs.filter((j) => !awaiting.includes(j)).map(card)}
      {!loading && !jobs.length ? <Txt variant="muted">{t('ابھی کوئی کام نہیں۔ "نیا کام" سے شروع کریں۔', 'No jobs yet. Start from "New job".')}</Txt> : null}
    </>
  );
  else if (tab === 'post') body = (
    <View style={{ maxWidth: 560, gap: 14 }}>
      <Txt variant="display" size={28}>{t('نیا کام', 'New job')}</Txt>
      <Txt variant="muted">{t('کئی کارکن چاہییں؟ ہر دن یا ہر کارکن کے لیے الگ کام پوسٹ کریں۔', 'Need several workers? Post one job per day or per worker.')}</Txt>
      <PostJobForm key={prefill.skill ?? 'x'} city={prefill.place?.city ?? profile.city ?? ''} area={prefill.place?.area ?? profile.area ?? ''} category={prefill.skill}
        draftKey={`job.${profile.id}`} onPosted={() => { setPrefill({}); reload(); setTab('overview'); }} />
    </View>
  );
  else if (tab === 'find') body = (
    <View style={{ maxWidth: 640, gap: 14 }}>
      <FindWorkers city={profile.city ?? ''} area={profile.area ?? ''} onPost={(skill, place) => { setPrefill({ skill, place }); setTab('post'); }} />
    </View>
  );
  else if (tab === 'bills') body = (
    <>
      <Txt variant="display" size={28}>{t('ماہانہ بل', 'Monthly bills')}</Txt>
      {Object.keys(months).sort().reverse().map((m) => {
        const list = months[m];
        const wages = list.reduce((s, j) => s + j.wage_pkr, 0);
        const fees = list.reduce((s, j) => s + fee(j.wage_pkr), 0);
        return (
          <Card key={m}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="title">{new Date(m + '-01').toLocaleDateString(t('ur-PK', 'en-GB'), { month: 'long', year: 'numeric' })}</Txt>
              <Txt variant="num" bold size={20} color={colors.primary}>{rs(wages + fees)}</Txt>
            </Row>
            {list.map((j) => (
              <Row key={j.id} style={{ justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.hair, paddingTop: 6 }}>
                <Txt style={{ flex: 1 }}>{inScript(j.title, rtl)}{j.worker_id && names[j.worker_id] ? ` · ${names[j.worker_id]}` : ''}</Txt>
                <Txt variant="num">{rs(j.wage_pkr)}</Txt>
              </Row>
            ))}
            <Txt variant="muted">{t(`اجرت ${rs(wages)} + فیس ${rs(fees)}`, `Wages ${rs(wages)} + fees ${rs(fees)}`)}</Txt>
          </Card>
        );
      })}
      {!Object.keys(months).length ? <Txt variant="muted">{t('ادائیگی کے بعد بل یہاں بنیں گے۔', 'Bills appear here once you have paid for work.')}</Txt> : null}
    </>
  );
  else body = <View style={{ maxWidth: 560, gap: 14 }}><ProfileTab profile={profile} onAbout={() => setAbout(true)} /></View>;

  return (
    <DashShell title={t('ترقیِ نسواں', 'Taraqqi-e-Niswan')} tabs={tabs} active={tab} onTab={setTab} refreshing={loading} onRefresh={reload}>
      <NetBanner stale={stale} updatedAt={updatedAt} onRetry={reload} />
      <ErrorText msg={err} />
      {body}
    </DashShell>
  );
}
