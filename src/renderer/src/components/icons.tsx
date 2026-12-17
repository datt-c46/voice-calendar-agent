import type { ReactNode } from 'react'

/** Small line icons, drawn in the colour of the text around them. They say nothing to a screen reader. */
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

export const ClockIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6" />
    <path d="M8 4.8V8l2.2 1.4" />
  </Icon>
)

export const PinIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M8 14.2s4.4-3.9 4.4-7.5a4.4 4.4 0 0 0-8.8 0c0 3.6 4.4 7.5 4.4 7.5Z" />
    <circle cx="8" cy="6.6" r="1.6" />
  </Icon>
)

export const BellIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M4 11.2V7.3a4 4 0 0 1 8 0v3.9l1.2 1.3H2.8L4 11.2Z" />
    <path d="M6.7 14a1.5 1.5 0 0 0 2.6 0" />
  </Icon>
)

export const RepeatIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M3 7.2V6.5A2.5 2.5 0 0 1 5.5 4H13" />
    <path d="m11 2 2 2-2 2" />
    <path d="M13 8.8v.7A2.5 2.5 0 0 1 10.5 12H3" />
    <path d="m5 14-2-2 2-2" />
  </Icon>
)

/** A loudspeaker that can be heard, and one that cannot. */
export const SpeakerIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M2.5 6.2v3.600h2.300L8 12.500v-9L4.8 6.200Z" />
    <path d="M10.3 6a2.9 2.9 0 0 1 0 4M12 4.200a5.4 5.4 0 0 1 0 7.6" />
  </Icon>
)
export const MutedIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M2.5 6.2v3.600h2.300L8 12.500v-9L4.8 6.200Z" />
    <path d="m10.5 6.2 3.6 3.600M14.1 6.200l-3.6 3.6" />
  </Icon>
)

export const NoteIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M3 4h10M3 8h10M3 12h6" />
  </Icon>
)

/** "Free": a ring with nothing in it. */
export const FreeIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="5.5" strokeDasharray="2.4 2.4" />
  </Icon>
)

export const PencilIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M10.8 2.7 13.3 5.2 5.6 12.9 2.7 13.3 3.1 10.4 10.8 2.7Z" />
    <path d="m9.5 4 2.5 2.5" />
  </Icon>
)

export const PlusIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M8 3.2v9.6M3.2 8h9.6" />
  </Icon>
)

export const TrashIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M2.8 4.4h10.4M6.4 4.4V2.8h3.2v1.6M4.2 4.4l.6 8.8h6.4l.6-8.8" />
    <path d="M6.7 7v3.6M9.3 7v3.6" />
  </Icon>
)

export const CalendarIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.8" />
    <path d="M2.5 6.8h11M5.5 2v3M10.5 2v3" />
  </Icon>
)

export const CheckIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="m3.2 8.4 3.2 3.2 6.4-7" />
  </Icon>
)

export const CrossIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
)

export const QuestionIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <circle cx="8" cy="8" r="6" />
    <path d="M6.3 6.4a1.8 1.8 0 1 1 2.6 1.6c-.6.3-.9.7-.9 1.3" />
    <path d="M8 11.4v.1" />
  </Icon>
)

export const AlertIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M8 2.4 14 13H2L8 2.4Z" />
    <path d="M8 6.6v3M8 11.3v.1" />
  </Icon>
)

export const ChatIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M2.5 4.3A1.8 1.8 0 0 1 4.3 2.5h7.4a1.8 1.8 0 0 1 1.8 1.8v4.9a1.8 1.8 0 0 1-1.8 1.8H7l-3 2.5V11a1.8 1.8 0 0 1-1.5-1.8V4.3Z" />
  </Icon>
)

export const CloudIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M4.6 12.6a3 3 0 0 1-.4-6 4 4 0 0 1 7.7-.7 3.4 3.4 0 0 1-.3 6.7H4.6Z" />
  </Icon>
)

export const ComputerIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="3" y="3.2" width="10" height="7.2" rx="1.2" />
    <path d="M1.6 12.8h12.8" />
  </Icon>
)

export const MicIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="5.5" y="1.6" width="5" height="7.9" rx="2.5" />
    <path d="M3.3 7.3a4.7 4.7 0 0 0 9.4 0M8 12v2.4M5.8 14.4h4.4" />
  </Icon>
)

export const PlayIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M5 3.2v9.6L12.6 8 5 3.2Z" />
  </Icon>
)

/** A window with a column at its left. */
export const SidebarIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="2" y="3" width="12" height="10" rx="2" />
    <path d="M6.4 3v10" />
  </Icon>
)

export const CopyIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5" />
  </Icon>
)

export const LinkOutIcon = (props: IconProps): React.JSX.Element => (
  <Icon {...props}>
    <path d="M9 3h4v4M13 3 7.5 8.5M11.5 9.5v2.7a.8.8 0 0 1-.8.8H3.8a.8.8 0 0 1-.8-.8V5.3a.8.8 0 0 1 .8-.8h2.7" />
  </Icon>
)
