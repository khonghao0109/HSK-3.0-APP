-- M4.6b-F1 (Q371, PO 02/12/2026): nguồn dữ liệu cho đề mẫu HSK 3.0 cấp 1–3.
--
-- Cùng cách với Q178 (`20261102150000_pilot_content_data_source`) và M2.13a
-- (`20261124090000_hsk20_textbook_data_source`): chưa có route tạo DataSource,
-- nên tạo bằng migration forward idempotent theo `code`.
-- Đề, đáp án và ảnh của 18 đề mẫu HSK 3.0 (cấp 1–3) lấy từ seeddata số hoá qua
-- Baolingo (Q369/Q370); importer đề thi gắn nguồn này vào media ảnh của đề. Ảnh
-- giữ nguyên watermark của nguồn (Q371); giấy phép chưa xác minh, chỉ dùng cho
-- demo và đồ án. Provenance phải đúng ngay từ đầu vì trigger
-- `DataSource_media_provenance_guard` đóng băng các field này khi có media tham
-- chiếu. Migration không đổi schema, không ghi bảng nào khác.

INSERT INTO "DataSource" (
  "code",
  "name",
  "version",
  "referenceUrl",
  "license",
  "attribution",
  "receivedAt",
  "importedAt",
  "contentHash",
  "notes",
  "createdAt",
  "updatedAt"
) VALUES (
  'HSK30_EXAM_SAMPLE_V1',
  'HSK 3.0 official sample tests (digitised via Baolingo)',
  '1.0.0',
  NULL,
  'Unverified; demo and graduation project use only (PO decision 02/12/2026, Q371). Must obtain permission or replace images before production release.',
  'HSK 3.0 official sample tests; digitised text and images via Baolingo (images keep the source watermark)',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  NULL,
  'M4.6b: nguồn của 18 đề mẫu HSK 3.0 cấp 1–3. Q369: chỉ nạp Đọc và Viết text_exact, phần Nghe để sau. Q370: bộ dùng chung đáp án giữ đúng số phương án của nguồn (tag hsk30). Q371: ảnh giữ nguyên watermark; ảnh webp của nguồn được đổi sang png khi chuyển đổi (media chỉ nhận png/jpg), manifest giữ sha256 của cả webp và png.',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;
