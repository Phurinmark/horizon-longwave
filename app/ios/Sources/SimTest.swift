#if DEBUG
// Simulator check only (app/ios/simtest.sh): a pretend transmitter on virtual MIDI ports, and a script to run in the page.
import CoreMIDI
import UIKit

enum SimTest {
    private static var client = MIDIClientRef(), source = MIDIEndpointRef(), dest = MIDIEndpointRef(), controls = 0

    static func start(_ vc: MainController) {
        let env = ProcessInfo.processInfo.environment
        if env["HLW_FAKE_TX"] != nil { fakeTransmitter() }
        if env["HLW_LANDSCAPE"] != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
                vc.view.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeRight))
            }
        }
    }

    static func pageReady(_ vc: MainController) {
        let env = ProcessInfo.processInfo.environment
        guard let script = env["HLW_EVAL"] else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            vc.eval(script) { _ in }
            if env["HLW_FAKE_CAM"] != nil {                         // a plain colour in place of the video, to see that the page lets it through
                vc.view.backgroundColor = .systemTeal
                vc.js("setTimeout(() => HLW_NATIVE.camState(true, 'Test card'), 2500)")
            }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 9) {
            vc.eval("""
            JSON.stringify({ usb: Link.ok, car: Link.linkUp, rssi: (Link.raw || {}).rssi, queue: Link.queue.length, cars: Cars.list.length, screen: document.body.dataset.screen,
              gamepads: typeof navigator.getGamepads, rumble: !!(window.Gamepad && 'vibrationActuator' in Gamepad.prototype),
              transitions: !!document.startViewTransition, note: document.querySelector('#novideo p').textContent, w: innerWidth, h: innerHeight })
            """) { try? $0.write(to: documents("diag.json"), atomically: true, encoding: .utf8) }
        }
    }

    private static func fakeTransmitter() {
        MIDIClientCreateWithBlock("fake" as CFString, &client, nil)
        MIDISourceCreate(client, "Horizon Long Wave TX" as CFString, &source)
        MIDIDestinationCreateWithBlock(client, "Horizon Long Wave TX" as CFString, &dest) { list, _ in
            for p in list.unsafeSequence() {
                let b = Array(p.sequence())
                guard b.count > 5, b[0] == 0xF0 else { continue }
                let d = stride(from: 5, to: b.count - 2, by: 2).map { b[$0] << 4 | b[$0 + 1] }
                switch b[4] {
                case 6: reply(0x15, [10, 0, 0, 0, 1])
                case 2: reply(0x12, [d[0], d[1], d[2], 0])
                case 1: controls += 1; if controls % 5 == 0 { reply(0x11, [195, 36, 98, 4, 12, 40, 0, 0, 5, 193, 30, 97, 7, 2, 8, 20, 0]) }
                default: break
                }
            }
        }
    }
    // sent in two pieces, the way USB may deliver a long message
    private static func reply(_ cmd: UInt8, _ p: [UInt8]) {
        let m: [UInt8] = [0xF0, 0x7D, 0x48, 0x4C, cmd] + p.flatMap { [$0 >> 4, $0 & 15] } + [0xF7]
        for part in [Array(m[..<7]), Array(m[7...])] {
            var list = MIDIPacketList()
            let q = MIDIPacketListInit(&list)
            _ = MIDIPacketListAdd(&list, MemoryLayout<MIDIPacketList>.size, q, 0, part.count, part)
            MIDIReceived(source, &list)
        }
    }
}
#endif
