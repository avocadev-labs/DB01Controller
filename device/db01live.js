// db01live.js — Live API side of the DB-01 device (Max "js" object, ES5). One job: the device's own track routing
// and Live's transport. It reports the routing once a second and on demand; it never sends MIDI.
// inlet 0: init | route <channel> | play | stop | cont
// outlet 0: live <available> <routed> <outName> <inName> <channel> <playing> <error> <external>
//   external = the name of an External Instrument after this device on the track ("" if none): it then carries the
//   MIDI to the hardware, so the track's own MIDI To no longer matters.
inlets = 1; outlets = 1;

var PORT = "DB-01";
var POLL_MS = 1000;
var poller = null;
var lastError = "";   // sticky until the next successful route, so the 1 s poll doesn't hide it

function init() {
    report();
    if (!poller) { poller = new Task(report, this); poller.interval = POLL_MS; poller.repeat(); }
}

function track() {
    var t = new LiveAPI(null, "this_device canonical_parent");
    return t && t.id && Number(t.id) !== 0 ? t : null;
}

// Dictionary properties come back as JSON text, possibly split into atoms: rejoin, then parse from the first brace.
function readDict(api, prop) {
    var raw = api.get(prop);
    var text = Array.isArray(raw) ? raw.join(" ") : String(raw);
    var at = text.indexOf("{");
    if (at < 0) return null;
    try { var obj = JSON.parse(text.slice(at)); return obj[prop] !== undefined ? obj[prop] : obj; } catch (e) { return null; }
}

// Exact "DB-01", else "DB-01 (owner)" in case Live adds the client name; never Identity's second cable "DB-01 2".
function isPort(name) { return name === PORT || String(name).indexOf(PORT + " (") === 0; }

function findPort(list) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) if (list[i].display_name === PORT) return list[i];
    for (var j = 0; j < list.length; j++) if (isPort(list[j].display_name)) return list[j];
    return null;
}

function findChannel(list, channel) {
    if (!Array.isArray(list)) return null;
    for (var i = 0; i < list.length; i++) {
        var m = /(\d+)\s*$/.exec(String(list[i].display_name));
        if (m && Number(m[1]) === channel) return list[i];
    }
    return null;
}

// The Live API accepts a routing as an object holding its identifier; older hosts wanted JSON text. Try each form and
// keep the first one that reads back, so a host difference shows up as a status message, not a silent failure.
function setDict(api, prop, entry) {
    var forms = [{ identifier: entry.identifier }, JSON.stringify({ identifier: entry.identifier }), JSON.stringify(entry)];
    for (var i = 0; i < forms.length; i++) {
        try { api.set(prop, forms[i]); } catch (e) { }
        var now = readDict(api, prop);
        if (now && now.display_name === entry.display_name) return true;
    }
    return false;
}

function route(channel) {
    var t = track();
    lastError = "";
    if (t) {
        var port = findPort(readDict(t, "available_output_routing_types"));
        if (port && !setDict(t, "output_routing_type", port)) lastError = "route failed: set MIDI To " + PORT + " by hand";
        var ch = findChannel(readDict(t, "available_output_routing_channels"), Number(channel) || 1);
        if (port && !lastError && ch && !setDict(t, "output_routing_channel", ch)) lastError = "channel failed: set Ch " + channel + " by hand";
    }
    report();
}

function report() {
    var t = track();
    if (!t) { outlet(0, "live", 0, 0, "-", "-", 0, 0, "device is not on a MIDI track", ""); return; }
    var out = readDict(t, "output_routing_type") || {};
    var inp = readDict(t, "input_routing_type") || {};
    var ch = readDict(t, "output_routing_channel") || {};
    var m = /(\d+)\s*$/.exec(String(ch.display_name || ""));
    var song = new LiveAPI(null, "live_set");
    outlet(0, "live", findPort(readDict(t, "available_output_routing_types")) ? 1 : 0, isPort(out.display_name) ? 1 : 0,
        String(out.display_name || "?"), String(inp.display_name || "?"), m ? Number(m[1]) : 0,
        Number(song.get("is_playing")) ? 1 : 0, lastError, externalAfterMe(t));
}

function words(raw) { return Array.isArray(raw) ? raw.join(" ") : String(raw); }

// An External Instrument later in this track's chain receives everything this MIDI effect sends.
function externalAfterMe(t) {
    var me = new LiveAPI(null, "this_device");
    var list = t.get("devices"), seen = false;
    if (!Array.isArray(list)) return "";
    for (var i = 0; i + 1 < list.length; i += 2) {
        var id = Number(list[i + 1]);
        if (id === Number(me.id)) { seen = true; continue; }
        if (!seen) continue;
        var d = new LiveAPI(null, "id " + id);
        var cls = words(d.get("class_name")), shown = words(d.get("class_display_name"));
        if (/ProxyInstrument|ExternalInstrument/i.test(cls) || /External Instrument/i.test(shown)) return words(d.get("name")) || shown;
    }
    return "";
}

function transport(fn) { new LiveAPI(null, "live_set").call(fn); }
function play() { transport("start_playing"); }
function stop() { transport("stop_playing"); }
function cont() { transport("continue_playing"); }

if (typeof module !== "undefined") module.exports = { readDict: readDict, findPort: findPort, findChannel: findChannel, setDict: setDict };
