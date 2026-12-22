import {
  $,
  $$,
  api,
  btn,
  icon,
  field,
  check,
  kicker,
  esc,
  paint,
  modal,
  dialog,
  toast,
  download,
  script,
  pad,
} from './ui.js'
import { preview } from './admin.js'
const flags = {
  negative: 'Apply negative marks',
  randomQuestions: 'Shuffle questions',
  randomOptions: 'Shuffle options',
  join: 'Allow students to join',
  score: 'Show live score and feedback',
  reveal: 'Reveal answers after completion',
  public: 'Public leaderboard',
  next: 'Allow manual next question',
}
const integrity = {
  copy: 'Block copy',
  paste: 'Block paste',
  selection: 'Block text selection',
  contextmenu: 'Block right-click',
  blur: 'Detect tab focus loss',
  hidden: 'Detect hidden page',
  fullscreen: 'Detect fullscreen exit',
  reload: 'Detect reload',
  auto: 'Disqualify at limit',
}
const area = (key, label, text = '', limit = 2000) =>
  `<label>${label}<textarea name="${key}" maxlength="${limit}">${esc(text)}</textarea></label>`
const number = (key, label, value, min = 0, max = 100000) =>
  field(key, label, value, 'number', `min="${min}" max="${max}" required`)
async function compress(file) {
  if (!file) return ''
  const img = await createImageBitmap(file),
    scale = Math.min(1, 1400 / Math.max(img.width, img.height)),
    c = document.createElement('canvas')
  c.width = img.width * scale
  c.height = img.height * scale
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  img.close()
  return c.toDataURL('image/webp', 0.82)
}
function imageField(id, img, label) {
  return `<label>${label}<input type="file" accept="image/png,image/jpeg,image/webp" id="${id}"></label><div id="${id}View">${img ? `<img src="${img}" class="thumb">` : ''}</div>${btn('x', 'Remove image', id + 'Clear')}`
}
function attach(id, obj, key) {
  const file = $('#' + id),
    view = $('#' + id + 'View'),
    clear = $('#' + id + 'Clear')
  function update(src) {
    obj[key] = src
    view.innerHTML = src ? `<img src="${src}" class="thumb">` : ''
    clear.hidden = !src
    clear.style.display = src ? '' : 'none'
  }
  update(obj[key])
  file.onchange = async () => {
    const form = file.closest('form')
    form.dataset.pending = '1'
    try {
      update(await compress(file.files[0]))
    } finally {
      delete form.dataset.pending
    }
  }
  clear.onclick = () => {
    file.value = ''
    update('')
  }
}
function parseQuestion(q) {
  const { type, title, options, correct, marks, penalty, seconds, image = '', explanation = '' } = q
  if (
    !['mcq', 'boolean', 'image'].includes(type) ||
    typeof title !== 'string' ||
    !Array.isArray(options) ||
    !options.every((v) => typeof v === 'string') ||
    typeof image !== 'string' ||
    (image && !/^data:image\/(png|jpeg|webp);base64,[\w+/]+=*$/.test(image)) ||
    typeof explanation !== 'string'
  )
    throw Error('Invalid question or image format.')
  return {
    type,
    title,
    options,
    correct: Number(correct),
    marks: Number(marks),
    penalty: Number(penalty || 0),
    seconds: Number(seconds),
    image,
    explanation,
  }
}
export async function editor(root, id) {
  const q = id
    ? await api('quiz/' + id)
    : {
        settings: {
          join: true,
          score: true,
          copy: true,
          paste: true,
          selection: true,
          contextmenu: true,
          hidden: true,
          reload: true,
          limit: 3,
        },
        questions: [],
        total: 0,
        passing: 0,
      }
  const list = q.questions,
    settings = q.settings
  const toggles = (group) =>
    `<div class="grid gap-4 sm:grid-cols-2">${Object.entries(group)
      .map(([k, v]) => check(k, v, settings[k]))
      .join('')}</div>`
  root.innerHTML = `<div class="row heading"><div>${kicker('Admin controlled')}<h1>${id ? 'Edit' : 'Create'} quiz</h1></div><a href="#library" class="button">Quiz library</a></div>
<form id="author"><section class="panel stack"><h3>Quiz details</h3><div class="split"><div class="stack">${field('title', 'Quiz name', q.title, 'text', 'required maxlength="100"')}${field('category', 'Category', q.category)}${area('description', 'Description', q.description)}${area('instructions', 'Instructions for students', q.instructions, 4000)}</div><div class="stack content-start">${imageField('thumbnail', q.thumbnail, 'Thumbnail')}<div class="split">${number('total', 'Total marks', q.total, 0, 1e9)}${number('passing', 'Passing marks', q.passing, 0, 1e9)}</div><div class="muted">The total must match the sum of question marks when publishing.</div></div></div></section>
<section class="panel stack"><h3>Game rules</h3>${toggles(flags)}<small>Questions and options shuffle once for the whole room. Public scores can reveal progress even when personal feedback is off.</small></section>
<details class="panel"><summary>Integrity controls</summary><div class="stack mt-4">${toggles(integrity)}${number('limit', 'Maximum violations before action', settings.limit, 1, 100)}<small>Warning only unless disqualification is checked. Detection is best effort. Focus changes can have innocent causes.</small></div></details>
<section class="panel stack"><div class="row"><h3>Question bank</h3>${btn('plus', 'Add question', 'add', 'primary')}</div><div class="line">${btn('upload', 'Import', 'import')}<input type="file" id="file" accept=".json,.csv" style="display:none">${btn('download', 'JSON', 'json')}${btn('download', 'CSV', 'csv')}<span id="sum" class="muted"></span></div><div id="questions"></div></section>
<div class="line savebar">${btn('play', 'Preview', 'preview')}<button value="draft">Save draft</button><button value="publish" class="primary">Publish ${icon('check')}</button></div></form>`
  const form = $('#author'),
    total = form.elements.total
  attach('thumbnail', q, 'thumbnail')
  const sum = () => list.reduce((a, b) => a + Number(b.marks), 0)
  function refresh(update = true) {
    if (update) total.value = sum()
    $('#sum').textContent = list.length + ' questions · ' + sum() + ' marks'
    $('#questions').innerHTML =
      list
        .map(
          (item, i) =>
            `<div class="record row"><div><b class="cyan">${pad(i + 1)}</b> &nbsp; ${esc(item.title)}<small>${esc(item.type)} · ${item.seconds}s · ${item.marks} marks</small></div><div class="line">${[
              ['arrow-up', 'Up'],
              ['arrow-down', 'Down'],
              ['pencil', 'Edit'],
              ['copy', 'Duplicate'],
              ['trash-2', 'Delete'],
            ]
              .map(
                ([iconName, label]) =>
                  `<button type="button" class="square" title="${label}" data-q="${i}" data-action="${label}">${icon(iconName)}</button>`,
              )
              .join('')}</div></div>`,
        )
        .join('') || '<p>Add a question or import a JSON or CSV question bank.</p>'
    $$('[data-q]').forEach(
      (el) =>
        (el.onclick = () => {
          const i = +el.dataset.q,
            a = el.dataset.action
          if (a === 'Edit') return edit(i)
          if (a === 'Duplicate') list.splice(i, 0, JSON.parse(JSON.stringify(list[i])))
          if (a === 'Delete' && confirm('Remove this question?')) list.splice(i, 1)
          if ((a === 'Down' && i < list.length - 1) || (a === 'Up' && i > 0)) {
            const j = i + (a === 'Up' ? -1 : 1)
            ;[list[i], list[j]] = [list[j], list[i]]
          }
          refresh()
        }),
    )
    paint($('#questions'))
  }
  function edit(i) {
    const item = { ...list[i] },
      isNew = !list[i]
    modal(
      isNew ? 'New question' : 'Edit question',
      `<form id="item"><label>Type<select name="type"><option value="mcq">Multiple choice</option><option value="boolean">True / False</option><option value="image">Image-based</option></select></label>
${field('title', 'Question', item.title, 'text', 'required maxlength="1500"')}
<div>${imageField('photo', item.image, 'Question image')}</div>
<small>Select the correct answer with the radio button.</small><div id="opts" class="stack"></div>
<div class="grid grid-cols-3 gap-3">${number('marks', 'Marks', item.marks ?? 1, 1)}${number('penalty', 'Penalty', item.penalty ?? 0)}${number('seconds', 'Seconds', item.seconds ?? 30, 1, 3600)}</div>
${area('explanation', 'Explanation', item.explanation, 3000)}
<button class="primary">Save question</button></form>`,
    )
    attach('photo', item, 'image')
    const f = $('#item'),
      type = f.elements.type
    type.value = item.type || 'mcq'
    function opts() {
      const tf = type.value === 'boolean'
      $('#opts').innerHTML = (
        tf ? ['True', 'False'] : (item.type !== 'boolean' && item.options) || ['', '', '', '']
      )
        .map(
          (v, j) =>
            `<div class="line"><input type="radio" aria-label="Correct option ${j + 1}" name="correct" required value="${j}" ${j === item.correct ? 'checked' : ''}><input style="flex:1" name="option" placeholder="Option ${j + 1}" required maxlength="500" ${tf ? 'readonly' : ''} value="${esc(v)}"></div>`,
        )
        .join('')
    }
    type.onchange = () => {
      const values = $$('#opts [name=option]').map((el) => el.value)
      if (values.length === 4) {
        item.options = values
        item.type = 'mcq'
      }
      item.correct = Number($('#opts input:checked')?.value)
      opts()
    }
    opts()
    f.onsubmit = (e) => {
      e.preventDefault()
      if (f.dataset.pending) return toast('Wait for the image to finish loading')
      const data = new FormData(f)
      if (type.value === 'image' && !item.image) return toast('Choose an image')
      const obj = parseQuestion({
        ...Object.fromEntries(data),
        options: data.getAll('option'),
        image: item.image,
      })
      if (isNew) list.push(obj)
      else list[i] = obj
      dialog.close()
      refresh()
    }
  }
  $('#add').onclick = () => edit(list.length)
  refresh(false)
  function collect() {
    const data = Object.fromEntries(new FormData(form))
    for (const k of Object.keys({ ...flags, ...integrity })) settings[k] = !!data[k]
    settings.limit = +data.limit
    return {
      ...q,
      title: data.title,
      category: data.category,
      instructions: data.instructions,
      description: data.description,
      total: +data.total,
      passing: +data.passing,
    }
  }
  $('#preview').onclick = () => preview(collect())
  $('#import').onclick = () => $('#file').click()
  $('#file').onchange = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    e.target.value = ''
    if (!window.Papa) await script('papa')
    const txt = await file.text()
    let rows
    if (file.name.toLowerCase().endsWith('.json')) rows = JSON.parse(txt)
    else {
      const parsed = Papa.parse(txt, { header: true, skipEmptyLines: 'greedy' })
      if (parsed.errors.length) throw Error(parsed.errors[0].message)
      rows = parsed.data.map((r) => ({
        ...r,
        options: r.type === 'boolean' ? ['True', 'False'] : [r.A, r.B, r.C, r.D],
        correct: Number(r.correct) - 1,
      }))
    }
    if (!Array.isArray(rows)) throw Error('Import an array of question objects')
    const added = rows.map(parseQuestion)
    for (const item of added) list.push(item)
    refresh()
    toast(rows.length + ' questions appended. Save the quiz to keep them.')
  }
  $('#json').onclick = () =>
    download('questions.json', JSON.stringify(list.map(parseQuestion), null, 2), 'application/json')
  $('#csv').onclick = async () => {
    if (!window.Papa) await script('papa')
    download(
      'questions.csv',
      Papa.unparse(
        {
          fields: [
            'type',
            'title',
            'A',
            'B',
            'C',
            'D',
            'correct',
            'marks',
            'penalty',
            'seconds',
            'explanation',
            'image',
          ],
          data: list.map((x) => [
            x.type,
            x.title,
            x.options[0],
            x.options[1],
            x.options[2],
            x.options[3],
            x.correct + 1,
            x.marks,
            x.penalty,
            x.seconds,
            x.explanation,
            x.image,
          ]),
        },
        { escapeFormulae: true },
      ),
      'text/csv',
    )
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (form.dataset.pending) return toast('Wait for the image to finish loading')
    const b = e.submitter,
      published = b?.value === 'publish',
      obj = collect()
    if (b) b.disabled = true
    try {
      await api('quiz', { ...obj, published })
      location.hash = 'library'
      toast(published ? 'Quiz published' : 'Draft saved')
    } finally {
      if (b) b.disabled = false
    }
  }
}
