import { useState } from 'react';
import { Switch, View } from 'react-native';
import { HijabMark } from '../components/icons';
import { VoiceHint } from '../components/Mic';
import { VoiceFormFill, type Values } from '../components/VoiceForm';
import { PROFILE_SCHEMA } from '../lib/voiceSchemas';
import { PhoneShell } from '../components/shell';
import { Button, Chips, ErrorText, Field, Row, Segmented, Txt } from '../components/ui';
import { CATEGORY_LABELS, useLang } from '../i18n';
import { createProfile, signOut } from '../lib/api';
import { CATEGORIES } from '../lib/types';
import { colors } from '../theme';

export default function ProfileSetup({ onDone }: { onDone: () => void }) {
  const { t, lang } = useLang();
  const [role, setRole] = useState<'worker' | 'customer'>('worker');
  const [business, setBusiness] = useState(false);
  const [bizName, setBizName] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [cnic4, setCnic4] = useState('');
  const [wa, setWa] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const current: Values = {
    role, full_name: name, phone, city, skills, cnic_last4: cnic4,
    account_type: role === 'customer' && business ? 'business' : 'individual', business_name: bizName,
  };

  // Shared by the typed form and by "Yes, save" after speaking.
  const saveValues = async (v: Values) => {
    const r = v.role === 'customer' ? 'customer' : 'worker';
    const isBiz = r === 'customer' && v.account_type === 'business';
    const nm = String(v.full_name ?? '').trim(), ct = String(v.city ?? '').trim();
    const ph = String(v.phone ?? '').replace(/\D/g, '').replace(/^92/, '0');
    const c4 = String(v.cnic_last4 ?? '').replace(/\D/g, '').slice(-4);
    const biz = String(v.business_name ?? '').trim();
    if (!nm || !ct || !ph) throw new Error(t('نام، موبائل نمبر اور شہر ضروری ہیں', 'Name, phone and city are required'));
    if (r === 'worker' && !/^\d{4}$/.test(c4)) throw new Error(t('شناختی کارڈ کے آخری 4 ہندسے لکھیں', 'Enter the last 4 digits of your CNIC'));
    if (isBiz && !biz) throw new Error(t('کاروبار کا نام لکھیں', 'Enter the business name'));
    const sk = Array.isArray(v.skills) ? (v.skills as string[]).filter((x) => CATEGORIES.includes(x)) : [];
    await createProfile({
      role: r, full_name: nm, phone: ph, city: ct, skills: r === 'worker' ? sk : [],
      cnic_last4: r === 'worker' ? c4 : null, whatsapp_opt_in: wa, language: lang,
      account_type: isBiz ? 'business' : 'individual', business_name: isBiz ? biz : null,
    });
    onDone();
  };
  const save = async () => {
    setErr(null); setBusy(true);
    try { await saveValues(current); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const fill = (v: Values) => {
    if (v.role === 'worker' || v.role === 'customer') setRole(v.role);
    if (v.full_name) setName(String(v.full_name));
    if (v.phone) setPhone(String(v.phone));
    if (v.city) setCity(String(v.city));
    if (Array.isArray(v.skills)) setSkills((v.skills as string[]).filter((x) => CATEGORIES.includes(x)));
    if (v.cnic_last4) setCnic4(String(v.cnic_last4).replace(/\D/g, '').slice(-4));
    if (v.account_type) setBusiness(v.account_type === 'business');
    if (v.business_name) setBizName(String(v.business_name));
  };
  const isWorker = (v: Values) => v.role !== 'customer';

  return (
    <PhoneShell>
      <Row gap={12}><HijabMark size={52} /><Txt variant="display" size={26}>{t('اپنا پروفائل بنائیں', 'Set up your profile')}</Txt></Row>
      <Txt variant="label">{t('میں ہوں…', 'I am…')}</Txt>
      <Segmented options={[{ key: 'worker', label: t('کارکن', 'A worker') }, { key: 'customer', label: t('گاہک', 'A customer') }]}
        value={role} onChange={(k) => setRole(k as 'worker' | 'customer')} />
      <VoiceFormFill form="profile" schema={PROFILE_SCHEMA} current={current} onFill={fill} onSave={saveValues}
        example={t('میرا نام شازیہ بی بی ہے، لاہور سے ہوں، سلائی اور کڑھائی کرتی ہوں، نمبر صفر تین صفر صفر…', 'My name is Shazia Bibi, I live in Lahore, I do stitching and embroidery, my number is 0300…')}
        fields={[
          { key: 'role', label: t('میں ہوں', 'I am'), show: (v) => (v === 'customer' ? t('گاہک', 'A customer') : t('کارکن', 'A worker')) },
          { key: 'full_name', label: t('پورا نام', 'Full name'), required: () => true },
          { key: 'phone', label: t('موبائل نمبر', 'Mobile number'), required: () => true },
          { key: 'city', label: t('شہر', 'City'), required: () => true },
          { key: 'skills', label: t('ہنر', 'Skills'), show: (v) => (v as string[]).map((c) => t(...(CATEGORY_LABELS[c] ?? CATEGORY_LABELS.Other))).join('، ') },
          { key: 'cnic_last4', label: t('شناختی کارڈ (آخری 4)', 'CNIC (last 4)'), required: isWorker },
          { key: 'business_name', label: t('کاروبار کا نام', 'Business name'), required: (v) => v.role === 'customer' && v.account_type === 'business' },
        ]} fallback={<VoiceHint />} />
      <Field label={t('پورا نام', 'Full name')} value={name} onChangeText={setName} />
      <Field label={t('موبائل نمبر', 'Mobile number')} ltr keyboardType="phone-pad" placeholder="03XX XXXXXXX" value={phone} onChangeText={setPhone} />
      <Field label={t('شہر', 'City')} value={city} onChangeText={setCity} />
      {role === 'worker' ? (
        <>
          <Txt variant="label">{t('آپ کے ہنر', 'Your skills')}</Txt>
          <Chips multi options={CATEGORIES.map((c) => ({ key: c, label: t(...CATEGORY_LABELS[c]) }))} value={skills} onChange={setSkills} />
          <Field label={t('شناختی کارڈ کے آخری 4 ہندسے', 'Last 4 digits of your CNIC')} ltr keyboardType="number-pad" maxLength={4} value={cnic4} onChangeText={setCnic4} />
          <Txt variant="muted">{t('آپ اپنی رقم اپنے شناختی کارڈ اور انگوٹھے سے جاز کیش یا ایزی پیسہ ایجنٹ سے نقد لیں گی۔ بینک اکاؤنٹ ضروری نہیں۔', 'You collect your pay in cash at a JazzCash or Easypaisa agent with your own CNIC and thumbprint. No bank account needed.')}</Txt>
        </>
      ) : (
        <>
          <Segmented options={[{ key: 'home', label: t('گھر کے لیے', 'For my home') }, { key: 'biz', label: t('کاروبار کے لیے', 'For a business') }]}
            value={business ? 'biz' : 'home'} onChange={(k) => setBusiness(k === 'biz')} />
          {business ? <Field label={t('کاروبار کا نام', 'Business name')} value={bizName} onChangeText={setBizName} /> : null}
        </>
      )}
      <Row gap={12} style={{ marginTop: 4 }}>
        <View style={{ direction: 'ltr' }}>
          <Switch value={wa} onValueChange={setWa} trackColor={{ true: colors.primary }} accessibilityLabel={t('واٹس ایپ پیغامات', 'WhatsApp updates')} />
        </View>
        <Txt style={{ flex: 1 }}>{t('واٹس ایپ پر کام کی اطلاعات بھیجیں', 'Send me job updates on WhatsApp')}</Txt>
      </Row>
      <ErrorText msg={err} />
      <Button title={t('محفوظ کریں', 'Save')} onPress={save} busy={busy} />
      <Button title={t('باہر نکلیں', 'Sign out')} variant="quiet" onPress={signOut} />
    </PhoneShell>
  );
}
