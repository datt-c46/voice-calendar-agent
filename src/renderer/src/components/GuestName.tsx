import type { EventGuest, GuestResponse } from '../../../shared/backend'
import { useText } from '../hooks/useText'
import { guestName } from '../utils/guests'
import { CheckIcon, CrossIcon, QuestionIcon } from './icons'
import './guest-name.css'

/** Who has not answered yet has no sign. */
const SIGNS: Partial<Record<GuestResponse, typeof CheckIcon>> = {
  yes: CheckIcon,
  no: CrossIcon,
  maybe: QuestionIcon
}

/** One guest of an event and, as a small sign, what they answered; a screen reader says the answer in words. */
export function GuestName({ guest }: { guest: EventGuest }): React.JSX.Element {
  const { event: t } = useText()
  const name = guestName(guest)
  const answer = t.answers[guest.response]
  const Sign = SIGNS[guest.response]
  return (
    <span className="guest-name" data-answer={guest.response} title={`${guest.email} · ${answer}`}>
      {Sign && <Sign size={12} />}
      <span className="guest-name-text">{name}</span>
      <span className="sr-only"> ({answer})</span>
    </span>
  )
}
