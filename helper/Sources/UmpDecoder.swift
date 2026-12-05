/// One complete MIDI 1.0 message from the monitored input.
enum MidiEvent: Equatable {
    case channel([UInt8])
    case realtime(UInt8)
}

/// Decodes Universal MIDI Packet words delivered by a MIDI 1.0 protocol input port. Only the message types the
/// DB-01 can transmit matter: system realtime (clock, start, continue, stop) and MIDI 1.0 channel voice.
/// SysEx and everything else are skipped.
enum UmpDecoder {
    /// - Parameter words: the words of one event packet.
    /// - Returns: the messages they carry, in order.
    static func events(_ words: [UInt32]) -> [MidiEvent] {
        var events: [MidiEvent] = []
        var index = 0
        while index < words.count {
            let word = words[index]
            let type = word >> 28
            index += wordCount(type)
            let status = UInt8((word >> 16) & 0xFF)
            switch type {
            case 0x1 where status >= 0xF8:
                events.append(.realtime(status))
            case 0x2 where (0x80...0xEF).contains(status):
                let data = [UInt8((word >> 8) & 0x7F), UInt8(word & 0x7F)]
                events.append(.channel([status] + data.prefix(dataLength(status))))
            default:
                break
            }
        }
        return events
    }

    /// Data bytes that follow a channel status byte.
    static func dataLength(_ status: UInt8) -> Int {
        switch status & 0xF0 {
        case 0xC0, 0xD0: return 1
        default: return 2
        }
    }

    /// UMP size in 32-bit words per message type (M2-104-UM table 4).
    private static func wordCount(_ type: UInt32) -> Int {
        switch type {
        case 0x0, 0x1, 0x2, 0x6, 0x7: return 1
        case 0x3, 0x4, 0x8, 0x9, 0xA: return 2
        case 0xB, 0xC: return 3
        default: return 4
        }
    }
}
