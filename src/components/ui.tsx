import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { colors, statusColor } from '../theme';

export function Button({ title, onPress, variant = 'primary', busy, disabled }: {
  title: string; onPress: () => void; variant?: 'primary' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean;
}) {
  const bg = variant === 'primary' ? colors.primary : variant === 'danger' ? colors.danger : 'transparent';
  const fg = variant === 'ghost' ? colors.primary : colors.primaryInk;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={busy || disabled}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: pressed || disabled ? 0.6 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.primary }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.btnText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={s.input} {...props} />
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={s.card}>{children}</View>;
}

export function Badge({ status }: { status: string }) {
  return (
    <View style={[s.badge, { backgroundColor: statusColor[status] ?? colors.muted }]}>
      <Text style={s.badgeText}>{status.toUpperCase()}</Text>
    </View>
  );
}

export function Chips({ options, value, onChange, multi }: {
  options: string[]; value: string[]; onChange: (v: string[]) => void; multi?: boolean;
}) {
  return (
    <View style={s.chips}>
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <Pressable key={o} onPress={() => onChange(multi ? (on ? value.filter((x) => x !== o) : [...value, o]) : [o])}
            style={[s.chip, on && { backgroundColor: colors.primary, borderColor: colors.primary }]}>
            <Text style={{ color: on ? colors.primaryInk : colors.ink }}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export const ErrorText = ({ msg }: { msg: string | null }) =>
  msg ? <Text style={{ color: colors.danger, marginVertical: 8 }}>{msg}</Text> : null;

export const H1 = ({ children }: { children: ReactNode }) => <Text style={s.h1}>{children}</Text>;
export const H2 = ({ children }: { children: ReactNode }) => <Text style={s.h2}>{children}</Text>;
export const Muted = ({ children }: { children: ReactNode }) => <Text style={{ color: colors.muted }}>{children}</Text>;

const s = StyleSheet.create({
  btn: { paddingVertical: 14, paddingHorizontal: 18, borderRadius: 12, alignItems: 'center', marginVertical: 4 },
  btnText: { fontSize: 16, fontWeight: '600' },
  label: { color: colors.muted, marginBottom: 4, fontSize: 14 },
  input: {
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, color: colors.ink,
  },
  card: {
    backgroundColor: colors.card, borderRadius: 16, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: colors.border,
  },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.card },
  h1: { fontSize: 26, fontWeight: '800', color: colors.ink, marginBottom: 4 },
  h2: { fontSize: 18, fontWeight: '700', color: colors.ink, marginTop: 16, marginBottom: 8 },
});
