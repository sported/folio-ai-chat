import dns from 'node:dns/promises'
import https from 'node:https'
import { isIP } from 'node:net'
import { imageSize } from 'image-size'
import ipaddr from 'ipaddr.js'
import { requireLogin } from '../server/auth.js'

const maxBytes = 25_000_000
const mimeTypes = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
  ['bmp', 'image/bmp'],
])
const invalidLink = 'Use a public HTTPS link directly to an image.'
const invalidImage = 'This link did not return a supported image. Try copying the image itself.'
const tooLarge = 'Choose an image up to 25 MB and 50 megapixels.'
const responseHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
}

function error(message, status = 400) {
  return Response.json({ error: message }, { status, headers: responseHeaders })
}

function publicAddress({ address }) {
  const parsed = ipaddr.parse(address)
  return (
    parsed.range() === 'unicast' && (parsed.kind() === 'ipv4' || parsed.match(ipaddr.parse('2000::'), 3))
  )
}

function getImage(url, address, signal) {
  // Connect to the address we checked, keeping the hostname for TLS and Host.
  // Use a fresh socket and never copy user headers, cookies, or credentials.
  return new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          agent: false,
          signal,
          family: address.family,
          autoSelectFamily: false,
          lookup: (_host, _options, callback) => callback(null, address.address, address.family),
          headers: {
            Accept: [...mimeTypes.values()].join(', '),
            'Accept-Encoding': 'identity',
            'User-Agent': 'Folio-Image-Import/1.0',
          },
        },
        resolve,
      )
      .on('error', reject)
  })
}

async function readImage(response) {
  const mime = response.headers['content-type']?.split(';')[0].trim().toLowerCase()
  if (![...mimeTypes.values(), 'image/jpg', 'image/x-ms-bmp', 'application/octet-stream'].includes(mime))
    return error(invalidImage, 415)
  if (Number(response.headers['content-length']) > maxBytes) return error(tooLarge, 413)
  let size = 0
  const chunks = []
  for await (const part of response) {
    size += part.length
    if (size > maxBytes) return error(tooLarge, 413)
    chunks.push(part)
  }
  const bytes = Buffer.concat(chunks, size)
  let info
  try {
    info = imageSize(bytes)
  } catch {
    return error(invalidImage, 415)
  }
  const type = mimeTypes.get(info.type)
  if (!type || !info.width || !info.height) return error(invalidImage, 415)
  if (info.width * info.height > 50_000_000) return error(tooLarge, 413)
  // Stream validated bytes to stay within Vercel's buffered response limit.
  return new Response(new Blob([bytes]).stream(), {
    headers: { ...responseHeaders, 'Content-Type': type },
  })
}

async function download(url, signal) {
  for (let redirects = 0; redirects <= 3; redirects++) {
    const host = url.hostname.replace(/\.$/, '')
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      url.href.length > 8192 ||
      !host.includes('.') ||
      isIP(host) ||
      /\.(?:localhost|local|internal|home|lan|onion)$/.test(host)
    )
      return error(invalidLink)
    const addresses = await dns.lookup(host, { all: true })
    if (!addresses.length || !addresses.every(publicAddress)) return error(invalidLink)
    signal.throwIfAborted()
    const response = await getImage(url, addresses.find((a) => a.family === 4) ?? addresses[0], signal)
    try {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
        // Each redirect goes through URL validation, resolution and address pinning again.
        url = new URL(response.headers.location, url)
        continue
      }
      if (response.statusCode !== 200)
        return error(
          'The image host refused the download or the link expired. Try pasting the image instead.',
          422,
        )
      return await readImage(response)
    } finally {
      response.destroy()
    }
  }
  return error('Too many redirects. Copy the final image address.')
}

export default {
  async fetch(request) {
    const denied = requireLogin(request.headers.get('authorization'))
    if (denied) return denied
    if (request.method !== 'POST') return error('Use POST.', 405)
    const headers = request.headers
    const site = headers.get('sec-fetch-site')
    if (site && site !== 'same-origin') return error('Use Folio to attach an image.', 403)
    if (headers.get('content-type')?.split(';')[0] !== 'application/json')
      return error('Expected JSON.', 415)
    if (Number(headers.get('content-length')) > 16384) return error(invalidLink, 413)
    const data = await request.json().catch(() => null)
    if (
      typeof data?.url !== 'string' ||
      data.url.length > 8192 ||
      !/^https:\/\//i.test(data.url) ||
      !URL.canParse(data.url)
    )
      return error(invalidLink)
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)])
    try {
      return await download(new URL(data.url), signal)
    } catch {
      if (signal.aborted)
        return error('Download timed out. Try a smaller image or paste it directly.', 504)
      return error('Could not download the image. Check the link or paste the image directly.', 422)
    }
  },
}
