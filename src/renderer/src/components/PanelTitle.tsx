import type { ReactNode } from 'react'
import type { Fold } from '../hooks/useFold'
import './panel-title.css'

/** The title of a card in the right column: a click folds the card into this one line, and unfolds it again. */
export function PanelTitle({
  title,
  fold,
  children
}: {
  title: string
  fold: Fold
  /** What the folded card still tells. */
  children?: ReactNode
}): React.JSX.Element {
  return (
    <h2 className="panel-title">
      {fold.inColumn ? (
        <button
          className="fold-btn"
          type="button"
          aria-expanded={!fold.folded}
          onClick={fold.toggle}
        >
          <span className="fold-name">{title}</span>
          {fold.folded && children}
        </button>
      ) : (
        title
      )}
    </h2>
  )
}
