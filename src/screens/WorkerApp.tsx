import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { HijabMark, Icon } from '../components/icons';
import JobCard from '../components/JobCard';
import { useCountUp } from '../components/motion';
import { NetBanner } from '../components/NetBanner';
import { Place, PlacePicker } from '../components/PlacePicker';
import { Grid, PhoneShell, Tab } from '../components/shell';
import { Button, Card, ErrorText, Pill, Row, Stat, Txt } from '../components/ui';
import { useLoad } from '../hooks/useLoad';
import { PAYOUT_LABELS, inScript, useLang } from '../i18n';
import * as api from '../lib/api';
import { readDraft, writeDraft } from '../lib/net';
import type { Job, JobPayment, NearbyJob, PaymentConfig, Payout, Profile } from '../lib/types';
import { colors, rs } from '../theme';
import About from './About';
import Collect from './Collect';
import ProfileTab from './ProfileTab';

type K = 'home' | 'jobs' | 'money' | 'me';
const asJob = (n: NearbyJob): Job => ({ ...n, customer_id: '', worker_id: null, status: 'open', updated_at: n.created_at } as unknown as Job);
// "Money is on its way to her" states, shown at the top of Home.
const ACTIVE = ['pending', 'ready', 'on_hold'];

export default function WorkerApp({ profile, demo = false }: { profile: Profile; demo?: boolean }) {
  const { t, rtl } = useLang();
  const [tab, setTab] = useState<K>('home');
  const [open, setOpen] = useState<Payout | null>(null);
  const [about, setAbout] = useState(false);
  const [place, setPlace] = useState<Place>({ city: profile.city ?? '', area: profile.area ?? '' });
  const [picking, setPicking] = useState(false);
  // The place she chose to search is kept on this phone (manual choice, never GPS).
  useEffect(() => { readDraft<Place>('place.' + profile.id).then((p) => { if (p?.city) setPlace(p); }); }, [profile.id]);

  const { data, loading, err, reload, stale, updatedAt } = useLoad(async () => {
    const [mine, near, payouts, payments, config] = await Promise.all([
      api.listMyJobs(profile), api.nearbyJobs(place.city, place.area), api.listMyPayouts(), api.myJobPayments(), api.paymentConfig()]);
    return { mine, near, payouts, payments, config };
  }, { mine: [] as Job[], near: [] as NearbyJob[], payouts: [] as Payout[], payments: [] as JobPayment[], config: null as PaymentConfig | null },
  `worker.${profile.id}.${place.city}.${place.area}`);

  const active = data.payouts.filter((p) => ACTIVE.includes(p.status));
  const activeSum = active.reduce((s, p) => s + p.amount_pkr, 0);
  const shown = useCountUp(activeSum);

  if (about) return <About onBack={() => setAbout(false)} />;
  const jobTitle = (p: Payout) => inScript(data.mine.find((j) => j.id === p.job_id)?.title ?? '', rtl);
  if (open) {
    const fresh = data.payouts.find((p) => p.id === open.id) ?? open;
    return <Collect payout={fresh} title={jobTitle(fresh)} profile={profile} onBack={() => setOpen(null)} onChange={reload} demo={demo} />;
  }

  const tabs: Tab<K>[] = [
    { key: 'home', label: t('گھر', 'Home'), icon: 'home' },
    { key: 'jobs', label: t('کام', 'Jobs'), icon: 'briefcase' },
    { key: 'money', label: t('رقم', 'Money'), icon: 'cash' },
    { key: 'me', label: t('میں', 'Me'), icon: 'user' },
  ];
  const pay = (id: string) => data.payments.find((p) => p.job_id === id);
  // "Earned" counts only money that has actually reached her.
  const earned = data.payouts.filter((p) => p.status === 'paid' || p.status === 'collected').reduce((s, p) => s + p.amount_pkr, 0);
  const current = data.mine.filter((j) => ['assigned', 'funded', 'completed', 'disputed'].includes(j.status));
  const card = (j: Job, browsing = false) => (
    <JobCard key={j.id} job={j} role="worker" browsing={browsing} onChange={reload} payment={pay(j.id)} config={data.config} demo={demo} />);
  const sim = !data.config || data.config.mode !== 'live' || demo;
  const placeLabel = place.city ? (place.area ? `${place.area}, ${place.city}` : place.city) : t('کوئی شہر نہیں چنا', 'No city chosen');

  const moneyCard = active.length ? (
    <Pressable accessibilityRole="button" accessibilityLabel={t(`آپ کی رقم ${rs(activeSum)}۔ تفصیل دیکھیں`, `Your money ${rs(activeSum)}. See details`)} onPress={() => setOpen(active[0])}>
      <Card tone="dark" style={{ padding: 20 }}>
        <Txt color={colors.onDark}>{active[0].status === 'ready'
          ? t('رقم وصولی کے لیے تیار ہے', 'Money ready to collect')
          : active[0].status === 'on_hold' ? t('رقم شکایت کی وجہ سے رکی ہے', 'Money paused by a dispute')
          : t('ادائیگی منظور، ابھی بھیجی نہیں گئی', 'Payment approved, not sent yet')}{sim ? t(' (فرضی)', ' (simulated)') : ''}</Txt>
        <Txt variant="num" bold size={40} color={colors.money}>{rs(shown)}</Txt>
        <Row gap={6}><Icon name="cash" color="#fff" size={20} /><Txt color="#fff">{t('تفصیل دیکھیں', 'See details')}</Txt></Row>
      </Card>
    </Pressable>
  ) : null;

  const placeBox = (
    <Card>
      <Row style={{ justifyContent: 'space-between' }} wrap>
        <Row gap={6} style={{ flex: 1 }}><Icon name="pin" size={20} /><Txt bold>{placeLabel}</Txt></Row>
        <Button small variant="outline" title={picking ? t('ٹھیک ہے', 'Done') : t('جگہ بدلیں', 'Change place')}
          onPress={() => { if (picking) writeDraft('place.' + profile.id, place); setPicking(!picking); }} />
      </Row>
      {picking ? <PlacePicker value={place} onChange={setPlace} /> : null}
      <Txt variant="small" color={colors.muted}>{t('صرف شہر اور محلہ استعمال ہوتا ہے، گھر کا پتہ کبھی نہیں۔', 'Only the city and neighbourhood are used, never a home address.')}</Txt>
    </Card>
  );
  const near = data.near.map(asJob);
  const sameArea = data.near.filter((n) => n.same_area).length;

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
      {moneyCard}
      <Row gap={10} style={{ alignItems: 'stretch' }}>
        <Stat label={t('ملی ہوئی رقم', 'Money received')} value={rs(earned)} />
        <Stat label={t('مکمل کام', 'Jobs done')} value={String(data.mine.filter((j) => j.status === 'released').length)} />
      </Row>
      {current.length ? <Txt variant="label">{t('ابھی کا کام', 'Current work')}</Txt> : null}
      <Grid>{current.map((j) => card(j))}</Grid>
      <Txt variant="label">{t('قریبی نئے کام', 'New jobs near you')}</Txt>
      {placeBox}
      <Grid>{near.slice(0, 4).map((j) => card(j, true))}</Grid>
      {!loading && !near.length ? <Txt variant="muted">{t('ابھی یہاں کوئی نیا کام نہیں۔ جگہ بدل کر دیکھیں۔', 'No new jobs here yet. Try another place.')}</Txt> : null}
    </>
  );
  else if (tab === 'jobs') body = (
    <>
      <Txt variant="display" size={26}>{t('کام', 'Jobs')}</Txt>
      <Txt variant="label">{t('میرے کام', 'My jobs')}</Txt>
      {data.mine.length ? <Grid>{data.mine.map((j) => card(j))}</Grid>
        : <Txt variant="muted">{t('ابھی کوئی کام نہیں۔ نیچے سے کام قبول کریں۔', 'No jobs yet. Accept one below.')}</Txt>}
      <Txt variant="label">{t('نئے کام', 'Open jobs')}</Txt>
      {placeBox}
      {place.area && near.length ? <Txt variant="small" color={colors.muted}>{t(`${sameArea} کام ${place.area} میں، باقی شہر کے دوسرے علاقوں میں۔ آپ کے ہنر والے کام پہلے۔`, `${sameArea} in ${place.area}, the rest elsewhere in the city. Jobs matching your skills come first.`)}</Txt> : null}
      <Grid>{near.map((j) => card(j, true))}</Grid>
      {!loading && !near.length ? <Txt variant="muted">{t('ابھی کوئی نیا کام نہیں۔', 'No open jobs right now.')}</Txt> : null}
    </>
  );
  else if (tab === 'money') body = (
    <>
      <Txt variant="display" size={26}>{t('رقم', 'Money')}</Txt>
      {moneyCard}
      {sim ? <Txt variant="small" color={colors.muted}>{t('پائلٹ: رقم کی تصدیق اور ادائیگیاں فرضی ہیں۔ کوئی اصل رقم نہیں۔', 'Pilot: payment confirmations and payouts are simulated. No real money.')}</Txt> : null}
      <Txt variant="label">{t('تمام ادائیگیاں', 'All payments')}</Txt>
      {data.payouts.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" onPress={() => setOpen(p)}>
          <Card style={p.status === 'ready' ? { borderWidth: 2, borderColor: colors.money } : undefined}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt bold style={{ flex: 1 }}>{jobTitle(p) || t('ادائیگی', 'Payment')}</Txt>
              <Txt variant="num" bold color={colors.primary}>{rs(p.amount_pkr)}</Txt>
            </Row>
            <Row wrap gap={8}>
              <Pill status={p.status} labels={PAYOUT_LABELS} />
              <Txt variant="muted">{p.simulated ? t('فرضی · ', 'Simulated · ') : ''}{new Date(p.created_at).toLocaleDateString(t('ur-PK', 'en-GB'))}</Txt>
            </Row>
          </Card>
        </Pressable>
      ))}
      {!loading && !data.payouts.length ? <Txt variant="muted">{t('گاہک کے ادائیگی منظور کرنے پر آپ کی رقم یہاں آئے گی۔', 'Your money appears here once the customer approves payment.')}</Txt> : null}
    </>
  );
  else body = <ProfileTab profile={profile} onAbout={() => setAbout(true)} />;

  return (
    <PhoneShell tabs={tabs} active={tab} onTab={setTab} refreshing={loading} onRefresh={reload}>
      <NetBanner stale={stale} updatedAt={updatedAt} onRetry={reload} />
      <ErrorText msg={err} />
      {body}
    </PhoneShell>
  );
}
