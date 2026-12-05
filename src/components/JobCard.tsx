import { ReactElement, useState } from 'react';
import { View } from 'react-native';
import { CATEGORY_LABELS, FUNDING_LABELS, METHOD_LABELS, PAYOUT_LABELS, inScript, useLang } from '../i18n';
import * as api from '../lib/api';
import { runAction } from '../lib/net';
import type { Job, JobPayment, PaymentConfig, Role } from '../lib/types';
import { colors, rs } from '../theme';
import { Button, Card, ConfirmAction, ErrorText, Live, Pill, Row, Txt } from './ui';

export const fee = (wage: number) => Math.max(20, Math.round(wage * 0.01));

type Status = { tone: 'info' | 'warn' | 'ok'; text: string } | null;

/** One job, with its agreed wage, payment state and the next step for this person. */
export default function JobCard({ job, role, browsing, otherName, onChange, payment, config, demo }: {
  job: Job; role: Role; browsing?: boolean; otherName?: string; onChange: () => void;
  payment?: JobPayment; config?: PaymentConfig | null; demo?: boolean;
}) {
  const { t, rtl } = useLang();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const simulated = !config || config.mode !== 'live' || demo;

  // Every action: if the connection drops, say so, check with the server after
  // reconnecting, and only then report the result. Retrying is safe.
  const act = (key: string, fn: () => Promise<unknown>, verify: () => Promise<boolean>, doneText: string) => async () => {
    setErr(null); setStatus(null); setBusy(key);
    try {
      const r = await runAction(fn, verify, () =>
        setStatus({ tone: 'warn', text: t('کنکشن ٹوٹ گیا۔ پتہ نہیں یہ ہوا یا نہیں۔ انٹرنیٹ آنے پر ہم سرور سے پوچھیں گے، دوبارہ نہ دبائیں۔',
          'Connection lost. We do not know yet whether this went through. We will check with the server when you are back online; no need to tap again.') }));
      if (r === 'done') { setStatus({ tone: 'ok', text: doneText }); onChange(); }
      else setStatus({ tone: 'warn', text: t('ابھی تصدیق نہیں ہو سکی۔ انٹرنیٹ آنے پر صفحہ تازہ کریں اور حالت دیکھیں۔', 'Still not confirmed. When you are online, refresh and check the status before trying again.') });
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const jobIs = (...s: string[]) => async () => { const j = await api.getJob(job.id); return !!j && s.includes(j.status); };
  const fundingIs = (...s: string[]) => async () => { const p = await api.jobPayment(job.id); return !!p?.funding && s.includes(p.funding); };
  const payoutIs = (...s: string[]) => async () => { const p = await api.jobPayment(job.id); return !!p?.payout && s.includes(p.payout); };

  const [cu, ce] = CATEGORY_LABELS[job.category] ?? [job.category, job.category];
  const when = job.scheduled_on ? ' · ' + new Date(job.scheduled_on).toLocaleDateString(t('ur-PK', 'en-GB'), { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  const funding = payment?.funding ?? 'none';
  const wage = rs(job.wage_pkr);
  const simTag = simulated ? t(' (فرضی)', ' (simulated)') : '';
  const needsYou =
    (role === 'customer' && ((job.status === 'assigned' && funding === 'none') || job.status === 'completed')) ||
    (role === 'worker' && !browsing && job.status === 'funded');

  let hint: string | null = null;
  const actions: ReactElement[] = [];
  let instructions: ReactElement | null = null;

  if (browsing) {
    actions.push(<ConfirmAction key="acc" variant="outline" title={t('قبول کریں', 'Accept')} busy={busy === 'acc'}
      question={t(`یہ کام ${wage} میں لیں؟ رقم کی تصدیق سے پہلے کام شروع نہ کریں۔`, `Take this job for ${wage}? Do not start before the payment is confirmed.`)}
      onConfirm={act('acc', () => api.acceptJob(job.id), jobIs('assigned', 'funded', 'completed', 'released'), t('کام آپ کا ہو گیا۔', 'The job is yours.'))} />);
  } else if (role === 'customer') {
    if (job.status === 'open') hint = t('کارکن کا انتظار ہے۔', 'Waiting for a worker.');
    if (job.status === 'assigned' && funding === 'none') {
      hint = t(`${otherName ?? 'کارکن'} نے کام قبول کر لیا۔ طے شدہ اجرت ${wage} جمع کرائیں۔ تصدیق تک وہ کام شروع نہیں کریں گی۔`,
        `${otherName ?? 'A worker'} accepted. Pay in the agreed wage of ${wage}. She will not start until it is confirmed.`);
      instructions = <FundingInstructions config={config} demo={demo} amount={job.wage_pkr + fee(job.wage_pkr)} />;
      actions.push(<ConfirmAction key="fund" title={t('میں نے رقم جمع کرا دی', 'I have paid') + simTag} busy={busy === 'fund'}
        question={simulated
          ? t(`فرضی: ${rs(job.wage_pkr + fee(job.wage_pkr))} جمع کرانے کی اطلاع دیں؟ کوئی اصل رقم نہیں بھیجی جاتی۔`, `Simulated: report that you paid ${rs(job.wage_pkr + fee(job.wage_pkr))}? No real money is sent.`)
          : t(`کیا آپ نے ${rs(job.wage_pkr + fee(job.wage_pkr))} جمع کرا دیے؟`, `Have you paid ${rs(job.wage_pkr + fee(job.wage_pkr))}?`)}
        onConfirm={act('fund', () => api.reportFunding(job.id), fundingIs('reported', 'held', 'released'),
          t('اطلاع مل گئی۔ تصدیق کا انتظار ہے۔', 'Reported. Awaiting confirmation.'))} />);
    }
    if (job.status === 'assigned' && funding === 'reported') {
      hint = demo
        ? t('تصدیق کا انتظار ہے۔ نمونے میں بینک کی تصدیق آپ خود چلا سکتے ہیں۔', 'Awaiting confirmation. In the demo you can run the bank confirmation yourself.')
        : t('تصدیق کا انتظار ہے۔ تصدیق کے بعد ہی رقم محفوظ مانی جائے گی۔', 'Awaiting confirmation. The money counts as held only after it is confirmed.');
      if (demo) actions.push(<Button key="sim" small variant="money" title={t('نمونہ: بینک کی تصدیق چلائیں', 'Demo: simulate bank confirmation')} busy={busy === 'sim'}
        onPress={act('sim', () => api.demoSimulate(job.id, 'confirm_funding'), fundingIs('held', 'released'), t('رقم کی تصدیق ہو گئی (فرضی)۔', 'Payment confirmed (simulated).'))} />);
    }
    if (job.status === 'funded') hint = t('رقم کی تصدیق ہو گئی۔ کام جاری ہے۔', 'Payment confirmed. Work in progress.') + simTag;
    if (job.status === 'completed') {
      hint = t('کارکن کہتی ہیں کام مکمل ہے۔ دیکھ لیں، ٹھیک ہو تو ادائیگی منظور کریں۔', 'The worker says the work is done. Check it, then approve release.');
      actions.push(<ConfirmAction key="rel" title={t('ادائیگی منظور کریں', 'Approve release') + simTag} busy={busy === 'rel'}
        question={t(`${otherName ?? 'کارکن'} کو ${wage} جاری کرنے کی منظوری دیں؟ اس کے بعد شکایت صرف تب تک ہو سکتی ہے جب تک رقم بھیجی نہ گئی ہو۔`,
          `Approve releasing ${wage} to ${otherName ?? 'the worker'}? After this, a problem can be reported only until the money is sent.`)}
        onConfirm={act('rel', () => api.approveRelease(job.id), jobIs('released'), t('منظوری ہو گئی۔ ادائیگی کی حالت نیچے دیکھیں۔', 'Release approved. See the payout status below.'))} />);
    }
    if (job.status === 'open' || job.status === 'assigned')
      actions.push(<ConfirmAction key="can" variant="danger" title={t('منسوخ کریں', 'Cancel')} busy={busy === 'can'}
        question={t('یہ کام منسوخ کریں؟', 'Cancel this job?')} yes={t('ہاں، منسوخ کریں', 'Yes, cancel')}
        onConfirm={act('can', () => api.cancelJob(job.id), jobIs('cancelled'), t('کام منسوخ ہو گیا۔', 'Job cancelled.'))} />);
  } else {
    if (job.status === 'assigned') hint = funding === 'reported'
      ? t('گاہک کہتا ہے رقم جمع ہو گئی۔ تصدیق کا انتظار ہے۔ ابھی کام شروع نہ کریں۔', 'The customer says they paid. Awaiting confirmation. Do not start yet.')
      : t('گاہک کے رقم جمع کرانے کا انتظار کریں۔ ابھی کام شروع نہ کریں۔', 'Wait for the customer to pay in. Do not start yet.');
    if (job.status === 'funded') {
      hint = t('رقم کی تصدیق ہو گئی۔ اب کام شروع کریں۔', 'Payment confirmed. You can start the work.') + simTag;
      actions.push(<ConfirmAction key="done" title={t('کام مکمل ہو گیا', 'Work is done')} busy={busy === 'done'}
        question={t('کیا کام پورا ہو گیا؟ گاہک کو بتایا جائے گا۔', 'Is the work finished? The customer will be told.')}
        onConfirm={act('done', () => api.markCompleted(job.id), jobIs('completed', 'released'), t('گاہک کو بتا دیا گیا۔', 'The customer has been told.'))} />);
    }
    if (job.status === 'completed') hint = t('گاہک کی منظوری کا انتظار ہے۔', 'Waiting for the customer to approve release.');
    if (job.status === 'released') hint = t('منظوری ہو گئی۔ رقم کی حالت "رقم" میں دیکھیں۔', 'Release approved. Follow your money in "Money".');
  }
  if (job.status === 'disputed') hint = t('شکایت زیرِ غور ہے۔ رقم روکی گئی ہے۔ ہماری ٹیم رابطہ کرے گی۔', 'Under review. The money is paused. Our team will contact you.');
  const canDispute = !browsing && (['funded', 'completed'].includes(job.status) ||
    (job.status === 'released' && (payment?.payout === 'pending' || payment?.payout === 'ready')));
  if (canDispute)
    actions.push(<ConfirmAction key="dis" variant="danger" title={t('مسئلہ بتائیں', 'Report a problem')} busy={busy === 'dis'}
      question={t('مسئلہ درج کریں؟ رقم فیصلے تک روک دی جائے گی۔', 'Report a problem? The money will be paused until our team decides.')} yes={t('ہاں، درج کریں', 'Yes, report it')}
      onConfirm={act('dis', () => api.raiseDispute(job.id, 'Reported from app'), jobIs('disputed'), t('شکایت درج ہو گئی۔ رقم روک دی گئی ہے۔', 'Problem reported. The money is paused.'))} />);

  return (
    <Card style={needsYou ? { borderWidth: 2, borderColor: colors.money } : undefined}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Txt bold style={{ flex: 1 }}>{inScript(job.title, rtl)}</Txt>
        {!browsing && <Pill status={job.status} />}
      </Row>
      <Txt variant="muted">{t(cu, ce)} · {job.city}{job.area ? ` · ${job.area}` : ''}{when}</Txt>
      {job.description ? <Txt size={15}>{job.description}</Txt> : null}
      <Row gap={8} wrap>
        <Txt variant="label">{t('طے شدہ اجرت', 'Agreed wage')}</Txt>
        <Txt variant="num" bold size={20} color={colors.primary}>{wage}</Txt>
        {role === 'customer' && ['open', 'assigned'].includes(job.status) ? <Txt variant="muted">{t(`+ ${rs(fee(job.wage_pkr))} فیس آپ دیں گے`, `+ ${rs(fee(job.wage_pkr))} fee paid by you`)}</Txt> : null}
      </Row>
      {!browsing && job.status !== 'open' && job.status !== 'cancelled' ? <PaymentSteps job={job} payment={payment} simulated={!!simulated} role={role} /> : null}
      {hint ? <Txt variant="muted">{hint}</Txt> : null}
      {instructions}
      {status ? <Live tone={status.tone}>{status.text}</Live> : null}
      {actions.length ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>{actions}</View> : null}
      <ErrorText msg={err} />
    </Card>
  );
}

/** Funding, work, release approval and payout, each with its own status. */
function PaymentSteps({ job, payment, simulated, role }: { job: Job; payment?: JobPayment; simulated: boolean; role: Role }) {
  const { t } = useLang();
  const f = payment?.funding ?? 'none';
  const rows: [string, string, Record<string, [string, string]>, string][] = [
    [t('رقم', 'Payment'), f, FUNDING_LABELS, 'f'],
  ];
  if (payment?.payout) rows.push([t('کارکن کو ادائیگی', 'Payout to worker'), payment.payout, PAYOUT_LABELS, 'p']);
  return (
    <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.hair, paddingTop: 6 }}>
      {rows.map(([label, st, labels, k]) => (
        <Row key={k} gap={8} wrap>
          <Txt variant="label">{label}:</Txt>
          <Pill status={st === 'released' && k === 'f' ? 'released' : st} labels={labels} />
        </Row>
      ))}
      {payment?.payout_method ? <Txt variant="small">{t('طریقہ', 'Method')}: {t(...METHOD_LABELS[payment.payout_method])}</Txt> : null}
      {simulated && f !== 'none' ? <Txt variant="small" color={colors.moneyInk}>{t('پائلٹ/نمونہ: یہ رقم اور تصدیقیں فرضی ہیں، کوئی اصل رقم منتقل نہیں ہوتی۔', 'Pilot/demo: these amounts and confirmations are simulated; no real money moves.')}</Txt> : null}
    </View>
  );
}

/** What the buyer should do to pay in. Honest about what does not exist yet. */
function FundingInstructions({ config, demo, amount }: { config?: PaymentConfig | null; demo?: boolean; amount: number }) {
  const { t } = useLang();
  if (config?.mode === 'live' && config.collection && !demo) {
    return (
      <Card tone="tint">
        <Txt bold>{t(`${rs(amount)} اس اکاؤنٹ میں بھیجیں:`, `Send ${rs(amount)} to this account:`)}</Txt>
        <Txt variant="num">{config.collection.title} · {config.collection.bank}</Txt>
        <Txt variant="num" size={18}>{config.collection.number}</Txt>
        <Txt variant="small">{t('بھیجنے کے بعد نیچے بٹن دبائیں۔ بینک کی تصدیق کے بعد ہی رقم محفوظ مانی جائے گی۔', 'Then tap the button below. The money counts as held only once the bank confirms it.')}</Txt>
      </Card>
    );
  }
  return (
    <Card tone="tint">
      <Txt bold>{demo ? t('نمونہ: کوئی اصل اکاؤنٹ نہیں', 'Demo: there is no real account') : t('پائلٹ: رقم وصولی ابھی شروع نہیں ہوئی', 'Pilot: payment collection is not open yet')}</Txt>
      <Txt size={15}>{t(`اصل نظام میں آپ ${rs(amount)} ایک عارضی وصولی اکاؤنٹ میں بھیجیں گے۔ ابھی کوئی رقم نہ بھیجیں: یہ قدم فرضی ہے۔`,
        `In the real system you would send ${rs(amount)} to a temporary collection account. Do not send any money now: this step is simulated.`)}</Txt>
    </Card>
  );
}
