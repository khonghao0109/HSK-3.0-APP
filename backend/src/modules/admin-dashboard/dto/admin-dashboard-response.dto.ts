import { ApiProperty } from '@nestjs/swagger';
import { Skill } from '@prisma/client';

export const SCORE_BUCKETS = [
  '90-100',
  '80-89',
  '70-79',
  '60-69',
  '0-59',
] as const;
export const ACTIVITY_ACTIONS = [
  'lesson_completed',
  'exam_submitted',
  'login',
] as const;

export class DashboardRangeDto {
  @ApiProperty({ format: 'date' })
  from!: string;
  @ApiProperty({ format: 'date' })
  to!: string;
  @ApiProperty({ format: 'date' })
  previousFrom!: string;
  @ApiProperty({ format: 'date' })
  previousTo!: string;
  timezone!: string;
}

/** P0 product metrics (docs/analytics/P0_PRODUCT_METRICS.md) + active learners. */
export class DashboardLearnersDto {
  activeLearners!: number;
  signups!: number;
  onboarded!: number;
  activationEligible!: number;
  activated!: number;
  @ApiProperty({ type: Number, nullable: true })
  activationRate!: number | null;
  lessonsStarted!: number;
  lessonsCompleted!: number;
  @ApiProperty({ type: Number, nullable: true })
  lessonCompletionRate!: number | null;
  completingLearners!: number;
}

export class DashboardExamsDto {
  submissions!: number;
  /** Percent of the maximum score, one decimal; null without a result. */
  @ApiProperty({ type: Number, nullable: true })
  averageScore!: number | null;
}

export class DashboardScoreBucketDto {
  @ApiProperty({ enum: SCORE_BUCKETS })
  bucket!: (typeof SCORE_BUCKETS)[number];
  count!: number;
}

export class DashboardSkillDto {
  @ApiProperty({ enum: Skill })
  skill!: Skill;
  questions!: number;
  correct!: number;
  /** 0–1, four decimals. */
  correctRate!: number;
}

export class DashboardWordLevelDto {
  levelCode!: string;
  total!: number;
  missingVi!: number;
}

export class DashboardStatusCountDto {
  draft!: number;
  published!: number;
}

export class DashboardContentDto {
  @ApiProperty({ type: [DashboardWordLevelDto] })
  words!: DashboardWordLevelDto[];
  lessons!: DashboardStatusCountDto;
  exercises!: DashboardStatusCountDto;
  listeningQuestionsWithoutAudio!: number;
  failedImports!: number;
  failedSchedules!: number;
}

export class DashboardNamedCountDto {
  name!: string;
  count!: number;
}

export class DashboardDayCountDto {
  @ApiProperty({ format: 'date' })
  date!: string;
  count!: number;
}

export class DashboardOperationsDto {
  stuckMedia!: number;
  mediaCleanupRequired!: number;
  @ApiProperty({ type: [DashboardNamedCountDto] })
  failedJobs!: DashboardNamedCountDto[];
  @ApiProperty({ type: [DashboardDayCountDto] })
  reminderEmails!: DashboardDayCountDto[];
  reminderOptOuts!: number;
  /** Late rows of the content report queue now (Q519), appeals included. */
  overdueContentReports!: number;
}

export class DashboardActivityDto {
  occurredAt!: Date;
  /** Masked (Q495): "Nguyễn M. A."; never an email, id or IP. */
  learner!: string;
  @ApiProperty({ enum: ACTIVITY_ACTIONS })
  action!: (typeof ACTIVITY_ACTIONS)[number];
  @ApiProperty({ type: String, nullable: true })
  levelCode!: string | null;
  @ApiProperty({ type: String, nullable: true })
  content!: string | null;
  @ApiProperty({ type: Number, nullable: true })
  score!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  maxScore!: number | null;
}

export class AdminDashboardDto {
  range!: DashboardRangeDto;
  learners!: DashboardLearnersDto;
  previousLearners!: DashboardLearnersDto;
  exams!: DashboardExamsDto;
  previousExams!: DashboardExamsDto;
  @ApiProperty({ type: [DashboardScoreBucketDto] })
  scoreDistribution!: DashboardScoreBucketDto[];
  @ApiProperty({ type: [DashboardSkillDto] })
  skills!: DashboardSkillDto[];
  content!: DashboardContentDto;
  operations!: DashboardOperationsDto;
  @ApiProperty({ type: [DashboardActivityDto] })
  activity!: DashboardActivityDto[];
}
