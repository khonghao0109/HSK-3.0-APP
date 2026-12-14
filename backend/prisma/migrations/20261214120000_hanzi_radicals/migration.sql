-- M3.4d (Q492, Q494): bộ thủ của chữ Hán theo Unicode Unihan `kRSUnicode` + `CJKRadicals.txt`.
--
-- Chỉ thêm mới: bảng Radical, cột Character.radicalId (NULL khi chưa nạp), DataSource UNIHAN. Không đổi hay xoá
-- dữ liệu cũ. Bảng riêng thay cho cột trên Character: tên Hán Việt, số nét và nguồn là của bộ, và
-- `Character.dataSourceId` đã là nguồn dữ liệu nét. Nạp bằng `npm run dictionary:import:hanzi-info`.

-- AlterTable
ALTER TABLE "Character" ADD COLUMN     "radicalId" INTEGER;

-- CreateTable
CREATE TABLE "Radical" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "hanzi" TEXT NOT NULL,
    "hanViet" TEXT,
    "strokeCount" INTEGER NOT NULL,
    "dataSourceId" INTEGER,

    CONSTRAINT "Radical_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Radical_code_key" ON "Radical"("code");

-- CreateIndex
CREATE INDEX "Radical_dataSourceId_idx" ON "Radical"("dataSourceId");

-- CreateIndex
CREATE INDEX "Character_radicalId_idx" ON "Character"("radicalId");

-- AddForeignKey
ALTER TABLE "Character" ADD CONSTRAINT "Character_radicalId_fkey" FOREIGN KEY ("radicalId") REFERENCES "Radical"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Radical" ADD CONSTRAINT "Radical_dataSourceId_fkey" FOREIGN KEY ("dataSourceId") REFERENCES "DataSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- DataSource: không có route tạo, nên tạo bằng migration idempotent theo `code`.
INSERT INTO "DataSource" (
  "code", "name", "version", "referenceUrl", "license", "attribution",
  "receivedAt", "importedAt", "contentHash", "notes", "createdAt", "updatedAt"
) VALUES (
  'UNIHAN',
  'Unicode Unihan Database',
  '17.0.0',
  'https://www.unicode.org/Public/17.0.0/ucd/Unihan.zip',
  'Unicode License v3',
  '© 1991-2026 Unicode, Inc.',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  'sha256:f7a48b2b545acfaa77b2d607ae28747404ce02baefee16396c5d2d7a8ef34b5e',
  'Q494: kRSUnicode, kTotalStrokes, CJKRadicals.txt; phần trích cho chữ HSK ở backend/content/hanzi/unihan (kèm LICENSE.txt, SOURCE.md). kVietnamese chỉ là gợi ý khi soạn âm Hán Việt, không nhập thẳng.',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;
