import { View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { makeStyles, useTheme } from '../theme/theme';
import type { Theme } from '../theme/theme';
import { font } from '../theme/tokens';

/** Where the paper falls: centre, turn and colour, measured on the mockup. */
const paper = ({ color, semantic }: Theme) => [
  [111, 8, 48, color.cinnabar600],
  [92, 30.5, 48, semantic.textMuted],
  [70, 48, 40, color.gold300],
  [91, 70, -40, color.gold300],
  [224, 23, -42, semantic.textBrand],
  [254.5, 35, -42, color.cinnabar600],
  [242, 56.5, 40, color.gold300],
  [221, 76.5, 40, color.cinnabar600],
] as const;

/**
 * The art of the mockup drawn again, the same paths as the web's placement-hero-badge.tsx: the picture had a cream
 * background and "HSK 3" in the shield (Q548). Decorative, the heading says the level.
 */
export function PlacementHero({ rung }: { rung: number | null }) {
  const styles = useStyles();
  const theme = useTheme();
  const { color, semantic } = theme;
  return (
    <View testID="placement-hero" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.box}>
      <Svg viewBox="0 0 316 136" width="100%" height="100%">
        <Defs>
          <LinearGradient id="placement-mist" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={semantic.borderDefault} />
            <Stop offset="1" stopColor={semantic.borderDefault} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <G fill="url(#placement-mist)">
          <Path d="M0 110 24 97 50 79Q58 75 66 80L86 98 110 118L130 136H0Z" />
          <Path d="M196 136 240 88 262 67Q273 57 284 66L316 88V136Z" />
          <Path d="M62 126 84 114Q92 110 100 115L130 136H50Z" />
          <Path d="M214 136 284 100Q300 90 316 95V136Z" />
        </G>
        {paper(theme).map(([x, y, turn, fill]) => (
          <Rect key={x} x={x - 3.5} y={y - 1.75} width={7} height={3.5} rx={1} fill={fill} transform={`rotate(${turn} ${x} ${y})`} />
        ))}
        <Path fill={color.gold300} d="M100 101 118 92 131 106 107 118 109.5 107ZM211 101 193 92 180 106 204 118 201.5 107Z" />
        <Path fill={color.gold500} d="M112 93 119 90 131 106 122 109ZM199 93 192 90 180 106 189 109Z" />
        <Path
          fill={color.gold300}
          d="M151 19.6Q155.6 17.6 160.2 19.6L194 35Q198.6 37.4 198.6 43V77C198.6 97 182 108.5 155.6 118.6 129.2 108.5 112.6 97 112.6 77V43Q112.6 37.4 117.2 35Z"
        />
        <Path fill={semantic.actionPrimary} d="M155.6 25.8 192.4 44.2V78C191.5 93 178 101.5 155.6 111.3 133.5 101.5 119.8 93 119 78V44.2Z" />
        <SvgText x={155.6} y={56} textAnchor="middle" fontFamily={font.sansBold} fontSize={16} fill={semantic.onAction}>
          HSK
        </SvgText>
        <SvgText testID="placement-hero-rung" x={155.6} y={97} textAnchor="middle" fontFamily={font.sansBold} fontSize={45} fill={semantic.onAction}>
          {rung === null ? '' : String(rung)}
        </SvgText>
      </Svg>
    </View>
  );
}

const useStyles = makeStyles(() => ({ box: { width: '100%', aspectRatio: 316 / 136 } }));
