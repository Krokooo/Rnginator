from typing import Literal
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from .blackjack_api import CardView
from .blackjack import IllegalAction
from .cases_api import require_session
from .poker import estimate_equity

Action = Literal['start','reset','check','bet','call','raise','fold','flop','turn','river','showdown']
Category = Literal['high-card','one-pair','two-pair','three-of-a-kind','straight','flush','full-house','four-of-a-kind','straight-flush','royal-flush']
class ActionRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    action: Action
    revision: StrictInt = Field(ge=0)
    sessionId: UUID

class Stats(BaseModel):
    wins: int
    losses: int
    draws: int
    balance: int

class DealView(BaseModel):
    stats: Stats
    history: list[str]
    playerChips: int
    opponentChips: int
    pot: int
    playerHand: list[CardView]
    opponentHand: list[CardView | None]
    communityCards: list[CardView]
    remainingCount: int
    burnedCount: int
    opponentCardsRevealed: bool
    playerFolded: bool
    opponentFolded: bool
    bettingRoundComplete: bool
    betThisStreet: bool
    opponentBetThisStreet: bool
    raisedThisStreet: bool
    amountToCall: int
    settledPot: int

class BestHand(BaseModel):
    category: Category
    strength: int
    tieBreakers: list[int]
    cards: list[CardView]

class Showdown(BaseModel):
    player: BestHand
    opponent: BestHand
    outcome: Literal['win','loss','draw']

class PotOdds(BaseModel):
    callCost: int
    currentPot: int
    potAfterCall: int
    minimumEquity: float

class PokerView(BaseModel):
    sessionId: UUID
    revision: int
    game: DealView | None
    allowedActions: list[Action]
    showdown: Showdown | None
    potOdds: PotOdds | None

class EquityRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    playerHand: list[CardView] = Field(min_length=2,max_length=2)
    communityCards: list[CardView] = Field(max_length=5)
    trials: StrictInt = Field(default=2000,ge=1,le=10000)

class EquityResponse(BaseModel):
    trials: int
    wins: int
    ties: int
    losses: int
    winProbability: float
    tieProbability: float
    lossProbability: float
    equity: float

router = APIRouter(prefix='/api/v1/poker', tags=['Poker'])

@router.get('', response_model=PokerView)
def get_game(request: Request):
    try: return request.app.state.sessions.poker(request.cookies.get('simulator_session'))
    except KeyError: raise HTTPException(401,'Sesja wygasła. Połącz ponownie.') from None

@router.post('/actions', response_model=PokerView)
def act(body: ActionRequest, request: Request):
    try:
        return request.app.state.sessions.poker(request.cookies.get('simulator_session'),
            body.action,body.revision,str(body.sessionId))
    except KeyError: raise HTTPException(401,'Sesja wygasła. Połącz ponownie.') from None
    except (IllegalAction, RuntimeError) as error: raise HTTPException(409,str(error)) from None

@router.post('/equity', response_model=EquityResponse, dependencies=[Depends(require_session)])
def equity(body: EquityRequest):
    # Standalone visible-card analysis. Never reads actual opponent/deck/burned cards.
    try: return estimate_equity([c.model_dump() for c in body.playerHand], [c.model_dump() for c in body.communityCards],body.trials)
    except ValueError as error: raise HTTPException(422,str(error)) from None
