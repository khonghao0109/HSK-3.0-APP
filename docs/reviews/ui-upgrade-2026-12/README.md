# UI-UP Pha 0: audit giao diện (Q422, Q423)

Nền `macdev` `8841148` (nhánh `docs/ui-upgrade-0`). Sau khi tạo nhánh, `origin/macdev` có thêm `555861d` (chỉ ghi Q424–Q427 vào `docs/product/learner-ui-decisions.md`, không đổi giao diện). Pha 0 chỉ audit và đề xuất; không có dòng code sản phẩm nào đổi. Đề xuất token, chuyển động, ảnh minh hoạ, kế hoạch pha và câu hỏi PO nằm ở [`proposal.md`](proposal.md).

Thứ tự ưu tiên khi chấm: quyết định PO (Q) → mockup `docs/ui_reference` → tiêu chuẩn (WCAG 2.2 AA, Material 3, Apple HIG, ADR-008 §3, thước đo unslop) → gợi ý skill.

## 1. Cách làm

| Mặt | Nguồn | Phạm vi |
| --- | --- | --- |
| Web người học, web admin, trang công khai | Giao diện thật chạy trên backend test, DB disposable `hsk_ui0_e2e_test`, chat AI bật với `fake-rag.mjs` (không key Gemini), `PLACEMENT_ENABLED=true`; dữ liệu e2e (tài khoản `*.example.test`). Bộ chụp Playwright chép từ đợt unslop rồi sửa, mỗi trang kèm đo axe (thẻ WCAG 2.0/2.1/2.2 A, AA), phần tử bấm được < 44px, vòng focus khi Tab (1440), hiệu ứng chạy lúc tải và khi bật `prefers-reduced-motion: reduce` | 79 trang (người học 44, công khai 11, admin 24) × 2 khổ (1440, 390) = 158 ảnh, mỗi ảnh một file đo `probe/*.json`; thêm 7 khung "hiện tại / đề xuất" × 2 khổ (proposal §3). Danh sách trang: `~/hsk-evidence/ui-upgrade-0/work/slugs.txt` |
| Web, đọc code | `frontend/src` (token, CSS, trạng thái, khả năng truy cập), mockup `docs/ui_reference/web/*.html`, bảng Q | 63 `page.tsx` |
| Mobile | Không chạy app. Code `mobile/src`, mockup `docs/ui_reference/mobile/*.html`, ảnh chụp thật mới nhất của từng màn trong `~/hsk-evidence/m77*` (và `m74d3-d` cho chat AI vì m77* không có) | 35 route |
| Số đo CSS | `scan.mjs` của unslop, chạy trên mọi `frontend/src/**/*.css` | 29 file |

Các lượt job nặng (qua `/tmp/hsk-ui0/locked.sh`, khoá `/tmp/hsk-heavy.lock`, cổng backend 3415, frontend 3400, fake rag 3431, metrics 9415; log `~/hsk-evidence/ui-upgrade-0/logs/runs.txt`):

| Lượt | Kết quả | Ghi chú |
| --- | --- | --- |
| `npm-ci` | exit 0 | `npm ci` frontend, `npm ci --ignore-scripts` backend |
| `shots-current` | **exit 1** | Playwright không nạp được `@playwright/test` từ cấu hình đặt ở `/tmp` (thiếu `node_modules`); sửa bằng symlink `node_modules` của worktree vào thư mục bộ chụp |
| `shots-current-2` | **exit 1**: 104 passed, 6 failed (29,1 phút) | 3 test × 2 khổ (đăng nhập sai mật khẩu, onboarding + xếp trình độ, trợ lý AI) chờ `networkidle` không giới hạn tới hết 4 phút; sửa thành chờ tối đa 8 giây |
| `shots-proposal` | exit 0: 18 passed | chụp lại 3 test trên + 6 cặp hiện tại/đề xuất |
| `shots-proposal-2` | exit 0: 12 passed | chụp lại 6 cặp đề xuất sau khi sửa CSS minh hoạ (chấm ăn mừng đè chữ, viền ô trống) |
| `gate-docs` | exit 0 | xem báo cáo |

Skill đã nạp bằng Skill tool: `hsk-task-protocol`, `ui-ux-pro-max` (chỉ phần UX, khả năng truy cập, chuyển động; bộ màu, font Baloo/Comic Neue và kiểu Claymorphism mà `--design-system` gợi ý bị bỏ vì trái Q422), `frontend-ui-engineering`, `design:accessibility-review`, `design:design-critique`, `design-system` (mô hình token ba lớp; bỏ phần Tailwind/shadcn theo ADR-008 §3).

Ảnh trong repo: `img/` (WebP, 1440 thu về 1024px rộng). Toàn bộ PNG, kết quả đo từng trang (`probe/*.json`), bộ chụp và log: `~/hsk-evidence/ui-upgrade-0/` (máy dev, không commit). Đường dẫn ảnh ghi trong bảng dưới dạng `shots/current/<trang>-<khổ>.png` là tương đối với thư mục đó. Không ảnh nào lấy từ `reverse/`.

## 2. Trạng thái các Q của đợt unslop (Q340–Q347)

Tra `docs/product/learner-ui-decisions.md` tại `8841148`.

| Q | Nội dung ngắn | Trạng thái |
| --- | --- | --- |
| Q340 | Gói lệch mẫu của unslop (H1 "Hôm nay", bỏ "Chúc mừng!", 田字格…) | Chờ PO duyệt (Q394 ghi rõ Q340 vẫn chờ; các điểm màn ôn tập đã tách thành Q343, Q344, Q346, Q347 và được duyệt qua Q394) |
| Q341 | Nền màn hoàn thành bài ở 390 (a/b/c) | Chờ PO chọn; phương án (a) và (b) mới là CSS chèn lúc chụp |
| Q342 | Trang chủ: H1 "Hôm nay" + ngày thay lời chào | Chờ PO duyệt |
| Q343 | Màn hoàn thành: bỏ confetti, vòng nguyệt quế, thẻ điểm | Phần phiên ôn: PO duyệt (Q394). Phần hoàn thành bài: Q423 thay một phần (được có ăn mừng ngắn); phần còn lại chờ |
| Q344 | Bốn nút đánh giá ôn tập trung tính | Phần màn ôn tập: PO duyệt (Q394, áp cả mobile theo web) |
| Q345 | Pinyin dấu thanh ở từ điển và thẻ ôn | Chờ PO duyệt |
| Q346 | 田字格 ở thẻ ôn, chi tiết từ, kết quả tra từ | Phần màn ôn tập: PO duyệt (Q394); phần còn lại chờ |
| Q347 | Câu chữ bỏ chấm than, "Chính xác", "Đạt"…; icon onboarding nét | Phần màn ôn tập: PO duyệt (Q394); phần còn lại chờ |

Các pha code của Q422 dựng trên giao diện sau unslop, nên Q434 (proposal) xin PO chốt phần còn chờ trước pha 2.

## 3. Số đo CSS (`scan.mjs`, mọi `frontend/src/**/*.css`, 29 file)

Lệnh: `find src -name '*.css' -print0 | sort -z | xargs -0 node scan.mjs <chỉ số>` trong `frontend/`, kết quả thô ở `~/hsk-evidence/ui-upgrade-0/scan/`. Cột "Trước", "Sau" lấy từ `docs/reviews/unslop-2026-11/README.md`.

| Chỉ số | Trước unslop | Sau unslop (17/11) | Hiện tại (`8841148`) | Nơi sinh ra (file: số dòng) |
| --- | --- | --- | --- | --- |
| padding/margin/gap lệch lưới 4px (bỏ qua ≤ 2px) | 386 | 8 | **61** / 659 | `courses.css` 30; `learner.css` 23 (placement, chọn khoá); `learner-web-legal.css` 3; `learner-web.css` 2; `learner-lesson-units.css` 2; `learner-web-onboarding.css` 1 |
| Hex trần ngoài khối token | 152 | 5 (đều là comment) | **24** (9 dòng là comment, 15 dòng khai báo thật) | `learner-lesson-units.css` 7; `courses.css` 5; `admin.css` 5 (comment); `learner.css` 4; `assistant.css` 3 |
| `font-weight` ≥ 700 | 177 | 5 (chữ Hán lớn) | **71** | `learner-lesson-units.css` 22; `learner.css` 19; `courses.css` 12; `learner-web-onboarding.css` 8; `learner-web-legal.css` 3; `assistant.css` 3; `admin-ai.css` 2; `learner-web.css` 1; `learner-web-landing.css` 1 |
| `text-transform: uppercase` | 11 | 0 | **6** | `assistant.css:66`, `:316`; `learner-lesson-units.css:894`; `learner-web-legal.css:407`; `learner.css:9469`, `:9720` |
| Cỡ chữ lẻ hoặc < 12px | 104 | 0 | **4** / 286 | `learner-lesson-units.css:296` (0.71rem = 11,36px); `learner.css:9837` (11.5px), `:9843` (12.5px); `learner-web.css:2214` (3.2rem) |
| `transition: all` | 0 | 0 | 0 | |

Kết luận: quy tắc unslop bị vi phạm lại ở code viết sau 17/11 (khoá học, xếp trình độ, đơn vị bài học, trợ lý AI, AI Ops). Lý do: code mới chép thẳng mockup (mockup vẫn dùng 700 và chữ viết hoa, ví dụ `docs/ui_reference/web/css/ux-b.css:602`, `:626`), và repo không có kiểm tra tự động nào cho CSS (`frontend/src/app/(learner)/learner-css.spec.ts` chỉ khoá `.pct-*` và 田字格). Pha 1 đề xuất thêm một spec vitest khoá sáu chỉ số này ở mức không tăng (proposal §4).

## 4. Phát hiện

Mã: `W-` web người học, `A-` web admin, `P-` trang công khai (chào, đăng nhập/đăng ký, quên/đặt lại mật khẩu, xác thực email, điều khoản, bảo mật, Đồng ý, Not Found), `MB-` mobile. Mức: **P1** thấy ngay khi demo, **P2** lỗi thật về chuẩn hoặc nhất quán cần sửa trong đợt, **P3** đánh bóng, nợ. Cột "Ảnh minh chứng": `img/…` là ảnh trong repo; `shots/…`, `probe/…` nằm trong `~/hsk-evidence/ui-upgrade-0/`; "code" là phát hiện từ đọc code (vị trí đã kiểm bằng `grep -n`): 35 phát hiện chỉ có "code" vì không thấy được trên ảnh tĩnh (trạng thái hover/đã bấm, chế độ màu cưỡng bức, giá trị token, số đếm CSS, màn mobile không có ảnh). W-01…W-30, A-01…A-09, P-01…P-07 đến từ đọc code; W-31 trở đi, A-10 trở đi, P-08 trở đi đến từ ảnh và số đo của lượt chụp; MB- từ code, mockup và ảnh `m77*`. Sau vòng kiểm chứng độc lập (2 agent đọc lại từng `file:line`), đã sửa 28 chỗ sai số đếm, số dòng và Q tham chiếu, và bỏ MB-35 (thanh trạng thái): kiểm lại thì mọi màn nền navy đều tự đặt `StatusBar style="light"`.

### Tổng hợp

Theo mặt và mức:

| Mặt | P1 | P2 | P3 | Tổng |
| --- | --- | --- | --- | --- |
| Web người học | 0 | 13 | 22 | 35 |
| Web admin | 0 | 3 | 9 | 12 |
| Trang công khai | 1 | 4 | 6 | 11 |
| Mobile | 2 | 14 | 20 | 36 |
| **Cộng** | **3** | **34** | **57** | **94** |

Theo nhóm:

| Nhóm | Số |
| --- | --- |
| khả năng truy cập | 30 |
| bố cục | 12 |
| màu và bề mặt | 11 |
| câu chữ | 9 |
| kiểu chữ | 9 |
| trạng thái rỗng/đang tải/lỗi | 8 |
| chuyển động | 8 |
| nhất quán web–mobile | 3 |
| khoảng cách | 2 |
| icon | 2 |

### 4.1 Web người học (35)

| Mã | Mức | Nhóm | Mô tả | Vị trí | Ảnh minh chứng | Tiêu chuẩn vi phạm |
| --- | --- | --- | --- | --- | --- | --- |
| W-01 | P2 | màu và bề mặt | Token `--action-primary` = jade-600, nên `.btn--primary` mặc định có chữ trắng 3,22:1. Có ≥ 15 rule đè cục bộ (`.ast`, `.crs-*`, `.rvo`, `.exl`, `.exv`, `.lu-foot`, `.welcome/.auth/.ob/.exi/.pt/.prx`, `.exr`, `.ext`, `.consent__gate`, `.consent-banner`), nhưng các chỗ sau không có rule đè: các nút trạng thái của phiên ôn ("Tra từ", "Thử lại"…), nút "Luyện tập" ở trang chủ đề, nút "Gửi yêu cầu" trong hộp thoại xuất dữ liệu ở Hồ sơ, nút "Lưu cài đặt" trong hộp cài đặt ôn tập | Token `frontend/src/app/(learner)/learner.css:157`, rule gốc `frontend/src/app/(learner)/learner.css:455-458`; chưa có rule đè: `frontend/src/features/learner-review/review-session.tsx:352,373,388,407` (`.rv-state__actions`, CSS `frontend/src/app/(learner)/learner.css:8824`), `frontend/src/features/learner-lesson/lesson-topics-view.tsx:158` (`.lesson-topics__pager`, `frontend/src/app/(learner)/learner.css:9232`), `frontend/src/features/privacy/privacy-rights-panel.tsx:334` (`.privacy-dialog`, `frontend/src/app/(learner)/learner-web-legal.css:625`), `frontend/src/features/learner-review/review-settings.tsx:170` (`frontend/src/app/(learner)/learner.css:9054`) | axe `color-contrast` 3,21:1 trên nút "Luyện tập" ở `probe/lesson-{vocabulary,grammar}-{desktop-1440,mobile-390}.json`; `shots/current/lesson-vocabulary-desktop-1440.png` | WCAG 1.4.3; Q74, Q92, Q140; khác mobile `mobile/src/theme/tokens.ts:48` |
| W-02 | P2 | khả năng truy cập | Viền ô nhập dùng `--border-default` (sand-300): 1,27:1 trên trắng, 1,22:1 trên cream-50. Ô nhập không có nền khác để nhận ra, nên viền là thông tin cần thiết | `frontend/src/app/(learner)/learner.css:152` (token), `frontend/src/app/(learner)/learner.css:541` (`.input`), kế thừa ở `frontend/src/app/(learner)/learner-web-auth.css:187`, `frontend/src/app/(learner)/learn/assistant/assistant.css:442` (`.ast-input`) | `shots/current/sign-in-desktop-1440.png` | WCAG 1.4.11; cần Q (đổi màu so với mockup) |
| W-03 | P2 | khả năng truy cập | Rãnh tắt của `.switch` slate-300: 1,46:1 so với nền trắng, núm trắng trên rãnh cũng 1,46:1. Admin đã sửa đúng lỗi này bằng slate-500 (5,39:1) | `frontend/src/app/(learner)/learner.css:1563`; dùng ở `frontend/src/features/learner-ai/profile-ai.tsx:121` (công tắc "Giảng viên AI"), `frontend/src/features/privacy/optional-consent-switches.tsx:115`, `frontend/src/features/onboarding/onboarding-plan-form.tsx:322`, `frontend/src/features/learner-lesson/topic-unit-flow.tsx:168`; so `frontend/src/app/admin/admin-ai.css:52-53,77` | `img/learn-profile-desktop-1440.webp`, `img/learn-profile-mobile-390.webp` (công tắc tắt gần như không thấy rãnh) | WCAG 1.4.11; nhất quán web người học–admin |
| W-04 | P2 | khả năng truy cập | Ở chế độ forced-colors, vòng focus mất ở các component tự viết `:focus-visible { outline: none; box-shadow }`. Rule dự phòng `.learner-app :focus-visible { outline: 2px solid CanvasText }` có độ ưu tiên (0,2,0), thua các rule component (0,3,0). Các file mới không có khối forced-colors | Dự phòng `frontend/src/app/(learner)/learner.css:4410-4414`; bị đè ở `frontend/src/app/(learner)/learn/assistant/assistant.css:103-111`, `frontend/src/app/(learner)/learn/courses/courses.css:227-229, 535-536`, `frontend/src/app/(learner)/learner-lesson-units.css:31, 976, 1214, 1265, 1354, 1538, 1569, 1684`, `frontend/src/app/(learner)/learn/exam/exam-list.css:250, 297, 368`, `frontend/src/app/(learner)/learn/exam/history/exam-history.css:57`, `frontend/src/app/(learner)/learn/review/review-overview.css:106`, `frontend/src/app/(learner)/learner.css:2712, 8635, 8647, 8728, 8782` | code (chế độ màu cưỡng bức, không chụp được bằng Chromium mặc định) | WCAG 2.4.7 (forced colors); Q12 |
| W-05 | P2 | khả năng truy cập | Hai vòng focus vẫn dùng màu xanh mờ `rgb(73 196 108 / 70%)` của mẫu cũ: 1,75:1 trên trắng, trái Q12 (jade-700 đặc) | `frontend/src/app/(learner)/learn/exam/exam-list.css:298` (`.exl-sort__summary`), `frontend/src/app/(learner)/learn/exam/history/exam-history.css:58` (`.ehs-card`, `.ehs-link`, `.ehs-tablewrap`) | code | WCAG 1.4.11 (2.4.13 là AAA); Q12 |
| W-06 | P2 | khả năng truy cập | Nút phản hồi AI đang chọn ("Hữu ích"/"Chưa rõ"): chữ jade-700 trên jade-50 chỉ 3,87:1, cỡ 13px | `frontend/src/app/(learner)/learn/assistant/assistant.css:548-552` | code (trạng thái đã bấm "Hữu ích", không chụp) | WCAG 1.4.3; Q93 (làm đậm cùng tông, vd. jade-800 4,97:1) |
| W-09 | P2 | trạng thái rỗng/đang tải/lỗi | Không có `loading.tsx` nào cho 39 trang của nhóm người học. Các trang server render nên khi bấm điều hướng, màn hình đứng yên tới khi backend trả về. Bản demo chạy Oracle free + Cloudflare Tunnel nên độ trễ dễ thấy. Mockup có bộ skeleton `uxd-skel` (state-loading.html), app người học chưa dựng (Mức P2: thời gian chờ ở bản demo chưa đo; nâng P1 nếu đo thấy chờ > 1 giây.) | `frontend/src/app/(learner)/` (0 file `loading.tsx`; đối chiếu admin có, ví dụ `frontend/src/app/admin/content/loading.tsx`) | code | mockup state-loading.html; design-coverage ST-03 |
| W-10 | P2 | trạng thái rỗng/đang tải/lỗi | Ranh giới lỗi duy nhất của người học nằm ở cấp nhóm `(learner)`, nên khi một trang `/learn/*` lỗi, khung web (sidebar, thanh trên) mất hẳn. Trang lỗi dùng thẻ đăng nhập mobile (`.app.auth`). Câu chữ khác mockup: code ghi "Đã có lỗi xảy ra / Không thể kết nối hoặc máy chủ đang gặp sự cố. Vui lòng thử lại sau.", mockup ghi "Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại." và yêu cầu "giữ nguyên sidebar và thanh trên" | `frontend/src/app/(learner)/error.tsx:10-21` | code (không dựng được lỗi trong lượt chụp) | mockup state-offline.html; câu chữ theo Q414 (câu lỗi tải chung = câu hiện tại, TL xác nhận); mất khung sidebar/thanh trên: không có Q |
| W-11 | P2 | trạng thái rỗng/đang tải/lỗi | Không có component trạng thái dùng chung: ≥ 14 cách thể hiện rỗng/lỗi/đang tải do từng tính năng tự viết (`crs-state`, `ast-empty`, `ast-error`, `dict-empty`, `exl-empty`, `ehs-empty`, `exv-empty`, `legal__empty`, `lesson-topics__empty`, `rv-state`, `rvo-state`, `pt-loading`, `exv-media__loading`, `lesson-nf`, `alert alert--error`), mỗi kiểu dùng icon, cỡ, bo góc và nút khác nhau. Mockup có một kiểu `uxd-state` cho 6 danh sách rỗng | `src/components/` chỉ có `ui/icon.tsx`, `ui/hanzi-cells.tsx`; vd. `frontend/src/app/(learner)/learn/courses/courses.css:240-290`, `frontend/src/app/(learner)/learn/assistant/assistant.css:155-173` | `img/exam-history-empty-desktop-1440.webp`, `img/assistant-quota-desktop-1440.webp`; `shots/current/{dictionary-empty,review-empty,assistant-empty}-desktop-1440.png` | mockup `state-empty.html`; Q422 (nhất quán trạng thái) |
| W-13 | P2 | kiểu chữ | `font-weight: 700` tái phát: 64 rule ở trang người học (sau unslop chỉ còn 5 chữ Hán lớn), đều thêm sau 17/11: assistant 3, courses 12, lesson-units 22, onboarding 8 + placement/chọn khoá 14 trong `learner.css`, lộ trình 2 (`frontend/src/app/(learner)/learner.css:2736, 2821`), consent 2 + profile 1. Inter chỉ nạp 400/500/600 (`frontend/src/app/(learner)/layout.tsx:20-21`) nên chữ Latin hiện 600, còn chữ Hán (Noto Sans SC có nạp 700) hiện đậm thật, nên độ đậm không đều | vd. `frontend/src/app/(learner)/learn/assistant/assistant.css:27,64,314`; `frontend/src/app/(learner)/learn/courses/courses.css:19,92,141,277,359,378,429,488,495,798,805,955`; `frontend/src/app/(learner)/learner-lesson-units.css:91…1582` (22 dòng); `frontend/src/app/(learner)/learner.css:9300,9349,9355,9467,9565,9718,9728,9768,9844,9958,9970,10019,10035,10066`; `frontend/src/app/(learner)/learner-web-onboarding.css:711,723,761,807,864,1002,1099,1121`; `frontend/src/app/(learner)/learner-web-legal.css:658` | `img/courses-desktop-1440.webp` | Unslop T2 (tối đa 600) |
| W-22 | P2 | khả năng truy cập | Có ≥ 15 thanh sticky/fixed (thanh trên web 64px, tabbar, footer bài tập/flashcard/placement) nhưng không có `scroll-padding` nào. Phần tử nhận focus khi Tab có thể nằm dưới thanh. Chỉ có 2 `scroll-margin` (landing, xem lại thi) | `frontend/src/app/(learner)/learner-web.css:359` (`.w-top`), `frontend/src/app/(learner)/learner.css:2020` (`.tabbar`), `:1141`, `:3256`, `:8659`, `:9589`; `scroll-margin` chỉ ở `frontend/src/app/(learner)/learner-web-landing.css:143`, `frontend/src/app/(learner)/learn/exam/attempts/[attemptId]/review/exam-review.css:349` | code + `probe/consent-desktop-1440.json` (1 phần tử focus ngoài khung nhìn) | WCAG 2.4.11 (chưa đo thật) |
| W-27 | P2 | nhất quán web–mobile | Nút chính: web dùng token jade-600, mobile dùng jade-800 (W-01). Độ đậm: mobile nạp `Inter_700Bold`, `NotoSerif_700Bold`, web chỉ tới 600 (unslop T2), nên tiêu đề hai bên khác nhau. Cả hai đều chưa có token chuyển động | `frontend/src/app/(learner)/learner.css:157` vs `mobile/src/theme/tokens.ts:48`; `frontend/src/app/(learner)/layout.tsx:20-33` vs `mobile/src/theme/tokens.ts:67-71` | code | Q422 (nhất quán web–mobile) |
| W-31 | P2 | trạng thái rỗng/đang tải/lỗi | Trang Ngữ pháp/Từ vựng của bài khi chưa có nội dung chỉ có một dòng chữ "Bài này chưa có nội dung ngữ pháp." giữa trang trống, không icon, không gợi ý bước tiếp, khác kiểu thẻ rỗng của mockup `state-empty.html` | `frontend/src/features/learner-lesson/lesson-topics-view.tsx:93` | `img/lesson-grammar-desktop-1440.webp` | mockup `state-empty.html`; Q422 (trạng thái rỗng) |
| W-07 | P3 | khả năng truy cập | Thông báo lỗi khi làm bài thi có màu cinnabar-600, 4,22:1, cỡ 14px | `frontend/src/app/(learner)/learner.css:6741-6745` (`.ext-error`) | code (lỗi lưu bài thi, không dựng trong lượt chụp) | WCAG 1.4.3; Q79 (đã có `--cinnabar-700` 5,18:1) |
| W-08 | P3 | khả năng truy cập | Chữ `--text-subtle` (stone-500) 3,86:1 trên trắng, 3,70:1 trên cream-50, được dùng cho placeholder của ô nhập chung, lớp `.subtle` và `.divider-text` | `frontend/src/app/(learner)/learner.css:551-553` (`.input::placeholder`), `frontend/src/app/(learner)/learner.css:4571-4572`, `frontend/src/app/(learner)/learner.css:364` (`.subtle`), `frontend/src/app/(learner)/learner.css:614` (`.divider-text`; web đè ở `frontend/src/app/(learner)/learner-web-auth.css:246`) | `shots/current/sign-in-desktop-1440.png` (chữ gợi ý ô nhập) | WCAG 1.4.3 (áp cho placeholder) |
| W-12 | P3 | câu chữ | Câu "mất kết nối" có 4 bản khác nhau. Cùng một lỗi tải tệp nghe, một chỗ viết "audio", 6 chỗ khác viết "âm thanh" | `frontend/src/features/learner-exam/exam-take.tsx:80` ("…Kiểm tra kết nối mạng rồi thử lại."), `frontend/src/features/learner-exam/exam-labels.ts:63` và `frontend/src/app/(learner)/learn/exam/history/page.tsx:178` ("…Kiểm tra kết nối rồi thử lại."), `frontend/src/features/learner-auth/learner-auth-messages.ts:13` ("…Kiểm tra mạng và thử lại."); `frontend/src/features/learner-lesson/listening-exercise.tsx:25` ("Không tải được audio.") | code | mockup state-offline.html; nhất quán câu chữ |
| W-14 | P3 | kiểu chữ | `text-transform: uppercase` tái phát (sau unslop = 0). Các chỗ này chép đúng mockup (`ux-b.css:602, 626`, `vocab-unit.css:19`) nên cần chốt: theo T1 hay theo mockup | `frontend/src/app/(learner)/learn/assistant/assistant.css:66` (nhóm "Hôm nay"), `:316` (tiêu đề nguồn); `frontend/src/app/(learner)/learner-lesson-units.css:894` (`.g-kicker`); `frontend/src/app/(learner)/learner.css:9469` (`.pt-kicker`), `:9720` (`.prx-kicker`) | `shots/current/assistant-list-desktop-1440.png` (nhãn nhóm "HÔM NAY") | Unslop T1; cần Q |
| W-15 | P3 | kiểu chữ | Cỡ chữ dưới 12px hoặc số lẻ (sau unslop = 0): tiêu đề ô thống kê màn hoàn thành bài 0.71rem (11,36px); chữ radar placement 11.5px/12.5px (SVG co theo viewBox, ở 390px còn nhỏ hơn); `3.2rem` | `frontend/src/app/(learner)/learner-lesson-units.css:296`; `frontend/src/app/(learner)/learner.css:9837, 9843`; `frontend/src/app/(learner)/learner-web.css:2214` | `img/placement-result-mobile-390.webp` (chữ radar) | thang cỡ chữ |
| W-16 | P3 | kiểu chữ | Courses dùng 24 cỡ chữ viết thẳng (28 dùng token): 1.0625rem (17px, không có trong thang), 0.875rem (14px, không có trong thang), 1.375rem (trùng `--fs-xl`) | `frontend/src/app/(learner)/learn/courses/courses.css:20, 27, 140, 216, 276, 283` | `img/courses-desktop-1440.webp` | thang cỡ chữ |
| W-17 | P3 | khoảng cách | Lệch lưới 4px tái phát: 61 khai báo (sau unslop còn 8 khai báo cố ý). Phần lớn ở courses (30) và placement (14): `gap: 14px`, `padding: 18px 16px`, `10px 14px`, `6px`, `3px`; placement `58px 21px`, `26px`, `19px`, `22px` | `frontend/src/app/(learner)/learn/courses/courses.css:9,10,33,34,56,96,128,154,173,179,181,288,289,296,326,346,358,372,373,416,440,448,502,503,532,595,597,621,625,889`; `frontend/src/app/(learner)/learner.css:9405,9412,9413,9417,9465,9474,9487,9514,9524,9591,9592,9663,9683,9712`; `frontend/src/app/(learner)/learner.css:1177,1204,1243,1245` (`.ob-option`, `.ob-note` 01/12) | `img/courses-desktop-1440.webp` | lưới 4px |
| W-18 | P3 | màu và bề mặt | Hex trần tái phát: 15 dòng (sau unslop = 0 ngoài comment). Một số trùng token đã có: `#fbfefc` = `--jade-25`, `#7a5300` = `--text-on-amber`, `#b3261e` = `--ex-wrong-text`, `#fff` = `--white`; `#05664f` gần `--ex-btn-hover` | `frontend/src/app/(learner)/learn/assistant/assistant.css:266, 520`; `frontend/src/app/(learner)/learn/courses/courses.css:223, 235, 271, 376`; `frontend/src/app/(learner)/learner-lesson-units.css:101, 322, 707, 1700, 1721`; `frontend/src/app/(learner)/learner.css:1189, 1236, 8619, 9820` | `img/courses-desktop-1440.webp` | hex trần; ADR-008 |
| W-19 | P3 | màu và bề mặt | Bo góc ngoài thang: `14px` cho thẻ courses (thang có 12/16), `10px`, `6px`; tổng toàn CSS: 34× `10px`, 18× `14px`, 14× `6px`, 6× `9px` | `frontend/src/app/(learner)/learn/courses/courses.css:130, 249, 298, 335, 374, 450, 504`; `frontend/src/app/(learner)/learner-lesson-units.css:289` | `img/courses-desktop-1440.webp` | thang bo góc (token `--r-*`) |
| W-20 | P3 | khả năng truy cập | Nút icon trên thanh app (mobile) của Tra từ/Chi tiết từ/Ôn tập bị ép cao 41px, trong khi Q69 đã chốt 44px cho nút app bar | `frontend/src/app/(learner)/learner.css:4496-4499`; `frontend/src/app/(learner)/learn/review/review-overview.css:36-39` | `probe/review-mobile-390.json` (nút Quay lại 44×41) | quy ước 44px; Q69 |
| W-21 | P3 | khả năng truy cập | Danh sách đề ở mobile: nút sắp xếp cao 25px, chip kỹ năng cao 36px; chip cấp (HSK 1…7–9) cao 32–34px (`.exl-chip` min-height 2rem) | `frontend/src/app/(learner)/learn/exam/exam-list.css:269` (`.exl-sort__summary`), `:244` (`.exl-chips--skills .exl-chip`), `frontend/src/app/(learner)/learn/exam/exam-list.css:210` (`.exl-chip`) | `probe/learn-exam-mobile-390.json` (nút sắp xếp 84×25) | quy ước 44px (WCAG 2.5.8 AA vẫn đạt) |
| W-23 | P3 | chuyển động | Animate thuộc tính layout: thanh tiến độ transition `width`; vạch đo ghi âm animate `height` lặp vô hạn | `frontend/src/app/(learner)/learner.css:1609`; `frontend/src/app/(learner)/learner-lesson-units.css:1062, 1115-1118` | `probe/review-session-done-desktop-1440.json` (transition `width` trên `span.pct-*`) | Q423 (chỉ transform/opacity) |
| W-24 | P3 | chuyển động | Không có token easing; thời lượng viết thẳng ngoài `--dur*`: 360ms + cubic-bezier lặp 2 nơi, 0.4s, 0.3s, 1.2s, 1s, 0.9s; easing lẫn lộn (mặc định `ease`, `ease-out`, `ease-in-out`, cubic-bezier) | `frontend/src/app/(learner)/learner-web.css:103`, `frontend/src/app/(learner)/learner.css:4020`, `:3697`, `frontend/src/app/(learner)/learner-lesson-units.css:1046, 1062, 1758`, `frontend/src/app/(learner)/learn/assistant/assistant.css:376` | code | ADR-008 (token); Q423 |
| W-25 | P3 | chuyển động | `.input` và `.dict-item` transition `box-shadow`, nên vòng focus Q12 hiện dần trong 150ms. Hai chỗ khác đã cố ý tránh việc này | `frontend/src/app/(learner)/learner.css:546-548`, `:4652-4654`; so `frontend/src/app/(learner)/learner-web.css:761`, `frontend/src/app/(learner)/learner.css:3941` | code | Q12 |
| W-26 | P3 | chuyển động | Rule reduce toàn cục không đặt lại `animation-delay`. Stagger sắp làm (Q423) sẽ để khối ẩn suốt thời gian trễ khi bật giảm chuyển động | `frontend/src/app/(learner)/learner.css:250-255`; `frontend/src/app/styles.css:263-271` | code | Q423 (WCAG 2.3.3 là AAA) |
| W-28 | P3 | bố cục | Trợ lý AI web thiếu 2 phần tử có trong mockup: ô "Tìm cuộc trò chuyện" và nút "Sao chép" dưới câu trả lời. Không tìm thấy Q cho phép (đã tra Q404, Q406, Q411, Q415, Q416) | mockup `docs/ui_reference/web/assistant.html:69-70, 137`; code `frontend/src/features/learner-ai/assistant-list.tsx` (không có ô tìm), `frontend/src/features/learner-ai/ai-feedback.tsx:96` (chỉ có nhóm đánh giá) | `img/assistant-chat-mobile-390.webp`; `shots/current/assistant-chat-desktop-1440.png` | mockup assistant.html |
| W-29 | P3 | khả năng truy cập | Vùng cuộn tin nhắn (`role="log"`, `max-height: 560px; overflow-y: auto`) không có `tabIndex`. Trình duyệt chưa tự cho focus vào vùng cuộn thì không cuộn được bằng bàn phím | `frontend/src/features/learner-ai/assistant-panel.tsx:276-281`; `frontend/src/app/(learner)/learn/assistant/assistant.css:231-238` | code | WCAG 2.1.1 |
| W-30 | P3 | màu và bề mặt | Token theo màn phình to và trùng nhau: 34 biến `--exam-*`/`--ex-*`/`--path-*` trong khối chính, cộng các khối cục bộ `--m03-*`, `--rv-*`, `--exr-*`, `--rvo-heat-*` với giá trị trùng (`#101528` ×3, `#0a8460` ×3, `#efedea` ×3, `#f6f5f2` ×2) | `frontend/src/app/(learner)/learner.css:66-124, 4441-4450, 5709-5717, 8475-8479`; `frontend/src/app/(learner)/learn/review/review-overview.css:9-18` | code | ADR-008 §3 (3 lớp token) |
| W-32 | P3 | khả năng truy cập | Kết quả thi ở 390: link "Lịch sử thi" trên thanh trên chỉ cao 25px (đo 101×25) | `frontend/src/app/(learner)/learner.css:5770-5776` | `shots/current/exam-result-mobile-390.png`; `probe/exam-result-mobile-390.json` | quy ước 44px; Q69 |
| W-33 | P3 | khả năng truy cập | Xem lại bài thi ở 390: ô số câu 40×38 (dưới 400px hạ `min-height` còn 38px) | `frontend/src/app/(learner)/learn/exam/attempts/[attemptId]/review/exam-review.css:697-699` | `shots/current/exam-review-mobile-390.png`; `probe/exam-review-mobile-390.json` | quy ước 44px (WCAG 2.5.8 AA vẫn đạt) |
| W-34 | P3 | bố cục | Hồ sơ ở 1440: thẻ tên (lưới avatar + tên + Đăng xuất) hẹp hơn và không thẳng mép phải với hai khối "Xếp trình độ", "Quyền riêng tư & dữ liệu" bên dưới (rộng hết khung), nên trang trông lệch | `frontend/src/app/(learner)/learner-web.css:1125-1180` | `img/learn-profile-desktop-1440.webp` | Q422 (chất lượng thị giác); lưới bố cục |
| W-35 | P3 | nhất quán web–mobile | Kết quả xếp trình độ dùng ảnh mockup có khiên vàng, dải ruy băng và các mảnh giấy màu rải quanh, trong khi màn hoàn thành bài đã bỏ confetti và vòng nguyệt quế (unslop M4, Q343). Hai màn "kết quả" của cùng app nói hai giọng khác nhau | `frontend/src/features/learner-placement/placement-hero-badge.tsx:17` (`/images/learner/placement-hero.png`) | `img/placement-result-mobile-390.webp` | Q343, Q423 (không game hoá); mockup `placement-result.html` (ảnh theo mẫu) |

### 4.2 Web admin (12)

| Mã | Mức | Nhóm | Mô tả | Vị trí | Ảnh minh chứng | Tiêu chuẩn vi phạm |
| --- | --- | --- | --- | --- | --- | --- |
| A-01 | P2 | khả năng truy cập | Focus toàn admin là `outline: none` + box-shadow. Không có khối forced-colors cho focus (chỉ có cho badge), nên ở Windows High Contrast không thấy được phần tử đang focus | `frontend/src/app/admin/admin.css:122-126`; forced-colors duy nhất `frontend/src/app/admin/admin.css:587-591`; tương tự `frontend/src/app/admin/admin-ai-feedback.css:43-46, 76-79` | code (chế độ màu cưỡng bức) | WCAG 2.4.7; Q12 |
| A-02 | P2 | khả năng truy cập | Viền `.adm-input` slate-200: 1,24:1 trên trắng | `frontend/src/app/admin/admin.css:448` (cũng `:485`, `:649`) | `shots/current/admin-users-desktop-1440.png` | WCAG 1.4.11 |
| A-03 | P2 | trạng thái rỗng/đang tải/lỗi | 5 khu không có `loading.tsx`/`error.tsx`: ai, ai-feedback, questions, tests, users; content, exercises, import, media thì có skeleton + thẻ trạng thái. Phản hồi AI hiện chữ trần "Đang tải…" trong `.adm-empty` thay vì skeleton | `frontend/src/app/admin/ai/page.tsx`, `frontend/src/app/admin/ai-feedback/page.tsx`; `frontend/src/features/admin-ai/ai-feedback-list.tsx:226-228` | code | nhất quán admin; mockup state-loading.html |
| A-04 | P3 | màu và bề mặt | Admin không có lớp semantic (component gọi thẳng `--adm-slate-500`, `--adm-navy-900`…) và không có token bóng/bo pill: bóng viết thẳng `0 24px 64px rgb(7 20 48 / 24%)` (2 file), `0 1px 2px rgb(0 0 0 / 20%)`, `999px` ×7 | `frontend/src/app/admin/admin-ai.css:5-6, 91`; `frontend/src/app/admin/admin-users.css:161`; `frontend/src/app/admin/admin-questions.css:377` | code | ADR-008 §3 |
| A-05 | P3 | kiểu chữ | `font-weight: 700` ở trang AI Ops; admin chỉ nạp Inter 400–600, nên khai báo này không có tác dụng và trái T2 | `frontend/src/app/admin/admin-ai.css:22, 45`; `frontend/src/features/admin-shell/admin-fonts.ts:12` | `shots/current/admin-ai-desktop-1440.png` | Unslop T2 |
| A-06 | P3 | chuyển động | Skeleton shimmer animate `background-position` (vẽ lại mỗi khung), chưa chuyển sang `transform` trên pseudo-element | `frontend/src/app/admin/admin.css:957-962` | `probe/admin-content-desktop-1440.json` (`adm-shimmer` 1.2s chạy lúc tải) | Q423 |
| A-07 | P3 | icon | Link quay lại viết mũi tên bằng ký tự "← Bài học", trong khi các chỗ khác dùng `AdminIcon chevron-left` | `frontend/src/features/content/topic-form.tsx:239`; so `frontend/src/features/content/content-table.tsx:211` | code | unslop I4 (icon sprite) |
| A-08 | P3 | khả năng truy cập | Nút "Xem thêm" trong bảng Phản hồi AI chỉ cao 24px; admin ≤900px có giao diện drawer cho màn chạm | `frontend/src/app/admin/admin-ai-feedback.css:61-62` | `shots/current/admin-ai-feedback-desktop-1440.png` | quy ước 44px (2.5.8 AA vẫn đạt) |
| A-09 | P3 | bố cục | Thanh lọc Phản hồi AI cuộn ngang nhưng ẩn thanh cuộn, nên ở màn hẹp không có dấu hiệu còn nút bị khuất | `frontend/src/app/admin/admin-ai-feedback.css:10-11` | `shots/current/admin-ai-feedback-mobile-390.png` | Q422 (chất lượng thị giác); thiếu dấu hiệu còn nội dung cuộn ngang |
| A-10 | P3 | câu chữ | Trang 403 (tài khoản không phải quản trị đã đăng nhập): nút vẫn ghi "Đăng nhập". Màu mặc định jade-800 (5,3:1, đúng Q92); axe đo 4,13:1 vì lúc chụp con trỏ nằm trên nút (nền hover jade-700, `admin.css:369-371`), nên trạng thái hover dưới AA | `frontend/src/app/forbidden/page.tsx:35-40`; `frontend/src/app/admin/admin.css:369-371` | `shots/current/admin-forbidden-desktop-1440.png`; `probe/admin-forbidden-desktop-1440.json` | WCAG 1.4.3 (trạng thái hover); câu chữ khớp ngữ cảnh |
| A-11 | P3 | khả năng truy cập | Bảng lịch sử bản sửa ở màn sửa câu hỏi là vùng cuộn ngang không nhận focus và không có phần tử focus được bên trong (axe `scrollable-region-focusable`), nên không cuộn được bằng bàn phím | `frontend/src/features/questions/question-history.tsx:47` | `probe/admin-question-edit-desktop-1440.json` | WCAG 2.1.1 |
| A-12 | P3 | khả năng truy cập | Nút admin cao 40px (`.adm-btn`), nút hàng 36px (`.adm-btn--sm`: đổi vai trò, khoá, xoá, quyền AI ở 20 dòng người dùng), ô tích gốc 13×13 (Premium, Khoá ở màn chủ đề) — dưới quy ước 44px của dự án; admin ≤ 900px có giao diện drawer cho màn chạm | `frontend/src/app/admin/admin.css:349`, `:405` | `probe/admin-users-desktop-1440.json`, `probe/admin-topic-edit-desktop-1440.json` | quy ước 44px (WCAG 2.5.8 AA vẫn đạt) |

### 4.3 Trang công khai (11)

| Mã | Mức | Nhóm | Mô tả | Vị trí | Ảnh minh chứng | Tiêu chuẩn vi phạm |
| --- | --- | --- | --- | --- | --- | --- |
| P-01 | P1 | câu chữ | Mọi URL không khớp ngoài `notFound()` của người học (vd. `/abc`, gõ sai `/sign-inn`) rơi vào 404 gốc bằng tiếng Anh: "Page not found / The requested workspace does not exist." và nút "Open exercises" dẫn tới `/admin/exercises`. Trang có `<html lang="vi">`, palette `:root` cũ. Q414 chỉ phủ `notFound()` bên trong nhóm người học | `frontend/src/app/not-found.tsx:5-17` | `img/public-not-found-desktop-1440.webp` | Q414 (tinh thần); WCAG 3.1.1; mockup lesson-not-found.html |
| P-02 | P2 | câu chữ | Trang lỗi toàn cục bằng tiếng Anh ("Console unavailable", "Try again") và đặt `<html lang="en">` | `frontend/src/app/global-error.tsx:30-44` | code | WCAG 3.1.1; mockup state-offline.html |
| P-03 | P2 | khả năng truy cập | Viền ô nhập ở các trang đăng nhập/đăng ký kế thừa sand-300 (1,27:1), cùng gốc với W-02 | `frontend/src/app/(learner)/learner-web-auth.css:187-192` ← `frontend/src/app/(learner)/learner.css:541` | `shots/current/sign-in-desktop-1440.png` | WCAG 1.4.11 |
| P-05 | P2 | câu chữ | Nội dung pháp lý vẫn là "Nội dung đang được cập nhật." (đã biết: C10 giữ chờ M1.7b2/M2.1f), PO sẽ thấy khi demo | `frontend/src/app/(learner)/terms/page.tsx:45, 83`; `frontend/src/app/(learner)/privacy/page.tsx:38, 76` | `shots/current/privacy-desktop-1440.png`, `shots/current/terms-desktop-1440.png` | C10 (unslop), design-coverage §6.1 |
| P-08 | P2 | bố cục | Đăng ký: nút "Tạo tài khoản" bị khoá cho tới khi tích ô đồng ý, nhưng ô này nằm cuối thẻ (đúng chỗ dòng thụ động của mockup mà Q188 thay), dưới ba nút mạng xã hội và dòng "Đã có tài khoản?", nên người dùng không thấy lý do nút bị khoá | `frontend/src/features/learner-auth/learner-register-form.tsx:166-180` | `img/sign-up-desktop-1440.webp` | WCAG 3.3.2 (hướng dẫn gần điều khiển); Q188 quy định ô tích thay dòng thụ động cuối thẻ, nên dời ô cần Q mới (Q439) |
| P-04 | P3 | kiểu chữ | Kicker của trang Đồng ý dùng 700 + uppercase + letter-spacing (web), tiêu đề 700 (mobile) | `frontend/src/app/(learner)/learner-web-legal.css:238, 244, 406-408` | `shots/current/consent-desktop-1440.png` (kicker "CẬP NHẬT CHÍNH SÁCH") | Unslop T1, T2 |
| P-06 | P3 | khả năng truy cập | Placeholder ô nhập 3,86:1 (cùng gốc W-08) | `frontend/src/app/(learner)/learner.css:551-553` | `shots/current/sign-in-desktop-1440.png` | WCAG 1.4.3 |
| P-07 | P3 | màu và bề mặt | Hai trang này dùng token `:root` cũ: `--jade-700` #087a65, `--focus-ring` #16a085, serif Noto Serif CJK, khác thương hiệu người học | `frontend/src/app/styles.css:7-9, 44, 59`; `.state-card` `styles.css:226` | code | ADR-008; Q422 (giữ thương hiệu) |
| P-09 | P3 | khả năng truy cập | Số "404" trên trang không tìm thấy gốc có màu slate-300 trên trắng, axe đo 1,51:1 | `frontend/src/app/styles.css:235-240` | `img/public-not-found-desktop-1440.webp`; `probe/public-not-found-desktop-1440.json` | WCAG 1.4.3 |
| P-10 | P3 | câu chữ | Trang chào vẫn ghi "Trợ lý AI · Sắp có" và FAQ "Khi nào có Phát âm và Trợ lý AI?" trong khi trợ lý AI đã có trên web và mobile (mới mở cho tài khoản được cấp quyền, Q393). Cần PO chốt cách giới thiệu | `frontend/src/features/learner-landing/learner-landing-content.ts:128`, `:159-161` | `shots/current/landing-desktop-1440.png` | Q84 đặt Trợ lý AI trong nhóm "Sắp có"; tính năng đã có cho tài khoản được cấp quyền (Q393) → Q437 |
| P-11 | P3 | khả năng truy cập | Trang Đồng ý: hai link "Đọc Điều khoản sử dụng", "Đọc Chính sách bảo mật" cao 23px ở 390 | `frontend/src/app/(learner)/learner-web-legal.css:291-294` | `shots/current/consent-mobile-390.png`; `probe/consent-mobile-390.json` | quy ước 44px |

### 4.4 Mobile (36)

| Mã | Mức | Nhóm | Mô tả | Vị trí | Ảnh minh chứng | Tiêu chuẩn vi phạm |
| --- | --- | --- | --- | --- | --- | --- |
| MB-01 | P1 | khả năng truy cập | Bong bóng câu hỏi của người học trong chat AI: chữ `#fbfaff` trên `#8b78e0` chỉ 3,45:1; giờ gửi `#eceaff` cỡ 11 chỉ 3,03:1. Đây là màn demo tính năng AI | `mobile/src/app/assistant/[id].tsx:265`, `:277`, `:278` | `~/hsk-evidence/m74d3-d/and/shots/07-new-turn-block-under-newest.png` | WCAG 1.4.3; Q93 (chữ dưới AA phải làm đậm cùng tông) |
| MB-02 | P1 | câu chữ | "Điều khoản sử dụng" và "Chính sách bảo mật" ở đăng ký/đăng nhập tô màu link nhưng chỉ là chữ thường, bấm không làm gì. Comment `shortcut` ghi "terms/privacy screens come with M7.7b", nay route `/terms`, `/privacy` đã có (M7.7c-G) mà link chưa nối | `mobile/src/ui/auth-chrome.tsx:88-95` | code | WCAG 4.1.2 (trông như link, không có role/hành động); `sign-up.html` (link thật) |
| MB-03 | P2 | kiểu chữ | 9 kiểu chữ không có `fontFamily` nên chạy font hệ thống (Roboto/SF) thay vì Inter: hộp lỗi đăng nhập, chữ trong ô nhập, phụ đề "Đăng nhập để tiếp tục học", chữ "hoặc", toast, dòng điều khoản, chữ lỗi màn khởi động, chữ màn hết phiên | `mobile/src/ui/alert.tsx:25`; `mobile/src/ui/text-field.tsx:71`; `mobile/src/ui/auth-chrome.tsx:138`, `:142`, `:144`, `:145`; `mobile/src/app/index.tsx:56`; `mobile/src/app/session-expired.tsx:58`; `mobile/src/ui/exercise-bodies.tsx:404` (ô nhập bài tập) | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-15-release-network-error.png` | mockup `shared/css/tokens.css` (`--font-sans` Inter); `theme/tokens.ts:63-66` (font mang trọng lượng trong tên) |
| MB-04 | P2 | khả năng truy cập | Chữ jade-700 cỡ nhỏ trên nền kem chỉ 3,97:1 (trên trắng 4,13:1): tab cấp đang chọn ở Học (12,5px), kicker "Cập nhật chính sách" (13px), kicker giới thiệu đề (13px), link điều khoản (13px), link trong bảng viết (12px) | `mobile/src/app/learn.tsx:159`; `mobile/src/app/consent.tsx:164`; `mobile/src/app/exam/[testId].tsx:179`; `mobile/src/ui/auth-chrome.tsx:146`; `mobile/src/ui/writing-board.tsx:393` | code (script `contrast.js`) | WCAG 1.4.3; Q93; web đã sửa đúng chỗ này ("Q80: jade-800, 5.09:1 on cream" ở `frontend/src/app/(learner)/learner.css:999`) |
| MB-05 | P2 | khả năng truy cập | Chữ cái A/B/C/D của câu placement: chữ trắng 16px đậm trên jade-600, 3,22:1 | `mobile/src/ui/placement-question.tsx:143-144` | `~/hsk-evidence/m77c-f1/and/and-03-test-from-onboarding.png` | WCAG 1.4.3 |
| MB-06 | P2 | khả năng truy cập | Chữ gợi ý trong ô nhập (placeholder) dùng `textSubtle` stone-500, 3,86:1 trên trắng | `mobile/src/ui/text-field.tsx:29`; `mobile/src/theme/tokens.ts:43` | code | WCAG 1.4.3 |
| MB-07 | P2 | khả năng truy cập | Tương phản thành phần không phải chữ: viền ô nhập sand-300 1,27:1; rãnh công tắc khi tắt sand-400 1,49:1; phần đã chạy của thanh tiến độ jade-600 trên rãnh sand-300 2,54:1; nút xoá ô tìm `#b2b2b4` 2,12:1 | `mobile/src/ui/text-field.tsx:75`; `mobile/src/ui/profile-consent-switches.tsx:95`, `mobile/src/ui/profile-ai.tsx:91`, `mobile/src/app/onboarding/plan.tsx:147`; `mobile/src/ui/progress.tsx:21-22`; `mobile/src/ui/dictionary-bar.tsx:16`, `mobile/src/app/dictionary/index.tsx:110` | `~/hsk-evidence/m77c-g/and/m-profile.png` (công tắc tắt gần như không thấy rãnh) | WCAG 1.4.11 |
| MB-08 | P2 | khả năng truy cập | Phóng chữ lớn: nhãn tab bar không giới hạn dòng/cỡ, "Trang chủ" xuống hai dòng và bị cắt sát mép trái | `mobile/src/ui/tab-bar.tsx:39`, `:52` | `~/hsk-evidence/m77c-f1/and/and-12-learn-offline.png` | WCAG 1.4.4; Apple HIG Dynamic Type |
| MB-09 | P2 | bố cục | Biểu đồ radar kết quả placement chỉ có 2 kỹ năng (Đọc hiểu, Viết, vì Q372 bỏ Nghe) nên vẽ thành một đoạn thẳng, không đọc được như biểu đồ | `mobile/src/ui/placement-radar.tsx:22-34` | `~/hsk-evidence/m77c-f1/and/and-14-result-large.png` | mockup `placement-result.html` (radar nhiều trục); Q372 |
| MB-10 | P2 | màu và bề mặt | Theme chỉ có một phần bảng màu: 202 mã hex viết thẳng ở 54 file. Riêng màu lỗi/đỏ có 7 giá trị khác nhau (`#b3261e`, `#9b2a22`, `#c0392b`, `#c73429`, `#e0453a`, `#e2553a`, `#e24d1f`); amber có `#7a5300` và `#9a5b00`; `#2a2f45` viết lại 5 lần dù đã có `semantic.textBody` | `mobile/src/ui/feedback-card.tsx:13`, `:37`; `mobile/src/ui/screen-state.tsx:17-18`; `mobile/src/ui/profile-ai.tsx:132`; `mobile/src/app/onboarding/plan.tsx:40`; `mobile/src/theme/tokens.ts:5-35` | code | `theme/tokens.ts:1-4` tự ghi "copied from tokens.css"; web có token `--ex-wrong-text`, `--alert-error-text`, `--cinnabar-500` |
| MB-14 | P2 | kiểu chữ | Chữ quá nhỏ: 9px (nhãn HSK trên kết quả tra từ), 10px (tab cấp ở Học, nhãn thanh "bài tiếp", pinyin/nhãn kết quả tra từ), 10,56px (nghĩa ở kết quả tra từ) | `mobile/src/app/dictionary/index.tsx:217`, `:219`, `:230`, `:232`; `mobile/src/app/learn.tsx:158`; `mobile/src/ui/next-lesson-bar.tsx:66` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-11-dictionary.png` | Apple HIG (cỡ tối thiểu 11pt); thang `--fs-xs` 12px |
| MB-23 | P2 | bố cục | Màn học từ, luyện tập, ôn thẻ: nội dung dồn lên trên, nút dồn xuống đáy, giữa trống khoảng 45–55% chiều cao | `mobile/src/ui/vocabulary-flow.tsx:149`; `mobile/src/ui/exercise-player.tsx:327`; `mobile/src/app/review/session.tsx:228` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-05-unit-cards.png`, `~/hsk-evidence/m77b-2c/and/f20-quiz.png`, `~/hsk-evidence/m77c-d/and/d12-front.png` | Q422 (nâng chất lượng thị giác) |
| MB-24 | P2 | trạng thái rỗng/đang tải/lỗi | Có 4 kiểu "đang tải": khung xương `ScreenState` (đa số màn), vòng quay + chữ (phiên ôn), chỉ chữ "Đang tải câu hỏi…" (placement), vòng quay trơn (khởi động). Phiên ôn còn tự viết `State` riêng thay vì `StateBlock` chung | `mobile/src/ui/screen-state.tsx:53-73`; `mobile/src/app/review/session.tsx:33-44`, `:117-122`; `mobile/src/app/onboarding/placement/test/index.tsx:126-127`; `mobile/src/app/index.tsx:48` | code | mockup `state-loading.html` (một kiểu khung xương) |
| MB-26 | P2 | câu chữ | Lỗi mạng trong mobile có 6 câu khác nhau cho cùng một tình huống: "…Kiểm tra kết nối mạng rồi thử lại.", "…Kiểm tra mạng và thử lại.", "…Kiểm tra kết nối rồi thử lại.", "Không kết nối được. Kiểm tra mạng rồi thử lại.", bản thi có thêm câu lưu bài | `mobile/src/ui/screen-state.tsx:10`; `mobile/src/auth/auth-messages.ts:19`; `mobile/src/exam/exam-list-model.ts:39`; `mobile/src/exam/exam-history-model.ts:21`; `mobile/src/profile/profile-model.ts:65`; `mobile/src/consent/consent-model.ts:10`; `mobile/src/app/onboarding/plan.tsx:32`; `mobile/src/exam/exam-model.ts:161` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-15-release-network-error.png` | nhất quán câu chữ (web cũng có nhiều bản, xem mục 5) |
| MB-27 | P2 | nhất quán web–mobile | Câu lỗi tải chung: mobile "Không tải được nội dung. Vui lòng thử lại.", web người học dùng "Không thể kết nối hoặc máy chủ đang gặp sự cố. Vui lòng thử lại sau." (Q414/Q411) | `mobile/src/ui/screen-state.tsx:11` | code | Q411, Q414 |
| MB-32 | P2 | chuyển động | Gần như không có chuyển động: không có hiệu ứng cho đúng/sai, lật thẻ ôn, toast, thanh tiến độ, hoàn thành bài; web đã có `toast-in`, `ex-pop`, `mt-shake`, `done-rise` | `mobile/src/ui/toast.tsx:26-29`; `mobile/src/ui/review-card.tsx:59`; `mobile/src/ui/progress.tsx:15`; `mobile/src/ui/done-screen.tsx` | `~/hsk-evidence/m77b-2c/and/f23-lesson-complete-tb.png` | Q423; nhất quán web–mobile (`frontend/src/app/(learner)/learner.css:649`, `:3278`, `:3697`, `:4020`) |
| MB-11 | P3 | màu và bề mặt | Tím của AI có 5 giá trị khác nhau, không có token: `#6a55cf` (ô Trang chủ), `#7a63d6`/`#8b78e0` (chat), `#efecfb`/`#efebfd` (nền); web là `--violet-600 #7b61d9`, `--violet-100 #efebfd` | `mobile/src/app/home.tsx:31`; `mobile/src/app/assistant/[id].tsx:265`; `mobile/src/ui/assistant-extras.tsx:201`, `:220`; `mobile/src/ui/unit-blocks.tsx:78` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-03-home.png` | `frontend/src/app/(learner)/learner.css:49-50` |
| MB-12 | P3 | màu và bề mặt | Bảng màu riêng `m03` (9 màu, ví dụ `jade #0a8460`, `ink #101528`) khai trong một component rồi được màn khác import; `#0a8460` không trùng jade-700 hay jade-800 | `mobile/src/ui/dictionary-bar.tsx:9-19`; `mobile/src/ui/review-calendar.tsx:7` | code | token nằm ngoài `mobile/src/theme` |
| MB-13 | P3 | màu và bề mặt | Không có token bóng đổ. 7 chỗ tự viết bóng, trộn hai API (`boxShadow` chuỗi và `shadow*` + `elevation`), độ mờ 0,04–0,16 khác nhau | `mobile/src/ui/word-menu.tsx:51-55`; `mobile/src/ui/next-lesson-bar.tsx:59-63`; `mobile/src/ui/review-card.tsx:116`; `mobile/src/app/review/index.tsx:144`; `mobile/src/app/lesson/[id].tsx:389-393`; `mobile/src/app/dictionary/[id].tsx:255`; `mobile/src/ui/lesson-trail.tsx:170` | code | web `--shadow-card`, `--shadow-float` |
| MB-15 | P3 | kiểu chữ | 156 lần viết thẳng `fontSize` số, 37 giá trị khác nhau (11,5; 14,7; 15,5; 18,4; 19,5; 20,8; 21,4…), so với thang 7 bậc của theme (332 lần dùng token) | `mobile/src/theme/tokens.ts:56`; ví dụ `mobile/src/app/lesson/[id].tsx:352`, `:399`, `:405` | code | thang `--fs-*` của web/mockup |
| MB-16 | P3 | khoảng cách | 236/411 giá trị padding/margin/gap viết thẳng lệch lưới 4px (nhiều nhất: 2, 10, 14, 6, 18, 22); có cả số lẻ 12,8 và 4,8 | `mobile/src/ui/toast.tsx:40`; `mobile/src/app/lesson/[id].tsx:382` | code | lưới 4px (`--sp-*`) |
| MB-17 | P3 | màu và bề mặt | Bo góc: 25 giá trị viết thẳng (9, 10, 11, 13, 14, 3,3; 23,5…) ngoài thang 8/12/16/20; nút chính và ô nhập bo 10 trong khi mockup bo `--btn-radius`/`--input-radius` = 12 | `mobile/src/ui/button.tsx:85`; `mobile/src/ui/text-field.tsx:73`; `mobile/src/theme/tokens.ts:53` | code | mockup `shared/css/tokens.css:124-126` |
| MB-18 | P3 | bố cục | Nút chính `lg` và ô nhập cao 50, mockup là 52 (`--btn-height`, `--input-height` 3,25rem) | `mobile/src/ui/button.tsx:84`; `mobile/src/ui/text-field.tsx:72` | code | mockup `shared/css/tokens.css:123-125` |
| MB-19 | P3 | bố cục | Ô nhập khi focus đổi viền từ 1 lên 3px nên chữ và icon trong ô bị đẩy 2px (giật bố cục) | `mobile/src/ui/text-field.tsx:84` | code | Material 3 (focus dùng viền/outline không đổi kích thước) |
| MB-20 | P3 | icon | Nút quay lại có 3 dạng: `chevron-left` 22 (thanh Tra từ, Thi thử, Kết quả, Xem lại bài thi, Từ), `arrow-left` 22 (AppBar, bài học, danh sách AI), `arrow-left` 24 (đăng nhập, onboarding, chat AI). Hai màn tab liền nhau (Tra từ, Ôn tập) khác icon | `mobile/src/ui/dictionary-bar.tsx:49`; `mobile/src/ui/app-bar.tsx:17`; `mobile/src/ui/auth-chrome.tsx:45`; `mobile/src/app/assistant/[id].tsx:93` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-11-dictionary.png`, `~/hsk-evidence/m77d-a/and-run-1/shots/a5-12-review.png` | nhất quán nội bộ (bản thân mockup cũng trộn: `dictionary.html`, `exams.html`, `word.html` dùng chevron) |
| MB-21 | P3 | bố cục | Màn gốc của tab (Ôn tập, Tra từ) vẫn có nút quay lại trên thanh, dù đã ở cấp cao nhất của tab bar | `mobile/src/app/review/index.tsx:94`; `mobile/src/ui/dictionary-bar.tsx:60` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-12-review.png` | Apple HIG Tab bars; theo mockup `review-calendar.html`, `dictionary.html` — mockup `review-calendar.html:20` có nút này, nên chỉ bỏ nếu PO duyệt (Q433) |
| MB-22 | P3 | bố cục | Đầu màn học hiện "x/y" hai lần (cạnh tiêu đề và cạnh thanh tiến độ); ở màn luyện tập số này còn bị nút Tools của Expo Go che. Màn bài học cũng lặp tên bài ở thanh trên và khối hero | `mobile/src/ui/flow-header.tsx:38`, `:44`; `mobile/src/app/lesson/[id].tsx:111-112` (thanh), `:135` (hero) | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-05-unit-cards.png`, `~/hsk-evidence/m77d-a/and-run-1/shots/a5-04-lesson.png` | theo mockup `vu-card.html`, `lesson.html` (mockup cũng lặp); ghi để PO cân nhắc ở Q422 |
| MB-25 | P3 | trạng thái rỗng/đang tải/lỗi | Khung xương đứng yên, không có nhịp sáng; trang lỗi toàn màn để trống phần dưới (nút "Thử lại" ở ~1/3 trên) | `mobile/src/ui/screen-state.tsx:63-71`, `:104` | `~/hsk-evidence/m77c-f1/and/and-12-learn-offline.png` | mockup `state-loading.html`, `state-offline.html` |
| MB-28 | P3 | câu chữ | Chữ gợi ý ô chat dùng ba dấu chấm "..." trong khi web dùng ký tự "…" | `mobile/src/ai/ai-model.ts:41` | `~/hsk-evidence/m74d3-d/and/shots/07-new-turn-block-under-newest.png` | Q404/Q411 (web và mobile dùng chung câu) |
| MB-29 | P3 | khả năng truy cập | Ô lịch ôn: số ngày ngoài tháng stone-500 3,86:1 và số trên ô đậm nhất (trắng trên `#079467`) 3,86:1, cỡ 11 | `mobile/src/ui/review-calendar.tsx:11`, `:111`, `:112` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-12-review.png` | WCAG 1.4.3; Q93 (comment dòng 110 ghi đã sửa theo Q93 nhưng vẫn dưới 4,5) |
| MB-30 | P3 | khả năng truy cập | Huy hiệu số thẻ đến hạn ở Trang chủ: chữ trắng 11px trên red-600, 4,13:1 | `mobile/src/app/home.tsx:416`, `:420` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-03-home.png` | WCAG 1.4.3 |
| MB-31 | P3 | bố cục | Thẻ "Ôn tập" ở Trang chủ lệch mockup: mockup có ảnh `review-calendar.png` và câu "12 thẻ từ và 3 ngữ pháp đến hạn ôn"; code dùng icon lịch vàng 40px kèm huy hiệu đỏ số thẻ (huy hiệu không có trong mockup), ảnh `review-icon.png` 29px trông như biểu tượng bị cấm | `mobile/src/app/home.tsx:274-292`, `:404`, `:408-420` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-03-home.png` | mockup `home.html:61-65` (xem mục 5) |
| MB-33 | P3 | chuyển động | Nhịp "đang ghi âm" chỉ hỏi cài đặt giảm chuyển động một lần lúc bắt đầu, không nghe sự kiện `reduceMotionChanged` (bảng viết thì có nghe) | `mobile/src/ui/practice-sheet.tsx:43-45` (so với `mobile/src/ui/writing-board.tsx:51`) | code | Q423 (WCAG 2.3.3 là AAA) |
| MB-34 | P3 | chuyển động | Hộp thoại dùng 3 kiểu xuất hiện khác nhau (`fade` ở 7 chỗ, `slide` ở bảng câu hỏi thi, `none` ở menu từ) và không tắt theo cài đặt giảm chuyển động (prop `animationType` của RN `Modal` không tự tôn trọng cài đặt này) | `mobile/src/ui/exam-panel.tsx:89`; `mobile/src/ui/word-menu.tsx:23`; `mobile/src/app/courses/index.tsx:149`; `mobile/src/app/review/session.tsx:193`; `mobile/src/app/exam/attempt/[attemptId].tsx:321`; `mobile/src/app/onboarding/placement/test/index.tsx:165`; `mobile/src/ui/review-settings.tsx:109`; `mobile/src/ui/profile-privacy-rights.tsx:184`; `mobile/src/ui/writing-board.tsx:223` | code | Q423 (WCAG 2.3.3 là AAA) |
| MB-36 | P3 | bố cục | Ảnh minh hoạ Welcome và hero kết quả placement không chạm mép trái, để lộ một sọc dọc mảnh ở mép màn | `mobile/src/app/welcome.tsx:26` | `~/hsk-evidence/m77b-ui/android/01-launch.png`, `~/hsk-evidence/m77c-f1/and/and-14-result-large.png` | mockup `welcome.html` (ảnh tràn mép) |
| MB-37 | P3 | trạng thái rỗng/đang tải/lỗi | Ô "Tỷ lệ ghi nhớ" khi chưa có dữ liệu hiện một gạch ngang xanh dài, dễ đọc thành thanh tiến độ rỗng | `mobile/src/app/review/index.tsx:57` | `~/hsk-evidence/m77d-a/and-run-1/shots/a5-12-review.png` | mockup `review-calendar.html` |

## 5. Đối chiếu mockup: chỗ code lệch mockup

Đã tra bảng Q trong `docs/product/learner-ui-decisions.md` và `docs/ui_reference/README.md`. Lệch đã có Q đầy đủ (Q34, Q74, Q80, Q92, Q93, Q140, Q372, Q394, Q404, Q411, Q415, Q416…) không liệt kê. Hàng 2 và 6 có Q cho một phần (câu chữ Q414, vị trí ô tích Q188) nên ghi kèm. Các hàng sửa code quay về đúng mockup (1, 3, 9, 10, 11) không cần Q; các hàng đổi so với mockup hoặc Q đã có đều đã được PO duyệt thành Q (Q428–Q440).

| # | Mặt | Mockup | Code hiện tại | Q gần nhất đã tra | Đề xuất |
| --- | --- | --- | --- | --- | --- |
| 1 | Web | `web/state-loading.html`: skeleton cho lưới thẻ, bảng, panel chi tiết; giảm chuyển động thì đứng yên | Web người học không có `loading.tsx` hay skeleton nào (W-09) | không có Q | Làm theo mockup ở pha 2a |
| 2 | Web | `web/state-offline.html`: ba trạng thái lỗi, giữ sidebar và thanh trên, câu "Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại." | `frontend/src/app/(learner)/error.tsx:10-21`: thẻ auth toàn màn, mất khung, câu khác (W-10) | Q411 + Q414 chốt câu lỗi tải chung là câu hiện tại của `error.tsx` (TL xác nhận); chỉ phần mất khung sidebar/thanh trên là không có Q | Giữ khung theo mockup (không cần Q); đổi câu theo mockup cần PO đổi Q414 (Q436) |
| 3 | Web | `web/state-empty.html`: một kiểu `uxd-state` (icon, tiêu đề, chữ, nút) cho 6 danh sách rỗng | Mỗi màn tự viết một kiểu (W-11, W-31) | không có Q | Component dùng chung ở pha 1 |
| 4 | Web | `web/assistant.html:69-70` ô "Tìm cuộc trò chuyện"; `:137` nút "Sao chép" | Không có (W-28) | Q404, Q406, Q411, Q415 | Q437 |
| 5 | Web | `web/css/ux-b.css:602`, `:626`: chữ VIẾT HOA 700; `web/css/vocab-unit.css:19`: VIẾT HOA 600 | Code chép theo mockup, ngược quy tắc unslop T1/T2 (W-14, P-04) | unslop T1/T2, không có Q cho màn AI và đơn vị bài | Q435 |
| 6 | Web | `web/sign-up.html`: không có ô tích, chỉ dòng "Bằng việc tiếp tục, bạn đồng ý…" cuối thẻ | Ô tích bắt buộc ở cuối thẻ, dưới nút mạng xã hội (P-08) | Q188 (ô tích bắt buộc thay dòng thụ động của `sign-up.html`, tức nằm đúng chỗ dòng đó ở cuối thẻ) | Dời ô tích lên ngay trên nút "Tạo tài khoản": đổi so với Q188, cần Q439 |
| 7 | Web | `web/exam-history.html:113` "Chưa có lần thi nào" ↔ `web/state-empty.html:115` "Chưa có bài thi nào" | Code theo `exam-history.html` | hai mockup mâu thuẫn | Q440 |
| 8 | Mobile | `mobile/home.html:61-65`: thẻ Ôn tập có ảnh lịch ôn và câu "12 thẻ từ và 3 ngữ pháp đến hạn ôn" | Icon lịch vàng 40px + huy hiệu đỏ đếm thẻ (`mobile/src/app/home.tsx:274-292`, MB-31) | Q1, Q399; Q271 chỉ có trong comment code M3.3b (`frontend/src/features/learner-shell/learner-sidebar.tsx:87`), không có dòng trong bảng | Q440 |
| 9 | Mobile | `shared/css/tokens.css:123-126`: nút chính, ô nhập cao 52, bo 12; thanh tab 54 | 50 / bo 10 (`mobile/src/ui/button.tsx:84-85`, `mobile/src/ui/text-field.tsx:72-73`); thanh tab 56 (`mobile/src/ui/tab-bar.tsx:51`) (MB-17, MB-18) | Q74, Q93 (chỉ màu) | Theo mockup ở pha 4, không cần Q |
| 10 | Mobile | `mobile/welcome.html`: ảnh tràn mép | Sọc mảnh ở mép trái (`mobile/src/app/welcome.tsx:26`, MB-36) | Q84 | Theo mockup ở pha 4 |
| 11 | Mobile | `mobile/sign-up.html`, `sign-in.html`: "Điều khoản sử dụng", "Chính sách bảo mật" là link thật | Chữ tô màu link nhưng không bấm được (`mobile/src/ui/auth-chrome.tsx:88-95`, MB-02) | Q80 (chỉ màu) | Nối link tới `/terms`, `/privacy` ở pha 4 |

Lệch do PO đang cân nhắc, không tính ở đây: nền màn hoàn thành bài ở 390 (Q341), các phần còn chờ của Q340–Q347 (§2).

## 6. Khả năng truy cập (WCAG 2.2 AA, quy ước dự án)

### 6.1 Tương phản AA

Đo bằng axe trên DOM thật (lượt chụp, 79 trang × 2 khổ) và bằng script tính tỷ lệ trên token (hai agent đọc code, công thức WCAG 2.x, có tự kiểm 21:1). Axe chỉ bắt được chữ đang hiện; các cặp dưới đây gồm cả trạng thái chưa hiện lúc chụp.

| Cặp màu | Tỷ lệ | Ngưỡng | Nơi | Mã |
| --- | --- | --- | --- | --- |
| Trắng / jade-600 (nút chính mặc định) | 3,22 (axe trên DOM: 3,21) | 4,5 | Nút "Luyện tập" ở trang Từ vựng, Ngữ pháp của bài (axe, cả hai khổ); nút ở phiên ôn, hộp thoại xuất dữ liệu, cài đặt ôn tập (code) | W-01 |
| Trắng / jade-700 | 4,13 | 4,5 | Nút chính admin khi hover (axe bắt ở trang 403 vì con trỏ nằm trên nút; mặc định jade-800 5,3:1) | A-10 |
| slate-300 / trắng | 1,51 | 4,5 | Số "404" trang không tìm thấy gốc (axe) | P-09 |
| jade-700 / jade-50 | 3,87 | 4,5 | Nút "Hữu ích"/"Chưa rõ" đang chọn ở trợ lý AI | W-06 |
| stone-500 (`--text-subtle`) / trắng · cream-50 | 3,86 · 3,70 | 4,5 | Chữ gợi ý ô nhập, `.subtle`, `.divider-text` (web); chữ gợi ý ô nhập, lịch ôn (mobile) | W-08, P-06, MB-06 |
| cinnabar-600 / trắng | 4,22 | 4,5 | Lỗi khi làm bài thi | W-07 |
| `#fbfaff` / `#8b78e0` · `#eceaff` / `#8b78e0` (11px) | 3,45 · 3,03 | 4,5 | Bong bóng câu hỏi trong chat AI mobile | MB-01 |
| jade-700 / cream-50 (chữ nhỏ) | 3,97 | 4,5 | Mobile: tab cấp ở Học, kicker, link điều khoản, link bảng viết | MB-04 |
| Trắng / jade-600 | 3,22 | 4,5 | Mobile: chữ A–D câu xếp trình độ | MB-05 |
| Viền ô nhập sand-300 / trắng | 1,27 | 3 (1.4.11) | Web và mobile | W-02, P-03, MB-07 |
| Viền ô nhập admin slate-200 / trắng | 1,24 | 3 | Admin | A-02 |
| Rãnh công tắc tắt / trắng | 1,46 (web), 1,49 (mobile) | 3 | Hồ sơ (Giảng viên AI, đồng ý tuỳ chọn), kế hoạch onboarding | W-03, MB-07 |
| Vòng focus `rgb(73 196 108 / 70%)` / trắng | 1,75 | 3 | Sắp xếp danh sách đề, lịch sử thi | W-05 |

Chỉnh màu chữ dưới AA về cùng tông đủ AA thuộc Q93 (TL duyệt, không cần Q riêng). Viền ô nhập, rãnh công tắc và nút chính đổi nền là đổi màu thành phần, đưa thành Q428, Q429.

### 6.2 Focus thấy được (2.4.7), không bị che (2.4.11), tương phản vòng focus (1.4.11)

- Đo trên DOM: 10 lần Tab đầu ở 9 trang (chào, đăng nhập, Đồng ý, Trang chủ, luyện tập, từ điển, trợ lý AI, admin Nội dung, AI Ops) ở 1440: mọi phần tử nhận focus đều có `outline` hoặc `box-shadow` thấy được; 1 lần phần tử nằm ngoài khung nhìn (trang Đồng ý, `probe/consent-desktop-1440.json`).
- Code: chế độ màu cưỡng bức (Windows High Contrast) mất vòng focus ở các component mới của web người học và toàn bộ admin (W-04, A-01); hai vòng focus xanh mờ trái Q12 (W-05); hơn 15 thanh sticky/fixed mà không có `scroll-padding` (W-22, chưa đo che khuất thật).

### 6.3 Vùng chạm 44px

- Web người học đo trên DOM ở 390: nút Quay lại của Ôn tập 44×41 (W-20), nút sắp xếp đề 84×25 (W-21), link "Lịch sử thi" ở kết quả thi 101×25 (W-32), ô số câu ở xem lại bài thi 40×38 (W-33), link đọc điều khoản ở trang Đồng ý cao 23px (P-11), chip cấp ở Thi thử cao 32–34px (W-21). Ngoài ra: 9 nút cấp mục tiêu ở onboarding rộng 38px (cao 44), ô tích đồng ý ở trang Đồng ý và đăng ký 24px nằm trong nhãn bấm được (`probe/onboarding-goal-mobile-390.json`, `probe/consent-mobile-390.json`, `probe/sign-up-mobile-390.json`). Link trong đoạn văn được miễn.
- Admin: nút 40px, nút hàng 36px, ô tích gốc 13×13 (A-08, A-12).
- Mobile: quét 113 `Pressable`, không có nút nào dưới 44 mà không bù; `MIN_TOUCH = 44` đạt quy ước Apple 44pt nhưng dưới 48dp của Material 3 trên Android (mobile-audit §3.2).
- Không có thanh cuộn ngang ở cả 79 trang × 2 khổ (`hScroll = 0` trong mọi `probe/*.json`).

### 6.4 Nhãn cho trình đọc màn hình (4.1.2), thông tin chỉ bằng màu (1.4.1)

- Nút chỉ có icon mà thiếu nhãn: web 0 (quét JSX), mobile 0/113.
- Đúng/sai có icon ✓/✕ và chữ ("Chính xác", "Chưa đúng") ở mọi dạng bài web; ô xem lại thi có dấu và nhãn đọc ("Câu 2, Sai, đánh dấu"). Không thấy chỗ vi phạm 1.4.1.
- Thiếu: vùng cuộn tin nhắn chat AI web không focus được (W-29); bảng lịch sử bản sửa câu hỏi admin không focus được (A-11, axe); link điều khoản mobile trông như link nhưng không có vai trò (MB-02).

### 6.5 Giảm chuyển động (Q423; WCAG 2.3.3 là AAA, dùng làm tham khảo)

| Trang | Hiệu ứng lúc tải (animation / transition) | Khi bật `prefers-reduced-motion: reduce` |
| --- | --- | --- |
| admin Nội dung (skeleton) | 8 / 0 (1440), 8 / 0 (390) | 0 |
| Trang chủ | 0 / 28 (1440) | 0 |
| Hoàn thành bài | 1 / 25 (1440), 5 / 29 (390) | 0 |
| Luyện tập (đúng) | 0 / 10 (1440), 1 / 10 (390) | 0 |
| Chào, đăng nhập, khoá học, trợ lý AI, phiên ôn | 0 / 0 | 0 |

Đo bằng sự kiện `animationstart`/`transitionstart` từ lúc tải trang, rồi tải lại trang với `reducedMotion: 'reduce'` (`probe/*.json`, khoá `motion`, `motionReduced`). Web đạt: không có hiệu ứng nào chạy khi giảm chuyển động. Lỗ hổng cho đợt sau: quy tắc giảm chuyển động toàn cục không đặt lại `animation-delay` (W-26), sẽ thành lỗi khi thêm stagger. Mobile: chỉ bảng viết và nhịp ghi âm đọc cài đặt hệ thống (MB-33); `Modal` không tắt hiệu ứng theo cài đặt (MB-34). Không có gì nhấp nháy quá 3 lần/giây (hiệu ứng lặp duy nhất là shimmer skeleton admin 1,2s và chấm "đang gõ" của chat 1,2s, cả hai không đổi sáng mạnh).

## 7. Mobile: phủ màn và ảnh

35 route trong `mobile/src/app` (không tính `_layout.tsx`). **34 màn có ảnh, 1 màn chưa có ảnh** (`app/session-expired.tsx`: hai file `*-session-expired.png` trong `m77b-k4` thực ra chụp màn Welcome sau chuyển hướng). Ảnh chat AI không có trong `m77*`, lấy từ `~/hsk-evidence/m74d3-d`. Bảng đầy đủ từng màn, mockup tương ứng và đường dẫn ảnh: `~/hsk-evidence/ui-upgrade-0/mobile-audit.md` §1; agent đã mở xem 27 ảnh; ảnh của 12 màn chọn theo tên file và thư mục, chưa mở (ghi ở §9). Ảnh đều chụp trước 10/12 (02/12–09/12), một số trước các commit sửa sau đó. Pha 4 chụp lại toàn bộ trên emulator Android và iOS Simulator.

| Nhóm màn | Ảnh mới nhất (thư mục) |
| --- | --- |
| Khởi động, chào, đăng nhập, đăng ký | `m77d-a/and-run-1`, `m77b-ui/android` |
| Hết phiên | **chưa có ảnh** |
| Đồng ý, onboarding, xếp trình độ | `m77b-k4/android`, `m77c-a/and-run2`, `m77c-b/and-run1`, `m77c-f1/and` |
| Trang chủ, Học, khoá học, bài học, đơn vị, luyện tập | `m77d-a/and-run-1`, `m77c-f1/and`, `m77b-ui/android`, `m77b-2c/and` |
| Từ điển, chi tiết từ | `m77d-a/and-run-1`, `m77c-c/and` |
| Ôn tập, phiên ôn | `m77d-a/and-run-1`, `m77c-d/and` |
| Hồ sơ, bảo mật, điều khoản | `m77c-g/and` |
| Thi thử (danh sách, giới thiệu, phòng thi, kết quả, xem lại, lịch sử) | `m77c-f/and`, `m77c-g/and` |
| Trợ lý AI | `m77d-a/and/shots` (danh sách), `m74d3-d/and/shots` (hội thoại) |

## 8. Ảnh trong repo

38 ảnh WebP (giới hạn 40), mỗi ảnh < 150 KB, tổng 932 KB. Ảnh 1440 thu về 1024px rộng; ảnh 390 thu về 390px rộng (chụp ở mật độ 3×). Ảnh rất dài bị cắt ở 2400px (1024) hoặc 2000px (390). Dữ liệu trong ảnh là tài khoản `*.example.test` và nội dung e2e.

- 28 ảnh cặp "hiện tại / đề xuất" (7 trang × 2 khổ × 2): xem proposal §3. Ảnh chụp cả trang (`fullPage`) nên thanh bên cố định của admin chỉ phủ phần đầu ảnh dài (ví dụ `img/admin-users-current-desktop-1440.webp`); đây là cách chụp, không phải lỗi giao diện.
- 10 ảnh minh chứng cho phát hiện:

| Ảnh | Kích thước | Dùng cho |
| --- | --- | --- |
| `img/assistant-chat-mobile-390.webp` | 390x915 | W-28 |
| `img/assistant-quota-desktop-1440.webp` | 1024x640 | W-11 (khối hết hạn mức, Q416) |
| `img/courses-desktop-1440.webp` | 1024x640 | W-13 |
| `img/exam-history-empty-desktop-1440.webp` | 1024x640 | W-11 |
| `img/learn-profile-desktop-1440.webp` | 1024x771 | W-03, W-34 |
| `img/learn-profile-mobile-390.webp` | 390x1167 | W-03 |
| `img/lesson-grammar-desktop-1440.webp` | 1024x640 | W-31 |
| `img/placement-result-mobile-390.webp` | 390x1057 | W-35 |
| `img/public-not-found-desktop-1440.webp` | 1024x640 | P-01, P-09 |
| `img/sign-up-desktop-1440.webp` | 1024x640 | P-08 |

## 9. Chưa xác minh

- `react-native-reanimated` không đề xuất thêm. Thông tin tra ở registry npm (`npm view`, 10/12/2026): bản 4.8.1, MIT, 5,6 MB giải nén, cần `react-native-worklets` 0.14.x (MIT, 18,2 MB) và RN 0.87–0.89; chưa đo tăng kích thước APK.
- Mobile không chạy app trong pha này: mọi nhận định dựa trên code và ảnh cũ (02/12–09/12). Ảnh của 12 màn được chọn theo tên file và thư mục, chưa mở xem (khởi động, đăng ký, Đồng ý, onboarding khoá học và mục tiêu, xếp trình độ chọn và xem lại, chi tiết khoá, bảo mật, điều khoản, giới thiệu đề, lịch sử thi). Màn hết phiên không có ảnh.
- Web: forced-colors (W-04, A-01) chưa thử trên Windows High Contrast; sticky che focus (W-22) mới đo 10 lần Tab đầu ở 9 trang; trang lỗi (W-10) và trang lỗi toàn cục (P-02) không dựng được trong lượt chụp; thời gian chờ điều hướng ở bản demo (W-09) chưa đo nên W-09 để P2.
- Lượt chụp 2 có 3 trang không về trạng thái mạng nhàn rỗi trong 4 phút (đăng nhập sai mật khẩu, trang chọn khoá của onboarding, hội thoại không tồn tại `/learn/assistant/999999`); lượt 3 ghi lại request trong 8,8 giây chờ (`probe/*.json`, khoá `networkIdle`, `requestsWhileSettling`): 18 ảnh có `networkIdle: false`; ở onboarding, xếp trình độ và đăng nhập sai không có request mới nào trong lúc chờ (có lẽ một kết nối đã mở từ trước), ở hội thoại không tồn tại chỉ có prefetch của các link thanh bên. Chưa tìm ra kết nối nào giữ trang bận, chưa coi là lỗi.
- Ảnh "đề xuất" là CSS chèn lúc chụp (Playwright `bypassCSP` chỉ trong bộ chụp), không phải code; chuyển động không chụp được bằng ảnh tĩnh, ảnh hoàn thành bài là một khung hình dừng của hiệu ứng ăn mừng.
- Ước lượng số dòng của từng pha có sai số ±30%; chưa viết thử code.
- Tài liệu chính thức về chuyển động (m3.material.io easing and duration, developer.apple.com HIG Motion và Accessibility, w3.org WAI Understanding 2.3.3) đọc qua kết quả tìm kiếm, chưa mở toàn văn từng trang; giá trị cubic-bezier của Material 3 nên đối chiếu lại trang token khi làm pha 1. Hành vi `useNativeDriver` chỉ hỗ trợ thuộc tính không phải layout lấy từ tài liệu React Native, chưa đo trên thiết bị.
