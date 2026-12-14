# M4.4 — Phiếu ký phạm vi P19 (năng lực thi thử)

Phiếu này để PO quyết phạm vi P19 (Q236). Cách đo, tham số lệnh và ngưỡng gốc nằm ở
[EXAM_CAPACITY_RUNBOOK.md](./EXAM_CAPACITY_RUNBOOK.md); phiếu chỉ tóm tắt. **M4.4 chưa ✅ khi ô ký ở
mục 6 còn trống.**

**Đo lại sau TN.1** (Q506, PO 14/12/2026): phiếu giữ nguyên, M4.4 đo lại trên máy demo Oracle rồi PO mới ký;
M4.4 giữ 🟡 tới khi đó.

## 1. P19 là gì

P19 = mỗi kịch bản trong ma trận có 3/3 lượt hợp lệ. Mã này không có trong code, được tính tay theo
runbook mục 7: exit 0, không có 5xx, mọi invariant đúng, mọi ngưỡng bắt buộc PASS, load1 cuối lượt ≤ 8,
máy không ngủ giữa lượt.

## 2. Kết quả đang có: `b04316c`, 06/11 và 09/11/2026

Số trong bảng là giá trị **xấu nhất** của các lượt hợp lệ (đơn vị ms, trừ cột cuối).

| Kịch bản | Nội dung | Học viên ảo | Lượt hợp lệ | Đọc p95 / p99 | Lưu câu p95 / p99 | Bắt đầu p95 | Nộp bài p95 | Kết quả p95 | Kết nối DB | RSS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `w3` | 20% kết nối lại giữa bài | 300 | 3/3 | 34.6 / 55.2 | 31.8 / 83.4 | 36.8 | 31.7 | 17.9 | 9 | 329.7 MiB |
| `w4` | Nộp bài dồn trong 300 giây | 300 | 3/3 | 31.7 / 57.9 | 26.4 / 60.0 | 35.1 | 51.1 | 22.4 | 9 | 312.6 MiB |
| `w5` | 30% hết giờ, không nộp | 300 | 3/3 | 39.3 / 93.0 | 25.8 / 70.3 | 31.3 | 32.9 | 39.3 | 11 | 357.5 MiB |
| `w45` | Kết hợp `w4` và `w5` | 300 | 3/3 | 42.0 / 69.7 | 32.9 / 76.4 | 34.5 | 64.9 | 42.0 | 9 | 317.2 MiB |
| `w6` | Có audio và ảnh (4 ảnh) | 40 | 3/3 | 37.9 / 74.0 | 51.8 / 73.6 | 61.5 | 50.0 | 19.3 | 11 | 255.4 MiB |
| `w7` | Chỉ xem danh sách và giới thiệu đề | 300 | 3/3 | 25.0 / 85.7 | — | — | — | — | 2 | 265.0 MiB |
| `probe429` | Biên giới hạn 240 lưu/phút/người và 600 media/phút/IP | 2 | 3/3 | 16.7 / 16.7 | 22.5 / 47.9 | 99.9 | — | — | 2 | 368.4 MiB |
| **Ngưỡng** | | | 3/3 | 300 / 800 | 400 / 1000 | 1500 | 1500 | 2000 | 22 | 512 MiB |

Mọi lượt hợp lệ: 0 câu trả lời bị mất (P13), 0 bài nộp hoặc kết quả trùng (P14).

`w8` (chạy dài 86 phút, 300 học viên): **0 lượt hợp lệ** vì load1 cuối lượt 10.63. TL đã nhận riêng lượt
09/11 cho P18 (RSS −5,2% trong 71,1 phút, ngưỡng tăng ≤ 10%); độ trễ của lượt này không dùng làm số năng
lực (runbook mục 9).

## 3. Đo lại ngày 12/12/2026: chưa có số

Cần đo lại vì module thi đã đổi từ `b04316c` (lịch sử thi, ảnh chụp đề có mô tả ảnh). Nhánh đo:
`feat/gd78-close`.

| Lượt | Kết quả | Lý do |
| --- | --- | --- |
| `m44b-r1-w7`, `m44b-r1-w3`, `m44b-r1-w45`, `m44b-r1-probe429`, `m44b-r2-w7`, `m44b-r2-w5` | Không chạy | Cổng load (load1 ≤ 5) không đạt trong thời hạn: máy chạy song song nhiều session, emulator và simulator |
| `m44b-r1-w5`, `m44b-r1-w4`, `m44b-r1-w6i4` | Hỏng sau 4 giây, exit 1 | Script tạm đặt tên DB thiếu hậu tố `_test`, guard DB từ chối; chưa có request nào. Đã sửa script |
| `w8` | Hoãn | Chạy sau ma trận |

Không có lượt nào của ngày 12/12 được tính vào P19. Để có số mới cần khoảng 3–4 giờ máy rảnh cho 3 vòng ma
trận, thêm 86 phút cho `w8`.

## 4. Giới hạn PO cần biết trước khi ký

- Server, PostgreSQL và client tải chạy chung **một máy Mac**. Số đo dùng để bắt lỗi tranh chấp và hồi quy,
  **không phải năng lực production** và không suy ra được sức chịu tải của máy chủ demo Oracle.
- `w1` (vòng đời mặc định, 40 học viên) chưa đo trên `b04316c` và không thuộc ma trận.
- Kết nối DB từng chạm đúng trần 22 trong pha nộp bài ở một lượt thăm dò trước ma trận (dữ liệu cho Q234,
  `connection_limit`).
- Nguyên văn Q227–Q236 không có trong repo; phiếu dựa vào runbook và PLAN M4.4. TL bổ sung nếu nguyên văn
  khác cách hiểu ở mục 1.

## 5. Lựa chọn

| Lựa chọn | Nghĩa là | Còn phải làm |
| --- | --- | --- |
| A | Nhận P19 với số của `b04316c`, `w8` chỉ tính P18 | Không; ghi rõ chưa đo lại trên bản hiện tại |
| B (đề xuất) | Nhận phạm vi 7 kịch bản và ngoại lệ `w8` như mục 2, nhưng chỉ ✅ sau khi đo lại một ma trận 3 vòng trên bản bảo vệ | Một đêm máy rảnh |
| C | Như B và bắt buộc `w8` có lượt hợp lệ | Thêm ít nhất 86 phút máy rảnh |

## 6. PO ký

| Mục | Điền |
| --- | --- |
| Lựa chọn (A / B / C) | |
| Ngoại lệ `w8` cho P18 (nhận / không nhận) | |
| Người ký, ngày | |
