import { ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleProp, ViewStyle } from 'react-native';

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
