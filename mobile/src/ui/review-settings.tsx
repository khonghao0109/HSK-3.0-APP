/**
 * "Cài đặt ôn tập" (web review-settings.tsx; no mobile mockup: the shared `.modal`). Q279–Q282, Q285:
 * 10, 20 or 30 cards a day, every level or one. A failed save goes back to what the server has.
 */
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from './press-scale';

import type { ReviewPreferences } from '../api/review-contract';
import { isConsentRequired } from '../api/client';
import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { readPreferences, savePreferences } from '../review/review-api';
import { makeStyles } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, space } from '../theme/tokens';
import { Button } from './button';
import { FadeModal } from './fade-modal';
import { Rise } from './rise';
import { useAnnounce } from './use-announce';

const DAILY_LIMITS = [10, 20, 30] as const;
type Choice = { dailyCardLimit: ReviewPreferences['dailyCardLimit']; level: string };
type Status = 'loading' | 'load-error' | 'ready' | 'saving' | 'saved' | 'save-error';

const MESSAGE: Partial<Record<Status, string>> = {
  'load-error': 'Chưa tải được cài đặt.',
  saved: 'Đã lưu cài đặt ôn tập.',
  'save-error': 'Chưa lưu được cài đặt. Thử lại sau.',
};

const choiceOf = (value: ReviewPreferences): Choice => ({
  dailyCardLimit: value.dailyCardLimit,
  level: value.levelCodes.length === 1 ? value.levelCodes[0]! : '',
});

function Radio({ label, checked, disabled, onPress }: { label: string; checked: boolean; disabled: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <PressScale accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} style={styles.radio}>
      <View style={[styles.dot, checked && styles.dotOn]} />
      <Text style={styles.radioText}>{label}</Text>
    </PressScale>
  );
}

/** Mounted per opening, so every opening reads the saved values again. */
export function ReviewSettings({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const styles = useStyles();
  const session = useSession();
  const [status, setStatus] = useState<Status>('loading');
  const [levels, setLevels] = useState<ReviewPreferences['levels']>([]);
  const [choice, setChoice] = useState<Choice>({ dailyCardLimit: 20, level: '' });
  const saved = useRef(choice);
  const saving = useRef(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  /** The consent screen opens under a modal: the sheet leaves so it can be seen. */
  const refused = (error: unknown) => {
    askConsentIfRequired(error);
    if (isConsentRequired(error)) close.current();
  };

  useEffect(() => {
    let live = true;
    readPreferences(session).then(
      (value) => {
        if (!live) return;
        saved.current = choiceOf(value);
        setChoice(saved.current);
        setLevels(value.levels);
        setStatus('ready');
      },
      (error: unknown) => {
        if (!live) return;
        refused(error);
        setStatus('load-error');
      },
    );
    return () => {
      live = false;
    };
  }, [session]);

  const loaded = status !== 'loading' && status !== 'load-error';
  const message = MESSAGE[status] ?? null;
  useAnnounce(message);

  const choose = (next: Partial<Choice>) => {
    setChoice((now) => ({ ...now, ...next }));
    setStatus('ready');
  };

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setStatus('saving');
    try {
      const value = await savePreferences(session, { dailyCardLimit: choice.dailyCardLimit, levelCodes: choice.level ? [choice.level] : [] });
      saved.current = choiceOf(value);
      setChoice(saved.current);
      setStatus('saved');
      onSaved();
    } catch (error) {
      refused(error);
      setChoice(saved.current);
      setStatus('save-error');
    }
    saving.current = false;
  }

  const busy = !loaded || status === 'saving';
  return (
    <FadeModal visible onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Rise style={styles.dialog} accessibilityViewIsModal>
          <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
            <Text accessibilityRole="header" style={styles.title}>
              Cài đặt ôn tập
            </Text>
            <Text style={styles.text}>Áp dụng cho các phiên ôn tiếp theo. Thay đổi được lưu vào tài khoản.</Text>
            <Text style={styles.label}>Số thẻ mỗi ngày</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Số thẻ mỗi ngày" style={styles.group}>
              {DAILY_LIMITS.map((value) => (
                <Radio key={value} label={`${value} thẻ`} checked={choice.dailyCardLimit === value} disabled={busy} onPress={() => choose({ dailyCardLimit: value })} />
              ))}
            </View>
            <Text style={styles.label}>Lọc cấp</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Lọc cấp" style={styles.group}>
              <Radio label="Tất cả cấp" checked={choice.level === ''} disabled={busy} onPress={() => choose({ level: '' })} />
              {levels.map((level) => (
                <Radio key={level.code} label={`Chỉ ${level.name}`} checked={choice.level === level.code} disabled={busy} onPress={() => choose({ level: level.code })} />
              ))}
            </View>
            {message ? (
              <Text style={[styles.message, status !== 'saved' && styles.error]}>
                {message}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button label="Huỷ" size="md" variant="outline" onPress={onClose} />
              <Button label="Lưu cài đặt" size="md" disabled={busy} onPress={() => void save()} />
            </View>
          </ScrollView>
        </Rise>
      </View>
    </FadeModal>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { maxHeight: '100%', width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: 20, backgroundColor: semantic.surfaceCard },
  scroll: { flexGrow: 0 },
  body: { gap: space[3], padding: space[6] },
  title: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  group: { gap: space[1] },
  radio: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: semantic.borderControl },
  dotOn: { borderWidth: 6, borderColor: semantic.actionPrimary },
  radioText: { flexShrink: 1, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
  message: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textBrand },
  error: { color: color.alertErrorText },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3] },
}));
