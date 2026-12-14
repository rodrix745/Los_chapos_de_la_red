import express from '../server/node_modules/express/index.js'
import { createApp } from '../server/app.js'
import { pool, migrateToLatest } from '../server/settings/db.js'
import { env } from '../server/settings/env.js'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'

await migrateToLatest()
const app = express()
app.disable('x-powered-by')
const dist = fileURLToPath(new URL('../client/dist/', import.meta.url))
app.get('/healthz',async (_,res) => {
  await pool.query('SELECT 1')
  res.json({ status: 'ok' })
})
app.use(express.static(dist))
app.get(/^(?!\/api(?:\/|$)).*/, (_,res) => res.sendFile('index.html',{root:dist}))
app.use(createApp())

// Bootstrap sample data over a loopback-only listener before first public access.
const local = app.listen(0,'127.0.0.1')
await once(local,'listening')
let token
async function api(path, body) {
  const response = await fetch('http://127.0.0.1:'+local.address().port+'/api/v1'+path,{
    method: body ? 'POST' : 'GET',
    headers:{'content-type':'application/json',...(token ? {authorization:'Bearer '+token}:{})},
    body:body ? JSON.stringify(body) : undefined
  })
  if(!response.ok) throw new Error(path+' returned '+response.status)
  return response.json()
}
const email = 'demo@finlearn.example'
await pool.query('CREATE TABLE IF NOT EXISTS finlearn_demo_setup (version integer PRIMARY KEY)')
if(process.env.DEMO_PASSWORD && !(await pool.query('SELECT 1 FROM finlearn_demo_setup WHERE version=1')).rowCount) {
  const credentials = {email,password:process.env.DEMO_PASSWORD}
  if (!(await pool.query('SELECT 1 FROM users WHERE email=$1',[email])).rowCount) {
    await api('/auth/register',{...credentials,nickname:'Valentina Demo'})
  }
  const session = await api('/auth/login',credentials)
  token=session.token
  const uid=session.user.id
  const paths=await api('/learning-paths')
  const lessons=await api('/modules/'+paths[0].modules[0].id+'/lessons')
  for(const lesson of lessons.slice(0,2)) {
    const detail=await api('/lessons/'+lesson.id)
    if(!detail.is_completed) await api('/lessons/'+lesson.id+'/complete',{})
    if(detail.has_quiz) {
      const quiz=await api('/lessons/'+lesson.id+'/quiz')
      if(!(await pool.query('SELECT 1 FROM quiz_attempts WHERE user_id=$1 AND quiz_id=$2',[uid,quiz.id])).rowCount) {
        const answers=[]
        for(const q of quiz.questions) {
          const {rows}=await pool.query('SELECT id FROM quiz_options WHERE question_id=$1 AND is_correct LIMIT 1',[q.id])
          answers.push({question_id:q.id,selected_option_id:rows[0].id})
        }
        await api('/quizzes/'+quiz.id+'/attempts',{answers})
      }
    }
  }
  const categories=await api('/expense-categories')
  const rules=await api('/distribution-rules')
  const existing=await api('/budgets')
  for(const [month,rent] of [['2026-10',950000],['2026-11',1700000]]) {
    if(existing.some(b=>b.month===month)) continue
    const fixed_expenses=[['Arriendo',rent],['Transporte',195000],['Servicios',180000],['Entretenimiento',220000]].map(([name,amount_cop])=>({category_id:categories.find(c=>c.name.includes(name)).id,name,amount_cop}))
    await api('/budgets',{month,monthly_income_cop:3200000,distribution_rule_id:rules[0].id,savings_goal_cop:500000,fixed_expenses})
  }
  const scenario=(await api('/simulations/scenarios'))[0]
  if(!(await pool.query('SELECT 1 FROM simulations WHERE user_id=$1',[uid])).rowCount) {
    let sim=await api('/simulations',{scenario_id:scenario.id})
    for(let day=1;day<=3;day++) {
      const result=await api('/simulations/'+sim.simulation_id+'/decisions',{day,decision_id:sim.available_decisions[0].id})
      sim=result.updated_state
    }
  }
  const stats=await api('/users/me/gamification')
  console.log('Demo verified',stats.total_xp,'XP, budgets:',(await api('/budgets')).length)
  await pool.query('INSERT INTO finlearn_demo_setup VALUES (1) ON CONFLICT DO NOTHING')
}
local.close()
app.listen(env.PORT,'0.0.0.0',()=>console.log('FinLearn ready'))
