import { hosted, closeStorage } from './storage.js'
import { ordered, deleteSession } from './arena.js'
import { isIP } from 'node:net'
import { openGateway, publicOrigin, tunnelStatus } from './internet.js'
import { invitation, verifyInvite } from './db.js'
import express from 'express'
import { createServer } from 'node:http'

import { resolve } from 'node:path'
import { Server } from 'socket.io'
import bcrypt from 'bcrypt'
import QRCode from 'qrcode'
import { all, one, run, atomic, hash, token, check, str, quiz, save, num } from './db.js'
import { room, info, launch, report, join, connect } from './arena.js'
const app = express(),
  server = createServer(app),
  port = Number(process.env.PORT || 3000)
const studentPort = Number(process.env.STUDENT_PORT || port + 1)
// Both listeners share the same Engine.IO rooms. Mark requests by listener,
// never by headers a remote client could supply.
const studentSide = Symbol('student listener')
const gateway = createServer((req, res) => {
  req[studentSide] = true
  server.emit('request', req, res)
})
gateway.on('upgrade', (req, socket, head) => {
  req[studentSide] = true
  server.emit('upgrade', req, socket, head)
})
if (hosted) {
  app.set('trust proxy', 1)
  openGateway(studentPort, true)
}
function same(req) {
  if (hosted) return !req.headers.origin || req.headers.origin === publicOrigin
  const origin = req.headers.origin
  if (req[studentSide]) return !!publicOrigin && (!origin || origin === publicOrigin)
  return (
    ['127.0.0.1:' + port, 'localhost:' + port].includes(req.headers.host) &&
    (!origin || origin === 'http://' + req.headers.host)
  )
}
const io = new Server(server, {
  maxHttpBufferSize: 8192,
  allowRequest: (req, cb) => cb(null, same(req)),
})
const digest = (req) => hash(/(?:^|; *)qv=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1] || '')
const auth = async (req) =>
  !req[studentSide] &&
  !!req.headers.cookie &&
  (await one('SELECT admin FROM logins WHERE digest=? AND expires>?', digest(req), Date.now()))?.admin
await connect(io, auth)
async function share(code) {
  check(publicOrigin, tunnelStatus, 503)
  return publicOrigin + '/join/' + (await invitation(code))
}
const limits = new Map()
function rate(req, max) {
  const forwarded = req.headers['cf-connecting-ip']
  const client = req[studentSide] && typeof forwarded === 'string' && isIP(forwarded) ? forwarded : req.ip
  const key = client + req.path,
    now = Date.now()
  if (!limits.has(key) || limits.get(key).until < now) limits.set(key, { n: 0, until: now + 60000 })
  check(++limits.get(key).n <= max, 'Too many attempts. Try again in a minute.', 429)
}
setInterval(() => {
  const clean = limits.size > 0 || !hosted
  for (const [k, v] of limits) if (v.until < Date.now()) limits.delete(k)
  if (clean)
    run('DELETE FROM logins WHERE expires<?', Date.now()).catch(() =>
      console.warn('Session cleanup deferred'),
    )
}, 60000).unref()
app.disable('x-powered-by')
app.use((req, res, next) => {
  res.set({
    ...(hosted ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  })
  if (hosted) {
    check(same(req), 'Unrecognized origin', 403)
  } else if (req[studentSide]) {
    check(publicOrigin, 'Tunnel unavailable', 503)
    const page = /^\/(join|board)\/[a-f0-9]{40}$/.test(req.path)
    const asset = /^\/(?:lib\/|[a-z0-9.-]+\.(?:js|css|svg|webp)$)/.test(req.path)
    const allowed =
      req.method === 'POST'
        ? ['/api/access', '/api/register'].includes(req.path)
        : ['GET', 'HEAD'].includes(req.method) &&
          (asset || page || req.path === '/' || req.path === '/api/health')
    check(allowed, 'Use your host’s full student invitation link.', 404)
  } else check(same(req), 'Use the local administrator address', 403)
  if (req.method === 'POST' && Number(req.headers['content-length']) > 16384 && req.path !== '/api/quiz')
    check(false, 'Request too large', 413)
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store')
  if (req.method !== 'GET' && req.method !== 'HEAD')
    check(same(req) && req.is('application/json'), 'Use same-origin JSON', 403)
  next()
})
app.use(
  '/api/quiz',
  async (req, res, next) => {
    check(await auth(req), 'Sign in as admin', 401)
    next()
  },
  express.json({ limit: '32mb' }),
)
app.use(express.json({ limit: '16kb' }))
app.post('/api/login', async (req, res) => {
  rate(req, 10)
  const { username, password, remember } = req.body || {}
  const row = await one('SELECT * FROM admins WHERE id=1')
  check(
    typeof password === 'string' &&
      Buffer.byteLength(password) <= 72 &&
      (await bcrypt.compare(password, row.password)) &&
      row.username === username,
    'Incorrect username or password',
    401,
  )
  check((await one('SELECT password FROM admins')).password === row.password, 'Credentials changed', 401)
  const key = token(),
    age = (remember === true ? 30 * 24 : 12) * 3600000
  await run('INSERT INTO logins VALUES(?,?,?)', hash(key), row.id, Date.now() + age)
  res
    .cookie('qv', key, {
      secure: hosted,
      httpOnly: true,
      sameSite: 'strict',
      ...(remember === true ? { maxAge: age } : {}),
    })
    .json({ ok: true })
})
app.get('/api/health', (_, res) => res.json({ ok: true, now: Date.now() }))
async function validatedRoom(req) {
  rate(req, 240)
  const { link, code } = req.body || {}
  await verifyInvite(link, code)
  return room(code)
}
app.post('/api/access', async (req, res) => res.json(info(await validatedRoom(req))))
app.post('/api/register', async (req, res) => {
  const r = await validatedRoom(req)
  res.json(await ordered(r.code, () => join(r, req.body)))
})
app.use('/api', async (req, res, next) => {
  check(await auth(req), 'Sign in as admin', 401)
  next()
})
app.post('/api/logout', async (req, res) => {
  await run('DELETE FROM logins WHERE digest=?', digest(req))
  res.clearCookie('qv', { secure: hosted, httpOnly: true, sameSite: 'strict' }).json({ ok: true })
})
app.post('/api/password', async (req, res) => {
  rate(req, 8)
  const { current, password } = req.body || {}
  const old = (await one('SELECT password FROM admins')).password
  check(
    typeof current === 'string' && Buffer.byteLength(current) <= 72 && (await bcrypt.compare(current, old)),
    'Check your current password',
  )
  check(
    typeof password === 'string' && password.length >= 10 && Buffer.byteLength(password) <= 72,
    'Use at least 10 characters and up to 72 bytes',
  )
  const value = await bcrypt.hash(password, 12)
  await atomic(async () => {
    check((await run('UPDATE admins SET password=? WHERE password=?', value, old)).changes, 'Already changed')
    await run('DELETE FROM logins')
  })
  res.clearCookie('qv', { secure: hosted, httpOnly: true, sameSite: 'strict' }).json({ ok: true })
})
app.get('/api/home', async (_, res) =>
  res.json({
    hosted,
    publicOrigin,
    tunnelStatus,
    quizzes: await all(
      'SELECT q.id,q.title,q.category,q.published,q.total,q.updated,count(t.id) n FROM quizzes q LEFT JOIN (SELECT id,quiz FROM questions) t ON t.quiz=q.id GROUP BY q.id ORDER BY updated DESC',
    ),
    sessions: await all(
      `SELECT s.code,s.title,s.created,s.ended,s.state,s.quiz,count(p.id) n,round(avg(CASE WHEN r.dq=0 THEN score END),1) mean,max(CASE WHEN r.dq=0 THEN score END) best FROM quiz_sessions s LEFT JOIN participants p ON p.session=s.code LEFT JOIN quiz_results r ON r.participant=p.id GROUP BY s.code ORDER BY created DESC`,
    ),
    stats: await one('SELECT round(avg(score),1) mean,max(score) best FROM quiz_results WHERE dq=0'),
  }),
)
const id = (req) => num(Number(req.params.id), 1, 1e9)
app.get('/api/quiz/:id', async (req, res) => res.json(await quiz(id(req))))
app.post('/api/quiz', async (req, res) => res.json(await save(req.body || {})))
app.delete('/api/quiz/:id', async (req, res) => {
  check(
    !(await one("SELECT code FROM quiz_sessions WHERE quiz=? AND state!='ended'", id(req))),
    'Close active sessions before deleting',
  )
  check((await run('DELETE FROM quizzes WHERE id=?', id(req))).changes, 'Quiz not found', 404)
  res.json({ ok: true })
})
app.post('/api/launch/:id', async (req, res) => res.json(await launch(id(req))))
app.delete('/api/session/:code', async (req, res) => {
  await deleteSession(req.params.code)
  res.json({ ok: true })
})
app.get('/api/report/:code', async (req, res) => res.json(await report(await room(req.params.code))))
app.get('/api/invite/:code', async (req, res) => {
  const r = await room(req.params.code)
  res.json({ ...info(r), hosted, url: await share(r.code) })
})
app.get('/api/qr/:code', async (req, res) => {
  const url = await share((await room(req.params.code)).code)
  res.type('png').send(await QRCode.toBuffer(url, { margin: 3, width: 540, errorCorrectionLevel: 'M' }))
})
app.use('/api', (_, res) => res.status(404).json({ error: 'Unknown route' }))
const assets = {
  'three.module.js': 'three/build/three.module.min.js',
  'three.core.min.js': 'three/build/three.core.min.js',
  'lucide.js': 'lucide/dist/umd/lucide.min.js',
  'gsap.js': 'gsap/dist/gsap.min.js',
  'chart.js': 'chart.js/dist/chart.umd.js',
  'papa.js': 'papaparse/papaparse.min.js',
}
for (const [font, w] of [
  ['orbitron', 900],
  ['space-grotesk', 500],
  ['space-grotesk', 700],
  ['rajdhani', 700],
])
  assets[font + w + '.woff2'] = `@fontsource/${font}/files/${font}-latin-${w}-normal.woff2`
for (const [url, path] of Object.entries(assets))
  app.get('/lib/' + url, (_, res) => res.sendFile(resolve('node_modules', path)))
app.get(['/admin', '/monitor/:code', '/leader/:code'], async (req, res, next) =>
  (await auth(req)) ? next() : res.redirect('/login'),
)
app.get(
  ['/', '/login', '/admin', '/monitor/:code', '/leader/:code', '/join/:link', '/board/:code'],
  (req, res) => {
    if (req.path.startsWith('/join/'))
      check(/^[a-f0-9]{40}$/.test(req.params.link), 'Use the complete invitation link.', 404)
    res.set('Cache-Control', 'no-store').sendFile(resolve('public/index.html'))
  },
)
app.use(express.static('public'))
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (!err.status) console.error('Server request failed', err.code || 'Internal error')
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' })
  res.status(err.status || 500).json({
    error:
      err.type === 'entity.too.large'
        ? 'Quiz too large. Keep it below 32 MB.'
        : err.status
          ? err.message
          : 'Server error',
  })
})
if (hosted) {
  server.listen(port, '0.0.0.0', () => console.log('QUIZVERSE ready on port ' + port + ' at ' + publicOrigin))
  process.once('SIGTERM', () => {
    // Dropping transports allows Socket.IO clients to reconnect automatically.
    io.engine.close()
    server.close(() => closeStorage().finally(() => process.exit(0)))
    setTimeout(() => process.exit(0), 12000).unref()
  })
} else
  server.listen(port, '127.0.0.1', () => {
    gateway.listen(studentPort, '127.0.0.1', () => {
      openGateway(studentPort)
      console.log('QUIZVERSE • Admin only http://127.0.0.1:' + port + '/login')
    })
  })
