export const $ = (s, el = document) => el.querySelector(s),
  $$ = (s, el = document) => Array.from(el.querySelectorAll(s)),
  main = $('main'),
  dialog = $('dialog')
export const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (a) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[a],
  )
export const icon = (name) => `<i data-lucide="${name}"></i>`
export const btn = (name, label, id, cls = '') =>
  `<button type="button" class="${cls}" id="${id}" ${!label ? 'aria-label="' + ({ eye: 'Show or hide password', close: 'Close', menu: 'Menu', sound: 'Toggle sound', full: 'Toggle fullscreen' }[id] || id) + '"' : ''}>${name ? icon(name) : ''}${label}</button>`
export const pad = (n) => String(n).padStart(2, '0'),
  time = (ms) =>
    pad(Math.floor(ms / 60000)) + ':' + pad(Math.floor(ms / 1000) % 60) + '.' + Math.floor((ms % 1000) / 100)
export const accuracy = (p) => Math.round((100 * p.correct) / Math.max(1, p.correct + p.wrong)) + '%'
export const field = (key, title, value = '', type = 'text', extra = '') =>
  `<label>${title}<input type="${type}" name="${key}" value="${esc(value)}" ${extra}></label>`
export const check = (key, title, value) =>
  `<label class="check"><input type="checkbox" name="${key}" ${value ? 'checked' : ''}>${title}</label>`
export const mark = `<a class="brand" href="/"><img alt="" src="/mark.svg">QUIZ<span>VERSE</span></a>`
export const animate = !matchMedia('(prefers-reduced-motion:reduce)').matches
export function paint(root = document) {
  lucide.createIcons({ root })
  if (animate)
    gsap.from($$('.enter', root), {
      opacity: 0,
      y: 17,
      rotationX: -5,
      stagger: 0.065,
      duration: 0.5,
      ease: 'power3.out',
      clearProps: 'transform,opacity',
    })
}
export function scene(name) {
  if (document.body.dataset.scene !== name) document.body.dataset.scene = name
}
export function counter(el, value) {
  if (!el) return
  if (!animate) {
    el.textContent = value
    return
  }
  const o = { n: Number(el.textContent) || 0 }
  gsap.to(o, { n: value, duration: 0.65, onUpdate: () => (el.textContent = Math.round(o.n)) })
}
export async function api(url, body, method = body ? 'POST' : 'GET') {
  const res = await fetch('/api/' + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw Error('Host unreachable. Check your internet connection and the host.')
  })
  const data = await res.json().catch(() => {
    throw Error('Server is starting or unavailable. Wait a moment and try again.')
  })
  if (res.status === 401 && url !== 'login') {
    location.href = '/login'
    throw Error('Session expired')
  }
  if (!res.ok) throw Error(data.error || 'Request failed')
  return data
}
let toastTimer
export function toast(t) {
  let el = $('#toast')
  ;(dialog.open ? dialog : document.body).append(el)
  el.textContent = t
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 3900)
}
window.addEventListener('unhandledrejection', (e) => toast(e.reason?.message || 'Something went wrong'))
dialog.onclose = () => {
  if ($('#toast')) document.body.append($('#toast'))
  dialog.innerHTML = ''
}
export function modal(title, html) {
  if (dialog.contains($('#toast'))) document.body.append($('#toast'))
  dialog.innerHTML = `<div class="row mb-5"><h2>${esc(title)}</h2>${btn('x', '', 'close', 'square')}</div>${html}`
  $('#close').onclick = () => dialog.close()
  if (!dialog.open) dialog.showModal()
  paint(dialog)
}
export function script(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = '/lib/' + src + '.js'
    s.onload = resolve
    s.onerror = () => reject(Error('Could not load ' + src))
    document.head.append(s)
  })
}
export function download(name, text, type) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
let audio,
  sound = false,
  ambient
export function fx(name) {
  if (!sound) return
  const notes = {
    click: [600],
    tick: [800],
    start: [330, 500, 660, 990],
    good: [554, 830],
    bad: [233, 174],
    danger: [280],
    rank: [660, 884],
    victory: [330, 494, 660, 784, 988, 1320],
    air: [82, 123],
  }
  ;(notes[name] || []).forEach((n, i) => {
    const o = audio.createOscillator(),
      g = audio.createGain(),
      t = audio.currentTime + i * 0.105,
      l = name === 'air' ? 2.7 : name === 'click' ? 0.05 : 0.32
    o.frequency.value = n
    o.type = name === 'bad' ? 'triangle' : 'sine'
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(name === 'air' ? 0.018 : 0.075, t + l * 0.12)
    g.gain.exponentialRampToValueAtTime(0.0001, t + l)
    o.connect(g)
    g.connect(audio.destination)
    o.start(t)
    o.stop(t + l)
  })
}
export function header(extra = '', home = true) {
  $('header').innerHTML =
    `${home ? mark : `<div class="brand"><img src="/mark.svg" alt="">QUIZ<span>VERSE</span></div>`}<div class="actions"><span id="linkState"></span>${btn(sound ? 'volume-2' : 'volume-x', '', 'sound', 'square')}${document.fullscreenEnabled ? btn('maximize', '', 'full', 'square') : ''}${extra}</div>`
  $('#sound').title = 'Toggle sound'
  $('#sound').onclick = async (e) => {
    audio ??= new AudioContext()
    await audio.resume()
    sound = !sound
    $('#sound').innerHTML = icon(sound ? 'volume-2' : 'volume-x')
    lucide.createIcons()
    clearInterval(ambient)
    if (sound) {
      fx('good')
      ambient = setInterval(() => {
        if (document.body.dataset.scene === 'lobby') fx('air')
      }, 2900)
    }
  }
  if ($('#full')) {
    $('#full').title = 'Toggle fullscreen'
    $('#full').onclick = () =>
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  }
  lucide.createIcons()
}
document.addEventListener(
  'click',
  (e) => {
    if (e.target.closest('button,a')) fx('click')
  },
  true,
)
export const connection = () => `<span class="network">${icon('wifi')} Join with Wi-Fi or mobile data</span>`
export const kicker = (t) => `<div class="kicker"><i></i>${t}</div>`
export const stamp = (t) =>
  new Date(t).toLocaleString([], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
export const fail = (err) => {
  scene('entry')
  main.innerHTML = `<div class="landing"><div class="glass enter"><h2>Connection unavailable</h2><p>${esc(err.message)}</p><p>Ask your host for the current invitation link and quiz code. Reconnect with the browser you used to join.</p><a href="/" class="button primary">Back to entry</a></div></div>`
  paint()
}
// Reuse the column headings as field names on narrow screens.
export function labelTables(root = main) {
  for (const t of $$('.tableWrap table', root)) {
    const names = $$('th', t).map((el) => el.textContent)
    for (const row of $$('tbody tr', t))
      Array.from(row.cells).forEach((cell, i) => (cell.dataset.label = names[i]))
  }
}
