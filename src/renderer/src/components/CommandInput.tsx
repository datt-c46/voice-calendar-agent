import React, { useId } from 'react'
import { MicButton } from './MicButton'
import type { VoiceControls } from './VoiceWorkspace'
import { useText } from '../hooks/useText'

interface CommandInputProps {
  text: string
  inputRef: React.Ref<HTMLTextAreaElement>
  onChange: (text: string) => void
  onSendCommand: (text: string) => void
  isProcessing: boolean
  /** Signed out: the agent cannot be reached. */
  disabled?: boolean
  /** A language model answers: it can be asked anything. */
  llm: boolean
  voice: VoiceControls
}

export const CommandInput: React.FC<CommandInputProps> = ({
  onSendCommand,
  text,
  onChange,
  inputRef,
  isProcessing,
  disabled,
  llm,
  voice
}) => {
  const t = useText()
  const wakeHintId = useId()
  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!text.trim() || isProcessing || disabled) return
    onSendCommand(text.trim())
    onChange('')
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    // Enter also ends a word that is being composed (Vietnamese and Chinese input methods).
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    e.currentTarget.form?.requestSubmit()
  }

  function placeholder(): string {
    if (disabled) return t.input.signedOutPlaceholder
    return llm ? t.input.llmPlaceholder : t.input.placeholder
  }

  return (
    <div className="input-footer">
      <form onSubmit={handleSubmit}>
        <div className="input-wrapper">
          <MicButton voice={voice} disabled={disabled} />
          {/* Stays usable while an answer is awaited: the next message can be written meanwhile. */}
          <textarea
            ref={inputRef}
            rows={1}
            className="command-input"
            aria-label={t.input.label}
            placeholder={placeholder()}
            value={text}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            autoFocus
          />
          <button
            type="submit"
            className="btn btn-primary send-btn"
            disabled={!text.trim() || isProcessing || disabled}
          >
            {isProcessing ? t.input.sending : t.input.send}
          </button>
        </div>
      </form>
      <div className="input-hints">
        <label className="wake-setting" title={t.wake.micStaysOn}>
          <input
            type="checkbox"
            checked={voice.wakeEnabled}
            disabled={voice.wakeAvailable !== true}
            onChange={(event) => voice.setWakeEnabled(event.target.checked)}
            aria-describedby={wakeHintId}
          />
          <span>{t.wake.call(voice.wakePhrase)}</span>
        </label>
        <span id={wakeHintId} className="wake-hint">
          {voice.wakeAvailable === false
            ? t.wake.notInstalled
            : voice.state === 'asleep'
              ? t.wake.localOnly
              : ''}
        </span>
        <span className="enter-hint">
          <kbd>Enter</kbd> {t.input.enterHint} · <kbd>Shift</kbd> + <kbd>Enter</kbd>{' '}
          {t.input.newLineHint}
        </span>
      </div>
    </div>
  )
}
