import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, CloudUpload, FileClock, LoaderCircle, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { api, bytes, searchPeople, similar, upload, unreceived } from './lib'
import {
  Blank,
  Button,
  DialogFrame,
  Field,
  IconButton,
  MediaImage,
  PersonRow,
  Info,
  useApp,
  useAction,
} from './ui'
import { Matches } from './Forms'

function initialState(lib, { personId, eventId, shot, draft }) {
  if (draft) return draft.fields
  const person = lib.persons.get(shot?.personId || personId)
  return {
    mode: person || lib.people.length ? 'pick' : 'new',
    personId: person?.id || '',
    cn: '',
    label: '',
    shotId: shot?.id || '',
    shotRev: shot?.rev || null,
    eventId: lib.eventMap.has(shot?.eventId)
      ? shot.eventId
      : !shot && lib.eventMap.has(eventId)
        ? eventId
        : '',
    day: shot?.day || '',
    place: shot?.place || '',
    role: shot?.role || '',
    work: shot?.work || '',
    note: shot?.note || '',
  }
}
export function RecordForm({ personId, eventId, shotId, draftId }) {
  const {
    lib,
    info,
    push,
    pop,
    mutate,
    refresh,
    notify,
    ask,
    remove,
    eventChoice,
    setEventChoice,
    selectPerson,
  } = useApp()
  const [fields, setFields] = useState(() =>
    initialState(lib, {
      personId,
      eventId: eventId ?? eventChoice,
      shot: lib.shotMap.get(shotId),
      draft: lib.draftMap.get(draftId),
    })
  )
  const [draft, setDraft] = useState(draftId || '')
  const [busy, act] = useAction()
  const [uploading, setUploading] = useState(false)
  const [tasks, setTasks] = useState([])
  const [saved, setSaved] = useState(draftId ? 'saved' : '')
  const [q, setQ] = useState(''),
    [drag, setDrag] = useState(false)
  const input = useRef(),
    picker = useRef(),
    queue = useRef(Promise.resolve())
  const ref = useRef(lib.draftMap.get(draftId) || null)
  const current = useRef(fields)
  const finished = useRef(false)
  const shot = lib.shotMap.get(fields.shotId)
  const e = lib.eventMap.get(fields.eventId)
  const person = lib.persons.get(fields.personId)
  const picked = fields.mode === 'pick' && person
  const candidates = useMemo(() => searchPeople(lib.people, { q }), [lib, q])
  const matches = fields.mode === 'new' ? similar(lib, { cn: fields.cn }) : []
  const files = lib.draftMap.get(draft)?.files || []
  const existing = shot?.files || []
  const missing = unreceived(
    fields.expected,
    lib.raw.media.filter((m) => m.draftId === draft)
  )
  const failed = tasks.filter((t) => t.error)
  const missingHere = unreceived(
    missing,
    failed.map((t) => t.file)
  )
  const canSave = !!(existing.length + files.length) && !uploading && !busy
  const update = (patch) => {
    const v = { ...current.current, ...patch }
    current.current = v
    setFields(v)
  }
  const setPerson = (p) => {
    update({ mode: 'pick', personId: p.id })
    setQ('')
  }
  const sync = () => {
    queue.current = queue.current
      .catch(() => {})
      .then(async () => {
        if (finished.current) return
        const last = ref.current
        if (last && JSON.stringify(last.fields) === JSON.stringify(current.current)) return last
        setSaved('sync')
        try {
          const row = await api('draft', { id: last?.id, rev: last?.rev, fields: current.current })
          ref.current = row
          setDraft(row.id)
          setSaved('saved')
          return row
        } catch (err) {
          setSaved('error')
          throw err
        }
      })
    return queue.current
  }
  useEffect(() => {
    if (!draft) return
    const timer = setTimeout(() => sync().catch(() => {}), 500)
    return () => clearTimeout(timer)
  }, [draft, fields])
  useEffect(() => {
    if (!uploading) return
    const before = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', before)
    return () => window.removeEventListener('beforeunload', before)
  }, [uploading])
  function taskUpdate(item, value) {
    setTasks((ts) => ts.map((t) => (t.file === item ? { ...t, ...value } : t)))
  }
  const add = async (fileList) => {
    const batch = [...fileList]
    if (!batch.length || busy || uploading) return
    const extra = unreceived(batch, missing)
    update({ expected: [...(fields.expected || []), ...extra.map(({ name, size }) => ({ name, size }))] })
    setUploading(true)
    setTasks((ts) => [
      ...ts.filter((t) => t.error && !batch.some((f) => f.name === t.file.name && f.size === t.file.size)),
      ...batch.map((file) => ({ file, pct: 0 })),
    ])
    try {
      const row = await sync()
      for (const file of batch) {
        try {
          const asset = await upload(row.id, file, (pct) => taskUpdate(file, { pct }))
          taskUpdate(file, { pct: 100, asset })
        } catch (err) {
          taskUpdate(file, { error: err.message })
        }
      }
    } catch (err) {
      notify(err.message, 'error')
      setTasks((ts) => ts.map((t) => ({ ...t, error: t.error || '网络中断，请重新上传' })))
    } finally {
      try {
        const next = await refresh()
        const lost = unreceived(
          current.current.expected,
          next.raw.media.filter((m) => m.draftId === ref.current?.id)
        )
        setTasks((ts) =>
          ts.filter((t) => t.error && lost.some((f) => f.name === t.file.name && f.size === t.file.size))
        )
      } catch {
        notify('电脑暂时离线，已成功的文件保存在草稿里', 'error')
      }
      setUploading(false)
    }
  }
  const close = () =>
    act(async () => {
      if (uploading) {
        notify('正在上传，请等本批文件完成', 'error')
        return
      }
      if (ref.current && !finished.current) {
        try {
          await sync()
          await refresh()
          notify('已保存草稿，可以稍后继续')
        } catch (err) {
          if (
            !(await ask({
              title: '最新修改未保存',
              text: err.message + '。已上传的文件仍在草稿中。',
              action: '退出编辑',
            }))
          )
            return
        }
      }
      pop()
    })
  const save = (keep) =>
    act(async () => {
      if (uploading) return
      if (fields.mode === 'pick' && !person) throw new Error('请选择人物，或先建一个临时档案')
      if (
        matches.length &&
        !(await ask({
          title: '仍然新建同名档案？',
          text: '你也可以返回，在输入框下面选用已有档案。',
          action: '新建同名档案',
        }))
      )
        return
      if (
        missing.length &&
        !(await ask({
          title: '还有 ' + missing.length + ' 个文件没传成功',
          text: '继续保存只会收录已成功的文件，失败的内容需要之后再追加。',
          action: '只保存成功项',
        }))
      )
        return
      const row = ref.current ? await sync() : null
      finished.current = true
      try {
        const result = await mutate('shot', {
          id: fields.shotId || undefined,
          rev: fields.shotRev,
          draftId: row?.id,
          draftRev: row?.rev,
          personId: picked?.id,
          person: picked
            ? undefined
            : {
                cn: fields.mode === 'new' ? fields.cn : '',
                temporary: fields.mode === 'temp',
                label: fields.label,
              },
          eventId: e?.id,
          day: fields.day,
          place: fields.place,
          work: fields.work,
          role: fields.role,
          note: fields.note,
        })
        setEventChoice(e?.id || '')
        if (picked?.num || fields.mode === 'new') selectPerson(result.personId)
        ref.current = null
        if (keep) {
          const next = initialState(lib, { eventId: e?.id })
          next.mode = 'pick'
          current.current = next
          setFields(next)
          setQ('')
          setDraft('')
          setSaved('')
          setTasks([])
          finished.current = false
          picker.current?.closest('.dialog-body')?.scrollTo(0, 0)
          notify('已保存，请选择下一位')
        } else {
          notify(shot ? '拍摄记录已更新' : '拍摄记录已保存')
          pop()
        }
      } catch (err) {
        finished.current = false
        throw err
      }
    })
  const discardMedia = (m) =>
    act(async () => {
      if (!(await remove('media', m, m.name))) return
      if (m.shotId && existing.length === 1) {
        finished.current = true
        pop()
      } else if (m.shotId) update({ shotRev: shot.rev + 1 })
    })
  if (fields.shotId && !shot)
    return (
      <DialogFrame title="编辑拍摄记录">
        <Blank title="原记录已移除" text="请先去回收站恢复记录，或把草稿中的文件另存为新记录。">
          <Button
            onClick={() => update({ shotId: '', shotRev: null, personId: person?.id || '', mode: 'pick' })}
          >
            改为新记录
          </Button>
        </Blank>
      </DialogFrame>
    )
  return (
    <DialogFrame
      title={shot ? '编辑拍摄记录' : draftId ? '继续录入' : '录入集邮'}
      eyebrow={shot ? 'EDIT RECORD' : 'NEW RECORD'}
      wide
      onClose={close}
      className="record-dialog"
      footer={
        <>
          {shot && (
            <IconButton
              label="删除这条记录"
              className="destructive"
              icon={Trash2}
              disabled={busy || uploading}
              onClick={() =>
                act(async () => {
                  if (await remove('shots', shot, '拍摄记录')) {
                    finished.current = true
                    pop()
                  }
                })
              }
            />
          )}
          <button
            type="button"
            disabled={busy || uploading}
            className="draft-button"
            onClick={() =>
              act(async () => {
                await sync()
                await refresh()
                notify('已存入草稿')
                pop()
              })
            }
          >
            <FileClock size={17} />
            {saved === 'error' ? '重存草稿' : saved === 'sync' ? '保存中…' : '存草稿'}
          </button>
          <div className="grow" />
          {!shot && (
            <Button disabled={!canSave} type="submit" form="record-form" value="more" icon={Plus}>
              保存并继续
            </Button>
          )}
          <Button
            disabled={!canSave}
            type="submit"
            form="record-form"
            value="done"
            variant="primary"
            busy={busy}
            icon={Check}
          >
            保存
          </Button>
        </>
      }
    >
      <form
        id="record-form"
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          save(event.nativeEvent.submitter?.value === 'more')
        }}
      >
        {shot && fields.shotRev !== shot.rev && (
          <Info alert>
            原记录有更新。可载入当前资料并保留新上传的文件，避免覆盖其他设备的修改。
            <Button
              variant="sm"
              onClick={() => update({ ...initialState(lib, { shot }), expected: fields.expected })}
            >
              载入更新
            </Button>
          </Info>
        )}
        <div className="stack compact">
          <div className="row">
            <h3>拍摄场次</h3>
            <button
              type="button"
              className="text-action"
              onClick={() => push('event', { onSaved: (row) => update({ eventId: row.id }) })}
            >
              <Plus size={16} />
              新建场次
            </button>
          </div>
          <select
            aria-label="选择场次"
            value={e?.id || ''}
            onChange={(ev) => update({ eventId: ev.target.value })}
          >
            <option value="">不选场次 · 单独填写</option>
            {lib.events.map((ev) => (
              <option value={ev.id} key={ev.id}>
                {ev.day} · {ev.name} {ev.place && ' / ' + ev.place}
              </option>
            ))}
          </select>
          {!e && (
            <div className="form-grid">
              <Field label="日期">
                <input type="date" value={fields.day} onChange={(ev) => update({ day: ev.target.value })} />
              </Field>
              <Field label="地点">
                <input
                  placeholder="选填"
                  value={fields.place}
                  maxLength={180}
                  onChange={(ev) => update({ place: ev.target.value })}
                />
              </Field>
            </div>
          )}
        </div>
        <div className="stack compact" ref={picker}>
          <div className="row">
            <h3>人物</h3>
            {picked && !shot && (
              <button className="text-action" type="button" onClick={() => update({ personId: '' })}>
                换一个人
              </button>
            )}
          </div>
          {picked ? (
            <PersonRow p={person} />
          ) : (
            <>
              <div className="segments equal">
                {[
                  ['pick', '已有档案'],
                  ['new', '新建人物'],
                  ['temp', '先待整理'],
                ].map(([v, l]) => (
                  <button
                    type="button"
                    key={v}
                    className={fields.mode === v ? 'active' : ''}
                    onClick={() => update({ mode: v, personId: '' })}
                  >
                    {l}
                  </button>
                ))}
              </div>
              {fields.mode === 'pick' ? (
                <>
                  <input
                    aria-label="查找已有档案"
                    placeholder="查找 CN、编号、临时名称…"
                    type="search"
                    value={q}
                    onChange={(ev) => setQ(ev.target.value)}
                  />
                  <div className="picker-grid">
                    {candidates.map((p) => (
                      <PersonRow p={p} key={p.id} onClick={() => setPerson(p)} />
                    ))}
                  </div>
                  {!candidates.length && <small>没找到人物，可以切换到「新建人物」或「先待整理」。</small>}
                </>
              ) : fields.mode === 'new' ? (
                <>
                  <input
                    required
                    maxLength={80}
                    aria-label="新人物 CN"
                    placeholder="输入新人物 CN，保存时自动编号"
                    value={fields.cn}
                    onChange={(ev) => update({ cn: ev.target.value })}
                  />
                  <Matches list={matches} onUse={setPerson} />
                </>
              ) : (
                <input
                  aria-label="临时名称"
                  maxLength={80}
                  placeholder="临时名称（选填），先不分配编号"
                  value={fields.label}
                  onChange={(ev) => update({ label: ev.target.value })}
                />
              )}
            </>
          )}
        </div>
        <div className="stack compact">
          <div className="row">
            <h3>
              照片和视频 <em>*</em> <small>{existing.length + files.length} 个文件</small>
            </h3>
            <small>
              {saved === 'saved' ? '草稿已保存在电脑' : saved === 'error' ? '草稿保存失败' : '原件存入电脑'}
            </small>
          </div>
          {existing.length + files.length > 0 && (
            <div className="media-grid">
              {[...existing, ...files].map((m) => (
                <div key={m.id} className="tile" title={m.name}>
                  <MediaImage m={m} />
                  <IconButton
                    icon={X}
                    size={14}
                    label={'移除 ' + m.name}
                    className="tile-remove"
                    disabled={busy || uploading}
                    onClick={() => discardMedia(m)}
                  />
                </div>
              ))}
            </div>
          )}
          <button
            type="button"
            className={'upload-drop ' + (drag ? 'drag' : '')}
            onDragOver={(ev) => {
              ev.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(ev) => {
              ev.preventDefault()
              setDrag(false)
              add(ev.dataTransfer.files)
            }}
            disabled={uploading || busy}
            onClick={() => input.current.click()}
          >
            {uploading ? <LoaderCircle className="spin" /> : <CloudUpload size={25} />}
            <span>{uploading ? '正在上传至电脑…' : '选择文件或拖放至此'}</span>
            <small>支持多选 · 照片、HEIC、RAW、视频</small>
          </button>
          <input
            ref={input}
            hidden
            multiple
            type="file"
            aria-label="添加照片或视频"
            accept={info.extensions + ',image/*,video/*'}
            onChange={(ev) => {
              add(ev.target.files)
              ev.target.value = ''
            }}
          />
          {!uploading && missingHere.length > 0 && (
            <Info alert>
              有 {missingHere.length} 个文件未传完。请重新选择这些原件，已成功的不用重传。
              {missingHere.map((f, i) => (
                <div className="missing-item" key={i}>
                  {f.name} · {bytes(f.size)}
                </div>
              ))}
            </Info>
          )}
          {tasks.map((t, i) => (
            <div className="upload-item" key={i}>
              <div className="row">
                <span className="truncate">{t.file.name}</span>
                <small>{bytes(t.file.size)}</small>
              </div>
              {t.error ? (
                <div className="row">
                  <span className="destructive">{t.error}</span>
                  <Button variant="sm" icon={RefreshCw} disabled={uploading} onClick={() => add([t.file])}>
                    重试
                  </Button>
                </div>
              ) : (
                <progress max={100} value={t.pct} />
              )}
            </div>
          ))}
        </div>
        <div className="form-grid">
          {[
            ['work', '作品名'],
            ['role', '角色名'],
          ].map(([k, label]) => (
            <Field key={k} label={label}>
              <input
                value={fields[k]}
                list={k + '-suggestions'}
                maxLength={160}
                placeholder="选填"
                onChange={(ev) => update({ [k]: ev.target.value })}
              />
              <datalist id={k + '-suggestions'}>
                {[...new Set(lib.shots.map((s) => s[k]).filter(Boolean))].map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </Field>
          ))}
          <Field label="当次备注" wide>
            <textarea
              rows={2}
              placeholder="这次见面的细节…"
              maxLength={12000}
              value={fields.note}
              onChange={(ev) => update({ note: ev.target.value })}
            />
          </Field>
        </div>
      </form>
    </DialogFrame>
  )
}
