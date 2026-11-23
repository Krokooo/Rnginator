import { describe, expect, test, vi } from 'vitest'
import { deck } from './blackjack'
import { caseCards, caseTiers, openCase, totalCaseWeight, getCardProbability, openCases, createRarityCounts, addRarityCounts, getRarityComparison, addToCollection, getCollectionProgress } from './cases'

describe('talia w skrzynce', () => {
  test('zawiera 52 różne karty i dwa jokery, w odpowiednich grupach', () => {
    expect(caseCards).toHaveLength(54)
    expect(new Set(caseCards.map(card => card.id)).size).toBe(54)
    expect(caseTiers.map(tier => tier.cards.length)).toEqual([16, 16, 12, 8, 2])
    expect(caseCards.filter(c => c.face.kind === 'standard').map(c => c.face.kind === 'standard' && c.face.card)).toEqual(expect.arrayContaining(deck))
    for (const [index, ranks] of [['2','3','4','5'],['6','7','8','9'],['10','J','Q'],['K','A']].entries()) {
      for (const card of caseTiers[index].cards) {
        expect(card.face.kind).toBe('standard')
        if (card.face.kind === 'standard') expect(ranks).toContain(card.face.card.rank)
      }
    }
    expect(caseTiers[4].cards.map(c => c.face)).toEqual([{ kind: 'joker', color: 'black' }, { kind: 'joker', color: 'red' }])
  })
  test.each([[0,'common'],[0.599999,'common'],[0.6,'rare'],[0.849999,'rare'],[0.85,'very-rare'],[0.949999,'very-rare'],[0.95,'epic'],[0.989999,'epic'],[0.99,'legendary'],[1-Number.EPSILON,'legendary']])('granica %s wybiera %s', (value, rarity) => {
    expect(openCase(vi.fn().mockReturnValueOnce(value).mockReturnValue(0)).rarity).toBe(rarity)
  })
  test.each([-1,1,NaN,Infinity])('odrzuca błędny generator na obu etapach: %s', value => {
    expect(() => openCase(() => value)).toThrow()
    expect(() => openCase(vi.fn().mockReturnValueOnce(0).mockReturnValue(value))).toThrow()
  })
  test('każda karta w poziomie jest osiągalna z równym przedziałem', () => {
    const thresholds = [0,0.6,0.85,0.95,0.99]
    for (const [i,tier] of caseTiers.entries()) {
      tier.cards.forEach((card,j) => {
        const random = vi.fn().mockReturnValueOnce(thresholds[i]).mockReturnValue((j+0.5)/tier.cards.length)
        expect(openCase(random)).toEqual(card)
      })
      expect(openCase(vi.fn().mockReturnValueOnce(thresholds[i]).mockReturnValue(1-Number.EPSILON))).toEqual(tier.cards.at(-1))
    }
  })
  test('szanse indywidualne sumują się do 1, joker ma 0.5%', () => {
    expect(totalCaseWeight).toBe(100)
    expect(caseCards.reduce((sum,card) => sum + getCardProbability(card),0)).toBeCloseTo(1)
    expect(getCardProbability(caseTiers[4].cards[0])).toBe(0.005)
    expect(getCardProbability(caseTiers[0].cards[0])).toBe(0.0375)
  })
  test('otwieranie nie usuwa kart i nie modyfikuje talii gry', () => {
    const before = structuredClone(deck)
    const cardsBefore = structuredClone(caseCards)
    const random = vi.fn(() => 0.99)
    expect(openCase(random)).toEqual(openCase(random))
    expect(random).toHaveBeenCalledTimes(4)
    expect(deck).toEqual(before)
    expect(caseCards).toEqual(cardsBefore)
  })
})

describe('otwieranie serii skrzynek', () => {
  test.each([1, 10, 25, 50, 100])('losuje %s kart niezależnie', count => {
    const random = vi.fn(() => 0.99)
    const result = openCases(count, random)
    expect(result).toHaveLength(count)
    expect(result.every(card => card.id === 'joker-red')).toBe(true)
    expect(random).toHaveBeenCalledTimes(count * 2)
  })
  test('zachowuje kolejność i używa nowych wartości generatora dla każdej karty', () => {
    const random = vi.fn().mockReturnValueOnce(0).mockReturnValueOnce(0)
      .mockReturnValueOnce(0.99).mockReturnValueOnce(0)
      .mockReturnValueOnce(0.99).mockReturnValueOnce(0.99)
    expect(openCases(3, random).map(card => card.id)).toEqual(['2-clubs', 'joker-black', 'joker-red'])
  })
  test.each([0,-1,1.5,101,NaN,Infinity])('odrzuca rozmiar %s przed losowaniem', count => {
    const random = vi.fn(() => 0)
    expect(() => openCases(count, random)).toThrow()
    expect(random).not.toHaveBeenCalled()
  })
})

describe('porównanie wyników sesji z teorią', () => {
  test('brak prób nie daje pozornego wyniku 0% ani dzielenia przez zero', () => {
    for (const row of getRarityComparison(createRarityCounts())) {
      expect(row.observed).toBeNull()
      expect(row.differencePoints).toBeNull()
      expect(row.expectedCount).toBe(0)
    }
  })
  test('zlicza kolejne serie bez mutowania poprzednich liczników', () => {
    const initial = Object.freeze(createRarityCounts())
    const first = addRarityCounts(initial, [caseTiers[0].cards[0], caseTiers[4].cards[0]])
    const next = addRarityCounts(Object.freeze(first), [caseTiers[4].cards[1]])
    expect(initial.common).toBe(0)
    expect(first.legendary).toBe(1)
    expect(next).toEqual({ common: 1, rare: 0, 'very-rare': 0, epic: 0, legendary: 2 })
  })
  test('liczy częstość, oczekiwaną liczbę i różnicę w punktach procentowych', () => {
    const rows = getRarityComparison({ common: 70, rare: 20, 'very-rare': 8, epic: 2, legendary: 0 })
    expect(rows[0].observed).toBe(0.7)
    expect(rows[0].expectedCount).toBe(60)
    expect(rows[0].differencePoints).toBeCloseTo(10)
    expect(rows[4].observed).toBe(0)
    expect(rows[4].expectedCount).toBe(1)
    expect(rows[4].differencePoints).toBe(-1)
    expect(rows.reduce((sum, row) => sum + row.expectedCount, 0)).toBeCloseTo(100)
  })
  test('oczekiwana liczba może być ułamkiem i nie jest zaokrąglana w obliczeniach', () => {
    const rows = getRarityComparison({ ...createRarityCounts(), common: 25 })
    expect(rows[4].expectedCount).toBe(0.25)
    expect(rows[1].expectedCount).toBe(6.25)
  })
})

describe('kolekcja kart', () => {
  test('pusta kolekcja ma 54 brakujące karty', () => {
    expect(getCollectionProgress({})).toEqual({ unique: 0, total: 0, duplicates: 0, missing: 54 })
  })
  test('zlicza duplikaty i nie zmienia poprzedniego stanu', () => {
    const previous = Object.freeze({ [caseCards[0].id]: 2 })
    const next = addToCollection(previous, [caseCards[0], caseCards[1], caseCards[1]])
    expect(previous[caseCards[0].id]).toBe(2)
    expect(getCollectionProgress(next)).toEqual({ unique: 2, total: 5, duplicates: 3, missing: 52 })
    expect(addToCollection(next, [])).toEqual(next)
  })
  test('rozróżnia kolory tej samej rangi i oba jokery', () => {
    const cards = caseCards.filter(card => card.id.startsWith('2-') || card.face.kind === 'joker')
    expect(getCollectionProgress(addToCollection({}, cards))).toEqual({ unique: 6, total: 6, duplicates: 0, missing: 48 })
  })
  test('pełna talia z duplikatem zachowuje 54 unikalne karty', () => {
    const full = addToCollection({}, caseCards)
    const next = addToCollection(full, [caseCards[0]])
    expect(getCollectionProgress(next)).toEqual({ unique: 54, total: 55, duplicates: 1, missing: 0 })
  })
})
