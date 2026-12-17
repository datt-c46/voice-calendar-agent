import { saveDeviceSettings, type SidePanel } from '../utils/deviceSettings'
import { useDeviceSettings } from './useDeviceSettings'
import { useMediaQuery } from './useMediaQuery'

/** From this width on the cards have their place in the right column (see the grid in main.css). */
const SIDE_COLUMN = '(min-width: 860px)'

export interface Fold {
  /** Only there a card can be folded; in one column each has its own way to stay small. */
  inColumn: boolean
  /** Only its title line is shown. */
  folded: boolean
  toggle: () => void
}

/** Whether the user folded a card of the right column into one line; this machine remembers it. */
export function useFold(panel: SidePanel): Fold {
  const inColumn = useMediaQuery(SIDE_COLUMN)
  const { folded } = useDeviceSettings()
  const others = folded.filter((one) => one !== panel)
  const isFolded = others.length < folded.length
  return {
    inColumn,
    folded: inColumn && isFolded,
    toggle: () => saveDeviceSettings({ folded: isFolded ? others : [...folded, panel] })
  }
}
