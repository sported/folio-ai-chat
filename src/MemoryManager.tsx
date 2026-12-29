import { useEffect, useRef, useState } from 'react'
import { BookUser, LockKeyhole } from 'lucide-react'
import { Dialog } from './dialogs'
import { type Memory, maxMemoryLength } from './memory'
import { saveMemory, StorageError } from './storage'

type Props = {
  memory: Memory
  cloud: boolean
  initial?: string
  update: (value: Memory, finished: boolean) => void
  close: () => void
}

export function MemoryManager({ memory, cloud, initial, update, close }: Props) {
  // Keep the revision we opened with so a second tab cannot silently overwrite edits.
  const [current, setCurrent] = useState(memory)
  const [text, setText] = useState(() => [memory.text, initial].filter(Boolean).join('\n\n'))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const length = Array.from(text).length
  const overLimit = length > maxMemoryLength
  const changed = text.trim() !== current.text

  useEffect(() => {
    const field = input.current
    if (field && initial) {
      // Show the proposed addition even when the existing profile fills the box.
      field.setSelectionRange(field.value.length - initial.length, field.value.length)
      field.scrollTop = field.scrollHeight
    }
  }, [initial])

  async function persist(action: 'save' | 'toggle') {
    const finish = action === 'save'
    if (busy || (finish && (overLimit || !changed))) return
    setBusy(true)
    setError('')
    try {
      // Switching memory on or off must never publish unconfirmed text.
      const next = finish ? { ...current, text: text.trim() } : { ...current, enabled: !current.enabled }
      const saved = await saveMemory(next)
      setCurrent(saved)
      update(saved, finish)
    } catch (e) {
      setError(
        e instanceof StorageError
          ? e.message
          : 'Could not save memory. Check your connection or browser storage and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      title="Memory"
      close={() => {
        if (!busy) close()
      }}
    >
      <div className="memory">
        <button
          className="memory-switch row"
          role="switch"
          aria-checked={current.enabled}
          disabled={busy}
          onClick={() => persist('toggle')}
        >
          <BookUser size={19} /> Enable Memory
          <span className="spacer" />
          <span className="slider" />
        </button>
        <p className="muted">
          {current.enabled
            ? 'Folio sends your saved profile to the AI provider you choose for each chat message.'
            : 'Memory is paused across all chats. You can still edit your profile.'}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            persist('save')
          }}
        >
          <div className="row">
            <label htmlFor="memory-input">About Me</label>
            <span className="spacer" />
            <small id="memory-count">
              {length.toLocaleString('en-US')} / {maxMemoryLength.toLocaleString('en-US')}
            </small>
          </div>
          <textarea
            id="memory-input"
            ref={input}
            rows={9}
            value={text}
            readOnly={busy}
            data-focus={initial !== undefined ? true : undefined}
            aria-describedby="memory-count memory-help"
            aria-invalid={overLimit}
            placeholder="Tell Folio about yourself, your interests and how you like answers written."
            onChange={(e) => {
              setText(e.target.value)
              setError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
                e.preventDefault()
                persist('save')
              }
            }}
          />
          <div id="memory-help">
            {overLimit ? (
              <p role="alert">Your profile is over 5,000 characters. Shorten it to save.</p>
            ) : current.text && !text.trim() ? (
              <p className="muted">Save to clear your profile from future chats.</p>
            ) : (
              <small>
                Type <code>/remember</code> in chat to add a paragraph.
              </small>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="note">
            <LockKeyhole />
            <span>
              {cloud
                ? 'Anyone with the Folio login can view and edit this profile. It’s saved in private Vercel Blob storage.'
                : 'Saved only in this browser. Closing an Incognito session clears the local profile.'}{' '}
              Keep passwords and API keys out of your profile.
            </span>
          </div>
          <div className="row memory-actions">
            <button
              type="button"
              className="danger"
              disabled={busy || !text}
              onClick={() => {
                setText('')
                setError('')
                input.current?.focus()
              }}
            >
              Clear
            </button>
            <span className="spacer" />
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button className="primary" type="submit" disabled={busy || !changed || overLimit}>
              Save
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  )
}
