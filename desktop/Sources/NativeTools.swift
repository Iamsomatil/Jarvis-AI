import AppKit
import Foundation

@MainActor final class NativeTools {
  static let applications: Set<String> = [
    "com.apple.finder", "com.apple.Safari", "com.apple.TextEdit", "com.apple.calculator",
    "com.apple.Notes",
  ]
  private var executing = false
  func perform(name: String, args: [String: Any]) async -> String? {
    guard !executing else { return nil }
    executing = true
    defer { executing = false }
    guard NativeTools.valid(name: name, args: args) else { return nil }
    if name == "open_documents" {
      let panel = NSOpenPanel()
      panel.message =
        "Authorize your Documents folder for this action. JARVIS will only open the folder; it will not read its files."
      panel.canChooseDirectories = true
      panel.canChooseFiles = false
      panel.allowsMultipleSelection = false
      let documents = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(
        "Documents"
      ).resolvingSymlinksInPath()
      panel.directoryURL = documents
      guard panel.runModal() == .OK, let url = panel.url,
        url.resolvingSymlinksInPath().standardizedFileURL == documents.standardizedFileURL
      else { return nil }
      let scoped = url.startAccessingSecurityScopedResource()
      defer { if scoped { url.stopAccessingSecurityScopedResource() } }
      return NSWorkspace.shared.open(url) ? "Documents" : nil
    }
    let bundle = name == "open_finder" ? "com.apple.finder" : args["bundleId"] as? String ?? ""
    guard let url = NSWorkspace.shared.urlForApplication(withBundleIdentifier: bundle) else {
      return nil
    }
    let alert = NSAlert()
    alert.messageText = "Allow JARVIS to open \(url.deletingPathExtension().lastPathComponent)?"
    alert.informativeText =
      "This is a single application launch. JARVIS will not run shell commands or scripts."
    alert.addButton(withTitle: "Open Application")
    alert.addButton(withTitle: "Cancel")
    guard alert.runModal() == .alertFirstButtonReturn else { return nil }
    return await withCheckedContinuation { continuation in
      NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration()) {
        app, error in
        continuation.resume(returning: error == nil && app != nil ? bundle : nil)
      }
    }
  }
  static func valid(name: String, args: [String: Any]) -> Bool {
    if name == "open_finder" || name == "open_documents" { return args.isEmpty }
    return name == "launch_application" && Set(args.keys) == ["bundleId"]
      && applications.contains(args["bundleId"] as? String ?? "")
  }
}
