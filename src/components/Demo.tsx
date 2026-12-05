import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLang } from '../i18n';
import { signOut, startDemo, switchDemoSide, type DemoSide } from '../lib/api';
import type { Profile } from '../lib/types';
import { colors } from '../theme';
import { Icon } from './icons';
import { Button, ErrorText, Row, Txt } from './ui';

/** "Try it now": two big buttons that open a private demo, no sign-up. */
export function TryDemo({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  const { t } = useLang();
  const [busy, setBusy] = useState<DemoSide | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const go = async (side: DemoSide) => {
    setErr(null); setBusy(side);
    try { await startDemo(side); }
    catch (e) {
      setErr((e as Error).message === 'DEMO_BUSY'
        ? t('ابھی بہت لوگ آزما رہے ہیں۔ کچھ دیر بعد کوشش کریں۔', 'A lot of people are trying it right now. Try again in a little while.')
        : t('نمونہ نہیں کھل سکا۔ انٹرنیٹ چیک کریں اور دوبارہ کوشش کریں۔', 'The demo could not open. Check your internet and try again.'));
      setBusy(null);
    }
  };
  return (
    <View style={{ gap: 10 }}>
      {compact ? null : (
        <Txt bold size={17} color={dark ? '#fff' : colors.ink}>{t('بغیر اکاؤنٹ کے آزمائیں', 'Try it now, no sign-up')}</Txt>
      )}
      <Row wrap gap={10}>
        <Button variant="money" busy={busy === 'worker'} disabled={busy !== null}
          icon={<Icon name="user" size={20} color={colors.ink} />}
          title={t('کارکن بن کر دیکھیں', 'Try as a worker')} onPress={() => go('worker')} />
        <Button variant={dark ? 'outline' : 'dark'} busy={busy === 'business'} disabled={busy !== null}
          icon={<Icon name="briefcase" size={20} color={dark ? colors.primary : '#fff'} />}
          title={t('کاروبار بن کر دیکھیں', 'Try as a business')} onPress={() => go('business')} />
      </Row>
      <Txt variant="small" color={dark ? colors.onDark : undefined}>
        {t('آپ کے لیے نیا نمونہ اکاؤنٹ بنتا ہے۔ کوئی پیغام کسی کو نہیں جاتا، اور رقم فرضی ہے۔',
          'You get your own sample accounts. No messages are sent to anyone, and the money is pretend.')}
      </Txt>
      <ErrorText msg={err} />
    </View>
  );
}

/** One "Try as …" button that shows it is working while the demo opens. */
export function DemoButton({ side, variant, title, style }: {
  side: DemoSide; variant: 'money' | 'dark'; title: string; style?: object;
}) {
  const [busy, setBusy] = useState(false);
  return <Button variant={variant} title={title} busy={busy} disabled={busy} style={style}
    onPress={async () => { setBusy(true); try { await startDemo(side); } catch { setBusy(false); } }} />;
}

/** Shown on top of every screen in a demo: who you are, and a switch to the other side. */
export function DemoBar({ profile }: { profile: Profile }) {
  const { t, lang, setLang } = useLang();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const worker = profile.role === 'worker';
  return (
    <View accessibilityRole="summary" style={{ backgroundColor: colors.money, paddingHorizontal: 16, paddingVertical: 8 }}>
      <Row wrap gap={10} style={{ width: '100%', maxWidth: 1240, alignSelf: 'center', justifyContent: 'space-between' }}>
        <Txt bold size={15} color={colors.ink} style={{ flexShrink: 1 }}>
          {worker
            ? t('نمونہ: آپ عائشہ ہیں، ایک کارکن', 'Demo: you are Ayesha, a worker')
            : t('نمونہ: آپ نور سویٹس ہیں، ایک کاروبار', 'Demo: you are Noor Sweets, a business')}
          {err ? t(' · بدل نہیں سکا، دوبارہ دبائیں', ' · could not switch, tap again') : ''}
        </Txt>
        <Row gap={8}>
          <Button small variant="dark" busy={busy}
            title={worker ? t('کاروبار والی طرف جائیں', 'Switch to the business') : t('کارکن والی طرف جائیں', 'Switch to the worker')}
            onPress={async () => {
              setBusy(true); setErr(false);
              try { await switchDemoSide(); } catch { setErr(true); } finally { setBusy(false); }
            }} />
          <Button small variant="outline" title={lang === 'en' ? 'اردو' : 'English'} onPress={() => setLang(lang === 'en' ? 'ur' : 'en')} />
          <Pressable accessibilityRole="button" onPress={() => {
            // Go to the home page, and do not open a new demo by itself.
            signOut();
          }} style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
            <Txt bold size={15} color={colors.ink} style={{ textDecorationLine: 'underline' }}>{t('ختم کریں', 'Exit demo')}</Txt>
          </Pressable>
        </Row>
      </Row>
    </View>
  );
}
