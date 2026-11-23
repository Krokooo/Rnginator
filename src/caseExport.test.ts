import { expect, test } from 'vitest'
import { createCaseStatisticsCsv } from './caseExport'
import { createRarityCounts } from './cases'

test('eksportuje trafienia i teorię dla całej sesji, ze znakiem różnicy', () => {
  const counts = Object.freeze({ common: 70, rare: 20, 'very-rare': 8, epic: 2, legendary: 0 })
  const csv = createCaseStatisticsCsv(counts)
  expect(csv.startsWith('\uFEFF')).toBe(true)
  const rows = csv.slice(1).trimEnd().split('\r\n')
  expect(rows).toHaveLength(6)
  expect(rows.every(row => row.split(';').length === 7)).toBe(true)
  expect(rows[1]).toBe('100;Common;70;60;60;70;10')
  expect(rows[5]).toBe('100;Legendary;0;1;1;0;-1')
})

test('zachowuje polskie znaki i ułamkowe wartości bez separatora tysięcy', () => {
  const csv = createCaseStatisticsCsv({ ...createRarityCounts(), common: 125 })
  expect(csv).toContain('Rzadkość')
  expect(csv).toContain('125;Legendary;0;1,25;1;0;-1')
  expect(createCaseStatisticsCsv({ ...createRarityCounts(), common: 10000 })).toContain('10000;Common;10000;6000;60;100;40')
})

test('pusta sesja nie zawiera pozornych procentów, NaN ani Infinity', () => {
  const csv = createCaseStatisticsCsv(createRarityCounts())
  expect(csv).toContain('0;Common;0;0;60;;\r\n')
  expect(csv).not.toMatch(/NaN|Infinity/)
})
