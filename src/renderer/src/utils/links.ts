/** A piece of a message: plain text, or a web address to make clickable. */
export interface TextPart {
  text: string
  /** Set when the piece is a web address (`http:` or `https:` only). */
  url?: string
}

const URL_RE = /https?:\/\/[^\s<>"'`]+/g
/** Punctuation that ends the sentence, not the address ("…/event?eid=abc." or "（https://…）"). */
const TRAILING_RE = /[.,;:!?)\]}。，；：！？）】」]+$/u

/** The address itself when it is a web address that may be opened, else undefined (no `file:`, `javascript:`, …). */
export function webUrl(value: string | undefined | null): string | undefined {
  if (!value) return undefined
  try {
    const { protocol } = new URL(value)
    return protocol === 'https:' || protocol === 'http:' ? value : undefined
  } catch {
    return undefined
  }
}

/** A Google Meet; other video calls of Google Calendar (Zoom, …) have their links elsewhere. */
export const isGoogleMeet = (url: string): boolean => new URL(url).hostname === 'meet.google.com'

/** Splits a message into text and the web addresses in it, in order; the pieces joined give the message back. */
export function splitLinks(message: string): TextPart[] {
  const parts: TextPart[] = []
  let at = 0
  for (const match of message.matchAll(URL_RE)) {
    const found = match[0].replace(TRAILING_RE, '')
    const url = webUrl(found)
    if (!url) continue
    if (match.index > at) parts.push({ text: message.slice(at, match.index) })
    parts.push({ text: found, url })
    at = match.index + found.length
  }
  if (at < message.length) parts.push({ text: message.slice(at) })
  return parts
}
