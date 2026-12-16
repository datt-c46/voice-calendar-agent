/** How long the assistant keeps listening to everything after it was called, without an understood command. */
export const AWAKE_IDLE_MS = 30_000

/**
 * Counts the time nobody has used the assistant. Time it spends working or speaking (`busy`) does not count, and only
 * an understood command starts over: other people's chatter cannot keep it awake for ever.
 */
export class IdleClock {
  private idleMs = 0
  private last: number | null = null

  constructor(private readonly limitMs: number = AWAKE_IDLE_MS) {}

  restart(now: number): void {
    this.idleMs = 0
    this.last = now
  }

  /** Call regularly; true once the limit is reached. */
  tick(now: number, busy: boolean, limitMs = this.limitMs): boolean {
    if (this.last !== null && !busy) this.idleMs += Math.max(0, now - this.last)
    this.last = now
    return this.idleMs >= limitMs
  }
}
