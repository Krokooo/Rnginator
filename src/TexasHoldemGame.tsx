import { useState } from 'react'
import PlayingCard from './PlayingCard'
import EquityPanel from './EquityPanel'
import { deck, shuffleDeck } from './blackjack'
import type { PokerHandCategory } from './poker'
import {
  startingChips, entryFee, betAmount, raiseToAmount,
  startNewDeal, resetSession, revealFlop, revealNextCard,
  check, bet, call, raise, fold, revealOpponent, getShowdown, getPotOdds,
} from './texasHoldem'
import type { PokerDeal } from './texasHoldem'
import './TexasHoldemGame.css'

const handLabels: Record<PokerHandCategory, string> = {
  'royal-flush': 'Poker królewski',
  'straight-flush': 'Poker',
  'four-of-a-kind': 'Kareta',
  'full-house': 'Full',
  flush: 'Kolor',
  straight: 'Strit',
  'three-of-a-kind': 'Trójka',
  'two-pair': 'Dwie pary',
  'one-pair': 'Para',
  'high-card': 'Wysoka karta',
}

const communitySlots = [
  { id: 'flop-1', label: 'Flop 1' },
  { id: 'flop-2', label: 'Flop 2' },
  { id: 'flop-3', label: 'Flop 3' },
  { id: 'turn', label: 'Turn' },
  { id: 'river', label: 'River' },
]

function TexasHoldemGame() {
  const [game, setGame] = useState<PokerDeal | null>(null)

  const showdown = getShowdown(game)
  const potOdds = getPotOdds(game)
  const stats = game?.stats ?? { wins: 0, losses: 0, draws: 0, balance: 0 }

  const roundInProgress = game !== null && !game.opponentCardsRevealed && !game.playerFolded && !game.opponentFolded
  const insufficientChips = game !== null && (
    game.playerChips < entryFee || game.opponentChips < entryFee
  )

  function handleNewDeal() {
    // Tasujemy raz na kliknięcie, poza funkcją aktualizującą stan.
    const shuffledDeck = shuffleDeck(deck)
    setGame((previousGame) => startNewDeal(previousGame, shuffledDeck))
  }

  function handleResetSession() {
    setGame(resetSession)
  }

  function handleRevealFlop() {
    setGame(revealFlop)
  }

  function handleRevealNextCard(expectedCardCount: 3 | 4) {
    setGame((previousGame) => revealNextCard(previousGame, expectedCardCount))
  }

  function handleCheck() {
    setGame(check)
  }

  function handleBet() {
    setGame(bet)
  }

  function handleCall() {
    setGame(call)
  }

  function handleRaise() {
    setGame(raise)
  }

  function handleFold() {
    setGame(fold)
  }

  function handleRevealOpponent() {
    setGame(revealOpponent)
  }

  return (
    <section className="holdem" aria-labelledby="holdem-title">
      <header className="holdem-header">
        <h2 id="holdem-title">Texas Hold’em</h2>
        <span className="holdem-status">
          {game === null
            ? 'Oczekiwanie na rozdanie'
            : game.opponentFolded
              ? 'Rozdanie zakończone — przeciwnik pasuje'
            : game.playerFolded
              ? 'Rozdanie zakończone — pas'
            : game.communityCards.length === 0
              ? 'Preflop — karty prywatne rozdane'
              : game.communityCards.length === 3
                ? 'Flop — trzy karty wspólne'
                : game.communityCards.length === 4
                  ? 'Turn — cztery karty wspólne'
                  : game.opponentCardsRevealed
                    ? 'Rozdanie zakończone'
                    : 'River — pięć kart wspólnych'}
        </span>
        <button type="button" onClick={handleNewDeal} disabled={roundInProgress || insufficientChips}>
          Nowe rozdanie
        </button>
        <button type="button" onClick={handleResetSession} disabled={game === null || roundInProgress}>
          Resetuj sesję
        </button>
      </header>
      <p className="holdem-intro">
        Przeciwnik podejmuje decyzje na podstawie własnych kart, kart wspólnych i dostępnych żetonów. Po Check może czekać lub postawić 20. Na Bet lub Raise odpowiada przez Call albo Fold. Możesz podbić jego zakład do 40. Na każdym etapie dostępny jest jeden zakład i jedno podbicie; obaj gracze muszą mieć żetony na swoje wpłaty.
        Każdy gracz zaczyna z 1000 żetonów. Wpisowe wynosi po 10 żetonów na rozdanie. Przejście do innego widoku resetuje sesję.
      </p>

      {roundInProgress && (
        <p className="holdem-intro">Dokończ rozdanie lub spasuj, aby rozpocząć kolejne lub zresetować sesję.</p>
      )}
      {!roundInProgress && insufficientChips && (
        <p className="holdem-intro" role="status">
          Jeden z graczy nie ma żetonów na wpisowe. Zresetuj sesję, aby zacząć od nowa.
        </p>
      )}

      <section className="holdem-stats" aria-labelledby="holdem-stats-title">
        <h3 id="holdem-stats-title">Statystyki sesji</h3>
        <dl>
          <div><dt>Zakończone rozdania</dt><dd>{stats.wins + stats.losses + stats.draws}</dd></div>
          <div><dt>Wygrane</dt><dd>{stats.wins}</dd></div>
          <div><dt>Remisy</dt><dd>{stats.draws}</dd></div>
          <div><dt>Przegrane</dt><dd>{stats.losses}</dd></div>
          <div><dt>Bilans żetonów</dt><dd>{stats.balance.toLocaleString('pl-PL', { signDisplay: 'exceptZero' })}</dd></div>
        </dl>
        <p>Wyniki zakończonych rozdań, w tym pasów. Reset sesji lub zmiana widoku zeruje statystyki.</p>
      </section>
      <div className="holdem-table">
        <div className="holdem-header" aria-label="Stan żetonów">
          <span>Twoje żetony: <strong>{game?.playerChips ?? startingChips}</strong></span>
          <span>Pula: <strong>{game?.pot ?? 0}</strong></span>
          <span>Żetony przeciwnika: <strong>{game?.opponentChips ?? startingChips}</strong></span>
        </div>
        <section className="holdem-seat" aria-labelledby="holdem-opponent">
          <h3 id="holdem-opponent">Przeciwnik komputerowy</h3>
          {game === null ? (
            <p className="holdem-caption">Oczekiwanie na karty przeciwnika.</p>
          ) : (
            <>
              <div className="holdem-hand">
                {game.opponentHand.map((card) => (
                  game.opponentCardsRevealed ? (
                    <PlayingCard key={`${card.suit}-${card.rank}`} rank={card.rank} suit={card.suit} />
                  ) : (
                    <PlayingCard key={`${card.suit}-${card.rank}`} hidden />
                  )
                ))}
              </div>
              <p className="holdem-caption">Dwie karty prywatne przeciwnika</p>
            </>
          )}
        </section>

        <section className="holdem-community" aria-labelledby="holdem-community-title">
          <h3 id="holdem-community-title">Karty wspólne</h3>
          <ol className="holdem-board">
            {communitySlots.map((slot, index) => {
              const card = game?.communityCards[index]

              return (
                <li key={slot.id}>
                  {card ? (
                    <PlayingCard rank={card.rank} suit={card.suit} />
                  ) : (
                    <div className="holdem-slot" aria-hidden="true">?</div>
                  )}
                  <span>{slot.label}</span>
                </li>
              )
            })}
          </ol>
          <div className="holdem-actions">
            <button
              type="button"
              onClick={handleCheck}
              disabled={!roundInProgress || game?.bettingRoundComplete === true || (game?.amountToCall ?? 0) > 0}
            >
              Czekaj (Check)
            </button>
            <button
              type="button"
              onClick={handleBet}
              disabled={
                !roundInProgress ||
                game === null ||
                game.amountToCall > 0 ||
                game.bettingRoundComplete ||
                game.playerChips < betAmount ||
                game.opponentChips < betAmount
              }
            >
              Postaw 20 (Bet)
            </button>
            <button
              type="button"
              onClick={handleCall}
              disabled={
                !roundInProgress ||
                game === null ||
                game.bettingRoundComplete ||
                game.amountToCall <= 0 ||
                game.playerChips < game.amountToCall
              }
            >
              Sprawdź 20 (Call)
            </button>
            <button
              type="button"
              onClick={handleRaise}
              disabled={
                !roundInProgress ||
                game === null ||
                game.bettingRoundComplete ||
                game.amountToCall !== betAmount ||
                game.playerChips < raiseToAmount ||
                game.opponentChips < raiseToAmount - betAmount
              }
            >
              Podbij do 40 (Raise)
            </button>
            <button type="button" onClick={handleFold} disabled={!roundInProgress}>
              Pas (Fold)
            </button>
            <button
              type="button"
              onClick={handleRevealFlop}
              disabled={
                game === null ||
                game.playerFolded ||
                game.opponentFolded ||
                !game.bettingRoundComplete ||
                game.communityCards.length !== 0 ||
                game.remainingDeck.length < 4
              }
            >
              Odkryj flop
            </button>
            <button
              type="button"
              onClick={() => handleRevealNextCard(3)}
              disabled={
                game === null ||
                game.playerFolded ||
                game.opponentFolded ||
                !game.bettingRoundComplete ||
                game.communityCards.length !== 3 ||
                game.remainingDeck.length < 2
              }
            >
              Odkryj turn
            </button>
            <button
              type="button"
              onClick={() => handleRevealNextCard(4)}
              disabled={
                game === null ||
                game.playerFolded ||
                game.opponentFolded ||
                !game.bettingRoundComplete ||
                game.communityCards.length !== 4 ||
                game.remainingDeck.length < 2
              }
            >
              Odkryj river
            </button>
            <button
              type="button"
              onClick={handleRevealOpponent}
              disabled={
                game === null ||
                game.playerFolded ||
                game.opponentFolded ||
                !game.bettingRoundComplete ||
                game.communityCards.length !== 5 ||
                game.opponentCardsRevealed
              }
            >
              Pokaż karty przeciwnika
            </button>
          </div>
          {roundInProgress && game !== null && (
            <EquityPanel
              key={[...game.playerHand, ...game.communityCards].map(card => card.rank + '-' + card.suit).join('|')}
              playerHand={game.playerHand}
              communityCards={game.communityCards}
              potOdds={potOdds ?? undefined}
            />
          )}
          {potOdds !== null && (
            <section className="holdem-result" aria-labelledby="holdem-pot-odds-title">
              <h3 id="holdem-pot-odds-title">Pot odds — cena sprawdzenia</h3>
              <p>
                Koszt Call: <strong>{potOdds.callCost}</strong> żetonów.
                {' '}Obecna pula: <strong>{potOdds.currentPot}</strong>.
                {' '}Pula po Call: <strong>{potOdds.potAfterCall}</strong>.
              </p>
              <p>
                Próg equity: <strong>{(potOdds.minimumEquity * 100).toLocaleString('pl-PL', { maximumFractionDigits: 1 })}%</strong>
                {' '}({potOdds.callCost} / {potOdds.potAfterCall} × 100%).
              </p>
              <p className="holdem-caption">
                Equity to oczekiwany udział w puli, uwzględniający remisy.
                Ten próg wynika z ceny Call, a nie z oceny Twoich kart.
                Zakłada brak dalszych zakładów. Szacowanie equity możesz uruchomić w panelu Monte Carlo.
              </p>
            </section>
          )}
          {roundInProgress && game !== null && (
            <p className="holdem-caption" role="status">
              {game.amountToCall > 0
                ? 'Przeciwnik stawia 20. Do wyrównania: 20 żetonów. Wybierz Call, Raise albo Fold. Raise oznacza Twoją wpłatę 40 i dopłatę przeciwnika 20.'
                : game.bettingRoundComplete
                  ? <>
                      {game.raisedThisStreet
                        ? 'Podbijasz do 40. Przeciwnik dopłaca 20 (Call). '
                        : game.opponentBetThisStreet
                        ? 'Sprawdzasz zakład przeciwnika za 20 (Call). '
                        : game.betThisStreet
                          ? 'Stawiasz 20 żetonów. Przeciwnik wyrównuje 20 (Call). '
                          : 'Obaj gracze czekają. '}
                      {game.communityCards.length === 5
                        ? 'Możesz pokazać karty przeciwnika.'
                        : 'Możesz odkryć kolejny etap.'}
                    </>
                  : 'Twoja decyzja: czekaj, postaw zakład albo spasuj.'}
            </p>
          )}
          {roundInProgress && !game?.bettingRoundComplete && game !== null && game.amountToCall === 0 &&
            (game.playerChips < betAmount || game.opponentChips < betAmount) && (
              <p className="holdem-caption">
                Zakład niedostępny: obaj gracze potrzebują co najmniej 20 żetonów. Możesz czekać lub spasować.
              </p>
            )}
          {roundInProgress && game !== null && game.amountToCall > 0 &&
            (game.playerChips < raiseToAmount || game.opponentChips < raiseToAmount - betAmount) && (
              <p className="holdem-caption">
                Podbicie niedostępne: potrzebujesz 40 żetonów, a przeciwnik 20 na dopłatę. Możesz wybrać Call albo Fold.
              </p>
            )}
          <p className="holdem-caption">
            Przed flopem, turnem i riverem jedna karta jest odkładana zakryta i nie bierze udziału w rozdaniu.
          </p>
          <p className="holdem-caption">
            Flop: trzy karty. Turn: czwarta. River: piąta.
          </p>
        </section>

        <section className="holdem-seat" aria-labelledby="holdem-player">
          <h3 id="holdem-player">Twoje karty</h3>
          {game === null ? (
            <p className="holdem-caption">Kliknij „Nowe rozdanie”, aby otrzymać karty.</p>
          ) : (
            <div className="holdem-hand">
              {game.playerHand.map((card) => (
                <PlayingCard key={`${card.suit}-${card.rank}`} rank={card.rank} suit={card.suit} />
              ))}
            </div>
          )}
        </section>

        {game?.opponentFolded && (
          <div className="holdem-result holdem-result--win" role="status">
            <p className="holdem-result-title">Przeciwnik pasuje. Wygrywasz!</p>
            <p>Pula {game.settledPot} żetonów została przekazana Tobie.</p>
            <p className="holdem-caption">
              Rozdanie zakończyło się bez porównywania układów. Karty przeciwnika pozostają zakryte.
            </p>
          </div>
        )}

        {game?.playerFolded && (
          <div className="holdem-result holdem-result--loss" role="status">
            <p className="holdem-result-title">Pasujesz. Wygrywa przeciwnik.</p>
            <p>Pula {game.settledPot} żetonów została przekazana przeciwnikowi.</p>
            <p className="holdem-caption">
              Rozdanie zakończyło się bez porównywania układów. Karty przeciwnika pozostają zakryte.
            </p>
          </div>
        )}

        {showdown !== null && (
          <div className={`holdem-result holdem-result--${showdown.outcome}`} role="status">
            <p className="holdem-result-title">
              {showdown.outcome === 'win'
                ? 'Wygrywasz!'
                : showdown.outcome === 'loss'
                  ? 'Wygrywa przeciwnik.'
                  : 'Remis.'}
            </p>
            <p>
              {showdown.outcome === 'draw'
                ? `Pula podzielona: każdy gracz otrzymuje ${(game?.settledPot ?? 0) / 2} żetonów.`
                : `Pula ${game?.settledPot ?? 0} żetonów została przekazana zwycięzcy.`}
            </p>
            <p>Twój układ: <strong>{handLabels[showdown.player.category]}</strong></p>
            <ul className="holdem-best-cards" aria-label="Twoje najlepsze pięć kart">
              {showdown.player.cards.map((card) => (
                <li key={`${card.suit}-${card.rank}`}>
                  <PlayingCard rank={card.rank} suit={card.suit} />
                  <span>
                    {game?.communityCards.some(
                      (sharedCard) => sharedCard.rank === card.rank && sharedCard.suit === card.suit,
                    ) ? 'Wspólna' : 'Prywatna'}
                  </span>
                </li>
              ))}
            </ul>
            <p>Układ przeciwnika: <strong>{handLabels[showdown.opponent.category]}</strong></p>
            <ul className="holdem-best-cards" aria-label="Najlepsze pięć kart przeciwnika">
              {showdown.opponent.cards.map((card) => (
                <li key={`${card.suit}-${card.rank}`}>
                  <PlayingCard rank={card.rank} suit={card.suit} />
                  <span>
                    {game?.communityCards.some(
                      (sharedCard) => sharedCard.rank === card.rank && sharedCard.suit === card.suit,
                    ) ? 'Wspólna' : 'Prywatna'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="holdem-caption">
              Porównujemy najlepsze pięć kart każdego gracza. Przy tej samej kategorii decydują wartości kart, w tym kickery.
            </p>
          </div>
        )}

        {game !== null && (
          <section className="holdem-history" aria-labelledby="holdem-history-title">
            <h3 id="holdem-history-title">Historia rozdania</h3>
            <ol>
              {game.history.map((entry, index) => (
                <li key={index}>{entry}</li>
              ))}
            </ol>
          </section>
        )}
        <p className="holdem-caption" role="status">
          {game === null
            ? 'Nie rozpoczęto rozdania.'
            : `Karty wspólne: ${game.communityCards.length}. Odłożone karty: ${game.burnedCards.length}. Pozostało kart w talii: ${game.remainingDeck.length}.`}
        </p>
      </div>
    </section>
  )
}

export default TexasHoldemGame






