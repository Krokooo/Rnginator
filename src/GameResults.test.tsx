import { beforeEach, afterEach, expect, test, vi } from 'vitest'
import { isValidElement } from 'react'
import type { ReactNode, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import GameResults from './GameResults'
import { loadGameResults } from './gameResultsApi'
import type { GameResult } from './gameResultsApi'
const harness = vi.hoisted(() => ({
  state: { rows: [] as GameResult[], busy: false, error: '', loaded: false },
  ref: { current: null as AbortController | null }, cleanup: null as (() => void) | null,
}))
vi.mock('./gameResultsApi', () => ({loadGameResults:vi.fn()}))
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useState: () => [harness.state,(value: typeof harness.state | ((s: typeof harness.state) => typeof harness.state)) => { harness.state=typeof value==='function'?value(harness.state):value }],
  useRef: () => harness.ref,
  useEffect: (effect: () => () => void) => { harness.cleanup=effect() },
}))
type Props = {children?:ReactNode;onClick?:()=>void;disabled?:boolean}
function button(node: ReactNode): ReactElement<Props> | undefined {
  if(Array.isArray(node)) return node.map(button).find(Boolean)
  if(isValidElement<Props>(node)) return node.type==='button'?node:button(node.props.children)
}
const row: GameResult={id:1,module:'poker',revision:2,finished_at:'2026-11-29T12:00:00Z',outcome:'loss',net_profit:-10,balance:990}
beforeEach(() => { harness.state={rows:[],busy:false,error:'',loaded:false};harness.ref.current=null;vi.mocked(loadGameResults).mockResolvedValue([row]) })
afterEach(() => vi.resetAllMocks())
test('pokazuje wynik z bazy i blokuje dodatkowe żądanie podczas odczytu', async () => {
  let resolve!: (rows: GameResult[]) => void
  vi.mocked(loadGameResults).mockReturnValue(new Promise(done => {resolve=done}))
  button(GameResults())!.props.onClick!()
  expect(button(GameResults())!.props.disabled).toBe(true)
  button(GameResults())!.props.onClick!()
  expect(loadGameResults).toHaveBeenCalledOnce()
  resolve([row]); await vi.waitFor(() => expect(harness.state.loaded).toBe(true))
  const html=renderToStaticMarkup(GameResults())
  expect(html).toContain('Przegrana');expect(html).toContain('-10');expect(html).toContain('990')
})
test('błąd odczytu zachowuje dane z ostrzeżeniem i umożliwia ponowienie', async () => {
  harness.state={rows:[row],loaded:true,busy:false,error:''}
  vi.mocked(loadGameResults).mockRejectedValue(new Error('Sesja wygasła'))
  button(GameResults())!.props.onClick!()
  await vi.waitFor(() => expect(harness.state.error).toBe('Sesja wygasła'))
  expect(harness.state.rows).toEqual([row])
  expect(renderToStaticMarkup(GameResults())).toContain('mogą być nieaktualne')
  expect(button(GameResults())!.props.disabled).toBe(false)
})
test('spóźniona odpowiedź po opuszczeniu widoku jest ignorowana', async () => {
  let resolve!: (rows: GameResult[]) => void
  vi.mocked(loadGameResults).mockReturnValue(new Promise(done => {resolve=done}))
  button(GameResults())!.props.onClick!()
  harness.cleanup!()
  resolve([row]);await Promise.resolve();await Promise.resolve()
  expect(harness.state.rows).toEqual([])
})
