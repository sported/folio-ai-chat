import { memo, useRef, useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import { Image, Check, Copy, RotateCcw, FileText, KeyRound } from 'lucide-react'
import { type Artwork, type Chat, type Message } from './storage'
import { Attachment } from './attachment'
import { imageTarget } from './images'
import { label, type Model } from './providers'
import { Logo } from './dialogs'
import { Picture } from './library'

function CopyButton({ text }: { text: string }) {
  const [result, setResult] = useState('')
  return (
    <button
      type="button"
      className="copy icon"
      title={result || 'Copy'}
      aria-label="Copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setResult('Copied')
        } catch {
          setResult('Select text to copy')
        }
        setTimeout(() => setResult(''), 1700)
      }}
    >
      {result === 'Copied' ? <Check /> : <Copy />}
      {result && <small>{result}</small>}
    </button>
  )
}
const ResponseText = memo(({ text }: { text: string }) => (
  <div className="markdown">
    <Markdown
      remarkPlugins={[gfm]}
      components={{
        a: ({ href, children }) => (
          <a href={href} rel="noreferrer" target="_blank">
            {children}
          </a>
        ),
        img: ({ alt }) => <span>{alt}</span>,
        pre: ({ children }) => <pre>{children}</pre>,
      }}
    >
      {text}
    </Markdown>
    <CopyButton text={text} />
  </div>
))

function UserMessage({ message: m }: { message: Message }) {
  return (
    <div className="user-msg">
      {!!m.pictures?.length && (
        <div className="picture-strip">
          {m.pictures.map((picture, i) => (
            <Attachment key={i} picture={picture} />
          ))}
        </div>
      )}
      {m.file && (
        <div className="row">
          <FileText size={16} />
          {m.file.name}
        </div>
      )}
      {m.content}
    </div>
  )
}
export function Transcript({
  chat,
  images,
  busy,
  view,
  retry,
  renderImage,
  imageModel,
  keys,
}: {
  chat: Chat
  images: Artwork[]
  busy: boolean
  view: (image: Artwork) => void
  retry: () => void
  renderImage: (proposal: Message, pictures: Message['pictures']) => void
  imageModel: Model
  keys: () => void
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  useEffect(() => {
    const el = scroll.current!
    const follow = () => {
      if (stick.current) el.scrollTop = el.scrollHeight
    }
    const observer = new ResizeObserver(follow)
    observer.observe(el.firstElementChild!)
    follow()
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (busy) stick.current = true
  }, [busy])
  return (
    <div
      className="transcript"
      ref={scroll}
      onScroll={(e) => {
        const el = e.currentTarget
        stick.current = el.scrollHeight - el.clientHeight - el.scrollTop < 80
      }}
    >
      <div className="thread">
        {chat.messages.map((m, i) => {
          if (m.role === 'user') return <UserMessage key={i} message={m} />
          const image = m.imageId ? images.find((img) => img.id === m.imageId) : undefined
          return (
            <div className="assistant" key={i}>
              <div className="row byline">
                <Logo id={m.model.provider} />
                {label(m.model)}
              </div>
              {m.content && <ResponseText text={m.content} />}
              {m.imagePrompt && !m.error && (
                <div className="image-proposal">
                  <p>{m.imagePrompt}</p>
                  <button
                    className="row"
                    disabled={busy}
                    onClick={() => renderImage(m, chat.messages[i - 1]?.pictures)}
                  >
                    <Image size={17} /> Generate with {label(imageTarget(m.model, imageModel)!)}
                  </button>
                </div>
              )}
              {m.imageId &&
                (image ? <Picture image={image} view={view} /> : <p className="muted">Image removed</p>)}
              {m.error && (
                <div className="reply-error">
                  <p>{m.error}</p>
                  {i === chat.messages.length - 1 && !busy && (
                    <div className="row">
                      <button onClick={retry}>
                        <RotateCcw /> Try again
                      </button>
                      <button onClick={keys}>
                        <KeyRound /> API keys
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
        {busy && chat.messages.at(-1)?.role === 'user' && (
          <div className="row waiting" role="status">
            <Logo id={chat.model.provider} />
            {chat.messages.at(-1)?.model.mode === 'image' ? 'Creating image' : 'Thinking'}
            <span>•••</span>
          </div>
        )}
      </div>
    </div>
  )
}
