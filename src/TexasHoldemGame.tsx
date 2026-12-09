import { useEffect, useState, useSyncExternalStore } from 'react'
import PlayingCard from './PlayingCard'
import EquityPanel from './EquityPanel'
import { createPokerController } from './pokerController'
import type { PokerAction } from './pokerApi'
import type { PokerHandCategory } from './poker'
const startingChips = 1000, entryFee = 10, betAmount = 20, raiseToAmount = 40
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
  const [controller] = useState(createPokerController)
  const { data: session, busy, error } = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot)
  useEffect(() => { void controller.load(); return controller.disconnect }, [controller])
  const game = session?.game ?? null
  const showdown = session?.showdown ?? null
  const potOdds = session?.potOdds ?? null
  const allowed = (action: PokerAction) => !busy && !error && !!session?.allowedActions.includes(action)
  const act = (action: PokerAction) => { if (allowed(action)) void controller.act(action) }
  const stats = game?.stats ?? { wins: 0, losses: 0, draws: 0, balance: 0 }

  const roundInProgress = game !== null && !game.opponentCardsRevealed && !game.playerFolded && !game.opponentFolded
  const insufficientChips = game !== null && (
    game.playerChips < entryFee || game.opponentChips < entryFee
  )

  return (
    <section className="holdem" aria-labelledby="holdem-title">
      <header className="holdem-header">
        <div className="holdem-table-label"><span className="eyebrow">STÓŁ POKEROWY</span><h2 id="holdem-title">Texas Hold’em</h2></div>

        <button className="holdem-start" type="button" onClick={() => act('start')} disabled={!allowed('start')}>
          Nowe rozdanie
        </button>
        <button type="button" onClick={() => act('reset')} disabled={!allowed('reset')}>
          Resetuj sesję
        </button>
      </header>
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
      <button className="holdem-reconnect" type="button" disabled={busy} onClick={() => void controller.load()}>Odśwież stan / połącz ponownie</button>
      {busy && <p role="status">Oczekiwanie na serwer…</p>}
      {error && <p role="alert">{error}</p>}


      {roundInProgress && (
        <p className="holdem-intro">Dokończ rozdanie lub spasuj, aby rozpocząć kolejne lub zresetować sesję.</p>
      )}
      {!roundInProgress && insufficientChips && (
        <p className="holdem-intro" role="status">
          Jeden z graczy nie ma żetonów na wpisowe. Zresetuj sesję, aby zacząć od nowa.
        </p>
      )}


        <div className="holdem-chips" aria-label="Stan żetonów">
          <span>Twoje żetony: <strong>{game?.playerChips ?? startingChips}</strong></span>
          <span>Pula: <strong>{game?.pot ?? 0}</strong></span>
          <span>Żetony przeciwnika: <strong>{game?.opponentChips ?? startingChips}</strong></span>
        </div>
      <div className="holdem-table">

        <div className="holdem-seats">
        <section className="holdem-seat holdem-seat--player" aria-labelledby="holdem-player">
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
        <section className="holdem-seat" aria-labelledby="holdem-opponent">
          <h3 id="holdem-opponent">Przeciwnik komputerowy</h3>
          {game === null ? (
            <p className="holdem-caption">Oczekiwanie na karty przeciwnika.</p>
          ) : (
            <>
              <div className="holdem-hand">
                {game.opponentHand.map((card, index) => (
                  card !== null ? (
                    <PlayingCard key={`${card.suit}-${card.rank}`} rank={card.rank} suit={card.suit} />
                  ) : (
                    <PlayingCard key={index} hidden />
                  )
                ))}
              </div>
              <p className="holdem-caption">Dwie karty prywatne przeciwnika</p>
            </>
          )}
        </section>
        </div>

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
          <div className="holdem-actions holdem-betting-actions" role="group" aria-label="Decyzje gracza">
            <button
              type="button"
              onClick={() => act('check')}
              disabled={!allowed('check')}
            >
              Czekaj (Check)
            </button>
            <button
              type="button"
              onClick={() => act('bet')}
              disabled={!allowed('bet')}
            >
              Postaw 20 (Bet)
            </button>
            <button
              type="button"
              onClick={() => act('call')}
              disabled={!allowed('call')}
            >
              Sprawdź 20 (Call)
            </button>
            <button
              type="button"
              onClick={() => act('raise')}
              disabled={!allowed('raise')}
            >
              Podbij do 40 (Raise)
            </button>
            <button type="button" onClick={() => act('fold')} disabled={!allowed('fold')}>
              Pas (Fold)
            </button>
          </div>
          <div className="holdem-actions holdem-stage-actions" role="group" aria-label="Odkrywanie kolejnych kart">
            <button
              type="button"
              onClick={() => act('flop')}
              disabled={!allowed('flop')}
            >
              Odkryj flop
            </button>
            <button
              type="button"
              onClick={() => act('turn')}
              disabled={!allowed('turn')}
            >
              Odkryj turn
            </button>
            <button
              type="button"
              onClick={() => act('river')}
              disabled={!allowed('river')}
            >
              Odkryj river
            </button>
            <button
              type="button"
              onClick={() => act('showdown')}
              disabled={!allowed('showdown')}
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
            : `Karty wspólne: ${game.communityCards.length}. Odłożone karty: ${game.burnedCount}. Pozostało kart w talii: ${game.remainingCount}.`}
        </p>
      </div>
      <section className="holdem-stats" aria-labelledby="holdem-stats-title">
        <h3 id="holdem-stats-title">Statystyki sesji</h3>
        <dl>
          <div><dt>Zakończone rozdania</dt><dd>{stats.wins + stats.losses + stats.draws}</dd></div>
          <div><dt>Wygrane</dt><dd>{stats.wins}</dd></div>
          <div><dt>Remisy</dt><dd>{stats.draws}</dd></div>
          <div><dt>Przegrane</dt><dd>{stats.losses}</dd></div>
          <div><dt>Bilans żetonów</dt><dd>{stats.balance.toLocaleString('pl-PL', { signDisplay: 'exceptZero' })}</dd></div>
        </dl>
        <p>Wyniki zakończonych rozdań, w tym pasów. Reset sesji pokera lub wygaśnięcie sesji zeruje statystyki. Restart backendu ich nie usuwa.</p>
      </section>
      <details className="holdem-rules"><summary>Zasady stołu i zachowanie przeciwnika</summary>
      <p className="holdem-intro">
        Przeciwnik podejmuje decyzje na podstawie własnych kart, kart wspólnych i dostępnych żetonów. Przed flopem nie pasuje wobec dostępnego zakładu. Od flopa sprawdza z parą lub lepszym układem, a z samą wysoką kartą pasuje wobec zakładu. Po Check może czekać lub postawić 20. Na Bet lub Raise odpowiada przez Call albo Fold. Możesz podbić jego zakład do 40. Na każdym etapie dostępny jest jeden zakład i jedno podbicie; obaj gracze muszą mieć żetony na swoje wpłaty.
        Każdy gracz zaczyna z 1000 żetonów. Wpisowe wynosi po 10 żetonów na rozdanie. Rozdanie i żetony są przechowywane na serwerze po zmianie widoku i odświeżeniu strony, także po restarcie backendu, do wygaśnięcia sesji (godzina od utworzenia).
      </p>
      </details>
    </section>
  )
}

export default TexasHoldemGame






