import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'

const project = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const port = Number(process.env.PORT || 3789)
const url = 'http://127.0.0.1:' + port

async function health() {
  try {
    const r = await fetch(url + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(3000) })
    if (!r.ok) throw new Error()
    const info = await r.json()
    if (info.app !== 'qzz-coser-list') throw new Error()
    return info
  } catch (err) {
    if (err.cause?.code === 'ECONNREFUSED') return null
    throw new Error('无法确认端口 ' + port + ' 上的服务是本图鉴，已取消关闭。')
  }
}

async function stop() {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 端口设置无效。')
  const info = await health()
  if (!info) return console.log('图鉴服务未运行。')
  if (info.busy) throw new Error('图鉴正在上传、备份或恢复，请稍后再试。')

  let pid
  if (info.canStop) {
    const response = await fetch(url + '/api/local/stop', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-coser': '1' },
      body: JSON.stringify({ project }),
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    })
    const reply = await response.json()
    if (!response.ok || !reply.stopping) throw new Error(reply.error || '图鉴未接受关闭请求。')
    pid = reply.pid
  } else if (process.platform === 'win32' && info.canStop === undefined) {
    // Only for a launcher already running before this update.
    try {
      const output = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-File',
          path.join(project, 'server', 'legacy-stop.ps1'),
          String(port),
        ],
        { encoding: 'utf8', windowsHide: true, timeout: 12000, stdio: ['ignore', 'pipe', 'pipe'] }
      )
      pid = Number(output.trim())
    } catch {
      throw new Error('旧版启动窗口无法安全识别。请在原启动窗口按 Ctrl+C 一次，以后可双击本脚本。')
    }
  } else throw new Error('此服务不支持从本机脚本关闭。')

  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error('无法确认服务进程，请查看启动窗口。')
  for (let i = 0; i < 150; i++) {
    try {
      process.kill(pid, 0) // Existence check only; never terminate a process by PID.
    } catch (err) {
      if (err.code === 'ESRCH') return console.log('图鉴服务已关闭。')
      throw err
    }
    await delay(100)
  }
  throw new Error('服务仍在等待连接结束，未强制停止。请查看启动窗口。')
}

stop().catch((err) => {
  console.error('关闭图鉴：' + err.message)
  process.exitCode = 1
})
