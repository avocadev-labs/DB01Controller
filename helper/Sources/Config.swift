import Foundation

/// Tunable constants for `db01-monitor`. The helper never transmits MIDI, so nothing here selects a send target.
enum Config {
    /// Name of the virtual destination Avocado MIDI Identity creates for the DB-01.
    static let portName = "DB-01"
    /// Defaults domain and key where Avocado MIDI Identity keeps its interface assignments (read only).
    static let identityDomain = "com.dor.avocadomidihub"
    static let identityKey = "identity.assignments.v1"
    /// `StudioModel.db01.rawValue` in Avocado MIDI Identity.
    static let identityModel = "db01"
    /// How often a status line is written even when CoreMIDI reports no change.
    static let statusInterval: TimeInterval = 1.0
    /// MIDI clock: pulses per quarter note and the averaging window for the tempo estimate.
    static let clocksPerQuarter = 24.0
    static let clockWindow = 48
    /// Clock is reported at most this often, and declared stopped after this long without a pulse.
    static let clockReportInterval: TimeInterval = 0.5
    static let clockTimeout: TimeInterval = 0.5
}
