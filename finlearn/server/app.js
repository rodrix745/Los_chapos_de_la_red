import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yamljs'
import { register } from './modules/users/controllers/register.js'
import { login } from './modules/users/controllers/login.js'
import { profile } from './modules/users/controllers/profile.js'
import { updateProfile, changePassword } from './modules/users/controllers/profile-update.js'
import { requestPasswordReset, confirmPasswordReset } from './modules/users/controllers/password-reset.js'
import {
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from './modules/users/controllers/admin.js'
import { learningRouter } from './modules/learning/routes.js'
import { budgetRouter } from './modules/budgets/routes.js'
import { gamificationRouter } from './modules/gamification/routes.js'
import { simulationRouter } from './modules/simulations/routes.js'
import { requireAuth, requireRole } from './middleware/auth.js'
import { pool } from "./settings/db.js"
import { errorHandler, notFound } from './middleware/errors.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const localSpecPath = path.resolve(__dirname, './openapi.yaml')
const docsSpecPath = path.resolve(__dirname, '../docs/openapi.yaml')
const specPath = [localSpecPath, docsSpecPath].find((p) => fs.existsSync(p))
const openapiDocument = specPath ? YAML.load(specPath) : null
if (!openapiDocument) {
  console.warn('OpenAPI spec no encontrada; /api/docs deshabilitado')
}

export function createApp() {
  const app = express()

  app.use((req, res, next) => {
    const origin = req.headers.origin
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*')
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204)
    }
    return next()
  })

  app.use(express.json())
  if (openapiDocument) {
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiDocument))
  }

  app.get('/', (req, res) => {
    res.status(200).json({
      service: 'FinLearn API',
      status: 'ok',
      docs: openapiDocument ? '/api/docs' : null,
      base_url: '/api/v1',
    })
  })

  const v1 = express.Router()
  v1.post('/auth/register', register)
  v1.post('/auth/login', login)
  v1.post('/auth/password-reset/request', requestPasswordReset)
  v1.post('/auth/password-reset/confirm', confirmPasswordReset)

  v1.get('/users/me', requireAuth, profile)
  v1.patch('/users/me', requireAuth, updateProfile)
  v1.patch('/users/me/password', requireAuth, changePassword)

  v1.get('/admin/users', requireAuth, requireRole('admin'), listAdminUsers)
  v1.patch('/admin/users/:userId/role', requireAuth, requireRole('admin'), updateAdminUserRole)
  v1.patch('/admin/users/:userId/status', requireAuth, requireRole('admin'), updateAdminUserStatus)

  v1.use(learningRouter)
  v1.use(budgetRouter)
  v1.use(gamificationRouter)
  v1.get('/users/me/active-simulation', requireAuth, async (req, res) => {
    const { rows } = await pool.query(
      "SELECT id FROM simulations WHERE user_id = $1 AND status = 'IN_PROGRESS' ORDER BY id DESC LIMIT 1",
      [req.user.id],
    )
    res.json({ id: rows[0]?.id ?? null })
  })
  v1.use(simulationRouter)

  app.use('/api/v1', v1)

  // notFound forwards to errorHandler: keep this order.
  app.use(notFound)
  app.use(errorHandler)

  return app
}
