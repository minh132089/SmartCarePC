/**
 * Flowchart: các ô, vị trí và đường nối. Muốn đổi sơ đồ thì sửa file này, phần vẽ (render.mjs) tự theo.
 * kind: term = bắt đầu / kết thúc (bo góc), step = việc làm (chữ nhật), ask = quyết định (hình thoi).
 * pass: đi ngang qua được mà không phải dừng (vd mục nằm chung một màn hình với mục trước).
 */
export const CHART_W = 96
export const CHART_H = 41

export const LANES = {
  build: { x: 0, title: 'BUILD A NEW PC', n: 1 },
  maintain: { x: 33, title: 'MAINTAIN MY PC', n: 2 },
  upgrade: { x: 66, title: 'UPGRADE MY PC', n: 3 },
}
export const LANE_IDS = Object.keys(LANES)
export const BAND_Y = 8
const row = (i) => 9 + 4 * i

export const NODES = {}
function node(id, lane, kind, x, y, w, label, extra = {}) {
  NODES[id] = { id, lane, kind, x, y, w, h: 3, label, ...extra }
}

node('start', 'home', 'term', 38, 0, 20, 'START')
node('home', 'home', 'step', 0, 4, 96, 'HOME  ·  What would you like to do with your PC?')

/* Ba nhánh */
const full = (lane, id, i, kind, label, extra) => node(id, lane, kind, LANES[lane].x + 2, row(i), 26, label, extra)
full('build', 'b.needs', 0, 'step', 'Describe your needs')
full('build', 'b.ai', 1, 'step', 'AI finds real parts')
full('build', 'b.found', 2, 'ask', 'Options found?')
full('build', 'b.pick', 3, 'step', 'Compare + pick one')
full('build', 'b.model', 4, 'step', 'Open 3D model', { pass: true })
full('build', 'b.asm', 5, 'step', 'Assemble')
full('build', 'b.done', 6, 'ask', 'All steps done?')

full('maintain', 'm.shape', 0, 'step', 'Choose PC shape')
full('maintain', 'm.cooler', 1, 'step', 'Choose cooler type', { pass: true })
full('maintain', 'm.task', 2, 'step', 'Choose a task', { pass: true })
full('maintain', 'm.now', 3, 'ask', 'Start now or later?')
node('m.steps', 'maintain', 'step', 35, row(4), 13, 'Steps')
node('m.remind', 'maintain', 'step', 49, row(4), 13, 'Reminder', { optional: true })
node('m.done', 'maintain', 'ask', 35, row(5), 13, 'All done?')
node('m.record', 'maintain', 'step', 35, row(6), 13, 'Record')

full('upgrade', 'u.parts', 0, 'step', 'Enter current parts')
full('upgrade', 'u.use', 1, 'step', 'Main use + budget', { pass: true })
full('upgrade', 'u.ready', 2, 'ask', 'Enough info?')
full('upgrade', 'u.ai', 3, 'step', 'AI checks prices')
full('upgrade', 'u.worth', 4, 'ask', 'Parts to buy?')
full('upgrade', 'u.plan', 5, 'step', 'Upgrade plan')
full('upgrade', 'u.more', 6, 'ask', 'Ask more?')

/* Phản hồi */
node('fb', 'feedback', 'step', 20, 38, 33, 'Rate + send feedback')
node('again', 'feedback', 'ask', 57, 38, 20, 'Another task?')
node('end', 'feedback', 'term', 81, 38, 15, 'END')

export const EDGES = []
/** pts: các điểm gãy của đường nối; label: [x, y, chữ] */
function edge(from, to, pts, label) {
  const cells = []
  for (let i = 0; i < pts.length; i++) {
    if (!i) {
      cells.push(pts[0])
      continue
    }
    let [x, y] = pts[i - 1]
    const [tx, ty] = pts[i]
    while (x !== tx || y !== ty) {
      x += Math.sign(tx - x)
      y += Math.sign(ty - y)
      cells.push([x, y])
    }
  }
  EDGES.push({ id: `${from}>${to}`, from, to, cells, label })
}
const down = (from, to, text) => {
  const a = NODES[from]
  const x = NODES[to].x + Math.floor(NODES[to].w / 2)
  const pts = [[x, a.y + a.h], [x, NODES[to].y - 1]]
  edge(from, to, pts[0][1] === pts[1][1] ? [pts[0]] : pts, text && [x + 2, a.y + a.h, text])
}
const right = (from, to, text) => {
  const a = NODES[from]
  edge(from, to, [[a.x + a.w, a.y + 1], [NODES[to].x - 1, a.y + 1]], text && [a.x + a.w, a.y, text])
}
/** Quay lại ô phía trên theo mép trái của nhánh */
const back = (from, to, gx, text) => {
  const a = NODES[from]
  const b = NODES[to]
  edge(from, to, [[a.x - 1, a.y + 1], [gx, a.y + 1], [gx, b.y + 1], [b.x - 1, b.y + 1]], [gx, a.y + 2, text])
}

down('start', 'home')
for (const [lane, first] of [['build', 'b.needs'], ['maintain', 'm.shape'], ['upgrade', 'u.parts']]) edge('home', first, [[LANES[lane].x + 15, 7]])

down('b.needs', 'b.ai')
down('b.ai', 'b.found')
down('b.found', 'b.pick', 'yes')
back('b.found', 'b.needs', 0, 'no')
down('b.pick', 'b.model')
down('b.model', 'b.asm')
down('b.asm', 'b.done')
back('b.done', 'b.asm', 0, 'no')
edge('b.done', 'fb', [[15, 36], [36, 36], [36, 37]], [17, 37, 'yes'])

down('m.shape', 'm.cooler')
down('m.cooler', 'm.task')
down('m.task', 'm.now')
down('m.now', 'm.steps', 'now')
down('m.now', 'm.remind', 'later')
down('m.steps', 'm.done')
back('m.done', 'm.steps', 33, 'no')
down('m.done', 'm.record', 'yes')
edge('m.record', 'fb', [[41, 36], [36, 36], [36, 37]])
edge('m.remind', 'fb', [[55, 28], [55, 36], [36, 36], [36, 37]])

down('u.parts', 'u.use')
down('u.use', 'u.ready')
down('u.ready', 'u.ai', 'yes')
back('u.ready', 'u.use', 66, 'no')
down('u.ai', 'u.worth')
down('u.worth', 'u.plan', 'yes')
edge('u.worth', 'u.more', [[94, 26], [95, 26], [95, 34], [94, 34]], [94, 25, 'no'])
down('u.plan', 'u.more')
back('u.more', 'u.ai', 66, 'yes')
edge('u.more', 'fb', [[81, 36], [36, 36], [36, 37]], [83, 37, 'no'])

right('fb', 'again')
right('again', 'end', 'no')
edge('again', 'home', [[64, 37], [64, 7]], [66, 37, 'yes'])

const OUT = {}
for (const e of EDGES) (OUT[e.from] ??= []).push(e)
export const edgeOf = (from, to) => EDGES.find((e) => e.from === from && e.to === to)

/** Đường ngắn nhất từ ô này sang ô kia, chỉ được đi xuyên qua ô quyết định và ô `pass`. Không có thì null (nhảy thẳng). */
export function findPath(from, to, avoid = new Set()) {
  const queue = [[from, []]]
  const seen = new Set([from])
  while (queue.length) {
    const [at, path] = queue.shift()
    for (const e of OUT[at] ?? []) {
      if (avoid.has(e.id)) continue
      if (e.to === to) return [...path, e]
      const n = NODES[e.to]
      if (seen.has(e.to) || avoid.has(e.to) || !(n.kind === 'ask' || n.pass)) continue
      seen.add(e.to)
      queue.push([e.to, [...path, e]])
    }
  }
  return null
}
