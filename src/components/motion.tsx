import { ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleProp, View, ViewStyle } from 'react-native';

const native = Platform.OS !== 'web';
const ease = Easing.bezier(0.2, 0.8, 0.2, 1);

/** True when the person asked their device for less motion. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

/** Fades and lifts its content into place once, when it mounts. */
export function Enter({ children, delay = 0, distance = 14, style }: {
  children: ReactNode; delay?: number; distance?: number; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) { t.setValue(1); return; }
    Animated.timing(t, { toValue: 1, duration: 420, delay, easing: ease, useNativeDriver: native }).start();
  }, [reduced, delay, t]);
  return (
    <Animated.View style={[style, {
      opacity: t,
      transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
    }]}>{children}</Animated.View>
  );
}

/** Staggered entrance for list items: the first few step in, the rest arrive together. */
export const stagger = (i: number, step = 55) => Math.min(i, 6) * step;

/** Counts a number up from zero once (used for money that is ready). */
export function useCountUp(value: number, duration = 900) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced || value === 0) { setShown(value); return; }
    const v = new Animated.Value(0);
    const id = v.addListener(({ value: x }) => setShown(Math.round(x)));
    Animated.timing(v, { toValue: value, duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [value, duration, reduced]);
  return shown;
}

/** Springy press feedback for buttons and tappable cards. */
export function usePressScale(to = 0.97) {
  const reduced = useReducedMotion();
  const s = useRef(new Animated.Value(1)).current;
  const go = (v: number) => () => {
    if (reduced) return;
    Animated.spring(s, { toValue: v, useNativeDriver: native, speed: 40, bounciness: v === 1 ? 6 : 0 }).start();
  };
  return { style: { transform: [{ scale: s }] }, onPressIn: go(to), onPressOut: go(1) };
}

/**
 * Fades, lifts and slightly grows its content into place the first time it
 * scrolls into view (web). On phones it behaves like Enter.
 */
export function Reveal({ children, delay = 0, distance = 28, style }: {
  children: ReactNode; delay?: number; distance?: number; style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(0)).current;
  const ref = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [seen, setSeen] = useState(native);
  useEffect(() => {
    if (native || reduced) { setSeen(true); return; }
    const el = ref.current as unknown as Element | null;
    if (!el || typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); }
    }, { threshold: 0.18, rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);
  useEffect(() => {
    if (!seen) return;
    if (reduced) { t.setValue(1); return; }
    Animated.timing(t, { toValue: 1, duration: 700, delay, easing: ease, useNativeDriver: native }).start();
  }, [seen, reduced, delay, t]);
  return (
    <View ref={ref} style={style}>
      <Animated.View style={{
        flex: 1, opacity: t,
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) },
          { scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) },
        ],
      }}>{children}</Animated.View>
    </View>
  );
}

/** A coloured bar that draws itself from the start edge when it scrolls into view. */
export function GrowBar({ color, delay = 0 }: { color: string; delay?: number }) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(0)).current;
  const ref = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  useEffect(() => {
    const run = () => (reduced ? t.setValue(1)
      : Animated.timing(t, { toValue: 1, duration: 900, delay, easing: ease, useNativeDriver: native }).start());
    const el = ref.current as unknown as Element | null;
    if (native || !el || typeof IntersectionObserver === 'undefined') { run(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { run(); io.disconnect(); } }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, delay, t]);
  return (
    <View ref={ref} style={{ height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(0,0,0,0.06)' }}>
      <Animated.View style={{ height: 4, width: '100%', backgroundColor: color, transformOrigin: 'left', transform: [{ scaleX: t }] }} />
    </View>
  );
}

/** Lifts a card a little while the pointer is over it (web). */
export function HoverLift({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(0)).current;
  const go = (v: number) => () => {
    if (reduced) return;
    Animated.timing(t, { toValue: v, duration: 220, easing: ease, useNativeDriver: native }).start();
  };
  return (
    <Pressable accessible={false} onHoverIn={go(1)} onHoverOut={go(0)} style={style}>
      <Animated.View style={{
        flex: 1,
        transform: [
          { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -6] }) },
          { scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.015] }) },
        ],
      }}>{children}</Animated.View>
    </Pressable>
  );
}

/** A slow, small up-and-down drift, for the one illustration on the home page. */
export function Float({ children, amount = 8 }: { children: ReactNode; amount?: number }) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      Animated.timing(t, { toValue: 0, duration: 3200, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduced, t]);
  return (
    <Animated.View style={{ transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -amount] }) }] }}>
      {children}
    </Animated.View>
  );
}
