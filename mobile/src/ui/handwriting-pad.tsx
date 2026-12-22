/**
 * Khung viết tay of Nhận diện chữ (M7.5a, Q466; mockup ocr.html#viet-tay): free drawing, many strokes. The strokes
 * live in the screen's state only; the lookup screen never stores them, and sends their points to Google to be read
 * (Q564; the sample screen of the development variant stores them on the phone, Q512). Points are in pad units (y down): the matcher squares any box
 * itself.
 */
import { useRef, useState } from 'react';
import { type GestureResponderEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import type { Point } from '../learn/strokes';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, radius } from '../theme/tokens';

export const PAD_LABEL = 'Khung viết tay: dùng ngón tay để viết chữ Hán';
const PAD_HINT = 'Viết một chữ Hán vào đây';

/**
 * `onStroke`: the points, and the time of each (ms, the phone's own clock). `onDrawing`: a finger is on the pad (true)
 * or off it; the screen holds its scroll still meanwhile.
 */
type Props = { strokes: readonly (readonly Point[])[]; onStroke: (stroke: Point[], times: number[]) => void; onDrawing?: (drawing: boolean) => void };

export function HandwritingPad({ strokes, onStroke, onDrawing }: Props) {
  const styles = useStyles();
  const INK = useTheme().semantic.textStrong;
  const [ink, setInk] = useState<Point[] | null>(null);
  // Start plus page travel: locationX is not reliable once the finger leaves the view (as the writing board).
  const start = useRef({ x: 0, y: 0, pageX: 0, pageY: 0 });
  const drawn = useRef<Point[]>([]);
  const times = useRef<number[]>([]);
  // The finger that began the stroke: every finger on the screen sends its moves here, a palm too.
  const finger = useRef<number | null>(null);
  const at = ({ nativeEvent }: GestureResponderEvent): Point => [
    start.current.x + nativeEvent.pageX - start.current.pageX,
    start.current.y + nativeEvent.pageY - start.current.pageY,
  ];
  const finish = () => {
    const stroke = drawn.current;
    drawn.current = [];
    finger.current = null;
    setInk(null);
    onDrawing?.(false);
    if (stroke.length > 0) onStroke(stroke, times.current);
  };
  const line = (points: readonly Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');

  return (
    <View
      style={styles.pad}
      accessible
      accessibilityRole="image"
      accessibilityLabel={PAD_LABEL}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={({ nativeEvent }) => {
        finger.current = nativeEvent.identifier;
        start.current = { x: nativeEvent.locationX, y: nativeEvent.locationY, pageX: nativeEvent.pageX, pageY: nativeEvent.pageY };
        drawn.current = [[nativeEvent.locationX, nativeEvent.locationY]];
        times.current = [nativeEvent.timestamp];
        setInk(drawn.current);
        onDrawing?.(true);
      }}
      onResponderMove={(event) => {
        if (drawn.current.length === 0 || event.nativeEvent.identifier !== finger.current) return;
        drawn.current = [...drawn.current, at(event)];
        times.current.push(event.nativeEvent.timestamp);
        setInk(drawn.current);
      }}
      // The release comes only when every finger is up: a palm left on the screen would join this stroke to the next.
      onResponderEnd={({ nativeEvent }) => nativeEvent.identifier === finger.current && finish()}
      onResponderRelease={() => drawn.current.length > 0 && finish()}
      onResponderTerminate={() => {
        drawn.current = [];
        setInk(null);
        onDrawing?.(false);
      }}
    >
      {strokes.length === 0 && !ink ? (
        // No touches on the hint, so that locationX is measured from the pad (as the writing board's drawing).
        <View pointerEvents="none">
          <Text style={styles.hint} importantForAccessibility="no" accessibilityElementsHidden>
            {PAD_HINT}
          </Text>
        </View>
      ) : null}
      <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
        {[...strokes, ...(ink ? [ink] : [])].map((stroke, i) =>
          stroke.length === 1 ? (
            <Polyline key={i} points={line([stroke[0], [stroke[0][0] + 0.1, stroke[0][1]]])} stroke={INK} strokeWidth={6} strokeLinecap="round" />
          ) : (
            <Polyline key={i} points={line(stroke)} fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
          ),
        )}
      </Svg>
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  pad: {
    height: 300,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: semantic.borderStrong,
    backgroundColor: semantic.surfaceCard,
    overflow: 'hidden',
  },
  hint: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textMuted },
}));
