# FinLearn Backend (`finlearn/server`)

API REST del backend de **FinLearn** construida con Express 5, Drizzle ORM (PostgreSQL), Zod y JWT, alineada con `../docs/openapi.yaml`.

## 1. Requisitos previos

- **Node.js** 20 o superior
- **pnpm**
- **PostgreSQL** 15 o superior en ejecución

## 2. Instalación y configuración

1. Instala las dependencias:

```bash
cd finlearn/server
pnpm install
```

2. Crea tu archivo `.env` a partir de `.env.example` y ajusta las credenciales de PostgreSQL:

```bash
cp .env.example .env
```

### Variables de entorno

| Variable | Obligatoria | Valor por defecto | Descripción |
| :--- | :---: | :--- | :--- |
| `PORT` | No | `3000` | Puerto HTTP donde escucha Express. |
| `DB_HOST` | Sí | — | Host del servidor PostgreSQL. |
| `DB_PORT` | No | `5432` | Puerto de PostgreSQL. |
| `DB_USER` | Sí | — | Usuario de conexión a la base de datos. |
| `DB_PASSWORD` | Sí | — | Contraseña del usuario de PostgreSQL. |
| `DB_NAME` | Sí | — | Nombre de la base de datos. |
| `JWT_SECRET` | Sí | — | Clave secreta para firmar y verificar tokens JWT. |
| `ACCESS_TOKEN_LIFETIME` | No | `1d` | Tiempo de expiración de los tokens de sesión. |
| `AI_EXPLANATION_URL` | No | *(vacío)* | Endpoint HTTP `POST` del proveedor externo de IA para `/budgets/:budgetId/ai-explanation`. Recibe únicamente métricas agregadas en COP sin PII (**BR-37**). |
| `AI_EXPLANATION_MODEL` | No | *(vacío)* | Modelo de un proveedor compatible con OpenAI (ej. `gemini-3.5-flash-lite`). Si se define, `AI_EXPLANATION_URL` debe ser su endpoint `/chat/completions` y el servidor arma el prompt y lee la respuesta en ese formato. Si está vacío, la URL recibe el JSON anónimo tal cual y debe responder `{ summary, recommendations }`. |
| `AI_EXPLANATION_API_KEY` | No | *(vacío)* | Token Bearer opcional enviado en el encabezado `Authorization` al servicio externo de IA. Va solo en `.env`, nunca en el código. |
| `AI_EXPLANATION_TIMEOUT_MS` | No | `10000` | Tiempo máximo de espera (en milisegundos) por petición antes de activar el generador local determinista (**BR-40**). |

> **Comportamiento del fallback de IA (BR-40):** Si `AI_EXPLANATION_URL` no está configurado, responde con un código de error HTTP, devuelve un formato inválido o excede `AI_EXPLANATION_TIMEOUT_MS`, el servidor genera automáticamente una explicación local (`source: "LOCAL_FALLBACK"`, `fallback_used: true`) sin interrumpir la respuesta al usuario.

**Ejemplo con Gemini** (la API key se obtiene gratis en Google AI Studio):

```env
AI_EXPLANATION_URL=https://generativelanguage.googleapis.com/v1beta/openai/chat/completions
AI_EXPLANATION_MODEL=gemini-3.5-flash-lite
AI_EXPLANATION_API_KEY=<tu-api-key>
```

Para OpenAI: `AI_EXPLANATION_URL=https://api.openai.com/v1/chat/completions` y en `AI_EXPLANATION_MODEL` el modelo que elijas de su catálogo.

## 3. Base de datos y migraciones (Drizzle ORM)

Los esquemas viven en `modules/**/schema.js` y los archivos SQL generados se almacenan en `drizzle/`.

- **Aplicar migraciones pendientes:** al arrancar el servidor (`index.js`) o ejecutar la suite de pruebas (`pnpm test`), la función `migrateToLatest()` en `settings/db.js` ejecuta automáticamente las migraciones pendientes registradas en `drizzle/`.
- **Generar una nueva migración** tras modificar algún `schema.js`:

```bash
pnpm exec drizzle-kit generate
```

- **Aplicar migraciones manualmente** sin arrancar el servidor:

```bash
pnpm exec drizzle-kit migrate
```

## 4. Ejecución del servidor y documentación

Inicia el servidor en modo estándar:

```bash
pnpm start
```

- **Base URL de la API:** `http://localhost:3000/api/v1`
- **Documentación interactiva (Swagger UI):** `http://localhost:3000/api/docs`

## 5. Pruebas de integración

Ejecuta todas las suites de integración con Vitest y Supertest:

```bash
pnpm test
```

*(Asegúrate de que PostgreSQL esté activo y accesible con las credenciales configuradas en `.env` antes de correr `pnpm test`.)*
