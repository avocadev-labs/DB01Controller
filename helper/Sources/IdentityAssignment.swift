import Foundation

/// The part of an Avocado MIDI Identity assignment this helper needs: which physical DOREMiDi output
/// the "DB-01" virtual port forwards to. Decoded loosely so a new field in Identity cannot break it.
struct IdentityAssignment: Equatable {
    /// CoreMIDI unique ID of the physical destination (Identity's `PhysicalInterface.key`).
    let interfaceKey: Int32
    let interfaceName: String

    /// Finds the DB-01 assignment in Identity's saved JSON. With several DB-01 cables, the lowest key wins,
    /// matching Identity's own naming order (that one is called plain "DB-01").
    /// - Parameter data: the `identity.assignments.v1` value.
    /// - Returns: the assignment, or nil when none is declared or the data is unreadable.
    static func db01(in data: Data) -> IdentityAssignment? {
        guard let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return nil }
        return list.compactMap(parse).filter(\.isDB01).map(\.assignment).min { $0.interfaceKey < $1.interfaceKey }
    }

    /// Reads Identity's defaults domain without writing to it.
    static func loadDB01() -> IdentityAssignment? {
        guard let data = UserDefaults(suiteName: Config.identityDomain)?.data(forKey: Config.identityKey) else { return nil }
        return db01(in: data)
    }

    private static func parse(_ entry: [String: Any]) -> (assignment: IdentityAssignment, isDB01: Bool)? {
        guard let key = (entry["interfaceKey"] as? NSNumber)?.int32Value else { return nil }
        // Swift encodes `case instrument(StudioModel)` as {"instrument": {"_0": "db01"}}.
        let model = ((entry["choice"] as? [String: Any])?["instrument"] as? [String: Any])?["_0"] as? String
        let name = entry["interfaceName"] as? String ?? "DOREMiDi"
        return (IdentityAssignment(interfaceKey: key, interfaceName: name), model == Config.identityModel)
    }
}
