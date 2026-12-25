import { useState, useRef, useCallback, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw } from 'lucide-react'
import { activate, api, indexLibrary, EMPTY } from './lib'
import { Ctx, Overlay, ConfirmBox, Button } from './ui'
import { Device } from './Device'
import { PersonForm, Merge, Cover, EventForm } from './Forms'
import { RecordForm } from './Record'
import { Detail, Viewer } from './Details'
import { Manage, Events, EventView, Pending, Drafts, Bin, Backup, Network } from './Tools'
import './base.css'
import './device.css'
import './panels.css'

const panels = {
  person: PersonForm,
  merge: Merge,
  cover: Cover,
  event: EventForm,
  record: RecordForm,
  detail: Detail,
  viewer: Viewer,
  manage: Manage,
  events: Events,
  eventView: EventView,
  pending: Pending,
  drafts: Drafts,
  bin: Bin,
  backup: Backup,
  network: Network,
}

function App() {
  const [lib, setLib] = useState(() => indexLibrary(EMPTY))
  const [info, setInfo] = useState(null),
    [offline, setOffline] = useState('')
  const [stack, setStack] = useState([]),
    [prompt, setPrompt] = useState(null),
    [toast, setToast] = useState(null)
  const [selected, setSelected] = useState(''),
    [eventChoice, setEventChoice] = useState('')
  const [query, setQuery] = useState({ q: '', eventId: '', status: '', order: 'num' })
  const library = useRef(null)
  const counter = useRef(0),
    timer = useRef(),
    seq = useRef(0),
    version = useRef(''),
    initial = useRef(false)
  const notify = useCallback((message, kind = 'ok') => {
    clearTimeout(timer.current)
    setToast({ message, kind })
    timer.current = setTimeout(() => setToast(null), kind === 'error' ? 5900 : 3000)
  }, [])
  const refresh = useCallback(async () => {
    const id = ++seq.current
    const data = await api('library')
    const next = indexLibrary(data)
    if (id === seq.current) {
      if (library.current && library.current !== data.libraryId) {
        setStack([])
        setPrompt(null)
        setEventChoice('')
        setSelected('')
        setQuery({ q: '', eventId: '', status: '', order: 'num' })
        notify('电脑端已切换资料库，当前画面已更新')
      }
      library.current = data.libraryId
      activate(data.libraryId)
      version.current = next.version
      setLib(next)
      setOffline('')
    }
    return next
  }, [notify])
  const fetchInfo = useCallback(async () => {
    const data = await api('info')
    setInfo(data)
    return data
  }, [])
  const connect = useCallback(async () => {
    try {
      await Promise.all([fetchInfo(), refresh()])
      initial.current = true
    } catch {
      setOffline('无法连接电脑端，请检查图鉴服务和网络')
    }
  }, [])
  useEffect(() => {
    connect()
    async function poll() {
      if (document.hidden) return
      if (!initial.current) {
        connect()
        return
      }
      try {
        const ping = await api('health')
        if (ping.version !== version.current) await refresh()
        setOffline('')
      } catch {
        setOffline('电脑端连接已断开，恢复后将自动同步')
      }
    }
    const timer = setInterval(poll, 4500)
    window.addEventListener('focus', poll)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', poll)
    }
  }, [connect, refresh])
  useEffect(() => {
    document.body.classList.toggle('locked', !!stack.length || !!prompt)
  }, [stack, prompt])
  // Make the system Back gesture close one level, including the upload form's
  // own draft-saving path. Do not add history entries while typing or filtering.
  const dialogOpen = stack.length > 0 || !!prompt
  useEffect(() => {
    if (!dialogOpen) return
    const mark = () => history.pushState({ coserPanel: true }, '', location.href)
    if (!history.state?.coserPanel) mark()
    const back = () => {
      mark()
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    }
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('popstate', back)
      if (history.state?.coserPanel) history.back()
    }
  }, [dialogOpen])
  const ask = (options) => new Promise((resolve) => setPrompt({ ...options, resolve }))
  const finish = (value) => {
    prompt.resolve(value)
    setPrompt(null)
  }
  const push = (type, props = {}) => setStack((s) => [...s, { key: ++counter.current, type, props }])
  const replace = (type, props = {}) =>
    setStack((s) => [...s.slice(0, -1), { key: ++counter.current, type, props }])
  const pop = () => setStack((s) => s.slice(0, -1))
  const clear = () => setStack([])
  const mutate = async (route, body, message) => {
    const result = await api(route, body)
    await refresh()
    if (message) notify(message)
    return result
  }
  const selectPerson = (id) => {
    setSelected(id)
    setQuery((v) => ({ ...v, q: '', eventId: '', status: '' }))
  }
  const remove = async (table, row, label) => {
    const last = table === 'media' && row.shotId && lib.shotMap.get(row.shotId)?.files.length === 1
    if (
      !(await ask({
        title: last ? '同时移除这条拍摄记录？' : '移入回收站？',
        danger: true,
        action: '移入回收站',
        text: last
          ? '这是本条记录的最后一个文件。移除后整条拍摄记录会进入回收站，可在清空前恢复。'
          : '「' +
            label +
            '」将移入回收站。' +
            (table === 'people'
              ? '相关拍摄记录一并隐藏，原编号保留。'
              : table === 'events'
                ? '已拍的记录会保留日期和地点。'
                : '清空前可以恢复。'),
      }))
    )
      return false
    await mutate('remove', { table, id: row.id, rev: row.rev, confirmLast: !!last }, '已移入回收站')
    return true
  }
  const app = {
    lib,
    info,
    query,
    setQuery,
    selected,
    setSelected,
    selectPerson,
    notify,
    refresh,
    fetchInfo,
    mutate,
    remove,
    ask,
    stack,
    push,
    pop,
    replace,
    clear,
    eventChoice,
    setEventChoice,
  }
  if (!info || !lib.version)
    return (
      <main className="startup">
        {offline ? (
          <>
            <AlertTriangle />
            <h2>{offline}</h2>
            <Button icon={RefreshCw} onClick={connect}>
              重新连接
            </Button>
          </>
        ) : (
          <>
            <LoaderCircle className="spin" />
            正在打开图鉴…
          </>
        )}
      </main>
    )
  return (
    <Ctx.Provider value={app}>
      <main inert={!!stack.length || !!prompt}>
        <Device />
      </main>
      {stack.map(({ type, key, props }, i) => {
        const Panel = panels[type]
        return (
          <Overlay key={key} id={key} top={i === stack.length - 1}>
            <Panel {...props} active={i === stack.length - 1 && !prompt} />
          </Overlay>
        )
      })}
      {prompt && <ConfirmBox ask={prompt} finish={finish} />}
      {offline && (
        <div className="offline" role="alert">
          <AlertTriangle size={16} />
          {offline}
          <Button onClick={connect}>重连</Button>
        </div>
      )}
      {toast && (
        <div role="status" className={'toast ' + toast.kind} onClick={() => setToast(null)}>
          {toast.kind === 'error' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          {toast.message}
        </div>
      )}
    </Ctx.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
