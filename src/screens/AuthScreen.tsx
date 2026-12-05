import { useEffect, useState } from 'react';
import { VoiceHint } from '../components/Mic';
import { ScrollView, View } from 'react-native';
import { Bunting } from '../components/bunting';
import { TryDemo } from '../components/Demo';
import { Enter } from '../components/motion';
import { HijabMark, Icon } from '../components/icons';
import { BackHeader } from '../components/shell';
import { Button, ErrorText, Field, LangPicker, Row, Segmented, Txt } from '../components/ui';
import { useLang } from '../i18n';
import { sendPasswordReset, sendWhatsAppPin, signIn, signInEmail, signInWithWhatsAppPin, signUp, signUpEmail } from '../lib/api';
import { colors } from '../theme';

export default function AuthScreen({ onBack }: { onBack?: () => void }) {
  const { t } = useLang();
  const [mode, setMode] = useState<'phone' | 'email'>('phone');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [page, setPage] = useState<'in' | 'up'>('in');
  const [busy, setBusy] = useState<'in' | 'up' | 'reset' | 'pin' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // The number a WhatsApp PIN was last sent to, and seconds until another may be sent.
  const [pinSentTo, setPinSentTo] = useState<string | null>(null);
  const [wait, setWait] = useState(0);
  const pinSent = pinSentTo !== null && pinSentTo === phone.replace(/\D/g, '');

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  const sendPin = async () => {
    setErr(null); setInfo(null);
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10) return setErr(t('پہلے اپنا موبائل نمبر لکھیں', 'Enter your mobile number first'));
    setBusy('pin');
    try {
      const r = await sendWhatsAppPin(phone);
      if (r.ok) {
        setPinSentTo(digits); setWait(60); setPin('');
        setInfo(t('آپ کے واٹس ایپ پر 6 ہندسوں کا پن بھیج دیا گیا ہے (0303 2890073 سے)۔ یہ 10 منٹ تک چلے گا۔',
          'We sent a 6-digit PIN to your WhatsApp from 0303 2890073. It works for 10 minutes.'));
      } else if (r.reason === 'wait') {
        setWait(60); setErr(t('ایک منٹ رکیں، پھر دوبارہ بھیجیں۔', 'Wait a minute before asking for another PIN.'));
      } else if (r.reason === 'limit') {
        setErr(t('بہت زیادہ کوششیں۔ ایک گھنٹے بعد دوبارہ کوشش کریں۔', 'Too many PINs asked for. Try again in an hour.'));
      } else {
        setErr(t('یہ پاکستانی موبائل نمبر نہیں لگتا۔ 03XX XXXXXXX لکھیں۔', 'That does not look like a Pakistani mobile number. Use 03XX XXXXXXX.'));
      }
    } catch {
      setErr(t('پن نہیں بھیجا جا سکا۔ انٹرنیٹ چیک کریں اور دوبارہ کوشش کریں۔', 'Could not send the PIN. Check your internet and try again.'));
    } finally { setBusy(null); }
  };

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
      if (mode === 'phone') {
        if (pinSent) {
          // A WhatsApp PIN signs in, or creates the account if the number is new.
          // On the sign-in page an old PIN still works if she types that instead.
          try { await signInWithWhatsAppPin(phone, pin); }
          catch (e) { if (kind === 'in' && (e as Error).message === 'WRONG_PIN') await signIn(phone, pin); else throw e; }
        } else await (kind === 'in' ? signIn(phone, pin) : signUp(phone, pin));
      }
      else if (kind === 'reset') {
        await sendPasswordReset(email);
        setInfo(t('اگر اس ای میل پر اکاؤنٹ ہے تو ری سیٹ لنک بھیج دیا گیا ہے۔', 'If that email has an account, a reset link is on its way.'));
      } else await (kind === 'in' ? signInEmail(email, password) : signUpEmail(email, password));
    } catch (e) {
      const m = (e as Error).message;
      setErr(m === 'WRONG_PIN' ? t('پن غلط ہے یا اس کا وقت ختم ہو گیا۔ نیا پن منگوائیں۔', 'That PIN is wrong or has expired. Ask for a new one.')
        : /invalid login/i.test(m) ? t('نمبر یا پن درست نہیں', 'Wrong number or PIN')
        : /already registered/i.test(m) ? t('یہ نمبر پہلے سے رجسٹرڈ ہے۔ "داخل ہوں" پر جائیں۔', 'This number already has an account. Use Sign in.') : m);
    } finally { setBusy(null); }
  };

  return (
    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ width: '100%', maxWidth: 520, alignSelf: 'center' }}>
      <View style={{ backgroundColor: colors.primary, paddingHorizontal: 24, paddingTop: 24, gap: 8 }}>
        {onBack ? <BackHeader title="" onBack={onBack} dark /> : null}
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1, paddingBottom: 24, gap: 2 }}>
            <Row gap={6}><Icon name="globe" size={18} color="#FFF6E6" /><Txt size={14} color="#FFF6E6">{t('زبان', 'Language')}</Txt></Row>
            <LangPicker dark />
            <Txt variant="display" size={34} color="#fff" style={{ marginTop: 8 }}>{t('ترقیِ نسواں', 'Tarkeeia Niswan')}</Txt>
            <Txt color="#FFF6E6">{t('محنت آپ کی، پوری اجرت آپ کی', 'Your work, your full wage')}</Txt>
          </View>
          <HijabMark size={130} stroke={colors.money} faceFill={colors.primary} folds />
        </Row>
      </View>
      <Bunting />

      <View style={{ paddingHorizontal: 24, paddingTop: 24 }}>
        <Segmented
          options={[{ key: 'in', label: t('داخل ہوں', 'Sign in') }, { key: 'up', label: t('نیا اکاؤنٹ', 'Create account') }]}
          value={page} onChange={(k) => { setPage(k as 'in' | 'up'); setErr(null); setInfo(null); }} />
      </View>
      <Enter key={page + mode} style={{ padding: 24, gap: 16 }}>
        <Txt variant="title">{page === 'in' ? t('خوش آمدید', 'Welcome back') : t('اپنا اکاؤنٹ بنائیں', 'Create your account')}</Txt>
        <Segmented
          options={[{ key: 'phone', label: t('موبائل اور پن', 'Mobile + PIN') }, { key: 'email', label: t('ای میل', 'Email') }]}
          value={mode} onChange={(k) => { setMode(k as 'phone' | 'email'); setErr(null); setInfo(null); }} />
        {mode === 'phone' ? (
          <>
            <VoiceHint />
            <Field label={t('موبائل نمبر (واٹس ایپ والا)', 'Mobile number (your WhatsApp)')} ltr keyboardType="phone-pad" placeholder="03XX XXXXXXX" value={phone} onChangeText={setPhone} />
            <View style={{ gap: 8 }}>
              <Field
                label={pinSent ? t('واٹس ایپ پر آیا پن', 'PIN from WhatsApp') : page === 'in' ? t('چھ ہندسوں کا پن', '6-digit PIN') : t('چھ ہندسوں کا پن چنیں', 'Choose a 6-digit PIN')}
                ltr keyboardType="number-pad" secureTextEntry={!pinSent} maxLength={6} value={pin} onChangeText={setPin} />
              <Button small variant="outline" icon={<Icon name="chat" size={20} color={colors.primary} />}
                title={wait > 0 ? t(`دوبارہ بھیجیں (${wait})`, `Send again in ${wait}s`) : pinSent ? t('واٹس ایپ پر نیا پن بھیجیں', 'Send a new PIN on WhatsApp') : t('واٹس ایپ پر پن بھیجیں', 'Send PIN on WhatsApp')}
                onPress={sendPin} busy={busy === 'pin'} disabled={wait > 0 || busy !== null} />
              <Txt variant="small">
                {page === 'in'
                  ? t('پن بھول گئیں؟ واٹس ایپ پر نیا پن منگوائیں۔', 'Forgot your PIN? Get a new one on WhatsApp.')
                  : t('اپنا پن خود چنیں، یا واٹس ایپ پر منگوا لیں۔', 'Pick your own PIN, or get one on WhatsApp.')}
              </Txt>
            </View>
          </>
        ) : (
          <>
            <Field label={t('ای میل', 'Email')} ltr keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="you@example.com" value={email} onChangeText={setEmail} />
            <Field label={t('پاس ورڈ (کم از کم 8 حروف)', 'Password (8+ characters)')} ltr secureTextEntry autoCapitalize="none" autoComplete="password" value={password} onChangeText={setPassword} />
          </>
        )}
        <ErrorText msg={err} />
        {info ? <Txt variant="muted" color={colors.primary}>{info}</Txt> : null}
        {page === 'in'
          ? <Button title={t('داخل ہوں', 'Sign in')} onPress={() => run('in')} busy={busy === 'in'} disabled={busy !== null && busy !== 'in'} />
          : <Button title={t('اکاؤنٹ بنائیں', 'Create account')} onPress={() => run('up')} busy={busy === 'up'} disabled={busy !== null && busy !== 'up'} />}
        {mode === 'email' && page === 'in' ? <Button title={t('پاس ورڈ بھول گئے؟', 'Forgot password?')} variant="quiet" onPress={() => run('reset')} busy={busy === 'reset'} /> : null}
        <View style={{ borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 16 }}><TryDemo /></View>
        <Txt variant="small" center>{t('آپ کی رقم صرف آپ کے شناختی کارڈ پر ملتی ہے۔ ہم پورا شناختی کارڈ نمبر محفوظ نہیں کرتے۔', 'Your pay is collected only with your own CNIC. We never store your full CNIC number.')}</Txt>
      </Enter>
    </ScrollView>
  );
}
