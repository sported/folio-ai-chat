import { createHash, timingSafeEqual } from 'node:crypto'

function digest(value) {
  return createHash('sha256').update(value).digest()
}

// Run before serving any content or reading a provider key or request body.
export function requireLogin(authorization) {
  const password = process.env.FOLIO_PASSWORD
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization' }
  if (!password?.trim()) {
    return Response.json({ error: 'Folio sign-in is not configured.' }, { status: 503, headers })
  }

  const token = /^Basic +(\S+)$/i.exec(authorization ?? '')?.[1]
  if (token) {
    const expected = Buffer.from('folio:' + password, 'utf8').toString('base64')
    if (timingSafeEqual(digest(token), digest(expected))) return null
  }

  return Response.json(
    { error: 'Sign in to Folio to continue.' },
    {
      status: 401,
      headers: { ...headers, 'WWW-Authenticate': 'Basic realm="Folio", charset="UTF-8"' },
    },
  )
}
