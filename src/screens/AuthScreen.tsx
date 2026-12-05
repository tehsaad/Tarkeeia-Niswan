import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Enter } from '../components/motion';
import { HijabMark, Icon } from '../components/icons';
import { BackHeader } from '../components/shell';
import { Button, ErrorText, Field, LangPicker, Row, Segmented, Txt } from '../components/ui';
import { useLang } from '../i18n';
import { sendPasswordReset, signIn, signInEmail, signUp, signUpEmail } from '../lib/api';
import { colors } from '../theme';

export default function AuthScreen({ onBack }: { onBack?: () => void }) {
  const { t } = useLang();
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'in' | 'up' | 'reset' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const run = async (kind: 'in' | 'up' | 'reset') => {
    setErr(null); setInfo(null);
    if (mode === 'phone') {
      if (phone.replace(/\D/g, '').length < 10) return setErr(t('درست موبائل نمبر لکھیں', 'Enter a valid mobile number'));
      if (!/^\d{6}$/.test(pin)) return setErr(t('پن 6 ہندسوں کا ہو', 'PIN must be 6 digits'));
    } else if (kind !== 'reset') {
      if (!email.trim()) return setErr(t('ای میل لکھیں', 'Enter your email address'));
      if (password.length < 8) return setErr(t('پاس ورڈ کم از کم 8 حروف کا ہو', 'Password must be at least 8 characters'));
    }
    setBusy(kind);
    try {
      if (mode === 'phone') await (kind === 'in' ? signIn(phone, pin) : signUp(phone, pin));
      else if (kind === 'reset') {
        await sendPasswordReset(email);
        setInfo(t('اگر اس ای میل پر اکاؤنٹ ہے تو ری سیٹ لنک بھیج دیا گیا ہے۔', 'If that email has an account, a reset link is on its way.'));
      } else await (kind === 'in' ? signInEmail(email, password) : signUpEmail(email, password));
    } catch (e) {
      const m = (e as Error).message;
      setErr(/invalid login/i.test(m) ? t('نمبر یا پن درست نہیں', 'Wrong number or PIN') : m);
    } finally { setBusy(null); }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      <View style={{ backgroundColor: colors.primary, paddingHorizontal: 24, paddingTop: 24, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, gap: 8 }}>
        {onBack ? <BackHeader title="" onBack={onBack} dark /> : null}
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1, paddingBottom: 24, gap: 2 }}>
            <Row gap={6}><Icon name="globe" size={18} color="#CFE6E2" /><Txt size={14} color="#CFE6E2">{t('زبان', 'Language')}</Txt></Row>
            <LangPicker dark />
            <Txt variant="display" size={34} color="#fff" style={{ marginTop: 8 }}>{t('ترقیِ نسواں', 'Tarkeeia Niswan')}</Txt>
            <Txt color="#CFE6E2">{t('محنت آپ کی، پوری اجرت آپ کی', 'Your work, your full wage')}</Txt>
          </View>
          <HijabMark size={130} stroke={colors.money} faceFill={colors.primary} folds />
        </Row>
      </View>

      <Enter key={mode} style={{ padding: 24, gap: 16 }}>
        <Txt variant="title">{t('خوش آمدید', 'Welcome')}</Txt>
        <Segmented
          options={[{ key: 'phone', label: t('موبائل اور پن', 'Mobile + PIN') }, { key: 'email', label: t('ای میل', 'Email') }]}
          value={mode} onChange={(k) => { setMode(k as 'phone' | 'email'); setErr(null); setInfo(null); }} />
        {mode === 'phone' ? (
          <>
            <Field label={t('موبائل نمبر', 'Mobile number')} ltr keyboardType="phone-pad" placeholder="03XX XXXXXXX" value={phone} onChangeText={setPhone} />
            <Field label={t('چھ ہندسوں کا پن', '6-digit PIN')} ltr keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />
          </>
        ) : (
          <>
            <Field label={t('ای میل', 'Email')} ltr keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" value={email} onChangeText={setEmail} />
            <Field label={t('پاس ورڈ (کم از کم 8 حروف)', 'Password (8+ characters)')} ltr secureTextEntry autoCapitalize="none" autoComplete="password" value={password} onChangeText={setPassword} />
          </>
        )}
        <ErrorText msg={err} />
        {info ? <Txt variant="muted">{info}</Txt> : null}
        <Button title={t('داخل ہوں', 'Sign in')} onPress={() => run('in')} busy={busy === 'in'} />
        <Button title={t('نیا اکاؤنٹ بنائیں', 'Create account')} variant="outline" onPress={() => run('up')} busy={busy === 'up'} />
        {mode === 'email' ? <Button title={t('پاس ورڈ بھول گئے؟', 'Forgot password?')} variant="quiet" onPress={() => run('reset')} busy={busy === 'reset'} /> : null}
        <Txt variant="small" center>{t('آپ کی رقم صرف آپ کے شناختی کارڈ پر ملتی ہے۔ ہم پورا شناختی کارڈ نمبر محفوظ نہیں کرتے۔', 'Your pay is collected only with your own CNIC. We never store your full CNIC number.')}</Txt>
      </Enter>
    </ScrollView>
  );
}
