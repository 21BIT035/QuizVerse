import {
  main,
  $,
  scene,
  header,
  icon,
  paint,
  api,
  field,
  check,
  btn,
  connection,
  kicker,
  fail,
  toast,
} from './ui.js'
const [, path, code] = location.pathname.split('/')
gsap.config({ nullTargetWarn: false })
const admin = `<a href="/login" class="button adminLink">${icon('shield-user')} Admin login</a>`
function landing(login) {
  header(login ? '' : location.hostname.endsWith('.trycloudflare.com') ? '' : admin)
  scene(login ? 'login' : 'home')
  main.innerHTML = `<div class="landing"><div class="${login ? 'glass auth' : 'intro'} enter">
${
  login
    ? `${kicker('Game master')}<h1>Admin login</h1><p>Sign in to your control center.</p><form>${field('username', 'Username', '', 'text', 'required autocomplete="username"')}<div class="relative">${field('password', 'Password', '', 'password', 'required autocomplete="current-password"')}${btn('eye', '', 'eye', 'square')}</div>${check('remember', 'Remember me for 30 days', false)}<button class="primary">Sign in ${icon('arrow-right')}</button></form>`
    : `${kicker('Live multiplayer arena')}<h1 class="title">QUIZ<span>VERSE</span></h1><p>Think fast. Rise through the ranks.</p>
<p>Open the complete invitation link or scan the QR from your host. Then enter the separate quiz code.</p>${connection()}`
}</div></div>
<footer><span><b class="dot"></b> Server online</span><span>QUIZVERSE &nbsp; / &nbsp; V2.0</span></footer>`
  async function health() {
    try {
      const res = await fetch('/api/health', { signal: AbortSignal.timeout(4500) })
      if (!res.ok) throw Error()
      $('footer span').innerHTML = '<b class="dot"></b> Server online'
    } catch {
      $('footer span').textContent = 'Host unreachable'
    }
  }
  setInterval(() => {
    if (!document.hidden) health()
  }, 10000)
  if (login)
    $('#eye').onclick = () => {
      const el = $('[name=password]')
      el.type = el.type === 'password' ? 'text' : 'password'
      $('#eye').innerHTML = icon(el.type === 'password' ? 'eye' : 'eye-off')
      lucide.createIcons()
    }
  if (login)
    $('form').onsubmit = async (e) => {
      e.preventDefault()
      const f = e.target
      await api('login', {
        username: f.username.value,
        password: f.password.value,
        remember: f.remember.checked,
      })
      location.href = '/admin'
    }
  paint()
}
try {
  if (!path || path === 'login') landing(!!path)
  else if (path === 'admin') await (await import('./admin.js')).init()
  else if (path === 'join' || (path === 'board' && code.length === 40)) {
    const link = code
    const play = await import('./play.js')
    const saved = localStorage.getItem('qv.code.' + link)
    if (saved && localStorage.getItem('qv.ticket.' + saved)) {
      await play.init(path, saved, link)
    } else {
      header('')
      scene('entry')
      main.innerHTML = `<div class="landing"><section class="glass enter">
        ${kicker('Private invitation')}<h1>Enter quiz code</h1>
        <p>Use the 8-character code shared separately by your host.</p>
        <form class="codebox"><label for="code">Quiz code</label>
        <div class="codefield">${icon('scan-line')}<input id="code" required placeholder="8 characters" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false"></div>
        <button class="primary">Continue ${icon('arrow-right')}</button></form>
        <p id="entryError" role="alert"></p>${connection()}</section></div>`
      paint()
      $('form').onsubmit = async (e) => {
        e.preventDefault()
        const value = $('#code').value.trim().toUpperCase()
        const btn = $('form button'),
          msg = $('#entryError')
        if (!/^[A-F0-9]{8}$/.test(value)) {
          msg.textContent = 'Enter the 8 characters from your host.'
          return
        }
        btn.disabled = true
        try {
          const q = await api('access', { code: value, link })
          await play.init(path, value, link, q)
        } catch (err) {
          msg.textContent = err.message
          btn.disabled = false
        }
      }
    }
  } else await (await import('./play.js')).init(path, code.toUpperCase())
} catch (e) {
  fail(e)
}
setTimeout(() => import('./scene.js').catch(() => console.info('Using lightweight arena')), 80)
