import fs from 'node:fs'
import path from 'node:path'
import { once } from 'node:events'
import sharp from 'sharp'
import { makeApp, project } from '../server/app.mjs'

export async function fixture(lan = false) {
  const root = fs.mkdtempSync(path.join(project, '.test-run-'))
  const { app, storage } = makeApp({ data: root, lan, quiet: true })
  const server = app.listen(0, lan ? '0.0.0.0' : '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  async function request(route, body, file, base = url, expect = 200) {
    const options =
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: {
              'content-type': file ? 'application/octet-stream' : 'application/json',
              'x-coser': '1',
            },
            body: file || JSON.stringify(body),
          }
    const response = await fetch(base + '/api/' + route, options)
    const data = await response.json()
    if (response.status !== expect)
      throw new Error(route + ' ' + response.status + ' ≠ ' + expect + ' ' + JSON.stringify(data))
    return data
  }
  const jpeg = await sharp({ create: { width: 100, height: 120, channels: 3, background: '#167bad' } })
    .jpeg()
    .toBuffer()
  async function upload(draft, name = '现场照片.jpg', file = jpeg) {
    return request('upload/' + draft.id + '?name=' + encodeURIComponent(name), {}, file)
  }
  async function take(personId, props = {}) {
    const draft = await request('draft', { fields: { personId } })
    const media = await upload(draft)
    const shot = await request('shot', { personId, draftId: draft.id, ...props })
    return { media, shot }
  }
  async function close() {
    await new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
    storage.catalog.close()
    if (path.dirname(root) === project && path.basename(root).startsWith('.test-run-'))
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 })
  }
  return { url, root, storage, server, request, close, jpeg, upload, take }
}
