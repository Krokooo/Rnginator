import { caseStorageKey, createCaseSession, parseCaseSession, serializeCaseSession, saveCaseSession } from './caseStorage'
import { simulationHistoryKey, parseSimulationHistory, saveSimulationHistory } from './simulationHistory'
import type { CaseSession } from './caseStorage'
import type { SimulationRun } from './simulationHistory'
export interface CaseLibrary { collection: CaseSession; runs: SimulationRun[] }

async function fetchLibrary(path = '', options: RequestInit = {}) {
  return fetch('/api/v1/cases/library' + path, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(15000), ...options })
}
function parseLibrary(value: unknown): CaseLibrary {
  if (!value || typeof value !== 'object' || !('collection' in value) || !('runs' in value)) throw new Error('Nieprawidłowa biblioteka skrzynek.')
  return { collection: parseCaseSession(JSON.stringify(value.collection)), runs: parseSimulationHistory(JSON.stringify({ version: 1, runs: value.runs })) }
}
async function readCaseLibrary(): Promise<CaseLibrary> {
  let response = await fetchLibrary()
  if (response.status === 401) {
    // Validate before importing. Preserve the originals if migration or saving fails.
    let collection: string | null, history: string | null
    try { collection = window.localStorage.getItem(caseStorageKey); history = window.localStorage.getItem(simulationHistoryKey) }
    catch { throw new Error('Nie można odczytać dotychczasowych danych przeglądarki. Przywróć dostęp do pamięci i ponów import.') }
    let data: object
    try {
      const parsed = collection === null ? createCaseSession() : parseCaseSession(collection)
      const runs = history === null ? [] : parseSimulationHistory(history)
      data = { collection: JSON.parse(serializeCaseSession(parsed)), runs }
    } catch { throw new Error('Lokalny zapis jest uszkodzony. Import zatrzymano; oryginalne dane pozostają w przeglądarce.') }
    try {
      if (collection !== null && window.localStorage.getItem(caseStorageKey + '.before-database') === null) window.localStorage.setItem(caseStorageKey + '.before-database', collection)
      if (history !== null && window.localStorage.getItem(simulationHistoryKey + '.before-database') === null) window.localStorage.setItem(simulationHistoryKey + '.before-database', history)
    } catch { /* Existing keys remain untouched until the server confirms import. */ }
    response = await fetchLibrary('/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
  }
  if (!response.ok) throw new Error('Nie udało się wczytać danych skrzynek z bazy. Spróbuj ponownie.')
  const library = parseLibrary(await response.json())
  saveCaseSession(library.collection); saveSimulationHistory(library.runs)
  return library
}
export async function resetCaseCollection(): Promise<CaseSession> {
  const response = await fetchLibrary('/collection', { method: 'DELETE' })
  if (!response.ok) throw new Error('Nie udało się zresetować kolekcji. Odśwież dane.')
  return parseCaseSession(JSON.stringify(await response.json()))
}
export async function clearCaseExperiments(): Promise<void> {
  const response = await fetchLibrary('/experiments', { method: 'DELETE' })
  if (!response.ok) throw new Error('Nie udało się wyczyścić historii w bazie. Odśwież dane.')
}

let pending: Promise<CaseLibrary> | null = null
export function loadCaseLibrary(): Promise<CaseLibrary> {
  if (!pending) {
    const loading = typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('simulator-case-library-init', readCaseLibrary) : readCaseLibrary()
    pending = loading.finally(() => { pending = null })
  }
  return pending
}
