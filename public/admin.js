import {
  $,
  $$,
  main,
  header,
  scene,
  paint,
  icon,
  api,
  btn,
  counter,
  field,
  kicker,
  esc,
  modal,
  toast,
  dialog,
  script,
  stamp,
} from './ui.js'
const links = [
  ['home', 'layout-dashboard', 'Dashboard'],
  ['new', 'square-plus', 'Create quiz'],
  ['library', 'layers', 'Manage questions'],
  ['sessions', 'radio', 'Quiz sessions'],
  ['live', 'activity', 'Live monitoring'],
  ['leader', 'trophy', 'Live leaderboard'],
  ['results', 'list-checks', 'Results'],
  ['analytics', 'chart-no-axes-combined', 'Analytics'],
  ['settings', 'settings-2', 'Settings'],
]
let data, root, route, active, ended
const page = (title, extra = '') =>
  `<div class="row heading"><div>${kicker('Command center')}<h1>${title}</h1></div>${extra}</div>`
const add = `<a class="button primary" href="#new">${icon('plus')} Create quiz</a>`
const empty = (t) => `<p class="empty">${esc(t)}</p>`
export async function init() {
  scene('admin')
  header(`${btn('log-out', 'Sign out', 'logout')}${btn('menu', '', 'menu', 'square')}`)
  $('#logout').onclick = async () => {
    await api('logout', {})
    location.href = '/'
  }
  $('#menu').onclick = () => $('aside').classList.toggle('open')
  main.innerHTML = `<aside></aside><div id="workspace"></div>`
  root = $('#workspace')
  window.onhashchange = render
  await render()
}
async function render() {
  if (dialog.open) dialog.close()
  for (const canvas of $$('.chart canvas')) window.Chart?.getChart(canvas)?.destroy()
  data = await api('home')

  active = data.sessions.filter((s) => !s.ended)
  ended = data.sessions.filter((s) => s.ended)
  let id
  ;[route, id] = (location.hash.slice(1) || 'home').split('/')
  $('aside').classList.remove('open')
  $('aside').innerHTML =
    `<div class="profile"><div class="avatar">${icon('shield-check')}</div><div><strong>Game master</strong><small>Administrator</small></div></div>` +
    links
      .map(
        ([hash, i, title]) =>
          `<a href="#${hash}" class="${(route === 'edit' ? 'library' : route) === hash ? 'selected' : ''}">${icon(i)} ${title}</a>`,
      )
      .join('') +
    `<a class="lan" href="#settings">${icon('wifi')} ${data.publicOrigin ? 'Internet invites' : 'Connecting…'}</a>`
  root.innerHTML = ''
  scrollTo(0, 0)
  if (route === 'home') await dashboard()
  else if (['edit', 'new'].includes(route)) {
    const { editor } = await import('./editor.js')
    await editor(root, id)
  } else if (route === 'library') library()
  else if (route === 'settings') settings()
  else if (['results', 'analytics'].includes(route) && ended.length) {
    const { results } = await import('./reports.js')
    await results(root, route, ended, ended.find((x) => x.code === id) || ended[0])
  } else {
    const title = links.find((x) => x[0] === route)?.[2] || 'Sessions'
    root.innerHTML =
      page(title, `<a href="#library" class="button">${icon('rocket')} Host a quiz</a>`) +
      `<section class="panel">${sessions(route === 'sessions' || route === 'leader' ? data.sessions : route === 'live' ? active : ended)}</section>`
  }
  paint()
  wire()
}
function sessions(list) {
  return list.length
    ? list
        .map(
          (
            s,
          ) => `<div class="row record"><div><div class="line"><span class="tag ${s.state}">${s.state}</span><strong>${esc(s.title)}</strong></div><small>${s.code} · ${stamp(s.created)} · ${s.n} joined</small></div><div class="line">
${s.state === 'lobby' ? `<button data-share="${s.code}">${icon('qr-code')} Invite</button>` : ''}
${s.ended ? `<a class="button" href="#results/${s.code}">Results</a>` : `<a class="button" href="/monitor/${s.code}">${icon('activity')} Monitor</a>`}
<a class="button" href="/leader/${s.code}">${icon('trophy')} ${s.ended ? 'Winners' : 'Leaderboard'}</a>${route === 'sessions' ? `<button class="danger" title="Delete session" aria-label="Delete session" data-delete-session="${s.code}">${icon('trash-2')}</button>` : ''}</div></div>`,
        )
        .join('')
    : empty('No sessions here yet. Host a published quiz to open a lobby.')
}
export async function chart(el, type, labels, values, label = 'Marks', colors) {
  if (!window.Chart) await script('chart')
  if (!el?.isConnected) return
  const pie = type === 'doughnut'
  const bg = colors || ['#54e7ff', '#9074fa', '#ff7096', '#53e6b3', '#ffd485']
  return new Chart(el, {
    type,
    data: {
      labels,
      datasets: [
        {
          label,
          data: values,
          backgroundColor: type === 'line' ? '#328cff27' : bg,
          borderColor: pie ? '#101632' : '#52eaff',
          borderWidth: pie ? 4 : 2,
          borderRadius: type === 'bar' ? 5 : 0,
          tension: 0.28,
          fill: true,
          pointRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: matchMedia('(prefers-reduced-motion:reduce)').matches ? false : { duration: 600 },
      plugins: { legend: { display: pie, position: 'bottom', labels: { color: '#ccdcff' } } },
      scales: pie
        ? {}
        : {
            y: { beginAtZero: true, grid: { color: '#ffffff12' }, ticks: { color: '#93aace' } },
            x: { grid: { display: false }, ticks: { color: '#93aace' } },
          },
    },
  })
}
async function dashboard() {
  const stats = [
    ['layers', 'Total quizzes', data.quizzes.length],
    ['radio', 'Active sessions', active.length],
    ['flag', 'Completed', ended.length],
    ['users', 'Participants', data.sessions.reduce((a, s) => a + s.n, 0)],
    ['gauge', 'Average marks', data.stats.mean],
    ['crown', 'Highest score', data.stats.best],
  ]
  const history = ended
    .filter((s) => s.mean != null)
    .slice(0, 10)
    .reverse()
  root.innerHTML = `<div class="banner enter">${kicker('Game master')}<h1>Command center</h1><p>${data.publicOrigin ? 'Internet quizzes &nbsp; / &nbsp; Link + code required' : esc(data.tunnelStatus)}</p><div class="line">${add}<a href="#library" class="button">${icon('rocket')} Host quiz</a></div></div>
<div class="stats enter">${stats.map(([i, title, n]) => `<div>${icon(i)}<small>${title}</small><b>${n == null ? '—' : 0}</b></div>`).join('')}</div>
<div class="split"><section class="panel"><h3>Average marks</h3><p class="muted">Last 10 scored sessions</p>${history.length ? '<div class="chart"><canvas></canvas></div>' : empty('Finish a session to see score trends.')}</section>
<section class="panel"><h3>Recent activity</h3>${
    [
      ...data.quizzes.map((q) => ({
        time: q.updated,
        text: (q.published ? 'Published' : 'Draft saved') + ' · ' + q.title,
      })),
      ...data.sessions.map((s) => ({
        time: s.ended || s.created,
        text: (s.ended ? 'Ended' : 'Opened') + ' · ' + s.title,
      })),
    ]
      .sort((a, b) => b.time - a.time)
      .slice(0, 5)
      .map((x) => `<div class="record">${esc(x.text)}<small>${stamp(x.time)}</small></div>`)
      .join('') || empty('Create your first quiz to begin.')
  }</section></div>
<section class="panel mt-5"><div class="row"><h3>Open arenas</h3><a class="cyan" href="#sessions">All sessions</a></div>${sessions(active)}</section>`
  $$('.stats b').forEach((el, i) => {
    const n = stats[i][2]
    if (Number.isInteger(n)) counter(el, n)
    else el.textContent = n ?? '—'
  })
  if (history.length)
    await chart(
      $('.chart canvas'),
      'line',
      history.map((s) => s.title.slice(0, 14)),
      history.map((s) => s.mean),
    )
}
function library() {
  root.innerHTML =
    page('Quiz library', add) +
    `<section class="panel">${
      data.quizzes
        .map(
          (
            q,
          ) => `<article class="record row"><div><span class="tag ${q.published ? 'running' : ''}">${q.published ? 'Published' : 'Draft'}</span><h3 class="my-2">${esc(q.title)}</h3><small>${esc(q.category)} · ${q.n} questions · ${q.total} marks</small></div>
<div class="line">${q.published ? `<button class="primary" data-launch="${q.id}">${icon('rocket')} Host</button>` : ''}<a href="#edit/${q.id}" class="button">${icon('pencil')} Edit</a><button data-preview="${q.id}">Preview</button><button title="Duplicate" data-copy="${q.id}">${icon('copy')}</button><button title="Delete" class="danger" data-delete="${q.id}">${icon('trash-2')}</button></div></article>`,
        )
        .join('') || empty('Your library is empty. Create a quiz to add questions.')
    }</section>`
}
function wire() {
  for (const el of $$('[data-delete-session]'))
    el.onclick = async () => {
      if (!confirm('Permanently delete this quiz session and all its student data, answers and results? This cannot be undone.')) return
      el.disabled = true
      try {
        await api('session/' + el.dataset.deleteSession, {}, 'DELETE')
        await render()
        toast('Quiz session deleted')
      } catch (e) {
        toast(e.message)
      } finally {
        el.disabled = false
      }
    }

  for (const el of $$('[data-launch]'))
    el.onclick = async () => {
      el.disabled = true
      try {
        const { code } = await api('launch/' + el.dataset.launch, {})
        location.href = '/monitor/' + code + '#invite'
      } finally {
        el.disabled = false
      }
    }
  for (const el of $$('[data-share]')) el.onclick = () => invite(el.dataset.share, data)
  for (const el of $$('[data-preview]'))
    el.onclick = async () => preview(await api('quiz/' + el.dataset.preview))
  for (const el of $$('[data-copy]'))
    el.onclick = async () => {
      const q = await api('quiz/' + el.dataset.copy)
      await api('quiz', { ...q, id: null, title: q.title.slice(0, 93) + ' (copy)', published: false })
      await render()
    }
  for (const el of $$('[data-delete]'))
    el.onclick = async () => {
      if (confirm('Delete this quiz and its editable questions? Saved results will remain.')) {
        await api('quiz/' + el.dataset.delete, {}, 'DELETE')
        await render()
      }
    }
}
export function preview(q, i = 0) {
  const item = q.questions[i]
  modal(
    q.title,
    `<div class="stack">${q.thumbnail ? `<img class="thumb" src="${q.thumbnail}">` : ''}<div>${esc(q.description)}<p>${esc(q.instructions)}</p></div>${item ? `<div class="eyebrow">Question ${i + 1} / ${q.questions.length} · ${item.seconds}s · ${item.marks} marks</div><h3>${esc(item.title)}</h3>${item.image ? `<img class="thumb" src="${item.image}">` : ''}<div class="answers">${item.options.map((o, j) => `<button data-option="${j}">${esc(o)}</button>`).join('')}</div><div id="explain"></div><div class="row">${i ? btn('arrow-left', 'Previous', 'prev') : ''}${i + 1 < q.questions.length ? btn('arrow-right', 'Next', 'next') : ''}</div>` : 'No questions yet.'}</div>`,
  )
  if ($('#prev')) $('#prev').onclick = () => preview(q, i - 1)
  if ($('#next')) $('#next').onclick = () => preview(q, i + 1)
  $$('[data-option]').forEach(
    (el, j) =>
      (el.onclick = () => {
        $('#explain').textContent =
          (j === item.correct ? 'Correct. ' : 'Correct answer — ' + item.options[item.correct] + '. ') +
          item.explanation
      }),
  )
}
export async function invite(code) {
  let q
  try {
    q = await api('invite/' + code)
  } catch (e) {
    modal(
      'Invitation unavailable',
      `<p>${esc(e.message)}</p>${btn('refresh-cw', 'Try again', 'retryInvite')}`,
    )
    $('#retryInvite').onclick = () => {
      dialog.close()
      invite(code)
    }
    return
  }
  const url = q.url,
    qr = '/api/qr/' + code
  modal(
    'Invite players',
    `<div class="stack">${q.join && q.state === 'lobby' ? '' : '<strong>Registration is closed. Check the session monitor.</strong>'}
     <small>1 · Send the full link or QR</small>
     <img id="qr" src="${qr}" alt="Student invitation link without the code">
     <input readonly id="shareurl" aria-label="Student invitation URL" value="${esc(url)}">
     <div class="line">${btn('copy', 'Copy link', 'copyurl')}<a class="button" download="quizverse-invitation.png" href="${qr}">${icon('download')} QR image</a><a class="button" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(url)}">WhatsApp</a></div>
     <small>2 · Share this code separately</small>
     <div class="row"><h2 class="cyan" id="sharecode">${code}</h2>${btn('copy', 'Copy code', 'copycode')}</div>
     <small>Both are required. Students can use any internet connection. ${q.hosted ? 'Use the complete session URL.' : 'Keep the host and tunnel running.'}</small>
     ${q.public ? `<a class="cyan" target="_blank" href="${esc(url.replace('/join/', '/board/'))}">Public leaderboard ${icon('arrow-up-right')}</a>` : ''}</div>`,
  )
  async function copy(value, label) {
    try {
      await navigator.clipboard.writeText(value)
      toast(label + ' copied')
    } catch {
      window.prompt('Copy ' + label, value)
    }
  }
  $('#copyurl').onclick = () => copy(url, 'Link')
  $('#copycode').onclick = () => copy(code, 'Code')
}
function settings() {
  root.innerHTML =
    page('Settings') +
    `<div class="split"><section class="panel stack"><h3>Internet access</h3><p>${esc(data.tunnelStatus)}</p>
    ${data.publicOrigin ? `<a class="cyan" href="${esc(data.publicOrigin)}/api/health" target="_blank" rel="noopener">Open public health check ↗</a>` : ''}
    <small>Host a quiz and open Invite to share its full URL. ${data.hosted ? 'Use this same domain for the entire session.' : 'A temporary address changes when the launcher restarts.'}</small></section><form class="panel" id="password"><h3>Change admin password</h3>${field('current', 'Current password', '', 'password', 'required autocomplete="current-password"')}${field('password', 'New password', '', 'password', 'required minlength="10" autocomplete="new-password"')}<button>Save and sign out</button></form></div><p>Participation, leaderboard, anti-cheating and scoring controls are set per quiz in Manage questions.</p>`
  $('#password').onsubmit = async (e) => {
    e.preventDefault()
    await api('password', Object.fromEntries(new FormData(e.target)))
    location.href = '/login'
  }
}
