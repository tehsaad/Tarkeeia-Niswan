import * as Speech from 'expo-speech';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { useLang } from '../i18n';
import {
  startRecording, understand, voiceFormConfigured, voiceFormSupported,
  type JsonSchema, type Recording, type VoiceForm as FormName,
} from '../lib/voiceForm';
import { colors } from '../theme';
import { Icon } from './icons';
import { useReducedMotion } from './motion';
import { Button, Card, Row, Txt } from './ui';

export type Values = Record<string, unknown>;
export type VoiceField = {
  key: string;
  label: string;
  /** How to show the value; default is the value itself. */
  show?: (v: unknown) => string;
  /** Must this field be filled before saving? */
  required?: (all: Values) => boolean;
};

const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

type State =
  | { s: 'idle' } | { s: 'recording' } | { s: 'thinking' }
  | { s: 'confirm'; values: Values; transcript: string; missing: VoiceField[] }
  | { s: 'error'; msg: string };

/**
 * One big microphone that fills the whole form. She says everything in one go
 * ("Stitch 10 kurtas in Lahore tomorrow for four thousand rupees"); the n8n
 * workflow turns it into the form's fields; she sees, or hears, what was
 * understood, and only "Yes, save" writes it to the database.
 */
export function VoiceFormFill({ form, schema, fields, current, context, example, onFill, onSave, fallback = null }: {
  fallback?: ReactNode; form: FormName; schema: JsonSchema; fields: VoiceField[]; current: Values; context?: { city?: string };
  example: string; onFill: (v: Values) => void; onSave: (v: Values) => Promise<void>;
}) {
  const { t, lang } = useLang();
  const [ready, setReady] = useState(false);
  const [st, setSt] = useState<State>({ s: 'idle' });
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [secs, setSecs] = useState(0);
  const rec = useRef<Recording | null>(null);
  const pulse = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => { if (voiceFormSupported()) voiceFormConfigured().then(setReady); }, []);
  useEffect(() => () => { rec.current?.cancel(); Speech.stop(); }, []);
  useEffect(() => {
    if (st.s !== 'recording') return;
    const id = setInterval(() => setSecs(Math.floor(rec.current?.seconds() ?? 0)), 500);
    if (reduced) return () => clearInterval(id);
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1200, easing: Easing.out(Easing.quad), useNativeDriver: false }));
    loop.start();
    return () => { clearInterval(id); loop.stop(); pulse.setValue(0); };
  }, [st.s, reduced, pulse]);

  if (!ready) return <>{fallback}</>;

  const errMsg = (code: string) => ({
    denied: t('مائیک کی اجازت دیں، پھر دوبارہ دبائیں۔', 'Allow the microphone, then tap again.'),
    no_mic: t('اس فون میں مائیک نہیں ملا۔ نیچے خانوں میں لکھ دیں۔', 'No microphone found. Please fill the boxes below.'),
    too_short: t('آواز بہت مختصر تھی۔ مائیک دبائیں، سب کچھ بولیں، پھر دوبارہ دبائیں۔', 'That was too short. Tap, say everything, then tap again.'),
    limit: t('ابھی بہت بار بولا گیا۔ تھوڑی دیر بعد کوشش کریں، یا لکھ دیں۔', 'Too many tries for now. Try later, or type below.'),
    network: t('انٹرنیٹ نہیں ملا۔ دوبارہ کوشش کریں، یا لکھ دیں۔', 'No internet. Try again, or type below.'),
    not_configured: t('یہ سہولت ابھی بند ہے۔ ہر خانے کا مائیک استعمال کریں۔', 'This is switched off for now. Use the mic in each box.'),
  } as Record<string, string>)[code] ?? t('سمجھ نہیں آیا۔ دوبارہ بولیں، یا نیچے لکھ دیں۔', 'We could not understand. Say it again, or type below.');

  const begin = async () => {
    Speech.stop(); setSaveErr(null); setSecs(0);
    try {
      rec.current = await startRecording(() => finish());
      setSt({ s: 'recording' });
    } catch (e) { setSt({ s: 'error', msg: errMsg((e as Error).message) }); }
  };

  const finish = async () => {
    const r = rec.current; rec.current = null;
    if (!r) return;
    setSt({ s: 'thinking' });
    try {
      const blob = await r.stop();
      const res = await understand(form, lang, schema, blob, context ?? {});
      const values: Values = { ...current };
      for (const [k, v] of Object.entries(res.data)) if (!empty(v)) values[k] = v;
      const heard = Object.keys(res.data).length;
      if (!heard) return setSt({ s: 'error', msg: errMsg('nothing') });
      setSt({ s: 'confirm', values, transcript: res.transcript, missing: fields.filter((f) => f.required?.(values) && empty(values[f.key])) });
    } catch (e) { setSt({ s: 'error', msg: errMsg((e as Error).message) }); }
  };

  const show = (f: VoiceField, v: unknown) => (f.show ? f.show(v) : Array.isArray(v) ? v.join('، ') : String(v));
  const readAloud = (values: Values) => {
    const lines = fields.filter((f) => !empty(values[f.key])).map((f) => `${f.label}: ${show(f, values[f.key])}`);
    Speech.stop();
    Speech.speak(`${t('ہم نے یہ سمجھا', 'This is what we understood')}. ${lines.join('. ')}. ${t('کیا یہ ٹھیک ہے؟', 'Is it right?')}`,
      { language: lang === 'en' ? 'en-US' : 'ur-PK', rate: 0.85 });
  };

  if (st.s === 'confirm') {
    const ok = st.missing.length === 0;
    return (
      <Card tone="tint" style={{ gap: 10, borderWidth: 2, borderColor: colors.primary }}>
        <View accessibilityLiveRegion="polite">
          <Txt variant="title">{t('کیا یہ ٹھیک ہے؟', 'Is this right?')}</Txt>
        </View>
        {st.transcript ? <Txt variant="small">{t('آپ نے کہا: ', 'You said: ')}“{st.transcript}”</Txt> : null}
        <View style={{ gap: 6 }}>
          {fields.map((f) => {
            const v = st.values[f.key];
            const miss = st.missing.includes(f);
            if (empty(v) && !miss) return null;
            return (
              <Row key={f.key} gap={10} style={{ alignItems: 'flex-start' }}>
                <Txt variant="label" style={{ width: 120 }}>{f.label}</Txt>
                <Txt bold={!miss} color={miss ? colors.primaryDark : colors.ink} style={{ flex: 1 }}>
                  {miss ? t('— بتانا رہ گیا', '— still needed') : show(f, v)}
                </Txt>
              </Row>
            );
          })}
        </View>
        <Button variant="money" small title={t('سن کر دیکھیں', 'Listen to it')} icon={<Icon name="speaker" color={colors.ink} />}
          onPress={() => readAloud(st.values)} style={{ alignSelf: 'flex-start', borderRadius: 999 }} />
        {!ok ? (
          <Txt color={colors.primaryDark}>{t('یہ بتانا رہ گیا: ', 'Still needed: ')}{st.missing.map((f) => f.label).join('، ')}{t('۔ دوبارہ بولیں یا فارم میں لکھ دیں۔', '. Say it again, or fill it in the form.')}</Txt>
        ) : null}
        {saveErr ? <Txt color={colors.primaryDark}>{saveErr}</Txt> : null}
        {ok ? (
          <Button title={t('ہاں، ٹھیک ہے۔ محفوظ کریں', 'Yes, it is right. Save')} busy={saving} onPress={async () => {
            setSaving(true); setSaveErr(null);
            try { await onSave(st.values); setSt({ s: 'idle' }); } catch (e) { setSaveErr((e as Error).message); } finally { setSaving(false); }
          }} />
        ) : null}
        <Button variant="outline" title={t('فارم میں ڈالیں، میں خود بدلوں گی', 'Put it in the form, I will change it')}
          onPress={() => { onFill(st.values); setSt({ s: 'idle' }); }} />
        <Button variant="quiet" title={t('دوبارہ بولیں', 'Say it again')} onPress={begin} />
      </Card>
    );
  }

  const recording = st.s === 'recording';
  const thinking = st.s === 'thinking';
  const ring = pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 14] });
  return (
    <Card tone="white" style={{ borderWidth: 2, borderColor: recording ? colors.primary : colors.line, borderStyle: recording ? 'solid' : 'dashed', gap: 10 }}>
      <Row gap={14} style={{ alignItems: 'center' }}>
        <Pressable accessibilityRole="button" disabled={thinking}
          accessibilityLabel={recording ? t('بولنا ختم، بھیجیں', 'Done speaking, send') : t('پورا فارم بول کر بھریں', 'Fill the whole form by speaking')}
          onPress={recording ? finish : begin} hitSlop={6}>
          <View style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center' }}>
            {recording ? <Animated.View style={{ position: 'absolute', width: 64, height: 64, borderRadius: 32, borderWidth: ring, borderColor: colors.tint }} /> : null}
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: recording ? colors.primaryDark : colors.primary, alignItems: 'center', justifyContent: 'center', opacity: thinking ? 0.5 : 1 }}>
              {recording ? <View style={{ width: 20, height: 20, borderRadius: 4, backgroundColor: colors.card }} /> : <Icon name="mic" size={32} color={colors.card} />}
            </View>
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }} accessibilityLiveRegion="polite">
          <Txt bold size={17}>
            {recording ? t(`سن رہے ہیں… ${secs} سیکنڈ`, `Listening… ${secs}s`)
              : thinking ? t('سمجھ رہے ہیں…', 'Understanding…')
                : t('پورا فارم بول کر بھریں', 'Fill the whole form by speaking')}
          </Txt>
          <Txt variant="small">
            {recording ? t('سب کچھ بولیں، پھر بٹن دوبارہ دبائیں۔', 'Say everything, then tap the button again.')
              : thinking ? t('چند سیکنڈ لگیں گے۔', 'This takes a few seconds.')
                : t('بٹن دبائیں اور ایک ہی بار میں سب کچھ بتائیں۔ محفوظ کرنے سے پہلے ہم آپ سے پوچھیں گے۔', 'Tap and say it all at once. We ask you before saving anything.')}
          </Txt>
        </View>
      </Row>
      {!recording && !thinking ? <Txt variant="muted">{t('مثال: ', 'For example: ')}“{example}”</Txt> : null}
      {st.s === 'error' ? <Txt color={colors.primaryDark}>{st.msg}</Txt> : null}
      {!recording && !thinking ? (
        <Row gap={8} style={{ borderTopWidth: 1, borderTopColor: colors.hair, paddingTop: 10 }}>
          <Icon name="mic" size={18} color={colors.primary} />
          <Txt variant="small" style={{ flex: 1 }}>{t('یا ہر خانے میں بنے مائیک کو دبا کر وہ خانہ بول کر بھریں۔', 'Or tap the mic inside any box to speak just that box.')}</Txt>
        </Row>
      ) : null}
    </Card>
  );
}
