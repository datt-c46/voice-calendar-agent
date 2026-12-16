/** A piece of an answer: words, or code to set apart. */
export interface AnswerPart {
  text: string
  /** Set for code: the language named behind the opening ```, "" when none is. */
  code?: string
}

/** Code between lines of ```; the last one is missing in an answer that was cut. The same rule as in voice-backend. */
const CODE_RE = /^([ \t]*)```([^\n]*)\n([\s\S]*?)(?:^[ \t]*```[ \t]*$|(?![\s\S]))/gmu
const FIRST_LINES_RE = /^(?:[ \t]*\n)+/

/** Code stands in its own box: the empty lines around it are left out, and so is the indentation of its fence. */
export function splitAnswer(answer: string): AnswerPart[] {
  const parts: AnswerPart[] = []
  const addWords = (text: string): void => {
    const words = text.replace(FIRST_LINES_RE, '').trimEnd()
    if (words) parts.push({ text: words })
  }
  let at = 0
  for (const match of answer.matchAll(CODE_RE)) {
    const [block, indent, language, code] = match
    addWords(answer.slice(at, match.index))
    const lines = code.replace(/\n$/, '').split('\n')
    const text = lines.map((line) => (line.startsWith(indent) ? line.slice(indent.length) : line))
    if (code.trim()) parts.push({ text: text.join('\n'), code: language.trim().split(/\s/)[0] })
    at = match.index + block.length
  }
  if (at === 0) return [{ text: answer }]
  addWords(answer.slice(at))
  return parts
}

const LONG_ANSWER = 160

/** An answer somebody may want to use elsewhere: a letter, a translation, a plan, a piece of code. */
export function isWorthCopying(answer: string): boolean {
  return answer.length > LONG_ANSWER || answer.includes('\n')
}
