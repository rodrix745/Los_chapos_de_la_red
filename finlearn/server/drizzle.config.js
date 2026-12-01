import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  out: './drizzle',
  schema: './modules/**/schema.js',
  dialect: 'postgresql',
})
