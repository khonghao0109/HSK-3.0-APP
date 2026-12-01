import type { Prisma } from '@prisma/client';

import {
  PUBLIC_WORD_AUDIO_SELECT,
  projectPublicWordAudio,
} from '../dictionary/public-word.policy';

type AudioBlock = Record<string, unknown>;

function isRecord(block: unknown): block is AudioBlock {
  return typeof block === 'object' && block !== null && !Array.isArray(block);
}

/**
 * Blocks that carry key-text audio: every `dialogue` (always gets `audio`),
 * and, in a `key_text` topic only, a `text` with `audioMediaId` (M2.13g,
 * Q366: the first block of a paragraph).
 */
function isAudioBlock(block: unknown, keyText: boolean): block is AudioBlock {
  if (!isRecord(block)) return false;
  return (
    block.type === 'dialogue' ||
    (keyText && block.type === 'text' && 'audioMediaId' in block)
  );
}

/** Raw `audioMediaId` never reaches a learner, whatever the block. */
function withoutMediaId(block: AudioBlock): AudioBlock {
  return Object.fromEntries(
    Object.entries(block).filter(([key]) => key !== 'audioMediaId'),
  );
}

function audioMediaIdOf(block: AudioBlock): number | null {
  const id = block.audioMediaId;
  return Number.isSafeInteger(id) && (id as number) > 0 ? (id as number) : null;
}

/**
 * M2.13d: learner không nhận `audioMediaId` thô của block `dialogue`. Mỗi block
 * `dialogue` (và `text` có `audioMediaId` của topic key_text, M2.13g) trả `audio: { mediaId, mimeType, duration } | null`, cùng luật
 * với audio của Word (audio, ready, chưa xoá). Mọi id của các topic được lấy
 * bằng một truy vấn; block khác và content không phải mảng giữ nguyên.
 */
export async function projectTopicDialogueAudio<
  T extends { content: unknown; type: string },
>(
  client: Pick<Prisma.TransactionClient, 'media'>,
  topics: readonly T[],
): Promise<T[]> {
  const ids = new Set<number>();
  for (const topic of topics) {
    if (!Array.isArray(topic.content)) continue;
    const keyText = topic.type === 'key_text';
    for (const block of topic.content as unknown[]) {
      const id = isAudioBlock(block, keyText) ? audioMediaIdOf(block) : null;
      if (id !== null) ids.add(id);
    }
  }
  const rows =
    ids.size === 0
      ? []
      : await client.media.findMany({
          where: { id: { in: [...ids] } },
          select: PUBLIC_WORD_AUDIO_SELECT,
        });
  const audio = new Map(
    rows.map((row) => [row.id, projectPublicWordAudio(row)]),
  );
  return topics.map((topic) =>
    Array.isArray(topic.content)
      ? {
          ...topic,
          content: (topic.content as unknown[]).map((block) => {
            if (!isAudioBlock(block, topic.type === 'key_text')) {
              return isRecord(block) && 'audioMediaId' in block
                ? withoutMediaId(block)
                : block;
            }
            const id = audioMediaIdOf(block);
            return {
              ...withoutMediaId(block),
              audio: (id && audio.get(id)) ?? null,
            };
          }),
        }
      : topic,
  );
}
