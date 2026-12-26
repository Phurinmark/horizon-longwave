// Xbox controller rumble: iOS web views have no rumble, so input.js sends each one here.
import CoreHaptics
import GameController

final class Rumble {
    private var pad: ObjectIdentifier?
    private var strong: CHHapticEngine?, weak: CHHapticEngine?      // the heavy motor is in the left handle, the light one in the right

    func play(ms: Double, strong s: Double, weak w: Double) {
        guard let c = GCController.current ?? GCController.controllers().first, let haptics = c.haptics else { return }
        if pad != ObjectIdentifier(c) {
            pad = ObjectIdentifier(c)
            strong = engine(haptics, .leftHandle); weak = engine(haptics, .rightHandle)
        }
        run(strong, ms, s); run(weak, ms, w)
    }

    private func engine(_ h: GCDeviceHaptics, _ side: GCHapticsLocality) -> CHHapticEngine? {
        let e = h.createEngine(withLocality: h.supportedLocalities.contains(side) ? side : .default)
        e?.playsHapticsOnly = true
        e?.resetHandler = { [weak self] in DispatchQueue.main.async { self?.pad = nil } }      // build new ones next time
        return e
    }

    private func run(_ e: CHHapticEngine?, _ ms: Double, _ level: Double) {
        guard let e, level > 0.01 else { return }
        let ev = CHHapticEvent(eventType: .hapticContinuous, parameters: [CHHapticEventParameter(parameterID: .hapticIntensity, value: Float(min(1, level)))],
                               relativeTime: 0, duration: min(2, ms / 1000))
        do {
            try e.start()
            try e.makePlayer(with: CHHapticPattern(events: [ev], parameters: [])).start(atTime: CHHapticTimeImmediate)
        } catch { pad = nil }
    }
}
