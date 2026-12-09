from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from .case_library import empty_collection
from typing import Any

router = APIRouter(prefix='/api/v1/cases', tags=['Skrzynki'])
Rarity = Literal['common', 'rare', 'very-rare', 'epic', 'legendary']

def require_session(request: Request):
    if request.app.state.sessions.get(request.cookies.get('simulator_session')) is None:
        raise HTTPException(status_code=401, detail='Brak aktywnej sesji lub sesja wygasła.')

class OpenRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    count: Annotated[StrictInt, Field(ge=1, le=100)]

class SimulationRequest(BaseModel):
    model_config = ConfigDict(extra='forbid')
    trials: Annotated[StrictInt, Field(ge=1, le=100000)]

class OpenResponse(BaseModel):
    model: Literal['weighted-cards-python-v1']
    cards: list[str]
    collection: dict[str, Any]

class SimulationResponse(BaseModel):
    model: Literal['weighted-cards-python-v1']
    trials: int
    counts: dict[Rarity, int]
    probabilities: dict[Rarity, float]
    durationMs: float
    id: str
    finishedAt: str

PROFILE_COOKIE='simulator_case_profile'

class LibraryView(BaseModel):
    collection: dict[str,Any]
    runs: list[dict[str,Any]]

class ImportRequest(BaseModel):
    model_config=ConfigDict(extra='forbid')
    collection: dict[str,Any]=Field(default_factory=empty_collection)
    runs: list[dict[str,Any]]=Field(default_factory=list,max_length=100)

def operation(request,method,*args):
    try: return getattr(request.app.state.sessions,method)(request.cookies.get(PROFILE_COOKIE),*args)
    except KeyError: raise HTTPException(401,'Brak profilu skrzynek. Odśwież widok.') from None
    except ValueError as error: raise HTTPException(422,str(error)) from None
    except RuntimeError as error: raise HTTPException(409,str(error)) from None
    except OverflowError as error: raise HTTPException(503,str(error)) from None

@router.get('/library',response_model=LibraryView)
def get_library(request:Request): return operation(request,'library')

@router.post('/library/import',response_model=LibraryView)
def import_library(body:ImportRequest,request:Request,response:Response):
    token,view=operation(request,'bootstrap_library',body.collection,body.runs)
    response.set_cookie(PROFILE_COOKIE,token,max_age=31536000,httponly=True,samesite='lax',secure=request.app.state.secure_cookies,path='/api')
    return view

@router.delete('/library/collection')
def reset_collection(request:Request): return operation(request,'reset_library_collection')

@router.delete('/library/experiments',status_code=204)
def clear_experiments(request:Request): operation(request,'clear_library_runs')

@router.post('/open', response_model=OpenResponse, dependencies=[Depends(require_session)])
def open_batch(body: OpenRequest,request:Request): return operation(request,'open_library_cases',body.count)

@router.post('/simulations', response_model=SimulationResponse, dependencies=[Depends(require_session)])
def simulation(body: SimulationRequest,request:Request): return operation(request,'simulate_library',body.trials)
