import { useId } from 'react'
import type { Lang } from '../../../shared/backend'

/**
 * The flags of the countries whose languages the app speaks (LANGUAGES in shared/i18n), drawn here: Windows shows the
 * emoji flags as two letters. Each fills a 3:2 box; the British one, 2:1, loses a little of its ends. Only pictures: the
 * country is named next to them.
 */
const svg = {
  className: 'flag',
  viewBox: '0 0 30 20',
  preserveAspectRatio: 'xMidYMid slice',
  'aria-hidden': true,
  focusable: false
} as const

/** A five-pointed star of radius 1 around 0,0, with a point upwards. */
const STAR = 'M0,-1 0.5878,0.809 -0.9511,-0.309 0.9511,-0.309 -0.5878,0.809z'

function Vietnam(): React.JSX.Element {
  return (
    <svg {...svg} data-flag="vi">
      <rect width="30" height="20" fill="#da251d" />
      <path d={STAR} fill="#ff0" transform="translate(15 10) scale(6)" />
    </svg>
  )
}

/** The small stars of China's flag, each with a point towards the centre of the large one, at 5,5. */
const CHINA_SMALL_STARS = [
  [10, 2],
  [12, 4],
  [12, 7],
  [10, 9]
].map(([x, y]) => ({ x, y, turn: (Math.atan2(5 - y, 5 - x) * 180) / Math.PI + 90 }))

function China(): React.JSX.Element {
  return (
    <svg {...svg} data-flag="zh">
      <rect width="30" height="20" fill="#ee1c25" />
      <g fill="#ff0">
        <path d={STAR} transform="translate(5 5) scale(3)" />
        {CHINA_SMALL_STARS.map(({ x, y, turn }) => (
          <path
            key={`${x} ${y}`}
            d={STAR}
            transform={`translate(${x} ${y}) rotate(${turn.toFixed(2)})`}
          />
        ))}
      </g>
    </svg>
  )
}

function UnitedKingdom(): React.JSX.Element {
  // Each flag needs its own name for the outline that cuts the red diagonals.
  const cut = `flag-uk-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg {...svg} viewBox="0 0 60 30" data-flag="en">
      <clipPath id={cut}>
        <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
      </clipPath>
      <rect width="60" height="30" fill="#012169" />
      <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6" />
      <path
        d="M0,0 L60,30 M60,0 L0,30"
        clipPath={`url(#${cut})`}
        stroke="#c8102e"
        strokeWidth="4"
      />
      <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10" />
      <path d="M30,0 v30 M0,15 h60" stroke="#c8102e" strokeWidth="6" />
    </svg>
  )
}

const FLAGS: Readonly<Record<Lang, () => React.JSX.Element>> = {
  vi: Vietnam,
  en: UnitedKingdom,
  zh: China
}

/** The flag that stands for a language. */
export function LanguageFlag({ lang }: { lang: Lang }): React.JSX.Element {
  const Flag = FLAGS[lang]
  return <Flag />
}
