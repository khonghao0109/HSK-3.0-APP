/** "Báo lỗi nội dung" (Q519; mobile/support.html #bug). A failed send keeps the dialog and the text. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { isConsentRequired, requestJson } from '../api/client';
import { parseCreatedReport, type ReportCategory } from '../api/content-report-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { CATEGORIES_BY_TARGET, CATEGORY_LABEL, REPORT, REPORT_TEXT_MAX, reportError, type ReportTarget } from '../reports/report-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { FocusHalo } from './text-field';

type ReportProps = {
  target: ReportTarget;
  /** Name of the content, as the learner sees it on the screen. */
  label: string;
  /** Says what happened on the screen under the dialog. */
  onDone: (message: string) => void;
};

export function ReportDialog({ open, onClose, ...props }: ReportProps & { open: boolean; onClose: () => void }) {
  return (
    <Dialog typesAtEnd open={open} testID="report-dialog" title={REPORT.button} onClose={onClose}>
      {/* Mounted per opening: closing forgets what was written. */}
      {open ? <ReportForm {...props} onClose={onClose} /> : null}
    </Dialog>
  );
}

function ReportForm({ target, label, onDone, onClose }: ReportProps & { onClose: () => void }) {
  const styles = useStyles();
  const session = useSession();
  const categories = CATEGORIES_BY_TARGET[target.targetType];
  const [category, setCategory] = useState<ReportCategory>(categories[0] ?? 'other');
  const [text, setText] = useState('');
  const { busy, error, setError, send, stillOpen } = useReportSend(onClose);
  const required = category === 'other';

  const submit = () => {
    const description = text.trim();
    if (required && description === '') {
      setError(REPORT.descriptionMissing);
      return;
    }
    void send(async () => {
      const { alreadyReported } = await requestJson(session, '/content-reports', parseCreatedReport, {
        method: 'POST',
        body: { ...target, category, ...(description === '' ? {} : { description }) },
      });
      if (stillOpen()) onClose();
      onDone(alreadyReported ? REPORT.already : REPORT.sent);
    });
  };

  return (
    <>
      <ReportTargetText label={label} />
      <View accessibilityRole="radiogroup" accessibilityLabel={REPORT.category}>
        <Text style={styles.label}>{REPORT.category}</Text>
        {categories.map((value) => (
          <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityLabel={CATEGORY_LABEL[value]}
            accessibilityState={{ checked: category === value }}
            onPress={() => {
              setCategory(value);
              setError(null);
            }}
            style={styles.radio}
          >
            <View style={[styles.dot, category === value && styles.dotOn]} />
            <Text style={styles.radioText}>{CATEGORY_LABEL[value]}</Text>
          </Pressable>
        ))}
      </View>
      <ReportText label={required ? REPORT.descriptionRequired : REPORT.description} placeholder={REPORT.placeholder} value={text} onChange={setText} />
      <ErrorAlert message={error} />
      <ReportActions submit={REPORT.submit} busy={busy} onCancel={onClose} onSubmit={submit} />
    </>
  );
}

/** One send at a time; a refusal is said in the dialog. The consent screen opens under a modal, so the dialog leaves for it. */
export function useReportSend(onClose: () => void) {
  const sending = useRef(false);
  // False once the dialog was closed while sending: another may be open by then.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const stillOpen = () => mounted.current;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (run: () => Promise<void>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (failure) {
      askConsentIfRequired(failure);
      if (!stillOpen()) return;
      if (isConsentRequired(failure)) onClose();
      else setError(reportError(failure));
    }
    sending.current = false;
    setBusy(false);
  };
  return { busy, error, setError, send, stillOpen };
}

export function ReportTargetText({ label }: { label: string }) {
  const styles = useStyles();
  return (
    <View accessible>
      <Text style={styles.label}>{REPORT.target}</Text>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

export function ReportText({ label, placeholder, value, onChange }: { label: string; placeholder?: string; value: string; onChange: (text: string) => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View>
        <TextInput
          accessibilityLabel={label}
          multiline
          textAlignVertical="top"
          maxLength={REPORT_TEXT_MAX}
          placeholder={placeholder}
          placeholderTextColor={semantic.textMuted}
          value={value}
          onChangeText={onChange}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
        {focused ? <FocusHalo label={label} corner={10} /> : null}
      </View>
    </View>
  );
}

export function ReportActions({ submit, busy, onCancel, onSubmit }: { submit: string; busy: boolean; onCancel: () => void; onSubmit: () => void }): ReactNode {
  const styles = useStyles();
  return (
    <View style={styles.actions}>
      <Button label={REPORT.cancel} size="md" variant="outline" onPress={onCancel} />
      {/* Busy, not `disabled`: it keeps the screen reader's focus; the hook lets one POST through. */}
      <Button label={submit} size="md" accessibilityState={{ busy }} style={busy && styles.waiting} onPress={onSubmit} />
    </View>
  );
}

/** The quiet button of the lesson and video screens, with its dialog. */
export function ReportButton(props: ReportProps) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={REPORT.button} onPress={() => setOpen(true)} style={styles.button}>
        <Icon name="flag" size={18} color={semantic.textMuted} />
        <Text style={styles.buttonText}>{REPORT.button}</Text>
      </Pressable>
      <ReportDialog {...props} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  radio: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space[3] },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: semantic.borderControl },
  dotOn: { borderWidth: 6, borderColor: semantic.actionPrimary },
  radioText: { flexShrink: 1, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
  field: { gap: space[2] },
  input: {
    minHeight: 96,
    maxHeight: 200,
    padding: space[3],
    borderWidth: 1,
    borderColor: semantic.borderControl,
    borderRadius: 10,
    backgroundColor: semantic.surfaceCard,
    fontFamily: font.sans,
    fontSize: fontSize.md,
    color: semantic.textStrong,
  },
  // Wraps under large text: each button keeps its full label.
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3], marginTop: space[2] },
  waiting: { opacity: 0.5 },
  button: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: MIN_TOUCH, marginTop: space[3], paddingHorizontal: space[1] },
  buttonText: { flexShrink: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
}));
