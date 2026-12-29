import {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  type Dispatch,
  type SetStateAction,
  type RefObject,
} from 'react'
import {
  ArrowUp,
  BookUser,
  CodeXml,
  FileText,
  GraduationCap,
  Image,
  Lightbulb,
  Link2,
  Mic,
  PenLine,
  Plus,
  SlidersHorizontal,
  Square,
  X,
  ChevronRight,
  Paperclip,
} from 'lucide-react'
import { type Message } from './storage'
import { memoryCommand } from './memory'
import type { ImageBrief } from './imageContext'
import { Dialog } from './dialogs'
import { imageLinks, withoutLinks, downloadImage, type ImageLink } from './imageLinks'
import { Attachment } from './attachment'
import { maxPictures, preparePicture, type PictureInput } from './images'
import { type Mode } from './providers'

const ideas = [
  { title: 'Create image', Icon: Image, color: '#9b71ca', prompts: [] },
  {
    title: 'Brainstorm',
    Icon: Lightbulb,
    color: '#d4962a',
    prompts: [
      'Suggest five creative weekend projects',
      'Help me name a new product',
      'Brainstorm gift ideas for someone who loves hiking',
    ],
  },
  {
    title: 'Write',
    Icon: PenLine,
    color: '#5588c6',
    prompts: [
      'Help me write a concise follow-up email',
      'Draft an outline for a blog post',
      'Make this paragraph clearer and friendlier',
    ],
  },
  {
    title: 'Code',
    Icon: CodeXml,
    color: '#38987f',
    prompts: [
      'Review my code for bugs',
      'Explain how this function works',
      'Help me build a small app from scratch',
    ],
  },
  {
    title: 'Learn',
    Icon: GraduationCap,
    color: '#d47756',
    prompts: [
      'Teach me something about the night sky',
      'Quiz me on world history, one question at a time',
      'Help me create a study plan',
    ],
  },
]

type Dictation = {
  start(): void
  stop(): void
  abort(): void
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onend: () => void
  onerror: (event: { error: string }) => void
}
type VoiceWindow = Window & {
  SpeechRecognition?: new () => Dictation
  webkitSpeechRecognition?: new () => Dictation
}
const voiceApi =
  (window as VoiceWindow).SpeechRecognition ?? (window as VoiceWindow).webkitSpeechRecognition

function Voice({ append, notice }: { append: (t: string) => void; notice: (t: string) => void }) {
  const [listening, setListening] = useState(false)
  const live = useRef<Dictation | null>(null)
  useEffect(
    () => () => {
      live.current?.abort()
    },
    [],
  )
  if (!voiceApi) return null
  function toggle() {
    if (live.current) {
      live.current.stop()
      return
    }
    try {
      const mic = new voiceApi!()
      live.current = mic
      mic.onend = () => {
        live.current = null
        setListening(false)
      }
      mic.onerror = (e) => {
        if (e.error !== 'aborted')
          notice('Dictation is unavailable. Check your browser and microphone access.')
      }
      mic.onresult = (e) => append(e.results[0][0].transcript)
      mic.start()
      setListening(true)
    } catch {
      live.current = null
      notice('Could not start dictation.')
    }
  }
  return (
    <button
      className={'icon voice ' + (listening ? 'recording' : '')}
      title="Dictate using browser speech recognition"
      aria-label={listening ? 'Stop dictation' : 'Dictate'}
      onClick={toggle}
    >
      <Mic />
    </button>
  )
}

export type Draft = {
  text: string
  file?: Message['file']
  pictures?: PictureInput[]
  textOnly?: boolean
  freshImage?: boolean
}
interface ComposerProps {
  input: RefObject<HTMLTextAreaElement | null>
  draft: Draft
  change: Dispatch<SetStateAction<Draft>>
  autoImage?: string
  brief?: ImageBrief
  busy: boolean
  mode: Mode
  setMode: (mode: Mode) => void
  send: () => void
  stop: () => void
  notice: (t: string) => void
  welcome: boolean
}
export function Composer({
  input,
  draft,
  change,
  autoImage,
  brief,
  busy,
  mode,
  setMode,
  send,
  stop,
  notice,
  welcome,
}: ComposerProps) {
  const [menu, setMenu] = useState(false)
  const [idea, setIdea] = useState<(typeof ideas)[number]>()
  const chooser = useRef<HTMLInputElement>(null)
  const area = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = input.current!
    el.style.height = '0'
    el.style.height = el.scrollHeight + 'px'
  }, [draft.text, input])
  useEffect(() => {
    function outside(e: Event) {
      if (!area.current?.contains(e.target as Node)) {
        setMenu(false)
        setIdea(undefined)
      }
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenu(false)
        setIdea(undefined)
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  const [pending, setPending] = useState(0)
  const alive = useRef(true)
  const processing = useRef(0)
  const queue = useRef(Promise.resolve())
  const image = mode === 'image'
  const pictures = draft.pictures ?? []
  const downloads = useRef(new AbortController())
  const [failed, setFailed] = useState<{ links: ImageLink[]; message: string }>()
  const [ignored, setIgnored] = useState<string[]>([])
  const [showURL, setShowURL] = useState(false)
  const [linkText, setLinkText] = useState('')
  const entry = imageLinks(linkText.trim())[0]
  const validEntry = entry?.address === linkText.trim()
  const remembering = memoryCommand(draft.text) !== undefined
  const candidates = remembering
    ? []
    : imageLinks(draft.text).filter((item) => !ignored.includes(item.address))
  const link = candidates[0]
  function attachLinks(links: ImageLink[], text?: string) {
    if (links.length + pictures.length + processing.current > maxPictures) {
      notice('Attach up to four images at a time.')
      return
    }
    if (text !== undefined) change((old) => ({ ...old, text }))
    setFailed(undefined)
    attach([], links)
  }
  function submit() {
    if (busy || pending || failed) return
    const links = candidates.filter((item) => item.direct)
    if (links.length) {
      attachLinks(links, withoutLinks(draft.text, links))
      return
    }
    send()
  }
  useEffect(() => {
    alive.current = true
    downloads.current = new AbortController()
    return () => {
      alive.current = false
      downloads.current.abort()
    }
  }, [])
  function attach(files: File[], links: ImageLink[] = []) {
    if (!files.length && !links.length) return
    const photos = files.filter((file) => file.type.startsWith('image/'))
    const docs = files.filter((file) => !file.type.startsWith('image/'))
    if (photos.length + pictures.length + processing.current > maxPictures)
      return notice('Attach up to four images at a time.')
    if (docs.length && image) return notice('Choose an image to use as a reference.')
    if (docs.length > 1) return notice('Choose one text file at a time.')
    const count = photos.length + links.length
    processing.current += count
    setPending((n) => n + 1)
    queue.current = queue.current
      .then(async () => {
        if (!alive.current) return
        let attachment: Message['file']
        if (docs.length) {
          const file = docs[0]
          if (file.size > 100000) throw new Error('Choose a text file smaller than 100 KB.')
          const content = await file.text()
          if (content.includes('\u0000') || content.includes('\ufffd') || !content.trim())
            throw new Error('Choose a nonempty UTF-8 text file.')
          attachment = { name: file.name, content }
        }
        const prepared: PictureInput[] = []
        for (const link of links) {
          const file = await downloadImage(link, downloads.current.signal)
          prepared.push(await preparePicture(file, file.name))
        }
        for (const file of photos) prepared.push(await preparePicture(file, file.name || 'Pasted image'))
        if (!alive.current) return
        change((old) => ({
          ...old,
          file: attachment ?? old.file,
          pictures: [...(old.pictures ?? []), ...prepared].slice(0, maxPictures),
        }))
        input.current?.focus()
      })
      .catch((e) => {
        if (!alive.current) return
        const message =
          e instanceof Error && !(e instanceof TypeError) ? e.message : 'Could not load attachment.'
        if (links.length) setFailed({ message, links })
        else notice(message)
      })
      .finally(() => {
        processing.current -= count
        if (alive.current) setPending((n) => n - 1)
      })
  }
  useEffect(() => {
    function pasted(event: ClipboardEvent) {
      if (
        event.defaultPrevented ||
        document.querySelector('dialog[open],.sidebar.drawer') ||
        (event.target instanceof HTMLElement &&
          event.target !== input.current &&
          event.target.closest('input,textarea,[contenteditable=true]'))
      )
        return
      const files = Array.from(event.clipboardData?.files ?? []).filter((f) =>
        f.type.startsWith('image/'),
      )
      if (!files.length) {
        for (const item of Array.from(event.clipboardData?.items ?? [])) {
          const file = item.type.startsWith('image/') ? item.getAsFile() : null
          if (file) files.push(file)
        }
      }
      if (files.length) {
        event.preventDefault()
        attach(files)
        return
      }
      const pasted = event.clipboardData?.getData('text/plain') ?? ''
      if (remembering || memoryCommand(pasted) !== undefined) return
      const links = imageLinks(pasted).filter((item) => item.direct)
      if (!links.length) return
      event.preventDefault()
      const textarea = input.current!
      const start = textarea.selectionStart,
        end = textarea.selectionEnd
      const prompt = withoutLinks(pasted, links)
      const next = prompt ? draft.text.slice(0, start) + prompt + draft.text.slice(end) : draft.text
      attachLinks(links, next)
    }
    document.addEventListener('paste', pasted)
    return () => document.removeEventListener('paste', pasted)
  })
  function choose(item: (typeof ideas)[number]) {
    setMenu(false)
    if (!item.prompts.length) {
      setIdea(undefined)
      setMode('image')
    } else setIdea(idea === item ? undefined : item)
  }
  return (
    <div ref={area} className={'compose-area ' + (welcome ? '' : 'docked')}>
      <div
        className="composer"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault()
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault()
            attach(Array.from(e.dataTransfer.files))
          }
        }}
      >
        {brief?.contextual && !pending && (
          <div className="image-context row">
            {brief.inherited.map((picture, i) => (
              <Attachment key={i} picture={picture} />
            ))}
            <span>
              {brief.inherited.length
                ? brief.inherited.length === 1
                  ? 'Using previous image'
                  : 'Using previous images'
                : 'Using recent chat'}
            </span>
            <button
              type="button"
              className="icon"
              title="Start without previous context"
              aria-label="Start without previous context"
              onClick={() => change({ ...draft, freshImage: true })}
            >
              <X size={14} />
            </button>
          </div>
        )}
        {(pictures.length > 0 || pending > 0) && (
          <div className="picture-strip">
            {pictures.map((picture, i) => (
              <Attachment
                key={i}
                picture={picture}
                remove={() => change({ ...draft, pictures: pictures.filter((_, index) => index !== i) })}
              />
            ))}
            {pending > 0 && (
              <span className="muted" role="status">
                Preparing images…
              </span>
            )}
          </div>
        )}
        {failed && (
          <div className="link-error row">
            <span role="alert">{failed.message}</span>
            <button type="button" onClick={() => attachLinks(failed.links)}>
              Retry
            </button>
            <button
              type="button"
              aria-label="Dismiss image error"
              className="icon"
              onClick={() => setFailed(undefined)}
            >
              <X />
            </button>
          </div>
        )}
        {link && !failed && (
          <div className="link-action row">
            <button
              type="button"
              className="row"
              onClick={() => attachLinks([link], withoutLinks(draft.text, [link]))}
            >
              <Link2 size={16} /> Attach as image <span>{link.host}</span>
            </button>
            <button
              aria-label="Keep link as text"
              title="Keep link as text"
              className="icon"
              onClick={() => setIgnored([...ignored, link.address])}
            >
              <X />
            </button>
          </div>
        )}
        {draft.file && !image && (
          <div className="row attachment">
            <FileText size={17} />
            <span>{draft.file.name}</span>
            <button aria-label="Remove file" onClick={() => change({ ...draft, file: undefined })}>
              <X size={15} />
            </button>
          </div>
        )}
        <textarea
          ref={input}
          aria-label="Message"
          rows={1}
          maxLength={image ? 16000 : 60000}
          placeholder={
            image
              ? pictures.length
                ? 'Describe the changes you want…'
                : 'Describe the image you want to create…'
              : pictures.length
                ? 'Ask about the image or describe an edit…'
                : 'Ask anything…'
          }
          value={draft.text}
          onChange={(e) => {
            const text = e.target.value
            if (ignored.length) setIgnored(ignored.filter((address) => text.includes(address)))
            change((old) => ({
              ...old,
              text,
              textOnly: !!text && old.textOnly,
              freshImage: !!text && old.freshImage,
            }))
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
        />
        <div className="row toolbar">
          <input
            hidden
            ref={chooser}
            type="file"
            multiple
            onChange={(e) => {
              attach(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
            accept={
              'image/png,image/jpeg,image/webp,image/gif,image/bmp' +
              (image
                ? ''
                : ',.txt,.csv,.md,.json,.js,.ts,.tsx,.jsx,.py,.xml,.css,.html,.yaml,.yml,.sql,text/*')
            }
          />
          <button
            className="attach icon"
            title={image ? 'Attach reference images' : 'Attach images or a text file'}
            aria-label={image ? 'Attach reference images' : 'Attach images or a text file'}
            onClick={() => chooser.current?.click()}
          >
            <Plus />
          </button>
          {!image && !autoImage && (
            <>
              <button
                className="tools row"
                aria-expanded={menu}
                onClick={() => {
                  setMenu(!menu)
                  setIdea(undefined)
                }}
              >
                <SlidersHorizontal size={17} /> Tools
              </button>
              {(!welcome || pictures.length > 0) && (
                <button
                  className="tools row create-inline"
                  title="Create image"
                  aria-label="Create image"
                  onClick={() => choose(ideas[0])}
                >
                  <Image size={17} />
                  <span>
                    <span className="create-label">Create </span>image
                  </span>
                </button>
              )}
            </>
          )}
          {(image || autoImage) && (
            <button
              className="image-pill row"
              title="Switch back to chat"
              aria-label="Switch back to chat"
              onClick={() => {
                if (autoImage) change({ ...draft, textOnly: true })
                else setMode('chat')
              }}
            >
              <Image size={17} />
              <span>{autoImage ?? (pictures.length ? 'Edit image' : 'Create image')}</span>
              <X size={15} />
            </button>
          )}
          <div className="spacer" />
          {!busy && (
            <Voice
              append={(text) => change({ ...draft, text: (draft.text + ' ' + text).trim() })}
              notice={notice}
            />
          )}
          {busy ? (
            <button className="send icon" aria-label="Stop generating" onClick={stop}>
              <Square fill="currentColor" size={15} />
            </button>
          ) : (
            <button
              className="send icon"
              disabled={pending > 0 || !!failed}
              aria-label={
                remembering ? 'Review memory' : image || autoImage ? 'Generate image' : 'Send message'
              }
              title={remembering ? 'Review memory' : undefined}
              onClick={submit}
            >
              {remembering ? <BookUser size={19} /> : <ArrowUp size={22} strokeWidth={2.4} />}
            </button>
          )}
        </div>
        {menu && (
          <div className="tools-popup popup">
            <button
              onClick={() => {
                setMenu(false)
                chooser.current?.click()
              }}
            >
              <Paperclip />
              Attach images or text
            </button>
            <button
              onClick={() => {
                setMenu(false)
                setLinkText('')
                setShowURL(true)
              }}
            >
              <Link2 />
              Image from URL
            </button>
            {ideas.map((item) => (
              <button key={item.title} onClick={() => choose(item)}>
                <item.Icon color={item.color} />
                {item.title}
                <span className="spacer" />
                {!!item.prompts.length && <ChevronRight />}
              </button>
            ))}
          </div>
        )}
        {idea && (
          <div className="idea-popup popup">
            <strong className="row">
              <idea.Icon size={17} color={idea.color} />
              {idea.title}
              <span className="spacer" />
              <button className="icon" aria-label="Close ideas" onClick={() => setIdea(undefined)}>
                <X />
              </button>
            </strong>
            {idea.prompts.map((text) => (
              <button
                key={text}
                onClick={() => {
                  change({ ...draft, text: draft.text ? draft.text + '\n' + text : text })
                  setIdea(undefined)
                  input.current?.focus()
                }}
              >
                {text}
              </button>
            ))}
          </div>
        )}
      </div>
      {showURL && (
        <Dialog title="Image from URL" close={() => setShowURL(false)}>
          <form
            className="url-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!validEntry) return
              setShowURL(false)
              setLinkText('')
              attachLinks([entry])
            }}
          >
            <p className="muted">
              Use a direct HTTPS link to a public image up to 25 MB. Folio downloads it without signing
              in.
            </p>
            <input
              data-focus
              aria-label="Image URL"
              type="url"
              placeholder="https://example.com/photo.jpg"
              autoComplete="off"
              required
              value={linkText}
              onChange={(event) => setLinkText(event.target.value)}
            />
            {linkText.trim() && !validEntry && (
              <p role="alert">Enter a single HTTPS address without login details.</p>
            )}
            <button type="submit" className="primary" disabled={!validEntry}>
              Attach image
            </button>
          </form>
        </Dialog>
      )}
      {welcome && !image && !pictures.length && (
        <div className="suggestions">
          {ideas.map((item) => (
            <button key={item.title} onClick={() => choose(item)}>
              <item.Icon size={17} strokeWidth={2} color={item.color} />
              {item.title}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
