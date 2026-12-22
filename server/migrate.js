// Run manually before the first hosted launch. Source opened read-only.
// Only known identifiers are used in SQL and every row value is bound.
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
if (!process.env.DATABASE_URL) throw Error('Set DATABASE_URL to a separate empty PostgreSQL database first.')
const source = process.argv[2] || process.env.DB_FILE || 'data/quizverse.sqlite'
if (!existsSync(source)) throw Error('SQLite source not found. Pass the filename after npm run migrate --')
const { all, one, run, atomic, schema, closeStorage } = await import('./storage.js')
const sqlite = new DatabaseSync(source, { readOnly: true })
const tables = [
  'admins',
  'logins',
  'quizzes',
  'quiz_settings',
  'questions',
  'question_options',
  'quiz_sessions',
  'participants',
  'participant_answers',
  'quiz_results',
  'violations',
  'invitations',
]
const ids = new Set(['admins', 'quizzes', 'questions', 'participants', 'violations'])
let phase = 'SQLite consistency check'
try {
  sqlite.exec('BEGIN')
  if (
    sqlite.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
    sqlite.prepare('PRAGMA foreign_key_check').get()
  )
    throw Error()
  if (!sqlite.prepare('SELECT 1 FROM admins WHERE id=1').get()) throw Error()
  phase = 'PostgreSQL connection or schema setup'
  await schema()
  await atomic(async () => {
    phase = 'checking destination (requires empty tables, before first launch)'
    await run('LOCK TABLE ' + tables.join(',') + ',runtime_owner IN ACCESS EXCLUSIVE MODE')
    for (const name of [...tables, 'runtime_owner'])
      if (await one('SELECT 1 FROM ' + name + ' LIMIT 1')) throw Error()
    for (const name of tables) {
      phase = 'importing ' + name
      if (
        name === 'invitations' &&
        !sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='invitations'").get()
      )
        continue
      const columns = (
        await all(
          'SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=? ORDER BY ordinal_position',
          name,
        )
      ).map((x) => x.column_name)
      if (!columns.length || columns.some((k) => !/^[a-z_]+$/.test(k))) throw Error()
      const names = columns.join(',')
      const sql = 'INSERT INTO ' + name + '(' + names + ') VALUES '
      const placeholder = '(' + columns.map(() => '?').join(',') + ')'
      let count = 0,
        batch = []
      async function flush() {
        if (!batch.length) return
        const inserted = await all(
          sql + batch.map(() => placeholder).join(',') + ' RETURNING ' + names,
          ...batch.flat(),
        )
        if (
          !isDeepStrictEqual(
            inserted.map((r) => columns.map((k) => r[k])),
            batch,
          )
        )
          throw Error('Verification failed')
        count += batch.length
        batch = []
      }
      for (const row of sqlite.prepare('SELECT ' + names + ' FROM ' + name).iterate()) {
        batch.push(columns.map((k) => row[k]))
        if (batch.length >= (['questions', 'quiz_sessions', 'quizzes'].includes(name) ? 1 : 200))
          await flush()
      }
      await flush()
      if ((await one('SELECT count(*) n FROM ' + name)).n !== count) throw Error()
      if (ids.has(name)) {
        const max = (await one('SELECT coalesce(max(id),0) AS n FROM ' + name)).n
        if (!Number.isSafeInteger(max) || max < 0) throw Error()
        await run('ALTER TABLE ' + name + ' ALTER COLUMN id RESTART WITH ' + (max + 1))
      }
      console.log('Verified', name, count)
    }
  })
  console.log('Migration committed. Log in with your existing administrator password.')
} catch (e) {
  console.error(
    'Migration stopped during ' + phase + '. Check the source, database credentials and empty destination.',
    e.code || '',
  )
  process.exitCode = 1
} finally {
  sqlite.close()
  await closeStorage()
}
