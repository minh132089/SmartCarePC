/** Vẽ flowchart thành lưới ô chữ. Terminal và trang /__flow/view dùng chung lưới này. */
import { BAND_Y, CHART_H, CHART_W, EDGES, LANES, LANE_IDS, NODES } from './chart.mjs'

const C = {
  orange: '#f0986c',
  green: '#63cf95',
  blue: '#82b0ff',
  purple: '#b8a4ff',
  yellow: '#e0b83a',
  red: '#ff6b6b',
  white: '#f0f1f3',
  text: '#c4c6cb',
  dim: '#8b8e96',
  faint: '#4d5059',
  bar: '#2a2d35',
  bg: '#191c23',
}
const COLOR = { home: C.white, build: C.orange, maintain: C.green, upgrade: C.blue, feedback: C.yellow }
const SPIN = ['◐', '◓', '◑', '◒']
const HEAD = 3
const TAIL = 2
export const WIDTH = CHART_W
export const FULL_H = HEAD + CHART_H + 7 + TAIL

class Grid {
  constructor(w, h) {
    this.w = w
    this.h = h
    this.rows = Array.from({ length: h }, () => Array.from({ length: w }, () => ({ ch: ' ', fg: null, b: false, bg: null })))
    this.ox = 0
    this.oy = 0
    /** Vùng được vẽ (khung nhìn của sơ đồ khi terminal nhỏ) */
    this.clip = [0, 0, w, h]
  }
  put(x, y, text, fg = C.text, b = false, bg) {
    y += this.oy
    x += this.ox
    const [x0, y0, x1, y1] = this.clip
    if (y < y0 || y >= y1) return
    for (const ch of String(text)) {
      if (x >= x0 && x < x1) {
        const c = this.rows[y][x]
        c.ch = ch
        c.fg = fg
        c.b = b
        if (bg !== undefined) c.bg = bg
      }
      x++
    }
  }
  center(x, w, y, text, fg, b, bg) {
    this.put(x + Math.max(0, Math.floor((w - len(text)) / 2)), y, text, fg, b, bg)
  }
}

const len = (t) => [...String(t)].length
export function cut(text, n) {
  const a = [...String(text)]
  return a.length <= n ? a.join('') : a.slice(0, Math.max(0, n - 1)).join('') + '…'
}
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
function mix(a, b, t) {
  const x = hex(a)
  const y = hex(b)
  const k = Math.max(0, Math.min(1, t))
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('')
}
const clock = (t) => new Date(t).toTimeString().slice(0, 8)
const span = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/* --------------------------------------- nét của đường nối, tính một lần */

// 1 trái, 2 phải, 4 lên, 8 xuống
const BOX = { 1: '─', 2: '─', 3: '─', 4: '│', 8: '│', 12: '│', 10: '┌', 9: '┐', 6: '└', 5: '┘', 7: '┴', 11: '┬', 13: '┤', 14: '├', 15: '┼' }
const masks = new Map()
const heads = new Map()
const key = (x, y) => y * 1000 + x
for (const e of EDGES) {
  const a = NODES[e.from]
  const b = NODES[e.to]
  e.cells.forEach(([x, y], i) => {
    // Hướng vào và ra của ô này; hai đầu thì hướng về phía hộp
    const toward = (p, n) => (p ? (p[0] < x ? 1 : p[0] > x ? 2 : p[1] < y ? 4 : 8) : x < n.x ? 2 : x >= n.x + n.w ? 1 : y < n.y ? 8 : 4)
    const dirs = [toward(e.cells[i - 1], a), toward(e.cells[i + 1], b)]
    masks.set(key(x, y), (masks.get(key(x, y)) ?? 0) | dirs[0] | dirs[1])
    if (i === e.cells.length - 1) heads.set(key(x, y), { 1: '◄', 2: '►', 4: '▲', 8: '▼' }[dirs[1]])
  })
}
const glyph = (x, y) => heads.get(key(x, y)) ?? BOX[masks.get(key(x, y))] ?? '·'

const laneOfEdge = (e) => {
  const t = NODES[e.to].lane
  return t === 'home' || t === 'feedback' ? NODES[e.from].lane : t
}

export class Renderer {
  constructor(url, backend = '') {
    this.url = url
    this.backend = backend.replace(/^https?:\/\//, '')
    this.bars = Object.fromEntries(LANE_IDS.map((l) => [l, 0]))
    this.cam = null
  }

  frame(flow, w, h, now) {
    for (const l of LANE_IDS) this.bars[l] += (flow.progress(l) - this.bars[l]) * 0.18
    const g = new Grid(w, h)
    const W = Math.min(w, CHART_W)
    const left = Math.max(0, Math.floor((w - CHART_W) / 2))
    // Sơ đồ ưu tiên hiện đủ, còn dư mới cho nhật ký
    const logRows = Math.max(1, Math.min(12, h - HEAD - TAIL - 2 - CHART_H), Math.min(3, Math.floor(h / 8)))
    const viewH = Math.max(3, Math.min(CHART_H, h - HEAD - TAIL - logRows - 2))
    const total = HEAD + viewH + logRows + 2 + TAIL
    const top = Math.max(0, Math.floor((h - total) / 2))

    this.header(g, left, top, W, flow, now)
    this.chart(g, left, top + HEAD, W, viewH, flow, now)
    this.logBox(g, left, top + HEAD + viewH, W, logRows, flow)
    this.footer(g, left, top + HEAD + viewH + logRows + 2, W, flow, now)
    return g
  }

  /* ------------------------------------------------------------- đầu trang */

  header(g, x, y, w, flow, now) {
    const on = flow.connected
    const blink = Math.floor(now / 600) % 2 === 0
    g.put(x, y, ' '.repeat(w), C.dim, false, C.bar)
    ;['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => g.put(x + 1 + i * 2, y, '●', c))
    g.center(x, w, y, cut(`${!on ? 'WAITING FOR BROWSER' : flow.hidden ? 'TAB HIDDEN' : 'LIVE'} · ${this.url}${this.backend ? ` → api ${this.backend}` : ''}`, w - 14), C.yellow)
    g.put(x + w - 3, y, '●', on && !flow.hidden ? (blink ? C.red : mix(C.red, C.bar, 0.7)) : C.faint)

    const where = flow.where
    if (!where) g.put(x, y + 1, cut(`Open ${this.url} and start clicking`, w), C.text)
    else {
      const n = NODES[where.node]
      const c = COLOR[n.lane]
      const lane = LANES[n.lane]?.title ?? { home: 'HOME', feedback: 'FEEDBACK' }[n.lane]
      const tag = ` ${lane} `
      g.put(x, y + 1, tag, C.bg, true, c)
      let at = x + len(tag) + 1
      const a = cut(where.screen, Math.max(0, w - len(tag) - 8))
      g.put(at, y + 1, a, C.white, true)
      at += len(a) + 2
      const time = span(now - flow.movedAt)
      if (where.detail && where.screen !== lane) g.put(at, y + 1, cut(where.detail, Math.max(0, x + w - at - 8)), where.error ? C.red : C.text)
      g.put(x + w - 5, y + 1, time, C.dim)
    }
    let at = x
    for (const [sym, text, c] of [['◐', 'you are here', C.white], ['✓', 'done', C.green], ['◇', 'opened', C.dim], ['○', 'not yet', C.dim], ['( )', 'start/end', C.dim], ['< >', 'decision', C.dim], ['[ ]', 'step', C.dim]]) {
      g.put(at, y + 2, sym, c)
      g.put(at + len(sym) + 1, y + 2, text, C.dim)
      at += len(sym) + len(text) + 3
    }
  }

  /* --------------------------------------------------------------- sơ đồ */

  chart(g, x, y, w, h, flow, now) {
    const cur = flow.where && NODES[flow.where.node]
    // Terminal nhỏ hơn sơ đồ: khung nhìn trượt theo ô đang đứng
    const focus = cur ? [cur.x + Math.min(cur.w, 60) / 2, cur.y + 1] : [CHART_W / 2, 0]
    const goal = [Math.max(0, Math.min(CHART_W - w, focus[0] - w / 2)), Math.max(0, Math.min(CHART_H - h, focus[1] - h / 2))]
    this.cam = this.cam ? this.cam.map((v, i) => (Math.abs(goal[i] - v) < 0.5 ? goal[i] : v + (goal[i] - v) * 0.25)) : goal
    const cam = this.cam.map((v, i) => Math.max(0, Math.min([CHART_W - w, CHART_H - h][i], Math.round(v))))
    g.clip = [x, y, x + w, y + h]
    g.ox = x - cam[0]
    g.oy = y - cam[1]

    const t = flow.travel
    const k = t ? (now - t.t0) / t.ms : 1
    const moving = t && k < 1
    const here = moving && flow.where?.node === t.to ? null : flow.where?.node

    /* Đường nối: chưa đi (mờ), đã đi (màu nhánh), chặng hiện tại (chạy sáng) */
    const cells = new Map()
    for (const e of EDGES) {
      const color = COLOR[laneOfEdge(e)]
      const level = flow.trail.has(e.id) ? 2 : flow.taken.has(e.id) ? 1 : 0
      e.cells.forEach(([cx, cy], i) => {
        const old = cells.get(key(cx, cy))
        if (!old || old.level < level) cells.set(key(cx, cy), { x: cx, y: cy, level, color, i })
      })
    }
    const beat = Math.floor(now / 130)
    for (const c of cells.values()) {
      const hot = c.level === 2 && (((c.i - beat) % 5) + 5) % 5 === 0
      g.put(c.x, c.y, glyph(c.x, c.y), c.level === 0 ? C.faint : hot ? C.white : c.level === 2 ? c.color : mix(c.color, C.bg, 0.35), c.level === 2)
    }
    for (const e of EDGES)
      if (e.label) {
        const on = flow.taken.has(e.id)
        g.put(e.label[0], e.label[1], e.label[2], on ? COLOR[laneOfEdge(e)] : C.dim, on && flow.trail.has(e.id))
      }

    for (const l of LANE_IDS) this.band(g, l, flow, now)
    for (const n of Object.values(NODES)) this.node(g, n, flow, now, here === n.id, moving && t.to === n.id)

    /* Chấm chạy từ ô cũ sang ô mới */
    if (moving) {
      const p = Math.floor(k * t.cells.length)
      for (let i = Math.max(0, p - 3); i <= p && i < t.cells.length; i++) g.put(t.cells[i][0], t.cells[i][1], i === p ? '●' : glyph(...t.cells[i]), C.white, true)
    }
    this.panel(g, flow, now)

    g.ox = g.oy = 0
    g.clip = [0, 0, g.w, g.h]
    if (h < CHART_H || w < CHART_W) {
      if (cam[1] > 0) g.put(x + w - 8, y, ' ▲ more ', C.bg, true, C.dim)
      if (cam[1] < CHART_H - h) g.put(x + w - 8, y + h - 1, ' ▼ more ', C.bg, true, C.dim)
    }
  }

  band(g, lane, flow, now) {
    const { x, title, n } = LANES[lane]
    const c = COLOR[lane]
    const on = flow.where && NODES[flow.where.node].lane === lane
    const touched = Object.values(NODES).some((m) => m.lane === lane && flow.status[m.id] !== 'todo')
    const p = this.bars[lane]
    const text = ` ${n}  ${title}`.padEnd(25) + `${Math.round(p * 100)}%`.padStart(4) + ' '
    const fill = Math.round(p * 30)
    const base = mix(c, C.bg, on ? 0.5 : touched ? 0.65 : 0.78)
    ;[...text].forEach((ch, i) => {
      const bg = i < fill ? mix(c, C.bg, on ? 0.1 + 0.08 * (1 + Math.sin(now / 350)) : 0.25) : base
      g.put(x + i, BAND_Y, ch, i < fill ? C.bg : on ? C.white : touched ? C.white : C.text, true, bg)
    })
  }

  node(g, n, flow, now, here, coming) {
    const st = flow.status[n.id]
    const base = COLOR[n.lane]
    const err = here ? flow.where.error : st === 'error'
    const c = err ? C.red : base
    const pulse = Math.max(0, 1 - (now - flow.movedAt) / 1200)
    const wave = 0.5 + 0.5 * Math.sin(now / 300)
    const done = st === 'done'
    const color = here ? mix(c, '#ffffff', 0.25 * wave + 0.5 * pulse) : coming ? mix(c, C.bg, 0.3) : done ? mix(c, C.bg, 0.15) : st === 'todo' ? C.faint : mix(c, C.bg, 0.4)
    const bg = here ? mix(c, C.bg, 0.66 - 0.12 * wave) : done ? mix(c, C.bg, 0.88) : null
    const { x, y, w } = n
    const heavy = here && n.kind === 'step'
    const line = heavy ? '━' : '─'
    const [tl, tr, bl, br, side] = n.kind === 'term' ? ['╭', '╮', '╰', '╯', '│'] : heavy ? ['┏', '┓', '┗', '┛', '┃'] : ['┌', '┐', '└', '┘', '│']
    if (n.kind === 'ask') {
      g.put(x + 1, y, '╱' + '▔'.repeat(w - 4) + '╲', color, here)
      g.put(x + 1, y + 2, '╲' + '▁'.repeat(w - 4) + '╱', color, here)
      g.put(x, y + 1, '<', color, here)
      g.put(x + w - 1, y + 1, '>', color, here)
    } else {
      g.put(x, y, tl + line.repeat(w - 2) + tr, color, here)
      g.put(x, y + 2, bl + line.repeat(w - 2) + br, color, here)
      g.put(x, y + 1, side, color, here)
      g.put(x + w - 1, y + 1, side, color, here)
    }
    const inner = w - 2
    g.put(x + 1, y + 1, ' '.repeat(inner), C.text, false, bg)

    const k = flow.counters[n.id]
    const mark = here ? (err ? '✗' : SPIN[Math.floor(now / 140) % 4]) : done ? '✓' : st === 'error' ? '✗' : st === 'seen' ? '◇' : '○'
    const mc = here ? C.white : done ? C.green : st === 'error' ? C.red : st === 'seen' ? c : C.faint
    const fg = here ? C.white : done ? C.white : st === 'todo' ? C.dim : C.text
    let label = k?.total ? `${n.label} ${k.done}/${k.total}` : n.label
    if (n.kind === 'ask') {
      // Ô quyết định: hiện luôn câu trả lời vừa đi theo
      const ans = flow.answers[n.id]
      if (ans && len(label) + len(ans) + 4 <= inner && !here) label = `${label} ${ans}`
      g.center(x + 1, inner, y + 1, cut(label, inner), fg, here || done, bg ?? undefined)
      return
    }
    // Ô lắp / bảo dưỡng rộng: thêm thanh tiến độ nhỏ trong ô
    if (k?.total && inner > 20) {
      const size = 7
      const fill = Math.round((k.done / k.total) * size)
      label = `${label} ${'█'.repeat(fill)}${'░'.repeat(size - fill)}`
    }
    const text = cut(label, inner - 2)
    const sx = x + 1 + Math.max(0, Math.floor((inner - len(text) - 2) / 2))
    g.put(sx, y + 1, mark, mc, true, bg ?? undefined)
    g.put(sx + 2, y + 1, text, fg, here || (done && n.id === 'home'), bg ?? undefined)
  }

  /** Hai khung nhỏ hai bên START: đang ở đâu, vừa bấm gì, số liệu của buổi */
  panel(g, flow, now) {
    const w = 35
    const where = flow.where
    const s = flow.state
    const fresh = flow.lastClick && now - flow.lastClick.t < 1500
    const box = (x, title, lines) => {
      g.put(x, 0, '┌' + '─'.repeat(w - 2) + '┐', C.purple)
      for (const i of [1, 2]) {
        g.put(x, i, '│', C.purple)
        g.put(x + w - 1, i, '│', C.purple)
      }
      g.put(x, 3, '└' + '─'.repeat(w - 2) + '┘', C.purple)
      g.center(x, w, 0, ` ${title} `, C.purple, true)
      lines.forEach(([t, c, b], i) => g.put(x + 2, 1 + i, cut(t, w - 4), c, !!b))
    }
    box(0, 'YOU ARE HERE', where
      ? [[`» ${where.screen}`, COLOR[NODES[where.node].lane], true], [`click: ${flow.lastClick?.label ?? 'none yet'}`, fresh ? C.white : C.dim, fresh]]
      : [['waiting for the website', C.text], [this.url.replace(/^https?:\/\//, ''), C.white, true]])
    box(CHART_W - w, 'SESSION', [
      [`clicks ${flow.clicks} · moves ${flow.moves} · ${span(now - flow.startedAt)}`, C.text],
      [`3D: ${s?.page === 'build' ? `${s.machine}${s.selected ? ` · ${s.selected}` : ''}` : '-'}`, C.dim],
    ])
  }

  /* ------------------------------------------------------------ nhật ký */

  logBox(g, x, y, w, rows, flow) {
    g.put(x, y, '┌' + '─'.repeat(w - 2) + '┐', C.dim)
    g.put(x, y + rows + 1, '└' + '─'.repeat(w - 2) + '┘', C.dim)
    g.put(x + 3, y, '┤ session log ├', C.dim)
    for (let i = 1; i <= rows; i++) {
      g.put(x, y + i, '│', C.dim)
      g.put(x + w - 1, y + i, '│', C.dim)
    }
    flow.log.slice(-rows).forEach((e, i, all) => {
      const lastOne = i === all.length - 1
      const who = { you: C.purple, app: C.orange, '3d': C.blue, api: C.yellow, ai: C.green }[e.who] ?? C.dim
      g.put(x + 2, y + 1 + i, clock(e.t), C.dim)
      g.put(x + 12, y + 1 + i, e.who, who, true)
      g.put(x + 18, y + 1 + i, cut(e.text, w - 20), e.tone === 'bad' ? C.red : e.tone === 'ok' ? C.green : lastOne ? C.white : C.dim, lastOne)
    })
  }

  footer(g, x, y, w, flow, now) {
    const head = '~/smartcarepc $ activity-flow '
    g.put(x, y, head, C.orange)
    const where = flow.where
    const cmd = cut(where ? `--at ${where.node.replace('.', '/')}` : '--wait', Math.max(0, w - len(head) - 2))
    const typed = cmd.slice(0, Math.max(0, Math.floor((now - flow.movedAt) / 45)))
    g.put(x + len(head), y, typed, C.white)
    if (Math.floor(now / 500) % 2 === 0) g.put(x + len(head) + len(typed) + 1, y, '█', C.green)

    let at = x
    const item = (label, value, c) => {
      g.put(at, y + 1, label, C.dim)
      g.put(at + len(label) + 1, y + 1, `[${value}]`, c)
      at += len(label) + len(value) + 5
    }
    for (const l of LANE_IDS) item(l, where && NODES[where.node].lane === l ? 'here' : `${Math.round(flow.progress(l) * 100)}%`, COLOR[l])
    item('api', flow.apiOnline == null ? 'not called' : flow.apiOnline ? 'online' : 'offline', flow.apiOnline === false ? C.red : C.yellow)
    if (process.stdout.isTTY && at - x < w - 21) g.put(x + w - 21, y + 1, 'r reset o open q quit', C.faint)
  }
}

/** Lưới → các đoạn cùng kiểu trên mỗi dòng */
export function runs(row) {
  const out = []
  for (const c of row) {
    const p = out[out.length - 1]
    if (p && p[1] === c.fg && p[2] === c.b && p[3] === c.bg) p[0] += c.ch
    else out.push([c.ch, c.fg, c.b, c.bg])
  }
  return out
}

export function ansiRow(row) {
  let s = ''
  for (const [t, fg, b, bg] of runs(row)) {
    const codes = ['0']
    if (b) codes.push('1')
    if (fg) codes.push(`38;2;${hex(fg).join(';')}`)
    // Luôn tô nền tối: terminal nền sáng hay trong suốt vẫn đọc được
    codes.push(`48;2;${hex(bg ?? C.bg).join(';')}`)
    s += `\x1b[${codes.join(';')}m${t}`
  }
  return s + '\x1b[0m'
}
