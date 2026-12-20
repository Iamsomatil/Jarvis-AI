import AVFoundation
import AppKit
import WebKit

@MainActor
final class AssistantWebView: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
  let view: WKWebView
  var origin: URL?
  var status: ((String, Bool) -> Void)?
  var failed: (() -> Void)?
  override init() {
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.mediaTypesRequiringUserActionForPlayback = []
    view = WKWebView(frame: .zero, configuration: config)
    super.init()
    config.userContentController.add(self, name: "jarvisStatus")
    view.navigationDelegate = self
    view.uiDelegate = self
    view.underPageBackgroundColor = NSColor(
      calibratedRed: 0.025, green: 0.035, blue: 0.05, alpha: 1)
  }
  func close() {
    view.stopLoading()
    view.configuration.userContentController.removeScriptMessageHandler(forName: "jarvisStatus")
    view.navigationDelegate = nil
    view.uiDelegate = nil
  }
  func load(origin: URL, token: String) async {
    self.origin = origin
    let cookie = HTTPCookie(properties: [
      .domain: "127.0.0.1", .path: "/", .name: "jarvis_session",
      .value: token, .version: "0", .discard: "TRUE", HTTPCookiePropertyKey("HttpOnly"): "TRUE",
      HTTPCookiePropertyKey("SameSite"): "Strict",
    ])!
    await view.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
    view.load(URLRequest(url: origin))
  }
  func isLocal(_ url: URL?) -> Bool {
    guard let url, let origin else { return false }
    return url.scheme == "http" && url.host == "127.0.0.1" && url.port == origin.port
  }
  func command(_ name: String) {
    guard ["settings", "stop", "mute"].contains(name) else { return }
    let data = try! JSONSerialization.data(withJSONObject: name, options: .fragmentsAllowed)
    let literal = String(data: data, encoding: .utf8)!
    view.evaluateJavaScript(
      "window.dispatchEvent(new CustomEvent('jarvis-desktop-command',{detail:\(literal)}))")
  }
  func userContentController(
    _ userContentController: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    guard message.frameInfo.isMainFrame, isLocal(message.frameInfo.request.url),
      let body = message.body as? [String: Any], let state = body["state"] as? String,
      [
        "INITIALIZING", "STANDBY", "LISTENING", "TRANSCRIBING", "THINKING", "SPEAKING", "EXECUTING",
        "ERROR", "OFFLINE",
      ].contains(state),
      let voice = body["voiceEnabled"] as? Bool
    else { return }
    status?(state, voice)
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    // Never send the session cookie or expose the native status bridge to a remote page.
    decisionHandler(
      isLocal(navigationAction.request.url) && navigationAction.targetFrame?.isMainFrame == true
        ? .allow : .cancel)
  }
  func webView(
    _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
    initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
    decisionHandler: @escaping (WKPermissionDecision) -> Void
  ) {
    guard frame.isMainFrame, isLocal(frame.request.url), origin.host == "127.0.0.1",
      origin.protocol == "http", origin.port == self.origin?.port, type == .microphone
    else {
      decisionHandler(.deny)
      return
    }
    switch AVCaptureDevice.authorizationStatus(for: .audio) {
    case .authorized: decisionHandler(.grant)
    case .notDetermined:
      AVCaptureDevice.requestAccess(for: .audio) { allowed in
        Task { @MainActor in decisionHandler(allowed ? .grant : .deny) }
      }
    default: decisionHandler(.deny)
    }
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { failed?() }
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) { failed?() }
}
