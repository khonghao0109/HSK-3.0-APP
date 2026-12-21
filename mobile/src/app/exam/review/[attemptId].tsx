/**
 * "Xem lại bài thi" once the attempt is over (web learn/exam/attempts/[attemptId]/review below
 * 1024px: summary, filters, grid, one scrolling list; Q239, Q240), M7.7c Pha F. The answer key is
 * read by this screen alone, and only from the review route, which serves no open attempt.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ExamReview } from '../../../api/exam-contract';
import { ApiError } from '../../../auth/session';
import { readAttempt, readReview } from '../../../exam/exam-api';
import { EXAM_RESULT } from '../../../exam/exam-result-model';
import {
  EXAM_REVIEW,
  filterCount,
  filterQuestions,
  gridCellLabel,
  groupReviewQuestions,
  questionStatus,
  REVIEW_EMPTY_FILTER_TEXT,
  REVIEW_FILTERS,
  REVIEW_STATUS_ICONS,
  REVIEW_SUMMARY_LABELS,
  reviewHasMedia,
  reviewSummary,
  type ReviewFilter,
  type ReviewStatus,
} from '../../../exam/exam-review-model';
import { useReviewMedia } from '../../../exam/use-review-media';
import { useResource } from '../../../learn/use-resource';
import { makeStyles, type Theme, useTheme } from '../../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space } from '../../../theme/tokens';
import { Button } from '../../../ui/button';
import { DictionaryBar, useLargeText } from '../../../ui/dictionary-bar';
import { useAnnounce } from '../../../ui/use-announce';
import { ExamPanel } from '../../../ui/exam-card';
import { ExamChip } from '../../../ui/exam-chip';
import { ExamReviewCard } from '../../../ui/exam-review-card';
import { useAiStatus } from '../../../ai/use-ai-status';
import { openAskAboutExam } from '../../../learn/navigation';
import { ReviewAudio, ReviewImage } from '../../../ui/exam-review-media';
import { Icon, type IconName } from '../../../ui/icon';
import { ScreenState, StaleBanner } from '../../../ui/screen-state';
import { focusForScreenReader } from '../../../ui/screen-reader-focus';

const HOME = '/home';
const LIST = '/exam';

type Loaded =
  | { kind: 'review'; review: ExamReview }
  /** Still open: its room takes the place of this screen, and nothing of a review is drawn. */
  | { kind: 'running' }
  /** Cancelled; `intro` is the intro of its test when the attempt could still be read. */
  | { kind: 'closed'; intro: string }
  | { kind: 'unavailable' }
  | { kind: 'missing' };

const SUMMARY: readonly { key: keyof typeof REVIEW_SUMMARY_LABELS; icon: IconName }[] = [
  { key: 'answered', icon: 'check' },
  { key: 'blank', icon: 'circle' },
  { key: 'flagged', icon: 'bookmark' },
  { key: 'wrong', icon: 'x' },
];
const cellLooks = ({ color, semantic }: Theme): Record<ReviewStatus, { borderColor: string; backgroundColor: string; tint: string }> => ({
  correct: { borderColor: color.jade600, backgroundColor: color.jade50, tint: semantic.textBrand },
  wrong: { borderColor: color.red600, backgroundColor: color.red100, tint: color.red700 },
  blank: { borderColor: semantic.borderStrong, backgroundColor: semantic.surfaceCard, tint: semantic.textStrong },
});

function Notice({ title, text, action, alert, onPress }: { title: string; text: string; action: string; alert?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <ExamPanel title={title}>
      <Text accessibilityRole={alert ? 'alert' : undefined} style={styles.text}>
        {text}
      </Text>
      <Button label={action} size="md" onPress={onPress} />
    </ExamPanel>
  );
}

function Review({ review, attemptId, scrollTo, jumpTo }: { review: ExamReview; attemptId: number; scrollTo: (y: number) => void; jumpTo?: string }) {
  const styles = useStyles();
  const theme = useTheme();
  const { semantic } = theme;
  const CELL = cellLooks(theme);
  const [filter, setFilter] = useState<ReviewFilter>('all');
  const media = useReviewMedia(attemptId, reviewHasMedia(review.questions));
  // "Hỏi AI" exists only while the status says the account has the chat (chat-spec §1.3).
  const { ai } = useAiStatus();
  // Where each card sits in the list, and where the list sits in the page.
  const listY = useRef(0);
  const cardY = useRef(new Map<number, number>());
  const headings = useRef(new Map<number, ComponentRef<typeof Text>>());
  const focusing = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => focusing.current?.(), []);

  const summary = reviewSummary(review.questions);
  const visible = filterQuestions(review.questions, filter);
  useAnnounce(visible.length === 0 ? REVIEW_EMPTY_FILTER_TEXT[filter] : null);
  const open = (orderIndex: number) => {
    scrollTo(listY.current + (cardY.current.get(orderIndex) ?? 0));
    focusing.current?.();
    focusing.current = focusForScreenReader(headings.current.get(orderIndex));
  };
  // Q476: opened from Sổ lỗi on one question (`q`), as the web's `?q=`: go there once, when both the
  // list and that card have their place. The filter stays "Tất cả", so the card is in the list.
  // shortcut: a picture or clip above it that loads after this moves the card without a second scroll;
  // scroll again on later layouts until the learner scrolls if that shows up on devices.
  const listLaid = useRef(false);
  const jumped = useRef(false);
  const target = jumpTo === undefined ? undefined : review.questions.find((question) => question.key === jumpTo);
  const jump = () => {
    if (jumped.current || !target || !listLaid.current || !cardY.current.has(target.orderIndex)) return;
    jumped.current = true;
    open(target.orderIndex);
  };

  return (
    <>
      <View accessibilityLabel={EXAM_REVIEW.summary} style={styles.summary}>
        {SUMMARY.map(({ key, icon }) => (
          <View key={key} accessible accessibilityLabel={`${summary[key]} ${REVIEW_SUMMARY_LABELS[key]}`} style={styles.stat}>
            <Icon name={icon} size={16} color={semantic.textBrand} />
            <Text style={styles.statNumber}>{summary[key]}</Text>
            <Text style={styles.statLabel}>{REVIEW_SUMMARY_LABELS[key]}</Text>
          </View>
        ))}
      </View>

      <ExamPanel title={EXAM_REVIEW.heading}>
        <View accessibilityRole="radiogroup" accessibilityLabel={EXAM_REVIEW.filters} style={styles.wrap}>
          {REVIEW_FILTERS.map(({ value, label }) => (
            <ExamChip key={value} label={`${label} ${filterCount(summary, value)}`} checked={value === filter} onPress={() => setFilter(value)} />
          ))}
        </View>
        <View accessibilityLabel={EXAM_REVIEW.grid} style={styles.wrap}>
          {visible.map((question) => {
            const status = questionStatus(question);
            const look = CELL[status];
            return (
              <PressScale
                key={question.key}
                accessibilityRole="button"
                accessibilityLabel={gridCellLabel(question)}
                onPress={() => open(question.orderIndex)}
                style={[styles.cell, { borderColor: look.borderColor, backgroundColor: look.backgroundColor }, question.isFlagged && styles.cellFlagged]}
              >
                <Text style={[styles.cellText, { color: look.tint }]}>{question.orderIndex}</Text>
                {/* A tick or a cross beside the colour; a blank cell has neither. */}
                {status === 'blank' ? null : <Icon name={REVIEW_STATUS_ICONS[status]} size={12} strokeWidth={2.6} color={look.tint} />}
              </PressScale>
            );
          })}
        </View>
        <View style={styles.hint}>
          <Icon name="info" size={16} color={semantic.textMuted} />
          <Text style={styles.hintText}>{EXAM_REVIEW.hint}</Text>
        </View>
      </ExamPanel>

      {visible.length === 0 ? (
        <Text style={styles.empty}>
          {REVIEW_EMPTY_FILTER_TEXT[filter]}
        </Text>
      ) : (
        // One flat list: a card's `y` is then its place in this list.
        <View
          testID="review-list"
          onLayout={(event) => {
            listY.current = event.nativeEvent.layout.y;
            listLaid.current = true;
            jump();
          }}
          style={styles.list}
        >
          {groupReviewQuestions(visible).map((section) => (
            <Fragment key={section.key}>
              <Text accessibilityRole="header" style={styles.section}>
                {section.title}
              </Text>
              {section.groups.map((group) => (
                <Fragment key={group.key}>
                  <Text accessibilityRole="header" style={styles.group}>
                    {group.label}
                  </Text>
                  {group.media.audio ? <ReviewAudio item={group.media.audio} label={EXAM_REVIEW.groupAudio} media={media} /> : null}
                  {group.media.image ? <ReviewImage item={group.media.image} label={EXAM_REVIEW.groupImage} media={media} /> : null}
                  {group.questions.map((question) => (
                    <ExamReviewCard
                      key={question.key}
                      question={question}
                      media={media}
                      headingRef={(node) => {
                        if (node) headings.current.set(question.orderIndex, node);
                        else headings.current.delete(question.orderIndex);
                      }}
                      onLayout={(event) => {
                        cardY.current.set(question.orderIndex, event.nativeEvent.layout.y);
                        jump();
                      }}
                      onAsk={ai?.available ? () => openAskAboutExam(attemptId, question.key, question.orderIndex) : undefined}
                    />
                  ))}
                </Fragment>
              ))}
            </Fragment>
          ))}
        </View>
      )}
    </>
  );
}

export default function ExamReviewScreen() {
  const styles = useStyles();
  const params = useLocalSearchParams<{ attemptId: string; q?: string }>();
  const attemptId = Number(params.attemptId);
  const jumpTo = typeof params.q === 'string' ? params.q : undefined;
  const { data, status, retry } = useResource<Loaded>(async (session) => {
    if (!Number.isInteger(attemptId) || attemptId <= 0) return { kind: 'missing' };
    try {
      return { kind: 'review', review: await readReview(session, attemptId) };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.status === 400 || error.status === 404) return { kind: 'missing' };
      if (error.status !== 409) throw error;
      if (error.code === 'EXAM_ATTEMPT_NOT_TERMINAL') return { kind: 'running' };
      if (error.code !== 'EXAM_ATTEMPT_CLOSED') return { kind: 'unavailable' };
      // The refusal names no test; the attempt read still serves a cancelled attempt.
      const intro = await readAttempt(session, attemptId).then(
        (attempt) => `/exam/${attempt.testId}`,
        () => LIST,
      );
      return { kind: 'closed', intro };
    }
  });
  const large = useLargeText();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const running = data?.kind === 'running';
  useEffect(() => {
    if (running) router.replace(`/exam/attempt/${attemptId}`);
  }, [running, attemptId]);

  // With a review, or none read yet, back is the result it was opened from; otherwise the list, as on the web.
  const reviewing = !data || data.kind === 'review' || data.kind === 'running';
  const back = reviewing ? `/exam/result/${attemptId}` : LIST;
  const leave = useCallback(() => router.dismissTo(back), [back]);
  useFocusEffect(
    useCallback(() => {
      const handler = BackHandler.addEventListener('hardwareBackPress', () => {
        leave();
        return true;
      });
      return () => handler.remove();
    }, [leave]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar title={EXAM_REVIEW.title} backLabel={reviewing ? EXAM_REVIEW.back : EXAM_REVIEW.backToList} onBack={leave} />
      <ScrollView ref={scroller} style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data || data.kind === 'running' ? (
            <ScreenState status={status} onRetry={retry} />
          ) : (
            <>
              <StaleBanner status={status} onRetry={retry} />
              {data.kind === 'review' ? (
                // The column starts at the top padding of the page.
                <Review review={data.review} attemptId={attemptId} jumpTo={jumpTo} scrollTo={(y) => scroller.current?.scrollTo({ y: space[4] + y, animated: true })} />
              ) : data.kind === 'closed' ? (
                <Notice title={EXAM_REVIEW.closedTitle} text={EXAM_REVIEW.closedText} action={EXAM_REVIEW.toIntro} onPress={() => router.dismissTo(data.intro)} />
              ) : data.kind === 'unavailable' ? (
                <Notice alert title={EXAM_REVIEW.unavailableTitle} text={EXAM_REVIEW.unavailableText} action={EXAM_REVIEW.retry} onPress={retry} />
              ) : (
                <Notice title={EXAM_RESULT.missingTitle} text={EXAM_RESULT.missingText} action={EXAM_RESULT.toHome} onPress={() => router.dismissTo(HOME)} />
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space[2],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  statNumber: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  statLabel: { flexShrink: 1, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  cell: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, paddingHorizontal: space[1], borderRadius: radius.sm, borderWidth: 1 },
  cellFlagged: { borderWidth: 2, borderColor: color.amber500 },
  cellText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, fontVariant: ['tabular-nums'] },
  hint: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  hintText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  empty: { paddingVertical: space[6], textAlign: 'center', fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  list: { gap: space[3] },
  section: { marginTop: space[2], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  group: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
}));
