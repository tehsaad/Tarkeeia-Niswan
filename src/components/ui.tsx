import { ReactNode, useState } from 'react';
import {
  ActivityIndicator, Animated, Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import { LANGS, STATUS_LABELS, useLang } from '../i18n';
import { MicButton, type MicStatus } from './Mic';
import { usePressScale } from './motion';
import { colors, fonts, statusTone } from '../theme';

type TxtVariant = 'body' | 'muted' | 'small' | 'label' | 'title' | 'display' | 'num';

/** Text in the right font and direction for the current language. */
export function Txt({ children, variant = 'body', bold, center, color, size, style, numberOfLines }: {
  children: ReactNode; variant?: TxtVariant; bold?: boolean; center?: boolean; color?: string; size?: number;
  style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  const { rtl } = useLang();
  const base: TextStyle = { color: colors.ink, fontSize: 16, lineHeight: 26 };
  let family = rtl ? (bold ? fonts.naskhBold : fonts.naskh) : (bold ? fonts.latinBold : fonts.latin);
  if (variant === 'muted') Object.assign(base, { color: colors.muted, fontSize: 15, lineHeight: 25 });
  if (variant === 'small') Object.assign(base, { color: colors.muted, fontSize: 13, lineHeight: 21 });
  if (variant === 'label') Object.assign(base, { color: colors.muted, fontSize: 15, lineHeight: 24 });
  if (variant === 'title') { family = rtl ? fonts.naskhBold : fonts.latinBold; Object.assign(base, { fontSize: 20, lineHeight: 32 }); }
  if (variant === 'display') {
    family = rtl ? fonts.nastaliq : fonts.latinBold;
    const fs = size ?? 30;
    Object.assign(base, { fontSize: fs, lineHeight: Math.round(fs * (rtl ? 2 : 1.25)) });
  }
  if (variant === 'num') { family = bold ? fonts.latinBold : fonts.latinSemi; Object.assign(base, { lineHeight: undefined }); }
  if (size && variant !== 'display') Object.assign(base, { fontSize: size, lineHeight: variant === 'num' ? undefined : Math.round(size * 1.6) });
  return (
    <Text
      numberOfLines={numberOfLines}
      style={[base, {
        fontFamily: family,
        textAlign: center ? 'center' : rtl ? 'right' : 'left',
        writingDirection: variant === 'num' ? 'ltr' : rtl ? 'rtl' : 'ltr',
      }, color ? { color } : null, style]}
    >{children}</Text>
  );
}

export function Row({ children, gap = 8, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: wrap ? 'wrap' : 'nowrap' }, style]}>{children}</View>;
}

type BtnVariant = 'primary' | 'outline' | 'money' | 'dark' | 'danger' | 'quiet';
const BTN: Record<BtnVariant, { bg: string; fg: string; border?: string }> = {
  primary: { bg: colors.primary, fg: '#fff' },
  outline: { bg: colors.card, fg: colors.primary, border: colors.primary },
  money: { bg: colors.money, fg: colors.ink },
  dark: { bg: colors.ink, fg: '#fff' },
  danger: { bg: colors.card, fg: colors.dangerInk, border: colors.line },
  quiet: { bg: 'transparent', fg: colors.primary },
};

export function Button({ title, onPress, variant = 'primary', busy, disabled, small, icon, style }: {
  title: string; onPress: () => void; variant?: BtnVariant; busy?: boolean; disabled?: boolean; small?: boolean;
  icon?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const v = BTN[variant];
  const press = usePressScale();
  const flat = StyleSheet.flatten(style);
  return (
    <Animated.View style={[press.style, flat?.alignSelf ? { alignSelf: flat.alignSelf } : null, flat?.flex ? { flex: flat.flex } : null]}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      disabled={busy || disabled}
      style={({ pressed }) => [{
        minHeight: small ? 44 : 52, paddingHorizontal: small ? 16 : 22, borderRadius: small ? 12 : 14,
        backgroundColor: v.bg, borderWidth: v.border ? 1.5 : 0, borderColor: v.border,
        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
        opacity: pressed ? 0.88 : disabled ? 0.5 : 1,
      }, style, { alignSelf: undefined, flex: undefined }]}
    >
      {busy ? <ActivityIndicator color={v.fg} /> : <>{icon}<Txt bold color={v.fg} size={small ? 15 : 17} center>{title}</Txt></>}
    </Pressable>
    </Animated.View>
  );
}

export function Field({ label, ltr, noVoice, ...props }: TextInputProps & { label: string; ltr?: boolean; noVoice?: boolean }) {
  const { rtl } = useLang();
  const [mic, setMic] = useState<MicStatus>(null);
  const latin = ltr || !rtl;
  const kb = props.keyboardType ?? 'default';
  // Every field can be spoken into, except secret ones (a PIN or password said aloud is not secret).
  const canSpeak = !noVoice && !props.secureTextEntry && props.autoComplete !== 'one-time-code' && props.editable !== false && !!props.onChangeText;
  return (
    <View style={{ gap: 6 }}>
      <Txt variant="label">{label}</Txt>
      <View style={{
        flexDirection: 'row', alignItems: props.multiline ? 'flex-start' : 'center',
        minHeight: 52, borderRadius: 14, borderWidth: mic?.kind === 'listening' ? 2.5 : 1.5,
        borderColor: mic?.kind === 'listening' ? colors.primary : colors.line, backgroundColor: colors.card, paddingEnd: canSpeak ? 4 : 0,
      }}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#85502E"
          style={{
            flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 16, fontSize: 17, color: colors.ink,
            fontFamily: latin ? fonts.latin : fonts.naskh,
            textAlign: rtl ? 'right' : 'left', writingDirection: latin ? 'ltr' : 'rtl',
          }}
          {...props}
          onChangeText={(v) => { if (mic?.kind === 'error') setMic(null); props.onChangeText?.(v); }}
        />
        {canSpeak ? (
          <View style={{ paddingTop: props.multiline ? 2 : 0 }}>
            <MicButton value={String(props.value ?? '')} onChange={(v) => props.onChangeText?.(props.maxLength ? v.slice(0, props.maxLength) : v)} onStatus={setMic}
              digits={/pad|numeric/.test(kb)} append={!!props.multiline} />
          </View>
        ) : null}
      </View>
      {mic ? (
        <View accessibilityLiveRegion="polite">
          <Txt size={15} bold={mic.kind === 'listening'} color={mic.kind === 'error' ? colors.dangerInk : colors.primary}>{mic.text}</Txt>
        </View>
      ) : null}
    </View>
  );
}

export function Card({ children, tone = 'white', style }: { children: ReactNode; tone?: 'white' | 'tint' | 'dark' | 'primary'; style?: StyleProp<ViewStyle> }) {
  const bg = { white: colors.card, tint: colors.tint, dark: colors.ink, primary: colors.primary }[tone];
  return <View style={[{ backgroundColor: bg, borderRadius: 18, padding: 16, gap: 8 }, style]}>{children}</View>;
}

export function Pill({ status, labels = STATUS_LABELS }: { status: string; labels?: Record<string, [string, string]> }) {
  const { t } = useLang();
  const [bg, fg] = statusTone[status] ?? [colors.neutralTint, colors.ink];
  const [ur, en] = labels[status] ?? [status, status];
  return (
    <View accessible accessibilityLabel={t(ur, en)} style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Txt size={14} color={fg}>{t(ur, en)}</Txt>
    </View>
  );
}

/** A status message that screen readers announce when it changes. */
export function Live({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'ok' }) {
  const color = tone === 'warn' ? colors.dangerInk : tone === 'ok' ? colors.primaryDark : colors.ink;
  const bg = tone === 'warn' ? colors.dangerTint : tone === 'ok' ? colors.tint : colors.moneyTint;
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole={tone === 'warn' ? 'alert' : undefined}
      style={{ backgroundColor: bg, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
      <Txt size={15} color={color}>{children}</Txt>
    </View>
  );
}

/**
 * An important action, confirmed in two steps. The first tap says back exactly
 * what will happen; nothing is sent until "Yes". Works by touch, keyboard and
 * screen reader, and never depends on voice.
 */
export function ConfirmAction({ title, question, yes, onConfirm, variant = 'primary', busy, small = true }: {
  title: string; question: string; yes?: string; onConfirm: () => void; variant?: BtnVariant; busy?: boolean; small?: boolean;
}) {
  const { t } = useLang();
  const [asking, setAsking] = useState(false);
  if (!asking || busy) return <Button small={small} variant={variant} title={title} busy={busy} onPress={() => setAsking(true)} />;
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 8, borderWidth: 2, borderColor: colors.money, borderRadius: 14, padding: 12, backgroundColor: colors.moneyTint, flexBasis: '100%' }}>
      <Txt bold>{question}</Txt>
      <Row gap={8} wrap>
        <Button small variant={variant === 'danger' ? 'danger' : 'primary'} title={yes ?? t('ہاں، یہی کریں', 'Yes, do it')} onPress={() => { setAsking(false); onConfirm(); }} />
        <Button small variant="outline" title={t('نہیں، واپس', 'No, go back')} onPress={() => setAsking(false)} />
      </Row>
    </View>
  );
}

export function Chips({ options, value, onChange, multi, dark }: {
  options: { key: string; label: string }[]; value: string[]; onChange: (v: string[]) => void; multi?: boolean; dark?: boolean;
}) {
  return (
    <Row wrap>
      {options.map((o) => {
        const on = value.includes(o.key);
        return (
          <Pressable key={o.key} accessibilityRole="button" accessibilityState={{ selected: on }}
            onPress={() => onChange(multi ? (on ? value.filter((x) => x !== o.key) : [...value, o.key]) : [o.key])}
            style={{
              minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center',
              borderWidth: 1.5,
              borderColor: on ? (dark ? colors.money : colors.primary) : dark ? '#8A4A24' : colors.line,
              backgroundColor: on ? (dark ? colors.money : colors.primary) : dark ? 'transparent' : colors.card,
            }}>
            <Txt size={15} color={on ? (dark ? colors.ink : '#fff') : dark ? '#fff' : colors.ink}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </Row>
  );
}

export function Segmented({ options, value, onChange }: { options: { key: string; label: string }[]; value: string; onChange: (k: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.neutralTint, borderRadius: 14, padding: 4 }}>
      {options.map((o) => (
        <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: o.key === value }} onPress={() => onChange(o.key)}
          style={{ flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: o.key === value ? colors.card : 'transparent' }}>
          <Txt bold size={16} center>{o.label}</Txt>
        </Pressable>
      ))}
    </View>
  );
}

export function LangPicker({ dark }: { dark?: boolean }) {
  const { lang, setLang, t } = useLang();
  const partial = lang !== 'ur' && lang !== 'en';
  return (
    <View style={{ gap: 6 }}>
      <Chips dark={dark} options={LANGS.map((l) => ({ key: l.code, label: l.label }))} value={[lang]} onChange={(v) => setLang(v[0] as never)} />
      {partial ? <Txt variant="small" color={dark ? '#FFF6E6' : colors.muted}>{t('', 'PARTIAL')}</Txt> : null}
    </View>
  );
}

export const ErrorText = ({ msg }: { msg: string | null }) =>
  msg ? <View accessibilityRole="alert" accessibilityLiveRegion="assertive"><Txt color={colors.danger} size={15}>{msg}</Txt></View> : null;

export function Stat({ label, value, note, tone = 'white' }: { label: string; value: string; note?: string; tone?: 'white' | 'dark' }) {
  const dark = tone === 'dark';
  return (
    <Card tone={dark ? 'dark' : 'white'} style={{ flex: 1, minWidth: 150, gap: 2 }}>
      <Txt variant="muted" color={dark ? colors.onDark : undefined}>{label}</Txt>
      <Txt variant="num" bold size={24} color={dark ? colors.money : colors.ink}>{value}</Txt>
      {note ? <Txt variant="small" color={dark ? colors.onDark : undefined}>{note}</Txt> : null}
    </Card>
  );
}
