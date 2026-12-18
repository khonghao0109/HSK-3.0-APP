# Checklist smoke app trên bản demo (TN.4)

Kiểm tay app mobile trỏ vào bản deploy demo, sau mỗi lần deploy hoặc build APK mới. Không tự động hoá (không Detox, không Maestro).
Bộ Playwright trên web là `frontend/e2e-demo/` (runbook [DEMO_DEPLOY_RUNBOOK.md](./DEMO_DEPLOY_RUNBOOK.md) mục 4); checklist này phủ phần chỉ có trên app.

- **Thiết bị:** Android dùng APK bản demo trên máy thật của PO; iOS dùng Simulator (không có máy thật).
- **Tài khoản:** `learner1@hanlo.demo` hoặc một học viên mới đăng ký ngay trong app. Mật khẩu lấy từ file biến, không ghi vào đây.
- **Âm thanh:** trên Simulator hạ âm lượng Mac về 0 trước khi kiểm ghi âm để micro không thu lại tiếng loa.
- **Ghi kết quả:** điền `Đạt` / `Hỏng: <mô tả>` / `Bỏ qua: <lý do>` vào hai cột cuối; mục hỏng kèm ảnh chụp.

Lượt kiểm: ngày ……… · bản deploy ……… · APK/commit ……… · người kiểm ………

## 1. Đăng nhập

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 1.1 | Mở app lần đầu | Màn chào, có nút đăng nhập và đăng ký | | |
| 1.2 | Đăng nhập bằng email và mật khẩu đúng | Vào màn Học hoặc onboarding nếu chưa chọn khoá | | |
| 1.3 | Đăng nhập sai mật khẩu | Báo lỗi bằng tiếng Việt, không thoát app | | |
| 1.4 | Thoát app rồi mở lại | Vẫn đăng nhập, không phải nhập lại | | |
| 1.5 | Cuối lượt: Hồ sơ → Đăng xuất | Về màn chào; mở lại app phải đăng nhập lại | | |

## 2. Học bài

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 2.1 | Ở lộ trình, mở Bài 1 khoá chủ đề HSK1 | Danh sách đơn vị Từ vựng, Ngữ pháp, Bài khoá, Kiểm tra | | |
| 2.2 | Học một đơn vị Từ vựng tới hết | Màn kết quả đơn vị, nút về bài | | |
| 2.3 | Bấm nghe một từ có audio | Nghe được tiếng, không lỗi tải | | |
| 2.4 | Làm phần Kiểm tra tới hết | Màn hoàn thành bài | | |

## 3. Ôn tập

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 3.1 | Mở tab Ôn tập sau khi lưu từ để ôn | Số thẻ đến hạn hôm nay lớn hơn 0 | | |
| 3.2 | Bắt đầu, lật thẻ, chấm một mức nhớ | Thẻ kế tiếp hiện ra, không lỗi | | |
| 3.3 | Kết thúc phiên | Màn tổng kết, số thẻ đến hạn giảm | | |

## 4. Thi thử phần Nghe

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 4.1 | Mở "Đề thi thử HSK1 – số 1" (40 câu), bắt đầu thi | Đồng hồ đếm ngược chạy | | |
| 4.2 | Ở câu Nghe đầu tiên, phát audio | Nghe được câu, nút đổi trạng thái đã nghe | | |
| 4.3 | Mở một đề mẫu HSK 3.0 cấp 1 | Thanh Nghe của cả phần phát mp3, còn lại thời gian đếm lùi | | |
| 4.4 | Trả lời vài câu rồi nộp | Màn kết quả có điểm theo kỹ năng | | |

## 5. Bài nói

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 5.1 | Mở bài tập Luyện nói (`speaking_repeat`), nghe câu mẫu | Phát được câu mẫu | | |
| 5.2 | Bấm "Ghi âm", cho phép micro, đọc rồi dừng | Nghe lại được bản ghi, đi tiếp được | | |
| 5.3 | Ở một bài nói khác, bấm "Không nói được lúc này" | Bài được tính xong, không chấm điểm, sang câu tiếp | | |
| 5.4 | Từ chối quyền micro rồi mở bài nói | Chỉ còn nút bỏ qua, không treo | | |

## 6. Chấm phát âm (thử nghiệm)

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 6.1 | Ở thẻ từ hoặc chi tiết từ 1–2 âm tiết, bấm "Chấm thanh điệu" lần đầu | Hiện hộp đồng ý trước khi ghi | | |
| 6.2 | Đồng ý, đọc từ | Kết quả theo từng âm tiết, có nhãn "Thử nghiệm" | | |
| 6.3 | Rút đồng ý ở Hồ sơ, bấm lại "Chấm thanh điệu" | Hỏi đồng ý lại, không gửi audio khi chưa đồng ý | | |

## 7. OCR (nhận diện chữ qua ảnh)

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 7.1 | Mở Từ điển, chọn nhận diện chữ, "Chụp ảnh" một dòng chữ Hán in | Hiện chữ nhận được, chọn được để tra | | |
| 7.2 | Chọn ảnh có sẵn trong thư viện (Simulator: kéo ảnh vào) | Như trên | | |
| 7.3 | Ảnh không có chữ Hán | Báo không nhận được chữ, không lỗi app | | |

## 8. Viết tay

| # | Bước | Kết quả mong đợi | Android | iOS Sim |
| --- | --- | --- | --- | --- |
| 8.1 | Ở Từ điển, chọn "Viết tay", viết 你 | Gợi ý có 你, chọn được để tra | | |
| 8.2 | Bấm "Xóa nét đã viết" | Ô viết trống | | |
| 8.3 | Mở luyện viết một chữ trong bài | Kiểm thứ tự nét, báo nét sai | | |
