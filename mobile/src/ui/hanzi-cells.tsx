/**
 * 田字格 (web components/ui/hanzi-cells.tsx and learner-web.css "tzg"; PO 07/12/2026): one square per
 * Han character, solid cross and dashed diagonals. A screen reader hears the word once, not cell by cell.
 */
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { makeStyles, useTheme } from '../theme/theme';
import { font } from '../theme/tokens';

const HAN = /\p{Script=Han}/u;
/** Web: cells of 1.25em; from four characters the type steps down so the word stays on one line. */
const sizeFor = (count: number) => (count >= 6 ? 33.5 : count === 5 ? 40 : count === 4 ? 50 : 67);

export function HanziCells({ text, room }: { text: string; room: number }) {
  const styles = useStyles();
  const { cellGrid: GRID } = useTheme();
  const { fontScale } = useWindowDimensions();
  const chars = Array.from(text);
  const count = chars.filter((char) => HAN.test(char)).length;
  // The squares grow with large text only as far as one line allows.
  const size = Math.min(sizeFor(count) * Math.min(fontScale, 1.4), room / (1.25 * Math.max(1, chars.length)));
  const side = 1.25 * size;
  return (
    <View accessible accessibilityLabel={text} style={styles.row}>
      {chars.map((char, index) =>
        HAN.test(char) ? (
          <View key={index} testID="tzg-cell" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[styles.cell, { width: side, height: side }, index > 0 && styles.joined]}>
            <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
              <Line x1={50} y1={0} x2={50} y2={100} stroke={GRID} strokeWidth={1} />
              <Line x1={0} y1={50} x2={100} y2={50} stroke={GRID} strokeWidth={1} />
              <Line x1={0} y1={0} x2={100} y2={100} stroke={GRID} strokeWidth={1} strokeDasharray={[4, 4]} />
              <Line x1={100} y1={0} x2={0} y2={100} stroke={GRID} strokeWidth={1} strokeDasharray={[4, 4]} />
            </Svg>
            <Text allowFontScaling={false} style={[styles.char, { fontSize: size, lineHeight: size * 1.15 }]}>
              {char}
            </Text>
          </View>
        ) : (
          <Text key={index} allowFontScaling={false} importantForAccessibility="no" style={[styles.char, { fontSize: size }]}>
            {char}
          </Text>
        ),
      )}
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  cell: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: semantic.borderStrong },
  joined: { marginLeft: -1 },
  char: { fontFamily: font.cnSerif, includeFontPadding: false, textAlign: 'center', color: semantic.textStrong },
}));
