/**
 * The mockup art (placement-hero.png) has "HSK 3" drawn into the shield, so a result for any other
 * level would contradict its heading: the shield face is repainted and the recommended level written
 * on it (web placement-hero-badge). Decorative, the heading says the level.
 */
import { Image, StyleSheet, View } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';

import { font } from '../theme/tokens';

// Face of the shield, measured on the PNG.
const SHIELD = 'M155.6 25.8 192.4 44.2V78C191.5 93 178 101.5 155.6 111.3 133.5 101.5 119.8 93 119 78V44.2Z';

export function PlacementHero({ rung }: { rung: number | null }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.clip}>
      <View style={styles.box}>
        <Image source={require('../../assets/placement-hero.png')} style={styles.art} resizeMode="cover" />
        <Svg viewBox="0 0 316 136" width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Path fill="#10a487" d={SHIELD} />
          <SvgText x={155.6} y={56} textAnchor="middle" fontFamily={font.sansBold} fontSize={16} fill="#ffffff">
            HSK
          </SvgText>
          <SvgText testID="placement-hero-rung" x={155.6} y={97} textAnchor="middle" fontFamily={font.sansBold} fontSize={45} fill="#ffffff">
            {rung === null ? '' : String(rung)}
          </SvgText>
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  // The PNG has darker columns at both sides (1 and 3 px of 316): they stay outside the screen (MB-36).
  box: { width: '102%', marginLeft: '-1%', aspectRatio: 316 / 136 },
  art: { width: '100%', height: '100%' },
});
