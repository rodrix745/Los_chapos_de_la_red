import { z } from 'zod'
import { fieldErrors } from '../../users/views/field-errors.js'
import { createLesson, updateLesson, updateLessonStatus } from '../models/admin.js'
import { adminLessonView } from '../views/learning.js'
import { ApiError } from '../../../middleware/errors.js'

function parsePositiveInt(raw, label) {
  if (!/^\d+$/.test(String(raw)) || Number(raw) <= 0) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return Number(raw)
}

const adminLessonSchema = z.object({
  title: z.string().trim().min(1),
  content_markdown: z.string().trim().min(1),
  prerequisite_lesson_id: z.number().int().positive().nullable().optional(),
  module_id: z.number().int().positive().optional(),
  estimated_minutes: z.number().int().positive().optional(),
  order_index: z.number().int().min(0).optional(),
})

// POST /api/v1/admin/lessons (BR-09)
export async function createAdminLessonController(req, res) {
  const parsed = adminLessonSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ errors: fieldErrors(parsed.error) })

  const created = await createLesson(parsed.data)
  return res.status(201).json(adminLessonView(created))
}

// PUT /api/v1/admin/lessons/:id (BR-09)
export async function updateAdminLessonController(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const parsed = adminLessonSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ errors: fieldErrors(parsed.error) })

  const updated = await updateLesson(id, parsed.data)
  if (!updated) throw new ApiError(404, 'Lesson not found')

  return res.status(200).json(adminLessonView(updated))
}

// PATCH /api/v1/admin/lessons/:id/publish (BR-09)
export async function publishAdminLessonController(req, res) {
  const id = parsePositiveInt(req.params.id, 'id')
  const status = req.body?.status
  if (typeof status !== 'string') {
    return res.status(400).json({ errors: { status: 'Status is required' } })
  }
  if (status !== 'DRAFT' && status !== 'PUBLISHED') {
    throw new ApiError(422, 'Status must be DRAFT or PUBLISHED')
  }

  const updated = await updateLessonStatus(id, status)
  if (!updated) throw new ApiError(404, 'Lesson not found')
  return res.status(200).json(updated)
}
