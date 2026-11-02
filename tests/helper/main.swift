import Foundation

// Unit tests for the pure parts of db01-monitor. Built with every helper source except main.swift.

var failures = 0
func expect(_ condition: Bool, _ name: String) {
    if !condition { failures += 1 }
    print((condition ? "ok   " : "FAIL ") + name)
}

// MARK: UmpDecoder

expect(UmpDecoder.events([0x2090_3C7F]) == [.channel([0x90, 0x3C, 0x7F])], "note on ch1")
expect(UmpDecoder.events([0x2081_3C00]) == [.channel([0x81, 0x3C, 0x00])], "note off ch2")
expect(UmpDecoder.events([0x20C0_0500]) == [.channel([0xC0, 0x05])], "program change keeps one data byte")
expect(UmpDecoder.events([0x10F8_0000, 0x10FA_0000, 0x10FB_0000, 0x10FC_0000])
       == [.realtime(0xF8), .realtime(0xFA), .realtime(0xFB), .realtime(0xFC)], "clock, start, continue, stop")
expect(UmpDecoder.events([0x10F2_1020]).isEmpty, "song position (system common) skipped")
expect(UmpDecoder.events([0x3016_F07E, 0x7F06_0100, 0x2090_3C7F]) == [.channel([0x90, 0x3C, 0x7F])],
       "two-word SysEx packet skipped, following note kept")
expect(UmpDecoder.events([0x4090_3C00, 0xFFFF_0000]).isEmpty, "MIDI 2.0 voice (type 4) skipped as two words")

// MARK: ClockMeter

var meter = ClockMeter()
let pulse120 = 60.0 / 120.0 / 24.0
for index in 0..<48 { meter.pulse(at: Double(index) * pulse120) }
let bpm = meter.bpm(now: 47 * pulse120) ?? 0
expect(abs(bpm - 120) < 0.01, "24 ppqn at 120 BPM measures 120 (got \(bpm))")
expect(meter.bpm(now: 47 * pulse120 + 1.0) == nil, "clock reported stopped after the timeout")
meter.pulse(at: 100)
expect(meter.bpm(now: 100) == nil, "a pulse after a long gap starts a new estimate")

// MARK: IdentityAssignment — the exact JSON Avocado MIDI Identity's JSONEncoder writes

let saved = """
[{"interfaceKey":-1200,"interfaceName":"DOREMiDi MIDI 2","choice":{"instrument":{"_0":"syntrx"}},"virtualUniqueID":77},
 {"interfaceKey":900,"interfaceName":"DOREMiDi","choice":{"instrument":{"_0":"db01"}}},
 {"interfaceKey":300,"interfaceName":"UMH","choice":{"instrument":{"_0":"db01"}},"virtualUniqueID":12},
 {"interfaceKey":5,"interfaceName":"Mine","choice":{"custom":{"_0":"DB-01"}}}]
"""
let found = IdentityAssignment.db01(in: Data(saved.utf8))
expect(found == IdentityAssignment(interfaceKey: 300, interfaceName: "UMH"), "lowest-key DB-01 assignment wins")
expect(IdentityAssignment.db01(in: Data("[]".utf8)) == nil, "no assignment")
expect(IdentityAssignment.db01(in: Data("not json".utf8)) == nil, "unreadable data")

print(failures == 0 ? "helper tests passed" : "\(failures) helper test(s) FAILED")
exit(failures == 0 ? 0 : 1)
