/** TypeScript does not know yet that an AudioContext has these too. */
interface Routable {
  sinkId?: unknown
  setSinkId?: (id: string) => Promise<void>
}

/** Plays on the chosen speaker. One that was unplugged must not silence the assistant: the default takes over. */
export async function routeToSpeaker(
  player: AudioContext | HTMLAudioElement,
  speakerId: string
): Promise<void> {
  const output = player as Routable
  if (!output.setSinkId || (output.sinkId ?? '') === speakerId) return
  try {
    await output.setSinkId(speakerId)
  } catch (err) {
    console.warn('[Audio] The chosen speaker is not available, using the default:', err)
    if (speakerId !== '') await output.setSinkId('').catch(() => undefined)
  }
}
