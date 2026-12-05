import { useState } from 'react';
import { Switch, View } from 'react-native';
import { HijabMark, Icon } from '../components/icons';
import { MyCnic } from '../components/CnicField';
import { Button, Card, ErrorText, LangPicker, Row, Txt } from '../components/ui';
import { useLang } from '../i18n';
import * as api from '../lib/api';
import type { Profile } from '../lib/types';
import { colors } from '../theme';

export default function ProfileTab({ profile, onAbout }: { profile: Profile; onAbout: () => void }) {
  const { t, lang } = useLang();
  const [wa, setWa] = useState(profile.whatsapp_opt_in);
  const [err, setErr] = useState<string | null>(null);
  const roleLabel = profile.role === 'worker' ? t('کارکن', 'Worker') : profile.role === 'admin' ? t('ایڈمن', 'Admin')
    : profile.account_type === 'business' ? t('کاروبار', 'Business') : t('گاہک', 'Customer');

  return (
    <>
      <Row gap={14}>
        <HijabMark size={64} />
        <Txt variant="title" style={{ flex: 1 }}>{profile.business_name ?? profile.full_name}</Txt>
      </Row>
      <Card>
        <Txt variant="muted">{roleLabel} · {profile.city}</Txt>
        {profile.phone ? (
          <Txt variant="num" size={16}>{api.formatPhone(profile.phone)}{profile.phone_verified ? '' : t(' (تصدیق باقی)', ' (not verified)')}</Txt>
        ) : null}
        {profile.role === 'worker' ? (
          <>
            <Txt variant="muted">{profile.verified ? t('تصدیق شدہ کارکن', 'Verified worker') : t('تصدیق باقی ہے', 'Verification pending')}</Txt>
            <MyCnic t={t} />
          </>
        ) : null}
      </Card>
      {profile.phone_verified ? <Card>
        <Row gap={12}>
          <View style={{ direction: 'ltr' }}>
            <Switch value={wa} trackColor={{ true: colors.primary }} accessibilityLabel={t('واٹس ایپ پیغامات', 'WhatsApp updates')}
              onValueChange={async (on) => {
                setWa(on); setErr(null);
                try { await api.setWhatsAppOptIn(profile.id, on); } catch (e) { setWa(!on); setErr((e as Error).message); }
              }} />
          </View>
          <Txt style={{ flex: 1 }}>{t('واٹس ایپ پر کام کی اطلاعات', 'Job updates on WhatsApp')}</Txt>
        </Row>
      </Card> : (
        <Txt variant="small">{t('واٹس ایپ اطلاعات کے لیے موبائل نمبر اور واٹس ایپ پن سے داخل ہوں۔', 'To get WhatsApp updates, sign in with your mobile number and a WhatsApp PIN.')}</Txt>
      )}
      <Card>
        <Row gap={6}><Icon name="globe" size={18} color={colors.muted} /><Txt variant="label">{t('زبان', 'Language')}</Txt></Row>
        <LangPicker />
        <SaveLang profile={profile} lang={lang} />
      </Card>
      <ErrorText msg={err} />
      <Button variant="outline" title={t('ہمارے بارے میں', 'About us')} icon={<Icon name="info" color={colors.primary} size={20} />} onPress={onAbout} />
      <Txt variant="small">{t('کسی اور کا فون استعمال کر رہی ہیں؟ کام ختم ہونے پر باہر ضرور نکلیں۔', 'Using someone else\'s phone? Always sign out when you are done.')}</Txt>
      <Button variant="danger" title={t('باہر نکلیں', 'Sign out')} icon={<Icon name="logout" color={colors.dangerInk} size={20} />} onPress={() => api.signOut()} />
    </>
  );
}

// Keep the profile's language in step with the switcher (used by WhatsApp later).
function SaveLang({ profile, lang }: { profile: Profile; lang: string }) {
  const [saved, setSaved] = useState(profile.language);
  if (saved !== lang) {
    setSaved(lang);
    api.setLanguage(profile.id, lang).catch(() => {});
  }
  return null;
}
