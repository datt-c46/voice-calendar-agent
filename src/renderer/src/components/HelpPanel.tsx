import { useId } from 'react'
import { useText } from '../hooks/useText'
import { HELP_SECTIONS, type GuideId } from '../tour/guides'
import { WorkspaceDialog } from './WorkspaceDialog'
import './help-panel.css'

/** Help: the guides, by section; choosing one closes the panel and starts it. */
export function HelpPanel({
  onGuide,
  onClose
}: {
  onGuide: (id: GuideId) => void
  onClose: () => void
}): React.JSX.Element {
  const { help } = useText()
  const id = useId()
  return (
    <WorkspaceDialog title={help.title} className="help-panel" lightDismiss onClose={onClose}>
      <p className="help-about">{help.about}</p>
      {HELP_SECTIONS.map((section) => (
        <section key={section.id} className="help-section" aria-labelledby={`${id}-${section.id}`}>
          <h3 id={`${id}-${section.id}`}>{help.sections[section.id]}</h3>
          <ul className="help-guides">
            {section.guides.map((guide) => (
              <li key={guide}>
                <button
                  type="button"
                  className="help-guide"
                  data-guide={guide}
                  // Named by its title alone: the line under it is read after, once.
                  aria-labelledby={`${id}-${guide}-name`}
                  aria-describedby={`${id}-${guide}-about`}
                  onClick={() => onGuide(guide)}
                >
                  <span id={`${id}-${guide}-name`} className="help-guide-name">
                    {help.guides[guide].name}
                  </span>
                  <span id={`${id}-${guide}-about`} className="help-guide-about">
                    {help.guides[guide].about}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </WorkspaceDialog>
  )
}
