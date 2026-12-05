import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Icon } from '../components/icons';
import { Enter, stagger, useCountUp } from '../components/motion';
import { BackHeader, PhoneShell } from '../components/shell';
import { Button, ErrorText, Row, Txt } from '../components/ui';
import { useLang } from '../i18n';
import * as api from '../lib/api';
import type { Payout } from '../lib/types';
import { colors, rs } from '../theme';

function speakInstructions(p: Payout) {
  const digits = p.reference_code.split('').join('، ');
  const text =
    `نمونہ، فرضی رقم۔ آپ کی ${p.amount_pkr} روپے کی رقم تیار ہے۔ ` +
    'اپنا اصل شناختی کارڈ لے کر قریبی جاز کیش یا ایزی پیسہ ایجنٹ کے پاس جائیں۔ ' +
    `ایجنٹ آپ کا انگوٹھا لگوائے گا۔ حوالہ نمبر ہے: ${digits}۔ ` +
    'ایجنٹ کو صرف سرکاری فیس دیں، اس سے زیادہ نہیں۔';
  Speech.stop();
  Speech.speak(text, { language: 'ur-PK', rate: 0.85 });
}

const fmtRef = (r: string) => r.replace(/(\d{4})(\d{4})(\d+)/, '$1 $2 $3');

export default function Collect({ payout, onBack, onChange, demo }: { payout: Payout; onBack: () => void; onChange: () => void; demo: boolean }) {
  const { t } = useLang();
  // Shared phones: the reference stays hidden until she taps, and hides again after 20 s.
  const [shown, setShown] = useState(false);
  useEffect(() => { if (!shown) return; const id = setTimeout(() => setShown(false), 20000); return () => clearTimeout(id); }, [shown]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = payout.status === 'ready';
  const amount = useCountUp(payout.amount_pkr);
  const steps = [
    t('اپنا اصل شناختی کارڈ ساتھ لے جائیں۔ فوٹو کاپی نہیں چلے گی۔', 'Take your original CNIC. A photocopy will not work.'),
    t('قریبی جاز کیش یا ایزی پیسہ ایجنٹ کے پاس جائیں۔', 'Go to a nearby JazzCash or Easypaisa agent.'),
    t('حوالہ نمبر بتائیں اور انگوٹھا لگائیں۔', 'Give the reference number and your thumbprint.'),
    t('صرف سرکاری فیس دیں۔ رقم صرف آپ ہی لے سکتی ہیں۔', 'Pay only the official fee. Only you can collect this money.'),
  ];
  return (
    <PhoneShell dark>
      <BackHeader title={t('رقم وصول کریں', 'Collect your money')} onBack={onBack} dark />
      <View style={{ alignItems: 'center', gap: 4, paddingVertical: 8 }}>
        <View style={{ backgroundColor: colors.money, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 6 }}>
          <Txt bold size={13} color={colors.ink}>{demo ? t('نمونہ · فرضی رقم', 'Demo · simulated money') : t('پائلٹ · فرضی ادائیگی، اصل رقم نہیں', 'Pilot · simulated payout, not real money')}</Txt>
        </View>
        <Txt center color={colors.onDark}>{ready ? t('فرضی ادائیگی', 'Simulated payout') : t('فرضی طور پر وصول شدہ', 'Marked collected (simulated)')}</Txt>
        <Txt variant="num" bold size={48} color={colors.money} center>{rs(amount)}</Txt>
        <Txt center color={colors.onDark}>{t('حوالہ نمبر', 'Reference number')}</Txt>
        {shown ? (
          <Txt variant="num" size={30} color="#fff" center style={{ letterSpacing: 3 }}>{fmtRef(payout.reference_code)}</Txt>
        ) : (
          <Button small variant="outline" title={t('نمبر دکھائیں', 'Show number')} icon={<Icon name="eye" size={18} color={colors.primary} />} onPress={() => setShown(true)} />
        )}
        {ready && demo ? (
          <Button variant="money" title={t('اردو میں سنیں', 'Listen in Urdu')} icon={<Icon name="speaker" color={colors.ink} />}
            onPress={() => speakInstructions(payout)} style={{ marginTop: 12, borderRadius: 999 }} />
        ) : null}
      </View>
      {ready && !demo ? (
        <View style={{ backgroundColor: colors.bg, borderRadius: 24, padding: 20, gap: 10 }}>
          <Txt variant="display" size={20}>{t('ابھی کسی ایجنٹ کے پاس نہ جائیں', 'Do not go to an agent yet')}</Txt>
          <Txt>{t('یہ پائلٹ ہے۔ ایسکرو اور ادائیگیاں فرضی ہیں، اس لیے کوئی اصل رقم وصول کرنے کو نہیں ہے۔ اجرت گاہک سے براہِ راست طے کریں۔',
            'This is a pilot. Escrow and payouts are simulated, so there is no real money to collect. Agree your pay directly with the customer.')}</Txt>
        </View>
      ) : null}
      {ready && demo ? (
        <View style={{ backgroundColor: colors.bg, borderRadius: 24, padding: 20, gap: 12 }}>
          <Txt variant="display" size={20}>{t('نمونہ: رقم کیسے لی جائے گی', 'Demo: how collection will work')}</Txt>
          {steps.map((s, i) => (
            <Enter key={i} delay={300 + stagger(i, 90)}><Row gap={12} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                <Txt variant="num" bold color="#fff">{String(i + 1)}</Txt>
              </View>
              <Txt style={{ flex: 1 }}>{s}</Txt>
            </Row></Enter>
          ))}
          <ErrorText msg={err} />
          <Button variant="outline" title={t('ایجنٹ نے رقم دے دی (نمونہ)', 'The agent paid me (demo)')} busy={busy} onPress={async () => {
            setBusy(true); setErr(null);
            try { await api.simulateCollected(payout.id); onChange(); onBack(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          }} />
          <Txt variant="small">{t('نمونہ: ایسکرو اور ادائیگی فرضی ہیں۔ کوئی اصل رقم نہیں۔', 'Demo: escrow and payout are simulated. No real money.')}</Txt>
        </View>
      ) : null}
    </PhoneShell>
  );
}
