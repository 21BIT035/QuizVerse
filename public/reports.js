import {
  labelTables,
  $,
  $$,
  esc,
  btn,
  script,
  download,
  modal,
  time,
  accuracy,
  stamp,
  icon,
  kicker,
} from './ui.js'
import { api } from './ui.js'
import { chart } from './admin.js'
export async function results(root, route, ended, s) {
  const report = await api('report/' + s.code)
  root.innerHTML = `<div class="row heading"><div>${kicker('Match archive')}<h1>${route === 'analytics' ? 'Analytics' : 'Results'}</h1></div><select id="session">${ended.map((x) => `<option value="${x.code}" ${s.code === x.code ? 'selected' : ''}>${esc(x.title)} · ${x.code} · ${stamp(x.ended)}</option>`).join('')}</select></div><div class="line mb-5"><a class="button" href="#${route === 'results' ? 'analytics' : 'results'}/${s.code}">${route === 'results' ? 'Analytics' : 'Results'}</a><a class="button" href="/leader/${s.code}">Winners</a>${btn('download', 'CSV', 'csv')}${btn('file-down', 'Full report', 'report')}${btn('printer', 'Print / PDF', 'print')}</div><div id="reportBody"></div>`
  $('#session').onchange = (e) => (location.hash = route + '/' + e.target.value)
  $('#report').onclick = () =>
    download('report-' + s.code + '.json', JSON.stringify(report, null, 2), 'application/json')
  $('#print').onclick = () => window.print()
  const status = (p) => (p.dq ? 'Disqualified' : p.score >= report.passing ? 'Passed' : 'Failed')
  let filtered = report.rows
  $('#csv').onclick = async () => {
    if (!window.Papa) await script('papa')
    const data = filtered.map((p) => [
      p.rank,
      p.name,
      p.roll,
      p.department,
      p.score,
      report.total,
      p.correct,
      p.wrong,
      p.unanswered,
      accuracy(p),
      p.ms,
      p.strikes,
      status(p),
    ])
    download(
      s.code + '.csv',
      Papa.unparse(
        {
          fields: [
            'rank',
            'name',
            'roll',
            'class',
            'score',
            'total',
            'correct',
            'wrong',
            'unanswered',
            'accuracy',
            'time_ms',
            'violations',
            'status',
          ],
          data,
        },
        { escapeFormulae: /^[=+\-@\t\r]/ },
      ),
      'text/csv',
    )
  }
  const box = $('#reportBody')
  if (route === 'analytics') {
    const players = report.rows.filter((p) => !p.dq),
      ids = new Set(players.map((p) => p.id))
    if (!players.length) {
      box.innerHTML = '<p>No eligible participants to analyze.</p>'
      return
    }
    const right = players.reduce((n, p) => n + p.correct, 0),
      wrong = players.reduce((n, p) => n + p.wrong, 0)
    const counts = report.questions.map(() => 0),
      dist = new Map()
    for (const a of report.answers) if (ids.has(a.participant)) counts[a.idx] += a.correct
    for (const p of players) dist.set(p.score, (dist.get(p.score) || 0) + 1)
    const keys = [...dist.keys()].sort((a, b) => a - b)
    box.innerHTML = `<div class="stats"><div><small>Average marks</small><b>${s.mean}</b></div><div><small>Highest</small><b>${s.best}</b></div><div><small>Eligible</small><b>${players.length}</b></div></div>
<div class="split">${['Score distribution', 'Correct vs wrong', 'Question accuracy', 'Average vs available marks'].map((t, i) => `<section class="panel"><h3>${t}</h3><div class="chart mt-4"><canvas id="c${i}"></canvas></div></section>`).join('')}</div>
<section class="panel mt-5"><h3>Most difficult questions</h3><p class="muted">Correct answers as a share of all eligible players. Skipped questions count as unanswered.</p>${counts
      .map((n, i) => ({ n, i }))
      .sort((a, b) => a.n - b.n)
      .slice(0, 5)
      .map(
        ({ n, i }) =>
          `<div class="row record"><span>Q${i + 1} · ${esc(report.questions[i].title)}</span><b class="cyan">${Math.round((100 * n) / players.length)}%</b></div>`,
      )
      .join('')}</section>`
    await chart(
      $('#c0'),
      'bar',
      keys,
      keys.map((k) => dist.get(k)),
      'Players',
    )
    await chart(
      $('#c1'),
      'doughnut',
      ['Correct', 'Wrong', 'Skipped'],
      [right, wrong, players.length * counts.length - right - wrong],
      'Answers',
      ['#4cecc4', '#ff6a98', '#7668d6'],
    )
    await chart(
      $('#c2'),
      'bar',
      counts.map((_, i) => 'Q' + (i + 1)),
      counts.map((n) => Math.round((100 * n) / players.length)),
      'Correct %',
    )
    await chart($('#c3'), 'bar', ['Average', 'Total'], [s.mean, report.total])
    return
  }
  box.innerHTML = `<section class="panel"><div class="filters"><input id="query" placeholder="Search name, roll or class"><select id="filter"><option value="">All outcomes</option><option>Passed</option><option>Failed</option><option>Disqualified</option></select><select id="sort"><option value="rank">Rank</option><option value="name">Name A–Z</option><option value="score">Highest score</option><option value="ms">Fastest</option><option value="strikes">Most violations</option></select></div><div id="rows"></div><div class="row mt-5">${btn('chevron-left', 'Previous', 'prior')}<span id="pages"></span>${btn('chevron-right', 'Next', 'after')}</div></section>`
  let page = 0
  function detail(p) {
    const answers = report.answers.filter((a) => a.participant === p.id)
    modal(
      p.name,
      `<div class="line">${esc(p.roll)} · ${esc(p.department)} · ${p.score}/${report.total} · ${status(p)}</div><p>${p.correct} correct · ${p.wrong} wrong · ${p.unanswered} skipped · ${time(p.ms)}</p>${report.violations
        .filter((v) => v.participant === p.id)
        .map((v) => `<p>${stamp(v.at)} · ${esc(v.type)}</p>`)
        .join('')}${report.questions
        .map((q, i) => {
          const a = answers.find((x) => x.idx === i)
          return `<div class="record"><b>${i + 1}. ${esc(q.title)}</b><small>Response · ${esc(q.options[a?.choice] ?? 'Skipped')} / ${a?.points ?? 0} pts / ${time(a?.ms || 0)}</small><span class="cyan">Correct · ${esc(q.options[q.correct])}</span></div>`
        })
        .join('')}`,
    )
  }
  function show() {
    const search = $('#query').value.toLowerCase(),
      filter = $('#filter').value,
      sort = $('#sort').value
    filtered = report.rows
      .filter(
        (p) =>
          (!filter || filter === status(p)) &&
          [p.name, p.roll, p.department].join(' ').toLowerCase().includes(search),
      )
      .sort((a, b) =>
        sort === 'name'
          ? a.name.localeCompare(b.name)
          : sort === 'rank'
            ? (a.rank ?? Infinity) - (b.rank ?? Infinity)
            : sort === 'ms'
              ? a.ms - b.ms
              : b[sort] - a[sort],
      )
    const pages = Math.max(1, Math.ceil(filtered.length / 12))
    $('#pages').textContent = `${page + 1} / ${pages} · ${filtered.length} students`
    $('#prior').disabled = page === 0
    $('#after').disabled = page + 1 >= pages
    $('#rows').innerHTML =
      `<div class="tableWrap"><table><thead><tr>${['Rank', 'Student', 'Roll', 'Score', 'Correct', 'Wrong', 'Skipped', 'Accuracy', 'Time', 'Result', ''].map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${filtered
        .slice(page * 12, page * 12 + 12)
        .map(
          (p) =>
            `<tr><td>${p.rank || '—'}</td><td>${esc(p.name)}</td><td>${esc(p.roll)}</td><td>${p.score}/${report.total}</td><td>${p.correct}</td><td>${p.wrong}</td><td>${p.unanswered}</td><td>${accuracy(p)}</td><td>${time(p.ms)}</td><td>${status(p)}</td><td><button data-person="${p.id}">Details</button></td></tr>`,
        )
        .join('')}</tbody></table></div>`
    labelTables()
    $$('[data-person]').forEach(
      (el) => (el.onclick = () => detail(filtered.find((x) => x.id === +el.dataset.person))),
    )
  }
  $('#prior').onclick = () => {
    page--
    show()
  }
  $('#after').onclick = () => {
    page++
    show()
  }
  for (const el of $$('.filters>*'))
    el.oninput = () => {
      page = 0
      show()
    }
  show()
}
