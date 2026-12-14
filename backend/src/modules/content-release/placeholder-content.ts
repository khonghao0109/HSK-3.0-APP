import type { PrismaClient } from '@prisma/client';

import {
  ApiClient,
  asArray,
  asNumber,
  asRecord,
  type PilotImportDependencies,
} from '../content-pilot/import-pilot-content';

/**
 * GĐ4-CLOSE M1.3: nội dung tạm mà `seed:learning` tạo (mỗi cấp 5 bài, 10 topic,
 * 2 story). Nhận diện bằng đúng dấu của script seed, không theo id.
 */
export const TEMP_LESSON_DESCRIPTION_PREFIX = 'Temporary lesson for testing';
const SEED_TOPIC_TITLES = new Set(['Vocabulary Overview', 'Practice Notes']);

/** Level code → phần slug mà `seed:learning` sinh từ tên cấp (`HSK7-9` → `hsk79`). */
export const SEED_LEVEL_SLUGS: Readonly<Record<string, string>> = {
  HSK1: 'hsk1',
  HSK2: 'hsk2',
  HSK3: 'hsk3',
  HSK4: 'hsk4',
  HSK5: 'hsk5',
  HSK6: 'hsk6',
  HSK7_9: 'hsk79',
};

const DEV_OR_TEST_DATABASE =
  /(?:^|[_-])(dev|test|e2e|verify|disposable|hardening)(?:[_-]\d+)?$/iu;

/** `seed:learning` xuất bản nội dung tạm và hồi sinh bài đã lưu trữ, nên chỉ chạy trên DB dev/test. */
export function assertSeedLearningDatabase(environment: {
  DATABASE_URL?: string;
  NODE_ENV?: string;
}): void {
  if (environment.NODE_ENV === 'production') {
    throw new Error('seed:learning không chạy với NODE_ENV=production.');
  }
  let name = '';
  try {
    name = new URL(environment.DATABASE_URL ?? '').pathname.slice(1);
  } catch {
    // Báo chung ở dưới, không in URL (có mật khẩu).
  }
  if (!DEV_OR_TEST_DATABASE.test(name)) {
    throw new Error(
      `seed:learning chỉ chạy trên DB có tên kết thúc bằng dev, test, e2e, verify, disposable hoặc hardening (đang là "${name}"): script xuất bản nội dung tạm.`,
    );
  }
}

export interface ArchivePlaceholderResult {
  lessons: number;
  topics: number;
  /** Bài trùng slug seed nhưng mô tả đã đổi hoặc có chủ đề thật: không động vào. */
  skipped: { id: number; slug: string }[];
}

/**
 * Lưu trữ bài placeholder của các cấp đã cho qua API CMS (khoá, AuditLog có
 * sẵn): topic trước, bài sau. Chạy lại không đổi gì thêm.
 */
export async function archivePlaceholderLessons(
  deps: Omit<PilotImportDependencies, 'prisma'>,
  options: { levels: readonly string[]; dryRun?: boolean },
): Promise<ArchivePlaceholderResult> {
  const log = deps.logger ?? (() => undefined);
  const api = new ApiClient(deps, log);
  const result: ArchivePlaceholderResult = {
    lessons: 0,
    topics: 0,
    skipped: [],
  };
  for (const levelCode of options.levels) {
    const levelSlug = SEED_LEVEL_SLUGS[levelCode];
    if (!levelSlug) throw new Error(`Cấp không hợp lệ: ${levelCode}`);
    const slugPattern = new RegExp(`^${levelSlug}-lesson-[1-5]$`, 'u');
    const listed = await api.getAll(
      `/admin/cms/lessons?search=${levelSlug}-lesson-`,
    );
    for (const entry of listed) {
      const lesson = asRecord(entry, 'lessons[]');
      const slug = String(lesson.slug);
      if (!slugPattern.test(slug)) continue;
      const id = asNumber(lesson.id, 'lessons[].id');
      if (
        typeof lesson.description !== 'string' ||
        !lesson.description.startsWith(TEMP_LESSON_DESCRIPTION_PREFIX)
      ) {
        result.skipped.push({ id, slug });
        continue;
      }
      const detail = asRecord(
        await api.get(`/admin/cms/lessons/${id}`),
        'lesson',
      );
      const topics = asArray(detail.topics, 'lesson.topics')
        .map((item) => asRecord(item, 'topics[]'))
        .filter((topic) => topic.status !== 'archived');
      // Có chủ đề thật trong bài tạm: để người biên tập quyết cả bài.
      if (topics.some((topic) => !SEED_TOPIC_TITLES.has(String(topic.title)))) {
        result.skipped.push({ id, slug });
        continue;
      }
      for (const topic of topics) {
        const topicId = asNumber(topic.id, 'topics[].id');
        if (!options.dryRun) {
          await api.post(`/admin/cms/topics/${topicId}/archive`, undefined);
        }
        log(`topic ${topicId} "${String(topic.title)}" (${slug})`);
        result.topics += 1;
      }
      if (lesson.status === 'archived') continue;
      if (!options.dryRun) {
        await api.post(`/admin/cms/lessons/${id}/archive`, undefined);
      }
      log(`lesson ${id} ${slug}`);
      result.lessons += 1;
    }
  }
  return result;
}

export interface TemporaryContentRow {
  kind: 'lesson' | 'topic' | 'story';
  id: number;
  /** Bài của lesson/topic; `null` với story. */
  lessonId: number | null;
  /** Slug, hoặc tên topic kèm slug bài. */
  label: string;
}

/**
 * Nội dung đã xuất bản mà slug, mô tả, tiêu đề hay thân có chữ "Temporary";
 * topic của bài tạm cũng tính (topic seed không mang chữ đó).
 */
export function findTemporaryContent(
  prisma: Pick<PrismaClient, '$queryRaw'>,
): Promise<TemporaryContentRow[]> {
  return prisma.$queryRaw<TemporaryContentRow[]>`
    SELECT 'lesson' AS kind, l.id, l.id AS "lessonId", l.slug AS label
    FROM "Lesson" l
    WHERE l.status = 'published' AND l."deletedAt" IS NULL
      AND concat_ws(' ', l.slug, l.title, l.description) ILIKE '%temporary%'
    UNION ALL
    SELECT 'topic', t.id, l.id, l.slug || ' / ' || t.title
    FROM "Topic" t JOIN "Lesson" l ON l.id = t."lessonId"
    WHERE t.status = 'published' AND t."deletedAt" IS NULL
      AND concat_ws(' ', l.slug, l.title, l.description, t.title, t.content::text)
        ILIKE '%temporary%'
    UNION ALL
    SELECT 'story', s.id, NULL, s.slug
    FROM "Story" s
    WHERE s.status = 'published' AND s."deletedAt" IS NULL
      AND concat_ws(' ', s.slug, s.title, s.content::text) ILIKE '%temporary%'
    ORDER BY 1, 2
  `;
}
