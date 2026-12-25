import express from 'express'
import path from 'node:path'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { Storage } from './storage.mjs'
import { ingest, openMedia, extensions } from './media.mjs'
import { check, Problem, fileAt } from './common.mjs'

export const project = path.resolve(fileURLToPath(new URL('..', import.meta.url)))
const local = (ip) => ip === '127.0.0.1' || ip === '::1'
const privateIp = (ip) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/.test(ip)
export function addresses(port) {
  const score = (name) =>
    /^(?:wlan|wi-?fi|无线|airport)/i.test(name)
      ? -10
      : /vmware|vethernet|wsl|bridge|virtual|docker|tun|tap|vmnet|hyper-v|loopback/i.test(name)
        ? 10
        : 0
  return Object.entries(networkInterfaces())
    .flatMap(([name, entries]) =>
      entries
        .filter(
          (i) =>
            i.family === 'IPv4' && !i.internal && privateIp(i.address) && !i.address.startsWith('169.254.')
        )
        .map((i) => ({ name, ip: i.address, url: 'http://' + i.address + ':' + port }))
    )
    .sort((a, b) => score(a.name) - score(b.name))
}
function gate(req, res, next) {
  const ip = (req.socket.remoteAddress || '').replace(/^::ffff:/, '')
  const host = req.hostname
  const fromLocal = local(ip)
  check(fromLocal || privateIp(ip), '仅允许本机和局域网访问', 403)
  const onHost = ['127.0.0.1', 'localhost', '[::1]'].includes(host)
  if (!onHost)
    check(
      addresses(req.socket.localPort).some((i) => i.ip === host),
      '请使用启动页显示的地址访问',
      403
    )
  req.isLocal = fromLocal && onHost
  const origin = req.get('origin')
  if (origin) check(origin === 'http://' + req.get('host'), '仅接受本图鉴的请求', 403)
  if (!['GET', 'HEAD'].includes(req.method)) check(req.get('x-coser') === '1', '请从图鉴页面操作', 403)
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'self'",
  })
  next()
}
export function makeApp(options = {}) {
  const storage = new Storage(options.data || path.join(project, 'data'))
  const app = express()
  app.disable('x-powered-by')
  app.use(gate)
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method === 'POST' && req.get('x-coser-library')) {
      check(
        req.get('x-coser-library') === path.basename(storage.catalog.dir),
        '电脑已切换资料库。请刷新页面后重新操作',
        409
      )
    }
    if (req.method !== 'GET' && storage.job) throw new Problem('备份或恢复进行中，请稍后重试', 409)
    next()
  })
  app.get('/api/health', (req, res) =>
    res.json({
      app: 'qzz-coser-list',
      version: storage.catalog.version,
      busy: !!storage.job || storage.uploads > 0,
      canStop: req.isLocal && !!options.onStop,
    })
  )
  app.get('/api/info', (req, res) => {
    const net = addresses(req.socket.localPort)
    res.json({ local: req.isLocal, net: req.isLocal ? net : [], extensions, lan: !!options.lan })
  })
  app.get('/api/qr', async (req, res) => {
    check(req.isLocal, '二维码仅在电脑本机显示', 403)
    const item = addresses(req.socket.localPort).find((i) => i.ip === req.query.ip)
    check(item, '未找到网卡地址')
    res
      .type('png')
      .send(await QRCode.toBuffer(item.url, { margin: 2, width: 292, errorCorrectionLevel: 'M' }))
  })
  app.get('/api/library', (req, res) => res.json(storage.catalog.data()))
  app.get('/api/file/:id', (req, res, next) => {
    const catalog = storage.catalog,
      m = catalog.get('media', req.params.id, true)
    const thumb = req.query.thumb === '1'
    check(!thumb || m.thumb, '没有可用缩略图', 404)
    const abs = fileAt(catalog.dir, thumb ? m.thumb : m.file)
    if (!thumb && (req.query.download === '1' || m.mime === 'application/octet-stream'))
      res.attachment(m.name)
    res.set('Cache-Control', 'private, max-age=3600')
    res.type(thumb ? 'image/jpeg' : m.mime)
    res.sendFile(abs, { dotfiles: 'allow' }, (err) => {
      if (err) next(err)
    })
  })
  app.post('/api/upload/:id', async (req, res) => {
    check(req.is('application/octet-stream'), '请直接发送文件内容', 415)
    storage.uploads++
    try {
      res.json(await ingest(storage.catalog, req.params.id, req))
    } finally {
      storage.uploads--
    }
  })
  app.use('/api', express.json({ strict: true, limit: '256kb' }))
  app.use('/api', (req, res, next) => {
    // Recheck after reading the request body. A backup may have started while it arrived.
    if (req.method === 'POST') {
      if (req.get('x-coser-library'))
        check(
          req.get('x-coser-library') === path.basename(storage.catalog.dir),
          '资料库已切换，请重新载入',
          409
        )
      check(!storage.job, '备份或恢复进行中，请稍后再试', 409)
      check(req.body && typeof req.body === 'object' && !Array.isArray(req.body), '需要 JSON 数据')
    }
    next()
  })
  for (const action of ['person', 'event', 'draft', 'shot', 'cover', 'merge', 'remove', 'restore']) {
    app.post('/api/' + action, (req, res) => {
      const catalog = storage.catalog
      const result = catalog.tx(() => catalog[action](req.body))
      if (action === 'remove') res.json({ id: result.id })
      else res.json(result)
    })
  }
  app.post('/api/empty-bin', (req, res) => {
    check(req.body.confirm === true, '请确认清空回收站')
    check(!storage.uploads, '请等上传结束后再清空回收站', 409)
    res.json(storage.catalog.emptyBin())
  })
  app.use('/api/local', (req, res, next) => {
    check(req.isLocal, '该操作只能在电脑本机执行', 403)
    next()
  })
  if (options.onStop) {
    app.post('/api/local/stop', (req, res) => {
      check(req.body.project === project, '此端口上的图鉴属于另一个项目目录', 409)
      check(!storage.uploads && !storage.job, '正在上传或备份，请完成后再关闭图鉴', 409)
      res.once('finish', options.onStop)
      res.set('Connection', 'close').json({ stopping: true, pid: process.pid })
    })
  }
  app.post('/api/local/open', async (req, res) => {
    await openMedia(storage.catalog, req.body.id)
    res.json({ ok: true })
  })
  app.get('/api/local/backups', async (req, res) => res.json(await storage.list()))
  app.post('/api/local/backup', async (req, res) => {
    res.json(await storage.task(req.body.type, req.body.id))
  })
  app.use('/api', (req, res) => res.status(404).json({ error: '接口不存在' }))
  app.use(
    express.static(path.join(project, 'dist'), {
      index: 'index.html',
      dotfiles: 'ignore',
      setHeaders(res, file) {
        if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache')
      },
    })
  )
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status || 500
    if (status >= 500 && !options.quiet) console.error(err)
    const hint =
      err.code === 'ENOSPC'
        ? '电脑磁盘空间不足'
        : err.code === 'ENOENT'
          ? '找不到文件，请检查资料库或备份是否完整'
          : err.type === 'entity.parse.failed'
            ? '请求数据格式错误'
            : status === 413
              ? '提交的数据过大'
              : '操作未完成，请检查文件及电脑端日志'
    res.status(status).json({ error: err instanceof Problem ? err.message : hint })
  })
  return { app, storage }
}
