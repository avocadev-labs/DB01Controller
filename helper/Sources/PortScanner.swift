import CoreMIDI

/// What CoreMIDI currently shows for the DB-01 path. Read only: nothing here creates or sends to an endpoint.
struct PathStatus: Equatable {
    var portPresent = false
    var portOffline = false
    var assignment: IdentityAssignment?
    var interfaceOnline = false
    /// Physical MIDI IN of the same interface, where the DB-01's MIDI OUT can be cabled back.
    var returnSource: MIDIEndpointRef?

    var json: [String: Any] {
        ["type": "status", "portPresent": portPresent, "portOffline": portOffline,
         "assigned": assignment != nil, "interface": assignment?.interfaceName ?? NSNull(),
         "interfaceOnline": interfaceOnline, "returnPath": returnSource != nil]
    }
}

enum PortScanner {
    /// - Parameter assignment: Identity's DB-01 assignment, if any.
    /// - Returns: the current state of the virtual port and its physical interface.
    static func scan(assignment: IdentityAssignment?) -> PathStatus {
        var status = PathStatus(assignment: assignment)
        if let port = virtualDestination(named: Config.portName) {
            status.portPresent = true
            status.portOffline = integer(port, kMIDIPropertyOffline) != 0
        }
        guard let key = assignment?.interfaceKey else { return status }
        var object = MIDIObjectRef()
        var type = MIDIObjectType.other
        guard MIDIObjectFindByUniqueID(key, &object, &type) == noErr, type == .destination else { return status }
        var entity = MIDIEntityRef()
        var device = MIDIDeviceRef()
        guard MIDIEndpointGetEntity(object, &entity) == noErr, MIDIEntityGetDevice(entity, &device) == noErr else { return status }
        status.interfaceOnline = integer(device, kMIDIPropertyOffline) == 0 && integer(object, kMIDIPropertyOffline) == 0
        if status.interfaceOnline, MIDIEntityGetNumberOfSources(entity) > 0 {
            status.returnSource = MIDIEntityGetSource(entity, 0)
        }
        return status
    }

    /// Virtual destinations have no entity; that tells Identity's port apart from a hardware port with the same name.
    private static func virtualDestination(named name: String) -> MIDIEndpointRef? {
        (0..<MIDIGetNumberOfDestinations()).lazy.map(MIDIGetDestination).first { endpoint in
            var entity = MIDIEntityRef()
            return string(endpoint, kMIDIPropertyName) == name && MIDIEndpointGetEntity(endpoint, &entity) != noErr
        }
    }

    private static func integer(_ object: MIDIObjectRef, _ property: CFString) -> Int32 {
        var value: Int32 = 0
        MIDIObjectGetIntegerProperty(object, property, &value)
        return value
    }

    private static func string(_ object: MIDIObjectRef, _ property: CFString) -> String {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(object, property, &value) == noErr, let value else { return "" }
        return value.takeRetainedValue() as String
    }
}
