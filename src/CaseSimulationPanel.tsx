import { useEffect, useRef, useState } from 'react'
import { simulationSizes } from './caseSimulation'
import type { SimulationRun } from './simulationHistory'
import { appendSimulationRun, createSimulationRun, createSimulationHistoryCsv, loadSimulationHistory, saveSimulationHistory, trialsPerSecond } from './simulationHistory'
import type { SimulationReply } from './caseSimulation.worker'
import { getRarityComparison } from './cases'

export type SimulationState = { status: 'idle' | 'cancelled' }
  | { status: 'loading'; trials: number }
  | { status: 'success'; result: SimulationRun }
  | { status: 'error'; message: string }

function CaseSimulationPanel() {
  const [state, setState] = useState<SimulationState>({ status: 'idle' })
  const [history, setHistory] = useState(loadSimulationHistory)
  const workerRef = useRef<Worker | null>(null)
  useEffect(() => () => {
    workerRef.current?.terminate()
    workerRef.current = null
  }, [])

  function cancel() {
    workerRef.current?.terminate()
    workerRef.current = null
    setState({ status: 'cancelled' })
  }

  function run(trials: number) {
    if (workerRef.current !== null) return
    setState({ status: 'loading', trials })
    try {
      const worker = new Worker(new URL('./caseSimulation.worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = worker
      function finish(next: SimulationState) {
        if (workerRef.current !== worker) return
        worker.terminate()
        workerRef.current = null
        setState(next)
      }
      worker.onmessage = (event: MessageEvent<SimulationReply>) => {
        const reply = event.data
        if (workerRef.current !== worker) return
        if (reply.ok) {
          const run = createSimulationRun(reply.result)
          const runs = appendSimulationRun(history.runs, run)
          setHistory({ runs, error: !saveSimulationHistory(runs) })
          finish({ status: 'success', result: run })
        } else finish({ status: 'error', message: reply.error })
      }
      worker.onerror = event => {
        event.preventDefault()
        finish({ status: 'error', message: 'Nie udało się wykonać symulacji. Spróbuj ponownie.' })
      }
      worker.onmessageerror = () => finish({ status: 'error', message: 'Nie udało się odczytać wyniku. Spróbuj ponownie.' })
      worker.postMessage({ trials })
    } catch {
      workerRef.current?.terminate()
      workerRef.current = null
      setState({ status: 'error', message: 'Przeglądarka nie uruchomiła obliczeń w tle. Spróbuj ponownie.' })
    }
  }

  return <section className="cases-history" aria-labelledby="cases-simulation-title">
    <h3 id="cases-simulation-title">Duże symulacje skrzynek</h3>
    <p>Osobny eksperyment: wynik nie zmienia kolekcji ani zwykłych otwarć. Każde uruchomienie liczy od zera. Zmiana widoku anuluje trwające obliczenia; zakończone eksperymenty pozostają w historii.</p>
    <div className="cases-actions">
      {simulationSizes.map(trials => <button type="button" key={trials} disabled={state.status === 'loading'} onClick={() => run(trials)}>{`Symuluj ${trials.toLocaleString('pl-PL')} skrzynek`}</button>)}
      {state.status === 'loading' && <button type="button" onClick={cancel}>Anuluj symulację</button>}
    </div>
    <div role="status" aria-live="polite">
      {state.status === 'loading' && <p>Trwa symulacja {state.trials.toLocaleString('pl-PL')} otwarć w tle.</p>}
      {state.status === 'cancelled' && <p>Symulacja anulowana. Możesz rozpocząć kolejną.</p>}
      {state.status === 'error' && <p>{state.message}</p>}
      {state.status === 'success' && <p>Zakończono symulację: {state.result.trials.toLocaleString('pl-PL')} otwarć.</p>}
    </div>
    {state.status === 'success' && <>
      <p>Czas obliczeń: {state.result.durationMs.toLocaleString('pl-PL', { maximumFractionDigits: 3 })} ms. Szacowana wydajność: {trialsPerSecond(state.result)?.toLocaleString('pl-PL', { maximumFractionDigits: 0 }) ?? '—'} otwarć/s.</p>
      <p><a className="cases-export" download={`skrzynki-symulacja-${state.result.trials}.csv`} href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createSimulationHistoryCsv([state.result]))}>Eksportuj symulację CSV</a></p>
      <table className="cases-odds">
        <caption>Wyniki wybranej symulacji a teoria</caption>
        <thead><tr><th scope="col">Rzadkość</th><th scope="col">Trafienia</th><th scope="col">Oczekiwana liczba</th><th scope="col">Teoria (%)</th><th scope="col">Wynik (%)</th><th scope="col">Różnica (p.p.)</th></tr></thead>
        <tbody>{getRarityComparison(state.result.counts).map(row => ({ ...row,
          probability: state.result.probabilities[row.rarity],
          expectedCount: state.result.trials * state.result.probabilities[row.rarity],
          differencePoints: ((row.observed ?? 0) - state.result.probabilities[row.rarity]) * 100,
        })).map(row => <tr key={row.rarity}>
          <th scope="row">{row.label}</th><td>{row.count}</td>
          <td>{row.expectedCount.toLocaleString('pl-PL', { maximumFractionDigits: 2 })}</td>
          <td>{(row.probability * 100).toLocaleString('pl-PL')}</td>
          <td>{((row.observed ?? 0) * 100).toLocaleString('pl-PL', { maximumFractionDigits: 3 })}</td>
          <td>{row.differencePoints?.toLocaleString('pl-PL', { maximumFractionDigits: 3, signDisplay: 'exceptZero' })}</td>
        </tr>)}</tbody>
      </table>
      <p>Więcej prób zwykle zmniejsza względne odchylenia, ale nie gwarantuje dokładnego rozkładu ani poprawy wyniku w każdym kolejnym eksperymencie. CSV zawiera procenty jako liczby od 0 do 100.</p>
    </>}
    <h4>Historia symulacji</h4>
    <p>Zapisujemy lokalnie 100 ostatnich zakończonych eksperymentów w tej przeglądarce i pod tym adresem aplikacji. Przy pracy w wielu kartach ostatni zapis zastępuje wcześniejszy. Anulowane próby nie trafiają do historii.</p>
    <p>Czas obejmuje samo losowanie, bez uruchamiania modułu obliczeń i wyświetlania wyniku. Wydajność to liczba prób podzielona przez czas w sekundach — nie liczba wykonanych otwarć. Przy pomiarach trwających kilka milisekund jest orientacyjna. Zależy od urządzenia, przeglądarki i jej obciążenia. Dla czasu równego zero wydajność jest nieokreślona (—). Wykresy zapisanych wyników znajdziesz w zakładce Raporty.</p>
    {history.error && <p role="alert">Nie udało się odczytać lub zapisać historii. Wyniki dostępne w tym widoku mogą zniknąć po jego zamknięciu. Eksportuj je do CSV.</p>}
    <div className="cases-actions">
      {history.runs.length > 0 && <a className="cases-export" download="skrzynki-historia-symulacji.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createSimulationHistoryCsv(history.runs))}>Eksportuj historię CSV</a>}
      <button type="button" disabled={state.status === 'loading' || (history.runs.length === 0 && !history.error)} onClick={() => {
        if (saveSimulationHistory([])) { setHistory({ runs: [], error: false }); setState({ status: 'idle' }) }
        else setHistory({ ...history, error: true })
      }}>Wyczyść historię symulacji</button>
    </div>
    {history.runs.length === 0 ? <p>Brak zakończonych symulacji.</p> : <table className="cases-odds">
      <caption>Zakończone eksperymenty — od najnowszego. Daty w Twojej strefie czasowej.</caption>
      <thead><tr><th scope="col">Data</th><th scope="col">Próby</th><th scope="col">Czas (ms)</th><th scope="col">Szacowana wydajność (otwarcia/s)</th><th scope="col">Wynik</th></tr></thead>
      <tbody>{history.runs.map(run => <tr key={run.id}>
        <td>{new Date(run.finishedAt).toLocaleString('pl-PL')}</td><td>{run.trials.toLocaleString('pl-PL')}</td>
        <td>{run.durationMs.toLocaleString('pl-PL', { maximumFractionDigits: 3 })}</td>
        <td>{trialsPerSecond(run)?.toLocaleString('pl-PL', { maximumFractionDigits: 0 }) ?? '—'}</td>
        <td><button type="button" disabled={state.status === 'loading'} onClick={() => setState({ status: 'success', result: run })}>Pokaż wynik</button></td>
      </tr>)}</tbody>
    </table>}
  </section>
}

export default CaseSimulationPanel
