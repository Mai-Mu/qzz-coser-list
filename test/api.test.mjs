import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fixture } from './helpers.mjs'
import { makeDng, makeHeic } from './fixtures.mjs'
import { addresses } from '../server/app.mjs'
import { Storage } from '../server/storage.mjs'
import sharp from 'sharp'

async function setup(t, lan = false) {
  const f = await fixture(lan)
  t.after(() => f.close())
  return f
}
test('登记、临时人物、同名、转正与稳定编号', async (t) => {
  const { request: r } = await setup(t)
  await r('person', { cn: '' }, null, undefined, 400)
  const a = await r('person', {
    cn: '晓',
    aliases: ['小晓', '小晓'],
    socials: [{ platform: '微博', account: 'abcd' }],
  })
  const b = await r('person', { temporary: true, label: 'D2 门口' })
  const c = await r('person', { cn: '晓' })
  assert.deepEqual([a.num, b.num, c.num], [1, null, 2])
  assert.deepEqual(a.aliases, ['小晓'])
  const d = await r('person', { ...b, cn: '一月' })
  assert.equal(d.num, 3)
  await r('person', { ...b, cn: '过期编辑' }, null, undefined, 409)
  await r(
    'person',
    { cn: 'X', socials: [{ platform: 'xx', link: 'javascript:alert(1)' }] },
    null,
    undefined,
    400
  )
  await r('person', { cn: 'X', socials: [{ platform: '空账号' }] }, null, undefined, 400)
  await r('remove', { table: 'people', id: d.id })
  await r('empty-bin', { confirm: true })
  assert.equal((await r('person', { cn: '新' })).num, 4)
})
test('草稿、上传和场次、同日多条、媒体原件、删除与回收', async (t) => {
  const { request: r, take, upload, url, jpeg } = await setup(t)
  const event = await r('event', { name: '展会 D1', day: '2026-09-01', place: '上海' })
  await r('event', { name: '错', day: '2026-02-30' }, null, undefined, 400)
  const draft = await r('draft', { fields: { cn: '秋', eventId: event.id } })
  const first = await upload(draft)
  const second = await upload(draft)
  const data = await r('library')
  assert.equal(data.people.length, 0)
  assert.equal(data.drafts.length, 1)
  assert.equal(data.media.filter((m) => m.draftId === draft.id).length, 2)
  assert.deepEqual(Buffer.from(await (await fetch(url + '/api/file/' + first.id)).arrayBuffer()), jpeg)
  assert.equal((await fetch(url + '/api/file/' + first.id + '?thumb=1')).status, 200)
  const one = await r('shot', { person: { cn: '秋' }, draftId: draft.id, eventId: event.id, role: 'A' })
  assert.equal(one.place, '上海')
  const two = await take(one.personId, { eventId: event.id, role: 'B' })
  assert.equal((await r('library')).people.length, 1)
  assert.equal((await r('library')).drafts.length, 0)
  await r('event', { ...event, name: '展会 D1 改名', place: '杭州' })
  assert.equal((await r('library')).shots[0].place, '杭州')
  await r('remove', { table: 'media', id: first.id })
  await r('remove', { table: 'media', id: second.id }, null, undefined, 409)
  await r('remove', { table: 'media', id: second.id, confirmLast: true })
  assert.ok((await r('library')).shots.find((s) => s.id === one.id).removed)
  await r('restore', { table: 'shots', id: one.id })
  await r('restore', { table: 'media', id: first.id })
  await r('remove', { table: 'shots', id: two.shot.id })
  await r('empty-bin', { confirm: true })
  assert.equal((await r('library')).media.length, 2)
  assert.equal((await fetch(url + '/api/file/' + two.media.id)).status, 404)
})
test('记录仅有视频也能保存，浏览器范围读取与缩略图', async (t) => {
  const { request: r, upload, url, root } = await setup(t)
  const name = path.join(root, 'clip.mp4')
  execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=96x64:r=5',
      '-t',
      '0.6',
      '-an',
      '-pix_fmt',
      'yuv420p',
      name,
    ],
    { windowsHide: true }
  )
  const d = await r('draft', { fields: {} })
  const file = await upload(d, '短片.mp4', fs.readFileSync(name))
  assert.equal(file.video, true)
  assert.equal(file.thumb, true)
  const s = await r('shot', { draftId: d.id, person: { cn: '视频' } })
  assert.ok(s.personId)
  const res = await fetch(url + '/api/file/' + file.id, { headers: { Range: 'bytes=0-29' } })
  assert.equal(res.status, 206)
  assert.equal((await res.arrayBuffer()).byteLength, 30)
})
test('HEVC 编码的 HEIC、16 位 CFA DNG 和常见成片缩略与原件一致性', async (t) => {
  const { request: r, upload, jpeg, url, root } = await setup(t)
  const d = await r('draft', { fields: {} })
  const dng = makeDng(),
    heic = makeHeic(root)
  for (const [name, buffer] of [
    ['原片.DNG', dng],
    ['容器.heic', heic],
    ['照片.heif', heic],
    ['照片.webp', await sharp(jpeg).webp().toBuffer()],
    ['照片.png', await sharp(jpeg).png().toBuffer()],
  ]) {
    const media = await upload(d, name, buffer)
    assert.equal(media.thumb, true)
    assert.deepEqual(
      Buffer.from(await (await fetch(url + '/api/file/' + media.id + '?download=1')).arrayBuffer()),
      buffer
    )
  }
  for (const name of ['my.exe', 'bad.jpg', 'test.mov'])
    await r('upload/' + d.id + '?name=' + name, {}, Buffer.from('not a picture'), undefined, 400)
  await r('shot', { person: { cn: '无文件' } }, null, undefined, 400)
  assert.equal((await r('library')).people.length, 0)
})
test('独立封面、跨人物约束、合并资料及删除后编号', async (t) => {
  const { request: r, upload, take } = await setup(t)
  const a = await r('person', { cn: '阿晴', socials: [{ platform: '微博', account: 'a' }], note: '备注 A' })
  const b = await r('person', { cn: '大晴', socials: [{ platform: '小红书', account: 'b' }], note: '备注 B' })
  const d = await r('draft', { fields: { kind: 'cover', personId: a.id } })
  const pic = await upload(d)
  await r('cover', { personId: a.id, mediaId: pic.id, crop: { x: 30, y: 20, zoom: 1.4 } })
  assert.equal((await r('library')).shots.length, 0)
  await r('cover', { personId: b.id, mediaId: pic.id }, null, undefined, 400)
  const t1 = await take(a.id, { day: '2025-01-01' })
  await take(b.id, { day: '2025-01-01' })
  await r('cover', { personId: b.id, mediaId: t1.media.id }, null, undefined, 400)
  const merged = await r('merge', { to: b.id, from: a.id })
  assert.deepEqual(merged.aliases, ['阿晴'])
  assert.equal(merged.num, 2)
  assert.equal(merged.socials.length, 2)
  assert.match(merged.note, /备注 A/)
  assert.equal(merged.coverId, pic.id)
  const lib = await r('library')
  assert.equal(lib.shots.length, 2)
  assert.ok(lib.shots.every((s) => s.personId === b.id))
  assert.equal(lib.people.length, 1)
  assert.equal((await r('person', { cn: '新角色' })).num, 3)
})
test('备份、校验、恢复、复开、损坏阻断，原库不覆盖', async (t) => {
  const { request: r, take, root, storage } = await setup(t)
  const a = await r('person', { cn: '青' })
  const { media } = await take(a.id)
  const before = storage.catalog.dir
  const backup = await r('local/backup', { type: 'create' })
  assert.equal(backup.count, 3)
  await r('local/backup', { type: 'verify', id: backup.id })
  await r('remove', { table: 'people', id: a.id })
  await r('empty-bin', { confirm: true })
  assert.equal((await r('library')).people.length, 0)
  const result = await r('local/backup', { type: 'restore', id: backup.id })
  assert.equal(result.previous, before)
  assert.ok(fs.existsSync(path.join(before, 'catalog.sqlite')))
  assert.equal((await r('library')).media[0].id, media.id)
  const reopened = new Storage(root)
  assert.equal(reopened.catalog.dir, result.active)
  reopened.catalog.close()
  const dir = path.join(root, 'backups', backup.id, 'originals')
  fs.writeFileSync(path.join(dir, fs.readdirSync(dir)[0]), 'bad')
  await r('local/backup', { type: 'restore', id: backup.id }, null, undefined, 422)
  assert.equal(storage.catalog.dir, result.active)
})
test('局域网可写但不能执行本机操作，拒绝跨站请求', async (t) => {
  const { request: r, url, server } = await setup(t, true)
  const base = addresses(server.address().port)[0]?.url
  if (base) {
    assert.equal((await r('info', undefined, null, base)).local, false)
    await r('person', { cn: '手机录入' }, null, base)
    assert.equal((await r('library')).people[0].cn, '手机录入')
    await r('local/backups', undefined, null, base, 403)
    await r('local/open', {}, null, base, 403)
    await r('local/backup', { type: 'create' }, null, base, 403)
  }
  assert.equal(
    (
      await fetch(url + '/api/person', {
        method: 'POST',
        headers: { Origin: 'http://example.invalid', 'x-coser': '1' },
      })
    ).status,
    403
  )
  assert.equal((await fetch(url + '/api/person', { method: 'POST' })).status, 403)
})
