import type { ReactNode } from 'react'

/** Icons of the details only Google Calendar has, drawn like the ones in icons.tsx. */
function Icon({ size = 14, children }: { size?: number; children: ReactNode }): React.JSX.Element {
  return (
    <svg
      className="icon"
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

interface IconProps {
  size?: number
}

export const MailIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="2" y="3.5" width="12" height="9" rx="1.5" />
    <path d="m2.6 4.6 5.4 4 5.4-4" />
  </Icon>
)

export const PeopleIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <circle cx="6" cy="5.4" r="2.4" />
    <path d="M1.8 13c.3-2.3 2-3.6 4.2-3.6s3.9 1.3 4.2 3.6" />
    <path d="M10.6 3.3a2.4 2.4 0 0 1 0 4.2M12 9.8c1.3.5 2 1.6 2.2 3.2" />
  </Icon>
)

export const VideoIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="1.8" y="4" width="8.6" height="8" rx="1.5" />
    <path d="m10.4 7.3 3.8-2.1v5.6l-3.8-2.1" />
  </Icon>
)

/** Only the user and the guests see it. */
export const LockIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="3.2" y="7" width="9.6" height="6.8" rx="1.5" />
    <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" />
  </Icon>
)

/** Everybody who sees the calendar sees it. */
export const GlobeIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6" />
    <path d="M2 8h12" />
    <ellipse cx="8" cy="8" rx="2.6" ry="6" />
  </Icon>
)
