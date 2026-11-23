import { simulateCasesTimed } from './caseSimulation'
import type { TimedSimulationResult } from './caseSimulation'

export type SimulationReply = { ok: true; result: TimedSimulationResult } | { ok: false; error: string }
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<{ trials: number }>) => void) | null
  postMessage: (reply: SimulationReply) => void
}
scope.onmessage = event => {
  try {
    scope.postMessage({ ok: true, result: simulateCasesTimed(event.data.trials) })
  } catch (error) {
    scope.postMessage({ ok: false, error: error instanceof Error ? error.message : 'Błąd symulacji.' })
  }
}
