import './settings/env.js'
import fs from 'node:fs'
import bcrypt from 'bcrypt'
import { and, eq } from 'drizzle-orm'
import { db, pool, migrateToLatest } from './settings/db.js'
import { users } from './modules/users/schema.js'
import { learningPaths, learningModules, lessons } from './modules/learning/schema.js'
import { distributionRules, expenseCategories } from './modules/budgets/schema.js'
import { badges } from './modules/gamification/schema.js'
import { simulationScenarios } from './modules/simulations/schema.js'

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@finlearn.co'
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin1234!'
const LEARNER_EMAIL = process.env.SEED_LEARNER_EMAIL || 'aprendiz@finlearn.co'
const LEARNER_PASSWORD = process.env.SEED_LEARNER_PASSWORD || 'Aprendiz1234!'

async function seedUsers() {
  const accounts = [
    {
      email: ADMIN_EMAIL,
      nickname: 'Admin FinLearn',
      password: ADMIN_PASSWORD,
      role: 'admin',
    },
    {
      email: LEARNER_EMAIL,
      nickname: 'Camila Estudiante',
      password: LEARNER_PASSWORD,
      role: 'player',
    },
  ]

  let inserted = 0
  for (const acc of accounts) {
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, acc.email))

    if (!existing) {
      const passwordHash = await bcrypt.hash(acc.password, 10)
      await db
        .insert(users)
        .values({
          email: acc.email,
          nickname: acc.nickname,
          password: passwordHash,
          role: acc.role,
          isActive: true,
        })
        .onConflictDoNothing()
      inserted += 1
    }
  }
  return inserted
}

async function seedLearningContent() {
  const pathTitle = 'Finanzas Personales desde Cero'
  let [path] = await db
    .select()
    .from(learningPaths)
    .where(eq(learningPaths.title, pathTitle))

  let createdPaths = 0
  let createdModules = 0
  let createdLessons = 0

  if (!path) {
    ;[path] = await db
      .insert(learningPaths)
      .values({
        title: pathTitle,
        description: 'Domina tu presupuesto en pesos colombianos, el ahorro preventivo y el uso responsable del crédito.',
        status: 'PUBLISHED',
        orderIndex: 1,
      })
      .returning()
    createdPaths += 1
  }

  const modulesData = [
    {
      title: 'Módulo 1: Fundamentos del Presupuesto en COP',
      description: 'Aprende a clasificar tus ingresos y gastos mensuales sin perder liquidez.',
      orderIndex: 1,
      lessons: [
        {
          title: 'Ingresos netos vs. gastos fijos y variables',
          orderIndex: 1,
          contentMarkdown:
            '# Ingresos netos vs. gastos fijos y variables\n\n' +
            'Antes de distribuir tu dinero en COP, identifica tu **ingreso neto mensual** (después de descuentos de salud y pensión).\n\n' +
            '- **Gastos fijos:** arriendo, servicios públicos, transporte básico y alimentación esencial.\n' +
            '- **Gastos variables:** entretenimiento, domicilios y compras no recurrentes.',
        },
        {
          title: 'Cómo aplicar la regla 50/30/20 en Colombia',
          orderIndex: 2,
          contentMarkdown:
            '# Regla 50/30/20 aplicada\n\n' +
            'Divide tu ingreso mensual en tres categorías claras:\n\n' +
            '1. **50 % Necesidades (`NEEDS`):** compromisos indispensables para vivir y trabajar.\n' +
            '2. **30 % Deseos (`WANTS`):** estilo de vida, salidas y suscripciones.\n' +
            '3. **20 % Ahorro (`SAVINGS`):** fondo de emergencia y metas financieras.',
        },
      ],
    },
    {
      title: 'Módulo 2: Fondo de Emergencia y Deuda Inteligente',
      description: 'Protégete frente a imprevistos sin recurrir a créditos de alto interés.',
      orderIndex: 2,
      lessons: [
        {
          title: 'Construyendo tu fondo de emergencia paso a paso',
          orderIndex: 1,
          contentMarkdown:
            '# Tu primer colchón financiero\n\n' +
            'Un fondo de emergencia cubre entre **3 y 6 meses** de tus gastos esenciales (`NEEDS`).\n\n' +
            'Empieza automatizando una transferencia apenas recibas tu quincena o salario mensual.',
        },
        {
          title: 'Interés compuesto y costo real de las compras a cuotas',
          orderIndex: 2,
          contentMarkdown:
            '# El costo real del crédito\n\n' +
            'Diferir gastos cotidianos a varias cuotas con tarjeta de crédito reduce tu flujo de caja futuro por los intereses corrientes.\n\n' +
            'Reserva el crédito únicamente para activos productivos o emergencias planificadas.',
        },
      ],
    },
  ]

  for (const modSpec of modulesData) {
    let [mod] = await db
      .select()
      .from(learningModules)
      .where(
        and(
          eq(learningModules.learningPathId, path.id),
          eq(learningModules.title, modSpec.title),
        ),
      )

    if (!mod) {
      ;[mod] = await db
        .insert(learningModules)
        .values({
          learningPathId: path.id,
          title: modSpec.title,
          description: modSpec.description,
          status: 'PUBLISHED',
          orderIndex: modSpec.orderIndex,
        })
        .returning()
      createdModules += 1
    }

    for (const lessonSpec of modSpec.lessons) {
      const [existingLesson] = await db
        .select({ id: lessons.id })
        .from(lessons)
        .where(
          and(
            eq(lessons.moduleId, mod.id),
            eq(lessons.title, lessonSpec.title),
          ),
        )

      if (!existingLesson) {
        await db.insert(lessons).values({
          moduleId: mod.id,
          title: lessonSpec.title,
          contentMarkdown: lessonSpec.contentMarkdown,
          status: 'PUBLISHED',
          orderIndex: lessonSpec.orderIndex,
        })
        createdLessons += 1
      }
    }
  }

  return { createdPaths, createdModules, createdLessons }
}

async function seedDistributionRules() {
  const rules = [
    { name: '50/30/20 Clásica', needsPct: 50, wantsPct: 30, savingsPct: 20 },
    { name: '60/20/20 Esenciales', needsPct: 60, wantsPct: 20, savingsPct: 20 },
    { name: '70/20/10 Ahorro Inicial', needsPct: 70, wantsPct: 20, savingsPct: 10 },
  ]

  let inserted = 0
  for (const rule of rules) {
    const [existing] = await db
      .select({ id: distributionRules.id })
      .from(distributionRules)
      .where(eq(distributionRules.name, rule.name))

    if (!existing) {
      await db.insert(distributionRules).values({
        name: rule.name,
        needsPct: rule.needsPct,
        wantsPct: rule.wantsPct,
        savingsPct: rule.savingsPct,
        status: 'PUBLISHED',
      })
      inserted += 1
    }
  }
  return inserted
}

async function seedExpenseCategories() {
  const categories = [
    { name: 'Vivienda y Arriendo', bucket: 'NEEDS' },
    { name: 'Servicios Públicos', bucket: 'NEEDS' },
    { name: 'Alimentación Básica', bucket: 'NEEDS' },
    { name: 'Transporte', bucket: 'NEEDS' },
    { name: 'Salud', bucket: 'NEEDS' },
    { name: 'Restaurantes y Domicilios', bucket: 'WANTS' },
    { name: 'Entretenimiento y Streaming', bucket: 'WANTS' },
    { name: 'Compras Personales', bucket: 'WANTS' },
    { name: 'Fondo de Emergencia', bucket: 'SAVINGS' },
    { name: 'Ahorro Programado e Inversión', bucket: 'SAVINGS' },
  ]

  let inserted = 0
  for (const cat of categories) {
    const [existing] = await db
      .select({ id: expenseCategories.id })
      .from(expenseCategories)
      .where(
        and(
          eq(expenseCategories.name, cat.name),
          eq(expenseCategories.bucket, cat.bucket),
        ),
      )

    if (!existing) {
      await db.insert(expenseCategories).values(cat)
      inserted += 1
    }
  }
  return inserted
}

async function seedBadges() {
  const defaultBadges = [
    {
      code: 'FIRST_LESSON',
      name: 'Primera Lección',
      description: 'Completa tu primera microlección financiera.',
      xpReward: 25,
    },
    {
      code: 'FIRST_QUIZ',
      name: 'Primer Quiz Aprobado',
      description: 'Aprueba tu primer cuestionario de evaluación.',
      xpReward: 25,
    },
    {
      code: 'FIRST_BUDGET',
      name: 'Primer Presupuesto',
      description: 'Crea tu primer plan de presupuesto mensual en COP.',
      xpReward: 50,
    },
    {
      code: 'CONSISTENT_LEARNER',
      name: 'Racha de 3 Días',
      description: 'Mantén actividad financiera durante 3 días consecutivos.',
      xpReward: 50,
    },
  ]

  const inserted = await db
    .insert(badges)
    .values(defaultBadges)
    .onConflictDoNothing()
    .returning({ id: badges.id })

  return inserted.length
}

async function seedSimulationScenarios() {
  const scenarios = [
    {
      title: 'Primer Empleo en Bogotá',
      description: 'Administra tu primer salario neto de 2.400.000 COP cubriendo arriendo, transporte y ahorro.',
      difficulty: 'BEGINNER',
      initialBalanceCop: 600000,
      monthlyIncomeCop: 2400000,
      fixedExpensesCop: 1200000,
      status: 'PUBLISHED',
      daysConfigJson: [],
    },
    {
      title: 'Independiente con Ingresos Variables',
      description: 'Equilibra flujo de caja y reservas ante gastos imprevistos durante 30 días.',
      difficulty: 'INTERMEDIATE',
      initialBalanceCop: 1200000,
      monthlyIncomeCop: 3500000,
      fixedExpensesCop: 1950000,
      status: 'PUBLISHED',
      daysConfigJson: [],
    },
    {
      title: 'Control de Deuda y Fondo de Emergencia',
      description: 'Evita el sobreendeudamiento con margen ajustado y construye liquidez positiva en 30 días.',
      difficulty: 'ADVANCED',
      initialBalanceCop: 450000,
      monthlyIncomeCop: 2800000,
      fixedExpensesCop: 1850000,
      status: 'PUBLISHED',
      daysConfigJson: [],
    },
  ]

  let inserted = 0
  for (const sc of scenarios) {
    const [existing] = await db
      .select({ id: simulationScenarios.id })
      .from(simulationScenarios)
      .where(eq(simulationScenarios.title, sc.title))

    if (!existing) {
      await db.insert(simulationScenarios).values(sc)
      inserted += 1
    }
  }
  return inserted
}

async function main() {
  await migrateToLatest()

  const newUsers = await seedUsers()
  const learningSummary = await seedLearningContent()
  const newRules = await seedDistributionRules()
  const newCategories = await seedExpenseCategories()
  const newBadges = await seedBadges()
  const newScenarios = await seedSimulationScenarios()

  console.log('Seed completado exitosamente:')
  console.log(`- Usuarios nuevos: ${newUsers} (Admin: ${ADMIN_EMAIL} | Aprendiz: ${LEARNER_EMAIL})`)
  console.log(
    `- Aprendizaje nuevo: ${learningSummary.createdPaths} rutas, ${learningSummary.createdModules} módulos, ${learningSummary.createdLessons} lecciones`,
  )
  console.log(`- Reglas de distribución nuevas: ${newRules}`)
  console.log(`- Categorías de gasto nuevas: ${newCategories}`)
  console.log(`- Insignias nuevas: ${newBadges}`)
  console.log(`- Escenarios de simulación nuevos: ${newScenarios}`)
}

main()
  .catch((err) => {
    console.error('Error ejecutando seed.js:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await pool.end()
  })
