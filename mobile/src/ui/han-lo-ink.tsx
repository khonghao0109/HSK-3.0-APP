import { useCallback, useState } from 'react';
import Svg, { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

import { GLYPH_TRANSFORM } from '../learn/strokes';
import { useTheme } from '../theme/theme';
import { motion } from '../theme/tokens';
import { HAN_LO } from './han-lo-strokes';
import { PlayingStroke } from './playing-stroke';
import { useReducedMotion } from './use-reduced-motion';

const BOX = 1024;
const STROKES = HAN_LO.flatMap(({ strokes, medians }, char) => strokes.map((stroke, i) => ({ char, stroke, median: medians[i]! })));
// Q544: navy to jade, as on the web. In the glyph's own box, where y goes up from -124 to 900.
const INK = 'url(#han-lo-ink)';

/** 汉 over 路, written once in stroke order over a pale copy of themselves (Q551); all there at once with "reduce motion". */
export function HanLoInk({ size, lineHeight }: { size: number; lineHeight: number }) {
  const { color, semantic } = useTheme();
  const still = useReducedMotion();
  const [written, setWritten] = useState(0);
  const next = useCallback(() => setWritten((n) => n + 1), []);
  const done = still ? STROKES.length : written;
  const pitch = (lineHeight / size) * BOX;
  const at = (char: number) => `translate(0,${char * pitch}) ${GLYPH_TRANSFORM}`;
  const playing = still === false ? STROKES[done] : undefined;
  return (
    <Svg width={size} height={lineHeight + size} viewBox={`0 0 ${BOX} ${pitch + BOX}`}>
      <Defs>
        <LinearGradient id="han-lo-ink" gradientUnits="userSpaceOnUse" x1={0} y1={900} x2={0} y2={-124}>
          <Stop offset={0} stopColor={color.navy900} />
          <Stop offset={1} stopColor={color.jade600} />
        </LinearGradient>
      </Defs>
      {done < STROKES.length
        ? STROKES.map(({ char, stroke }, i) => <Path key={i} testID="ghost" d={stroke} transform={at(char)} fill={semantic.borderDefault} />)
        : null}
      {STROKES.slice(0, done).map(({ char, stroke }, i) => (
        <Path key={i} testID="ink" d={stroke} transform={at(char)} fill={INK} />
      ))}
      {playing ? (
        <G transform={at(playing.char)}>
          <PlayingStroke key={done} id={`han-lo-${done}`} stroke={playing.stroke} median={playing.median} paint={INK} duration={motion.ink} onDone={next} />
        </G>
      ) : null}
    </Svg>
  );
}
