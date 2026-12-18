import { saveDeviceSettings, type SidePanel } from '../utils/deviceSettings'
import { useDeviceSettings } from './useDeviceSettings'
import { useMediaQuery } from './useMediaQuery'

/**
 * From these widths on each card has its place in a column (see the grid in main.css): the calendar on the left from
 * 860 px, the samples and the voice on the right from 1120 px.
 */
const IN_COLUMN: Readonly<Record<SidePanel, string>> = {
  agenda: '(min-width: 860px)',
  voice: '(min-width: 1120px)',
  samples: '(min-width: 1120px)'
}

export interface Fold {
  /** Only there a card can be folded; in one column each has its own way to stay small. */
  inColumn: boolean
  /** Only its title line is shown. */
  folded: boolean
  toggle: () => void
}

/** Whether the user folded a card of a column into one line; this machine remembers it. */
export function useFold(panel: SidePanel): Fold {
  const inColumn = useMediaQuery(IN_COLUMN[panel])
  const { folded } = useDeviceSettings()
  const others = folded.filter((one) => one !== panel)
  const isFolded = others.length < folded.length
  return {
    inColumn,
    folded: inColumn && isFolded,
    toggle: () => saveDeviceSettings({ folded: isFolded ? others : [...folded, panel] })
  }
}
