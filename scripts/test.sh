#!/bin/sh
# Full check (CI runs this): helper build + unit tests, helper smoke test against real CoreMIDI (listen-only),
# JS syntax, Node tests, patcher generation + structural tests. Warnings are errors. Quiet on success.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p build
./scripts/build.sh >/dev/null
swiftc -warnings-as-errors $(ls helper/Sources/*.swift | grep -v -e main.swift -e Monitor.swift -e PortScanner.swift -e LineWriter.swift) \
  tests/helper/main.swift -o build/helper-tests
./build/helper-tests | tail -1
python3 -W error tests/integration/helper_smoke.py device/bin/db01-monitor | grep -E "^FAIL" || echo "helper smoke passed"
python3 -W error tests/integration/helper_smoke.py device/bin/db01-monitor >/dev/null
for f in device/db01_node.js device/db01live.js device/db01_panel.js device/db01_perf.js device/js/*.js device/lib/*.js tests/node/*.js tests/node/support/*.js tests/integration/*.js scripts/*.js; do node --check "$f"; done
node --test tests/node/*.test.js 2>&1 | grep -E "^ℹ (pass|fail)|✖" | sed 's/^/node: /'
node --test tests/node/*.test.js >/dev/null 2>&1
NODE_PATH=tests/integration/stub node tests/integration/node_boot.js >/dev/null || NODE_PATH=tests/integration/stub node tests/integration/node_boot.js
echo "node boot passed"
python3 -W error -m py_compile device/build_device.py tests/device/test_patcher.py
python3 tests/device/test_patcher.py | tail -1
python3 tests/device/test_patcher.py >/dev/null
echo "all checks passed"
