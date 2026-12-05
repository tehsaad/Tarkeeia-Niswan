import Svg, { Defs, Path, Pattern, Rect, Circle } from 'react-native-svg';
import { colors } from '../theme';

/**
 * Festival bunting, as painted along the edge of a Pakistani truck: a row of
 * pennants in orange and marigold with a small dot under each. Decoration only.
 */
export function Bunting({ height = 22, ground = 'transparent' }: { height?: number; ground?: string }) {
  return (
    <Svg width="100%" height={height} accessibilityElementsHidden importantForAccessibility="no">
      <Defs>
        <Pattern id="bunting" width={36} height={22} patternUnits="userSpaceOnUse">
          <Rect width={36} height={22} fill={ground} />
          <Path d="M0 0h36" stroke={colors.ink} strokeWidth={2} />
          <Path d="M1 1h16L9 15z" fill={colors.bright} />
          <Path d="M19 1h16l-8 14z" fill={colors.money} />
          <Circle cx={9} cy={19} r={1.6} fill={colors.primary} />
          <Circle cx={27} cy={19} r={1.6} fill={colors.primaryDark} />
        </Pattern>
      </Defs>
      <Rect width="100%" height={height} fill="url(#bunting)" />
    </Svg>
  );
}
