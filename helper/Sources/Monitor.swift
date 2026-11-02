import CoreMIDI
import Foundation
import os

/// Listens to the DB-01's return path (the interface's MIDI IN) and reports what arrives. It owns an input port
/// only: no output port exists, so the helper cannot add a second route to the DB-01.
final class Monitor {
    private var client = MIDIClientRef()
    private var input = MIDIPortRef()
    private var connected: MIDIEndpointRef = 0
    private let clock = OSAllocatedUnfairLock(initialState: (meter: ClockMeter(), lastReport: 0.0, running: false))
    private let onSetupChanged: () -> Void

    /// - Parameter onSetupChanged: called on the main queue when CoreMIDI's device graph changes.
    init(onSetupChanged: @escaping () -> Void) throws {
        self.onSetupChanged = onSetupChanged
        try check(MIDIClientCreateWithBlock("DB-01 Monitor" as CFString, &client) { [weak self] notification in
            guard notification.pointee.messageID == .msgSetupChanged else { return }
            DispatchQueue.main.async { self?.onSetupChanged() }
        })
        try check(MIDIInputPortCreateWithProtocol(client, "DB-01 Return" as CFString, ._1_0, &input) { [weak self] list, _ in
            self?.receive(list)
        })
    }

    /// Follows the return source as the interface comes and goes.
    func listen(to source: MIDIEndpointRef?) {
        let next = source ?? 0
        guard next != connected else { return }
        if connected != 0 { MIDIPortDisconnectSource(input, connected) }
        connected = next
        if next != 0 { MIDIPortConnectSource(input, next, nil) }
    }

    /// Reports clock as stopped once pulses stop arriving.
    func checkClockTimeout() {
        let now = ProcessInfo.processInfo.systemUptime
        let stopped = clock.withLock { state -> Bool in
            guard state.running, state.meter.bpm(now: now) == nil else { return false }
            state.running = false
            return true
        }
        if stopped { LineWriter.emit(["type": "clock", "bpm": NSNull()]) }
    }

    private func receive(_ list: UnsafePointer<MIDIEventList>) {
        for packet in list.unsafeSequence() {
            let count = Int(packet.pointee.wordCount)
            let words = withUnsafeBytes(of: packet.pointee.words) { Array($0.bindMemory(to: UInt32.self).prefix(count)) }
            UmpDecoder.events(words).forEach(report)
        }
    }

    private func report(_ event: MidiEvent) {
        switch event {
        case let .channel(bytes):
            LineWriter.emit(["type": "midi", "bytes": bytes.map(Int.init)])
        case let .realtime(byte):
            reportRealtime(byte)
        }
    }

    private func reportRealtime(_ byte: UInt8) {
        switch byte {
        case 0xF8: pulse()
        case 0xFA: LineWriter.emit(["type": "transport", "state": "start"])
        case 0xFB: LineWriter.emit(["type": "transport", "state": "continue"])
        case 0xFC: LineWriter.emit(["type": "transport", "state": "stop"])
        default: break
        }
    }

    private func pulse() {
        let now = ProcessInfo.processInfo.systemUptime
        let bpm = clock.withLock { state -> Double? in
            state.meter.pulse(at: now)
            guard now - state.lastReport >= Config.clockReportInterval, let bpm = state.meter.bpm(now: now) else { return nil }
            state.lastReport = now
            state.running = true
            return bpm
        }
        if let bpm { LineWriter.emit(["type": "clock", "bpm": (bpm * 10).rounded() / 10]) }
    }

    private func check(_ status: OSStatus) throws {
        guard status == noErr else { throw NSError(domain: "CoreMIDI", code: Int(status)) }
    }
}
