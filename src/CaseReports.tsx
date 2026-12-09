import { loadCaseLibrary } from './caseLibraryApi'
import type { SimulationHistory } from './simulationHistory'
import { useEffect, useRef, useState } from 'react'
import { createSimulationHistoryCsv, loadSimulationHistory } from './simulationHistory'
import { createCaseReportCsv, getSimulationErrors, getSimulationErrorSummary, simulationProfile, summarizeSimulationRuns } from './simulationReports'
import './CaseReports.css'

const number = (value: number) => value.toLocaleString('pl-PL', { maximumFractionDigits: 4 })

function CaseReports({ initialHistory }: { initialHistory?: SimulationHistory } = {}) {
  const [history, setHistory] = useState(() => initialHistory ?? loadSimulationHistory())
  const [refreshing, setRefreshing] = useState(false)
  const activeRequest = useRef<object | null>(null)
  useEffect(() => () => { activeRequest.current = null }, [])
  async function refresh() {
    if (activeRequest.current) return
    const request = {}
    activeRequest.current = request
    setRefreshing(true)
    try {
      const library = await loadCaseLibrary()
      if (activeRequest.current === request) setHistory({ runs: library.runs, error: false })
    } catch {
      if (activeRequest.current === request) setHistory(previous => ({ ...previous, error: true }))
    } finally {
      if (activeRequest.current === request) { activeRequest.current = null; setRefreshing(false) }
    }
  }
  const [profileId, setProfileId] = useState('')
  const [runId, setRunId] = useState('')
  const profiles = [...new Set(history.runs.map(simulationProfile))]
  const profile = profiles.includes(profileId) ? profileId : profiles[0]
  const runs = history.runs.filter(run => simulationProfile(run) === profile)
  const selected = runs.find(run => run.id === runId) ?? runs[0]
  const rows = selected ? getSimulationErrors(selected) : []
  const error = selected ? getSimulationErrorSummary(selected) : null
  const groups = summarizeSimulationRuns(runs)
  const scale = Math.max(0.01, ...rows.map(row => row.absoluteErrorPoints))
  const groupScale = Math.max(0.01, ...groups.map(group => group.meanAbsoluteErrorPoints))

  return <section className="case-reports" aria-labelledby="case-reports-title">
    <header className="report-heading"><span className="eyebrow">OD DANYCH DO WNIOSKÓW</span><h2 id="case-reports-title">Raporty — symulacje skrzynek</h2></header>
    <p>Analiza zapisanych eksperymentów: odchylenia częstości trafień od teoretycznych szans. Raport korzysta z maksymalnie 100 wyników zapisanych w bazie profilu przeglądarki.</p>
    <button className="report-refresh" type="button" disabled={refreshing} onClick={() => void refresh()}>Odśwież raport</button>
    {refreshing && <p role="status">Odświeżanie raportu…</p>}
    {history.error && <p role="alert">Nie udało się odczytać historii. Sprawdź połączenie z backendem i spróbuj odświeżyć raport.{history.runs.length > 0 && ' Wyświetlam ostatnio wczytane dane — mogą być nieaktualne.'}</p>}
    {!history.error && !selected && <div className="report-empty"><span aria-hidden="true">▥</span><h3>Twój pierwszy raport czeka na dane</h3><p>Brak danych do raportu. Przejdź do zakładki Skrzynki i uruchom dużą symulację. Zakończony i zapisany eksperyment pojawi się tutaj.</p><small>Skrzynki → Duże symulacje i historia eksperymentów → uruchom symulację</small></div>}
    {selected && error && <>
      <div className="report-controls">
        <label>Konfiguracja losowania
          <select value={profile} onChange={event => { setProfileId(event.target.value); setRunId('') }}>
            {profiles.map((value, index) => <option value={value} key={value}>Konfiguracja {index + 1}</option>)}
          </select>
        </label>
        <label>Eksperyment
          <select value={selected.id} onChange={event => setRunId(event.target.value)}>
            {runs.map((run, index) => <option key={run.id} value={run.id}>#{index + 1} — {new Date(run.finishedAt).toLocaleString('pl-PL')} — {run.trials.toLocaleString('pl-PL')} prób</option>)}
          </select>
        </label>
      </div>
      <details className="report-explanation"><summary>Model i prawdopodobieństwa konfiguracji</summary><p>Model: {selected.model}. Szanse zapisane w tej konfiguracji: {rows.map(row => `${row.label}: ${number(row.probability * 100)}%`).join('; ')}.</p></details>
      <div className="report-metrics" aria-label="Podsumowanie wybranego eksperymentu">
        <div><span>Liczba prób</span><strong>{selected.trials.toLocaleString('pl-PL')}</strong><small>Wybrany eksperyment</small></div>
        <div><span>Średni błąd · MAE</span><strong>{number(error.meanAbsoluteErrorPoints)} <small>p.p.</small></strong><small>Równa waga pięciu rzadkości</small></div>
        <div><span>Największy błąd</span><strong>{number(error.maxAbsoluteErrorPoints)} <small>p.p.</small></strong><small>Pojedyncza kategoria</small></div>
        <div><span>Eksperymenty w konfiguracji</span><strong>{runs.length}</strong><small>Podstawa porównania poniżej</small></div>
      </div>
      <section className="report-section" aria-labelledby="report-deviation-title">
      <div className="report-section-title"><span>01</span><div><h3 id="report-deviation-title">Błąd wybranego eksperymentu</h3><p>Jak częstości trafień różnią się od teorii?</p></div></div>
      <details className="report-explanation"><summary>Co oznacza błąd MAE?</summary><p><strong>MAE: {number(error.meanAbsoluteErrorPoints)} p.p.</strong> · Największy błąd kategorii: {number(error.maxAbsoluteErrorPoints)} p.p.</p>
      <p>MAE to średnia z pięciu bezwzględnych różnic między wynikiem a teorią. Wszystkie rzadkości mają równą wagę. Przykład: 61% zamiast 60% daje błąd 1 punktu procentowego (p.p.).</p></details>
      <figure className="report-chart">
        <figcaption>Odchylenie od teorii (p.p.) — w lewo poniżej, w prawo powyżej oczekiwań</figcaption>
        <p>Skala: od −{number(scale)} do +{number(scale)} p.p. Skala dopasowuje się do wybranego eksperymentu.</p>
        <div className="report-legend"><span><i className="report-bar-negative" />Poniżej teorii</span><span><i className="report-bar-positive" />Powyżej teorii</span></div>
        <div aria-hidden="true">{rows.map(row => <div className="report-bar-row" key={row.rarity}>
          <span>{row.label}</span>
          <div className="report-diverging-track"><span className={row.differencePoints < 0 ? 'report-bar-negative' : 'report-bar-positive'} style={{
            left: `${row.differencePoints < 0 ? 50 - row.absoluteErrorPoints / scale * 50 : 50}%`,
            width: `${row.absoluteErrorPoints / scale * 50}%`,
          }} /></div>
          <span>{row.differencePoints > 0 ? '+' : ''}{number(row.differencePoints)}</span>
        </div>)}</div>
      </figure>
      <div className="report-table-wrap"><table>
        <caption>Dane wykresu odchyleń — {selected.trials.toLocaleString('pl-PL')} prób</caption>
        <thead><tr><th scope="col">Rzadkość</th><th scope="col">Trafienia</th><th scope="col">Teoria (%)</th><th scope="col">Wynik (%)</th><th scope="col">Różnica (p.p.)</th><th scope="col">Błąd bezwzględny (p.p.)</th><th scope="col">Przedział Wilsona 95% (%)</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.rarity}><th scope="row">{row.label}</th><td>{row.count}</td><td>{number(row.probability * 100)}</td><td>{number(row.observed * 100)}</td><td>{number(row.differencePoints)}</td><td>{number(row.absoluteErrorPoints)}</td><td>{number(row.interval.lower * 100)}–{number(row.interval.upper * 100)}</td></tr>)}</tbody>
      </table></div>
      <details className="report-explanation"><summary>Jak czytać przedział ufności?</summary>
      <p>Przedział Wilsona szacuje prawdopodobieństwo trafienia danej rzadkości na podstawie jednego eksperymentu. Zakładamy niezależne losowania ze stałymi szansami. Poziom 95% opisuje długookresową częstość obejmowania prawdziwego prawdopodobieństwa przez tę procedurę; jest nominalny, więc rzeczywiste pokrycie może się różnić.</p>
      <p>To nie zakres, w którym ma wypaść 95% kolejnych wyników. Każda kategoria ma osobny przedział — nie gwarantujemy jednoczesnego pokrycia wszystkich pięciu kategorii na poziomie 95%. Teoria poza jednym przedziałem nie jest sama w sobie dowodem błędu generatora.</p>
      <p>Metoda: <a href="https://www.itl.nist.gov/div898/handbook/prc/section2/prc241.htm" target="_blank" rel="noreferrer">NIST — przedziały ufności dla proporcji</a>.</p></details>
      <a className="report-export" download={`skrzynki-przedzialy-${selected.id}.csv`} href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createSimulationHistoryCsv([selected]))}>Eksportuj wybrany eksperyment z przedziałami CSV</a>
      </section>
      <section className="report-section" aria-labelledby="report-comparison-title"><div className="report-section-title"><span>02</span><div><h3 id="report-comparison-title">Błąd a liczba prób</h3><p>Porównanie eksperymentów w tej samej konfiguracji.</p></div></div>
      <p>Porównujemy eksperymenty z tej samej konfiguracji, osobno dla każdej liczby prób. Słupek przedstawia średni MAE zakończonych eksperymentów, a nie błąd po zsumowaniu ich wyników.</p>
      <figure className="report-chart">
        <figcaption>Średni MAE (p.p.) według liczby prób</figcaption>
        <p>Wspólna skala słupków: od 0 do {number(groupScale)} p.p.</p>
        <div aria-hidden="true">{groups.map(group => <div className="report-bar-row" key={group.trials}>
          <span>{group.trials.toLocaleString('pl-PL')} prób</span>
          <div className="report-positive-track"><span style={{ width: `${group.meanAbsoluteErrorPoints / groupScale * 100}%` }} /></div>
          <span>{number(group.meanAbsoluteErrorPoints)}</span>
        </div>)}</div>
      </figure>
      <div className="report-table-wrap"><table>
        <caption>Podsumowanie eksperymentów dla wybranej konfiguracji</caption>
        <thead><tr><th scope="col">Próby na eksperyment</th><th scope="col">Eksperymenty</th><th scope="col">Średni MAE (p.p.)</th><th scope="col">Największy błąd kategorii (p.p.)</th><th scope="col">Mediana czasu (ms)</th></tr></thead>
        <tbody>{groups.map(group => <tr key={group.trials}><th scope="row">{group.trials.toLocaleString('pl-PL')}</th><td>{group.experiments}</td><td>{number(group.meanAbsoluteErrorPoints)}</td><td>{number(group.maxAbsoluteErrorPoints)}</td><td>{number(group.medianDurationMs)}</td></tr>)}</tbody>
      </table></div>
      {groups.some(group => group.experiments < 2) && <p>Przynajmniej jedna grupa zawiera tylko jeden eksperyment. Powtórz symulacje, aby móc ocenić zmienność wyników.</p>}
      <details className="report-explanation"><summary>Ograniczenia porównania i pomiaru czasu</summary><p>Większa liczba prób nie gwarantuje mniejszego błędu w każdym losowaniu. Wykresy MAE są opisem zapisanych błędów, a nie testem poprawności generatora ani przedziałem ufności dla średniego błędu. Przedziały Wilsona w tabeli powyżej dotyczą proporcji poszczególnych rzadkości. Mediana czasu dotyczy dostępnych pomiarów; nie jest kontrolowanym benchmarkiem. Pomiary trwające kilka milisekund są orientacyjne.</p></details>
      <a className="report-export" download="skrzynki-raport.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createCaseReportCsv(runs))}>Eksportuj podsumowanie konfiguracji CSV</a>
      </section>
    </>}
  </section>
}

export default CaseReports
