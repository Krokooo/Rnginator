import { estimateEquityOnServer } from './pokerApi'
import type { EquityInput, EquityEstimate } from './pokerEquity'

export type EquityWorkerReply =
  | { ok: true; result: EquityEstimate }
  | { ok: false; error: string }

// Osobny kontekst Web Workera; nie ma dostępu do stanu komponentu ani DOM.
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<EquityInput>) => void) | null
  postMessage: (reply: EquityWorkerReply) => void
}

workerScope.onmessage = async (event) => {
  try {
    workerScope.postMessage({ ok: true, result: await estimateEquityOnServer(event.data) })
  } catch (error) {
    workerScope.postMessage({
      ok: false,
      error: error instanceof Error ? error.message : 'Nie udało się obliczyć equity.',
    })
  }
}
