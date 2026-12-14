import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  real,
  uniqueIndex,
} from 'drizzle-orm/pg-core'
import { users } from '../users/schema.js'

export const learningPaths = pgTable('learning_paths', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('PUBLISHED'), // 'DRAFT' | 'PUBLISHED'
  orderIndex: integer('order_index').notNull().default(0),
})

export const learningModules = pgTable('modules', {
  id: serial('id').primaryKey(),
  learningPathId: integer('learning_path_id')
    .notNull()
    .references(() => learningPaths.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  orderIndex: integer('order_index').notNull().default(0),
  status: text('status').notNull().default('PUBLISHED'), // 'DRAFT' | 'PUBLISHED'
})

export const lessons = pgTable('lessons', {
  id: serial('id').primaryKey(),
  moduleId: integer('module_id')
    .notNull()
    .references(() => learningModules.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  contentMarkdown: text('content_markdown').notNull(),
  estimatedMinutes: integer('estimated_minutes').notNull().default(5),
  orderIndex: integer('order_index').notNull().default(0),
  prerequisiteLessonId: integer('prerequisite_lesson_id').references(() => lessons.id, {
    onDelete: 'set null',
  }),
  status: text('status').notNull().default('DRAFT'), // 'DRAFT' | 'PUBLISHED'
})

export const userLessonProgress = pgTable(
  'user_lesson_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('user_lesson_progress_user_lesson_idx').on(table.userId, table.lessonId)],
)

// A lesson the learner has opened. Together with user_lesson_progress it gives the
// "in progress" state (HU 3.1): started and not yet completed (RF-07).
export const userLessonStarts = pgTable(
  'user_lesson_starts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lessons.id, { onDelete: 'cascade' }),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('user_lesson_starts_user_lesson_idx').on(table.userId, table.lessonId)],
)

export const quizzes = pgTable('quizzes', {
  id: serial('id').primaryKey(),
  lessonId: integer('lesson_id')
    .notNull()
    .unique()
    .references(() => lessons.id, { onDelete: 'cascade' }),
  passingScore: integer('passing_score').notNull().default(70),
})

export const quizQuestions = pgTable('quiz_questions', {
  id: serial('id').primaryKey(),
  quizId: integer('quiz_id')
    .notNull()
    .references(() => quizzes.id, { onDelete: 'cascade' }),
  prompt: text('prompt').notNull(),
  explanation: text('explanation').notNull().default(''),
  orderIndex: integer('order_index').notNull().default(0),
})

export const quizOptions = pgTable('quiz_options', {
  id: serial('id').primaryKey(),
  questionId: integer('question_id')
    .notNull()
    .references(() => quizQuestions.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  isCorrect: boolean('is_correct').notNull().default(false),
})

export const quizAttempts = pgTable('quiz_attempts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  quizId: integer('quiz_id')
    .notNull()
    .references(() => quizzes.id, { onDelete: 'cascade' }),
  scorePercentage: real('score_percentage').notNull(),
  passed: boolean('passed').notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
})
