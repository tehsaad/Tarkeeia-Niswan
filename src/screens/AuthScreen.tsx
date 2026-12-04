import { useState } from 'react';
import { View } from 'react-native';
import { sendPasswordReset, signIn, signInEmail, signUp, signUpEmail } from '../lib/api';
import { Button, Chips, ErrorText, Field, H1, Muted } from '../components/ui';

const PHONE = 'Mobile + PIN';
const EMAIL = 'Email';

export default function AuthScreen() {
  const [mode, setMode] = useState(PHONE);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'in' | 'up' | 'reset' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (kind: 'in' | 'up' | 'reset') => {
    setErr(null); setInfo(null);
    if (mode === PHONE) {
      if (!/^\d{6}$/.test(pin)) return setErr('PIN must be 6 digits');
      if (phone.replace(/\D/g, '').length < 10) return setErr('Enter a valid mobile number');
    } else if (kind !== 'reset') {
      if (!email.trim()) return setErr('Enter your email address');
      if (password.length < 8) return setErr('Password must be at least 8 characters');
    }
    setBusy(kind);
    try {
      if (mode === PHONE) await (kind === 'in' ? signIn(phone, pin) : signUp(phone, pin));
      else if (kind === 'reset') { await sendPasswordReset(email); setInfo('If that email has an account, a reset link is on its way.'); }
      else await (kind === 'in' ? signInEmail(email, password) : signUpEmail(email, password));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  };

  return (
    <View>
      <H1>Tarkeeia Niswan</H1>
      <Muted>ترقیِ نسواں</Muted>
      <Muted>Work, fair pay, paid in cash against your CNIC</Muted>
      <View style={{ height: 24 }} />
      <Chips options={[PHONE, EMAIL]} value={[mode]} onChange={(v) => { if (v[0]) { setMode(v[0]); setErr(null); setInfo(null); } }} />
      {mode === PHONE ? (
        <>
          <Field label="Mobile number · موبائل نمبر" keyboardType="phone-pad" placeholder="03XX XXXXXXX" value={phone} onChangeText={setPhone} />
          <Field label="6-digit PIN · پن" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />
        </>
      ) : (
        <>
          <Field label="Email · ای میل" keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" value={email} onChangeText={setEmail} />
          <Field label="Password · پاس ورڈ (8+ characters)" secureTextEntry autoCapitalize="none" autoComplete="password" value={password} onChangeText={setPassword} />
        </>
      )}
      <ErrorText msg={err} />
      {info && <Muted>{info}</Muted>}
      <Button title="Sign in · داخل ہوں" onPress={() => run('in')} busy={busy === 'in'} />
      <Button title="New account · نیا اکاؤنٹ" variant="ghost" onPress={() => run('up')} busy={busy === 'up'} />
      {mode === EMAIL && (
        <Button title="Forgot password? · پاس ورڈ بھول گئے؟" variant="ghost" onPress={() => run('reset')} busy={busy === 'reset'} />
      )}
    </View>
  );
}
