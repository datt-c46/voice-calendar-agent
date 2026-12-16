import { useText } from '../hooks/useText'
import { splitAnswer } from '../utils/answerText'
import { CopyButton } from './CopyButton'
import { LinkedText } from './LinkedText'

/** What the assistant wrote: web addresses are links, code stands in its own box with a button to copy it. */
export function AnswerText({ text }: { text: string }): React.JSX.Element {
  const { chat: t } = useText()
  return (
    <>
      {splitAnswer(text).map((part, i) =>
        part.code === undefined ? (
          <span key={i}>
            <LinkedText text={part.text} />
          </span>
        ) : (
          <figure key={i} className="code-block">
            <figcaption>
              <span>{part.code}</span>
              <CopyButton text={part.text} label={t.copyCode} />
            </figcaption>
            <pre>
              <code>{part.text}</code>
            </pre>
          </figure>
        )
      )}
    </>
  )
}
