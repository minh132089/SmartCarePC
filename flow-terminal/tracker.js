/**
 * Chạy trong trang web (chỉ khi mở bằng flow-terminal/start.mjs). Đọc thẳng các store của app nên biết chính xác
 * đang ở màn nào, và nghe click để biết vừa bấm gì. Không gửi chữ người dùng gõ, mật khẩu, tên hay email.
 */
import { UPGRADE_SAMPLE } from './sample.js'
import { useViewer } from '../src/store'
import { useAdviceChat, useAssemblyChat, useUpgradeChat } from '../src/ui/chat/chatStore'
import { maintenanceKey, useMaintenance } from '../src/ui/maintenance/maintenanceState'
import { useStudy } from '../src/ui/study/study'
import { guideSteps, loadDone } from '../src/data/guide'
import { maintenanceSteps, TASKS } from '../src/data/maintenance'
import { FAMILIES } from '../src/data/families'
import { PARTS } from '../src/data/parts'
import { getBuild } from '../src/data/builds'

// Mỗi tab mới: điền sẵn form nâng cấp bằng bản mẫu. Tải lại trang thì giữ những gì đã sửa trong tab đó.
try {
  if (!sessionStorage.getItem('flow-sample')) {
    sessionStorage.setItem('flow-sample', '1')
    localStorage.setItem('pcsc-upgrade-form-v1', JSON.stringify(UPGRADE_SAMPLE))
  }
} catch {
  /* trình duyệt chặn lưu: bỏ qua */
}

/** Mục đang điền trong hộp bảo dưỡng và form nâng cấp (nằm trong state riêng của component) */
let maintSub = 'shape'
let upgradeSub = 'parts'

const tab = Math.random().toString(36).slice(2)
const nativeFetch = window.fetch.bind(window)

// Gửi tuần tự để terminal nhận đúng thứ tự thao tác
let chain = Promise.resolve()
function send(event) {
  const body = JSON.stringify({ tab, ...event })
  chain = chain
    .then(() => nativeFetch('/__flow/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }))
    .catch(() => {})
}

function chat(store) {
  const s = store.getState()
  const last = s.messages.findLast((m) => m.role === 'assistant')
  return {
    asked: s.messages.filter((m) => m.role === 'user').length,
    answered: s.messages.filter((m) => m.role === 'assistant').length,
    hasPlan: s.messages.some((m) => m.build),
    lastHasPlan: !!last?.build,
    options: s.messages.findLast((m) => m.options)?.options?.length ?? 0,
    busy: s.busy,
    stage: s.stage,
    error: s.error,
  }
}

function guideInfo(v) {
  if (!v.guide) return null
  const maint = v.guideKind === 'maintenance'
  const hasGpu = v.advisedBuild == null || v.advisedBuild.items.some((i) => i.category === 'gpu')
  const steps = maint
    ? maintenanceSteps(v.maintenanceTask, v.familyId, v.buildId, v.maintenanceHasGpu, v.maintenanceCooler)
    : guideSteps(v.familyId, v.buildId, hasGpu)
  const key = maint
    ? maintenanceKey({ machine: v.familyId ?? 'gaming', cooler: v.maintenanceCooler, hasGpu: v.maintenanceHasGpu }, v.maintenanceTask)
    : (v.familyId ?? v.buildId)
  const done = loadDone(key)
  const run = useMaintenance.getState().run
  if (maint && run?.machine === key) for (const id of Object.keys(run.alone)) done.add(id)
  const index = Math.min(v.guideIndex, steps.length - 1)
  return {
    kind: v.guideKind,
    task: maint ? TASKS[v.maintenanceTask].title : null,
    index,
    total: steps.length,
    title: steps[index]?.title ?? '',
    done: steps.filter((s) => done.has(s.id)).length,
    recorded: maint && !!run?.completed,
  }
}

function snapshot() {
  const v = useViewer.getState()
  const m = useMaintenance.getState()
  const st = useStudy.getState()
  return {
    admin: location.pathname.replace(/\/$/, '') === '/feedback' || location.hash === '#feedback',
    page: v.page,
    guide: guideInfo(v),
    machine: v.familyId ? FAMILIES[v.familyId].label : getBuild(v.buildId).label,
    selected: v.selected ? PARTS[v.selected].name : null,
    inspecting: v.inspecting ? PARTS[v.inspecting].name : null,
    exploded: v.exploded,
    sideOpen: v.sideOpen,
    powered: v.powered,
    advised: !!v.advisedBuild,
    advice: chat(useAdviceChat),
    upgrade: chat(useUpgradeChat),
    help: chat(useAssemblyChat),
    helpOpen: !!document.querySelector('section[role="dialog"][aria-label$="help"]'),
    // Form và kế hoạch của trang nâng cấp nằm trong state riêng của component, nên nhìn DOM
    upgradeEditing: !!document.querySelector('[aria-label="RAM amount"]'),
    upgradeSub,
    upgradeReady: !![...document.querySelectorAll('button')].find((b) => b.innerText === 'Get my upgrade plan' && !b.disabled),
    maintSub,
    maintDialog: m.dialog,
    reminders: JSON.stringify(m.dates),
    study: st.dialog,
    ratingFor: st.ratingFor,
    inStudy: !!st.code,
  }
}

let last = ''
function sync() {
  let s
  try {
    s = snapshot()
  } catch (e) {
    // App đổi store thì báo lên terminal thay vì im lặng
    s = { trackerError: String(e?.message ?? e) }
  }
  const text = JSON.stringify(s)
  if (text === last) return
  last = text
  send({ type: 'state', state: s })
}

/* ------------------------------------------------------------------ click */

const clean = (s) =>
  (s ?? '')
    .split('\n')
    .map((x) => x.trim())
    .find(Boolean)
    ?.replace(/\S+@\S+\.\S+/g, '[email]')
    .slice(0, 60) ?? ''

const TARGET = 'button,a,summary,label,select,input,textarea,[role=button],[role=radio],[role=checkbox],[role=menuitem],li'

function describe(el) {
  if (el.closest('canvas')) return { label: '3D model', kind: 'canvas' }
  const t = el.closest(TARGET)
  if (!t) return null
  if (t.matches('.account-trigger, .account-menu *')) return { label: clean(t.getAttribute('aria-label') || (t.matches('.account-logout') ? 'Sign out' : 'Account')), kind: 'button' }
  if (t.matches('select,textarea') || (t.matches('input') && !/^(checkbox|radio|button|submit)$/.test(t.type)))
    // Ô nhập: chỉ lấy tên ô, không lấy giá trị
    return { label: clean(t.getAttribute('aria-label') || t.closest('label')?.querySelector('span')?.innerText || t.placeholder || 'text box'), kind: 'field' }
  if (t.matches('input')) return { label: clean(t.getAttribute('aria-label') || t.closest('label')?.innerText || 'option'), kind: 'button' }
  // Nhãn bọc một ô chọn: trình duyệt bắn thêm một click vào ô đó, chỉ tính một lần
  if (t.matches('label') && t.control) return null
  const label = clean(t.innerText) || clean(t.getAttribute('aria-label')) || clean(t.title)
  return label ? { label, kind: 'button' } : null
}

function section(el) {
  const form = el.closest('section')?.querySelector('h2')?.textContent
  if (form === 'Your current PC') upgradeSub = 'parts'
  if (form === 'What you need') upgradeSub = 'use'
  if (useMaintenance.getState().dialog === 'choose') {
    if (el.closest('[aria-label="Your desktop PC style"]')) maintSub = 'shape'
    else if (el.closest('button[aria-pressed]')) maintSub = 'cooler'
    else if (el.closest('label')?.querySelector('input[type=radio]')) maintSub = 'task'
  }
}
// Mở lại thì bắt đầu từ mục đầu
useMaintenance.subscribe((n, p) => {
  if (n.dialog === 'choose' && p.dialog !== 'choose') maintSub = useViewer.getState().advisedBuild ? 'task' : 'shape'
})
useViewer.subscribe((n, p) => {
  if (n.page === 'upgrade' && p.page !== 'upgrade') upgradeSub = 'parts'
})
document.addEventListener('focusin', (e) => e.target instanceof Element && (section(e.target), setTimeout(sync, 0)))

document.addEventListener(
  'click',
  (e) => {
    if (e.target instanceof Element) section(e.target)
    const d = e.target instanceof Element ? describe(e.target) : null
    if (d) send({ type: 'click', ...d })
    setTimeout(sync, 0)
  },
  true,
)

/* -------------------------------------------------------------------- API */

window.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input), location.href)
  if (!url.pathname.startsWith('/api/')) return nativeFetch(input, init)
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const path = url.pathname
  const t0 = performance.now()
  try {
    const r = await nativeFetch(input, init)
    send({ type: 'api', method, path, status: r.status, ms: Math.round(performance.now() - t0) })
    return r
  } catch (e) {
    if (!init?.signal?.aborted) send({ type: 'api', method, path, status: 0, ms: Math.round(performance.now() - t0) })
    throw e
  }
}

/* ---------------------------------------------------------------- kết nối */

for (const store of [useViewer, useAdviceChat, useUpgradeChat, useAssemblyChat, useMaintenance, useStudy]) store.subscribe(() => setTimeout(sync, 0))
// Vài thứ chỉ có trong DOM / localStorage (tick bước, khung hỏi đáp): soát lại vài lần mỗi giây
setInterval(sync, 300)
document.addEventListener('visibilitychange', () => send({ type: 'visible', visible: !document.hidden }))

// Kết nối giữ mở: đóng tab là terminal biết ngay. Terminal khởi động lại thì gửi lại trạng thái.
const alive = new EventSource(`/__flow/alive?tab=${tab}`)
alive.onopen = () => {
  last = ''
  send({ type: 'visible', visible: !document.hidden })
  sync()
}
