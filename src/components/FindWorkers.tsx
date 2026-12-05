import { useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../hooks/useLoad';
import { CATEGORY_LABELS, useLang } from '../i18n';
import * as api from '../lib/api';
import { CATEGORIES, WorkerMatch } from '../lib/types';
import { colors } from '../theme';
import { Icon } from './icons';
import { NetBanner } from './NetBanner';
import { Place, PlacePicker } from './PlacePicker';
import { Button, Card, Chips, ErrorText, Row, Txt } from './ui';

/**
 * Buyers look for workers by skill and neighbourhood. Results show a first
 * name, skills, area and finished jobs only: no phone number, CNIC or address.
 * Workers who turned off "Let customers find me" never appear.
 */
export default function FindWorkers({ city, area, onPost }: { city: string; area?: string; onPost: (skill: string, place: Place) => void }) {
  const { t } = useLang();
  const [place, setPlace] = useState<Place>({ city, area: area ?? '' });
  const [skill, setSkill] = useState<string>('');
  const { data, loading, err, reload, stale, updatedAt } = useLoad(
    () => api.findWorkers(place.city, place.area, skill), [] as WorkerMatch[], `find.${place.city}.${place.area}.${skill}`);
  return (
    <View style={{ gap: 14 }}>
      <Txt variant="display" size={26}>{t('کارکن تلاش کریں', 'Find workers')}</Txt>
      <NetBanner stale={stale} updatedAt={updatedAt} onRetry={reload} />
      <Card>
        <Txt variant="label">{t('ہنر', 'Skill')}</Txt>
        <Chips options={[{ key: '', label: t('سب', 'All') }, ...CATEGORIES.map((c) => ({ key: c, label: t(...CATEGORY_LABELS[c]) }))]}
          value={[skill]} onChange={(v) => setSkill(v[0] ?? '')} />
        <PlacePicker value={place} onChange={setPlace} />
      </Card>
      <ErrorText msg={err} />
      {data.map((w) => (
        <Card key={w.id}>
          <Row style={{ justifyContent: 'space-between' }} wrap>
            <Row gap={6} style={{ flex: 1 }}>
              <Txt bold>{w.first_name}</Txt>
              {w.verified ? <Row gap={4}><Icon name="check" size={18} color={colors.primary} /><Txt size={15}>{t('تصدیق شدہ', 'Verified')}</Txt></Row> : null}
            </Row>
            <Txt variant="muted">{t(`${w.jobs_done} کام مکمل`, `${w.jobs_done} jobs done`)}</Txt>
          </Row>
          <Txt size={15}>{w.skills.map((s) => t(...(CATEGORY_LABELS[s] ?? [s, s]))).join('، ')}</Txt>
          <Row gap={6}><Icon name="pin" size={18} /><Txt variant="muted">{w.area ? `${w.area}, ${w.city}` : w.city}{w.same_area ? t(' · آپ کے علاقے میں', ' · in your area') : ''}</Txt></Row>
        </Card>
      ))}
      {!loading && !data.length ? <Txt variant="muted">{t('یہاں ابھی کوئی کارکن نہیں ملی۔ کام پوسٹ کریں، قریب کی کارکنوں کو اطلاع ملے گی۔', 'No workers found here yet. Post a job and nearby workers will be told.')}</Txt> : null}
      <Txt variant="small" color={colors.muted}>{t('رابطے کی معلومات نہیں دکھائی جاتیں۔ کام پوسٹ کریں؛ کارکن خود قبول کرتی ہے۔', 'Contact details are never shown. Post a job; a worker accepts it herself.')}</Txt>
      <Button title={t('اس ہنر کا کام پوسٹ کریں', 'Post a job for this skill')} onPress={() => onPost(skill || CATEGORIES[0], place)} />
    </View>
  );
}
