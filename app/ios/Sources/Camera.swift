// FPV video from a USB capture card (iPad with USB-C, iPadOS 17 or later), shown behind the page and recorded to the Files app.
import AVFoundation
import UIKit

final class Camera: NSObject, AVCaptureFileOutputRecordingDelegate {
    let layer = AVCaptureVideoPreviewLayer()
    var js: (String) -> Void = { _ in }

    private let session = AVCaptureSession(), movie = AVCaptureMovieFileOutput()
    private let queue = DispatchQueue(label: "hlw.camera")          // session changes block, so never on the main thread
    private let finder = AVCaptureDevice.DiscoverySession(deviceTypes: [.external], mediaType: .video, position: .unspecified)
    private var watch: NSKeyValueObservation?
    private var want = "auto", current = ""

    override init() {
        super.init()
        layer.session = session
        layer.videoGravity = .resizeAspectFill
        watch = finder.observe(\.devices) { [weak self] _, _ in DispatchQueue.main.async { self?.refresh() } }
        NotificationCenter.default.addObserver(forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: .main) { [weak self] _ in
            self?.current = ""; self?.refresh()
        }
    }

    /// "" or "auto" takes the first capture card, "none" turns video off, anything else is a card's id
    func choose(_ id: String) { want = id.isEmpty ? "auto" : id; refresh() }

    private func refresh() {
        let devs = finder.devices
        js("HLW_NATIVE.cams(\(json(devs.map { ["id": $0.uniqueID, "label": $0.localizedName] })))")
        guard want != "none", let dev = devs.first(where: { $0.uniqueID == want }) ?? devs.first else {
            stop()
            let phone = UIDevice.current.userInterfaceIdiom == .phone
            state(false, want == "none" ? "Video is off" : phone ? "iPhones can't take video from a USB capture card. Use an iPad or the PC app for FPV."
                : "No capture card found: plug it in")
            return
        }
        if dev.uniqueID == current { state(true, dev.localizedName); return }
        AVCaptureDevice.requestAccess(for: .video) { ok in
            DispatchQueue.main.async {
                if ok { self.start(dev) } else { self.state(false, "Allow the camera for Horizon Long Wave in the Settings app") }
            }
        }
    }

    private func start(_ dev: AVCaptureDevice) {
        current = dev.uniqueID
        queue.async { [self] in
            var ok = false
            session.beginConfiguration()
            session.inputs.forEach(session.removeInput)
            session.sessionPreset = .inputPriority
            if let input = try? AVCaptureDeviceInput(device: dev), session.canAddInput(input) {
                session.addInput(input); ok = true
                if !session.outputs.contains(movie), session.canAddOutput(movie) { session.addOutput(movie) }
                // smoothest first (less delay), then sharpest, up to 1080p
                let fps = { (f: AVCaptureDevice.Format) in min(60, f.videoSupportedFrameRateRanges.map(\.maxFrameRate).max() ?? 0).rounded() }
                let size = { (f: AVCaptureDevice.Format) -> Int in let d = CMVideoFormatDescriptionGetDimensions(f.formatDescription); return Int(d.width) * Int(d.height) }
                let fits = dev.formats.filter { size($0) <= 1920 * 1080 }
                if let best = fits.max(by: { (fps($0), size($0)) < (fps($1), size($1)) }), (try? dev.lockForConfiguration()) != nil {
                    dev.activeFormat = best
                    dev.unlockForConfiguration()
                }
            }
            session.commitConfiguration()
            for c in [layer.connection, movie.connection(with: .video)] where c?.isVideoRotationAngleSupported(0) == true { c?.videoRotationAngle = 0 }
            if ok { session.startRunning() }
            DispatchQueue.main.async {
                if ok { self.state(true, dev.localizedName) } else { self.current = ""; self.state(false, "Could not open \(dev.localizedName): unplug it and plug it back in") }
            }
        }
    }

    private func stop() {
        guard !current.isEmpty else { return }
        current = ""
        queue.async { [self] in
            session.stopRunning()
            session.beginConfiguration(); session.inputs.forEach(session.removeInput); session.commitConfiguration()
        }
    }

    func toggleRecording() {
        queue.async { [self] in
            if movie.isRecording { movie.stopRecording(); return }
            guard session.isRunning, movie.connection(with: .video) != nil else { DispatchQueue.main.async { self.js("App.flash('No video to record')") }; return }
            let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd-HH-mm-ss"
            movie.startRecording(to: documents("horizon-longwave-\(f.string(from: Date())).mov"), recordingDelegate: self)
        }
    }
    func fileOutput(_ o: AVCaptureFileOutput, didStartRecordingTo u: URL, from c: [AVCaptureConnection]) { DispatchQueue.main.async { self.js("HLW_NATIVE.recState(true)") } }
    func fileOutput(_ o: AVCaptureFileOutput, didFinishRecordingTo u: URL, from c: [AVCaptureConnection], error: Error?) {
        // an unplugged card also ends the recording with an error, but what was recorded is kept
        let kept = error == nil || ((error as NSError?)?.userInfo[AVErrorRecordingSuccessfullyFinishedKey] as? Bool ?? false)
        DispatchQueue.main.async { self.js("HLW_NATIVE.recState(false, \(kept))") }
    }

    private func state(_ on: Bool, _ text: String) { js("HLW_NATIVE.camState(\(on), \(json([text]))[0])") }
    private func json(_ v: Any) -> String { String(data: try! JSONSerialization.data(withJSONObject: v), encoding: .utf8)! }
}
