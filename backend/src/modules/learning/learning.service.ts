import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ApiSuccessResponse,
  PaginationMeta,
} from '../../common/interfaces/api-response.interface';
import {
  buildAnyLessonReadyWhere,
  buildLessonReadyWhere,
  PUBLIC_CONTENT_WHERE,
  PUBLIC_TOPIC_WHERE,
  PUBLIC_LESSON_WORD_WHERE,
} from '../../common/policies/lesson-readiness.policy';
import { PrismaService } from '../../prisma/prisma.service';
import { LevelItemDto } from './dto/level-response.dto';
import { GetLessonsQueryDto } from './dto/get-lessons-query.dto';
import { GetStoriesQueryDto } from './dto/get-stories-query.dto';
import { GetTopicsQueryDto } from './dto/get-topics-query.dto';
import { LessonDetailDto, LessonItemDto } from './dto/lesson-response.dto';
import { StoryContentBlock, StoryItemDto } from './dto/story-response.dto';
import { TopicContentBlock, TopicItemDto } from './dto/topic-response.dto';
import {
  PUBLIC_EXERCISE_MEDIA_SELECT,
  PUBLIC_LESSON_EXERCISE_WHERE,
} from './public-exercise.policy';
import {
  PUBLIC_LESSON_IMAGE_SELECT,
  serializePublicLessonDetail,
} from './public-lesson.serializer';
import { PUBLIC_WORD_AUDIO_SELECT } from '../dictionary/public-word.policy';
import { projectTopicDialogueAudio } from './topic-dialogue-audio';

@Injectable()
export class LearningService {
  constructor(private readonly prisma: PrismaService) {}

  getTestMessage(): ApiSuccessResponse<string> {
    return {
      success: true,
      data: 'Learning module working',
    };
  }
  async getLevels(): Promise<ApiSuccessResponse<LevelItemDto[]>> {
    const levels = await this.prisma.level.findMany({
      where: {
        status: 'published',
        deletedAt: null,
      },
      orderBy: {
        orderIndex: 'asc',
      },
      select: {
        id: true,
        name: true,
        orderIndex: true,
        code: true,
        minBand: true,
        maxBand: true,
      },
    });

    return {
      success: true,
      data: levels.map(
        (level): LevelItemDto => ({
          id: level.id,
          name: level.name,
          orderIndex: level.orderIndex,
          code: level.code,
          minBand: level.minBand,
          maxBand: level.maxBand,
        }),
      ),
    };
  }

  async getLessons(
    query: GetLessonsQueryDto,
  ): Promise<ApiSuccessResponse<LessonItemDto[], PaginationMeta>> {
    const where = buildLessonReadyWhere({ levelId: query.levelId });
    const pagination = this.getPagination(query.page, query.limit);
    const [lessons, total] = await this.prisma.$transaction([
      this.prisma.lesson.findMany({
        where,
        orderBy: {
          orderIndex: 'asc',
        },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          title: true,
          description: true,
          orderIndex: true,
          slug: true,
        },
      }),
      this.prisma.lesson.count({ where }),
    ]);

    return {
      success: true,
      data: lessons.map(
        (lesson): LessonItemDto => ({
          id: lesson.id,
          title: lesson.title,
          description: lesson.description,
          orderIndex: lesson.orderIndex,
          slug: lesson.slug,
        }),
      ),
      meta: this.buildPaginationMeta(query.page, query.limit, total),
    };
  }

  /**
   * `withCourseLessons` (ADR-009 C3b-3, `GET /learning/lessons/:id` only):
   * also serve a ready lesson without a Level, with its course and unit.
   */
  async getLessonDetail(
    id: number,
    withCourseLessons = false,
  ): Promise<ApiSuccessResponse<LessonDetailDto>> {
    const lesson = await this.prisma.lesson.findFirst({
      where: withCourseLessons
        ? buildAnyLessonReadyWhere({ id })
        : buildLessonReadyWhere({ id }),
      select: {
        id: true,
        title: true,
        levelId: true,
        courseUnit: {
          select: {
            orderIndex: true,
            title: true,
            gradeNumber: true,
            volume: true,
            course: { select: { code: true, title: true } },
          },
        },
        coverImage: { select: PUBLIC_LESSON_IMAGE_SELECT },
        level: {
          select: {
            id: true,
            name: true,
            orderIndex: true,
          },
        },
        topics: {
          where: PUBLIC_TOPIC_WHERE,
          orderBy: {
            orderIndex: 'asc',
          },
          select: {
            id: true,
            title: true,
            type: true,
            content: true,
            orderIndex: true,
          },
        },
        lessonWords: {
          where: PUBLIC_LESSON_WORD_WHERE,
          orderBy: {
            orderIndex: 'asc',
          },
          select: {
            topicId: true,
            word: {
              select: {
                id: true,
                hanzi: true,
                traditional: true,
                pinyin: true,
                pinyinTone: true,
                meanings: {
                  select: {
                    meaningEn: true,
                    meaningVi: true,
                  },
                },
                image: { select: PUBLIC_LESSON_IMAGE_SELECT },
                audio: { select: PUBLIC_WORD_AUDIO_SELECT },
              },
            },
          },
        },
        stories: {
          where: PUBLIC_CONTENT_WHERE,
          orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            title: true,
            content: true,
            slug: true,
          },
        },
        exercises: {
          where: PUBLIC_LESSON_EXERCISE_WHERE,
          orderBy: [{ orderIndex: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            type: true,
            prompt: true,
            content: true,
            version: true,
            orderIndex: true,
            media: { select: PUBLIC_EXERCISE_MEDIA_SELECT },
          },
        },
      },
    });

    if (!lesson) throw new NotFoundException('Lesson not found');
    const { levelId, courseUnit, ...rest } = lesson;
    // A lesson with a Level answers exactly as before (no course or unit).
    const courseRef =
      levelId === null && courseUnit
        ? (({ course, ...unit }) => ({ course, unit }))(courseUnit)
        : undefined;

    return {
      success: true,
      data: serializePublicLessonDetail({
        ...rest,
        // `type` only decides the projection; the detail response keeps its shape.
        topics: (await projectTopicDialogueAudio(this.prisma, rest.topics)).map(
          ({ id, title, content, orderIndex }) => ({
            id,
            title,
            content,
            orderIndex,
          }),
        ),
        courseRef,
      }),
    };
  }

  async getTopics(
    query: GetTopicsQueryDto,
  ): Promise<ApiSuccessResponse<TopicItemDto[], PaginationMeta>> {
    const where = {
      lessonId: query.lessonId,
      ...PUBLIC_TOPIC_WHERE,
      lesson: { is: buildLessonReadyWhere() },
    };
    const pagination = this.getPagination(query.page, query.limit);
    const [topics, total] = await this.prisma.$transaction([
      this.prisma.topic.findMany({
        where,
        orderBy: {
          orderIndex: 'asc',
        },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          lessonId: true,
          title: true,
          type: true,
          content: true,
          orderIndex: true,
        },
      }),
      this.prisma.topic.count({ where }),
    ]);

    const projected = await projectTopicDialogueAudio(this.prisma, topics);
    return {
      success: true,
      data: projected.map(
        (topic): TopicItemDto => ({
          id: topic.id,
          lessonId: topic.lessonId,
          title: topic.title,
          content: topic.content as TopicContentBlock[],
          orderIndex: topic.orderIndex,
        }),
      ),
      meta: this.buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getStories(
    query: GetStoriesQueryDto,
  ): Promise<ApiSuccessResponse<StoryItemDto[], PaginationMeta>> {
    const where = {
      levelId: query.levelId,
      ...PUBLIC_CONTENT_WHERE,
      level: { is: PUBLIC_CONTENT_WHERE },
      OR: [{ lessonId: null }, { lesson: { is: buildLessonReadyWhere() } }],
    };
    const pagination = this.getPagination(query.page, query.limit);
    const [stories, total] = await this.prisma.$transaction([
      this.prisma.story.findMany({
        where,
        orderBy: {
          orderIndex: 'asc',
        },
        skip: pagination.skip,
        take: pagination.take,
        select: {
          id: true,
          levelId: true,
          title: true,
          content: true,
          slug: true,
        },
      }),
      this.prisma.story.count({ where }),
    ]);

    return {
      success: true,
      data: stories.map(
        (story): StoryItemDto => ({
          id: story.id,
          levelId: story.levelId,
          title: story.title,
          content: story.content as StoryContentBlock[],
          slug: story.slug,
        }),
      ),
      meta: this.buildPaginationMeta(query.page, query.limit, total),
    };
  }

  private getPagination(page: number, limit: number) {
    return {
      skip: (page - 1) * limit,
      take: limit,
    };
  }

  private buildPaginationMeta(
    page: number,
    limit: number,
    total: number,
  ): PaginationMeta {
    return {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }
}
