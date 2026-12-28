import { useEffect, useState } from 'react'
import { ArrowUpRight, Download, ImagePlus, Images, Trash2, Search } from 'lucide-react'
import { type Artwork } from './storage'
import { label } from './providers'
import { mediaURL, type Media } from './images'
import { Dialog, Logo } from './dialogs'

export function useBlob(blob: Media) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!(blob instanceof Blob)) return
    const url = URL.createObjectURL(blob)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return blob instanceof Blob ? src : mediaURL(blob)
}
export function Picture({ image, view }: { image: Artwork; view: (image: Artwork) => void }) {
  const src = useBlob(image.blob)
  return (
    <button className="picture" onClick={() => view(image)}>
      <img loading="lazy" src={src || undefined} alt={image.prompt} />
    </button>
  )
}
export function Library({
  images,
  view,
  create,
}: {
  images: Artwork[]
  view: (image: Artwork) => void
  create: () => void
}) {
  const [query, setQuery] = useState('')
  const shown = images.filter((i) => i.prompt.toLowerCase().includes(query.toLowerCase().trim()))
  return (
    <section className="library">
      <div className="row library-header">
        <h1>Image library</h1>
        <span className="spacer" />
        <button className="primary" onClick={create}>
          <ImagePlus /> Create image
        </button>
      </div>
      {images.length === 0 ? (
        <div className="empty">
          <Images size={36} strokeWidth={1.4} />
          <h2>No images yet</h2>
          <p>Images you create in chats are saved here.</p>
        </div>
      ) : (
        <>
          <div className="search">
            <Search />
            <input
              placeholder="Search prompts"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="gallery">
            {shown.map((image) => (
              <article key={image.id}>
                <Picture image={image} view={view} />
                <p>{image.prompt}</p>
                <div className="row">
                  <Logo id={image.model.provider} />
                  {label(image.model)}
                </div>
              </article>
            ))}
          </div>
          {shown.length === 0 && <p>No images match this prompt.</p>}
        </>
      )}
    </section>
  )
}
export function Lightbox({
  image,
  remove,
  go,
  close,
}: {
  image: Artwork
  remove: () => void
  go?: () => void
  close: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const src = useBlob(image.blob)
  return (
    <Dialog wide title="Generated image" close={close}>
      <img className="full-image" src={src || undefined} alt={image.prompt} />
      <p className="prompt">{image.prompt}</p>
      <div className="row muted">
        <Logo id={image.model.provider} />
        {label(image.model)} · {new Date(image.created).toLocaleDateString()}
      </div>
      <div className="row viewer-actions">
        {confirm ? (
          <>
            <span>Delete this image from chat and library?</span>
            <span className="spacer" />
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button className="danger" onClick={remove}>
              Delete
            </button>
          </>
        ) : (
          <>
            <button className="icon danger" aria-label="Delete image" onClick={() => setConfirm(true)}>
              <Trash2 />
            </button>
            <span className="spacer" />
            {go && (
              <button className="row" onClick={go}>
                Open chat <ArrowUpRight size={16} />
              </button>
            )}
            <a
              className="primary"
              href={src}
              download={'folio-' + image.created + '.' + image.blob.type.split('/')[1]}
            >
              <Download size={17} /> Download
            </a>
          </>
        )}
      </div>
    </Dialog>
  )
}
