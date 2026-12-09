import { PokerApiError, loadPoker, sendPokerAction } from './pokerApi'
import type { PokerAction, PokerView } from './pokerApi'

export interface PokerSnapshot { data: PokerView | null; busy: boolean; error: string | null }
export function createPokerController() {
  let snapshot: PokerSnapshot = { data: null, busy: true, error: null }
  let current: AbortController | null = null
  const listeners = new Set<() => void>()
  function publish(next: PokerSnapshot) { snapshot = next; listeners.forEach(listener => listener()) }
  async function run(action?: PokerAction) {
    if (current || (action && (!snapshot.data || snapshot.error || !snapshot.data.allowedActions.includes(action)))) return
    const controller = new AbortController()
    current = controller
    publish({ ...snapshot, busy: true, error: null })
    const timeout = setTimeout(() => controller.abort(), 12000)
    try {
      const data = action ? await sendPokerAction(snapshot.data!, action, controller.signal) : await loadPoker(controller.signal)
      if (current === controller) publish({ data, busy: false, error: null })
    } catch (error) {
      if (current === controller) publish({
        data: error instanceof PokerApiError && error.status === 401 ? null : snapshot.data,
        busy: false,
        error: controller.signal.aborted ? 'Przekroczono czas oczekiwania. Akcja mogła zostać wykonana. Odśwież stan gry.'
          : error instanceof PokerApiError ? error.message : 'Brak poprawnej odpowiedzi serwera. Odśwież stan gry; akcja nie zostanie automatycznie powtórzona.',
      })
    } finally {
      clearTimeout(timeout)
      if (current === controller) current = null
    }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    load: () => run(), act: (action: PokerAction) => run(action),
    disconnect: () => { current?.abort(); current = null; snapshot = { ...snapshot, busy: false } },
  }
}
