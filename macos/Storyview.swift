// Storyview as a Mac app: a Dock icon and a window on the app at 127.0.0.1:3000. Pages of Storyview open in the
// window, every other link in the default browser. When no server answers, the app starts `scripts/app.sh` of the
// checkout that built it, and stops it on quit. `scripts/mac.sh` builds it.
import AppKit
import UserNotifications
import WebKit

// A web view that remembers its last mouse-down, which a window drag starts from.
final class WebView: WKWebView {
  var down: NSEvent?

  override func mouseDown(with event: NSEvent) {
    down = event
    super.mouseDown(with: event)
  }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler,
  UNUserNotificationCenterDelegate
{
  let address = URL(string: "http://127.0.0.1:3000/")!
  var window: NSWindow?
  var web: WebView?
  // The last page of Storyview asked for, for Reload after a page that failed.
  lazy var shown = address
  // The process group of the server this app started, or 0.
  var server: pid_t = 0
  var starting = false
  let log = NSString(string: "~/.storyview/app.log").expandingTildeInPath

  func applicationDidFinishLaunching(_ notification: Notification) {
    // No title bar: the page fills the window, and the window buttons sit over its top strip.
    let window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
      styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
      backing: .buffered,
      defer: false
    )
    self.window = window
    window.title = "Storyview"
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.backgroundColor = NSColor(red: 0x0f / 255, green: 0x0f / 255, blue: 0x10 / 255, alpha: 1)
    let configuration = WKWebViewConfiguration()
    configuration.userContentController.addUserScript(titlebar(height: window.frame.height - window.contentLayoutRect.height))
    configuration.userContentController.add(self, name: "titlebar")
    // WebKit has the Notification API but denies every request, with no prompt. Without it the page says so, and
    // leaves out its "notify me in this browser" row. The app posts the server's notifications of macOS instead.
    configuration.userContentController.addUserScript(
      WKUserScript(source: "delete window.Notification", injectionTime: .atDocumentStart, forMainFrameOnly: false))
    let web = WebView(frame: .zero, configuration: configuration)
    self.web = web
    web.navigationDelegate = self
    web.uiDelegate = self
    window.isReleasedWhenClosed = false
    window.contentView = web
    window.center()
    window.setFrameAutosaveName("Storyview")
    NSApp.mainMenu = menus()
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, error in
      if !granted { NSLog("Storyview may not post notifications: \(String(describing: error))") }
    }
    start()
  }

  // While the app runs, the server hands it each notification as a file, `open -g -b io.storyview.app <file>`:
  // title, text and the page of the pull request, one per line. Only its own files, which it then deletes.
  func application(_ application: NSApplication, open urls: [URL]) {
    let folder = NSString(string: "~/.storyview").expandingTildeInPath
    for file in urls
    where file.deletingLastPathComponent().path == folder && file.lastPathComponent.hasPrefix("notice-") {
      let lines = ((try? String(contentsOf: file, encoding: .utf8)) ?? "").components(separatedBy: "\n")
      try? FileManager.default.removeItem(at: file)
      guard lines.count >= 3 else { continue }
      let content = UNMutableNotificationContent()
      content.title = "Storyview"
      content.subtitle = lines[1]
      content.body = lines[0]
      content.sound = .default
      content.userInfo = ["path": lines[2]]
      UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    }
  }

  // Shown with the window in front too.
  func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async
    -> UNNotificationPresentationOptions
  {
    [.banner, .list, .sound]
  }

  // A click opens the pull request's page in the window. The path came through a file, so only a page of Storyview.
  func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
    window?.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
    guard let path = response.notification.request.content.userInfo["path"] as? String, path.hasPrefix("/pulls/"),
      let url = URL(string: path, relativeTo: address)?.absoluteURL, ours(url)
    else { return }
    shown = url
    if !starting { web?.load(URLRequest(url: url)) }
  }

  // WebKit has no drag regions. So the page's top strip, the height of the title bar, tells the app when it is pressed
  // where there is no control, and the app moves or zooms the window. `--titlebar` lets the page keep clear of it.
  func titlebar(height: CGFloat) -> WKUserScript {
    let source = """
      document.documentElement.style.setProperty("--titlebar", "\(Int(height))px");
      addEventListener("mousedown", (event) => {
        if (event.button !== 0 || event.clientY >= \(Int(height))) return;
        if (event.target.closest?.("a, button, input, textarea, select, label, [role], [tabindex], [contenteditable]")) return;
        event.preventDefault();
        webkit.messageHandlers.titlebar.postMessage(event.detail === 2 ? "zoom" : "drag");
      }, true);
      """
    return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
  }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    if message.body as? String == "zoom" { return window?.zoom(nil) ?? () }
    if let down = web?.down { window?.performDrag(with: down) }
  }

  func start() {
    show(html: page("Starting Storyview", "<p>The first start builds the app and takes a minute or two.</p>"))
    starting = true
    Task {
      defer { starting = false }
      if await answers() { web?.load(URLRequest(url: shown)); return }
      do {
        let root = Bundle.main.object(forInfoDictionaryKey: "StoryviewRoot") as? String ?? ""
        try FileManager.default.createDirectory(
          atPath: (log as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
        server = try spawnServer(root: root, log: log)
      } catch {
        show(html: page("Storyview did not start", "<p>\(escape(String(describing: error)))</p>"))
        return
      }
      while true {
        try? await Task.sleep(for: .seconds(1))
        var status: Int32 = 0
        if waitpid(server, &status, WNOHANG) == server {
          kill(-server, SIGTERM)
          server = 0
          let lines = (try? String(contentsOfFile: log, encoding: .utf8))?.split(separator: "\n", omittingEmptySubsequences: false).suffix(40)
          show(html: page(
            "Storyview did not start",
            "<pre>\(escape(lines?.joined(separator: "\n") ?? ""))</pre><p>The whole log is in \(escape(log)).</p>"))
          return
        }
        if await answers() { web?.load(URLRequest(url: shown)); return }
      }
    }
  }

  // Any answer of HTTP within a second: the server is up.
  func answers() async -> Bool {
    var request = URLRequest(url: address)
    request.timeoutInterval = 1
    return (try? await URLSession.shared.data(for: request))?.1 is HTTPURLResponse
  }

  // `scripts/app.sh` through an interactive login shell, which gets the PATH of a terminal, in a process group of
  // its own: a signal to the group reaches npm, `next build` and `next start` under it. The checkout goes in as an
  // argument, never into the script, and the shell goes there after its startup files, which may change directory.
  // Node uses its own certificates: with NODE_USE_SYSTEM_CA, which an app opened from some terminals inherits, Node 22
  // fails to verify GitHub (UNABLE_TO_GET_ISSUER_CERT).
  // A watcher in the group stops it when the app is gone without a quit, after a crash or a Force Quit.
  func spawnServer(root: String, log: String) throws -> pid_t {
    var actions: posix_spawn_file_actions_t?
    posix_spawn_file_actions_init(&actions)
    defer { posix_spawn_file_actions_destroy(&actions) }
    posix_spawn_file_actions_addopen(&actions, 0, "/dev/null", O_RDONLY, 0)
    posix_spawn_file_actions_addopen(&actions, 1, log, O_WRONLY | O_CREAT | O_APPEND, 0o644)
    posix_spawn_file_actions_adddup2(&actions, 1, 2)
    var attributes: posix_spawnattr_t?
    posix_spawnattr_init(&attributes)
    defer { posix_spawnattr_destroy(&attributes) }
    // New session detaches from any controlling terminal (no SIGTTOU when started from a shell) and creates its own process group.
    posix_spawnattr_setflags(&attributes, Int16(POSIX_SPAWN_SETSID))
    let argv: [String] = [
      "/bin/zsh", "-ilc",
      #"""
      cd -- "$1" && unset NODE_USE_SYSTEM_CA || exit
      set +m
      app=$PPID group=$$
      { while kill -0 $app 2>/dev/null; do sleep 2; done; kill -TERM -$group; } &
      exec sh scripts/app.sh
      """#,
      "zsh", root,
    ]
    let arguments: [UnsafeMutablePointer<CChar>?] = argv.map { strdup($0) } + [nil]
    defer { arguments.forEach { free($0) } }
    var pid: pid_t = 0
    let status = posix_spawn(&pid, "/bin/zsh", &actions, &attributes, arguments, environ)
    guard status == 0 else { throw POSIXError(POSIXErrorCode(rawValue: status) ?? .EPERM) }
    return pid
  }

  // SIGTERM to the group, up to 5 seconds for npm to stop, then SIGKILL to whatever of the group is left.
  func stopServer() {
    guard server > 0 else { return }
    kill(-server, SIGTERM)
    var status: Int32 = 0
    for _ in 0..<50 {
      let waited = waitpid(server, &status, WNOHANG)
      if waited == server || waited == -1 { break }
      usleep(100_000)
    }
    kill(-server, SIGKILL)
    server = 0
  }

  func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
    stopServer()
    return .terminateNow
  }

  func escape(_ text: String) -> String {
    text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
      .replacingOccurrences(of: ">", with: "&gt;")
  }

  // A page of the app's own, in the colours of Storyview.
  func page(_ title: String, _ body: String) -> String {
    """
    <!doctype html><meta charset="utf-8"><style>
    body { background: #0f0f10; color: #f7f7f8; font: 15px -apple-system, sans-serif; margin: 15vh auto; max-width: 720px; padding: 0 24px }
    h1 { font-size: 28px; font-weight: 500 } p { color: #a1a1a6 } pre { white-space: pre-wrap; font-size: 12px; color: #a1a1a6 }
    </style><h1>\(escape(title))</h1>\(body)
    """
  }

  func show(html: String) {
    web?.loadHTMLString(html, baseURL: nil)
  }

  // Closing the window keeps the app, and the server, on. The Dock icon opens it again.
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

  func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
    window?.makeKeyAndOrderFront(nil)
    return true
  }

  private func ours(_ url: URL) -> Bool {
    url.scheme == "about" || (url.scheme == address.scheme && url.host == address.host && url.port == address.port)
  }

  private func openExternal(_ url: URL) {
    guard ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") else { return }
    NSWorkspace.shared.open(url)
  }

  func webView(
    _ webView: WKWebView,
    decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    // Frames inside a page load as they are.
    guard action.targetFrame?.isMainFrame == true, let url = action.request.url, !ours(url) else {
      if action.targetFrame?.isMainFrame == true, let url = action.request.url, url.host == address.host { shown = url }
      return decisionHandler(.allow)
    }
    openExternal(url)
    decisionHandler(.cancel)
  }

  // A link with target="_blank", or window.open: the browser.
  func webView(
    _ webView: WKWebView,
    createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction,
    windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url { openExternal(url) }
    return nil
  }

  // A page of Storyview that did not load, for example after the server stopped.
  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    if (error as NSError).code == NSURLErrorCancelled { return }
    show(html: page("Storyview does not answer", "<p>Nothing answers at \(escape(shown.absoluteString)). Press ⌘R to try again.</p>"))
  }

  @objc func reload(_ sender: Any?) {
    if starting { return }
    if let url = web?.url, url.scheme == address.scheme, url.host == address.host, url.port == address.port {
      shown = url
      web?.reload()
    } else {
      web?.load(URLRequest(url: shown))
    }
  }

  private func menus() -> NSMenu {
    let bar = NSMenu()
    func item(_ title: String, _ action: Selector?, _ key: String = "", _ mask: NSEvent.ModifierFlags = .command) -> NSMenuItem {
      let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
      item.keyEquivalentModifierMask = mask
      return item
    }
    func menu(_ title: String, _ items: [NSMenuItem]) -> NSMenu {
      let menu = NSMenu(title: title)
      items.forEach(menu.addItem)
      let holder = NSMenuItem()
      holder.submenu = menu
      bar.addItem(holder)
      return menu
    }
    _ = menu("Storyview", [
      item("About Storyview", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
      .separator(),
      item("Hide Storyview", #selector(NSApplication.hide(_:)), "h"),
      .separator(),
      item("Quit Storyview", #selector(NSApplication.terminate(_:)), "q"),
    ])
    // Through the first responder, so text fields in the page take the keys.
    _ = menu("Edit", [
      item("Undo", Selector(("undo:")), "z"),
      item("Redo", Selector(("redo:")), "z", [.command, .shift]),
      .separator(),
      item("Cut", #selector(NSText.cut(_:)), "x"),
      item("Copy", #selector(NSText.copy(_:)), "c"),
      item("Paste", #selector(NSText.paste(_:)), "v"),
      item("Select All", #selector(NSText.selectAll(_:)), "a"),
    ])
    let reload = item("Reload", #selector(reload(_:)), "r")
    reload.target = self
    _ = menu("View", [reload])
    NSApp.windowsMenu = menu("Window", [
      item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
      item("Close", #selector(NSWindow.performClose(_:)), "w"),
    ])
    return bar
  }
}

// Top-level code runs on the main thread.
MainActor.assumeIsolated {
  let app = NSApplication.shared
  let delegate = AppDelegate()
  app.delegate = delegate
  // Before launch ends, so the click on a notification that launched the app reaches it.
  UNUserNotificationCenter.current().delegate = delegate
  app.setActivationPolicy(.regular)
  app.run()
}
