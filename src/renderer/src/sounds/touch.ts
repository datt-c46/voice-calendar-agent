import { playSound } from './player'

const PRESSED = 'button, summary, a[href], [role="tab"]'

/** A soft sound for whatever is pressed or changed in the app, without each part of it having to ask for one. */
export function startTouchSounds(): void {
  const pressed = ({ target }: Event): void => {
    const control = target instanceof Element ? target.closest(PRESSED) : null
    if (!control || control.getAttribute('aria-disabled') === 'true') return
    // After what the press itself does: the sound of that, if it has one, is enough.
    setTimeout(() => playSound('tap'))
  }
  const changed = ({ target }: Event): void => {
    if (target instanceof HTMLInputElement && target.type === 'checkbox')
      playSound(target.checked ? 'on' : 'off')
    else if (
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLInputElement && ['radio', 'range'].includes(target.type))
    )
      playSound('tap')
  }
  // On the way down: what handles the event may stop it there, or take the control away.
  document.addEventListener('click', pressed, { capture: true })
  document.addEventListener('change', changed, { capture: true })
}
