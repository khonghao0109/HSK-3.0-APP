# Cấu trúc đề và cách tính điểm HSK 3.0 (cấp 1–6, 7–9)

Tài liệu tham chiếu chung cho mọi việc liên quan đến đề thi thử: blueprint (M4.6a), nhập đề
(`content:convert:hsk30-exam`), ngân hàng câu, placement (M2.3), UI thi thử. Đặc tả riêng của đề
demo HSK1 vẫn ở [hsk1-exam-spec.md](./hsk1-exam-spec.md).

Đọc ngày 03/12/2026. Khi nguồn chính thức đổi, sửa file này trước rồi mới sửa blueprint hay code.

## 1. Nguồn và độ tin cậy

| Ký hiệu | Nguồn | Dùng cho |
|---|---|---|
| **[CTI-N]** | Trang chính thức `https://www.chinesetest.cn/HSK/<N>` (N = 1…6, `7-9`) | Số câu, thời gian, thang điểm từng cấp |
| **[MẪU-2]** | 汉考国际, 《新版HSK（1-6级）考试结构与样题示例》, phát hành 12/2025, áp dụng 07/2026 (bản trích cấp 2) | Đối chiếu cấp 2 |
| **[ĐỀ]** | 36 đề mẫu HSK 3.0 trong `seeddata/Dethi/HSK3.0_HSK{1..6}_DeThi/data/De0N.json` (gitignored, 6 đề/cấp) | Số câu theo phần nhỏ, dạng câu |
| **[ĐẠI CƯƠNG]** | 《中文水平考试 HSK 考试大纲》 2025-11 (PDF trên chinesetest.cn) | Nhiệm vụ, chủ đề, từ vựng, ngữ pháp. **Không** có cấu trúc đề |

- Trang [CTI-N] không ghi nhãn "2.0" hay "3.0". Có thể coi là cấu trúc 3.0 vì số câu từng phần khớp
  đúng [ĐỀ], và khác hẳn HSK 2.0: cấp 2 có phần Viết; cấp 5 là 72 câu, không phải 100.
- 6 đề của cùng một cấp trong [ĐỀ] có cấu trúc giống hệt nhau. [ĐỀ] cấp 2 khớp [MẪU-2] đến từng phần nhỏ.
- Test và CI **không** được đọc `seeddata/` (gitignored). Số liệu ở đây chép tay từ dữ liệu đó.

## 2. Cấu trúc đề cấp 1–6

Số câu ghi theo phần nhỏ (第一部分, 第二部分…). Thời gian tính bằng phút, theo [CTI-N]. "Phiếu" là
thời gian chép đáp án phần Nghe sang phiếu trả lời; tổng thời gian chính thức đã tính phần này.

| Cấp | Nghe | Đọc | Viết | Tổng câu | Thời gian | Điểm tối đa / đỗ |
|---|---|---|---|---|---|---|
| 1 | 20 (5+5+5+5), ~12 + phiếu 3 | 20 (5+5+5+5), 20 | — | 40 | 35 | 200 / 120 |
| 2 | 25 (5+10+10), ~17 + phiếu 3 | 25 (5+5+10+5), 25 | 10 (5+5), 10 | 60 | 55 ¹ | 300 / 180 |
| 3 | 30 (10+10+10) | 30 (10+10+10) | 10 (5+5) | 70 | 78 ² | 300 / 180 |
| 4 | 32 (14+18), ~20 + phiếu 5 | 32 (10+15+7), 30 | 6 (5+1), 25 | 70 | 80 | 300 / 180 |
| 5 | 35 (19+16), ~25 + phiếu 5 | 35 (10+10+15), 35 | 2 (1+1), 40 | 72 | 105 | 300 / chưa ghi ³ |
| 6 | 40 (8+20+12), ~30 + phiếu 5 | 40 (10+10+20), 40 | 2 (1+1), 45 | 82 | 120 | 300 / chưa ghi ³ |

¹ [MẪU-2] ghi "约 60" vì tính cả thời gian thí sinh điền thông tin cá nhân.
² Trang cấp 3 chỉ có tổng 70 câu và 78 phút; số câu từng phần lấy từ [ĐỀ]. Chưa có thời gian
  từng phần.
³ Trang cấp 5 và 6 ghi điểm tối đa 300 nhưng không ghi điểm đỗ.

- **Bài thi nói (口语):** không nằm trong bảng của [CTI-N]. Nguồn thứ cấp nói gói mẫu đề có đề nói
  riêng cho cấp 3–6, nhưng chưa xác minh. App chưa có kỹ năng nói trong thi thử.
- **Phiếu điểm:** cấp 1 có 3 điểm (Nghe, Đọc, Tổng); cấp 2–6 có 4 điểm (Nghe, Đọc, Viết, Tổng).
  Kết quả có giá trị 2 năm.

### 2.1 Dạng câu theo phần nhỏ và cách app xử lý

`archetype` là giá trị trong [ĐỀ]. Cột "App" là cách `hsk30-exam.ts` chuyển sang `ExamFile`.

| `archetype` | Nghĩa | Xuất hiện | App |
|---|---|---|---|
| `single_choice` (3 phương án) | Chọn 1 trong 3 (chữ hoặc tranh) | Nghe, Đọc cấp 1–3 | `mcq`; ba tranh của một câu Nghe ghép thành ảnh của câu, lựa chọn là chữ cái |
| `single_choice` (4 phương án) | Chọn 1 trong 4; có thể dùng chung đoạn hội thoại, bài nghe hoặc bài đọc (`dialogue_set`, `audio_set`, `passage_set`) | Cấp 4–6 | `mcq` (Đọc); Nghe chưa nạp (`listening_deferred`) |
| `pool_match` | Ghép với bộ lựa chọn A–F dùng chung: tranh, câu, từ, đoạn văn, thành phần chữ (`pool_kind`) | Cấp 1–5 | `mcq`, lựa chọn là chữ cái (Q370: giữ đúng số phương án của nguồn) |
| `text_exact` | Viết chữ Hán vào （ ）, có pinyin gợi ý | Viết cấp 2–3 | `fill_blank`, một đáp án |
| `cloze` | Điền từ hoặc câu vào đoạn văn | Đọc cấp 4–6 | Chưa hỗ trợ (`unsupported_archetype`) |
| `free_writing` | Viết câu, đoạn, bài; không có đáp án cố định | Viết cấp 3–6 | Chưa hỗ trợ (`free_writing_not_auto_graded`) |

**Nghe cấp 1–3 đã nạp được (Q387, M4.6c):** mỗi đề một mp3 gắn vào section Nghe (`TestSection.audioId`);
đề bài chỉ in số câu và yêu cầu, lời thoại nằm trong lời giải. Dạng Nghe gặp trong [ĐỀ] cấp 1–3: SC-01
(chọn tranh), SC-11…SC-13 (chọn chữ), SC-14 (`dialogue_set`, cấp 3), PM-01 (ghép tranh). Một đề có
dạng Nghe ngoài danh sách này thì converter dừng, không bỏ câu. Nghe cấp 4–6 vẫn bỏ qua
(`listening_deferred`).

## 3. Cấp 7–9 [CTI-7-9]

Một bài thi chung, 91 câu (60 khách quan + 31 chủ quan), khoảng 200 phút, hiện chỉ thi trên máy.
Số liệu từng phần đọc từ bảng trên trang; cộng lại khớp tổng.

| Phần | Phần nhỏ | Câu | Thời gian |
|---|---|---|---|
| Nghe | 3 | 40 (34 khách quan + 6 chủ quan) | ~33 |
| Đọc | 3 | 40 (26 + 14) | 50 |
| Viết | 2 | 2 (mô tả, phân tích biểu đồ; nêu và bảo vệ quan điểm) | 55 |
| Dịch | 2 | 4 (dịch viết và dịch nói, từ ngoại ngữ sang tiếng Trung) | 42 |
| Nói | 3 | 5 | ~20 |

- **Điểm:** 5 điểm kỹ năng, mỗi điểm 0–100, tính theo IRT. Kết quả xếp vào một trong bốn mức: chưa đạt
  cấp 7, cấp 7, cấp 8, cấp 9. Trang không công bố ngưỡng.
- **Nguồn thứ cấp** còn ghi 98 câu / 210 phút. Dùng số của trang chính thức.
- **App chưa hỗ trợ.** Không có đề, không có IRT, không có chấm chủ quan. `Level` `HSK7_9` vẫn là một level
  cho band 7–9 (invariant trong `AGENTS.md`). Nếu làm đề 7–9, cần quyết định PO và ADR riêng.

## 4. Cách tính điểm: chính thức so với app

| | HSK chính thức | App (`exam-score-v1`, Q118) |
|---|---|---|
| Điểm từng phần | Tối đa 100 mỗi phần (cấp 1–6) | 100 mỗi phần; mỗi câu điểm như nhau; `⌊(200·c + n) / (2n)⌋` (làm tròn nửa lên, số nguyên) |
| Tổng, đỗ | Tổng các phần; đỗ khi tổng ≥ 60% (120/200, 180/300); không có điểm sàn từng phần | Tổng các phần; đỗ khi tổng ≥ `passScore` của snapshot đề. `passScore` bắt buộc khi xuất bản, trong `0..100 × số phần` |
| Đề nhập từ [ĐỀ] | — | `passScore = 60 × số phần` (`hsk30-exam.ts`), tức 60% như chính thức |
| Câu bỏ trống | — | Tính sai |
| 7–9 | IRT, xếp mức 7/8/9 | Chưa hỗ trợ |
| Chủ quan (viết tự luận, nói, dịch) | Giám khảo chấm | Chưa chấm |

Hệ quả: đề HSK 3.0 đang có trên demo (18 đề cấp 1–3, chỉ Đọc và Viết `text_exact`) có tổng điểm và
điểm đỗ khác đề thật. Đề nhập lại theo M4.6c (chưa nạp demo) có đủ Nghe; cấp 3 vẫn thiếu câu tự luận.
Thời gian đề nhập tính 1 phút/câu, khác thời gian chính thức ở bảng mục 2. Không được trình bày điểm thi thử như điểm
thi thật.

## 5. Việc còn mở

| Việc | Ở đâu |
|---|---|
| #15 chốt cấu trúc chính thức: bảng mục 2 là đề xuất. PO chốt thì đổi blueprint `hsk1-standard` và bỏ nhãn "tạm" ở `hsk1-exam-spec.md` | PLAN M4.6 |
| Phần Nghe cấp 1–3: player mobile, nghe ở màn xem lại, nạp demo (player web: M4.6c Pha B) | Q387, PLAN M4.6c |
| Phần Nghe cấp 4–6 (chờ `cloze`) | Chưa có task |
| `cloze` và `free_writing` | Chưa có task |
| Thời gian từng phần cấp 3; điểm đỗ cấp 5–6 | Đọc lại [CTI-3], [CTI-5], [CTI-6] (trang hay lỗi tải) hoặc gói mẫu `HSK3.0.zip` |
| Bài thi nói cấp 3–6 | Chưa xác minh, chưa có task |
