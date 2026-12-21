/** The Từ vựng part of unit-complete.html: score, word count, "Từ vừa học" and "Lưu để ôn" (web). */
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { freshKey } from '../learn/lesson-progress';
import { readAllSaved, saveWords } from '../learn/vocabulary-data';
import { answerMark, type UnitWord } from '../learn/vocabulary-unit';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, hanText, radius, space } from '../theme/tokens';
import { Medal } from './celebration';
import { DoneButton } from './done-screen';
import { Icon } from './icon';
import { useAnnounce } from './use-announce';

export function VocabularySummary({ score, words, results }: { score: number | null; words: UnitWord[]; results: Record<number, number> }) {
  const styles = useStyles();
  const { color } = useTheme();
  return (
    <View style={styles.summary}>
      <View>
        {score !== null ? (
          <View accessible accessibilityLabel={`Trả lời đúng ${score}%`} style={styles.stat}>
            <Text style={styles.statTitle}>Trả lời đúng</Text>
            <Medal>
              <Text style={styles.statValue}>
                {score}
                <Text style={styles.statUnit}>%</Text>
              </Text>
            </Medal>
          </View>
        ) : null}
        <View accessible accessibilityLabel={`Từ đã học ${words.length}`} style={styles.stat}>
          <Text style={styles.statTitle}>Từ đã học</Text>
          <Text style={styles.statValue}>{words.length}</Text>
        </View>
      </View>
      <Text accessibilityRole="header" style={styles.heading}>
        Từ vừa học
      </Text>
      <View role="list" style={styles.list}>
        {words.map((word, index) => {
          const mark = answerMark(results[index]);
          return (
            <View
              key={word.id}
              accessible
              role="listitem"
              accessibilityLabel={[word.hanzi, word.pinyin, word.firstMeaning, mark?.text].filter(Boolean).join(', ')}
              style={styles.row}
            >
              <Text style={styles.hanzi}>{word.hanzi}</Text>
              <Text style={styles.pinyin}>{word.pinyin}</Text>
              <Text style={styles.meaning}>{word.firstMeaning ?? ''}</Text>
              {mark ? (
                <View style={styles.mark}>
                  <Icon name={mark.right ? 'check-circle' : 'x-circle'} size={16} color={mark.right ? color.jade800 : color.red800} />
                  <Text style={[styles.markText, !mark.right && styles.markWrong]}>{mark.text}</Text>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const SAVE_FAILED = 'Chưa lưu được. Bạn thử lại nhé.';

/** Saves every word of the unit for review; words already saved are shown as saved. */
export function SaveForReview({ wordIds }: { wordIds: number[] }) {
  const styles = useStyles();
  const session = useSession();
  // 'already': saved before this screen, so there is nothing to read out.
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'already' | 'failed'>('idle');
  // A word keeps one key for this screen, so a retry replays rather than repeats.
  const keys = useRef(new Map<number, string>());
  const saved = useRef(new Set<number>());
  const busy = useRef(false);
  const ids = useRef(wordIds);
  useEffect(() => {
    let live = true;
    readAllSaved(session, ids.current)
      .then((all) => live && all && setState((now) => (now === 'idle' ? 'already' : now)))
      .catch((error: unknown) => askConsentIfRequired(error));
    return () => {
      live = false;
    };
  }, [session]);
  const save = () => {
    if (busy.current || state === 'saved' || state === 'already') return;
    busy.current = true;
    setState('saving');
    const keyFor = (id: number) => {
      const key = keys.current.get(id) ?? freshKey();
      keys.current.set(id, key);
      return key;
    };
    saveWords(session, ids.current, keyFor, saved.current).then(
      () => setState('saved'),
      (error: unknown) => {
        askConsentIfRequired(error);
        busy.current = false;
        setState('failed');
      },
    );
  };
  useAnnounce(state === 'failed' ? SAVE_FAILED : state === 'saved' ? 'Đã lưu để ôn' : null);
  const done = state === 'saved' || state === 'already';
  return (
    <View style={styles.save}>
      {state === 'failed' ? (
        <Text accessibilityRole="alert" style={styles.saveFailed}>
          {SAVE_FAILED}
        </Text>
      ) : null}
      <DoneButton
        label={done ? 'Đã lưu để ôn' : 'Lưu để ôn'}
        light
        leading={done ? 'bookmark-fill' : 'bookmark'}
        disabled={done || state === 'saving'}
        busy={state === 'saving'}
        onPress={save}
      />
    </View>
  );
}

const useStyles = makeStyles(({ card, color, semantic }) => ({
  summary: { gap: space[2] },
  // No elevation: on Android it would lie over the dots flying from the title, whatever their zIndex.
  stat: { borderRadius: 10, minHeight: 62, alignItems: 'center', paddingTop: space[3], paddingBottom: space[2], ...card, elevation: 0 },
  statTitle: { fontFamily: font.sansMedium, fontSize: fontSize.xs, color: semantic.textStrong },
  statValue: { fontFamily: font.sansSemiBold, fontSize: 24, color: semantic.textBrand },
  statUnit: { fontSize: 16, color: color.jade800 },
  heading: { marginTop: space[4], marginBottom: space[1], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  list: { gap: space[2] },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.md, ...card },
  hanzi: { ...hanText, minWidth: 54, fontSize: fontSize.lg, color: semantic.textStrong },
  pinyin: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  meaning: { flex: 1, textAlign: 'right', fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
  mark: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  markText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.jade800 },
  markWrong: { color: color.red800 },
  save: { gap: space[2] },
  saveFailed: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
}));
