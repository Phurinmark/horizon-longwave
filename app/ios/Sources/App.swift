// Horizon Long Wave for iPad and iPhone: the same pages as the Windows app (app/www) in a web view,
// with USB MIDI, the capture card and file saving done natively.
import SwiftUI
import WebKit

@main struct LongWaveApp: App {
    var body: some Scene {
        WindowGroup {
            Main().ignoresSafeArea().background(.black).statusBarHidden()
                .persistentSystemOverlays(.hidden).defersSystemGestures(on: .all)
        }
    }
}

struct Main: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> MainController { MainController() }
    func updateUIViewController(_ c: MainController, context: Context) {}
}

final class MainController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate {
    private var web: WKWebView!
    private let midi = Midi()
    private let camera = Camera()
    private let rumble = Rumble()
    private var pageReady = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        view.layer.addSublayer(camera.layer)                       // the video sits behind the see-through page

        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "hlw")
        let native = try! String(contentsOf: Bundle.main.url(forResource: "native", withExtension: "js")!, encoding: .utf8)
        cfg.userContentController.addUserScript(WKUserScript(source: native, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: view.bounds, configuration: cfg)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.backgroundColor = .clear
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = self
        view.addSubview(web)

        midi.onPort = { [weak self] up in self?.js("HLW_NATIVE.port(\(up))") }
        midi.onMessage = { [weak self] b in self?.js("HLW_NATIVE.midi(\(b))") }
        camera.js = { [weak self] s in self?.js(s) }

        let www = Bundle.main.bundleURL.appendingPathComponent("www")
        web.loadFileURL(www.appendingPathComponent("index.html"), allowingReadAccessTo: www)

        UIApplication.shared.isIdleTimerDisabled = true
        // leaving the app stops the sticks, so disarm at once; the transmitter also disarms after 0.3 s of silence
        NotificationCenter.default.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
            self?.js("App.send({ t: 'disarm' })")
        }
        #if DEBUG
        SimTest.start(self)
        #endif
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        camera.layer.frame = view.bounds
        CATransaction.commit()
    }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); web.becomeFirstResponder() }   // hardware keyboard

    func js(_ s: String) { if pageReady { web.evaluateJavaScript(s) } }
    func eval(_ s: String, _ done: @escaping (String) -> Void) {
        web.evaluateJavaScript(s) { r, e in done((r as? String) ?? e?.localizedDescription ?? "nil") }
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let d = m.body as? [String: Any] else { return }
        if let b = d["midi"] as? [NSNumber] { midi.send(b.map(\.uint8Value)) }
        else if d["ready"] != nil {
            pageReady = true; js("HLW_NATIVE.port(\(midi.connected))")
            #if DEBUG
            SimTest.pageReady(self)
            #endif
        }
        else if let id = d["cam"] as? String { camera.choose(id) }
        else if let fill = d["fill"] as? Bool { camera.layer.videoGravity = fill ? .resizeAspectFill : .resizeAspect }
        else if let r = d["rumble"] as? [NSNumber], r.count == 3 { rumble.play(ms: r[0].doubleValue, strong: r[1].doubleValue, weak: r[2].doubleValue) }
        else if d["rec"] != nil { camera.toggleRecording() }
        else if let name = d["save"] as? String, let text = d["text"] as? String {
            let ok = (try? text.write(to: documents(name), atomically: true, encoding: .utf8)) != nil
            js("App.flash('\(ok ? "Saved in the Files app, under Horizon Long Wave" : "Could not save the file")')")
        }
    }

    // iOS can end the page's process when memory is short: load it again
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { pageReady = false; w.reload() }
}

/// A file in the app's folder, which the Files app shows. Only the last part of the name is used.
func documents(_ name: String) -> URL {
    FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent((name as NSString).lastPathComponent)
}
