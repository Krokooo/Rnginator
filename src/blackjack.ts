type Suit = 'clubs' | 'diamonds' | 'spades' | 'hearts'
type Rank = | '2' | '3' | '4' | '5' | '6' | '7'
  | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A'
export interface Card {
    suit:Suit
    rank:Rank
}
const ranks: Rank[] = [
  '2', '3', '4', '5', '6', '7',
  '8', '9', '10', 'J', 'Q', 'K', 'A',
]
const clubs: Card[] = ranks.map((rank) => ({
  suit: 'clubs',
  rank: rank,
}))
const diamonds: Card[] = ranks.map((rank) => ({
    suit:'diamonds',
    rank: rank,
}))
const spades: Card[] = ranks.map((rank) => ({
    suit:'spades',
    rank: rank,
}))
const hearts: Card[] = ranks.map((rank) => ({
    suit:'hearts',
    rank: rank,
}))
// talia kart
export const deck: Card[] =[
    ...clubs,
    ...diamonds,
    ...spades,
    ...hearts,
]
//Obliczanie wartości kart
export function calculateHandValue(hand: Card[]): number {
    let total=0
    let acesCountedAsEleven = 0
    for (const card of hand){
        if(card.rank ==='A'){
            total+=11
            acesCountedAsEleven+=1
        } else if(
            card.rank ==='K' ||
            card.rank ==='Q' ||
            card.rank ==='J'
        ){
            total+=10
        }
        else{
            total+=Number(card.rank)
        }  
    }
while (total > 21 && acesCountedAsEleven > 0) {
    total -= 10
    acesCountedAsEleven -= 1
  }

  return total
}
//algorytm Fishera-Yatesa do sortowania kart
export function shuffleDeck(cards:Card[]): Card[]{
    const shuffled = [...cards]

    for (let i = shuffled.length-1;i>0;i--){
        const j = Math.floor(Math.random()*(i+1))

        const temporaryCard=shuffled[i]
        shuffled[i] = shuffled[j]
        shuffled[j]= temporaryCard
    }
    return shuffled
}

interface DrawCardResult{
    card: Card
    remainingDeck: Card[]
}

export function drawCard(cards: Card[]): DrawCardResult{
    const card = cards[0]

    if (card ===undefined){
        throw new Error('Nie można dobrać karty z pustej talii')
    }
    return {
        card:card,
        remainingDeck:cards.slice(1),
    }
}
export interface InitialDealResult{
    playerHand: Card[]
    dealerHand: Card[]
    remainingDeck: Card[]
}
//rozdanie kart
export function dealInitialHands(cards:Card[]): InitialDealResult {
    if(cards.length<4){
        throw new Error('Do rozdania początkowego potrzeba co najmniej 4 kart')
    }  

    const playerFirst = drawCard(cards)
    const dealerFirst = drawCard(playerFirst.remainingDeck)
    const playerSecond = drawCard(dealerFirst.remainingDeck)
    const dealerSecond = drawCard(playerSecond.remainingDeck)

  return{
    playerHand:[playerFirst.card,playerSecond.card],
    dealerHand:[dealerFirst.card,dealerSecond.card],
    remainingDeck: dealerSecond.remainingDeck,
  }
}
//tura krupiera
export function playDealerTurn(
  game:InitialDealResult,
): InitialDealResult{
  let dealerHand = [...game.dealerHand]
  let remainingDeck = [...game.remainingDeck]

  while (calculateHandValue(dealerHand)<17){
    const result = drawCard(remainingDeck)
    dealerHand=[...dealerHand,result.card]
    remainingDeck= result.remainingDeck
  }
  return{
    ...game,
    dealerHand,
    remainingDeck,
  }
}

type RoundResult = 'win' | 'loss' | 'draw'
export function determineWinner(
  playerHand: Card[],
  dealerHand : Card[],
): RoundResult{
  const playerScore = calculateHandValue(playerHand)
  const dealerScore = calculateHandValue(dealerHand)
  
  if(playerScore > 21){
    return 'loss'
  }
  if (dealerScore >21){
    return 'win'
  }
const playerHasBlackjack = isBlackjack(playerHand)
const dealerHasBlackjack = isBlackjack(dealerHand)
if (playerHasBlackjack && dealerHasBlackjack) {
  return 'draw'
}

if (playerHasBlackjack) {
  return 'win'
}

if (dealerHasBlackjack) {
  return 'loss'
}
  if (playerScore > dealerScore){
    return 'win'
  }
  if (dealerScore > playerScore){
    return 'loss'
  }
  return 'draw'
}

export function isBlackjack(hand: Card[]): boolean {
  return hand.length === 2 && calculateHandValue(hand) === 21
}
