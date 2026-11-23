import { caseCards, createRarityCounts } from './cases'
import type { CardCollection, CollectibleCard, RarityCounts } from './cases'

export interface Opening { number: number; card: CollectibleCard }
export interface CaseSession {
  opened: number
  history: Opening[]
  lastBatch: Opening[]
  counts: RarityCounts
  collection: CardCollection
}
export const caseStorageKey = 'simulator.cases.v1'
export function createCaseSession(): CaseSession {
  return { opened: 0, history: [], lastBatch: [], counts: createRarityCounts(), collection: {} }
}
const catalog = new Map(caseCards.map(card => [card.id, card]))
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Przechowujemy identyfikatory, nie kopie definicji kart ani wyliczone statystyki.
export function serializeCaseSession(session: CaseSession): string {
  const entries = (items: Opening[]) => items.map(item => ({ number: item.number, id: item.card.id }))
  return JSON.stringify({ version: 1, collection: session.collection,
    history: entries(session.history), lastBatch: entries(session.lastBatch) })
}

export function parseCaseSession(text: string): CaseSession {
  const data: unknown = JSON.parse(text)
  if (!object(data) || data.version !== 1 || !object(data.collection)) throw new Error('Nieprawidłowy zapis')
  const session = createCaseSession()
  for (const [id, count] of Object.entries(data.collection)) {
    const card = catalog.get(id)
    if (!card || typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1) throw new Error('Nieprawidłowa kolekcja')
    session.collection[id] = count
    session.counts[card.rarity] += count
    session.opened += count
    if (!Number.isSafeInteger(session.opened)) throw new Error('Zbyt duża liczba kart')
  }
  function entries(value: unknown, limit: number, descending: boolean): Opening[] {
    if (!Array.isArray(value) || value.length > limit) throw new Error('Nieprawidłowa historia')
    const used: Record<string, number> = {}
    return value.map((item, index) => {
      if (!object(item) || typeof item.id !== 'string') throw new Error('Nieprawidłowa karta')
      const card = catalog.get(item.id)
      const expected = descending ? session.opened - index : session.opened - value.length + index + 1
      if (!card || item.number !== expected || expected < 1) throw new Error('Nieprawidłowa numeracja')
      used[card.id] = (used[card.id] ?? 0) + 1
      if (used[card.id] > (session.collection[card.id] ?? 0)) throw new Error('Niespójna kolekcja')
      return { number: expected, card }
    })
  }
  session.history = entries(data.history, 20, true)
  session.lastBatch = entries(data.lastBatch, 100, false)
  if (session.history.length !== Math.min(session.opened, 20) || (session.opened > 0 && session.lastBatch.length === 0)) throw new Error('Brak wyników')
  const recent = session.lastBatch.toReversed()
  for (let i = 0; i < Math.min(recent.length, session.history.length); i++) {
    if (recent[i].card.id !== session.history[i].card.id) throw new Error('Niespójna seria')
  }
  return session
}

export function loadCaseSession(): CaseSession {
  try {
    const saved = window.localStorage.getItem(caseStorageKey)
    return saved === null ? createCaseSession() : parseCaseSession(saved)
  } catch {
    // Brak dostępu lub uszkodzone dane nie uniemożliwiają działania aplikacji.
    return createCaseSession()
  }
}

export function saveCaseSession(session: CaseSession): boolean {
  try {
    if (session.opened === 0) window.localStorage.removeItem(caseStorageKey)
    else window.localStorage.setItem(caseStorageKey, serializeCaseSession(session))
    return true
  } catch {
    return false
  }
}
