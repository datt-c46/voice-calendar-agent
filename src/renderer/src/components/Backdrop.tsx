import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { onPictureChange, shownPicture } from '../look/look'
import './backdrop.css'

/** The picture behind the app, blurred as chosen; empty while there is none. */
export function BackdropPicture({ className }: { className: string }): React.JSX.Element {
  const picture = useSyncExternalStore(onPictureChange, shownPicture)
  const ref = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    canvas.width = picture?.width ?? 0
    canvas.height = picture?.height ?? 0
    if (picture) canvas.getContext('2d')?.drawImage(picture, 0, 0)
  }, [picture])

  return <canvas ref={ref} className={className} aria-hidden="true" />
}

/** Stands behind everything else in the window. */
export function Backdrop(): React.JSX.Element {
  return <BackdropPicture className="backdrop" />
}
