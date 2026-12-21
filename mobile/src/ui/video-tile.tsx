/** `.uxa-vthumb`: a coloured 16:9 tile with Chinese characters instead of a YouTube image (Q473: never i.ytimg.com). */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { makeStyles } from '../theme/theme';
import { color, font, hanText, radius } from '../theme/tokens';

// Solid stand-ins for the mockup's `--v1`…`--v6` gradients (no gradient library); white on each is ≥ 4:1.
// Like the player, the tiles keep their colours in both themes: they are pictures, not grounds.
const TILES = [color.jade700, color.violet700, color.blue600, color.orange700, color.cinnabar600, color.navy900];

/** "06:42" from the last subtitle line (Q424: no real length before the player says it). */
export function durationLabel(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** The first Chinese characters of the title, else of the first word, else the title's first letter. */
export function tileText(title: string, firstWord?: string): string {
  const han = /\p{Script=Han}{1,2}/u;
  return title.match(han)?.[0] ?? firstWord?.match(han)?.[0] ?? title.trim().charAt(0).toUpperCase();
}

export function VideoTile({ id, text, durationMs, large, children }: { id: number; text: string; durationMs: number | null; large?: boolean; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={[styles.tile, large && styles.large, { backgroundColor: TILES[id % TILES.length] }]}>
      <Text style={[styles.han, large && styles.hanLarge]}>{text}</Text>
      {children}
      {durationMs !== null ? <Text style={styles.time}>{durationLabel(durationMs)}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles(({ color }) => ({
  tile: { aspectRatio: 16 / 9, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: radius.md },
  large: { borderRadius: 0 },
  han: { ...hanText, fontSize: 30, color: color.paper },
  hanLarge: { position: 'absolute', top: 12, left: 16, fontSize: 22, opacity: 0.8 },
  time: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: color.scrimStrong,
    fontFamily: font.sansSemiBold,
    fontSize: 11,
    color: color.paper,
  },
}));
