import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownUp,
  ArrowRight,
  Camera,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ContactRound,
  FileClock,
  FolderOpen,
  Images,
  Inbox,
  Pencil,
  Plus,
  QrCode,
  Search,
  Settings,
  SlidersHorizontal,
  UserRound,
  UserRoundPlus,
  Wifi,
  X,
} from 'lucide-react'
import { num, searchPeople, titleOf, shotName } from './lib'
import { useApp, MediaImage, Blank, IconButton, Button } from './ui'

function CameraGlyph() {
  return (
    <svg className="camera-glyph" viewBox="0 0 132 96" fill="none" aria-hidden="true">
      <g fill="#345852" opacity=".18">
        <ellipse cx="67" cy="86" rx="45" ry="4" />
      </g>
      <g stroke="#243e3b" strokeWidth="3.5" strokeLinejoin="round">
        <path d="M25 29V19h17v11M88 30v-9h10v9" fill="#f47857" />
        <path d="M16 34q0-7 7-7h23l7-12h26l7 12h22q7 0 7 7v38q0 7-7 7H23q-7 0-7-7z" fill="#f0efdb" />
        <path d="M16 40h99v27H16z" fill="#5c8c80" />
        <path d="M16 34h20v38H16z" fill="#456e65" strokeWidth="3" />
        <path d="M24 42v22m5-22v22" strokeWidth="2" stroke="#2a4a46" strokeLinecap="round" />
        <path d="M53 27h26l-4-7H57z" fill="#859d89" strokeWidth="2" />
        <rect x="91" y="31" width="16" height="6" rx="1" fill="#fcd772" strokeWidth="2" />
        <circle cx="68" cy="55" r="25" fill="#264b49" />
        <circle cx="66" cy="52" r="24" fill="#d9ded0" />
        <circle cx="66" cy="52" r="18.5" fill="#476962" />
        <circle cx="66" cy="52" r="13.5" fill="#8cded7" strokeWidth="2" />
        <circle cx="66" cy="52" r="8" fill="#275c61" strokeWidth="2" />
        <circle cx="61" cy="47" r="4.5" stroke="none" fill="#ecfff4" />
        <circle cx="71" cy="58" r="2.1" stroke="none" fill="#bcf4e6" />
        <circle cx="103" cy="49" r="3" fill="#ff7352" strokeWidth="2" />
      </g>
      <g stroke="#476e61" strokeWidth="2.7" strokeLinecap="round">
        <path d="M12 9v12m-6-6h12M120 10v14m-7-7h14M103 3v6m-3-3h6" />
      </g>
    </svg>
  )
}
function Lamps() {
  return (
    <div className="lamp-cluster" aria-hidden="true">
      <i className="big-lens">
        <i />
      </i>
      <div className="leds">
        <i />
        <i />
        <i />
      </div>
    </div>
  )
}
function Brand() {
  return (
    <div className="brand">
      <div>
        <b>COSER</b> 图鉴
      </div>
      <small>PERSONAL ARCHIVE</small>
    </div>
  )
}
function HeaderCounters() {
  const { lib } = useApp()
  return (
    <div className="meters">
      {[
        ['已登记', lib.formal.length],
        ['已集邮', lib.collected],
      ].map(([label, count]) => (
        <div key={label}>
          <span>{label}</span>
          <b>{String(count).padStart(3, '0')}</b>
        </div>
      ))}
    </div>
  )
}
function Hinge() {
  return (
    <div className="hinge" aria-hidden="true">
      <b />
      <i />
      <b />
      <i />
      <b />
    </div>
  )
}
function ArrowPad({ onMove, onUp, onDown, hasPeople, hasMore }) {
  return (
    <div className="dpad">
      <div className="cross" />
      <i />
      <button
        type="button"
        className="up"
        title="人物资料"
        aria-label="人物资料"
        disabled={!hasPeople}
        onClick={onUp}
      >
        <ChevronUp />
      </button>
      <button
        type="button"
        className="down"
        title="查看记录"
        aria-label="查看记录"
        disabled={!hasPeople}
        onClick={onDown}
      >
        <ChevronDown />
      </button>
      <button
        type="button"
        className="left"
        title="上一位"
        aria-label="上一位"
        disabled={!hasMore}
        onClick={() => onMove(-1)}
      >
        <ChevronLeft />
      </button>
      <button
        type="button"
        className="right"
        title="下一位"
        aria-label="下一位"
        disabled={!hasMore}
        onClick={() => onMove(1)}
      >
        <ChevronRight />
      </button>
    </div>
  )
}
function Portrait({ p, move, hasMore }) {
  const { lib, push } = useApp()
  const openDetail = () => push('detail', { id: p.id, hitId: p.hit?.id })
  const edit = () => push('person', { id: p.id })
  const empty = !lib.formal.length
  return (
    <>
      <div className="ivory-frame">
        <div className="led-pair">
          <i />
          <i />
        </div>
        <div className={'viewer-lcd ' + (p?.cover ? 'has-pic' : 'idle')}>
          {p?.cover ? (
            <button className="big-photo" onClick={openDetail} aria-label="打开人物集邮记录">
              <MediaImage m={p.cover} alt={p.cn} crop={p.coverCrop} showPlay={false} large loading="eager" />
            </button>
          ) : (
            <div className="idle-center">
              {p ? (
                <>
                  <UserRound size={82} strokeWidth={1.25} />
                  <strong>{p.cn}</strong>
                  <button className="text-action" onClick={() => push('cover', { id: p.id })}>
                    <Camera size={16} />
                    设置封面
                  </button>
                </>
              ) : (
                <>
                  <CameraGlyph />
                  <strong>{empty ? '等待首次收录' : '未选择人物'}</strong>
                  <span>{empty ? '从右侧登记第一位 Coser' : '尝试调整右侧的搜索条件'}</span>
                </>
              )}
            </div>
          )}
          <div className="hud-top">
            <span className="hud-number">{p ? num(p.num) : 'NO. ———'}</span>
            <span className="hud-light">
              <i />
              {p?.count ? '已集邮' : p ? '仅登记' : '待机'}
            </span>
          </div>
          <i className="finder tl" />
          <i className="finder tr" />
          <i className="finder bl" />
          <i className="finder br" />
          {p?.cover && (
            <div className="picture-actions">
              <button onClick={() => push('cover', { id: p.id })}>
                <Camera size={15} />
                封面
              </button>
              <button onClick={openDetail}>
                <Images size={15} />
                查看记录
              </button>
            </div>
          )}
        </div>
        <div className="frame-bottom">
          <i />
          <span>PHOTO DISPLAY</span>
          <div className="grille">
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
      <div className="deck">
        <ArrowPad hasPeople={!!p} hasMore={hasMore} onMove={move} onUp={edit} onDown={openDetail} />
        <button type="button" className="name-display" disabled={!p} onClick={openDetail} title="集邮记录">
          <strong>
            {p ? titleOf(p) : '尚无选择'}
            {p?.aliases.length > 0 && <small> / {p.aliases[0]}</small>}
          </strong>
          <span>
            {p?.count || 0} 次集邮 <em>·</em> {p?.files.length || 0} 个文件
          </span>
        </button>
        <div className="deck-buttons">
          <button className="round-key" disabled={!p} onClick={edit} title="编辑人物" aria-label="编辑人物">
            <Pencil size={18} />
          </button>
          <button
            className="round-key yellow"
            disabled={!p}
            onClick={openDetail}
            title="人物档案"
            aria-label="人物档案"
          >
            <FolderOpen size={20} />
          </button>
        </div>
      </div>
    </>
  )
}
const sorts = [
  ['num', '编号正序'],
  ['reverse', '编号倒序'],
  ['latest', '最近拍摄'],
  ['count', '集邮次数'],
]
function Roster({ rows, p, filters, setFilters }) {
  const { lib, push, query, setQuery, setSelected, stack } = useApp()
  const scroller = useRef(),
    listRef = useRef()
  const update = (v) => setQuery({ ...query, ...v })
  const filterCount = +!!query.status + +!!query.eventId
  const reset = () => update({ q: '', eventId: '', status: '' })
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
  }, [query])
  useEffect(() => {
    const active = listRef.current?.querySelector('.chosen')
    if (!active || !scroller.current || stack.length) return
    const vp = scroller.current.getBoundingClientRect(),
      r = active.getBoundingClientRect()
    if (r.bottom > vp.bottom) scroller.current.scrollTop += r.bottom - vp.bottom + 6
    if (r.top < vp.top) scroller.current.scrollTop += r.top - vp.top - 6
  }, [p?.id])
  const choose = (row) => {
    setSelected(row.id)
    if (window.matchMedia('(max-width: 840px)').matches) push('detail', { id: row.id, hitId: row.hit?.id })
  }
  return (
    <section className="roster">
      <div className="roster-heading">
        <div>
          <ContactRound size={21} />
          <h1>人物名册</h1>
          {!!lib.formal.length && <small>{rows.length} 位</small>}
        </div>
        {!!lib.formal.length && (
          <button className="text-action" onClick={() => push('person')}>
            <UserRoundPlus size={16} />
            登记人物
          </button>
        )}
      </div>
      <div className="search-tools">
        <div className="search">
          <Search size={18} />
          <input
            type="search"
            aria-label="搜索图鉴"
            placeholder="编号、CN、角色、场次…"
            value={query.q}
            onChange={(e) => update({ q: e.target.value })}
          />
          {query.q && <IconButton icon={X} size={16} label="清除搜索" onClick={() => update({ q: '' })} />}
        </div>
        <button
          className={'filter-btn ' + (filters || filterCount ? 'selected' : '')}
          onClick={() => setFilters((v) => !v)}
          aria-expanded={filters}
        >
          <SlidersHorizontal size={16} />
          筛选{filterCount > 0 && <b>{filterCount}</b>}
        </button>
        <label className="sort-box">
          <ArrowDownUp size={16} />
          <span>{sorts.find((x) => x[0] === query.order)[1]}</span>
          <select
            aria-label="名册排序"
            value={query.order}
            onChange={(e) => update({ order: e.target.value })}
          >
            {sorts.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {filters && (
        <div className="filter-box">
          <div className="segments">
            {[
              ['', '全部'],
              ['yes', '已集邮'],
              ['no', '仅登记'],
            ].map(([v, label]) => (
              <button
                key={v}
                className={v === query.status ? 'active' : ''}
                onClick={() => update({ status: v })}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            aria-label="按场次筛选"
            value={query.eventId}
            onChange={(e) => update({ eventId: e.target.value })}
          >
            <option value="">全部场次</option>
            {lib.events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.day} · {e.name}
              </option>
            ))}
          </select>
          <button className="text-action" onClick={reset}>
            重置
          </button>
        </div>
      )}
      <div className="roster-scroll" ref={scroller}>
        {!lib.formal.length ? (
          <div className="first">
            <div className="card-stack" aria-hidden="true">
              <i />
              <i />
              <div>
                <UserRoundPlus size={32} strokeWidth={1.8} />
                <span />
                <span />
              </div>
            </div>
            <h2>登记第一位 Coser</h2>
            <p>只需填写 CN，拍摄记录随时可补。</p>
            <button className="first-add" onClick={() => push('person')}>
              <Plus size={19} />
              登记人物
            </button>
            <button className="subtle-link" onClick={() => push('person', { temporary: true })}>
              还不知道 CN？先放入待整理 <ArrowRight size={14} />
            </button>
          </div>
        ) : !rows.length ? (
          <Blank icon={Search} title="没有找到符合条件的人" text="试试其他昵称、作品名或场次。">
            <Button onClick={reset}>清除条件</Button>
          </Blank>
        ) : (
          <div className="cards" ref={listRef}>
            {rows.map((row) => (
              <article key={row.id} className={'card ' + (p?.id === row.id ? 'chosen' : '')}>
                <button
                  className="pick-card"
                  onClick={() => choose(row)}
                  aria-label={num(row.num) + ' ' + row.cn}
                >
                  <div className="card-photo">
                    <MediaImage m={row.cover} alt={row.cn} showPlay={false} crop={row.coverCrop} />
                    <span className="card-num">{num(row.num)}</span>
                    <span
                      title={row.count ? '已集邮' : '仅登记'}
                      className={'catch ' + (row.count ? 'caught' : '')}
                    />
                  </div>
                  <strong>{row.cn}</strong>
                  {!row.hit && <small>{row.count ? row.count + ' 次集邮' : '仅登记'}</small>}
                </button>
                {row.hit && (
                  <button
                    className="match-link"
                    onClick={() => push('detail', { id: row.id, hitId: row.hit.id })}
                  >
                    {shotName(row.hit)} ↗
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
function HardwareKeys() {
  const { lib, push } = useApp()
  return (
    <nav className="hardware-keys" aria-label="主要功能">
      {[
        [CalendarDays, '场次', 'events'],
        [Inbox, '待整理', 'pending', lib.pending.length],
        [FileClock, '草稿', 'drafts', lib.drafts.length],
      ].map(([Icon, label, type, count]) => (
        <button key={type} onClick={() => push(type)} className="hardware-btn">
          <Icon size={20} />
          <span>{label}</span>
          {!!count && <b>{count}</b>}
        </button>
      ))}
      <button className="hardware-btn record-key" onClick={() => push('record')}>
        <Plus size={24} strokeWidth={2.6} />
        <span>录入</span>
      </button>
    </nav>
  )
}
export function Device() {
  const { lib, info, selected, setSelected, push, query, stack, fetchInfo } = useApp()
  const [filters, setFilters] = useState(false)
  const rows = useMemo(() => searchPeople(lib.formal, query), [lib, query])
  const p = rows.find((row) => row.id === selected) || rows[0]
  const move = (dir) => {
    if (!p) return
    setSelected(rows[(rows.indexOf(p) + dir + rows.length) % rows.length]?.id)
  }
  useEffect(() => {
    function key(e) {
      if (stack.length || e.defaultPrevented || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))
        return
      if (e.key === 'ArrowRight') move(1)
      if (e.key === 'ArrowLeft') move(-1)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [p, rows, stack])
  const net = info.net[0]
  return (
    <div className="stage">
      <div className="machine">
        <section className="leaf leaf-left">
          <header className="housing">
            <Lamps />
            <Brand />
            <i className="screw" />
          </header>
          <Portrait p={p} move={move} hasMore={rows.length > 1} />
        </section>
        <Hinge />
        <section className="leaf leaf-right">
          <div className="portable">
            <Lamps />
            <Brand />
          </div>
          <header className="rail">
            <HeaderCounters />
            <div className="rail-keys">
              {info.local && info.lan && (
                <button
                  className="qr-key"
                  title="手机访问"
                  aria-label="手机访问"
                  onClick={() => push('network')}
                >
                  {net ? <img src={'/api/qr?ip=' + net.ip} alt="扫码打开图鉴" /> : <QrCode size={24} />}
                  <span>手机访问</span>
                </button>
              )}
              <IconButton
                className="setup"
                icon={Settings}
                size={22}
                label="管理图鉴"
                onClick={() => push('manage')}
              />
            </div>
          </header>
          <Roster rows={rows} p={p} filters={filters} setFilters={setFilters} />
          <HardwareKeys />
        </section>
      </div>
      <footer className="device-status">
        <div>
          <i className="online" />{' '}
          {info.local ? (info.lan ? '局域网读写已开启' : '仅本机访问') : '已连接电脑端'}
          {info.lan && <span>· 免登录</span>}
        </div>
        {info.local && info.lan && (
          <button onClick={() => push('network')}>
            <Wifi size={14} />
            {net ? net.url : '查看连接地址'}
            <ArrowRight size={14} />
          </button>
        )}
      </footer>
    </div>
  )
}
