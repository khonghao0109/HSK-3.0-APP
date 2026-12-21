/** The month and the latest sessions (review-calendar.html; content as the web: Q268, Q270, Q276). */
import { Text, View } from 'react-native';

import type { ReviewOverview } from '../api/review-contract';
import { calendarLevel, calendarWeeks, dayLabel, monthLabel, sessionDate } from '../review/review-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, space } from '../theme/tokens';

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function ReviewCalendar({ overview }: { overview: ReviewOverview }) {
  const styles = useStyles();
  const { reviewHeat } = useTheme();
  const first = overview.calendar[0]?.date ?? '';
  const month = Number(first.slice(5, 7));
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.h2}>
          Lịch ôn tập
        </Text>
        <Text style={styles.month}>{first ? monthLabel(first) : ''}</Text>
      </View>
      <View style={styles.week} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEKDAYS.map((day) => (
          <Text key={day} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>
      {calendarWeeks(overview.calendar).map((week, row) => (
        <View key={row} style={styles.week}>
          {week.map((cell, column) => {
            const level = cell.out ? 0 : calendarLevel(cell.reviewed);
            return (
              <View
                key={column}
                style={styles.cell}
                accessible={!cell.out}
                accessibilityLabel={cell.out ? undefined : dayLabel(cell.day, month, cell.reviewed)}
                importantForAccessibility={cell.out ? 'no-hide-descendants' : 'yes'}
                accessibilityElementsHidden={cell.out}
              >
                <View style={[styles.day, { backgroundColor: reviewHeat[level] }]}>
                  <Text maxFontSizeMultiplier={1.3} style={[styles.dayText, cell.out && styles.out, level >= 5 && styles.onDark]}>
                    {cell.day}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
      <View style={styles.legend} accessible accessibilityLabel="Chú giải: màu càng đậm, càng ôn nhiều thẻ">
        <Text style={styles.legendText}>Ít</Text>
        {[1, 2, 3, 4, 5].map((level) => (
          <View key={level} style={[styles.swatch, { backgroundColor: reviewHeat[level] }]} />
        ))}
        <Text style={styles.legendText}>Nhiều</Text>
      </View>
    </View>
  );
}

export function ReviewHistory({ overview }: { overview: ReviewOverview }) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.h2}>
        Lịch sử ôn tập
      </Text>
      {overview.recentSessions.length === 0 ? (
        <Text style={styles.fine}>Chưa có phiên ôn nào trong 30 ngày qua.</Text>
      ) : (
        <>
          <View style={styles.row} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {['Ngày', 'Số thẻ', 'Đúng'].map((title) => (
              <Text key={title} style={[styles.column, styles.columnTitle]}>
                {title}
              </Text>
            ))}
          </View>
          {overview.recentSessions.map((session) => {
            const date = sessionDate(session.completedAt, overview.timezone);
            const right = session.retentionPercent === null ? '—' : `${session.retentionPercent}%`;
            return (
              <View key={session.sessionId} accessible accessibilityLabel={`Ngày ${date}, ${session.reviewedCount} thẻ, đúng ${right}`} style={[styles.row, styles.ruled]}>
                <Text style={styles.column}>{date}</Text>
                <Text style={styles.column}>{`${session.reviewedCount} thẻ`}</Text>
                <Text style={styles.column}>{right}</Text>
              </View>
            );
          })}
        </>
      )}
      <Text style={styles.fine}>Lịch sử lưu 30 ngày gần nhất; bảng hiện 5 phiên mới nhất.</Text>
    </View>
  );
}

const useStyles = makeStyles(({ m03, semantic }) => ({
  card: { gap: space[1], padding: space[3], borderWidth: 1, borderColor: m03.lineSoft, borderRadius: 10, backgroundColor: semantic.surfaceCard },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  h2: { fontFamily: font.sansSemiBold, fontSize: 13, color: m03.ink },
  month: { fontFamily: font.sansMedium, fontSize: 12, color: m03.ink },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontFamily: font.sansMedium, fontSize: 11, color: semantic.textMuted },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 2 },
  day: { minWidth: 24, minHeight: 24, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  dayText: { fontFamily: font.sansMedium, fontSize: 11, color: m03.ink },
  // Q93: the mockup's #b9bbc2 is under 4.5:1.
  out: { color: semantic.textMuted },
  onDark: { color: semantic.onAction },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingTop: space[1] },
  legendText: { fontFamily: font.sans, fontSize: 11, color: semantic.textMuted },
  swatch: { width: 11, height: 11, borderRadius: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 36 },
  ruled: { borderTopWidth: 1, borderTopColor: m03.lineSoft },
  column: { flex: 1, fontFamily: font.sans, fontSize: 13, color: m03.ink },
  columnTitle: { fontFamily: font.sansSemiBold, color: semantic.textMuted },
  fine: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
}));
