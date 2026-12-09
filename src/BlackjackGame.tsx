import './BlackjackGame.css'
import { useEffect, useState, useSyncExternalStore } from 'react'
import PlayingCard from './PlayingCard'
import { createBlackjackController } from './blackjackController'

function BlackjackGame() {
  const [controller] = useState(createBlackjackController)
  const { data: session, busy, error } = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  useEffect(() => { void controller.load(); return controller.disconnect }, [controller])
  const game = session?.game ?? null
  const allowed = (action: import('./blackjackApi').BlackjackAction) => !busy && !error && !!session?.allowedActions.includes(action)
  const resultText = { win: 'Wygrywasz!', loss: 'Przegrywasz.', draw: 'Remis.' }
  return <section className="blackjack">
    <div className="blackjack-toolbar">
      <div className="blackjack-table-label"><span className="eyebrow">STÓŁ BLACKJACKA</span><h2>Cel: bliżej 21</h2></div>
      <button className="blackjack-start" type="button" onClick={() => void controller.act('start')} disabled={!allowed('start')}>Nowe rozdanie</button>
      <button type="button" disabled={!allowed('reset')} onClick={() => void controller.act('reset')}>Resetuj saldo do 1000</button>
    </div>
    <div className="blackjack-overview">
      <div><span>Wirtualne saldo</span><strong>{session ? session.balance : '—'} <small>żetonów</small></strong></div>
      <div><span>Stawka podstawowa</span><strong>{session ? session.baseBet : '—'} <small>żetonów</small></strong></div>
      <div><span>Na stole</span><strong>{game && !game.roundFinished ? game.totalBet : 0} <small>żetonów</small></strong></div>
      <div className="blackjack-phase"><span>Etap rozdania</span><strong>{!session ? 'Łączenie…' : !game ? 'Gotowy do gry' : game.roundFinished ? 'Rozliczone' : `Twoja tura · ${game.activeHandIndex + 1}/${game.hands.length}`}</strong></div>
    </div>
    <div className="blackjack-connection"><button type="button" disabled={busy} onClick={() => void controller.load()}>Odśwież stan / połącz ponownie</button><div role="status">{busy && <p>Oczekiwanie na serwer…</p>}</div></div>
    {error && <p className="blackjack-error" role="alert">{error}</p>}

    {session && session.balance < session.baseBet && (!game || game.roundFinished) && <p role="status">Za mało żetonów na kolejne rozdanie. Możesz zresetować saldo.</p>}
    {!game ? (session && !busy && !error ? <div className="blackjack-empty"><span aria-hidden="true">♠</span><h3>Stół czeka na Ciebie</h3><p>Kliknij „Nowe rozdanie”, aby rozpocząć.</p><small>Blackjack płaci 3:2 · Krupier zatrzymuje się na 17</small></div> : null) : <div className={`blackjack-table${game.hands.length > 1 ? ' blackjack-table--split' : ''}`}>
      {!game.roundFinished && <p className="blackjack-turn" role="status">Teraz grasz ręką {game.activeHandIndex + 1} z {game.hands.length}.</p>}
      <div className="blackjack-hands">{game.hands.map((hand, index) => <section key={index} className={`blackjack-hand${!game.roundFinished && index === game.activeHandIndex ? ' blackjack-hand--active' : ''}`} aria-label={`Ręka ${index + 1}`}>
        <h3>{game.hands.length === 1 ? 'Twoje karty' : `Ręka ${index + 1}`}</h3>
        <ul className="card-hand">{hand.cards.map((card, index) => <li key={index}><PlayingCard rank={card.rank} suit={card.suit} /></li>)}</ul>
        <p className="blackjack-score">Punkty: <strong>{hand.score}</strong></p>
        <p>Stawka: {hand.bet} żetonów{hand.doubled ? ' — podwojona' : ''}.</p>
        {!game.roundFinished && <p>{hand.finished ? 'Tura tej ręki zakończona.' : index === game.activeHandIndex ? 'Aktywna ręka' : 'Czeka na swoją turę.'}</p>}
        {hand.result && <p className={`round-result round-result--${hand.result}`}>
          {resultText[hand.result]} Wynik ręki: {hand.netProfit! > 0 ? '+' : ''}{hand.netProfit} żetonów.
        </p>}
      </section>)}</div>
      <div className="dealer-area">
        <h3>Karty krupiera</h3>
        <ul className="card-hand">{game.dealerHand.map((card, index) => <li key={index}>
          {card !== null ? <PlayingCard rank={card.rank} suit={card.suit} /> : <PlayingCard hidden />}
        </li>)}</ul>
        {game.roundFinished ? <><p>Punkty krupiera: {game.dealerScore}</p><p>Rozdanie zakończone.</p></>
          : <p>Pełna punktacja zostanie ujawniona po zakończeniu rozdania.</p>}
      </div>
      <div className="game-actions">
        <button type="button" onClick={() => void controller.act('hit')} disabled={!allowed('hit')}>Dobierz</button>
        <button type="button" onClick={() => void controller.act('stand')} disabled={!allowed('stand')}>Pas</button>
        <button type="button" onClick={() => void controller.act('double')} disabled={!allowed('double')}>Podwój stawkę (Double Down)</button>
        <button type="button" onClick={() => void controller.act('split')} disabled={!allowed('split')}>Rozdziel parę (Split)</button>
      </div>
      <div className="blackjack-table-footer"><p>Łączne stawki: {game.totalBet} żetonów.</p><p>Pozostało kart w talii: {game.remainingCount}</p></div>
      {game.roundFinished && <p className={`round-result round-result--${game.netProfit! > 0 ? 'win' : game.netProfit! < 0 ? 'loss' : 'draw'}`} role="status">Wynik netto rozdania: {game.netProfit! > 0 ? '+' : ''}{game.netProfit} żetonów.</p>}
    </div>}
    <details className="blackjack-rules"><summary>Zasady stawek, Double Down i Split</summary>
      <p>Saldo nie obejmuje żetonów postawionych na stole. Zwykła wygrana płaci 1:1, naturalny blackjack 3:2, remis zwraca stawkę. Gra i saldo pozostają na serwerze po opuszczeniu widoku. Są zapisane w bazie i przetrwają restart backendu. Sesja wygasa po godzinie od utworzenia. Krupier pasuje na każdym 17, także miękkim.</p>
      <p>Double Down: podwajasz stawkę przy dwóch kartach poniżej 21 i dobierasz dokładnie jedną. Jest dostępne również po Splicie, poza rozdzielonymi asami.</p>
      <p>Split: rozdzielasz parę o tej samej randze (np. 8 + 8, ale nie K + Q), dokładając drugą stawkę. Maksymalnie dwie ręce, bez kolejnego podziału. Każda ręka dostaje jedną kartę, a potem grasz nimi po kolei. Asy po podziale dostają tylko po jednej karcie. 21 po Splicie płaci 1:1.</p>
      <p>Krupier gra raz po zakończeniu wszystkich rąk. Jeśli wszystkie przekroczą 21, nie dobiera. Wszystkie ręce rozliczamy jednocześnie na końcu rundy.</p>
    </details>
  </section>
}
export default BlackjackGame
