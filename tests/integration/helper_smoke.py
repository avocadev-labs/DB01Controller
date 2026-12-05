"""Runs the real db01-monitor against this Mac's CoreMIDI: it must report a status line at once, keep reporting,
and exit when stdin closes (that is how it dies with Node for Max). It only listens, so it is safe with gear attached.
Usage: python3 tests/integration/helper_smoke.py device/bin/db01-monitor
"""
import json
import subprocess
import sys
import time

STATUS_KEYS = {"type", "portPresent", "portOffline", "assigned", "interface", "interfaceOnline", "returnPath"}


def main(binary):
    proc = subprocess.Popen([binary], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    time.sleep(3.3)
    proc.stdin.close()
    code = proc.wait(timeout=3)
    with proc.stdout:
        lines = [json.loads(line) for line in proc.stdout.read().splitlines() if line.strip()]
    statuses = [line for line in lines if line["type"] == "status"]
    checks = [
        ("exits 0 when stdin closes", code == 0),
        ("reports status at start and every second", len(statuses) >= 3),
        ("status has every field", all(set(s) == STATUS_KEYS for s in statuses)),
        ("no error lines", not [line for line in lines if line["type"] == "error"]),
    ]
    for name, ok in checks:
        print(("ok   " if ok else "FAIL ") + name)
    print("current path:", json.dumps(statuses[-1] if statuses else None))
    return 0 if all(ok for _, ok in checks) else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
