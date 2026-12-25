import { useEffect, useState } from 'react'
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronRight,
  Copy,
  Database,
  FileClock,
  HardDrive,
  Inbox,
  LoaderCircle,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wifi,
} from 'lucide-react'
import { api, bytes, copyText, dayText, num, searchPeople, shotName, stamp, titleOf } from './lib'
import { Blank, Button, DialogFrame, IconButton, Info, MediaImage, PersonRow, useAction, useApp } from './ui'

export function Manage() {
  const { lib, push, info } = useApp()
  return (
    <DialogFrame title="管理图鉴" eyebrow="SYSTEM">
      <div className="stack">
        <div className="storage-info">
          <Database size={24} />
          <div className="grow">
            <strong>本地资料库</strong>
            <small>
              {lib.formal.length} 位已登记 · {lib.shots.length} 次记录 ·{' '}
              {bytes(lib.media.reduce((n, m) => n + m.size, 0))} 原件
            </small>
          </div>
        </div>
        <div className="menu-list">
          {[
            [CalendarDays, '漫展场次', 'events', lib.events.length],
            [Inbox, '待整理人物', 'pending', lib.pending.length],
            [FileClock, '上传草稿', 'drafts', lib.drafts.length],
            [Trash2, '回收站', 'bin', lib.trash.length],
            ...(info.local
              ? [
                  [HardDrive, '备份与恢复', 'backup', '仅本机'],
                  [QrCode, '手机访问', 'network', info.lan ? '已开启' : '仅本机'],
                ]
              : []),
          ].map(([Icon, name, key, detail]) => (
            <button key={key} className="menu-row" onClick={() => push(key)}>
              <Icon size={19} />
              <span className="grow">{name}</span>
              <small>{detail}</small>
              <ChevronRight size={17} />
            </button>
          ))}
        </div>
        <Info alert={info.lan}>
          {info.lan
            ? '当前局域网免登录。能访问图鉴的设备均可浏览、上传、编辑、删除与合并资料，请仅在可信网络使用。'
            : '当前仅开放本机访问。'}
        </Info>
        <small>COSER 图鉴 · v1.0 · Node.js + SQLite</small>
      </div>
    </DialogFrame>
  )
}
export function Network() {
  const { info, fetchInfo, notify } = useApp()
  const [ip, setIp] = useState('')
  const [busy, act] = useAction()
  const net = info.net.find((n) => n.ip === ip) || info.net[0]
  useEffect(() => {
    fetchInfo().catch(() => {})
  }, [])
  return (
    <DialogFrame title="手机访问" eyebrow="LOCAL NETWORK">
      {!info.lan || !net ? (
        <Blank
          icon={Wifi}
          title={info.lan ? '未找到可用的局域网地址' : '仅本机访问'}
          text="检查电脑的网络连接后刷新。"
        >
          <Button icon={RefreshCw} onClick={() => act(fetchInfo)}>
            刷新网卡
          </Button>
        </Blank>
      ) : (
        <div className="network stack">
          <img className="qr-large" alt="手机访问二维码" src={'/api/qr?ip=' + net.ip} />
          <strong>手机连接同一 Wi-Fi 后扫码打开</strong>
          <div className="url-copy">
            <code>{net.url}</code>
            <IconButton
              label="复制网址"
              icon={Copy}
              onClick={() =>
                act(async () => {
                  await copyText(net.url)
                  notify('已复制网址')
                })
              }
            />
          </div>
          <div className="flex">
            <select aria-label="选择网卡" value={net.ip} onChange={(e) => setIp(e.target.value)}>
              {info.net.map((n) => (
                <option key={n.ip} value={n.ip}>
                  {n.name} · {n.ip}
                </option>
              ))}
            </select>
            <Button icon={RefreshCw} busy={busy} onClick={() => act(fetchInfo)}>
              刷新
            </Button>
          </div>
          <Info alert>
            请保持电脑端运行。局域网免登录，能访问此地址的设备都可增删改资料。电脑防火墙如需放行，请仅允许可信专用网络。
          </Info>
        </div>
      )}
    </DialogFrame>
  )
}
export function Events() {
  const { lib, push } = useApp()
  const [q, set] = useState('')
  const list = lib.events.filter((e) =>
    [e.day, e.name, e.place].join(' ').toLowerCase().includes(q.trim().toLowerCase())
  )
  return (
    <DialogFrame
      title="漫展场次"
      eyebrow="EVENTS"
      footer={
        <Button variant="primary" icon={Plus} onClick={() => push('event')}>
          新建场次
        </Button>
      }
    >
      <div className="stack">
        {lib.events.length > 0 && (
          <input
            type="search"
            placeholder="搜索场次、日期、地点"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {!list.length ? (
          <Blank
            icon={CalendarDays}
            title={q ? '没有匹配的场次' : '还没有场次'}
            text="为每一天建立一个场次，方便连续录入和回看。"
          />
        ) : (
          list.map((e) => (
            <button key={e.id} className="event-row" onClick={() => push('eventView', { id: e.id })}>
              <span className="date-icon">
                <b>{e.day.slice(-2)}</b>
                {e.day.slice(0, 7)}
              </span>
              <div className="grow">
                <strong>{e.name}</strong>
                <small>
                  {e.place && e.place + ' · '}
                  {new Set(e.shots.map((s) => s.personId)).size} 位人物 · {e.shots.length} 次记录
                </small>
              </div>
              <ChevronRight size={18} />
            </button>
          ))
        )}
      </div>
    </DialogFrame>
  )
}
export function EventView({ id }) {
  const { lib, pop, push } = useApp()
  const event = lib.eventMap.get(id)
  if (!event)
    return (
      <DialogFrame title="场次已移除">
        <Blank title="已保留关联的拍摄记录">
          <Button onClick={pop}>返回</Button>
        </Blank>
      </DialogFrame>
    )
  return (
    <DialogFrame
      title={event.name}
      eyebrow={dayText(event.day)}
      action={<IconButton label="编辑场次" icon={Pencil} onClick={() => push('event', { id })} />}
      footer={
        <Button variant="primary" icon={Plus} onClick={() => push('record', { eventId: id })}>
          在此场次录入
        </Button>
      }
    >
      <div className="stack">
        <p className="muted">
          {event.place && event.place + ' · '}
          {new Set(event.shots.map((s) => s.personId)).size} 位人物 · {event.shots.length} 次记录
        </p>
        {!event.shots.length ? (
          <Blank title="还没有拍摄记录" />
        ) : (
          event.shots.map((s) => {
            const p = lib.persons.get(s.personId)
            return (
              <button
                className="person-row"
                key={s.id}
                onClick={() => push('detail', { id: p.id, hitId: s.id })}
              >
                <div className="avatar" style={{ width: 56, height: 56 }}>
                  <MediaImage m={s.files[0]} />
                </div>
                <div className="grow">
                  <strong>{titleOf(p)}</strong>
                  <small>{[s.work, s.role, s.files.length + ' 个文件'].filter(Boolean).join(' · ')}</small>
                </div>
                <ChevronRight size={17} />
              </button>
            )
          })
        )}
      </div>
    </DialogFrame>
  )
}
export function Pending() {
  const { lib, push } = useApp()
  const [q, set] = useState('')
  const results = searchPeople(lib.pending, { q })
  return (
    <DialogFrame
      title="待整理人物"
      eyebrow="PENDING"
      footer={
        <Button variant="primary" icon={Plus} onClick={() => push('person', { temporary: true })}>
          新建临时档案
        </Button>
      }
    >
      <div className="stack">
        <Info>一人一份临时档案，可持续添加记录。确认 CN 后点「编辑 / 转正」或与正式档案合并。</Info>
        {!!lib.pending.length && (
          <input
            type="search"
            placeholder="查找临时名称、角色或场次"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        )}
        {results.length ? (
          results.map((p) => (
            <PersonRow
              p={p}
              key={p.id}
              onClick={() => push('detail', { id: p.id, hitId: p.hit?.id })}
              detail={p.count + ' 次集邮 · ' + (p.shots[0] ? shotName(p.shots[0]) : stamp(p.created))}
            >
              <ChevronRight size={17} />
            </PersonRow>
          ))
        ) : (
          <Blank icon={Inbox} title={q ? '未找到匹配人物' : '还没有待整理人物'} />
        )}
      </div>
    </DialogFrame>
  )
}
function draftName(d, lib) {
  const f = d.fields
  const person = lib.persons.get(f.personId)
  const label = person ? titleOf(person) : f.cn || f.label || '未选人物'
  return label + (f.kind === 'cover' ? ' · 封面' : f.role ? ' · ' + f.role : '')
}
export function Drafts() {
  const { lib, push, remove } = useApp()
  const [busy, act] = useAction()
  return (
    <DialogFrame title="上传草稿" eyebrow="DRAFTS">
      <div className="stack">
        {!lib.drafts.length ? (
          <Blank icon={FileClock} title="没有未完成的录入" text="上传后尚未保存的文件，会暂存在这里。" />
        ) : (
          lib.drafts.map((d) => (
            <div key={d.id} className="row">
              <button
                className="person-row"
                onClick={() =>
                  push(d.fields.kind === 'cover' ? 'cover' : 'record', {
                    draftId: d.id,
                    id: d.fields.personId,
                  })
                }
              >
                <div className="avatar" style={{ width: 48, height: 48 }}>
                  <MediaImage m={d.files[0]} />
                </div>
                <div className="grow">
                  <strong>{draftName(d, lib)}</strong>
                  <small>
                    {d.files.length} 个文件 · {stamp(d.created)}
                  </small>
                </div>
                <ChevronRight size={16} />
              </button>
              <IconButton
                disabled={busy}
                icon={Trash2}
                label="删除草稿"
                onClick={() => act(() => remove('drafts', d, draftName(d, lib)))}
              />
            </div>
          ))
        )}
      </div>
    </DialogFrame>
  )
}
const trashLabels = { people: '人物', events: '场次', shots: '拍摄', media: '文件', drafts: '草稿' }
function trashName(t, lib) {
  if (t.table === 'people') return num(t.num) + ' ' + titleOf(t)
  if (t.table === 'shots')
    return (
      titleOf(lib.raw.people.find((p) => p.id === t.personId)) +
      ' · ' +
      (t.role || t.work || t.place || dayText(t.day))
    )
  if (t.table === 'drafts') return draftName(t, lib)
  return t.name
}
export function Bin() {
  const { lib, mutate, ask, notify } = useApp()
  const [busy, act] = useAction()
  const empty = () =>
    act(async () => {
      if (
        !(await ask({
          title: '永久清空回收站？',
          text: '将永久删除回收站内的资料和关联文件副本，无法撤销。不会删除电脑或手机相册中的源文件。',
          action: '永久清空',
          danger: true,
        }))
      )
        return
      const result = await mutate('empty-bin', { confirm: true })
      if (result.failed) notify('资料已清空，' + result.failed + ' 个被占用的副本未能删除', 'error')
      else notify('回收站已清空')
    })
  return (
    <DialogFrame
      title="回收站"
      eyebrow="RECYCLE BIN"
      footer={
        lib.trash.length > 0 ? (
          <Button icon={Trash2} variant="danger" disabled={busy} onClick={empty}>
            清空回收站
          </Button>
        ) : null
      }
    >
      {!lib.trash.length ? (
        <Blank icon={Trash2} title="回收站为空" text="删除的资料会保留在这里，直到手动清空。" />
      ) : (
        <div className="stack">
          <Info>清空前一直可以恢复。若整份档案或拍摄也被删除，请先还原上级资料。</Info>
          {lib.trash.map((t) => (
            <div className="row bin-row" key={t.id}>
              <span className="event-badge">{trashLabels[t.table]}</span>
              <div className="grow">
                <strong className="truncate">{trashName(t, lib)}</strong>
                <small>{stamp(t.removed)}</small>
              </div>
              <Button
                variant="sm"
                icon={RotateCcw}
                disabled={busy}
                onClick={() => act(() => mutate('restore', { table: t.table, id: t.id }, '已恢复'))}
              >
                恢复
              </Button>
            </div>
          ))}
        </div>
      )}
    </DialogFrame>
  )
}
export function Backup() {
  const { refresh, ask, notify, clear, setSelected, setQuery, setEventChoice } = useApp()
  const [meta, set] = useState(null),
    [report, setReport] = useState(null),
    [busy, act] = useAction()
  const load = () => api('local/backups').then(set)
  useEffect(() => {
    load().catch((e) => notify(e.message, 'error'))
    const timer = setInterval(() => {
      if (busy || meta?.job) load().catch(() => {})
    }, 700)
    return () => clearInterval(timer)
  }, [busy, !!meta?.job])
  const job = meta?.job
  const task = (type, b) =>
    act(async () => {
      if (
        type === 'restore' &&
        !(await ask({
          title: '恢复这份备份并切换资料库？',
          text:
            '将先校验 ' +
            stamp(b.created) +
            ' 的完整备份，再恢复到新目录。原资料库仍保留，所有设备将同步到恢复后的内容。',
          action: '恢复并切换',
        }))
      )
        return
      setReport(null)
      try {
        const result = await api('local/backup', { type, id: b?.id })
        if (type === 'restore') {
          await refresh()
          setSelected('')
          setEventChoice('')
          setQuery({ q: '', order: 'num', eventId: '', status: '' })
          clear()
          notify('已恢复到新目录，原库仍保留')
        } else
          setReport({
            ok: true,
            text:
              (type === 'create' ? '完整备份已生成' : '校验通过') +
              ' · ' +
              result.count +
              ' 个文件 · ' +
              bytes(result.bytes),
          })
      } catch (e) {
        setReport({ ok: false, text: e.message })
      } finally {
        await load()
      }
    })
  return (
    <DialogFrame
      title="备份与恢复"
      eyebrow="LOCAL BACKUP"
      hideClose={busy}
      footer={
        <Button variant="primary" disabled={!!job} busy={busy} onClick={() => task('create')} icon={Archive}>
          创建完整备份
        </Button>
      }
    >
      <div className="stack">
        <Info>
          完整备份包含数据库、原件和缩略图。备份和恢复期间暂停写入。请将备份文件夹另存到其他磁盘，避免和原库一起丢失。
        </Info>
        {meta && (
          <div className="stack compact">
            {[
              ['当前资料库', meta.active],
              ['备份目录', meta.backupRoot],
            ].map(([label, value]) => (
              <div key={label} className="row path-row">
                <div className="grow">
                  <small>{label}</small>
                  <code>{value}</code>
                </div>
                <IconButton
                  icon={Copy}
                  label={'复制' + label}
                  onClick={() =>
                    copyText(value)
                      .then(() => notify('路径已复制'))
                      .catch((e) => notify(e.message, 'error'))
                  }
                />
              </div>
            ))}
          </div>
        )}
        {(job || busy) && (
          <div className="stack compact">
            <div className="flex">
              <LoaderCircle className="spin" size={17} />
              {job?.stage || '正在准备…'}
            </div>
            {job?.total > 0 && <progress max={job.total} value={job.done} />}
          </div>
        )}
        {report && <Info alert={!report.ok}>{report.text}</Info>}
        <div className="row">
          <h3>本机备份</h3>
          <IconButton label="刷新备份" icon={RefreshCw} onClick={() => act(load)} />
        </div>
        {!meta?.backups.length ? (
          <small>这个目录里还没有可用的备份。</small>
        ) : (
          meta.backups.map((b) => (
            <div className="row wrap bin-row" key={b.id}>
              <div className="grow">
                <strong>{b.broken ? '清单不可读' : stamp(b.created)}</strong>
                <small>{b.broken ? b.id : bytes(b.bytes) + ' · ' + b.count + ' 个文件'}</small>
              </div>
              <div className="flex compact">
                <Button
                  variant="sm"
                  icon={ShieldCheck}
                  disabled={!!job || busy || b.broken}
                  onClick={() => task('verify', b)}
                >
                  校验
                </Button>
                <Button
                  icon={ArchiveRestore}
                  variant="sm"
                  disabled={!!job || busy || b.broken}
                  onClick={() => task('restore', b)}
                >
                  恢复
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </DialogFrame>
  )
}
