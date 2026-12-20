import type { ComponentProps } from 'react';
import { Animated } from 'react-native';

import { motion } from '../theme/tokens';
import { between, useEntrance } from './use-motion';

/** What has just appeared: it fades and rises in, the parts of a page one after the other by `index` (not on a focus screen). */
export function Rise({ index = 0, style, ...rest }: ComponentProps<typeof Animated.View> & { index?: number }) {
  const value = useEntrance({ duration: motion.base, delay: index * motion.stagger });
  // Not from 0: iOS hides that from VoiceOver.
  // Offscreen: without it Android fades a card inside but draws its shadow in full, a grey frame before the card.
  // Its own shadow still comes early: put the card inside, not on this.
  return <Animated.View needsOffscreenAlphaCompositing {...rest} style={[style, { opacity: between(value, 0.02, 1), transform: [{ translateY: between(value, motion.rise, 0) }] }]} />;
}
