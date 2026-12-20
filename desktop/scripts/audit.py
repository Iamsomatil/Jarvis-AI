#!/usr/bin/env python3
"""Scan Git snapshots or the app bundle. Prints locations only, never matched values."""
import argparse, pathlib, re, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]
def git(*args): return subprocess.check_output(['git',*args], cwd=ROOT)
def credentials():
    values=[]
    for path in ROOT.glob('.env*'):
        if path.name == '.env.example': continue
        for line in path.read_text().splitlines():
            match=re.match(r'\s*(?:export\s+)?(\w+)\s*=\s*(.*?)\s*$',line)
            if match and re.search(r'KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL',match[1],re.I):
                value=match[2].strip().strip('"\'')
                if len(value)>=8 and not value.lower().startswith(('your_','your-','placeholder','replace_')): values.append(value.encode())
    return values
PATTERNS=[rb'(?<![A-Za-z0-9_-])(?:sk-(?:proj-|svcacct-)?[a-z0-9_-]{24,}|xai-[a-z0-9_-]{24,}|gh[pousr]_[a-z0-9_]{24,}|github_pat_[a-z0-9_]{24,}|AKIA[A-Z0-9]{16})', rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----', rb'(?i)(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[=:]\s*[\"\x27][a-z0-9_+/=-]{32,}[\"\x27]']
def scan(files, bundle=False):
    secrets=credentials(); errors=[]; count=0
    for path, data in files:
        count+=1; p=pathlib.PurePosixPath(path)
        if any(part.startswith('.env') and part!='.env.example' for part in p.parts) or p.suffix in ('.sqlite','.db','.log','.pem','.key') or p.name.endswith(('.sqlite-wal','.sqlite-shm')) or '.DS_Store' in p.parts:
            errors.append((path,'excluded sensitive/generated path'))
        if not bundle and any(part in ('data','node_modules','.next','dist','build','test-results','playwright-report') for part in p.parts): errors.append((path,'excluded directory'))
        if any(value in data for value in secrets): errors.append((path,'matches local credential'))
        if any(re.search(pattern,data) for pattern in PATTERNS): errors.append((path,'credential pattern (review required)'))
    for path,reason in errors: print(f'{reason}: {path}')
    print(f'Scanned {count} file snapshots; {len(errors)} findings. No matched values displayed.')
    return not errors
if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--bundle',type=pathlib.Path); parser.add_argument('--history',action='store_true'); args=parser.parse_args()
    if args.bundle:
        files=((str(p.relative_to(args.bundle)),p.read_bytes()) for p in args.bundle.rglob('*') if p.is_file())
    elif args.history:
        def history():
            for commit in git('rev-list','HEAD').decode().splitlines():
                yield f'{commit}/(commit message)',git('show','-s','--format=%B',commit)
                for record in git('ls-tree','-rz',commit).split(b'\0'):
                    if record:
                        meta,path=record.split(b'\t',1)
                        yield commit+'/'+path.decode(),git('cat-file','blob',meta.split()[2].decode())
        files=history()
    else:
        files=((p,git('show',':'+p)) for p in git('ls-files','-z').decode().split('\0') if p)
    sys.exit(0 if scan(files,bool(args.bundle)) else 1)
