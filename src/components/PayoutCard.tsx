import * as Speech from 'expo-speech';
import { useState } from 'react';
import { Text } from 'react-native';
import * as api from '../lib/api';
import type { Payout } from '../lib/types';
import { colors } from '../theme';
import { Badge, Button, Card, ErrorText, Muted } from './ui';

// Audio guidance for workers who cannot read the SMS / screen.
function speakInstructions(p: Payout) {
  const digits = p.reference_code.split('').join('، ');
  const text =
    `آپ کی ${p.amount_pkr} روپے کی رقم تیار ہے۔ ` +
    `اپنا اصل شناختی کارڈ لے کر قریبی جاز کیش یا ایزی پیسہ ایجنٹ کے پاس جائیں۔ ` +
    `ایجنٹ آپ کا انگوٹھا لگوائے گا۔ حوالہ نمبر ہے: ${digits}۔ ` +
    `ایجنٹ کو صرف سرکاری فیس دیں، اس سے زیادہ نہیں۔`;
  Speech.stop();
  Speech.speak(text, { language: 'ur-PK', rate: 0.85 });
}

export default function PayoutCard({ payout, onChange }: { payout: Payout; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Card>
      <Badge status={payout.status === 'ready' ? 'funded' : 'released'} />
      <Text style={{ fontSize: 22, fontWeight: '800', color: colors.success, marginTop: 6 }}>Rs {payout.amount_pkr.toLocaleString()}</Text>
      <Muted>{payout.status === 'ready' ? 'Ready to collect in cash' : 'Collected'}</Muted>
      <Text style={{ marginTop: 8, color: colors.ink }}>Reference: <Text style={{ fontWeight: '800', letterSpacing: 2 }}>{payout.reference_code}</Text></Text>
      {payout.status === 'ready' && (
        <>
          <Muted>Take your original CNIC to any JazzCash or Easypaisa agent. The agent checks your fingerprint. Only you can collect this money.</Muted>
          <Button title="🔊 Listen in Urdu · سنیں" variant="ghost" onPress={() => speakInstructions(payout)} />
          <Button title="Agent paid me (demo)" busy={busy} onPress={async () => {
            setBusy(true); setErr(null);
            try { await api.simulateCollected(payout.id); onChange(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          }} />
          <Text style={{ fontSize: 11, color: colors.muted }}>Demo: escrow and payout are simulated. In production a licensed partner holds funds and the agent confirms collection.</Text>
        </>
      )}
      <ErrorText msg={err} />
    </Card>
  );
}
