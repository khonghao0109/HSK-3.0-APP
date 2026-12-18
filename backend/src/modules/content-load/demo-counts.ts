import { Prisma, type PrismaClient } from '@prisma/client';

/** CONTENT-CLOSE: số đếm nội dung đã xuất bản của DB, để đối chiếu sau khi nạp demo. */
export async function countDemoContent(prisma: PrismaClient) {
  const rows = <T>(query: Prisma.Sql) => prisma.$queryRaw<T[]>(query);
  const [
    textbook,
    meanings,
    questions,
    tests,
    placement,
    topicCourse,
    dictionaryExtras,
  ] = await Promise.all([
    rows<Record<string, number>>(Prisma.sql`
      SELECT u."gradeNumber" AS grade,
        count(DISTINCT l.id)::int AS lessons,
        (SELECT count(*)::int FROM "LessonExercise" e JOIN "Lesson" x ON x.id = e."lessonId"
          WHERE x."courseUnitId" = u.id AND x.status = 'published' AND e.status = 'published' AND e."deletedAt" IS NULL) AS exercises,
        count(lw.id)::int AS "lessonWords",
        count(lw.id) FILTER (WHERE w."audioId" IS NOT NULL)::int AS "lessonWordsWithAudio",
        (SELECT count(*)::int FROM "Topic" t JOIN "Lesson" x ON x.id = t."lessonId",
          jsonb_array_elements(CASE WHEN jsonb_typeof(t.content) = 'array' THEN t.content ELSE '[]'::jsonb END) b
          WHERE x."courseUnitId" = u.id AND x.status = 'published' AND x."deletedAt" IS NULL
            AND t.type = 'key_text' AND t.status = 'published' AND t."deletedAt" IS NULL AND b ? 'audioMediaId') AS "keyTextsWithAudio"
      FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId" AND c.code = 'HSK2_TEXTBOOK'
      JOIN "Lesson" l ON l."courseUnitId" = u.id AND l.status = 'published' AND l."deletedAt" IS NULL
      LEFT JOIN "LessonWord" lw ON lw."lessonId" = l.id
      LEFT JOIN "Word" w ON w.id = lw."wordId"
      GROUP BY u.id ORDER BY 1`),
    rows<Record<string, number | string>>(Prisma.sql`
      SELECT l.code AS level, count(DISTINCT wl."wordId")::int AS words,
        count(DISTINCT m."wordId")::int AS "wordsWithMeaning",
        count(DISTINCT m.id)::int AS meanings,
        count(DISTINCT e.id)::int AS "publishedExamples"
      FROM "Level" l JOIN "WordLevel" wl ON wl."levelId" = l.id
      LEFT JOIN "WordMeaning" m ON m."wordId" = wl."wordId" AND m."dataSourceId" IN (SELECT id FROM "DataSource" WHERE code LIKE 'HSK30_VI_%')
      LEFT JOIN "WordExample" e ON e."meaningId" = m.id AND e.status = 'published'
      WHERE l.code IN ('HSK1', 'HSK2', 'HSK3') GROUP BY l.code ORDER BY 1`),
    rows<Record<string, number | string>>(Prisma.sql`
      SELECT l.code AS level, q.skill::text AS skill, q.status::text AS status, count(*)::int AS questions,
        count(*) FILTER (WHERE q.explanation IS NULL OR btrim(q.explanation) = '')::int AS "withoutExplanation",
        count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM "QuestionTag" qt JOIN "Tag" t ON t.id = qt."tagId"
          WHERE qt."questionId" = q.id AND t.slug ~ '^(sc|pm|te)-[0-9]{2}$'))::int AS "withoutFormTag"
      FROM "Question" q JOIN "Level" l ON l.id = q."levelId" WHERE q."deletedAt" IS NULL
      GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`),
    // Đề đã xuất bản thì phần Nghe phát được: mp3 chung (Q387) hoặc mp3 từng câu (Q459).
    rows<Record<string, number | string>>(Prisma.sql`
      SELECT l.code AS level, count(*)::int AS tests,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM "TestSection" s WHERE s."testId" = t.id AND s.skill = 'listening'))::int AS "withListening"
      FROM "Test" t JOIN "Level" l ON l.id = t."levelId"
      WHERE t.status = 'published' AND t."deletedAt" IS NULL GROUP BY 1 ORDER BY 1`),
    // Cùng điều kiện với bể câu của placement (bậc = cấp), trừ câu chọn tranh của nhóm.
    rows<Record<string, number | string>>(Prisma.sql`
      SELECT l.code AS level, count(*)::int AS questions
      FROM "Question" q JOIN "Level" l ON l.id = q."levelId"
      WHERE q.status = 'published' AND q."deletedAt" IS NULL AND q.skill IN ('reading', 'writing') AND q."audioId" IS NULL
        AND q.type IN ('mcq', 'fill_blank')
        AND NOT EXISTS (SELECT 1 FROM "QuestionTag" qt JOIN "Tag" t ON t.id = qt."tagId" WHERE qt."questionId" = q.id AND t.slug = 'pm-02')
      GROUP BY 1 ORDER BY 1`),
    // Khoá chủ đề HSK1; bài 25 là bản nháp.
    rows<Record<string, number | string>>(Prisma.sql`
      SELECT l.status::text AS status, count(*)::int AS lessons,
        sum((SELECT count(*) FROM "LessonExercise" e WHERE e."lessonId" = l.id AND e.status = 'published' AND e."deletedAt" IS NULL))::int AS exercises,
        sum((SELECT count(*) FROM "LessonWord" lw WHERE lw."lessonId" = l.id))::int AS "lessonWords",
        count(l."coverImageId")::int AS covers
      FROM "Lesson" l WHERE l.slug LIKE 'hsk1-pilot-%' AND l."deletedAt" IS NULL GROUP BY 1 ORDER BY 1`),
    rows<Record<string, number>>(Prisma.sql`
      SELECT (SELECT count(*)::int FROM "GrammarPoint") AS "grammarPoints",
        (SELECT count(*)::int FROM "QuestionWord") AS "questionWords",
        (SELECT count(*)::int FROM "Word" WHERE "hanViet" IS NOT NULL) AS "wordsWithHanViet",
        (SELECT count(*)::int FROM "WordMeasureWord") AS "measureWords",
        (SELECT count(*)::int FROM "WordSource" s JOIN "DataSource" d ON d.id = s."dataSourceId" AND d.code = 'HSK20_TEXTBOOK_PO_V1') AS "textbookSources",
        (SELECT count(*)::int FROM "WordSource") AS "wordSources"`),
  ]);
  return {
    textbook,
    meanings,
    questions,
    tests,
    placement,
    topicCourse,
    dictionaryExtras,
  };
}
