import { PrismaClient } from '@prisma/client';

import { findTemporaryContent } from '../../src/modules/content-release/placeholder-content';

/**
 * GĐ4-CLOSE M1.3: `npm run content:check:release` (chỉ đọc, dùng `DATABASE_URL`).
 * Exit 1 khi còn Lesson, Topic hay Story đã xuất bản mang nội dung "Temporary".
 */
async function main() {
  const prisma = new PrismaClient();
  try {
    const rows = await findTemporaryContent(prisma);
    for (const row of rows) console.log(`${row.kind} ${row.id} ${row.label}`);
    console.log(
      rows.length === 0
        ? 'content:check:release PASS'
        : `content:check:release FAIL: ${rows.length} mục tạm còn xuất bản`,
    );
    if (rows.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
