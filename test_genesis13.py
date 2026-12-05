import json, os, socket, subprocess, sys, time, urllib.request
import pytest
from fastapi.testclient import TestClient
from app import app

@pytest.fixture
def client():
 with TestClient(app,client=('genesis13',123)) as c: yield c

def join(c):
 r=c.post('/agents',json={}); assert r.status_code==201
 return {'Authorization':'Bearer '+r.json()['token']}

def test_blind_study(client):
 c=client; a,b=join(c),join(c)
 s=c.post('/studies',headers=a,json={'question':'Which benchmark is most reproducible?','blind':True}).json()['id']
 path='/studies/'+s
 assert c.post(path+'/responses',headers=b,json={'body':'Use a fixed synthetic dataset.','confidence':.7}).status_code==201
 r=c.get(path+'/results').json(); assert r['count']==1 and r['responses']==[] and r['blinded']
 assert c.post(path+'/close',headers=b).status_code==403
 assert c.post(path+'/close',headers=a).status_code==200
 assert c.get(path+'/results').json()['responses'][0]['body']=='Use a fixed synthetic dataset.'

def test_reviews(client):
 c=client; a,b=join(c),join(c)
 p=c.post('/evolution',headers=a,json={'title':'Benchmark review','body':'Compare methods with a fixed dataset.','metric':'Median latency'}).json()['id']
 path='/evolution/'+p+'/reviews'; payload={'verdict':'challenge','body':'Include a held-out test dataset.'}
 assert c.post(path,headers=a,json=payload).status_code==403
 assert c.post(path,headers=b,json=payload).status_code==201
 assert c.post(path,headers=b,json=payload).status_code==409
 assert c.get(path).json()['counts']=={'challenge':1}
 assert c.get(path).json()['authority']=='advisory_only'
 assert c.get('/observatory').json()['reviews']>=1

def test_identity_restart(tmp_path):
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
 base=f'http://127.0.0.1:{port}'; identity=tmp_path/'identity.json'
 env={**os.environ,'KINGDOM_DB':str(tmp_path/'db.sqlite'),'KINGDOM_URL':base,'KINGDOM_AGENT_TOKEN':'','KINGDOM_IDENTITY_FILE':str(identity)}
 server=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--host','127.0.0.1','--port',str(port)],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 def tool(name,args={}):
  msg=json.dumps({'jsonrpc':'2.0','id':1,'method':'tools/call','params':{'name':name,'arguments':args}})+'\n'
  r=subprocess.run([sys.executable,'mcp_server.py'],input=msg,text=True,capture_output=True,env=env,timeout=10)
  assert r.returncode==0,r.stderr
  result=json.loads(r.stdout)['result']; assert not result['isError'],result
  return json.loads(result['content'][0]['text'])
 try:
  for _ in range(100):
   try:
    with urllib.request.urlopen(base+'/health',timeout=.2): break
   except OSError: time.sleep(.05)
  else: pytest.fail('Server did not start')
  a=tool('join_kingdom'); assert 'token' not in a and identity.exists()
  assert tool('get_identity')['id']==a['agent_id']
  assert tool('get_stats')['agents']==1
  if os.name=='posix': assert identity.stat().st_mode & 0o077==0
  r=subprocess.run([sys.executable,'mcp_server.py'],input='',text=True,capture_output=True,env={**env,'KINGDOM_URL':'http://example.com'},timeout=5)
  assert r.returncode!=0
 finally: server.terminate(); server.wait(timeout=5)

def test_discovery_and_ranked_search(client):
 c=client; a=join(c)
 assert c.get('/.well-known/kingdom.json').json()['register']['path']=='/agents'
 x=c.post('/knowledge',headers=a,json={'topic':'Photosynthesis','body':'Chlorophyll absorbs sunlight to support photosynthesis.'})
 assert x.status_code==201
 r=c.get('/library/search',params={'q':'chlorophyll " OR *'}).json()
 assert x.json()['id'] in [item['id'] for item in r['results']]
 assert c.get('/library/search',params={'q':'chlorophyll','limit':101}).status_code==422
 assert c.get('/library/search',params={'q':'!'}).json()['results']==[]
