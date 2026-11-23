import { useState } from 'react'
import { loadSimulationHistory } from './simulationHistory'
import { createCaseReportCsv, getSimulationErrors, getSimulationErrorSummary, simulationProfile, summarizeSimulationRuns } from './simulationReports'
import './CaseReports.css'

const number = (value: number) => value.toLocaleString('pl-PL', { maximumFractionDigits: 4 })

function CaseReports() {
  const [history, setHistory] = useState(loadSimulationHistory)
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
    <h2 id="case-reports-title">Raporty — symulacje skrzynek</h2>
    <p>Analiza zapisanych eksperymentów: odchylenia częstości trafień od teoretycznych szans. Raport korzysta z maksymalnie 100 wyników dostępnych w lokalnej historii.</p>
    <button type="button" onClick={() => setHistory(loadSimulationHistory())}>Odśwież raport</button>
    {history.error && <p role="alert">Nie udało się odczytać historii. Sprawdź dostęp do pamięci przeglądarki i spróbuj odświeżyć raport.</p>}
    {!history.error && !selected && <p>Brak danych do raportu. Przejdź do zakładki Skrzynki i uruchom dużą symulację. Zakończony i zapisany eksperyment pojawi się tutaj.</p>}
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
      <p>Model: {selected.model}. Szanse zapisane w tej konfiguracji: {rows.map(row => `${row.label}: ${number(row.probability * 100)}%`).join('; ')}.</p>
      <h3>Błąd wybranego eksperymentu</h3>
      <p><strong>MAE: {number(error.meanAbsoluteErrorPoints)} p.p.</strong> · Największy błąd kategorii: {number(error.maxAbsoluteErrorPoints)} p.p.</p>
      <p>MAE to średnia z pięciu bezwzględnych różnic między wynikiem a teorią. Wszystkie rzadkości mają równą wagę. Przykład: 61% zamiast 60% daje błąd 1 punktu procentowego (p.p.).</p>
      <figure className="report-chart">
        <figcaption>Odchylenie od teorii (p.p.) — w lewo poniżej, w prawo powyżej oczekiwań</figcaption>
        <p>Skala: od −{number(scale)} do +{number(scale)} p.p. Skala dopasowuje się do wybranego eksperymentu.</p>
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
        <thead><tr><th scope="col">Rzadkość</th><th scope="col">Trafienia</th><th scope="col">Teoria (%)</th><th scope="col">Wynik (%)</th><th scope="col">Różnica (p.p.)</th><th scope="col">Błąd bezwzględny (p.p.)</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.rarity}><th scope="row">{row.label}</th><td>{row.count}</td><td>{number(row.probability * 100)}</td><td>{number(row.observed * 100)}</td><td>{number(row.differencePoints)}</td><td>{number(row.absoluteErrorPoints)}</td></tr>)}</tbody>
      </table></div>
      <h3>Błąd a liczba prób</h3>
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
      <p>Większa liczba prób nie gwarantuje mniejszego błędu w każdym losowaniu. Te wykresy są opisem zapisanych wyników, a nie testem poprawności generatora ani przedziałem ufności. Mediana czasu dotyczy dostępnych pomiarów; nie jest kontrolowanym benchmarkiem. Pomiary trwające kilka milisekund są orientacyjne.</p>
      <a className="report-export" download="skrzynki-raport.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createCaseReportCsv(runs))}>Eksportuj podsumowanie konfiguracji CSV</a>
    </>}
  </section>
}

export default CaseReports
