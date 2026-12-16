import type { Messages } from '../../../shared/i18n'

export interface TimeZoneGroup {
  label: string
  options: { value: string; label: string }[]
}

type RegionNames = Messages['settings']['calendar']['timeZoneRegions']

/** Nhóm theo khu vực, đúng thứ tự hiển thị. */
const REGIONS: ReadonlyArray<keyof RegionNames> = [
  'Asia',
  'Europe',
  'America',
  'Africa',
  'Australia',
  'Pacific',
  'Atlantic',
  'Indian',
  'Antarctica',
  'Arctic',
  'Other'
]

/** Chromium vẫn liệt kê các thành phố này theo tên cũ (Asia/Saigon); chỉ đổi tên hiển thị, giá trị giữ nguyên. */
const RENAMED_CITIES: Record<string, string> = {
  'Africa/Asmera': 'Asmara',
  'America/Coral_Harbour': 'Atikokan',
  'America/Godthab': 'Nuuk',
  'Asia/Calcutta': 'Kolkata',
  'Asia/Katmandu': 'Kathmandu',
  'Asia/Rangoon': 'Yangon',
  'Asia/Saigon': 'Ho Chi Minh',
  'Atlantic/Faeroe': 'Faroe',
  'Europe/Kiev': 'Kyiv',
  'Pacific/Enderbury': 'Kanton',
  'Pacific/Ponape': 'Pohnpei',
  'Pacific/Truk': 'Chuuk'
}

function canonicalName(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone
  } catch {
    return timeZone
  }
}

function withOffset(label: string, timeZone: string, at: Date): string {
  try {
    const offset = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value
    return offset ? `${label} (${offset})` : label
  } catch {
    return label
  }
}

/**
 * Danh sách múi giờ cho ô chọn. `saved` luôn có đúng một mục mang chính giá trị đó, kể cả khi nó là tên khác của một
 * mục có sẵn (Asia/Ho_Chi_Minh và Asia/Saigon) hoặc không có trong danh sách của trình duyệt.
 */
export function timeZoneGroups(
  saved: string,
  regionNames: RegionNames,
  at: Date = new Date()
): TimeZoneGroup[] {
  const savedName = canonicalName(saved)
  // Intl.supportedValuesOf không trả về UTC.
  const names = new Set([...Intl.supportedValuesOf('timeZone'), 'UTC', savedName])
  const groups = new Map<string, TimeZoneGroup>(
    REGIONS.map((region) => [region, { label: regionNames[region], options: [] }])
  )
  for (const name of names) {
    const slash = name.indexOf('/')
    const region = groups.get(name.slice(0, slash))
    const city = RENAMED_CITIES[name] ?? name.slice(slash + 1).replaceAll('_', ' ')
    const group = region ?? groups.get('Other')
    group?.options.push({
      value: name === savedName ? saved : name,
      label: withOffset(region ? city : name, name, at)
    })
  }
  for (const { options } of groups.values()) {
    options.sort((a, b) => a.label.localeCompare(b.label, 'en'))
  }
  return [...groups.values()].filter((group) => group.options.length > 0)
}
