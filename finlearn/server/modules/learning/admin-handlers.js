import { z } from 'zod'
import { asc, eq } from 'drizzle-orm'
import { db } from '../../settings/db.js'
import { ApiError } from '../../middleware/errors.js'
import { fieldErrors } from '../users/field-errors.js'
import { learningModules, lessons } from './schema.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

function formatLesson(row) {
  return {
    id: row.id,
    module_id: row.moduleId,
    title: row.title,
    content_markdown: row.contentMarkdown,
    estimated_minutes: row.estimatedMinutes,
    order_index: row.orderIndex,
    prerequisite_lesson_id: row.prerequisiteLessonId,
    status: row.status,
  }
}

async function resolveTargetModuleId(requestedModuleId) {
  if (requestedModuleId !== undefined) {
    const [mod] = await db
      .select({ id: learningModules.id })
      .from(learningModules)
      .where(eq(learningModules.id, requestedModuleId))
    if (!mod) throw new ApiError(422, 'Target module does not exist')
    return mod.id
  }

  const [defaultMod] = await db
    .select({ id: learningModules.id })
    .from(learningModules)
    .orderBy(asc(learningModules.orderIndex), asc(learningModules.id))
    .limit(1)
  if (!defaultMod) throw new ApiError(422, 'No module available to attach the lesson')
  return defaultMod.id
}

async function assertValidPrerequisite(prerequisiteLessonId, selfLessonId = null) {
  if (!prerequisiteLessonId) return
  if (selfLessonId !== null && prerequisiteLessonId === selfLessonId) {
    throw new ApiError(422, 'A lesson cannot be its own prerequisite')
  }

  const visited = new Set()
  let currentId = prerequisiteLessonId
  while (currentId) {
    const [row] = await db
      .select({ id: lessons.id, prerequisiteLessonId: lessons.prerequisiteLessonId })
      .from(lessons)
      .where(eq(lessons.id, currentId))

    if (!row) {
      if (currentId === prerequisiteLessonId) {
        throw new ApiError(422, 'Prerequisite lesson does not exist')
      }
      break
    }
    if (selfLessonId !== null && row.prerequisiteLessonId === selfLessonId) {
      throw new ApiError(422, 'Circular prerequisite dependency detected')
    }
    if (visited.has(row.id)) break
    visited.add(row.id)
    currentId = row.prerequisiteLessonId
  }
}

const adminLessonSchema = z.object({
  title: z.string().trim().min(1),
  content_markdown: z.string().trim().min(1),
  prerequisite_lesson_id: z.number().int().positive().nullable().optional(),
  module_id: z.number().int().positive().optional(),
  estimated_minutes: z.number().int().positive().optional(),
  order_index: z.number().int().min(0).optional(),
})

export async function createAdminLesson(req, res) {
  const parsed = adminLessonSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ errors: fieldErrors(parsed.error) })

  const moduleId = await resolveTargetModuleId(parsed.data.module_id)
  const prerequisiteLessonId = parsed.data.prerequisite_lesson_id ?? null
  await assertValidPrerequisite(prerequisiteLessonId)

  const [created] = await db
    .insert(lessons)
    .values({
      moduleId,
      title: parsed.data.title,
      contentMarkdown: parsed.data.content_markdown,
      estimatedMinutes: parsed.data.estimated_minutes ?? 5,
      orderIndex: parsed.data.order_index ?? 0,
      prerequisiteLessonId,
      status: 'DRAFT',
    })
    .returning()

  return res.status(201).json(formatLesson(created))
}

export async function updateAdminLesson(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const parsed = adminLessonSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ errors: fieldErrors(parsed.error) })

  const [existing] = await db.select().from(lessons).where(eq(lessons.id, id))
  if (!existing) throw new ApiError(404, 'Lesson not found')

  const moduleId =
    parsed.data.module_id !== undefined
      ? await resolveTargetModuleId(parsed.data.module_id)
      : existing.moduleId
  const prerequisiteLessonId = parsed.data.prerequisite_lesson_id ?? null
  await assertValidPrerequisite(prerequisiteLessonId, id)

  const [updated] = await db
    .update(lessons)
    .set({
      moduleId,
      title: parsed.data.title,
      contentMarkdown: parsed.data.content_markdown,
      estimatedMinutes: parsed.data.estimated_minutes ?? existing.estimatedMinutes,
      orderIndex: parsed.data.order_index ?? existing.orderIndex,
      prerequisiteLessonId,
    })
    .where(eq(lessons.id, id))
    .returning()

  return res.status(200).json(formatLesson(updated))
}

export async function publishAdminLesson(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const status = req.body?.status
  if (typeof status !== 'string') {
    return res.status(400).json({ errors: { status: 'Status is required' } })
  }
  if (status !== 'DRAFT' && status !== 'PUBLISHED') {
    throw new ApiError(422, 'Status must be DRAFT or PUBLISHED')
  }

  const [updated] = await db
    .update(lessons)
    .set({ status })
    .where(eq(lessons.id, id))
    .returning({ id: lessons.id, status: lessons.status })

  if (!updated) throw new ApiError(404, 'Lesson not found')
  return res.status(200).json(updated)
}
