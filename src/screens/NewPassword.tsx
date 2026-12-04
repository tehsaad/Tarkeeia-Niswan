import { useState } from 'react';
import { View } from 'react-native';
import { updatePassword } from '../lib/api';
import { Button, ErrorText, Field, H1, Muted } from '../components/ui';

// Shown after the user opens a password-reset link from their email.
export default function NewPassword({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    if (pw.length < 8) return setErr('Password must be at least 8 characters');
    if (pw !== pw2) return setErr('The two passwords do not match');
    setBusy(true);
    try { await updatePassword(pw); onDone(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <View>
      <H1>Set a new password</H1>
      <Muted>نیا پاس ورڈ بنائیں</Muted>
      <View style={{ height: 16 }} />
      <Field label="New password (8+ characters)" secureTextEntry autoCapitalize="none" value={pw} onChangeText={setPw} />
      <Field label="Repeat new password" secureTextEntry autoCapitalize="none" value={pw2} onChangeText={setPw2} />
      <ErrorText msg={err} />
      <Button title="Save password" onPress={save} busy={busy} />
    </View>
  );
}
