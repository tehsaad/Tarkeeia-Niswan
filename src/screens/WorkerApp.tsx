import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { HijabMark, Icon } from '../components/icons';
import JobCard from '../components/JobCard';
import { useCountUp } from '../components/motion';
import { PhoneShell, Tab } from '../components/shell';
import { Card, ErrorText, Row, Stat, Txt } from '../components/ui';
import { useLoad } from '../hooks/useLoad';
import { useLang } from '../i18n';
import * as api from '../lib/api';
import type { Job, Payout, Profile } from '../lib/types';
import { colors, rs } from '../theme';
import About from './About';
import Collect from './Collect';
import ProfileTab from './ProfileTab';

type K = 'home' | 'jobs' | 'money' | 'me';

export default function WorkerApp({ profile }: { profile: Profile }) {
  const { t } = useLang();
  const [tab, setTab] = useState<K>('home');
  const [collect, setCollect] = useState<Payout | null>(null);
  const [about, setAbout] = useState(false);
  const { data, loading, err, reload } = useLoad(async () => {
    const [mine, open, payouts] = await Promise.all([api.listMyJobs(profile), api.listOpenJobs(), api.listMyPayouts()]);
    return { mine, open, payouts };
  }, { mine: [] as Job[], open: [] as Job[], payouts: [] as Payout[] });

  const ready = data.payouts.filter((p) => p.status === 'ready');
  const readySum = ready.reduce((s, p) => s + p.amount_pkr, 0);
  const readyShown = useCountUp(readySum);

  if (about) return <About onBack={() => setAbout(false)} />;
  if (collect) return <Collect payout={collect} onBack={() => setCollect(null)} onChange={reload} />;

  const tabs: Tab<K>[] = [
    { key: 'home', label: t('گھر', 'Home'), icon: 'home' },
    { key: 'jobs', label: t('کام', 'Jobs'), icon: 'briefcase' },
    { key: 'money', label: t('رقم', 'Money'), icon: 'cash' },
    { key: 'me', label: t('میں', 'Me'), icon: 'user' },
  ];
  const earned = data.payouts.reduce((s, p) => s + p.amount_pkr, 0);
  const current = data.mine.filter((j) => ['assigned', 'funded', 'completed', 'disputed'].includes(j.status));
  const nearby = data.open.filter((j) => !profile.city || j.city.toLowerCase() === profile.city.toLowerCase());
  const others = data.open.filter((j) => !nearby.includes(j));
  const jobTitle = (p: Payout) => data.mine.find((j) => j.id === p.job_id)?.title ?? '';

  const readyCard = ready.length ? (
    <Pressable accessibilityRole="button" onPress={() => setCollect(ready[0])}>
      <Card tone="dark" style={{ padding: 20 }}>
        <Txt color={colors.onDark}>{t('آپ کی رقم تیار ہے', 'Your money is ready')}</Txt>
        <Txt variant="num" bold size={40} color={colors.money}>{rs(readyShown)}</Txt>
        <Row gap={6}><Icon name="cash" color="#fff" size={20} /><Txt color="#fff">{t('وصول کرنے کا طریقہ دیکھیں', 'See how to collect')}</Txt></Row>
      </Card>
    </Pressable>
  ) : null;

  let body;
  if (tab === 'home') body = (
    <>
      <Row gap={12}>
        <HijabMark size={48} />
        <View style={{ flex: 1 }}>
          <Txt variant="muted">{t('السلام علیکم', 'Assalam-o-alaikum')}</Txt>
          <Txt variant="title">{profile.full_name}</Txt>
        </View>
      </Row>
      {readyCard}
      <Row gap={10} style={{ alignItems: 'stretch' }}>
        <Stat label={t('کل کمائی', 'Earned')} value={rs(earned)} />
        <Stat label={t('مکمل کام', 'Jobs done')} value={String(data.mine.filter((j) => j.status === 'released').length)} />
      </Row>
      {current.length ? <Txt variant="label">{t('ابھی کا کام', 'Current work')}</Txt> : null}
      {current.map((j) => <JobCard key={j.id} job={j} role="worker" onChange={reload} />)}
      <Txt variant="label">{t(`${profile.city ?? ''} میں نئے کام`, `New jobs in ${profile.city ?? 'your city'}`)}</Txt>
      {nearby.slice(0, 3).map((j) => <JobCard key={j.id} job={j} role="worker" browsing onChange={reload} />)}
      {!loading && !nearby.length ? <Txt variant="muted">{t('ابھی آپ کے شہر میں کوئی نیا کام نہیں۔ "کام" میں دوسرے شہر دیکھیں۔', 'No new jobs in your city yet. See "Jobs" for other cities.')}</Txt> : null}
    </>
  );
  else if (tab === 'jobs') body = (
    <>
      <Txt variant="display" size={26}>{t('کام', 'Jobs')}</Txt>
      <Txt variant="label">{t('میرے کام', 'My jobs')}</Txt>
      {data.mine.length ? data.mine.map((j) => <JobCard key={j.id} job={j} role="worker" onChange={reload} />)
        : <Txt variant="muted">{t('ابھی کوئی کام نہیں۔ نیچے سے کام قبول کریں۔', 'No jobs yet. Accept one below.')}</Txt>}
      <Txt variant="label">{t('نئے کام', 'Open jobs')}</Txt>
      {[...nearby, ...others].map((j) => <JobCard key={j.id} job={j} role="worker" browsing onChange={reload} />)}
      {!loading && !data.open.length ? <Txt variant="muted">{t('ابھی کوئی نیا کام نہیں۔', 'No open jobs right now.')}</Txt> : null}
    </>
  );
  else if (tab === 'money') body = (
    <>
      <Txt variant="display" size={26}>{t('رقم', 'Money')}</Txt>
      {readyCard}
      <Txt variant="label">{t('تمام ادائیگیاں', 'All payments')}</Txt>
      {data.payouts.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" onPress={() => setCollect(p)}>
          <Card style={p.status === 'ready' ? { borderWidth: 2, borderColor: colors.money } : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt bold style={{ flex: 1 }}>{jobTitle(p) || t('ادائیگی', 'Payment')}</Txt>
              <Txt variant="num" bold color={colors.primary}>{rs(p.amount_pkr)}</Txt>
            </Row>
            <Txt variant="muted">{p.status === 'ready' ? t('وصولی کے لیے تیار', 'Ready to collect') : t('وصول ہو گئی', 'Collected')} · {new Date(p.created_at).toLocaleDateString(t('ur-PK', 'en-GB'))}</Txt>
          </Card>
        </Pressable>
      ))}
      {!loading && !data.payouts.length ? <Txt variant="muted">{t('کام مکمل ہونے پر آپ کی رقم یہاں آئے گی۔', 'Your money appears here when a job is complete.')}</Txt> : null}
    </>
  );
  else body = <ProfileTab profile={profile} onAbout={() => setAbout(true)} />;

  return (
    <PhoneShell tabs={tabs} active={tab} onTab={setTab} refreshing={loading} onRefresh={reload}>
      <ErrorText msg={err} />
      {body}
    </PhoneShell>
  );
}
