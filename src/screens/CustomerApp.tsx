import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { HijabMark } from '../components/icons';
import JobCard from '../components/JobCard';
import FindWorkers from '../components/FindWorkers';
import { NetBanner } from '../components/NetBanner';
import type { Place } from '../components/PlacePicker';
import PostJobForm from '../components/PostJobForm';
import { PhoneShell, Tab } from '../components/shell';
import { Button, Card, ErrorText, Row, Txt } from '../components/ui';
import { useLoad } from '../hooks/useLoad';
import { useLang } from '../i18n';
import * as api from '../lib/api';
import type { Job, JobPayment, PaymentConfig, Profile } from '../lib/types';
import { colors } from '../theme';
import About from './About';
import ProfileTab from './ProfileTab';

type K = 'home' | 'post' | 'find' | 'me';

export default function CustomerApp({ profile }: { profile: Profile }) {
  const { t } = useLang();
  const [tab, setTab] = useState<K>('home');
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
    { key: 'home', label: t('گھر', 'Home'), icon: 'home' },
    { key: 'post', label: t('نیا کام', 'New job'), icon: 'plus' },
    { key: 'find', label: t('تلاش', 'Find'), icon: 'search' },
    { key: 'me', label: t('میں', 'Me'), icon: 'user' },
  ];
  const needsYou = jobs.filter((j) => j.status === 'assigned' || j.status === 'completed');
  const active = jobs.filter((j) => !needsYou.includes(j) && !['released', 'cancelled'].includes(j.status));
  const past = jobs.filter((j) => ['released', 'cancelled'].includes(j.status));
  const card = (j: Job) => <JobCard key={j.id} job={j} role="customer" otherName={j.worker_id ? names[j.worker_id] : undefined} onChange={reload}
    payment={data.payments.find((p) => p.job_id === j.id)} config={data.config} demo={!!data.config?.demo} />;

  let body;
  if (tab === 'home') body = (
    <>
      <Row gap={12}>
        <View style={{ flex: 1 }}>
          <Txt variant="muted">{t('السلام علیکم', 'Assalam-o-alaikum')}</Txt>
          <Txt variant="title">{profile.full_name}</Txt>
        </View>
        <HijabMark size={44} />
      </Row>
      <Card tone="primary" style={{ padding: 20, gap: 10 }}>
        <Txt variant="display" size={22} color="#fff">{t('آج کس کام میں مدد چاہیے؟', 'What do you need help with today?')}</Txt>
        <Button variant="money" title={t('نیا کام پوسٹ کریں', 'Post a job')} onPress={() => setTab('post')} style={{ alignSelf: 'flex-start' }} />
      </Card>
      {needsYou.length ? <Txt variant="label">{t('آپ کا جواب چاہیے', 'Needs your action')}</Txt> : null}
      {needsYou.map(card)}
      {active.length ? <Txt variant="label">{t('جاری کام', 'In progress')}</Txt> : null}
      {active.map(card)}
      {past.length ? <Txt variant="label">{t('پرانے کام', 'Past jobs')}</Txt> : null}
      {past.map(card)}
      {!loading && !jobs.length ? <Txt variant="muted">{t('ابھی کوئی کام نہیں۔ پہلا کام پوسٹ کریں۔', 'No jobs yet. Post your first one.')}</Txt> : null}
    </>
  );
  else if (tab === 'post') body = (
    <>
      <Txt variant="display" size={26}>{t('نیا کام', 'New job')}</Txt>
      <PostJobForm key={prefill.skill ?? 'x'} city={prefill.place?.city ?? profile.city ?? ''} area={prefill.place?.area ?? profile.area ?? ''} category={prefill.skill}
        draftKey={`job.${profile.id}`} onPosted={() => { setPrefill({}); reload(); setTab('home'); }} />
    </>
  );
  else if (tab === 'find') body = <FindWorkers city={profile.city ?? ''} area={profile.area ?? ''} onPost={(skill, place) => { setPrefill({ skill, place }); setTab('post'); }} />;
  else body = <ProfileTab profile={profile} onAbout={() => setAbout(true)} />;

  return (
    <PhoneShell tabs={tabs} active={tab} onTab={setTab} refreshing={loading} onRefresh={reload}>
      <NetBanner stale={stale} updatedAt={updatedAt} onRetry={reload} />
      <ErrorText msg={err} />
      {body}
      {tab === 'home' && data.config?.mode !== 'live' ? <Txt variant="small" color={colors.muted}>{t('پائلٹ: رقم کی تصدیق اور ادائیگی ابھی فرضی ہیں۔', 'Pilot: payment confirmation and payout are simulated.')}</Txt> : null}
    </PhoneShell>
  );
}
