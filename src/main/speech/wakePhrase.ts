import {
  cleanWakePhrase,
  MAX_WAKE_WORDS,
  MIN_WAKE_SYLLABLES,
  type WakePhraseProblem
} from '../../shared/wakePhrase'

/** One recognized word, with what the recognizer knew about it. */
export interface HeardWord {
  text: string
  /** Seconds from the start of the audio. */
  start: number
  /** Log-probability of each of its tokens (0 = certain). */
  logProbs: number[]
}

/** Vietnamese letters only: the small model knows no others. */
const VIETNAMESE_WORD =
  /^[a-eghiklmnopqrstuvxyđăâêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]+$/u

/** Sounds the small model writes for one another at the start of a syllable. */
const ONSET_GROUPS = [
  ['tr', 'ch', 't'],
  ['s', 'x'],
  ['d', 'gi', 'r', 'v'],
  ['l', 'n', 'ng', 'ngh', 'nh', 'm', 'd'],
  ['c', 'k', 'q', 'qu', 'kh', 'g', 'gh'],
  ['t', 'th'],
  ['b', 'p', 'm', 'v', 'ph']
]
/** Anything but a correctly written phrase counts only at the start, after at most this many other words. */
const MAX_LEAD_WORDS = 1
/** Words between the phrase and the command that say nothing. */
const FILLERS = new Set(['ơi', 'à', 'ạ', 'ê', 'ờ', 'ừ', 'nhé'])
/**
 * First words of a command. The first syllable of the phrase is easily lost before a command said in one breath; the
 * rest of it followed by one of these still calls the assistant, unlike "trợ lý của anh Nam vừa gọi".
 */
const COMMAND_STARTS = new Set([
  ...['đặt', 'tạo', 'thêm', 'lên', 'ghi', 'nhắc', 'xóa', 'xoá', 'hủy', 'huỷ', 'bỏ'],
  ...['dời', 'rời', 'đổi', 'chuyển', 'sửa', 'cập', 'cho', 'xem', 'kiểm', 'tìm', 'lịch'],
  ...['hôm', 'ngày', 'mai', 'sáng', 'trưa', 'chiều', 'tối', 'tuần', 'thứ', 'tôi', 'mình']
])

/** What the assistant is: said alone it calls it, for then only the first syllable of the phrase was lost. */
const ASSISTANT = 'trợ lý'

const lower = (word: string): string => word.toLowerCase().normalize('NFC')
const syllablesOf = (phrase: string): string[] => lower(cleanWakePhrase(phrase)).split(' ')

/** Lower case, without tone or vowel marks: `Trợ` → `tro`. */
export function plainSyllable(word: string): string {
  return word
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]/gu, '')
}

/** Why a phrase cannot wake the assistant in Vietnamese; null when it can. */
export function vietnameseProblem(phrase: string): WakePhraseProblem | null {
  const syllables = syllablesOf(phrase)
  if (!syllables.every((syllable) => VIETNAMESE_WORD.test(syllable))) return 'wrong-script'
  if (syllables.length < MIN_WAKE_SYLLABLES) return 'too-short'
  return syllables.length > MAX_WAKE_WORDS ? 'too-long' : null
}

function split(syllable: string): { onset: string; rime: string } {
  const onset =
    /^(?:ngh|ng|nh|gh|gi|kh|ph|th|tr|ch|qu|[b-df-hk-np-tvx])?(?=[aeiouy])/.exec(syllable)?.[0] ?? ''
  return { onset, rime: syllable.slice(onset.length).replace(/y/g, 'i') }
}

function onsetDistance(a: string, b: string): number {
  if (a === b) return 0
  return ONSET_GROUPS.some((group) => group.includes(a) && group.includes(b)) ? 0.5 : 2
}

/** 0 = the same syllable (tones aside), 1 = one sound written differently, more = another syllable. */
export function syllableDistance(heard: string, expected: string): number {
  const [a, b] = [split(plainSyllable(heard)), split(plainSyllable(expected))]
  const rime = a.rime === b.rime ? 0 : a.rime[0] === b.rime[0] ? 0.75 : 2
  return onsetDistance(a.onset, b.onset) + rime
}

/** It starts or ends like the expected syllable and is as open: "cao", "sao" or "cho" for "chào", but not "tìm". */
function resembles(heard: string, expected: string): boolean {
  const [a, b] = [split(plainSyllable(heard)), split(plainSyllable(expected))]
  const open = (rime: string): boolean => /[aeiou]$/.test(rime)
  if (open(a.rime) !== open(b.rime)) return false
  return onsetDistance(a.onset, b.onset) < 2 || a.rime[0] === b.rime[0]
}

/** How far a phrase may be from what was heard, for each of its syllables. */
const ALLOWED_PER_SYLLABLE = 0.5

function matches(words: readonly HeardWord[], from: number, syllables: readonly string[]): boolean {
  let distance = 0
  for (const [k, syllable] of syllables.entries()) {
    const word = words[from + k]
    if (!word) return false
    distance += syllableDistance(word.text, syllable)
  }
  return distance <= ALLOWED_PER_SYLLABLE * syllables.length
}

/**
 * Skips the words that say nothing. One last word that starts with a vowel is such a word heard badly ("ơi" as "ở" or
 * "ẩn"): no command is a single syllable like that.
 */
function skipFillers(words: readonly HeardWord[], from: number): number {
  let next = from
  while (next < words.length && FILLERS.has(lower(words[next].text))) next++
  const last = next === words.length - 1 ? words[next] : undefined
  return last && split(plainSyllable(last.text)).onset === '' ? words.length : next
}

/**
 * Index of the first word after the wake phrase (the command, or `words.length` when nothing follows); null when the
 * phrase was not said. Correctly written it counts anywhere, so speech just before it does not hide it.
 */
export function afterWakePhrase(words: readonly HeardWord[], phrase: string): number | null {
  const syllables = syllablesOf(phrase)
  const rest = syllables.slice(1)
  for (let i = 0; i < words.length; i++) {
    const exact = syllables.every((syllable, k) => lower(words[i + k]?.text ?? '') === syllable)
    if (exact || (i <= MAX_LEAD_WORDS && matches(words, i, syllables)))
      return skipFillers(words, i + syllables.length)
    if (i > MAX_LEAD_WORDS) continue

    const restHeard = rest.every(
      (syllable, k) => plainSyllable(words[i + k]?.text ?? '') === plainSyllable(syllable)
    )
    if (restHeard) {
      const end = i + rest.length
      const next = skipFillers(words, end)
      if (next > end || COMMAND_STARTS.has(lower(words[next]?.text ?? ''))) return next
      const asWritten = rest.every((syllable, k) => lower(words[i + k].text) === syllable)
      const first = i > 0 ? words[i - 1].text : null
      if (asWritten && first !== null && resembles(first, syllables[0])) return next
      if (first === null && end === words.length && rest.join(' ') === ASSISTANT) return next
    }
  }
  return null
}
