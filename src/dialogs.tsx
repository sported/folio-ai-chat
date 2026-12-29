import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  LockKeyhole,
  MessageSquare,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { providerIds, providers, label, supports, type Model, type Provider } from './providers'
import {
  hasServerKey,
  hasBrowserKey,
  preferBrowserKey,
  listKeys,
  writeKey,
  type Chat,
  type Keys,
} from './storage'

export function Logo({ id }: { id: Provider }) {
  return <img className={'logo ' + id} src={providers[id].logo} alt="" width="20" height="20" />
}
export function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLInputElement>('[data-focus]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      className={wide ? 'wide' : ''}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section className="dialog-inner">
        <header>
          <h2>{title}</h2>
          <button autoFocus aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}

export function KeyManager({
  keys,
  initial,
  update,
  close,
}: {
  keys: Keys
  initial?: Provider
  update: (keys: Keys, p: Provider) => void
  close: () => void
}) {
  const [selected, select] = useState(initial)
  const [value, setValue] = useState('')
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const [verified, setVerified] = useState(false)
  async function checkOpenAI() {
    setBusy(true)
    setVerified(false)
    setError('')
    try {
      const result = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'checkOpenAI' }),
        redirect: 'error',
        cache: 'no-store',
      })
      const data = await result.json()
      if (result.ok && data.ok) setVerified(true)
      else setError(data.error || 'Could not verify the OpenAI key.')
    } catch {
      setError('Cannot reach the key check. Refresh Folio and try again.')
    } finally {
      setBusy(false)
    }
  }
  async function switchSource(id: Provider) {
    preferBrowserKey(id, keys[id] === true)
    update(await listKeys(), id)
    open()
  }
  function open(provider?: Provider) {
    setValue('')
    setVisible(false)
    setRemoving(false)
    setVerified(false)
    setError('')
    select(provider)
  }
  async function save(value: string) {
    if (!selected || busy) return
    if (value && !/^[!-~]{5,2048}$/.test(value)) {
      setError('Enter a key without spaces or line breaks.')
      return
    }
    setBusy(true)
    try {
      await writeKey(selected, value)
      const next = await listKeys()
      update(next, selected)
      if (initial && value) close()
      else open()
    } catch {
      setError('Could not save this change. Allow browser storage and use HTTPS.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title="API keys" close={close}>
      <p className="muted">
        Use a Vercel key or add a key for this browser. Providers bill usage directly.
      </p>
      <div className="key-list">
        {providerIds.map((id) => (
          <div className={'key-row ' + (selected === id ? 'active' : '')} key={id}>
            <button
              className="row"
              aria-expanded={selected === id}
              disabled={busy}
              onClick={() => open(selected === id ? undefined : id)}
            >
              <Logo id={id} />
              <strong>{providers[id].name}</strong>
              <span className="spacer" />
              {keys[id] ? (
                <span className="hint">
                  <Check size={14} /> {keys[id] === true ? 'Vercel' : '••••' + keys[id]}
                </span>
              ) : (
                <span className="muted">Add key</span>
              )}
              <ChevronRight size={16} />
            </button>
            {id === selected && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (value.trim()) save(value.trim())
                }}
              >
                {(id === 'openai' || hasServerKey(id)) && (
                  <div className="key-source">
                    <p>
                      {hasServerKey(id)
                        ? keys[id] === true
                          ? 'Using the Vercel key.'
                          : 'Using the browser key. A Vercel key is also available.'
                        : 'No OpenAI key detected on this deployment. Set OPENAI or OPENAI_API_KEY in Vercel for Production, then redeploy.'}
                    </p>
                    {hasServerKey(id) && (
                      <div className="row">
                        {id === 'openai' && (
                          <button disabled={busy} type="button" onClick={checkOpenAI}>
                            Check Vercel key
                          </button>
                        )}
                        {hasBrowserKey(id) && (
                          <button type="button" disabled={busy} onClick={() => switchSource(id)}>
                            {keys[id] === true ? 'Use saved browser key' : 'Use Vercel key'}
                          </button>
                        )}
                      </div>
                    )}
                    {verified && (
                      <p role="status" className="hint">
                        OpenAI accepted the Vercel key for listing models. Billing and image access can
                        still vary.
                      </p>
                    )}
                  </div>
                )}
                <div className="key-input">
                  <input
                    data-focus
                    type={visible ? 'text' : 'password'}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={2048}
                    aria-label={providers[id].name + ' API key'}
                    placeholder={
                      keys[id] === true
                        ? 'Optional browser override'
                        : keys[id]
                          ? 'Paste replacement key'
                          : 'Paste API key'
                    }
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  />
                  <button
                    type="button"
                    className="icon"
                    aria-label={visible ? 'Hide key' : 'Show key'}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff /> : <Eye />}
                  </button>
                </div>
                {error && <p role="alert">{error}</p>}
                <div className="row">
                  <a href={providers[id].url} target="_blank" rel="noreferrer">
                    Get API key <ArrowUpRight size={14} />
                  </a>
                  <span className="spacer" />
                  {hasBrowserKey(id) && (
                    <button
                      type="button"
                      disabled={busy}
                      className="danger"
                      aria-label="Remove key"
                      onClick={() => (removing ? save('') : setRemoving(true))}
                    >
                      {removing ? 'Confirm removal' : <Trash2 size={17} />}
                    </button>
                  )}
                  <button className="primary" disabled={busy || !value.trim()}>
                    {hasServerKey(id) ? 'Use browser key' : 'Save key'}
                  </button>
                </div>
              </form>
            )}
          </div>
        ))}
      </div>
      <div className="note">
        <LockKeyhole size={16} />
        <span>
          Vercel keys stay on the server and can be used by anyone signed in. A browser override applies
          only to this browser. Keys are never saved with your chats.
        </span>
      </div>
    </Dialog>
  )
}

export function Models({
  current,
  keys,
  pick,
  manage,
  close,
}: {
  current: Model
  keys: Keys
  pick: (m: Model) => void
  manage: () => void
  close: () => void
}) {
  const [custom, setCustom] = useState('')
  const [provider, setProvider] = useState(current.provider)
  const ids = providerIds.filter((id) => supports(id, current.mode))
  const choose = (provider: Provider, id: string) => {
    pick({ provider, id, mode: current.mode })
    close()
  }
  return (
    <Dialog title={current.mode === 'chat' ? 'Chat model' : 'Image model'} close={close}>
      {current.mode === 'chat' && (
        <p className="muted">
          The provider receives recent text and files, plus up to four pictures you sent to that
          provider. For image creation, choose Create image in the composer.
        </p>
      )}
      <div className="model-list">
        {ids
          .sort((a, b) => Number(!!keys[b]) - Number(!!keys[a]))
          .map((id) => (
            <div key={id}>
              <div className="row model-heading">
                <Logo id={id} />
                <strong>{providers[id].name}</strong>
                <span className="spacer" />
                {keys[id] ? (
                  <span className="hint">{keys[id] === true ? 'Vercel' : 'Key saved'}</span>
                ) : (
                  <span>Key needed</span>
                )}
              </div>
              {Object.entries(providers[id][current.mode]).map(([model, name]) => (
                <button key={model} className="row" onClick={() => choose(id, model)}>
                  {name}
                  <span className="spacer" />
                  {id === current.provider && current.id === model && <Check size={17} />}
                </button>
              ))}
            </div>
          ))}
      </div>
      <details>
        <summary>Custom model ID</summary>
        <form
          className="custom row"
          onSubmit={(e) => {
            e.preventDefault()
            choose(provider, custom.trim())
          }}
        >
          <select
            aria-label="Provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value as Provider)}
          >
            {ids.map((id) => (
              <option key={id} value={id}>
                {providers[id].name}
              </option>
            ))}
          </select>
          <input
            required
            placeholder="Model ID"
            aria-label="Model ID"
            pattern="[A-Za-z0-9][a-zA-Z0-9._:\-]{0,119}"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
          />
          <button className="primary">Use</button>
        </form>
      </details>
      <button className="manage row" onClick={manage}>
        <KeyRound size={17} /> Manage API keys
      </button>
    </Dialog>
  )
}

export function SearchChats({
  chats,
  open,
  close,
}: {
  chats: Chat[]
  open: (c: Chat) => void
  close: () => void
}) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const items = chats.filter(
    (c) =>
      c.title.toLowerCase().includes(needle) ||
      c.messages.some((m) => m.content.toLowerCase().includes(needle)),
  )
  return (
    <Dialog title="Search chats" close={close}>
      <div className="search">
        <Search />
        <input
          data-focus
          placeholder="Search titles and messages"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="results">
        {items.length ? (
          items.map((c) => (
            <button key={c.id} className="row" onClick={() => open(c)}>
              <MessageSquare size={17} />
              <span>{c.title}</span>
              <small>{label(c.model)}</small>
            </button>
          ))
        ) : (
          <p className="muted">{chats.length ? 'No matching chats.' : 'Your chats will appear here.'}</p>
        )}
      </div>
    </Dialog>
  )
}
