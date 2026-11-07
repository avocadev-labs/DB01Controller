'use strict';
// Constants for the DB-01 Max for Live device. MIDI facts are sourced in docs/DB01_MIDI.md.

module.exports = Object.freeze({
    PORT_NAME: 'DB-01',                 // Avocado MIDI Identity's virtual destination
    STEPS_PER_PAGE: 16,
    PAGES: 4,
    MAX_STEPS: 64,
    SLOTS: 8,                           // device patterns (not the DB-01's internal ones)
    DEFAULT_NOTE: 48,                   // C2 in Live's naming (60 = C3)
    DEFAULT_GATE: 50,                   // percent of a 16th
    MIN_GATE: 5,
    TIE_GATE: 100,                      // like the DB-01 panel: 100 % merges into the next step
    TIE_OVERLAP: 0.05,                  // fraction of a step a tied note overlaps the next one (legato)
    VELOCITY: 100,                      // firmware 1.10 only tests velocity for 0 (note off); the value is not used
    HW_VELOCITY: 127,                   // the DB-01's own note-ons (its OUT); ours echo back through THRU at VELOCITY
    // DB-01 internal patterns, firmware 1.07+: Bank Select CC0 (MSB) + CC32 (LSB) then Program Change.
    BANKS: 8,
    PATTERNS_PER_BANK: 16,
    CC_BANK_MSB: 0,
    CC_BANK_LSB: 32,
    CC_MOD_WHEEL: 1,
    CC_MOD_WHEEL_LSB: 33,               // firmware 1.10 takes CC33 as the mod wheel's LSB (14-bit with CC1)
    CC_ALL_NOTES_OFF: 123,
    BEND_CENTER: 8192,
    ARM_MS: 1000,                       // nothing is transmitted until this long after the device is ready
    FLUSH_MS: 5,                        // outgoing MIDI is batched so one burst reaches Max as one list
    LED_MS: 90,
    HELPER_RESTART_MS: [500, 2000, 5000],
    STATE_VERSION: 1,
});
