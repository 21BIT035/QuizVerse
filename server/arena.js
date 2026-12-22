import { verifyInvite, all, one, run, atomic, hash, token, str, check, quiz } from './db.js'
import { randomBytes, randomInt } from 'node:crypto'
const live = new Map(),
  online = new Map(),
  authorized = new Map(),
  dirty = new Set()
import { postgres } from './storage.js'
let io
const owner = token()
const queues = new Map()
export function ordered(code, fn) {
  const task = (queues.get(code) || Promise.resolve()).then(fn)
  const tail = task
    .catch(() => {})
    .finally(() => {
      if (queues.get(code) === tail) queues.delete(code)
    })
  queues.set(code, tail)
  return task
}
// Fence outgoing instances during a rolling deploy. A new instance claims
// the row while it restores the last committed checkpoints.
async function guarded(fn) {
  return atomic(async () => {
    const row = await one('SELECT owner FROM runtime_owner WHERE id=1' + (postgres ? ' FOR SHARE' : ''))
    check(row?.owner === owner, 'Host restarted. Please reconnect.', 503)
    return fn()
  })
}
function logFailure(e) {
  console.error('Arena update failed', e.code || e.status || 'database')
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
export async function room(code) {
  check(typeof code === 'string' && /^[A-F0-9]{8}$/.test(code), 'Invalid arena code')
  if (live.has(code)) return live.get(code)
  const row = await one('SELECT * FROM quiz_sessions WHERE code=?', code)
  check(row, 'Arena not found. Check your join code.', 404)
  row.q = JSON.parse(row.snapshot)
  delete row.snapshot
  if (live.has(code)) return live.get(code)
  if (row.state !== 'ended') live.set(code, row)
  return row
}
export async function deleteSession(code) {
  check(typeof code === 'string' && /^[A-F0-9]{8}$/.test(code), 'Invalid arena code')
  return ordered(code, async () => {
    await guarded(async () => {
      check(await one('SELECT code FROM quiz_sessions WHERE code=?', code), 'Arena not found', 404)
      await run('DELETE FROM participant_answers WHERE participant IN (SELECT id FROM participants WHERE session=?)', code)
      await run('DELETE FROM quiz_results WHERE session=?', code)
      await run('DELETE FROM violations WHERE session=?', code)
      await run('DELETE FROM invitations WHERE session=?', code)
      await run('DELETE FROM participants WHERE session=?', code)
      await run('DELETE FROM quiz_sessions WHERE code=?', code)
    })
    const r = live.get(code)
    if (r) r.state = 'deleted'
    live.delete(code)
    io.in(['admin' + code, 'public' + code, 'players' + code]).disconnectSockets(true)
    dirty.delete(code)
  })
}

export async function launch(id) {
  const q = await quiz(id)
  check(q.published, 'Publish this quiz first')
  if (q.settings.randomQuestions) shuffle(q.questions)
  for (const item of q.questions) {
    item.order = item.options.map((_, i) => i)
    if (q.settings.randomOptions) shuffle(item.order)
  }
  const code = randomBytes(4).toString('hex').toUpperCase()
  await guarded(() =>
    run(
      "INSERT INTO quiz_sessions(code,quiz,title,created,snapshot,state,idx,remaining,deadline) VALUES(?,?,?,?,?,'lobby',-1,0,0)",
      code,
      id,
      q.title,
      Date.now(),
      JSON.stringify(q),
    ),
  )
  await room(code)
  return { code }
}
export function info(r) {
  const { title, description, category, thumbnail, instructions, total, settings, questions } = r.q
  return {
    code: r.code,
    state: r.state,
    title,
    description,
    category,
    thumbnail,
    instructions,
    total,
    count: questions.length,
    join: settings.join,
    public: settings.public,
  }
}
export async function join(r, b) {
  check(r.state === 'lobby' && r.q.settings.join, 'Registration is closed', 409)
  const name = str(b.name, 64, true),
    roll = str(b.roll, 40, true).normalize('NFKC').toUpperCase(),
    department = str(b.department || '', 80)
  const secret = token()
  const inserted = await run(
    `INSERT INTO participants(session,name,roll,department,digest,joined)
    SELECT code,?,?,?,?,? FROM quiz_sessions WHERE code=? AND state='lobby'
    AND EXISTS (SELECT 1 FROM runtime_owner WHERE id=1 AND owner=?)
    ON CONFLICT(session,roll) DO NOTHING`,
    name,
    roll,
    department,
    hash(secret),
    Date.now(),
    r.code,
    owner,
  )
  check(
    inserted.changes,
    'Roll number already registered or registration closed. Reconnect with the original browser.',
    409,
  )
  dirty.add(r.code)
  return { secret }
}
function remaining(r) {
  return ['running', 'countdown'].includes(r.state) ? Math.max(0, r.deadline - Date.now()) : r.remaining
}
async function persist(r) {
  await run(
    'UPDATE quiz_sessions SET state=?,idx=?,deadline=?,remaining=?,elapsed=?,ended=? WHERE code=?',
    r.state,
    r.idx,
    r.deadline,
    remaining(r),
    r.elapsed,
    r.ended || null,
    r.code,
  )
}
function question(r) {
  return r.q.questions[r.idx]
}
function elapsed(r) {
  return r.elapsed + (r.idx >= 0 && r.state !== 'ended' ? question(r).seconds * 1000 - remaining(r) : 0)
}
async function roster(r) {
  let rows = await all(
    `SELECT p.id,p.name,p.roll,p.department,p.dq,
(SELECT count(*) FROM violations WHERE participant=p.id) AS strikes,
coalesce(sum(a.points),0) score, coalesce(sum(a.correct),0) correct,
count(a.choice)-coalesce(sum(a.correct),0) wrong,coalesce(sum(a.ms),0) ms,
max(CASE WHEN a.idx=? THEN 1 ELSE 0 END) locked
FROM participants p LEFT JOIN participant_answers a ON a.participant=p.id WHERE p.session=? GROUP BY p.id`,
    r.idx,
    r.code,
  )
  if (r.state === 'ended') {
    const saved = new Map(
      (await all('SELECT * FROM quiz_results WHERE session=?', r.code)).map((x) => [x.participant, x]),
    )
    rows.forEach((x) => Object.assign(x, saved.get(x.id)))
  } else {
    const time = elapsed(r)
    for (const p of rows) if (!p.locked) p.ms += Math.max(0, time - r.elapsed)
  }
  rows.sort((a, b) => a.dq - b.dq || b.score - a.score || a.ms - b.ms || a.id - b.id)
  return rows.map((p, i) => ({
    ...p,
    rank: p.dq ? null : p.rank || i + 1,
    online: !!online.get(p.id)?.size,
    unanswered: r.q.questions.length - p.correct - p.wrong,
    status: p.dq
      ? 'Disqualified'
      : r.state === 'ended'
        ? 'Completed'
        : r.state === 'lobby'
          ? 'Joined'
          : p.locked
            ? 'Locked'
            : 'Playing',
  }))
}
export async function report(r) {
  check(r.state === 'ended', 'This match is still active')
  return {
    ...info(r),
    passing: r.q.passing,
    rows: await roster(r),
    questions: r.q.questions,
    answers: await all(
      'SELECT a.* FROM participant_answers a JOIN participants p ON p.id=a.participant WHERE p.session=?',
      r.code,
    ),
    violations: await all('SELECT * FROM violations WHERE session=? ORDER BY at DESC', r.code),
  }
}
function shared(r) {
  const q = question(r)
  return {
    state: r.state,
    idx: r.idx,
    count: r.q.questions.length,
    title: r.title,
    code: r.code,
    deadline: r.deadline,
    remaining: remaining(r),
    now: Date.now(),
    seconds: q?.seconds,
    public: r.q.settings.public,
  }
}
// Build the per-player payload from one roster and one answer query per
// phase. Never send the other players' records or a future answer key.
function playerState(r, p, answers) {
  const data = {
    ...shared(r),
    name: p.name,
    roll: p.roll,
    dq: p.dq,
    settings: r.q.settings,
    total: r.q.total,
    passing: r.q.passing,
    strikes: p.strikes,
  }
  if (p.dq) return data
  if (r.state === 'ended') {
    const { score, correct, wrong, unanswered, ms, rank, dq } = p
    data.result = { score, correct, wrong, unanswered, ms, rank, dq }
    if (data.settings.reveal)
      data.review = r.q.questions.map((q, i) => ({
        title: q.title,
        correct: q.options[q.correct],
        chosen: q.options[answers.get(i)],
        explanation: q.explanation,
        image: q.image,
      }))
  } else if (r.idx >= 0) {
    const q = question(r)
    data.question = {
      title: q.title,
      marks: q.marks,
      penalty: data.settings.negative ? q.penalty : 0,
      image: q.image,
      options: q.order.map((i) => q.options[i]),
    }
    data.choice = q.order.indexOf(answers.get(r.idx))
    if (data.settings.score) data.score = p.score
  }
  return data
}
async function states(r, rows, target) {
  const choices = new Map()
  if (r.idx >= 0 && (r.state !== 'ended' || r.q.settings.reveal)) {
    const list = await all(
      'SELECT a.participant,a.idx,a.choice FROM participant_answers a JOIN participants p ON p.id=a.participant WHERE p.session=?' +
        (r.state === 'ended' ? '' : ' AND a.idx=?'),
      r.code,
      ...(r.state === 'ended' ? [] : [r.idx]),
    )
    for (const a of list) {
      if (!choices.has(a.participant)) choices.set(a.participant, new Map())
      choices.get(a.participant).set(a.idx, a.choice)
    }
  }
  for (const p of rows)
    if (target || online.get(p.id)?.size)
      (target || io.to('p' + p.id)).emit('state', playerState(r, p, choices.get(p.id) || new Map()))
}
async function board(r, rows, admin) {
  return {
    ...shared(r),
    total: r.q.total,
    rows: admin
      ? rows
      : rows
          .filter((x) => !x.dq)
          .map(({ id, rank, name, roll, score, correct, wrong, status }) => ({
            key: hash(r.code + ':' + id).slice(0, 12),
            rank,
            name,
            roll: '••' + (roll.length > 2 ? roll.slice(-2) : ''),
            score,
            correct,
            wrong,
            status,
          })),
    ...(admin
      ? {
          admission: r.q.settings.join,
          next: r.q.settings.next,
          prompt: question(r)?.title,
          alerts: await all(
            'SELECT v.*,p.name FROM violations v JOIN participants p ON v.participant=p.id WHERE v.session=? ORDER BY v.id DESC LIMIT 20',
            r.code,
          ),
        }
      : {}),
  }
}
async function broadcast(r, phase = false) {
  dirty.delete(r.code)
  const rows = await roster(r)
  io.to('admin' + r.code).emit('board', await board(r, rows, true))
  if (r.q.settings.public) io.to('public' + r.code).emit('board', await board(r, rows, false))
  if (r.state === 'lobby')
    io.to('players' + r.code).emit('lobby', {
      count: rows.length,
      names: rows
        .slice(-5)
        .reverse()
        .map((x) => x.name),
    })
  if (phase) await states(r, rows)
}
async function closeQuestion(r) {
  if (r.idx < 0) return
  const spent = elapsed(r) - r.elapsed
  await run(
    `INSERT INTO participant_answers(participant,idx,choice,correct,points,ms) SELECT id,?,NULL,0,0,? FROM participants WHERE session=? AND dq=0 ON CONFLICT(participant,idx) DO NOTHING`,
    r.idx,
    spent,
    r.code,
  )
  r.elapsed += spent
}
async function advance(r, finish = false) {
  const next = { ...r }
  await guarded(async () => {
    await closeQuestion(next)
    if (finish || r.idx + 1 === r.q.questions.length) {
      next.state = 'ended'
      next.ended = Date.now()
      next.deadline = next.remaining = 0
      const rows = await roster(next)
      for (let n = 0; n < rows.length; n += 200) {
        const batch = rows.slice(n, n + 200)
        await run(
          'INSERT INTO quiz_results VALUES ' + batch.map(() => '(?,?,?,?,?,?,?,?,?)').join(','),
          ...batch.flatMap((p) => [
            p.id,
            r.code,
            p.score,
            p.correct,
            p.wrong,
            p.unanswered,
            p.ms,
            p.rank,
            p.dq,
          ]),
        )
      }
    } else {
      next.idx++
      next.state = 'running'
      next.remaining = question(next).seconds * 1000
      next.deadline = Date.now() + next.remaining
    }
    await persist(next)
  })
  Object.assign(r, next)
  await broadcast(r, true)
  if (r.state === 'ended') live.delete(r.code)
}
async function dq(r, id) {
  check(
    r.state !== 'ended' &&
      Number.isInteger(id) &&
      (await guarded(() => run('UPDATE participants SET dq=1 WHERE id=? AND session=? AND dq=0', id, r.code)))
        .changes,
    'Student unavailable',
  )
  await states(
    r,
    (await roster(r)).filter((p) => p.id === id),
  )
  dirty.add(r.code)
}
async function control(r, { action, id, idx }) {
  check(r.state !== 'ended', 'Session already closed')
  if (action === 'admission' && r.state === 'lobby') {
    const q = { ...r.q, settings: { ...r.q.settings, join: !r.q.settings.join } }
    await guarded(() => run('UPDATE quiz_sessions SET snapshot=? WHERE code=?', JSON.stringify(q), r.code))
    r.q = q
    await broadcast(r)
    return
  }
  if (action === 'dq') return dq(r, id)
  if (action === 'end') return advance(r, true)
  const next = { ...r }
  if (action === 'start' && r.state === 'lobby') {
    check(
      await one('SELECT id FROM participants WHERE session=? AND dq=0', r.code),
      'Wait for a student to join',
    )
    next.state = 'countdown'
    next.remaining = 3800
    next.deadline = Date.now() + 3800
  } else if (action === 'pause' && r.state === 'running' && remaining(r) > 0) {
    next.remaining = remaining(r)
    next.state = 'paused'
    next.deadline = 0
  } else if (action === 'resume' && r.state === 'paused') {
    next.state = 'running'
    next.deadline = Date.now() + r.remaining
  } else if (action === 'next' && r.q.settings.next && r.state === 'running' && idx === r.idx)
    return advance(r)
  else check(false, 'Control unavailable in this phase')
  await guarded(() => persist(next))
  Object.assign(r, next)
  await broadcast(r, true)
}
async function answer(r, id, b, received) {
  check(r.state === 'running' && received < r.deadline && r.idx === b.idx, 'Question closed')
  const q = question(r)
  check(Number.isInteger(b.choice) && b.choice >= 0 && b.choice < q.options.length)
  const choice = q.order[b.choice],
    correct = choice === q.correct
  const points = correct ? q.marks : r.q.settings.negative ? -q.penalty : 0
  check(
    (
      await run(
        `INSERT INTO participant_answers(participant,idx,choice,correct,points,ms)
     SELECT p.id,?,?,?, ?,? FROM participants p JOIN quiz_sessions s ON p.session=s.code
     WHERE p.id=? AND p.dq=0 AND s.state='running' AND s.idx=?
     AND EXISTS (SELECT 1 FROM runtime_owner WHERE id=1 AND owner=?)
     ON CONFLICT(participant,idx) DO NOTHING`,
        r.idx,
        choice,
        +correct,
        points,
        Math.max(0, q.seconds * 1000 - (r.deadline - received)),
        id,
        r.idx,
        owner,
      )
    ).changes,
    'Answer already saved',
  )
  dirty.add(r.code)
  const receipt = { idx: r.idx, choice: b.choice }
  if (r.q.settings.score)
    Object.assign(receipt, {
      score: (await one('SELECT sum(points) n FROM participant_answers WHERE participant=?', id)).n,
      correct,
    })
  io.to('p' + id).emit('locked', receipt)
  return receipt
}
async function violation(r, p, type) {
  if (
    r.state !== 'running' ||
    !['copy', 'paste', 'selection', 'contextmenu', 'blur', 'hidden', 'fullscreen', 'reload'].includes(type) ||
    !r.q.settings[type]
  )
    return
  const recent = await one(
    'SELECT at,type FROM violations WHERE participant=? ORDER BY at DESC LIMIT 1',
    p.id,
  )
  if (
    recent &&
    Date.now() - recent.at < 1000 &&
    (recent.type === type ||
      (['blur', 'hidden', 'fullscreen'].includes(type) &&
        ['blur', 'hidden', 'fullscreen'].includes(recent.type)))
  )
    return
  await guarded(() =>
    run(
      'INSERT INTO violations(participant,session,quiz,type,at) VALUES(?,?,?,?,?)',
      p.id,
      r.code,
      r.q.id,
      type,
      Date.now(),
    ),
  )
  const n = (await one('SELECT count(*) n FROM violations WHERE participant=?', p.id)).n
  if (n >= r.q.settings.limit && r.q.settings.auto) await dq(r, p.id)
  else io.to('p' + p.id).emit('warning', { n, type })
  dirty.add(r.code)
}
export async function connect(server, auth) {
  io = server
  await atomic(async () => {
    await run(
      'INSERT INTO runtime_owner VALUES(1,?) ON CONFLICT(id) DO UPDATE SET owner=excluded.owner',
      owner,
    )
    await run("UPDATE quiz_sessions SET state='paused',deadline=0 WHERE state='running'")
    await run("UPDATE quiz_sessions SET state='lobby',deadline=0,remaining=0 WHERE state='countdown'")
  })
  io.on('connection', (s) => {
    let r,
      role,
      id,
      subscribing = false,
      budget = 0,
      last = Date.now()
    const handle = (event, fn) =>
      s.on(event, async (body, cb) => {
        if (typeof cb !== 'function') return
        const received = Date.now()
        try {
          if (Date.now() - last > 1000) {
            budget = 0
            last = Date.now()
          }
          check(++budget < 35, 'Slow down')
          if (event !== 'watch') {
            check(r && role, 'Subscribe first', 401)
            if (role === 'admin') check(await auth(s.request), 'Login expired', 401)
          }
          const action = async () => {
            if (event !== 'watch' && r) check(await one('SELECT code FROM quiz_sessions WHERE code=?', r.code), 'Arena not found', 404)
            return fn(body || {}, received)
          }
          const result =
            event === 'clock' ? {} : await ordered(r?.code || String(body?.code).slice(0, 8), action)
          cb({ ok: true, ...result, now: Date.now() })
        } catch (e) {
          if (!e.status) logFailure(e)
          cb({ error: e.status ? e.message : 'Invalid request', status: e.status || 400 })
        }
      })
    handle('watch', async (b) => {
      check(!role && !subscribing, 'Already subscribed')
      subscribing = true
      try {
        if (b.role === 'admin') check(await auth(s.request), 'Sign in as admin', 401)
        else if (b.role !== 'public' || !(await auth(s.request))) await verifyInvite(b.link, b.code)
        r = await room(b.code)
        check(s.connected, 'Disconnected')
        if (b.role === 'student') {
          const p = await one(
            'SELECT id FROM participants WHERE session=? AND digest=?',
            r.code,
            hash(b.secret),
          )
          check(p, 'This browser has no valid ticket', 401)
          check(s.connected, 'Disconnected')
          id = p.id
          role = 'student'
          if (!online.has(id)) online.set(id, new Set())
          online.get(id).add(s.id)
          s.join('players' + r.code)
          s.join('p' + id)
          await states(
            r,
            (await roster(r)).filter((p) => p.id === id),
            s,
          )
          dirty.add(r.code)
        } else {
          if (b.role === 'admin') {
            check(await auth(s.request), 'Sign in as admin', 401)
            role = 'admin'
            authorized.set(s.id, s)
          } else {
            check(b.role === 'public' && r.q.settings.public, 'Leaderboard is private', 403)
            role = 'public'
          }
          s.join(role + r.code)
          s.emit('board', await board(r, await roster(r), role === 'admin'))
        }
      } finally {
        subscribing = false
      }
    })
    handle('clock', () => ({}))
    handle('control', (b) => {
      check(role === 'admin', 'Admin only', 403)
      return control(r, b)
    })
    for (const event of ['answer', 'violation', 'sync'])
      handle(event, async (b, received) => {
        check(role === 'student', 'Student unavailable', 403)
        if (event === 'answer') return answer(r, id, b, received)
        if (event === 'sync')
          return states(
            r,
            (await roster(r)).filter((p) => p.id === id),
            s,
          )
        check(!(await one('SELECT dq FROM participants WHERE id=?', id)).dq, 'Student unavailable')
        return violation(r, { id }, b.type)
      })
    s.on('disconnect', () => {
      authorized.delete(s.id)
      if (id) {
        const set = online.get(id)
        set?.delete(s.id)
        if (!set?.size) online.delete(id)
        dirty.add(r.code)
      }
    })
  })
  const pending = new Set()
  const schedule = (r, kind, fn) => {
    const key = r.code + kind
    if (pending.has(key)) return
    pending.add(key)
    ordered(r.code, fn)
      .catch((e) => {
        logFailure(e)
        if (e.status === 503) {
          live.delete(r.code)
          io.disconnectSockets(true)
        }
      })
      .finally(() => pending.delete(key))
  }
  setInterval(() => {
    for (const r of live.values()) {
      if (['countdown', 'running'].includes(r.state) && !remaining(r))
        schedule(r, 'advance', () => {
          if (['countdown', 'running'].includes(r.state) && !remaining(r)) return advance(r)
        })
    }
  }, 50).unref()
  setInterval(() => {
    for (const code of dirty) {
      const r = live.get(code)
      if (r)
        schedule(r, 'broadcast', () => {
          if (live.get(code) === r && dirty.has(code)) return broadcast(r)
        })
      else dirty.delete(code)
    }
  }, 180).unref()
  setInterval(() => {
    for (const r of live.values())
      if (r.state === 'running')
        schedule(r, 'save', () => {
          if (r.state === 'running') return guarded(() => persist(r))
        })
  }, 1000).unref()
  setInterval(() => {
    for (const s of authorized.values())
      auth(s.request)
        .then((ok) => {
          if (!ok) s.disconnect(true)
        })
        .catch(logFailure)
  }, 10000).unref()
}
