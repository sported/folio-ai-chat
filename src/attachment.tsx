import { useState } from 'react'
import { X } from 'lucide-react'
import { type PictureInput } from './images'
import { useBlob } from './library'
import { Dialog } from './dialogs'

export function Attachment({ picture, remove }: { picture: PictureInput; remove?: () => void }) {
  const src = useBlob(picture.blob)
  const [show, setShow] = useState(false)
  return (
    <div className="attached-picture">
      <button className="thumbnail" aria-label={'Preview ' + picture.name} onClick={() => setShow(true)}>
        <img src={src || undefined} alt={picture.name} />
      </button>
      {remove && (
        <button className="remove-picture" aria-label={'Remove ' + picture.name} onClick={remove}>
          <X size={14} />
        </button>
      )}
      {show && (
        <Dialog title="Image attachment" wide close={() => setShow(false)}>
          <img src={src || undefined} alt={picture.name} className="full-image" />
        </Dialog>
      )}
    </div>
  )
}
