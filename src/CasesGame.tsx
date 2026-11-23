import { useState } from 'react'
import { caseTiers, totalCaseWeight, openCases, caseBatchSizes, getCardProbability, addRarityCounts, getRarityComparison, caseCards, addToCollection, getCollectionProgress } from './cases'
import PlayingCard from './PlayingCard'
import CaseSimulationPanel from './CaseSimulationPanel'
import { createCaseStatisticsCsv } from './caseExport'
import { createCaseSession, loadCaseSession, saveCaseSession } from './caseStorage'
import type { CaseSession } from './caseStorage'
import './CasesGame.css'

function CasesGame() {
  const [session, setSession] = useState<CaseSession>(loadCaseSession)
  const [storageFailed, setStorageFailed] = useState(false)
  const latest = session.history[0]
  const progress = getCollectionProgress(session.collection)
  const comparison = getRarityComparison(session.counts)

  function commitSession(next: CaseSession) {
    setSession(next)
    setStorageFailed(!saveCaseSession(next))
  }

  function handleOpen(count: number) {
    // Losowanie i zapis tylko w obsłudze kliknięcia, poza renderowaniem i updaterem.
    const cards = openCases(count)
    const lastBatch = cards.map((card, index) => ({ number: session.opened + index + 1, card }))
    commitSession({
      opened: session.opened + count,
      counts: addRarityCounts(session.counts, cards),
      collection: addToCollection(session.collection, cards),
      lastBatch,
      history: [...lastBatch.toReversed(), ...session.history].slice(0, 20),
    })
  }

  return (
    <section className="cases" aria-labelledby="cases-title">
      <h2 id="cases-title">Skrzynka kart — 54 karty</h2>
      <p>Losuj karty z czterech kolorów standardowej talii oraz dwa jokery. Każde otwarcie jest niezależne, a duplikaty są możliwe.</p>
      <p>Symulacja bez opłat i przedmiotów o wartości wymiennej. Sesja jest zapisywana lokalnie w tej przeglądarce i pozostaje po odświeżeniu oraz zmianie widoku.</p>
      <p>Zapis dotyczy tego adresu aplikacji i profilu przeglądarki. Nie synchronizuje się między urządzeniami. W kilku kartach przeglądarki zachowany zostanie ostatni zapis.</p>
      {storageFailed && <p role="alert">Nie udało się zapisać lub usunąć sesji w przeglądarce. Bieżące wyniki działają w pamięci, ale po odświeżeniu mogą wrócić wcześniejsze dane. Sprawdź dostęp do pamięci przeglądarki.</p>}
      <div className="cases-actions">
        <button type="button" onClick={() => handleOpen(1)}>Otwórz skrzynkę</button>
        {caseBatchSizes.map(count => <button type="button" key={count} onClick={() => handleOpen(count)}>{`Otwórz ${count} skrzynek`}</button>)}
        <button type="button" disabled={session.opened === 0 && !storageFailed} onClick={() => commitSession(createCaseSession())}>Resetuj losowania</button>
        <span>Otwarte skrzynki: <strong>{session.opened}</strong></span>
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
        </> : <p>Otwórz skrzynkę, aby odkryć pierwszą kartę.</p>}
      </div>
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
      <section className="cases-history" aria-labelledby="cases-collection-title">
        <h3 id="cases-collection-title">Twoja kolekcja</h3>
        <p role="status">Zebrane różne karty: {progress.unique}/{caseCards.length}. Brakuje: {progress.missing}.</p>
        <progress value={progress.unique} max={caseCards.length} aria-label="Postęp zbierania talii" />
        <p>Łącznie egzemplarzy: {progress.total}. Duplikaty ponad pierwszy egzemplarz: {progress.duplicates}.</p>
        <p>Kolekcja obejmuje całą sesję. Reset losowań usuwa również kolekcję i lokalny zapis.</p>
        {progress.unique === caseCards.length && <p>Masz komplet 54 kart!</p>}
        {caseTiers.map(tier => <details key={tier.rarity}>
          <summary>{tier.label}: {tier.cards.filter(card => (session.collection[card.id] ?? 0) > 0).length}/{tier.cards.length} kart</summary>
          <table className="cases-odds">
            <caption>Kolekcja {tier.label}</caption>
            <thead><tr><th scope="col">Karta</th><th scope="col">Egzemplarze</th><th scope="col">Stan</th></tr></thead>
            <tbody>{tier.cards.map(card => {
              const count = session.collection[card.id] ?? 0
              return <tr key={card.id}>
                <th scope="row">{card.name}</th><td>{count}</td><td>{count > 0 ? 'Zdobyta' : 'Brak w kolekcji'}</td>
              </tr>
            })}</tbody>
          </table>
        </details>)}
      </section>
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
      <CaseSimulationPanel />
      <section className="cases-history" aria-labelledby="cases-history-title">
        <h3 id="cases-history-title">Historia — ostatnie 20 otwarć</h3>
        {session.history.length === 0 ? <p>Brak wyników.</p> : <ol>
          {session.history.map(({ number, card }) => <li key={number}>#{number} — {card.name} ({card.rarityLabel})</li>)}
        </ol>}
      </section>
    </section>
  )
}

export default CasesGame
