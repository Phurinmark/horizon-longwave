// USB MIDI link to the transmitter: finds the port called "Horizon Long Wave", joins SysEx pieces back into whole messages.
import CoreMIDI
import Foundation

final class Midi {
    var onPort: (Bool) -> Void = { _ in }
    var onMessage: ([UInt8]) -> Void = { _ in }
    var connected: Bool { src != 0 && dst != 0 }

    private var client = MIDIClientRef(), inPort = MIDIPortRef(), outPort = MIDIPortRef()
    private var src: MIDIEndpointRef = 0, dst: MIDIEndpointRef = 0
    private var part: [UInt8] = []                                  // only touched on the MIDI thread

    init() {
        MIDIClientCreateWithBlock("Horizon Long Wave app" as CFString, &client) { [weak self] n in
            if n.pointee.messageID == .msgSetupChanged { DispatchQueue.main.async { self?.rescan() } }
        }
        MIDIInputPortCreateWithBlock(client, "in" as CFString, &inPort) { [weak self] list, _ in
            for p in list.unsafeSequence() { self?.receive(Array(p.sequence())) }
        }
        MIDIOutputPortCreate(client, "out" as CFString, &outPort)
        rescan()
    }

    private func receive(_ bytes: [UInt8]) {
        for b in bytes {
            if b == 0xF0 { part = [b]; continue }
            if part.isEmpty || b >= 0xF8 { continue }               // outside a message, or a real-time byte
            part.append(b)
            if b == 0xF7 { let m = part; part = []; DispatchQueue.main.async { self.onMessage(m) } }
            else if part.count > 128 { part = [] }
        }
    }

    func rescan() {
        let was = connected
        let s = find(MIDIGetNumberOfSources(), MIDIGetSource), d = find(MIDIGetNumberOfDestinations(), MIDIGetDestination)
        if s != src {
            if src != 0 { MIDIPortDisconnectSource(inPort, src) }
            if s != 0 { MIDIPortConnectSource(inPort, s, nil) }
            src = s
        }
        dst = d
        if connected != was { onPort(connected) }
    }

    private func find(_ n: Int, _ get: (Int) -> MIDIEndpointRef) -> MIDIEndpointRef {
        for i in 0..<n {
            let e = get(i)
            var off: Int32 = 0
            MIDIObjectGetIntegerProperty(e, kMIDIPropertyOffline, &off)
            var name: Unmanaged<CFString>?
            MIDIObjectGetStringProperty(e, kMIDIPropertyDisplayName, &name)
            let s = (name?.takeRetainedValue() as String?) ?? ""
            if off == 0, s.localizedCaseInsensitiveContains("horizon long wave") { return e }
        }
        return 0
    }

    func send(_ bytes: [UInt8]) {
        guard dst != 0, !bytes.isEmpty, bytes.count <= 128 else { return }
        var list = MIDIPacketList()                                 // holds one packet of up to 256 bytes
        let p = MIDIPacketListInit(&list)
        _ = MIDIPacketListAdd(&list, MemoryLayout<MIDIPacketList>.size, p, 0, bytes.count, bytes)
        MIDISend(outPort, dst, &list)
    }
}
