/**
 * Nội dung trang chủ `/` (Q540). Số từ vựng là số tích luỹ theo chuẩn HSK 3.0
 * (Q5), cấp 7–9 chung một lộ trình (Q3). Dữ liệu tĩnh, không kéo Zod
 * (`client-bundle-guard.spec.ts`).
 */

export type LandingNavItem = {
  /** Neo trong trang hoặc route thật. */
  href: string;
  label: string;
};

export type LandingLevel = {
  code: string;
  words: string;
  stage: string;
};

export type LandingFeature = {
  icon: string;
  title: string;
  text: string;
};

export type LandingStep = {
  title: string;
  text: string;
};

export type LandingFaqItem = {
  question: string;
  answer: string;
};

/** Đích của mọi lời gọi hành động trên trang (đăng ký/đăng nhập). */
export const LANDING_SIGN_UP_HREF = '/sign-up';
export const LANDING_SIGN_IN_HREF = '/sign-in';

/** Ba neo của thanh điều hướng; `id` tương ứng nằm trên phần tử đích thật. */
export const LANDING_NAV: readonly LandingNavItem[] = [
  { href: '#levels', label: 'Lộ trình HSK' },
  { href: '#features', label: 'Tính năng' },
  { href: '#faq', label: 'Câu hỏi thường gặp' },
];

export const LANDING_HERO = {
  tag: 'Học tiếng Trung theo chuẩn HSK 3.0',
  title: 'Con đường chinh phục tiếng Trung',
  /** Ba dòng hiện lần lượt; ghép lại đúng bằng `title`. */
  lines: ['Con đường', 'chinh phục', 'tiếng Trung'],
  /** Dòng kết khi cuộn hết hero ghim: chữ của bước 4 (`LANDING_STEPS`). */
  closing: ['Đi lần lượt', 'từng bài trong lộ trình.'],
  chips: ['HSK 3.0', '9 cấp', 'Pinyin', 'Thanh điệu'],
  hanzi: '汉路',
  pinyin: 'Hàn lù',
  lead: 'Chọn cấp HSK mục tiêu, nhận kế hoạch học mỗi ngày và đi qua từng bài từ vựng, ngữ pháp, luyện tập theo một lộ trình rõ ràng.',
} as const;

export const LANDING_STATS = [
  { value: '9', label: 'cấp theo chuẩn HSK 3.0' },
  { value: '11.092', label: 'từ vựng tới hết cấp 9 (khoảng)' },
  { value: '10–30', label: 'phút học mỗi ngày, bạn tự chọn' },
] as const;

export const LANDING_LEVELS: readonly LandingLevel[] = [
  { code: 'HSK 1', words: '~ 500 từ vựng', stage: 'Sơ cấp' },
  { code: 'HSK 2', words: '~ 1.272 từ vựng', stage: 'Sơ cấp' },
  { code: 'HSK 3', words: '~ 2.245 từ vựng', stage: 'Sơ cấp' },
  { code: 'HSK 4', words: '~ 3.245 từ vựng', stage: 'Trung cấp' },
  { code: 'HSK 5', words: '~ 4.316 từ vựng', stage: 'Trung cấp' },
  { code: 'HSK 6', words: '~ 5.456 từ vựng', stage: 'Trung cấp' },
  {
    code: 'HSK 7–9',
    words: '~ 11.092 từ vựng',
    stage: 'Cao cấp · một lộ trình chung cho cấp 7, 8 và 9',
  },
];

export const LANDING_FEATURES: readonly LandingFeature[] = [
  {
    icon: 'target',
    title: 'Lộ trình theo mục tiêu',
    text: 'Chọn cấp HSK và số phút mỗi ngày, bài học mở lần lượt theo cấp.',
  },
  {
    icon: 'book-open',
    title: 'Bài học',
    text: 'Mỗi bài gồm từ vựng, ngữ pháp và luyện tập.',
  },
  {
    icon: 'search',
    title: 'Từ điển',
    text: 'Tra chữ Hán, pinyin hoặc nghĩa tiếng Việt, lưu từ để ôn.',
  },
  {
    icon: 'clipboard-check',
    title: 'Luyện tập',
    text: 'Chọn đáp án, nghe và chọn, sắp xếp câu sau mỗi bài để nhớ từ và ngữ pháp vừa học.',
  },
  {
    icon: 'layers',
    title: 'Ôn tập',
    text: 'Ôn từ bằng flashcard theo thuật toán SM-2, lịch ôn tự xếp theo mức bạn nhớ.',
  },
  {
    icon: 'mic',
    title: 'Phát âm',
    text: 'Mở một từ trong Từ điển, bấm micro để chấm thanh điệu.',
  },
  {
    icon: 'trophy',
    title: 'Thi thử HSK',
    text: 'Làm đề thi thử theo cấp, bài làm tự lưu, chấm điểm và xem lời giải từng câu.',
  },
];

/** Q393: chat AI tắt mặc định, chỉ mở theo tài khoản; không ghi là đã có. */
export const LANDING_TRIAL: LandingFeature = {
  icon: 'sparkles',
  title: 'Trợ lý AI',
  text: 'Hỏi về từ vựng, ngữ pháp trong bài học. Hiện chỉ mở cho tài khoản được cấp quyền.',
};

/** Thẻ demo: mỗi từ đi qua chữ Hán, pinyin, nghĩa rồi câu ví dụ. */
export const LANDING_DEMO = [
  {
    hanzi: '学习',
    pinyin: 'xuéxí',
    meaning: 'học, học tập',
    example: '我学习中文。',
    exampleVi: 'Tôi học tiếng Trung.',
  },
  {
    hanzi: '朋友',
    pinyin: 'péngyou',
    meaning: 'bạn, bạn bè',
    example: '他是我的朋友。',
    exampleVi: 'Anh ấy là bạn của tôi.',
  },
  {
    hanzi: '喜欢',
    pinyin: 'xǐhuan',
    meaning: 'thích',
    example: '我喜欢喝茶。',
    exampleVi: 'Tôi thích uống trà.',
  },
] as const;

export const LANDING_STEPS: readonly LandingStep[] = [
  { title: 'Đăng ký', text: 'Tạo tài khoản bằng email.' },
  {
    title: 'Chọn khoá học',
    text: 'Theo chủ đề (chọn thêm cấp HSK và lý do học) hoặc theo giáo trình.',
  },
  { title: 'Nhận kế hoạch', text: 'Số phút mỗi ngày và giờ học phù hợp.' },
  { title: 'Học mỗi ngày', text: 'Đi lần lượt từng bài trong lộ trình.' },
];

export const LANDING_FAQ: readonly LandingFaqItem[] = [
  {
    question: 'Hán Lộ dạy theo chuẩn nào?',
    answer:
      'Theo chuẩn HSK 3.0 với chín cấp. Cấp 1 tới 6 có lộ trình riêng; cấp 7, 8 và 9 học chung một lộ trình HSK 7–9.',
  },
  {
    question: 'Tôi chưa biết tiếng Trung, có học được không?',
    answer:
      'Được. Sau khi đăng ký, bạn chọn khoá học; bài đầu tiên của mỗi cấp luôn mở để bạn bắt đầu.',
  },
  {
    question: 'Bài học được mở như thế nào?',
    answer:
      'Trong mỗi cấp, bài sau mở khi bạn hoàn thành bài liền trước. Bài đã học dở không bao giờ bị khoá lại.',
  },
  {
    question: 'Mỗi ngày nên học bao lâu?',
    answer: 'Bạn chọn 10, 15 hoặc 30 phút mỗi ngày khi lập kế hoạch.',
  },
  {
    question: 'Tôi có dùng được Trợ lý AI không?',
    answer:
      'Trợ lý AI đang thử nghiệm và mặc định tắt, chỉ mở cho tài khoản được cấp quyền. Các tính năng còn lại trên trang này không cần Trợ lý AI.',
  },
];
