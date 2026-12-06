#!/usr/bin/env node
// 一条命令在多个端口拉起同一份 PC 端，供教师/学生/辅导员/领导同屏互动演示。
// 每个端口是独立 origin，localStorage 里的 token 天然隔离，所以同一浏览器多窗口不会互相顶号。
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const viteBin = path.join(webRoot, 'node_modules', 'vite', 'bin', 'vite.js')
const API_URL = 'http://localhost:3000/api/health'

const SLOTS = [
  { key: 'teacher', label: '教师', account: 'T001', color: '\x1b[36m' },
  { key: 'student1', label: '学生1', account: '2018001', color: '\x1b[32m' },
  { key: 'student2', label: '学生2', account: '2018002', color: '\x1b[32m' },
  { key: 'student3', label: '学生3', account: '2018003', color: '\x1b[32m' },
  { key: 'counselor', label: '辅导员', account: 'C001', color: '\x1b[35m' },
  { key: 'dean', label: '分院长', account: 'D001', color: '\x1b[34m' },
  { key: 'president', label: '院长', account: 'P001', color: '\x1b[34m' }
]
const DEFAULT_KEYS = ['teacher', 'student1', 'counselor', 'dean']
const RESET = '\x1b[0m'

const HELP = `用法：node scripts/dev-roles.mjs [角色...] [选项]

默认启动 ${DEFAULT_KEYS.join(' / ')}，端口从 5173 起依次分配。

角色：${SLOTS.map((s) => `${s.key}(${s.label})`).join(' ')}
      1-5 号学生同属班级 1，适合举手与选座演示

选项：
  --base <端口>   起始端口，默认 5173
  --all           启动全部 ${SLOTS.length} 个角色端口
  --no-open       不自动打开浏览器
  -h, --help      显示本帮助

统一密码 123456；后端需先在 3000 端口运行。`

function parseArgs(argv) {
  const options = { base: 5173, open: true, all: false, keys: [] }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '-h' || arg === '--help') {
      console.log(HELP)
      process.exit(0)
    } else if (arg === '--no-open') {
      options.open = false
    } else if (arg === '--all') {
      options.all = true
    } else if (arg === '--base') {
      options.base = Number(argv[++i])
    } else if (arg.startsWith('--base=')) {
      options.base = Number(arg.slice('--base='.length))
    } else if (arg.startsWith('-')) {
      fail(`未知选项 ${arg}\n\n${HELP}`)
    } else if (!SLOTS.some((s) => s.key === arg)) {
      fail(`未知角色 ${arg}，可选：${SLOTS.map((s) => s.key).join(' ')}\n\n${HELP}`)
    } else {
      options.keys.push(arg)
    }
  }
  if (!Number.isInteger(options.base) || options.base < 1024 || options.base > 65535 - SLOTS.length) {
    fail(`--base 需要在 1024-${65535 - SLOTS.length} 之间，当前为 ${argv.join(' ')}`)
  }
  return options
}

function fail(message) {
  console.error(`\x1b[31m${message}${RESET}`)
  process.exit(1)
}

function selectSlots(options) {
  const pick = (key) => SLOTS.find((slot) => slot.key === key)
  const keys = options.all
    ? SLOTS.map((slot) => slot.key)
    : options.keys.length
      ? [...new Set(options.keys)]
      : DEFAULT_KEYS
  // 教师端固定拿最小端口，其余保持用户给出的顺序（sort 稳定）
  const picked = keys.map(pick).sort((a, b) => Number(b.key === 'teacher') - Number(a.key === 'teacher'))
  return picked.map((slot, index) => {
    const port = options.base + index
    return { ...slot, port, url: `http://localhost:${port}/login?as=${slot.account}` }
  })
}

function pipeOutput(child, slot) {
  const tag = `${slot.color}[${slot.label} :${slot.port}]${RESET}`
  for (const stream of [child.stdout, child.stderr]) {
    if (!stream) continue
    let buffer = ''
    stream.setEncoding('utf8')
    stream.on('data', (chunk) => {
      buffer += chunk
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) console.log(`${tag} ${line}`)
    })
    stream.on('close', () => {
      if (buffer) console.log(`${tag} ${buffer}`)
    })
  }
}

async function checkApi() {
  try {
    const res = await fetch(API_URL, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

const options = parseArgs(process.argv.slice(2))
if (!existsSync(viteBin)) fail(`找不到 ${viteBin}\n请先在 web 目录执行 npm install`)

const slots = selectSlots(options)
if (!slots.length) fail(`没有可启动的角色\n\n${HELP}`)

const apiReady = await checkApi()
console.log(`\n${apiReady ? '\x1b[32m✓\x1b[0m 后端在线' : '\x1b[33m!\x1b[0m 后端未响应'} ${API_URL}${apiReady ? '' : `  →  先在 server 目录执行 npm run dev（接口全部 502 直到它起来）`}`)
console.log(`\n端口分配（同一浏览器多窗口，登录互不影响，实时事件走 Socket.IO 房间）`)
for (const slot of slots) console.log(`  ${slot.color}${slot.label.padEnd(4, '　')}${RESET}${String(slot.port).padEnd(6)} ${slot.account.padEnd(8)} ${slot.url}`)
console.log(`\n统一密码 123456 · Ctrl+C 一次关掉全部\n`)

let closing = false
let alive = slots.length
const children = slots.map((slot) => {
  const viteArgs = ['--port', String(slot.port), '--strictPort']
  // 用 --open=<path> 而不是 --open <path>，否则路径可能被 vite 当成项目根目录参数
  if (options.open) viteArgs.push(`--open=${slot.url.replace(`http://localhost:${slot.port}`, '')}`)
  const child = spawn(process.execPath, [viteBin, ...viteArgs], { cwd: webRoot, env: process.env })
  pipeOutput(child, slot)

  child.on('error', (err) => fail(`启动 ${slot.label} 失败：${err.message}`))
  child.on('exit', (code, signal) => {
    alive -= 1
    if (!closing && code !== 0) {
      const reason = signal ? `信号 ${signal}` : `code ${code}`
      console.log(`\x1b[33m${slot.label} 已退出（${reason}）${RESET}若端口 ${slot.port} 被占用，先停掉单端口 npm run dev，或用 --base 换一个起始端口。`)
    }
    if (alive === 0) process.exit(closing ? 0 : (code ?? 0))
  })
  return child
})

function shutdown() {
  if (closing) return
  closing = true
  console.log('\n正在关闭全部端口…')
  for (const child of children) child.kill()
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
