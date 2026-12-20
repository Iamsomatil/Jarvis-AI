#!/usr/bin/env python3
"""Real bundled backend smoke test. Isolated data, no API credentials or provider calls."""
import http.client, json, os, pathlib, secrets, selectors, signal, subprocess, tempfile, time, shutil
ROOT=pathlib.Path(__file__).resolve().parents[2]
APP=ROOT/'build/JARVIS.app/Contents/Resources'

def main():
    with tempfile.TemporaryDirectory(prefix='jarvis-backend-') as temp:
        node=APP/'runtime/node'; entry=APP/'backend/server.mjs'
        token=secrets.token_hex(32)
        p=subprocess.Popen([str(node),str(entry)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,
                           env={'PATH':'/usr/bin:/bin','HOME':temp,'NODE_ENV':'production'},cwd=temp)
        reader=selectors.DefaultSelector(); reader.register(p.stdout,selectors.EVENT_READ)
        def event(timeout=40):
            if not reader.select(timeout): raise AssertionError('Backend startup/bridge timed out')
            line=p.stdout.readline()
            assert line, 'Backend exited before response'
            result=json.loads(line)
            assert result.get('type')!='fatal','Backend reported startup failure'
            return result
        try:
            p.stdin.write(json.dumps({'token':token,'config':{},'database':str(pathlib.Path(temp)/'test.sqlite')})+'\n');p.stdin.flush()
            ready=event(); assert ready['type']=='ready'; port=ready['port']
            def request(path,method='GET',body=None,auth=True,headers=None):
                c=http.client.HTTPConnection('127.0.0.1',port,timeout=15)
                h={'Cookie':'jarvis_session='+token} if auth else {}
                if body is not None: h['Content-Type']='application/json'; body=json.dumps(body)
                h.update(headers or {})
                c.request(method,path,body,h);r=c.getresponse();data=r.read();status=r.status;c.close()
                return status,data
            assert request('/')[0]==200
            assert request('/api/health')[0]==200
            for path in ['/','/api/health','/desktop-health']:
                assert request(path,auth=False)[0]==403
                assert request(path,headers={'Origin':'https://evil.invalid'})[0]==403
                assert request(path,headers={'Host':'evil.invalid'})[0]==403
            health=json.loads(request('/api/health')[1]);assert not health['grok']['configured'] and not health['fish']['configured']
            result=json.loads(request('/api/tools','POST',{'name':'create_note','args':{'content':'isolated smoke note'}})[1])
            assert result['result']['content']=='isolated smoke note'
            assert b'isolated smoke note' in request('/api/memories')[1]
            confirmation=json.loads(request('/api/tools','POST',{'name':'open_finder','args':{}})[1])['result']['confirmation']
            # Confirm on a background connection while the main thread services private native IPC.
            import concurrent.futures
            with concurrent.futures.ThreadPoolExecutor() as pool:
                future=pool.submit(request,'/api/confirmations','POST',{'id':confirmation['id'],'approve':True})
                native=event(10);assert native['type']=='native' and native['name']=='open_finder' and native['args']=={}
                p.stdin.write(json.dumps({'type':'native_result','id':native['id'],'ok':True,'target':'com.apple.finder'})+'\n');p.stdin.flush()
                status,data=future.result(timeout=10);assert status==200 and json.loads(data)['result']=={'success':True,'target':'com.apple.finder'}
            assert request('/api/confirmations','POST',{'id':confirmation['id'],'approve':True})[0]==410
            invalid=json.loads(request('/api/tools','POST',{'name':'launch_application','args':{'bundleId':'com.apple.Terminal'}})[1]);assert 'error' in invalid['result']
            p.stdin.close();p.wait(timeout=6)
            assert p.returncode==0,'Backend did not exit cleanly after parent pipe closed'
            try:
                c=http.client.HTTPConnection('127.0.0.1',port,timeout=1);c.request('GET','/');c.getresponse();raise AssertionError('Backend still listening')
            except (ConnectionError,OSError):pass
            subprocess.run(['python3',str(ROOT/'desktop/scripts/verify-signing.py'),str(APP.parents[1])],check=True)
            print('Packaged backend PASS: authenticated interface/health, denied foreign clients, SQLite persistence, structured native IPC, confirmation replay rejection, pipe-death cleanup. No provider calls.')
        finally:
            reader.close()
            if p.poll() is None:p.kill();p.wait()
if __name__=='__main__':main()
