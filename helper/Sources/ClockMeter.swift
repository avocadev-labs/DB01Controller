import Foundation

/// Estimates tempo from MIDI clock pulses (24 per quarter note) arriving on the monitored input.
struct ClockMeter {
    private var stamps: [TimeInterval] = []

    /// - Parameter time: arrival time of one 0xF8 pulse, in seconds.
    mutating func pulse(at time: TimeInterval) {
        if let last = stamps.last, time - last > Config.clockTimeout { stamps.removeAll() }
        stamps.append(time)
        if stamps.count > Config.clockWindow { stamps.removeFirst(stamps.count - Config.clockWindow) }
    }

    /// - Parameter now: current time in seconds.
    /// - Returns: BPM averaged over the window, or nil with fewer than two recent pulses.
    func bpm(now: TimeInterval) -> Double? {
        guard stamps.count >= 2, let first = stamps.first, let last = stamps.last,
              now - last <= Config.clockTimeout, last > first else { return nil }
        let perPulse = (last - first) / Double(stamps.count - 1)
        return 60.0 / (perPulse * Config.clocksPerQuarter)
    }
}
