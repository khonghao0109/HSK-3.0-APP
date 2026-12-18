# Nhà cung cấp TTS cho audio HSK (Pha 5b, Q184)

**Kết luận hiện hành: Kokoro v1.1-zh, chạy offline (Q508, PO 14/12/2026).** Thay Azure AI Speech (Q348), chưa từng có
key và chưa từng sinh file nào. Mục 1–2 giữ lại làm hồ sơ của quyết định cũ.

## Kokoro (Q508)

### Model và giấy phép

Gói `kokoro-multi-lang-v1_1.tar.bz2` (364.855.331 byte, sha256
`b78e1ac42b852e839cceaafbe88f66806bf5860992d1d7b9a3f2ad1198427aed`) từ release chính thức
<https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_1.tar.bz2>, tải 15/12/2026,
giải nén vào `~/hsk-models/kokoro-multi-lang-v1_1` (ngoài repo, không commit). Chạy bằng `sherpa-onnx-node` 2.0.4
(Apache-2.0, `devDependencies`: chỉ script trên máy dev dùng, image production không có).

Ba file được dùng; script từ chối chạy nếu sha256 khác:

| File | sha256 | Giấy phép |
|---|---|---|
| `model.onnx` | `99db0bc8fd0c5033d249fe922db16768b71b4a6b26cfd93d206fbf66c76efb5f` | Apache-2.0: [Kokoro-82M-v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) và `LICENSE` trong gói |
| `voices.bin` | `e64a5a581d8c2a350d848f51c3121657cd83aa07ed6109172177345874a7244c` | như trên |
| `tokens.txt` | `931ab2df2400cd65d580a22402024c2347ced8ae9ea300e545144b1aacc48e14` | như trên |

Các file còn lại có trong gói nhưng **không được đọc**, vì cách đọc lấy từ manifest:

| File | sha256 | Giấy phép |
|---|---|---|
| `lexicon-zh.txt` | `fea060803db3e59193987f1a3436f56917bda09f3b3595b6588e46ae60cebf93` | Không ghi riêng; k2-fsa sinh bằng [generate_lexicon_zh.py](https://github.com/k2-fsa/sherpa-onnx/blob/v2.0.4/scripts/kokoro/v1.1-zh/generate_lexicon_zh.py) từ `misaki` (Apache-2.0) và `pypinyin` (MIT) |
| `lexicon-us-en.txt` | `7daaab53a181be9885b853a8582bf1838186317e5dadacbcef9c426d6fa0da14` | Không ghi riêng; chưa kiểm nguồn |
| `lexicon-gb-en.txt` | `c4cbb37316f62210dff52718a7afcaae24f50c032cc75ab47ae67b831d1049e7` | Không ghi riêng; chưa kiểm nguồn |
| `date-zh.fst` | `eb8aa079ae3cb81d8f4404992f39d61a0cb990947512b5b8d1e54d1f6980e718` | Không ghi riêng (k2-fsa) |
| `number-zh.fst` | `743f402181fcfebf76cc2f0546b71fa26476e626fbe4e460fb7b4c3a7a8bd5bd` | Không ghi riêng (k2-fsa) |
| `phone-zh.fst` | `1ac2b6fa56b1442320c4de7db08353bab8963a2b57f365eebcdd3a2d3562f8d7` | Không ghi riêng (k2-fsa) |
| `dict/` (cppjieba) | xem `SHA256SUMS` | MIT ([cppjieba](https://github.com/yanyiwu/cppjieba)) |
| `espeak-ng-data/` | xem `SHA256SUMS` | **GPL-3.0** ([espeak-ng](https://github.com/espeak-ng/espeak-ng)); `sherpa-onnx` ≥ 2.0.0 bỏ qua thư mục này |

sha256 của từng file trong gói (kể cả `espeak-ng-data/`): `~/hsk-evidence/kokoro/SHA256SUMS`, ngoài repo.
Bảng phone trong `kokoro-phones.ts` theo `ZH_MAP` của [misaki](https://github.com/hexgrad/misaki/blob/main/misaki/zh_frontend.py)
(Apache-2.0).

### Cách đọc và giọng

- Mọi chữ có cách đọc ép (`pinyinTone`), nên chữ đa âm không bao giờ đọc theo mặc định. Mặc định của gói đọc 地 là `de5`,
  还 là `hai2`, 长 là `zhang3` ở mọi chỗ không khớp từ trong lexicon.
- Giọng: nữ `zf_093` (id 55), nam `zm_089` (id 96). Chọn bằng bộ chấm thanh điệu M7.2 Pha 0: sàng 100 giọng trên 12 từ
  HSK1, rồi kiểm lại 8 giọng trên 40 từ khác (giọng 55: 57 đúng, 3 sai, 6 chưa chắc, từ 元 không cắt được; giọng 96: 48, 0, 19);
  cả hai tập không có từ nào của Bài 1.
- **Văn bản 1–3 âm tiết được đọc giữa hai câu dẫn rồi cắt ra ở quãng nghỉ**, tốc độ 0,8. Đọc lẻ thì Kokoro làm bẹt thanh
  điệu. Văn bản dài hơn, hoặc có dấu câu ở giữa (好，再见！), đọc nguyên ở tốc độ 1.
- Không tất định: model có nút sinh nhiễu, `onnxruntime` gieo seed theo tiến trình và API không cho đặt. Hai lượt cùng đầu vào
  cho cùng độ dài nhưng khác byte. `checksums.json` vì vậy ghi cả `inputSha256` (định danh) và sha256 của file (phát hiện sửa).

### Số đo (15/12/2026, bộ chấm M7.2 Pha 0 đóng băng)

Mỗi ô: âm tiết đúng / sai / chưa chắc.

| Tập | Đọc lẻ | Cách hiện dùng |
|---|---|---|
| 20 từ Bài 1 (32 âm tiết), giọng 55 | 19 / 5 / 8 | **25 / 2 / 5** (hai lượt sinh trước: 25 / 1 / 6 và 23 / 2 / 7) |
| 21 từ ba âm tiết, giọng 55 | 47 / 13 / 3 | 51 / 7 / 5 |
| 21 từ ba âm tiết, giọng 96 | 37 / 13 / 13 | 41 / 5 / 17 |
| 30 câu một lượt (159 âm tiết) | 89 / 30 / 40 | 91 / 29 / 39 (hai lượt trước: 94 / 28 / 37 và 89 / 31 / 39): không đổi đáng kể, vì 27 câu đọc theo cùng một cách |

Từ ba âm tiết đo với ba câu dẫn và luật cắt cũ, trước vòng review. Âm tiết còn sai ở từ: 我 trong 我们 (thanh 3 nghe như
thanh 4; hai lượt trước là "chưa chắc" hoặc không sai) và 什 trong 什么 (thanh 2 nghe như thanh 3, cả ba lượt); thử 6 giọng nữ thì 5 giọng sai, 1 giọng "chưa chắc". Số của câu chỉ để tham
khảo: bộ chấm Pha 0 chỉ tin cậy với từ 1–2 âm tiết (Q505). PO duyệt giọng ngày 17/12/2026 (Q536).

### 173 từ HSK1 không có bản thu (17/12/2026, Q536)

Đếm bằng DB đã nạp đủ giáo trình: 498 từ của 25 bài khoá chủ đề, 325 từ được audio giáo trình HSK 2.0 gắn vào, còn lại 173. Chấm từng file
bằng bộ chấm M7.2 trong repo (`scoreTones`); "gần đúng" là lẫn thanh 2 và thanh 3.

| Tập | Đúng | Chưa chắc | Gần đúng | Sai | Không cắt được |
|---|---|---|---|---|---|
| Lượt 1: 173 từ, giọng 55 | 122 | 33 | 4 | 13 | 1 |
| Lượt 2: 18 từ chưa đạt ở lượt 1, giọng nữ 51 | 1 | 5 | 0 | 9 | 3 |
| Lượt 3 (18/12/2026): 12 từ còn lại, 8 giọng (nữ 4, 40, 51, 55; nam 68, 79, 92, 96), lấy bản tốt nhất mỗi từ | 4 | 4 | 2 | 2 | 0 |
| Lượt 3b (18/12/2026): 4 từ còn lại, thêm 33 giọng (id 0–102 bước 3), lấy bản tốt nhất mỗi từ | 1 | 2 | 0 | 1 | 0 |
| Lượt 3c (18/12/2026): 中, 60 giọng còn lại | 0 | 4 | 0 | 9 | 47 |
| **Nạp: 173 từ** (161 từ lượt 1–2, 8 từ giọng nam và 4 từ giọng nữ lượt 3) | 128 | 45 | 0 | 0 | 0 |
| Đối chứng: 680 từ 1–2 chữ do người đọc, giáo trình cấp 1–3 | 508 | 108 | 18 | 45 | 1 không chấm được |

- **12 từ (6,9%) chưa đạt ở cả hai lượt đầu.** Lượt 3 (18/12/2026) sinh lại bằng 8 giọng, chấm cùng bộ chấm, cùng chuẩn (không có thanh "sai" hay "gần đúng"):
  8 từ qua, chỉ ở giọng nam: 午饭, 晚饭, 还有, 干什么 (96), 有些, 天, 有用 (79), 有的 (68). PO đồng ý dùng giọng nam cho 8 từ này (Q538);
  danh sách trong code: `THIRD_VOICE`. Lượt 3b thêm 33 giọng cho 4 từ còn lại: 没什么, 是不是 (giọng nữ 33, "chưa chắc"), 学院 (giọng nữ 57, đúng) qua và được nạp (Q541).
  中: lượt 3c thử cả 101 giọng, 16 giọng cắt được; 4 giọng "chưa chắc" (nghe ra thanh 2), còn lại bị nghe thành thanh 4. PO nghe và chọn giọng nữ 46 (Q542).
  Không còn từ nào trong `REJECTED`. Bản nháp lượt 3 ở
  `~/hsk-evidence/demo-listening/kokoro/luot3/` trên máy dev.
- **Bộ chấm cũng báo sai 6,6% bản thu của người**, nên "sai" là dấu hiệu cần nghe lại, không phải kết luận.
- **什么:** Kokoro và cả bản thu giáo trình đều có 什 bị nghe như thanh 3, bản của người còn bị báo sai ở 么. Bộ chấm không phân xử được từ này.
- **我们:** bản thu giáo trình có 我 đúng; Kokoro có 我 bị nghe như thanh 4 ("sai" hoặc "chưa chắc" tuỳ lượt, ở cả hai giọng). Đây có thể là điểm yếu thật của Kokoro.
- Cả hai từ đều có bản thu giáo trình nên **không** dùng audio Kokoro. Chúng chỉ xuất hiện trong câu Nghe của `mock-01`, là loại bộ chấm không phân xử được.

### Ghi công

`DataSource`: license "Apache-2.0 (Kokoro v1.1-zh)", attribution "Âm thanh được tạo bằng giọng đọc tổng hợp (Kokoro)."
Cách chạy: [content-pipeline.md](../process/content-pipeline.md) mục 13.

---

# Hồ sơ cũ: Azure AI Speech (Q348, đã thay bằng Q508)

PO chọn 17/11/2026 và chấp nhận điều khoản ngày 18/11/2026. Ngày đọc mọi trang dưới đây: **18/11/2026**.

## 1. Điều khoản Azure đã trích

| # | Nội dung (trích nguyên văn) | Trang, mục |
|---|---|---|
| 1 | "Microsoft doesn't store audio or video content generated with the real-time synthesis API." | [Data, privacy, and security for text to speech](https://learn.microsoft.com/en-us/legal/cognitive-services/speech-service/text-to-speech/data-privacy-security), mục "Data storage and retention" › "Prebuilt voice / avatar" |
| 2 | "Neither input text nor output audio content is stored in Microsoft logs." | Cùng trang, mục "How do text to speech services process data?" › "Prebuilt neural voice" |
| 3 | "You're also responsible for obtaining any licenses, permissions, or other rights necessary for the content you input to the text to speech service to generate audio, image, and/or video output." | Cùng trang, phần mở đầu |
| 4 | "Output Content is Customer Data. Microsoft does not own Customer's Output Content." | [Universal License Terms for Online Services](https://www.microsoft.com/licensing/terms/product/ForOnlineServices/all), mục "Microsoft Generative AI Services" › "Output Content" |
| 5 | "Customer must use Microsoft AI Services in accordance with the Acceptable Use Policy and the Microsoft Enterprise AI Services Code of Conduct" | Cùng trang, mục "Responsible Use of Microsoft AI Services" |
| 6 | "Prebuilt neural voice may also be used for the custom neural voice use cases above, as well as additional use cases selected by customers and consistent with the Azure Acceptable Use Policy" và "No registration or pre-approval is required for additional use cases for prebuilt neural voice that meet all applicable terms and conditions." | [Transparency note: text to speech](https://learn.microsoft.com/en-us/legal/cognitive-services/speech-service/text-to-speech/transparency-note), mục "Use cases" |
| 7 | "Disclosure: Disclose the synthetic nature of voices, images, and/or videos to users such that users are not likely to be deceived or duped" | Cùng trang, mục "Considerations when choosing use cases" |

Đánh giá:

- **Lưu file và phát lại trong ứng dụng:** không trang nào đã đọc cấm. Audio thuộc dữ liệu của khách hàng (4) và
  Microsoft không giữ bản sao (1, 2). Câu (4) nằm ở mục "Generative AI Services"; trang không nói rõ dịch vụ Speech
  có thuộc nhóm này không.
- **Ghi công:** không thấy yêu cầu ghi công Microsoft hay tên giọng.
- **Công bố giọng tổng hợp:** có yêu cầu (7). Dự kiến khi đó: ứng dụng hiện dòng "Âm thanh được tạo bằng giọng đọc tổng hợp
  (Azure AI Speech)." ở trình phát audio (Q349).
- **Chưa đọc được:** [Microsoft Product Terms — Azure](https://www.microsoft.com/licensing/terms/productoffering/MicrosoftAzure/MCA)
  (trang quá lớn với công cụ của agent). PO chấp nhận rủi ro này (18/11/2026).
- Nội dung đầu vào (từ, câu ví dụ, hội thoại, câu hỏi) do dự án tự soạn, nên dự án có quyền với văn bản đầu vào (3).

## 2. So sánh

| Tiêu chí | Azure AI Speech | Google Cloud TTS | Amazon Polly |
|---|---|---|---|
| Lưu file, phát lại | Không cấm (mục 1) | Chưa kiểm điều khoản | Chưa kiểm điều khoản |
| Ghi công | Không yêu cầu; phải công bố giọng tổng hợp | Chưa kiểm | Chưa kiểm |
| Giọng zh-CN | Nhiều giọng neural nam và nữ (dùng `zh-CN-XiaoxiaoNeural` nữ, `zh-CN-YunxiNeural` nam) | Có | Có |
| SSML | Có: `<voice>` đổi giọng theo lượt, `<prosody rate>`, `<break>`, `<phoneme>` | Có | Có |
| Tài khoản | Cần Azure subscription và tài nguyên Speech (key + region) | Cần tài khoản GCP có thanh toán | Cần tài khoản AWS |

Chỉ cột Azure được kiểm với nguồn chính thức; hai cột còn lại để tham khảo, không dùng làm căn cứ. Khối lượng
lát cắt Bài 1 + đề thử khoảng vài nghìn ký tự; HSK1 đầy đủ (≈ 500 từ + câu ví dụ + bài nghe) ước dưới 100 nghìn
ký tự. Giá theo bảng giá Azure tại thời điểm sinh, PO kiểm trên hoá đơn.
