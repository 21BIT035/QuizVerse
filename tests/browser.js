const pgTest = process.env.QUIZVERSE_TEST_DATABASE_URL || ''
if (pgTest && !/^postgres(ql)?:\/\/[^/]*@127\.0\.0\.1:\d+\/qv_test_[a-z0-9_]+$/.test(pgTest))
  throw Error('Tests require a disposable loopback database named qv_test_*')
const testEnv = {
  ...process.env,
  NODE_ENV: pgTest ? 'production' : 'test',
  RENDER: pgTest ? 'true' : '',
  DATABASE_URL: pgTest,
}
// Independent browser profiles, each with a separate cookie jar and localStorage.
import { createServer } from 'node:tls'
import { connect } from 'node:net'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), 'quizverse-web-')),
  port = 18995,
  base = pgTest ? 'https://127.0.0.1:18997' : 'http://127.0.0.1:' + port,
  password = randomBytes(16).toString('hex')
// Terminate HTTPS on an isolated loopback relay to exercise the actual student listener.
const key = join(dir, 'key.pem'),
  cert = join(dir, 'cert.pem')
execFileSync(
  'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    key,
    '-out',
    cert,
    '-subj',
    '/CN=quiz.test',
    '-days',
    '1',
  ],
  { stdio: 'ignore' },
)
const relay = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (client) => {
  const upstream = connect(pgTest ? port : port + 1, '127.0.0.1')
  client.on('error', () => upstream.destroy())
  upstream.on('error', () => client.destroy())
  client.on('close', () => upstream.destroy())
  client.pipe(upstream).pipe(client)
})
relay.listen(18997, '127.0.0.1')
const host = spawn(process.execPath, [pgTest ? 'server/start.js' : 'server/index.js'], {
  env: {
    ...testEnv,
    PORT: String(port),
    PUBLIC_URL: pgTest ? '' : 'https://127.0.0.1:18997',
    RENDER_EXTERNAL_URL: 'https://127.0.0.1:18997',
    STUDENT_PORT: String(port + 1),
    ADMIN_PASSWORD: password,
    DB_FILE: join(dir, 'web.sqlite'),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
const errors = []
try {
  await once(host.stdout, 'data')
  browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: true,
    args: ['--enable-unsafe-swiftshader'],
  })
  async function profile(width, animate = false) {
    const page = await browser.newPage({
      ignoreHTTPSErrors: true,
      viewport: { width, height: width < 800 ? 844 : 820 },
      hasTouch: width < 800,
      isMobile: width < 800,
      reducedMotion: animate ? 'no-preference' : 'reduce',
    })
    page.setDefaultTimeout(30000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    return page
  }
  const a = await profile(1440)
  await a.goto(base + '/login')
  await a.fill('[name=username]', 'admin')
  await a.fill('[name=password]', password)
  await a.click('form .primary')
  await a.click('a[href="#new"]')
  await a.fill('[name=title]', 'Logic sprint')
  for (const name of ['public', 'next', 'reveal']) await a.check('[name=' + name + ']')
  await a.setInputFiles('#file', 'examples/logic-sprint.csv')
  await a.waitForSelector('[data-q="4"]')
  await a.click('button[value=publish]')
  await a.click('[data-launch]')
  await a.waitForSelector('#shareurl')
  const url = await a.inputValue('#shareurl')
  const code = await a.textContent('#sharecode')
  assert.match(url, /^https:\/\/127\.0\.0\.1:18997\/join\/[a-f0-9]{40}$/)
  assert.match(code, /^[A-F0-9]{8}$/)
  await a.click('#close')
  const players = await Promise.all(
    [390, 375, 414, 820, 1360].map(async (width, i) => {
      const p = await profile(width, i === 0)
      await p.goto(url)
      await p.waitForSelector('#code')
      assert.equal(await p.locator('[name=name]').count(), 0)
      await p.fill('#code', code.toLowerCase())
      await p.click('form .primary')
      await p.fill('[name=name]', 'Player ' + (i + 1))
      await p.fill('[name=roll]', 'CS00' + (i + 1))
      await p.click('form .primary')
      await p.waitForSelector('#joined')
      return p
    }),
  )
  const board = await profile(1450)
  await board.goto(url.replace('/join/', '/board/'))
  await board.fill('#code', code)
  await board.click('form .primary')
  await board.waitForSelector('#ranks tbody tr:nth-child(5)')
  console.log('Lobby and public leaderboard connected')
  await a.click('#start')
  await Promise.all(players.map((p) => p.waitForSelector('.answer')))
  for (const p of players)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await players[0].click('[data-answer="1"]')
  await players[0].waitForSelector('.chosen.good')
  await players[1].click('[data-answer="0"]')
  await players[1].waitForSelector('.chosen.bad')
  await board.waitForFunction(() => document.querySelector('.winner .points')?.textContent === '5')
  await players[0].click('#liveButton')
  await players[0].waitForSelector('#liveRanks tr.winner')
  await players[0].click('#close')
  await a.click('#pause')
  await players[2].getByText('Game paused').waitFor()
  await a.click('#resume')
  await players[0].waitForSelector('.chosen')
  await players[0].reload()
  await players[0].waitForSelector('.chosen')
  await a.waitForSelector('#alerts .record')
  await a.click('#next')
  await players[0].waitForSelector('[data-answer="0"]')
  await players[0].click('[data-answer="0"]')
  await players[0].waitForSelector('.good')
  a.once('dialog', (d) => d.accept())
  await a.click('#end')
  await players[0].click('#review')
  await players[0].waitForSelector('dialog .record')
  await board.waitForSelector('.p0')
  assert.equal(await board.locator('.place').count(), 5)
  assert.equal(await board.locator('.p0 strong').textContent(), 'Player 1')
  await a.goto(base + '/admin#results/' + code)
  await a.waitForSelector('[data-person]')
  await a.fill('#query', 'CS001')
  await a.waitForSelector('#rows tbody tr:only-child')
  await a.click('[data-person]')
  await a.click('#close')
  const downloaded = a.waitForEvent('download')
  await a.click('#csv')
  assert.equal((await downloaded).suggestedFilename(), code + '.csv')
  await a.goto(base + '/admin#analytics/' + code)
  await a.waitForFunction(() => window.Chart?.getChart(document.querySelector('#c3')))
  await a.goto(base + '/admin#home')
  await a.waitForFunction(
    () =>
      document.querySelector('.chart canvas') &&
      window.Chart?.getChart(document.querySelector('.chart canvas')),
  )
  assert.deepEqual(errors, [])
  console.log('PASS • five player profiles, timing, reload alert, podium, CSV and charts')
} finally {
  relay.close()
  await browser?.close()
  if (host.exitCode === null) {
    host.kill()
    await once(host, 'exit')
  }
  rmSync(dir, { recursive: true, force: true })
}
