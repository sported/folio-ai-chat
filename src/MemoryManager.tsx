import { useRef, useState } from 'react'
import { BookUser, Check, LockKeyhole, PenLine, Plus, Trash2 } from 'lucide-react'
import { Dialog } from './dialogs'
import { type Memory, maxMemories, maxMemoryLength } from './memory'
import { saveMemory, StorageError } from './storage'

type Props = {
  memory: Memory
  cloud: boolean
  initial?: string
  update: (value: Memory, added: boolean) => void
  close: () => void
}

export function MemoryManager({ memory, cloud, initial, update, close }: Props) {
  // Keep this editor tied to the revision it opened with, even when another
  // chat finishes saving while the user is editing a detail.
  const [current, setCurrent] = useState(memory)
  const [draftBeforeEdit, setDraftBeforeEdit] = useState('')
  const [text, setText] = useState(initial ?? '')
  const [editing, setEditing] = useState<number>()
  const [removing, setRemoving] = useState<number | 'all'>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const { items, enabled } = current
  const value = text.trim()
  const duplicate = items.some((item, i) => i !== editing && item.toLowerCase() === value.toLowerCase())
  const full = editing === undefined && items.length >= maxMemories
  const problem =
    text.length > maxMemoryLength
      ? 'Shorten this detail to ' + maxMemoryLength + ' characters.'
      : duplicate
        ? 'This detail is already saved.'
        : full
          ? 'Delete a detail before adding another.'
          : ''
  function edit(index?: number) {
    if (index !== undefined) setDraftBeforeEdit(text)
    setEditing(index)
    setRemoving(undefined)
    setStatus('')
    setError('')
    setText(index === undefined ? draftBeforeEdit : items[index])
    input.current?.focus()
  }
  async function persist(next: Memory, action: 'add' | 'edit' | 'delete' | 'toggle') {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const saved = await saveMemory(next)
      setCurrent(saved)
      setRemoving(undefined)
      if (action === 'edit' || action === 'add') {
        setEditing(undefined)
        setText(action === 'edit' ? draftBeforeEdit : '')
      }
      setStatus(
        action === 'add'
          ? 'Memory saved.'
          : action === 'edit'
            ? 'Memory updated.'
            : action === 'delete'
              ? 'Memory deleted.'
              : saved.enabled
                ? 'Memory is on.'
                : 'Memory paused.',
      )
      update(saved, action === 'add')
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
  function submit() {
    if (!value || busy || problem) return
    const revised =
      editing === undefined ? [value, ...items] : items.map((item, i) => (i === editing ? value : item))
    persist({ ...current, items: revised }, editing === undefined ? 'add' : 'edit')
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
          aria-checked={enabled}
          aria-label="Use memory in chats"
          disabled={busy}
          onClick={() => persist({ ...current, enabled: !enabled }, 'toggle')}
        >
          <BookUser size={19} />
          Use memory in chats
          <span className="spacer" />
          <span className="slider" />
        </button>
        <p className="muted">
          {enabled
            ? 'Folio sends these details to your chosen AI provider with each chat message.'
            : 'Memory is paused for all chats. Your saved details will stay here.'}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="row">
            <label htmlFor="memory-input">
              {editing === undefined ? 'Add a memory' : 'Edit memory'}
            </label>
            <span className="spacer" />
            <small>
              {text.length} / {maxMemoryLength}
            </small>
          </div>
          <textarea
            id="memory-input"
            rows={3}
            ref={input}
            value={text}
            disabled={busy}
            data-focus={initial !== undefined ? true : undefined}
            placeholder="For example, I prefer short replies in Spanish."
            onChange={(e) => {
              setText(e.target.value)
              setStatus('')
              setError('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          {problem && <p role="alert">{problem}</p>}
          <div className="row memory-actions">
            {editing !== undefined ? (
              <button type="button" disabled={busy} onClick={() => edit()}>
                Cancel edit
              </button>
            ) : (
              <small>
                Or type <code>/remember</code> in chat
              </small>
            )}
            <span className="spacer" />
            <button className="primary" type="submit" disabled={busy || !value || !!problem}>
              {editing === undefined ? (
                <>
                  <Plus />
                  Save memory
                </>
              ) : (
                <>
                  <Check />
                  Save changes
                </>
              )}
            </button>
          </div>
        </form>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          status && (
            <p className="hint" role="status">
              <Check size={15} />
              {status}
            </p>
          )
        )}
        {items.length > 0 && (
          <div className="memory-saved">
            <div className="row">
              <strong>Saved details</strong>
              <small>
                {items.length} / {maxMemories}
              </small>
              <span className="spacer" />
              {items.length > 1 && (
                <button disabled={busy || editing !== undefined} onClick={() => setRemoving('all')}>
                  Clear all
                </button>
              )}
            </div>
            {removing !== undefined && (
              <div className="memory-confirm">
                <p>{removing === 'all' ? 'Delete all saved memories?' : 'Delete this memory?'}</p>
                {removing !== 'all' && <p className="muted">{items[removing]}</p>}
                <div className="row">
                  <button autoFocus disabled={busy} onClick={() => setRemoving(undefined)}>
                    Cancel
                  </button>
                  <button
                    className="danger"
                    disabled={busy}
                    onClick={() =>
                      persist(
                        {
                          ...current,
                          items: removing === 'all' ? [] : items.filter((_, i) => i !== removing),
                        },
                        'delete',
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
            <ul>
              {items.map((item, i) => (
                <li key={item} className="row">
                  <span>{item}</span>
                  <button
                    className="icon"
                    aria-label={'Edit memory ' + (i + 1)}
                    title="Edit memory"
                    disabled={busy || editing !== undefined}
                    onClick={() => edit(i)}
                  >
                    <PenLine />
                  </button>
                  <button
                    className="icon"
                    aria-label={'Delete memory ' + (i + 1)}
                    title="Delete memory"
                    disabled={busy || editing !== undefined}
                    onClick={() => setRemoving(i)}
                  >
                    <Trash2 />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="note">
          <LockKeyhole />
          <span>
            {cloud
              ? 'Saved in private Blob storage. Anyone with the Folio login can view and change these details.'
              : 'Saved only in this browser. Incognito clears local memories when you close the session.'}{' '}
            Keep passwords and API keys out of memory.
          </span>
        </div>
      </div>
    </Dialog>
  )
}
