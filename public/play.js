import {
  labelTables,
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
  fx,
  connection,
  fail,
  pad,
  time,
  accuracy,
  animate,
} from './ui.js'
let path,
  link,
  code,
  role,
  socket,
  state,
  offset = 0,
  reported = false,
  joined = false,
  active = false,
  previous = -1,
  clockSynced = false
const isStudent = () => role === 'student'
const key = () => 'qv.ticket.' + code
const now = () => Date.now() + offset
const remain = () => (state.state === 'paused' ? state.remaining : Math.max(0, state.deadline - now()))
const request = (event, body = {}) =>
  new Promise((resolve, reject) => {
    if (!socket.connected) return reject(Error('Connection lost. Reconnecting…'))
    socket.timeout(20000).emit(event, body, (err, res) => {
      if (err || res?.error) return reject(Error(res?.error || 'No reply. Check your connection.'))
      resolve(res)
    })
  })
export async function init(route, id, invitation, details) {
  link = invitation
  path = route
  code = id
  role = path === 'join' ? 'student' : path === 'board' ? 'public' : 'admin'
  header(role === 'admin' ? '<a class="button" href="/admin#sessions">Sessions</a>' : '', !isStudent())
  if (isStudent()) {
    const q = details || (await api('access', { link, code }))
    if (!localStorage.getItem(key())) return entry(q)
  }
  listen()
}
function entry(q) {
  scene('entry')
  main.innerHTML = `<div class="landing"><section class="glass enter">
${q.thumbnail ? `<img class="thumb mb-5" alt="Quiz cover" src="${q.thumbnail}">` : ''}
${kicker(q.category ? esc(q.category) : 'Arena ' + code)}<h1>${esc(q.title)}</h1>
<small>${q.count} questions &nbsp; / &nbsp; ${q.total} marks</small>
<p class="whitespace-pre-line">${esc(q.description)}${q.description && q.instructions ? '\n\n' : ''}${esc(q.instructions)}</p>
${q.join && q.state === 'lobby' ? `<form>${field('name', 'Student name', '', 'text', 'required maxlength="64" autocomplete="name"')}${field('roll', 'Roll number', '', 'text', 'required maxlength="40"')}${field('department', 'Department / class (optional)', '', 'text', 'maxlength="80"')}<button class="primary">Join quiz ${icon('arrow-right')}</button></form>${connection()}` : '<p>Registration is closed.</p><a class="button" href="/">Return home</a>'}</section></div>`
  paint()
  if ($('form'))
    $('form').onsubmit = async (e) => {
      e.preventDefault()
      const b = $('form button')
      b.disabled = true
      try {
        localStorage.setItem('qv.check', '1')
        const { secret } = await api('register', {
          ...Object.fromEntries(new FormData(e.target)),
          link,
          code,
        })
        localStorage.setItem(key(), secret)
        localStorage.setItem('qv.code.' + link, code)
        listen()
      } catch (e) {
        b.disabled = false
        toast(e.message)
      }
    }
}
function listen() {
  socket = io({ autoConnect: false, reconnection: true, reconnectionDelayMax: 5000, timeout: 30000 })
  let attempt = 0
  socket.on('connect', async () => {
    const current = ++attempt
    const sent = Date.now()
    try {
      const res = await request('watch', {
        code,
        link,
        role,
        secret: isStudent() ? localStorage.getItem(key()) : undefined,
      })
      offset = res.now - (Date.now() + sent) / 2
      clockSynced = true
      joined = true
      $('#linkState').innerHTML = '<b class="dot"></b><span>Connected</span>'
      if (!reported && isStudent() && performance.getEntriesByType('navigation')[0]?.type === 'reload')
        violate('reload')
      reported = true
      if (path === 'monitor' && location.hash === '#invite' && state?.state === 'lobby') {
        history.replaceState({}, '', location.pathname)
        ;(await import('./admin.js')).invite(code)
      }
    } catch (e) {
      if (!socket.connected || current !== attempt) return
      socket.disconnect()
      fail(e)
    }
  })
  socket.on('disconnect', (reason) => {
    joined = false
    clockSynced = false
    $('#linkState').textContent = 'Offline'
    toast(
      reason === 'io server disconnect'
        ? 'Session expired. Sign in again.'
        : 'Disconnected. Reconnecting to the arena…',
    )
  })
  socket.on('connect_error', () => {
    $('#linkState').textContent = 'Retrying'
    toast('Host unreachable. Check your internet connection and the host.')
  })
  socket.on('state', (s) => {
    state = s
    if (!clockSynced) offset = s.now - Date.now()
    student(s)
  })
  socket.on('board', (s) => {
    if (!clockSynced) offset = s.now - Date.now()
    state = s
    if (path === 'monitor') monitor(s)
    else board(s)
  })
  socket.on('lobby', ({ count, names }) => {
    if ($('#joined')) {
      counter($('#joined'), count)
      $('#activity').innerHTML = names
        .map((n) => `<div><b class="dot"></b>${esc(n)} <small>joined</small></div>`)
        .join('')
    }
  })
  socket.on('locked', locked)
  socket.on('warning', ({ n, type }) => {
    state.strikes = n
    toast(
      (n >= state.settings.limit - 1 ? 'Final warning' : 'Warning') +
        ' · ' +
        type +
        ' · ' +
        n +
        ' / ' +
        state.settings.limit,
    )
  })
  if (isStudent()) integrity()
  socket.connect()
  setInterval(async () => {
    if (joined && socket.connected) {
      let t = Date.now()
      const res = await request('clock').catch(() => null)
      if (res && Date.now() - t < 500) offset = res.now - (Date.now() + t) / 2
    }
  }, 8000)
  setInterval(tick, 55)
}
function violate(type) {
  if (active && state?.settings[type] && socket.connected) request('violation', { type }).catch(() => {})
}
function integrity() {
  for (const type of ['copy', 'paste', 'contextmenu', 'selectstart'])
    document.addEventListener(type, (e) => {
      const k = type === 'selectstart' ? 'selection' : type
      if (active && state.settings[k]) {
        e.preventDefault()
        violate(k)
      }
    })
  addEventListener('blur', () => violate('blur'))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) violate('hidden')
  })
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) violate('fullscreen')
  })
}
function tick() {
  if (!state) return
  const ms = remain(),
    n = Math.ceil(ms / 1000)
  if ($('#timer')) {
    $('#timer').textContent = n
    $('#timer').style.setProperty('--deg', Math.min(360, (360 * ms) / (state.seconds * 1000 || 3800)) + 'deg')
    $('#timer').classList.toggle('urgent', n <= 5 && state.state === 'running')
    if (previous !== n && n <= 5 && n && state.state === 'running') fx('danger')
    if (!ms && active) $$('.answer').forEach((b) => (b.disabled = true))
    previous = n
  }
  if ($('#count') && state.state === 'countdown') {
    const value = Math.ceil((ms - 800) / 1000),
      label = value > 0 ? value + '' : 'LET’S PLAY!'
    if ($('#count').textContent !== label) {
      $('#count').textContent = label
      fx(value > 0 ? 'tick' : 'start')
      if (animate)
        gsap.fromTo(
          '#count',
          { scale: 1.55, opacity: 0.12, filter: 'blur(8px)' },
          { scale: 1, opacity: 1, duration: 0.36, filter: 'blur(0)' },
        )
    }
  }
}
function student(s) {
  if (dialog.open && $('#liveRanks')) dialog.close()
  active = !s.dq && s.state === 'running'
  previous = -1
  document.body.classList.toggle('noSelect', active && s.settings.selection)
  scrollTo(0, 0)
  if (s.dq) {
    scene('entry')
    main.innerHTML = `<div class="landing"><div class="glass">${kicker('Session closed')}<h2>Disqualified</h2><p>Contact your game master for details.</p><a class="button" href="/">Return home</a></div></div>`
    return
  }
  if (s.state === 'ended') return result(s)
  if (s.state === 'lobby') {
    scene('lobby')
    main.innerHTML = `<div class="landing"><section class="waiting enter">${kicker('Entering the arena')}<h1>${esc(s.title)}</h1><p>Welcome, <strong>${esc(s.name)}</strong></p>
<div class="waitingStatus"><b class="dot"></b> WAITING FOR GAME MASTER</div>
<div class="line my-5">${icon('users')} <b id="joined">0</b> players joined</div><div id="activity"></div>
<small class="block mt-5">Activity monitoring may be enabled. Stay on this page during play. ${s.settings.auto ? 'Disqualification at ' + s.settings.limit + ' violations.' : ''}</small>
${s.public ? `<a class="button mt-4" target="_blank" href="/board/${link || code}">Live leaderboard ${icon('arrow-up-right')}</a>` : ''}</section></div>`
  } else if (s.state === 'countdown') {
    scene('countdown')
    main.innerHTML = `<div class="countdown"><div id="count"></div></div>`
    tick()
  } else if (s.state === 'paused') {
    scene('game')
    main.innerHTML = `<div class="countdown"><div class="text-center">${kicker('Time frozen')}<h1>Game paused</h1><p>Question ${s.idx + 1} · ${(s.remaining / 1000).toFixed(1)}s left</p></div></div>`
  } else {
    scene('game')
    const q = s.question
    main.innerHTML = `<section class="game">
<div class="row hud"><div><div class="eyebrow">${esc(s.title)}</div><strong>Question ${pad(s.idx + 1)} <span class="muted">/ ${pad(s.count)}</span></strong></div><div class="line">${s.settings.score ? `<div class="score">${icon('zap')}<b id="score">${s.score}</b> pts</div>` : ''}<div id="timer"></div></div></div>
<div class="progress"><div style="width:${(100 * (s.idx + 1)) / s.count}%"></div></div>
<div class="question enter">${q.image ? `<img alt="Question illustration" src="${q.image}">` : ''}<div><div class="eyebrow">+${q.marks} ${q.marks === 1 ? 'mark' : 'marks'} ${q.penalty ? ' / −' + q.penalty + ' wrong' : ''}</div><h2>${esc(q.title)}</h2></div></div>
<div class="answers">${q.options.map((o, i) => `<button class="answer enter" data-answer="${i}"><b>${'ABCD'[i]}</b><span>${esc(o)}</span></button>`).join('')}</div>
<div class="feedback"><span id="receipt">Tap one answer to lock it in</span>${s.public ? btn('trophy', 'Live ranks', 'liveButton') : ''}</div></section>`
    if ($('#liveButton'))
      $('#liveButton').onclick = () => {
        modal(
          'Live rankings',
          '<small>The timer keeps running. This view closes at the next question.</small><div id="liveRanks"></div>',
        )
        const display = io({ forceNew: true })
        display.on('connect', () =>
          display.emit('watch', { role: 'public', code, link }, (reply) => {
            if (reply.error) toast(reply.error)
          }),
        )
        display.on('board', (data) => {
          if ($('#liveRanks')) {
            $('#liveRanks').innerHTML = table(data.rows)
            labelTables(dialog)
          }
        })
        dialog.addEventListener('close', () => display.close(), { once: true })
      }
    for (const el of $$('.answer'))
      el.onclick = async () => {
        if (!active || !remain() || !joined) return toast('Waiting for the host')
        $$('.answer').forEach((x) => (x.disabled = true))
        el.classList.add('chosen')
        $('#receipt').textContent = 'Saving…'
        try {
          await request('answer', { idx: s.idx, choice: +el.dataset.answer })
        } catch (e) {
          toast(e.message)
          if (socket.connected) await request('sync')
        }
      }
    if (s.choice >= 0) locked(s)
    tick()
  }
  paint()
}
function locked(r) {
  if (r.idx !== state.idx || !$('.answer')) return
  $$('.answer').forEach((el, i) => {
    el.disabled = true
    el.classList.toggle('chosen', i === r.choice)
  })
  if ($('#score')) counter($('#score'), r.score)
  const picked = $('.chosen')
  if (typeof r.correct === 'boolean') {
    fx(r.correct ? 'good' : 'bad')
    picked.classList.add(r.correct ? 'good' : 'bad')
  }
  $('#receipt').textContent =
    (r.correct === true ? 'Correct! ' : r.correct === false ? 'Incorrect. ' : '') +
    'Answer saved · Waiting for the next round'
}
function result(s) {
  scene('result')
  const p = s.result
  main.innerHTML = `<div class="landing"><section class="glass enter">${kicker('Match complete')}<h1>Rank #${p.rank}</h1><p>${esc(s.name)} · ${esc(s.roll)}</p><div class="tally"><b id="total">0</b> / ${s.total} <span class="tag">${p.score >= s.passing ? 'Passed' : 'Below pass mark'}</span></div>
<div class="mini">${[
    ['Questions', s.count],
    ['Correct', p.correct],
    ['Wrong', p.wrong],
    ['Unanswered', p.unanswered],
    ['Accuracy', accuracy(p)],
    ['Time', time(p.ms)],
  ]
    .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`)
    .join('')}</div>
<div class="line">${s.review ? btn('list-checks', 'Review', 'review') : ''}${s.public ? `<a class="button primary" href="/board/${link || code}">Winners</a>` : ''}<a href="/" class="button">Exit</a></div></section></div>`
  paint()
  counter($('#total'), p.score)
  fx('victory')
  if (s.review)
    $('#review').onclick = () =>
      modal(
        'Answer review',
        s.review
          .map(
            (q, i) =>
              `<div class="record"><strong>${i + 1}. ${esc(q.title)}</strong>${q.image ? `<img class="thumb" src="${q.image}">` : ''}<p>Your answer · ${esc(q.chosen ?? 'Skipped')}<br><span class="cyan">Correct · ${esc(q.correct)}</span></p>${esc(q.explanation)}</div>`,
          )
          .join(''),
      )
}
const table = (rows, monitor = false) =>
  `<div class="tableWrap"><table><thead><tr><th>Rank</th><th>Player</th><th>Roll</th><th>Score</th><th>Correct</th><th>Accuracy</th><th>Status</th>${monitor ? '<th>Alerts</th><th>Action</th>' : ''}</tr></thead><tbody>${rows.map((p) => `<tr data-key="${esc(p.id ?? p.key)}" class="${p.rank === 1 ? 'winner' : ''}"><td>${p.rank ? '#' + p.rank : '—'}</td><td>${esc(p.name)}</td><td>${esc(p.roll)}</td><td class="points">${p.score}</td><td>${p.correct}</td><td>${accuracy(p)}</td><td>${monitor && !p.online && !p.dq && p.status !== 'Completed' ? 'Offline' : p.status}</td>${monitor ? `<td>${p.strikes}</td><td>${p.dq || state.state === 'ended' ? '—' : `<button class="danger" data-dq="${p.id}">Disqualify</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>${rows.length ? '' : '<p>Waiting for players…</p>'}</div>`
function monitor(s) {
  scene('monitor')
  const rows = s.rows,
    lobby = s.state === 'lobby',
    done = s.state === 'ended',
    running = s.state === 'running'
  const stats = [
    ['Joined', rows.length],
    ['Active', rows.filter((p) => p.online && !p.dq && !done).length],
    ['Disconnected', rows.filter((p) => !p.online && !p.dq && !done).length],
    ['Completed', rows.filter((p) => p.status === 'Completed').length],
  ]
  if (!$('#control'))
    main.innerHTML = `<section class="control"><div id="control"></div><section class="panel mt-5"><h3>Player telemetry</h3><div id="people"></div></section><section class="panel mt-5"><h3>Violation log</h3><div id="alerts"></div></section></section>`
  const stamp = [s.state, s.idx, s.admission, stats.map((x) => x[1])].join('/')
  if ($('#control').dataset.stamp !== stamp) {
    $('#control').dataset.stamp = stamp
    $('#control').innerHTML =
      `<div class="row"><div>${kicker('Live monitoring / ' + s.code)}<h1>${esc(s.title)}</h1></div><div class="line">${lobby ? btn(s.admission ? 'lock' : 'lock-open', s.admission ? 'Close registration' : 'Open registration', 'admission') + btn('qr-code', 'Invite', 'invite') : ''}<a class="button" target="_blank" href="/leader/${code}">${icon('trophy')} ${done ? 'Winners' : 'Leaderboard'}</a>${s.public ? `<a class="button" target="_blank" href="/board/${link || code}">Public display ${icon('arrow-up-right')}</a>` : ''}</div></div>
<div class="stats">${stats.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
<div class="panel glint row"><div class="line">${running || s.state === 'paused' ? '<div id="timer"></div>' : ''}<div><div class="eyebrow">${s.state} ${s.idx >= 0 ? ' / Q' + (s.idx + 1) + ' of ' + s.count : ''}</div>${done ? 'Results saved' : esc(s.prompt) || 'Game master control'}</div></div>
<div class="line">${lobby ? btn('play', 'Start quiz', 'start', 'primary') : running ? btn('pause', 'Pause', 'pause') + (s.next ? btn('skip-forward', 'Next question', 'next') : '') : s.state === 'paused' ? btn('play', 'Resume', 'resume', 'primary') : ''}${done ? `<a class="button primary" href="/admin#results/${code}">Results</a>` : btn('square', 'End quiz', 'end', 'danger')}</div></div>`
  }
  $('#people').innerHTML = table(rows, true)
  labelTables()
  $('#alerts').innerHTML =
    s.alerts
      .map(
        (a) =>
          `<div class="row record"><b>${esc(a.name)} · ${esc(a.type)}</b><small>${new Date(a.at).toLocaleTimeString()}</small></div>`,
      )
      .join('') || '<p>No violations recorded.</p>'
  for (const action of ['start', 'pause', 'resume', 'end', 'next', 'admission'])
    if ($('#' + action))
      $('#' + action).onclick = () => {
        if (action === 'end' && !confirm('End the quiz and save final scores?')) return
        return request('control', { action, idx: s.idx })
      }
  $$('[data-dq]').forEach(
    (el) =>
      (el.onclick = () => {
        if (confirm('Disqualify this student?'))
          return request('control', { action: 'dq', id: +el.dataset.dq })
      }),
  )
  if ($('#invite')) $('#invite').onclick = async () => (await import('./admin.js')).invite(code)
  lucide.createIcons()
  tick()
}
function board(s) {
  if (s.state === 'ended') {
    if (!$('#fullRanks')) winners(s)
    return
  }
  scene('board')
  if (!$('#ranks'))
    main.innerHTML = `<section class="board"><div class="boardTop">${kicker(s.state === 'ended' ? 'Final standings' : 'Live leaderboard')}<h1>${esc(s.title)}</h1><p id="phase"></p></div><section id="ranks" class="panel"></section></section>`
  $('#phase').textContent =
    s.state.toUpperCase() +
    '  /  ' +
    s.rows.length +
    ' players' +
    (s.idx >= 0 ? '  /  Q' + (s.idx + 1) + ' of ' + s.count : '')
  const prior = new Map(
    $$('[data-key]').map((el) => [
      el.dataset.key,
      [el.getBoundingClientRect().top, +$('.points', el).textContent],
    ]),
  )
  $('#ranks').innerHTML = table(s.rows)
  labelTables()
  let changed = false
  for (const el of $$('[data-key]')) {
    const old = prior.get(el.dataset.key)
    if (!old) continue
    const y = old[0] - el.getBoundingClientRect().top
    if (y && animate) {
      changed = true
      gsap.from(el, { y, duration: 0.55, ease: 'power3.out' })
    }
    const pts = $('.points', el),
      v = +pts.textContent
    if (v !== old[1]) {
      pts.textContent = old[1]
      counter(pts, v)
    }
  }
  if (changed) fx('rank')
}
function winners(s) {
  if ($('#reveal')) return
  scene('winners')
  const top = s.rows.filter((p) => p.rank).slice(0, 5)
  main.innerHTML = `<section class="board"><div id="reveal">${kicker('Final podium')}<h1>${esc(s.title)}</h1><p id="callout">${top.length ? 'Presenting the finalists' : 'No eligible finishers'}</p><div id="places" class="stack"></div><div class="line mt-5">${btn('list-ordered', 'Full rankings', 'fullRanks')}${top.length ? btn('rotate-ccw', 'Replay', 'again') : ''}</div></div></section>`
  let timer
  function show() {
    clearInterval(timer)
    $('#places').innerHTML = ''
    let i = top.length
    function step() {
      if (!i) return clearInterval(timer)
      const p = top[--i]
      $('#callout').textContent = i === 0 ? 'Champion · ' + p.name : 'Place ' + (i + 1) + ' · ' + p.name
      $('#places').insertAdjacentHTML(
        'afterbegin',
        `<article class="place p${i}"><span>#${p.rank}</span><strong>${esc(p.name)}</strong><b>0</b></article>`,
      )
      const el = $('#places').firstElementChild
      counter($('b', el), p.score)
      fx(i ? 'rank' : 'victory')
      if (animate) gsap.from(el, { x: 55, rotationX: 45, opacity: 0, duration: 0.8, ease: 'power3.out' })
    }
    if (!animate) {
      while (i) step()
    } else {
      step()
      timer = setInterval(step, 1500)
    }
  }
  $('#fullRanks').onclick = () => {
    clearInterval(timer)
    main.innerHTML =
      '<section class="board"><h2>Final rankings</h2><div class="panel mt-5" id="ranks"></div><button class="mt-5" id="fullRanks">Back to winners</button></section>'
    $('#ranks').innerHTML = table(s.rows)
    labelTables()
    $('#fullRanks').onclick = () => winners(s)
  }
  if ($('#again')) $('#again').onclick = show
  paint()
  show()
}
