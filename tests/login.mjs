import { randomBytes } from 'node:crypto'

process.env.FOLIO_PASSWORD = randomBytes(24).toString('base64url')
export const authorization =
  'Basic ' + Buffer.from('folio:' + process.env.FOLIO_PASSWORD).toString('base64')
