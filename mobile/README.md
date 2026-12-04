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
- Đăng xuất: gọi `POST /auth/logout`, xoá storage trong `finally` kể cả khi lỗi mạng.

## Gate bảo mật R19 (`docs/PLAN.md` mục 5.1)

`src/__tests__/r19-config.test.js` kiểm trên cấu hình đã resolve (`expo config --type introspect`):

- bản build không phải dev chỉ HTTPS: `config.ts` throw khi URL không phải `https:`; iOS ATS
  `NSAllowsArbitraryLoads: false` không ngoại lệ (template Expo mặc định bật, `app.config.ts` ghi đè);
  chỉ `APP_VARIANT=development` được `NSAllowsLocalNetworking`;
- chặn `com.google.android.gms.permission.AD_ID`; không xin Face ID;
- ngoài các quyền template Expo đã có sẵn trong manifest (`INTERNET`, `VIBRATE`, `SYSTEM_ALERT_WINDOW`,
  `READ_EXTERNAL_STORAGE` và `WRITE_EXTERNAL_STORAGE` tới SDK 32), app chỉ thêm đúng hai quyền âm thanh
  (mục "Quyền" bên dưới). `android.permissions` của config đã resolve chỉ gồm hai quyền đó và ba quyền
  template mà config plugin của `expo-file-system` khai lại (`INTERNET`, hai quyền storage).
  Test đỏ khi có quyền khác trong config, trong manifest app đã introspect hoặc trong
  `node_modules/**/android/src/main/AndroidManifest.xml`. **Không** kiểm: manifest đã merge của bản
  build Gradle, gồm các thư viện Maven kéo về lúc build; cần kiểm lại trên APK thật (M7.7d);
- không có service chạy nền và iOS không có `UIBackgroundModes`;
- không SDK analytics/session replay, không biến môi trường nào ngoài `EXPO_PUBLIC_API_BASE_URL`;
- không `console.*` trong `src/` (ESLint `no-console` + test).

## Quyền

| Quyền | Nền tảng | Vì sao | Lúc hỏi |
| --- | --- | --- | --- |
| `RECORD_AUDIO` | Android | Nói: ghi giọng người học rồi nghe lại (Q385) | Chỉ khi bấm Nói lần đầu |
| `NSMicrophoneUsageDescription` (tiếng Việt, đặt trong `app.json`) | iOS | như trên | như trên |
| `MODIFY_AUDIO_SETTINGS` | Android | `expo-audio` đổi cài đặt âm thanh của máy mỗi lần gọi `setAudioModeAsync` ([tài liệu Android](https://developer.android.com/reference/android/Manifest.permission#MODIFY_AUDIO_SETTINGS)) | Mức normal, cấp khi cài, không có hộp thoại |

Trong Expo Go, hộp xin quyền và mục trong Cài đặt mang tên "Expo Go" và câu của Expo Go; câu tiếng Việt
chỉ hiện ở bản build riêng.

## Nghe và Nói (M7.7b Pha 2d)

- Mọi âm thanh đi qua `src/audio/lesson-audio.tsx`, mỗi lúc một tiếng: audio bài, giọng máy
  (`expo-speech`) và bản ghi của người học. Rời màn hoặc app xuống nền thì dừng.
- Nghe: từ có audio thật thì phát audio thật; câu ví dụ và từ không có audio thì đọc bằng giọng tiếng
  Trung của máy (0,9; "Nghe chậm" 0,6). Máy không có giọng tiếng Trung: hiện thông báo, không có bài
  "Nghe và sắp xếp".
- Nói: ghi trên máy (từ 5 giây, câu 10 giây) rồi nghe lại; không chấm, không gửi đi, không log, không
  hộp đồng ý riêng (Q385, Q386). Bản ghi bị xoá khi ghi lại, rời bước hoặc rời màn; bản còn sót khi app
  bị tắt giữa chừng được xoá ở lần mở app sau (`src/audio/recordings.ts`). `expo-file-system` chỉ dùng
  để xoá các file này.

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
