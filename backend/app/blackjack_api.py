from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StrictInt

from .blackjack import IllegalAction

Action = Literal['start', 'hit', 'stand', 'double', 'split', 'reset']


class ActionRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    action: Action
    revision: StrictInt = Field(ge=0)
    sessionId: UUID


class CardView(BaseModel):
    rank: Literal['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
    suit: Literal['clubs', 'diamonds', 'spades', 'hearts']


class HandView(BaseModel):
    cards: list[CardView]
    score: int
    bet: int
    doubled: bool
    fromSplit: bool
    finished: bool
    result: Literal['win', 'loss', 'draw'] | None
    netProfit: int | None


class RoundView(BaseModel):
    hands: list[HandView]
    activeHandIndex: int
    roundFinished: bool
    netProfit: int | None
    dealerHand: list[CardView | None]
    dealerScore: int | None
    remainingCount: int
    totalBet: int


class BlackjackView(BaseModel):
    sessionId: UUID
    revision: int
    balance: int
    baseBet: int
    allowedActions: list[Action]
    game: RoundView | None


router = APIRouter(prefix='/api/v1/blackjack', tags=['Blackjack'])


@router.get('', response_model=BlackjackView)
def get_game(request: Request):
    try:
        return request.app.state.sessions.blackjack(request.cookies.get('simulator_session'))
    except KeyError:
        raise HTTPException(401, 'Sesja wygasła. Połącz ponownie, aby rozpocząć nową sesję.') from None


@router.post('/actions', response_model=BlackjackView)
def act(body: ActionRequest, request: Request):
    try:
        return request.app.state.sessions.blackjack(request.cookies.get('simulator_session'),
            action=body.action, revision=body.revision, session_id=str(body.sessionId))
    except KeyError:
        raise HTTPException(401, 'Sesja wygasła. Połącz ponownie, aby rozpocząć nową sesję.') from None
    except (IllegalAction, RuntimeError) as error:
        raise HTTPException(409, str(error)) from None
