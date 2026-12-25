import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer, request } from 'node:http'
import { setTimeout as pause } from 'node:timers/promises'
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import { project, addresses } from '../server/app.mjs'

const data = mkdtempSync(path.join(project, '.test-launch-'))
const taken = createServer((req, res) => res.end('port in use'))
taken.listen(0, '127.0.0.1')
await once(taken, 'listening')
const port = taken.address().port
const local = 'http://127.0.0.1:' + port
const options = {
  cwd: project,
  windowsHide: true,
  env: { ...process.env, PORT: String(port), COSER_DATA: data, COSER_NO_OPEN: '1', COSER_HOST: '0.0.0.0' },
}
function runNode(useLauncher = false) {
  const proc = useLauncher
    ? spawn(process.env.ComSpec, ['/d', '/c', '启动图鉴.cmd'], options)
    : spawn(process.execPath, ['--no-warnings', 'server/start.mjs'], options)
  proc.stdout.on('data', (d) => (proc.log = (proc.log || '') + d.toString()))
  proc.stderr.on('data', (d) => (proc.log = (proc.log || '') + d.toString()))
  return proc
}
async function ready(child) {
  for (let count = 0; count < 100; count++) {
    if (child.exitCode !== null) throw Error(child.log)
    try {
      if ((await fetch(local + '/api/health')).ok) return
    } catch {}
    await pause(100)
  }
  throw Error('start timed out')
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const done = once(child, 'exit')
  child.kill('SIGTERM')
  await done
}
async function runScript(file, expectedCode = 0) {
  const cmd = spawn(process.env.ComSpec, ['/d', '/c', file], { ...options, timeout: 20000 })
  cmd.stdin.end()
  let output = ''
  cmd.stdout.setEncoding('utf8').on('data', (d) => (output += d))
  cmd.stderr.setEncoding('utf8').on('data', (d) => (output += d))
  const [code] = await once(cmd, 'close')
  assert.equal(code, expectedCode, output)
  return output
}
let child
try {
  child = runNode()
  assert.equal((await once(child, 'exit', { signal: AbortSignal.timeout(10000) }))[0], 1)
  assert.match(child.log, /端口可能被占用/)
  if (process.platform === 'win32') {
    assert.match(await runScript('关闭图鉴.cmd', 1), /已取消关闭/)
    assert.equal(await (await fetch(local)).text(), 'port in use')
  }
  console.log('✓ 已占用端口不会误开其他程序')
  await new Promise((resolve) => taken.close(resolve))
  child = runNode()
  await ready(child)
  const net = addresses(port)[0]
  const rootResponse = await fetch(local)
  assert.equal(rootResponse.status, 200)
  assert.match(await rootResponse.text(), /COSER/)
  assert.equal((await (await fetch(local + '/api/library')).json()).people.length, 0)
  if (net) {
    assert.equal((await fetch(net.url + '/api/health')).status, 200)
    assert.equal((await (await fetch(net.url + '/api/info')).json()).local, false)
  }
  const requestStop = (url, directory) =>
    fetch(url + '/api/local/stop', {
      method: 'POST',
      headers: { 'x-coser': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ project: directory }),
    })
  if (net) assert.equal((await requestStop(net.url, project)).status, 403)
  assert.equal((await requestStop(local, project + '-another')).status, 409)
  console.log('✓ 启动后空库、本地网页和局域网入口正常')
  const create = await fetch(local + '/api/person', {
    method: 'POST',
    headers: { 'x-coser': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ cn: '持久化测试' }),
  })
  assert.equal(create.status, 200)
  if (process.platform === 'win32') {
    assert.match(await runScript('启动图鉴.cmd'), /图鉴正在运行/)
    console.log('✓ Windows 启动脚本及重复启动检查')
    const draft = await (
      await fetch(local + '/api/draft', {
        method: 'POST',
        headers: { 'x-coser': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ fields: {} }),
      })
    ).json()
    const upload = request(local + '/api/upload/' + draft.id + '?name=sample.dng', {
      method: 'POST',
      headers: { 'x-coser': '1', 'content-type': 'application/octet-stream', 'content-length': 1024 },
    })
    upload.on('error', () => {})
    const busy = async () => (await (await fetch(local + '/api/health')).json()).busy
    try {
      upload.write(Buffer.alloc(64))
      for (let n = 0; n < 40 && !(await busy()); n++) await pause(50)
      assert.equal(await busy(), true)
      assert.match(await runScript('关闭图鉴.cmd', 1), /正在上传/)
      assert.equal((await requestStop(local, project)).status, 409)
    } finally {
      upload.destroy()
    }
    for (let n = 0; n < 40 && (await busy()); n++) await pause(50)
    assert.equal(await busy(), false)
    console.log('✓ 文件上传期间拒绝关闭，上传结束后允许关闭')
    assert.match(await runScript('关闭图鉴.cmd'), /图鉴服务已关闭/)
    assert.equal(child.exitCode, 0)
    assert.match(child.log, /图鉴服务已关闭/)
    assert.match(await runScript('关闭图鉴.cmd'), /图鉴服务未运行/)
    console.log('✓ 关闭脚本安全退出、重复关闭、拒绝其他目录及局域网请求')
  }
  await stop(child)
  const usingCmd = process.platform === 'win32'
  child = runNode(usingCmd)
  await ready(child)
  const restored = await (await fetch(local + '/api/library')).json()
  if (usingCmd) {
    const exit = once(child, 'exit', { signal: AbortSignal.timeout(18000) })
    assert.match(await runScript('关闭图鉴.cmd'), /图鉴服务已关闭/)
    assert.equal((await exit)[0], 0)
    console.log('✓ 双击启动和关闭脚本配套运行，原启动窗口正常退出')
  }
  assert.equal(restored.people[0].cn, '持久化测试')
  assert.equal(restored.people[0].num, 1)
  console.log('✓ 进程重启后原库可读，编号保留')
} finally {
  if (taken.listening) taken.close()
  await stop(child)
  if (path.dirname(data) === project && path.basename(data).startsWith('.test-launch-'))
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
