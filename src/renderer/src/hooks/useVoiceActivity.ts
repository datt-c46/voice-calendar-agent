import { useCallback, useEffect, useRef, useState } from 'react'
import { MicVAD, RealTimeVADOptions } from '@ricky0123/vad-web'
import { useMicrophone } from './useMicrophone'
import { float32ToWavBase64 } from '../utils/audioEncoder'
import { playSound } from '../sounds/player'
import { defaultTtsService } from '../services/tts/ttsService'
import { spokenReply } from '../services/tts/responseFormatter'
import { createMockResponseStream } from '../services/streaming'
import { TTSQueueProgress } from '../services/tts/types'
import { defaultLatencyTracker, LatencyMetrics } from '../services/telemetry'
import { parseIpcError } from '../../../shared/errors'
import { getLang, text } from '../../../shared/i18n'
import { vadAssetBaseUrl } from '../utils/vadAssets'
import { stateAfterPlayback } from '../utils/voiceState'
import { commandWords, readHeardSpeech } from '../utils/heardSpeech'
import { IdleClock } from '../utils/idleClock'
import { deviceSettings } from '../utils/deviceSettings'
import { END_OF_SPEECH_PAUSE_MS } from '../../../shared/speech'
import type { AgentCommandResult, LocalSpeechResult } from '../../../shared/ipc'
import type { TtsFallback } from '../../../shared/backend'

export type VadState =
  | 'idle'
  /** Microphone on, waiting for the wake phrase: speech is checked on this machine and goes nowhere else. */
  | 'asleep'
  | 'initializing'
  | 'listening'
  | 'speaking'
  | 'speech-ended'
  | 'transcribing'
  | 'processing'
  | 'speaking-assistant'
  | 'success'
  | 'error'

export interface LastSpeechInfo {
  durationMs: number
  timestamp: number
  samples: number
}

export interface PipelineLatency {
  sttMs: number
  agentMs: number
  ttsMs?: number
  totalMs: number
  ttfaMs?: number
  ttfsMs?: number
  interactionId?: string
}

/** voice-backend agent answer (see shared/ipc). */
export type AgentExecutionResult = AgentCommandResult

export interface UseVoiceActivityOptions {
  onVoiceCommand?: (text: string) => Promise<AgentExecutionResult | undefined>
  isAssistantSpeaking?: boolean
  /** Wake phrase mode: go back to waiting for the phrase after a while without commands. */
  sleepWhenIdle?: boolean
}

/** `awake` takes every utterance as a command; `asleep` waits for the wake phrase. */
export type ListenMode = 'awake' | 'asleep'

/** The on-device model's reading of the audio; null when it is not installed or fails. */
async function listenLocally(audio: Float32Array): Promise<LocalSpeechResult | null> {
  try {
    return await window.api.listenLocally(audio)
  } catch (err) {
    console.warn('[STT] On-device recognition failed:', parseIpcError(err).message)
    return null
  }
}

export interface UseVoiceActivityReturn {
  vadState: VadState
  isSpeechDetected: boolean
  start: (mode?: ListenMode) => Promise<void>
  stop: () => void
  audioLevel: number
  error: string | null
  speechCount: number
  lastSpeechInfo: LastSpeechInfo | null
  transcription: string | null
  transcriptionLatencyMs: number | null
  transcriptionLanguage: string | undefined
  agentResult: AgentExecutionResult | null
  pipelineLatency: PipelineLatency | null
  latencyMetrics: LatencyMetrics | null
  interactionId: string | null
  clearTranscription: () => void
  isAssistantSpeaking: boolean
  ttsWarning: string | null
  /** Piper read the last answer instead of the chosen Gemini voice, for this reason; `ttsWarning` says it. */
  ttsFallback: TtsFallback | null
  ttsProgress?: TTSQueueProgress
  stopSpeaking: () => void
  speakResponse: (text?: string) => Promise<void>
}

export function useVoiceActivity(options?: UseVoiceActivityOptions): UseVoiceActivityReturn {
  const { onVoiceCommand, sleepWhenIdle = false } = options || {}
  const mic = useMicrophone()
  const [vadState, setVadState] = useState<VadState>('idle')
  const [isSpeechDetected, setIsSpeechDetected] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [speechCount, setSpeechCount] = useState<number>(0)
  const [lastSpeechInfo, setLastSpeechInfo] = useState<LastSpeechInfo | null>(null)

  // STT Transcription & Agent execution state
  const [transcription, setTranscription] = useState<string | null>(null)
  const [transcriptionLatencyMs, setTranscriptionLatencyMs] = useState<number | null>(null)
  const [transcriptionLanguage, setTranscriptionLanguage] = useState<string | undefined>(undefined)
  const [agentResult, setAgentResult] = useState<AgentExecutionResult | null>(null)
  const [pipelineLatency, setPipelineLatency] = useState<PipelineLatency | null>(null)
  const [latencyMetrics, setLatencyMetrics] = useState<LatencyMetrics | null>(null)
  const [interactionId, setInteractionId] = useState<string | null>(null)

  // TTS State & Feedback Loop Prevention
  const [isAssistantSpeaking, setIsAssistantSpeaking] = useState<boolean>(false)
  const [ttsWarning, setTtsWarning] = useState<string | null>(null)
  const [ttsFallback, setTtsFallback] = useState<TtsFallback | null>(null)
  const [ttsProgress, setTtsProgress] = useState<TTSQueueProgress | undefined>(undefined)
  const isAssistantSpeakingRef = useRef<boolean>(false)
  const assistantCooldownUntilRef = useRef<number>(0)

  const vadRef = useRef<MicVAD | null>(null)
  const listenVersion = useRef(0)
  const speechStartTimestampRef = useRef<number | null>(null)
  const speechEndTimeoutRef = useRef<number | null>(null)
  const isProcessingRef = useRef<boolean>(false)
  const modeRef = useRef<ListenMode>('awake')
  /** Someone is talking right now (do not fall asleep in the middle of a sentence). */
  const inSpeechRef = useRef<boolean>(false)
  const idleClock = useRef(new IdleClock())

  // Subscribe to TTS Service status
  useEffect(() => {
    void defaultTtsService.initialize()
    const unsub = defaultTtsService.subscribe((ttsStatus) => {
      setIsAssistantSpeaking(ttsStatus.isSpeaking)
      setTtsWarning(ttsStatus.warning)
      setTtsFallback(ttsStatus.fallback ?? null)
      setTtsProgress(ttsStatus.progress)

      if (isAssistantSpeakingRef.current && !ttsStatus.isSpeaking) {
        // Speech ended; add 400ms cooldown to ensure speaker acoustics clear
        assistantCooldownUntilRef.current = Date.now() + 400
      }
      isAssistantSpeakingRef.current = ttsStatus.isSpeaking
    })

    return () => {
      unsub()
      defaultTtsService.stop()
    }
  }, [])

  // Internal helper to stop VAD instance cleanly
  const destroyVad = useCallback(async (): Promise<void> => {
    if (speechEndTimeoutRef.current !== null) {
      clearTimeout(speechEndTimeoutRef.current)
      speechEndTimeoutRef.current = null
    }

    if (vadRef.current) {
      try {
        const previous = vadRef.current
        vadRef.current = null
        await previous.destroy()
      } catch (destroyErr) {
        console.warn('[VAD] Warning during VAD destroy:', destroyErr)
      }
    }
  }, [])

  const stop = useCallback((): void => {
    if (vadState === 'idle') {
      return
    }

    defaultLatencyTracker.recordCancel('User stopped microphone')
    if (vadRef.current && modeRef.current === 'awake') playSound('waiting')
    listenVersion.current++
    isProcessingRef.current = false
    inSpeechRef.current = false
    modeRef.current = 'awake'
    defaultTtsService.stop()
    isAssistantSpeakingRef.current = false
    void destroyVad()
    mic.stop()
    setVadState('idle')
    setIsSpeechDetected(false)
  }, [vadState, destroyVad, mic])

  /** Called by the wake phrase or the button: every utterance is a command from now on. */
  const wakeUp = useCallback((): void => {
    modeRef.current = 'awake'
    idleClock.current.restart(Date.now())
    setError(null)
    setVadState('listening')
    playSound('listening')
  }, [])

  // Wake phrase mode: after a while without an understood command, wait for the phrase again.
  useEffect(() => {
    if (!sleepWhenIdle) return
    idleClock.current.restart(Date.now())
    const timer = window.setInterval(() => {
      if (modeRef.current === 'asleep' || !vadRef.current) return
      const busy = isProcessingRef.current || isAssistantSpeakingRef.current
      const limitMs = deviceSettings().awakeSeconds * 1000
      const expired = idleClock.current.tick(Date.now(), busy, limitMs)
      if (!expired || busy || inSpeechRef.current) return
      if (speechEndTimeoutRef.current !== null) clearTimeout(speechEndTimeoutRef.current)
      speechEndTimeoutRef.current = null
      modeRef.current = 'asleep'
      setIsSpeechDetected(false)
      setError(null)
      setVadState('asleep')
      playSound('waiting')
      console.log('[Wake] No command for a while: waiting for the wake phrase again')
    }, 500)
    return () => window.clearInterval(timer)
  }, [sleepWhenIdle])

  const stopSpeaking = useCallback((): void => {
    defaultLatencyTracker.recordCancel('User stopped assistant speaking')
    defaultTtsService.stop()
    setIsAssistantSpeaking(false)
    isAssistantSpeakingRef.current = false
    assistantCooldownUntilRef.current = Date.now() + 100
  }, [])

  const speakResponse = useCallback(
    async (message?: string): Promise<void> => {
      const spoken = message
        ? spokenReply({ message })
        : agentResult
          ? spokenReply(agentResult)
          : ''
      if (spoken) {
        setVadState('speaking-assistant')
        try {
          const stream = createMockResponseStream(spoken, { chunkDelayMs: 30 })
          await defaultTtsService.speakStream(stream)
        } finally {
          setVadState(stateAfterPlayback(vadRef.current ? modeRef.current : 'off'))
        }
      }
    },
    [agentResult]
  )

  const clearTranscription = useCallback((): void => {
    setTranscription(null)
    setTranscriptionLatencyMs(null)
    setTranscriptionLanguage(undefined)
    setAgentResult(null)
    setPipelineLatency(null)
    setLatencyMetrics(null)
    setInteractionId(null)
  }, [])

  const start = useCallback(
    async (mode: ListenMode = 'awake'): Promise<void> => {
      if (vadState === 'asleep') {
        if (mode === 'awake') wakeUp()
        return
      }
      if (
        vadState === 'initializing' ||
        vadState === 'listening' ||
        vadState === 'speaking' ||
        vadState === 'transcribing' ||
        vadState === 'processing' ||
        vadState === 'speaking-assistant'
      ) {
        return
      }

      setVadState('initializing')
      modeRef.current = mode
      inSpeechRef.current = false
      // Load the on-device model now, so the first words do not wait for it.
      void window.api.getLocalSpeechStatus({ warmUp: true }).catch(() => undefined)
      const version = ++listenVersion.current
      const isCurrent = (): boolean => version === listenVersion.current
      setError(null)

      // Ensure any previously existing VAD instance is destroyed first
      await destroyVad()
      if (!isCurrent()) return

      try {
        // 1. Acquire microphone stream and AudioContext via M2.1 capture
        const micResult = await mic.start()
        if (!isCurrent()) return
        if (!micResult) {
          setVadState('error')
          setError(mic.error || text().mic.failed)
          return
        }

        const { stream, audioContext } = micResult

        // Determine the asset base URL dynamically:
        // In development / HTTP dev server, use the full origin path (e.g. "http://localhost:5173/vad/")
        // In production / file protocol, use "./vad/"
        const vadBaseUrl = vadAssetBaseUrl(window.location.href)

        // 2. Configure Silero VAD options
        const vadOptions: Partial<RealTimeVADOptions> = {
          getStream: async () => stream,
          audioContext: audioContext,
          baseAssetPath: vadBaseUrl,
          onnxWASMBasePath: vadBaseUrl,
          positiveSpeechThreshold: 0.5,
          negativeSpeechThreshold: 0.35,
          redemptionMs: END_OF_SPEECH_PAUSE_MS,
          minSpeechMs: 250,
          preSpeechPadMs: 400,
          startOnLoad: true,
          ortConfig: (ort) => {
            ort.env.logLevel = 'error'
            ort.env.wasm.numThreads = 1
            ort.env.wasm.simd = true
            ort.env.wasm.proxy = false
            ort.env.wasm.wasmPaths = vadBaseUrl
          },
          onSpeechStart: () => {
            if (!isCurrent()) return
            if (isAssistantSpeakingRef.current || Date.now() < assistantCooldownUntilRef.current) {
              console.log(
                '[VAD] Ignored speech start: Assistant TTS is active (feedback loop suppression)'
              )
              return
            }

            inSpeechRef.current = true
            speechStartTimestampRef.current = Date.now()
            if (modeRef.current === 'asleep') return
            console.log('[VAD] Speech start detected')

            if (speechEndTimeoutRef.current !== null) {
              clearTimeout(speechEndTimeoutRef.current)
              speechEndTimeoutRef.current = null
            }
            const newId = defaultLatencyTracker.startInteraction()
            setInteractionId(newId)
            defaultLatencyTracker.recordEvent('SPEECH_START')
            setIsSpeechDetected(true)
            setVadState('speaking')
          },
          onSpeechEnd: async (audio: Float32Array) => {
            if (!isCurrent()) return
            inSpeechRef.current = false
            if (isAssistantSpeakingRef.current || Date.now() < assistantCooldownUntilRef.current) {
              console.log(
                '[VAD] Ignored speech end segment: Assistant TTS is active (feedback loop suppression)'
              )
              return
            }

            const t_speechEnd = Date.now()
            const durationMs = t_speechEnd - (speechStartTimestampRef.current || t_speechEnd)

            // Waiting for the wake phrase: anything else is dropped here, without leaving this machine.
            let local: LocalSpeechResult | null | undefined
            if (modeRef.current === 'asleep') {
              if (audio.length === 0) return
              local = await listenLocally(audio)
              if (!isCurrent() || isProcessingRef.current) return
              if (modeRef.current === 'asleep') {
                if (!local?.wake) return
                console.log('[Wake] Wake phrase heard')
                wakeUp()
                setInteractionId(defaultLatencyTracker.startInteraction())
                defaultLatencyTracker.recordEvent('SPEECH_START')
              }
            }

            console.log(
              `[VAD] Speech end detected: duration=${durationMs}ms, samples=${audio.length}`
            )

            defaultLatencyTracker.recordEvent('SPEECH_END', {
              durationMs,
              samples: audio.length
            })

            setIsSpeechDetected(false)
            setSpeechCount((prev) => prev + 1)
            setLastSpeechInfo({
              durationMs,
              timestamp: Date.now(),
              samples: audio.length
            })

            // Guard against concurrent processing races
            if (audio.length === 0 || isProcessingRef.current) {
              setVadState('speech-ended')
              return
            }

            isProcessingRef.current = true
            setVadState('transcribing')

            try {
              // Step 1: Speech-to-text. The on-device model finds the wake phrase and writes down very short Vietnamese
              // commands; everything else goes to voice-backend (IPC -> main -> server), whose model is the better one.
              defaultLatencyTracker.recordEvent('STT_START')
              let recognizedText = ''
              let detectedLang: string | undefined = 'vi'
              let sttLatency = 0

              if (local === undefined) local = await listenLocally(audio)
              if (!isCurrent()) return
              const heard = readHeardSpeech(audio, local)
              if (heard.audio === null) {
                // Only the wake phrase: the command comes next.
                idleClock.current.restart(Date.now())
                setVadState('listening')
                return
              }

              const commandAudio = heard.audio
              const words = await commandWords(heard, () =>
                window.api.transcribeAudio({
                  audioBase64: float32ToWavBase64(commandAudio, 16000),
                  sampleRate: 16000,
                  mimeType: 'audio/wav',
                  language: getLang(),
                  interactionId: defaultLatencyTracker.getMetrics()?.interactionId
                })
              )
              if (!isCurrent()) return
              recognizedText = words.text
              // The on-device model writes Vietnamese only.
              detectedLang = words.by === 'server' ? words.language : 'vi'
              console.log(`[Voice Pipeline] STT result (${words.by}): "${recognizedText}"`)

              const t_sttEnd = Date.now()
              sttLatency = t_sttEnd - t_speechEnd

              defaultLatencyTracker.recordEvent('STT_FIRST_RESULT', { text: recognizedText })
              defaultLatencyTracker.recordEvent('STT_COMPLETE', {
                text: recognizedText,
                language: detectedLang
              })

              setTranscription(recognizedText)
              setTranscriptionLatencyMs(sttLatency)
              setTranscriptionLanguage(detectedLang)

              // Step 2: Empty / Whitespace-only check (Section 8)
              if (!recognizedText || recognizedText.length === 0) {
                console.log(
                  '[Voice Pipeline] Empty transcription received. Skipping Agent execution.'
                )
                defaultLatencyTracker.recordError('STT', 'Empty transcription received')
                setError(text().voice.nothingHeard)
                setVadState('listening')
                return
              }

              // Step 3: Send to Existing Agent Orchestrator (Milestone 2.4)
              if (onVoiceCommand) {
                setVadState('processing')
                const t_agentStart = Date.now()
                defaultLatencyTracker.recordEvent('AGENT_START', { command: recognizedText })

                try {
                  const execResult = await onVoiceCommand(recognizedText)
                  if (!isCurrent()) return
                  const t_agentEnd = Date.now()
                  const agentLatency = t_agentEnd - t_agentStart
                  const totalLatency = t_agentEnd - t_speechEnd

                  defaultLatencyTracker.recordEvent('AGENT_COMPLETE', {
                    intent: execResult?.intent,
                    success: execResult?.success
                  })

                  console.log(
                    `[Voice Pipeline] STT: ${sttLatency}ms | Agent: ${agentLatency}ms | Total: ${totalLatency}ms`
                  )

                  if (execResult) {
                    const understood =
                      execResult.intent !== 'UNKNOWN' && execResult.intent !== 'ERROR'
                    if (understood) idleClock.current.restart(Date.now())
                    setAgentResult(execResult)

                    defaultLatencyTracker.recordEvent('RESPONSE_FORMAT_START')
                    const ttsText =
                      deviceSettings().speak === 'never' ? '' : spokenReply(execResult)
                    defaultLatencyTracker.recordEvent('RESPONSE_FORMAT_COMPLETE')

                    // Milestone 4.2: Trigger Incremental Response + Sentence Streaming TTS
                    let ttsLatency = 0
                    if (ttsText) {
                      setVadState('speaking-assistant')
                      const t_ttsStart = Date.now()
                      try {
                        const stream = createMockResponseStream(ttsText, { chunkDelayMs: 30 })

                        await defaultTtsService.speakStream(stream, {
                          interactionId: defaultLatencyTracker.getMetrics()?.interactionId
                        })
                        ttsLatency = Date.now() - t_ttsStart
                        console.log(
                          `[Voice Pipeline] Incremental streaming TTS completed in ${ttsLatency}ms`
                        )
                      } catch (ttsErr) {
                        console.warn('[Voice Pipeline] Streaming TTS playback error:', ttsErr)
                      }
                    }

                    const metrics = defaultLatencyTracker.getMetrics()
                    if (!isCurrent()) return
                    setLatencyMetrics(metrics)

                    const totalWithTts = totalLatency + ttsLatency
                    setPipelineLatency({
                      sttMs: sttLatency,
                      agentMs: agentLatency,
                      ttsMs: ttsLatency,
                      totalMs: totalWithTts,
                      ttfaMs: metrics?.timeToFirstAudioMs,
                      ttfsMs: metrics?.timeToFirstSentenceMs,
                      interactionId: metrics?.interactionId
                    })

                    // Not understood, or a question back: an answer like any other, not a fault.
                    if (execResult.intent !== 'ERROR') {
                      setVadState('success')
                    } else {
                      setVadState('error')
                      setError(execResult.message || text().voice.requestFailed)
                    }
                  } else {
                    setVadState('success')
                  }
                } catch (agentErr) {
                  if (!isCurrent()) return
                  const agentErrMsg = parseIpcError(agentErr).message || text().voice.requestFailed
                  console.error('[Voice Pipeline] Agent execution error:', agentErrMsg)
                  defaultLatencyTracker.recordError('AGENT', agentErrMsg)
                  setError(agentErrMsg)
                  setVadState('error')
                }
              } else {
                // Standalone mode without agent callback
                setVadState('success')
              }
            } catch (sttErr: unknown) {
              if (!isCurrent()) return
              const errMsg = parseIpcError(sttErr).message || text().voice.recognitionFailed
              console.error('[Voice Pipeline] STT error:', errMsg)
              defaultLatencyTracker.recordError('STT', errMsg)
              setError(errMsg)
              setVadState('error')
              playSound('problem')
            } finally {
              if (isCurrent()) isProcessingRef.current = false
            }

            // Gracefully return to listening indicator after 3 seconds
            if (!isCurrent()) return
            speechEndTimeoutRef.current = window.setTimeout(() => {
              setVadState((current) =>
                current === 'speech-ended' ||
                current === 'success' ||
                current === 'speaking-assistant' ||
                current === 'error'
                  ? 'listening'
                  : current
              )
              setError(null)
            }, 3000)
          },
          onVADMisfire: () => {
            if (!isCurrent()) return
            inSpeechRef.current = false
            if (modeRef.current === 'asleep') return
            console.log('[VAD] Speech misfire ignored (< minSpeechMs)')
            setIsSpeechDetected(false)
            setVadState('listening')
          }
        }

        // 3. Initialize Silero VAD with fallback for audio processor type
        let vadInstance: MicVAD
        try {
          vadInstance = await MicVAD.new({
            ...vadOptions,
            processorType: 'auto'
          })
        } catch (workletError) {
          if (!isCurrent()) return
          console.warn(
            '[VAD] AudioWorklet init failed, falling back to ScriptProcessor:',
            workletError
          )
          vadInstance = await MicVAD.new({
            ...vadOptions,
            processorType: 'ScriptProcessor'
          })
        }

        if (!isCurrent()) {
          await vadInstance.destroy()
          return
        }
        vadRef.current = vadInstance
        idleClock.current.restart(Date.now())
        setVadState(mode === 'asleep' ? 'asleep' : 'listening')
        if (mode === 'awake') playSound('listening')
      } catch (err: unknown) {
        if (!isCurrent()) return
        await destroyVad()
        mic.stop()
        setVadState('error')

        setError(text().voice.startFailed)
        console.error('[VAD] Initialization error:', err)
      }
    },
    [vadState, destroyVad, mic, onVoiceCommand, wakeUp]
  )

  // Cleanup immediately on unmount
  useEffect(() => {
    return (): void => {
      listenVersion.current += 1
      void destroyVad()
    }
  }, [destroyVad])

  // Derived effective state avoiding cascading render effects
  const effectiveVadState = mic.error ? 'error' : vadState
  const effectiveError = mic.error || error

  return {
    vadState: effectiveVadState,
    isSpeechDetected,
    start,
    stop,
    audioLevel: mic.audioLevel,
    error: effectiveError,
    speechCount,
    lastSpeechInfo,
    transcription,
    transcriptionLatencyMs,
    transcriptionLanguage,
    agentResult,
    pipelineLatency,
    latencyMetrics,
    interactionId,
    clearTranscription,
    isAssistantSpeaking,
    ttsWarning,
    ttsFallback,
    ttsProgress,
    stopSpeaking,
    speakResponse
  }
}
