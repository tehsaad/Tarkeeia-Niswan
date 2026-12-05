import { useState } from 'react';
import { View } from 'react-native';
import { useLang } from '../i18n';
import { CITIES, areasFor, isCoarseArea } from '../lib/areas';
import { colors } from '../theme';
import { Chips, Field, Txt } from './ui';

export type Place = { city: string; area: string };

/**
 * Pick a city and a neighbourhood by hand. No GPS: only a coarse area is
 * ever used for matching, and it is never shown to others as an address.
 */
export function PlacePicker({ value, onChange }: { value: Place; onChange: (p: Place) => void }) {
  const { t } = useLang();
  const known = areasFor(value.city);
  const [typing, setTyping] = useState(!!value.area && !known.includes(value.area));
  const bad = !isCoarseArea(value.area);
  return (
    <View style={{ gap: 8 }}>
      <Txt variant="label">{t('شہر', 'City')}</Txt>
      <Chips options={CITIES.map((c) => ({ key: c, label: c }))} value={value.city ? [value.city] : []}
        onChange={(v) => { onChange({ city: v[0] ?? '', area: '' }); setTyping(false); }} />
      <Txt variant="label">{t('علاقہ (اختیاری)', 'Area (optional)')}</Txt>
      {known.length ? (
        <Chips options={[{ key: '', label: t('پورا شہر', 'Whole city') }, ...known.map((a) => ({ key: a, label: a })), { key: '__other', label: t('دوسرا', 'Other') }]}
          value={[typing ? '__other' : value.area]}
          onChange={(v) => { if (v[0] === '__other') { setTyping(true); onChange({ ...value, area: '' }); } else { setTyping(false); onChange({ ...value, area: v[0] ?? '' }); } }} />
      ) : null}
      {typing || !known.length ? (
        <Field label={t('علاقے کا نام (گلی یا مکان نمبر نہیں)', 'Area name (not a street or house number)')}
          value={value.area} onChangeText={(a) => onChange({ ...value, area: a })} maxLength={40} />
      ) : null}
      {bad ? <Txt color={colors.dangerInk} size={15}>{t('صرف محلے کا نام لکھیں، نمبر نہیں۔', 'Write only the neighbourhood name, no numbers.')}</Txt> : null}
    </View>
  );
}
