// 静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）で、ページを画像にするプログラム。
// アプリ（Tauri）が使うのと同じ、macOS に入っている WebKit（WKWebView）でページを開く。ウィンドウは出さない。
// capture.ts がコンパイルして起動する。
//
// 使い方: capture <幅> <高さ> <同時に開く数> <1 ページの時間の上限（秒）>
// 標準入力の 1 行が 1 つの依頼（JSON。{ id, url, output }）で、終わった順に、標準出力に 1 行ずつ結果を返す
// （JSON。{ id, saved, page, error }）。標準入力が閉じて、依頼がすべて終わったら終わる。
//
// ページは、表示が終わると window.progrustStill.done を呼ぶ（page.tsx）。page は、その結果
// （{ failure, consoleErrors, value }）。
// output が null の依頼と、ページが表示に失敗した（結果に failure がある）依頼では、画像を保存しない。
import AppKit
import WebKit

// ページのどのコードよりも先に動かす。ページの結果を待つ Promise を作り、例外と、console のエラーを集める。
// 例外は、表示の失敗とする。読み込めなかったファイル（画像など）は、WebKit の console には出るが、
// console.error は呼ばれないので、ここで console のエラーに加える。
let setup = """
  window.progrustStill = (() => {
    const text = (e) => (e instanceof Error ? e.message : String(e));
    // 要素は、文言か、文言になる Promise。
    const consoleErrors = [];
    let finish;
    const result = new Promise((resolve) => { finish = resolve; });
    const done = (failure, value) => finish(Promise.all(consoleErrors).then((errors) => ({
      failure: failure === null ? null : text(failure), consoleErrors: errors, value,
    })));
    const original = console.error;
    console.error = (...args) => {
      consoleErrors.push(args.map(text).join(" "));
      original.apply(console, args);
    };
    window.addEventListener("error", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) {
        done(event.error ?? event.message, null);
        return;
      }
      const url = target.getAttribute("src") ?? target.getAttribute("href") ?? "";
      if (target instanceof HTMLScriptElement) {
        done(`ファイルを読み込めない: ${url}`, null);
        return;
      }
      // 要素の error からは応答の状態コードが分からないので、読み直して調べる。
      consoleErrors.push(fetch(url, { method: "HEAD" }).then(
        ({ status }) => `ファイルを読み込めない: ${url}（${status}）`,
        () => `ファイルを読み込めない: ${url}`));
    }, true);
    window.addEventListener("unhandledrejection", (event) => done(event.reason, null));
    return { result, done, consoleErrors };
  })();
  """

struct Request: Decodable {
  let id: Int
  let url: String
  let output: String?
}

func reply(_ id: Int, saved: Bool = false, page: Any? = nil, error: String? = nil) {
  let result: [String: Any] = [
    "id": id, "saved": saved, "page": page ?? NSNull(), "error": error ?? NSNull(),
  ]
  // JSON にできない値がページから届くことはない（page.tsx が JSON の形で返す）。
  let data = try! JSONSerialization.data(withJSONObject: result)
  FileHandle.standardOutput.write(data + Data("\n".utf8))
}

@MainActor
final class Capturer: NSObject, WKNavigationDelegate {
  let width: Int
  let height: Int
  let timeout: Double
  let dataStore: WKWebsiteDataStore
  var navigation: CheckedContinuation<Void, Error>?

  init(width: Int, height: Int, timeout: Double, dataStore: WKWebsiteDataStore) {
    self.width = width
    self.height = height
    self.timeout = timeout
    self.dataStore = dataStore
  }

  struct Failure: LocalizedError {
    let errorDescription: String?
  }

  func webView(_ webView: WKWebView, didFinish _: WKNavigation!) {
    finish(nil)
  }
  func webView(_ webView: WKWebView, didFail _: WKNavigation!, withError error: Error) {
    finish(error)
  }
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError error: Error
  ) {
    finish(error)
  }
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    finish(Failure(errorDescription: "WebKit のページのプロセスが終わった"))
  }
  private func finish(_ error: Error?) {
    guard let waiting = navigation else { return }
    navigation = nil
    if let error { waiting.resume(throwing: error) } else { waiting.resume() }
  }

  func handle(_ request: Request) async {
    // 前のページの状態が残らないように、依頼ごとに新しく開く。
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = dataStore
    configuration.userContentController.addUserScript(
      WKUserScript(source: setup, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    let view = WKWebView(
      frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: configuration)
    view.navigationDelegate = self
    // 時間の上限を過ぎたら、読み込みの待ちも、ページの中の待ちも終わらせる。
    let limit = Task { @MainActor in
      try await Task.sleep(for: .seconds(timeout))
      view.stopLoading()
      finish(Failure(errorDescription: "\(Int(timeout)) 秒たっても、ページを開けない"))
    }
    defer { limit.cancel() }
    do {
      try await withCheckedThrowingContinuation { continuation in
        navigation = continuation
        view.load(URLRequest(url: URL(string: request.url)!))
      }
      let page = try await view.callAsyncJavaScript(
        """
        const late = new Promise((_, reject) => setTimeout(
          () => reject(new Error(`${seconds} 秒たっても、表示が終わらない`)), seconds * 1000));
        return await Promise.race([window.progrustStill.result, late]);
        """, arguments: ["seconds": timeout], in: nil, contentWorld: .page)
      guard let output = request.output,
        (page as? [String: Any])?["failure"] is NSNull
      else {
        reply(request.id, page: page)
        return
      }
      let snapshot = WKSnapshotConfiguration()
      snapshot.afterScreenUpdates = true
      let image = try await view.takeSnapshot(configuration: snapshot)
      try png(image).write(to: URL(fileURLWithPath: output))
      reply(request.id, saved: true, page: page)
    } catch {
      let detail = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String
      reply(request.id, error: detail ?? error.localizedDescription)
    }
  }

  // 画面の解像度と色の設定によらず、いつも同じ大きさ（1 点 = 1 画素）と sRGB の色にする。
  private func png(_ image: NSImage) throws -> Data {
    guard let source = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
      let context = CGContext(
        data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
    else { throw Failure(errorDescription: "画像を作れない") }
    context.interpolationQuality = .high
    context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
    guard let result = context.makeImage(),
      let data = NSBitmapImageRep(cgImage: result).representation(using: .png, properties: [:])
    else { throw Failure(errorDescription: "画像を PNG にできない") }
    return data
  }
}

let arguments = CommandLine.arguments.dropFirst().compactMap { Int($0) }
guard arguments.count == 4 else {
  FileHandle.standardError.write(Data("使い方: capture <幅> <高さ> <同時に開く数> <秒>\n".utf8))
  exit(2)
}

let (requests, queue) = AsyncStream.makeStream(of: Request.self)
Thread.detachNewThread {
  while let line = readLine() {
    // 依頼は capture.ts だけが書く。
    queue.yield(try! JSONDecoder().decode(Request.self, from: Data(line.utf8)))
  }
  queue.finish()
}

let app = NSApplication.shared
// Dock とメニューバーに出さない。
app.setActivationPolicy(.prohibited)
Task { @MainActor in
  let dataStore = WKWebsiteDataStore.nonPersistent()
  var idle = (0..<arguments[2]).map { _ in
    Capturer(
      width: arguments[0], height: arguments[1], timeout: Double(arguments[3]),
      dataStore: dataStore)
  }
  await withTaskGroup(of: Capturer.self) { group in
    for await request in requests {
      if idle.isEmpty, let done = await group.next() { idle.append(done) }
      let capturer = idle.removeLast()
      group.addTask { @MainActor in
        await capturer.handle(request)
        return capturer
      }
    }
  }
  exit(0)
}
app.run()
