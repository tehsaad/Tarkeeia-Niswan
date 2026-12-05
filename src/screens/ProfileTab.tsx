import { useState } from 'react';
import { Switch, View } from 'react-native';
import { HijabMark, Icon } from '../components/icons';
import { MyCnic } from '../components/CnicField';
import { Place, PlacePicker } from '../components/PlacePicker';
import { Button, Card, ErrorText, LangPicker, Live, Row, Segmented, Txt } from '../components/ui';
import { METHOD_LABELS, useLang } from '../i18n';
import { isCoarseArea } from '../lib/areas';
import * as api from '../lib/api';
import type { PayoutMethod, Profile } from '../lib/types';
import { colors } from '../theme';

export default function ProfileTab({ profile, onAbout }: { profile: Profile; onAbout: () => void }) {
  const { t, lang } = useLang();
  const [wa, setWa] = useState(profile.whatsapp_opt_in);
  const [err, setErr] = useState<string | null>(null);
  const [place, setPlace] = useState<Place>({ city: profile.city ?? '', area: profile.area ?? '' });
  const [savedPlace, setSavedPlace] = useState<Place>(place);
  const [found, setFound] = useState(profile.discoverable !== false);
  const [method, setMethod] = useState<PayoutMethod>(profile.payout_method ?? 'cnic_cash');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const changed = place.city !== savedPlace.city || place.area !== savedPlace.area;
  const savePlace = async () => {
    setErr(null); setOk(null);
    if (!place.city || !isCoarseArea(place.area)) return setErr(t('شہر چنیں اور علاقے میں صرف محلے کا نام لکھیں', 'Choose a city; the area must be a neighbourhood name only'));
    setBusy(true);
    try { await api.updateMyPlace(profile.id, { city: place.city, area: place.area.trim() || null }); setSavedPlace(place); setOk(t('جگہ محفوظ ہو گئی۔', 'Place saved.')); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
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
      <Card>
        <Txt variant="title">{t('میری جگہ', 'My place')}</Txt>
        <PlacePicker value={place} onChange={setPlace} />
        <Txt variant="small" color={colors.muted}>{profile.role === 'worker'
          ? t('قریبی کام دکھانے کے لیے صرف شہر اور محلہ رکھا جاتا ہے، جب تک آپ اسے بدلیں یا اکاؤنٹ ختم کریں۔ گھر کا پتہ یا GPS کبھی نہیں۔', 'Only your city and neighbourhood are kept, to show nearby work, until you change them or close the account. Never a home address or GPS.')
          : t('صرف شہر اور محلہ رکھا جاتا ہے۔ گھر کا پتہ کبھی نہیں۔', 'Only the city and neighbourhood are kept. Never a home address.')}</Txt>
        {changed ? <Row><Button small title={t('جگہ محفوظ کریں', 'Save place')} busy={busy} onPress={savePlace} /></Row> : null}
        {ok ? <Live tone="ok">{ok}</Live> : null}
      </Card>
      {profile.role === 'worker' ? <Card>
        <Row gap={12}>
          <View style={{ direction: 'ltr' }}>
            <Switch value={found} trackColor={{ true: colors.primary }} accessibilityLabel={t('گاہک مجھے تلاش کر سکیں', 'Let customers find me')}
              onValueChange={async (on) => {
                setFound(on); setErr(null);
                try { await api.updateMyPlace(profile.id, { discoverable: on }); } catch (e) { setFound(!on); setErr((e as Error).message); }
              }} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt>{t('گاہک مجھے تلاش کر سکیں', 'Let customers find me')}</Txt>
            <Txt variant="small" color={colors.muted}>{t('انہیں صرف آپ کا پہلا نام، ہنر اور محلہ نظر آتا ہے۔ فون نمبر نہیں۔', 'They see only your first name, skills and neighbourhood. Never your phone number.')}</Txt>
          </View>
        </Row>
      </Card> : null}
      {profile.role === 'worker' ? <Card>
        <Txt variant="title">{t('رقم کیسے لیں؟', 'How do you want to be paid?')}</Txt>
        <Segmented options={(['cnic_cash', 'mobile_wallet'] as PayoutMethod[]).map((m) => ({ key: m, label: t(...METHOD_LABELS[m]) }))}
          value={method} onChange={async (k) => {
            const m = k as PayoutMethod; const prev = method; setMethod(m); setErr(null);
            try { await api.setPayoutMethod(m); } catch (e) { setMethod(prev); setErr((e as Error).message); }
          }} />
        <Txt variant="small" color={colors.muted}>{t('والٹ کے لیے تصدیق شدہ موبائل نمبر چاہیے۔ ہر کام کی ادائیگی بھیجے جانے سے پہلے آپ اسے بدل سکتی ہیں۔', 'A wallet needs a verified mobile number. You can change this for each job until its payment is sent.')}</Txt>
      </Card> : null}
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
      <Txt variant="small" color={colors.muted}>{t('باہر نکلنے پر اس فون پر محفوظ معلومات اور مسودے مٹ جاتے ہیں۔', 'Signing out clears saved information and drafts from this phone.')}</Txt>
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
