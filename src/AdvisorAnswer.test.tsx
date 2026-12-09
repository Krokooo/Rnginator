import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import AdvisorAnswer from './AdvisorAnswer'

test('formats the screenshot response with emphasis, bullets and card symbols', () => {
  const text = '**Rekomendacja:** Wybierz **check**.\n\n* **Wyjaśnienie:** Masz $A\\spadesuit$ i $J\\diamondsuit$.\n* Ruch: `check`.'
  const html = renderToStaticMarkup(<AdvisorAnswer text={text} />)
  expect(html).toContain('<strong>Rekomendacja:</strong>')
  expect(html).toContain('<ul><li>')
  expect(html).toContain('A♠ i J♦')
  expect(html).not.toContain('**')
  expect(html).not.toContain('spadesuit')
  expect(html).not.toContain('`check`')
})

test('escapes HTML rather than executing model content and preserves ordinary dollar values', () => {
  const html = renderToStaticMarkup(<AdvisorAnswer text={'<img src=x onerror=alert(1)>\nCena $10. Szansa 5%.'} />)
  expect(html).not.toContain('<img')
  expect(html).toContain('&lt;img')
  expect(html).toContain('$10')
})
