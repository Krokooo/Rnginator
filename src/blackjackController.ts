import { BlackjackApiError, loadBlackjack, sendBlackjackAction } from './blackjackApi'
import type { BlackjackAction, BlackjackView } from './blackjackApi'

export interface BlackjackSnapshot { data: BlackjackView | null; busy: boolean; error: string | null }
export function createBlackjackController() {
  let snapshot: BlackjackSnapshot = { data: null, busy: true, error: null }
  let current: AbortController | null = null
  const listeners = new Set<() => void>()
  function publish(next: BlackjackSnapshot) { snapshot = next; listeners.forEach(listener => listener()) }
  async function run(action?: BlackjackAction) {
    if (current || (action && (!snapshot.data || snapshot.error || !snapshot.data.allowedActions.includes(action)))) return
    const controller = new AbortController()
    current = controller
    publish({ ...snapshot, busy: true, error: null })
    const timeout = setTimeout(() => controller.abort(), 12000)
    try {
      const data = action ? await sendBlackjackAction(snapshot.data!, action, controller.signal) : await loadBlackjack(controller.signal)
      if (current === controller) publish({ data, busy: false, error: null })
    } catch (error) {
      if (current === controller) publish({
        data: error instanceof BlackjackApiError && error.status === 401 ? null : snapshot.data,
        busy: false,
        error: controller.signal.aborted ? 'Przekroczono czas oczekiwania. Akcja mogła zostać wykonana. Odśwież stan gry.'
          : error instanceof BlackjackApiError ? error.message : 'Brak poprawnej odpowiedzi serwera. Odśwież stan gry; akcja nie zostanie automatycznie powtórzona.',
      })
    } finally {
      clearTimeout(timeout)
      if (current === controller) current = null
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    load: () => run(), act: (action: BlackjackAction) => run(action),
    disconnect: () => { current?.abort(); current = null; snapshot = { ...snapshot, busy: false } },
  }
}
