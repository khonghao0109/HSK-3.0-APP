import { useEffect, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { ClipPath, Defs, G, Path } from 'react-native-svg';

import { medianLength, medianPath, type Point } from '../learn/strokes';
import { useTheme } from '../theme/theme';
import { motion } from '../theme/tokens';

const AnimatedPath = Animated.createAnimatedComponent(Path);

type Props = { id: string; stroke: string; median: Point[]; paint?: string; duration?: number; onDone: () => void };

/** One stroke being written: a fat line along the median, revealed by its dash, clipped to the glyph. */
export function PlayingStroke({ id, stroke, median, paint, duration = motion.stroke, onDone }: Props) {
  const { semantic } = useTheme();
  const length = medianLength(median) + 160;
  const [offset] = useState(() => new Animated.Value(length));
  useEffect(() => {
    const animation = Animated.timing(offset, {
      toValue: 0,
      duration,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false, // an SVG prop, not a view transform
    });
    animation.start();
    const timer = setTimeout(onDone, duration);
    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [offset, duration, onDone]);
  return (
    <>
      <Defs>
        <ClipPath id={id}>
          <Path d={stroke} />
        </ClipPath>
      </Defs>
      <G testID="anim-clip" clipPath={`url(#${id})`}>
        <AnimatedPath
          testID="anim"
          d={medianPath(median)}
          fill="none"
          stroke={paint ?? semantic.textStrong}
          strokeWidth={160}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          strokeDashoffset={offset}
        />
      </G>
    </>
  );
}
