import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yamljs'
import { register } from './modules/users/register.js'
import { login } from './modules/users/login.js'
import { profile } from './modules/users/profile.js'
import { updateProfile, changePassword } from './modules/users/profile-update.js'
import { requestPasswordReset, confirmPasswordReset } from './modules/users/password-reset.js'
import {
  listAdminUsers,
  updateAdminUserRole,
  updateAdminUserStatus,
} from './modules/users/admin-handlers.js'
import { learningRouter } from './modules/learning/routes.js'
import { budgetRouter } from './modules/budgets/routes.js'
import { gamificationRouter } from './modules/gamification/routes.js'
import { simulationRouter } from './modules/simulations/routes.js'
import { requireAuth, requireRole } from './middleware/auth.js'
import { errorHandler, notFound } from './middleware/errors.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const openapiDocument = YAML.load(path.resolve(__dirname, '../docs/openapi.yaml'))

export function createApp() {
  const app = express()
  app.use(express.json())
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiDocument))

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
  v1.use(simulationRouter)

  app.use('/api/v1', v1)

  // notFound forwards to errorHandler: keep this order.
  app.use(notFound)
  app.use(errorHandler)

  return app
}
