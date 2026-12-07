import type { AiRuntimeState } from '@prisma/client';

import type { PrismaService } from '../../src/prisma/prisma.service';

/**
 * The single `AiRuntimeState` row (`id = 1`) belongs to the database, not to a
 * spec. A spec that needs it remembers what it found, starts each test from
 * the default state (no row) and puts back exactly what it found, absence
 * included.
 */
export type KeptAiRuntimeState = {
  /** The default state: no row. */
  clear(): Promise<void>;
  /** Exactly the row found by `keepAiRuntimeState`, or no row. */
  restore(): Promise<void>;
};

export async function keepAiRuntimeState(
  prisma: PrismaService,
): Promise<KeptAiRuntimeState> {
  const found: AiRuntimeState | null = await prisma.aiRuntimeState.findUnique({
    where: { id: 1 },
  });
  const clear = async () => {
    await prisma.aiRuntimeState.deleteMany({ where: { id: 1 } });
  };
  return {
    clear,
    async restore() {
      await clear();
      if (found !== null) await prisma.aiRuntimeState.create({ data: found });
    },
  };
}
