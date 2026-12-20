#!/usr/bin/env python3
"""Verify resource permissions on the actual signed app, not only source plists."""
import pathlib
import plistlib
import re
import subprocess
import sys


def entitlements(executable):
    result = subprocess.run(
        ['codesign', '--display', '--entitlements', ':-', str(executable)],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    return plistlib.loads(result.stdout) if result.stdout.strip() else {}


def verify_bundle(app):
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    host = entitlements(app)
    if host.get('com.apple.security.device.audio-input') is not True:
        raise ValueError('The signed JARVIS host is missing the Audio Input entitlement.')
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    if not str(info.get('NSMicrophoneUsageDescription', '')).strip():
        raise ValueError('The microphone usage description is missing.')
    node = entitlements(app / 'Contents/Resources/runtime/node')
    if node.get('com.apple.security.cs.allow-jit') is not True:
        raise ValueError('The signed Node runtime is missing its JIT entitlement.')
    if node.get('com.apple.security.device.audio-input') is True:
        raise ValueError('Microphone access should belong to the native host, not Node.')
    details = subprocess.run(
        ['codesign', '--display', '--verbose=4', str(app)],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
    )
    flags = re.search(r'\bflags=0x([0-9a-fA-F]+)', details.stderr)
    if not flags or not int(flags.group(1), 16) & 0x10000:
        raise ValueError('The native host must retain hardened runtime signing.')


if __name__ == '__main__':
    try:
        verify_bundle(pathlib.Path(sys.argv[1]))
    except (ValueError, subprocess.CalledProcessError, plistlib.InvalidFileException) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
    print('Signing PASS: host Audio Input, usage description, Node JIT, hardened runtime and bundle integrity.')
