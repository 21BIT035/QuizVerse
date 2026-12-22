// SQL is shared between local SQLite and hosted PostgreSQL. Never silently
// fall back to an ephemeral database on the hosted service.
import { AsyncLocalStorage } from 'node:async_hooks'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import pg from 'pg'
export const hosted = !!process.env.RENDER || process.env.NODE_ENV === 'production'
export const postgres = !!process.env.DATABASE_URL
if (hosted && !postgres) throw Error('Set DATABASE_URL to your external PostgreSQL connection URL.')
const scope = new AsyncLocalStorage()
let pool, db
if (postgres) {
  let url
  try {
    url = new URL(process.env.DATABASE_URL)
  } catch {
    throw Error('Invalid DATABASE_URL format')
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.pathname.slice(1))
    throw Error('Use a PostgreSQL connection URL with a database name.')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  // Construct an explicit TLS configuration so URL options cannot disable
  // certificate validation. Loopback is for local development/tests only.
  pg.types.setTypeParser(20, Number)
  pg.types.setTypeParser(1700, Number)
  pool = new pg.Pool({
    host: url.hostname,
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: local ? false : { rejectUnauthorized: true, servername: url.hostname },
    enableChannelBinding: true,
    max: 6,
    idleTimeoutMillis: 15000,
    connectionTimeoutMillis: 15000,
    statement_timeout: 30000,
    application_name: 'quizverse',
  })
  pool.on('error', (e) => console.error('Database connection closed', e.code || 'Unavailable'))
} else {
  const file = process.env.DB_FILE || 'data/quizverse.sqlite'
  mkdirSync(dirname(file), { recursive: true })
  db = new DatabaseSync(file)
}
export async function schema() {
  const ddl = readFileSync(new URL(postgres ? 'postgres.sql' : 'sqlite.sql', import.meta.url), 'utf8')
  if (postgres) await pool.query(ddl)
  else db.exec(ddl)
}
async function query(sql, args, write = false) {
  if (!postgres) {
    const stmt = db.prepare(sql)
    return write ? stmt.run(...args) : stmt.all(...args)
  }
  let i = 0
  const res = await (scope.getStore() || pool).query(
    sql.replace(/\?/g, () => '$' + ++i),
    args,
  )
  return write ? { changes: res.rowCount } : res.rows
}
export const all = (sql, ...args) => query(sql, args)
export const one = async (sql, ...args) => (await all(sql, ...args))[0]
export const run = (sql, ...args) => query(sql, args, true)
export async function atomic(fn) {
  if (scope.getStore()) return fn()
  if (!postgres) {
    // SQLite routines only await local synchronous statements (microtasks).
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = await scope.run(db, fn)
      db.exec('COMMIT')
      return value
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await scope.run(client, fn)
    await client.query('COMMIT')
    return result
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    client.release()
  }
}
export async function closeStorage() {
  if (pool) await pool.end()
  else db.close()
}
