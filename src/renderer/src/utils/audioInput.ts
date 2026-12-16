import { deviceSettings } from './deviceSettings'

/**
 * Opens the microphone chosen in Settings. One that was unplugged must not silence the user: the default takes over.
 * It has to be asked for as `exact`: Chromium opens the default microphone when another one is only `ideal`.
 */
export async function openMicrophone(
  media: Pick<MediaDevices, 'getUserMedia'> = navigator.mediaDevices
): Promise<MediaStream> {
  const { microphoneId, noiseSuppression, autoGain } = deviceSettings()
  const audio = { echoCancellation: true, noiseSuppression, autoGainControl: autoGain }
  if (microphoneId) {
    try {
      return await media.getUserMedia({ audio: { ...audio, deviceId: { exact: microphoneId } } })
    } catch (err) {
      if ((err as Error).name !== 'OverconstrainedError') throw err
      console.warn('[Audio] The chosen microphone is not available, using the default')
    }
  }
  return media.getUserMedia({ audio })
}
