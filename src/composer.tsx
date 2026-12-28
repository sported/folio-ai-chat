import { useState, useRef, useEffect, useLayoutEffect, type RefObject } from 'react'
import {
  ArrowUp,
  CodeXml,
  FileText,
  GraduationCap,
  Image,
  Lightbulb,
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

export type Draft = { text: string; file?: Message['file'] }
interface ComposerProps {
  input: RefObject<HTMLTextAreaElement | null>
  draft: Draft
  change: (d: Draft) => void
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
  async function attach(file: File) {
    if (file.size > 100000) return notice('Choose a text file smaller than 100 KB.')
    try {
      const content = await file.text()
      if (content.includes('\u0000') || content.includes('\ufffd') || !content.trim())
        return notice('Choose a nonempty UTF-8 text file.')
      change({ text: input.current?.value ?? '', file: { name: file.name, content } })
      input.current?.focus()
    } catch {
      notice('Could not read this file.')
    }
  }
  function choose(item: (typeof ideas)[number]) {
    setMenu(false)
    if (!item.prompts.length) {
      setIdea(undefined)
      setMode('image')
    } else setIdea(idea === item ? undefined : item)
  }
  const image = mode === 'image'
  return (
    <div ref={area} className={'compose-area ' + (welcome ? '' : 'docked')}>
      <div className="composer">
        {draft.file && !image && (
          <div className="row attachment">
            <FileText size={17} />
            <span>{draft.file.name}</span>
            <button aria-label="Remove file" onClick={() => change({ text: draft.text })}>
              <X size={15} />
            </button>
          </div>
        )}
        <textarea
          ref={input}
          aria-label="Message"
          rows={1}
          maxLength={image ? 16000 : 60000}
          placeholder={image ? 'Describe the image you want to create…' : 'Ask anything…'}
          value={draft.text}
          onChange={(e) => change({ ...draft, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!busy) send()
            }
          }}
        />
        <div className="row toolbar">
          {!image && (
            <>
              <input
                hidden
                ref={chooser}
                type="file"
                onChange={(e) => {
                  if (e.target.files?.[0]) attach(e.target.files[0])
                  e.target.value = ''
                }}
                accept=".txt,.csv,.md,.json,.js,.ts,.tsx,.jsx,.py,.xml,.css,.html,.yaml,.yml,.sql,text/*"
              />
              <button
                className="attach icon"
                title="Attach a text or code file"
                aria-label="Attach a text file"
                onClick={() => chooser.current?.click()}
              >
                <Plus />
              </button>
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
            </>
          )}
          {image && (
            <button
              className="image-pill row"
              title="Switch back to chat"
              onClick={() => setMode('chat')}
            >
              <Image size={17} /> Create image <X size={15} />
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
              aria-label={image ? 'Generate image' : 'Send message'}
              onClick={send}
            >
              <ArrowUp size={22} strokeWidth={2.4} />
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
              Attach text file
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
      {welcome && !image && (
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
