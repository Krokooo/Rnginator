import { clearCaseExperiments } from './caseLibraryApi'
import type { SimulationHistory } from './simulationHistory'
import { useEffect, useRef, useState } from 'react'
import { simulationSizes } from './caseSimulation'
import type { SimulationRun } from './simulationHistory'
import { appendSimulationRun, createSimulationRun, createSimulationHistoryCsv, loadSimulationHistory, saveSimulationHistory, trialsPerSecond } from './simulationHistory'
import type { SimulationReply } from './caseSimulation.worker'
import { getRarityComparison } from './cases'

export type SimulationState = { status: 'idle' | 'cancelled' | 'clearing' }
  | { status: 'loading'; trials: number; repetitions: number; completed: number }
  | { status: 'success'; result: SimulationRun; completed?: number }
  | { status: 'error'; message: string }

function CaseSimulationPanel({ initialHistory }: { initialHistory?: SimulationHistory } = {}) {
  const [state, setState] = useState<SimulationState>({ status: 'idle' })
  const [history, setHistory] = useState(() => initialHistory ?? loadSimulationHistory())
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

  function run(trials: number, repetitions = 1) {
    if (workerRef.current !== null || state.status === 'clearing') return
    setState({ status: 'loading', trials, repetitions, completed: 0 })
    let completed = 0
    let seriesHistory = history.runs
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
          seriesHistory = appendSimulationRun(seriesHistory, run)
          setHistory({ runs: seriesHistory, error: !saveSimulationHistory(seriesHistory) })
          completed++
          if (completed === repetitions) finish({ status: 'success', result: run, completed })
          else {
            setState({ status: 'loading', trials, repetitions, completed })
            worker.postMessage({ trials })
          }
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
    <p>Osobny eksperyment: wynik nie zmienia kolekcji ani zwykłych otwarć. Każde uruchomienie liczy od zera. Zmiana widoku przerywa oczekiwanie na wynik; zakończone eksperymenty pozostają w historii.</p>
    <div className="cases-actions">
      {simulationSizes.map(trials => <button type="button" key={trials} disabled={state.status === 'loading' || state.status === 'clearing'} onClick={() => run(trials)}>{`Symuluj ${trials.toLocaleString('pl-PL')} skrzynek`}</button>)}
      {state.status === 'loading' && <button type="button" onClick={cancel}>Anuluj symulację</button>}
    </div>
    <h4>Serie eksperymentów</h4>
    <p>Seria uruchamia 10 oddzielnych eksperymentów o tej samej liczbie prób. Każdy losuje od nowa i trafia do historii osobno. Zakończone wyniki pozostają po anulowaniu; przyjęty eksperyment może zostać dokończony i zapisany przez serwer. Odśwież dane z bazy, aby zobaczyć jego wynik. Obowiązuje wspólny limit 100 ostatnich wyników.</p>
    <div className="cases-actions">
      {simulationSizes.map(trials => <button type="button" key={trials} disabled={state.status === 'loading' || state.status === 'clearing'} onClick={() => run(trials, 10)}>{`Uruchom 10 × ${trials.toLocaleString('pl-PL')} prób`}</button>)}
    </div>
    <div role="status" aria-live="polite">
      {state.status === 'loading' && <p>Trwają obliczenia: zakończono {state.completed} z {state.repetitions} eksperymentów po {state.trials.toLocaleString('pl-PL')} prób.</p>}
      {state.status === 'clearing' && <p>Usuwanie historii z bazy…</p>}
      {state.status === 'cancelled' && <p>Obliczenia anulowane. Zakończone eksperymenty pozostają w historii. Możesz rozpocząć kolejną symulację.</p>}
      {state.status === 'error' && <p>{state.message}</p>}
      {state.status === 'success' && <p>Zakończono symulację: {state.result.trials.toLocaleString('pl-PL')} otwarć.</p>}
      {state.status === 'success' && (state.completed ?? 0) > 1 && <p>Zakończono serię {state.completed} eksperymentów. Poniżej ostatni wynik; porównanie wszystkich znajdziesz w Raportach.</p>}
    </div>
    {state.status === 'success' && <>
      <p>Miejsce obliczeń: {state.result.model === 'weighted-cards-python-v1' ? 'serwer Python' : 'przeglądarka (wynik archiwalny)'}. Czas obliczeń: {state.result.durationMs.toLocaleString('pl-PL', { maximumFractionDigits: 3 })} ms. Szacowana wydajność: {trialsPerSecond(state.result)?.toLocaleString('pl-PL', { maximumFractionDigits: 0 }) ?? '—'} otwarć/s.</p>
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
    <p>Baza przechowuje 100 ostatnich zakończonych eksperymentów profilu przeglądarki. Wyniki z kilku kart są łączone. Anulowanie zatrzymuje oczekiwanie i dalszą serię; już przyjęty eksperyment może nadal trafić do historii na serwerze.</p>
    <p>Czas obejmuje samo losowanie, bez uruchamiania modułu obliczeń i wyświetlania wyniku. Wydajność to liczba prób podzielona przez czas w sekundach — nie liczba wykonanych otwarć. Przy pomiarach trwających kilka milisekund jest orientacyjna. Nowe pomiary dotyczą serwera Python i nie obejmują komunikacji sieciowej. Archiwalne wyniki przeglądarki mają osobny model w Raportach i nie są łączone z pomiarami serwera. Anulowanie odrzuca wynik i zatrzymuje serię; serwer może dokończyć już przyjęty eksperyment. Dla czasu równego zero wydajność jest nieokreślona (—). Wykresy zapisanych wyników znajdziesz w zakładce Raporty.</p>
    {history.error && <p role="alert">Nie udało się odczytać lub zapisać lokalnej kopii historii. Wyniki serwera pozostają w bazie. Możesz je odświeżyć lub wyeksportować do CSV.</p>}
    <div className="cases-actions">
      {history.runs.length > 0 && <a className="cases-export" download="skrzynki-historia-symulacji.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createSimulationHistoryCsv(history.runs))}>Eksportuj historię CSV</a>}
      <button type="button" disabled={state.status === 'loading' || state.status === 'clearing' || (history.runs.length === 0 && !history.error)} onClick={async () => {
        setState({ status: 'clearing' })
        try { await clearCaseExperiments(); setHistory({ runs: [], error: !saveSimulationHistory([]) }); setState({ status: 'idle' }) }
        catch (error) { setState({ status: 'error', message: error instanceof Error ? error.message : 'Błąd usuwania historii.' }) }
      }}>Wyczyść historię symulacji</button>
    </div>
    {history.runs.length === 0 ? <p>Brak zakończonych symulacji.</p> : <table className="cases-odds">
      <caption>Zakończone eksperymenty — od najnowszego. Daty w Twojej strefie czasowej.</caption>
      <thead><tr><th scope="col">Data</th><th scope="col">Miejsce obliczeń</th><th scope="col">Próby</th><th scope="col">Czas (ms)</th><th scope="col">Szacowana wydajność (otwarcia/s)</th><th scope="col">Wynik</th></tr></thead>
      <tbody>{history.runs.map(run => <tr key={run.id}>
        <td>{new Date(run.finishedAt).toLocaleString('pl-PL')}</td><td>{run.model === 'weighted-cards-python-v1' ? 'Serwer Python' : 'Przeglądarka'}</td><td>{run.trials.toLocaleString('pl-PL')}</td>
        <td>{run.durationMs.toLocaleString('pl-PL', { maximumFractionDigits: 3 })}</td>
        <td>{trialsPerSecond(run)?.toLocaleString('pl-PL', { maximumFractionDigits: 0 }) ?? '—'}</td>
        <td><button type="button" disabled={state.status === 'loading' || state.status === 'clearing'} onClick={() => setState({ status: 'success', result: run })}>Pokaż wynik</button></td>
      </tr>)}</tbody>
    </table>}
  </section>
}

export default CaseSimulationPanel
