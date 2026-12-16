import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { isWorthCopying, splitAnswer } from '../src/renderer/src/utils/answerText'

const lines = (...all: string[]): string => all.join('\n')

describe('code in an answer', () => {
  it('is set apart from the words, without the fences and the empty lines around it', () => {
    const answer = lines(
      'Dùng hàm này:',
      '',
      '```ts',
      'const a = 1',
      '',
      'if (a) {',
      '  run()',
      '}',
      '```',
      '',
      'Gọi nó khi bấm nút.'
    )
    assert.deepEqual(splitAnswer(answer), [
      { text: 'Dùng hàm này:' },
      { text: 'const a = 1\n\nif (a) {\n  run()\n}', code: 'ts' },
      { text: 'Gọi nó khi bấm nút.' }
    ])
  })

  it('may come first, last, several times and without a language', () => {
    const answer = lines('```', 'ls -la', '```', 'Hoặc:', '```bash title="x"', 'du -sh .', '```')
    assert.deepEqual(splitAnswer(answer), [
      { text: 'ls -la', code: '' },
      { text: 'Hoặc:' },
      { text: 'du -sh .', code: 'bash' }
    ])
  })

  it('reaches to the end of an answer that was cut inside it', () => {
    assert.deepEqual(splitAnswer('Đây:\n```sql\nSELECT 1\nFROM t'), [
      { text: 'Đây:' },
      { text: 'SELECT 1\nFROM t', code: 'sql' }
    ])
  })

  it('in a list loses the indentation of its fence, not its own', () => {
    const answer = lines('1. Cài đặt:', '   ```', '   npm i', '     --save', '   ```', '2. Chạy')
    assert.deepEqual(splitAnswer(answer), [
      { text: '1. Cài đặt:' },
      { text: 'npm i\n  --save', code: '' },
      { text: '2. Chạy' }
    ])
  })

  it('leaves every other text as it is', () => {
    for (const answer of ['Chào bạn!', '  Dòng 1\n\n\tDòng 2\n', 'Gõ ``` để mở một đoạn mã.', '']) {
      assert.deepEqual(splitAnswer(answer), [{ text: answer }])
    }
  })

  it('shows nothing for an empty block', () => {
    assert.deepEqual(splitAnswer('Trống:\n```\n\n```'), [{ text: 'Trống:' }])
  })

  it('is found quickly in a long text', () => {
    const spaces = `${' '.repeat(50_000)}x`
    const start = performance.now()
    for (const fences of [0, 3000, 3001]) splitAnswer('```\n'.repeat(fences) + spaces)
    splitAnswer(`${spaces}\n\`\`\`\ncode\n\`\`\`\n${spaces}`)
    assert.ok(performance.now() - start < 500)
  })
})

describe('the button that copies an answer', () => {
  it('is there for what can be used elsewhere, not for a short reply', () => {
    assert.equal(isWorthCopying('Không có gì, rất vui được giúp bạn!'), false)
    assert.equal(isWorthCopying('Kính gửi anh Nam,\nEm xin phép nghỉ ngày mai.'), true)
    assert.equal(isWorthCopying('a'.repeat(161)), true)
  })
})
