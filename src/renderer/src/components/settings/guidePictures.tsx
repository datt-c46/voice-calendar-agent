/**
 * The pictures of the guide to a free Gemini key (ModelGuide.tsx): Google AI Studio drawn as a sketch in the colours of
 * the app, so it reads in light and dark and does not go out of date the way a screenshot does. Google's pages keep
 * their English labels; what is to be clicked has a ring and an arrow from a callout in the user's language. Drawn
 * inline, as the page shows no picture from elsewhere. Colours and weights are in model-guide.css; texts are filled
 * with their `color`, as every other text is.
 */
import type { ReactNode } from 'react'
import { CopyIcon, LinkOutIcon } from '../icons'

export type GuideStep = 'open' | 'signIn' | 'create' | 'copy'

const WIDTH = 260
const HEIGHT = 140
/** Font sizes, in units of the picture, which is drawn about as many pixels wide. */
const SMALL = 9
const LABEL = 10
const CALLOUT = 11
const TITLE = 12

interface Box {
  x: number
  y: number
  width: number
  height: number
}

type Point = readonly [number, number]

/** About how wide a text is drawn: Chinese characters as wide as the font is high, the others a little over half. */
function widthOf(text: string, size: number): number {
  let width = 0
  for (const char of text)
    width += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(char) ? size : size * 0.62
  return width
}

/** The picture of a step. `label`: what it shows, for a screen reader; `callout`: says to click what is ringed. */
export function GuidePicture({
  step,
  label,
  callout
}: {
  step: GuideStep
  label: string
  callout: string
}): React.JSX.Element {
  return (
    <svg className="guide-picture" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={label}>
      {SCENES[step](callout)}
    </svg>
  )
}

const SCENES: Record<GuideStep, (callout: string) => ReactNode> = {
  // The button of the guide, and the page it opens in the browser.
  open: (callout) => (
    <>
      <Browser x={56} y={6} width={198} height={84} address="aistudio.google.com">
        <Bar x={64} y={38} width={30} />
        <Bar x={64} y={50} width={24} />
        <Bar x={64} y={62} width={30} />
        <text className="pic-strong" x={108} y={45} fontSize={TITLE}>
          API Keys
        </text>
        <Bar x={108} y={56} width={128} strong />
        <Bar x={108} y={68} width={104} />
        <Bar x={108} y={80} width={116} />
      </Browser>
      <rect className="pic-primary" x={10} y={100} width={104} height={28} rx={8} />
      <g className="pic-on-primary" transform="translate(21 108)">
        <LinkOutIcon size={12} />
      </g>
      <text className="pic-on-primary pic-label" x={39} y={118} fontSize={CALLOUT}>
        AI Studio
      </text>
      <Callout
        ring={{ x: 5, y: 95, width: 114, height: 38 }}
        text={callout}
        place={{ left: 140, y: 104 }}
        from="left"
        to={[123, 114]}
      />
    </>
  ),
  // The account to sign in with, and the terms to accept on the first visit.
  signIn: (callout) => (
    <>
      <Browser x={6} y={6} width={248} height={128} address="accounts.google.com">
        <rect className="pic-card" x={128} y={36} width={120} height={88} rx={8} />
        <Bar x={140} y={46} width={44} height={7} strong />
        <circle className="pic-avatar" cx={150} cy={74} r={9} />
        <Bar x={165} y={69} width={62} strong />
        <Bar x={165} y={78} width={72} height={4} />
        <rect className="pic-primary" x={140} y={100} width={10} height={10} rx={2.5} />
        <path className="pic-tick" d="M142.4 105.2l2.1 2.1 3.4-4.3" />
        <Bar x={156} y={101} width={80} height={4} />
        <Bar x={156} y={108} width={52} height={4} />
      </Browser>
      <Callout
        ring={{ x: 134, y: 60, width: 108, height: 28 }}
        text={callout}
        place={{ left: 10, y: 64 }}
        from="right"
        to={[131, 74]}
      />
    </>
  ),
  // The page of the keys, with its button at the top right.
  create: (callout) => (
    <>
      <Browser x={6} y={6} width={248} height={128} address="aistudio.google.com/apikey">
        <Bar x={15} y={40} width={34} />
        <rect className="pic-muted" x={11} y={49} width={46} height={13} rx={6.5} />
        <Bar x={15} y={53} width={30} strong />
        <Bar x={15} y={68} width={30} />
        <Bar x={15} y={80} width={34} />
        <path className="pic-rule" d="M64 28.5V134" />
        <text className="pic-strong" x={76} y={49} fontSize={TITLE}>
          API Keys
        </text>
        <rect className="pic-button" x={148} y={36} width={98} height={20} rx={10} />
        <text className="pic-label" x={197} y={49.5} fontSize={LABEL} textAnchor="middle">
          Create API key
        </text>
        <Bar x={76} y={72} width={164} height={4} strong />
        <Bar x={76} y={86} width={112} />
        <Bar x={76} y={100} width={92} />
        <Bar x={76} y={114} width={104} />
      </Browser>
      <Callout
        ring={{ x: 143, y: 31, width: 108, height: 30 }}
        text={callout}
        place={{ right: 246, y: 100 }}
        from="top"
        to={[197, 64]}
      />
    </>
  ),
  // A key in the list, with the icon that copies it at the end of its row.
  copy: (callout) => (
    <>
      <Browser x={6} y={6} width={248} height={128} address="aistudio.google.com/apikey">
        <text className="pic-strong" x={18} y={47} fontSize={TITLE}>
          API Keys
        </text>
        <Bar x={18} y={56} width={40} height={4} strong />
        <Bar x={120} y={56} width={30} height={4} strong />
        <path className="pic-rule" d="M14 65.5H246M14 96.5H246" />
        <text className="pic-label" x={18} y={85} fontSize={LABEL}>
          Gemini API Key
        </text>
        <text className="pic-soft pic-mono" x={120} y={85} fontSize={LABEL}>
          AQ.Ab…
        </text>
        <rect className="pic-button" x={212} y={71} width={24} height={20} rx={5} />
        <g className="pic-icon" transform="translate(217.5 74.5)">
          <CopyIcon size={13} />
        </g>
        <Bar x={18} y={108} width={70} />
        <Bar x={120} y={108} width={50} />
      </Browser>
      <Callout
        ring={{ x: 207, y: 66, width: 34, height: 30 }}
        text={callout}
        place={{ right: 192, y: 104 }}
        from="right"
        to={[209, 99]}
      />
    </>
  )
}

/** A window of the browser: its bar with the address, and the page under it. */
function Browser({
  address,
  children,
  ...box
}: Box & { address: string; children: ReactNode }): React.JSX.Element {
  const { x, y, width, height } = box
  const bar = 22
  return (
    <g>
      <rect className="pic-page" x={x} y={y} width={width} height={height} rx={8} />
      <path
        className="pic-muted"
        d={`M${x} ${y + bar}V${y + 8}a8 8 0 0 1 8-8H${x + width - 8}a8 8 0 0 1 8 8V${y + bar}Z`}
      />
      <path className="pic-rule" d={`M${x} ${y + bar + 0.5}H${x + width}`} />
      {[10, 18, 26].map((left) => (
        <circle key={left} className="pic-dot" cx={x + left} cy={y + bar / 2} r={2.4} />
      ))}
      <rect
        className="pic-address"
        x={x + 36}
        y={y + 4.5}
        width={width - 44}
        height={13}
        rx={6.5}
      />
      <text className="pic-soft" x={x + 44} y={y + 14.2} fontSize={SMALL}>
        {address}
      </text>
      {children}
      <rect className="pic-edge" x={x} y={y} width={width} height={height} rx={8} />
    </g>
  )
}

/** A grey bar where the page has a text that does not matter here. */
function Bar({
  height = 5,
  strong = false,
  ...at
}: Omit<Box, 'height'> & { height?: number; strong?: boolean }): React.JSX.Element {
  return (
    <rect
      className={strong ? 'pic-bar-strong' : 'pic-bar'}
      {...at}
      height={height}
      rx={height / 2}
    />
  )
}

/**
 * What to click: a ring around it, and an arrow to it from a callout. `place`: the top of the callout, and its left or
 * its right edge, as its width depends on the language; `from`: the side of the callout where the arrow starts.
 */
function Callout({
  ring,
  text,
  place,
  from,
  to
}: {
  ring: Box
  text: string
  place: { y: number } & ({ left: number } | { right: number })
  from: 'top' | 'left' | 'right'
  to: Point
}): React.JSX.Element {
  const height = 20
  const width = Math.ceil(widthOf(text, CALLOUT) + 22)
  const x = 'left' in place ? place.left : place.right - width
  const { y } = place
  const start: Point =
    from === 'top'
      ? [x + width / 2, y]
      : from === 'left'
        ? [x, y + height / 2]
        : [x + width, y + height / 2]
  const [line, head] = arrow(start, to)
  return (
    <g>
      <rect className="pic-ring" {...ring} rx={Math.min(ring.height / 2, 14)} />
      <path className="pic-arrow" d={line} />
      <path className="pic-arrow-head" d={head} />
      <rect className="pic-pill" x={x} y={y} width={width} height={height} rx={height / 2} />
      <text
        className="pic-callout"
        x={x + width / 2}
        y={y + 14}
        fontSize={CALLOUT}
        textAnchor="middle"
      >
        {text}
      </text>
    </g>
  )
}

/** A line from `from` that stops short of `to`, and the head of the arrow with its point at `to`. */
function arrow(from: Point, to: Point): [line: string, head: string] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const length = Math.hypot(dx, dy) || 1
  const [ux, uy] = [dx / length, dy / length]
  const point = (along: number, across: number): string =>
    `${(to[0] - ux * along - uy * across).toFixed(1)} ${(to[1] - uy * along + ux * across).toFixed(1)}`
  return [
    `M${from[0]} ${from[1]}L${point(5, 0)}`,
    `M${to[0]} ${to[1]}L${point(7, 4)}L${point(7, -4)}Z`
  ]
}
