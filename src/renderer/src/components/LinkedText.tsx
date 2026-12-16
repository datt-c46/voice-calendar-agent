import React from 'react'
import { splitLinks } from '../utils/links'

/**
 * A message with the web addresses in it as links (the link of an event in Google Calendar). A click opens the system
 * browser: the main process lets only `http(s)` addresses out of the window.
 */
export const LinkedText: React.FC<{ text: string }> = ({ text }) => (
  <>
    {splitLinks(text).map((part, i) =>
      part.url ? (
        <a
          key={i}
          className="message-link"
          href={part.url}
          target="_blank"
          rel="noreferrer noopener"
        >
          {part.text}
        </a>
      ) : (
        <React.Fragment key={i}>{part.text}</React.Fragment>
      )
    )}
  </>
)
