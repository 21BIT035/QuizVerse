import { closeStorage } from './storage.js'
import { run, atomic } from './db.js'
import bcrypt from 'bcrypt'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
const cli = createInterface({ input: process.stdin, output: process.stdout })
const answer = await cli.question(
  'Reset the admin password and sign out every administrator? Type RESET to confirm. ',
)
cli.close()
if (answer === 'RESET') {
  const password = randomBytes(15).toString('base64url')
  await atomic(async () => {
    await run('UPDATE admins SET password=? WHERE id=1', bcrypt.hashSync(password, 12))
    await run('DELETE FROM logins')
  })
  console.log('Save the new password for admin:', password)
}

await closeStorage()
