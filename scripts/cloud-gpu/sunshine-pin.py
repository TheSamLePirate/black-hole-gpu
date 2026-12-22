#!/usr/bin/env python3
"""Approves Moonlight's pending pairing with its PIN, on the VM's localhost Sunshine API.
Usage: sunshine-pin.py <pin> <client-name>; the web credentials arrive on stdin as "user:pass" (never on the command line)."""
import base64, json, ssl, sys, time, urllib.request

pin, name = sys.argv[1], sys.argv[2]
auth = base64.b64encode(sys.stdin.readline().strip().encode()).decode()
ctx = ssl._create_unverified_context()  # Sunshine's own self-signed certificate, on localhost


def call(method, body=None):
    req = urllib.request.Request("https://localhost:47990/api/pin", method=method,
                                 data=None if body is None else json.dumps(body).encode(),
                                 headers={"Authorization": "Basic " + auth, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, context=ctx, timeout=10) as r:
        return json.load(r)


for _ in range(20):
    pending = call("GET").get("pairings", [])
    if pending:
        p = pending[-1]
        print("pending:", p.get("name"), p.get("address"))
        print("approve:", call("POST", {"pairing_id": p["id"], "pin": pin, "name": name}))
        sys.exit(0)
    time.sleep(2)
print("no pending pairing (is Moonlight showing its PIN?)")
sys.exit(1)
