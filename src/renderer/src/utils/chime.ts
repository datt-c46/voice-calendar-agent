import { routeToSpeaker } from './audioOutput'
import { deviceSettings } from './deviceSettings'

/** Two short notes: rising when the assistant was called, falling when it goes back to waiting. */
export async function playChime(kind: 'wake' | 'sleep'): Promise<void> {
  const { chimes, speakerId } = deviceSettings()
  if (!chimes) return
  try {
    const context = new AudioContext()
    await routeToSpeaker(context, speakerId)
    const notes = kind === 'wake' ? [660, 880] : [660, 494]
    notes.forEach((frequency, i) => {
      const at = context.currentTime + i * 0.09
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.14)
      oscillator.connect(gain).connect(context.destination)
      oscillator.start(at)
      oscillator.stop(at + 0.15)
    })
    window.setTimeout(() => void context.close(), 500)
  } catch {
    // No audio output: the status text still says it.
  }
}
