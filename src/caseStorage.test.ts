import { afterEach, expect, test, vi } from 'vitest'
import { caseCards, addRarityCounts, addToCollection } from './cases'
import { createCaseSession, serializeCaseSession, parseCaseSession, loadCaseSession, saveCaseSession, caseStorageKey } from './caseStorage'

afterEach(() => vi.unstubAllGlobals())
function example() {
  const cards = [...Array(25).fill(caseCards[0]), ...Array(25).fill(caseCards.at(-1))]
  const lastBatch = cards.map((card, index) => ({ number: index + 1, card }))
  return { opened: 50, counts: addRarityCounts(createCaseSession().counts, cards),
    collection: addToCollection({}, cards), history: lastBatch.toReversed().slice(0, 20), lastBatch }
}
test('odtwarza pełną sesję, definicje kart i wylicza statystyki z kolekcji', () => {
  const original = example()
  const restored = parseCaseSession(serializeCaseSession(original))
  expect(restored).toEqual(original)
  expect(restored.history[0].card).toBe(caseCards.at(-1))
  expect(parseCaseSession(serializeCaseSession(createCaseSession()))).toEqual(createCaseSession())
})
test.each(['{', 'null', '{}', '{"version":2}', '{"version":1,"collection":{"fake":5}}'])('odrzuca uszkodzony zapis %s', text => {
  expect(() => parseCaseSession(text)).toThrow()
  vi.stubGlobal('window', { localStorage: { getItem: () => text } })
  expect(loadCaseSession()).toEqual(createCaseSession())
})
test.each([-1, 0, 1.5, '25', Number.MAX_VALUE])('odrzuca nieprawidłowy licznik %s', count => {
  const data = JSON.parse(serializeCaseSession(example()))
  data.collection[caseCards[0].id] = count
  expect(() => parseCaseSession(JSON.stringify(data))).toThrow()
})
test('odrzuca fałszywe identyfikatory, numerację i sprzeczną historię', () => {
  for (const change of [
    (d: ReturnType<typeof JSON.parse>) => { d.history[0].id = 'unknown' },
    (d: ReturnType<typeof JSON.parse>) => { d.history[0].number = 99 },
    (d: ReturnType<typeof JSON.parse>) => { d.lastBatch[49].id = caseCards[0].id },
    (d: ReturnType<typeof JSON.parse>) => { d.history = [] },
  ]) {
    const data = JSON.parse(serializeCaseSession(example()))
    change(data)
    expect(() => parseCaseSession(JSON.stringify(data))).toThrow()
  }
})
test('zapis przetrwa ponowny odczyt, reset nie usuwa innych danych', () => {
  const values = new Map([['other', 'keep']])
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  } })
  expect(saveCaseSession(example())).toBe(true)
  expect(loadCaseSession()).toEqual(example())
  expect(saveCaseSession(createCaseSession())).toBe(true)
  expect(values.has(caseStorageKey)).toBe(false)
  expect(values.get('other')).toBe('keep')
  expect(loadCaseSession()).toEqual(createCaseSession())
})
test('niedostępna pamięć pozwala rozpocząć sesję i sygnalizuje brak zapisu', () => {
  vi.stubGlobal('window', { get localStorage() { throw new Error('Denied') } })
  expect(loadCaseSession()).toEqual(createCaseSession())
  expect(saveCaseSession(example())).toBe(false)
  expect(saveCaseSession(createCaseSession())).toBe(false)
})
