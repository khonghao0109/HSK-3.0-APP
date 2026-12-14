import 'server-only';

import { cookies } from 'next/headers';

import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';
import { serverEnv } from '@/lib/config/server-env';
import { backendMeSchema } from '@/features/auth/auth-contract';
import {
  backendAdminLevelListSchema,
  type AdminLevelListItem,
} from '@/features/levels/level-contract';

import {
  backendLessonDetailSchema,
  backendLessonListSchema,
  backendLevelListSchema,
  backendStoryDetailSchema,
  backendStoryListSchema,
  backendTopicDetailSchema,
  type LessonDetail,
  type LessonListResponse,
  type LevelItem,
  type StoryDetail,
  type StoryListItem,
  type TopicDetail,
  backendWordDetailSchema,
  backendWordListSchema,
  type WordDetail,
  type WordListItem,
} from './content-contract';

export async function sessionToken(): Promise<string> {
  const token = (await cookies()).get(serverEnv.SESSION_COOKIE_NAME)?.value;
  if (!token) {
    throw new BackendRequestError({
      status: 401,
      kind: 'session_expired',
      message: 'Your session has expired.',
      retryable: false,
    });
  }
  return token;
}

export async function loadLessons(
  params: URLSearchParams,
): Promise<LessonListResponse> {
  const token = await sessionToken();
  return backendLessonListSchema.parse(
    await backend.request(`/api/v1/admin/cms/lessons?${params.toString()}`, {
      token,
    }),
  );
}

export async function loadLesson(lessonId: number): Promise<LessonDetail> {
  const token = await sessionToken();
  return backendLessonDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/lessons/${lessonId}`, { token }),
  ).data;
}

export async function loadTopic(topicId: number): Promise<TopicDetail> {
  const token = await sessionToken();
  return backendTopicDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/topics/${topicId}`, { token }),
  ).data;
}

/** Level published (TL-12): nguồn duy nhất cho bộ lọc cấp độ và form tạo. */
export async function loadLevels(): Promise<LevelItem[]> {
  const token = await sessionToken();
  return backendLevelListSchema.parse(
    await backend.request('/api/v1/levels', { token }),
  ).data;
}

/**
 * Id của admin đang đăng nhập — cho TL-13 ("Bạn") và cảnh báo tự duyệt Q89.
 */
export async function loadSessionAdminId(): Promise<number> {
  const token = await sessionToken();
  const me = backendMeSchema.parse(
    await backend.request('/api/v1/auth/me', { token }),
  ).data.user;
  return me.id;
}

/** M5.4: mọi Level chưa xoá (cả nháp) kèm số đếm — màn Cấp độ, form truyện. */
export async function loadAdminLevels(): Promise<AdminLevelListItem[]> {
  const token = await sessionToken();
  return backendAdminLevelListSchema.parse(
    await backend.request('/api/v1/admin/cms/levels', { token }),
  ).data;
}

/** M5.4: trang danh sách truyện; params theo AdminStoriesQueryDto (`q`). */
export async function loadStories(params: URLSearchParams): Promise<{
  data: StoryListItem[];
  meta: { total: number; totalPages: number };
}> {
  const token = await sessionToken();
  return backendStoryListSchema.parse(
    await backend.request(`/api/v1/admin/cms/stories?${params.toString()}`, {
      token,
    }),
  );
}

export async function loadStory(storyId: number): Promise<StoryDetail> {
  const token = await sessionToken();
  return backendStoryDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/stories/${storyId}`, { token }),
  ).data;
}

/**
 * M5.4: bài học để gắn truyện, theo từng cấp (lesson của truyện phải cùng
 * cấp). shortcut: tối đa 100 bài mỗi cấp (limit của API); thêm ô tìm khi
 * một cấp vượt 100 bài.
 */
export async function loadLessonOptions(
  levelIds: number[],
): Promise<Array<{ id: number; levelId: number; title: string }>> {
  const pages = await Promise.all(
    levelIds.map((levelId) =>
      loadLessons(
        new URLSearchParams({
          page: '1',
          limit: '100',
          levelId: String(levelId),
        }),
      ),
    ),
  );
  return pages.flatMap((page) =>
    page.data.flatMap((lesson) =>
      lesson.levelId === null || lesson.deletedAt !== null
        ? []
        : [{ id: lesson.id, levelId: lesson.levelId, title: lesson.title }],
    ),
  );
}

/** M5.4: màn Từ vựng; params theo AdminWordsQueryDto (A.8f). */
export async function loadWords(params: URLSearchParams): Promise<{
  data: WordListItem[];
  meta: { total: number; totalPages: number };
}> {
  const token = await sessionToken();
  return backendWordListSchema.parse(
    await backend.request(`/api/v1/admin/cms/words?${params.toString()}`, {
      token,
    }),
  );
}

export async function loadWord(wordId: number): Promise<WordDetail> {
  const token = await sessionToken();
  return backendWordDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/words/${wordId}`, { token }),
  ).data;
}
