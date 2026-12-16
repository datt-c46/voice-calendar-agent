/**
 * The small speech model spells numbers ("chín giờ", "thứ sáu"), while the command parser reads digits. Only numbers
 * that are certain from their neighbours are converted, so titles keep their words ("một cuộc họp", "ba mẹ").
 */
const DIGITS: Readonly<Record<string, number>> = {
  không: 0,
  một: 1,
  mốt: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  lăm: 5,
  sáu: 6,
  bảy: 7,
  bẩy: 7,
  tám: 8,
  chín: 9
}
const UNITS = new Set(['giờ', 'phút', 'tiếng', 'tháng'])
const BEFORE_NUMBER = new Set(['thứ', 'ngày', 'mùng', 'tháng', 'phòng', 'số', 'giờ', 'kém'])

const digitOf = (word: string | undefined): number | undefined =>
  word !== undefined && Object.hasOwn(DIGITS, word) ? DIGITS[word] : undefined

/** The number written at `words[i]` and how many words it takes. */
function numberAt(words: readonly string[], i: number): { value: number; length: number } | null {
  const first = digitOf(words[i])
  const second = digitOf(words[i + 1])
  if (words[i] === 'mười') {
    // "mười năm": fifteen only before a unit; alone it is "ten years".
    const years = words[i + 1] === 'năm' && !UNITS.has(words[i + 2] ?? '')
    return second && !years ? { value: 10 + second, length: 2 } : { value: 10, length: 1 }
  }
  if (first === undefined) return null
  if (first > 0 && (words[i + 1] === 'mươi' || words[i + 1] === 'mười')) {
    const last = digitOf(words[i + 2])
    return last ? { value: first * 10 + last, length: 3 } : { value: first * 10, length: 2 }
  }
  return { value: first, length: 1 }
}

/** `CHÍN GIỜ RƯỠI THỨ SÁU` → `9 giờ rưỡi thứ 6` (lower case). */
export function numbersToDigits(text: string): string {
  const words = text.toLowerCase().normalize('NFC').split(/\s+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < words.length;) {
    const number = numberAt(words, i)
    const certain =
      number !== null &&
      (number.length > 1 ||
        UNITS.has(words[i + number.length] ?? '') ||
        BEFORE_NUMBER.has(words[i - 1] ?? ''))
    out.push(number && certain ? String(number.value) : words[i])
    i += number && certain ? number.length : 1
  }
  return out.join(' ')
}
