import { useState } from 'react';
import { View } from 'react-native';
import { signIn, signUp } from '../lib/api';
import { Button, ErrorText, Field, H1, Muted } from '../components/ui';

export default function AuthScreen() {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState<'in' | 'up' | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const run = async (kind: 'in' | 'up') => {
    setErr(null);
    if (!/^\d{6}$/.test(pin)) return setErr('PIN must be 6 digits');
    if (phone.replace(/\D/g, '').length < 10) return setErr('Enter a valid mobile number');
    setBusy(kind);
    try { kind === 'in' ? await signIn(phone, pin) : await signUp(phone, pin); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };

  return (
    <View>
      <H1>Tarkeeia Niswan</H1>
      <Muted>ترقیِ نسواں</Muted>
      <Muted>Work, fair pay, paid in cash against your CNIC</Muted>
      <View style={{ height: 24 }} />
      <Field label="Mobile number · موبائل نمبر" keyboardType="phone-pad" placeholder="03XX XXXXXXX" value={phone} onChangeText={setPhone} />
      <Field label="6-digit PIN · پن" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />
      <ErrorText msg={err} />
      <Button title="Sign in · داخل ہوں" onPress={() => run('in')} busy={busy === 'in'} />
      <Button title="New account · نیا اکاؤنٹ" variant="ghost" onPress={() => run('up')} busy={busy === 'up'} />
    </View>
  );
}
