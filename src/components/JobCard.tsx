import { ReactElement, useState } from 'react';
import { View } from 'react-native';
import { CATEGORY_LABELS, inScript, useLang } from '../i18n';
import * as api from '../lib/api';
import type { Job, Role } from '../lib/types';
import { colors, rs } from '../theme';
import { Button, Card, ErrorText, Pill, Row, Txt } from './ui';

export const fee = (wage: number) => Math.max(20, Math.round(wage * 0.01));

/** One job, with the next step for this person on it. */
export default function JobCard({ job, role, browsing, otherName, onChange }: {
  job: Job; role: Role; browsing?: boolean; otherName?: string; onChange: () => void;
}) {
  const { t, rtl } = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const act = (key: string, fn: () => Promise<unknown>) => async () => {
    setErr(null); setBusy(key);
    try { await fn(); onChange(); } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };

  const [cu, ce] = CATEGORY_LABELS[job.category] ?? [job.category, job.category];
  const when = job.scheduled_on ? ' · ' + new Date(job.scheduled_on).toLocaleDateString(t('ur-PK', 'en-GB'), { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const needsYou =
    (role === 'customer' && (job.status === 'assigned' || job.status === 'completed')) ||
    (role === 'worker' && !browsing && job.status === 'funded');

  let hint: string | null = null;
  const actions: ReactElement[] = [];
  if (browsing) {
    actions.push(<Button key="acc" small variant="outline" title={t('قبول کریں', 'Accept')} busy={busy === 'acc'} onPress={act('acc', () => api.acceptJob(job.id))} />);
  } else if (role === 'customer') {
    if (job.status === 'open') hint = t('کارکن کا انتظار ہے۔', 'Waiting for a worker.');
    if (job.status === 'assigned') {
      hint = t(`${otherName ?? 'کارکن'} نے کام قبول کر لیا۔ رقم محفوظ ہونے تک وہ کام شروع نہیں کریں گی۔`,
        `${otherName ?? 'A worker'} accepted. Next: simulated escrow (no real money).`);
      actions.push(<Button key="fund" small title={t('فرضی ایسکرو میں ڈالیں', 'Pay into escrow (simulated)')} busy={busy === 'fund'} onPress={act('fund', () => api.fundEscrow(job.id))} />);
    }
    if (job.status === 'funded') hint = t('فرضی ایسکرو میں ہے۔ کام جاری ہے۔', 'In simulated escrow. Work in progress.');
    if (job.status === 'completed') {
      hint = t('کام دیکھ لیں، ٹھیک ہو تو رقم جاری کریں۔', 'Check the work, then release payment.');
      actions.push(<Button key="rel" small title={t('رقم جاری کریں (فرضی)', 'Release payment (simulated)')} busy={busy === 'rel'} onPress={act('rel', () => api.releasePayment(job.id))} />);
    }
    if (job.status === 'released') hint = t('فرضی ادائیگی جاری ہو گئی۔ کوئی اصل رقم منتقل نہیں ہوئی۔', 'Simulated payment released. No real money moved.');
    if (job.status === 'open' || job.status === 'assigned')
      actions.push(<Button key="can" small variant="danger" title={t('منسوخ کریں', 'Cancel')} busy={busy === 'can'} onPress={act('can', () => api.cancelJob(job.id))} />);
  } else {
    if (job.status === 'assigned') hint = t('گاہک کے رقم جمع کرانے کا انتظار کریں۔ ابھی کام شروع نہ کریں۔', 'Wait for the customer to pay in. Do not start yet.');
    if (job.status === 'funded') {
      hint = t('فرضی ایسکرو میں ہے۔ اصل رقم نہیں، اجرت گاہک سے طے کریں۔', 'In simulated escrow. Not real money: agree pay with the customer.');
      actions.push(<Button key="done" small title={t('کام مکمل ہو گیا', 'Work is done')} busy={busy === 'done'} onPress={act('done', () => api.markCompleted(job.id))} />);
    }
    if (job.status === 'completed') hint = t('گاہک کی تصدیق کا انتظار ہے۔', 'Waiting for the customer to confirm.');
    if (job.status === 'released') hint = t('آپ کی رقم تیار ہے۔ "رقم" میں دیکھیں۔', 'Your money is ready. See "Money".');
  }
  if (job.status === 'disputed') hint = t('شکایت زیرِ غور ہے۔ ہماری ٹیم رابطہ کرے گی۔', 'Under review. Our team will contact you.');
  if (!browsing && (job.status === 'funded' || job.status === 'completed'))
    actions.push(<Button key="dis" small variant="danger" title={t('مسئلہ بتائیں', 'Report a problem')} busy={busy === 'dis'} onPress={act('dis', () => api.raiseDispute(job.id, 'Reported from app'))} />);

  return (
    <Card style={needsYou ? { borderWidth: 2, borderColor: colors.money } : undefined}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Txt bold style={{ flex: 1 }}>{inScript(job.title, rtl)}</Txt>
        {!browsing && <Pill status={job.status} />}
      </Row>
      <Txt variant="muted">{t(cu, ce)} · {job.city}{when}</Txt>
      {job.description ? <Txt size={15}>{job.description}</Txt> : null}
      {hint ? <Txt variant="muted">{hint}</Txt> : null}
      <Row style={{ justifyContent: 'space-between' }} wrap>
        <Txt variant="num" bold size={17} color={colors.primary}>
          {rs(job.wage_pkr)}{role === 'customer' && job.status === 'assigned' ? t(`  + ${rs(fee(job.wage_pkr))} فیس`, `  + ${rs(fee(job.wage_pkr))} fee`) : ''}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{actions}</View>
      </Row>
      <ErrorText msg={err} />
    </Card>
  );
}
