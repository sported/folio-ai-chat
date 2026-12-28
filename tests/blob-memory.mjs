import { randomUUID } from 'node:crypto'
import { BlobPreconditionFailedError } from '@vercel/blob'
import { workspaceHandler } from '../api/workspace.js'

// Exercise the actual handler in tests without reading or modifying the deployed account.
export function memoryWorkspace() {
  const files = new Map()
  const storage = {
    BlobPreconditionFailedError,
    async get(path, options) {
      if (
        options.access !== 'private' ||
        options.useCache !== false ||
        options.headers?.['Accept-Encoding'] !== 'identity'
      )
        throw Error('Invalid read')
      const entry = files.get(path)
      return entry ? { stream: new Response(entry.data).body, blob: entry } : null
    },
    async put(path, data, options) {
      if (options.access !== 'private') throw Error('Invalid write')
      const entry = files.get(path)
      if ((entry && !options.allowOverwrite) || (options.ifMatch && options.ifMatch !== entry?.etag))
        throw new BlobPreconditionFailedError()
      files.set(path, { data, etag: randomUUID(), contentType: options.contentType })
    },
    async del(paths) {
      for (const path of paths) files.delete(path)
    },
  }
  return { files, storage, handler: workspaceHandler(storage) }
}
