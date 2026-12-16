import { useEffect, useId, useRef } from 'react'
import { useAction, type Outcome } from '../../hooks/useAction'
import { useTheme } from '../../hooks/useAppearance'
import { useDeviceSettings } from '../../hooks/useDeviceSettings'
import { useText } from '../../hooks/useText'
import { deletePictures, readPicture, savePicture } from '../../look/pictureStore'
import { preparedPicture } from '../../look/pictures'
import { SCENE_IDS, sceneUrl } from '../../look/scenes'
import { saveDeviceSettings, type DeviceSettings } from '../../utils/deviceSettings'
import { Button, OutcomeText, Row } from './controls'

/** Wide enough for a tile on a sharp screen. */
const THUMBNAIL_PX = 280

/** A small copy of the user's own picture. */
function OwnPicture({ id }: { id: string }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let current = true
    void readPicture(id)
      .then((picture) => picture && createImageBitmap(picture, { resizeWidth: THUMBNAIL_PX }))
      .then((bitmap) => {
        const canvas = ref.current
        if (!bitmap || !canvas || !current) return
        canvas.width = bitmap.width
        canvas.height = bitmap.height
        canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      })
      .catch((err) => console.warn('The own picture cannot be shown:', err))
    return () => {
      current = false
    }
  }, [id])
  return <canvas ref={ref} />
}

/** What is behind the app: nothing, a ready-made scene, or a picture of the user's own. */
export function BackdropRow(): React.JSX.Element {
  const t = useText().settings.appearance
  const { backdrop, palette, pictureId } = useDeviceSettings()
  const dark = useTheme().theme === 'dark'
  const { busy, outcome, run } = useAction()
  const file = useRef<HTMLInputElement>(null)
  const id = useId()
  const choices = ['none' as const, ...SCENE_IDS, ...(pictureId ? (['own'] as const) : [])]

  function choose(next: DeviceSettings['backdrop']): void {
    // Colours that follow a picture need one.
    const alone = next === 'none' && palette === 'picture'
    saveDeviceSettings({ backdrop: next, ...(alone ? { palette: 'jade' } : {}) })
  }

  async function take(picked: File): Promise<Outcome> {
    const ready = await preparedPicture(picked)
    if ('problem' in ready) return { ok: false, text: t.pictureProblems[ready.problem] }
    try {
      const kept = await savePicture(ready.picture)
      saveDeviceSettings({ backdrop: 'own', pictureId: kept, pictureHue: ready.hue })
      return { ok: true, text: t.pictureSet }
    } catch (err) {
      console.warn('The picture was not kept:', err)
      return { ok: false, text: t.pictureProblems.notKept }
    }
  }

  async function remove(): Promise<Outcome> {
    if (backdrop === 'own') choose('none')
    saveDeviceSettings({ pictureId: '', pictureHue: null })
    await deletePictures()
    return { ok: true, text: t.pictureRemoved }
  }

  return (
    <Row
      label={t.picture}
      hint={t.pictureHint}
      id={id}
      below={
        <>
          <div className="look-tiles" role="radiogroup" aria-labelledby={`${id}-label`}>
            {choices.map((choice) => (
              <label key={choice} className="look-tile">
                <input
                  type="radio"
                  name={id}
                  value={choice}
                  checked={choice === backdrop}
                  onChange={() => choose(choice)}
                />
                <span className="look-tile-picture" aria-hidden="true">
                  {choice === 'own' ? (
                    <OwnPicture id={pictureId} />
                  ) : (
                    choice !== 'none' && <img src={sceneUrl(choice, dark)} alt="" />
                  )}
                </span>
                <span>{t.backdrops[choice]}</span>
              </label>
            ))}
          </div>
          <div className="settings-buttons">
            <Button busy={busy} onClick={() => file.current?.click()}>
              {pictureId ? t.pickAnother : t.pick}
            </Button>
            {pictureId && (
              <Button busy={busy} onClick={() => void run(remove)}>
                {t.removePicture}
              </Button>
            )}
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              const picked = event.target.files?.[0]
              event.target.value = '' // so that the same file can be picked again
              if (picked) void run(() => take(picked))
            }}
          />
          <OutcomeText outcome={outcome} />
        </>
      }
    />
  )
}
