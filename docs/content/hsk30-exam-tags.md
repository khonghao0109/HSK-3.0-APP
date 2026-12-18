# Bộ tag dạng câu HSK 3.0 (quyết định #15)

Trạng thái: **TL duyệt 15/12/2026 (Q492)** (M4.6). Liên quan: R10 trong
`docs/PLAN.md`, [hsk30-exam-structure.md](./hsk30-exam-structure.md) (cấu trúc đề và điểm),
`docs/process/content-pipeline.md` §10 (nhập đề).

## 1. Quyết định

1. Bộ tag kỹ năng của ngân hàng câu HSK 3.0 là **mã dạng câu của đề mẫu HSK 3.0**: `SC` (chọn một đáp án),
   `PM` (ghép với bộ lựa chọn dùng chung), `TE` (viết đúng một chữ), viết thường trong `Tag`
   (`sc-01`, `pm-03`…). Không đặt bộ mã riêng và không dùng dạng câu HSK 2.0.
2. Mỗi câu có **đúng một** mã dạng câu. Kỹ năng Nghe, Đọc, Viết lấy từ phần của đề, không cần tag riêng.
3. Câu nhập từ đề mẫu giữ mã của nguồn, kèm tag `hsk30`. Câu tự soạn giữ tag blueprint có sẵn
   (`doc-ghep-cau`…, khoá mà bộ sinh đề dùng) và thêm mã theo bảng mục 2.
4. `npm run content:check:exam` báo `form_tag_missing` khi câu tự soạn thiếu mã, `form_unknown` khi một
   dạng của blueprint chưa có mã. Bảng ánh xạ là `HSK30_FORM_TAGS`
   (`backend/src/modules/content-hsk1/exam-bank.ts`).

Lý do: 18 đề mẫu cấp 1–3 đã mang sẵn mã này nên không phải gắn lại; câu tự soạn và câu mẫu lọc chung
được; mã phân biệt được các dạng mà tag blueprint của HSK1 chưa có (cấp 2–3).

## 2. Các mã đang dùng (cấp 1–3)

Số câu đếm từ 18 đề mẫu (6 đề mỗi cấp). "Blueprint" là tag của câu HSK1 tự soạn có cùng dạng.

| Mã | Dạng câu | Phần | Blueprint | HSK1 | HSK2 | HSK3 |
| --- | --- | --- | --- | --- | --- | --- |
| `sc-01` | Nghe, chọn một trong ba tranh | Nghe | `nghe-chon-tranh` | 30 | 30 | – |
| `pm-01` | Nghe hội thoại, ghép với bộ tranh | Nghe | `nghe-hoi-thoai-chon-tranh` | 30 | 60 | 60 |
| `sc-11` | Nghe, chọn câu trả lời | Nghe | `nghe-chon-cau-tra-loi` | 30 | – | – |
| `sc-12` | Nghe hội thoại, trả lời câu hỏi | Nghe | – | – | 60 | 60 |
| `sc-13` | Nghe đoạn ngắn, trả lời câu hỏi | Nghe | `nghe-doan-chon-dap-an` | 30 | – | 48 |
| `sc-14` | Nghe một đoạn, trả lời nhiều câu | Nghe | – | – | – | 12 |
| `pm-02` | Đọc câu, ghép với bộ tranh | Đọc | `doc-chon-tranh` | 30 | 30 | – |
| `pm-03` | Ghép câu với câu | Đọc | `doc-ghep-cau` | 30 | 60 | 60 |
| `pm-04` | Chọn từ trong bộ từ để điền | Đọc | `chon-tu-dien` | 30 | 30 | 60 |
| `sc-07` | Đọc một đoạn, trả lời nhiều câu | Đọc | – | – | – | 24 |
| `sc-08` | Đọc một đoạn, trả lời một câu | Đọc | `doc-hieu-doan` | 30 | 30 | 36 |
| `pm-06` | Chọn bộ thủ để ghép thành chữ | Viết | – | – | 30 | – |
| `te-02` | Viết chữ Hán theo pinyin | Viết | – | – | 30 | 30 |

Tổng câu chấm tự động: HSK1 240, HSK2 360, HSK3 390.

## 3. `fw-04` (viết tự do, HSK3) không nằm trong bộ tag

Đề mẫu HSK3 có 30 câu `free_writing` (FW-04, 5 câu mỗi đề). Bộ chuyển bỏ qua chúng
(`free_writing_not_auto_graded`) vì:

- Không có đáp án cố định: người học viết câu hoặc đoạn, điểm chính thức do giám khảo chấm. So khớp
  chữ sẽ chấm sai câu đúng.
- Điểm thi (`exam-score-v1`) là điểm chấm tự động, mỗi câu như nhau. Đưa câu không chấm được vào đề thì
  hoặc mọi người học mất điểm, hoặc điểm không còn cùng một nghĩa.
- Chấm bằng AI là tính năng khác, cần quyết định của PO về phạm vi, độ tin cậy và tuổi người dùng (Q393).

Hệ quả: mỗi đề HSK3 trong app có 65 câu thay vì 70 và phần Viết chỉ có 5 câu `te-02`. HSK3 vẫn đạt mốc
≥ 300 câu (390). Màn hình không được gọi điểm thi thử là điểm HSK chính thức.

## 4. Ngân hàng tự soạn HSK1

| File | Câu | Dạng | Duyệt |
| --- | --- | --- | --- |
| `bank-reading-01.json` | 45 | `pm-03` 15, `pm-04` 15, `sc-08` 15 | 18/11/2026, Q358 |
| `bank-reading-02.json` | 64 | `pm-03` 20, `pm-04` 20, `sc-08` 24 | 12/12/2026, agent khác duyệt, Q493 |
| `mock-01.json` | 40 | cả 8 dạng HSK1 | PO, 18/11/2026; cần ảnh ngoài repo (`--images-root`); 20 câu Nghe cần audio Kokoro (`--kokoro-root`, Q536), không có thì giữ nháp |

Với 240 câu đề mẫu, HSK1 có 349 câu (không tính `mock-01`).

**DB đã nạp bản cũ.** `bank-reading-01` và `mock-01` được nạp DB demo ngày 18–19/11, trước khi có mã dạng
câu. Nạp lại bằng sổ cũ sẽ dừng ở `question_changed`, vì tag nằm trong nội dung được băm. Nạp vào DB
trống thì không gặp, và đó là cách nên dùng. Gắn tag qua CMS không đủ để nạp lại, vì sổ cũ vẫn giữ hash cũ.
