import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Icon } from '../components/icons';
import { Enter, stagger, useCountUp } from '../components/motion';
import { BackHeader, PhoneShell } from '../components/shell';
import { Button, Card, ConfirmAction, ErrorText, Live, Pill, Row, Txt } from '../components/ui';
import { METHOD_LABELS, PAYOUT_LABELS, useLang } from '../i18n';
import * as api from '../lib/api';
import { runAction } from '../lib/net';
import type { Agent, Payout, PayoutMethod, Profile } from '../lib/types';
import { colors, rs } from '../theme';

function speakCash(p: Payout, simulated: boolean) {
  const digits = (p.reference_code ?? '').split('').join('، ');
  const text = (simulated ? 'نمونہ، فرضی رقم۔ ' : '') +
    `آپ کی ${p.amount_pkr} روپے کی رقم نقد وصولی کے لیے تیار ہے۔ ` +
    'اپنا اصل شناختی کارڈ لے کر جاز کیش کی دکان پر جائیں۔ ' +
    `حوالہ نمبر ہے: ${digits}۔ دکان والے کو صرف سرکاری فیس دیں۔`;
  Speech.stop();
  Speech.speak(text, { language: 'ur-PK', rate: 0.85 });
}
const fmtRef = (r: string) => r.replace(/(\d{4})(\d{4})(\d+)/, '$1 $2 $3');

/** The worker's payout: choose wallet or cash, then follow it until it is confirmed. */
export default function Collect({ payout, title, profile, onBack, onChange, demo }: {
  payout: Payout; title?: string; profile: Profile; onBack: () => void; onChange: () => void; demo: boolean;
}) {
  const { t } = useLang();
  const [p, setP] = useState(payout);
  // Shared phones: the reference stays hidden until she taps, and hides again after 20 s.
  const [shown, setShown] = useState(false);
  useEffect(() => { if (!shown) return; const id = setTimeout(() => setShown(false), 20000); return () => clearTimeout(id); }, [shown]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const amount = useCountUp(p.amount_pkr);
  const simulated = p.simulated || demo;
  const canWallet = demo || profile.phone_verified;

  useEffect(() => { if (p.status === 'ready' && profile.city) api.listAgents(profile.city).then(setAgents).catch(() => setAgents([])); }, [p.status, profile.city]);

  const refresh = async () => { const all = await api.listMyPayouts(); const n = all.find((x) => x.id === p.id); if (n) setP(n); return n; };
  const run = (key: string, fn: () => Promise<unknown>, until: (x: Payout) => boolean, done: string) => async () => {
    setBusy(key); setErr(null); setMsg(null);
    try {
      const r = await runAction(fn, async () => { const n = await refresh(); return !!n && until(n); },
        () => setMsg({ tone: 'warn', text: t('کنکشن ٹوٹ گیا۔ انٹرنیٹ آنے پر ہم سرور سے پوچھیں گے کہ یہ ہوا یا نہیں۔', 'Connection lost. When you are back online we will ask the server whether this went through.') }));
      await refresh().catch(() => {});
      setMsg(r === 'done' ? { tone: 'ok', text: done } : { tone: 'warn', text: t('ابھی تصدیق نہیں ہو سکی۔ بعد میں دوبارہ دیکھیں۔', 'Not confirmed yet. Check again later.') });
      onChange();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const choose = (m: PayoutMethod) => run('m' + m, () => api.setPayoutMethod(m, p.id), (x) => x.method === m,
    t('طریقہ محفوظ ہو گیا۔', 'Saved.'));

  const steps = [
    t('اپنا اصل شناختی کارڈ ساتھ لے جائیں۔ فوٹو کاپی نہیں چلے گی۔', 'Take your original CNIC. A photocopy will not work.'),
    t('جاز کیش کی دکان پر جائیں۔', 'Go to a JazzCash shop.'),
    t('حوالہ نمبر بتائیں اور انگوٹھا لگائیں۔', 'Give the reference number and your thumbprint.'),
    t('صرف سرکاری فیس دیں۔ رقم صرف آپ ہی لے سکتی ہیں۔', 'Pay only the official fee. Only you can collect this money.'),
  ];

  return (
    <PhoneShell dark>
      <BackHeader title={t('آپ کی رقم', 'Your money')} onBack={onBack} dark />
      <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
        {simulated ? (
          <View style={{ backgroundColor: colors.money, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Txt bold size={14} color={colors.ink}>{demo ? t('نمونہ · فرضی رقم', 'Demo · simulated money') : t('پائلٹ · فرضی، اصل رقم نہیں', 'Pilot · simulated, not real money')}</Txt>
          </View>
        ) : null}
        {title ? <Txt center color={colors.onDark}>{title}</Txt> : null}
        <Txt variant="num" bold size={48} color={colors.money} center>{rs(amount)}</Txt>
        <Pill status={p.status} labels={PAYOUT_LABELS} />
        <Txt center color={colors.onDark}>{t('طریقہ', 'Method')}: {t(...METHOD_LABELS[p.method])}</Txt>
      </View>

      <View style={{ backgroundColor: colors.bg, borderRadius: 24, padding: 20, gap: 12 }}>
        {msg ? <Live tone={msg.tone}>{msg.text}</Live> : null}
        <ErrorText msg={err} />

        {p.status === 'pending' ? (
          <>
            <Txt variant="display" size={20}>{t('رقم کیسے لیں گی؟', 'How do you want to be paid?')}</Txt>
            <Txt size={15}>{t('رقم بھیجے جانے تک آپ یہ بدل سکتی ہیں۔', 'You can change this until the money is sent.')}</Txt>
            <MethodChoice active={p.method === 'mobile_wallet'} icon="phone" busy={busy === 'mmobile_wallet'} disabled={!canWallet}
              title={t('میرا جاز کیش والٹ', 'My JazzCash wallet')}
              body={canWallet
                ? (demo ? t('نمونہ والٹ (فرضی نمبر)۔', 'Demo wallet (example number).') : t(`آپ کے تصدیق شدہ نمبر ${profile.phone ? api.formatPhone(profile.phone) : ''} والے والٹ میں۔`, `To the wallet on your verified number ${profile.phone ? api.formatPhone(profile.phone) : ''}.`))
                : t('والٹ کے لیے واٹس ایپ پن سے نمبر کی تصدیق ضروری ہے۔', 'A wallet needs your number verified with a WhatsApp PIN.')}
              onPress={choose('mobile_wallet')} />
            <MethodChoice active={p.method === 'cnic_cash'} icon="cash" busy={busy === 'mcnic_cash'}
              title={t('جاز کیش دکان سے نقد', 'Cash at a JazzCash shop')}
              body={t('اپنے شناختی کارڈ اور حوالہ نمبر سے، بینک اکاؤنٹ کے بغیر۔', 'With your CNIC and a reference number, no bank account needed.')}
              onPress={choose('cnic_cash')} />
            <Live>{p.method === 'mobile_wallet'
              ? t('ادائیگی کی تصدیق ہونے پر ہی یہاں "ادا ہو گئی" لکھا آئے گا۔', 'This will say "Paid" only after the payment is confirmed.')
              : t('رقم تیار ہونے پر حوالہ نمبر یہاں آئے گا۔', 'When the money is ready, the reference number appears here.')}</Live>
            {demo ? (
              p.method === 'mobile_wallet'
                ? <Button variant="money" busy={busy === 'sim'} title={t('نمونہ: جاز کیش کی تصدیق چلائیں', 'Demo: simulate JazzCash confirmation')}
                    onPress={run('sim', () => api.demoSimulate(p.job_id, 'payout_paid'), (x) => x.status === 'paid', t('والٹ میں ادا ہو گئی (فرضی)۔', 'Paid to wallet (simulated).'))} />
                : <Button variant="money" busy={busy === 'sim'} title={t('نمونہ: نقد رقم تیار کریں', 'Demo: simulate cash being prepared')}
                    onPress={run('sim', () => api.demoSimulate(p.job_id, 'payout_ready'), (x) => x.status === 'ready', t('نقد وصولی کے لیے تیار (فرضی)۔', 'Ready to collect (simulated).'))} />
            ) : simulated ? (
              <Txt size={15}>{t('پائلٹ: ادائیگیاں ابھی شروع نہیں ہوئیں، اس لیے کوئی رقم نہیں آئے گی۔ کسی دکان پر نہ جائیں۔ اجرت گاہک سے براہِ راست طے کریں۔',
                'Pilot: payouts have not started, so no money will arrive. Do not go to a shop. Agree your pay directly with the customer.')}</Txt>
            ) : null}
          </>
        ) : null}

        {p.status === 'ready' ? (
          <>
            <Txt variant="display" size={20}>{simulated ? t('نمونہ: نقد وصولی کے لیے تیار', 'Demo: ready to collect') : t('نقد وصولی کے لیے تیار', 'Ready to collect')}</Txt>
            <Txt>{t('حوالہ نمبر', 'Reference number')}{simulated ? t(' (فرضی)', ' (simulated)') : ''}</Txt>
            {shown && p.reference_code
              ? <Txt variant="num" size={30} center style={{ letterSpacing: 3 }}>{fmtRef(p.reference_code)}</Txt>
              : <Button small variant="outline" title={t('نمبر دکھائیں', 'Show number')} icon={<Icon name="eye" size={18} color={colors.primary} />} onPress={() => setShown(true)} />}
            <Button variant="money" title={t('اردو میں سنیں', 'Listen in Urdu')} icon={<Icon name="speaker" color={colors.ink} />} onPress={() => speakCash(p, simulated)} />
            {steps.map((s, i) => (
              <Enter key={i} delay={stagger(i, 90)}><Row gap={12} style={{ alignItems: 'flex-start' }}>
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                  <Txt variant="num" bold color="#fff">{String(i + 1)}</Txt>
                </View>
                <Txt style={{ flex: 1 }}>{s}</Txt>
              </Row></Enter>
            ))}
            <Txt variant="title">{t('قریبی دکانیں', 'Nearby shops')}</Txt>
            {agents === null ? <Txt variant="muted">…</Txt> : agents.length ? agents.map((a) => (
              <Card key={a.id} tone="tint" style={{ gap: 2 }}>
                <Txt bold>{a.name}</Txt>
                <Txt variant="muted">{a.area} · {a.city}{a.landmark ? ` · ${a.landmark}` : ''}</Txt>
                <Txt variant="small" color={a.demo ? colors.dangerInk : colors.primaryDark}>{a.demo ? t('نمونہ، اصل دکان نہیں', 'Demo example, not a real shop') : t('تصدیق شدہ دکان', 'Verified shop')}</Txt>
              </Card>
            )) : <Txt variant="muted">{t('ابھی تصدیق شدہ دکانوں کی فہرست موجود نہیں۔ ہم غیر تصدیق شدہ جگہ نہیں بتاتے۔', 'No verified shop list yet. We do not show unverified places.')}</Txt>}
            {demo ? <Button variant="outline" busy={busy === 'col'} title={t('نمونہ: دکان والے کی تصدیق چلائیں', 'Demo: simulate the shop confirming collection')}
              onPress={run('col', () => api.demoSimulate(p.job_id, 'payout_collected'), (x) => x.status === 'collected', t('وصول ہو گئی (فرضی)۔', 'Collected (simulated).'))} /> : null}
          </>
        ) : null}

        {p.status === 'paid' || p.status === 'collected' ? (
          <Live tone="ok">{p.status === 'paid'
            ? t(`آپ کے والٹ میں ادا ہو گئی${p.paid_at ? ' · ' + new Date(p.paid_at).toLocaleString(t('ur-PK', 'en-GB')) : ''}`, `Paid to your wallet${p.paid_at ? ' · ' + new Date(p.paid_at).toLocaleString('en-GB') : ''}`)
            : t(`وصول ہو گئی${p.collected_at ? ' · ' + new Date(p.collected_at).toLocaleString(t('ur-PK', 'en-GB')) : ''}`, `Collected${p.collected_at ? ' · ' + new Date(p.collected_at).toLocaleString('en-GB') : ''}`)}
            {simulated ? t(' (فرضی)', ' (simulated)') : ''}</Live>
        ) : null}
        {p.status === 'on_hold' ? <Live tone="warn">{t('شکایت کی وجہ سے رقم روکی گئی ہے۔ ہماری ٹیم فیصلہ کرے گی۔', 'The money is paused because of a dispute. Our team will decide.')}</Live> : null}
        {p.status === 'cancelled' ? <Live tone="warn">{t('یہ ادائیگی منسوخ ہو گئی۔', 'This payout was cancelled.')}</Live> : null}
      </View>
    </PhoneShell>
  );
}

function MethodChoice({ active, title, body, icon, onPress, busy, disabled }: {
  active: boolean; title: string; body: string; icon: 'phone' | 'cash'; onPress: () => void; busy?: boolean; disabled?: boolean;
}) {
  const { t } = useLang();
  return (
    <Card tone={active ? 'tint' : 'white'} style={{ borderWidth: 2, borderColor: active ? colors.primary : colors.line }}>
      <Row gap={10}><Icon name={icon} color={colors.primary} /><Txt bold style={{ flex: 1 }}>{title}</Txt>{active ? <Pill status="held" labels={{ held: [t('چنا ہوا', 'Chosen'), 'Chosen'] }} /> : null}</Row>
      <Txt size={15}>{body}</Txt>
      {!active ? <Row><ConfirmAction title={t('یہ چنیں', 'Choose this')} variant="outline" busy={busy} question={t(`${title}؟`, `${title}?`)} onConfirm={disabled ? () => {} : onPress} /></Row> : null}
    </Card>
  );
}
