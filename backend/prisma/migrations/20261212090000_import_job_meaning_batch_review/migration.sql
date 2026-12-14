-- M1.2a admin (Q460): duyệt lô nghĩa tiếng Việt qua CMS. Additive thuần.
-- ImportJob ghi người duyệt (admin đăng nhập, Q185) và thời điểm duyệt; trạng thái
-- `rolled_back` cho lô đã nạp rồi bị gỡ ("Hoàn tác"). PostgreSQL cho ADD VALUE trong
-- transaction của Prisma khi giá trị mới chưa được dùng trong cùng transaction; migration
-- này không dùng. Không backfill. Rollback: forward-fix (giá trị enum dư vô hại).
ALTER TYPE "ImportJobStatus" ADD VALUE 'rolled_back';

ALTER TABLE "ImportJob" ADD COLUMN "reviewedById" INTEGER,
ADD COLUMN "reviewedAt" TIMESTAMP(3);

CREATE INDEX "ImportJob_reviewedById_idx" ON "ImportJob"("reviewedById");

ALTER TABLE "ImportJob" ADD CONSTRAINT "ImportJob_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
