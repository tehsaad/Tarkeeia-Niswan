import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { useLang } from '../i18n';
import { listen, speechSupported, spokenToDigits, type SpeechError } from '../lib/speech';
import { colors } from '../theme';
import { Icon } from './icons';
import { useReducedMotion } from './motion';
import { Txt } from './ui';

export type MicStatus = { kind: 'listening' | 'heard' | 'error'; text: string } | null;

/**
 * The microphone button inside every text field. One tap: speak. The words
 * appear in the field as she speaks; she can check them, say them again, or type.
 */
export function MicButton({ value, onChange, digits, append, onStatus }: {
  value: string; onChange: (v: string) => void; digits?: boolean; append?: boolean; onStatus: (s: MicStatus) => void;
}) {
  const { lang, t } = useLang();
  const [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const base = useRef('');
  const pulse = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!on || reduced) { pulse.stopAnimation(); pulse.setValue(0); return; }
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [on, reduced, pulse]);
  useEffect(() => () => stop.current?.(), []);

  if (!speechSupported()) return null;

  const msg = (e: SpeechError) => ({
    denied: t('مائیک کی اجازت دیں، پھر دوبارہ دبائیں۔ یا لکھ دیں۔', 'Allow the microphone, then tap again. Or type it.'),
    'no-speech': t('آواز نہیں آئی۔ مائیک دبا کر دوبارہ بولیں۔', 'We did not hear anything. Tap the mic and speak again.'),
    network: t('بول کر لکھنے کے لیے انٹرنیٹ چاہیے۔ آپ لکھ بھی سکتی ہیں۔', 'Speaking needs the internet. You can type instead.'),
    other: t('ابھی بول کر نہیں لکھا جا سکتا۔ آپ لکھ دیں۔', 'Speaking is not working right now. Please type.'),
  })[e];

  const start = () => {
    if (on) { stop.current?.(); return; }
    base.current = append && value.trim() ? value.trim() + ' ' : '';
    setOn(true);
    onStatus({ kind: 'listening', text: t('بولیے… ہم سن رہے ہیں', 'Speak now… we are listening') });
    let heard = false, failed = false;
    stop.current = listen(lang, {
      onText: (text, final) => {
        heard = true;
        onChange(digits ? spokenToDigits(text) : base.current + text);
        if (final) onStatus({ kind: 'heard', text: t('ٹھیک لکھا گیا؟ غلط ہو تو مائیک دبا کر دوبارہ بولیں، یا خود درست کریں۔', 'Is it right? If not, tap the mic and say it again, or fix it by typing.') });
      },
      onError: (e) => { failed = true; onStatus({ kind: 'error', text: msg(e) }); },
      onEnd: () => { setOn(false); stop.current = null; if (!heard && !failed) onStatus({ kind: 'error', text: msg('no-speech') }); },
    });
  };

  const ring = { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }], opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }) };
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }}
      accessibilityLabel={on ? t('سننا بند کریں', 'Stop listening') : t('بول کر لکھیں', 'Speak to type')}
      onPress={start} hitSlop={6}
      style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      {on ? <Animated.View style={[{ position: 'absolute', width: 40, height: 40, borderRadius: 20, backgroundColor: colors.bright }, ring]} /> : null}
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
        backgroundColor: on ? colors.primary : colors.tint }}>
        <Icon name="mic" size={22} color={on ? '#fff' : colors.primary} />
      </View>
    </Pressable>
  );
}

/** One line that tells her she can speak instead of writing (shown only where speech works). */
export function VoiceHint() {
  const { t } = useLang();
  if (!speechSupported()) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.moneyTint, borderRadius: 14, padding: 12 }}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tint }}>
        <Icon name="mic" size={20} color={colors.primary} />
      </View>
      <Txt style={{ flex: 1 }} size={15}>{t('لکھنا مشکل ہو تو کسی بھی خانے میں مائیک دبائیں اور بولیں۔', 'Hard to type? Tap the mic in any box and just speak.')}</Txt>
    </View>
  );
}
