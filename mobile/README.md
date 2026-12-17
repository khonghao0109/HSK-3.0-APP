# mobile/ — app Hán Lộ (Expo)

M7.7a Pha A (Q368): Expo SDK 58, Expo Router, TypeScript, lockfile riêng (chưa dùng npm
workspaces; Pha B sẽ chuyển). App gọi thẳng backend bằng bearer token (ADR-008 §1).

## Chạy

```bash
npm ci
EXPO_PUBLIC_API_BASE_URL=http://localhost:3000 npx expo start
```

`EXPO_PUBLIC_API_BASE_URL` là origin của backend (app tự thêm `/api/v1`), xem `.env.example`.
Biến này được nhúng vào bundle nên không bao giờ là secret.

### Mạng Android khi dev (M7.7b-UI)

- Emulator: `adb reverse tcp:<port> tcp:<port>` rồi chạy với
  `EXPO_PUBLIC_API_BASE_URL=http://localhost:<port>`. Cách này đi qua loopback, không phụ thuộc
  `10.0.2.2` hay mạng cục bộ.
- Máy thật: dùng IP LAN của máy chạy backend (`http://<IP LAN>:<port>`), cùng Wi-Fi. Nếu Android hỏi
  quyền truy cập mạng cục bộ / thiết bị ở gần, chọn **Cho phép**; từ chối thì request tới IP LAN bị
  chặn và app báo lỗi mạng sau 15 giây.
- Vì sao không thêm permission: Android 17 chỉ chặn mạng cục bộ với app target SDK 37+
  (quyền `ACCESS_LOCAL_NETWORK`, nhóm `NEARBY_DEVICES`). App này target SDK 36, nên quyền được cấp
  ngầm qua `INTERNET`; tài liệu dặn app target ≤36 không khai báo `ACCESS_LOCAL_NETWORK`. Khi nâng
  target lên 37 phải xin quyền này lúc chạy.
  Nguồn: https://developer.android.com/privacy-and-security/local-network-permission

## Kiểm

```bash
npm run lint
npm run typecheck
npm test
npm run typegen:backend && git diff --exit-code src/api/backend-generated-types.ts
npm run export:check   # job nặng: bundle ios + android ra thư mục tạm, chưa chạy trên CI
```

## Phiên đăng nhập (`src/auth/session.ts`)

- Refresh token lưu trong SecureStore (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); access token chỉ ở bộ nhớ.
- Single-flight: mọi request cùng cần refresh chờ chung một `POST /auth/refresh` (backend thu hồi
  toàn bộ session nếu refresh token cũ bị dùng lại sau 10 giây).
- Refresh chủ động khi access token còn dưới 2 phút; gặp 401 thì refresh một lần và gửi lại một lần.
- Refresh trả 401: xoá storage, chuyển màn "Phiên đăng nhập đã hết hạn". Lỗi mạng/5xx: giữ token.
- Đăng xuất: gọi `POST /auth/logout`, xoá storage trong `finally` kể cả khi lỗi mạng. Kho khoá từ chối xoá thì
  token được ghi đè bằng giá trị rỗng; lần mở app sau coi giá trị rỗng là không có token. Ghi đè cũng
  lỗi thì phiên trong bộ nhớ vẫn kết thúc.

## Gate bảo mật R19 (`docs/PLAN.md` mục 5.1)

`src/__tests__/r19-config.test.js` kiểm trên cấu hình đã resolve (`expo config --type introspect`):

- bản build không phải dev chỉ HTTPS: `config.ts` throw khi URL không phải `https:`; iOS ATS
  `NSAllowsArbitraryLoads: false` không ngoại lệ (template Expo mặc định bật, `app.config.ts` ghi đè);
  chỉ `APP_VARIANT=development` được `NSAllowsLocalNetworking`;
- chặn `com.google.android.gms.permission.AD_ID`; không xin Face ID;
- của các quyền template Expo (`INTERNET`, `VIBRATE`, `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE`,
  `WRITE_EXTERNAL_STORAGE`) chỉ còn `INTERNET`, phần còn lại bị chặn (M7.7d); app chỉ thêm đúng hai quyền
  âm thanh và `CAMERA` (mục "Quyền" bên dưới). `android.permissions` của config đã resolve là `INTERNET`
  và ba quyền đó; ba quyền đọc thư viện ảnh `READ_MEDIA_*` bị chặn (Q421, chọn ảnh bằng Photo Picker);
- iOS chỉ có hai câu `UsageDescription`: micro và camera (không `NSPhotoLibraryUsageDescription`); hai biến
  thể có cùng quyền;
  Test đỏ khi có quyền khác trong config, trong manifest app đã introspect hoặc trong
  `node_modules/**/android/src/main/AndroidManifest.xml`. Manifest đã merge của bản Gradle (gồm thư
  viện Maven) được kiểm trên APK thật bằng `scripts/build-android.sh` (M7.7d, mục "Build APK Android");
- không có service chạy nền và iOS không có `UIBackgroundModes`;
- không SDK analytics/session replay, không biến môi trường nào ngoài `EXPO_PUBLIC_API_BASE_URL`;
- không `console.*` trong `src/` (ESLint `no-console` + test).

## Quyền

| Quyền | Nền tảng | Vì sao | Lúc hỏi |
| --- | --- | --- | --- |
| `RECORD_AUDIO` | Android | Nói: ghi giọng người học rồi nghe lại (Q385), gửi chấm thanh điệu khi người học bấm và đã đồng ý (M7.2) | Chỉ khi bấm Nói lần đầu |
| `NSMicrophoneUsageDescription` (tiếng Việt, đặt trong `app.json`) | iOS | như trên | như trên |
| `MODIFY_AUDIO_SETTINGS` | Android | `expo-audio` đổi cài đặt âm thanh của máy mỗi lần gọi `setAudioModeAsync` ([tài liệu Android](https://developer.android.com/reference/android/Manifest.permission#MODIFY_AUDIO_SETTINGS)) | Mức normal, cấp khi cài, không có hộp thoại |
| `CAMERA` | Android | Tra từ bằng camera: chụp ảnh chữ Hán (Q418, M7.5b) | Khi mở camera lần đầu (màn tra từ, Pha B) |
| `NSCameraUsageDescription` (tiếng Việt, PO duyệt nguyên văn ở Q441) | iOS | như trên | như trên |
| (không quyền nào) | cả hai | Chọn ảnh có sẵn (Q421): Android dùng Photo Picker của hệ thống, iOS dùng `PHPickerViewController`, cả hai không cần quyền đọc thư viện ảnh | Không hỏi |
| `POST_NOTIFICATIONS` (Android 13+), quyền thông báo (iOS) | cả hai | Nhắc học bằng thông báo cục bộ (M7.3, Q484); `expo-notifications` kéo vào | Khi người học bật "Nhắc học" (lưu ở màn Kế hoạch hoặc gạt ở Hồ sơ › Tùy chọn thông báo), sau câu giải thích Q487 "Để sau / Tiếp tục" trên cả hai nền tảng (Q486) |
| `RECEIVE_BOOT_COMPLETED` | Android | `expo-notifications` đặt lại lịch đã hẹn sau khi máy khởi động lại | Mức normal, cấp khi cài |

Trong Expo Go, hộp xin quyền và mục trong Cài đặt mang tên "Expo Go" và câu của Expo Go; câu tiếng Việt
chỉ hiện ở bản build riêng.

## Nhắc học (M7.3, Q484–Q487)

`src/reminders/`: thông báo cục bộ của `expo-notifications`, không push, không EAS, không Firebase, không lấy
token push. Mỗi lần đồng bộ, app đọc `GET /onboarding/goals/current`, xoá mọi lịch đã hẹn (app chỉ dùng thông
báo cho nhắc học) rồi, nếu bật nhắc và có quyền, hẹn 9 thông báo `DATE` (`delivery: 'bestEffort'`, không xin báo
thức chính xác) vào giờ nhắc theo đồng hồ của máy, bỏ hôm nay nếu đã qua giờ hoặc đã học xong bài trên máy hôm
nay; cuối cùng báo `PUT /users/me/reminder-device { active }` để server thôi gửi email nhắc học (Q485, 8 ngày;
lịch cuối phải muộn hơn khoảng này).
Đồng bộ khi mở app, khi app quay lại (tối đa mỗi giờ một lần), sau khi lưu ở màn Kế hoạch hay Hồ sơ và ngay khi
học xong bài; đăng xuất thì báo `false` trước khi bỏ token; phiên hết hạn hay đăng xuất thì xoá lịch và thông báo còn
trong khay. Chạm thông báo mở trang chủ học, chưa đăng nhập thì về màn đầu. Channel Android "Nhắc học" (`study-reminders`). Trong Jest,
`__mocks__/expo-notifications.ts` thay module (bản giả native của jest-expo không có `remove`).

## Nghe và Nói (M7.7b Pha 2d)

- Mọi âm thanh của bài học đi qua `src/audio/lesson-audio.tsx`, mỗi lúc một tiếng: audio bài, giọng
  máy (`expo-speech`) và bản ghi của người học. Rời màn hoặc app xuống nền thì dừng.
- Ngoại lệ: file Nghe của bài thi (`src/exam/use-section-audio.ts`, Q387) có player riêng, phát một
  lần theo giờ máy chủ, không dừng/tua/nghe lại/đổi tốc độ; app xuống nền thì tắt tiếng, quay lại thì
  nhảy tới đúng vị trí. Phòng thi không bọc `LessonAudioProvider`; clip riêng của câu
  (`src/exam/use-question-audio.ts`, Q123) có player thứ hai, lúc nó phát thì file cả phần tắt tiếng
  nhưng vẫn chạy.
- Nghe: từ có audio thật thì phát audio thật; câu ví dụ và từ không có audio thì đọc bằng giọng tiếng
  Trung của máy (0,9; "Nghe chậm" 0,6). Máy không có giọng tiếng Trung: hiện thông báo, không có bài
  "Nghe và sắp xếp".
- Nói: ghi trên máy (từ 4,25 giây, câu 10 giây) rồi nghe lại; không log. Bản ghi bị xoá khi ghi lại, rời bước
  hoặc rời màn; bản còn sót khi app bị tắt giữa chừng được xoá ở lần mở app sau (`src/audio/recordings.ts`).
- Chấm thanh điệu (M7.2 Pha 1c, `src/ui/tone-check.tsx`; thẻ từ và Chi tiết từ, từ 1–2 âm tiết): nơi duy nhất bản
  ghi rời máy, chỉ khi bấm "Chấm thanh điệu" và đã đồng ý loại `pronunciation` (`docs/api/api.md` A.17, A.3b);
  không lưu bản ghi hay kết quả (Q528). Server từ chối bản ghi trên 5 giây, nên từ dừng ở 4,25 giây.
- Gửi file bằng `FormData`: session dùng `expo/fetch`, vốn từ chối phần `{ uri, name, type }` của React Native
  ("Unsupported FormDataPart implementation"); phần `audio` phải có thêm `bytes()`
  (`src/pronunciation/pronunciation-api.ts`, có test giữ).

## Thi thử (M7.7c Pha E, Pha F)

- Màn: danh sách đề `src/app/exam/index.tsx` (theo cấp, kỹ năng, sắp xếp, trang 20 đề), giới thiệu đề
  `exam/[testId].tsx` (bắt đầu hoặc "Làm tiếp"), phòng thi `exam/attempt/[attemptId].tsx`, kết quả
  `exam/result/[attemptId].tsx`, xem lại bài `exam/review/[attemptId].tsx`, lịch sử thi
  `exam/history.tsx`. Ô "Thi thử" ở Trang chủ mở danh sách. Hành vi và câu chữ theo web
  (Q394); chỗ mockup mobile lệch web thì theo web (PO 07/12/2026).
- Đồng hồ (`src/exam/exam-clock.ts`): đếm trên đồng hồ đơn điệu của máy, chỉnh lại theo
  `remainingSeconds` của mỗi phản hồi; không so giờ máy với `expiresAt`. App quay lại thì đọc lại bài
  thi. Hết giờ không tự nộp (Q164): khoá phòng, gửi nốt câu chưa lưu, 6 giây sau đọc lại bài thi rồi mới hiện
  "Xem kết quả". Đọc lỗi thì 6 giây sau đọc lại; 3 lần lỗi liên tiếp thì dừng, hiện "Chưa tải được
  kết quả" và nút "Thử lại" (bấm, hoặc app quay lại, thì đếm lại từ đầu). Server còn báo đang làm
  thì không tính là lỗi, 6 giây sau hỏi lại.
- Lưu câu trả lời (`src/exam/exam-save-queue.ts`): mỗi câu một hàng đợi, khoá idempotency nằm trong
  body. Mất mạng thì giữ câu trả lời trong bộ nhớ và gửi lại đúng khoá cũ (tự thử lại sau 5 giây, khi
  chuyển câu, khi nộp, khi thoát); sửa câu trả lời thì khoá mới. Ô điền từ lưu sau 0,6 giây ngừng gõ.
  Nộp bài: một khoá cho một lần nộp, bấm hai lần chỉ gửi một request.
- File Nghe (`src/exam/use-section-audio.ts`, Q387): mỗi phần một file, URL chỉ lấy qua
  `media-grants` của bài thi và chỉ giữ trong bộ nhớ; vị trí = `serverNow − startedAt`; phát một lần,
  không dừng/tua/nghe lại/đổi tốc độ. Thanh Nghe ghim dưới màn ở mọi câu khi file đang chạy, chỉ có
  trạng thái và thời gian còn lại; lỗi thì tự xin grant mới 3 lần rồi mới hiện "Thử lại". Im lặng 15
  giây khi app đang mở cũng tính là một lần lỗi. File lỗi mà đã hết thời lượng thì hiện "Phần nghe
  đã kết thúc", không còn "Thử lại"; file chưa từng tải được thì lấy thời lượng từ `durationMs` của
  snapshot (từ 10000 trở lên là mili giây, nhỏ hơn là giây: tạm thời, bỏ khi mọi snapshot dùng mili
  giây). Màn khác đè lên phòng thi thì tiếng dừng, quay lại thì đọc lại giờ máy chủ và phát đúng vị
  trí.
- Clip của câu hoặc nhóm câu (`src/exam/use-question-audio.ts`, Q123): nguồn là
  `question.audio ?? group.audio`. Mỗi câu nghe một lần, chọn 0,75×/1× trước khi phát, không tạm
  dừng, không tua, không nghe lại; vào lại phòng thi thì nghe lại được. Rời câu, mở "Xem lại" trước
  khi nộp, bài bị khoá, app xuống nền, màn khác che phòng thi, rời phòng thi: dừng clip và tính là đã
  nghe. Lỗi tải hoặc 15 giây không ra tiếng thì không tính, mỗi media tự xin grant mới một lần rồi
  mới hiện "Không tải được âm thanh."; không có nút thử lại (như web), bấm "Phát" lại được. URL có
  chữ ký chỉ ở bộ nhớ; grant còn dưới 15 giây hoặc media đã lỗi một lần thì đọc grant mới trước khi
  phát.
- Kết quả: thanh trên có "Lịch sử thi"; nút "Xem lại bài" luôn có. Thẻ "Kết quả theo dạng câu" và
  khối "Giải thích chi tiết" (câu sai đầu tiên + "Xem tất cả") lấy từ một lượt đọc review tuỳ chọn;
  lượt đó lỗi thì chỉ ẩn hai khối này. Mở từ lịch sử thì nút quay lại về lịch sử.
- Xem lại bài: bố cục web dưới 1024px (tổng quan, bộ lọc Tất cả/Đúng/Sai/Đánh dấu kèm số đếm, lưới
  số câu chạm để cuộn tới thẻ, danh sách phần/nhóm/câu), không có "Câu trước"/"Câu sau". Bài còn
  đang làm (409 `EXAM_ATTEMPT_NOT_TERMINAL`) thì chuyển về phòng thi, không hiện đáp án. Đáp án và
  giải thích chỉ đi qua `parseExamReview`; mọi body của phòng thi, kể cả media-grants, vẫn bị từ
  chối nếu mang khoá đáp án. Media (`src/exam/use-review-media.ts`): một lượt đọc media-grants cho
  cả màn, khớp theo `mediaId` và `kind`; media lỗi được cấp lại một lần cho mỗi địa chỉ rồi hiện
  "Không tải được âm thanh." / "Không tải được hình ảnh.". Audio là một nút phát/dừng, nghe lại
  không giới hạn, không tua, không tốc độ, mỗi lúc một tiếng, dừng khi rời màn hoặc app không còn
  active.
- Lịch sử thi: 20 lần/trang, chip cấp HSK, mỗi thẻ mở màn kết quả, "Trang trước" / "Trang x/y" /
  "Trang sau"; quay lại màn thì đọc lại. Đổi trang hoặc đổi cấp mà lỗi thì giữ nguyên trang tốt gần
  nhất (chip, số đếm, phân trang, thẻ cùng một phản hồi) kèm băng báo lỗi và "Thử lại". Danh sách đề
  có một liên kết "Lịch sử thi" ở hàng tiêu đề, trước nút sắp xếp (Q243).
- Chưa hỗ trợ: dạng câu ngoài bốn dạng chấm tự động hiện "Dạng câu này chưa hỗ trợ trong
  bài thi."
- Pha G: màn kết quả mở từ Lịch sử thi thì nút quay lại mang nhãn chung "Quay lại" (về lịch sử); các
  đường vào khác giữ "Quay lại giới thiệu đề". Đồng hồ clip hiện "00:00 / 00:00" trước khi phát, như
  web (độ dài lấy từ player, không đọc `durationMs`). "Điểm yếu cần cải thiện" hiện nguyên `tag.name`
  từ API như web. Chip lọc là `radio` + `checked` (kiểm trên thiết bị bằng thuộc tính `checked`).
  Luật nghe một lần được kiểm trực tiếp trên hook ở `use-question-audio.test.ts`.

## Hồ sơ (M7.7c Pha G)

- Tab Hồ sơ (`src/app/profile.tsx`) theo trang hồ sơ web dưới 1024px, đúng thứ tự: tiêu đề "Hồ sơ",
  thẻ tài khoản (Tên, Email), nút "Đăng xuất", mục "Xếp trình độ", thẻ "Quyền riêng tư & dữ liệu".
  Không thêm gì web không có.
- Tên lấy từ `greetingName` của `GET /learning/home`; Email lấy từ `GET /auth/me`. Mỗi khối tự đọc dữ
  liệu của mình: một khối lỗi hoặc mất mạng không làm trắng màn. Tên, công tắc và danh sách tệp xuất
  đọc lại khi quay về tab; khối Email có nút "Thử lại".
- Hai công tắc consent tuỳ chọn (Phân tích sản phẩm, Tin tức và ưu đãi; câu chữ Q361) đọc từ
  `GET /users/me/consents`, ghi qua `PUT /users/me/consents/optional/:type`. Công tắc đổi ngay khi
  bấm; ghi lỗi (kể cả 429, mất mạng) thì trở về giá trị của máy chủ và hiện lỗi ngay dưới công tắc
  đó. Công tắc chỉ ghi nhận lựa chọn, app không có mã theo dõi nào (Q200).
- "Quyền riêng tư" và "Điều khoản sử dụng" mở hai màn tĩnh `src/app/privacy.tsx`, `terms.tsx`, hiện đúng
  `docs/legal/privacy-v1.0.md` và `terms-v1.0.md` như web (M2.1f). Sửa câu chữ ở hai file `.md` rồi chạy
  `npm run legal:generate` trong `backend/`; không sửa `src/legal/legal-text.generated.ts` bằng tay
  (`legal-text.test.js` so từng byte). Màn không gọi máy chủ.
- Màn đồng ý (`src/app/consent.tsx`) có nút đọc từng văn bản; khi đang bị chặn có thêm "Quyền của bạn"
  (xuất dữ liệu, xoá tài khoản, đăng xuất) như web.
- "Xuất dữ liệu": một hộp xác nhận rồi `POST /users/me/data-exports`; bấm đúp chỉ gửi một yêu cầu.
  Danh sách hiện trạng thái (Đang chuẩn bị, Sẵn sàng, Đã hết hạn, Không tạo được) theo giờ Việt Nam;
  đọc lại sau khi gửi và khi quay về tab. App không có nút "Tải về" (PO 07/12/2026): tệp tải ở bản
  web; bốn câu nhắc "nút Tải về" hoặc "tải lại trang" dùng bản riêng của app (Q400).
- "Xoá tài khoản": một hộp thoại bắt buộc nhập mật khẩu hiện tại; không gửi gì khi chưa nhập mật
  khẩu và chưa bấm "Xoá tài khoản". Lỗi hiện trong hộp thoại. Khi máy chủ nhận (202), app đăng xuất
  ngay rồi về màn chào mừng, vì máy chủ đã thu hồi mọi phiên. Huỷ xoá bằng cách đăng nhập lại trong 7
  ngày. Mật khẩu chỉ nằm trong state của hộp thoại, bị xoá khi mở, đóng hoặc gửi xong; không ghi log,
  không lưu.

## Trợ lý AI (M7.4d3 Pha A)

Theo `docs/ai/chat-spec.md` và mockup `assistant.html`, `assistant-list.html`, `assistant-states.html`.
Web chưa có ô chat. Câu chữ nằm ở `src/ai/ai-model.ts`, mỗi câu ghi nguồn (mockup, spec hoặc PO 07/12/2026).

- **Ẩn hẳn (chat-spec §1.3).** `src/ai/use-ai-status.ts` đọc `GET /ai/status`. Khi `available = false`
  hoặc không đọc được: Trang chủ không có ô "Trợ lý AI", route `/assistant` và `/assistant/[id]` ra
  màn không tìm thấy (`src/ui/assistant-gate.tsx`), Hồ sơ không có công tắc. Không có nút mờ và không
  có câu nào nhắc tới AI. Riêng `hasHistory = true` thì Hồ sơ còn mục "Xoá lịch sử chat AI". Trạng
  thái được đọc lại khi quay về Trang chủ, Hồ sơ và hai màn chat; lần đọc lỗi (kể cả 403 chưa đồng ý
  điều khoản) cũng ẩn như `available = false`.
- **Lối vào (PO 07/12/2026).** Ô "Trợ lý AI" ở Trang chủ mở danh sách hội thoại; từ đó mở hội thoại
  mới (`/assistant/new`) hoặc hội thoại cũ (`/assistant/<id>`).
- **Gửi tin (`src/ai/use-chat.ts`, `src/ai/ai-api.ts`).** Mỗi tin một `clientEventId` (UUID) mới;
  "Thử lại" sau lỗi gửi lại đúng body cũ, cùng id. Một ref khoá để bấm đúp chỉ gửi một request. Body
  chỉ có `clientEventId`, `conversationId`, `message`; pha này không gửi `context`. Rời màn thì huỷ
  request. Tin dài nhất 1.000 ký tự (ô nhập chặn).
- **Đọc luồng SSE.** App gửi `Accept: text/event-stream` và đọc `meta`, `delta`, `citations`, `done`,
  `error` khi chúng tới, qua `expo/fetch` (nằm sẵn trong `expo`; `fetch` của React Native không đọc
  được luồng). Máy chủ chỉ gửi header khi có chữ đầu tiên của câu trả lời và chờ tối đa 60 giây, nên
  request xin luồng được chờ 70 giây (`STREAM_START_TIMEOUT_MS` trong `src/api/timeout.ts`) thay vì
  15 giây; bỏ sớm hơn thì lượt đã bị tính mà không có câu trả lời. Khi luồng đã bắt đầu thì không
  còn đồng hồ, chỉ còn tín hiệu huỷ của màn. Máy chủ trả JSON (`application/json`) thì app đọc cùng
  nội dung trong một envelope.
- **Trả lời.** Luồng đứt sau `meta`, sự kiện `error`, hoặc luồng đóng không có `done`: câu trả lời
  giữ phần chữ đã có và ghi "bị ngắt giữa chừng". `outOfCurriculum` hiện nhãn "Ngoài giáo trình".
  Câu bị từ chối là chữ của máy chủ (Q396). Nguồn chỉ hiện khi máy chủ gửi `label`; hiện máy chủ chưa
  gửi (M7.4c5) nên chưa có mục "Nguồn bài học". Câu trả lời xong được đọc lên (iOS: announce,
  Android: live region).
- **Lỗi của §6.1.** Hết lượt ngày và AI tạm tắt (`AI_DISABLED`) thay ô nhập bằng trạng thái của
  `assistant-states.html`. Gửi quá nhanh, đang có bài thi, AI bận hoặc tạm nghỉ, `AI_TURN_IN_PROGRESS`,
  mất mạng: một câu và nút "Thử lại". `AI_EVENT_REUSED`: câu hỏi trở lại ô nhập để gửi như tin mới.
  `404 AI_CHAT_NOT_AVAILABLE` giữa chừng: về Trang chủ và bỏ cả danh sách khỏi ngăn xếp. Gõ câu mới
  thay vì bấm "Thử lại" thì câu hỏng được thay bằng câu mới. Giờ ghi theo giờ Việt Nam.
- **Danh sách hội thoại (`src/app/assistant/index.tsx`).** Phân trang cursor khi cuộn tới cuối, đọc
  lại khi quay về màn. Từ Pha D mỗi dòng lấy `title` (câu hỏi đầu) và `preview` (đầu câu trả lời đầu)
  ngay trong `GET /ai/conversations`: cả màn là **một request**, không còn đọc tin nhắn của từng dòng.
  `title` là `null` hoặc thiếu trường thì dòng ghi "Cuộc trò chuyện mới". Hai trường là chữ của người
  học và của model: hiện như văn bản thường, cắt bằng số dòng. Xoá một hội thoại có hộp xác nhận.
  Không có ô tìm kiếm của mockup vì máy chủ không có route tìm.
- **Mở lại hội thoại (Pha D).** Chỉ đọc một trang mới nhất (`?limit=20&order=desc`), hiện theo thứ tự
  cũ trước và cuộn tới cuối. Còn tin cũ hơn thì đầu khung có nút "Xem tin nhắn cũ hơn"; mỗi lần bấm
  đọc trang kế bằng `nextCursor` của trang trước, **luôn kèm `order=desc`**. Tin cũ chèn lên trên, vị
  trí đang đọc giữ nguyên (`maintainVisibleContentPosition`), khung chỉ tự cuộn khi có thứ thêm ở cuối.
  Đọc trang cũ lỗi: một câu và "Thử lại" ở chỗ nút, phần đã hiện giữ nguyên. Khối phản hồi vẫn chỉ
  dưới câu trả lời mới nhất.
- **Hồ sơ (`src/ui/profile-ai.tsx`).** Công tắc "Giảng viên AI" ghi qua `PUT /ai/settings`; ghi lỗi
  thì về giá trị của máy chủ, như công tắc consent. "Xoá lịch sử chat AI" có hộp xác nhận rồi gọi
  `DELETE /ai/conversations`; route này chạy cả khi chưa đồng ý điều khoản mới.
- **Không ghi log.** Không có nội dung tin nhắn, token hay email nào ra console; test của ba màn kiểm
  console không được gọi.
- **"Hỏi AI" (Pha B).** Màn xem lại đề thi có nút "Hỏi AI" ở mỗi câu (nút đặc ở câu sai và câu bỏ
  trống), chỉ khi `available = true`. Nút mở hội thoại mới `/assistant/new` kèm `attemptId`,
  `questionKey`, `n` trên route; màn chat ghi "Đang hỏi về Câu n của bài thi." và có hai câu gợi ý.
  **Mọi lượt gửi từ màn đó mang cùng `context = { type: 'exam_question', attemptId, questionKey }`**
  (chỉ id, chat-spec §6.1). Hội thoại mở lại từ danh sách không còn `context`: lượt mới là hỏi đáp
  thường. Tham số route sai dạng thì ra màn không tìm thấy. Chat mở bằng "Hỏi AI" (đề thi hay bài
  tập) có nút quay lại đọc là "Quay lại" (PO 09/12/2026) vì bên dưới là câu hỏi; mở bằng link, không
  có màn nào bên dưới, thì giữ nhãn danh sách hội thoại.
- **"Hỏi AI" ở bài tập (Pha C).** `src/ui/exercise-player.tsx` (Luyện tập của unit và Kiểm tra) hiện
  nút "Hỏi AI" dưới phần phản hồi của câu vừa bị chấm sai, chỉ khi `available = true` và lượt làm có
  `attemptId`. Đọc `GET /ai/status` lỗi hay chậm thì chỉ không có nút, màn làm bài không đổi. Nút mở
  `/assistant/new` kèm `exerciseAttemptId`, `n`; màn chat ghi "Đang hỏi về Câu n của bài luyện tập."
  và **mọi lượt gửi mang `context = { type: 'exercise_attempt', attemptId }`**. Chat mở chồng lên
  màn làm bài nên quay lại là về đúng câu đang làm; nút quay lại của màn chat khi đó đọc là "Quay
  lại" (PO 09/12/2026), và màn làm bài đọc lại trạng thái AI khi trở về. Bài ghép cặp không có nút
  (PO 09/12/2026). Có cả tham số của bài thi lẫn bài tập thì ra màn
  không tìm thấy.
- **"Nhận xét" và "Nhập vai" (Pha B).** Hội thoại mới chưa có tin nào hiện hai lối vào. "Nhận xét"
  chỉ có khi `tutorEnabled = true`; lượt mở gửi `context = { type: 'coach_review' }`, các lượt sau
  không gửi `context`. `nextActions` của câu trả lời thành nút; app chỉ biết `target.type = 'review'`
  (mở tab Ôn tập), loại khác bị bỏ qua. Lịch sử không lưu `nextActions` nên mở lại không còn nút.
  "Nhập vai": người học gõ tình huống (1–200 ký tự); lượt mở gửi `context = { type: 'roleplay',
  scenario }`, các lượt sau không gửi lại. Danh sách hội thoại gắn nhãn nhỏ theo loại.
- **Nguồn và phản hồi (Pha B).** Khối "Nguồn bài học" chỉ gồm nguồn có `label`: từ mở màn chi tiết
  từ, bài và topic mở màn bài học, điểm ngữ pháp chỉ là nhãn. Khối "Bạn thấy câu trả lời thế nào?" gọi
  `POST /ai/messages/:id/feedback`; trạng thái đã chọn lấy từ `feedbackRating`; ghi lỗi thì về trạng
  thái cũ; "Báo cáo" hỏi lý do và ghi chú tối đa 500 ký tự. Không có ở câu đang viết và câu bị ngắt.
  Từ Pha C (Q406) khối phản hồi chỉ nằm dưới **câu trả lời cuối của hội thoại**: đang viết câu mới
  hoặc câu cuối bị ngắt thì không có khối nào. Nguồn loại topic mở màn bài học không truyền tên topic
  làm tiêu đề.
- **Luồng đứng im, hội thoại đã xoá (Pha B).** Sau khi luồng bắt đầu, 75 giây không có byte nào thì
  app thôi đọc (`STREAM_IDLE_TIMEOUT_MS`): đã có `meta` thì câu trả lời thành "bị ngắt", chưa có thì
  là lỗi mạng và "Thử lại" giữ id. `404 AI_CONVERSATION_NOT_FOUND` khi gửi: về danh sách kèm một câu
  báo. `AI_CONTEXT_NOT_FOUND`, `AI_CONTEXT_NOT_ALLOWED`, `AI_TUTOR_DISABLED` có câu riêng, không có
  "Thử lại". Không tìm thấy câu hỏi (đề thi và bài tập) dùng chung một câu (Q408).
- **Chưa làm (pha sau):** liên kết nguồn tới đúng topic trong bài; "Hỏi AI" ở bài ghép cặp (máy chủ
  chưa gửi cho AI các lần ghép sai).

## Build APK Android (M7.7d Pha A)

Build ngay trên máy dev (Q407): không EAS, không tải mã nguồn lên dịch vụ ngoài. Hai biến thể (Q410),
chọn bằng `APP_VARIANT`, cài song song được:

| | `release` (mặc định) | `development` |
| --- | --- | --- |
| Application id | `vn.hanlo.app` | `vn.hanlo.app.dev` |
| Tên hiển thị | Hán Lộ | Hán Lộ Dev (PO 09/12/2026) |
| Máy chủ | chỉ `https` | `https`, hoặc `http` tới loopback, `10.0.2.2`, mạng LAN riêng |
| `usesCleartextTraffic` | không có | `true` |

`app.config.ts` nhúng biến thể vào `extra.appVariant`; `src/config.ts` đọc nó qua `expo-constants`, nên
bundle và manifest luôn cùng một biến thể. Bản `release` từ chối `http` dù `EXPO_PUBLIC_API_BASE_URL` là
gì; Expo Go (`__DEV__`) giữ luật dev như trước.

**Điều kiện máy:** JDK 17 (`/usr/libexec/java_home -v 17`), Android SDK ở `~/Library/Android/sdk` có
`build-tools/36.0.0` (dùng `aapt2`) và licence `android-sdk-license`. Không cần Android Studio hay
`sdkmanager`.

```bash
EXPO_PUBLIC_API_BASE_URL=https://<máy chủ> scripts/build-android.sh release ~/hanlo-apk
EXPO_PUBLIC_API_BASE_URL=http://<IP LAN của Mac>:<cổng> scripts/build-android.sh development ~/hanlo-apk
scripts/build-android.sh --verify release ~/hanlo-apk/hanlo-release.apk   # chỉ chạy bước kiểm
```

Script dừng trước Gradle khi thiếu URL hoặc bản `release` không dùng `https`, và khi thư mục ra nằm
trong một git working tree bất kỳ (kể cả checkout chính của repo này, kể cả qua symlink). Nó chạy `npx expo prebuild --platform android --clean --no-install` (prebuild sửa `package.json` thì
script trả lại), rồi `./gradlew :app:assembleRelease`, chép
APK ra thư mục chỉ định, in đường dẫn, kích thước, sha256, và kiểm bằng `aapt2`: application id, tên
hiển thị, đúng danh sách quyền (tính cả `uses-permission-sdk-23`), cờ cleartext theo bảng trên, không
có `networkSecurityConfig`, không có `AD_ID`, và biến thể nhúng trong bundle (`assets/app.config`,
`extra.appVariant`) đúng là biến thể đang build. Sai một điều là thoát khác 0.

**Lần build đầu** tự tải: Gradle 9.4.1 và thư viện Maven (`~/.gradle` 0 → 3,3 GB), NDK
27.1.12297006, CMake 3.22.1 và Build-Tools 37 (SDK 4,7 → 7,5 GB). Ba thứ của SDK nằm trong licence
`android-sdk-license` đã có, nên không phải chấp nhận licence mới. Đo trên máy dev ngày 09/12/2026:
lần đầu 13 phút (778 giây, gồm tải), các lần sau 5–8 phút. APK gồm cả bốn ABI, khoảng 112 MB.

**Ký:** cả hai biến thể ký bằng khoá debug của mẫu dự án (Q410): cài trực tiếp được, không đưa lên
Google Play được. Repo không có keystore. Chưa có bản iOS (iOS demo bằng Simulator, PO 04/12).
Khoá debug của mẫu là khoá công khai, giống nhau ở mọi dự án Expo: ai có nó cũng ký được một APK cùng
application id, và Android cài APK đó như bản cập nhật, giữ dữ liệu của app (kể cả refresh token trong
SecureStore). Vì vậy chỉ cài APK do chính máy dev build, chỉ dùng tài khoản thử, và cần khoá phát hành
riêng trước khi phát cho người dùng thật.

### Quyền của APK

Đọc trên APK thật bằng `aapt2 dump badging` và báo cáo merge manifest của Gradle. Cả hai biến thể:

| Quyền | Ai kéo vào | Cần không |
| --- | --- | --- |
| `INTERNET` | mẫu dự án, `expo-file-system` | Có: gọi máy chủ |
| `RECORD_AUDIO` | `expo-audio` (app.json) | Có: Nói |
| `MODIFY_AUDIO_SETTINGS` | `expo-audio` | Có: `setAudioModeAsync` |
| `CAMERA` | `expo-camera`, `expo-image-picker` | Có: tra từ bằng camera (M7.5b) |
| `POST_NOTIFICATIONS` | `expo-notifications` | Có: nhắc học (M7.3, Q484); hỏi khi bật "Nhắc học" |
| `RECEIVE_BOOT_COMPLETED` | `expo-notifications` | Có: đặt lại lịch nhắc sau khi máy khởi động lại |
| `ACCESS_NETWORK_STATE` | `androidx.media3` (qua `expo-audio`) | Giữ: quyền normal, ExoPlayer đọc loại mạng |
| `<application id>.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | `androidx.core` | Giữ: quyền signature của chính app, `ContextCompat.registerReceiver` cần |

Chặn bằng `blockedPermissions` (app không dùng): `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE` (mẫu,
`expo-file-system`; app chỉ ghi trong cache), `SYSTEM_ALERT_WINDOW` (mẫu, lớp phủ dev menu), `VIBRATE`
(mẫu; app không rung), `USE_BIOMETRIC`, `USE_FINGERPRINT` (`androidx.biometric` qua `expo-secure-store`;
app không bật `requireAuthentication`), `WAKE_LOCK` (`androidx.media3`; không đặt wake mode, không phát
nền), `com.google.android.gms.permission.AD_ID` và `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`,
`READ_MEDIA_VISUAL_USER_SELECTED` (M7.5b: không gói nào thêm, chặn để không gói nào thêm được); M7.3: những
quyền `expo-notifications` kéo theo mà nhắc học cục bộ không dùng: quyền huy hiệu của các launcher (ShortcutBadger:
`READ_APP_BADGE`, `me.everything.badger…`, `com.sec.android.provider.badge…`, Huawei, Oppo, HTC, Sony, Nova,
Majeur), `com.google.android.c2dm.permission.RECEIVE` (Firebase Messaging, push từ server) và
`com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE`; danh sách đầy đủ ở `app.json` và
`src/__tests__/r19-config.test.js`. Trên Android,
hộp xin micro là hộp của hệ thống, chỉ mang tên app; vì vậy khi bấm Nói mà quyền chưa được cấp và Android còn
hỏi được (lần đầu, hoặc sau một lần từ chối; C1 M7.5b), app tự hiện hộp "Cho phép dùng micro" với
đúng câu `microphonePermission` của `app.json` và hai nút "Để sau" / "Tiếp tục" (Q412, PO 09/12/2026),
rồi mới để Android hỏi. "Để sau" không hỏi quyền, không ghi âm. iOS không có bước này: hộp của hệ thống
đã có câu tiếng Việt.

### Cài bản `development` lên điện thoại của PO

1. Máy dev và điện thoại cùng Wi-Fi. Backend nghe ở mọi địa chỉ của máy dev (không chỉ `127.0.0.1`),
   ví dụ cổng 3000; lấy IP LAN của máy dev (`ipconfig getifaddr en0`).
2. Build với `EXPO_PUBLIC_API_BASE_URL=http://<IP LAN>:3000` (URL được nhúng lúc build; đổi IP thì
   build lại).
3. Cài: cắm cáp và `adb install -r ~/hanlo-apk/hanlo-development.apk`, hoặc chép file `.apk` sang điện
   thoại rồi mở (Android hỏi cho phép cài app từ nguồn này).
4. Mở "Hán Lộ Dev". Android có thể hỏi quyền mạng cục bộ: chọn Cho phép (mục "Mạng Android khi dev").

### Thư mục native sau khi build

`mobile/android/` và `mobile/ios/` chỉ tồn tại trong lúc script chạy: cả hai script xoá thư mục của mình
khi thoát, kể cả lúc lỗi (`trap` trong `scripts/build-common.sh`; đường dẫn cố định, không lấy từ tham
số). Thư mục sót lại làm `expo config --type introspect` của test R19 đọc phải project native cũ.

## Build app iOS cho Simulator (M7.7d Pha B)

Build trên máy dev (Q407, Q413): bản Release cho `iphonesimulator`, **ký ad-hoc để chạy cục bộ** (danh tính
`-`: không chứng chỉ, không tài khoản Apple), không EAS. App chỉ chạy trên Simulator, không cài lên iPhone thật được. Hai biến thể như Android:
`vn.hanlo.app` "Hán Lộ" (ATS không ngoại lệ) và `vn.hanlo.app.dev` "Hán Lộ Dev" (`NSAllowsLocalNetworking`
để tới backend trên máy), cài song song được.

**Điều kiện máy:** Xcode có runtime iOS Simulator, Node 24, CocoaPods (`brew install cocoapods`; máy dev
có 1.17.0, Homebrew kéo theo `ruby` 4.0.10). Không cần `cmake`, trừ khi pod của Hermes không tải được bản
dựng sẵn (mất mạng): khi đó nó chuyển sang build Hermes từ mã nguồn và dừng vì thiếu `cmake`.

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:<cổng> scripts/build-ios-sim.sh development ~/hanlo-ios
EXPO_PUBLIC_API_BASE_URL=https://<máy chủ> scripts/build-ios-sim.sh release ~/hanlo-ios
scripts/build-ios-sim.sh --verify release ~/hanlo-ios/hanlo-release.app   # chỉ chạy bước kiểm
xcrun simctl install booted ~/hanlo-ios/hanlo-development.app
```

Chốt chặn trước khi build giống hệt bản Android (dùng chung `scripts/build-common.sh`). Script chạy
`npx expo prebuild --platform ios --clean --no-install`, `pod install`, rồi `xcodebuild -configuration
Release -sdk iphonesimulator CODE_SIGN_IDENTITY=-`; chép `.app` ra thư mục chỉ định, nén thành
`.app.zip`, in kích thước và sha256 của file zip, rồi kiểm bằng `plutil`: `CFBundleIdentifier`, tên hiển
thị, `NSAppTransportSecurity` đúng biến thể, có `NSMicrophoneUsageDescription`, và biến thể nhúng trong
`EXConstants.bundle/app.config`; thêm `otool -l` kiểm file chạy có section `__entitlements`. Sai một
điều là thoát khác 0.

**Vì sao phải ký:** bản build với `CODE_SIGNING_ALLOWED=NO` không có entitlement keychain của
Simulator, nên SecureStore lỗi ngay lúc mở app và app báo "Không kết nối được máy chủ" trước khi gửi
request nào (gặp ở lượt kiểm 09/12/2026). Ký ad-hoc (`CODE_SIGN_IDENTITY=-`) thì Xcode gắn entitlement đó.

**Lần build đầu** `pod install` tải các bản dựng sẵn của React Native 0.88.1 và Hermes vào
`~/Library/Caches/ReactNative` cùng các pod (cache CocoaPods 1,18 GB). Đo ngày 09/12/2026: bản
development 588 giây (`xcodebuild` 332 giây); bản release ký ad-hoc 498 giây; `.app` nén khoảng 34 MB. Thư mục derived data nằm trong
`mobile/ios/` và bị xoá cùng nó.

## Nhận chữ Hán trên máy (M7.5b Pha A)

Tra từ bằng camera (màn của người học làm ở Pha B) cần ba thứ, PO duyệt ở Q417, Q418, Q421:

| Gói | Phiên bản | License | Vì sao |
| --- | --- | --- | --- |
| `expo-camera` | 58.0.14 | MIT | Chụp ảnh tĩnh (`takePictureAsync`, ảnh nằm trong cache của app). `app.json`: `recordAudioAndroid: false`, `barcodeScannerEnabled: false` |
| `expo-image-picker` | 58.0.10 | MIT | Chọn ảnh có sẵn. `photosPermission: false`: không câu xin thư viện ảnh trên iOS |
| `modules/hanzi-ocr` (local Expo module) | 0.1.0 | của dự án | Nhận chữ: Android dùng ML Kit Text Recognition v2 `com.google.mlkit:text-recognition-chinese:16.0.1` bản bundled (model nằm trong APK, không cần Google Play services; SDK độc quyền theo [ML Kit Terms](https://developers.google.com/ml-kit/terms)); iOS dùng Apple Vision `VNRecognizeTextRequest`, `.accurate`, `zh-Hans` (có sẵn trong iOS, kể cả Simulator) |

**Vì sao build `expo-camera` từ mã nguồn.** AAR dựng sẵn của `expo-camera` 58.0.14 khai ML Kit barcode
(`barcode-scanning`, `play-services-code-scanner`) và document scanner là phụ thuộc `runtime`, nên
`barcodeScannerEnabled: false` không có tác dụng: APK đo được mang thêm `libbarhopper_v3.so` cho 4 ABI
(khoảng 20 MB). `package.json` đặt `expo.autolinking.android.buildFromSource: ["expo-camera"]` để Gradle build
gói từ mã nguồn, khi đó `android/build.gradle` của gói đọc hai thuộc tính `expo.camera.barcode-scanner-enabled`
(plugin của gói) và `expo.camera.document-scanner-enabled` (`app.config.ts`) và chỉ `compileOnly` hai bộ quét.
Test R19 chốt cả ba.

Lưu ý khi sửa `app.json`: đặt `microphonePermission` hay `cameraPermission` của hai gói trên thành `false`
sẽ chặn quyền đó cho cả app (Android) và xoá câu của gói khác (iOS), nên hai gói nhận đúng câu micro và câu
camera chung. Chụp ảnh dùng `expo-camera`, không dùng `ImagePicker.launchCameraAsync`: trên Android 7–9 nó
cần `WRITE_EXTERNAL_STORAGE`, quyền đang bị chặn.

**Không gửi ảnh đi.** Module chỉ đọc một ảnh `file://` nằm trong cache của app (camera và picker đều đặt ảnh
ở đó), không ghi file, không gọi mạng (`src/__tests__/hanzi-ocr-native.test.js` đọc mã Kotlin/Swift để
chốt điều này). ML Kit trên Android vẫn gửi số liệu sử dụng (không có ảnh) về Google theo ML Kit Terms; trang
Quyền riêng tư sẽ ghi điều này ở Pha B (Q417).

**API JS** (`src/ocr/hanzi-ocr.ts`): `recognizeHanzi(uri)` trả `{ text, lines: [{ text, frame }] }`, mỗi dòng chỉ
còn chữ Hán, giữ thứ tự đọc, dòng rỗng bị bỏ; `frame` là tỉ lệ so với ảnh đã xoay đúng chiều, gốc trên trái.
Lỗi luôn là `OcrError` với `code` ∈ `OCR_UNSUPPORTED` (máy không có module hoặc không đọc được `zh-Hans`;
Expo Go), `OCR_BAD_IMAGE` (không phải ảnh trong cache), `OCR_FAILED`.

**Màn tra từ bằng camera (M7.5b Pha B1, `src/app/ocr.tsx`).** Mở từ ô "Nhận diện chữ" ở Trang chủ và nút
"Tra bằng ảnh chụp" ở Tra từ. Ba thẻ theo mockup `ocr.html`: "Camera", "Viết tay" (M7.5a, xem dưới) và "Hình ảnh".

- **Camera:** ảnh tĩnh (`CameraView.takePictureAsync`, Q418: không nhận chữ trên khung hình), đèn flash bật/tắt,
  nút "Thư viện". Nút "Nhận diện tự động" của mockup được thay bằng nút "Chụp ảnh" vì Q418 chỉ cho ảnh tĩnh. Máy
  không có ống kính nào (`getAvailableLensesAsync()` rỗng, như iOS Simulator) thì báo "Máy này không có camera",
  không đọc ảnh trắng mà `expo-camera` tự tạo trên Simulator.
- **Hình ảnh:** `launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, exif: false })`: Photo
  Picker của Android, PHPicker của iOS, không xin quyền (Q421). Ảnh trên 10 MB bị từ chối.
- **Kết quả:** mỗi chữ Hán một lần, theo thứ tự đọc (`ocrChoices`); chữ đầu được chọn sẵn như mockup, chạm một chữ
  để chọn nó. "Tra cứu từ điển" gửi **đúng chữ đang chọn** tới `GET /dictionary?query=` như khi gõ tìm (prompt B1, theo Q417: chữ nhận
  được ở lại máy, chỉ chữ người học chạm mới đi), rồi mở `dictionary/[id]` của mục **đúng chữ đó**; từ điển chỉ
  có từ dài hơn chứa chữ ấy thì báo "Từ điển Hán Lộ chưa có chữ này", không mở từ khác. Rời màn khi đang tra thì
  huỷ lượt tra. Mỗi lúc chỉ một lượt chụp, chọn ảnh hay tra; chạm thêm khi đang chạy không làm gì.
- **Khác mockup, có lý do:** kết quả chỉ có chữ, không pinyin, nghĩa hay từ ghép, vì lấy những thứ đó phải gửi cả
  đoạn chữ đi (trái quy tắc trên); không nút "Lưu" (Sổ từ mobile chưa có); nút "Nhận diện tự động" thành nút
  "Chụp ảnh" (Q418); câu trống bỏ chữ "viết" ("Hãy chụp hoặc chọn ảnh để nhận diện.") và mẹo bỏ dòng Viết tay (thẻ
  đó là M7.5a); mẹo thứ ba bỏ "hoặc lưu vào sổ từ"; "Thư viện" trên khung camera mở thẳng trình chọn ảnh thay vì
  chuyển sang thẻ Hình ảnh; "Xóa" không hiện toast "Đã xóa kết quả nhận diện" vì ô kết quả đã đổi sang câu trống.
- **Câu cho từng kết cục** (`OCR_TEXT` trong `src/ocr/ocr-model.ts`): mỗi mã `OCR_*`, không có chữ Hán, không có
  camera, ảnh quá 10 MB, từ điển chưa có chữ; lỗi tra dùng câu chung Q436 (`STATE_TEXT`).
- **Quyền camera** (`src/ocr/use-camera-access.ts`), đúng quy tắc C1 của micro: Android, khi chưa cấp mà còn hỏi
  được (`!granted && canAskAgain`), app hiện hộp "Cho phép dùng camera" với câu Q441 (`CAMERA_WHY`, test R19 giữ nó
  bằng câu `NSCameraUsageDescription`) rồi mới để hệ thống hỏi; bị từ chối hẳn thì hộp "Chưa có quyền dùng camera"
  có "Mở Cài đặt" và "Chọn ảnh", và khi app quay lại sau Cài đặt mà quyền đã bật thì camera hiện ngay (chỉ trạng
  thái "bị chặn" được kiểm lại, vì hộp quyền của Android cũng đẩy app ra nền rồi trở lại); iOS hỏi ngay bằng hộp
  của hệ thống. Trình đọc màn hình nghe mọi câu báo, cả "Đang nhận diện…" / "Đang tra từ điển…" và "Nhận được N
  chữ: …" khi thành công (iOS qua `useAnnounce`, Android qua live region); câu trạng thái chen giữa nên một kết cục
  lặp lại vẫn được đọc lại. Giới hạn đo trên emulator Android (11/12/2026): quyền đã bị từ chối hẳn thì lần đầu mở
  màn sau khi khởi động lại app vẫn hiện hộp giải thích, vì trước lần xin đầu tiên trong tiến trình Android báo
  `canAskAgain: true`; bấm "Tiếp tục" thì hệ thống từ chối ngay, không hiện gì, và app chuyển sang hộp Cài đặt. Logic micro trong `practice-recorder.ts` giữ
  nguyên: nó gắn với các pha của lượt ghi, tách ra sẽ đụng lại C3.
- **Trình đọc màn hình (B2):** hàng thẻ có vai trò `tabbar` trên iOS và `tablist` trên Android. Ở RN 0.88
  chỉ `tabbar` gắn `UIAccessibilityTraitTabBar` trên iOS (VoiceOver đọc "thẻ"); `tablist` và `tab` không gắn
  trait nào. Các chữ kết quả là một `radiogroup`, mỗi chữ là `radio` có `checked`, vì chỉ chọn được một chữ.
- **Tab "Viết tay" (M7.5a, Q419, Q465, Q466):** giữa Camera và Hình ảnh như mockup; nút "Tra bằng chữ viết tay" ở Tra
  từ mở thẳng tab này (`/ocr?tab=viet-tay`). Khung vẽ tự do nhiều nét (`src/ui/handwriting-pad.tsx`), "Hoàn tác" bỏ nét
  cuối, "Xóa" (nhãn đọc "Xóa nét đã viết", khác nút "Xóa" của khung kết quả) xoá hết; sau mỗi nét app so lại trên máy
  và đưa tối đa 5 chữ vào cùng `radiogroup` "Chọn chữ đúng"; không khớp chữ nào thì "Chưa nhận ra chữ này. Hãy viết
  lại rõ hơn, từng nét một."; "Không vẽ được? Gõ chữ để tra." mở Tra từ. Nét vẽ chỉ ở trong state của màn: không lưu,
  không gửi, không có `fetch` khi vẽ hay nhận chữ (test bắt); chỉ chữ được chọn mới tới từ điển.
- **Bộ so nét (`src/handwriting/`):** tự viết (ý của HanziLookup, không chép code: HanziLookupJS là GPLv3). Chuẩn hoá khung, mỗi nét 6
  điểm; lọc thô không theo thứ tự (điểm đầu và cuối, gần nhất hai chiều) giữ 150 chữ; so kỹ bằng căn chỉnh theo thứ tự
  (khớp, bỏ nét, một nét cho hai nét nối) và ghép cặp không theo thứ tự, lấy cái rẻ hơn. Ứng viên là 2970 chữ HSK 3.0
  cấp 1–9, đóng gói trong app: `medians-pack.ts` (base64, khoảng 0,47 MB chữ, 0,35 MB dữ liệu) sinh từ
  `backend/content/hanzi/makemeahanzi/graphics-hsk1-9/` (các phần theo manifest, đọc qua `scripts/stroke-source.cjs`) bằng `node scripts/build-handwriting-pack.mjs`
  (Node 24 chạy thẳng `pack.ts`); `handwriting-pack.test.js` đóng gói lại từ tệp nguồn và so. Chọn chuỗi base64 trong
  module thay cho file nhị phân để đọc đồng bộ, không cần `expo-asset`, và Jest đọc được. Độ chính xác đo trên nét tổng
  hợp từ medians: `handwriting-accuracy.test.js` (toàn bộ 2970 chữ, seed cố định, ngưỡng TL 11/12/2026).
- **Ảnh không ở lại máy:** mỗi ảnh bị xoá ngay sau khi đọc, kể cả khi lỗi (`deleteOcrPhoto`); hai thư mục
  `<cache>/Camera` (`expo-camera`) và `<cache>/ImagePicker` (`expo-image-picker`) được quét khi mở và khi rời màn
  (`sweepOcrPhotos`). Không ảnh nào được lưu ra thư viện hay gửi đi.
- **Camera trên Android:** `getAvailableLensesAsync()` của `expo-camera` chỉ có trên iOS (`@platform ios`), nên
  việc dò "máy không có camera" chỉ chạy trên iOS; trên Android lệnh đó lỗi và trước đây làm nút chụp luôn báo
  không có camera.

**Build.** Module nằm trong `modules/`, autolinking của Expo tự tìm (`nativeModulesDir` mặc định), nên
`scripts/build-android.sh` và `scripts/build-ios-sim.sh` build kèm, không cần cấu hình thêm. Module không có
trong Expo Go: ở đó `recognizeHanzi` trả `OCR_UNSUPPORTED`.

**Đo độ chính xác** (chỉ bản `development`): route `dev-ocr` chuyển bản release về trang chủ. Chạy một máy
chủ ảnh mẫu trên loopback của máy dev, rồi mở:

```bash
xcrun simctl openurl booted "vn.hanlo.app.dev://dev-ocr?src=http://127.0.0.1:3352"
```

```bash
adb reverse tcp:3352 tcp:3352 && adb shell am start -a android.intent.action.VIEW -d "hanlo://dev-ocr?src=http://127.0.0.1:3352" vn.hanlo.app.dev
```

iOS dùng scheme riêng của bản dev (`vn.hanlo.app.dev`) vì hai biến thể cùng có `hanlo`; Android không có scheme đó, nên gọi
`hanlo` kèm tên gói. Màn đo tải `list.json` và từng ảnh vào cache, nhận chữ, xoá ảnh, rồi `POST /results` văn bản và thời gian
của mỗi ảnh. Ảnh mẫu tạo bằng CoreText từ câu trong `backend/content/hsk1/grammar/points.json`, không lấy từ
`seeddata/`.

**Kết quả đo (10/12/2026)**: 24 ảnh JPEG 1200×900 (3 cỡ chữ 22/40/72 px × nền giấy/màn hình × nghiêng 0°/10° ×
2 cặp câu, có làm mờ, nhiễu và nén), 312 chữ Hán. Độ chính xác = 1 − khoảng cách Levenshtein / số chữ, chỉ tính
chữ Hán.

| Nền tảng | Đúng | Cỡ nhỏ | Cỡ vừa | Cỡ lớn | Nghiêng 10° | Thời gian/ảnh (trung vị, max) |
| --- | --- | --- | --- | --- | --- | --- |
| iOS Simulator 27.2 (Vision) | 311/312 (99,7%) | 99,0% | 100% | 100% | 99,4% | 598 ms, 1.825 ms |
| Android emulator (ML Kit) | 309/312 (99,0%) | 100% | 99,0% | 98,1% | 98,8% | 64 ms, 160 ms |

Lỗi gặp: chữ gần hình (天→夭, 觉→党, 没→役, 爸→芭). Đây là chữ in sạch trên máy ảo; ảnh chụp thật bằng điện thoại
(mờ, lệch sáng) chưa được đo.

**Kích thước** (bản `development`, so với M7.7d Pha B): APK Android 156.620.023 byte, tăng 44.498.751 byte, gần
hết là ML Kit (`libmlkit_google_ocr_pipeline.so` cho 4 ABI: 41 MB; model: 1,9 MB). Q418 ước tính 16 MB theo tài
liệu Google; số đo thật lớn hơn vì thư viện xử lý của ML Kit nằm riêng từng ABI. Zip `.app` iOS 35.019.156 byte,
tăng 795.540 byte (Vision có sẵn trong iOS).

**Ảnh mẫu trong thư viện ảnh của Simulator** (để Pha B demo "Chọn ảnh có sẵn"):

```bash
xcrun simctl addmedia booted <ảnh 1>.jpg <ảnh 2>.jpg <ảnh 3>.jpg
```

**Thu mẫu chữ viết tay thật** (Q512, chỉ bản `development`; bản release chuyển về trang chủ). Route
`dev-handwriting-samples`: 150 chữ HSK 1–2 (`src/handwriting/sample-characters.ts`, trộn theo seed cố định nên ai cũng viết
cùng thứ tự). Nét nằm trên máy, không gửi mạng; mẫu thật để ở `~/hsk-evidence/handwriting-samples/`, không commit, test
không đọc.

Cách thu:

1. Cài APK `development`, mở app một lần, rồi mở màn thu mẫu. Cắm dây và chạy:

   ```bash
   adb shell am start -a android.intent.action.VIEW -d "hanlo://dev-handwriting-samples" vn.hanlo.app.dev
   ```

   Trên Simulator:

   ```bash
   xcrun simctl openurl booted "vn.hanlo.app.dev://dev-handwriting-samples"
   ```

2. Nhập mã do PO đặt cho từng người (một chữ cái và số từ 1 đến 99, ví dụ `P1`; app không nhận tên), chọn "Viết bình thường", bấm
   "Bắt đầu viết". Viết bằng ngón tay như thường ngày, bấm "Lưu và chữ tiếp". Viết hỏng thì "Hoàn tác" hoặc "Xóa" rồi
   viết lại; không biết viết thì "Bỏ qua".
3. Nghỉ: bấm "Dừng" rồi để app mở. Nhập lại đúng mã và cách viết thì app đi tiếp từ chữ chưa viết. Trong lúc viết, nút
   lùi của máy không có tác dụng. App bị tắt thì mẫu đã lưu vẫn còn, nhưng phải mở lại màn này bằng lệnh ở bước 1. Đổi
   người viết thì luôn bấm "Dừng" trước; mã và cách viết đang dùng hiện ở đầu màn.
4. Viết xong một lượt bình thường thì làm thêm lượt "Cố ý sai thứ tự nét": vẫn đúng chữ, chỉ đổi thứ tự nét.
5. Lấy mẫu ra. Android: "Xuất tệp", chọn thư mục `Documents` (Android không cho chọn thư mục gốc), "USE THIS
   FOLDER" rồi "ALLOW". Chép tệp `handwriting-samples-….json` (giờ trong tên là giờ UTC) sang máy tính bằng dây cáp, hoặc:

   ```bash
   adb shell 'ls /sdcard/Documents/handwriting-samples-*.json' | tr -d '\r' | xargs -I{} adb pull {} ~/hsk-evidence/handwriting-samples/
   ```

   Một tệp có mẫu của mọi người đã viết trên máy đó. "Sao chép JSON" là cách dự phòng khi còn ít mẫu. Simulator:

   ```bash
   open "$(xcrun simctl get_app_container booted vn.hanlo.app.dev data)/Documents/handwriting-samples"
   ```

6. Gỡ app hay xoá dữ liệu app là mất mẫu: lấy tệp ra trước.

Định dạng (`src/handwriting/sample-format.ts`, `parseSamples` kiểm đúng từng trường, thừa trường cũng từ chối): tệp là một
mảng JSON, mỗi phần tử là một mẫu đầy đủ, nên nối tệp của nhiều máy được.

| Trường | Ý nghĩa |
| --- | --- |
| `schemaVersion` | `1` |
| `hanzi` | chữ cần viết |
| `writer` | mã người viết, `P1` |
| `mode` | `normal` hoặc `wrong-order` (cố ý sai thứ tự nét) |
| `platform` | `ios` hoặc `android`; không có tên máy hay mã máy |
| `pad` | `width`, `height` của khung viết, đơn vị điểm của React Native |
| `strokes` | các nét theo thứ tự viết; mỗi nét là các điểm `[x, y, t]`: gốc ở góc trên trái khung, y hướng xuống, `t` là ms từ lúc chạm đầu tiên của chữ. Ngón tay ra ngoài khung thì điểm cũng nằm ngoài khung |

## Icon và font (M7.7b Pha 1)

- `src/ui/icon-paths.ts` sinh từ sprite của mockup (`docs/ui_reference/shared/js/icons*.js`, nét kiểu
  Lucide, ISC) và logo Google/Apple/Facebook; chỉ gồm icon các màn đang dùng. Thêm icon: chép đúng
  path từ sprite vào file này, không vẽ tay. `src/ui/icon.tsx` vẽ bằng `react-native-svg`
  (stroke 1.8, đầu tròn như `.icon`), ẩn với trình đọc màn hình; nhãn nằm ở nút chứa icon.
- Font: Inter (400/500/600/700), Noto Serif 700, Noto Serif SC 500 từ `@expo-google-fonts/*`, giấy
  phép SIL OFL 1.1. `src/theme/fonts.ts` require từng file `.ttf` để bundle chỉ chứa các file này;
  `src/theme/tokens.ts` `font.*` là tên family (font tự mang độ đậm, không dùng `fontWeight`).
  `_layout.tsx` chờ font tối đa 3 giây; nạp lỗi hay quá giờ thì chạy bằng font hệ thống.

## Chạy thật

- iOS Simulator: cần Xcode và ít nhất một thiết bị trong `xcrun simctl list devices available`;
  rồi `npx expo start --ios`.
- Android máy thật qua Expo Go: Expo Go trên Google Play phải hỗ trợ SDK 58 (bản store ra sau bản SDK
  vài tuần). Chạy `EXPO_PUBLIC_API_BASE_URL=http://<IP LAN của Mac>:<cổng backend> npx expo start`,
  quét QR bằng Expo Go; chỉ bản dev mới cho phép `http`.
