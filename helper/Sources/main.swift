import Foundation

// db01-monitor: reports the DB-01 MIDI path to the Max for Live device as JSON lines and never transmits MIDI.
// Avocado MIDI Identity stays the only thing that routes to the hardware. Exits when stdin closes (Node gone).

var lastStatus: PathStatus?
var monitor: Monitor?

func refresh(force: Bool) {
    let status = PortScanner.scan(assignment: IdentityAssignment.loadDB01())
    monitor?.listen(to: status.returnSource)
    if force || status != lastStatus { LineWriter.emit(status.json) }
    lastStatus = status
}

do {
    monitor = try Monitor { refresh(force: false) }
} catch {
    LineWriter.emit(["type": "error", "message": "CoreMIDI client failed: \(error)"])
}
refresh(force: true)
Timer.scheduledTimer(withTimeInterval: Config.statusInterval, repeats: true) { _ in
    refresh(force: true)
    monitor?.checkClockTimeout()
}
Thread.detachNewThread {
    while readLine() != nil {}
    exit(0)
}
RunLoop.main.run()
