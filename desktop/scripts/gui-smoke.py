#!/usr/bin/env python3
"""Launch Services + real WKWebView self-check. Does not drive UI or grant permissions."""
import json, os, pathlib, re, signal, subprocess, tempfile, time
ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / 'build/JARVIS.app'

def main():
    with tempfile.TemporaryDirectory(prefix='jarvis-smoke-', dir='/private/tmp') as temp:
        directory = pathlib.Path(temp)
        pattern = '^' + re.escape(str(APP / 'Contents/MacOS/JARVIS')) + ' --smoke-test ' + re.escape(temp) + '$'
        def hosts():
            found = subprocess.run(['pgrep', '-f', pattern], stdout=subprocess.PIPE, text=True)
            return [int(value) for value in found.stdout.split()]
        try:
            subprocess.run(['open', '-n', str(APP), '--args', '--smoke-test', temp], check=True)
            deadline = time.monotonic() + 55
            while not (directory / 'result.json').exists() and time.monotonic() < deadline:
                time.sleep(0.1)
            assert (directory / 'result.json').exists(), 'Native launch did not reach a result within 55 seconds'
            result = json.loads((directory / 'result.json').read_text())
            if 'error' in result:
                (ROOT / 'build/gui-smoke-failure.json').write_text(json.dumps(result)+'\n')
            assert result.get('hasInterface') and result.get('state') == 'Ready when you are', result
            assert result.get('mediaRecorder') and result.get('getUserMedia') and result.get('audioContext'), result
            child = int((directory / 'backend.pid').read_text())
            ids = hosts()
            assert len(ids) == 1, 'Expected one isolated native host'
            os.kill(ids[0], signal.SIGTERM)
            deadline = time.monotonic() + 6
            while time.monotonic() < deadline:
                try: os.kill(child, 0)
                except ProcessLookupError: break
                time.sleep(0.05)
            else: raise AssertionError('Owned backend survived native host termination')
            subprocess.run(['python3', str(ROOT / 'desktop/scripts/verify-signing.py'), str(APP)], check=True)
            result['parentDeathCleanup'] = True
            result['signaturePreserved'] = True
            (ROOT / 'build/gui-smoke.json').write_text(json.dumps(result, indent=2) + '\n')
            print('Native launch PASS: bundled backend, real WKWebView interface/standby, media API availability, host-death cleanup, signature integrity. No credentials imported or providers called.')
        finally:
            for pid in hosts():
                try: os.kill(pid, signal.SIGTERM)
                except ProcessLookupError: pass
if __name__ == '__main__': main()
