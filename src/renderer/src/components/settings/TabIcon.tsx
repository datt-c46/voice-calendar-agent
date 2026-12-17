import type { Messages } from '../../../../shared/i18n'

export type SettingsTab = keyof Messages['settings']['tabs']

const SHAPES: Record<SettingsTab, React.JSX.Element> = {
  general: <path d="M3 5.5h7M14 5.5h3M3 14.5h3M10 14.5h7M12 3.5v4M8 12.5v4" />,
  appearance: (
    <>
      <path d="M10 2.8a7.2 7.2 0 1 0 0 14.4c1 0 1.6-.7 1.6-1.5 0-.9-.7-1.2-.7-2 0-.8.7-1.4 1.5-1.4h2a2.8 2.8 0 0 0 2.8-2.9c0-3.700-3.200-6.600-7.200-6.600Z" />
      <path d="M6.500 10.300v.1M7.900 6.800v.1M11.800 6.100v.1" strokeWidth="2" />
    </>
  ),
  speech: <path d="M3.5 8v4h2.8L10 15V5L6.3 8ZM13 7.5a3.5 3.5 0 0 1 0 5M15 5a7 7 0 0 1 0 10" />,
  microphone: (
    <>
      <rect x="7.5" y="2.5" width="5" height="9" rx="2.5" />
      <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5M7 17.5h6" />
    </>
  ),
  ai: <path d="M9 3.5 10.6 8 15 9.5 10.6 11 9 15.5 7.4 11 3 9.5 7.4 8ZM15.5 13v4M13.5 15h4" />,
  calendar: (
    <>
      <rect x="3" y="4.5" width="14" height="12.5" rx="2" />
      <path d="M3 8.5h14M6.5 2.5v4M13.5 2.5v4" />
    </>
  ),
  account: (
    <>
      <circle cx="10" cy="7" r="3.2" />
      <path d="M3.8 17a6.3 6.3 0 0 1 12.4 0" />
    </>
  ),
  feedback: (
    <>
      <path d="M4.5 3.5h11A1.5 1.5 0 0 1 17 5v7.5a1.5 1.5 0 0 1-1.5 1.5H9l-4 3v-3h-.5A1.5 1.5 0 0 1 3 12.5V5a1.5 1.5 0 0 1 1.5-1.5Z" />
      <path d="M10 6.3v3.2M10 11.7v.1" />
    </>
  ),
  about: (
    <>
      <circle cx="10" cy="10" r="7.2" />
      <path d="M10 9.2v4.6M10 6.3v.2" />
    </>
  )
}

export function TabIcon({ tab }: { tab: SettingsTab }): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 20 20"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[tab]}
    </svg>
  )
}
