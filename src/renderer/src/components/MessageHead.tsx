import type { ComponentType } from 'react'
import { useText } from '../hooks/useText'
import { intentLabel } from '../utils/intentLabel'
import type { MessageKind } from '../utils/messageKind'
import {
  AlertIcon,
  CalendarIcon,
  ChatIcon,
  CheckIcon,
  ClockIcon,
  CrossIcon,
  PencilIcon,
  PlusIcon,
  QuestionIcon,
  TrashIcon
} from './icons'

const ICONS: Readonly<Record<MessageKind, ComponentType<{ size?: number }>>> = {
  created: PlusIcon,
  updated: PencilIcon,
  deleted: TrashIcon,
  list: CalendarIcon,
  availability: ClockIcon,
  question: QuestionIcon,
  answered: QuestionIcon,
  attention: AlertIcon,
  done: CheckIcon,
  cancelled: CrossIcon,
  chat: ChatIcon,
  problem: AlertIcon
}

interface MessageHeadProps {
  intent: string
  kind: MessageKind
  /** A confirmation: the intent of the question it answered. */
  confirmed?: string
  /** What the message waits for. */
  waits?: 'answer' | 'confirm'
}

/** The top line of an answer: what it is about, in the colour and with the icon of its kind. */
export function MessageHead({
  intent,
  kind,
  confirmed,
  waits
}: MessageHeadProps): React.JSX.Element {
  const { chat: t } = useText()
  const KindIcon = ICONS[kind]
  const note =
    waits === 'confirm'
      ? t.needsConfirm
      : waits === 'answer'
        ? t.needsAnswer
        : confirmed
          ? intentLabel(intent)
          : null
  return (
    <div className="message-head">
      <KindIcon size={15} />
      <span className="intent-tag" data-intent={intent}>
        {intentLabel(confirmed ?? intent)}
      </span>
      {note && <span className="message-note">{note}</span>}
    </div>
  )
}
