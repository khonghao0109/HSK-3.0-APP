/** "Yêu cầu hỗ trợ của bạn" in Hồ sơ (Q519; mobile/support.html .sp-req). */
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseReport, parseReportsPage, type MyReport, type ReportStatus } from '../api/content-report-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { ApiError, type AuthSession } from '../auth/session';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { CATEGORY_LABEL, MY_REPORTS, REPORT, REPORTS_LIMIT, reportWhen, STATUS_LABEL } from '../reports/report-model';
import { makeStyles, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Dialog } from './dialog';
import { BlockLoading } from './profile-consent-switches';
import { ReportActions, ReportTargetText, ReportText, useReportSend } from './report-dialog';
import { ScreenState } from './screen-state';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';

/** `next`: the page to ask for, null when there is none. Counted in pages: a report sent elsewhere moves the rows. */
type Page = { items: MyReport[]; next: number | null };
async function load(session: AuthSession, page: number): Promise<Page> {
  const { items, total } = await requestJson(session, `/content-reports?page=${page}&limit=${REPORTS_LIMIT}`, parseReportsPage);
  return { items, next: items.length > 0 && page * REPORTS_LIMIT < total ? page + 1 : null };
}

export function MyReports() {
  const styles = useStyles();
  const session = useSession();
  const { data, status, retry, discard, setData } = useResource<Page>((s) => load(s, 1));
  // A report sent from another screen shows when the tab comes back.
  useRefocus(retry);
  const [appealing, setAppealing] = useState<MyReport | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [moreFailed, setMoreFailed] = useState(false);
  const loading = useRef(false);
  useAnnounce(notice);
  // The button that opened the appeal is gone once it is sent: the screen reader goes to that report.
  const [sentId, setSentId] = useState<number | null>(null);
  const sentTitle = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => (Platform.OS === 'android' && sentId !== null ? focusForScreenReader(sentTitle.current) : undefined), [sentId]);

  if (!data) {
    return <View style={styles.pad}>{status === 'loading' ? <BlockLoading /> : <ScreenState compact status={status} onRetry={retry} />}</View>;
  }

  const more = async () => {
    const asked = data.next;
    if (loading.current || asked === null) return;
    loading.current = true;
    setMoreFailed(false);
    // A re-read of page 1 still on its way would drop the rows added here.
    discard();
    try {
      const page = await load(session, asked);
      // The rows as they are now: an appeal or a re-read may have ended meanwhile. After a re-read another page may be next.
      setData((now) =>
        now?.next === asked ? { items: [...now.items, ...page.items.filter((item) => !now.items.some((row) => row.id === item.id))], next: page.next } : now,
      );
    } catch (error) {
      askConsentIfRequired(error);
      setMoreFailed(true);
    }
    loading.current = false;
  };

  return (
    <View>
      {data.items.length === 0 ? <Text style={[styles.meta, styles.pad]}>{MY_REPORTS.empty}</Text> : null}
      {data.items.map((report, index) => (
        <Ticket
          key={report.id}
          report={report}
          titleRef={report.id === sentId ? sentTitle : undefined}
          divided={index > 0}
          onAppeal={() => {
            // Cleared: the same sentence again would not be read out.
            setNotice(null);
            setSentId(null);
            setAppealing(report);
          }}
        />
      ))}
      {notice ? (
        <Text style={[styles.meta, styles.pad]}>
          {notice}
        </Text>
      ) : null}
      {moreFailed ? (
        <View style={styles.pad}>
          <ErrorAlert message={MY_REPORTS.moreFailed} />
        </View>
      ) : null}
      {data.next !== null ? (
        <View style={styles.pad}>
          <Button label={MY_REPORTS.more} size="md" variant="outline" onPress={() => void more()} />
        </View>
      ) : null}
      <Dialog
        typesAtEnd
        open={appealing !== null}
        testID="appeal-dialog"
        title={MY_REPORTS.appeal}
        onClose={() => setAppealing(null)}
        onGone={() => focusForScreenReader(sentTitle.current)}
      >
        {appealing ? (
          <AppealForm
            report={appealing}
            onClose={() => setAppealing(null)}
            onAlreadySent={retry}
            onSent={(updated, stillOpen) => {
              discard();
              setData((now) => now && { ...now, items: now.items.map((row) => (row.id === updated.id ? updated : row)) });
              if (stillOpen) {
                setAppealing(null);
                setSentId(updated.id);
              }
              setNotice(MY_REPORTS.appealSent);
            }}
          />
        ) : null}
      </Dialog>
    </View>
  );
}

const chip = ({ color, semantic }: Theme): Record<ReportStatus, { backgroundColor: string; color: string }> => ({
  new: { backgroundColor: color.slate200, color: semantic.textMuted },
  in_progress: { backgroundColor: color.amber100, color: color.amberText },
  resolved: { backgroundColor: color.jade100, color: semantic.textBrand },
  rejected: { backgroundColor: color.slate200, color: semantic.textMuted },
});

function Ticket({ report, titleRef, divided, onAppeal }: { report: MyReport; titleRef?: Ref<ComponentRef<typeof Text>>; divided: boolean; onAppeal: () => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { appeal } = report;
  const status = appeal?.status ?? report.status;
  return (
    <View testID={`report-${report.id}`} style={[styles.ticket, divided && styles.divided]}>
      <View style={styles.head}>
        <Text ref={titleRef} style={styles.title}>{`${REPORT.button} - ${report.targetLabel}`}</Text>
        <Text accessibilityLabel={`Trạng thái: ${STATUS_LABEL[status]}`} style={[styles.chip, chip(theme)[status]]}>
          {STATUS_LABEL[status]}
        </Text>
      </View>
      <Text style={styles.meta}>{`#${report.id} · ${CATEGORY_LABEL[report.category]}`}</Text>
      <Text style={styles.meta}>{`Cập nhật: ${reportWhen(report.updatedAt)}`}</Text>
      <Line term={MY_REPORTS.yourText} text={report.description} />
      <Line term={MY_REPORTS.reply} text={report.reply} answer />
      {appeal ? (
        <>
          <Line term={MY_REPORTS.reason} text={appeal.reason} />
          <Line term={MY_REPORTS.appealReply} text={appeal.reply} answer />
        </>
      ) : report.canAppeal ? (
        <View style={styles.appeal}>
          <Text style={styles.meta}>{MY_REPORTS.disagree}</Text>
          <Button label={MY_REPORTS.appeal} accessibilityLabel={`${MY_REPORTS.appeal} #${report.id}`} size="md" variant="outline" onPress={onAppeal} />
        </View>
      ) : report.closedAt ? (
        <Text style={styles.meta}>{MY_REPORTS.expired}</Text>
      ) : null}
    </View>
  );
}

function Line({ term, text, answer }: { term: string; text: string | null; answer?: boolean }) {
  const styles = useStyles();
  if (!text) return null;
  return (
    <Text style={[styles.text, answer && styles.answer]}>
      <Text style={styles.term}>{`${term}: `}</Text>
      {text}
    </Text>
  );
}

function AppealForm({ report, onClose, onAlreadySent, onSent }: { report: MyReport; onClose: () => void; onAlreadySent: () => void; onSent: (updated: MyReport, stillOpen: boolean) => void }) {
  const session = useSession();
  const [reason, setReason] = useState('');
  const { busy, error, setError, send, stillOpen } = useReportSend(onClose);
  const submit = () => {
    const text = reason.trim();
    if (text === '') {
      setError(MY_REPORTS.reasonMissing);
      return;
    }
    void send(async () => {
      const updated = await requestJson(session, `/content-reports/${report.id}/appeal`, parseReport, { method: 'POST', body: { reason: text } }).catch((failure: unknown) => {
        // Saved by a try whose answer was lost: the row under the dialog is out of date.
        if (failure instanceof ApiError && failure.code === 'CONTENT_REPORT_ALREADY_APPEALED') onAlreadySent();
        throw failure;
      });
      onSent(updated, stillOpen());
    });
  };
  return (
    <>
      <ReportTargetText label={report.targetLabel} />
      <ReportText label={MY_REPORTS.reason} value={reason} onChange={setReason} />
      <ErrorAlert message={error} />
      <ReportActions submit={MY_REPORTS.appeal} busy={busy} onCancel={onClose} onSubmit={submit} />
    </>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  pad: { paddingVertical: space[3], paddingHorizontal: space[4] },
  ticket: { gap: space[1], paddingVertical: space[3], paddingHorizontal: space[4] },
  divided: { borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  // Wraps: at large text the chip goes under the title.
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2] },
  title: { flexShrink: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.md, lineHeight: 21, color: semantic.textStrong },
  chip: { overflow: 'hidden', paddingVertical: 2, paddingHorizontal: space[2], borderRadius: 6, fontFamily: font.sansSemiBold, fontSize: fontSize.sm },
  meta: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  text: { marginTop: space[1], fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  answer: { overflow: 'hidden', padding: space[3], borderRadius: 10, backgroundColor: semantic.surfaceBand },
  term: { fontFamily: font.sansSemiBold },
  appeal: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[3], marginTop: space[2] },
}));
