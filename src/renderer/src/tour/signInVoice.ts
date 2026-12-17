import type { Lang } from '../../../shared/backend'
import { getLang } from '../../../shared/i18n'
import { routeToSpeaker } from '../utils/audioOutput'
import { deviceSettings } from '../utils/deviceSettings'
import en from './voice/sign-in.en.ogg'
import vi from './voice/sign-in.vi.ogg'
import zh from './voice/sign-in.zh.ogg'

/**
 * The step `signIn`, read by the voices the server has for the steps after it: it only speaks for those who are signed
 * in. Each file names its text as its title. Another text needs another recording:
 *   echo "$text" | piper --model "$voice.onnx" --output_file say.wav
 *   ffmpeg -i say.wav -c:a libopus -b:a 32k -metadata title="$text" "sign-in.$lang.ogg"
 */
const RECORDINGS: Readonly<Record<Lang, string>> = { vi, en, zh }

export function signInVoice(): HTMLAudioElement {
  const { speechVolume, speakerId } = deviceSettings()
  const audio = new Audio(RECORDINGS[getLang()])
  audio.volume = speechVolume
  void routeToSpeaker(audio, speakerId)
  return audio
}
