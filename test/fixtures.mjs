// Synthetic media fixtures. No personal albums or downloaded samples are used.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const join = (...parts) => Buffer.concat(parts.map((s) => (typeof s === 'string' ? Buffer.from(s) : s)))
const b8 = (...n) => Buffer.from(n)
function b16(n) {
  const b = Buffer.alloc(2)
  b.writeUInt16BE(n)
  return b
}
function b32(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function box(type, ...fields) {
  const body = join(...fields)
  return join(b32(body.length + 8), type, body)
}
function full(type, ...fields) {
  return box(type, b32(0), ...fields)
}
// Wrap an FFmpeg HEVC intra frame as a primary hvc1 image in a HEIF file.
export function makeHeic(root) {
  const video = path.join(root, 'hevc-test.mp4')
  execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-nostdin',
      '-f',
      'lavfi',
      '-i',
      'color=c=green:s=128x96:r=1',
      '-frames:v',
      '1',
      '-an',
      '-c:v',
      'libx265',
      '-tag:v',
      'hvc1',
      '-x265-params',
      'pools=1:log-level=error',
      '-pix_fmt',
      'yuv420p',
      video,
    ],
    { windowsHide: true }
  )
  const source = fs.readFileSync(video)
  const chunk = (type) => {
    const start = source.indexOf(type) - 4
    if (start < 0) throw Error('Missing MP4 box ' + type)
    return source.subarray(start, start + source.readUInt32BE(start))
  }
  const mdat = chunk('mdat'),
    hvcC = chunk('hvcC')
  const ftyp = box('ftyp', 'heic', b32(0), 'mif1heic')
  const meta = (offset) =>
    full(
      'meta',
      full('hdlr', b32(0), 'pict', Buffer.alloc(13)),
      full('pitm', b16(1)),
      full('iloc', b8(0x44, 0), b16(1), b16(1), b16(0), b16(1), b32(offset), b32(mdat.length - 8)),
      full('iinf', b16(1), box('infe', b8(2, 0, 0, 0), b16(1), b16(0), 'hvc1', b8(0))),
      box(
        'iprp',
        box('ipco', full('ispe', b32(128), b32(96)), hvcC, full('pixi', b8(3, 8, 8, 8))),
        full('ipma', b32(1), b16(1), b8(3, 1, 0x82, 3))
      )
    )
  return join(ftyp, meta(ftyp.length + meta(0).length + 8), mdat)
}

// A small uncompressed CFA DNG, little endian, 16-bit RGGB mosaic.
export function makeDng() {
  const w = 128,
    h = 96
  const bytes = Buffer.alloc(w * h * 2)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) bytes.writeUInt16LE(1000 + x * 110 + y * 75, (y * w + x) * 2)
  const matrix = Buffer.alloc(72)
  for (let i = 0; i < 9; i++) {
    matrix.writeInt32LE(i % 4 === 0 ? 1 : 0, i * 8)
    matrix.writeInt32LE(1, i * 8 + 4)
  }
  const tags = [
    [254, 4, 1, 0],
    [256, 4, 1, w],
    [257, 4, 1, h],
    [258, 3, 1, 16],
    [259, 3, 1, 1],
    [262, 3, 1, 32803],
    [273, 4, 1, 0],
    [274, 3, 1, 1],
    [277, 3, 1, 1],
    [278, 4, 1, h],
    [279, 4, 1, bytes.length],
    [284, 3, 1, 1],
    [33421, 3, 2, b8(2, 0, 2, 0)],
    [33422, 1, 4, b8(0, 1, 1, 2)],
    [50706, 1, 4, b8(1, 4, 0, 0)],
    [50707, 1, 4, b8(1, 1, 0, 0)],
    [50708, 2, 14, Buffer.from('COSER-fixture\0')],
    [50714, 3, 1, 0],
    [50717, 4, 1, 65535],
    [50721, 10, 9, matrix],
    [50778, 3, 1, 21],
  ]
  const table = Buffer.alloc(8 + 2 + tags.length * 12 + 4)
  let offset = table.length
  const extra = []
  table.write('II')
  table.writeUInt16LE(42, 2)
  table.writeUInt32LE(8, 4)
  table.writeUInt16LE(tags.length, 8)
  for (const [i, [tag, type, count, value]] of tags.entries()) {
    const pos = 10 + 12 * i
    table.writeUInt16LE(tag, pos)
    table.writeUInt16LE(type, pos + 2)
    table.writeUInt32LE(count, pos + 4)
    if (typeof value === 'number') table.writeUInt32LE(value, pos + 8)
    else if (value.length <= 4) value.copy(table, pos + 8)
    else {
      table.writeUInt32LE(offset, pos + 8)
      offset += value.length
      extra.push(value)
    }
  }
  table.writeUInt32LE(offset, 10 + 6 * 12 + 8)
  return join(table, ...extra, bytes)
}
