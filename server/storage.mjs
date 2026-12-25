import path from 'node:path'
import fs from 'node:fs'
import { mkdir, writeFile, readFile, lstat, copyFile, rename, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { DatabaseSync, backup } from 'node:sqlite'
import { Catalog } from './catalog.mjs'
import { check, uid, checkId, fileAt } from './common.mjs'

const dbName = 'catalog.sqlite'
async function realFile(file, directory = false) {
  const st = await lstat(file)
  check(!st.isSymbolicLink() && (directory ? st.isDirectory() : st.isFile()), '备份中发现无效文件')
  return st
}
async function fingerprint(root, relative) {
  const p = fileAt(root, relative)
  const st = await realFile(p)
  const hash = createHash('sha256')
  for await (const buf of fs.createReadStream(p)) hash.update(buf)
  return { path: relative, bytes: st.size, sha256: hash.digest('hex') }
}
function inventory(db) {
  return [
    dbName,
    ...db
      .prepare('SELECT file,thumb FROM media ORDER BY id')
      .all()
      .flatMap((m) => [m.file, m.thumb].filter(Boolean)),
  ]
}
function checkCatalog(root, files) {
  const db = new DatabaseSync(fileAt(root, dbName), { readOnly: true })
  try {
    check(db.prepare('PRAGMA user_version').get().user_version === 1, '备份数据库版本不兼容')
    check(db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok', '备份数据库损坏')
    check(!db.prepare('PRAGMA foreign_key_check').get(), '备份资料存在缺失的关联')
    const paths = new Set(files.map((f) => f.path))
    const list = inventory(db)
    check(
      list.length === paths.size && list.length === files.length && list.every((f) => paths.has(f)),
      '备份文件清单与数据库不一致'
    )
  } finally {
    db.close()
  }
}
async function verify(root, progress) {
  await realFile(root, true)
  for (const sub of ['originals', 'thumbs']) await realFile(path.join(root, sub), true)
  const manifest = path.join(root, 'manifest.json')
  await realFile(manifest)
  const data = JSON.parse(await readFile(manifest, 'utf8'))
  check(data.format === 1 && Array.isArray(data.files) && data.files[0]?.path === dbName, '不是本程序的备份')
  for (const [i, f] of data.files.entries()) {
    progress(i, data.files.length)
    const actual = await fingerprint(root, f.path)
    check(
      actual.bytes === f.bytes && actual.sha256 === f.sha256,
      '校验失败，文件与备份时不一致：' + f.path,
      422
    )
  }
  checkCatalog(root, data.files)
  return data
}
async function prepareFolder(base, id) {
  const out = path.join(base, id)
  await mkdir(out)
  for (const dir of ['originals', 'thumbs']) await mkdir(path.join(out, dir))
  return out
}
export class Storage {
  constructor(directory) {
    this.home = path.resolve(directory)
    this.libRoot = path.join(this.home, 'libraries')
    this.backupRoot = path.join(this.home, 'backups')
    this.pointer = path.join(this.home, 'active.json')
    this.job = null
    this.uploads = 0
    for (const p of [this.libRoot, this.backupRoot]) fs.mkdirSync(p, { recursive: true })
    const exists = fs.existsSync(this.pointer)
    const { id } = exists ? JSON.parse(fs.readFileSync(this.pointer, 'utf8')) : { id: 'main' }
    if (id !== 'main') checkId(id)
    if (exists)
      check(
        fs.existsSync(path.join(this.libRoot, id, dbName)),
        '找不到当前图鉴的数据库，请检查数据目录，未创建替代空库'
      )
    this.catalog = new Catalog(path.join(this.libRoot, id))
    if (!exists) fs.writeFileSync(this.pointer, JSON.stringify({ id }), { flag: 'wx' })
  }
  async list() {
    const all = []
    for (const e of await readdir(this.backupRoot, { withFileTypes: true })) {
      if (!e.isDirectory() || !/^[a-f0-9-]{36}$/.test(e.name)) continue
      try {
        const { created, bytes, count } = JSON.parse(
          await readFile(path.join(this.backupRoot, e.name, 'manifest.json'), 'utf8')
        )
        all.push({ id: e.name, created, bytes, count })
      } catch {
        all.push({ id: e.name, created: 0, broken: true })
      }
    }
    return {
      backups: all.sort((a, b) => b.created - a.created),
      backupRoot: this.backupRoot,
      active: this.catalog.dir,
      job: this.job,
    }
  }
  async task(type, id) {
    check(!this.job && !this.uploads, '有文件正在上传或备份任务正在执行，请稍后再试', 409)
    this.job = { type, stage: '正在准备', done: 0, total: 0 }
    const progress = (n, t) => {
      this.job.done = n
      this.job.total = t
    }
    try {
      if (type === 'create') {
        const key = uid()
        const out = await prepareFolder(this.backupRoot, '.writing-' + key)
        const catalog = this.catalog
        this.job.stage = '正在备份'
        await backup(catalog.db, fileAt(out, dbName))
        const files = []
        let bytes = 0
        const paths = inventory(catalog.db)
        for (const [i, f] of paths.entries()) {
          progress(i, paths.length)
          if (f !== dbName) await copyFile(fileAt(catalog.dir, f), fileAt(out, f), fs.constants.COPYFILE_EXCL)
          const meta = await fingerprint(out, f)
          files.push(meta)
          bytes += meta.bytes
        }
        checkCatalog(out, files)
        const data = { format: 1, created: Date.now(), count: files.length, bytes }
        await writeFile(path.join(out, 'manifest.json'), JSON.stringify({ ...data, files }, null, 2))
        await rename(out, path.join(this.backupRoot, key))
        return { id: key, ...data }
      }
      check(['verify', 'restore'].includes(type), '无效操作')
      const source = path.join(this.backupRoot, checkId(id))
      this.job.stage = '正在校验备份'
      const data = await verify(source, progress)
      if (type === 'restore') {
        const next = uid()
        const out = await prepareFolder(this.libRoot, next)
        this.job.stage = '正在恢复副本'
        for (const [i, f] of data.files.entries()) {
          progress(i, data.files.length)
          await copyFile(fileAt(source, f.path), fileAt(out, f.path), fs.constants.COPYFILE_EXCL)
          const actual = await fingerprint(out, f.path)
          check(f.sha256 === actual.sha256, '恢复后的文件校验失败，原库仍在使用')
        }
        checkCatalog(out, data.files)
        const replacement = new Catalog(out)
        try {
          const tmp = path.join(this.home, 'active-' + next + '.json')
          fs.writeFileSync(tmp, JSON.stringify({ id: next }), { flag: 'wx' })
          fs.renameSync(tmp, this.pointer)
        } catch (e) {
          replacement.close()
          throw e
        }
        const previous = this.catalog
        this.catalog = replacement
        previous.close()
        return { previous: previous.dir, active: out }
      }
      return { count: data.files.length, bytes: data.bytes }
    } finally {
      this.job = null
    }
  }
}
