import * as Speech from 'expo-speech';
import { useState } from 'react';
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
    `آپ کی ${p.amount_pkr} روپے کی رقم تیار ہے۔ ` +
    'اپنا اصل شناختی کارڈ لے کر قریبی جاز کیش یا ایزی پیسہ ایجنٹ کے پاس جائیں۔ ' +
    `ایجنٹ آپ کا انگوٹھا لگوائے گا۔ حوالہ نمبر ہے: ${digits}۔ ` +
    'ایجنٹ کو صرف سرکاری فیس دیں، اس سے زیادہ نہیں۔';
  Speech.stop();
  Speech.speak(text, { language: 'ur-PK', rate: 0.85 });
}

const fmtRef = (r: string) => r.replace(/(\d{4})(\d{4})(\d+)/, '$1 $2 $3');

export default function Collect({ payout, onBack, onChange }: { payout: Payout; onBack: () => void; onChange: () => void }) {
  const { t } = useLang();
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
        <Txt center color={colors.onDark}>{ready ? t('آپ کی رقم تیار ہے', 'Your money is ready') : t('یہ رقم وصول ہو چکی ہے', 'This money has been collected')}</Txt>
        <Txt variant="num" bold size={48} color={colors.money} center>{rs(amount)}</Txt>
        <Txt center color={colors.onDark}>{t('حوالہ نمبر', 'Reference number')}</Txt>
        <Txt variant="num" size={30} color="#fff" center style={{ letterSpacing: 3 }} >{fmtRef(payout.reference_code)}</Txt>
        {ready ? (
          <Button variant="money" title={t('اردو میں سنیں', 'Listen in Urdu')} icon={<Icon name="speaker" color={colors.ink} />}
            onPress={() => speakInstructions(payout)} style={{ marginTop: 12, borderRadius: 999 }} />
        ) : null}
      </View>
      {ready ? (
        <View style={{ backgroundColor: colors.bg, borderRadius: 24, padding: 20, gap: 12 }}>
          <Txt variant="display" size={20}>{t('رقم کیسے لیں', 'How to collect')}</Txt>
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
          <Txt variant="small">{t('نمونہ: ایسکرو اور ادائیگی ابھی فرضی ہیں۔', 'Demo: escrow and payout are simulated.')}</Txt>
        </View>
      ) : null}
    </PhoneShell>
  );
}
