import test from 'node:test'
import assert from 'node:assert/strict'
import { validateOrigin, quickOrigin } from '../server/internet.js'
test('Cloudflare launcher extracts the generated HTTPS address only', () => {
  assert.equal(
    quickOrigin('INFO |   https://one-quiz-name.trycloudflare.com   |'),
    'https://one-quiz-name.trycloudflare.com',
  )
  assert.equal(quickOrigin('INFO https://developers.cloudflare.com/tunnel/'), null)
  assert.equal(quickOrigin('https://evil.trycloudflare.com.example.org'), null)
  assert.throws(() => validateOrigin('http://classroom.example.org'))
  assert.throws(() => validateOrigin('https://classroom.example.org/quiz'))
})
