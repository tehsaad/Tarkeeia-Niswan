import { useState } from 'react';
import { HijabMark } from '../components/icons';
import { PhoneShell } from '../components/shell';
import { Button, ErrorText, Field, Row, Txt } from '../components/ui';
import { useLang } from '../i18n';
import { updatePassword } from '../lib/api';

// Shown after the user opens a password-reset link from their email.
export default function NewPassword({ onDone }: { onDone: () => void }) {
  const { t } = useLang();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    if (pw.length < 8) return setErr(t('پاس ورڈ کم از کم 8 حروف کا ہو', 'Password must be at least 8 characters'));
    if (pw !== pw2) return setErr(t('دونوں پاس ورڈ ایک جیسے نہیں', 'The two passwords do not match'));
    setBusy(true);
    try { await updatePassword(pw); onDone(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <PhoneShell>
      <Row gap={12}><HijabMark size={48} /><Txt variant="display" size={24}>{t('نیا پاس ورڈ بنائیں', 'Set a new password')}</Txt></Row>
      <Field label={t('نیا پاس ورڈ (8 یا زیادہ حروف)', 'New password (8+ characters)')} ltr secureTextEntry autoCapitalize="none" value={pw} onChangeText={setPw} />
      <Field label={t('دوبارہ لکھیں', 'Repeat new password')} ltr secureTextEntry autoCapitalize="none" value={pw2} onChangeText={setPw2} />
      <ErrorText msg={err} />
      <Button title={t('پاس ورڈ محفوظ کریں', 'Save password')} onPress={save} busy={busy} />
    </PhoneShell>
  );
}
