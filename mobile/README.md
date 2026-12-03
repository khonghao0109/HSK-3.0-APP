# mobile/ — app Hán Lộ (Expo)

M7.7a Pha A (Q368): Expo SDK 58, Expo Router, TypeScript, lockfile riêng (chưa dùng npm
workspaces; Pha B sẽ chuyển). App gọi thẳng backend bằng bearer token (ADR-008 §1).

## Chạy

```bash
npm ci
EXPO_PUBLIC_API_BASE_URL=http://localhost:3000 npx expo start
```

`EXPO_PUBLIC_API_BASE_URL` là origin của backend (app tự thêm `/api/v1`), xem `.env.example`.
Biến này được nhúng vào bundle nên không bao giờ là secret. Android emulator dùng
`http://10.0.2.2:<port>`, máy thật dùng IP LAN của máy chạy backend.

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
- chặn `com.google.android.gms.permission.AD_ID`, không xin quyền Android hay Face ID nào;
- không SDK analytics/session replay, không biến môi trường nào ngoài `EXPO_PUBLIC_API_BASE_URL`;
- không `console.*` trong `src/` (ESLint `no-console` + test).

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
