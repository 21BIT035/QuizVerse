const pgTest = process.env.QUIZVERSE_TEST_DATABASE_URL || ''
if (pgTest && !/^postgres(ql)?:\/\/[^/]*@127\.0\.0\.1:\d+\/qv_test_[a-z0-9_]+$/.test(pgTest))
  throw Error('Tests require a disposable loopback database named qv_test_*')
const testEnv = {
  ...process.env,
  NODE_ENV: pgTest ? 'production' : 'test',
  RENDER: pgTest ? 'true' : '',
  DATABASE_URL: pgTest,
}
import { test } from 'node:test'
import { randomBytes } from 'node:crypto'
const firstPassword = randomBytes(20).toString('hex'),
  secondPassword = randomBytes(20).toString('hex')
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { io } from 'socket.io-client'
import { PNG } from 'pngjs'
import jsQR from 'jsqr'
import { DatabaseSync } from 'node:sqlite'
const port = 18994,
  base = 'http://127.0.0.1:' + port,
  origin = 'https://quiz.example.org',
  students = pgTest ? base : 'http://127.0.0.1:' + (port + 1)
test(
  'Admin, QR, four players, 24-client burst, anti-cheating, synchronized play, crash recovery, archived results',
  { timeout: 50000 },
  async (t) => {
    const folder = mkdtempSync(join(tmpdir(), 'qv-')),
      file = join(folder, 'test.sqlite'),
      clients = []
    let child, cookie
    async function stop() {
      for (const x of clients) x.close()
      if (child?.exitCode === null && !child.killed) {
        child.kill()
        await once(child, 'exit')
      }
    }
    t.after(async () => {
      await stop()
      rmSync(folder, { recursive: true, force: true })
    })
    async function start() {
      child = spawn(process.execPath, [pgTest ? 'server/start.js' : 'server/index.js'], {
        env: {
          ...testEnv,
          PORT: String(port),
          PUBLIC_URL: pgTest ? '' : origin,
          RENDER_EXTERNAL_URL: origin,
          STUDENT_PORT: String(port + 1),
          ADMIN_PASSWORD: firstPassword,
          DB_FILE: file,
        },
        stdio: ['ignore', 'pipe', 'inherit'],
      })
      await once(child.stdout, 'data')
    }
    async function api(path, data, status = 200, admin = true, method = data ? 'POST' : 'GET') {
      const res = await fetch(base + '/api/' + path, {
        method,
        headers: { 'content-type': 'application/json', cookie: (admin && cookie) || '' },
        body: data && JSON.stringify(data),
      })
      if (pgTest && path === 'login' && res.ok) assert.match(res.headers.get('set-cookie'), /Secure/)
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
      const b = await res.json()
      assert.equal(res.status, status, path + ' ' + JSON.stringify(b).slice(0, 180))
      return b
    }
    let code, link
    const emit = (x, event, b) => x.timeout(3000).emitWithAck(event, b)
    async function watch(role, secret, expected = true) {
      const s = io(role === 'admin' ? base : students, {
        transports: ['websocket'],
        forceNew: true,
        extraHeaders: role === 'admin' ? { cookie } : { origin },
      })
      clients.push(s)
      s.on('board', (b) => (s.board = b))
      s.on('state', (v) => (s.state = v))
      s.on('warning', (w) => (s.warning = w))
      await once(s, 'connect')
      const res = await emit(s, 'watch', { role, code, link, secret })
      assert.equal(!!res.ok, expected, JSON.stringify(res))
      return s
    }
    async function until(fn) {
      for (let i = 0; i < 150; i++) {
        if (fn()) return
        await wait(50)
      }
      assert.fail('Timeout: ' + fn)
    }
    await start()
    await api('home', null, 401)
    await api('login', { username: 'admin', password: 'bad' }, 401)
    await api('login', { username: 'admin', password: firstPassword })
    if (pgTest) {
      assert.equal((await fetch(base + '/api/home')).status, 401)
      assert.equal(
        (await fetch(base + '/api/home', { headers: { cookie, origin: 'https://else.example.org' } })).status,
        403,
      )
    }
    const item = {
      title: '2 + 2?',
      type: 'mcq',
      options: ['2', '3', '4', '5'],
      marks: 5,
      penalty: 2,
      seconds: 12,
      correct: 2,
    }
    const body = {
      title: 'Round one',
      published: true,
      total: 15,
      passing: 5,
      settings: {
        negative: true,
        reveal: false,
        score: false,
        next: true,
        public: true,
        limit: 2,
        auto: true,
      },
      questions: [item, { ...item, seconds: 1 }, { ...item, seconds: 15 }],
    }
    const { id } = await api('quiz', body)
    await api('quiz', { ...body, id, questions: [{ ...item, options: [] }] }, 400)
    assert.equal((await api('quiz/' + id)).questions.length, 3)
    code = (await api('launch/' + id, {})).code
    const invite = await api('invite/' + code)
    link = invite.url.split('/').pop()
    assert.match(link, /^[a-f0-9]{40}$/)
    assert.equal(invite.url.includes(code), false)
    const post = (path, data, site = origin) =>
      fetch(students + '/api/' + path, {
        method: 'POST',
        headers: { origin: site, 'content-type': 'application/json' },
        body: JSON.stringify(data),
      })
    if (!pgTest)
      for (const path of [
        '/login',
        '/admin',
        '/api/home',
        '/api/invite/' + code,
        '/join/' + code,
        '/api/join/' + code,
      ]) {
        const r = await fetch(students + path, { headers: { cookie } })
        assert.equal(r.status, 404, path)
      }
    for (const input of [{ code }, { link }, { link, code: 'BADCODE' }, { link: 'a'.repeat(40), code }]) {
      assert.equal((await post('access', input)).status, 403)
      assert.equal((await post('register', { ...input, name: 'Rejected', roll: '0' })).status, 403)
    }
    assert.equal((await post('access', { code, link }, 'https://other.example.org')).status, 403)
    assert.equal((await post('access', { code, link })).status, 200)
    const png = PNG.sync.read(
      Buffer.from(await (await fetch(base + '/api/qr/' + code, { headers: { cookie } })).arrayBuffer()),
    )
    assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data, origin + '/join/' + link)
    const student = (i) => ({ name: 'Student ' + i, roll: 'a00' + i, department: 'private' })
    const tickets = await Promise.all(
      [1, 2, 3, 4].map((i) => post('register', { ...student(i), code, link }).then((r) => r.json())),
    )
    await api('register', { link, code, name: 'repeat', roll: ' A001 ' }, 409)
    let admin = await watch('admin'),
      board = await watch('public')
    let [a, b, c, d] = await Promise.all(tickets.map((x) => watch('student', x.secret)))
    await watch('student', 'forged', false)
    assert.equal((await emit(a, 'control', { action: 'start' })).status, 403)
    assert.equal((await emit(a, 'answer', { choice: 2, idx: 0 })).ok, undefined)
    const control = async (action, args = {}) =>
      assert.ok((await emit(admin, 'control', { action, ...args })).ok, action)
    await control('start')
    await api('register', { ...student(5), link, code }, 409)
    await until(() => a.state.state === 'running' && d.state.state === 'running')
    assert.equal(new Set([a, b, c, d].map((x) => x.state.deadline)).size, 1)
    assert.equal(a.state.question.correct, undefined)
    assert.equal(a.state.score, undefined)
    const ans = (s, choice, idx = 0) => emit(s, 'answer', { choice, idx, points: 99999, correct: true })
    assert.ok((await ans(a, 2)).ok)
    assert.ok((await ans(a, 1)).error)
    assert.ok((await ans(b, 1)).ok)
    await until(() => board.board.rows[0].score === 5 && board.board.rows.at(-1).score === -2)
    assert.ok(!JSON.stringify(board.board).includes('private'))
    assert.ok(board.board.rows.every((p) => !p.roll.startsWith('A')))
    await emit(d, 'violation', { type: 'copy' })
    assert.equal(d.warning.n, 1)
    await emit(d, 'violation', { type: 'paste' })
    await until(() => d.state.dq)
    assert.ok((await ans(d, 2)).error)
    await control('pause')
    const remaining = a.state.remaining
    await wait(300)
    assert.ok((await ans(c, 2)).error)
    await control('resume')
    await until(() => c.state.state === 'running')
    assert.ok(Math.abs(c.state.remaining - remaining) < 120)
    a.close()
    a = await watch('student', tickets[0].secret)
    assert.equal(a.state.choice, 2)
    await control('next', { idx: 0 })
    await until(() => a.state.idx === 2)
    await wait(1150)
    await stop()
    await start()
    admin = await watch('admin')
    a = await watch('student', tickets[0].secret)
    assert.equal(a.state.state, 'paused')
    assert.equal(a.state.idx, 2)
    await control('resume')
    assert.ok((await ans(a, 2, 2)).ok)
    await control('end')
    await until(() => a.state.state === 'ended')
    assert.equal(a.state.review, undefined)
    assert.equal(a.state.result.score, 10)
    assert.equal(a.state.result.unanswered, 1)
    assert.ok((await emit(admin, 'control', { action: 'end' })).error)
    const report = await api('report/' + code)
    assert.equal(report.rows[0].score, 10)
    assert.equal(report.rows[0].rank, 1)
    assert.equal(report.rows.at(-1).dq, 1)
    assert.equal(report.violations.length, 2)
    assert.equal(report.answers.length, 9)
    const summary = await api('home')
    assert.equal(summary.stats.best, 10)
    await api('quiz/' + id, {}, 200, true, 'DELETE')
    await stop()
    await start()
    assert.equal((await api('report/' + code)).rows[0].score, 10)
    if (!pgTest) {
      const db = new DatabaseSync(file)
      assert.equal(db.prepare('SELECT count(*) n FROM quiz_results').get().n, 4)
      db.close()
    }
    const privateQuiz = await api('quiz', { ...body, settings: { public: false, reveal: true } })
    code = (await api('launch/' + privateQuiz.id, {})).code
    assert.equal((await post('access', { code, link })).status, 403)
    link = (await api('invite/' + code)).url.split('/').pop()
    await watch('public', null, false)
    admin = await watch('admin')
    await api('register', { link, code, ...student(1) })
    await until(() => admin.board.rows.length)
    await control('dq', { id: admin.board.rows[0].id })
    await control('end')
    // Check registration and answers arriving concurrently from independent sockets.
    code = (await api('launch/' + privateQuiz.id, {})).code
    link = (await api('invite/' + code)).url.split('/').pop()
    admin = await watch('admin')
    const batch = await Promise.all(
      Array.from({ length: 24 }, (_, i) => api('register', { link, code, ...student(50 + i) }, 200, false)),
    )
    const group = await Promise.all(batch.map((t) => watch('student', t.secret)))
    await until(() => admin.board.rows.length === 24)
    await control('start')
    await until(() => group.every((s) => s.state.state === 'running'))
    const receipts = await Promise.all(group.map((s, i) => ans(s, i % 4)))
    assert.ok(receipts.every((r) => r.ok))
    await control('end')
    const finished = await api('report/' + code)
    assert.equal(finished.rows.length, 24)
    assert.equal(finished.answers.length, 24)
    assert.equal(finished.rows.filter((x) => x.score === 5).length, 6)
    await api('password', { current: firstPassword, password: secondPassword })
    await api('home', null, 401)
    await api('login', { username: 'admin', password: secondPassword })
    await api('logout', {})
    await api('home', null, 401)
  },
)
