import { parseCaseSession } from './caseStorage'
import { parseSimulationHistory } from './simulationHistory'
import { connectBackend } from './backendApi'
import { caseCards, caseTiers, totalCaseWeight } from './cases'
import type { RarityCounts } from './cases'
import type { TimedSimulationResult } from './caseSimulation'

export const serverCaseModel = 'weighted-cards-python-v1' as const
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

async function request(path: string, body: object, signal: AbortSignal): Promise<Record<string, unknown>> {
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(30000)])
  try {
    await connectBackend(bounded)
    const response = await fetch('/api/v1/cases/' + path, {
      method: 'POST', credentials: 'same-origin', signal: bounded, cache: 'no-store',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(response.status === 401 ? 'Sesja wygasła. Uruchom operację ponownie.' : 'Serwer nie wykonał operacji skrzynek.')
    const result: unknown = await response.json()
    if (!object(result) || result.model !== serverCaseModel) throw new Error('Nieobsługiwana odpowiedź skrzynek.')
    return result
  } catch (error) {
    if (bounded.aborted && !signal.aborted) throw new Error('Przekroczono czas oczekiwania na serwer. Spróbuj ponownie.', { cause: error })
    throw error instanceof Error ? error : new Error('Brak połączenia z backendem.')
  }
}

export async function openCasesOnServer(count: number, signal: AbortSignal) {
  const result = await request('open', { count }, signal)
  if (!Array.isArray(result.cards) || result.cards.length !== count) throw new Error('Nieprawidłowa liczba kart w odpowiedzi.')
  return result.cards.map(id => {
    const card = caseCards.find(card => card.id === id)
    if (!card) throw new Error('Nieznana karta w odpowiedzi serwera.')
    return card
  })
}

export async function openCaseSessionOnServer(count: number, signal: AbortSignal) {
  const result = await request('open', { count }, signal)
  return parseCaseSession(JSON.stringify(result.collection))
}

export async function simulateCasesOnServer(trials: number, signal: AbortSignal): Promise<TimedSimulationResult> {
  const result = await request('simulations', { trials }, signal)
  if (result.trials !== trials || typeof result.durationMs !== 'number' || !Number.isFinite(result.durationMs)
    || result.durationMs < 0 || !object(result.counts) || !object(result.probabilities)) throw new Error('Nieprawidłowy wynik symulacji.')
  const counts = {} as RarityCounts
  for (const tier of caseTiers) {
    const count = result.counts[tier.rarity]
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > trials
      || result.probabilities[tier.rarity] !== tier.weight / totalCaseWeight) throw new Error('Niespójny rozkład symulacji.')
    counts[tier.rarity] = count
  }
  if (Object.values(counts).reduce((a, b) => a + b, 0) !== trials) throw new Error('Niespójna liczba prób.')
  return parseSimulationHistory(JSON.stringify({ version: 1, runs: [{ ...result, counts }] }))[0]
}
