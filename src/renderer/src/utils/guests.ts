import { EMAIL_RE, MAX_EMAIL, type EventGuest } from '../../../shared/backend'

/**
 * The e-mail addresses in what was typed or pasted, each once and in small letters, and the rest, which is none:
 * "Lan <lan@example.com>, nam@example" ⇒ lan@example.com and "nam@example".
 */
export function readAddresses(typed: string): { addresses: string[]; rest: string } {
  const words = typed
    .split(/[,;\n]/)
    .flatMap((part) => (/<([^<>]*)>/.exec(part)?.[1] ?? part).split(/\s/))
    .filter(Boolean)
  const isAddress = (word: string): boolean => word.length <= MAX_EMAIL && EMAIL_RE.test(word)
  return {
    addresses: [...new Set(words.filter(isAddress).map((word) => word.toLowerCase()))],
    rest: words.filter((word) => !isAddress(word)).join(', ')
  }
}

const sameGuest = (email: string) => (guest: EventGuest) =>
  guest.email.toLowerCase() === email.toLowerCase()

/** The guests with `addresses` among them, each once. `known`: what is known of some of them already. */
export function withGuests(
  guests: readonly EventGuest[],
  addresses: readonly string[],
  known: readonly EventGuest[] = []
): EventGuest[] {
  const added = addresses
    .filter((email) => !guests.some(sameGuest(email)))
    .map((email) => known.find(sameGuest(email)) ?? { email, response: 'none' as const })
  return [...guests, ...added]
}

export const withoutGuests = (
  guests: readonly EventGuest[],
  addresses: readonly string[]
): EventGuest[] => guests.filter((guest) => !addresses.some((email) => sameGuest(email)(guest)))

/** The addresses that `guests` has and `others` has not. */
export const addressesNotIn = (
  guests: readonly EventGuest[],
  others: readonly EventGuest[]
): string[] =>
  guests.filter((guest) => !others.some(sameGuest(guest.email))).map((guest) => guest.email)

/** A guest by name, or by address when that is all there is. */
export const guestName = ({ name, email }: EventGuest): string => name?.trim() || email
