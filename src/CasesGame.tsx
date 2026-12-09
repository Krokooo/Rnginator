import { openCaseSessionOnServer } from './casesApi'
import { useEffect, useRef, useState } from 'react'
import { caseTiers, totalCaseWeight, caseBatchSizes, getCardProbability, getRarityComparison, caseCards, getCollectionProgress } from './cases'
import PlayingCard from './PlayingCard'
import CaseSimulationPanel from './CaseSimulationPanel'
import { createCaseStatisticsCsv } from './caseExport'
import { loadCaseSession, saveCaseSession } from './caseStorage'
import { resetCaseCollection } from './caseLibraryApi'
import type { SimulationHistory } from './simulationHistory'
import type { CaseSession } from './caseStorage'
import './CasesGame.css'

function CasesGame({ initialSession, initialHistory }: { initialSession?: CaseSession; initialHistory?: SimulationHistory } = {}) {
  const [session, setSession] = useState<CaseSession>(() => initialSession ?? loadCaseSession())
  const [storageFailed, setStorageFailed] = useState(false)
  const [network, setNetwork] = useState({ busy: false, error: '' })
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => { requestRef.current?.abort(); requestRef.current = null }, [])
  const latest = session.history[0]
  const progress = getCollectionProgress(session.collection)
  const comparison = getRarityComparison(session.counts)

  function commitSession(next: CaseSession) {
    setSession(next)
    setStorageFailed(!saveCaseSession(next))
  }

  async function handleOpen(count: number) {
    if (requestRef.current) return
    const controller = new AbortController()
    requestRef.current = controller
    setNetwork({ busy: true, error: '' })
    try {
      const next = await openCaseSessionOnServer(count, controller.signal)
      if (requestRef.current !== controller) return
      commitSession(next)
      setNetwork({ busy: false, error: '' })
    } catch (error) {
      if (requestRef.current === controller) setNetwork({ busy: false, error: error instanceof Error ? error.message : 'Brak połączenia z backendem.' })
    } finally {
      if (requestRef.current === controller) requestRef.current = null
    }
  }

  async function reset() {
    if (requestRef.current) return
    const controller = new AbortController()
    requestRef.current = controller
    setNetwork({ busy: true, error: '' })
    try {
      const next = await resetCaseCollection()
      if (requestRef.current === controller) { commitSession(next); setNetwork({ busy: false, error: '' }) }
    } catch (error) {
      if (requestRef.current === controller) setNetwork({ busy: false, error: error instanceof Error ? error.message : 'Błąd zapisu.' })
    } finally { if (requestRef.current === controller) requestRef.current = null }
  }

  return (
    <section className="cases" aria-labelledby="cases-title">
      <header className="cases-heading"><span className="eyebrow">ODKRYWAJ I KOLEKCJONUJ</span><h2 id="cases-title">Skrzynka kart — 54 karty</h2></header>
      <p>Losuj karty z czterech kolorów standardowej talii oraz dwa jokery. Każde otwarcie jest niezależne, a duplikaty są możliwe.</p>
      {storageFailed && <p role="alert">Nie udało się zapisać lub usunąć sesji w przeglądarce. Zapis na serwerze pozostaje dostępny; lokalna kopia nie została zaktualizowana.</p>}
      {network.busy && <p role="status">Trwa otwieranie skrzynek…</p>}
      {network.error && <p role="alert">{network.error} Operacja mogła zostać zapisana. Kliknij „Odśwież dane z bazy” przed kolejną akcją.</p>}
      <div className="cases-overview">
        <div><span>Otwarte skrzynki</span><strong>{session.opened.toLocaleString('pl-PL')}</strong></div>
        <div><span>Różne karty</span><strong>{progress.unique}<small> / {caseCards.length}</small></strong></div>
        <div><span>Brakujące karty</span><strong>{progress.missing}</strong></div>
        <div><span>Duplikaty</span><strong>{progress.duplicates.toLocaleString('pl-PL')}</strong></div>
      </div>
      <div className="cases-opening">
      <div className="cases-result" role="status" aria-live="polite" aria-atomic="true">
        {latest ? <>
          <p>Losowanie nr {latest.number}</p>
          <div className={`collectible collectible--${latest.card.rarity}`}>
            {latest.card.face.kind === 'standard'
              ? <PlayingCard {...latest.card.face.card} />
              : <div className={`playing-card case-joker ${latest.card.face.color === 'red' ? 'playing-card--red' : ''}`} role="img" aria-label={latest.card.name}>
                  <span className="case-joker-label" aria-hidden="true">JOKER</span>
                  <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
                    <path fill="currentColor" d="M23 65 12 27 36 44 50 15 64 44 88 27 77 65Z" />
                    <circle cx="12" cy="22" r="6" fill="currentColor" /><circle cx="50" cy="10" r="6" fill="currentColor" /><circle cx="88" cy="22" r="6" fill="currentColor" />
                    <rect x="23" y="71" width="54" height="10" rx="4" fill="currentColor" />
                  </svg>
                  <span className="case-joker-label" aria-hidden="true">JOKER</span>
                </div>}
            <h3>{latest.card.name}</h3>
            <p>{latest.card.rarityLabel}</p>
          </div>
          <p>Szansa tej karty w każdym otwarciu: {(getCardProbability(latest.card) * 100).toLocaleString('pl-PL')}%.</p>
        </> : <div className="cases-empty"><span aria-hidden="true">♣</span><h3>Twoja następna karta?</h3><p>Otwórz skrzynkę, aby odkryć pierwszą kartę.</p><small>52 karty standardowe + 2 jokery</small></div>}
      </div>
        <section className="cases-open-controls" aria-labelledby="cases-open-title">
          <span className="eyebrow">JEDNA KARTA. NOWA SZANSA.</span>
          <h3 id="cases-open-title">Otwórz swoją kolejną skrzynkę</h3>
          <p>Wybierz pojedyncze losowanie lub serię. Wszystkie wylosowane karty trafią do Twojej kolekcji.</p>
      <div className="cases-actions">
        <button type="button" disabled={network.busy || !!network.error} onClick={() => handleOpen(1)}>Otwórz skrzynkę</button>
        {caseBatchSizes.map(count => <button type="button" key={count} disabled={network.busy || !!network.error} onClick={() => handleOpen(count)}>{`Otwórz ${count} skrzynek`}</button>)}
      </div>
          <div className="cases-rarity-strip" aria-label="Szanse poziomów rzadkości">
            {caseTiers.map(tier => <div key={tier.rarity} className={`rarity-${tier.rarity}`}><span>{tier.label}</span><strong>{(tier.weight / totalCaseWeight * 100).toLocaleString('pl-PL')}%</strong></div>)}
          </div>
          <p className="cases-hint">Każde otwarcie jest niezależne. Seria nie zwiększa szansy pojedynczej karty.</p>
        </section>
      </div>
      {session.lastBatch.length > 1 && <section className="cases-history" aria-labelledby="cases-batch-title">
        <h3 id="cases-batch-title">Ostatnia seria: {session.lastBatch.length} skrzynek</h3>
        <p role="status">Otwarto {session.lastBatch.length} skrzynek. Poniżej podsumowanie wszystkich wyników serii; duża karta pokazuje ostatnie losowanie.</p>
        <table className="cases-odds">
          <caption>Rzadkości w ostatniej serii</caption>
          <thead><tr><th scope="col">Rzadkość</th><th scope="col">Liczba trafień</th></tr></thead>
          <tbody>{caseTiers.map(tier => <tr key={tier.rarity}><th scope="row">{tier.label}</th><td>{session.lastBatch.filter(item => item.card.rarity === tier.rarity).length}</td></tr>)}</tbody>
        </table>
        <details>
          <summary>Wszystkie karty z ostatniej serii ({session.lastBatch.length})</summary>
          <ol>{session.lastBatch.map(({ number, card }) => <li key={number}>#{number} — {card.name} ({card.rarityLabel})</li>)}</ol>
        </details>
      </section>}
      <section className="cases-history" aria-labelledby="cases-collection-title">
        <div className="cases-section-heading"><h3 id="cases-collection-title">Twoja kolekcja</h3>        <button type="button" disabled={network.busy || !!network.error || (session.opened === 0 && !storageFailed)} onClick={() => reset()}>Resetuj losowania</button>
</div>
        <p role="status">Zebrane różne karty: {progress.unique}/{caseCards.length}. Brakuje: {progress.missing}.</p>
        <progress value={progress.unique} max={caseCards.length} aria-label="Postęp zbierania talii" />
        <p>Łącznie egzemplarzy: {progress.total}. Duplikaty ponad pierwszy egzemplarz: {progress.duplicates}.</p>
        <p>Kolekcja obejmuje całą sesję. Reset losowań usuwa kolekcję z bazy i lokalną kopię, pozostawiając eksperymenty.</p>
        {progress.unique === caseCards.length && <p>Masz komplet 54 kart!</p>}
        {caseTiers.map(tier => <details className={`cases-tier rarity-${tier.rarity}`} key={tier.rarity}>
          <summary>{tier.label}: {tier.cards.filter(card => (session.collection[card.id] ?? 0) > 0).length}/{tier.cards.length} kart</summary>
          <ul className="collection-grid" aria-label={`Kolekcja ${tier.label}`}>
            {tier.cards.map(card => {
              const count = session.collection[card.id] ?? 0
              return <li key={card.id} className={`collection-card${count === 0 ? ' collection-card--missing' : ''}`}>
                {card.face.kind === 'standard' ? <PlayingCard {...card.face.card} /> : <div className={`collection-joker${card.face.color === 'red' ? ' collection-joker--red' : ''}`} aria-hidden="true"><span>JOKER</span><b>✦</b></div>}
                <strong>{card.name}</strong><span>{count > 0 ? `Egzemplarze: ${count}` : 'Brak w kolekcji'}</span>
              </li>
            })}
          </ul>
        </details>)}
      </section>
      <details className="cases-analysis"><summary>Statystyki otwarć i porównanie z teorią</summary>
      <section className="cases-history" aria-labelledby="cases-stats-title">
        <h3 id="cases-stats-title">Wyniki sesji a teoria</h3>
        {session.opened > 0 && <p>
          <a className="cases-export" download={`skrzynki-statystyki-${session.opened}.csv`}
            href={'data:text/csv;charset=utf-8,' + encodeURIComponent(createCaseStatisticsCsv(session.counts))}>
            Eksportuj statystyki CSV
          </a>
        </p>}
        <p>Eksport obejmuje całą sesję. CSV używa średników i przecinków dziesiętnych; procenty zapisane są jako liczby od 0 do 100. Dane można wykorzystać w arkuszu kalkulacyjnym.</p>
        <p>Wszystkie otwarcia w bieżącej sesji: {session.opened}. Statystyki obejmują także karty poza historią ostatnich 20 losowań.</p>
        {session.opened === 0 && <p>Otwórz skrzynki, aby porównać wyniki. Brak prób oznaczamy kreską.</p>}
        <table className="cases-odds">
          <caption>Porównanie rzadkości — cała sesja</caption>
          <thead><tr><th scope="col">Rzadkość</th><th scope="col">Trafienia</th><th scope="col">Oczekiwana liczba</th><th scope="col">Teoria</th><th scope="col">Wynik sesji</th><th scope="col">Różnica (p.p.)</th></tr></thead>
          <tbody>{comparison.map(row => <tr key={row.rarity}>
            <th scope="row">{row.label}</th><td>{row.count}</td>
            <td>{row.expectedCount.toLocaleString('pl-PL', { maximumFractionDigits: 2 })}</td>
            <td>{(row.probability * 100).toLocaleString('pl-PL')}%</td>
            <td>{row.observed === null ? '—' : (row.observed * 100).toLocaleString('pl-PL', { maximumFractionDigits: 2 }) + '%'}</td>
            <td>{row.differencePoints === null ? '—' : row.differencePoints.toLocaleString('pl-PL', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })}</td>
          </tr>)}</tbody>
        </table>
        <p>Oczekiwana liczba = liczba otwarć × szansa poziomu. To średnia z wielu takich sesji, a nie gwarantowany wynik. Różnica jest podana w punktach procentowych.</p>
        <p>Większa liczba prób sprzyja zbliżaniu się odsetków do teorii, ale kolejne serie mogą chwilowo zwiększyć różnicę. Brak jokera nie zwiększa szansy w następnym otwarciu.</p>
      </section>
      </details>
      <details className="cases-analysis"><summary>Duże symulacje i historia eksperymentów</summary><CaseSimulationPanel initialHistory={initialHistory} /></details>
      <section className="cases-history" aria-labelledby="cases-history-title">
        <h3 id="cases-history-title">Historia — ostatnie 20 otwarć</h3>
        {session.history.length === 0 ? <p>Brak wyników.</p> : <ol>
          {session.history.map(({ number, card }) => <li key={number}>#{number} — {card.name} ({card.rarityLabel})</li>)}
        </ol>}
      </section>
      <details className="cases-analysis"><summary>Zawartość skrzynki i zasady losowania</summary>
      <p>Najpierw losujemy poziom rzadkości, potem jedną z jego kart z równą szansą. Karty nie są usuwane po losowaniu.</p>
      <table className="cases-odds">
        <caption>Zawartość skrzynki i szanse losowania</caption>
        <thead><tr><th scope="col">Rzadkość</th><th scope="col">Karty</th><th scope="col">Liczba kart</th><th scope="col">Szansa poziomu</th><th scope="col">Szansa jednej karty</th></tr></thead>
        <tbody>{caseTiers.map(tier => <tr key={tier.rarity}>
          <th scope="row">{tier.label}</th><td>{tier.description}</td><td>{tier.cards.length}</td>
          <td>{(tier.weight / totalCaseWeight * 100).toLocaleString('pl-PL')}%</td>
          <td>{(tier.weight / totalCaseWeight / tier.cards.length * 100).toLocaleString('pl-PL', { maximumFractionDigits: 4 })}%</td>
        </tr>)}</tbody>
      </table>
      <p>Symulacja bez opłat i przedmiotów o wartości wymiennej. Kolekcja jest zapisywana w bazie i pozostaje po odświeżeniu, zmianie widoku oraz restarcie backendu.</p>
      <p>Zapis dotyczy tego adresu aplikacji i profilu przeglądarki. Nie synchronizuje się między urządzeniami. Otwarcia w kilku kartach są sumowane na serwerze. Odśwież dane z bazy, aby zobaczyć zmiany z innych kart.</p>
      <p>Losowanie wykonuje serwer. Kolekcja i historia otwarć są zapisywane na serwerze; przeglądarka przechowuje kopię.</p>
      </details>
    </section>
  )
}

export default CasesGame
