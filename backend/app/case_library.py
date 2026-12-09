"""Durable anonymous case collection, independently of the one-hour game session."""
from collections import Counter
from datetime import datetime, timezone
import json
from math import isfinite
import re
from secrets import token_urlsafe
from uuid import uuid4
from .cases import CARDS, open_cases, simulate_cases, MODEL

CATALOG={card:rarity for rarity,cards in CARDS.items() for card in cards}
RARITIES=set(CARDS)
MAX_COUNT=9007199254740991

def empty_collection(): return {'version':1,'collection':{},'history':[],'lastBatch':[]}
def integer(n,minimum=0,maximum=MAX_COUNT): return type(n) is int and minimum<=n<=maximum

def validate_collection(data):
    if not isinstance(data,dict) or set(data)!={'version','collection','history','lastBatch'} or type(data['version']) is not int or data['version']!=1:
        raise ValueError('Nieprawidłowy zapis kolekcji.')
    collection=data['collection']
    if not isinstance(collection,dict) or any(k not in CATALOG or not integer(v,1) for k,v in collection.items()):
        raise ValueError('Nieprawidłowe karty lub liczności.')
    total=sum(collection.values())
    if total>MAX_COUNT: raise ValueError('Zbyt duża kolekcja.')
    combined={}
    for key,limit in [('history',20),('lastBatch',100)]:
        items=data[key]
        if not isinstance(items,list) or len(items)>limit: raise ValueError('Nieprawidłowa historia otwarć.')
        for i,item in enumerate(items):
            expected=total-i if key=='history' else total-len(items)+i+1
            if not isinstance(item,dict) or set(item)!={'number','id'} or not integer(item['number'],1) or item['number']!=expected or not isinstance(item['id'],str) or item['id'] not in CATALOG:
                raise ValueError('Niespójna numeracja kart.')
            if expected in combined and combined[expected]!=item['id']: raise ValueError('Niespójna seria.')
            combined[expected]=item['id']
    if len(data['history'])!=min(total,20) or (total>0 and not data['lastBatch']): raise ValueError('Brak historii otwarć.')
    if any(n>collection.get(k,0) for k,n in Counter(combined.values()).items()): raise ValueError('Niespójna kolekcja.')
    return data

def validate_runs(runs):
    if not isinstance(runs,list) or len(runs)>100: raise ValueError('Limit historii: 100 eksperymentów.')
    ids=set()
    for run in runs:
        required={'id','finishedAt','model','trials','durationMs','counts','probabilities'}
        if not isinstance(run,dict) or set(run)!=required: raise ValueError('Nieprawidłowy eksperyment.')
        if not isinstance(run['id'],str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,64}',run['id']) or run['id'] in ids: raise ValueError('Nieprawidłowe ID eksperymentu.')
        ids.add(run['id'])
        date=run['finishedAt']
        if not isinstance(date,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z',date): raise ValueError('Nieprawidłowa data.')
        datetime.fromisoformat(date)
        if run['model'] not in ('weighted-cards-v1',MODEL) or not integer(run['trials'],1,100000): raise ValueError('Nieprawidłowy model lub liczba prób.')
        duration=run['durationMs']
        if type(duration) not in (int,float) or not isfinite(duration) or duration<0: raise ValueError('Nieprawidłowy czas.')
        counts,probs=run['counts'],run['probabilities']
        if not isinstance(counts,dict) or not isinstance(probs,dict) or set(counts)!=RARITIES or set(probs)!=RARITIES: raise ValueError('Nieprawidłowe rzadkości.')
        if any(not integer(n,0,run['trials']) for n in counts.values()) or sum(counts.values())!=run['trials']: raise ValueError('Niespójne wyniki.')
        if any(type(n) not in (int,float) or not isfinite(n) or not 0<=n<=1 for n in probs.values()) or abs(sum(probs.values())-1)>1e-10: raise ValueError('Niespójne prawdopodobieństwa.')
    return runs

class CaseLibraryMixin:
    def library_profile(self,con,token):
        row=con.execute('SELECT * FROM case_profiles WHERE token_hash=?',(self.digest(token),)).fetchone() if token else None
        if row is None: raise KeyError('Brak profilu skrzynek.')
        return row

    def library_view(self,con,profile):
        rows=con.execute('SELECT payload FROM case_experiments WHERE profile_id=? ORDER BY sequence DESC LIMIT 100',(profile['id'],)).fetchall()
        return {'collection':json.loads(profile['collection']),'runs':[json.loads(row['payload']) for row in rows]}

    def library(self,token):
        with self.transaction() as (con,_): return self.library_view(con,self.library_profile(con,token))

    def bootstrap_library(self,token,collection,runs):
        with self.transaction() as (con,now):
            try: profile=self.library_profile(con,token)
            except KeyError:
                validate_collection(collection);validate_runs(runs)
                if con.execute('SELECT COUNT(*) AS count FROM case_profiles').fetchone()['count']>=10000: raise OverflowError('Limit profili skrzynek.')
                token=token_urlsafe(32);uid=str(uuid4())
                con.execute('INSERT INTO case_profiles VALUES (?,?,?,?,?)',(self.digest(token),uid,json.dumps(collection),0,now.isoformat()))
                for run in reversed(runs):
                    con.execute('INSERT INTO case_experiments(profile_id,run_id,payload) VALUES (?,?,?)',(uid,run['id'],json.dumps(run)))
                profile=self.library_profile(con,token)
            return token,self.library_view(con,profile)

    def open_library_cases(self,token,count):
        with self.transaction() as (con,_):
            profile=self.library_profile(con,token)
            state=json.loads(profile['collection']);total=sum(state['collection'].values())
            if total+count>MAX_COUNT: raise ValueError('Limit kolekcji. Zresetuj losowania.')
            cards=open_cases(count)
            batch=[{'number':total+i+1,'id':card} for i,card in enumerate(cards)]
            for card in cards: state['collection'][card]=state['collection'].get(card,0)+1
            state['lastBatch']=batch;state['history']=(list(reversed(batch))+state['history'])[:20]
            con.execute('UPDATE case_profiles SET collection=? WHERE id=?',(json.dumps(state),profile['id']))
            return {'model':MODEL,'cards':cards,'collection':state}

    def reset_library_collection(self,token):
        with self.transaction() as (con,_):
            profile=self.library_profile(con,token)
            state=empty_collection()
            con.execute('UPDATE case_profiles SET collection=? WHERE id=?',(json.dumps(state),profile['id']))
            return state

    def simulate_library(self,token,trials):
        with self.transaction() as (con,_):
            profile=self.library_profile(con,token);generation=profile['generation']
        result=simulate_cases(trials) # Compute outside the database transaction.
        with self.transaction() as (con,now):
            current=self.library_profile(con,token)
            if current['generation']!=generation: raise RuntimeError('Historia została wyczyszczona podczas obliczeń. Wynik pominięto.')
            result.update(id=str(uuid4()),finishedAt=now.isoformat(timespec='milliseconds').replace('+00:00','Z'))
            con.execute('INSERT INTO case_experiments(profile_id,run_id,payload) VALUES (?,?,?)',(profile['id'],result['id'],json.dumps(result)))
            con.execute('DELETE FROM case_experiments WHERE profile_id=? AND sequence NOT IN (SELECT sequence FROM case_experiments WHERE profile_id=? ORDER BY sequence DESC LIMIT 100)',(profile['id'],profile['id']))
            return result

    def clear_library_runs(self,token):
        with self.transaction() as (con,_):
            profile=self.library_profile(con,token)
            con.execute('DELETE FROM case_experiments WHERE profile_id=?',(profile['id'],))
            con.execute('UPDATE case_profiles SET generation=generation+1 WHERE id=?',(profile['id'],))
