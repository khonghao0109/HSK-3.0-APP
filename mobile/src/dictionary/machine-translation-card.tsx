/** Q569: "Bản dịch máy" under "Không tìm thấy kết quả" (web machine-translation-card.tsx). */
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import type { Translation } from '../api/dictionary-contract';
import { useSession } from '../auth/session-context';
import { displayPinyin, numberedToToneMarks } from '../learn/pinyin';
import { openWord } from '../learn/navigation';
import { makeStyles } from '../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, space } from '../theme/tokens';
import { PressScale } from '../ui/press-scale';
import { useAnnounce } from '../ui/use-announce';
import { translateQuery } from './dictionary-api';

export const MACHINE_TRANSLATION_CREDIT = 'Dịch bởi Google Dịch, có thể chưa chính xác.';

/** Shown only once the translation arrives; any failure leaves nothing, "Không tìm thấy" stays. */
export function MachineTranslationCard({ query }: { query: string }) {
  const styles = useStyles();
  const session = useSession();
  const [answer, setAnswer] = useState<{ query: string; data: Translation } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    translateQuery(session, query, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setAnswer({ query, data });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [session, query]);

  // A translation of the previous query never stands under this one.
  const data = answer?.query === query ? answer.data : null;
  useAnnounce(data ? `Bản dịch máy: ${data.target}` : null);
  if (!data) return null;

  const chinese = data.targetLang === 'zh-CN';
  const pinyin = data.pinyin ? numberedToToneMarks(data.pinyin) : '';
  return (
    <View testID="machine-translation" accessibilityRole="summary" style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        Bản dịch máy
      </Text>
      <Text style={styles.source}>{data.source}</Text>
      {chinese ? (
        <>
          <Text style={styles.hanzi}>{data.target}</Text>
          {pinyin ? <Text style={styles.pinyin}>{pinyin}</Text> : null}
        </>
      ) : (
        <Text style={styles.vietnamese}>{data.target}</Text>
      )}
      {data.words.length > 0 ? (
        <View style={styles.chips}>
          {data.words.map((word) => {
            const wordPinyin = displayPinyin({ pinyin: word.pinyin, pinyinTone: null });
            return (
              <PressScale
                key={word.id}
                accessibilityRole="link"
                accessibilityLabel={`${word.hanzi} ${wordPinyin}`}
                onPress={() => openWord(word.id)}
                style={styles.chip}
              >
                <Text style={styles.chipHanzi}>{word.hanzi}</Text>
                <Text style={styles.chipPinyin}>{wordPinyin}</Text>
              </PressScale>
            );
          })}
        </View>
      ) : null}
      <Text style={styles.credit}>{MACHINE_TRANSLATION_CREDIT}</Text>
    </View>
  );
}

const useStyles = makeStyles(({ semantic, m03 }) => ({
  card: {
    gap: 3,
    marginTop: space[3],
    paddingVertical: space[3],
    paddingHorizontal: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: m03.line,
    borderRadius: 9,
    backgroundColor: semantic.surfaceCard,
  },
  title: { fontFamily: font.sansSemiBold, fontSize: 11, color: semantic.textMuted },
  source: { fontFamily: font.sans, fontSize: 13, color: m03.ink },
  hanzi: { ...hanText, marginTop: 4, fontSize: 32, color: m03.jade },
  pinyin: { fontFamily: font.sansSemiBold, fontSize: 13, color: m03.ink },
  vietnamese: { marginTop: 4, fontFamily: font.sansSemiBold, fontSize: 16, color: m03.jade },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginTop: space[2] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[3],
    borderWidth: 1,
    borderColor: m03.line,
    borderRadius: 999,
    backgroundColor: m03.sunken,
  },
  chipHanzi: { ...hanText, fontSize: 18, color: m03.ink },
  chipPinyin: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  credit: { marginTop: space[2], fontFamily: font.sans, fontSize: 11, color: semantic.textMuted },
}));
