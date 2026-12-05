import { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { useLang } from '../i18n';
import { colors } from '../theme';
import { HijabMark, Icon } from './icons';
import { Enter } from './motion';
import { Row, Txt } from './ui';

export type Tab<K extends string> = { key: K; label: string; icon: Parameters<typeof Icon>[0]['name'] };

/**
 * Phone layout: scrolling content and a bottom tab bar. On a desktop-width
 * screen a tabbed app uses the dashboard layout instead (side navigation,
 * wide content), so it does not look like a phone in the middle of the screen.
 */
export function PhoneShell<K extends string>({ children, tabs, active, onTab, refreshing, onRefresh, dark, title }: {
  children: ReactNode; tabs?: Tab<K>[]; active?: K; onTab?: (k: K) => void;
  refreshing?: boolean; onRefresh?: () => void; dark?: boolean; title?: string;
}) {
  const { t } = useLang();
  const wide = useWindowDimensions().width >= 900;
  if (wide && tabs && onTab && active !== undefined) {
    return (
      <DashShell title={title ?? t('ترقیِ نسواں', 'Taraqqi-e-Niswan')} tabs={tabs} active={active} onTab={onTab}
        refreshing={refreshing} onRefresh={onRefresh}>{children}</DashShell>
    );
  }
  return (
    <View style={{ flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center', backgroundColor: dark ? colors.ink : colors.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 32 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
      ><Enter key={String(active ?? '')} style={{ gap: 14 }}>{children}</Enter></ScrollView>
      {tabs && onTab ? <TabBar tabs={tabs} active={active!} onTab={onTab} /> : null}
    </View>
  );
}

/** Cards side by side on desktop (two columns), one under another on phones. */
export function Grid({ children }: { children: ReactNode }) {
  const wide = useWindowDimensions().width >= 900;
  if (!wide) return <View style={{ gap: 14 }}>{children}</View>;
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
      {items.map((c, i) => <View key={i} style={{ flexBasis: '48%', flexGrow: 1, maxWidth: '50%' }}>{c}</View>)}
    </View>
  );
}

export function TabBar<K extends string>({ tabs, active, onTab }: { tabs: Tab<K>[]; active: K; onTab: (k: K) => void }) {
  const { t } = useLang();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={t('مرکزی', 'Main')}
      style={{ flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.hair, paddingTop: 6, paddingBottom: 14 }}>
      {tabs.map((tb) => {
        const on = tb.key === active;
        return (
          <Pressable key={tb.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onTab(tb.key)}
            style={{ flex: 1, alignItems: 'center', minHeight: 48, justifyContent: 'center' }}>
            <Icon name={tb.icon} color={on ? colors.primary : colors.muted} />
            <Txt size={13} bold={on} center color={on ? colors.primary : colors.muted}>{tb.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

export function BackHeader({ title, onBack, dark }: { title: string; onBack: () => void; dark?: boolean }) {
  const { t, rtl } = useLang();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('واپس', 'Back')} onPress={onBack}
        style={{ width: 44, height: 44, borderRadius: 14, borderWidth: 1.5, borderColor: dark ? '#6B3A1E' : colors.line, alignItems: 'center', justifyContent: 'center', transform: [{ scaleX: rtl ? 1 : -1 }] }}>
        <Icon name="back" color={dark ? '#fff' : colors.ink} />
      </Pressable>
      <Txt variant="title" color={dark ? '#fff' : colors.ink}>{title}</Txt>
    </View>
  );
}

/** Wide dashboard layout (business, admin): side navigation on wide screens, top tabs on phones. */
export function DashShell<K extends string>({ children, tabs, active, onTab, title, refreshing, onRefresh }: {
  children: ReactNode; tabs: Tab<K>[]; active: K; onTab: (k: K) => void; title: string;
  refreshing?: boolean; onRefresh?: () => void;
}) {
  const wide = useWindowDimensions().width >= 900;
  // Wide: a side list. Phone: all tabs side by side, icon above label, so none is hidden off screen.
  const nav = tabs.map((tb) => {
    const on = tb.key === active;
    return (
      <Pressable key={tb.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onTab(tb.key)}
        style={wide
          ? { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: on ? colors.primary : 'transparent' }
          : { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 56, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 12, backgroundColor: on ? colors.primary : 'transparent' }}>
        <Icon name={tb.icon} size={20} color={on ? '#fff' : colors.onDark} />
        <Txt size={wide ? 16 : 13} bold={on} center={!wide} numberOfLines={1} color={on ? '#fff' : colors.onDark}>{tb.label}</Txt>
      </Pressable>
    );
  });
  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: colors.bg }}>
      <View style={{ backgroundColor: colors.ink, padding: 16, gap: 6, width: wide ? 240 : '100%' }}>
        <Row gap={10} style={{ paddingBottom: 10 }}>
          <HijabMark size={34} fill={colors.ink} stroke="#fff" faceFill={colors.ink} />
          <Txt variant="display" size={18} color="#fff">{title}</Txt>
        </Row>
        {wide ? nav : <View style={{ flexDirection: 'row', gap: 4 }}>{nav}</View>}
      </View>
      <ScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} style={{ flex: 1 }}
        contentContainerStyle={{ padding: wide ? 32 : 18, gap: 16, width: '100%', maxWidth: 1100, alignSelf: 'center' }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
      ><Enter key={active} style={{ gap: 16 }}>{children}</Enter></ScrollView>
    </View>
  );
}
