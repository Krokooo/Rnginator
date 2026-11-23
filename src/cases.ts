import { deck } from './blackjack'
import type { Card } from './blackjack'

export type Rarity = 'common' | 'rare' | 'very-rare' | 'epic' | 'legendary'
type CardFace = { kind: 'standard'; card: Card } | { kind: 'joker'; color: 'red' | 'black' }
export interface CollectibleCard {
  readonly id: string
  readonly name: string
  readonly rarity: Rarity
  readonly rarityLabel: string
  readonly face: CardFace
}
const suitNames = { clubs: 'trefl', diamonds: 'karo', spades: 'pik', hearts: 'kier' }
const groups: { rarity: Rarity; label: string; weight: number; ranks: Card['rank'][]; description: string }[] = [
  { rarity: 'common', label: 'Common', weight: 60, ranks: ['2', '3', '4', '5'], description: '2–5, wszystkie kolory' },
  { rarity: 'rare', label: 'Rare', weight: 25, ranks: ['6', '7', '8', '9'], description: '6–9, wszystkie kolory' },
  { rarity: 'very-rare', label: 'Very rare', weight: 10, ranks: ['10', 'J', 'Q'], description: '10, walety i damy, wszystkie kolory' },
  { rarity: 'epic', label: 'Epic', weight: 4, ranks: ['K', 'A'], description: 'Króle i asy, wszystkie kolory' },
  { rarity: 'legendary', label: 'Legendary', weight: 1, ranks: [], description: 'Joker czarny i czerwony' },
]
export const caseTiers = groups.map(group => {
  const cards: CollectibleCard[] = group.rarity === 'legendary'
    ? (['black', 'red'] as const).map(color => ({
      id: 'joker-' + color, name: color === 'red' ? 'Joker czerwony' : 'Joker czarny',
      rarity: group.rarity, rarityLabel: group.label, face: { kind: 'joker', color },
    }))
    : deck.filter(card => group.ranks.includes(card.rank)).map(card => ({
      id: card.rank + '-' + card.suit, name: card.rank + ' ' + suitNames[card.suit],
      rarity: group.rarity, rarityLabel: group.label, face: { kind: 'standard', card: { ...card } },
    }))
  return { ...group, cards }
})
export const caseCards = caseTiers.flatMap(tier => tier.cards)
export const totalCaseWeight = caseTiers.reduce((sum, tier) => sum + tier.weight, 0)

function sample(random: () => number): number {
  const value = random()
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new Error('Generator musi zwracać liczbę z przedziału [0, 1).')
  }
  return value
}

// Dwa niezależne losowania: poziom według wag, potem karta równomiernie w poziomie.
export function openCase(random: () => number = Math.random): CollectibleCard {
  const target = sample(random) * totalCaseWeight
  let cumulative = 0
  for (const tier of caseTiers) {
    cumulative += tier.weight
    if (target < cumulative) return tier.cards[Math.floor(sample(random) * tier.cards.length)]
  }
  throw new Error('Nie udało się wybrać poziomu rzadkości.')
}

export function getCardProbability(card: CollectibleCard): number {
  const tier = caseTiers.find(tier => tier.rarity === card.rarity)!
  return tier.weight / totalCaseWeight / tier.cards.length
}

export const caseBatchSizes = [10, 25, 50, 100] as const

// Każde otwarcie korzysta z tego samego rozkładu; seria nie gwarantuje rzadkiej karty.
export function openCases(count: number, random: () => number = Math.random): CollectibleCard[] {
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error('Liczba skrzynek musi być całkowita i wynosić od 1 do 100.')
  }
  return Array.from({ length: count }, () => openCase(random))
}

export type RarityCounts = Record<Rarity, number>

export function createRarityCounts(): RarityCounts {
  return { common: 0, rare: 0, 'very-rare': 0, epic: 0, legendary: 0 }
}

// Zliczamy całą sesję niezależnie od limitu historii, bez zmiany poprzedniego stanu.
export function addRarityCounts(previous: RarityCounts, cards: readonly CollectibleCard[]): RarityCounts {
  const counts = { ...previous }
  for (const card of cards) counts[card.rarity]++
  return counts
}

export function getRarityComparison(counts: RarityCounts) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  return caseTiers.map(tier => {
    const probability = tier.weight / totalCaseWeight
    const observed = total > 0 ? counts[tier.rarity] / total : null
    return {
      rarity: tier.rarity, label: tier.label, count: counts[tier.rarity], probability,
      expectedCount: total * probability,
      observed,
      differencePoints: observed === null ? null : (observed - probability) * 100,
    }
  })
}

export type CardCollection = Partial<Record<string, number>>

// Identyfikator obejmuje rangę i kolor; jokery mają osobne identyfikatory.
export function addToCollection(previous: CardCollection, cards: readonly CollectibleCard[]): CardCollection {
  const collection = { ...previous }
  for (const card of cards) collection[card.id] = (collection[card.id] ?? 0) + 1
  return collection
}

export function getCollectionProgress(collection: CardCollection) {
  let unique = 0
  let total = 0
  for (const card of caseCards) {
    const count = collection[card.id] ?? 0
    if (count > 0) unique++
    total += count
  }
  return { unique, total, duplicates: total - unique, missing: caseCards.length - unique }
}
