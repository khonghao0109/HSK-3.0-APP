# Đồng bộ giao diện và hiệu ứng toàn hệ thống (Q549–Q552)

Tài liệu cho TL và dev nhận các đợt làm lại giao diện. Quyết định PO ở `learner-ui-decisions.md` (Q540–Q552). Kiểm kê lập ngày 19/12/2026 trên macdev `fc0d50c9`: web học viên 47 trang, web admin 41 trang (cộng 23 `loading.tsx`, 11 `error.tsx`, 6 `not-found.tsx`), app mobile 49 route.

## 1. Nguyên tắc chung

1. **Giữ bố cục** (Q549): vị trí, thứ tự, số cột, route, chữ, luồng, dữ liệu, validation không đổi. Chỉ đổi màu, thành phần dùng chung và hiệu ứng. Màn khớp mockup (phòng thi, kết quả thi, từ điển m03/m04) giữ hình học. Muốn đổi bố cục trang nào thì TL hỏi PO, ghi Q riêng.
2. **Nền móng trước, trang sau.** Đợt nền móng (F) sở hữu token và thành phần dùng chung; đợt trang (P) chỉ dùng lại, không tự tô lại thành phần chung. Cần biến thể thì thêm modifier trong file nền móng.
3. **Token:** màu mới chỉ qua `--lp-*` (web) hoặc lớp ngữ nghĩa `mobile/src/theme/tokens.ts` (mobile). Không mã màu cứng ngoài dòng khai báo token. Mọi quy tắc mới có sẵn cả sáng và tối (`light-dark()` trên web).
4. **Hiệu ứng:** chỉ `transform` và `opacity`, đường cong `--lp-ease`; hiện dần ≤ 400ms mỗi phần, tổng < 0,8 giây, dùng được ngay. `prefers-reduced-motion` tắt cả animation lẫn độ trễ. Chuyển động lặp > 5 giây có nút tạm dừng (WCAG 2.2.2).
5. **Màn tập trung** (luyện tập, phiên ôn, làm bài thi, xem video, làm bài placement, màn có `FlowHeader` trên mobile): màu mới, chuyển động êm (≤ 200ms khi đổi trạng thái), không hiện dần lần lượt, không con trỏ tuỳ biến. Không đổi tên `.ex`, `.done-main`, `.vidp`.
6. **Con trỏ tuỳ biến** (Q543): mọi trang web học viên có chuột, kể cả trang công khai (onboarding, consent, pháp lý, nhắc học, 404, lỗi), trừ màn tập trung và ô nhập. Admin và mobile không có.
7. **CSP:** không thuộc tính `style=`, không `<style>` lúc chạy. Giá trị động qua class, data-attribute hoặc biến CSS trong stylesheet; đặt CSSOM từ JS như `cursor.ts` thì được.
8. **Tương phản AA** sáng và tối; không hạ cổng. Chữ trắng trên `--lp-mint` chỉ khoảng 3,9:1, không dùng cho chữ nhỏ. Đổi màu thì sửa luôn các test ghim màu trong cùng đợt (pin rgb/px của e2e, `learner-css.spec.ts`, `admin-console`, test màu mobile), không xoá kỳ vọng hành vi.
9. **Dọn dẹp:** tài sản chết (ảnh không còn ai dùng) thì xoá trong đợt chạm tới nó, không tô lại.
10. **Kích thước:** mỗi đợt ≤ 1.200 dòng thêm. Ước lượng vượt thì tách theo đường nối ghi ở bảng.
11. **Song song:** tối đa 2 đợt một lúc, chỉ khi không chạm chung file. Làn 1 là web học viên (tuần tự). Làn 2 là mobile rồi admin (`mobile/` luôn tách khỏi `frontend/`). Đợt chạm `styles.css` (L-F2a, A-F1) không chạy cùng nhau. Đợt phải đổi baseline `css-metrics.spec.ts` thì không chạy song song với đợt frontend khác.
12. **Gate:** web `run-gates.sh frontend` + `docs`; mobile lint, typecheck, jest + chạy thử iOS Simulator và Expo Go Android. Ma trận e2e đầy đủ chạy ở đợt đóng (L-Z, A-Z, M-Z) và một lần cuối toàn hệ thống.

## 2. Các đợt

Trạng thái: ✅ xong, 🟡 chờ review, 🔄 đang làm, ⬜ chưa làm. "Phụ thuộc" là đợt phải merge trước.

### Làn 1 — web học viên

| Đợt | Nội dung | Route / phần dùng chung | Phụ thuộc | Ước lượng, đường tách |
| --- | --- | --- | --- | --- |
| ✅ Q540–Q547 | Trang chủ, con trỏ, 5 trang đăng nhập, khung `/learn` (Q545 Pha A) | `/`, `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`, `/verify-email` (khung), sidebar, thanh trên, thanh tab | – | – |
| ✅ Q548A | Onboarding | `/onboarding/course`, `/goal`, `/plan`; `StudyReminderSettings` | – | đã giao |
| ✅ Q548B | Placement | `/onboarding/placement`, `/test`, `/result`, `/review/[id]`; radar | Q548A | B1 = chọn + làm bài (✅), B2 = kết quả + xem lại (✅) |
| ✅ L-F1 | Cầu token: bảng màu cũ (cream, sand, stone, navy, jade) trỏ sang `--lp-*`; mở `--lp-*` cho toàn gốc học viên. Vẫn luôn sáng trong `/learn` | `learner.css` L4–296, alias trong `learner-web.css`, phạm vi `--lp-*` ở `learner-shell.css` | Q548B | 400–700 |
| ✅ L-F2a | Trạng thái và lối thoát | `state.tsx`, `learner-states.css`, lỗi tải mục, `learn-error`, `LearnerNotFound`, lỗi video, lỗi Sổ từ, `LearnerToast` (kể cả đẩy lên ở phòng thi V11), `ConsentPendingBanner`, `LearnerBackButton`, `nav-pending`, `app/not-found.tsx`, `global-error.tsx` (sửa `root-states.spec.tsx`); thêm skip link cho khung học viên | L-F1 | 600–900 |
| ⬜ L-F2b1 | Hộp thoại + tiện ích hiện dần | Class hộp thoại chung có mở/đóng trong `learner-motion.css` cho `PrivacyDialog` (`.privacy-dialog`, dùng ở report, my-reports, profile-ai, ai-feedback, assistant-list, pronunciation-check, privacy panel) và các `<dialog>` của course-list, review-settings, exam-take, writing-board, privacy-rights-panel, report-dialog, placement-test | L-F2a | ≤ 1.200 |
| ⬜ L-F2b2 | Nút, ô nhập, switch, select | `learner.css` §Buttons, §Forms, §Switch; ghim Q428/Q429/W-04/W-25 | L-F2b1 | ≤ 1.000 |
| ⬜ L-F2b3 | Thanh tiến độ, thẻ, tab, phân trang, huy hiệu, nút icon | §Progress, thẻ L393–450 (dọn các `.w-card` định nghĩa lại ở 14 file), tab lộ trình + `.seg`, class phân trang chung, `course-badges`, `.icon-btn` (định nghĩa lại ở ~11 file) + `WordAudioButton`, `hanzi-cells` (田字格), các `<details>` sắp xếp/lọc | L-F2b2 | ≤ 1.200 |
| ⬜ L-F2c | Khung công khai và khung tập trung | `w-pubnav` + `learner-web-public.css`, khung `.w-focus` (`learner-web.css` L2774–3165 và phần ở `learner-lesson-units.css`, `learner-mistakes.css`, `learner-web-onboarding.css`); bật con trỏ cho trang công khai theo §1.6 | L-F2b3 | 600–1.000 |
| ⬜ L-P1 | Tổng quan `/learn` dạng lưới thẻ (Q545 Pha B) | `/learn` | L-F2c | 700–1.100 |
| ⬜ L-P2 | Khoá học, lộ trình (giữ đường zigzag nút tròn) | `/learn/courses`, `/learn/courses/[code]`, `/learn/path` | L-P1 | 700–1.100 |
| ⬜ L-P3 | Tổng quan bài, hoàn thành bài | `/learn/lessons/[id]`, `/complete` (done-burst) | L-P2 | 500–800 |
| ⬜ L-P4 | Trình luyện tập (tập trung) | `/learn/lessons/[id]/practice`: lesson-player, nghe, ghép, nói, chính tả, bảng viết, record-sheet, pronunciation-check | L-P3 | a = player + nghe/ghép/chính tả, b = nói, bảng viết, chấm phát âm |
| ⬜ L-P5 | Bài từ vựng, ngữ pháp (tập trung) | `/vocabulary`, `/grammar`, `learner-lesson-units.css` | L-P4 | 600–1.000 |
| ⬜ L-P6a | Ôn tập, phiên thẻ (lật thẻ) | `/learn/review`, `/learn/review/session` | L-P5 | 600–1.000 |
| ⬜ L-P6b | Lỗi sai, phiên ôn lỗi | `/learn/review/mistakes`, `/mistakes/session` | L-F2c | 400–700 |
| ⬜ L-P7 | Từ điển | `/learn/dictionary`, `/learn/dictionary/[id]` (menu Q519) | L-P6a | a = tìm kiếm, b = chi tiết |
| ⬜ L-P8 | Chữ Hán, Sổ từ | `/learn/dictionary/hanzi/[hanzi]`, `/learn/dictionary/saved`; xoá `welcome-illustration.svg` nếu không còn ai dùng | L-F2c | 400–700 |
| ⬜ L-P9 | Danh sách thi, lịch sử thi | `/learn/exam`, `/learn/exam/history` | L-F2c | 500–900 |
| ⬜ L-P10 | Giới thiệu đề, kết quả thi | `/learn/exam/[testId]`, `/attempts/[attemptId]/result` | L-P7 | 700–1.100 |
| ⬜ L-P11 | Phòng thi (tập trung, chỉ đổi màu) | `/learn/exam/attempts/[attemptId]` (audio phần thi, hộp thoại nộp/hết giờ, banner offline) | L-P10 | 700–1.200 |
| ⬜ L-P12 | Xem lại bài thi | `/attempts/[attemptId]/review` | L-F2c | 400–700 |
| ⬜ L-P13 | Video | `/learn/videos`, `/learn/videos/[id]` | L-F2c | 500–900 |
| ⬜ L-P14 | Trợ lý AI | `/learn/assistant`, `/learn/assistant/[id]` (kể cả `ai-feedback`) | L-F2c | 500–900 |
| ⬜ L-P15 | Hồ sơ, consent | `/learn/profile`, `/consent`; PrivacyRightsPanel, OptionalConsentSwitches, my-reports, `placement-profile-section` | L-P11 | a = các mục hồ sơ, b = trang consent |
| ⬜ L-P16 | Pháp lý, nhắc học, phần sót của luồng đăng nhập | `/privacy`, `/terms`, `/reminders/off`; thân 3 trạng thái `/verify-email`; 2 trang HTML trả về sau OAuth (`oauth-route-handlers.ts`, dùng stylesheet tĩnh hoặc nonce, không inline) | L-P15 | 500–900 |
| ⬜ L-P17 | Favicon, manifest, `theme-color`, ảnh OG/Twitter (Q552) | `app/layout.tsx`, `(learner)/layout.tsx`, `public/` | L-F1 | 200–500 |
| ⬜ L-Z | Bật chế độ tối cho toàn bộ web học viên một lần (cookie `hanlo_theme`), axe hai theme, bỏ token cũ không còn dùng, ma trận e2e học viên | toàn bộ | mọi đợt làn 1 | 300–700 |

Đợt có file CSS riêng (L-P6b, L-P8, L-P9, L-P12, L-P13, L-P14) được chạy song song với một đợt làn 1 khác chỉ khi làn 2 đang trống và hai đợt không chạm chung file (kiểm `content-report.css`, `learner-web-legal.css` trước khi giao).

### Làn 2a — app mobile

| Đợt | Nội dung | Route / phần dùng chung | Phụ thuộc | Ước lượng, đường tách |
| --- | --- | --- | --- | --- |
| ✅ M-F1 | Token mint, đường cong `Easing.bezier(0.16,1,0.3,1)`, nền gốc, màn chờ font | `tokens.ts` (lớp ngữ nghĩa), `_layout`, `/`, các màn dev; `theme-contrast.test.js` + 12 test màu | – | 300–600 |
| ✅ M-F2a | Thanh trên sáng mint thay navy (Q551), tab bar có vạch trượt (`useFollow`); `StatusBar` gom vào component header | AppBar, DictionaryBar, BarButton, FlowHeader, OnboardingFrame, AuthFrame, LegalScreen; xoá `ComingSoonTab` không dùng | M-F1 | 500–900; StatusBar đặt riêng ở 35 route thì để từng đợt trang đổi |
| ✅ M-F2b | Thành phần: nút co khi nhấn, toast, Dialog/FadeModal nổi lên trên nền mint, report-dialog, ScreenState có skeleton, StateBlock, StaleBanner, ErrorAlert, ProgressBar, Medal, DoneScreen (bỏ navy đặc), ô nhập có quầng focus, thẻ, helper hiện dần `useEntrance`; **màn 404 (`+not-found.tsx`) và ErrorBoundary ở `_layout`** (Q552) | `mobile/src/ui/**` | M-F2a | 600–1.000; nợ (TL đồng ý 20/12/2026): bấm tab rồi Quay lại trong 300ms thì không có chuyển cảnh |
| ✅ M-P1 | Chào, đăng nhập (chữ 汉路 SVG chuyển động ở `/welcome`, dùng `react-native-svg` có sẵn) | `/welcome`, `/sign-in`, `/sign-up`, `/forgot-password`, `/auth/oauth`, `/session-expired` | M-F2b | 500–900 |
| ✅ M-P2 | Consent, pháp lý, hồ sơ, thông báo | `/consent`, `/privacy`, `/terms`, `/profile`, `/notifications` | M-F2b | 500–800 |
| ✅ M-P3 | Onboarding | `/onboarding/course`, `/goal`, `/plan` | M-F2b, Q548A | 300–600 |
| ✅ M-P4 | Placement | `/onboarding/placement/**` | M-F2b, Q548B | 500–900 |
| ✅ M-P5 | Trang chủ, lộ trình, khoá, tổng quan bài | `/home`, `/learn`, `/courses`, `/courses/[code]`, `/lesson/[id]` | M-F2b, L-P1 | 700–1.100 |
| ✅ M-P6 | Học theo khối, quiz (tập trung) | `/unit/[topicId]`, `/quiz/[lessonId]` (exercise-player) | M-F2b | 500–900 |
| ✅ M-P7 | Từ điển, chữ Hán, Sổ từ, viết, OCR | `/dictionary/**`, `/hanzi-writing`, `/ocr` | M-F2b | a = từ điển + chi tiết + chữ Hán, b = Sổ từ + viết + OCR |
| ✅ M-P8 | Ôn tập, lỗi sai | `/review/**` | M-P6 | 400–800 |
| ✅ M-P9 | Thi thử | `/exam/**` (exam-chip dùng chung với Sổ từ) | M-P7 | a = danh sách + giới thiệu + lịch sử, b = phòng thi + kết quả + xem lại |
| ✅ M-P10 | Video, trợ lý AI | `/videos/**`, `/assistant/**` | M-P7 | 600–1.000 |
| ✅ M-Z | Đóng làn sáng: không còn mã màu ngoài token, theme-contrast, icon app + adaptive icon + splash (Q552, bỏ nền mẫu Expo `#E6F4FE`), xoá ảnh không dùng, chạy thử iOS Simulator + Expo Go Android | toàn bộ | mọi đợt M-P | 200–500 |
| ✅ M-D | Chế độ tối mobile (Q552), pha riêng sau M-Z, khoảng 90 file + `app.json`; TL chia nhỏ khi tới | toàn bộ | M-Z | chia khi giao |

### Làn 2b — web admin (sau khi làn mobile qua M-F2b, hoặc khi mobile đang chờ)

| Đợt | Nội dung | Route / phần dùng chung | Phụ thuộc | Ước lượng, đường tách |
| --- | --- | --- | --- | --- |
| ✅ A-F1 | Token admin theo giao diện học viên (Q550: sidebar thẻ sáng, nền mint, chỉ sáng), khung, `/login`, `/forbidden`, 404, mọi `loading`/`error` | `admin.css` khối `--adm-*`, admin-shell; sửa `admin-console.spec.ts`, `admin-states.spec.tsx` | – (không chạy cùng L-F2a) | 600–1.000 |
| ✅ A-F2a | Chỉ chuyển chỗ: tab/toolbar (`admin-users.css`), switch (`admin-ai.css`), phần cấp/lịch vào `admin.css` | không đổi hiển thị | A-F1 | ~800 |
| ✅ A-F2b | Tô lại thành phần: nút, ô nhập, tìm kiếm, bộ lọc, thẻ, panel, bảng, phân trang, huy hiệu trạng thái, luồng duyệt, timeline, lịch sử bản, điều khiển lịch; class hộp thoại chung cho 7 hộp thoại | `admin.css` | A-F2a | ≤ 1.200 |
| ✅ A-P1 | Tổng quan, AI Ops, phản hồi AI | `/admin`, `/admin/ai`, `/admin/ai-feedback` | A-F2b | 400–700 |
| ✅ A-P2 | CMS nội dung | `/admin/content/**`, `/admin/words/**`, `/admin/levels`, `/admin/schedules`, `/admin/meanings/**` | A-F2b | a = bài/topic/truyện (✅), b = từ/cấp/lịch/nghĩa (✅) |
| ✅ A-P3 | Khoá, bài tập, import | `/admin/courses/**`, `/admin/exercises/**`, `/admin/import` | A-F2b | 500–900 |
| ✅ A-P4 | Ngân hàng câu hỏi, đề thi | `/admin/questions/**`, `/admin/tests/**` | A-F2b | a = câu hỏi (🟡), b = đề + builder (🟡) |
| ✅ A-P5 | Media, video | `/admin/media/**`, `/admin/videos/**` | A-F2b | 500–900 |
| ✅ A-P6 | Người dùng, báo lỗi nội dung | `/admin/users`, `/admin/content-reports/**` | A-F2b | 400–700 |
| ✅ A-Z | Đóng admin: e2e admin, axe, giảm chuyển động | toàn bộ | A-P1–A-P6 | không thêm code nếu xanh |

Admin: hiệu ứng tiết chế (hover/focus ≤ 200ms, mở/đóng hộp thoại, một lần hiện dần ở trang tổng quan), không con trỏ tuỳ biến, không hạt, không hiện dần khi cuộn ở bảng/form/builder.

## 3. Đóng toàn hệ thống

1. Sau L-Z, A-Z, M-Z: chạy gate frontend đầy đủ và ma trận e2e đầy đủ một lần, gate docs, chép bằng chứng sang `~/hsk-evidence/ui-sync/`.
2. Build lại demo (127.0.0.1:3400) và cho PO duyệt từng đợt: web học viên sáng/tối, admin, mobile trên Android.

## 4. Không nằm trong đợt này

- Email HTML: email hiện chỉ có chữ thuần; làm email HTML là phạm vi backend mới, cần PO quyết riêng.
- PDF: frontend không xuất PDF.
- Chế độ tối cho admin.
