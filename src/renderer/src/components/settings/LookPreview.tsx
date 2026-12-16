import { useText } from '../../hooks/useText'
import { BackdropPicture } from '../Backdrop'

/** The app in small, in the colours and on the background that are chosen. There is nothing to do in it. */
export function LookPreview(): React.JSX.Element {
  const messages = useText()
  const { sample } = messages.settings.appearance
  return (
    <div className="look-preview" aria-hidden="true">
      <BackdropPicture className="look-preview-picture" />
      <div className="look-preview-glass" />
      <div className="look-preview-head">{messages.app.name}</div>
      <div className="look-preview-list">
        <i />
        <i />
        <i />
      </div>
      <div className="look-preview-chat">
        <p className="look-preview-question">{sample.question}</p>
        <div className="look-preview-answer">
          <p>{sample.answer}</p>
          <span>{sample.button}</span>
        </div>
      </div>
    </div>
  )
}
