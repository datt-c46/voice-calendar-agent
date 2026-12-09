import React from 'react'

interface CommandInputProps {
  text: string
  inputRef: React.Ref<HTMLInputElement>
  onChange: (text: string) => void
  onSendCommand: (text: string) => void
  isProcessing: boolean
  /** Signed out: the agent cannot be reached. */
  disabled?: boolean
}

export const CommandInput: React.FC<CommandInputProps> = ({
  onSendCommand,
  text,
  onChange,
  inputRef,
  isProcessing,
  disabled
}) => {
  const handleSubmit = (e: React.FormEvent): void => {
    e.preventDefault()
    if (!text.trim() || isProcessing || disabled) return
    onSendCommand(text.trim())
    onChange('')
  }

  return (
    <div className="input-footer">
      <form onSubmit={handleSubmit}>
        <div className="input-wrapper">
          <input
            ref={inputRef}
            type="text"
            className="command-input"
            aria-label="Câu lệnh"
            placeholder={
              disabled ? 'Hãy đăng nhập để bắt đầu…' : 'Hỏi về lịch hoặc nhập việc cần lên lịch…'
            }
            value={text}
            onChange={(e) => onChange(e.target.value)}
            disabled={isProcessing || disabled}
            autoFocus
          />
          <button
            type="submit"
            className="btn btn-primary send-btn"
            disabled={!text.trim() || isProcessing || disabled}
          >
            {isProcessing ? 'Đang gửi…' : 'Gửi'}
          </button>
        </div>
      </form>
      <div className="input-hints">
        <span>Gõ câu lệnh tự nhiên bằng tiếng Việt</span>
        <span>
          <kbd>Enter</kbd> để gửi
        </span>
      </div>
    </div>
  )
}
