import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { check, clean, day, crop, profile, uid, uniq, checkId, checkRev, fileAt } from './common.mjs'

const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
const tables = ['people', 'events', 'shots', 'media', 'drafts']
const jsonFields = new Set(['aliases', 'socials', 'crop', 'fields'])
function decode(row) {
  if (row) for (const k of jsonFields) if (k in row) row[k] = JSON.parse(row[k])
  return row
}
const encode = ([k, v]) => (jsonFields.has(k) ? JSON.stringify(v) : v)

export class Catalog {
  constructor(dir) {
    this.dir = dir
    for (const sub of ['originals', 'thumbs', 'incoming'])
      fs.mkdirSync(path.join(dir, sub), { recursive: true })
    this.db = new DatabaseSync(path.join(dir, 'catalog.sqlite'))
    try {
      const version = this.one('PRAGMA user_version').user_version
      check(version === 0 || version === 1, '资料库版本不兼容，请使用更新的程序')
      this.db.exec(schema)
      this.version = uid()
    } catch (err) {
      this.db.close()
      throw err
    }
  }
  close() {
    this.db.close()
  }
  one(sql, ...v) {
    return this.db.prepare(sql).get(...v)
  }
  all(sql, ...v) {
    return this.db.prepare(sql).all(...v)
  }
  run(sql, ...v) {
    return this.db.prepare(sql).run(...v)
  }
  tx(action) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = action()
      this.db.exec('COMMIT')
      this.version = uid()
      return value
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  data() {
    const data = { version: this.version, libraryId: path.basename(this.dir) }
    for (const table of tables) {
      data[table] = this.all('SELECT * FROM ' + table + ' ORDER BY created, rowid').map((row) => {
        if (table === 'media') {
          delete row.file
          row.thumb = !!row.thumb
          row.video = !!row.video
        }
        return decode(row)
      })
    }
    return data
  }
  get(table, id, withTrash = false) {
    check(tables.includes(table), '未知对象')
    const row = decode(this.one('SELECT * FROM ' + table + ' WHERE id=?', checkId(id)))
    check(row && (withTrash || !row.removed), '找不到这条资料，可能已经移入回收站', 404)
    return row
  }
  // This method receives only column maps constructed here, never arbitrary request keys.
  save(table, id, data) {
    const values = Object.entries(data)
    if (id) {
      this.run(
        'UPDATE ' + table + ' SET ' + values.map(([k]) => k + '=?').join(',') + ', rev=rev+1 WHERE id=?',
        ...values.map(encode),
        id
      )
    } else {
      id = uid()
      this.run(
        'INSERT INTO ' +
          table +
          ' (id, created, ' +
          Object.keys(data).join(',') +
          ') VALUES (?, ?,' +
          values.map(() => '?').join(',') +
          ')',
        id,
        Date.now(),
        ...values.map(encode)
      )
    }
    return this.get(table, id, true)
  }
  nextNum() {
    return this.one("UPDATE counter SET n=n+1 WHERE key='person' RETURNING n").n
  }
  person(body) {
    const old = body.id ? this.get('people', body.id) : null
    if (old) checkRev(old, body)
    const info = profile(body, old)
    const num = old?.num ?? (info.cn ? this.nextNum() : null)
    return this.save('people', old?.id, { num, ...info })
  }
  event(body) {
    if (body.id) checkRev(this.get('events', body.id), body)
    const name = clean(body.name, 120),
      date = day(body.day),
      place = clean(body.place, 180)
    check(name && date, '请输入场次名称和日期')
    const row = this.save('events', body.id, { name, day: date, place })
    // Keep a copy for the timeline when a session is later removed.
    if (body.id) this.run('UPDATE shots SET day=?,place=?,rev=rev+1 WHERE eventId=?', date, place, row.id)
    return row
  }
  draft(body) {
    const fields = body.fields
    check(
      fields &&
        typeof fields === 'object' &&
        !Array.isArray(fields) &&
        JSON.stringify(fields).length < 200000,
      '草稿内容无效或过长'
    )
    for (const k of [
      'mode',
      'personId',
      'cn',
      'label',
      'shotId',
      'eventId',
      'day',
      'place',
      'role',
      'work',
      'note',
      'kind',
    ]) {
      if (fields[k] != null) check(typeof fields[k] === 'string', '草稿内容无效')
    }
    if (fields.expected != null)
      check(
        Array.isArray(fields.expected) &&
          fields.expected.every(
            (f) =>
              typeof f?.name === 'string' &&
              f.name.length <= 500 &&
              Number.isSafeInteger(f.size) &&
              f.size >= 0
          ),
        '上传清单格式错误'
      )
    if (body.id) checkRev(this.get('drafts', body.id), body)
    return this.save('drafts', body.id, { fields })
  }
  receive(id, asset) {
    this.get('drafts', id)
    const row = this.save('media', null, { ...asset, draftId: id })
    delete row.file
    return { ...row, video: !!row.video, thumb: !!row.thumb }
  }
  attach(draftId, shotId) {
    // If a staged image was removed, keep it associated with its shot in the bin.
    this.run('UPDATE media SET shotId=?,draftId=NULL WHERE draftId=?', shotId, draftId)
    this.run('DELETE FROM drafts WHERE id=?', draftId)
  }
  shot(body) {
    const old = body.id ? this.get('shots', body.id) : null
    if (old) checkRev(old, body)
    const draft = body.draftId ? this.get('drafts', body.draftId) : null
    if (draft && body.draftRev) checkRev(draft, { rev: body.draftRev })
    if (draft) check(draft.fields.kind !== 'cover', '请从封面设置保存这份草稿')
    const uploaded =
      draft && this.one('SELECT count(*) n FROM media WHERE draftId=? AND removed IS NULL', draft.id).n
    check(
      uploaded || (old && this.one('SELECT 1 FROM media WHERE shotId=? AND removed IS NULL', old.id)),
      '每条记录至少需要一个已上传的文件'
    )
    let person
    if (old) person = this.get('people', old.personId)
    else if (body.personId) person = this.get('people', body.personId)
    else {
      check(body.person && !body.person.id, '请选择人物或新建档案')
      person = this.person(body.person)
    }
    const event = body.eventId ? this.get('events', body.eventId) : null
    const shot = this.save('shots', old?.id, {
      personId: person.id,
      eventId: event?.id ?? null,
      day: event?.day || day(body.day),
      place: event?.place ?? clean(body.place, 180),
      work: clean(body.work),
      role: clean(body.role),
      note: clean(body.note, 12000),
    })
    if (draft) this.attach(draft.id, shot.id)
    return shot
  }
  cover(body) {
    const p = this.get('people', body.personId)
    checkRev(p, body)
    const m = body.mediaId ? this.get('media', body.mediaId) : null
    if (m?.draftId) {
      const draft = this.get('drafts', m.draftId)
      check(draft.fields.kind === 'cover' && draft.fields.personId === p.id && !m.video, '请上传一张封面图')
      this.run('UPDATE media SET draftId=NULL, owner=? WHERE id=?', p.id, m.id)
      if (!this.one('SELECT 1 FROM media WHERE draftId=?', draft.id))
        this.run('DELETE FROM drafts WHERE id=?', draft.id)
    } else if (m?.shotId) {
      check(this.get('shots', m.shotId).personId === p.id, '只能用当前人物的照片作封面')
    } else if (m) check(m.owner === p.id, '封面不属于当前人物')
    return this.save('people', p.id, { coverId: m?.id ?? null, crop: crop(body.crop) })
  }
  merge(body) {
    const to = this.get('people', body.to),
      from = this.get('people', body.from)
    check(to.id !== from.id && !!to.num, '请选择不同的正式目标档案')
    checkRev(to, { rev: body.toRev })
    checkRev(from, { rev: body.fromRev })
    const socials = [...new Map([...to.socials, ...from.socials].map((s) => [JSON.stringify(s), s])).values()]
    const aliases = uniq([...to.aliases, ...from.aliases, from.cn]).filter((a) => a !== to.cn)
    const note = uniq([to.note, from.note]).join('\n\n')
    const result = this.save('people', to.id, {
      aliases,
      socials,
      note,
      coverId: to.coverId || from.coverId,
      crop: to.coverId ? to.crop : from.crop,
    })
    this.run('UPDATE shots SET personId=?,rev=rev+1 WHERE personId=?', to.id, from.id)
    this.run('UPDATE media SET owner=? WHERE owner=?', to.id, from.id)
    for (const draft of this.all('SELECT id,fields FROM drafts').map(decode)) {
      if (draft.fields.personId === from.id)
        this.save('drafts', draft.id, { fields: { ...draft.fields, personId: to.id } })
    }
    this.run('DELETE FROM people WHERE id=?', from.id)
    return result
  }
  remove({ table, id, confirmLast, rev }) {
    const row = this.get(table, id)
    checkRev(row, { rev })
    if (table === 'media' && row.shotId) {
      const shot = this.get('shots', row.shotId)
      const n = this.one('SELECT count(*) n FROM media WHERE shotId=? AND removed IS NULL', row.shotId).n
      if (n <= 1) {
        check(confirmLast === true, '这是最后一份文件，需要连同拍摄记录一起移入回收站', 409)
        return this.save('shots', shot.id, { removed: Date.now() })
      }
      this.run('UPDATE shots SET rev=rev+1 WHERE id=?', shot.id)
    }
    return this.save(table, id, { removed: Date.now() })
  }
  restore({ table, id }) {
    const row = this.get(table, id, true)
    check(row.removed, '这条资料已经还原')
    if (table === 'shots') this.get('people', row.personId)
    if (table === 'media') {
      if (row.shotId) this.get('people', this.get('shots', row.shotId).personId)
      if (row.owner) this.get('people', row.owner)
      if (row.draftId) this.get('drafts', row.draftId)
    }
    return this.save(table, id, { removed: null })
  }
  emptyBin() {
    const before = this.all('SELECT id,file,thumb FROM media')
    this.tx(() => {
      this.run(
        'UPDATE people SET coverId=NULL WHERE coverId IN (SELECT id FROM media WHERE removed IS NOT NULL OR shotId IN (SELECT id FROM shots WHERE removed IS NOT NULL))'
      )
      for (const t of ['media', 'shots', 'drafts', 'people', 'events'])
        this.run('DELETE FROM ' + t + ' WHERE removed IS NOT NULL')
    })
    const kept = new Set(this.all('SELECT id FROM media').map((m) => m.id))
    let failed = 0
    for (const m of before) {
      if (kept.has(m.id)) continue
      for (const p of [m.file, m.thumb].filter(Boolean)) {
        try {
          fs.rmSync(fileAt(this.dir, p), { force: true })
        } catch {
          failed++
        }
      }
    }
    return { failed }
  }
}
