import { firstModel, type Model, supports } from './providers'

export const maxPictures = 4
const maxBytes = 460_000 // Four base64 inputs plus text fit under Vercel's request limit.
export type RemoteMedia = { id: string; type: string }
export type Media = Blob | RemoteMedia
export type PictureInput = { name: string; blob: Media }

export function mediaURL(media: RemoteMedia) {
  return '/api/workspace?media=' + encodeURIComponent(media.id)
}

export async function dataURL(media: Media) {
  let blob: Blob
  if (media instanceof Blob) blob = media
  else {
    const response = await fetch(mediaURL(media), { cache: 'no-store', redirect: 'error' })
    if (!response.ok) throw new Error('Could not load the saved image. Refresh and try again.')
    blob = await response.blob()
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Could not load the attached image.'))
    reader.readAsDataURL(blob)
  })
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not prepare this image.'))),
      type,
      quality,
    ),
  )
}

// Decode locally and redraw to remove metadata, normalize orientation and limit size.
export async function preparePicture(file: Blob, name: string): Promise<PictureInput> {
  if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type))
    throw new Error('Choose a PNG, JPEG, WebP, GIF or BMP image.')
  if (file.size > 25_000_000) throw new Error('Choose an image smaller than 25 MB.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Could not read the image. Try a PNG or JPEG.')
  })
  const canvas = document.createElement('canvas')
  try {
    let scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height))
    for (let i = 0; i < 6; i++) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      const ctx = canvas.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      if (!i && file.type !== 'image/jpeg') {
        const png = await encode(canvas, 'image/png')
        if (png.size <= maxBytes) return { name, blob: png }
      }
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      const blob = await encode(canvas, 'image/jpeg', i === 0 ? 0.91 : 0.84)
      if (blob.size <= maxBytes) return { name, blob }
      scale *= Math.min(0.85, Math.sqrt(maxBytes / blob.size))
    }
    throw new Error('Image too large. Try cropping it before pasting.')
  } finally {
    bitmap.close()
  }
}

// Fast path for direct commands. Ambiguous requests stay with the chat model,
// which can propose an image action for review without automatically billing it.
const imageNoun =
  /^(?:images?|pictures?|pics?|photos?|photographs?|graphics?|wallpapers?|logos?|posters?|portraits?|illustrations?|drawings?|paintings?|sketches?|artwork|icons?|banners?|renders?|stickers?|avatars?|thumbnails?|mockups?)\b/
const descriptiveWords = new Set(
  'a an the me us my some one new another this beautiful detailed photorealistic photo-realistic realistic cinematic cool funny cute stylized 3d 2d digital watercolor cartoon ai square wide high-resolution custom landscape portrait anime abstract'.split(
    ' ',
  ),
)
export function asksForImage(text: string, hasPictures: boolean) {
  const q = text.trim().toLowerCase().replace(/\s+/g, ' ')
  if (/^\/(?:image|imagine) \S/.test(q)) return true
  const command = q
    .replace(/^(?:(?:hey |hi )?(?:grok|folio)[,!:]? )?(?:please )?/, '')
    .replace(/^(?:(?:can|would|could) you (?:please )?|i (?:want|need) you to )/, '')
  if (
    /\b(?:instructions?|prompts?|code|guide|tutorial|descriptions?|captions?|api|how to|steps|ideas?|html|css|javascript|svg)\b/.test(
      command,
    )
  )
    return false
  if (
    hasPictures &&
    /^(?:(?:edit|recolor|retouch|transform|modify|redesign|restyle|enhance|redraw)\b|(?:remove|change|replace) (?:the |this )?background\b|turn (?:this|these|it)\b.+\binto\b)/.test(
      command,
    )
  )
    return true
  if (
    /^(?:draw|paint|sketch) (?!a conclusion|conclusions?|attention|on |up |a comparison|a parallel|the line|me a list|from |an? outline)\S/.test(
      command,
    )
  )
    return true
  const request = command.match(
    /^(?:generate|make|create|design|produce|give|show|send|i want|i need) (.+)$/,
  )
  if (!request) return false
  const words = request[1].split(' ', 10)
  while (words.length > 1 && descriptiveWords.has(words[0]) && !imageNoun.test(words[0])) words.shift()
  const subject = words.join(' ')
  if (!imageNoun.test(subject)) return false
  if (/^(?:can|could|would) you /.test(q) && words.length === 1) return false
  return !/^(?:generation|generator|tool|editor|model|file|link|url|classifier|processing|recognition|gallery|website|search|upload|component|button|app|analysis|format|optimization|compression|pipeline|library|tag|viewer|carousel|grid|converter|resizer|captioning|dataset|detection)$/.test(
    words[1],
  )
}

export function imageTarget(model: Model, saved: Model) {
  if (!supports(model.provider, 'image')) return undefined
  return saved.provider === model.provider ? saved : firstModel('image', model.provider)
}
