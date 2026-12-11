# Đăng nhập Google và Facebook (M2.1e)

Trạng thái: thiết kế GĐ5-CLOSE Pha 5a (11/12/2026), theo Q448–Q452. Apple để sau bảo vệ (nút giữ
"Tính năng sắp ra mắt."). Không thêm dependency (backend, web, mobile).

## 1. Phạm vi và quyết định đã có

| Quyết định | Nội dung dùng trong thiết kế |
| --- | --- |
| Q448 | Google (`openid email profile`) và Facebook (`public_profile email`), web và mobile; khoá do PO tạo, không vào repo, không vào chat |
| Q449 | Định danh theo `sub`/id của nhà cung cấp, không theo email. Trùng email tài khoản đã có: chỉ Google *tin cậy* mới tự gắn (đuôi `@gmail.com` có `email_verified`, hoặc `email_verified = true` kèm `hd`); còn lại báo "Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu." |
| Q450 | Facebook không trả email → từ chối, không tạo tài khoản; không đổi schema `User.email` |
| Q451 | Trang Đăng ký: nút chỉ chạy khi đã tích ô đồng ý bắt buộc (Q188, Q439), consent kênh `signup`. Trang Đăng nhập: chưa có tài khoản → báo và dẫn sang Đăng ký, không tự tạo |
| Q452 | Mobile mở trình duyệt hệ thống, máy chủ làm luồng code, trả về app bằng **mã dùng một lần** qua deep link; không SDK native, không WebView |

## 2. Luồng

Authorization Code + PKCE (S256) cho cả hai nhà cung cấp; `state` và (Google) `nonce` do backend
sinh, lưu dạng băm, dùng **một lần**, sống 10 phút. Một redirect URI cho mỗi nhà cung cấp, đều trỏ
về BFF web: `${APP_PUBLIC_URL}/api/auth/oauth/{google|facebook}/callback`.

### 2.1 Web

1. Trang Đăng nhập/Đăng ký gọi `fetch` `POST /api/auth/oauth/{p}/start` với JSON `{ intent }`
   (trang Đăng ký chỉ bật nút khi đã tích ô đồng ý, và BFF tự gắn các văn bản pháp lý hiện hành như
   khi đăng ký bằng email). Route này qua **kiểm Origin của BFF** như login/register (review 5a: một
   `GET /start` để site khác điều hướng tới sẽ ép đăng ký kèm consent người dùng không đưa).
2. BFF gọi backend `POST /api/v1/auth/oauth/{p}/authorize { intent, client: 'web',
   acceptedDocuments? }`. Backend tạo `OAuthLoginState`, trả `{ authorizationUrl, binding }`.
   `binding` là chuỗi ngẫu nhiên 32 byte; backend chỉ lưu SHA-256.
3. BFF đặt cookie `hsk_oauth_binding` (httpOnly, `SameSite=Lax`, `Secure` ở production,
   `Path=/api/auth/oauth`, 10 phút) và trả `{ authorizationUrl }`; trang chuyển bằng
   `window.location.assign` (điều hướng, không phải submit form, nên CSP `form-action` không chặn).
4. Nhà cung cấp `302` về `GET /api/auth/oauth/{p}/callback?code&state` (hoặc `?error`). BFF gửi
   `POST /api/v1/auth/oauth/{p}/callback { code, state, binding }` (binding lấy từ cookie, rồi xoá cookie).
5. Backend tiêu thụ state nguyên tử (`UPDATE … SET "consumedAt" = now() WHERE "stateHash" = $1 AND
   "consumedAt" IS NULL AND "expiresAt" > now() RETURNING …`), so `binding` với hash đã lưu
   (state web bắt buộc có binding khớp: chống login-CSRF), đổi `code` lấy token ở nhà cung cấp, xác
   minh danh tính (§3), chọn tài khoản (§4), tạo session như `POST /auth/login` và trả cùng hình dạng
   `{ user, accessToken, refreshToken, refreshTokenExpiresAt }`.
6. BFF giữ kiểm `role === 'user'` như login, đặt cookie phiên như hiện có, `302` tới đường dẫn cố
   định (`/learn`; tài khoản mới đi tiếp onboarding qua guard sẵn có). Lỗi → `302` tới
   `/sign-in?oauth=<mã>` hoặc `/sign-up?oauth=<mã>` với mã trong danh sách cố định (§6). **Không có
   tham số returnTo do người dùng điều khiển** (chống open redirect).

Route callback không đi qua kiểm Origin của BFF (điều hướng từ nhà cung cấp không mang Origin cùng
site); thay vào đó là `state` dùng một lần + cookie binding `SameSite=Lax` (cookie Lax được gửi kèm
điều hướng GET top-level từ site khác).

### 2.2 Mobile

1. Màn Đăng nhập/Đăng ký gọi `POST /api/v1/auth/oauth/{p}/authorize { intent, client: 'mobile',
   acceptedDocuments?, returnUrl }`. `returnUrl` phải **khớp tuyệt đối** `hanlo://auth/oauth`, hoặc
   một URL trong `OAUTH_MOBILE_DEV_RETURN_URLS` (Expo Go, liệt kê từng URL; Joi cấm biến này ở
   production). Review 5a: khớp theo tiền tố `exp://` cho phép mọi máy chủ Expo nhận mã. App giữ
   `binding` **trong bộ nhớ** (không qua URL).
2. App mở `authorizationUrl` bằng `Linking.openURL` (trình duyệt hệ thống, có sẵn; không có
   `expo-web-browser`/`expo-crypto`, Q452 cấm thêm).
3. Nhà cung cấp quay về cùng callback BFF ở §2.1 bước 4; BFF không có cookie binding nên gửi
   `binding` rỗng. Backend thấy state `client = mobile`: làm §3–§4 nhưng **không** tạo session; sinh
   **mã trao tay** (32 byte, lưu SHA-256, sống 60 giây, một lần) và trả `{ kind: 'mobile', returnUrl,
   handoffCode }`. BFF không `302` thẳng: nó hiện trang xác nhận "Quay lại ứng dụng Hán Lộ" kèm email
   đã che bớt, nút mở `returnUrl?code=<handoffCode>` (URL dựng bằng `URL`/`searchParams`, không nối
   chuỗi); lỗi → `returnUrl?error=<mã>` với mã trong danh sách cố định.
4. App nhận deep link (route expo-router `app/auth/oauth.tsx`), gọi
   `POST /api/v1/auth/oauth/mobile/exchange { handoffCode, binding }` → token như login (201).
   Binding đóng vai trò PKCE do server sinh: app khác chặn được deep link của một luồng **do app
   thật mở** thì không có binding nên không đổi được mã. Nó **không** chặn một app độc trên máy tự
   mở luồng của chính nó với `hanlo://` (RFC 8252 §8.6): xem rủi ro còn lại ở §10.

## 3. Xác minh danh tính (không thư viện mới)

| | Google | Facebook |
| --- | --- | --- |
| Đổi code | `POST https://oauth2.googleapis.com/token` (code, client_id, client_secret, redirect_uri, code_verifier) | `GET https://graph.facebook.com/v21.0/oauth/access_token` (cùng tham số) |
| Danh tính | `id_token` RS256: `node:crypto` `createPublicKey({ format: 'jwk' })` + `verify('RSA-SHA256')` với JWKS `https://www.googleapis.com/oauth2/v3/certs` (cache theo `kid`, tối đa một lần tải lại khi gặp `kid` lạ); kiểm `iss` ∈ {`accounts.google.com`, `https://accounts.google.com`}, `aud` = client id, `exp`/`iat` (lệch 60 giây), `nonce` = nonce của state, `alg` = `RS256` (từ chối `none`/HS*) | `GET /me?fields=id,email&access_token=…&appsecret_proof=HMAC-SHA256(token, app secret)` |
| Dữ liệu dùng | `sub`, `email`, `email_verified`, `hd` | `id`, `email` (có thể thiếu) |

- Gọi ra ngoài bằng `fetch` có timeout (10 giây). Lỗi mạng/HTTP → `502 OAUTH_PROVIDER_ERROR`; không
  lặp lại `code` (code dùng một lần).
- URL của nhà cung cấp là hằng số trong code. Test và CI dùng nhà cung cấp giả (máy chủ HTTP cục bộ, cặp
  khoá RSA sinh bằng `node:crypto`). Biến ghi đè URL (`OAUTH_TEST_PROVIDER_BASE_URL`) **chỉ được nhận khi
  `NODE_ENV = test`**; production bỏ qua và Joi từ chối nếu có.
- Không ghi `code`, token, `id_token`, `binding`, mã trao tay vào log hay AuditLog; log chỉ ghi
  nhà cung cấp, mã lỗi, `userId`.

## 4. Chọn tài khoản

Theo thứ tự, email chuẩn hoá chữ thường:

1. Đã có `AuthIdentity(provider, subject)` → đăng nhập tài khoản đó.
2. Có `User` cùng email:
   - Google tin cậy (Q449) → gắn `AuthIdentity` mới vào tài khoản đó rồi đăng nhập; ghi AuditLog
     `auth.identity_linked`. Tài khoản chưa xác minh email: trước khi gắn, mật khẩu cũ bị thay bằng
     giá trị không ai biết, mọi phiên bị thu hồi, danh tính gắn không có email được nhà cung cấp xác
     minh bị xoá, rồi đặt `emailVerifiedAt` (Google vừa chứng minh email; review 5a, §10).
   - Còn lại (Facebook, Google không tin cậy) → `409 OAUTH_EMAIL_IN_USE`.
3. Không có tài khoản:
   - `intent = signin` → `404 OAUTH_ACCOUNT_NOT_FOUND` (Q451: dẫn sang Đăng ký).
   - `intent = signup`: Facebook không có email → `422 OAUTH_EMAIL_REQUIRED` (Q450). Tạo `User`
     trong một transaction như `register`: mật khẩu là hash argon2id của 32 byte ngẫu nhiên
     không ai biết (đặt được mật khẩu thật qua "Quên mật khẩu"); consent các văn bản đã chụp lúc
     authorize, kênh `signup` (`LEGAL_DOCUMENT_MISMATCH` nếu văn bản đổi giữa chừng); Google
     `email_verified` → `emailVerifiedAt = now()`, Facebook → chưa xác minh và gửi thư xác minh như
     đăng ký bằng email; tạo `AuthIdentity`; AuditLog `auth.identity_linked`.
4. Sau khi xác định được tài khoản: tài khoản phải `active` và chưa xoá (`403 ACCOUNT_INACTIVE`);
   tài khoản admin bị BFF web từ chối như login hiện tại. Đăng nhập social không dùng bộ đếm khoá
   mật khẩu (`failedLoginAttempts`), nhưng tài khoản đang bị khoá tạm (`lockUntil` trong tương lai)
   vẫn bị từ chối `403 ACCOUNT_LOCKED`, để social không vòng qua khoá. Tài khoản `deletion_pending`
   bị từ chối (`403 ACCOUNT_INACTIVE`); huỷ xoá vẫn qua đăng nhập bằng mật khẩu.

## 5. Dữ liệu

- `enum AuthProvider { google facebook }`.
- `AuthIdentity(id, userId → User ON DELETE CASCADE, provider, subject VARCHAR(255), createdAt,
  lastUsedAt)`, unique `(provider, subject)`, index `userId`. Một tài khoản có tối đa một danh tính
  mỗi nhà cung cấp (unique `(userId, provider)`).
- `OAuthLoginState(id, stateHash CHAR(64) unique, provider, intent, client, bindingHash CHAR(64),
  codeVerifier, nonce, returnUrl?, acceptedDocuments JSONB?, expiresAt, consumedAt?, handoffHash
  CHAR(64)? unique, handoffExpiresAt?, handoffUsedAt?, userId? → User ON DELETE CASCADE, createdAt)`.
  Mỗi lần authorize xoá tối đa 500 dòng hết hạn hơn một ngày.
- Xuất dữ liệu: `AuthIdentity` được xuất (nhà cung cấp, ngày gắn, lần dùng cuối; không xuất
  `subject` thô — xuất dạng che bớt); `OAuthLoginState` loại trừ (kỹ thuật, ≤ 10 phút, chứa bí mật).
- Ẩn danh hoá (`anonymize-account.job.ts`): xoá `AuthIdentity` và `OAuthLoginState` của tài khoản
  trong cùng transaction, để danh tính Google/Facebook không gắn lại vào dòng đã ẩn danh.
- Migration chỉ thêm (runbook §46). Không đổi `User`.

## 6. API và mã lỗi

| Route | Auth | Throttle (IP) | Kết quả |
| --- | --- | --- | --- |
| `GET /auth/oauth/providers` | không | 60/phút | `{ google: boolean, facebook: boolean }` (có cấu hình hay chưa) |
| `POST /auth/oauth/:provider/authorize` | không | 20/phút | `{ authorizationUrl, binding }` |
| `POST /auth/oauth/:provider/callback` | không | 20/phút | web: như login (`201`); mobile: `{ kind: 'mobile', returnUrl, handoffCode }` |
| `POST /auth/oauth/mobile/exchange` | không | 10/phút | như login (`201`) |

Mã lỗi (BFF/app ánh xạ sang câu tiếng Việt, PO duyệt): `OAUTH_PROVIDER_DISABLED` (404),
`OAUTH_ACCOUNT_NOT_ALLOWED` (403, tài khoản admin),
`OAUTH_STATE_INVALID` (400: state lạ, hết hạn, đã dùng, binding sai), `OAUTH_CONSENT_REQUIRED` (400:
signup không gửi `acceptedDocuments`), `OAUTH_RETURN_URL_INVALID` (400), `OAUTH_PROVIDER_ERROR` (502),
`OAUTH_PROVIDER_DENIED` (người dùng huỷ ở nhà cung cấp), `OAUTH_ACCOUNT_NOT_FOUND` (404),
`OAUTH_EMAIL_IN_USE` (409), `OAUTH_EMAIL_REQUIRED` (422), `OAUTH_HANDOFF_INVALID` (400),
`ACCOUNT_INACTIVE`/`ACCOUNT_LOCKED` (403), `LEGAL_DOCUMENT_MISMATCH` (400).

Ba route `authorize`, `callback`, `exchange` không cần đăng nhập nên không chạm interceptor consent
(chỉ chạy khi có `request.user`); không thêm `@AllowWithoutConsent`.

## 7. Cấu hình (tên biến; giá trị do PO đặt ở môi trường, không vào repo)

`GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`
(backend; thiếu cặp nào thì nhà cung cấp đó tắt, nút hiện "Tính năng sắp ra mắt."). Mobile không cần
biến mới. `APP_PUBLIC_URL` (đã có) dựng redirect URI. Thử app bằng Expo Go trên máy dev: đặt
`OAUTH_MOBILE_DEV_RETURN_URLS` ở backend bằng đúng URL `Linking.createURL('auth/oauth')` trả ra (ví dụ
`exp://192.168.1.5:8081/--/auth/oauth`, khớp tuyệt đối; Joi cấm biến này ở production).

Mã nguồn: backend `backend/src/modules/auth/oauth/`; web `frontend/src/features/auth/oauth-*.ts`,
`frontend/src/app/api/auth/oauth/[provider]/{start,callback}/route.ts`; mobile
`mobile/src/auth/oauth-start.ts`, `mobile/src/app/auth/oauth.tsx`.

## 8. Việc PO làm ở Google Cloud Console và Meta for Developers

- Google: OAuth client loại *Web application*; Authorized redirect URI chính xác
  `${APP_PUBLIC_URL}/api/auth/oauth/google/callback` (ví dụ bản demo TN.1:
  `https://<tên miền TN.1>/api/auth/oauth/google/callback`); local thử:
  `http://localhost:3200/api/auth/oauth/google/callback`. Màn hình đồng ý: scope `openid`, `email`,
  `profile`.
- Facebook: app loại *Consumer*, sản phẩm Facebook Login; Valid OAuth Redirect URI
  `${APP_PUBLIC_URL}/api/auth/oauth/facebook/callback`; quyền `public_profile`, `email`; bật "Use
  Strict Mode for redirect URIs" và "Enforce HTTPS"; cần URL chính sách bảo mật và xoá dữ liệu
  (M2.1f) trước khi chuyển app sang Live.
- Đặt 4 biến ở §7 vào môi trường backend; không gửi qua chat (Q448).

## 9. Kiểm thử (không gọi Google/Facebook thật)

Nhà cung cấp giả trong e2e (cùng process, HTTP trên `127.0.0.1`, khoá RSA sinh mỗi lần chạy). Phá
thử K ≥ 6, gồm: bỏ kiểm chữ ký, bỏ kiểm `aud`, bỏ kiểm `nonce`, state dùng lại được, binding không
kiểm, mã trao tay dùng lại được, Facebook tự gắn theo email, `returnUrl` không kiểm.

## 10. Kết quả review bảo mật độc lập (Pha 5a, 11/12/2026)

Năm reviewer độc lập chỉ đọc (CSRF/state, replay mã một lần, chiếm tài khoản qua email, lộ token,
open redirect), mỗi phát hiện qua hai người phản biện. 26 phát hiện; dưới đây là các phát hiện cả hai
phản biện xác nhận và cách đã sửa trong thiết kế (và code 5b):

| Phát hiện | Mức | Đã sửa |
| --- | --- | --- |
| `GET /start` để site khác ép đăng ký/đăng nhập, ghi consent người dùng không đưa | cao | Start là `POST` qua kiểm Origin của BFF; trang tự điều hướng (§2.1) |
| Allowlist `exp://` theo tiền tố trao mã cho máy chủ Expo bất kỳ (ngoài production) | cao/vừa | Khớp tuyệt đối `hanlo://auth/oauth` + `OAUTH_MOBILE_DEV_RETURN_URLS` (cấm ở production); `returnUrl` có query/fragment bị từ chối (§2.2) |
| Google tin cậy tự gắn vào tài khoản **chưa xác minh email**: người đặt mật khẩu trước (có thể là kẻ chiếm trước) vẫn vào được | cao | Khi gắn vào tài khoản chưa xác minh: đổi mật khẩu thành giá trị không ai biết, thu hồi mọi phiên, xoá danh tính gắn mà không có email được nhà cung cấp xác minh, AuditLog `auth.unverified_owner_evicted` |
| Facebook/Google chưa xác minh đăng ký trước bằng email nạn nhân; sau khi nạn nhân lấy lại tài khoản bằng "Quên mật khẩu", danh tính của kẻ chiếm vẫn đăng nhập được | cao | `AuthIdentity.providerVerifiedEmail`; đặt lại mật khẩu xoá mọi danh tính có cờ này là `false` |
| App độc trên máy tự mở luồng mobile và nhận deep link `hanlo://` | vừa | Trang xác nhận trước khi về app (thấy email đã che); **rủi ro còn lại được chấp nhận cho bản bảo vệ**. Hướng xử lý triệt để: Android App Links/iOS Universal Links trên `https://<tên miền TN.1>/auth/oauth/return` khi có tên miền và bản build ký (M7.7d) |

Phát hiện một phiếu xác nhận, đã xử lý luôn: state gắn với nhà cung cấp trong câu `UPDATE … WHERE`
(chống nhầm nhà cung cấp); mã trao tay tiêu thụ nguyên tử bằng `UPDATE … RETURNING`; không bao giờ
thay danh tính đã gắn của một nhà cung cấp (unique `(userId, provider)` → `409`); kiểm vai trò,
trạng thái, khoá tạm **trước** mọi ghi; tài khoản admin không đăng nhập bằng social
(`403 OAUTH_ACCOUNT_NOT_ALLOWED`). Phát hiện bị bác (0/2) nhưng sửa vì rẻ: Facebook đổi code bằng
`POST` và gửi access token ở header `Authorization`, không trong URL.
