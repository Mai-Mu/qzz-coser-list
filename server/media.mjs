import path from 'node:path'
import fs from 'node:fs'
import { rm, rename, open, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import sharp from 'sharp'
import exifr from 'exifr'
import { check, uid, fileAt, Problem } from './common.mjs'

const run = promisify(execFile)
// libvips can retain the WebP input handle on Windows even after toBuffer resolves.
sharp.cache(false)
const photos = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  jpe: 'jpeg',
  jfif: 'jpeg',
  png: 'png',
  webp: 'webp',
  heic: 'heic',
  heif: 'heif',
  avif: 'avif',
  tif: 'tiff',
  tiff: 'tiff',
  gif: 'gif',
}
const raw = new Set(
  'dng arw srf sr2 crw cr2 cr3 nef nrw raf rw2 rwl orf pef iiq 3fr erf x3f mos mrw dcr kdc raw mef srw'.split(
    ' '
  )
)
const videos = {
  mp4: 'mp4',
  mov: 'quicktime',
  m4v: 'mp4',
  mkv: 'x-matroska',
  webm: 'webm',
  avi: 'x-msvideo',
  mts: 'mp2t',
  m2ts: 'mp2t',
  '3gp': '3gpp',
  mpg: 'mpeg',
  mpeg: 'mpeg',
  wmv: 'x-ms-wmv',
}
const formats = new Set([...Object.keys(photos), ...Object.keys(videos), ...raw])
export const extensions = Array.from(formats)
  .map((x) => '.' + x)
  .join(',')
const maxBytes = 16 * 1024 ** 3
const sharpThumb = (input) =>
  sharp(input, { limitInputPixels: 130_000_000, failOn: 'error' })
    .rotate()
    .resize({ width: 800, height: 960, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 84, mozjpeg: true })
    .toBuffer()
async function thumbFor(input, ext, video) {
  if (!video) {
    try {
      return await sharpThumb(input)
    } catch {}
    if (raw.has(ext)) {
      try {
        const inner = await exifr.thumbnail(input)
        if (inner) return await sharpThumb(inner)
      } catch {}
      // Some RAWs contain a larger camera JPEG outside the EXIF thumbnail.
      const fh = await open(input, 'r')
      try {
        const buffer = Buffer.alloc(Math.min((await fh.stat()).size, 24 * 1024 * 1024))
        await fh.read(buffer, 0, buffer.length, 0)
        let start = -1,
          attempts = 0
        while ((start = buffer.indexOf(Buffer.from([255, 216, 255]), start + 1)) !== -1 && attempts++ < 10) {
          try {
            return await sharpThumb(buffer.subarray(start))
          } catch {}
        }
      } finally {
        await fh.close()
      }
    }
  }
  // Only a single thumbnail frame is extracted. Never generate playable copies.
  try {
    const { stdout } = await run(
      'ffmpeg',
      [
        '-nostdin',
        '-loglevel',
        'error',
        '-protocol_whitelist',
        'file',
        '-format_whitelist',
        'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,mpeg,mpegts,image2,jpeg_pipe,png_pipe,tiff_pipe,heif',
        '-threads',
        '2',
        '-i',
        input,
        '-an',
        '-sn',
        '-frames:v',
        '1',
        '-vf',
        'scale=800:960:force_original_aspect_ratio=decrease',
        '-c:v',
        'mjpeg',
        '-q:v',
        '4',
        '-f',
        'image2pipe',
        'pipe:1',
      ],
      { encoding: 'buffer', windowsHide: true, timeout: 25000, maxBuffer: 4 * 1024 ** 2 }
    )
    if (stdout.length) return stdout
  } catch {}
  return null
}
async function inspectFile(file, ext) {
  const handle = await open(file, 'r')
  let head
  try {
    head = (await handle.read(Buffer.alloc(96), 0, 96, 0)).buffer
  } finally {
    await handle.close()
  }
  const kind = head.toString('latin1')
  const imageOK =
    kind.startsWith('\xff\xd8\xff') ||
    kind.startsWith('\x89PNG\r\n') ||
    /^RIFF....WEBP/s.test(kind) ||
    /^GIF8[79]a/.test(kind)
  const iso = ['ftyp', 'moov', 'mdat', 'free', 'wide', 'skip'].includes(kind.slice(4, 8))
  const tiff = /^(II|MM)/.test(kind)
  if (raw.has(ext)) check(!/^(MZ|#!|<|PK\x03\x04|%PDF)/i.test(kind), '文件头与相机原片不符')
  else if (ext in videos)
    check(
      iso ||
        kind.startsWith('\x1aE\xdf\xa3') ||
        /^RIFF....AVI/s.test(kind) ||
        kind.startsWith('0&\xb2u') ||
        kind.startsWith('\x00\x00\x01') ||
        head[0] === 71 ||
        head[4] === 71,
      '视频文件格式与扩展名不符'
    )
  else if (['heic', 'heif', 'avif'].includes(ext)) check(iso, '图片格式与扩展名不符')
  else if (['tif', 'tiff'].includes(ext)) check(tiff, '图片格式与扩展名不符')
  else check(imageOK, '文件不是可识别的图片')
}

export async function ingest(catalog, draftId, req) {
  const draft = catalog.get('drafts', draftId)
  const requested = String(req.query.name || '')
    .replaceAll('\\', '/')
    .split('/')
    .pop()
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
  const ext = path.extname(requested).slice(1).toLowerCase()
  check(requested.length <= 500 && formats.has(ext), '请选择支持的照片、RAW 或视频文件')
  const video = Object.hasOwn(videos, ext)
  check(draft.fields.kind !== 'cover' || !video, '单独上传的封面请选择图片')
  const mime = video
    ? 'video/' + videos[ext]
    : raw.has(ext)
      ? 'application/octet-stream'
      : 'image/' + photos[ext]
  const name = requested.slice(0, 500),
    token = uid()
  const file = 'originals/' + token + '.' + ext,
    thumb = 'thumbs/' + token + '.jpg'
  const input = path.join(catalog.dir, 'incoming', token + '.' + ext)
  const target = fileAt(catalog.dir, file),
    preview = fileAt(catalog.dir, thumb)
  let size = 0
  check(Number(req.get('content-length') || 0) <= maxBytes, '单个文件超过 16 GB', 413)
  try {
    await pipeline(
      req,
      new Transform({
        transform(chunk, enc, done) {
          size += chunk.length
          if (size > maxBytes) return done(new Problem('单个文件超过 16 GB', 413))
          done(null, chunk)
        },
      }),
      fs.createWriteStream(input, { flags: 'wx' })
    )
    check(size > 0, '不能上传空文件')
    await inspectFile(input, ext)
    await rename(input, target)
    const image = await thumbFor(target, ext, video)
    if (!image && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext))
      throw new Problem('图片无法读取，请检查源文件是否损坏')
    if (image) await fs.promises.writeFile(preview, image, { flag: 'wx' })
    return catalog.tx(() =>
      catalog.receive(draftId, { name, file, thumb: image ? thumb : null, mime, video: +video, size })
    )
  } catch (e) {
    await Promise.allSettled([input, target, preview].map((p) => rm(p, { force: true })))
    throw e
  }
}
export async function openMedia(catalog, id) {
  const media = catalog.get('media', id)
  const file = fileAt(catalog.dir, media.file)
  check(formats.has(path.extname(file).slice(1)) && (await stat(file)).isFile(), '无法定位媒体文件')
  check(process.platform === 'win32', '此操作需要 Windows 电脑')
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'explorer.exe')
  await new Promise((resolve, reject) => {
    const child = spawn(exe, [file], { windowsHide: true, stdio: 'ignore', shell: false })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
