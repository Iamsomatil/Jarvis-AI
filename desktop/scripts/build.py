#!/usr/bin/env python3
"""Reproducible local macOS packaging using installed, lockfile-matched tools.
Build context is an allowlist: environment files and local data are never copied.
"""
import hashlib, json, os, pathlib, platform, shutil, subprocess, sys
ROOT=pathlib.Path(__file__).resolve().parents[2]
OUT=ROOT/'build'; SOURCE=OUT/'desktop-source'; APP=OUT/'JARVIS.app'
NODE=pathlib.Path(shutil.which('node')).resolve()
ENV={k:v for k,v in os.environ.items() if k in ('PATH','HOME','TMPDIR','SDKROOT','DEVELOPER_DIR')}
ENV.update(NEXT_TELEMETRY_DISABLED='1',JARVIS_DESKTOP_BUILD='1',NODE_ENV='production',DATABASE_URL='file:./build-only.sqlite')
def run(args,cwd=ROOT): subprocess.run([str(a) for a in args],cwd=cwd,env=ENV,check=True)
def main():
    if platform.system()!='Darwin': raise RuntimeError('Build on macOS with Command Line Tools installed')
    probe=subprocess.run(['/usr/bin/arch','-arm64','/usr/bin/uname','-m'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
    arch='arm64' if probe.returncode==0 and probe.stdout.strip()=='arm64' else platform.machine()
    if arch not in ('arm64','x86_64'): raise RuntimeError('Unsupported Mac architecture')
    run([NODE,'-e',"const [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<16))process.exit(1);require('node:sqlite')"])
    OUT.mkdir(exist_ok=True)
    if '--reuse-web-build' not in sys.argv:
        if SOURCE.exists(): shutil.rmtree(SOURCE)
        SOURCE.mkdir()
        for name in ('app','components','hooks','lib'):
            shutil.copytree(ROOT/name,SOURCE/name)
        for name in ('package.json','package-lock.json','next.config.ts','next-env.d.ts','tsconfig.json','postcss.config.mjs'):
            shutil.copy2(ROOT/name,SOURCE/name)
        # APFS copy-on-write clone; fallback is a regular local copy, never a download/install.
        result=subprocess.run(['/bin/cp','-cR',str(ROOT/'node_modules'),str(SOURCE/'node_modules')],env=ENV,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        if result.returncode: shutil.copytree(ROOT/'node_modules',SOURCE/'node_modules',symlinks=True)
        run([NODE,SOURCE/'node_modules/next/dist/bin/next','build','--webpack'],cwd=SOURCE)
    if APP.exists(): shutil.rmtree(APP)
    contents=APP/'Contents'; resources=contents/'Resources'; backend=resources/'backend'; runtime=resources/'runtime'
    (contents/'MacOS').mkdir(parents=True); runtime.mkdir(parents=True)
    shutil.copytree(SOURCE/'.next/standalone',backend,symlinks=False)
    shutil.copytree(SOURCE/'.next/static',backend/'.next/static')
    (backend/'server.js').unlink(missing_ok=True)
    # Defense in depth: Next's generated fallback environment files are never shipped.
    for p in backend.rglob('*'):
        if p.is_file() and (p.name.startswith('.env') or p.suffix in ('.sqlite','.db') or p.name.endswith(('.sqlite-wal','.sqlite-shm'))): p.unlink()
    for name in ('server.mjs','security.mjs','migrate.mjs'): shutil.copy2(ROOT/'desktop'/name,backend/name)
    shutil.copy2(ROOT/'desktop/Info.plist',contents/'Info.plist')
    runtime_node=NODE
    candidates=[os.environ.get('JARVIS_NODE_RUNTIME',''),str(NODE),'/usr/local/bin/node','/opt/homebrew/bin/node']
    for candidate in candidates:
        if candidate and pathlib.Path(candidate).is_file():
            slices=subprocess.check_output(['/usr/bin/lipo','-archs',candidate],text=True).split()
            if arch in slices:
                runtime_node=pathlib.Path(candidate).resolve(); break
    else: raise RuntimeError('No installed Node runtime supports the current Mac architecture; provide JARVIS_NODE_RUNTIME')
    run(['/usr/bin/arch','-'+arch,runtime_node,'-e',"const [a,b]=process.versions.node.split('.').map(Number);if(a<22||(a===22&&b<16))process.exit(1);if(typeof require('node:sqlite').backup!=='function')process.exit(1)"])
    slices=subprocess.check_output(['/usr/bin/lipo','-archs',str(runtime_node)],text=True).split()
    if len(slices)>1: run(['/usr/bin/lipo',runtime_node,'-thin',arch,'-output',runtime/'node'])
    else: shutil.copy2(runtime_node,runtime/'node')
    (runtime/'node').chmod(0o755)
    links=subprocess.check_output(['/usr/bin/otool','-L',str(runtime/'node')],text=True)
    if any(line.startswith('\t') and not line.strip().startswith(('/usr/lib/','/System/Library/')) for line in links.splitlines()):
        raise RuntimeError('Node has non-system dynamic libraries; bundle a self-contained official Node runtime')
    version=subprocess.check_output([str(runtime_node),'--version'],text=True).strip().lstrip('v')
    license_path=ROOT/'desktop/licenses'/f'Node-{version}.txt'
    if license_path.exists(): shutil.copy2(license_path,runtime/'LICENSE')
    else: raise RuntimeError('Node license missing under desktop/licenses/; provide the official license matching the installed runtime before redistribution')
    cache=OUT/'swift-cache'; cache.mkdir(exist_ok=True)
    swift=['xcrun','swiftc','-swift-version','5','-O','-parse-as-library','-target',f'{arch}-apple-macos14.0','-module-cache-path',cache,'-o',contents/'MacOS/JARVIS']
    run(swift+sorted((ROOT/'desktop/Sources').glob('*.swift')))
    iconset=OUT/'JARVIS.iconset'
    if iconset.exists(): shutil.rmtree(iconset)
    iconset.mkdir()
    run(['xcrun','swiftc','-module-cache-path',cache,ROOT/'desktop/scripts/Icon.swift','-o',OUT/'make-icon'])
    run([OUT/'make-icon',iconset]); run(['/usr/bin/arch','-'+arch,'iconutil','-c','icns',iconset,'-o',resources/'JARVIS.icns'])
    # Ad-hoc local signing establishes integrity; this is NOT Developer ID signing/notarization.
    run(['codesign','--force','--sign','-','--options','runtime','--entitlements',ROOT/'desktop/Node.entitlements',runtime/'node'])
    for p in list(backend.rglob('*.node')) + list(backend.rglob('*.dylib')):
        binary_arches=subprocess.check_output(['/usr/bin/lipo','-archs',str(p)],text=True).split()
        if arch not in binary_arches:
            # Build-only / optional image accelerators are unused by this interface.
            # Never ship an incompatible native module in the ARM64 application.
            p.unlink()
        else: run(['codesign','--force','--sign','-',p])
    run(['codesign','--force','--sign','-','--options','runtime','--entitlements',ROOT/'desktop/App.entitlements',APP])
    run([sys.executable,ROOT/'desktop/scripts/verify-signing.py',APP])
    run([contents/'MacOS/JARVIS','--self-test'])
    run([sys.executable,ROOT/'desktop/scripts/audit.py','--bundle',APP])
    manifest={'architecture':arch,'node':subprocess.check_output([str(runtime_node),'--version'],text=True).strip(),
              'buildNode':subprocess.check_output([str(NODE),'--version'],text=True).strip(),
              'sourceCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
              'sourceMayIncludeUncommittedChanges':bool(subprocess.check_output(['git','status','--porcelain'],cwd=ROOT)),
              'signing':'ad-hoc; not notarized','nodeSHA256':hashlib.sha256((runtime/'node').read_bytes()).hexdigest()}
    (OUT/'desktop-build.json').write_text(json.dumps(manifest,indent=2)+'\n')
    print(f'Built {APP} ({arch}). No source credentials or local data were used in the build.')
if __name__=='__main__': main()
