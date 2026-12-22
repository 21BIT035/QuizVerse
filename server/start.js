import { existsSync } from 'node:fs'
// Render injects environment variables. A private .env is optional for local runs.
if (!process.env.RENDER && existsSync('.env')) process.loadEnvFile('.env')
try {
  await import('./index.js')
} catch (error) {
  // Avoid logging connection strings, credentials and SQL parameters.
  const known =
    error.status === 400 ||
    /^(Set DATABASE_URL|Invalid DATABASE_URL|Use a PostgreSQL|Set ADMIN_PASSWORD|Set PUBLIC_URL|PUBLIC_URL must)/.test(
      error.message,
    )
  console.error(
    'Startup failed.',
    known ? error.message : 'Check DATABASE_URL, PostgreSQL access, TLS and schema permissions.',
    error.code || '',
  )
  process.exit(1)
}
