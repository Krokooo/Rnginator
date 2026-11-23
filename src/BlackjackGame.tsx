import './BlackjackGame.css'
import { useState } from 'react'
import PlayingCard from './PlayingCard'
import {
  calculateHandValue,
  dealInitialHands,
  deck,
  drawCard,
  shuffleDeck,
  playDealerTurn,
  determineWinner,
  isBlackjack,
} from './blackjack'
import type { InitialDealResult } from './blackjack'

interface GameState extends InitialDealResult {
  roundFinished: boolean
}

function BlackjackGame() {
  const [game, setGame] = useState<GameState | null>(null)

  function handleNewGame() {
    const shuffledDeck = shuffleDeck(deck)
    const initialDeal = dealInitialHands(shuffledDeck)

    setGame({
      ...initialDeal,
      roundFinished:
        isBlackjack(initialDeal.playerHand) ||
        isBlackjack(initialDeal.dealerHand),
    })
  }

  function handleHit() {
    setGame((previousGame) => {
      if (
        previousGame === null ||
        previousGame.roundFinished ||
        calculateHandValue(previousGame.playerHand) >= 21 ||
        previousGame.remainingDeck.length === 0
      ) {
        return previousGame
      }

      const result = drawCard(previousGame.remainingDeck)
      const playerHand = [...previousGame.playerHand, result.card]

      return {
        ...previousGame,
        playerHand,
        remainingDeck: result.remainingDeck,
        roundFinished: calculateHandValue(playerHand) > 21,
      }
    })
  }

  function handleStand() {
    setGame((previousGame) => {
      if (
        previousGame === null ||
        previousGame.roundFinished ||
        calculateHandValue(previousGame.playerHand) > 21
      ) {
        return previousGame
      }

      const result = playDealerTurn(previousGame)
      return {
        ...result,
        roundFinished: true,
      }
    })
  }

  let result = null

  if (game !== null && game.roundFinished) {
    result = determineWinner(game.playerHand, game.dealerHand)
  }

  return (
    <section className="blackjack">
      <div className="blackjack-toolbar">
        <h2>Blackjack</h2>
        <button type="button" onClick={handleNewGame}>
          Nowe rozdanie
        </button>
      </div>

      {game === null ? (
        <p>kliknij przycisk aby rozdać nowe karty.</p>
      ) : (
        <div className="blackjack-table">
          <div className="dealer-area">
            <h3>Karty krupiera</h3>
            <ul className="card-hand">
              {game.dealerHand.map((card, index) => (
                <li key={`${card.suit}-${card.rank}`}>
                  {game.roundFinished || index === 0 ? (
                    <PlayingCard rank={card.rank} suit={card.suit} />
                  ) : (
                    <PlayingCard hidden />
                  )}
                </li>
              ))}
            </ul>
            {game.roundFinished ? (
              <>
                <p>Punkty krupiera: {calculateHandValue(game.dealerHand)}</p>
                <p>Rozdanie zakończone.</p>
              </>
            ) : (
              <p>Pełna punktacja zostanie ujawniona po zakończeniu rozdania.</p>
            )}
          </div>

          <h3>Twoje karty</h3>
          <ul className="card-hand">
            {game.playerHand.map((card) => (
              <li key={`${card.suit}-${card.rank}`}>
                <PlayingCard rank={card.rank} suit={card.suit} />
              </li>
            ))}
          </ul>
          <p>Punkty: {calculateHandValue(game.playerHand)}</p>
          <div className="game-actions">
            <button
              type="button"
              onClick={handleHit}
              disabled={
                calculateHandValue(game.playerHand) >= 21 ||
                game.roundFinished ||
                game.remainingDeck.length === 0
              }
            >
              Dobierz
            </button>
            <button
              type="button"
              onClick={handleStand}
              disabled={
                game.roundFinished ||
                calculateHandValue(game.playerHand) > 21
              }
            >
              Pas
            </button>
          </div>

          <p>Pozostało kart w talii: {game.remainingDeck.length}</p>
          {result === 'win' && (
            <p className="round-result round-result--win" role="status">
              Wygrywasz!
            </p>
          )}
          {result === 'loss' && (
            <p className="round-result round-result--loss" role="status">
              Przegrywasz.
            </p>
          )}
          {result === 'draw' && (
            <p className="round-result round-result--draw" role="status">
              Remis.
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export default BlackjackGame
