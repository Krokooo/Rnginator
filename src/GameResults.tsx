import { useEffect, useRef, useState } from 'react'
import { loadGameResults } from './gameResultsApi'
import type { GameResult } from './gameResultsApi'

function GameResults() {
  const [state, setState] = useState<{ rows: GameResult[]; busy: boolean; error: string; loaded: boolean }>({ rows: [], busy: false, error: '', loaded: false })
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => { current.current?.abort(); current.current = null }, [])
  async function load() {
    if (current.current) return
    const controller = new AbortController()
    current.current = controller
    setState(s => ({ ...s, busy: true, error: '' }))
    try {
      const rows = await loadGameResults(AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]))
      if (current.current === controller) setState({ rows, busy: false, error: '', loaded: true })
    } catch (error) {
      if (current.current === controller) setState(previous => ({ ...previous, busy: false,
        error: error instanceof Error && error.name !== 'TimeoutError' ? error.message : 'Przekroczono czas oczekiwania na historię.' }))
    } finally { if (current.current === controller) current.current = null }
  }
  const names = { win: 'Wygrana', loss: 'Przegrana', draw: 'Remis' }
  return <section aria-labelledby="game-results-title">
    <h3 id="game-results-title">Historia zakończonych rozdań</h3>
    <p>Do 100 ostatnich wyników blackjacka i pokera w bieżącej sesji. Zapis przetrwa restart backendu, ale wygasa wraz z anonimową sesją po godzinie od jej utworzenia. Reset gry nie usuwa tej historii.</p>
    <button type="button" disabled={state.busy} onClick={() => void load()}>Odśwież historię rozdań</button>
    {state.busy && <p role="status">Odczyt historii…</p>}
    {state.error && <p role="alert">{state.error}{state.rows.length > 0 && ' Wyświetlam ostatnio wczytane wyniki — mogą być nieaktualne.'}</p>}
    {state.loaded && !state.rows.length && <p role="status">Brak zakończonych rozdań w tej sesji.</p>}
    {!!state.rows.length && <div className="report-table-wrap"><table className="cases-odds">
      <caption>Wyniki od najnowszego. Zysk obejmuje całe rozdanie, także obie ręce po Splicie.</caption>
      <thead><tr><th>Data</th><th>Gra</th><th>Wynik łączny</th><th>Zysk netto</th><th>Saldo po rozdaniu</th></tr></thead>
      <tbody>{state.rows.map(row => <tr key={row.id}>
        <td>{new Date(row.finished_at).toLocaleString('pl-PL')}</td><td>{row.module === 'poker' ? 'Poker' : 'Blackjack'}</td>
        <td>{names[row.outcome]}</td><td>{row.net_profit.toLocaleString('pl-PL', { signDisplay: 'exceptZero' })}</td><td>{row.balance}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}
export default GameResults
