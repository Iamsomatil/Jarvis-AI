# Desktop verification record

Date: December 20, 2026. Target: local Mac, macOS 27.4 (26D5036g), Apple Silicon ARM64. Swift 6.2.4 and Apple Command Line Tools are installed; full Xcode was not required. No development tools or dependencies were installed or upgraded.

## Implementation delivered

- Swift/SwiftUI/AppKit application host and WKWebView preserve the existing interface and services.
- Bundled production Node backend, automatic health check and launch, authenticated dynamic loopback port, ephemeral HttpOnly session cookie, exact navigation/media-origin policy.
- Native window, Dock icon, status item, state heartbeat, menu commands, frame restoration, loading/failure view, restart and quit lifecycle.
- Keychain configuration editor and explicit import approval. SQLite online backup to a separate Application Support database; source files and existing desktop databases remain preserved.
- Desktop-only Finder, allowlisted application launch and Documents tools through the existing confirmation registry and private native IPC. No arbitrary shell, scripts or paths.
- Isolated source build, bundled runtime/license, architecture checks, ad-hoc signatures, secret scans and documentation. The original web app commands and main branch are preserved.

## Automated checks passed

- `npm run typecheck`.
- `npm test`: 43 tests across four files, including native confirmation gating, single-use confirmation, input validation, rejected/invalid native results and absent-host behavior.
- `npm run desktop:test`: four backend-policy/migration tests. Covers cookie/host/origin isolation, startup environment injection rejection, native allowlist rejection, WAL-aware SQLite backup, preservation of messages/preferences/memories/tasks, source availability and refusal to overwrite a destination.
- Production Next.js build and Swift compilation targeting ARM64/macOS 14 minimum. The existing x64 Node 22.22 build environment compiles portable server JavaScript; the installed universal Node 24.13 runtime supplies the ARM64 executable. Optional incompatible image native modules are not shipped. JARVIS does not use Next image optimization.
- Swift configuration parser/native policy self-tests.
- Packaged-backend smoke: authenticated interface and health; unauthenticated, foreign-Origin and invalid-Host requests rejected; local SQLite persistence; native tool IPC with a mock native result; replay rejection; invalid application denial; input-pipe EOF clean shutdown; closed listening port afterward.
- `codesign --verify --deep --strict` before and after the packaged backend runs. Runtime route caches remain in memory to preserve the signed bundle.
- Source/history/bundle scans compare against local credential values and recognizable credential/private-key patterns without displaying matches. These checks detect known patterns; they are not a formal guarantee about every possible secret format.
- `.env.local` integrity compared with the original private fingerprint; it remains unchanged. Environment files, all local data, databases, logs, dependencies/build output and reports remain excluded from Git.

## Native launch observed

The actual `JARVIS.app` was launched through macOS Launch Services (`open` on the bundle), using `--smoke-test` with a private temporary data directory. It did not load Keychain configuration or existing user data. It started its own backend and the real WKWebView reported:

- Page title: `JARVIS — Your personal intelligence`.
- Existing `Message JARVIS` interface control present.
- Assistant state: `Ready when you are`.
- MediaRecorder, getUserMedia and AudioContext APIs present.

The final diagnostic build passed two consecutive Launch Services/WKWebView smoke runs. One earlier run reported a generic startup failure before detailed diagnostics were available; it did not recur in those two runs, so its cause is unconfirmed and startup reliability remains part of user acceptance.

Terminating that isolated native host caused its owned backend process to exit. This verifies parent-death cleanup as distinct from a standalone Node pipe test. It does not substitute for clicking the Quit menu. No external browser or manually managed backend was needed by the app.

## Pending acceptance checks

The desktop connector returned **Computer Use permissions are not granted**. The owner explicitly chose to finish the build and feature-branch push with GUI checks pending. Consequently, the interface's visual appearance, Retina/external display behavior, resize/fullscreen/frame restoration, Dock/menu clicks, native launch/folder approval dialogs and normal Quit/Restart interactions have not been manually verified. The native implementation is compiled, but those interactions require a user acceptance pass.

Physical microphone permission/recording, live Fish transcription, configured intelligence responses, Fish speech synthesis, actual playback/interruption/orb metering, and custom voice quality remain unverified. API availability is not a recording test. Existing provider tests use mocks. No paid provider requests were made.

Real credential migration/Keychain access and real history migration were not performed because they require the owner's explicit import approval. The migration implementation was tested against isolated SQLite fixtures, including WAL contents. Original `.env.local` and real history remain in the existing project.

The build is **ad-hoc signed**, not Developer ID signed or notarized. Gatekeeper distribution approval and cross-Mac/minimum-OS runtime compatibility have not been established. No macOS protection was disabled and no quarantine attributes were removed.

## First user acceptance pass

Open `build/JARVIS.app` from Finder. Choose the existing project and approve import if desired. Check the preserved history, notes, tasks, memories and preferences. Test a short voice turn only when willing to incur provider charges. Exercise menu mute/stop/settings, resize/fullscreen, Finder and Calculator with both confirmation prompts, Documents selection, backend restart, window reopen and Quit. See `desktop/README.md` for detailed setup, security, troubleshooting and signing notes.

## Microphone packaging regression

A user voice-command attempt returned a platform permission error. Inspection of the shipped signature found the hardened-runtime host missing `com.apple.security.device.audio-input`, although the microphone usage description and WKWebView/AVFoundation consent callback were present. Apple requires that entitlement for a hardened-runtime app to record audio. The original package fails the new signed-artifact verifier on that specific omission.

The build now signs the native host with the Audio Input entitlement and invokes `desktop/scripts/verify-signing.py`. Backend/native launch smoke checks also invoke the verifier. The verifier checks actual signed entitlements, the usage description, the hardened-runtime flag, Node's separate JIT entitlement and bundle integrity. The corrected artifact passes; an uncorrected artifact fails. No OS privacy database, consent setting, user configuration or conversation data is changed by this repair.

Physical microphone capture still requires the user's macOS consent and a fresh voice-command test after quitting and reopening the corrected app. No live transcription or paid provider requests were made during the repair.
