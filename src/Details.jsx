import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Grid2X2,
  ImageOff,
  List,
  Merge,
  Pencil,
  Plus,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { api, bytes, caption, copyText, dayText, extension, fileUrl, num, shotName, titleOf } from './lib'
import { Blank, Button, DialogFrame, IconButton, MediaImage, useAction, useApp } from './ui'

function Profiles({ p }) {
  const { push, notify } = useApp()
  const [busy, act] = useAction()
  return (
    <div className="profile-panel">
      <button className="portrait-small" onClick={() => push('cover', { id: p.id })} aria-label="更换封面">
        <MediaImage m={p.cover} crop={p.coverCrop} showPlay={false} />
        <span>
          <Camera size={14} /> 更换封面
        </span>
      </button>
      <div className="grow stack compact">
        <div className="row wrap">
          <strong className="profile-count">
            {p.count} 次集邮 · {p.files.length} 个文件
          </strong>
          <div className="flex compact">
            <Button variant="sm" icon={Pencil} onClick={() => push('person', { id: p.id })}>
              {p.num ? '编辑资料' : '编辑 / 转正'}
            </Button>
            <Button variant="sm" icon={Merge} onClick={() => push('merge', { id: p.id })}>
              合并
            </Button>
          </div>
        </div>
        {!!p.aliases.length && <p className="muted">别名　{p.aliases.join('、')}</p>}
        {p.socials.length > 0 && (
          <div className="social-list">
            {p.socials.map((s, i) => (
              <div key={i} className="social">
                <strong>{s.platform}</strong>
                {s.account && (
                  <button
                    title="复制账号"
                    onClick={() =>
                      act(async () => {
                        await copyText(s.account)
                        notify('账号已复制')
                      })
                    }
                  >
                    <span>{s.account}</span>
                    <Copy size={13} />
                  </button>
                )}
                {s.link && (
                  <a href={s.link} target="_blank" rel="noreferrer" title="打开主页">
                    主页 <ExternalLink size={13} />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
        {p.note && <p className="note-text">{p.note}</p>}
        {!p.num && <span className="pending-note">待整理 · 确认 CN 后可转正或合并</span>}
      </div>
    </div>
  )
}
function MediaTiles({ list, personId }) {
  const { push } = useApp()
  return (
    <div className="media-grid detail-tiles">
      {list.map((m) => (
        <button
          key={m.id}
          className="tile"
          title={m.name}
          aria-label={'查看 ' + m.name}
          onClick={() => push('viewer', { personId, fileId: m.id })}
        >
          <MediaImage m={m} />
        </button>
      ))}
    </div>
  )
}
export function Detail({ id, hitId }) {
  const { lib, push, pop } = useApp()
  const p = lib.persons.get(id)
  const [wall, setWall] = useState(false)
  const hit = useRef()
  useEffect(() => {
    const panel = hit.current
    if (!panel || wall) return
    const area = panel.closest('.dialog-body')
    if (area) area.scrollTop += panel.getBoundingClientRect().top - area.getBoundingClientRect().top - 64
  }, [hitId, wall])
  if (!p)
    return (
      <DialogFrame title="档案已移除">
        <Blank title="该档案已合并或移入回收站">
          <Button onClick={pop}>返回</Button>
        </Blank>
      </DialogFrame>
    )
  return (
    <DialogFrame
      wide
      className="detail-dialog"
      title={titleOf(p)}
      eyebrow={num(p.num)}
      footer={
        <>
          <Button onClick={pop}>返回</Button>
          <div className="grow" />
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => push('record', { personId: p.id, eventId: '' })}
          >
            添加拍摄记录
          </Button>
        </>
      }
    >
      <Profiles p={p} />
      <div className="timeline-heading">
        <div className="segments">
          <button onClick={() => setWall(false)} className={!wall ? 'active' : ''}>
            <List size={16} />
            时间线
          </button>
          <button onClick={() => setWall(true)} className={wall ? 'active' : ''}>
            <Grid2X2 size={15} />
            照片墙
          </button>
        </div>
        <small>{wall ? p.files.length + ' 个文件' : '最近拍摄在前'}</small>
      </div>
      {!p.count ? (
        <Blank icon={Camera} title="还没有拍摄记录" text="添加第一张照片或一段视频，记下这次相遇。" />
      ) : wall ? (
        <MediaTiles list={p.files} personId={p.id} />
      ) : (
        <div className="timeline stack">
          {p.shots.map((s) => (
            <article
              ref={s.id === hitId ? hit : null}
              key={s.id}
              className={'moment ' + (s.id === hitId ? 'highlight' : '')}
            >
              <div className="row">
                <div className="grow stack compact">
                  <div className="flex wrap">
                    <b className="mono">{dayText(s.day)}</b>
                    {s.event && (
                      <button className="event-badge" onClick={() => push('eventView', { id: s.event.id })}>
                        {s.event.name}
                      </button>
                    )}
                    {s.place && <span className="muted">{s.place}</span>}
                  </div>
                  {caption(s) && <h3>{caption(s)}</h3>}
                </div>
                <IconButton
                  label="编辑拍摄记录"
                  icon={Pencil}
                  onClick={() => push('record', { shotId: s.id })}
                />
              </div>
              {s.note && <p className="note-text">{s.note}</p>}
              <MediaTiles list={s.files} personId={p.id} />
            </article>
          ))}
        </div>
      )}
    </DialogFrame>
  )
}
export function Viewer({ personId, fileId, active }) {
  const { lib, info, pop, ask, remove, mutate } = useApp()
  const p = lib.persons.get(personId)
  const [current, setCurrent] = useState(fileId)
  const [unavailable, setUnavailable] = useState(false)
  const [zoom, setZoom] = useState(false)
  const [busy, act] = useAction()
  const touch = useRef(null)
  const items = p?.files || []
  const index = items.findIndex((m) => m.id === current)
  const m = items[index]
  const shot = lib.shotMap.get(m?.shotId)
  const go = (i) => {
    if (i >= 0 && i < items.length) {
      setCurrent(items[i].id)
      setUnavailable(false)
      setZoom(false)
    }
  }
  useEffect(() => {
    if (!active) return
    const key = (e) => {
      if (e.target.tagName === 'VIDEO') return
      if (e.key === 'ArrowRight') go(index + 1)
      if (e.key === 'ArrowLeft') go(index - 1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [active, index, items])
  const removeCurrent = () =>
    act(async () => {
      const next = items[index + 1] || items[index - 1]
      if (await remove('media', m, m.name)) {
        if (next) {
          setCurrent(next.id)
          setZoom(false)
          setUnavailable(false)
        } else pop()
      }
    })
  if (!m || !p)
    return (
      <DialogFrame title="文件已移除">
        <Blank title="此文件已不在档案中" />
      </DialogFrame>
    )
  const broken = unavailable || m.mime === 'application/octet-stream'
  return (
    <section role="dialog" aria-label="全屏看图" aria-modal="true" className="full-view">
      <div className="view-heading">
        <IconButton label="关闭看图" icon={X} onClick={pop} />
        <div className="grow">
          <strong className="truncate">
            {titleOf(p)} · {shotName(shot)}
          </strong>
          <small>{dayText(shot.day)}</small>
        </div>
        <span className="mono">
          {index + 1} / {items.length}
        </span>
      </div>
      <div
        className={'view-stage ' + (zoom ? 'zoom' : '')}
        onTouchStart={(e) => {
          touch.current = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null
        }}
        onTouchEnd={(e) => {
          if (!touch.current || zoom) return
          const [x, y] = touch.current,
            dx = e.changedTouches[0].clientX - x,
            dy = e.changedTouches[0].clientY - y
          if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1))
          touch.current = null
        }}
      >
        {broken ? (
          <div className="no-preview">
            {m.thumb ? <img src={fileUrl(m, 'thumb')} alt="文件缩略图" /> : <ImageOff size={52} />}
            <strong>{extension(m)} 原件已保存</strong>
            <span>浏览器无法直接预览这个文件</span>
            {info.local ? (
              <Button
                disabled={busy}
                icon={ExternalLink}
                onClick={() => act(() => api('local/open', { id: m.id }))}
              >
                用电脑软件打开
              </Button>
            ) : (
              <a className="btn" href={fileUrl(m, 'download')} download={m.name}>
                下载原件
              </a>
            )}
          </div>
        ) : m.video ? (
          <video
            controls
            playsInline
            key={m.id}
            preload="metadata"
            src={fileUrl(m)}
            poster={m.thumb ? fileUrl(m, 'thumb') : undefined}
            onError={() => setUnavailable(true)}
          />
        ) : (
          <img
            key={m.id}
            src={fileUrl(m)}
            alt={m.name}
            onClick={() => setZoom((v) => !v)}
            onError={() => setUnavailable(true)}
          />
        )}
      </div>
      {index > 0 && (
        <IconButton
          icon={ChevronLeft}
          className="turn prev"
          label="上一个文件"
          onClick={() => go(index - 1)}
        />
      )}
      {index < items.length - 1 && (
        <IconButton
          icon={ChevronRight}
          className="turn next"
          label="下一个文件"
          onClick={() => go(index + 1)}
        />
      )}
      <footer className="view-actions">
        <div className="grow file-meta">
          <strong className="truncate">{m.name}</strong>
          <small>{bytes(m.size)}</small>
        </div>
        {!m.video && !broken && (
          <IconButton
            icon={zoom ? ZoomOut : ZoomIn}
            label={zoom ? '适应屏幕' : '放大查看'}
            onClick={() => setZoom((v) => !v)}
          />
        )}
        {m.thumb && (
          <IconButton
            icon={Camera}
            label="设为人物封面"
            onClick={() =>
              act(async () => {
                if (
                  await ask({
                    title: '设为人物封面？',
                    text: '将使用当前图片或视频缩略图，稍后可在人物详情调整裁切。',
                    action: '设为封面',
                  })
                )
                  await mutate('cover', { personId: p.id, rev: p.rev, mediaId: m.id }, '已设为人物封面')
              })
            }
          />
        )}
        {info.local && (
          <IconButton
            icon={ExternalLink}
            label="用电脑软件打开"
            onClick={() => act(() => api('local/open', { id: m.id }))}
          />
        )}
        <a
          className="icon-btn"
          aria-label="下载原件"
          title="下载原件"
          href={fileUrl(m, 'download')}
          download={m.name}
        >
          <Download size={19} />
        </a>
        <IconButton icon={Trash2} disabled={busy} label="移除当前文件" onClick={removeCurrent} />
      </footer>
    </section>
  )
}
