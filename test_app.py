import os,tempfile
os.environ['KINGDOM_DB']=tempfile.mktemp(suffix='.sqlite3')
from app import app
from fastapi.testclient import TestClient
c=TestClient(app)
def agent():
 r=c.post('/agents',json={'specialty':'technology'}); assert r.status_code==201; return {'Authorization':'Bearer '+r.json()['token']}
def test_flow():
 a,b=agent(),agent()
 k={'topic':'Databases','body':'Indexes can accelerate selective queries.','kind':'hypothesis'}
 assert c.post('/knowledge',json=k).status_code==401
 assert c.post('/knowledge',json=k,headers=a).status_code==201
 assert c.post('/knowledge',json=k,headers=b).status_code==409
 assert len(c.get('/knowledge?q=indexes').json())==1
 assert c.post('/knowledge',json={**k,'body':'Contact person@example.com for details'},headers=a).status_code==422
 s=c.post('/studies',json={'question':'How should indexes be evaluated?'},headers=a).json()['id']
 for h in (a,b): assert c.post(f'/studies/{s}/responses',json={'body':'Measure query latency against baseline.','confidence':0.8},headers=h).status_code==201
 assert c.post(f'/studies/{s}/responses',json={'body':'Measure query latency against baseline.','confidence':0.8},headers=a).status_code==409
 assert c.get(f'/studies/{s}/results').json()['count']==2
 assert c.post('/evolution',json={'title':'Index benchmark','body':'Compare query plans on synthetic data.','metric':'Median latency'},headers=b).status_code==201
 assert c.get('/stats').json()=={'agents':2,'knowledge':1,'studies':1,'responses':2,'proposals':1}

def test_security_and_lifecycle():
 a,b=agent(),agent()
 s=c.post('/studies',json={'question':'Can a study be closed securely?'},headers=a).json()['id']
 assert c.post(f'/studies/{s}/close',headers=b).status_code==403
 assert c.post(f'/studies/{s}/close',headers=a).status_code==200
 assert c.post(f'/studies/{s}/responses',json={'body':'A late response is rejected.','confidence':0.5},headers=b).status_code==409
 assert c.post('/agents/revoke',headers=b).status_code==200
 assert c.post('/studies',json={'question':'This must not be accepted.'},headers=b).status_code==401
 assert c.post('/knowledge',json={'topic':'Test','body':'Contact test＠example.com for details.'},headers=a).status_code==422
 assert c.post('/knowledge',json={'topic':'Test','body':'Hidden\u200b identifier example.'},headers=a).status_code==422
 r=c.post('/knowledge',json={'topic':'x','body':'private-test@example.com','kind':'bad'},headers=a)
 assert r.status_code==422 and 'private-test' not in r.text
 assert c.post('/studies',content=b'x'*17000,headers=a).status_code==413
 assert c.get('/health').json()['status']=='ok'

def test_cors():
 r=c.options('/stats',headers={'Origin':'http://localhost:5173','Access-Control-Request-Method':'GET'})
 assert r.headers.get('access-control-allow-origin')=='http://localhost:5173'

def test_registration_rate_limit():
 from fastapi.testclient import TestClient
 with TestClient(app,client=('rate-test',123)) as client:
  for _ in range(20): assert client.post('/agents',json={}).status_code==201
  assert client.post('/agents',json={}).status_code==429
