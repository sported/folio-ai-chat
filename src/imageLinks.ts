import { maxPictures } from './images'

export type ImageLink = { address: string; host: string; direct: boolean }

export function imageLinks(text: string) {
  const links: ImageLink[] = []
  for (const match of text.matchAll(/https:\/\/[^\s<>"`]+/gi)) {
    const address = match[0]
      .replace(/[.,!;]+$/, '')
      .replace(/\)$/, (end) => (match[0].includes('(') ? end : ''))
    if (address.length > 8192 || !URL.canParse(address)) continue
    const url = new URL(address)
    if (url.username || url.password || url.port) continue
    const format = url.searchParams.get('format') ?? url.searchParams.get('fm') ?? ''
    const direct =
      /\.(png|jpe?g|webp|gif|bmp)$/i.test(url.pathname) || /^(png|jpe?g|webp|gif|bmp)$/i.test(format)
    links.push({ address, host: url.hostname, direct })
    if (links.length > maxPictures) break
  }
  return links
}

export function withoutLinks(text: string, links: ImageLink[]) {
  for (const link of links) text = text.replace(link.address, '')
  return text.trim()
}

export async function downloadImage(link: ImageLink, signal: AbortSignal) {
  const url = new URL(link.address)
  url.hash = ''
  const res = await fetch('/api/image-url', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url.href }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new Error(data?.error ?? 'Could not attach this image. Try pasting the image itself.')
  }
  const blob = await res.blob()
  if (!blob.type.startsWith('image/')) throw new Error('This link did not return an image.')
  return new File([blob], 'Image from ' + link.host, { type: blob.type })
}
