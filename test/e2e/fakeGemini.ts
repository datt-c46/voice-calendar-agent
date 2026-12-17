/**
 * Local stand-in for the Gemini REST API (`POST /v1beta/models/<model>:generateContent`, `:streamGenerateContent` for
 * speech, and `GET /v1beta/models`, which voice-backend uses to check a user's key). voice-backend's @google/genai
 * client is pointed at it with GOOGLE_GEMINI_BASE_URL, so the real STT and TTS code paths run end to end without a
 * Google account or network access.
 */
import http from 'node:http'
import type { AddressInfo } from 'node:net'

/** The fake refuses this key, as Google does with a mistyped one; it accepts every other. */
export const REFUSED_GEMINI_KEY = 'e2e-refused-gemini-key'

export interface GeminiCall {
  path: string
  model: string
  hasAudio: boolean
  audioMimeType: string | null
  audioBytes: number
}

export interface FakeGemini {
  url: string
  /** Transcripts returned in order for audio requests; an empty queue answers "" (silence). */
  transcripts: string[]
  calls: GeminiCall[]
  /** Answer the next `count` audio requests with this HTTP status (e.g. 503 overload). */
  fail: { status: number; count: number } | null
  /** HTTP status of the answers to requests without audio. */
  textStatus: number
  /** What the model writes when it gets no audio. */
  textAnswer: string
  /** The texts it was asked to read aloud. */
  spoken: string[]
  /** HTTP status of the answers to those. */
  speechStatus: number
  /** It thinks until this is done, when it gets no audio. */
  thinking?: Promise<void>
  /** Names a conversation after the messages it gets of it; without a pause for thought. */
  titleOf(said: string[]): string
  close(): Promise<void>
}

interface Part {
  text?: string
  inlineData?: { mimeType?: string; data?: string }
}

/** The messages of each conversation that voice-backend wants a title for, by its number; none: it asks something else. */
function toBeNamed(parts: readonly Part[]): Map<number, string[]> {
  const conversations = new Map<number, string[]>()
  for (const { text } of parts) {
    for (const one of text?.split('\n\n') ?? []) {
      const [, number, said] = /^Conversation (\d+) \(\w[\w ]*\):\n(- [^]*)$/.exec(one) ?? []
      if (number) conversations.set(Number(number), said.slice(2).split('\n- '))
    }
  }
  return conversations
}

/** Two seconds of silence, as Gemini sends it. */
const SPEECH = {
  mimeType: 'audio/L16;codec=pcm;rate=24000',
  data: Buffer.alloc(2 * 24_000 * 2).toString('base64')
}

export async function startFakeGemini(): Promise<FakeGemini> {
  const fake: Omit<FakeGemini, 'url' | 'close'> = {
    transcripts: [],
    calls: [],
    fail: null,
    textStatus: 200,
    textAnswer: '',
    spoken: [],
    speechStatus: 200,
    titleOf: ([first]) => first ?? ''
  }

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', async () => {
      const path = (req.url ?? '').split('?')[0] ?? ''
      if (req.method === 'GET' && path.endsWith('/models')) {
        const refused = req.headers['x-goog-api-key'] === REFUSED_GEMINI_KEY
        res.writeHead(refused ? 400 : 200, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify(
            refused
              ? { error: { code: 400, message: 'API key not valid', status: 'INVALID_ARGUMENT' } }
              : { models: [{ name: 'models/fake' }] }
          )
        )
        return
      }
      const match = /\/models\/([^/:]+):(generateContent|streamGenerateContent)$/.exec(path)
      if (req.method !== 'POST' || !match) {
        res.writeHead(404, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { code: 404, message: 'not found', status: 'NOT_FOUND' } }))
        return
      }
      let parts: Part[] = []
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          contents?: Array<{ parts?: Part[] }>
        }
        parts = body.contents?.flatMap((c) => c.parts ?? []) ?? []
      } catch {
        // malformed body: treated as a text request
      }
      if (match[2] === 'streamGenerateContent') {
        fake.spoken.push(parts.map(({ text }) => text ?? '').join(''))
        const { speechStatus } = fake
        if (speechStatus === 200) {
          const content = { role: 'model', parts: [{ inlineData: SPEECH }] }
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          res.end(
            `data: ${JSON.stringify({ candidates: [{ content, finishReason: 'STOP' }] })}\n\n`
          )
        } else {
          res.writeHead(speechStatus, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ error: { code: speechStatus, message: 'fake failure' } }))
        }
        return
      }
      const audio = parts.find((p) => p.inlineData)?.inlineData
      const unnamed = toBeNamed(parts)
      fake.calls.push({
        path,
        model: match[1] ?? '',
        hasAudio: !!audio,
        audioMimeType: audio?.mimeType ?? null,
        audioBytes: audio?.data ? Buffer.from(audio.data, 'base64').length : 0
      })
      if (!audio && unnamed.size === 0) await fake.thinking
      let status = audio ? 200 : fake.textStatus
      if (audio && fake.fail && fake.fail.count > 0) {
        status = fake.fail.status
        fake.fail.count--
      }
      if (status !== 200) {
        res.writeHead(status, { 'content-type': 'application/json' })
        res.end(
          JSON.stringify({
            error: { code: status, message: 'fake failure', status: 'UNAVAILABLE' }
          })
        )
        return
      }
      const titles = [...unnamed].map(([conversation, said]) => ({
        conversation,
        title: fake.titleOf(said)
      }))
      const written = titles.length > 0 ? JSON.stringify({ titles }) : fake.textAnswer
      const text = audio ? (fake.transcripts.shift() ?? '') : written
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          candidates: [
            { content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', index: 0 }
          ],
          usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 }
        })
      )
    })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return Object.assign(fake, {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      })
  })
}
