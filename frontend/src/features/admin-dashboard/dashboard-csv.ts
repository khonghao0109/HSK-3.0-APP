import type { Dashboard } from './dashboard-contract';
import { SCORE_BUCKET_LABEL, SKILL_LABEL } from './dashboard-values';

type Cell = string | number | null;

/**
 * Một ô CSV. Ô chữ mở đầu bằng = + - @ bị Excel hiểu là công thức nên thêm
 * dấu nháy đơn (tên hàng đợi job là dữ liệu từ hệ thống khác).
 */
function cell(value: Cell): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const text = /^[=+\-@\t\r]/u.test(value) ? `'${value}` : value;
  return /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/**
 * "Xuất báo cáo": đúng các số của trang, không có bảng hoạt động (tên người
 * học). Tỷ lệ là số 0–1, điểm theo thang 100. BOM để Excel đọc đúng dấu.
 */
export function dashboardCsv(data: Dashboard): string {
  const { range, learners, previousLearners, exams, previousExams } = data;
  const both = (
    label: string,
    key: keyof Dashboard['learners'],
  ): [string, string, Cell, Cell] => [
    'Người học',
    label,
    learners[key],
    previousLearners[key],
  ];
  const rows: Cell[][] = [
    [
      'Nhóm',
      'Chỉ số',
      `${range.from} đến ${range.to}`,
      `Kỳ trước: ${range.previousFrom} đến ${range.previousTo}`,
    ],
    both('Người học đang hoạt động', 'activeLearners'),
    both('Đăng ký mới', 'signups'),
    both('Đã tạo lộ trình', 'onboarded'),
    both('Đủ 7 ngày sau đăng ký', 'activationEligible'),
    both('Kích hoạt trong 7 ngày', 'activated'),
    both('Tỷ lệ kích hoạt', 'activationRate'),
    both('Bài học đã bắt đầu', 'lessonsStarted'),
    both('Bài học đã hoàn thành', 'lessonsCompleted'),
    both('Tỷ lệ hoàn thành bài học', 'lessonCompletionRate'),
    both('Người học có hoàn thành bài', 'completingLearners'),
    ['Bài thi', 'Bài đã chấm', exams.submissions, previousExams.submissions],
    [
      'Bài thi',
      'Điểm trung bình (thang 100)',
      exams.averageScore,
      previousExams.averageScore,
    ],
    ...data.scoreDistribution.map((row): Cell[] => [
      'Phân bố điểm',
      SCORE_BUCKET_LABEL[row.bucket],
      row.count,
      null,
    ]),
    ...data.skills.map((row): Cell[] => [
      'Tỷ lệ đúng theo kỹ năng',
      SKILL_LABEL[row.skill],
      row.correctRate,
      null,
    ]),
    ...data.content.words.flatMap((row): Cell[][] => [
      ['Từ đã xuất bản', row.levelCode, row.total, null],
      ['Từ thiếu nghĩa tiếng Việt', row.levelCode, row.missingVi, null],
    ]),
    ['Nội dung', 'Bài học nháp', data.content.lessons.draft, null],
    ['Nội dung', 'Bài học đã xuất bản', data.content.lessons.published, null],
    ['Nội dung', 'Bài tập nháp', data.content.exercises.draft, null],
    ['Nội dung', 'Bài tập đã xuất bản', data.content.exercises.published, null],
    [
      'Nội dung',
      'Câu nghe thiếu audio',
      data.content.listeningQuestionsWithoutAudio,
      null,
    ],
    ['Nội dung', 'Lần nhập dữ liệu lỗi', data.content.failedImports, null],
    ['Nội dung', 'Lịch xuất bản lỗi', data.content.failedSchedules, null],
    ['Vận hành', 'Media xử lý bị kẹt', data.operations.stuckMedia, null],
    ['Vận hành', 'Media chờ dọn', data.operations.mediaCleanupRequired, null],
    ...data.operations.failedJobs.map((row): Cell[] => [
      'Job nền lỗi',
      row.name,
      row.count,
      null,
    ]),
    ...data.operations.reminderEmails.map((row): Cell[] => [
      'Email nhắc học',
      row.date,
      row.count,
      null,
    ]),
    [
      'Vận hành',
      'Lượt tắt nhắc học từ email',
      data.operations.reminderOptOuts,
      null,
    ],
    [
      'Vận hành',
      'Báo lỗi nội dung quá hạn',
      data.operations.overdueContentReports,
      null,
    ],
  ];
  return `﻿${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
