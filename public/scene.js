import * as T from '/lib/three.module.js'
const wrap = document.querySelector('#stage'),
  mobile = matchMedia('(max-width:760px)'),
  quiet = matchMedia('(prefers-reduced-motion: reduce)')
const low = mobile.matches || navigator.hardwareConcurrency <= 4
const renderer = new T.WebGLRenderer({
  alpha: true,
  antialias: true,
  powerPreference: low ? 'low-power' : 'high-performance',
})
renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1.15 : 1.6))
wrap.replaceChildren(renderer.domElement)
const scene = new T.Scene(),
  cam = new T.PerspectiveCamera(40, 1, 0.1, 100)
cam.position.z = 10
const add = (p, x) => {
    p.add(x)
    return x
  },
  group = (p) => add(p, new T.Group())
const core = group(scene),
  emblem = group(core),
  cup = group(core),
  podium = group(core),
  halo = group(core),
  dust = group(scene)
const flat = (color) => new T.MeshBasicMaterial({ color }),
  metal = (color, shine = 0.6) =>
    new T.MeshStandardMaterial({ color, roughness: 0.22, metalness: shine })
function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = add(parent, new T.Mesh(geo, mat))
  m.position.set(x, y, z)
  return m
}
function light(color, x, y, z, intensity) {
  const l = add(scene, new T.DirectionalLight(color, intensity))
  l.position.set(x, y, z)
  return l
}
add(scene, new T.HemisphereLight(0xc2f1ff, 0x5d2eeb, 1.65))
light(0xeaffff, -3, 6, 4, 3.6)
light(0x326dff, -5, -2, 1, 4)
light(0xb428ff, 4, 0, -1, 6)
const sweep = light(0xffffff, 3, 1, 2, 2)
const c = document.createElement('canvas')
c.width = c.height = 256
let ctx = c.getContext('2d'),
  grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
grad.addColorStop(0, 'white')
grad.addColorStop(0.35, '#ffffff50')
grad.addColorStop(1, '#ffffff00')
ctx.fillStyle = grad
ctx.fillRect(0, 0, 256, 256)
const glow = new T.CanvasTexture(c)
function flare(p, color, size, x, y, z) {
  const s = add(
    p,
    new T.Sprite(
      new T.SpriteMaterial({
        map: glow,
        color,
        blending: T.AdditiveBlending,
        opacity: 0.64,
        depthWrite: false,
      }),
    ),
  )
  s.scale.setScalar(size)
  s.position.set(x, y, z)
  return s
}
flare(halo, 0x006aff, 5, 0, 0, -1)
flare(halo, 0xb420ff, 2.6, 1, -0.75, -0.65)
const gradient = new T.ShaderMaterial({
  vertexShader: `varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader: `varying vec3 pos;void main(){float v=clamp(.51+pos.x*.18-pos.y*.29,0.,1.);vec3 a=mix(vec3(.92,1.,1.),vec3(.04,.89,1.),smoothstep(.0,.44,v));vec3 b=mix(vec3(.13,.34,1.),vec3(.90,.24,1.),smoothstep(.64,1.,v));gl_FragColor=vec4(mix(a,b,smoothstep(.35,.65,v))+.06*sin(pos.x*4.+pos.y*6.),1.);}`,
})
for (const pts of [
  [
    [26, 7],
    [80, 7],
    [99, 28],
    [87, 69],
    [75, 78],
    [60, 61],
    [68, 54],
    [75, 33],
    [68, 26],
    [35, 26],
    [24, 36],
    [18, 57],
    [27, 67],
    [47, 67],
    [63, 86],
    [17, 86],
    [0, 65],
    [11, 21],
  ],
  [
    [37, 46],
    [61, 46],
    [98, 92],
    [73, 92],
  ],
]) {
  const shape = new T.Shape(pts.map(([x, y]) => new T.Vector2((x - 50) * 0.025, (50 - y) * 0.025)))
  const g = new T.ExtrudeGeometry(shape, {
    depth: 0.29,
    bevelEnabled: true,
    bevelThickness: 0.052,
    bevelSize: 0.032,
    bevelSegments: 3,
  })
  mesh(emblem, g, [gradient, metal(0x467cde, 0.72)])
  const edge = add(
    emblem,
    new T.LineSegments(
      new T.EdgesGeometry(g, 38),
      new T.LineBasicMaterial({ color: 0xc9fbff, transparent: true, opacity: 0.6 }),
    ),
  )
  edge.position.z = 0.004
}
flare(emblem, 0x65eeff, 1, -0.62, 1, 0.41)
flare(emblem, 0xcb7dff, 0.75, 1.2, -1, 0.41)
function ring(p, r, t, col, a = 2 * Math.PI) {
  return mesh(p, new T.TorusGeometry(r, t, 6, 110, a), flat(col))
}
for (let j = 0; j < 3; j++) {
  const orbit = group(halo)
  orbit.rotation.set(0.04, 0.16, j * 2.1)
  ring(orbit, 1.73, 0.009, [0x4fefff, 0xa477ff, 0x5094ff][j], 1.12)
  for (let i = 0; i < 16; i++) {
    let a = 1.3 + i * 0.038
    mesh(
      orbit,
      new T.BoxGeometry(i % 4 ? 0.025 : 0.068, 0.011, 0.02),
      flat(0x9feeff),
      1.73 * Math.cos(a),
      1.73 * Math.sin(a),
    ).rotation.z = a
  }
}
for (let i = 0; i < 15; i++) {
  const a = i * 2.4,
    r = 1.72 + Math.random() * 0.7
  const shard = mesh(
    halo,
    new T.OctahedronGeometry(0.03 + Math.random() * 0.054),
    metal(i % 2 ? 0x44daff : 0xc488ff, 0.36),
    r * Math.cos(a),
    r * Math.sin(a),
    Math.random() - 0.5,
  )
  shard.scale.y = 2.1
  shard.rotation.z = a
}
const gold = metal(0xffb330, 0.42)
const profile = [
  [0, -0.9],
  [0.54, -0.9],
  [0.54, -0.79],
  [0.45, -0.72],
  [0.25, -0.7],
  [0.13, -0.52],
  [0.12, -0.23],
  [0.38, -0.1],
  [0.59, 0.17],
  [0.7, 0.7],
  [0.74, 0.79],
  [0.68, 0.79],
  [0.61, 0.24],
  [0.35, 0],
  [0, -0.1],
]
mesh(
  cup,
  new T.LatheGeometry(
    profile.map((v) => new T.Vector2(...v)),
    48,
  ),
  gold,
)
for (const d of [-1, 1])
  mesh(cup, new T.TorusGeometry(0.37, 0.062, 8, 40), gold, d * 0.67, 0.32).scale.y = 1.1
for (const h of [-0.83, -0.3, 0.68]) {
  let t = ring(cup, h === 0.68 ? 0.7 : h === -0.3 ? 0.14 : 0.54, 0.019, 0xffeda4)
  t.rotation.x = 1.57
  t.position.y = h
}
flare(cup, 0xffb342, 3, 0, 0.3, -0.9)
for (let j = -1; j <= 1; j++) {
  const y = j === 0 ? -0.98 : j < 0 ? -1.23 : -1.4
  mesh(podium, new T.CylinderGeometry(0.79, 0.89, 1, 8), metal(0x242158), j * 1.49, y - 0.5)
  let rim = ring(podium, 0.78, 0.035, j === 0 ? 0xffcf56 : j < 0 ? 0xc7eaff : 0xf58038)
  rim.rotation.x = Math.PI / 2
  rim.position.set(j * 1.49, y + 0.02, 0)
}
podium.rotation.x = 0.22
// Haze cones use additive, depth-tested fragments fading toward the edges.
const beams = group(core)
for (const sign of [-1, 1]) {
  const mat = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { tint: { value: new T.Color(sign === -1 ? 0x389aff : 0x9865ff) } },
    vertexShader:
      'varying vec2 point;void main(){point=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:
      'varying vec2 point; uniform vec3 tint; void main(){float u=2.*abs(point.x-.5);float intensity=pow(max(0.,1.-u),2.)*pow(1.-point.y,1.5);gl_FragColor=vec4(tint,intensity*.55);}',
  })
  const geo = new T.PlaneGeometry(1, 5, 4, 1)
  const pos = geo.attributes.position
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * (pos.getY(i) < 0 ? 0.06 : 2.1))
  geo.translate(0, 2.5, 0)
  mesh(beams, geo, mat, sign * 1.74, -1.18, -1.6)
}
for (let j = -1; j <= 1; j++) {
  const label = document.createElement('canvas')
  label.width = label.height = 128
  const pen = label.getContext('2d')
  pen.fillStyle = j === 0 ? '#fce2a2' : j === -1 ? '#cfebff' : '#ffa466'
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.font = 'bold italic 100px Orbit, sans-serif'
  pen.fillText(j === 0 ? '1' : j < 0 ? '2' : '3', 64, 68)
  const tex = new T.CanvasTexture(label)
  tex.colorSpace = T.SRGBColorSpace
  mesh(
    podium,
    new T.PlaneGeometry(0.61, 0.61),
    new T.MeshBasicMaterial({ map: tex, transparent: true }),
    j * 1.49,
    (j === 0 ? -0.98 : j < 0 ? -1.23 : -1.4) - 0.48,
    0.89,
  )
}
const positions = [],
  colors = []
for (let i = 0; i < (low ? 280 : 1050); i++) {
  positions.push((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 12, Math.random() * 8 - 5)
  colors.push(...new T.Color([0x89edff, 0x5e97ff, 0xc191ff, 0xffffff][i % 4]).toArray())
}
const geo = new T.BufferGeometry()
geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
add(
  dust,
  new T.Points(
    geo,
    new T.PointsMaterial({
      map: glow,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: T.AdditiveBlending,
      size: 0.079,
    }),
  ),
)
const confetti = group(scene)
for (let j = 0; j < (low ? 60 : 160); j++)
  mesh(
    confetti,
    new T.PlaneGeometry(0.045, 0.105),
    new T.MeshBasicMaterial({
      color: [0xffd030, 0x71ffff, 0xeb77ff, 0xffffff][j % 4],
      side: T.DoubleSide,
    }),
    Math.random() * 17 - 8.5,
    Math.random() * 10 - 5,
    Math.random() * 3,
  )
let mode = '',
  mx = 0,
  my = 0
function resize() {
  cam.aspect = innerWidth / innerHeight
  cam.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
  const small = mobile.matches,
    win = mode === 'winners',
    board = mode === 'board'
  const x = small ? 0 : cam.aspect * 7.28 * (board || win ? -0.242 : 0.217)
  core.position.set(x, small ? (board || win ? 1.65 : 1.47) : 0.45, 0)
  core.scale.setScalar(
    Math.min(small ? 0.53 : 1, cam.aspect * 0.88) *
      (board || win ? Math.min(0.93, cam.aspect * (small ? 1.8 : 0.51)) : 1),
  )
  core.visible = ['home', 'login', 'entry', 'lobby', 'result', 'winners', 'board', 'countdown'].includes(
    mode,
  )
  emblem.visible = !(win || board || mode === 'result')
  cup.visible = !emblem.visible
  podium.visible = board || win
  confetti.visible = win
  if (quiet.matches) renderer.render(scene, cam)
}
function change() {
  mode = document.body.dataset.scene
  resize()
  if (!quiet.matches)
    gsap.fromTo(cam.position, { z: 12 }, { z: 10, duration: 1.55, ease: 'power3.out', overwrite: true })
}
new MutationObserver(change).observe(document.body, {
  attributes: true,
  attributeFilter: ['data-scene'],
})
addEventListener('resize', resize)
change()
addEventListener('pointermove', (e) => {
  mx = e.clientX / innerWidth - 0.5
  my = e.clientY / innerHeight - 0.5
})
let last = 0
function frame(now) {
  requestAnimationFrame(frame)
  if (document.hidden || quiet.matches || now - last < (low ? 32 : 16)) return
  last = now
  const t = now * 0.001
  emblem.rotation.set(0.06 + my * 0.24, Math.sin(t * 0.7) * 0.36 + mx * 0.52, -0.05)
  halo.rotation.z = t * 0.085
  beams.children.forEach(
    (beam, i) => (beam.rotation.z = (i === 0 ? 1 : -1) * (0.23 + 0.35 * Math.sin(t * 0.68 + i))),
  )
  emblem.position.y = 0.105 * Math.sin(t * 1.25)
  cup.rotation.y = Math.sin(t) * 0.53
  cup.position.y = 0.22 + 0.09 * Math.sin(t * 1.7)
  dust.rotation.z = t * 0.018
  dust.position.y = Math.sin(t * 0.23) * 0.35
  sweep.position.x = Math.sin(t * 1.4) * 5
  cam.position.x += (mx * 0.36 - cam.position.x) * 0.045
  cam.position.y += (-my * 0.27 - cam.position.y) * 0.045
  if (confetti.visible)
    for (const [i, m] of confetti.children.entries()) {
      m.position.y -= 0.02 + (i % 6) * 0.004
      if (m.position.y < -5) m.position.y = 5
      m.rotation.set(t * 2 + i, t * 3, i + t)
    }
  renderer.render(scene, cam)
}
requestAnimationFrame(frame)
