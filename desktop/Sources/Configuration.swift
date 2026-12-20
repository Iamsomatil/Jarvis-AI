import AppKit
import Foundation
import Security

enum DesktopFailure: LocalizedError {
  case message(String)
  var errorDescription: String? {
    if case .message(let text) = self { return text }
    return nil
  }
}

struct Configuration {
  static let keys: Set<String> = [
    "XAI_API_KEY", "XAI_MODEL", "XAI_ALLOWED_MODELS", "XAI_BASE_URL",
    "FISH_AUDIO_API_KEY", "FISH_AUDIO_VOICE_REFERENCE_ID", "FISH_AUDIO_TTS_MODEL",
    "FISH_AUDIO_STT_MODEL",
  ]
  static let service = "ai.jarvis.desktop.configuration"
  static var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service, kSecAttrAccount as String: "provider-configuration",
    ]
  }
  static func load() throws -> [String: String] {
    var q = query
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &result)
    if status == errSecItemNotFound { return [:] }
    guard status == errSecSuccess, let data = result as? Data,
      let values = try JSONSerialization.jsonObject(with: data) as? [String: String],
      Set(values.keys).isSubset(of: keys)
    else {
      throw DesktopFailure.message(
        "JARVIS could not read its configuration from Keychain. Unlock your login keychain and retry."
      )
    }
    return values
  }
  static func save(_ values: [String: String]) throws {
    guard Set(values.keys).isSubset(of: keys) else {
      throw DesktopFailure.message("Unsupported configuration field.")
    }
    let data = try JSONSerialization.data(withJSONObject: values)
    let status = SecItemUpdate(
      query as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if status == errSecItemNotFound {
      var q = query
      q[kSecValueData as String] = data
      q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
      guard SecItemAdd(q as CFDictionary, nil) == errSecSuccess else {
        throw DesktopFailure.message("Could not save configuration to Keychain.")
      }
    } else if status != errSecSuccess {
      throw DesktopFailure.message("Could not update Keychain configuration.")
    }
  }
  // A deliberately restricted dotenv parser. No execution, expansion, or arbitrary env injection.
  static func parse(_ text: String) throws -> [String: String] {
    var result: [String: String] = [:]
    for raw in text.components(separatedBy: .newlines) {
      var line = raw.trimmingCharacters(in: .whitespaces)
      if line.isEmpty || line.hasPrefix("#") { continue }
      if line.hasPrefix("export ") { line = String(line.dropFirst(7)) }
      guard let equal = line.firstIndex(of: "=") else { continue }
      let key = String(line[..<equal]).trimmingCharacters(in: .whitespaces)
      guard keys.contains(key) else { continue }
      var value = String(line[line.index(after: equal)...]).trimmingCharacters(in: .whitespaces)
      if value.hasPrefix("\"") || value.hasPrefix("'") {
        let quote = value.first!
        guard let last = value.dropFirst().firstIndex(of: quote),
          value[value.index(after: last)...].trimmingCharacters(in: .whitespaces).isEmpty
            || value[value.index(after: last)...].trimmingCharacters(in: .whitespaces).hasPrefix(
              "#")
        else {
          throw DesktopFailure.message(
            "The selected configuration uses unsupported multiline or escaped quoting. Use Desktop Configuration instead."
          )
        }
        value = String(value[value.index(after: value.startIndex)..<last])
      } else if let comment = value.range(of: " #") {
        value = String(value[..<comment.lowerBound]).trimmingCharacters(in: .whitespaces)
      }
      guard !value.contains("\\"), !value.contains("$"), value.utf8.count <= 8192 else {
        throw DesktopFailure.message(
          "Configuration expansion is not supported. Use Desktop Configuration to enter the literal values."
        )
      }
      result[key] = value
    }
    return result
  }
  @MainActor static func edit() throws -> Bool {
    let existing = try load()
    let alert = NSAlert()
    alert.messageText = "Desktop Configuration"
    alert.informativeText =
      "Credentials are stored in your macOS login Keychain, never in JARVIS.app. Saving restarts the local backend. No provider request is made here."
    alert.addButton(withTitle: "Save to Keychain")
    alert.addButton(withTitle: "Cancel")
    let fields = keys.sorted()
    let form = NSStackView()
    form.orientation = .vertical
    form.alignment = .leading
    form.spacing = 7
    var inputs: [String: NSTextField] = [:]
    for key in fields {
      let label = NSTextField(labelWithString: key)
      label.font = .systemFont(ofSize: 10)
      let input: NSTextField = key.hasSuffix("API_KEY") ? NSSecureTextField() : NSTextField()
      input.stringValue = existing[key] ?? ""
      input.widthAnchor.constraint(equalToConstant: 430).isActive = true
      form.addArrangedSubview(label)
      form.addArrangedSubview(input)
      inputs[key] = input
    }
    alert.accessoryView = form
    guard alert.runModal() == .alertFirstButtonReturn else { return false }
    let values = inputs.mapValues { $0.stringValue.trimmingCharacters(in: .whitespacesAndNewlines) }
    guard
      values.values.allSatisfy({
        !$0.contains("\n") && !$0.contains("\r") && !$0.contains("\0") && $0.utf8.count <= 8192
      })
    else {
      throw DesktopFailure.message("Configuration fields must each be a single line.")
    }
    try save(values.filter { !$0.value.isEmpty })
    return true
  }
}
