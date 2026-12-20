# JARVIS for macOS

The native Swift/SwiftUI/AppKit host preserves the existing Next.js interface and its OpenAI-SDK/xAI intelligence client, Fish Audio services, SQLite history, memory, notes, tasks and preferences. It starts and owns a bundled production Node backend; users do not need Node, npm, Terminal, or a browser to run the built app.

## Build and open

On the development Mac, install dependencies with the project's existing lockfile (`npm ci`) if needed. The build uses an already-installed compatible Node runtime and never downloads or installs tools. It probes the native hardware architecture even when npm runs under Rosetta, checks the selected runtime slices, and can select an installed universal runtime when the shell default is Intel-only. Set `JARVIS_NODE_RUNTIME` to an explicit compatible binary when needed. Requirements: macOS 14+, matching Apple Silicon/Intel Node 22.16+ with `node:sqlite`, Python 3, and Apple Command Line Tools (`xcode-select --install`, only if missing). Full Xcode is not required. Do not install missing tools without the owner's approval.

```sh
npm run typecheck
npm test
npm run desktop:test
npm run desktop:build
```

The output is `build/JARVIS.app`. In Finder, open the project's `build` folder and double-click **JARVIS.app**. You may drag it into your user Applications folder. Keep the app bundle intact: it includes its own Node runtime and production files. Run only one installed copy at a time. The normal web app remains available via its original npm commands.

The build is for the current Mac architecture, not a universal distribution. It records architecture, Node version/hash, and source revision in `build/desktop-build.json`. The production JavaScript can be built with the existing Intel Node/dependencies while the host and bundled runtime target ARM64; unused incompatible optional image accelerators are excluded. The existing interface does not use Next image optimization. It requires the matching Node distribution license in `desktop/licenses/Node-<version>.txt`; for a different Node version obtain that official release's license before packaging. Node's non-system dynamic dependencies cause the build to fail rather than producing a broken bundle.

## First launch and migration

1. Choose **Choose Existing Project…** on first launch, or use **JARVIS → Import Existing JARVIS…** later.
2. Select the existing project folder (normally `~/Desktop/jarvis`). Approve the native import prompt only if you want its configuration and data migrated.
3. Supported fields from `.env.local` are saved as one generic-password item in your login Keychain, service `ai.jarvis.desktop.configuration`. Configuration is never printed or added to the app bundle. Your source environment file is unchanged.
4. A SQLite online backup of `data/jarvis.sqlite` includes committed WAL data and all tables. The copy uses a new `imported-<UUID>.sqlite` filename. Existing desktop databases and the original database remain intact; migration never merges, overwrites, or deletes them.
5. The app switches to the imported copy and restarts its backend. The web version and desktop copy subsequently have independent histories. Close the web version before migrating if you want a clear cutover.

The import supports ordinary single-line dotenv values, single/double quotes and inline comments. Shell expansion, escape processing and multiline values are rejected rather than silently changing credentials. Unsupported fields (including `NODE_OPTIONS`, arbitrary paths and execution settings) are not imported. This project currently uses xAI/Grok through the OpenAI SDK; it does not add a new OpenAI provider or change provider/model selection.

Alternatively, start with new data and use **JARVIS → Desktop Configuration…** to enter keys and voice/model settings. API keys use secure text fields. Saving uses Keychain and restarts the backend. macOS may request permission to access JARVIS's Keychain item after rebuilding or moving an ad-hoc-signed app. Desktop Configuration does not contact any provider.

Data is stored in `~/Library/Application Support/JARVIS/`, with private directory/database permissions. `desktop.lock` prevents duplicate managed hosts. Window geometry and the active database filename live in the app's macOS defaults domain. Keychain stores configuration; the database stores the existing preferences/voice toggle, notes, conversations, tasks and memories. The fixed-event-only `lifecycle.log` is bounded to approximately 64 KB. Backend/provider output is discarded, not logged.

## Window, menus and voice

The window resizes, supports native fullscreen/minimize/zoom, restores its frame, and uses the existing Retina-rendered web interface. Closing the window hides it; the Dock icon or status menu reopens it. **Quit JARVIS** ends the app and its backend. **Restart Backend** safely replaces the owned process.

The status item follows the interface's actual assistant state and voice setting through a restricted main-frame status message. If status heartbeats stop it shows Reconnecting rather than a stale success state. Use its menu to show/hide, mute/unmute, stop a response, open settings, or quit. Assistant settings and Desktop Configuration are separate: the latter manages provider credentials in Keychain.

The first voice command requests macOS microphone access through AVFoundation and WKWebView. Only microphone capture from the authenticated main-frame loopback origin is admitted; camera capture is denied. Denied permissions can be changed in **System Settings → Privacy & Security → Microphone**. Existing MediaRecorder recording, AudioContext metering, Fish transcription, queued speech playback and interruption remain in place. Physical microphone/audio and live account/voice compatibility require the acceptance checks below; API availability alone does not establish recording reliability.

## Security and native tools

The backend binds port `0` on `127.0.0.1`; macOS assigns a free port. Every HTTP request, including static assets and health checks, requires a random per-launch 256-bit session value in an HttpOnly cookie. Host and Origin are checked; cross-site requests and WebSocket upgrades are rejected. The cookie jar is ephemeral. Top-level navigation is restricted to the exact local origin. Provider configuration and native results travel through inherited private pipes, not public listeners, files, URLs or command-line arguments. Closing the input pipe shuts down Node after host termination.

These measures isolate normal local clients and web origins. They do not protect against a malicious process with debugging privileges over the same macOS account, a compromised dependency, or compromised operating system. This direct-distribution host is not an App Sandbox target and has the current user's ordinary privileges; it does not request Accessibility or Apple Events permissions.

The existing structured tool system now offers three desktop-only tools:

| Tool | Input | Policy |
| --- | --- | --- |
| `open_finder` | `{}` | In-app confirmation and native launch approval |
| `launch_application` | `{ "bundleId": "com.apple.calculator" }` | Only Finder, Safari, TextEdit, Calculator or Notes; in-app confirmation and native launch approval |
| `open_documents` | `{}` | In-app confirmation and an NSOpenPanel selecting the user's actual Documents folder |

Inputs are validated in TypeScript, Node and Swift. Native execution uses NSWorkspace and returns success only from its verified result. Confirmation records expire and are consumed once. Only one native action can run at a time. No file search, active-app monitoring or workflow execution is enabled in this phase; future tools must extend the explicit registry and authorization policy. No arbitrary paths, command strings, shell execution, AppleScript, or model-supplied executable arguments are accepted.

## Signing and distribution

The local build applies **ad-hoc signatures** and verifies bundle integrity and the actual signed entitlements. The native host includes `com.apple.security.device.audio-input` for microphone access under the hardened runtime; Node retains its separate JIT entitlement. The host still requests macOS microphone consent before recording. This is not Developer ID signing, notarization, or a Gatekeeper distribution approval. It does not disable Gatekeeper, remove quarantine, or grant privacy permissions. Locally produced builds may run on the building Mac; external distribution normally needs an Apple Developer ID Application certificate, stable team identity, appropriate hardened-runtime entitlements for Node's JIT, and notarization/stapling using Apple's tools. Re-sign nested native modules and Node first, then the outer app, verify with `codesign --verify --deep --strict`, submit with `xcrun notarytool`, and staple only after a successful notarization. Do not claim notarization without checking its actual result. Signing/notarization credentials must remain outside Git and the bundle.

## Troubleshooting

- **Startup fails:** open Desktop Configuration and check supported model names, valid HTTPS base URL, voice ID and Keychain availability. Restart the backend. The loading screen reports startup/health failures without exposing provider output.
- **Repeated crashes:** two automatic restarts are allowed before showing an error. Use Restart JARVIS after correcting configuration. Process exits, pipe EOF and quit are handled; graceful shutdown has a bounded forced-termination fallback for the owned child only.
- **Keychain access denied:** unlock the login keychain; approve access only for your expected local JARVIS build. An ad-hoc rebuild can change the app's identity. Stable Developer ID signing is the distribution solution.
- **Native tool declined:** try again and approve both the in-app confirmation and native prompt. Documents must be selected explicitly, not an arbitrary folder. An uninstalled allowlisted application returns failure.
- **Import fails:** the source and existing destination remain preserved. Inspect a copy of the database with SQLite integrity tools. A custom source `DATABASE_URL` is not automatically followed: this importer uses only the selected project's `data/jarvis.sqlite`.
- **Microphone permission denied:** allow **JARVIS** in System Settings → Privacy & Security → Microphone, then quit and reopen JARVIS. Permissions granted to ChatGPT or Codex Computer Use do not grant JARVIS microphone access. `python3 desktop/scripts/verify-signing.py build/JARVIS.app` checks the host Audio Input entitlement, usage description, runtime protection, Node JIT entitlement and bundle integrity without recording audio.
- **No microphone entry:** launch the app bundle from Finder and start a voice command. Running a bare executable can affect macOS permission attribution. Check the Microphone privacy pane.
- **Rebuild fails:** ensure `npm ci` has installed the lockfile's tools; the build uses an isolated copy and `--webpack` to avoid dependence on a separate development server. It does not alter `.env.local` or the web app's `.next/` directory.

## Verification

```sh
npm run desktop:test
npm test
npm run typecheck
python3 desktop/scripts/smoke.py
npm run desktop:gui-test
npm run desktop:audit
python3 desktop/scripts/audit.py --bundle build/JARVIS.app
```

The smoke runner (after building) starts the real packaged backend in an isolated temporary directory and verifies session isolation, dynamic ports, interface/health, SQLite API persistence, structured native requests and pipe-death cleanup without calling providers. Native GUI verification is recorded separately in `docs/DESKTOP-VERIFICATION.md`.

Before claiming full user acceptance, verify with your own approval: Keychain import of real configuration; old history/memory/notes/tasks/preferences in the desktop; a physical microphone recording; Fish transcription; configured Grok/OpenAI-SDK streaming; Fish synthesis/playback; interruption and orb metering; native app/folder approvals; and restart/quit. Live provider calls can incur charges and are never made by automated tests. Signing/notarization and cross-Mac compatibility are separate release checks.
