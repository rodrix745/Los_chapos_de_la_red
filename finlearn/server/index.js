import { env } from './settings/env.js'
import { migrateToLatest } from './settings/db.js'
import { createApp } from './app.js'

await migrateToLatest()

const app = createApp()
app.listen(env.PORT, '0.0.0.0', () => {
  console.log(`FinLearn backend listening on http://0.0.0.0:${env.PORT}`)
})
