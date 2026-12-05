import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

const HIJAB = 'M60 8C30 8 14 32 16 62c1 20 6 34-2 50C8 124 4 140 2 156h116c-2-16-6-32-12-44-8-16-3-30-2-50C106 32 90 8 60 8Z';
const FACE = 'M60 34c-14 0-22 12-22 28 0 18 10 32 22 32s22-14 22-32c0-16-8-28-22-28Z';

/** The brand mark: a woman in hijab, line only. The face is never drawn. */
export function HijabMark({ size = 40, stroke = colors.primary, fill = 'none', faceFill = colors.bg, folds, strokeWidth }: {
  size?: number; stroke?: string; fill?: string; faceFill?: string; folds?: boolean; strokeWidth?: number;
}) {
  const sw = strokeWidth ?? (size < 50 ? 7 : size < 120 ? 5 : 3.5);
  return (
    <Svg width={size * 0.75} height={size} viewBox="0 0 120 160" fill="none" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={HIJAB} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" fill={fill} />
      <Path d={FACE} stroke={stroke} strokeWidth={sw} fill={faceFill} />
      {folds ? <Path d="M38 96c10 10 34 10 44 0M24 122c14 8 26 10 36 10" stroke={stroke} strokeWidth={sw} strokeLinecap="round" /> : null}
    </Svg>
  );
}

type IconName = 'home' | 'briefcase' | 'cash' | 'user' | 'bell' | 'plus' | 'speaker' | 'pin' | 'back' | 'globe' | 'chart' | 'calendar' | 'logout' | 'info' | 'chat' | 'mic' | 'check' | 'eye' | 'phone' | 'search';

export function Icon({ name, size = 24, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  const p = { stroke: color, strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      {name === 'home' && <Path d="M3 11l9-7 9 7v9H3z" {...p} />}
      {name === 'briefcase' && <><Rect x="3" y="7" width="18" height="13" rx="2" {...p} /><Path d="M9 7V4h6v3" {...p} /></>}
      {name === 'cash' && <><Rect x="2" y="6" width="20" height="12" rx="2" {...p} /><Circle cx="12" cy="12" r="3" {...p} /></>}
      {name === 'user' && <><Circle cx="12" cy="8" r="4" {...p} /><Path d="M4 21c1-4 4-6 8-6s7 2 8 6" {...p} /></>}
      {name === 'bell' && <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2ZM10 21h4" {...p} />}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...p} />}
      {name === 'speaker' && <Path d="M4 9v6h4l5 4V5L8 9H4zM17 8c1.5 1.2 1.5 6.8 0 8M20 5c3 3 3 11 0 14" {...p} />}
      {name === 'pin' && <><Path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z" {...p} /><Circle cx="12" cy="10" r="2.5" {...p} /></>}
      {name === 'back' && <Path d="M9 6l6 6-6 6" {...p} />}
      {name === 'globe' && <><Circle cx="12" cy="12" r="9" {...p} /><Path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" {...p} /></>}
      {name === 'chart' && <Path d="M4 20V10M10 20V4M16 20v-7M22 20H2" {...p} />}
      {name === 'calendar' && <><Rect x="3" y="5" width="18" height="16" rx="2" {...p} /><Path d="M3 10h18M8 3v4M16 3v4" {...p} /></>}
      {name === 'logout' && <Path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" {...p} />}
      {name === 'chat' && <Path d="M4 20l1.4-4.2A8 8 0 1 1 8.4 18.8L4 20zM9 10.5h.01M12 10.5h.01M15 10.5h.01" {...p} />}
      {name === 'mic' && <><Rect x="9" y="3" width="6" height="11" rx="3" {...p} /><Path d="M5 11a7 7 0 0 0 14 0M12 18v3M8.5 21h7" {...p} /></>}
      {name === 'check' && <><Circle cx="12" cy="12" r="9" {...p} /><Path d="M8 12.5l2.6 2.6L16 9.5" {...p} /></>}
      {name === 'eye' && <><Path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" {...p} /><Circle cx="12" cy="12" r="3" {...p} /></>}
      {name === 'phone' && <><Rect x="6" y="2" width="12" height="20" rx="2.5" {...p} /><Path d="M11 18h2" {...p} /></>}
      {name === 'search' && <><Circle cx="11" cy="11" r="6.5" {...p} /><Path d="M16 16l5 5" {...p} /></>}
      {name === 'info' && <><Circle cx="12" cy="12" r="9" {...p} /><Path d="M12 11v6M12 7.5v.5" {...p} /></>}
    </Svg>
  );
}
