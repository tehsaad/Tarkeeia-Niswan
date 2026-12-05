import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { DashShell, Tab } from '../components/shell';
import { Button, Card, ConfirmAction, ErrorText, Pill, Row, Stat, Txt } from '../components/ui';
import { useLoad } from '../hooks/useLoad';
import { CATEGORY_LABELS, METHOD_LABELS, PAYOUT_LABELS, STATUS_LABELS, inScript, useLang } from '../i18n';
import * as api from '../lib/api';
import type { AdminOverview, JobStatus, Profile } from '../lib/types';
import { colors, rs } from '../theme';
import About from './About';
import ProfileTab from './ProfileTab';

type K = 'overview' | 'disputes' | 'workers' | 'payouts' | 'me';
const STAGES: JobStatus[] = ['open', 'assigned', 'funded', 'completed', 'released'];
const EMPTY: AdminOverview = {
  stages: { open: 0, assigned: 0, funded: 0, completed: 0, released: 0, disputed: 0, cancelled: 0 },
  collected: 0, escrow_held: { amount: 0, jobs: 0 }, payouts_ready: { amount: 0, count: 0, stale: 0 },
  disputes: [], unverified: [], payouts: [],
};

export default function AdminApp({ profile }: { profile: Profile }) {
  const { t, rtl } = useLang();
  const [tab, setTab] = useState<K>('overview');
  const [about, setAbout] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actErr, setActErr] = useState<string | null>(null);
  const { data: o, loading, err, reload } = useLoad(api.adminOverview, EMPTY);

  if (about) return <About onBack={() => setAbout(false)} />;
  const act = (key: string, fn: () => Promise<unknown>) => async () => {
    setBusy(key); setActErr(null);
    try { await fn(); await reload(); } catch (e) { setActErr((e as Error).message); } finally { setBusy(null); }
  };
  const tabs: Tab<K>[] = [
    { key: 'overview', label: t('جائزہ', 'Overview'), icon: 'chart' },
    { key: 'disputes', label: t(`شکایات (${o.disputes.length})`, `Disputes (${o.disputes.length})`), icon: 'bell' },
    { key: 'workers', label: t(`تصدیق (${o.unverified.length})`, `Verify (${o.unverified.length})`), icon: 'user' },
    { key: 'payouts', label: t('ادائیگیاں', 'Payouts'), icon: 'cash' },
    { key: 'me', label: t('اکاؤنٹ', 'Account'), icon: 'logout' },
  ];
  const max = Math.max(1, ...STAGES.map((s) => o.stages[s] ?? 0));
  const date = (d: string) => new Date(d).toLocaleDateString(t('ur-PK', 'en-GB'), { day: 'numeric', month: 'short' });

  const disputes = o.disputes.map((d) => (
    <Card key={d.job_id} style={{ borderWidth: 2, borderColor: colors.dangerTint }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt bold style={{ flex: 1 }}>{inScript(d.title, rtl)}</Txt>
        <Txt variant="num" bold color={colors.primary}>{rs(d.amount)}</Txt>
      </Row>
      <Txt variant="muted">{d.city} · {d.raised_by === 'worker' ? t('کارکن کی شکایت', 'Raised by worker') : t('گاہک کی شکایت', 'Raised by customer')} · {date(d.created_at)}</Txt>
      <Txt>{d.reason}</Txt>
      <Row wrap gap={8}>
        <Button small title={t('کارکن کو رقم دیں', 'Release to worker')} busy={busy === 'r' + d.job_id} onPress={act('r' + d.job_id, () => api.adminResolveDispute(d.job_id, true))} />
        <Button small variant="danger" title={t('گاہک کو واپس کریں', 'Refund customer')} busy={busy === 'f' + d.job_id} onPress={act('f' + d.job_id, () => api.adminResolveDispute(d.job_id, false))} />
      </Row>
    </Card>
  ));

  const reported = (o.funding_reported ?? []).map((f) => (
    <Card key={f.job_id} style={{ borderWidth: 2, borderColor: colors.hair }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Txt bold style={{ flex: 1 }}>{inScript(f.title, rtl)}</Txt>
        <Txt variant="num" bold color={colors.primary}>{rs(f.amount)}</Txt>
      </Row>
      <Txt variant="muted">{f.city} · {t('گاہک نے ادائیگی کی اطلاع دی', 'Buyer reported payment')} · {date(f.reported_at)}</Txt>
      <Txt size={15}>{o.mode === 'live'
        ? t('صرف بینک اسٹیٹمنٹ میں رقم دیکھ کر تصدیق کریں۔', 'Confirm only after you see the money in the collection account statement.')
        : t('پائلٹ: کوئی اصل بینک نہیں۔ یہ تصدیق فرضی ہے۔', 'Pilot: no real bank. This confirmation is simulated.')}</Txt>
      <ConfirmAction title={t('رقم ملنے کی تصدیق کریں', 'Confirm funds received')}
        question={t('کیا رقم واقعی جمع ہو گئی؟', 'Are the funds really in the account?')}
        busy={busy === 'c' + f.job_id} onConfirm={act('c' + f.job_id, () => api.adminConfirmFunding(f.job_id))} />
    </Card>
  ));

  let body;
  if (tab === 'overview') body = (
    <>
      <Txt variant="display" size={30}>{t('ایڈمن', 'Admin')}</Txt>
      <Row gap={12} wrap style={{ alignItems: 'stretch' }}>
        <Stat tone="dark" label={t('فرضی ایسکرو', 'In escrow (simulated)')} value={rs(o.escrow_held.amount)} note={t(`${o.escrow_held.jobs} کام`, `${o.escrow_held.jobs} jobs`)} />
        <Stat label={t('زیرِ عمل ادائیگیاں', 'Payouts in progress')} value={rs(o.payouts_ready.amount)}
          note={t(`${o.payouts_ready.count} ادائیگیاں · ${o.payouts_ready.stale} سات دن سے پرانی`, `${o.payouts_ready.count} payouts · ${o.payouts_ready.stale} older than 7 days`)} />
        <Stat label={t('کارکنوں کو ادا', 'Paid to workers')} value={rs(o.collected)} />
      </Row>
      <Card>
        <Txt variant="title">{t('کام کے مراحل', 'Job pipeline')}</Txt>
        {STAGES.map((s) => (
          <Row key={s} gap={12}>
            <Txt style={{ width: 150 }}>{t(...(STATUS_LABELS[s] ?? [s, s]))}</Txt>
            <View style={{ flex: 1, height: 14, backgroundColor: colors.neutralTint, borderRadius: 7, overflow: 'hidden' }}>
              <View style={{ width: `${((o.stages[s] ?? 0) / max) * 100}%`, height: '100%', backgroundColor: s === 'released' ? colors.money : colors.primary }} />
            </View>
            <Txt variant="num" bold style={{ width: 40 }}>{String(o.stages[s] ?? 0)}</Txt>
          </Row>
        ))}
        <Txt variant="muted">{t(`شکایات: ${o.stages.disputed ?? 0} · منسوخ: ${o.stages.cancelled ?? 0}`, `Disputed: ${o.stages.disputed ?? 0} · Cancelled: ${o.stages.cancelled ?? 0}`)}</Txt>
      </Card>
      {reported.length ? <><Txt variant="label">{t('رقم کی تصدیق باقی', 'Funding awaiting confirmation')}</Txt>{reported}</> : null}
      {o.disputes.length ? <><Txt variant="label">{t('شکایات', 'Disputes')}</Txt>{disputes.slice(0, 2)}</> : null}
    </>
  );
  else if (tab === 'disputes') body = (
    <>
      <Txt variant="display" size={28}>{t('شکایات', 'Disputes')}</Txt>
      <Txt variant="muted">{t('دونوں کی بات سن کر فیصلہ کریں۔ رقم دینے سے کارکن کی ادائیگی بنتی ہے؛ واپسی سے کام منسوخ ہوتا ہے۔', 'Hear both sides, then decide. Releasing creates the worker\'s payout; refunding cancels the job.')}</Txt>
      {disputes}
      {!o.disputes.length && !loading ? <Txt variant="muted">{t('کوئی کھلی شکایت نہیں۔', 'No open disputes.')}</Txt> : null}
    </>
  );
  else if (tab === 'workers') body = (
    <>
      <Txt variant="display" size={28}>{t('کارکنوں کی تصدیق', 'Verify workers')}</Txt>
      {o.unverified.map((w) => (
        <Card key={w.id}>
          <Row style={{ justifyContent: 'space-between' }} wrap>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt bold>{w.name}</Txt>
              <Txt variant="muted">{w.city ?? ''}{w.cnic_last4 ? ` · CNIC ••••${w.cnic_last4}` : ''} · {date(w.created_at)}</Txt>
              <Txt size={15}>{w.skills.map((s) => t(...(CATEGORY_LABELS[s] ?? [s, s]))).join('، ')}</Txt>
            </View>
            <AdminCnic id={w.id} t={t} />
            <Button small title={t('تصدیق کریں', 'Verify')} busy={busy === 'v' + w.id} onPress={act('v' + w.id, () => api.adminVerifyWorker(w.id))} />
          </Row>
        </Card>
      ))}
      {!o.unverified.length && !loading ? <Txt variant="muted">{t('تمام کارکن تصدیق شدہ ہیں۔', 'All workers are verified.')}</Txt> : null}
    </>
  );
  else if (tab === 'payouts') body = (
    <>
      <Txt variant="display" size={28}>{t('ادائیگیاں', 'Payouts')}</Txt>
      <Card style={{ gap: 0, padding: 0 }}>
        {o.payouts.map((p, i) => (
          <Row key={i} wrap gap={12} style={{ padding: 12, borderBottomWidth: 1, borderBottomColor: colors.hair }}>
            <Txt style={{ flex: 1, minWidth: 120 }}>{p.name}{p.city ? ` · ${p.city}` : ''}</Txt>
            <Txt style={{ width: 130 }}>{t(...(METHOD_LABELS[p.method] ?? [p.method, p.method]))}{p.simulated ? t(' · فرضی', ' · simulated') : ''}</Txt>
            <Txt variant="num" bold style={{ width: 100 }}>{rs(p.amount)}</Txt>
            <Pill status={p.status} labels={PAYOUT_LABELS} />
            <Txt variant="muted" style={{ width: 70 }}>{date(p.created_at)}</Txt>
          </Row>
        ))}
        {!o.payouts.length && !loading ? <Txt variant="muted" style={{ padding: 16 }}>{t('ابھی کوئی ادائیگی نہیں۔', 'No payouts yet.')}</Txt> : null}
      </Card>
    </>
  );
  else body = <View style={{ maxWidth: 560, gap: 14 }}><ProfileTab profile={profile} onAbout={() => setAbout(true)} /></View>;

  return (
    <DashShell title={t('ایڈمن', 'Admin')} tabs={tabs} active={tab} onTab={setTab} refreshing={loading} onRefresh={reload}>
      <ErrorText msg={err ?? actErr} />
      {body}
    </DashShell>
  );
}

// Full CNIC on request only. Each look is logged on the server, and it hides again after 30 s.
function AdminCnic({ id, t }: { id: string; t: (ur: string, en: string) => string }) {
  const [cnic, setCnic] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!cnic) return; const h = setTimeout(() => setCnic(undefined), 30000); return () => clearTimeout(h); }, [cnic]);
  if (cnic !== undefined) return <Txt variant="num" size={15}>{cnic ?? t('شناختی کارڈ درج نہیں', 'No CNIC on file')}</Txt>;
  return <Button small variant="outline" title={t('شناختی کارڈ دیکھیں', 'Show CNIC')} busy={busy}
    onPress={async () => { setBusy(true); try { setCnic(await api.adminWorkerCnic(id)); } finally { setBusy(false); } }} />;
}
