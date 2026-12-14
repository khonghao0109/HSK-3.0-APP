-- GĐ4-CLOSE M1.1 (Q180): nguồn và giấy phép của 7 danh sách từ HSK.
--
-- Danh sách đã đối chiếu với GF0025-2021 qua bản số hoá ivankra/hsk30 (MIT, commit ghim); khác biệt
-- và người duyệt ở docs/content/gf0025-level-audit.md. `contentHash` giữ nguyên: đó là hash của file
-- .txt đã import. Chỉ điền dòng chưa có license, nên không ghi đè chỉnh sửa của admin.
UPDATE "DataSource" AS ds
SET
  "referenceUrl" = 'https://github.com/ivankra/hsk30/blob/4ff9e3915ce87baaecd7ebe263085573a4ea3192/hsk30.csv',
  "license" = 'GF0025-2021 national standard; digitisation ivankra/hsk30 MIT',
  "attribution" = 'GF0025-2021 《国际中文教育中文水平等级标准》, Ministry of Education of the PRC; digitisation ivankra/hsk30, MIT, Copyright (c) 2023 Ivan Krasilnikov',
  "notes" = 'Checked against GF0025-2021 (' || v.entries || ' entries) on 2026-12-12: backend/scripts/dictionary/raw/' || v.file || ', sha256 ' || v.sha256 || '. contentHash is the imported .txt list.',
  "updatedAt" = CURRENT_TIMESTAMP
FROM (VALUES
  ('HSK_WORD_LIST_HSK1', 500, 'gf0025-hsk1.csv', '02f62031a1842250893fc598d5cf139c2af17ee25a0fdfeb657da91b292f1422'),
  ('HSK_WORD_LIST_HSK2', 772, 'gf0025-hsk2.csv', 'd9dcf2003de47be054935fc54e69a9b6da40b7a23ae22a41a4a27d7f255f7d5f'),
  ('HSK_WORD_LIST_HSK3', 973, 'gf0025-hsk3.csv', '1363a2754b425a62d2d5851f46d352816d751b33c26a0d30dab1a882c101d40c'),
  ('HSK_WORD_LIST_HSK4', 1000, 'gf0025-hsk4.csv', 'a1f56226ab0a7f12f32a506e703d89f6af65b6983820c5f5de531ca198465873'),
  ('HSK_WORD_LIST_HSK5', 1071, 'gf0025-hsk5.csv', 'b9d6989eca0934a7ee78bff99dfee78b40e991187f06529d3bf6b64ae6e69589'),
  ('HSK_WORD_LIST_HSK6', 1140, 'gf0025-hsk6.csv', '4b8830b217b53f50dd471d8db922fb9d0fe71bad4d2d0fb425e01a38dc6b996c'),
  ('HSK_WORD_LIST_HSK7_9', 5636, 'gf0025-hsk7-9.csv', '159ca8c3d64050fcd175342681d64148e32a57106a56b44b567f2d9e5dcd9829')
) AS v(code, entries, file, sha256)
WHERE ds."code" = v.code AND ds."license" IS NULL;
