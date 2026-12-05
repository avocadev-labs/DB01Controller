import Foundation
import os

/// Writes one JSON object per line to stdout. Called from CoreMIDI's thread and the main thread.
enum LineWriter {
    private static let lock = OSAllocatedUnfairLock()

    static func emit(_ object: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]),
              let line = String(data: data, encoding: .utf8) else { return }
        lock.withLock {
            FileHandle.standardOutput.write(Data((line + "\n").utf8))
        }
    }
}
