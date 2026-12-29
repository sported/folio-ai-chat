import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookUser,
  ChevronDown,
  Images,
  KeyRound,
  Menu,
  MessageSquare,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
  PenLine,
  LockKeyhole,
  Check,
} from 'lucide-react'
import {
  type Model,
  type Provider,
  type Mode,
  firstModel,
  label,
  supports,
  providerIds,
} from './providers'
import {
  getSetting,
  setSetting,
  loadWorkspace,
  StorageError,
  importHistory,
  saveChat,
  readKey,
  removeChat,
  removeImage,
  type Artwork,
  type Chat,
  type Keys,
  type Message,
} from './storage'
import { emptyMemory, memoryCommand } from './memory'
import { MemoryManager } from './MemoryManager'
import { generate } from './generate'
import { imageBrief, recentVisual, mentionsPicture } from './imageContext'
import { asksForImage, imageTarget } from './images'
import { Dialog, KeyManager, Logo, Models, SearchChats } from './dialogs'
import { Scenery } from './scenery'
import { Composer, type Draft } from './composer'
import { Lightbox, Library } from './library'
import { Transcript } from './transcript'
import './style.css'

type Modal =
  | 'memory'
  | 'import'
  | 'imageModels'
  | 'keys'
  | 'models'
  | 'search'
  | 'settings'
  | 'view'
  | 'edit'
  | 'delete'
type Job = { id: string; abort: AbortController; saving?: boolean }
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
const modifier = isMac ? '⌘' : 'Ctrl'
const mobile = () => window.matchMedia('(max-width: 780px)').matches
function storageError(error: unknown) {
  if (error instanceof StorageError) return error.message
  if (error instanceof DOMException) return 'Check available space and browser storage permissions.'
  return 'Could not reach your workspace. Check your connection and try again.'
}
const byDate = (a: Chat, b: Chat) => b.updated - a.updated

function App() {
  const [chats, setChats] = useState<Chat[]>([])
  const [images, setImages] = useState<Artwork[]>([])
  const [keys, setKeys] = useState<Keys>({})
  const [ready, setReady] = useState(false)
  const [cloud, setCloud] = useState(false)
  const [memory, setMemory] = useState(emptyMemory)
  const [memoryDraft, setMemoryDraft] = useState<string>()
  const [loadError, setLoadError] = useState('')
  const [localCount, setLocalCount] = useState(0)
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')
  const [unsaved, setUnsaved] = useState<{ chat: Chat; image?: Artwork; reason: string }[]>([])
  const [dark, setDark] = useState(() => getSetting('dark', false))
  const [collapsed, setCollapsed] = useState(() => getSetting('collapsed', false))
  const [drawer, setDrawer] = useState(false)
  const [recents, setRecents] = useState(true)
  const [modal, setModal] = useState<Modal>()
  const [keyTarget, setKeyTarget] = useState<Provider>()
  const [selectedImage, setSelectedImage] = useState<Artwork>()
  const [editing, setEditing] = useState<Chat>()
  const [notice, notify] = useState('')
  const [model, setModel] = useState<Model>(() => getSetting('chat', firstModel('chat')))
  const [current, setCurrent] = useState('')
  const [draftId, setDraftId] = useState(0)
  const [draft, change] = useState<Draft>({ text: '' })
  const [jobs, setJobs] = useState<Job[]>([])
  const input = useRef<HTMLTextAreaElement>(null)
  const active = chats.find((c) => c.id === current)
  const library = current === 'library'
  const job = jobs.find((j) => j.id === current)
  const welcome = !active && !library
  const imageChat = chats.find((c) => c.id === selectedImage?.chatId)
  const close = () => setModal(undefined)
  const focus = () => requestAnimationFrame(() => input.current?.focus())
  const openMemory = (text?: string) => {
    setDrawer(false)
    setMemoryDraft(text)
    setModal('memory')
  }
  const openKeys = (id?: Provider) => {
    setDrawer(false)
    setKeyTarget(id)
    setModal('keys')
  }

  useEffect(() => {
    loadWorkspace()
      .then(({ chats, images, keys, cloud, localCount, memory }) => {
        setMemory(memory)
        setCloud(cloud)
        setLocalCount(localCount)
        if (localCount && !getSetting('deferImport', false)) setModal('import')
        setChats(chats)
        setImages(images)
        setKeys(keys)
        let last: Chat | undefined
        try {
          last = chats.find((c) => c.id === sessionStorage.getItem('folio.current'))
        } catch {}
        if (last) {
          setCurrent(last.id)
          setModel(last.model)
        } else if (!keys[model.provider]) {
          const available = providerIds.find((p) => keys[p])
          if (available) setModel(firstModel('chat', available))
        }
        setReady(true)
      })
      .catch((err) => setLoadError(storageError(err)))
  }, [])
  useEffect(() => {
    if (!jobs.length && !unsaved.length && !importing) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [jobs.length, unsaved.length, importing])
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    setSetting('dark', dark)
  }, [dark])
  useEffect(() => {
    if (!ready) return
    document.title = (active?.title ?? (library ? 'Image library' : 'New chat')) + ' — Folio'
    try {
      sessionStorage.setItem('folio.current', current)
    } catch {}
  }, [ready, current, active?.title, library])
  useEffect(() => {
    if (!notice || !ready) return
    const timer = setTimeout(() => notify(''), 5500)
    return () => clearTimeout(timer)
  }, [notice, ready])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (modal) return
      if (e.key === 'Escape') setDrawer(false)
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'k') {
          e.preventDefault()
          setModal('search')
        }
        if (e.shiftKey && e.key.toLowerCase() === 'o') {
          e.preventDefault()
          start()
        }
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  function preferred(mode: Mode) {
    const saved = getSetting(mode, firstModel(mode))
    if (keys[saved.provider]) return saved
    const id = providerIds.find((p) => keys[p] && supports(p, mode))
    return id ? firstModel(mode, id) : saved
  }
  function pick(next: Model) {
    setModel(next)
    setSetting(next.mode, next)
    if (model.mode !== next.mode)
      change({
        ...draft,
        textOnly: next.mode === 'chat' && asksForImage(draft.text, !!draft.pictures?.length),
      })
    focus()
  }
  function setMode(mode: Mode) {
    const next = preferred(mode)
    pick(
      supports(model.provider, mode) &&
        model.provider !== next.provider &&
        (keys[model.provider] || !keys[next.provider])
        ? firstModel(mode, model.provider)
        : next,
    )
  }
  function navigate(id: string) {
    setDrawer(false)
    close()
    setCurrent(id)
    // Cancel pending attachments even when starting over from an empty chat.
    setDraftId((id) => id + 1)
    change({ text: '' })
  }
  function start(mode: Mode = 'chat') {
    navigate('')
    setModel(preferred(mode))
    focus()
  }
  function open(chat: Chat) {
    navigate(chat.id)
    setModel(chat.model)
  }
  function showImage(image: Artwork) {
    setSelectedImage(image)
    setModal('view')
  }
  function merge(chat: Chat) {
    setChats((old) => [chat, ...old.filter((c) => c.id !== chat.id)].sort(byDate))
  }

  const savedImage = preferred('image')
  const history = active?.messages ?? []
  const visual = draft.freshImage ? undefined : recentVisual(history, images, model.provider)
  const hasReference =
    !!draft.pictures?.length ||
    !!(
      visual &&
      (visual.index >= history.length - 2 ||
        mentionsPicture(draft.text) ||
        mentionsPicture(history.at(-2)?.content ?? ''))
    )
  const direct =
    model.mode === 'chat' && !draft.file && !draft.textOnly && asksForImage(draft.text, hasReference)
  const autoImage = direct ? imageTarget(model, savedImage) : undefined

  const preview = draft.text.trim()
    ? imageBrief(history, images, autoImage ?? model, {
        content: draft.text,
        pictures: draft.pictures,
        freshImage: draft.freshImage,
      })
    : undefined

  async function send(retry = false, proposal?: Message) {
    if (job || !ready) return
    if (!retry && !proposal) {
      const detail = memoryCommand(draft.text)
      if (detail !== undefined) {
        if (draft.file || draft.pictures?.length)
          return notify('Remove attachments before saving a memory.')
        return openMemory(detail)
      }
    }
    if (unsaved.some((item) => item.chat.id === current))
      return notify('Save this conversation before continuing.')
    const original = retry ? active?.messages.at(-2) : undefined
    if (!retry && !proposal && direct && !autoImage) {
      setModal('imageModels')
      return
    }
    const target = proposal
      ? imageTarget(proposal.model, savedImage)!
      : retry
        ? original?.model.mode === 'image' && model.mode === 'chat'
          ? (imageTarget(model, savedImage) ?? original.model)
          : model
        : (autoImage ?? model)
    if (retry && original?.pictures?.length && original.model.provider !== target.provider)
      return notify(
        'Switch back to the original provider to retry, or attach the pictures to a new message.',
      )
    const pictures = proposal ? proposal.pictures : retry ? original?.pictures : draft.pictures
    const text =
      proposal?.imagePrompt ??
      original?.content ??
      (draft.text.trim() ||
        (pictures?.length && target.mode === 'chat'
          ? 'Describe the attached image' + (pictures.length > 1 ? 's.' : '.')
          : ''))
    if (!text) {
      focus()
      return
    }
    if (pictures?.length && target.provider === 'deepseek')
      return notify('Choose a vision model such as Grok, GPT, Claude or Gemini to send pictures.')
    if (text.length > (target.mode === 'chat' ? 60000 : 16000))
      return notify('This prompt is too long. Shorten it and try again.')
    if (!keys[target.provider]) return openKeys(target.provider)
    const ask: Message = {
      role: 'user',
      content: text,
      model: target,
      pictures,
      file: target.mode === 'chat' ? (retry ? original?.file : draft.file) : undefined,
    }
    const previous = (active?.messages ?? []).slice(0, retry ? -2 : undefined)
    ask.freshImage = retry ? original?.freshImage : proposal ? undefined : draft.freshImage
    if (target.mode === 'image') {
      ask.proposalIndex = proposal?.proposalIndex ?? original?.proposalIndex
    }
    const brief = imageBrief(previous, images, target, ask)
    if (brief?.missing) {
      notify('Describe what to draw or attach a reference image first.')
      focus()
      return
    }
    const chat: Chat = {
      id: active?.id ?? crypto.randomUUID(),
      title: active?.title ?? text.replace(/\s+/g, ' ').slice(0, 65),
      updated: Date.now(),
      model,
      messages: [...previous, ask],
    }
    const abort = new AbortController()
    setJobs((old) => [...old, { id: chat.id, abort }])
    setCurrent(chat.id)
    merge(chat)
    if (!retry && !proposal) change({ text: '' })
    if (!mobile()) focus()
    const answer: Message = { role: 'assistant', content: '', model: target }
    let art: Artwork | undefined
    const withReply = (): Chat => ({ ...chat, messages: [...chat.messages, { ...answer }] })
    try {
      const serverKey = keys[target.provider] === true
      const key = serverKey ? undefined : await readKey(target.provider)
      if (!serverKey && !key) throw new Error('Add the API key again in API keys.')
      // Leave a retryable state if the browser closes before the provider responds.
      const latestMemory = await saveChat(
        {
          ...chat,
          messages: [...chat.messages, { ...answer, error: 'Generation was interrupted.' }],
        },
        undefined,
        target.mode === 'chat',
      )
      if (target.mode === 'chat')
        setMemory((old) => (old.revision === memory.revision ? (latestMemory ?? emptyMemory) : old))
      const { blob, imagePrompt } = await generate(
        target,
        chat.messages,
        key,
        abort.signal,
        (value) => {
          answer.content = value
          merge(withReply())
        },
        !draft.textOnly || retry,
        brief,
        latestMemory,
      )
      if (imagePrompt) {
        answer.imagePrompt = imagePrompt
        if (!answer.content) answer.content = 'Here’s a prompt you can use to generate the image.'
      }
      if (blob) {
        art = {
          id: crypto.randomUUID(),
          chatId: chat.id,
          created: Date.now(),
          model: target,
          prompt: text,
          blob,
        }
        answer.imageId = art.id
      }
    } catch (error) {
      answer.error = abort.signal.aborted
        ? 'Generation stopped.'
        : error instanceof DOMException
          ? storageError(error)
          : error instanceof TypeError
            ? 'Network error. Check your connection and try again.'
            : error instanceof Error
              ? error.message
              : 'Could not generate a reply.'
    } finally {
      const result = withReply()
      setJobs((old) => old.map((j) => (j.id === chat.id ? { ...j, saving: true } : j)))
      try {
        await saveChat(result, art)
      } catch (error) {
        setUnsaved((old) => [...old, { chat: result, image: art, reason: storageError(error) }])
      }
      if (art) setImages((old) => [art!, ...old])
      merge(result)
      setJobs((old) => old.filter((j) => j.id !== chat.id))
    }
  }

  async function retrySave() {
    const item = unsaved[0]
    try {
      await saveChat(item.chat, item.image)
      setUnsaved((old) => old.filter((entry) => entry !== item))
    } catch (error) {
      notify(storageError(error))
    }
  }
  async function editChat(deleting: boolean) {
    if (!editing) return
    try {
      if (deleting) {
        await removeChat(editing.id)
        setChats((old) => old.filter((c) => c.id !== editing.id))
        if (current === editing.id) start()
      } else if (editing.title.trim()) {
        const changed = { ...editing, title: editing.title.trim() }
        await saveChat(changed)
        merge(changed)
      }
    } catch (error) {
      notify(storageError(error))
    }
    close()
  }
  if (!ready)
    return (
      <div className="loading-workspace" role="status">
        <img src="/folio.svg" alt="" width="32" height="32" />
        {loadError || 'Opening your workspace…'}
        {loadError && (
          <button className="primary" onClick={() => location.reload()}>
            Try again
          </button>
        )}
      </div>
    )
  const sideClass = 'sidebar' + (collapsed ? ' collapsed' : '') + (drawer ? ' drawer' : '')
  return (
    <div className="app">
      {drawer && (
        <button aria-label="Close navigation" className="scrim" onClick={() => setDrawer(false)} />
      )}
      <aside className={sideClass}>
        <div className="brand row">
          <img src="/folio.svg" alt="" />
          Folio
          <span className="spacer" />
          <button
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
            className="icon"
            onClick={() => {
              if (mobile()) setDrawer(false)
              else {
                setCollapsed(true)
                setSetting('collapsed', true)
              }
            }}
          >
            {drawer ? <X /> : <PanelLeft />}
          </button>
        </div>
        <nav>
          <button className="new row" onClick={() => start()}>
            <Plus size={20} />
            New chat
            <span className="spacer" />
            <kbd>{modifier} ⇧ O</kbd>
          </button>
          <button
            className="row"
            onClick={() => {
              setDrawer(false)
              setModal('search')
            }}
          >
            <Search />
            Search chats
            <span className="spacer" />
            <kbd>{modifier} K</kbd>
          </button>
          <button className={'row ' + (library ? 'selected' : '')} onClick={() => navigate('library')}>
            <Images />
            Image library
          </button>
          <button className="row" aria-label="Memory" onClick={() => openMemory()}>
            <BookUser /> Memory
            <span className="spacer" />
            {!!memory.text && <kbd>{memory.enabled ? 'On' : 'Paused'}</kbd>}
          </button>
        </nav>
        <div className="recents">
          <button
            className="row recent-label"
            aria-expanded={recents}
            onClick={() => setRecents(!recents)}
          >
            Recent chats
            <ChevronDown size={14} />
          </button>
          {recents && (
            <div className="history">
              {!chats.length && ready && <p>Your chats will appear here.</p>}
              {chats.map((c) => (
                <div key={c.id} className={'history-row row ' + (c.id === current ? 'selected' : '')}>
                  <button className="row" title={c.title} onClick={() => open(c)}>
                    <MessageSquare size={15} />
                    <span>{c.title}</span>
                  </button>
                  {!jobs.some((j) => j.id === c.id) &&
                    !unsaved.some((item) => item.chat.id === c.id) && (
                      <button
                        className="icon"
                        aria-label={'Edit ' + c.title}
                        onClick={() => {
                          setEditing(c)
                          setModal('edit')
                        }}
                      >
                        <MoreHorizontal />
                      </button>
                    )}
                </div>
              ))}
            </div>
          )}
        </div>
        <button
          aria-label="Workspace settings"
          className="profile row"
          onClick={() => {
            setDrawer(false)
            setModal('settings')
          }}
        >
          <span className="avatar" />
          <span>
            <strong>Personal</strong>
            <small>{cloud ? 'Private cloud' : 'Local workspace'}</small>
          </span>
          <span className="spacer" />
          <Settings />
        </button>
      </aside>
      <main>
        <header className="topbar row">
          <button
            className={'icon expand ' + (collapsed ? 'show' : '')}
            aria-label="Open sidebar"
            onClick={() => {
              if (mobile()) setDrawer(true)
              else {
                setCollapsed(false)
                setSetting('collapsed', false)
              }
            }}
          >
            <PanelLeft className="desktop" />
            <Menu className="mobile" />
          </button>
          {!library && (
            <button
              className="model row"
              aria-label={'Choose model, ' + label(model)}
              onClick={() => setModal('models')}
            >
              <Logo id={model.provider} />
              <span>{label(model)}</span>
              <ChevronDown size={16} />
            </button>
          )}
          <span className="spacer" />
          <button
            className="icon theme"
            title={dark ? 'Light mode' : 'Dark mode'}
            aria-label="Toggle theme"
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          <button className="key-button row" onClick={() => openKeys()}>
            <KeyRound size={16} />
            API keys
          </button>
        </header>
        {library ? (
          <Library images={images} view={showImage} create={() => start('image')} />
        ) : (
          <div className={'conversation ' + (welcome ? 'welcome' : '')}>
            {active && (
              <Transcript
                key={active.id}
                chat={active}
                images={images}
                busy={!!job}
                view={showImage}
                retry={() => send(true)}
                renderImage={(proposal, pictures) =>
                  send(false, {
                    ...proposal,
                    pictures,
                    proposalIndex: active.messages.indexOf(proposal),
                  })
                }
                imageModel={savedImage}
                keys={() => openKeys(model.provider)}
              />
            )}
            <div className="stage">
              {welcome && (
                <div className="intro">
                  <Scenery />
                  <h1>{model.mode === 'image' ? 'What can I create?' : 'How can I help you?'}</h1>
                </div>
              )}
              <Composer
                key={current + ':' + draftId}
                input={input}
                draft={draft}
                change={change}
                busy={!!job}
                brief={preview}
                autoImage={direct ? (autoImage ? label(autoImage) : 'Choose image model') : undefined}
                mode={model.mode}
                setMode={setMode}
                send={() => send()}
                stop={() => job?.abort.abort()}
                notice={notify}
                welcome={welcome}
              />
            </div>
          </div>
        )}
        {unsaved.length > 0 && (
          <div role="alert" className="sync-issue">
            <span>Unsaved chat · {unsaved[0].reason}</span>
            <button onClick={retrySave}>Retry save</button>
          </div>
        )}
        {!library && (
          <footer>
            {!!memory.text && model.mode === 'chat' && !autoImage && (
              <button className="memory-status" onClick={() => openMemory()} title="Manage memory">
                <BookUser size={13} /> {memory.enabled ? 'Memory on' : 'Memory paused'}
              </button>
            )}
            {job?.saving && cloud
              ? 'Saving to private storage…'
              : 'Folio can make mistakes. Check important information.'}
          </footer>
        )}
      </main>
      {modal === 'memory' && (
        <MemoryManager
          memory={memory}
          cloud={cloud}
          initial={memoryDraft}
          close={close}
          update={(saved, finished) => {
            setMemory(saved)
            if (!finished) return
            if (memoryDraft !== undefined) change({ text: '' })
            close()
            focus()
            notify(
              !saved.text
                ? 'About Me cleared.'
                : saved.enabled
                  ? 'About Me saved.'
                  : 'About Me saved. Memory is paused.',
            )
          }}
        />
      )}
      {modal === 'keys' && (
        <KeyManager
          close={close}
          keys={keys}
          initial={keyTarget}
          update={(next, p) => {
            setKeys(next)
            if (next[p] && !keys[model.provider] && p !== model.provider && supports(p, model.mode)) {
              const chosen = firstModel(model.mode, p)
              setModel(chosen)
              setSetting(model.mode, chosen)
            }
            notify(
              next[p] === true
                ? 'Using the Vercel key.'
                : next[p]
                  ? 'API key saved in this browser.'
                  : 'API key removed.',
            )
          }}
        />
      )}
      {(modal === 'models' || modal === 'imageModels') && (
        <Models
          current={modal === 'imageModels' ? savedImage : model}
          keys={keys}
          pick={pick}
          manage={() => openKeys()}
          close={close}
        />
      )}
      {modal === 'search' && <SearchChats chats={chats} open={open} close={close} />}
      {modal === 'import' && (
        <Dialog
          title="Import browser history"
          close={() => {
            if (!importing) close()
          }}
        >
          <p className="muted">
            Copy the chats, attachments and images from this browser to your private Folio workspace?
            Anyone with the site login can see them. Browser copies stay here and API keys are excluded.
          </p>
          {importError && <p role="alert">{importError}</p>}
          <div className="row actions">
            <button
              disabled={importing}
              onClick={() => {
                setSetting('deferImport', true)
                close()
              }}
            >
              Later
            </button>
            <span className="spacer" />
            <button
              className="primary"
              disabled={importing}
              onClick={async () => {
                setImporting(true)
                try {
                  await importHistory()
                  const state = await loadWorkspace()
                  setMemory(state.memory)
                  setChats(state.chats)
                  setImages(state.images)
                  setLocalCount(0)
                  close()
                  notify('Browser history imported.')
                } catch (error) {
                  setImportError(storageError(error))
                } finally {
                  setImporting(false)
                }
              }}
            >
              {importing ? 'Importing…' : 'Import history'}
            </button>
          </div>
        </Dialog>
      )}
      {modal === 'settings' && (
        <Dialog title="Workspace settings" close={close}>
          <div className="settings">
            <button className="row" onClick={() => setDark(!dark)}>
              <Moon />
              Dark mode
              <span className="spacer" />
              {dark ? <Check /> : 'Off'}
            </button>
            <button className="row" onClick={() => openKeys()}>
              <KeyRound />
              Manage API keys
              <span className="spacer" />
              {Object.keys(keys).length} saved
            </button>
            <button className="row" onClick={() => openMemory()}>
              <BookUser /> Manage memory <span className="spacer" />
              {memory.enabled ? (memory.text ? 'On' : 'Set up') : 'Paused'}
            </button>
            {!!localCount && (
              <button
                className="row"
                disabled={!!jobs.length || !!unsaved.length}
                onClick={() => setModal('import')}
              >
                <MessageSquare />
                Import browser history
              </button>
            )}
            <div className="note">
              <LockKeyhole />
              <span>
                {cloud ? (
                  <>
                    {chats.length} chats and {images.length} generated images saved in private Vercel
                    Blob storage. Anyone with the Folio login can access this workspace. Refresh to see
                    changes from other devices.
                  </>
                ) : (
                  <>
                    Your chats and images are stored only in this browser. Clearing site data removes
                    them.
                  </>
                )}
              </span>
            </div>
            <p className="muted">
              Chat requests include recent text and up to four images sent to the selected provider.
              Switching providers shares previous text, including text files. Image follow-ups can reuse
              recent discussion and references from the same provider. Use the × next to the context to
              start fresh. Dictation uses your browser’s speech service.
            </p>
          </div>
        </Dialog>
      )}
      {modal === 'edit' && editing && (
        <Dialog title="Edit chat" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              editChat(false)
            }}
          >
            <input
              data-focus
              aria-label="Chat name"
              maxLength={120}
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
            <div className="row actions">
              <button type="button" className="danger row" onClick={() => setModal('delete')}>
                <Trash2 />
                Delete chat
              </button>
              <span className="spacer" />
              <button disabled={!editing.title.trim()} className="primary">
                <PenLine />
                Save
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {modal === 'delete' && (
        <Dialog title="Delete chat?" close={close}>
          <p>This removes the conversation permanently. Its images will stay in your library.</p>
          <div className="row actions">
            <span className="spacer" />
            <button onClick={close}>Cancel</button>
            <button className="primary" onClick={() => editChat(true)}>
              Delete
            </button>
          </div>
        </Dialog>
      )}
      {modal === 'view' && selectedImage && (
        <Lightbox
          image={selectedImage}
          close={close}
          go={imageChat ? () => open(imageChat) : undefined}
          remove={async () => {
            try {
              await removeImage(selectedImage.id)
              setImages((old) => old.filter((i) => i.id !== selectedImage.id))
              close()
            } catch (error) {
              close()
              notify(storageError(error))
            }
          }}
        />
      )}
      {notice && !modal && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
