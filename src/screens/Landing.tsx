import { ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { HijabMark } from '../components/icons';
import { Bunting } from '../components/bunting';
import { TryDemo } from '../components/Demo';
import { Enter } from '../components/motion';
import { Button, LangPicker, Row, Txt } from '../components/ui';
import { useLang } from '../i18n';
import { colors } from '../theme';

const HIJAB = 'M60 8C30 8 14 32 16 62c1 20 6 34-2 50C8 124 4 140 2 156h116c-2-16-6-32-12-44-8-16-3-30-2-50C106 32 90 8 60 8Z';
const FACE = 'M60 34c-14 0-22 12-22 28 0 18 10 32 22 32s22-14 22-32c0-16-8-28-22-28Z';

function HeroArt() {
  const { t } = useLang();
  return (
    <Svg width={338} height={390} viewBox="0 0 380 440" accessibilityLabel={t('حجاب میں تین خواتین کے خاکے، چہرے کے بغیر', 'Three women in hijab, drawn without faces')}>
      <Circle cx="200" cy="210" r="170" fill={colors.bright} />
      <Circle cx="200" cy="210" r="150" fill="none" stroke={colors.money} strokeWidth={6} strokeDasharray="2 14" strokeLinecap="round" />
      <G transform="translate(10 150) scale(1.1)"><Path d={HIJAB} fill={colors.bg} stroke={colors.line} strokeWidth={4} /><Path d={FACE} fill={colors.tint} stroke={colors.line} strokeWidth={4} /></G>
      <G transform="translate(222 150) scale(1.1)"><Path d={HIJAB} fill={colors.bg} stroke={colors.line} strokeWidth={4} /><Path d={FACE} fill={colors.tint} stroke={colors.line} strokeWidth={4} /></G>
      <G transform="translate(90 60) scale(1.5)">
        <Path d={HIJAB} fill="#fff" stroke={colors.primary} strokeWidth={3} />
        <Path d={FACE} fill={colors.tint} stroke={colors.primary} strokeWidth={3} />
        <Path d="M38 96c10 10 34 10 44 0M24 122c14 8 26 10 36 10" stroke={colors.primary} strokeWidth={3} strokeLinecap="round" fill="none" />
      </G>
      <Rect x="250" y="60" width="96" height="44" rx="12" fill={colors.money} />
      <SvgText x="298" y="89" textAnchor="middle" fontWeight="700" fontSize="18" fill={colors.ink}>Rs 2,000</SvgText>
    </Svg>
  );
}

/** Public home page (web), shown before sign-in. */
export default function Landing({ onSignIn, onAbout }: { onSignIn: () => void; onAbout: () => void }) {
  const { t } = useLang();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const steps = [
    [t('گاہک کام پوسٹ کرتا ہے', 'The customer posts a job'), t('کام، جگہ، دن اور اجرت لکھیں۔ قریبی کارکنوں کو اطلاع جاتی ہے۔', 'Work, place, day and wage. Nearby workers are told.')],
    [t('کارکن قبول کرتی ہے', 'A worker accepts'), t('ایپ یا واٹس ایپ پر ایک پیغام سے کام لے لیں۔', 'One tap in the app, or one WhatsApp message.')],
    [t('رقم محفوظ کی جاتی ہے', 'The money is held'), t('گاہک پوری اجرت اور فیس جمع کراتا ہے۔ اس کے بعد کام شروع ہوتا ہے۔', 'The customer pays the full wage and fee. Then work starts.')],
    [t('شناختی کارڈ پر نقد', 'Cash against her CNIC'), t('کام کی تصدیق پر کارکن کو حوالہ نمبر ملتا ہے۔ قریبی ایجنٹ سے نقد لیں۔', 'Once confirmed, she gets a reference number and collects cash at an agent.')],
  ];
  const wrap = { width: '100%' as const, maxWidth: 1240, alignSelf: 'center' as const, paddingHorizontal: 24 };

  return (
    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ flex: 1, backgroundColor: colors.bg }}>
      <Row wrap style={[wrap, { paddingVertical: 14, justifyContent: 'space-between' }]} gap={12}>
        <Row gap={10}><HijabMark size={40} /><Txt variant="display" size={20}>{t('ترقیِ نسواں', 'Tarkeeia Niswan')}</Txt></Row>
        <Row gap={10} wrap>
          <Button small variant="quiet" title={t('ہمارے بارے میں', 'About')} onPress={onAbout} />
          <Button small variant="dark" title={t('داخل ہوں', 'Sign in')} onPress={onSignIn} />
        </Row>
      </Row>
      <Bunting />
      <View style={[wrap, { paddingVertical: 8 }]}><LangPicker /></View>

      <View style={[wrap, { flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: 32, paddingVertical: 32 }]}>
        <Enter style={{ flex: wide ? 1 : undefined, gap: 18, width: wide ? undefined : '100%' }}>
          <Txt variant="display" size={wide ? 64 : 40}>{t('ہنر آپ کا، عزت آپ کی، اجرت پوری۔', 'Your skill, your dignity, your full wage.')}</Txt>
          <Txt size={19} color={colors.soft} style={{ maxWidth: 620 }}>
            {t('گھروں اور کاروباروں کو قابلِ اعتماد خواتین کارکن ملتی ہیں۔ کارکن کو اس کی پوری اجرت ملتی ہے، اپنے شناختی کارڈ پر نقد، بینک اکاؤنٹ کے بغیر۔',
              'Homes and businesses find trusted women workers. Each worker gets her full wage, in cash against her own CNIC, with no bank account needed.')}
          </Txt>
          <TryDemo />
          <Row wrap gap={12}>
            <Button variant="outline" title={t('اپنا اکاؤنٹ بنائیں یا داخل ہوں', 'Sign up or sign in')} onPress={onSignIn} />
          </Row>
        </Enter>
        <Enter delay={180} distance={24}><HeroArt /></Enter>
      </View>

      <View style={{ backgroundColor: colors.card }}>
        <View style={[wrap, { paddingVertical: 48, gap: 24 }]}>
          <Txt variant="display" size={32}>{t('کام کیسے ہوتا ہے', 'How it works')}</Txt>
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 24 }}>
            {steps.map(([title, body], i) => (
              <View key={i} style={{ flex: 1, gap: 8, paddingTop: 14, borderTopWidth: 3, borderTopColor: i === 3 ? colors.money : colors.primary }}>
                <Txt variant="num" bold color={colors.primary}>{String(i + 1)}</Txt>
                <Txt bold size={18}>{title}</Txt>
                <Txt color={colors.soft}>{body}</Txt>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={[wrap, { paddingVertical: 48, flexDirection: wide ? 'row' : 'column', gap: 20 }]}>
        <View style={{ flex: 1, backgroundColor: colors.primary, borderRadius: 24, padding: 28, gap: 10 }}>
          <Txt variant="display" size={26} color="#fff">{t('کارکن خواتین کے لیے', 'For women workers')}</Txt>
          {[t('اپنے شہر اور ہنر کے مطابق کام', 'Work that matches your city and skills'), t('کام شروع کرنے سے پہلے رقم محفوظ', 'Money held before you start'), t('شناختی کارڈ پر نقد وصولی، بینک اکاؤنٹ ضروری نہیں', 'Cash against your CNIC, no bank account needed'), t('واٹس ایپ پر بھی کام قبول کریں', 'Accept jobs on WhatsApp too')].map((s) => <Txt key={s} color="#fff">• {s}</Txt>)}
          <Button variant="money" title={t('مفت اکاؤنٹ بنائیں', 'Create a free account')} onPress={onSignIn} style={{ alignSelf: 'flex-start' }} />
        </View>
        <View style={{ flex: 1, backgroundColor: colors.card, borderRadius: 24, padding: 28, gap: 10, borderWidth: 1.5, borderColor: colors.hair }}>
          <Txt variant="display" size={26}>{t('گھروں اور کاروباروں کے لیے', 'For homes and businesses')}</Txt>
          {[t('تصدیق شدہ کارکن، آپ کے علاقے میں', 'Verified workers near you'), t('رقم تب جاری ہو جب آپ مطمئن ہوں', 'Pay is released when you are satisfied'), t('کئی کارکنوں کی ایک ساتھ بکنگ اور ماہانہ رسید', 'Book several workers at once, with monthly bills'), t('مسئلہ ہو تو ہماری ٹیم فیصلہ کرتی ہے', 'If there is a problem, our team decides')].map((s) => <Txt key={s}>• {s}</Txt>)}
          <Button variant="dark" title={t('کاروباری اکاؤنٹ کھولیں', 'Open a business account')} onPress={onSignIn} style={{ alignSelf: 'flex-start' }} />
        </View>
      </View>

      <Bunting />
      <View style={{ backgroundColor: colors.ink }}>
        <Row wrap gap={20} style={[wrap, { paddingVertical: 28 }]}>
          <Txt variant="display" size={18} color="#fff">{t('ترقیِ نسواں', 'Tarkeeia Niswan')}</Txt>
          <Txt color={colors.onDark}>اردو · English · پنجابی · سنڌي · پښتو · بلوچی</Txt>
          <Button small variant="quiet" title={t('ہمارے بارے میں', 'About')} onPress={onAbout} />
        </Row>
      </View>
    </ScrollView>
  );
}
