-- Q508, Q536, Q537 (PO 17/12/2026): nguồn của audio Kokoro v1.1-zh cho từ vựng HSK1 và phần Nghe mock-01.
--
-- Không có route tạo DataSource, nên tạo bằng migration forward idempotent theo `code` (giống
-- 20261118120000_hsk1_slice_image_data_source). Trùng `dataSource` của hai manifest
-- `backend/content/hsk1/audio/kokoro-{hsk1-words,mock-01-listening}.json`. Không đổi schema, không ghi bảng khác.

INSERT INTO "DataSource" (
  "code", "name", "version", "referenceUrl", "license", "attribution",
  "receivedAt", "importedAt", "contentHash", "notes", "createdAt", "updatedAt"
) VALUES
(
  'HSK30_TTS_KOKORO_HSK1_WORDS',
  'Audio Kokoro từ vựng HSK1 chưa có bản thu, giọng zf_093 (55) và giọng nữ 51',
  '1',
  'https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh',
  'Apache-2.0 (Kokoro v1.1-zh)',
  'Âm thanh được tạo bằng giọng đọc tổng hợp (Kokoro).',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL,
  'Q536: chỉ gắn cho từ chưa có audio. sha256 từng file ở backend/content/hsk1/audio.',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
),
(
  'HSK30_TTS_KOKORO_MOCK01',
  'Audio Kokoro phần Nghe đề thi thử HSK1 số 1, giọng zf_093 (55) và zm_089 (96)',
  '1',
  'https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh',
  'Apache-2.0 (Kokoro v1.1-zh)',
  'Âm thanh được tạo bằng giọng đọc tổng hợp (Kokoro).',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL,
  'Q536: 20 câu Nghe, mỗi câu đọc hai lần. sha256 từng file ở backend/content/hsk1/audio.',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;
