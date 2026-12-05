import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { HijabMark } from '../components/icons';
import { VoiceHint } from '../components/Mic';
import { PhoneShell } from '../components/shell';
import { Button, Card, Chips, ErrorText, Field, Row, Segmented, Txt } from '../components/ui';
import { Icon } from '../components/icons';
import { CATEGORY_LABELS, useLang } from '../i18n';
import { createProfile, formatCnic, formatPhone, isCnic, setMyCnic, signOut, verifiedPhone } from '../lib/api';
import { cnicError } from '../components/CnicField';
import { CATEGORIES } from '../lib/types';
import { colors } from '../theme';

export default function ProfileSetup({ onDone }: { onDone: () => void }) {
  const { t, lang } = useLang();
  const [role, setRole] = useState<'worker' | 'customer'>('worker');
  const [business, setBusiness] = useState(false);
  const [bizName, setBizName] = useState('');
  const [name, setName] = useState('');
  // The number she verified with a WhatsApp PIN; never typed again here.
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => { verifiedPhone().then(setPhone).catch(() => setPhone(null)); }, []);
  const [city, setCity] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [cnic, setCnic] = useState('');
  const [wa, setWa] = useState(false); // WhatsApp updates are off until she turns them on
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setErr(null);
    if (!name.trim() || !city.trim()) return setErr(t('نام اور شہر ضروری ہیں', 'Name and city are required'));
    if (role === 'worker' && !isCnic(cnic)) return setErr(t('شناختی کارڈ کے پورے 13 ہندسے لکھیں', 'Enter all 13 digits of your CNIC'));
    if (role === 'customer' && business && !bizName.trim()) return setErr(t('کاروبار کا نام لکھیں', 'Enter the business name'));
    setBusy(true);
    try {
      // The CNIC is checked and stored (encrypted) first, so a refusal leaves no half-made profile.
      if (role === 'worker') await setMyCnic(cnic);
      await createProfile({
        role, full_name: name.trim(), city: city.trim(), skills: role === 'worker' ? skills : [],
        whatsapp_opt_in: !!phone && wa, language: lang,
        account_type: role === 'customer' && business ? 'business' : 'individual',
        business_name: role === 'customer' && business ? bizName.trim() : null,
      });
      onDone();
    } catch (e) { setErr(cnicError((e as Error).message, t) ?? (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <PhoneShell>
      <Row gap={12}><HijabMark size={52} /><Txt variant="display" size={26}>{t('اپنا پروفائل بنائیں', 'Set up your profile')}</Txt></Row>
      <Txt variant="label">{t('میں ہوں…', 'I am…')}</Txt>
      <Segmented options={[{ key: 'worker', label: t('کارکن', 'A worker') }, { key: 'customer', label: t('گاہک', 'A customer') }]}
        value={role} onChange={(k) => setRole(k as 'worker' | 'customer')} />
      <VoiceHint />
      <Field label={t('پورا نام', 'Full name')} value={name} onChangeText={setName} />
      {phone ? (
        <Card>
          <Row gap={10}>
            <Icon name="check" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Txt variant="label">{t('موبائل نمبر', 'Mobile number')}</Txt>
              <Txt variant="num" size={16}>{formatPhone(phone)}</Txt>
              <Txt variant="small">{t('واٹس ایپ پن سے تصدیق شدہ', 'Verified with your WhatsApp PIN')}</Txt>
            </View>
          </Row>
        </Card>
      ) : null}
      <Field label={t('شہر', 'City')} value={city} onChangeText={setCity} />
      {role === 'worker' ? (
        <>
          <Txt variant="label">{t('آپ کے ہنر', 'Your skills')}</Txt>
          <Chips multi options={CATEGORIES.map((c) => ({ key: c, label: t(...CATEGORY_LABELS[c]) }))} value={skills} onChange={setSkills} />
          <Field label={t('شناختی کارڈ نمبر', 'CNIC number')} ltr noVoice keyboardType="number-pad" maxLength={15} placeholder="35202-1234567-1"
            autoComplete="off" value={cnic} onChangeText={(v) => setCnic(formatCnic(v))} />
          <Txt variant="small">{t('آپ کا شناختی کارڈ نمبر خفیہ (encrypted) رکھا جاتا ہے۔ گاہک صرف آپ کا نام دیکھتے ہیں؛ پورا نمبر صرف تصدیق کرنے والی ٹیم دیکھ سکتی ہے۔', 'Your CNIC is stored encrypted. Customers see only your name; only the verification team can see the full number.')}</Txt>
          <Txt variant="muted">{t('پائلٹ: ادائیگیاں ابھی فرضی ہیں۔ بعد میں رقم آپ کے شناختی کارڈ پر ایجنٹ سے ملے گی، بینک اکاؤنٹ کے بغیر۔', 'Pilot: payments are simulated for now. Later, pay will be collected with your own CNIC at an agent, with no bank account.')}</Txt>
        </>
      ) : (
        <>
          <Segmented options={[{ key: 'home', label: t('گھر کے لیے', 'For my home') }, { key: 'biz', label: t('کاروبار کے لیے', 'For a business') }]}
            value={business ? 'biz' : 'home'} onChange={(k) => setBusiness(k === 'biz')} />
          {business ? <Field label={t('کاروبار کا نام', 'Business name')} value={bizName} onChangeText={setBizName} /> : null}
        </>
      )}
      {phone ? (
        <Row gap={12} style={{ marginTop: 4 }}>
          <View style={{ direction: 'ltr' }}>
            <Switch value={wa} onValueChange={setWa} trackColor={{ true: colors.primary }} accessibilityLabel={t('واٹس ایپ پیغامات', 'WhatsApp updates')} />
          </View>
          <Txt style={{ flex: 1 }}>{t('واٹس ایپ پر کام کی اطلاعات بھیجیں (بند ہے، چاہیں تو چالو کریں)', 'Send me job updates on WhatsApp (off unless you turn it on)')}</Txt>
        </Row>
      ) : null}
      <ErrorText msg={err} />
      <Button title={t('محفوظ کریں', 'Save')} onPress={save} busy={busy} />
      <Button title={t('باہر نکلیں', 'Sign out')} variant="quiet" onPress={signOut} />
    </PhoneShell>
  );
}
