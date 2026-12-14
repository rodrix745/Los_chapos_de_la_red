// Learning admin model: lesson authoring rules and persistence (BR-09).
import { asc, eq } from 'drizzle-orm'
import { db } from '../../../settings/db.js'
import { ApiError } from '../../../middleware/errors.js'
import { learningModules, lessons } from '../schema.js'

// Picks the requested module or, when omitted, the first one by order.
export async function resolveTargetModuleId(requestedModuleId) {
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

// Walks the prerequisite chain to reject missing refs, self-references and cycles.
export async function assertValidPrerequisite(prerequisiteLessonId, selfLessonId = null) {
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

// POST /api/v1/admin/lessons: new lessons always start as DRAFT.
export async function createLesson(data) {
  const moduleId = await resolveTargetModuleId(data.module_id)
  const prerequisiteLessonId = data.prerequisite_lesson_id ?? null
  await assertValidPrerequisite(prerequisiteLessonId)

  const [created] = await db
    .insert(lessons)
    .values({
      moduleId,
      title: data.title,
      contentMarkdown: data.content_markdown,
      estimatedMinutes: data.estimated_minutes ?? 5,
      orderIndex: data.order_index ?? 0,
      prerequisiteLessonId,
      status: 'DRAFT',
    })
    .returning()
  return created
}

// PUT /api/v1/admin/lessons/:id. Row or undefined.
export async function updateLesson(id, data) {
  const [existing] = await db.select().from(lessons).where(eq(lessons.id, id))
  if (!existing) return null

  const moduleId =
    data.module_id !== undefined
      ? await resolveTargetModuleId(data.module_id)
      : existing.moduleId
  const prerequisiteLessonId = data.prerequisite_lesson_id ?? null
  await assertValidPrerequisite(prerequisiteLessonId, id)

  const [updated] = await db
    .update(lessons)
    .set({
      moduleId,
      title: data.title,
      contentMarkdown: data.content_markdown,
      estimatedMinutes: data.estimated_minutes ?? existing.estimatedMinutes,
      orderIndex: data.order_index ?? existing.orderIndex,
      prerequisiteLessonId,
    })
    .where(eq(lessons.id, id))
    .returning()
  return updated
}

// PATCH /api/v1/admin/lessons/:id/publish. Row or undefined.
export async function updateLessonStatus(id, status) {
  const [updated] = await db
    .update(lessons)
    .set({ status })
    .where(eq(lessons.id, id))
    .returning({ id: lessons.id, status: lessons.status })
  return updated
}
