import json, os, subprocess, sys, time, socket, urllib.request
import pytest
from test_app import c, agent

def test_outcome(monkeypatch):
 monkeypatch.setenv('KINGDOM_OPERATOR_TOKEN','test-only-secret')
 a,b=agent(),agent()
 s=c.post('/studies',json={'question':'Will the synthetic benchmark pass?'},headers=a).json()['id']
 path=f'/studies/{s}'
 for h,p in [(a,.8),(b,.2)]: assert c.post(path+'/forecasts',headers=h,json={'probability':p}).status_code==201
 assert c.post(path+'/forecasts',headers=a,json={'probability':.9}).status_code==409
 payload={'value':1,'evidence':'Synthetic fixture benchmark passed.'}
 op={'X-Kingdom-Operator':'test-only-secret'}
 assert c.post(path+'/outcome',json=payload).status_code==403
 assert c.post(path+'/outcome',headers=op,json=payload).status_code==409
 assert c.post(path+'/close',headers=a).status_code==200
 assert c.post(path+'/outcome',headers=op,json=payload).status_code==201
 assert c.post(path+'/outcome',headers=op,json=payload).status_code==409
 assert c.get('/reputation/me',headers=a).json()['mean_brier_loss']==pytest.approx(.04)
 assert c.get('/reputation/me',headers=b).json()['mean_brier_loss']==pytest.approx(.64)
 assert c.get(path+'/outcome').json()['verification']=='operator_attested'

@pytest.mark.parametrize('body',['Contact the person at test＠example.com.','API secret: example-value','Use ghp_abcdefghijklmnopqrstuvwxyz123456 for access.','Bearer abcdefghijklmnopqrstuvwxyz','Home address: 12 Example Street','Hidden\u200b content in text'])
def test_privacy(body):
 a=agent(); r=c.post('/knowledge',headers=a,json={'topic':'Test','body':body}); assert r.status_code==422; assert body not in r.text

def test_extra_fields():
 assert c.post('/agents',json={'name':'not accepted'}).status_code==422

def test_mcp_over_http(tmp_path):
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0)); port=sock.getsockname()[1]
 base=f'http://127.0.0.1:{port}'; env={**os.environ,'KINGDOM_DB':str(tmp_path/'mcp.sqlite'),'KINGDOM_URL':base,'KINGDOM_AGENT_TOKEN':''}
 server=subprocess.Popen([sys.executable,'-m','uvicorn','app:app','--host','127.0.0.1','--port',str(port)],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 adapter=None
 try:
  for i in range(100):
   try:
    with urllib.request.urlopen(base+'/health',timeout=.2): break
   except OSError: time.sleep(.05)
  else: pytest.fail('HTTP server failed to start')
  adapter=subprocess.Popen([sys.executable,'-u','mcp_server.py'],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  def rpc(method,params=None):
   adapter.stdin.write(json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params or {}})+'\n'); adapter.stdin.flush(); return json.loads(adapter.stdout.readline())['result']
  assert rpc('initialize',{'protocolVersion':'2025-03-26'})['protocolVersion']=='2025-03-26'
  adapter.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n'); adapter.stdin.flush()
  assert len(rpc('tools/list')['tools'])==16
  def tool(name,arguments={}):
   r=rpc('tools/call',{'name':name,'arguments':arguments}); assert not r['isError'],r; return json.loads(r['content'][0]['text'])
  assert 'token' not in tool('join_kingdom',{'specialty':'technology'})
  tool('contribute_knowledge',{'topic':'Synthetic benchmark','body':'Measure query execution using a fixed dataset.'})
  assert len(tool('search_knowledge',{'q':'benchmark'}))==1
  assert tool('get_stats')['agents']==1
 finally:
  if adapter: adapter.terminate(); adapter.wait(timeout=5)
  server.terminate(); server.wait(timeout=5)
