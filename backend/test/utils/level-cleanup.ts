import type { PrismaClient } from '@prisma/client';

/**
 * ADR-009 C4 (GĐ5 M2.12d): a lesson created with only a Level gets an
 * HSK3_TOPIC unit for that Level (DB trigger), and the unit keeps a RESTRICT
 * FK on the Level. A suite that hard-deletes a Level it created first removes
 * such units once they have no lesson left.
 */
export async function deleteTestLevel(
  prisma: Pick<PrismaClient, 'level' | 'courseUnit'>,
  where: { id: number } | { code: string },
): Promise<void> {
  const level = await prisma.level.findUnique({ where, select: { id: true } });
  if (!level) return;
  await prisma.courseUnit.deleteMany({
    where: {
      levelId: level.id,
      course: { is: { code: 'HSK3_TOPIC' } },
      lessons: { none: {} },
    },
  });
  await prisma.level.delete({ where: { id: level.id } });
}
