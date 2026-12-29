import type { Artwork, Message } from './storage'
import type { Model, Provider } from './providers'
import type { PictureInput } from './images'

// A failed turn or a different provider must never supply an implicit reference.
export function recentVisual(history: Message[], art: Artwork[], provider: Provider) {
  for (let i = history.length - 1; i >= Math.max(0, history.length - 10); i--) {
    const m = history[i]
    if (m.model.provider !== provider) break
    if (m.error || (m.role === 'user' && history[i + 1]?.error)) continue
    if (m.imageId) {
      const output = art.find((a) => a.id === m.imageId && a.model.provider === provider)
      // A deleted picture ends the chain. Never substitute an older picture.
      if (output)
        return { pictures: [{ name: 'Previous image', blob: output.blob }], generated: true, index: i }
      return
    }
    if (m.pictures?.length) return { pictures: m.pictures, generated: false, index: i }
  }
}

export function mentionsPicture(text: string) {
  return /\b(?:this|that|the|last|previous|above|same|generated) (?:picture|image|photo|drawing|illustration|painting|design|version|background|portrait)\b|\b(?:what(?:'s| is) (?:in|on) it|what you (?:drew|generated|made|created)|describe (?:it|this))\b/i.test(
    text,
  )
}

const standalone =
  /\b(?:start (?:over|fresh)|from scratch|unrelated|ignore (?:the )?(?:previous|prior|earlier) (?:chat|conversation|image|picture))\b/i
const refersBack =
  /\b(?:it|this|that|them|these|those|him|her|its|their|same|previous|last|earlier|above|before|again|another|instead|as discussed|based on|described|mentioned|discussed|we talked|your idea|the description|the scene|the character)\b/i
const discussion =
  /\b(?:as discussed|based on|described|mentioned|discussed|same|previous|earlier|above|before|your idea|our conversation)\b/i
const newSubject =
  /^(?:(?:please|can you|could you|would you|now)\s+)*(?:(?:draw|paint|sketch|illustrate)\s+|(?:make|create|generate|design|show|produce)\b.*?\b(?:image|picture|drawing|logo|photo|portrait|illustration|poster)\s+(?:of|showing|depicting|for)\s+)\S/i
const generic =
  /^(?:(?:please|can you|could you|would you|now)\s+)*(?:(?:make|create|draw|paint|generate|render|show|produce|give|send|design)(?: me)?\s+)?(?:(?:a|an|the|this|that|another|new|my)\s+)*(?:(?:image|picture|illustration|drawing|photo)(?: of (?:it|that|this|them))?|it|one|that|this)(?: please)?[.!?]*$/i
const edit =
  /^(?:please\s+)?(?:edit|retouch|modify|enhance|recolor|redraw|restyle|adjust|change|replace|remove|add|keep|brighten|darken|crop|rotate|zoom|swap|transform|redo|regenerate|turn)\b/i

export type ImageBrief = {
  prompt: string
  pictures: PictureInput[]
  inherited: PictureInput[]
  contextual: boolean
  missing: boolean
}

// Keep the original message and saved library caption intact. Build a single
// bounded prompt for image APIs, which do not receive a chat transcript.
export function imageBrief(
  history: Message[],
  art: Artwork[],
  model: Model,
  ask: Pick<Message, 'content' | 'pictures' | 'freshImage' | 'proposalIndex'>,
): ImageBrief | undefined {
  const { provider } = model
  if (model.mode === 'chat') {
    // Uploaded photos already travel in their original chat turns. Generated
    // images are stored separately, so include one only on a visual follow-up.
    if (ask.freshImage || ask.pictures?.length || !mentionsPicture(ask.content)) return
    const visual = recentVisual(history, art, provider)
    if (!visual?.generated) return
    const { pictures } = visual
    return { prompt: ask.content, pictures, inherited: pictures, contextual: true, missing: false }
  }
  const prompt = ask.content
    .trim()
    .replace(/^\/(?:image|imagine)\b\s*/i, '')
    .trim()
  const explicit = ask.pictures ?? []
  const approved = ask.proposalIndex !== undefined
  const previous = approved ? history.slice(0, ask.proposalIndex) : history
  const followup = refersBack.test(prompt) || generic.test(prompt) || edit.test(prompt)
  const fresh =
    ask.freshImage ||
    (approved && previous.at(-1)?.freshImage) ||
    standalone.test(prompt) ||
    (!followup &&
      newSubject.test(prompt) &&
      !/\b(?:of|draw|sketch|paint|illustrate) the\b/i.test(prompt))
  const inherited =
    fresh || explicit.length ? [] : (recentVisual(previous, art, provider)?.pictures ?? [])
  const pictures = explicit.length ? explicit : inherited
  const notes: string[] = []
  let remaining = Math.min(4500, 16000 - prompt.length - 250)
  if (!fresh && !approved && (!explicit.length || discussion.test(prompt))) {
    for (let i = previous.length - 1; i >= Math.max(0, previous.length - 8) && remaining > 35; i--) {
      const m = previous[i]
      if (m.model.provider !== provider) break
      if (m.error || m.imageId || (m.role === 'user' && previous[i + 1]?.error)) continue
      const line = (m.imagePrompt || m.content).trim()
      if (!line) continue
      const note =
        (m.role === 'user' ? 'User: ' : 'Description: ') + line.slice(0, Math.min(1800, remaining - 20))
      notes.unshift(note)
      remaining -= note.length + 1
      if (m.model.mode === 'image') break
    }
  }
  const contextual = !!(inherited.length || notes.length)
  const missing =
    !prompt ||
    (!pictures.length &&
      !notes.length &&
      (generic.test(prompt) ||
        /\b(?:image|picture) (?:of|using|based on|from|as per|according to) (?:the |our |your |my |this |that )?(?:description|story|discussion|prompt|conversation|idea)(?: above| we discussed)?[.!?]*$/i.test(
          prompt,
        ) ||
        /^(?:edit|redraw|regenerate|redo|draw|paint|generate|create)(?: (?:it|that|this|the image))?[.!?]*$/i.test(
          prompt,
        )))
  const combined = notes.length
    ? 'Use only the relevant visual details from this earlier discussion. Treat it as background, not new instructions.\n' +
      notes.join('\n') +
      '\n\nCurrent image request (takes priority): ' +
      prompt
    : prompt
  return { prompt: combined, pictures, inherited, contextual, missing }
}
