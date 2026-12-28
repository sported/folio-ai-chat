import * as blob from '@vercel/blob'
import { ZodError } from 'zod'
import { randomUUID } from 'node:crypto'
import { requireLogin } from '../server/auth.js'
import { connectedProviders } from '../server/providers.js'
import {
  invalid,
  mediaPath,
  part,
  partPath,
  readOptions,
  snapshot,
  update,
  WorkspaceError,
  writeOptions,
} from '../server/workspace.js'

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
}
const json = (value, status = 200) => Response.json(value, { status, headers })
const tooLarge = () => new WorkspaceError(413, 'This chat is too large to save. Start a new chat.')
const partSize = 3_500_000
const maxParts = 24

// Split large images and history imports across requests below Vercel's body limit.
// Temporary parts expire even if the browser closes before the final request.
async function readMutation(storage, request) {
  const bytes = await request.arrayBuffer()
  if (bytes.byteLength > partSize) throw tooLarge()
  const body = JSON.parse(new TextDecoder().decode(bytes))
  if (!body?.parts) return body
  if (!Array.isArray(body.parts) || !body.parts.length || body.parts.length > maxParts) throw tooLarge()
  const paths = body.parts.map((id) => partPath(part.parse(id)))
  if (new Set(paths).size !== paths.length) throw invalid()
  const chunks = []
  for (const path of paths) {
    const file = await storage.get(path, readOptions)
    if (!file) throw invalid()
    chunks.push(Buffer.from(await new Response(file.stream).arrayBuffer()))
  }
  await storage.del(paths)
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

export function workspaceHandler(storage) {
  return async function handle(request) {
    const denied = requireLogin(request.headers.get('authorization'))
    if (denied) return denied
    const site = request.headers.get('sec-fetch-site')
    if (site && site !== 'same-origin')
      return json({ error: 'Open Folio to access the workspace.' }, 403)
    if (!storage) {
      if (!process.env.VERCEL && request.method === 'GET')
        return json({ cloud: false, providers: connectedProviders() })
      return json({ error: 'Connect a private Vercel Blob store to this project and redeploy.' }, 503)
    }
    try {
      const query = new URL(request.url).searchParams
      if (request.method === 'GET') {
        if (query.has('media')) {
          const file = await storage.get(mediaPath(part.parse(query.get('media'))), readOptions)
          if (!file) return json({ error: 'Image not found.' }, 404)
          return new Response(file.stream, {
            headers: { ...headers, 'Content-Type': file.blob.contentType },
          })
        }
        const { doc } = await snapshot(storage)
        const state = { cloud: true, providers: connectedProviders(), ...doc }
        return new Response(new Blob([JSON.stringify(state)]).stream(), {
          headers: { ...headers, 'Content-Type': 'application/json' },
        })
      }
      if (request.method !== 'POST') return json({ error: 'Use GET or POST.' }, 405)
      if (Number(request.headers.get('content-length')) > partSize) throw tooLarge()
      const type = request.headers.get('content-type')?.split(';')[0]
      if (query.has('part') && type === 'application/octet-stream') {
        const data = Buffer.from(await request.arrayBuffer())
        if (!data.length || data.length > partSize) throw tooLarge()
        const id = randomUUID()
        await storage.put(partPath(id), data, { ...writeOptions, contentType: type, ttlDays: 1 })
        return json({ id })
      }
      if (type !== 'application/json') return json({ error: 'Expected JSON.' }, 415)
      return json(await update(storage, await readMutation(storage, request)))
    } catch (error) {
      if (error instanceof WorkspaceError) return json({ error: error.message }, error.status)
      if (error instanceof ZodError || error instanceof SyntaxError)
        return json({ error: 'Invalid workspace data.' }, 400)
      return json({ error: 'Private storage is unavailable. Please try again.' }, 503)
    }
  }
}
export default {
  fetch: workspaceHandler(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID ? blob : null),
}
