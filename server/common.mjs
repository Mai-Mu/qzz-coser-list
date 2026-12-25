import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const uid = () => randomUUID()
export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export function check(condition, message, status) {
  if (!condition) throw new Problem(message, status)
}
export function clean(value, limit = 160) {
  if (value == null) return ''
  check(
    typeof value === 'string' && value.trim().length <= limit,
    '内容过长或类型错误，最多 ' + limit + ' 个字符'
  )
  return value.trim()
}
export function day(value) {
  const d = clean(value, 10)
  if (!d) return ''
  check(
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d,
    '请输入有效日期'
  )
  return d
}
export function checkId(id) {
  check(typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id), '无效编号')
  return id
}
export function fileAt(root, relative) {
  check(
    typeof relative === 'string' &&
      /^(?:catalog\.sqlite|(?:originals|thumbs)\/[a-f0-9-]{36}\.[a-z0-9]{1,8})$/.test(relative),
    '无效的库内文件路径'
  )
  return path.resolve(root, relative)
}
export function crop(input) {
  const number = (n, min, max, fallback) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback
  return {
    x: number(input?.x, 0, 100, 50),
    y: number(input?.y, 0, 100, 50),
    zoom: number(input?.zoom, 1, 3, 1),
  }
}
export const uniq = (a) => [...new Set(a.filter(Boolean))]
export function profile(obj = {}, old = null) {
  const cn = clean(obj.cn, 80)
  check(cn || (!old?.num && obj.temporary === true), '正式档案请填写 CN')
  check(Array.isArray(obj.socials ?? []) && Array.isArray(obj.aliases ?? []), '社交资料或别名格式错误')
  const socials = (obj.socials || [])
    .map((item) => {
      const platform = clean(item.platform, 50),
        account = clean(item.account, 180)
      let link = clean(item.link, 1800)
      if (!platform && !account && !link) return null
      check(platform && (account || link), '社交资料需要填写平台，并提供账号或主页链接')
      if (link) {
        if (!/^[a-zA-Z][\w+.-]*:/.test(link)) link = 'https://' + link
        check(
          /^https?:\/\/[^/\s]/i.test(link) && URL.canParse(link) && !new URL(link).username,
          '主页须为可访问的 http 或 https 链接'
        )
      }
      return { platform, account, link }
    })
    .filter(Boolean)
  const aliases = uniq((obj.aliases || []).map((x) => clean(x, 80))).filter((a) => a !== cn)
  check(socials.length <= 200 && aliases.length <= 200, '社交资料或别名过多')
  return { cn, label: clean(obj.label, 80), aliases, socials, note: clean(obj.note, 20000) }
}
export function checkRev(row, input) {
  if (input?.rev != null) check(row.rev === input.rev, '其他设备已更新这条资料，请重新打开再编辑', 409)
}
