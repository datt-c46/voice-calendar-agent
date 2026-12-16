/** The real days behind "[ngày mai]" and the like in the demo conversations, written as the assistant writes them. */
import type { DemoLanguage } from './scenarios'

/** The calendar of the demo: Vietnam keeps the same hour all year, so a day is always 24 hours. */
export const DEMO_TIME_ZONE = 'Asia/Ho_Chi_Minh'
const OFFSET_MS = 7 * 3_600_000
const DAY_MS = 86_400_000

const WEEKDAYS: Record<DemoLanguage, readonly string[]> = {
  vi: ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  zh: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六']
}

/** `at` on a clock in Vietnam, as the UTC fields of a date. */
const onTheWall = (at: Date): Date => new Date(at.getTime() + OFFSET_MS)
const later = (wall: Date, days: number): Date => new Date(wall.getTime() + days * DAY_MS)

function dayName(wall: Date, language: DemoLanguage): string {
  const [year, month, day] = wall.toISOString().slice(0, 10).split('-')
  const weekday = WEEKDAYS[language][wall.getUTCDay()]
  if (language === 'zh') return `${year}年${Number(month)}月${Number(day)}日${weekday}`
  return `${weekday}${language === 'en' ? ',' : ''} ${day}/${month}/${year}`
}

/** `text` with the real days in it; "[buổi đầu]" stays, as that day hangs on the hour of the demo too. */
export function withDays(text: string, now: Date, language: DemoLanguage = 'vi'): string {
  const today = onTheWall(now)
  return text
    .replaceAll('[ngày mai]', dayName(later(today, 1), language))
    .replaceAll('[ngày mốt]', dayName(later(today, 2), language))
}

/** The first lesson: any of its three weekdays. */
const LESSON = '(?:Thứ Hai|Thứ Tư|Thứ Sáu) \\d\\d/\\d\\d/\\d{4}'

/** Whether `message` has the `expected` words in it. */
export function says(message: string, expected: string): boolean {
  const literal = expected
    .split('[buổi đầu]')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return new RegExp(literal.join(LESSON), 'u').test(message)
}

/** The day of an event and its hour, from the date-time of the server (with its offset). */
export function dayAndHour(dateTime: string): { day: string; hour: string } {
  const wall = onTheWall(new Date(dateTime))
  return { day: dayName(wall, 'vi'), hour: wall.toISOString().slice(11, 16) }
}
