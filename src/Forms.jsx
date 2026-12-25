import { useState, useRef } from 'react'
import {
  AlertCircle,
  Check,
  ChevronRight,
  ImagePlus,
  Merge as MergeIcon,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { api, fileUrl, num, similar, searchPeople, titleOf, today, upload, noCrop } from './lib'
import {
  Blank,
  Button,
  DialogFrame,
  Field,
  IconButton,
  Info,
  MediaImage,
  PersonRow,
  useAction,
  useApp,
} from './ui'

const splitAliases = (s) =>
  s
    .split(/[,，、\n]/)
    .map((a) => a.trim())
    .filter(Boolean)
export function Matches({ list, onUse }) {
  if (!list.length) return null
  return (
    <div className="matches stack compact">
      <div className="flex">
        <AlertCircle size={16} />
        <strong>可能是已有档案</strong>
      </div>
      <p>核对头像与账号。同名的不同人可以分别登记。</p>
      {list.map((p) => (
        <PersonRow
          key={p.id}
          p={p}
          detail={p.socials.map((s) => s.account || s.platform).join(' · ') || p.count + ' 次集邮'}
          onClick={() => onUse(p)}
        >
          <span className="text-action">
            {p.num ? '选用' : '待整理'} <ChevronRight size={16} />
          </span>
        </PersonRow>
      ))}
    </div>
  )
}
export function PersonForm({ id, temporary = false, onSaved }) {
  const { lib, pop, push, replace, selectPerson, mutate, remove, ask } = useApp()
  const [initial] = useState(() => lib.persons.get(id))
  const [form, setForm] = useState(() => ({
    cn: initial?.cn || '',
    label: initial?.label || '',
    aliases: initial?.aliases.join('、') || '',
    note: initial?.note || '',
    socials: initial?.socials || [],
    temporary: initial ? !initial.num : temporary,
  }))
  const [busy, act] = useAction()
  const update = (v) => setForm((x) => ({ ...x, ...v }))
  const data = {
    ...form,
    id,
    rev: initial?.rev,
    cn: form.temporary ? '' : form.cn.trim(),
    aliases: splitAliases(form.aliases),
  }
  const matches = similar(lib, data)
  const promotion = !!initial && !initial.num && !form.temporary
  const save = () =>
    act(async () => {
      if (
        matches.length &&
        !(await ask({
          title: '确认是不同人物？',
          text: '有相同的名字或社交资料。继续保存会保留各自独立的档案。',
          action: '分别保留',
        }))
      )
        return
      const p = await mutate(
        'person',
        data,
        form.temporary
          ? '已放入待整理'
          : promotion
            ? '已转为正式档案'
            : id
              ? '人物资料已更新'
              : '人物登记成功'
      )
      if (onSaved) onSaved(p)
      else if (p.num) selectPerson(p.id)
      pop()
      if (!id && !onSaved && form.temporary) push('detail', { id: p.id })
    })
  const setSocial = (idx, field, value) =>
    update({ socials: form.socials.map((s, i) => (i === idx ? { ...s, [field]: value } : s)) })
  const useOld = (p) => {
    if (id) {
      if (p.num) push('merge', { id, targetId: p.id })
      else if (initial.num) push('merge', { id: p.id, targetId: id })
      else push('detail', { id: p.id })
    } else if (onSaved) {
      onSaved(p)
      pop()
    } else replace('detail', { id: p.id })
  }
  const canChoose = !initial?.num
  return (
    <DialogFrame
      title={promotion ? '转为正式档案' : id ? '编辑人物' : form.temporary ? '新建临时档案' : '登记人物'}
      eyebrow={initial?.num ? num(initial.num) : 'PROFILE'}
      footer={
        <>
          {initial && (
            <IconButton
              label="删除人物"
              icon={Trash2}
              className="destructive"
              onClick={() =>
                act(async () => {
                  if (await remove('people', initial, titleOf(initial))) pop()
                })
              }
            />
          )}
          <div className="grow" />
          <Button onClick={pop}>取消</Button>
          <Button variant="primary" busy={busy} icon={Check} type="submit" form="person-form">
            {promotion ? '确认转正' : form.temporary ? '保存到待整理' : id ? '保存修改' : '确认登记'}
          </Button>
        </>
      }
    >
      <form
        className="stack"
        id="person-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {canChoose && (
          <div className="segments equal">
            <button
              type="button"
              className={!form.temporary ? 'active' : ''}
              onClick={() => update({ temporary: false })}
            >
              {initial ? '转为正式档案' : '已知 CN'}
            </button>
            <button
              type="button"
              className={form.temporary ? 'active' : ''}
              onClick={() => update({ temporary: true })}
            >
              暂不知道 CN
            </button>
          </div>
        )}
        {form.temporary ? (
          <>
            <Field label="临时名称" hint="选填">
              <input
                value={form.label}
                maxLength={80}
                placeholder="例如 D1 门口的蓝发剑士"
                onChange={(e) => update({ label: e.target.value })}
              />
            </Field>
            <Info>暂时不发放编号。可以在待整理中继续追加拍摄，知道 CN 后再转正或合并。</Info>
          </>
        ) : (
          <Field label="CN（圈名）" required hint={initial?.num ? '编号保持不变' : '保存时自动编号'}>
            <input
              name="cn"
              required
              maxLength={80}
              value={form.cn}
              placeholder="输入 Coser 的名字"
              onChange={(e) => update({ cn: e.target.value })}
            />
          </Field>
        )}
        <Matches list={matches} onUse={useOld} />
        <Field label="别名 / 曾用名" hint="用顿号或逗号分隔">
          <input
            value={form.aliases}
            placeholder="以后可以用别名搜索"
            onChange={(e) => update({ aliases: e.target.value })}
          />
        </Field>
        <div className="stack compact">
          <div className="row">
            <h3>社交主页</h3>
            <button
              type="button"
              className="text-action"
              onClick={() => update({ socials: [...form.socials, { platform: '', account: '', link: '' }] })}
            >
              <Plus size={16} />
              添加平台
            </button>
          </div>
          {form.socials.map((s, i) => (
            <div key={i} className="social-entry">
              <input
                list="platforms"
                placeholder="平台"
                aria-label="平台"
                maxLength={50}
                value={s.platform}
                onChange={(e) => setSocial(i, 'platform', e.target.value)}
              />
              <input
                placeholder="账号"
                aria-label="账号"
                maxLength={180}
                value={s.account}
                onChange={(e) => setSocial(i, 'account', e.target.value)}
              />
              <input
                placeholder="主页链接"
                aria-label="主页链接"
                maxLength={1800}
                value={s.link}
                onChange={(e) => setSocial(i, 'link', e.target.value)}
              />
              <IconButton
                icon={X}
                label="移除平台"
                onClick={() => update({ socials: form.socials.filter((_, j) => i !== j) })}
              />
            </div>
          ))}
          <datalist id="platforms">
            {['小红书', '微博', 'B 站', '抖音', 'QQ', '微信', 'Instagram', 'X'].map((name) => (
              <option value={name} key={name} />
            ))}
          </datalist>
          <small>每个平台至少填写账号或链接中的一项。</small>
        </div>
        <Field label="人物备注">
          <textarea
            rows={3}
            maxLength={20000}
            value={form.note}
            placeholder="想记住的事情…"
            onChange={(e) => update({ note: e.target.value })}
          />
        </Field>
        {initial && (
          <Button icon={MergeIcon} onClick={() => push('merge', { id })}>
            与其他档案合并
          </Button>
        )}
      </form>
    </DialogFrame>
  )
}

export function EventForm({ id, onSaved }) {
  const { lib, pop, mutate, remove } = useApp()
  const [form, setForm] = useState(() => {
    const e = lib.eventMap.get(id)
    return { id, rev: e?.rev, name: e?.name || '', day: e?.day || today(), place: e?.place || '' }
  })
  const [busy, act] = useAction()
  const save = (e) => {
    e.preventDefault()
    act(async () => {
      const result = await mutate('event', form, id ? '场次已更新' : '场次已建立')
      if (onSaved) onSaved(result)
      pop()
    })
  }
  return (
    <DialogFrame
      title={id ? '编辑场次' : '新建场次'}
      eyebrow="EVENT"
      footer={
        <>
          {id && (
            <IconButton
              icon={Trash2}
              label="删除场次"
              className="destructive"
              onClick={() =>
                act(async () => {
                  if (await remove('events', form, form.name)) pop()
                })
              }
            />
          )}
          <div className="grow" />
          <Button onClick={pop}>取消</Button>
          <Button type="submit" form="event-form" variant="primary" busy={busy} icon={Check}>
            保存场次
          </Button>
        </>
      }
    >
      <form onSubmit={save} id="event-form" className="stack">
        <Info>一天建一个场次。多日漫展可以在名字里标明 D1、D2。</Info>
        <Field label="场次名称" required>
          <input
            required
            maxLength={120}
            placeholder="例如 夏日动漫展 D1"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="日期" required>
          <input
            required
            type="date"
            value={form.day}
            onChange={(e) => setForm({ ...form, day: e.target.value })}
          />
        </Field>
        <Field label="地点">
          <input
            maxLength={180}
            value={form.place}
            placeholder="城市、场馆或外拍地点"
            onChange={(e) => setForm({ ...form, place: e.target.value })}
          />
        </Field>
        {id && <small>场次的名称、日期和地点将同步更新到关联的拍摄记录。</small>}
      </form>
    </DialogFrame>
  )
}
export function Merge({ id, targetId }) {
  const { lib, mutate, pop, push, clear, ask, selectPerson } = useApp()
  const [busy, act] = useAction()
  const [q, setQ] = useState(''),
    [picked, setPicked] = useState(targetId || ''),
    [keep, setKeep] = useState(targetId || '')
  const original = lib.persons.get(id),
    other = lib.persons.get(picked)
  const list = searchPeople(
    lib.formal.filter((p) => p.id !== id),
    { q }
  )
  const to = keep === id ? original : other,
    from = keep === id ? other : original
  const run = () =>
    act(async () => {
      if (
        !(await ask({
          title: '合并后保留 ' + num(to.num) + '？',
          danger: true,
          action: '确认合并',
          text:
            '「' +
            titleOf(from) +
            '」的资料和拍摄记录将并入「' +
            to.cn +
            '」。原独立档案会退出，合并不能通过回收站撤销。',
        }))
      )
        return
      const result = await mutate(
        'merge',
        { to: to.id, from: from.id, toRev: to.rev, fromRev: from.rev },
        '已合并，保留 ' + num(to.num)
      )
      clear()
      selectPerson(result.id)
      push('detail', { id: result.id })
    })
  if (!original)
    return (
      <DialogFrame title="档案已更新">
        <Blank title="这份档案已移除或合并" />
      </DialogFrame>
    )
  return (
    <DialogFrame
      title="合并人物档案"
      eyebrow="MERGE"
      footer={
        <>
          <Button onClick={pop}>取消</Button>
          <Button icon={MergeIcon} busy={busy} variant="primary" disabled={!other || !to?.num} onClick={run}>
            合并档案
          </Button>
        </>
      }
    >
      <div className="stack">
        {!other ? (
          <>
            <PersonRow p={original} />
            <Field label="选择要合并的正式人物">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="按 CN、别名或编号查找"
              />
            </Field>
            <div className="stack compact">
              {list.map((p) => (
                <PersonRow
                  key={p.id}
                  p={p}
                  onClick={() => {
                    setPicked(p.id)
                    setKeep(original.num ? id : p.id)
                  }}
                >
                  <ChevronRight size={18} />
                </PersonRow>
              ))}
              {!list.length && <Blank title="没有其他匹配的正式档案" />}
            </div>
          </>
        ) : (
          <>
            <div className="row">
              <h3>选择保留的档案</h3>
              <button className="text-action" onClick={() => setPicked('')}>
                重选人物
              </button>
            </div>
            {[original, other].map((p) => (
              <div key={p.id} className={'merge-card ' + (keep === p.id ? 'kept' : '')}>
                <PersonRow p={p} selected={keep === p.id} onClick={p.num ? () => setKeep(p.id) : undefined} />
                <p>
                  {[...p.aliases, ...p.socials.map((s) => s.platform + ' ' + (s.account || s.link)), p.note]
                    .filter(Boolean)
                    .join(' · ') || '暂无补充资料'}
                </p>
              </div>
            ))}
            <Info>
              合并为 {num(to.num)} {titleOf(to)}，共 {to.count + from.count} 次记录。
              {from.num ? '原 CN 会转为别名，退出的编号不再发放。' : ''}{' '}
              两边的社交资料、备注和照片都保留，同日记录仍分开。
            </Info>
          </>
        )}
      </div>
    </DialogFrame>
  )
}
export function Cover({ id, draftId }) {
  const { lib, refresh, mutate, pop, notify, remove } = useApp()
  const p = lib.persons.get(id)
  const [busy, act] = useAction()
  const [initial] = useState(() => p?.rev)
  const [draft, setDraft] = useState(draftId || '')
  const [picked, setPicked] = useState(
    () => lib.draftMap.get(draftId)?.files.at(-1)?.id || p?.cover?.id || ''
  )
  const [crop, setCrop] = useState(() => ({ ...noCrop, ...p?.coverCrop }))
  const [progress, setProgress] = useState(null)
  const input = useRef()
  if (!p)
    return (
      <DialogFrame title="封面">
        <Blank title="档案已更新" />
      </DialogFrame>
    )
  const files = [...(lib.draftMap.get(draft)?.files || []), ...p.covers, ...p.files]
  const chosen = files.find((m) => m.id === picked)
  const pick = (m) => {
    setPicked(m.id)
    setCrop({ ...noCrop })
  }
  const add = (file) =>
    act(async () => {
      if (!file) return
      let next = draft
      if (!next) {
        const d = await api('draft', { fields: { kind: 'cover', personId: id } })
        next = d.id
        setDraft(d.id)
      }
      try {
        setProgress(0)
        const fileInfo = await upload(next, file, setProgress)
        await refresh()
        pick(fileInfo)
        if (!fileInfo.thumb) notify('原件已保存，但无法生成缩略图，可另选一张成片', 'error')
      } finally {
        setProgress(null)
      }
    })
  const save = () =>
    act(async () => {
      await mutate('cover', { personId: id, rev: initial, mediaId: chosen?.id || null, crop }, '封面已更新')
      pop()
    })
  return (
    <DialogFrame
      title="设置封面"
      eyebrow={titleOf(p)}
      onClose={busy ? () => {} : pop}
      footer={
        <>
          <Button onClick={() => setCrop(noCrop)} icon={RotateCcw} variant="ghost">
            重置裁切
          </Button>
          <div className="grow" />
          <Button variant="primary" onClick={save} busy={busy} disabled={!chosen?.thumb} icon={Check}>
            保存封面
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="cover-adjust">
          <div className="crop-preview">
            <MediaImage m={chosen} crop={crop} showPlay={false} />
          </div>
          <div className="stack">
            {[
              ['zoom', '缩放', 1, 3, 0.05],
              ['x', '水平', 0, 100, 1],
              ['y', '垂直', 0, 100, 1],
            ].map(([key, label, min, max, step]) => (
              <Field label={label} key={key}>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={crop[key]}
                  onChange={(e) => setCrop({ ...crop, [key]: +e.target.value })}
                />
              </Field>
            ))}
          </div>
        </div>
        <div className="row wrap">
          <Button icon={ImagePlus} busy={busy} onClick={() => input.current.click()}>
            {progress == null ? '单独上传封面' : progress + '%'}
          </Button>
          <small>不计入集邮次数，保留原件</small>
        </div>
        <input
          type="file"
          hidden
          ref={input}
          aria-label="上传封面图片"
          accept="image/*,.heic,.heif,.dng"
          onChange={(e) => {
            add(e.target.files[0])
            e.target.value = ''
          }}
        />
        <div className="media-grid">
          {files.map((m) => (
            <button
              key={m.id}
              className={'tile ' + (chosen?.id === m.id ? 'picked' : '')}
              onClick={() => pick(m)}
              title={m.name}
            >
              <MediaImage m={m} />
              {chosen?.id === m.id && (
                <span className="tile-check">
                  <Check size={15} />
                </span>
              )}
            </button>
          ))}
        </div>
        {chosen && (
          <div className="row wrap">
            <a href={fileUrl(chosen, 'download')} download={chosen.name} className="truncate">
              下载原件 · {chosen.name}
            </a>
            {chosen.owner && (
              <Button
                icon={Trash2}
                variant="sm"
                className="destructive"
                disabled={busy}
                onClick={() =>
                  act(async () => {
                    if (await remove('media', chosen, chosen.name)) {
                      const next = files.find((m) => m.id !== chosen.id)
                      setPicked(next?.id || '')
                      setCrop(noCrop)
                    }
                  })
                }
              >
                移除独立封面
              </Button>
            )}
          </div>
        )}
        {chosen && !chosen.thumb && <Info>该格式无法在图鉴内显示，请选择有缩略图的文件。</Info>}
      </div>
    </DialogFrame>
  )
}
