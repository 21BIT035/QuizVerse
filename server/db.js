import { randomBytes, createHash } from 'node:crypto'
import bcrypt from 'bcrypt'
import { schema, all, one, run, atomic, hosted } from './storage.js'
export { all, one, run, atomic }
export const token = () => randomBytes(32).toString('hex'),
  hash = (s) => createHash('sha256').update(String(s)).digest('hex')
export function check(test, msg = 'Invalid request', status = 400) {
  if (!test) throw Object.assign(new Error(msg), { status })
}
export function str(v, max = 100, required = false) {
  check(
    typeof v === 'string' && !v.includes('\0') && v.trim().length <= max && (!required || v.trim()),
    'Check required text and field lengths',
  )
  return v.trim()
}
export function num(v, min = 0, max = 100000) {
  check(Number.isSafeInteger(v) && v >= min && v <= max, `Enter an integer from ${min} to ${max}`)
  return v
}
await schema()
if (!(await one('SELECT id FROM admins'))) {
  if (hosted && !process.env.ADMIN_PASSWORD) throw Error('Set ADMIN_PASSWORD for the first launch.')
  const pw = process.env.ADMIN_PASSWORD || randomBytes(12).toString('base64url')
  check(
    pw.length >= 10 && Buffer.byteLength(pw) <= 72,
    'ADMIN_PASSWORD must be at least 10 characters and at most 72 bytes',
  )
  await run('INSERT INTO admins VALUES(1,?,?) ON CONFLICT(id) DO NOTHING', 'admin', bcrypt.hashSync(pw, 12))
  if (!hosted && !process.env.ADMIN_PASSWORD)
    console.log(
      '\nFirst launch • username admin • password ' + pw + '\nSave this password. It appears only once.\n',
    )
}
export const defaults = {
  negative: false,
  randomQuestions: false,
  randomOptions: false,
  join: true,
  score: true,
  reveal: false,
  public: false,
  next: false,
  copy: true,
  paste: true,
  selection: true,
  contextmenu: true,
  blur: false,
  hidden: true,
  fullscreen: false,
  reload: true,
  limit: 3,
  auto: false,
}
function picture(x) {
  if (!x) return ''
  check(
    typeof x === 'string' &&
      x.length < 1500000 &&
      /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(x),
    'Use a valid PNG, JPEG or WebP image under 1 MB',
  )
  return x
}
export async function quiz(id) {
  const quiz = await one('SELECT * FROM quizzes WHERE id=?', id)
  check(quiz, 'Quiz not found', 404)
  quiz.settings = JSON.parse((await one('SELECT settings FROM quiz_settings WHERE quiz=?', id)).settings)
  const rows = await all('SELECT * FROM questions WHERE quiz=? ORDER BY pos', id)
  const opts = await all(
    'SELECT o.* FROM question_options o JOIN questions q ON q.id=o.question WHERE q.quiz=? ORDER BY o.pos',
    id,
  )
  const byId = new Map(rows.map((q) => [q.id, { ...q, options: [], correct: -1 }]))
  for (const o of opts) {
    const q = byId.get(o.question)
    q.options[o.pos] = o.label
    if (o.correct) q.correct = o.pos
  }
  quiz.questions = Array.from(byId.values())
  return quiz
}
export function save(body) {
  return atomic(async () => {
    let {
      id,
      title,
      description = '',
      category = '',
      thumbnail = '',
      instructions = '',
      total,
      passing = 0,
      published = false,
      questions,
      settings = {},
    } = body
    check(
      Array.isArray(questions) && settings && typeof settings === 'object',
      'Questions and settings required',
    )
    const flags = {}
    for (const [key, val] of Object.entries(defaults)) {
      const v = settings[key] ?? val
      check(typeof v === typeof val, `Invalid ${key}`)
      flags[key] = v
    }
    num(flags.limit, 1, 100)
    check([0, 1, true, false].includes(published))
    const fields = [
      str(title, 100, true),
      str(description, 2000),
      str(category),
      picture(thumbnail),
      str(instructions, 4000),
      num(total, 0, 1e9),
      num(passing, 0, total),
      +published,
      Date.now(),
    ]
    if (id != null) {
      num(id, 1, 1e9)
      check(
        (
          await run(
            'UPDATE quizzes SET title=?,description=?,category=?,thumbnail=?,instructions=?,total=?,passing=?,published=?,updated=? WHERE id=?',
            ...fields,
            id,
          )
        ).changes,
        'Quiz not found',
        404,
      )
      await run('DELETE FROM questions WHERE quiz=?', id)
    } else
      id = (
        await one(
          'INSERT INTO quizzes(title,description,category,thumbnail,instructions,total,passing,published,updated) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id',
          ...fields,
        )
      ).id
    await run(
      'INSERT INTO quiz_settings VALUES(?,?) ON CONFLICT(quiz) DO UPDATE SET settings=excluded.settings',
      id,
      JSON.stringify(flags),
    )
    let sum = 0
    const items = []
    const options = []
    for (const [i, q] of questions.entries()) {
      check(
        q && ['mcq', 'image', 'boolean'].includes(q.type) && Array.isArray(q.options),
        `Invalid question ${i + 1}`,
      )
      check(
        q.type === 'boolean'
          ? q.options.join('|') === 'True|False' && q.options.length === 2
          : q.options.length === 4,
        `Check options in question ${i + 1}`,
      )
      check(q.type !== 'image' || q.image, `Add an image to question ${i + 1}`)
      const opts = q.options.map((t) => str(t, 500, true))
      check(new Set(opts).size === opts.length, 'Options must be distinct')
      num(q.correct, 0, opts.length - 1)
      items.push([
        id,
        i,
        q.type,
        str(q.title, 1500, true),
        picture(q.image),
        num(q.marks, 1),
        num(q.penalty),
        num(q.seconds, 1, 3600),
        str(q.explanation || '', 3000),
      ])
      sum += q.marks
      options.push(opts)
    }
    for (let n = 0; n < items.length; n += 100) {
      const batch = items.slice(n, n + 100)
      const ids = await all(
        'INSERT INTO questions(quiz,pos,type,title,image,marks,penalty,seconds,explanation) VALUES ' +
          batch.map(() => '(?,?,?,?,?,?,?,?,?)').join(',') +
          ' RETURNING id,pos',
        ...batch.flat(),
      )
      const values = ids.flatMap(({ id: key, pos }) =>
        options[pos].map((label, j) => [key, j, label, +(questions[pos].correct === j)]),
      )
      await run(
        'INSERT INTO question_options VALUES ' + values.map(() => '(?,?,?,?)').join(','),
        ...values.flat(),
      )
    }
    check(
      !published || (sum > 0 && sum === total),
      `To publish, add questions and set total marks to their sum (${sum}).`,
    )
    return { id }
  })
}

export async function invitation(code) {
  let row = await one('SELECT link FROM invitations WHERE session=?', code)
  if (row) return row.link
  const link = randomBytes(20).toString('hex')
  await run('INSERT INTO invitations VALUES(?,?) ON CONFLICT(session) DO NOTHING', code, link)
  return (await one('SELECT link FROM invitations WHERE session=?', code)).link
}
export async function verifyInvite(link, code) {
  check(
    typeof link === 'string' &&
      /^[a-f0-9]{40}$/.test(link) &&
      typeof code === 'string' &&
      /^[A-F0-9]{8}$/.test(code) &&
      (await one('SELECT 1 FROM invitations WHERE link=? AND session=?', link, code)),
    'Check the invitation link and the 8-character code with your host.',
    403,
  )
}
