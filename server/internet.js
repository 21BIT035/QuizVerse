import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

export let publicOrigin = ''
export let tunnelStatus = 'Connecting to Cloudflare…'
export function validateOrigin(value) {
  const u = new URL(value)
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash ||
    (u.port && u.hostname !== '127.0.0.1')
  )
    throw Error('PUBLIC_URL must be an HTTPS origin without a port or path')
  return u.origin
}
export function quickOrigin(line) {
  return line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=[\s|/]|$)/i)?.[0] || null
}
export function openGateway(port, hosted = false) {
  if (hosted) {
    const value = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL
    if (!value) throw Error('Set PUBLIC_URL to the public HTTPS origin outside Render.')
    publicOrigin = validateOrigin(value)
    tunnelStatus = 'Hosted HTTPS · shared web and live quiz service'
    return
  }
  if (process.env.PUBLIC_URL) {
    publicOrigin = validateOrigin(process.env.PUBLIC_URL)
    tunnelStatus = 'Configured HTTPS domain'
    console.log('Student domain configured. Route your tunnel to http://127.0.0.1:' + port)
    return
  }
  const local = resolve('cloudflared.exe')
  const bin = process.platform === 'win32' && existsSync(local) ? local : 'cloudflared'
  const child = spawn(bin, ['tunnel', '--url', 'http://127.0.0.1:' + port], {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })
  function log(line) {
    const match = quickOrigin(line)
    if (match && !publicOrigin) {
      publicOrigin = validateOrigin(match)
      tunnelStatus = 'Temporary Cloudflare address'
      console.log(
        'Public address assigned. Share the full session link from Invite, plus the separate quiz code.',
      )
    }
    if (/ERR|error|failed|registered tunnel connection/i.test(line)) console.log(line)
  }
  for (const stream of [child.stdout, child.stderr]) createInterface({ input: stream }).on('line', log)
  child.on('error', (e) =>
    console.error('Cannot run cloudflared. Install Cloudflare.cloudflared and restart.', e.message),
  )
  child.on('close', () => {
    publicOrigin = ''
    tunnelStatus = 'Tunnel offline. Check the terminal and restart the launcher.'
    console.error(tunnelStatus)
  })
  process.once('exit', () => {
    if (child.exitCode === null) child.kill()
  })
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => process.exit(0))
}
