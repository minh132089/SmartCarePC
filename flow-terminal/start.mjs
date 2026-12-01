/**
 * Chạy website trên localhost kèm terminal theo dõi: bấm tới đâu trên web thì sơ đồ trong terminal sáng tới đó.
 *   node flow-terminal/start.mjs [--port 5173] [--backend http://localhost:8083] [--open]
 * Không sửa file nào của app: chỉ chèn tracker.js vào trang lúc chạy dev.
 */
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createLogger, createServer } from 'vite'
import { Flow } from './flow.mjs'
import { ansiRow, FULL_H, Renderer, runs, WIDTH } from './render.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const { values: args } = parseArgs({
  options: { port: { type: 'string', default: '5173' }, backend: { type: 'string' }, open: { type: 'boolean', default: false } },
})

const flow = new Flow()
let renderer = new Renderer('http://localhost:' + args.port)

/* ----------------------------------------------------------- máy chủ web */

const viewers = new Set()
let lastView = []

function sse(res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' })
  res.write(':ok\n\n')
}

function handle(req, res, next) {
  const url = new URL(req.url, 'http://x')
  if (!url.pathname.startsWith('/__flow/')) return next()
  // Chỉ nhận từ chính trang này, không cho website khác trong trình duyệt ghi vào terminal
  const origin = req.headers.origin
  if (origin && URL.parse(origin)?.host !== req.headers.host) return res.writeHead(403).end()

  if (url.pathname === '/__flow/view') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(readFileSync(resolve(here, 'view.html')))
  if (url.pathname === '/__flow/frames') {
    sse(res)
    res.write(`data: ${JSON.stringify(lastView.map((r, y) => [y, r]))}\n\n`)
    viewers.add(res)
    res.on('close', () => viewers.delete(res))
    return
  }
  if (url.pathname === '/__flow/alive') {
    const tab = (url.searchParams.get('tab') ?? '').slice(0, 40)
    sse(res)
    flow.connect(tab)
    res.on('close', () => flow.disconnect(tab))
    return
  }
  if (url.pathname === '/__flow/event' && req.method === 'POST' && req.headers['content-type'] === 'application/json') {
    let body = ''
    req.on('data', (d) => {
      body += d
      if (body.length > 100_000) req.destroy()
    })
    req.on('end', () => {
      try {
        flow.receive(JSON.parse(body))
        res.writeHead(204).end()
      } catch {
        res.writeHead(400).end()
      }
    })
    return
  }
  res.writeHead(404).end()
}

const plugin = {
  name: 'smartcare-flow-terminal',
  configureServer(server) {
    server.middlewares.use(handle)
  },
  transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'module', src: '/flow-terminal/tracker.js' }, injectTo: 'head' }],
}

// Chữ của Vite mà in ra sẽ phá khung: chỉ đưa lỗi vào nhật ký (lỗi proxy đã có dòng api riêng)
const logger = createLogger('error', { allowClearScreen: false })
logger.error = (msg) => {
  const line = String(msg).replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n')[0]
  if (!/proxy error/.test(line)) flow.add('web', line, 'bad')
}
logger.warn = logger.warnOnce = logger.info = () => {}

// Backend đang chỉ định không trả lời thì dùng backend thật, và báo rõ trong nhật ký
const LIVE = 'https://smartcarepc.pages.dev'
async function up(base) {
  try {
    return (await fetch(`${base}/api/test/ping`, { signal: AbortSignal.timeout(6000) })).ok
  } catch {
    return false
  }
}
args.backend = (args.backend ?? 'http://localhost:8083').replace(/\/$/, '')
if (!(await up(args.backend))) {
  if (args.backend !== LIVE && (await up(LIVE))) {
    flow.add('api', `${args.backend} is not running, using ${LIVE}`)
    args.backend = LIVE
  } else flow.add('api', `${args.backend} does not answer, login and AI will fail`, 'bad')
}

let server
try {
  server = await createServer({
    root: resolve(here, '..'),
    plugins: [plugin],
    customLogger: logger,
    clearScreen: false,
    server: {
      port: Number(args.port),
      // Vite 8 chuyển console của trang về terminal: tắt để nhật ký chỉ có thao tác
      forwardConsole: false,
      proxy: { '/api': { target: args.backend, changeOrigin: true } },
    },
  })
  await server.listen()
} catch (e) {
  console.error(`Không mở được web: ${e.message}`)
  process.exit(1)
}
const url = (server.resolvedUrls?.local[0] ?? `http://localhost:${args.port}/`).replace(/\/$/, '')
renderer = new Renderer(url, args.backend)

const openBrowser = () => {
  const cmd = { darwin: 'open', win32: 'explorer' }[process.platform] ?? 'xdg-open'
  spawn(cmd, [url], { stdio: 'ignore', detached: true }).on('error', () => flow.add('web', `open ${url} yourself`)).unref()
}

/* -------------------------------------------------------------- vẽ terminal */

const tty = process.stdout.isTTY
let prev = []
let quitting = false

function draw() {
  const now = Date.now()
  if (tty) {
    const w = process.stdout.columns || 80
    const h = process.stdout.rows || 24
    let out = ''
    renderer.frame(flow, w, h, now).rows.forEach((row, y) => {
      const line = ansiRow(row)
      if (prev[y] === line) return
      prev[y] = line
      out += `\x1b[${y + 1};1H${line}`
    })
    if (out) process.stdout.write(`\x1b[?2026h${out}\x1b[?2026l`)
  }
  if (viewers.size) {
    const changed = []
    viewRenderer.frame(flow, WIDTH, FULL_H, now).rows.forEach((row, y) => {
      const r = runs(row)
      if (JSON.stringify(lastView[y]) === JSON.stringify(r)) return
      lastView[y] = r
      changed.push([y, r])
    })
    if (changed.length) for (const v of viewers) v.write(`data: ${JSON.stringify(changed)}\n\n`)
  }
}
const viewRenderer = new Renderer(url, args.backend)

function quit(code = 0) {
  if (quitting) return
  quitting = true
  clearInterval(timer)
  if (tty) process.stdout.write('\x1b[0m\x1b[?25h\x1b[?7h\x1b[?1049l')
  if (process.stdin.isTTY) process.stdin.setRawMode(false)
  process.exit(code)
}

if (tty) {
  process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[2J')
  process.stdout.on('resize', () => {
    prev = []
    process.stdout.write('\x1b[2J')
  })
}
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true)
  process.stdin.on('data', (d) => {
    const k = d.toString()
    if (k === 'q' || k === '\x03') quit()
    if (k === 'o') openBrowser()
    if (k === 'r') {
      const tab = flow.tabs.get(flow.tab)
      flow.reset()
      if (tab?.state) flow.setState(tab.state)
    }
  })
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => quit())
process.on('uncaughtException', (e) => {
  if (tty) process.stdout.write('\x1b[0m\x1b[?25h\x1b[?7h\x1b[?1049l')
  console.error(e)
  process.exit(1)
})
const timer = setInterval(draw, 80)
if (!tty) console.log(`web   ${url}\nview  ${url}/__flow/view`)
if (args.open) openBrowser()
