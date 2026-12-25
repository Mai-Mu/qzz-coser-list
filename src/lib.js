export const EMPTY = { people: [], events: [], shots: [], drafts: [], media: [] }
export const num = (n) => (n ? 'NO.' + String(n).padStart(3, '0') : '待整理')
export const titleOf = (p) => p?.cn || p?.label || '未知 CN'
export const stamp = (t) => new Date(t).toLocaleString('zh-CN', { hour12: false })
export const dayText = (s) => (s ? s.replaceAll('-', '.') : '日期未填')
export const today = () => {
  const d = new Date()
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export function bytes(n) {
  if (!n) return '0 B'
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 4)
  return +(n / 1024 ** i).toFixed(i ? 1 : 0) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}
export const fileUrl = (m, opt = '') => '/api/file/' + m.id + (opt ? '?' + opt + '=1' : '')
export const extension = (m) => m?.name.split('.').pop()?.toUpperCase()
export const caption = (s) => [s?.work, s?.role].filter(Boolean).join(' · ')
export const locationOf = (s) => [s?.event?.name, s?.place].filter(Boolean).join(' · ')
export const shotName = (s) =>
  [s?.event?.name || s?.place, caption(s)].filter(Boolean).join(' / ') || '拍摄记录'
export const noCrop = { x: 50, y: 50, zoom: 1 }
export const cropStyle = (c) => ({
  objectPosition: `${c?.x ?? 50}% ${c?.y ?? 50}%`,
  transformOrigin: `${c?.x ?? 50}% ${c?.y ?? 50}%`,
  transform: `scale(${c?.zoom ?? 1})`,
})
export function indexLibrary(data) {
  const active = (arr) => arr.filter((r) => !r.removed)
  const map = (arr) => new Map(arr.map((r) => [r.id, r]))
  const people = active(data.people).map((p) => ({ ...p, shots: [], covers: [] }))
  const persons = map(people)
  const events = active(data.events)
    .map((e) => ({ ...e, shots: [] }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.created - a.created)
  const eventMap = map(events)
  const drafts = active(data.drafts)
    .map((d) => ({ ...d, files: [] }))
    .reverse()
  const draftMap = map(drafts)
  const shots = active(data.shots)
    .filter((s) => persons.has(s.personId))
    .map((s) => ({
      ...s,
      event: eventMap.get(s.eventId),
      files: [],
    }))
    .sort((a, b) => b.day.localeCompare(a.day) || b.created - a.created)
  const shotMap = map(shots)
  for (const s of shots) {
    persons.get(s.personId).shots.push(s)
    s.event?.shots.push(s)
  }
  const media = active(data.media)
  for (const m of media) {
    if (m.shotId) shotMap.get(m.shotId)?.files.push(m)
    if (m.owner) persons.get(m.owner)?.covers.push(m)
    if (m.draftId) draftMap.get(m.draftId)?.files.push(m)
  }
  for (const p of people) {
    p.files = p.shots.flatMap((s) => s.files)
    p.cover =
      [...p.covers, ...p.files].find((m) => m.id === p.coverId) ||
      [...p.shots].sort((a, b) => a.created - b.created)[0]?.files[0] ||
      p.covers[0]
    p.coverCrop = p.cover?.id === p.coverId ? p.crop : noCrop
    p.count = p.shots.length
  }
  const formal = people.filter((p) => p.num != null).sort((a, b) => a.num - b.num)
  const pending = people.filter((p) => !p.num).reverse()
  const trash = ['people', 'shots', 'media', 'events', 'drafts']
    .flatMap((table) => data[table].filter((r) => r.removed).map((r) => ({ ...r, table })))
    .sort((a, b) => b.removed - a.removed)
  return {
    version: data.version,
    raw: data,
    people,
    formal,
    pending,
    persons,
    events,
    eventMap,
    drafts,
    draftMap,
    shots,
    shotMap,
    media,
    mediaMap: map(media),
    trash,
    collected: formal.filter((p) => p.count > 0).length,
  }
}
export const normalize = (v) =>
  String(v ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .trim()
// A name can appear twice (e.g. two phones both producing IMG_0001).
// Acknowledged files consume a single plan entry, never all matches.
export function unreceived(expected = [], files = []) {
  const counts = new Map()
  const key = (f) => f.size + '|' + f.name
  for (const f of files) counts.set(key(f), (counts.get(key(f)) || 0) + 1)
  return expected.filter((f) => {
    const k = key(f),
      n = counts.get(k) || 0
    if (!n) return true
    counts.set(k, n - 1)
    return false
  })
}
const has = (v, q) => normalize(v).includes(q)
export function similar(lib, person) {
  const names = [person.cn, ...(person.aliases || [])].map(normalize).filter(Boolean)
  const links = (person.socials || []).filter((a) => a.account || a.link)
  return lib.people.filter(
    (p) =>
      p.id !== person.id &&
      ([p.cn, ...p.aliases].some((k) => k && names.includes(normalize(k))) ||
        p.socials.some((a) =>
          links.some(
            (b) =>
              (a.link && normalize(a.link) === normalize(b.link)) ||
              (a.account &&
                normalize(a.platform) === normalize(b.platform) &&
                normalize(a.account) === normalize(b.account))
          )
        ))
  )
}
export function searchPeople(people, { q = '', status = '', eventId = '', order = 'num' } = {}) {
  const word = normalize(q)
  const n = /^(?:no\.?\s*|#)?\d+$/.test(word) ? Number(word.replace(/^\D+/, '')) : null
  // When a full number exists, "1" must not also match every "D1" event.
  const numbered = n != null && people.some((p) => p.num === n)
  const results = []
  for (const p of people) {
    if (numbered && p.num !== n) continue
    if ((status === 'yes' && !p.count) || (status === 'no' && p.count)) continue
    const shots = eventId ? p.shots.filter((s) => s.event?.id === eventId) : p.shots
    if (eventId && !shots.length) continue
    const match =
      !numbered &&
      word &&
      shots.find((s) => [s.work, s.role, s.place, s.event?.name].some((v) => has(v, word)))
    const named =
      !word ||
      (n != null && p.num === n) ||
      [p.cn, !p.num ? p.label : '', ...p.aliases, ...p.socials.map((s) => s.account)].some((x) =>
        has(x, word)
      )
    if (!named && !match) continue
    const hit = match || (eventId ? shots[0] : null)
    results.push({ ...p, hit: hit || null })
  }
  return results.sort((a, b) => {
    if (order === 'reverse') return b.num - a.num
    if (order === 'latest')
      return (b.shots[0]?.day || '').localeCompare(a.shots[0]?.day || '') || a.num - b.num
    if (order === 'count') return b.count - a.count || a.num - b.num
    return a.num - b.num
  })
}
let activeId = ''
export function activate(id) {
  activeId = id
}
export async function api(route, data) {
  const res = await fetch(
    '/api/' + route,
    data === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-coser': '1', 'x-coser-library': activeId },
          body: JSON.stringify(data),
        }
  )
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || '操作未完成，请稍后重试')
  return body
}
export function upload(id, file, onProgress) {
  return new Promise((resolve, reject) => {
    const req = new XMLHttpRequest()
    req.open('POST', '/api/upload/' + id + '?name=' + encodeURIComponent(file.name))
    req.setRequestHeader('content-type', 'application/octet-stream')
    req.setRequestHeader('x-coser', '1')
    req.setRequestHeader('x-coser-library', activeId)
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 99))
    }
    req.onload = () => {
      let body
      try {
        body = JSON.parse(req.responseText)
      } catch {}
      if (req.status === 200 && body?.id) resolve(body)
      else reject(new Error(body?.error || '上传失败'))
    }
    req.onabort = req.onerror = req.ontimeout = () => reject(new Error('传输中断，请重试'))
    req.send(file)
  })
}
export async function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.style.cssText = 'position:fixed;opacity:0;top:0'
  document.body.appendChild(textarea)
  textarea.select()
  const done = document.execCommand('copy')
  textarea.remove()
  if (!done) throw new Error('浏览器未授权复制，请长按选择')
}
