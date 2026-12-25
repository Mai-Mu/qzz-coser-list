import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createConnection } from 'node:net'
import { makeApp, addresses, project } from './app.mjs'

const port = Number(process.env.PORT || 3789)
const lan = process.env.COSER_HOST !== '127.0.0.1'
const url = 'http://127.0.0.1:' + port
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必须在 1 到 65535 之间')
function openBrowser() {
  if (process.platform === 'win32' && process.argv.includes('--open') && process.env.COSER_NO_OPEN !== '1') {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe')
    const child = spawn(exe, ['url.dll,FileProtocolHandler', url], {
      windowsHide: true,
      detached: true,
      stdio: 'ignore',
    })
    child.once('error', () => console.log('请在浏览器中打开 ' + url))
    child.unref()
  }
}
if (!fs.existsSync(path.join(project, 'dist', 'index.html'))) {
  console.error('缺少界面文件，请先运行 npm run build')
  process.exit(1)
}
async function occupied() {
  try {
    const r = await fetch(url + '/api/health', { signal: AbortSignal.timeout(2000), redirect: 'error' })
    if ((await r.json()).app === 'qzz-coser-list') {
      console.log('图鉴正在运行，已打开 ' + url)
      openBrowser()
      return
    }
  } catch {}
  console.error('启动失败，端口可能被占用。请关闭占用该端口的程序，或设置 PORT 后重试。')
  process.exitCode = 1
}
// Windows may let a wildcard listener share a port with an existing loopback listener.
// Check the exact browser target before touching the user's library.
const alreadyRunning = await new Promise((resolve) => {
  const socket = createConnection({ host: '127.0.0.1', port })
  socket.setTimeout(1500)
  socket.once('connect', () => {
    socket.destroy()
    resolve(true)
  })
  socket.once('error', () => resolve(false))
  socket.once('timeout', () => {
    socket.destroy()
    resolve(true)
  })
})
if (alreadyRunning) {
  await occupied()
  process.exit(process.exitCode || 0)
}
const { app, storage } = makeApp({ data: process.env.COSER_DATA, lan, onStop: stop })
const server = app.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log('\n  COSER 图鉴     ' + url + '\n  数据目录       ' + storage.catalog.dir)
  if (lan) {
    for (const i of addresses(port)) console.log('  ' + i.name + '    ' + i.url)
    console.log('\n  已开启局域网读写，免登录。请在可信的私人网络使用。')
  }
  console.log('  请保持窗口开启，完成操作后双击“关闭图鉴.cmd”或按 Ctrl+C。\n')
  openBrowser()
})
server.requestTimeout = 0
server.headersTimeout = 45000
server.on('error', async (err) => {
  storage.catalog.close()
  if (err.code === 'EADDRINUSE') return occupied()
  console.error('启动失败。', err.message)
  process.exitCode = 1
})
let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  console.log('正在等待文件写入完成…')
  server.close(() => {
    storage.catalog.close()
    console.log('图鉴服务已关闭。')
  })
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
