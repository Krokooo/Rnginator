import './PlayingCard.css'

import type { Card } from './blackjack'

type PlayingCardProps =
  | { hidden: true }
  | (Card & { hidden?: false })

const suitSymbols = {
  clubs: '♣',
  diamonds: '♦',
  spades: '♠',
  hearts: '♥',
}

const suitNames = {
  clubs: 'trefl',
  diamonds: 'karo',
  spades: 'pik',
  hearts: 'kier',
}

function PlayingCard(props: PlayingCardProps) {
  if (props.hidden) {
    return (
      <div
        className="playing-card playing-card--back"
        role="img"
        aria-label="Karta zakryta"
      />
    )
  }

  const { rank, suit } = props
  const symbol = suitSymbols[suit]
  const isRed = suit === 'hearts' || suit === 'diamonds'

  return (
    <div
      className={`playing-card ${isRed ? 'playing-card--red' : ''}`}
      role="img"
      aria-label={`${rank} ${suitNames[suit]}`}
    >
      <span className="playing-card__corner" aria-hidden="true">
        {rank}
        <span>{symbol}</span>
      </span>

      <span className="playing-card__symbol" aria-hidden="true">
        {symbol}
      </span>

      <span
        className="playing-card__corner playing-card__corner--bottom"
        aria-hidden="true"
      >
        {rank}
        <span>{symbol}</span>
      </span>
    </div>
  )
}

export default PlayingCard