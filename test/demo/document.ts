/** The conversations as they stand in `docs/demo-scenarios.md`, between two marks: written from `scenarios.ts`. */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { type DemoLanguage, type DemoScenario, SCENARIOS } from './scenarios'

export const DOCUMENT = resolve(__dirname, '../../docs/demo-scenarios.md')
const BEGIN =
  '<!-- Các kịch bản: ghi bằng `pnpm demo:check --write` -->\n\n<!-- prettier-ignore-start -->'
const END = '<!-- prettier-ignore-end -->'

const NEEDS_LANGUAGE: Record<DemoLanguage, string> = {
  vi: '',
  en: 'Trước đó đổi ngôn ngữ sang **English** (Cài đặt → Chung).',
  zh: 'Trước đó đổi ngôn ngữ sang **中文** (Settings → General).'
}

const cell = (text: string): string => text.replaceAll('|', '\\|').replaceAll('\n', '<br>')

function section(
  { title, shows, language = 'vi', steps, calendar }: DemoScenario,
  index: number
): string {
  const before = SCENARIOS[index - 1]?.calendar ?? []
  const added = calendar.filter((line) => !before.includes(line))
  const gone = before.filter((line) => !calendar.includes(line))
  const changes = [...added.map((line) => `- ${line}`), ...gone.map((line) => `- ~~${line}~~`)]
  return [
    `### ${index + 1}. ${title}`,
    shows,
    ...(NEEDS_LANGUAGE[language] ? [NEEDS_LANGUAGE[language]] : []),
    [
      '| Bạn nói | Trợ lý trả lời |',
      '| --- | --- |',
      ...steps.map(
        (step) =>
          `| ${'say' in step ? cell(step.say) : `_bấm_ **${cell(step.press)}**`} | ${cell(step.reply)}${step.orElse ? ' _(mỗi lần một câu khác)_' : ''} |`
      )
    ].join('\n'),
    changes.length > 0 ? `Trên lịch sau đó:\n\n${changes.join('\n')}` : 'Lịch không thay đổi.'
  ].join('\n\n')
}

/** The part of the document that the conversations are in. */
export const scenarioPart = (): string => [BEGIN, ...SCENARIOS.map(section), END].join('\n\n')

/** What the document has there now. */
export function writtenPart(document = readFileSync(DOCUMENT, 'utf8')): string {
  return document.slice(document.indexOf(BEGIN), document.indexOf(END) + END.length)
}

export function writeScenarios(): string {
  const document = readFileSync(DOCUMENT, 'utf8')
  if (!document.includes(BEGIN) || !document.includes(END))
    throw new Error(`${DOCUMENT} has no place for them`)
  writeFileSync(
    DOCUMENT,
    document.replace(writtenPart(document), () => scenarioPart())
  )
  return DOCUMENT
}
