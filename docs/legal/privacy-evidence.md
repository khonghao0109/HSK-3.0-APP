# Bằng chứng xuất và xoá dữ liệu cá nhân (M1.E, 12/12/2026)

Mỗi dòng của [data-inventory](data-inventory.md) là dữ liệu của **người học** và có bảng riêng trong PostgreSQL được chứng minh bằng một
test chạy trên DB disposable. Bảng của admin và hệ thống (`Media`, `ImportJob`, `ScheduledPublish`, `AiRuntimeState`,
`LegalDocumentVersion`, …) nằm ngoài bảng dưới; bảng nào trỏ tới `User` thì có lý do ở `EXPORT_COVERAGE.excluded`.
Test chính là `backend/test/privacy-evidence.e2e-spec.ts` (gọi tắt **E**): một tài khoản có dữ liệu trong mọi bảng, tải bản xuất qua
API thật, rồi chạy worker ẩn danh. Cột "Sau khi xoá" theo ADR-001: "xoá" là bảng không còn dòng nào của người học, "giữ" là mọi dòng
còn nguyên từng byte dưới `User.id` giả danh.

Bảng mới của người dùng: chưa phân loại thì `data-export.job.spec.ts` đỏ; phân loại "có trong bản xuất" mà thiếu dữ liệu mẫu, thiếu
khoá hay quên câu `SELECT` thì E đỏ. Phân loại "không xuất" thì không test nào bắt: người viết phải tự thêm bảng vào E và vào đây.

| Dòng trong data-inventory | Bảng | Khoá trong bản xuất | Sau khi xoá | Test |
| --- | --- | --- | --- | --- |
| Email, tên, trạng thái tài khoản | `User` | `user` | email, tên, mật khẩu bị thay; trạng thái `anonymized`; giữ mốc thời gian và số lần đăng nhập sai | E; `account-deletion.e2e-spec.ts` |
| Mật khẩu | `User.password` | không xuất (bí mật) | thay bằng hash ngẫu nhiên | E (hash trước và sau khác nhau) |
| Phiên đăng nhập | `UserSession` | `sessions`, không có `tokenHash` | xoá | E |
| Token đặt lại mật khẩu, xác thực email | `PasswordResetToken`, `EmailVerificationToken` | không xuất (bí mật) | xoá | E |
| Đăng nhập Google/Facebook | `AuthIdentity` | `authIdentities`, không có mã tài khoản ở nhà cung cấp | xoá | E; `oauth-sign-in.e2e-spec.ts` |
| Lượt đăng nhập đang dở | `OAuthLoginState` | không xuất (tạm, có bí mật) | xoá | E |
| Hồ sơ | `UserProfile` | `profile` | xoá tên hiển thị và ảnh; giữ ngôn ngữ, múi giờ | E; `account-deletion.e2e-spec.ts` |
| Mục tiêu học | `UserGoal` | `goals` | giữ | E |
| Lần nhắc học đã gửi | `StudyReminderDispatch` | `studyReminders`, không có mã băm của link tắt | giữ, job xoá sau 35 ngày | E; `study-reminders.e2e-spec.ts` |
| Bài kiểm tra đầu vào | `PlacementAttempt` | `placementAttempts`; chỉ lượt `completed` kèm `detailSnapshot`, vì trường này có đáp án (Q378) | giữ | E |
| Kế hoạch học | `LearningPlan`, `LearningPlanItem` | `learningPlans` (`items`) | giữ | E |
| Khoá học đã ghi danh | `CourseEnrollment` | `courseEnrollments` | giữ | E |
| Tiến độ bài, chủ đề | `Progress`, `UserTopicProgress` | `progresses`, `topicProgresses` | giữ | E |
| Bài tập đã làm, Sổ lỗi | `LessonExerciseAttempt` | `lessonExerciseAttempts` | giữ | E |
| Sự kiện học | `LearningEvent` | `learningEvents` | giữ | E |
| Từ đã lưu (Sổ từ) | `UserWord`, `UserWordProgress` | `userWords`, `wordProgresses` | giữ | E |
| Ôn tập ngắt quãng | `ReviewCard`, `ReviewEvent`, `ReviewSession`, `ReviewPreference` | `reviewCards` (`events`), `reviewSessions`, `reviewPreference` | giữ | E |
| Kết quả luyện phát âm | `PronunciationAttempt` | `pronunciationAttempts` | giữ | E |
| File ghi âm phát âm | không có bảng, không có file (Q500) | — | — | `backend/test/pronunciation.e2e-spec.ts`: chấm xong không có dòng `PronunciationAttempt`, chưa đồng ý hoặc đã rút thì `403` |
| Chat AI | `AiChatAccess`, `AiConversation`, `AiMessage`, `AiFeedback`, `AiTurn`, `AiUsageDay` | `aiChat` | xoá | E; `ai-chat-data.e2e-spec.ts` |
| Báo lỗi nội dung, khiếu nại | `ContentReport`, `ContentReportAppeal` | `contentReports` (`appeal`), không có admin đã xử lý | giữ dòng, xoá mô tả và lý do khiếu nại; job xoá dòng sau 24 tháng kể từ lúc đóng | E; `content-report.e2e-spec.ts` |
| Lượt thi, câu trả lời, nhật ký thi, Sổ lỗi | `ExamAttempt`, `ExamAnswer`, `ExamAttemptEvent` | `examAttempts` (`answers`, `events`) | giữ | E |
| Đề đã chốt lúc thi | `ExamAttemptSnapshot` | không xuất (nội dung đề, không phải dữ liệu người học) | giữ | E |
| Kết quả thi | `Result`, `ResultSkillScore` | `results` (`skillScores`) | giữ | E |
| Bản ghi đồng ý | `Consent` | `consents` | giữ | E; `consent.e2e-spec.ts` |
| Yêu cầu xuất dữ liệu | `DataExportJob` | `dataExportJobs`, không có khoá lưu trữ | giữ dòng; file hết hạn sau 7 ngày | E; `data-export.e2e-spec.ts` |
| Yêu cầu xoá tài khoản | `AccountDeletionRequest` | `accountDeletionRequests`, có lý do | giữ dòng, xoá lý do | E; `account-deletion.e2e-spec.ts` |
| Nhật ký kiểm toán | `AuditLog` | `auditLogs` | giữ, thêm dòng ẩn danh | E |
| Bộ đếm giới hạn tần suất, log máy chủ, hàng đợi job | `RateLimitCounter`, log, pg-boss | không xuất: khoá băm hoặc dữ liệu vận hành ngắn hạn | tự hết hạn | `rate-limit-storage.e2e-spec.ts`; log: TN.1 cấu hình |
| Nhắc trên app, ảnh camera, bản ghi tự nghe | chỉ ở trên máy người học | — | gỡ app | test mobile `ocr-model.test.ts`, `recordings.test.tsx` |
| Nét viết tay (tab Viết tay, Q564) | gửi toạ độ nét tới Google (inputtools.google.com) để nhận chữ, không kèm định danh; không lưu ở hệ thống Hán Lộ; mất mạng thì chỉ trên máy | — | không lưu | test mobile `google-recognize.test.ts`, `ocr-handwriting.test.tsx` |
| Câu tra không có mục từ (bản dịch máy, Q569) | gửi câu tra từ backend tới Google Dịch (translate.googleapis.com, endpoint không chính thức), không kèm định danh; bản dịch giữ trong bộ nhớ tiến trình tối đa 24 giờ, không gắn người học, không ghi DB | — | không lưu | `dictionary-translate.service.spec.ts`, `backend/test/dictionary-translate.e2e-spec.ts` |

## Lỗi E tìm ra ở đợt này

1. **Bản xuất lỗi hẳn với người đã học.** `LearningEvent.id` là `BigInt`, job gọi `JSON.stringify` trực tiếp nên ném lỗi: ai có ít
   nhất một sự kiện học thì không bao giờ nhận được tệp. Test cũ dùng tài khoản trống nên không thấy. Nay `id` được đổi sang chuỗi như
   `ReviewEvent` và `ExamAttemptEvent`.
2. **Lý do của yêu cầu xoá đã huỷ còn lại sau khi ẩn danh.** Worker chỉ xoá `reason` của yêu cầu đang chạy. Nay xoá ở mọi yêu cầu của
   tài khoản.
3. **Thiếu cột** là dữ liệu của chính người học, đã thêm vào bản xuất: `user.status`, `user.lastLoginAt`, `placementAttempts.status`, `learningPlans.status`,
   `accountDeletionRequests.reason`, `.verifiedAt`, `.initiatedBy`, `examAttempts.invalidatedReason`, `results.maxScore`,
   `results.passed`.
4. **Bản xuất lộ đáp án bài kiểm tra đầu vào chưa xong** (Q378): `detailSnapshot` chứa đáp án của mọi câu đã ra. Nay chỉ lượt
   `completed` kèm trường này; lượt `in_progress` và `abandoned` thì không.

Còn lại, có từ trước và chưa sửa: nếu worker chết đúng giữa lúc tải tệp lên kho và lúc ghi khoá vào `DataExportJob`, tệp đó không có
trong bảng nên job dọn 7 ngày không thấy nó.
