import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import swaggerUi from 'swagger-ui-express'
import YAML from 'yamljs'
import { register } from './modules/users/register.js'
import { login } from './modules/users/login.js'
import { profile } from './modules/users/profile.js'
import { requireAuth } from './middleware/auth.js'
import { errorHandler, notFound } from './middleware/errors.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const openapiDocument = YAML.load(path.resolve(__dirname, '../docs/openapi-mvp.yaml'))
export function createApp() {
  const app = express()
  app.use(express.json())
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiDocument))

  // Router v1 alineado con openapi.yaml
  const v1 = express.Router()
  v1.post('/auth/register', register)
  v1.post('/auth/login', login)
  v1.get('/users/me', requireAuth, profile)

  app.use('/api/v1', v1)

  // notFound forwards to errorHandler: keep this order.
  app.use(notFound)
  app.use(errorHandler)

  return app
}
