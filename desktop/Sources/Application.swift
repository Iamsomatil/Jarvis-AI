import AppKit
import Darwin
import Foundation
import Security
import SwiftUI

struct StartupView: View {
  let message: String
  let failed: Bool
  let retry: () -> Void
  var body: some View {
    ZStack {
      Color(red: 0.025, green: 0.035, blue: 0.05).ignoresSafeArea()
      VStack(spacing: 22) {
        Image(systemName: "circle.hexagongrid.fill").font(.system(size: 66)).foregroundStyle(.cyan)
        Text("JARVIS").font(.system(size: 26, weight: .light, design: .rounded)).tracking(10)
        if !failed { ProgressView().controlSize(.small) }
        Text(message).font(.system(size: 13)).foregroundStyle(.secondary).multilineTextAlignment(
          .center
        ).frame(maxWidth: 460)
        if failed { Button("Restart JARVIS", action: retry).keyboardShortcut(.defaultAction) }
      }.padding(50)
    }.preferredColorScheme(.dark)
  }
}

@MainActor final class Application: NSObject, NSApplicationDelegate, NSWindowDelegate {
  var window: NSWindow!
  var statusItem: NSStatusItem!
  var muteItem: NSMenuItem!
  var web: AssistantWebView?
  var process: Process?
  var input: FileHandle?
  var output: FileHandle?
  var buffer = Data()
  var sessionToken = ""
  var generation = 0
  var stopping = false
  var quitting = false
  var restarts = 0
  var phase = "INITIALIZING"
  var voiceEnabled = true
  var lastStatus = Date.distantPast
  var timer: Timer?
  var lockFD: Int32 = -1
  let native = NativeTools()
  var support: URL!
  var smoke: URL?
  var smokeRecorded = false
  var healthySince: Date?
  var backendPID: Int32 = 0
  var database: URL {
    if smoke != nil { return support.appendingPathComponent("jarvis.sqlite") }
    let name = UserDefaults.standard.string(forKey: "databaseName") ?? "jarvis.sqlite"
    // No path injection through defaults.
    return support.appendingPathComponent(
      name.hasPrefix("imported-") && name.hasSuffix(".sqlite") && !name.contains("/")
        ? name : "jarvis.sqlite")
  }
  var resources: URL { Bundle.main.resourceURL! }
  func applicationDidFinishLaunching(_ notification: Notification) {
    do {
      if let index = CommandLine.arguments.firstIndex(of: "--smoke-test"),
        CommandLine.arguments.count > index + 1
      {
        let path = CommandLine.arguments[index + 1]
        guard path.hasPrefix("/private/tmp/jarvis-smoke-") else {
          throw DesktopFailure.message("Invalid smoke-test directory.")
        }
        smoke = URL(fileURLWithPath: path, isDirectory: true)
      }
      support =
        smoke
        ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("JARVIS", isDirectory: true)
      try FileManager.default.createDirectory(
        at: support, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
      lockFD = Darwin.open(
        support.appendingPathComponent("desktop.lock").path, O_CREAT | O_RDWR | O_NOFOLLOW, 0o600)
      guard lockFD >= 0, flock(lockFD, LOCK_EX | LOCK_NB) == 0 else {
        for app in NSRunningApplication.runningApplications(
          withBundleIdentifier: "ai.jarvis.desktop")
        where app.processIdentifier != ProcessInfo.processInfo.processIdentifier {
          app.activate(options: [])
        }
        NSApp.terminate(nil)
        return
      }
      // Do not leak the instance lock into Node.
      _ = fcntl(lockFD, F_SETFD, FD_CLOEXEC)
      makeWindow()
      makeMenus()
      showLoading("Starting your personal intelligence…")
      timer = Timer.scheduledTimer(withTimeInterval: 3, repeats: true) { [weak self] _ in
        Task { @MainActor in
          guard let self else { return }
          if self.phase != "INITIALIZING" && Date().timeIntervalSince(self.lastStatus) > 12 {
            self.statusItem.button?.title = "J · Reconnecting"
          }
        }
      }
      if smoke == nil && !UserDefaults.standard.bool(forKey: "desktopSetupComplete") {
        firstLaunch()
      }
      startBackend()
    } catch { showError(error.localizedDescription) }
  }
  func makeWindow() {
    window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1180, height: 820),
      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false
    )
    window.title = "JARVIS"
    window.minSize = NSSize(width: 760, height: 600)
    window.backgroundColor = NSColor(calibratedRed: 0.025, green: 0.035, blue: 0.05, alpha: 1)
    window.collectionBehavior = [.fullScreenPrimary]
    window.isReleasedWhenClosed = false
    window.delegate = self
    window.center()
    if smoke == nil { window.setFrameAutosaveName("JARVISMainWindow") }
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }
  func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
    let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
    i.target = self
    return i
  }
  func makeMenus() {
    let main = NSMenu()
    let appMenu = NSMenu(title: "JARVIS")
    appMenu.addItem(item("Show JARVIS", #selector(showWindow), key: "0"))
    appMenu.addItem(item("JARVIS Settings…", #selector(settings), key: ","))
    appMenu.addItem(item("Desktop Configuration…", #selector(configuration)))
    appMenu.addItem(item("Import Existing JARVIS…", #selector(importProject)))
    appMenu.addItem(item("Restart Backend", #selector(restart)))
    appMenu.addItem(.separator())
    appMenu.addItem(item("Hide JARVIS", #selector(hideWindow), key: "h"))
    appMenu.addItem(item("Quit JARVIS", #selector(quit), key: "q"))
    let appRoot = NSMenuItem()
    appRoot.submenu = appMenu
    main.addItem(appRoot)
    let edit = NSMenu(title: "Edit")
    for (title, action, key) in [
      ("Undo", "undo:", "z"), ("Cut", "cut:", "x"), ("Copy", "copy:", "c"),
      ("Paste", "paste:", "v"), ("Select All", "selectAll:", "a"),
    ] {
      edit.addItem(NSMenuItem(title: title, action: Selector(action), keyEquivalent: key))
    }
    let editRoot = NSMenuItem(title: "Edit", action: nil, keyEquivalent: "")
    editRoot.submenu = edit
    main.addItem(editRoot)
    let control = NSMenu(title: "Assistant")
    control.addItem(item("Mute / Unmute Voice", #selector(mute), key: "m"))
    control.addItem(item("Stop Active Response", #selector(stop), key: "."))
    let controlRoot = NSMenuItem(title: "Assistant", action: nil, keyEquivalent: "")
    controlRoot.submenu = control
    main.addItem(controlRoot)
    let windows = NSMenu(title: "Window")
    windows.addItem(
      NSMenuItem(
        title: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"))
    windows.addItem(
      NSMenuItem(title: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: ""))
    windows.addItem(
      NSMenuItem(
        title: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)),
        keyEquivalent: "f"))
    windows.items.last?.keyEquivalentModifierMask = [.command, .control]
    let windowRoot = NSMenuItem(title: "Window", action: nil, keyEquivalent: "")
    windowRoot.submenu = windows
    main.addItem(windowRoot)
    NSApp.mainMenu = main
    NSApp.windowsMenu = windows
    statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    statusItem.button?.title = "J · Starting"
    let menu = NSMenu()
    menu.addItem(item("Show JARVIS", #selector(showWindow)))
    menu.addItem(item("Hide JARVIS", #selector(hideWindow)))
    muteItem = item("Mute Voice", #selector(mute))
    menu.addItem(muteItem)
    menu.addItem(item("Stop Response", #selector(stop)))
    menu.addItem(item("Settings…", #selector(settings)))
    menu.addItem(.separator())
    menu.addItem(item("Quit JARVIS", #selector(quit)))
    statusItem.menu = menu
  }
  func firstLaunch() {
    let alert = NSAlert()
    alert.messageText = "Welcome to JARVIS for Mac"
    alert.informativeText =
      "Import your existing JARVIS configuration and history, or start with new local data. Import only reads the project you choose, saves supported provider configuration to Keychain, and creates a separate SQLite backup under Application Support. Your original project is preserved."
    alert.addButton(withTitle: "Choose Existing Project…")
    alert.addButton(withTitle: "Start with New Data")
    if alert.runModal() == .alertFirstButtonReturn { _ = importSelectedProject() }
    UserDefaults.standard.set(true, forKey: "desktopSetupComplete")
  }
  @discardableResult func importSelectedProject() -> Bool {
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.message =
      "Choose your existing JARVIS project folder. Nothing is read until you approve the next step."
    guard panel.runModal() == .OK, let source = panel.url else { return false }
    let alert = NSAlert()
    alert.messageText = "Approve configuration and history import?"
    alert.informativeText =
      "JARVIS will read .env.local from the selected folder and save only supported provider fields to Keychain. This replaces the desktop provider configuration if present. It will create an online backup of data/jarvis.sqlite in a new file and switch the desktop to that copy. Existing desktop databases and your source files are kept. Close the web version first to avoid creating two independent conversation histories."
    alert.addButton(withTitle: "Approve Import")
    alert.addButton(withTitle: "Cancel")
    guard alert.runModal() == .alertFirstButtonReturn else { return false }
    let scoped = source.startAccessingSecurityScopedResource()
    defer { if scoped { source.stopAccessingSecurityScopedResource() } }
    do {
      let envURL = source.appendingPathComponent(".env.local")
      let values =
        FileManager.default.fileExists(atPath: envURL.path)
        ? try Configuration.parse(String(contentsOf: envURL, encoding: .utf8)) : [:]
      let db = source.appendingPathComponent("data/jarvis.sqlite")
      let name = "imported-\(UUID().uuidString).sqlite"
      let dest = support.appendingPathComponent(name)
      if FileManager.default.fileExists(atPath: db.path) {
        let migrate = Process()
        migrate.executableURL = resources.appendingPathComponent("runtime/node")
        migrate.arguments = [
          resources.appendingPathComponent("backend/migrate.mjs").path, db.path, dest.path,
        ]
        migrate.environment = ["PATH": "/usr/bin:/bin", "HOME": NSHomeDirectory()]
        migrate.standardOutput = FileHandle.nullDevice
        migrate.standardError = FileHandle.nullDevice
        try migrate.run()
        migrate.waitUntilExit()
        guard migrate.terminationStatus == 0 else {
          throw DesktopFailure.message(
            "History import failed. Your original data and existing desktop database are unchanged."
          )
        }
      }
      if !values.isEmpty { try Configuration.save(values) }
      if FileManager.default.fileExists(atPath: dest.path) {
        UserDefaults.standard.set(name, forKey: "databaseName")
      }
      return true
    } catch {
      showAlert(error.localizedDescription)
      return false
    }
  }
  func showLoading(_ message: String, failed: Bool = false) {
    web?.close()
    web = nil
    guard window != nil else { return }
    window.contentView = NSHostingView(
      rootView: StartupView(
        message: message, failed: failed, retry: { [weak self] in self?.restart() }))
  }
  func showError(_ message: String) {
    phase = "ERROR"
    statusItem?.button?.title = "J · Error"
    showLoading(message, failed: true)
    log("startup-error")
    if let smoke {
      if let data = try? JSONSerialization.data(withJSONObject: ["error": message]) {
        try? data.write(to: smoke.appendingPathComponent("result.json"))
      }
    }
  }
  func showAlert(_ message: String) {
    let a = NSAlert()
    a.messageText = "JARVIS"
    a.informativeText = message
    a.runModal()
  }
  func log(_ event: String) {
    // Only fixed event names, never child output, request content, paths, or configuration.
    let url = support.appendingPathComponent("lifecycle.log")
    if let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > 65536 {
      try? Data().write(to: url)
    }
    if !FileManager.default.fileExists(atPath: url.path) {
      FileManager.default.createFile(
        atPath: url.path, contents: nil, attributes: [.posixPermissions: 0o600])
    }
    if let file = try? FileHandle(forWritingTo: url) {
      _ = try? file.seekToEnd()
      try? file.write(contentsOf: Data("\(Int(Date().timeIntervalSince1970)) \(event)\n".utf8))
      try? file.close()
    }
  }
  func startBackend() {
    guard !quitting, process == nil else { return }
    do {
      generation += 1
      let current = generation
      stopping = false
      phase = "INITIALIZING"
      buffer = Data()
      healthySince = nil
      lastStatus = .distantPast
      statusItem.button?.title = "J · Starting"
      showLoading("Starting your personal intelligence…")
      var random = [UInt8](repeating: 0, count: 32)
      guard SecRandomCopyBytes(kSecRandomDefault, random.count, &random) == errSecSuccess else {
        throw DesktopFailure.message("Could not create a secure desktop session.")
      }
      sessionToken = random.map { String(format: "%02x", $0) }.joined()
      let config = smoke == nil ? try Configuration.load() : [:]
      let p = Process()
      p.executableURL = resources.appendingPathComponent("runtime/node")
      p.arguments = [resources.appendingPathComponent("backend/server.mjs").path]
      p.currentDirectoryURL = support
      p.environment = [
        "PATH": "/usr/bin:/bin", "HOME": NSHomeDirectory(), "TMPDIR": NSTemporaryDirectory(),
        "NODE_ENV": "production", "NEXT_TELEMETRY_DISABLED": "1",
      ]
      let stdin = Pipe()
      let stdout = Pipe()
      p.standardInput = stdin
      p.standardOutput = stdout
      p.standardError = FileHandle.nullDevice
      input = stdin.fileHandleForWriting
      output = stdout.fileHandleForReading
      stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
        let data = handle.availableData
        if data.isEmpty {
          handle.readabilityHandler = nil
          return
        }
        Task { @MainActor in self?.receive(data, generation: current) }
      }
      p.terminationHandler = { [weak self] _ in
        Task { @MainActor in self?.terminated(generation: current) }
      }
      process = p
      try p.run()
      backendPID = p.processIdentifier
      send(["token": sessionToken, "config": config, "database": database.path])
      log("backend-started")
      Task { @MainActor [weak self] in
        try? await Task.sleep(for: .seconds(40))
        guard let self, self.generation == current, self.phase == "INITIALIZING" else { return }
        self.stopBackend()
        self.showError(
          "The backend did not become ready within 40 seconds. Use Restart JARVIS or check Desktop Configuration."
        )
      }
    } catch {
      stopBackend()
      showError(
        "The bundled backend could not start. Check Keychain access and rebuild the app if its resources are missing."
      )
    }
  }
  func send(_ value: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: value) else { return }
    try? input?.write(contentsOf: data + Data([10]))
  }
  func receive(_ data: Data, generation current: Int) {
    guard current == generation else { return }
    buffer.append(data)
    guard buffer.count < 131072 else {
      stopBackend()
      showError("Invalid backend response.")
      return
    }
    while let newline = buffer.firstIndex(of: 10) {
      let line = buffer[..<newline]
      buffer.removeSubrange(...newline)
      guard let msg = try? JSONSerialization.jsonObject(with: line) as? [String: Any],
        let type = msg["type"] as? String
      else { continue }
      if type == "ready", let port = msg["port"] as? Int, (1024...65535).contains(port) {
        Task { @MainActor [weak self] in await self?.backendReady(port: port, generation: current) }
      } else if type == "fatal" {
        stopBackend()
        showError(
          "The local backend could not start. Check Desktop Configuration or rebuild JARVIS.")
      } else if type == "native", let id = msg["id"] as? String, UUID(uuidString: id) != nil,
        let name = msg["name"] as? String, let args = msg["args"] as? [String: Any]
      {
        Task { @MainActor [weak self] in
          guard let self, current == self.generation else { return }
          self.showWindow()
          let result = await self.native.perform(name: name, args: args)
          guard current == self.generation else { return }
          self.send([
            "type": "native_result", "id": id, "ok": result != nil, "target": result ?? "",
          ])
        }
      }
    }
  }
  func backendReady(port: Int, generation current: Int) async {
    let origin = URL(string: "http://127.0.0.1:\(port)/")!
    var request = URLRequest(url: origin.appendingPathComponent("api/health"))
    request.timeoutInterval = 10
    request.setValue("jarvis_session=\(sessionToken)", forHTTPHeaderField: "Cookie")
    do {
      let config = URLSessionConfiguration.ephemeral
      config.httpShouldSetCookies = false
      let session = URLSession(configuration: config)
      defer { session.invalidateAndCancel() }
      let (_, response) = try await session.data(for: request)
      guard current == generation, !stopping else { return }
      guard (response as? HTTPURLResponse)?.statusCode == 200 else {
        throw DesktopFailure.message("Backend health check failed.")
      }
      let w = AssistantWebView()
      w.status = { [weak self] state, voice in
        guard let self else { return }
        self.phase = state
        self.voiceEnabled = voice
        self.lastStatus = Date()
        self.statusItem.button?.title = "J · \(state.capitalized)"
        self.muteItem.title = voice ? "Mute Voice" : "Unmute Voice"
        if state == "STANDBY" {
          if self.healthySince == nil { self.healthySince = Date() }
          if Date().timeIntervalSince(self.healthySince!) > 60 { self.restarts = 0 }
          self.recordSmoke()
        }
      }
      w.failed = { [weak self] in
        self?.stopBackend()
        self?.showError("The interface disconnected. Restart JARVIS to reconnect.")
      }
      web = w
      window.contentView = w.view
      await w.load(origin: origin, token: sessionToken)
      log("backend-healthy")
    } catch {
      guard current == generation else { return }
      stopBackend()
      showError(
        "The backend health check failed. Check Desktop Configuration and try Restart JARVIS.")
    }
  }
  func stopBackend() {
    stopping = true
    generation += 1
    web?.close()
    web = nil
    output?.readabilityHandler = nil
    try? input?.close()
    input = nil
    let child = process
    process = nil
    child?.terminationHandler = nil
    if child?.isRunning == true { child?.terminate() }
    // Reap before restart. EOF also forces Node shutdown if the host exits unexpectedly.
    if let child {
      let deadline = Date().addingTimeInterval(3)
      while child.isRunning && Date() < deadline { Thread.sleep(forTimeInterval: 0.025) }
      if child.isRunning { Darwin.kill(child.processIdentifier, SIGKILL) }
      child.waitUntilExit()
    }
    try? output?.close()
    output = nil
    sessionToken = ""
    log("backend-stopped")
  }
  func terminated(generation current: Int) {
    guard current == generation, !quitting, !stopping else { return }
    log("backend-exited")
    stopBackend()
    if restarts < 2 {
      restarts += 1
      showLoading("Reconnecting to the local backend…")
      Task { @MainActor [weak self] in
        guard let self else { return }
        let expected = self.generation
        try? await Task.sleep(for: .seconds(1))
        if self.generation == expected && !self.quitting { self.startBackend() }
      }
    } else {
      showError("The backend stopped repeatedly. Check configuration, then restart JARVIS.")
    }
  }
  func recordSmoke() {
    guard let smoke, !smokeRecorded, let web else { return }
    smokeRecorded = true
    web.view.evaluateJavaScript(
      "JSON.stringify({title:document.title,hasInterface:!!document.querySelector('[aria-label=\"Message JARVIS\"]'),mediaRecorder:typeof MediaRecorder!=='undefined',getUserMedia:!!navigator.mediaDevices?.getUserMedia,audioContext:typeof AudioContext!=='undefined',state:document.querySelector('[role=status]')?.textContent})"
    ) { [weak self] result, _ in
      guard let text = result as? String else { return }
      try? Data(text.utf8).write(to: smoke.appendingPathComponent("result.json"))
      if let self {
        try? Data(String(self.backendPID).utf8).write(
          to: smoke.appendingPathComponent("backend.pid"))
      }
    }
  }
  @objc func showWindow() {
    window?.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }
  @objc func hideWindow() { window?.orderOut(nil) }
  @objc func settings() {
    showWindow()
    web?.command("settings")
  }
  @objc func mute() { web?.command("mute") }
  @objc func stop() { web?.command("stop") }
  @objc func configuration() {
    guard smoke == nil else { return }
    showWindow()
    do { if try Configuration.edit() { restart() } } catch { showAlert(error.localizedDescription) }
  }
  @objc func importProject() {
    guard smoke == nil else { return }
    showWindow()
    stopBackend()
    _ = importSelectedProject()
    startBackend()
  }
  @objc func restart() {
    stopBackend()
    restarts = 0
    startBackend()
  }
  @objc func quit() { NSApp.terminate(nil) }
  func windowShouldClose(_ sender: NSWindow) -> Bool {
    hideWindow()
    return false
  }
  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool
  {
    showWindow()
    return true
  }
  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    quitting = true
    timer?.invalidate()
    stopBackend()
    if lockFD >= 0 {
      flock(lockFD, LOCK_UN)
      Darwin.close(lockFD)
      lockFD = -1
    }
    return .terminateNow
  }
}

@main struct JARVISMain {
  @MainActor static func main() {
    if CommandLine.arguments.contains("--self-test") {
      do {
        let parsed = try Configuration.parse(
          "XAI_API_KEY='fixture-value'\nNODE_OPTIONS=bad\nFISH_AUDIO_API_KEY=fixture # comment\n")
        precondition(parsed.count == 2 && parsed["XAI_API_KEY"] == "fixture-value")
        do {
          _ = try Configuration.parse("XAI_API_KEY=$SHELL")
          fatalError("Expansion accepted")
        } catch {}
        precondition(NativeTools.valid(name: "open_finder", args: [:]))
        precondition(NativeTools.valid(name: "open_documents", args: [:]))
        precondition(!NativeTools.valid(name: "open_documents", args: ["path": "/"]))
        precondition(
          !NativeTools.valid(name: "launch_application", args: ["bundleId": "com.apple.Terminal"]))
        precondition(
          NativeTools.valid(name: "launch_application", args: ["bundleId": "com.apple.calculator"]))
        print("Swift configuration and native policy checks passed")
        return
      } catch {
        fputs("Swift self-test failed\n", stderr)
        exit(1)
      }
    }
    signal(SIGPIPE, SIG_IGN)
    let app = NSApplication.shared
    app.setActivationPolicy(.regular)
    let delegate = Application()
    app.delegate = delegate
    app.run()
  }
}
