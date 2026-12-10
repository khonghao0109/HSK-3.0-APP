# UI-UP Pha 0: đề xuất nâng cấp giao diện (Q422, Q423)

Nền `macdev` `8841148`. Đi kèm báo cáo audit `README.md` cùng thư mục. Mọi giá trị dưới đây là **đề xuất**, chưa có dòng code sản phẩm nào đổi. Thứ tự ưu tiên khi mâu thuẫn: quyết định PO (Q) → mockup `docs/ui_reference` → tiêu chuẩn (WCAG 2.2 AA, Material 3, Apple HIG, ADR-008 §3) → gợi ý của skill.

Phạm vi Q422 giữ nguyên: thương hiệu Hán Lộ (navy, jade, giấy kem, Noto Serif cho tiêu đề và chữ Hán), logo, tính năng, thứ tự khối theo mockup. Không thêm Tailwind, shadcn (ADR-008 §3) và không thêm thư viện animation cho web (Q423, prompt Pha 0: "CSS keyframes/transition, không thêm dependency").

## 1. Token

### 1.1 Hiện trạng

Web người học đã có ba lớp trong `frontend/src/app/(learner)/learner.css:3-220`: primitive (`--navy-*`, `--jade-*`, `--cream-*`, `--stone-*`…), semantic (`--surface-*`, `--text-*`, `--border-*`, `--action-*`, `--status-*`) và component (`--btn-height`, `--input-height`, `--appbar-height`…). Thang khoảng cách `--sp-1…12` (bội 4px), thang chữ `--fs-xs…display`, bo góc `--r-sm…xl`, `--r-pill`, thời lượng `--dur-fast` 150ms và `--dur` 200ms, bóng `--shadow-card`, `--shadow-float`. Admin có bộ `--adm-*` riêng trong `frontend/src/app/admin/admin.css:14-96` nhưng chỉ có primitive và vài biến chức năng: không có lớp semantic chữ/bề mặt, không có token bóng (bóng viết thẳng `rgb(16 24 40 / 4%)` ở `admin.css:487`, `admin.css:1004`).

Còn thiếu:

| Thiếu | Hệ quả thấy được | Đề xuất |
| --- | --- | --- |
| Token easing | Mỗi hiệu ứng tự ghi `ease-out` (`learner.css:649`, `learner.css:3278`) hoặc bezier riêng (`learner-web.css:103`) | `--ease-*` dưới đây |
| Thời lượng chuyển cảnh, ăn mừng | Chỉ có 150/200ms; `done-rise` ghi thẳng 360ms | `--dur-slow`, `--dur-celebrate` |
| Thang elevation | Hai bóng người học, bóng admin viết thẳng, màn admin và người học lệch nhau | `--elev-0…3` |
| Bề mặt phủ, skeleton | Mỗi hộp thoại tự đặt `::backdrop`; người học chưa có skeleton | `--surface-overlay`, `--surface-skeleton` |
| Semantic cho đúng/sai | Token theo màn (`--ex-right-bg`, `--ex-wrong-text`…) không dùng lại được ở ôn tập, thi | `--feedback-ok-*`, `--feedback-wrong-*` |

### 1.2 Token đề xuất (chỉ CSS variables, đặt trong khối token đã có)

Primitive mới (người học và admin cùng giá trị; admin thêm tiền tố `--adm-`):

```css
/* Thời lượng (Material 3 "short/medium", m3.material.io/styles/motion/easing-and-duration) */
--dur-instant: 100ms;   /* nhấn nút, đổi icon */
--dur-fast: 150ms;      /* đã có */
--dur: 200ms;           /* đã có: phản hồi, toast, thẻ */
--dur-slow: 300ms;      /* chuyển cảnh, hộp thoại, lật thẻ, thanh tiến độ */
--dur-celebrate: 900ms; /* hoàn thành bài và đơn vị (Q430), tối đa, chạy một lần */
--stagger-step: 20ms;   /* khoảng cách giữa các thẻ xuất hiện, tối đa 6 thẻ: cả lượt ≤ 300ms */
--rise: 8px;            /* quãng trượt khi xuất hiện (đã dùng ở done-rise, toast-in) */

/* Easing (Material 3 standard/emphasized; vào giảm tốc, ra tăng tốc). Tên tránh trùng từ khoá CSS `ease-out`/`ease-in` */
--ease-standard: cubic-bezier(0.2, 0, 0, 1);
--ease-decelerate: cubic-bezier(0, 0, 0, 1);          /* standard decelerate: vào */
--ease-accelerate: cubic-bezier(0.3, 0, 1, 1);         /* standard accelerate: ra */
--ease-emphasized-decelerate: cubic-bezier(0.05, 0.7, 0.1, 1); /* màn hoàn thành, hộp thoại */

/* Elevation */
--elev-0: none;
--elev-1: 0 1px 2px rgb(20 24 43 / 4%), 0 4px 14px rgb(20 24 43 / 5%); /* giá trị hiện tại của --shadow-card */
--elev-2: 0 2px 4px rgb(20 24 43 / 6%), 0 8px 24px rgb(20 24 43 / 8%);  /* thẻ đang hover/nhấc */
--elev-3: 0 10px 30px rgb(11 28 70 / 16%);                               /* giá trị hiện tại của --shadow-float: hộp thoại, toast */

/* Màu cho đúng/sai và lớp phủ: chuyển các giá trị đang nằm ở token theo màn (`--ex-*`) lên lớp primitive */
--green-50: #eef8f3;        /* hiện là --ex-right-bg */
--green-600: #2f9c7f;       /* hiện là --ex-right-border */
--green-800: #0f6b4c;       /* hiện là --ex-ok-text */
--red-200: #f6c9c4;         /* hiện là --ex-wrong-border, --alert-error-border */
--red-800: #b3261e;         /* hiện là --ex-wrong-text */
--navy-950-a40: rgb(7 20 48 / 40%); /* lớp phủ, cùng giá trị --adm-backdrop-bg */
```

Semantic mới (chỉ trỏ về primitive):

```css
--surface-raised: var(--paper);
--surface-overlay: var(--navy-950-a40);     /* dùng chung cho mọi ::backdrop */
--surface-skeleton: var(--cream-200);       /* đứng yên khi giảm chuyển động, như mockup state-loading */
--feedback-ok-bg: var(--green-50);
--feedback-ok-border: var(--green-600);
--feedback-ok-text: var(--green-800);
--feedback-wrong-bg: var(--red-100);
--feedback-wrong-border: var(--red-200);
--feedback-wrong-text: var(--red-800);
--radius-control: var(--r-md);
--radius-card: var(--r-lg);
--radius-sheet: var(--r-xl);
--shadow-card: var(--elev-1);   /* tên cũ thành bí danh trong pha 1, xoá ở pha 2 khi CSS đã đổi sang --elev-* */
--shadow-float: var(--elev-3);
/* --ex-right-bg, --ex-ok-text, --ex-wrong-text…: thành bí danh của --feedback-* rồi xoá dần (W-30) */
```

Component mới (chỉ tạo khi pha code cần đến):

```css
--card-elev: var(--elev-1);
--card-elev-hover: var(--elev-2);   /* hiệu ứng nhấc thẻ: opacity của ::after mang --elev-2, không animate box-shadow */
--dialog-enter: var(--dur-slow) var(--ease-emphasized-decelerate);
--dialog-exit: var(--dur-fast) var(--ease-accelerate);
--feedback-enter: var(--dur) var(--ease-decelerate);
--progress-fill: var(--dur-slow) var(--ease-decelerate);
```

Quy tắc dùng: CSS thành phần chỉ đọc semantic/component, không đọc primitive; không viết hex ngoài khối token (giữ số đo `scan.mjs`).

### 1.3 Đối chiếu token web ↔ hằng số mobile

Mobile `mobile/src/theme/tokens.ts` khớp web ở primitive màu chính, thang khoảng cách, bo góc và cỡ chữ; còn thiếu màu, bóng và chuyển động, và lệch ở kích thước nút. Bảng đầy đủ từng giá trị: `~/hsk-evidence/ui-upgrade-0/mobile-audit.md` §4.

| Nhóm | Web | Mobile hiện tại | Khớp? | Đề xuất cho mobile (hằng số cùng tên ý nghĩa) |
| --- | --- | --- | --- | --- |
| Navy, jade 800/700/600/200/100/50, cream 50/100, sand, stone, red, amber, blue-600, slate-200 | `learner.css:5-57` | `color.*` `tokens.ts:5-35` | khớp | giữ |
| navy-950/850/800/700, jade-500, jade-25, cream-200, ink-900, cinnabar 500/700/100, orange, blue-100, violet, slate 50/100/300/500/700 | có | thiếu; một số viết thẳng trong màn (202 hex ở 54 file, MB-10) | thiếu | thêm vào `color` rồi thay hex viết thẳng |
| Đúng/sai | `--ex-ok-text`, `--ex-wrong-text`, `--ex-right-*` (`learner.css:109-124`) | viết thẳng ở `ui/feedback-card.tsx:32-37` | giá trị khớp, thiếu token | `semantic.feedbackOk*`, `semantic.feedbackWrong*` |
| Nút chính | `--action-primary` = jade-600 (`learner.css:157`) | `actionPrimary` = jade-800 (`tokens.ts:48`, Q74) | **lệch** | web theo mobile (Q428) |
| Chữ nhấn | `--text-danger` red-700 | thiếu (7 đỏ khác nhau) | thiếu | `semantic.textDanger` |
| Khoảng cách | `--sp-1…12` | `space[1…12]` | khớp | giữ |
| Bo góc | `--r-sm…xl`, `--r-pill` | `radius.*` | khớp; nút/ô nhập dùng 10 thay vì 12 | `radius.md` cho nút và ô nhập (MB-17) |
| Cỡ chữ | `--fs-xs…2xl`, `--fs-3xl`, `--fs-display` | `fontSize.xs…xxl` | khớp tới 28; thiếu 36, 56 | thêm `xxxl: 36`, `display: 56` |
| Nút, ô nhập | `--btn-height`, `--input-height` 52 | 50 viết thẳng | **lệch** | `size.control = 52` (MB-18) |
| Thanh tab | `--tabbar-height` 54 | 56 viết thẳng | lệch 2 | `size.tabBar = 54` |
| Bóng | `--shadow-card`, `--shadow-float` (→ `--elev-1`, `--elev-3`) | không có, 7 chỗ tự viết (MB-13) | thiếu | `elevation.e1 = { shadowColor: '#14182b', shadowOpacity: 0.05, shadowRadius: 7, shadowOffset: { width: 0, height: 4 }, elevation: 2 }`; `e2` (độ mờ 0,08, bán kính 12, `elevation: 4`), `e3` (độ mờ 0,16, bán kính 15, `elevation: 8`), xấp xỉ `--elev-1…3` vì RN không có bóng nhiều lớp |
| Thời lượng | `--dur-fast` 150, `--dur` 200 (+ đề xuất `--dur-instant` 100, `--dur-slow` 300, `--dur-celebrate` 900, `--stagger-step` 20) | không có (500, 700, 75/150, 450, 2400 viết thẳng) | thiếu | `motion.instant 100, fast 150, base 200, slow 300, celebrate 900, stagger 20` |
| Easing | đề xuất `--ease-standard/decelerate/accelerate/emphasized-decelerate` | `Easing.inOut(Easing.ease)` | thiếu | `Easing.bezier(0.2, 0, 0, 1)`, `Easing.bezier(0, 0, 0, 1)`, `Easing.bezier(0.3, 0, 1, 1)`, `Easing.bezier(0.05, 0.7, 0.1, 1)` (cùng giá trị cubic-bezier) |
| Focus | `--focus-ring` 3px jade-700 | `semantic.focus` jade-700 | khớp màu | giữ |
| Font | Inter 400/500/600, Noto Serif 600, Noto Serif SC | Inter 400–700, Noto Serif 700, Noto Serif SC 500; 9 kiểu chữ thiếu `fontFamily` (MB-03) | lệch độ đậm | mobile dùng tối đa 600 cho chữ Latin như web (unslop T2) |

## 2. Đặc tả chuyển động (Q423)

### 2.1 Nguyên tắc

- Chỉ animate `transform` và `opacity`. Không animate `width`, `height`, `top/left`, `margin`, `box-shadow`, `background-position` (hiện còn: thanh tiến độ `learner.css:1609` `transition: width`; xem README).
- Vào dùng easing giảm tốc, ra dùng easing tăng tốc, ra nhanh hơn vào (Material 3: emphasized/standard decelerate khi vào, accelerate khi ra).
- Phản hồi nhỏ 100–200ms; chuyển cảnh 200–300ms (Material 3 "short" 50–200ms, "medium" 250–400ms); ăn mừng ≤ 900ms, một lần, không chặn thao tác.
- Mỗi màn tối đa 1–2 phần tử có hiệu ứng cùng lúc; không lặp vô hạn trừ skeleton đang tải; không nhấp nháy > 3 lần/giây (WCAG 2.3.1).
- Thông tin không chỉ nằm trong chuyển động (Apple HIG, Motion): đúng/sai luôn có icon + chữ; hoàn thành luôn có tiêu đề + điểm.
- **Giảm chuyển động tắt hết** (Q423; dùng kỹ thuật C39 của WCAG 2.3.3, tiêu chí này là AAA nên căn cứ bắt buộc là Q423). Web: mỗi khoảnh khắc khai báo trong `@media (prefers-reduced-motion: no-preference)`, nên khi người dùng bật giảm chuyển động thì không có keyframes nào được gắn; quy tắc toàn cục hiện có (`learner.css:245-256`, `styles.css:263`; admin chỉ tắt skeleton ở `admin.css:966`) giữ làm lưới an toàn và thêm `animation-delay: 0ms !important` (W-26); e2e `learner-a11y.spec.ts:818` "no animation or transition over 0.01s" phải tiếp tục xanh. Mobile: một hook chung `useReducedMotion()` đọc `AccessibilityInfo.isReduceMotionEnabled()` khi mở app và nghe sự kiện `reduceMotionChanged`; khi `true` thì gán thẳng giá trị cuối cho `Animated.Value`, không gọi `Animated.timing` (Apple HIG Accessibility: giảm chuyển động tự động, thay trượt bằng hiện thẳng).
- CSP chặn thuộc tính `style` inline ở trang người học (learner-ui-decisions, mục "Không dùng inline style"), nên độ trễ stagger viết bằng `:nth-child(1…6)` × `--stagger-step`, không gắn `style="--i: n"`.

Nguồn chính thức: Material 3 [Easing and duration](https://m3.material.io/styles/motion/easing-and-duration/tokens-specs) (thời lượng short 50–200ms, medium 250–400ms; standard và emphasized decelerate/accelerate); Apple HIG [Motion](https://developer.apple.com/design/human-interface-guidelines/motion) và [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility) (không để chuyển động là kênh thông tin duy nhất; khi Reduce Motion bật thì bớt hiệu ứng tự động, thay trượt bằng hiện dần hoặc hiện thẳng); W3C [Understanding 2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) và kỹ thuật [C39](https://www.w3.org/WAI/WCAG22/Techniques/css/C39) (`prefers-reduced-motion`); React Native [AccessibilityInfo](https://reactnative.dev/docs/accessibilityinfo) (`isReduceMotionEnabled`). Các trang này đọc qua kết quả tìm kiếm, chưa mở toàn văn (README §9).

### 2.2 Từng khoảnh khắc

| Khoảnh khắc | Thuộc tính | Thời lượng | Easing | Web (CSS, không dependency) | Mobile (`Animated`, `useNativeDriver: true`) | Khi giảm chuyển động |
| --- | --- | --- | --- | --- | --- | --- |
| Vào trang | `opacity` 0→1, `translateY(var(--rise))`→0 trên vùng nội dung chính (không chạy trên thanh bên, thanh trên) | `--dur` 200ms | `--ease-decelerate` | `@keyframes page-in` gắn vào phần tử gốc của mỗi `page.tsx` (App Router dựng lại phân đoạn trang khi điều hướng, layout giữ nguyên) | `Animated.parallel` opacity + translateY khi màn được focus (`useFocusEffect`); chuyển màn của stack giữ animation hệ điều hành | Không chạy; nội dung hiện ngay |
| Thẻ xuất hiện (lưới Khám phá, danh sách bài, khoá học, hội thoại) | `opacity`, `translateY(var(--rise))` | `--dur` mỗi thẻ, trễ 20ms × vị trí, tối đa 6 thẻ (thẻ thứ 7 trở đi cùng lúc với thẻ 6), cả lượt ≤ 300ms | `--ease-decelerate` | `.stagger > :nth-child(-n+6)` đặt `animation-delay: calc(var(--stagger-step) * (n - 1))` | `Animated.stagger(20, …)` trên tối đa 6 phần tử đầu | Không chạy |
| Đúng | Khối phản hồi trượt lên `translateY(var(--rise))`→0 + `opacity`; icon ✓ `scale(0.9)`→1 | 200ms; icon 150ms trễ 50ms | `--ease-decelerate` | Mở rộng `ex-pop` hiện có (`learner.css:3281`) | Cùng giá trị | Khối hiện ngay; icon và chữ "Chính xác" vẫn có |
| Sai | Khối phản hồi như trên; lựa chọn sai rung ngang `translateX(±4px)` 2 nhịp | 200ms; rung 200ms một lần (4 điểm đổi hướng; không đổi độ sáng nên không tính nhấp nháy 2.3.1) | `--ease-decelerate` | Dùng lại `mt-shake` (`learner.css:3700`), giảm biên độ 6→4px | `Animated.sequence` 4 bước translateX | Không rung, khối hiện ngay; icon ✕ + chữ "Chưa đúng" vẫn có |
| Thanh tiến độ | `transform: scaleX(var(--value-ratio))`, `transform-origin: left` thay cho `width` | `--dur-slow` 300ms | `--ease-decelerate` | Mỗi lớp `.pct-N` (đang đặt `--value: N%`) thêm `--value-ratio: calc(N / 100)`, ví dụ `.pct-5` → 0.05, `.pct-40` → 0.4, `.pct-100` → 1; phần tử fill rộng 100% | `scaleX` trên `Animated.View` rộng 100% (native driver không chạy được `width`) | Đặt thẳng giá trị cuối |
| Lật flashcard | `transform: rotateY(0→180deg)` trên khung thẻ, `backface-visibility: hidden` hai mặt, `perspective: 1000px` ở cha | `--dur-slow` 300ms | `--ease-decelerate` | Hiện hai mặt đang bật tắt bằng `[hidden]` (`learner.css:8551`): đổi thành hai mặt chồng nhau, chỉ mặt đang hiện nhận focus và được đọc (`aria-hidden`, `inert` cho mặt sau) | `rotateY` với `backfaceVisibility: 'hidden'` | Đổi mặt tức thì như hiện nay |
| Mở hộp thoại | Nền phủ `opacity` 0→1; hộp `opacity` + `scale(0.96)`→1 | 300ms vào; 150ms ra | Vào `--ease-emphasized-decelerate`, ra `--ease-accelerate` | `dialog[open]` + `::backdrop` keyframes. Khi đóng: nếu `matchMedia('(prefers-reduced-motion: reduce)').matches` hoặc `dialog.getAnimations().length === 0` sau khi thêm lớp `is-closing` thì gọi `close()` ngay (không có keyframes nên sẽ không có `animationend`); ngược lại gọi `close()` ở `animationend`, kèm `setTimeout` dự phòng bằng thời lượng ra + 50ms, gọi `close()` một lần duy nhất | `Modal` với `Animated` riêng (không dùng `animationType="slide"` của RN vì không tắt theo cài đặt) | Mở/đóng tức thì |
| Toast | `translateY(var(--rise))`→0 + `opacity` vào; `opacity` ra | 200ms vào, 150ms ra | `--ease-decelerate` / `--ease-accelerate` | Dùng lại `toast-in` (`learner.css:652`), thêm `toast-out` | `Animated.timing` cùng giá trị | Hiện/ẩn tức thì; thời gian hiển thị không đổi |
| Hoàn thành bài và đơn vị bài (ăn mừng ngắn, thay một phần Q343; Q430). Tổng kết phiên ôn chỉ có `done-rise` hiện dần như hiện nay (Q394 không pháo giấy) | Huy chương `scale(0.85)`→1 + `opacity`; 10–12 chấm nhỏ (span `aria-hidden`, màu jade-500, jade-200, cream-200 và một chấm cinnabar-600) bay từ tâm ra `translate(x, y)` + `opacity` 1→0; điểm số hiện bằng `opacity` (không đếm số chạy) | Huy chương 300ms; chấm 700ms trễ 150ms; tổng ≤ 900ms | Huy chương `--ease-emphasized-decelerate`; chấm `--ease-decelerate` | Một khối `@keyframes` cho mỗi hướng, vị trí chấm cố định trong CSS (`:nth-child`), `pointer-events: none`; nút "Bài tiếp theo" bấm được ngay từ khung hình đầu | `Animated.parallel` trên 10–12 `Animated.View` | Không có chấm, không phóng; huy chương và điểm hiện ngay |
| Skeleton đang tải | Dải sáng `translateX(-100%→100%)` trên `::after` | 1200ms lặp khi đang tải | `linear` | Đổi `adm-shimmer` (`admin.css:957-962`, đang chạy `background-position`) sang `transform` trên `::after`; người học thêm skeleton mới (hiện chưa có) | `Animated.loop` translateX | Đứng yên, nền `--surface-skeleton` (như mockup `state-loading`) |
| Nhấn nút, thẻ | `scale(0.98)` khi `:active` | `--dur-instant` 100ms | `--ease-decelerate` | `:active` trên `.btn`, thẻ có link | `Pressable` + `Animated.spring` thay bằng `timing` 100ms | Không co |

### 2.3 View Transitions

**Chưa dùng ở pha 1; chỉ CSS keyframes/transition.** Đã đọc tài liệu Next đi kèm `frontend/node_modules/next/dist/docs/` (`next` 16.4.6):

- `01-app/02-guides/view-transitions.md:50`: "View transitions work in the App Router with no configuration. React 19.3 includes the `<ViewTransition>` component…". React 19.3 đã là bản ổn định (mobile đang dùng `react` 19.3.0, `mobile/package.json:34`); frontend còn `react` 19.2.0 (`frontend/package.json:30`), bản này chưa có `ViewTransition`.
- `01-app/02-guides/upgrading/version-16.md:1272`: cờ `experimental.viewTransition` "removed in 16.3.0", không cần cấu hình.
- `view-transitions.md:53`: "Some animations may behave differently in Safari."
- `view-transitions.md:362-368`: lớp phủ `::view-transition` chặn cú bấm trong lúc chuyển; tài liệu có cách sửa `::view-transition { pointer-events: none; }`, nhưng phần tử có tên chuyển cảnh vẫn không nhận cú bấm trong thời gian chuyển.
- `view-transitions.md:376`: giảm chuyển động phải tự viết.

Lý do chưa dùng ở pha 1: frontend phải nâng `react` lên 19.3 (đổi dependency, ngoài phạm vi pha token); hiệu ứng có giá trị nhất (hiện dần khi Suspense xong) cần `loading.tsx`, mà web người học chưa có file nào (README W-09, làm ở pha 2); Safari chạy khác; vẫn phải tự viết nhánh giảm chuyển động. Xem lại sau pha 2, khi đã có `loading.tsx` và nếu PO duyệt nâng React.

### 2.4 Hiệu năng

- Chỉ `transform`/`opacity` để trình duyệt và `useNativeDriver: true` chạy trên luồng compositor/UI, không tính lại bố cục; mục tiêu 60 fps trên Android tầm thấp.
- `will-change` chỉ đặt trong lúc chạy (qua lớp đang animate), không đặt sẵn trên mọi thẻ.
- Không animate `box-shadow`: hiệu ứng nhấc thẻ đổi `opacity` của một `::after` mang `--elev-2`.
- Màn hoàn thành giới hạn 12 phần tử chuyển động; danh sách giới hạn stagger 6 phần tử.
- Kiểm hiệu năng ở pha mobile bằng bộ đo khung hình của React Native (Perf Monitor) trên emulator Android cấu hình thấp, ghi số khung hình rơi; pha web đo bằng Performance panel của Chrome với CPU throttling 4×.
- Mobile: `react-native-reanimated` **không cần** cho danh sách trên (mọi khoảnh khắc chỉ cần `transform`/`opacity` qua `Animated` + native driver). Chỉ khi PO muốn cử chỉ kéo thẻ theo ngón tay (vuốt flashcard) mới cần; xem Q432.

## 3. Ảnh minh hoạ "hiện tại / đề xuất"

Cách làm như phương án Q341 của unslop: cùng một trang, cùng dữ liệu, chụp hai lần; lần thứ hai chèn CSS bằng Playwright `addStyleTag` (bộ chụp bật `bypassCSP`, CSP và code của ứng dụng không đổi). CSS đề xuất nằm ở `~/hsk-evidence/ui-upgrade-0/harness/proposal/` (`_base.css` dùng chung: `--action-primary` jade-800 theo Q428, viền điều khiển stone-500 theo Q429, thang `--elev-*`). Đây là minh hoạ, chưa phải code; chuyển động không chụp được bằng ảnh tĩnh nên màn hoàn thành bài là một khung hình dừng của hiệu ứng.

| Trang | Ảnh 1440 (thu về 1024) | Ảnh 390 | Đổi gì |
| --- | --- | --- | --- |
| Trang chào | `img/landing-{current,proposed}-desktop-1440.webp` | `img/landing-{current,proposed}-mobile-390.webp` | Nút chính jade-800; ô tính năng một nền trung tính, một màu nhấn jade (theo quy tắc unslop M1 đã áp ở Trang chủ); thẻ dùng `--elev-1` thay viền mảnh |
| Trang chủ | `img/learn-home-{current,proposed}-desktop-1440.webp` | `img/learn-home-{current,proposed}-mobile-390.webp` | Thẻ khoá đang học nhấc một bậc (`--elev-2`) làm tiêu điểm; thẻ thống kê và ô Khám phá dùng `--elev-1` thay viền đậm; ô tra từ viền 3:1 |
| Luyện tập: đúng | `img/lesson-practice-correct-{current,proposed}-desktop-1440.webp` | `img/lesson-practice-correct-{current,proposed}-mobile-390.webp` | Tấm phản hồi nhấc lên, vạch jade trên đỉnh, icon trong đĩa 40px, tiêu đề lớn một bậc, "Tiếp tục" jade-800 |
| Luyện tập: sai | `img/lesson-practice-wrong-{current,proposed}-desktop-1440.webp` | `img/lesson-practice-wrong-{current,proposed}-mobile-390.webp` | Cùng tấm phản hồi với vạch red-700; dòng đáp án đúng đậm nhất; "Tiếp tục" là nút viền, không tô đỏ |
| Hoàn thành bài | `img/lesson-complete-{current,proposed}-desktop-1440.webp` | `img/lesson-complete-{current,proposed}-mobile-390.webp` | Khung hình dừng (~450ms/900ms) của ăn mừng Q430: 12 chấm màu thương hiệu bay sang hai bên điểm số, không đè chữ |
| Chi tiết từ | `img/dictionary-word-{current,proposed}-desktop-1440.webp` | `img/dictionary-word-{current,proposed}-mobile-390.webp` | Các khối dùng `--elev-1`, nhịp 24px giữa khối, nút "Lưu để ôn" jade-800 |
| Admin: Người dùng | `img/admin-users-{current,proposed}-desktop-1440.webp` | `img/admin-users-{current,proposed}-mobile-390.webp` | Viền ô nhập slate-500 (5,4:1 thay 1,24:1), nút hàng cao 44px, thẻ dùng bóng token |

Mobile (không chạy app ở pha này, mô tả bằng chữ trên ảnh hiện tại):

| Màn (ảnh hiện tại) | Đề xuất |
| --- | --- |
| Luyện tập, `~/hsk-evidence/m77b-2c/and/f20-quiz.png` | Tấm phản hồi trượt lên 8px + hiện dần 200ms, icon ✓/✕ phóng 0,9→1 (native driver); nội dung câu hỏi căn giữa theo chiều dọc vùng còn trống thay vì dồn lên trên (MB-23) |
| Hoàn thành bài, `~/hsk-evidence/m77b-2c/and/f23-lesson-complete-tb.png` | Như web: huy chương phóng 0,85→1, 10–12 chấm `Animated.View` bay ra, ≤ 900ms; điểm số hiện ngay, không đếm số chạy |
| Phiên ôn, `~/hsk-evidence/m77c-d/and/d12-front.png` | Lật thẻ `rotateY` 300ms (Q431), hai mặt chồng nhau, `backfaceVisibility: 'hidden'`; giảm chuyển động thì đổi mặt tức thì |
| Trang chủ, `~/hsk-evidence/m77d-a/and-run-1/shots/a5-03-home.png` | Thẻ Ôn tập theo mockup (Q440); thẻ dùng bóng `elevation.e1` thay 7 kiểu bóng tự viết; thẻ xuất hiện lần lượt 20ms (`motion.stagger`) |
| Chat AI, `~/hsk-evidence/m74d3-d/and/shots/07-new-turn-block-under-newest.png` | Bong bóng câu hỏi đậm cùng tông tới AA (Q93, MB-01); tím AI gom về một token `violet-600` như web |
| Đăng nhập lỗi mạng, `~/hsk-evidence/m77d-a/and-run-1/shots/a5-15-release-network-error.png` | Chữ hộp lỗi và ô nhập dùng Inter như phần còn lại (MB-03); viền ô nhập 3:1 (Q429); một câu lỗi mạng chung (Q436) |

## 4. Kế hoạch các pha code

Ngưỡng mỗi pha 1.500 dòng diff (thêm + xoá, không tính ảnh). Ước lượng dựa trên số file và số rule đã đếm trong README; sai số ±30%, nên mọi pha con được tách để cận trên (ước lượng × 1,3) vẫn dưới 1.500; bước đầu của mỗi pha đếm lại, vượt 1.200 thì tách tiếp. Mỗi pha chạy gate frontend (hoặc mobile) đầy đủ và Playwright 4 khổ một lần cuối pha, theo SKILL §6a.

Q422 ghi "làm sau khi các nhánh đang sửa giao diện (M7.4d2 B3, M7.5b Pha A) đã merge". Ngày 10/12 còn ba nhánh đang chạy song song: web (`features/learner-ai`, `learner-lesson`, CSS người học), mobile (`mobile/`), video (backend CMS, OpenAPI; M3.8a sẽ thêm màn admin video).

| Pha | Nội dung | File chiếm giữ | Ước lượng | E2e/test dễ vỡ | Chờ merge |
| --- | --- | --- | --- | --- | --- |
| 1. Token và nền chuyển động (web) | Token mới ở §1 cho người học và admin; `--action-primary` và viền điều khiển theo Q428, Q429; tệp keyframes chung (page-in, rise, stagger 1–6, feedback, dialog, toast, skeleton) chỉ trong `@media (prefers-reduced-motion: no-preference)`, sửa nhánh reduce toàn cục đặt lại `animation-delay` (W-26); bộ component trạng thái dùng chung (rỗng, lỗi, skeleton) theo mockup `state-empty`, `state-loading`, `state-offline`; spec vitest khoá 6 chỉ số `scan.mjs` (ngoài yêu cầu của Pha 0, TL quyết có làm không) | `frontend/src/app/(learner)/learner.css` (khối token 3–220, khối giảm chuyển động 245–256), `frontend/src/app/admin/admin.css` (khối token 14–96), mới `frontend/src/app/(learner)/learner-motion.css`, mới `frontend/src/components/ui/state.tsx` + `learner-states.css`, `frontend/src/app/(learner)/layout.tsx` (import), `frontend/src/app/(learner)/learner-css.spec.ts`, mới `frontend/src/app/css-metrics.spec.ts` | ~900–1.100 | `learner-a11y.spec.ts:818` (giảm chuyển động); `learner-css.spec.ts` (`.pct-*` nếu thêm `--value-ratio`); các `toHaveCSS` màu nút/viền: `learner-home` (4), `learner-placement` (5, focus jade-700), `learner-exam-list` (4), `learner-consent-gate` (3), `learner-web-auth` (3), `learner-review` (2), `learner-lesson` (1) | M7.4d2 B3 (cùng `learner.css`) |
| 2a. Web người học: học bài | `loading.tsx` + `error.tsx` giữ khung web cho `/learn/*` (W-09, W-10); Trang chủ, lộ trình, chi tiết bài, đơn vị bài, luyện tập (đúng/sai), hoàn thành bài (ăn mừng, Q430), thanh tiến độ `scaleX`; sửa W-13…W-19 trong các file này | `learner.css` (phần trang chủ, bài học, luyện tập, hoàn thành), `learner-web.css`, `learner-lesson-units.css`, `frontend/src/features/learner-lesson/**`, `frontend/src/app/(learner)/learn/**/loading.tsx`, `error.tsx` (mới) | tách hai: 2a1 trạng thái chung áp vào `/learn/*`, Trang chủ, lộ trình ~700–900; 2a2 chi tiết bài, đơn vị, luyện tập, hoàn thành, thanh tiến độ ~700–900 | `learner-practice.spec.ts` (`.ex > [aria-live]`, "Chính xác"), `learner-lesson.spec.ts`, `learner-a11y.spec.ts` (`done-*` 3 chỗ), `learner-home.spec.ts`, `learner-path.spec.ts`, `learner-vocabulary-unit.spec.ts`, `learner-grammar-unit.spec.ts` (`expectTargets44`, không cuộn ngang) | Pha 1 |
| 2b. Web người học: ôn, tra, thi, AI, khoá, xếp trình độ, hồ sơ | Lật flashcard (Q431), skeleton và trạng thái rỗng dùng component chung, tương phản và focus (W-01…W-08, W-20…W-22, W-25, W-29), trợ lý AI (Q437), uppercase/700 (Q435) | `learner.css` (ôn tập, từ điển, thi, placement), `learn/review/review-overview.css`, `learn/exam/**/*.css`, `learn/assistant/assistant.css`, `learn/courses/courses.css`, `frontend/src/features/learner-{review,dictionary,exam,ai,placement,course}/**` | tách hai: 2b1 ôn tập (lật thẻ), từ điển ~700–900; 2b2 thi thử, trợ lý AI, khoá học, xếp trình độ, hồ sơ ~700–900 | `learner-review.spec.ts` (`.fc-face--front`, `.fc-back__vi` toBeVisible: mặt chồng nhau cần đổi cách kiểm), `learner-dictionary.spec.ts`, `learner-exam-*.spec.ts` (`toHaveCSS` 10: list 4, review 3, take 3; chữ rỗng "Chưa có lần thi nào"), `learner-assistant.spec.ts` ("Chưa có cuộc trò chuyện nào", `.ast-limit`), `learner-placement.spec.ts` (5 `toHaveCSS`), `learner-courses.spec.ts` | Pha 2a; M7.4d2 B3 |
| 3. Web admin và trang công khai | 404 gốc và trang lỗi toàn cục tiếng Việt theo thương hiệu (P-01, P-02, P-07, Q438); `loading.tsx`/`error.tsx` cho ai, ai-feedback, questions, tests, users (A-03); focus forced-colors (A-01), viền ô nhập (A-02), token semantic và bóng cho admin (A-04); trang chào, đăng nhập, pháp lý, onboarding | `frontend/src/app/not-found.tsx`, `global-error.tsx`, `styles.css`, `frontend/src/app/admin/*.css`, `frontend/src/app/admin/{ai,ai-feedback,questions,tests,users}/{loading,error}.tsx` (mới), `learner-web-{public,landing,auth,legal,onboarding}.css` | ~900–1.200 | `admin-ai.spec.ts` ("Chưa có phản hồi nào."), `admin-*.spec.ts` (skeleton/loading), `learner-web-auth.spec.ts` (3 `toHaveCSS`), `learner-web-landing.spec.ts`, `learner-web.spec.ts` (404) | M3.8a (thêm màn admin video, CSS admin) |
| 4. Mobile | Hằng số theme cho màu còn thiếu, bóng, thời lượng, easing (bảng §1.3); hook `useReducedMotion` chung (dời từ `ui/writing-board.tsx:44-57`); chuyển động Q423 bằng `Animated`; sửa MB-01…MB-37 (tương phản, font Inter, phóng chữ tab bar, trạng thái chung, câu lỗi mạng, `Modal` tắt theo giảm chuyển động); chụp lại toàn bộ màn trên emulator Android và iOS Simulator | `mobile/src/theme/tokens.ts`, `mobile/src/ui/{progress,toast,feedback-card,review-card,done-screen,screen-state,tab-bar,text-field,button,auth-chrome,alert}.tsx`, `mobile/src/app/assistant/[id].tsx`, 9 file có `Modal` (README MB-34) | tách hai: 4a theme, tương phản, font, trạng thái, câu chữ ~800–1.000; 4b chuyển động, `Modal`, `useReducedMotion`, chụp lại ~600–800 | Jest: `toast.test.tsx`, `screen-state.test.tsx`, `exercise-player.test.tsx`, `drill-views.test.tsx`, `home-navigation.test.tsx`, `dictionary-search-screen.test.tsx`, `writing-board.test.tsx`, `lesson-complete.test.tsx` (chữ, cấu trúc) | M7.5b (camera, mobile); nhánh mobile đang mở khác |

Pha 2a1…2b2 và pha 4a/4b chạy song song được vì không chung file (web và mobile). Pha 3 chạy song song với 2b được nếu chia đúng file (`learner-web-*.css` thuộc pha 3, `learner.css` thuộc pha 2).

## 5. Câu hỏi PO (đã trả lời: PO duyệt mọi khuyến nghị, TL ghi thành Q428–Q440 ở `docs/product/learner-ui-decisions.md`)

Chỉnh màu chữ/badge/link dưới AA về cùng tông đạt AA không cần Q riêng (Q93); các chỗ đó ghi ở README §6 để TL duyệt. Các câu dưới đây là chỗ đổi bố cục, đổi tông, đổi phần tử mockup, hoặc thêm dependency.

| Q | Câu hỏi | Bối cảnh | Khuyến nghị (đã duyệt) |
| --- | --- | --- | --- |
| Q434 | Chốt phần còn chờ của Q340–Q347 (và chọn phương án Q341) trước pha 2? | Pha 2 dựng trên giao diện sau unslop; README §2 liệt kê phần đã duyệt qua Q394, Q423 | Duyệt toàn bộ; Q341 chọn (a) navy chỉ khối đầu |
| Q430 | Màn hoàn thành bài: hiệu ứng ăn mừng là huy chương phóng nhẹ + 10–12 chấm màu thương hiệu (jade-500, jade-200, cream-200, một chấm cinnabar-600) bay ra và mờ dần, tổng ≤ 900ms, chạy một lần, tắt khi giảm chuyển động. Có áp cho hoàn thành đơn vị bài không? | Mockup `lesson-complete.html` có confetti nhiều màu tĩnh (`docs/ui_reference/web/css/practice.css:96-105`); Q343 bỏ confetti; Q423 cho ăn mừng ngắn; Q394 cấm pháo giấy ở tổng kết phiên ôn | Duyệt như trên cho hoàn thành bài và hoàn thành đơn vị; tổng kết phiên ôn chỉ có hiện dần (giữ Q394) |
| Q428 | Nút chính toàn web người học nền jade-800 (chữ trắng 5,30:1) thay jade-600 (3,22:1), bằng cách đổi token `--action-primary`? | Đã có Q74 (luồng auth), Q92 (admin), Q140 (nút nộp bài), mobile đã dùng jade-800 cho mọi nút (`mobile/src/theme/tokens.ts:48`); web còn sót ít nhất 4 nhóm nút chữ trắng 3,22:1 (W-01) | Duyệt: đổi ở token, xoá hơn 15 rule đè cục bộ |
| Q429 | Viền ô nhập và rãnh công tắc đạt 3:1 (WCAG 1.4.11): viền ô nhập stone-500 (3,86:1 trên trắng) thay sand-300 (1,27:1); rãnh công tắc tắt slate-500 như admin AI Ops | Mockup dùng sand-300; đây là đổi màu viền (không phải chữ) nên Q93 không phủ; áp cả web (W-02, W-03, A-02, P-03) và mobile (MB-07) | Duyệt |
| Q431 | Thêm hiệu ứng lật 3D (300ms, `rotateY`) cho flashcard ôn tập web và mobile? | Mockup `flashcards.html` đổi mặt tức thì (`docs/ui_reference/web/css/ux-b.css:364-366`); Q423 cho chuyển khối mượt | Duyệt, tắt khi giảm chuyển động |
| Q435 | Kicker và nhãn nhóm ở các màn mới (trợ lý AI, xếp trình độ, đơn vị bài, trang Đồng ý) theo quy tắc unslop (viết thường đầu câu, đậm 500–600) hay theo mockup (VIẾT HOA, 600–700)? | Mockup `ux-b.css:602`, `:626` (700), `vocab-unit.css:19` (600); unslop T1/T2; README §3 | Theo unslop, cho đồng bộ toàn app |
| Q437 | Trợ lý AI web: thêm nút "Sao chép" dưới câu trả lời và ô "Tìm cuộc trò chuyện" như mockup, hay ghi Q bỏ? | `docs/ui_reference/web/assistant.html:69-70`, `:137`; code chưa có (W-28); ô tìm cần API tìm hội thoại | Thêm "Sao chép" ở pha 2b; bỏ ô tìm tới khi có API (ghi Q) |
| Q438 | Trang "không tìm thấy" và trang lỗi toàn cục cho mọi URL lạ ngoài `/admin` dùng giao diện và câu chữ của Q414 (tiếng Việt, thương hiệu Hán Lộ); URL lạ dưới `/admin` dùng trang admin | Hiện `frontend/src/app/not-found.tsx:5-17` và `global-error.tsx:30-44` bằng tiếng Anh, nút dẫn tới `/admin/exercises` (P-01, P-02); Q414 chỉ phủ trong `/learn` | Duyệt |
| Q440 | Câu trạng thái rỗng của Lịch sử thi: "Chưa có lần thi nào" (mockup `exam-history.html`, code hiện tại) hay "Chưa có bài thi nào" (mockup `state-empty.html`)? | Hai mockup mâu thuẫn | Giữ "Chưa có lần thi nào" |
| Q440 | Mobile, thẻ "Ôn tập" ở Trang chủ: theo mockup (ảnh lịch ôn + câu "N thẻ đến hạn ôn") hay giữ icon lịch vàng + huy hiệu đỏ đếm thẻ? | `docs/ui_reference/mobile/home.html:61-65`; code `mobile/src/app/home.tsx:274-292` (MB-31); huy hiệu đỏ đi ngược tinh thần "không game hoá" của Q423 | Theo mockup, bỏ huy hiệu đỏ |
| Q432 | Không thêm `react-native-reanimated`? | Mọi khoảnh khắc Q423 làm được bằng `Animated` + `useNativeDriver: true` (chỉ `transform`/`opacity`). Reanimated 4.8.1 (`npm view`, 10/12/2026): license MIT, 5,6 MB giải nén, bắt buộc kèm `react-native-worklets` 0.14.x (MIT, 18,2 MB) và plugin Babel, yêu cầu RN 0.87–0.89, phải build lại bản dev; chưa đo tăng kích thước APK | Không thêm. Chỉ hỏi lại nếu PO muốn vuốt thẻ theo ngón tay |
| Q436 | Lỗi tải chung dùng một bộ câu cho web và mobile theo mockup `state-offline.html` ("Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.", "Không tải được nội dung. Vui lòng thử lại.", "Máy chủ đang gặp sự cố. Vui lòng thử lại sau ít phút." + mã lỗi)? | Câu hiện tại của web `(learner)/error.tsx:11-13` đã được chốt ở Q414 (câu lỗi tải chung của Q411, TL xác nhận) nhưng khác mockup; web có 4 câu mất mạng (W-12), mobile 6 câu (MB-26) | Duyệt: thay câu Q414 bằng ba câu mockup cho cả web và mobile; nếu PO giữ Q414 thì mobile đổi theo câu Q414 |
| Q439 | Dời ô tích đồng ý ở Đăng ký lên ngay trên nút "Tạo tài khoản"? | Q188 đặt ô tích thay dòng thụ động cuối thẻ của `sign-up.html`; nút "Tạo tài khoản" bị khoá tới khi tích nhưng ô nằm dưới ba nút mạng xã hội nên khó thấy lý do (P-08, `img/sign-up-desktop-1440.webp`) | Duyệt dời lên trên nút, giữ nguyên câu chữ Q188 |
| Q433 | Duyệt nhóm tinh chỉnh thị giác minh hoạ ở §3 (khác mockup ở chi tiết, không đổi bố cục): ô tính năng trang chào một nền trung tính; thẻ dùng bóng `--elev-*` thay viền; tấm phản hồi đúng/sai có vạch màu trên đỉnh và icon trong đĩa 40px, "Tiếp tục" khi sai là nút viền; mobile bỏ nút quay lại ở màn gốc của tab (MB-21, mockup `review-calendar.html:20` có nút) | Mockup `landing`, `home.html`, `practice-*.html`, `review-calendar.html`; ảnh `img/*-proposed-*.webp` | Duyệt các tinh chỉnh web; MB-21 giữ nút như mockup |
| Q437 | Trang chào còn ghi "Trợ lý AI · Sắp có" (Q84) dù trợ lý đã có cho tài khoản được cấp quyền (Q393)? | P-10; `frontend/src/features/learner-landing/learner-landing-content.ts:128`, `:159-161` | Giữ "Sắp có" tới khi mở cho mọi người dùng; đổi câu FAQ thành "đang mở dần cho tài khoản được cấp quyền" |
