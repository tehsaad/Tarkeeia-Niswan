import { View } from 'react-native';
import { useLang } from '../i18n';
import { useOnline } from '../lib/net';
import { colors } from '../theme';
import { Button, Row, Txt } from './ui';

/**
 * Says when the phone is offline, or when what is on screen is an older copy
 * (and from what time), with a button to try again. Announced to screen readers.
 */
export function NetBanner({ stale, updatedAt, onRetry }: { stale?: boolean; updatedAt?: number | null; onRetry?: () => void }) {
  const { t } = useLang();
  const online = useOnline();
  if (online && !stale) return null;
  const when = updatedAt ? new Date(updatedAt).toLocaleTimeString(t('ur-PK', 'en-GB'), { hour: '2-digit', minute: '2-digit' }) : null;
  const msg = !online
    ? t('انٹرنیٹ نہیں ہے۔ آپ پرانی معلومات دیکھ رہی ہیں', 'No internet. You are seeing saved information')
    : t('تازہ معلومات نہیں مل سکیں۔ یہ پرانی معلومات ہیں', 'Could not refresh. This is older information');
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite"
      style={{ backgroundColor: colors.moneyTint, borderColor: colors.money, borderWidth: 2, borderRadius: 14, padding: 12, gap: 6 }}>
      <Txt bold>{msg}{when ? t(` (${when} تک کی)`, ` (from ${when})`) : ''}۔</Txt>
      <Txt size={15}>{t('رقم یا کام کی حالت بدل چکی ہو سکتی ہے۔ ضروری قدم سے پہلے دوبارہ دیکھیں۔', 'Money or job status may have changed. Check again before an important step.')}</Txt>
      {onRetry ? <Row><Button small variant="outline" title={t('دوبارہ کوشش کریں', 'Try again')} onPress={onRetry} /></Row> : null}
    </View>
  );
}
