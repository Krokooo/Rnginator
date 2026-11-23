import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { isValidElement } from 'react'
import type { ReactNode, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CasesGame from './CasesGame'
import type { CollectibleCard, CardCollection } from './cases'
import { createRarityCounts, caseCards, addToCollection } from './cases'

// Panel eksperymentów ma własne testy stanu i zapisu, niezależne od zwykłych otwarć.
vi.mock('./CaseSimulationPanel', () => ({ default: () => null }))

const harness = vi.hoisted(() => ({ storageFailed: false, state: { opened: 0, collection: {} as CardCollection, counts: { common: 0, rare: 0, 'very-rare': 0, epic: 0, legendary: 0 }, history: [] as { number: number; card: CollectibleCard }[], lastBatch: [] as { number: number; card: CollectibleCard }[] } }))
vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => typeof initial === 'boolean' ? [harness.storageFailed, (value: boolean) => { harness.storageFailed = value }] : [harness.state, (next: typeof harness.state | ((previous: typeof harness.state) => typeof harness.state)) => {
    if (typeof next === 'function') {
      const first = next(harness.state)
      expect(next(harness.state)).toEqual(first)
      harness.state = first
    } else harness.state = next
  }],
}))
type Props = { children?: ReactNode; onClick?: () => void; disabled?: boolean }
beforeEach(() => vi.stubGlobal('window', { localStorage: { setItem: vi.fn(), removeItem: vi.fn() } }))
function button(node: ReactNode, label: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) return node.map(child => button(child, label)).find(Boolean)
  if (isValidElement<Props>(node)) {
    if (node.type === 'button' && node.props.children === label) return node
    return button(node.props.children, label)
  }
}
afterEach(() => { harness.state = { opened: 0, history: [], lastBatch: [], counts: createRarityCounts(), collection: {} }; harness.storageFailed = false; vi.restoreAllMocks(); vi.unstubAllGlobals() })
describe('widok skrzynek', () => {
  test('po 21 otwarciach zachowuje licznik i ostatnie 20 wyników, resetuje oba', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    for (let i = 0; i < 21; i++) button(CasesGame(), 'Otwórz skrzynkę')!.props.onClick!()
    expect(random).toHaveBeenCalledTimes(42)
    expect(harness.state.opened).toBe(21)
    expect(harness.state.history).toHaveLength(20)
    expect(harness.state.history.map(item => item.number)).toEqual(Array.from({ length: 20 }, (_, i) => 21 - i))
    const html = renderToStaticMarkup(CasesGame())
    expect(html).toContain('Joker czerwony')
    expect(html).toContain('Losowanie nr 21')
    button(CasesGame(), 'Resetuj losowania')!.props.onClick!()
    expect(harness.state).toEqual({ opened: 0, history: [], lastBatch: [], counts: createRarityCounts(), collection: {} })
    expect(button(CasesGame(), 'Resetuj losowania')!.props.disabled).toBe(true)
  })
})

test.each([10, 25, 50, 100])('seria %s aktualizuje całość raz i zachowuje pełny wynik', count => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
  button(CasesGame(), 'Otwórz skrzynkę')!.props.onClick!()
  button(CasesGame(), `Otwórz ${count} skrzynek`)!.props.onClick!()
  expect(random).toHaveBeenCalledTimes((count + 1) * 2)
  expect(harness.state.opened).toBe(count + 1)
  expect(harness.state.lastBatch).toHaveLength(count)
  expect(harness.state.lastBatch[0].number).toBe(2)
  expect(harness.state.lastBatch.at(-1)?.number).toBe(count + 1)
  expect(harness.state.history).toHaveLength(Math.min(count + 1, 20))
  expect(harness.state.history[0].number).toBe(count + 1)
  const html = renderToStaticMarkup(CasesGame())
  expect(html).toContain(`Ostatnia seria: ${count} skrzynek`)
  expect(html).toContain(`<th scope="row">Legendary</th><td>${count}</td>`)
  button(CasesGame(), 'Otwórz skrzynkę')!.props.onClick!()
  expect(harness.state.lastBatch).toHaveLength(1)
  expect(renderToStaticMarkup(CasesGame())).not.toContain('Rzadkości w ostatniej serii')
  button(CasesGame(), 'Resetuj losowania')!.props.onClick!()
  expect(harness.state).toEqual({ opened: 0, history: [], lastBatch: [], counts: createRarityCounts(), collection: {} })
})

test('statystyki obejmują wcześniejsze serie poza historią i zerują się po resecie', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0)
  button(CasesGame(), 'Otwórz 100 skrzynek')!.props.onClick!()
  random.mockReturnValue(0.99)
  button(CasesGame(), 'Otwórz 25 skrzynek')!.props.onClick!()
  expect(harness.state.counts).toEqual({ common: 100, rare: 0, 'very-rare': 0, epic: 0, legendary: 25 })
  expect(harness.state.history).toHaveLength(20)
  expect(harness.state.opened).toBe(125)
  const html = renderToStaticMarkup(CasesGame())
  expect(html).toContain('<th scope="row">Common</th><td>100</td><td>75</td><td>60%</td><td>80%</td><td>+20</td>')
  button(CasesGame(), 'Resetuj losowania')!.props.onClick!()
  const resetHtml = renderToStaticMarkup(CasesGame())
  expect(resetHtml).toContain('<td>—</td>')
  expect(resetHtml).not.toContain('NaN')
  expect(harness.state.counts).toEqual(createRarityCounts())
})

test('kolekcja zachowuje karty poza historią, rozróżnia duplikaty i resetuje się', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0)
  button(CasesGame(), 'Otwórz 100 skrzynek')!.props.onClick!()
  random.mockReturnValue(0.99)
  button(CasesGame(), 'Otwórz 25 skrzynek')!.props.onClick!()
  expect(harness.state.collection).toEqual({ '2-clubs': 100, 'joker-red': 25 })
  expect(harness.state.history.every(item => item.card.id === 'joker-red')).toBe(true)
  const html = renderToStaticMarkup(CasesGame())
  expect(html).toContain('Zebrane różne karty: 2/54')
  expect(html).toContain('Duplikaty ponad pierwszy egzemplarz: 123')
  expect(html).toContain('<th scope="row">2 trefl</th><td>100</td><td>Zdobyta</td>')
  button(CasesGame(), 'Resetuj losowania')!.props.onClick!()
  expect(harness.state.collection).toEqual({})
  expect(renderToStaticMarkup(CasesGame())).toContain('Zebrane różne karty: 0/54')
})

test('pokazuje skompletowanie całej talii', () => {
  harness.state.collection = addToCollection({}, caseCards)
  const html = renderToStaticMarkup(CasesGame())
  expect(html).toContain('Masz komplet 54 kart!')
  expect(html).toContain('Zebrane różne karty: 54/54')
})

test('kliknięcia zapisują sesję, a reset usuwa tylko zapis skrzynek', () => {
  const setItem = vi.fn()
  const removeItem = vi.fn()
  vi.stubGlobal('window', { localStorage: { setItem, removeItem } })
  vi.spyOn(Math, 'random').mockReturnValue(0)
  button(CasesGame(), 'Otwórz 10 skrzynek')!.props.onClick!()
  expect(setItem).toHaveBeenCalledTimes(1)
  expect(JSON.parse(setItem.mock.calls[0][1]).collection).toEqual({ '2-clubs': 10 })
  expect(harness.storageFailed).toBe(false)
  button(CasesGame(), 'Resetuj losowania')!.props.onClick!()
  expect(removeItem).toHaveBeenCalledWith('simulator.cases.v1')
})

test('odmowa zapisu nie blokuje losowań i pokazuje komunikat', () => {
  vi.stubGlobal('window', { get localStorage() { throw new Error('Brak dostępu') } })
  button(CasesGame(), 'Otwórz skrzynkę')!.props.onClick!()
  expect(harness.state.opened).toBe(1)
  expect(harness.storageFailed).toBe(true)
  expect(renderToStaticMarkup(CasesGame())).toContain('Nie udało się zapisać lub usunąć sesji')
})

test('eksport obejmuje całą sesję, nie tylko historię, i znika po resecie', () => {
  expect(renderToStaticMarkup(CasesGame())).not.toContain('download=')
  vi.spyOn(Math, 'random').mockReturnValue(0)
  button(CasesGame(), 'Otwórz 100 skrzynek')!.props.onClick!()
  button(CasesGame(), 'Otwórz 25 skrzynek')!.props.onClick!()
  const html = renderToStaticMarkup(CasesGame())
  expect(html).toContain('download="skrzynki-statystyki-125.csv"')
  const data = html.match(/href="data:text\/csv;charset=utf-8,([^"]+)"/)
  expect(data).not.toBeNull()
  const csv = decodeURIComponent(data![1])
  expect(csv).toContain('125;Common;125;75;60;100;40')
  expect(harness.state.history).toHaveLength(20)
  button(CasesGame(), 'Resetuj losowania')!.props.onClick!()
  expect(renderToStaticMarkup(CasesGame())).not.toContain('download=')
})
