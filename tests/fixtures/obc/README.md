# `kwdata-0.2.0.json.gz`

The saved disk of a player of unkernel **0.2.0-261121-e69adda**, made by that release itself in Chrome on 28 Dec 2026 (its SDK, its
`unkernel.wasm`, its Alpine image), then its IndexedDB database read out: each store's keys and values, bytes in base64.

What the player had: `/home/pilot/notes.txt`, `mine.sh`, `photo.bin` (200 000 random bytes, its SHA-256 in `photo.sha`), `/etc/obc-mine`
and the package `tree` installed by `apk`. `tests/e2e/obc-disk.e2e.test.ts` puts it back in a page and starts today's kernel on it.

It cannot be made again by the current release: keep it.
