/**
 * "Chấm thanh điệu" on the recorded sheet (M7.2 Pha 1c): the one place a take leaves the phone, only at the learner's
 * press and with the `pronunciation` consent. Nothing of it is kept here or on the server (Q528).
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseUserConsents } from '../api/consent-contract';
import type { PronunciationAssessment, PronunciationSyllable } from '../api/pronunciation-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { switchError } from '../profile/profile-model';
import { assessPronunciation, savePronunciationConsent } from '../pronunciation/pronunciation-api';
import { isToneConsentMissing, isWordUnsupported, spokenSyllable, TONE_CHECK, toneCheckError, toneName, verdictText } from '../pronunciation/pronunciation-model';
import { makeStyles, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, radius, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Dialog } from './dialog';
import { Icon, type IconName } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';

const lookOf = ({ color }: Theme): Record<PronunciationSyllable['verdict'], { icon: IconName; fg: string; bg: string }> => ({
  correct: { icon: 'check-circle', fg: color.jade800, bg: color.jade50 },
  close: { icon: 'alert-triangle', fg: color.amberText, bg: color.amber100 },
  wrong: { icon: 'x-circle', fg: color.red800, bg: color.red100 },
  uncertain: { icon: 'help-circle', fg: color.slate700, bg: color.slate200 },
});

/**
 * For one take of one word: a new take mounts a new one. `onOutcome`: a result or an error is laid out at this height of
 * the sheet, which a scroll view of limited height may not be showing.
 */
export function ToneCheck({ wordId, uri, onOutcome }: { wordId: number; uri: string; onOutcome?: (y: number) => void }) {
  const styles = useStyles();
  const session = useSession();
  const { semantic } = useTheme();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PronunciationAssessment | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [withdrawn, setWithdrawn] = useState(false);
  const agreed = useRef(false);
  // A ref: two taps in one frame send one take.
  const working = useRef(false);
  const leaving = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    leaving.current = controller;
    return () => controller.abort();
  }, []);

  // The control just used is gone: the screen reader goes to what replaced it.
  const button = useRef<ComponentRef<typeof View>>(null);
  const outcome = useRef<ComponentRef<typeof Text>>(null);
  const answered = useRef(false);
  const done = result !== null || unsupported;
  useEffect(() => {
    if (done) answered.current = true;
    return answered.current ? focusForScreenReader(done ? outcome.current : button.current) : undefined;
  }, [done]);
  // ErrorAlert reads the error itself.
  useAnnounce(unsupported ? TONE_CHECK.unsupported : result ? result.syllables.map(spokenSyllable).join('. ') : withdrawn ? TONE_CHECK.withdrawn : null);

  const run = async (task: (signal: AbortSignal) => Promise<void>, failed: (failure: unknown) => void) => {
    const signal = leaving.current?.signal;
    if (working.current || !signal) return;
    working.current = true;
    setBusy(true);
    setError(null);
    setWithdrawn(false);
    try {
      await task(signal);
    } catch (failure) {
      if (!signal.aborted) failed(failure);
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  const send = async (signal: AbortSignal) => {
    if (signal.aborted) return;
    try {
      const checked = await assessPronunciation(session, wordId, uri, signal);
      if (!signal.aborted) setResult(checked);
    } catch (failure) {
      if (signal.aborted) return;
      if (isToneConsentMissing(failure)) {
        agreed.current = false;
        setAsking(true);
      } else if (isWordUnsupported(failure)) setUnsupported(true);
      else throw failure;
    }
  };

  const checkFailed = (failure: unknown) => {
    askConsentIfRequired(failure);
    setError(toneCheckError(failure));
  };
  const check = () =>
    run(async (signal) => {
      // iOS drops a dialog that comes while another modal is open: a new press must be able to show it again.
      setAsking(false);
      if (!agreed.current) {
        const consents = await requestJson(session, '/users/me/consents', parseUserConsents, { signal });
        agreed.current = consents.optional.some((entry) => entry.type === 'pronunciation' && entry.granted);
      }
      if (agreed.current) await send(signal);
      else if (!signal.aborted) setAsking(true);
    }, checkFailed);

  const agree = () => {
    setAsking(false);
    let saved = false;
    void run(
      async (signal) => {
        await savePronunciationConsent(session, true);
        saved = agreed.current = true;
        await send(signal);
      },
      (failure) => (saved ? checkFailed(failure) : setError(switchError(failure))),
    );
  };
  const later = () => {
    setAsking(false);
    focusForScreenReader(button.current);
  };
  const withdraw = () =>
    run(
      async () => {
        await savePronunciationConsent(session, false);
        agreed.current = false;
        setResult(null);
        setWithdrawn(true);
      },
      (failure) => setError(switchError(failure)),
    );

  return (
    <View testID="tone-check" style={styles.stack} onLayout={(event) => (done || error || withdrawn ? onOutcome?.(event.nativeEvent.layout.y) : undefined)}>
      {result ? (
        <View testID="tone-result" style={styles.result}>
          <View style={styles.titleRow}>
            <Text ref={outcome} accessible accessibilityRole="header" style={styles.title}>
              {TONE_CHECK.title}
            </Text>
            <Text style={styles.trial}>{TONE_CHECK.trial}</Text>
          </View>
          <View style={styles.syllables}>
            {result.syllables.map((syllable, index) => (
              <Syllable key={index} index={index} syllable={syllable} />
            ))}
          </View>
          <Text style={styles.small}>{TONE_CHECK.scope}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={TONE_CHECK.withdraw}
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={() => void withdraw()}
            style={[styles.withdraw, busy && styles.busy]}
          >
            <Text style={styles.link}>{TONE_CHECK.withdraw}</Text>
          </Pressable>
        </View>
      ) : unsupported ? (
        <Text ref={outcome} accessible style={styles.small}>
          {TONE_CHECK.unsupported}
        </Text>
      ) : (
        <Button
          ref={button}
          label={TONE_CHECK.check}
          size="md"
          style={styles.check}
          disabled={busy}
          accessibilityState={{ busy, disabled: busy }}
          leading={busy ? <ActivityIndicator size="small" color={semantic.onAction} /> : undefined}
          onPress={() => void check()}
        />
      )}
      {withdrawn ? (
        <Text style={styles.small}>
          {TONE_CHECK.withdrawn}
        </Text>
      ) : null}
      <ErrorAlert message={error} />
      <Dialog open={asking} testID="tone-consent-dialog" title={TONE_CHECK.askTitle} onClose={later}>
        <Text style={styles.ask}>{TONE_CHECK.askBody}</Text>
        <View style={styles.askButtons}>
          <Button label={TONE_CHECK.later} size="md" variant="outline" onPress={later} />
          <Button label={TONE_CHECK.agree} size="md" onPress={agree} />
        </View>
      </Dialog>
    </View>
  );
}

function Syllable({ syllable, index }: { syllable: PronunciationSyllable; index: number }) {
  const styles = useStyles();
  const look = lookOf(useTheme())[syllable.verdict];
  return (
    <View testID={`tone-${index}`} accessible accessibilityLabel={spokenSyllable(syllable)} style={[styles.syllable, { backgroundColor: look.bg }]}>
      <Text style={styles.hanzi}>{syllable.hanzi}</Text>
      <Text style={styles.pinyin}>{syllable.pinyin}</Text>
      <Text style={styles.small}>{`Cần đọc: ${toneName(syllable.expectedTone)}`}</Text>
      <View style={styles.verdict}>
        <Icon name={look.icon} size={18} color={look.fg} />
        <Text style={[styles.verdictText, { color: look.fg }]}>{verdictText(syllable)}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  stack: { gap: space[2] },
  check: { minHeight: 48 },
  result: { gap: space[2] },
  // Everything wraps: large text must not cut or overlap.
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  title: { flexShrink: 1, fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  trial: { overflow: 'hidden', paddingVertical: 2, paddingHorizontal: space[2], borderRadius: radius.pill, backgroundColor: color.violet100, color: color.violet700, fontFamily: font.sansSemiBold, fontSize: fontSize.xs },
  syllables: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  syllable: { flexGrow: 1, flexBasis: 130, gap: 2, padding: space[3], borderRadius: radius.md },
  hanzi: { ...hanText, fontSize: fontSize.xxl, lineHeight: 36, color: semantic.textStrong },
  pinyin: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textBody },
  small: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  verdict: { flexDirection: 'row', alignItems: 'flex-start', gap: space[1], marginTop: space[1] },
  verdictText: { flex: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 19 },
  withdraw: { alignSelf: 'flex-start', minHeight: MIN_TOUCH, justifyContent: 'center' },
  busy: { opacity: 0.5 },
  link: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand, textDecorationLine: 'underline' },
  ask: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  askButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[2], marginTop: space[2] },
}));
