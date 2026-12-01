/** Từ trạng thái web gửi lên, tính đang ở ô nào của flowchart và ghi nhật ký. Không vẽ gì ở đây. */
import { edgeOf, findPath, LANE_IDS, NODES } from './chart.mjs'

/** Bỏ ký tự điều khiển (không cho chữ từ trang web điều khiển terminal) và ký tự rộng 2 ô làm lệch khung */
export function safe(value, max = 120) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{M}]/gu, '')
    .replace(/[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹯＀-｠￠-￦]|\p{Extended_Pictographic}|[\u{10000}-\u{10ffff}]/gu, '·')
    .slice(0, max)
}

const at = (node, screen, detail = '', extra = {}) => ({ node, screen, detail, busy: false, error: false, ...extra })

const FORMS = {
  rating: 'Rate the experience',
  join: 'Enter study code',
  baseline: 'Study form · first use',
  followup: 'Study form · end of study',
  feedback: 'Send feedback',
}

/** Đang ở ô nào */
export function locate(s) {
  if (s.admin) return at('fb', 'Research data page')
  if (s.study) return at('fb', FORMS[s.study] ?? 'Form', s.study === 'rating' ? `about: ${s.ratingFor}` : '')
  if (s.maintDialog === 'choose') {
    if (s.maintSub === 'cooler') return at('m.cooler', 'Choose cooler type')
    if (s.maintSub === 'task') return at('m.task', 'Choose a task')
    return at('m.shape', 'Choose PC shape')
  }
  if (s.maintDialog === 'reminders') return at('m.remind', 'Set reminders')

  if (s.page === 'advice') {
    const c = s.advice
    if (c.busy) return at('b.ai', 'AI finds parts', c.stage || 'waiting for the assistant', { busy: true })
    if (c.error) return at('b.ai', 'AI finds parts', c.error, { error: true })
    if (c.hasPlan) return at('b.pick', 'Compare + pick a build', c.options ? `${c.options} options to compare` : 'build ready')
    return at('b.needs', 'Describe needs + budget', c.asked ? 'the assistant asked for more' : 'type what the PC is for')
  }
  if (s.page === 'upgrade') {
    const c = s.upgrade
    if (s.upgradeEditing || !c.asked) return s.upgradeSub === 'use' ? at('u.use', 'Main use + budget', s.upgradeReady ? 'ready to submit' : 'needs a use and a budget') : at('u.parts', 'Enter current parts', 'CPU, RAM, GPU, storage...')
    if (c.busy) return at('u.ai', 'AI checks price + fit', c.stage || 'waiting for the assistant', { busy: true })
    if (c.error) return at('u.ai', 'AI checks price + fit', c.error, { error: true })
    return c.lastHasPlan ? at('u.plan', 'Upgrade plan', 'plan ready') : at('u.more', 'Ask more?', 'no parts to buy')
  }
  if (s.page === 'build') {
    const g = s.guide
    if (!g) return at('b.model', '3D model', s.inspecting ? `inspecting ${s.inspecting}` : s.exploded ? 'explode view' : s.machine)
    const step = `step ${g.index + 1}/${g.total}: ${g.title}`
    if (g.kind === 'assembly') return at('b.asm', 'Assemble the PC', step)
    if (g.recorded) return at('m.record', 'Result recorded', g.task)
    if (g.done >= g.total) return at('m.record', 'Record the result', g.task)
    return at('m.steps', g.task, step)
  }
  return at('home', 'Home', 'choose Build, Maintain or Upgrade')
}

const GUIDE = { 'b.asm': 'b.done', 'm.steps': 'm.done' }

export class Flow {
  constructor(now = Date.now) {
    this.now = now
    this.tabs = new Map()
    this.tab = null
    this.apiOnline = null
    this.reset()
  }

  reset() {
    this.state = null
    this.where = null
    this.movedAt = 0
    this.startedAt = this.now()
    this.status = Object.fromEntries(Object.keys(NODES).map((id) => [id, 'todo']))
    /** Ô đã làm xong: quay lại xem rồi rời đi vẫn giữ là xong */
    this.achieved = new Set()
    /** Đường nối đã đi qua, và đường của chặng hiện tại (chạy sáng) */
    this.taken = new Set()
    this.trail = new Set()
    /** Câu trả lời gần nhất ở ô quyết định */
    this.answers = {}
    this.travel = null
    this.counters = {}
    this.clicks = 0
    this.moves = 0
    this.apiCalls = 0
    this.lastClick = null
    this.log = []
  }

  add(who, text, tone = '') {
    this.log.push({ t: this.now(), who, text: safe(text, 200), tone })
    if (this.log.length > 200) this.log.shift()
  }

  connect(tab) {
    const first = this.tabs.size === 0
    this.tabs.set(tab, { visible: true })
    clearTimeout(this.closing)
    if (first) {
      this.add('web', 'browser connected', 'ok')
      // Mở lại web sau khi đã đóng: flow bắt đầu lại từ START
      if (this.where?.node === 'end') this.where = null
    }
  }
  disconnect(tab) {
    this.tabs.delete(tab)
    if (this.tabs.size === 0) {
      this.add('web', 'browser closed', 'bad')
      // Tải lại trang cũng ngắt kết nối một lát: chờ vài giây rồi mới tính là kết thúc
      this.closing = setTimeout(() => this.where && this.moveTo(at('end', 'Website closed')), 3000)
      this.closing.unref?.()
    } else if (this.tab === tab) {
      // Đóng tab đang theo: chuyển sang tab còn mở
      const [id, next] = [...this.tabs].at(-1)
      this.tab = id
      this.add('web', 'tab closed, following the other tab')
      if (next.state) this.setState(next.state)
    }
  }
  get connected() {
    return this.tabs.size > 0
  }
  get hidden() {
    return this.connected && this.tabs.get(this.tab)?.visible === false
  }

  receive(e) {
    if (!e || typeof e.tab !== 'string') return
    // Nhiều tab cùng mở: đi theo tab vừa bấm hoặc vừa được đưa lên trước
    if (e.type === 'visible') {
      const t = this.tabs.get(e.tab)
      if (t) t.visible = !!e.visible
      if (e.visible && t && this.tab !== e.tab) {
        this.tab = e.tab
        if (t.state) this.setState(t.state)
      }
      return
    }
    if (e.type === 'click') {
      this.tab = e.tab
      this.clicks++
      this.lastClick = { label: safe(e.label, 60), t: this.now() }
      this.add('you', e.kind === 'field' ? `field  ${safe(e.label, 60)}` : e.kind === 'canvas' ? 'click  3D model' : `click  "${safe(e.label, 60)}"`)
      return
    }
    if (e.type === 'api') {
      this.apiCalls++
      const status = Number(e.status) || 0
      this.apiOnline = status > 0 && status < 500
      const path = safe(e.path, 60)
      const ok = this.apiOnline && status < 400
      if (ok && path === '/api/feedback' && e.method === 'POST') this.finish('fb')
      // Hỏi lại kết quả mỗi 1,5 giây: thành công thì không ghi cho khỏi trôi nhật ký
      if (this.apiOnline && e.method === 'GET' && /^\/api\/chat\/jobs\//.test(path)) return
      this.add('api', `${safe(e.method, 8)} ${path}  ${status || 'no reply'}  ${Number(e.ms) || 0}ms`, ok ? 'ok' : 'bad')
      return
    }
    if (e.type === 'state' && e.state && typeof e.state === 'object') {
      const t = this.tabs.get(e.tab)
      if (t) t.state = e.state
      if (!this.tab || !this.tabs.has(this.tab)) this.tab = e.tab
      if (this.tab === e.tab) this.setState(e.state)
    }
  }

  setState(s) {
    if (s.trackerError) return this.add('web', `tracker: ${s.trackerError}`, 'bad')
    const prev = this.state
    this.state = s
    const g = s.guide
    if (g) this.counters[g.kind === 'assembly' ? 'b.asm' : 'm.steps'] = { done: g.done, total: g.total }
    if (g?.recorded) this.finish('m.record')
    if (g && g.total && g.done >= g.total) this.finish(g.kind === 'assembly' ? 'b.asm' : 'm.steps')
    if (s.advice?.hasPlan) this.finish('b.ai')
    if (s.upgrade?.answered) this.finish('u.ai')
    if (s.upgrade?.lastHasPlan) this.finish('u.plan')
    this.moveTo(locate(s))
    if (prev) this.diff(prev, s)
  }

  finish(id) {
    this.achieved.add(id)
    this.status[id] = 'done'
  }

  moveTo(w) {
    w.screen = safe(w.screen, 60)
    w.detail = safe(w.detail, 120)
    const old = this.where
    this.where = w
    if (old && old.node === w.node) return
    this.movedAt = this.now()
    this.moves++
    const from = old?.node ?? 'start'
    if (!old) this.finish('start')

    const path = findPath(from, w.node)
    this.leave(from, path, !!old?.error)
    if (path) this.walk(path)
    else {
      this.travel = null
      this.trail = new Set()
    }
    if (w.node === 'end') this.finish('end')
    this.add('app', `${path ? '→' : '↷'} ${this.laneName(w.node)}${w.screen}`, 'move')
  }

  laneName(id) {
    const lane = NODES[id].lane
    return LANE_IDS.includes(lane) ? `${lane.toUpperCase()} · ` : ''
  }

  /** Rời một ô: đi tiếp theo đường nối là xong, nhảy sang chỗ khác thì chỉ là đã mở */
  leave(id, path, error) {
    const c = this.counters[id]
    const unfinished = error || (GUIDE[id] && !(c?.total && c.done >= c.total)) || (['m.record', 'fb'].includes(id) && !this.achieved.has(id))
    if (path && !unfinished) this.finish(id)
    else this.status[id] = this.achieved.has(id) ? 'done' : error ? 'error' : 'seen'
  }

  walk(edges) {
    for (const e of edges) {
      this.taken.add(e.id)
      this.trail.add(e.id)
      if (NODES[e.from].kind === 'ask') this.answers[e.from] = e.label?.[2] ?? ''
    }
    for (const e of edges.slice(0, -1)) this.finish(e.to)
    const cells = edges.flatMap((e) => e.cells)
    this.travel = { cells, t0: this.now(), ms: Math.min(1400, 260 + cells.length * 28), to: edges.at(-1).to }
  }

  /** Đi một vòng rồi về chỗ cũ (vd tick một bước: "All steps done?" → no) */
  loop(ids) {
    const edges = ids.slice(1).map((to, i) => edgeOf(ids[i], to))
    if (edges.every(Boolean)) this.walk(edges)
  }

  diff(a, b) {
    const g = b.guide
    const h = a.guide
    if (g && h && g.kind === h.kind) {
      if (g.done > h.done) {
        this.add('app', `step done  ${g.done}/${g.total}`, 'ok')
        const id = g.kind === 'assembly' ? 'b.asm' : 'm.steps'
        if (g.done < g.total && this.where.node === id) this.loop([id, GUIDE[id], id])
      }
      if (g.done < h.done) this.add('app', `step unchecked  ${g.done}/${g.total}`)
      if (g.index !== h.index) this.add('3d', `step ${g.index + 1}/${g.total}  ${g.title}`)
      if (g.recorded && !h.recorded) this.add('app', 'maintenance recorded', 'ok')
    }
    if (b.page === 'build') {
      if (a.machine !== b.machine) this.add('3d', `model  ${b.machine}`)
      if (b.selected && a.selected !== b.selected && !g) this.add('3d', `select  ${b.selected}`)
      if (b.inspecting && a.inspecting !== b.inspecting) this.add('3d', `inspect  ${b.inspecting}`)
      if (a.exploded !== b.exploded) this.add('3d', b.exploded ? 'explode view' : 'reassemble')
      if (a.sideOpen !== b.sideOpen && !g) this.add('3d', b.sideOpen ? 'side panel open' : 'side panel closed')
      if (a.powered !== b.powered) this.add('3d', b.powered ? 'power on' : 'power off')
      if (!a.helpOpen && b.helpOpen) this.add('app', 'help chat opened')
    }
    for (const k of ['advice', 'upgrade', 'help']) {
      const x = a[k]
      const y = b[k]
      if (y.asked > x.asked) this.add('you', 'sent a message to the assistant')
      if (y.stage && y.stage !== x.stage) this.add('ai', y.stage)
      if (y.answered > x.answered) this.add('ai', y.options ? `answered with ${y.options} options` : 'answered', 'ok')
      if (y.error && y.error !== x.error) this.add('ai', y.error, 'bad')
    }
    if (b.maintDialog === 'reminders' && a.reminders !== b.reminders) {
      this.finish('m.remind')
      this.add('app', 'reminders saved', 'ok')
    }
    if (!a.advised && b.advised) this.add('you', 'picked a recommended build', 'ok')
  }

  /** 0..1 cho thanh tiến độ của một nhánh */
  progress(lane) {
    const list = Object.values(NODES).filter((n) => n.lane === lane && n.kind === 'step' && !n.optional)
    let sum = 0
    for (const n of list) {
      const c = this.counters[n.id]
      if (c?.total) sum += c.done / c.total
      else if (this.achieved.has(n.id)) sum += 1
    }
    return sum / list.length
  }
}
