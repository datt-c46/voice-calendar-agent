import React, { useState } from 'react'
import { AgentExecutionResult, PipelineLatency } from '../hooks/useVoiceActivity'
import type { TTSQueueProgress } from '../services/tts/types'
import { intentLabel } from '../utils/intentLabel'
import type { Messages } from '../../../shared/i18n'
import { useText } from '../hooks/useText'

interface TranscriptionDisplayProps {
  transcription: string | null
  isTranscribing: boolean
  isProcessing: boolean
  latencyMs: number | null
  pipelineLatency: PipelineLatency | null
  language?: string
  agentResult: AgentExecutionResult | null
  isAssistantSpeaking?: boolean
  ttsWarning?: string | null
  ttsProgress?: TTSQueueProgress
  onStopSpeaking?: () => void
  onSpeakAgain?: () => void
  onClear: () => void
}

function latencyText(
  steps: Messages['voice']['steps'],
  pipelineLatency: PipelineLatency | null,
  latencyMs: number | null
): string {
  if (!pipelineLatency) return latencyMs !== null ? `${steps.stt} ${latencyMs} ms` : ''
  const parts = [
    `${steps.stt} ${pipelineLatency.sttMs} ms`,
    `${steps.agent} ${pipelineLatency.agentMs} ms`
  ]
  if (pipelineLatency.ttfsMs !== undefined && pipelineLatency.ttfsMs > 0) {
    parts.push(`${steps.firstSentence} ${pipelineLatency.ttfsMs} ms`)
  }
  if (pipelineLatency.ttfaMs !== undefined && pipelineLatency.ttfaMs > 0) {
    parts.push(`${steps.firstAudio} ${pipelineLatency.ttfaMs} ms`)
  }
  if (pipelineLatency.ttsMs !== undefined) parts.push(`${steps.tts} ${pipelineLatency.ttsMs} ms`)
  parts.push(`${steps.total} ${pipelineLatency.totalMs} ms`)
  return parts.join(' · ')
}

export const TranscriptionDisplay: React.FC<TranscriptionDisplayProps> = ({
  transcription,
  isTranscribing,
  isProcessing,
  latencyMs,
  pipelineLatency,
  language,
  agentResult,
  isAssistantSpeaking,
  ttsWarning,
  ttsProgress,
  onStopSpeaking,
  onSpeakAgain,
  onClear
}) => {
  const { voice: t, chat } = useText()
  const [showDetails, setShowDetails] = useState(false)

  if (!isTranscribing && !isProcessing && !transcription) {
    return null
  }

  const latency = latencyText(t.steps, pipelineLatency, latencyMs)
  const hasDetails = !!latency || !!agentResult?.message
  const settled = !!transcription && !isTranscribing && !isProcessing

  return (
    <div className="transcription-card">
      {isTranscribing && <div className="transcription-progress">{t.recognizing}</div>}
      {isProcessing && <div className="transcription-progress">{t.executing}</div>}

      {transcription && (
        <div className="transcription-row">
          <span className="transcription-label">{chat.you}</span>
          <q className="transcription-quote" title={transcription}>
            {transcription}
          </q>
          {language && <span className="transcription-lang">{language.toUpperCase()}</span>}
          {settled && (
            <span className="transcription-tools">
              {hasDetails && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setShowDetails((v) => !v)}
                  aria-expanded={showDetails}
                >
                  {showDetails ? t.hideDetails : t.details}
                </button>
              )}
              <button
                type="button"
                className="link-btn transcription-clear-btn"
                onClick={onClear}
                title={t.clearHint}
              >
                {t.clear}
              </button>
            </span>
          )}
        </div>
      )}

      {agentResult && (
        <div className="transcription-row">
          <span className="transcription-label">{chat.assistant}</span>
          {agentResult.intent && (
            <span className="transcription-intent">{intentLabel(agentResult.intent)}</span>
          )}
          {isAssistantSpeaking && (
            <span className="transcription-speaking">
              {ttsProgress && ttsProgress.totalSentences > 1
                ? `${t.reading} ${ttsProgress.currentIndex + 1}/${ttsProgress.totalSentences}`
                : t.reading}
            </span>
          )}
          <span className="transcription-tools">
            {isAssistantSpeaking ? (
              <button
                type="button"
                className="btn btn-sm tts-btn tts-btn-stop"
                onClick={onStopSpeaking}
                title={t.stopReadingHint}
              >
                {t.stopReading}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-sm tts-btn tts-btn-replay"
                onClick={onSpeakAgain}
                title={t.replayHint}
              >
                {t.replay}
              </button>
            )}
          </span>
        </div>
      )}

      {agentResult && ttsWarning && (
        <div className="notice notice-warn transcription-tts-warning">{ttsWarning}</div>
      )}

      {showDetails && hasDetails && (
        <div className="transcription-details">
          {latency && (
            <div className="transcription-latency" title={t.latency}>
              {latency}
            </div>
          )}
          {agentResult?.message && (
            <p className="transcription-agent-text">{agentResult.message}</p>
          )}
        </div>
      )}
    </div>
  )
}
