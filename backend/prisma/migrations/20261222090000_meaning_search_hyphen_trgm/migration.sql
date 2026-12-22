-- Q566 (PO 22/12/2026): tra nghĩa bỏ qua gạch nối, "wifi" khớp "wi-fi".
--
-- `GET /dictionary` so dạng query bỏ gạch nối và khoảng trắng với
-- `replace(<cột nghĩa chuẩn hoá>, '-', '')`. Hai GIN trigram trên đúng biểu thức đó để
-- LIKE '%…%' không quét cả bảng. Chỉ thêm index: không đổi cột, không ghi dữ liệu, không cần backfill.
-- Không partial (khác *_trgm_idx của 20261116090000) để planner không phải chứng minh
-- `replace(...) LIKE` kéo theo `IS NOT NULL`.
CREATE INDEX "WordMeaning_meaningViNormalized_nohyphen_trgm_idx" ON "WordMeaning"
  USING gin ((replace("meaningViNormalized", '-', '')) gin_trgm_ops);
CREATE INDEX "WordMeaning_meaningEnNormalized_nohyphen_trgm_idx" ON "WordMeaning"
  USING gin ((replace("meaningEnNormalized", '-', '')) gin_trgm_ops);
