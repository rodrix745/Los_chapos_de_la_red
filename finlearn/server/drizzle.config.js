import { config } from 'dotenv'
import { defineConfig } from 'drizzle-kit'

config({ path: '../.env' })

export default defineConfig({
  out: './drizzle',
  schema: './modules/**/schema.js',
  dialect: 'postgresql',
  dbCredentials: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: false,
  },
})
