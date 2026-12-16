import { text } from '../../../shared/i18n'

/**
 * Label of an agent intent shown next to an answer ('Tạo lịch · 12:15'); an unknown one becomes 'Some new intent' rather than
 * 'SOME_NEW_INTENT'.
 */
export function intentLabel(intent: string): string {
  const labels = text().intents
  if (Object.hasOwn(labels, intent)) return labels[intent as keyof typeof labels]
  const words = intent.replace(/_+/g, ' ').trim().toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : intent
}
