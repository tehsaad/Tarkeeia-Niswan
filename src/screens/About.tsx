import { ScrollView, useWindowDimensions, View } from 'react-native';
import { HijabMark } from '../components/icons';
import { BackHeader } from '../components/shell';
import { LangPicker, Txt } from '../components/ui';
import { useLang } from '../i18n';
import { colors } from '../theme';

export default function About({ onBack }: { onBack: () => void }) {
  const { t } = useLang();
  const wide = useWindowDimensions().width >= 900;
  const wrap = { width: '100%' as const, maxWidth: 1240, alignSelf: 'center' as const, paddingHorizontal: 24 };
  const promises = [
    [t('پوری اجرت', 'The full wage'), t('رقم منتقل کرنے کی فیس گاہک دیتا ہے۔ کارکن کو اتنی ہی رقم ملتی ہے جتنی طے ہوئی تھی۔', 'The customer pays the transfer fee, so the worker gets exactly the agreed wage.')],
    [t('رقم پہلے محفوظ', 'Money held first'), t('کام شروع ہونے سے پہلے گاہک کی رقم الگ رکھی جاتی ہے، اور گاہک کی تصدیق پر جاری ہوتی ہے۔ مسئلہ ہو تو ہماری ٹیم دونوں کی بات سن کر فیصلہ کرتی ہے۔', 'The money is set aside before work starts and released when the customer confirms. If there is a problem, our team hears both sides and decides.')],
    [t('رقم صرف اس کی', 'Only she can collect it'), t('نقد رقم صرف اسی کارکن کے شناختی کارڈ اور انگوٹھے پر ملتی ہے۔ ہم شناختی کارڈ کے صرف آخری چار ہندسے محفوظ کرتے ہیں۔', 'Cash is paid only against her own CNIC and thumbprint. We store only the last four digits of the CNIC.')],
  ];
  return (
    <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[wrap, { paddingTop: 16 }]}><BackHeader title="" onBack={onBack} /></View>
      <View style={[wrap, { flexDirection: wide ? 'row' : 'column', gap: 32, paddingVertical: 32, alignItems: wide ? 'flex-end' : 'flex-start' }]}>
        <View style={{ flex: wide ? 1 : undefined, gap: 14 }}>
          <Txt variant="display" size={wide ? 56 : 38}>{t('ہمارے بارے میں', 'About us')}</Txt>
          <Txt size={20} style={{ maxWidth: 720 }}>{t(
            'پاکستان میں لاکھوں خواتین گھروں میں صفائی، کھانا پکانے، سلائی اور دیکھ بھال کا کام کرتی ہیں۔ اکثر کو پوری اجرت نہیں ملتی، اور بہت سی خواتین کا اپنا بینک اکاؤنٹ نہیں ہوتا۔ ترقیِ نسواں یہ دونوں مسئلے حل کرنے کے لیے بنی ہے۔',
            'Millions of women in Pakistan clean, cook, sew and care for others in people\'s homes. Many are not paid their full wage, and many have no bank account of their own. Taraqqi-e-Niswan was built to fix both.')}</Txt>
        </View>
        <HijabMark size={220} fill={colors.tint} strokeWidth={2.5} folds />
      </View>
      <View style={{ backgroundColor: colors.card }}>
        <View style={[wrap, { paddingVertical: 40, flexDirection: wide ? 'row' : 'column', gap: 32 }]}>
          {promises.map(([h, b]) => (
            <View key={h} style={{ flex: 1, gap: 8 }}>
              <Txt variant="title">{h}</Txt>
              <Txt color={colors.soft}>{b}</Txt>
            </View>
          ))}
        </View>
      </View>
      <View style={[wrap, { paddingVertical: 40, gap: 14 }]}>
        <Txt variant="display" size={28}>{t('ہر زبان میں', 'In every language')}</Txt>
        <Txt color={colors.soft} style={{ maxWidth: 720 }}>{t(
          'ایپ اردو میں کھلتی ہے، اور آپ کسی بھی وقت زبان بدل سکتی ہیں۔ رقم وصولی کی ہدایات آواز میں بھی سنی جا سکتی ہیں۔',
          'The app opens in Urdu, and you can change the language at any time. Cash-collection instructions can also be heard aloud.')}</Txt>
        <LangPicker />
      </View>
    </ScrollView>
  );
}
