interface Units {
  hour: (n: number) => string
  minute: (n: number) => string
  second: (n: number) => string
}

/** "1 hour 30 minutes" in the units of a language. Seconds are only told for less than a minute. */
export function durationText(seconds: number, units: Units, separator = ' '): string {
  if (seconds < 60) return units.second(seconds)
  const total = Math.round(seconds / 60)
  const hours = Math.floor(total / 60)
  const minutes = total % 60
  return [hours > 0 && units.hour(hours), minutes > 0 && units.minute(minutes)]
    .filter(Boolean)
    .join(separator)
}
