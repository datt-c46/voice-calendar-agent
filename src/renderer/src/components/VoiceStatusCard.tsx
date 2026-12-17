import type { UseVoiceActivityReturn } from '../hooks/useVoiceActivity'
import { PanelTitle } from './PanelTitle'
import { TranscriptionDisplay } from './TranscriptionDisplay'
import { VoiceActivityIndicator } from './VoiceActivityIndicator'
import { useFold } from '../hooks/useFold'
import { useText } from '../hooks/useText'

interface VoiceStatusCardProps {
  voice: UseVoiceActivityReturn
  signedOut: boolean
  /** Wake phrase mode. */
  sleepsWhenIdle: boolean
  wakePhrase: string
}

/** Shows what the microphone is doing and the last spoken command; the switches are in the input bar. */
export function VoiceStatusCard({
  voice,
  signedOut,
  sleepsWhenIdle,
  wakePhrase
}: VoiceStatusCardProps): React.JSX.Element {
  const { voice: t } = useText()
  const fold = useFold('voice')
  const { vadState, audioLevel, error, agentResult, ttsWarning } = voice
  const microphoneOn = !['idle', 'initializing', 'error'].includes(vadState)
  const level = Math.round(Math.min(Math.max(audioLevel, 0), 1) * 100)

  return (
    <section className={`voice-card${fold.folded ? ' is-folded' : ''}`} aria-label={t.status}>
      <PanelTitle title={t.title} fold={fold} />

      <div className="voice-bar">
        <VoiceActivityIndicator
          vadState={vadState}
          isSpeechDetected={voice.isSpeechDetected}
          signedOut={signedOut}
          sleepsWhenIdle={sleepsWhenIdle}
          wakePhrase={wakePhrase}
        />
        <div
          className={`mic-level${microphoneOn ? ' is-active' : ''}${audioLevel > 0.85 ? ' is-loud' : ''}`}
          role="meter"
          aria-label={t.level}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={level}
          title={`${t.level}: ${level}%`}
        >
          <span className="mic-level-fill" style={{ width: `${level}%` }} />
        </div>
      </div>

      {error && (
        <div className="notice notice-error mic-error-banner" role="alert">
          {error}
        </div>
      )}

      {/* Always present, so the TTS fallback warning shown below is also announced. */}
      <div className="sr-only" role="status" aria-live="polite">
        {agentResult && ttsWarning ? ttsWarning : ''}
      </div>

      {!fold.folded && (
        <TranscriptionDisplay
          transcription={voice.transcription}
          isTranscribing={vadState === 'transcribing'}
          isProcessing={vadState === 'processing'}
          latencyMs={voice.transcriptionLatencyMs}
          pipelineLatency={voice.pipelineLatency}
          language={voice.transcriptionLanguage}
          agentResult={agentResult}
          isAssistantSpeaking={voice.isAssistantSpeaking}
          ttsWarning={ttsWarning}
          ttsProgress={voice.ttsProgress}
          onStopSpeaking={voice.stopSpeaking}
          onSpeakAgain={() => void voice.speakResponse()}
          onClear={voice.clearTranscription}
        />
      )}
    </section>
  )
}
