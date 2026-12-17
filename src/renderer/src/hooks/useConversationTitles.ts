import { useEffect, useRef } from 'react'
import type { ConversationTitle } from '../../../shared/backend'
import { readTitles } from '../utils/conversations'
import { deviceSettings } from '../utils/deviceSettings'
import { createTitler, type Titler, type TitlerState } from '../utils/conversationTitles'

/** Has the conversations of `account` (null: signed out) named after what was said in them, in the background. */
export function useConversationTitles(
  account: string | null,
  {
    items,
    current,
    maker,
    busy
  }: Omit<TitlerState, 'items'> & { items: TitlerState['items'] | null },
  onTitles: (titles: ConversationTitle[]) => void
): void {
  const titler = useRef<Titler | null>(null)

  useEffect(() => {
    if (account === null) return undefined
    const created = createTitler({
      ask: (ids, by) =>
        readTitles({
          ids,
          ...(by === 'device' ? { localModel: deviceSettings().localModel } : {})
        }),
      onTitles
    })
    titler.current = created
    return () => {
      created.stop()
      titler.current = null
    }
  }, [account, onTitles])

  // After the one above: a new titler is told at once what there is to do.
  useEffect(() => {
    if (items) titler.current?.update({ items, current, maker, busy })
  }, [account, onTitles, items, current, maker, busy])
}
