import { createContext, useContext, useEffect, useRef, useState } from 'react'
import {
  X,
  ChevronLeft,
  Play,
  UserRound,
  Check,
  AlertCircle,
  LoaderCircle,
  Camera,
  FileImage,
  Video,
} from 'lucide-react'
import { fileUrl, titleOf, num, cropStyle, extension } from './lib'

export const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)
export const CloseCtx = createContext(null)
export function useAction() {
  const { notify } = useApp()
  const [busy, set] = useState(false),
    pending = useRef(false)
  const act = async (fn) => {
    if (pending.current) return
    pending.current = true
    set(true)
    try {
      return await fn()
    } catch (e) {
      notify(e.message || '未完成操作', 'error')
    } finally {
      pending.current = false
      set(false)
    }
  }
  return [busy, act]
}
export function Button({
  variant = '',
  icon: Icon,
  children,
  busy,
  type = 'button',
  className = '',
  disabled,
  ...rest
}) {
  return (
    <button type={type} disabled={busy || disabled} className={'btn ' + variant + ' ' + className} {...rest}>
      {busy ? <LoaderCircle className="spin" size={17} /> : Icon && <Icon size={17} />}
      {children}
    </button>
  )
}
export function IconButton({ icon: Icon, label, className = '', size = 19, ...rest }) {
  return (
    <button type="button" aria-label={label} title={label} className={'icon-btn ' + className} {...rest}>
      <Icon size={size} />
    </button>
  )
}
export function Field({ label, hint, children, wide = false, required = false }) {
  return (
    <label className={'field' + (wide ? ' wide' : '')}>
      <span>
        {label}
        {required && <em> *</em>}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </label>
  )
}
export function Blank({ icon: Icon = Camera, title, text, children }) {
  return (
    <div className="blank">
      <div className="blank-icon">
        <Icon size={30} strokeWidth={1.7} />
      </div>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {children}
    </div>
  )
}
export function Info({ children, alert = false }) {
  return (
    <div className={'info' + (alert ? ' warn' : '')}>
      <AlertCircle size={16} />
      <div>{children}</div>
    </div>
  )
}
export function MediaImage({
  m,
  alt = '',
  crop,
  showPlay = true,
  large = false,
  loading = 'lazy',
  className = '',
}) {
  const [failure, setFailure] = useState(null)
  if (!m)
    return (
      <span className={'file-placeholder ' + className}>
        <UserRound size={large ? 68 : 26} />
      </span>
    )
  const available = m.thumb && failure !== m.id
  return (
    <>
      {available ? (
        <img
          className={'photo ' + className}
          alt={alt}
          loading={loading}
          draggable={false}
          style={crop ? cropStyle(crop) : undefined}
          src={fileUrl(m, 'thumb')}
          onError={() => setFailure(m.id)}
        />
      ) : (
        <span className={'file-placeholder ' + className}>
          {m.video ? <Video /> : <FileImage />}
          <b>{extension(m)}</b>
        </span>
      )}
      {m.video && showPlay && available && (
        <span className="play-tag">
          <Play size={14} fill="currentColor" />
        </span>
      )}
    </>
  )
}
export function Avatar({ p, size = 44 }) {
  return (
    <div className="avatar" style={{ width: size, height: size }}>
      <MediaImage m={p?.cover} crop={p?.coverCrop} showPlay={false} />
    </div>
  )
}
export function PersonRow({ p, onClick, detail, children, selected = false }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      className={'person-row' + (selected ? ' selected' : '')}
      onClick={onClick}
      type={onClick ? 'button' : undefined}
    >
      <Avatar p={p} />
      <div className="grow">
        <strong>{titleOf(p)}</strong>
        <small>
          {num(p.num)} · {detail ?? p.count + ' 次集邮'}
        </small>
      </div>
      {selected ? <Check size={17} /> : children}
    </Tag>
  )
}
export function DialogFrame({
  title,
  eyebrow,
  children,
  footer,
  wide = false,
  className = '',
  onClose,
  action,
  closeLabel = '关闭',
  hideClose = false,
}) {
  const { pop, stack } = useApp()
  const closer = useContext(CloseCtx)
  const close = onClose || pop
  useEffect(() => {
    if (closer) closer.current = hideClose ? () => {} : close
  })
  return (
    <section
      className={'dialog ' + (wide ? 'dialog-wide ' : '') + className}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <header className="dialog-head">
        {stack.length > 1 && !hideClose && (
          <IconButton icon={ChevronLeft} label="返回上一级" onClick={close} />
        )}
        <div className="grow">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h2>{title}</h2>
        </div>
        {action}
        {!hideClose && <IconButton icon={X} label={closeLabel} onClick={close} />}
      </header>
      <div className="dialog-body">{children}</div>
      {footer && <footer className="dialog-footer">{footer}</footer>}
    </section>
  )
}
export function Overlay({ children, top, id }) {
  const { pop } = useApp()
  const closer = useRef(pop),
    ref = useRef()
  useEffect(() => {
    if (!top) return
    const old = document.activeElement
    if (!ref.current?.contains(old)) ref.current?.focus({ preventScroll: true })
    function key(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        closer.current()
      }
      if (e.key === 'Tab') {
        const tabbable = [
          ...ref.current.querySelectorAll('input,button,select,textarea,a[href],[tabindex="0"]'),
        ].filter((i) => !i.disabled && i.getClientRects().length > 0)
        if (!tabbable.length) return
        const first = tabbable[0],
          last = tabbable.at(-1)
        if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      if (old?.isConnected) old.focus?.({ preventScroll: true })
    }
  }, [top, id])
  return (
    <div
      ref={ref}
      tabIndex={-1}
      className="overlay"
      hidden={!top}
      inert={!top}
      onClick={(e) => {
        if (e.target === e.currentTarget) closer.current()
      }}
    >
      <CloseCtx.Provider value={closer}>{children}</CloseCtx.Provider>
    </div>
  )
}
export function ConfirmBox({ ask, finish }) {
  const { title, text, action = '确认', danger } = ask
  const accept = useRef()
  useEffect(() => {
    accept.current?.focus()
    function key(e) {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        finish(false)
      }
      if (e.key === 'Enter' && document.activeElement === accept.current) {
        e.preventDefault()
        finish(true)
      }
    }
    document.addEventListener('keydown', key, true)
    return () => document.removeEventListener('keydown', key, true)
  }, [ask])
  return (
    <div
      className="overlay confirm-layer"
      onClick={(e) => {
        if (e.target === e.currentTarget) finish(false)
      }}
    >
      <section className="dialog confirm-dialog" role="alertdialog" aria-label={title} aria-modal="true">
        <div className="dialog-body">
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        <footer className="dialog-footer">
          <button ref={accept} className="btn" onClick={() => finish(false)}>
            取消
          </button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => finish(true)}>
            {action}
          </Button>
        </footer>
      </section>
    </div>
  )
}
