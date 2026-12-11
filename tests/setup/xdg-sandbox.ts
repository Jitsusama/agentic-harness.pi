/**
 * Point every XDG directory at a throwaway tree, for the whole unit
 * suite.
 *
 * The code under test resolves its state, data and cache directories
 * through the XDG variables, falling back to the real `~/.local` when
 * they are unset. A test that never sets them therefore reads and
 * writes the developer's own files. That stayed invisible for as long
 * as nothing on a common path wrote anything, and stopped being
 * invisible the moment loading a quest began recording a session:
 * every test that loaded one deposited a record in the real registry,
 * under a pid belonging to a vitest worker that had since exited.
 *
 * A reader would later find that process gone, correctly conclude the
 * session had died, and offer it back as a tab to restore. Which is
 * precisely the bogus-offer behaviour the registry was built to end,
 * reintroduced through the test suite.
 *
 * Overriding HOME in each file was the existing habit and is not
 * enough: it only redirects the fallback, so it silently stops
 * working for anyone who has the XDG variables set. Setting them here
 * covers every test, including the ones nobody has written yet, which
 * is the only version of this that stays fixed.
 *
 * A test that wants its own sandbox still overrides these itself; it
 * is inheriting a safe default, not losing control.
 *
 * The sandbox sits in the run's temp directory, which temp-root.ts
 * removes when the run ends.
 */

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { useSecretStore } from "../../lib/core/internal/keyring/secrets.ts";
import { memorySecretStore } from "../support/memory-secret-store.ts";
import { dropHeldSession } from "./held-session.ts";

const sandbox = mkdtempSync(join(tmpdir(), "pi-xdg-sandbox-"));

process.env.XDG_STATE_HOME = join(sandbox, "state");
process.env.XDG_DATA_HOME = join(sandbox, "data");
process.env.XDG_CACHE_HOME = join(sandbox, "cache");
process.env.XDG_CONFIG_HOME = join(sandbox, "config");
// The machine's queue and each quest's weight live in the runtime
// directory's jobs folder, which every session on the machine reads.
process.env.XDG_RUNTIME_DIR = join(sandbox, "runtime");
// A Mac's host start names the runtime folder in AGENTS_RUNTIME_DIR,
// which is read before XDG_RUNTIME_DIR, so it would take a test back to
// the developer's own folder.
delete process.env.AGENTS_RUNTIME_DIR;
// A room names its node's quest store in these, which win over the XDG
// folders above, so a run there would reach the room's real quests.
delete process.env.PI_QUESTS_ROOT;
delete process.env.PI_QUEST_WORKSPACES;
// A room names where a copy of its queue's record goes for its node,
// which a test's queue would write its made-up record over.
delete process.env.PI_QUEUE_RECORD_COPY;
// A run of these tests that waited its turn in the queue was told its
// job's file, which a shell a test starts would say a machine in.
delete process.env.PI_QUEUE_SENT;
// A room's start names the person's zone for the strip, and a test
// that reads a time by the machine's clock would read it by that one.
delete process.env.PI_PERSON_ZONE;

// The desktop is the developer's too: a test that reaches someone
// through a notification must not put one on their screen.
process.env.PI_NOTIFY = "off";
// Nor may a restore hand sessions to the desktop's launcher to open.
process.env.PI_LAUNCHER = "off";
// Nor open a window in the desktop's sessions kitty in its place.
process.env.PI_SESSIONS_KITTY = "off";
// Nor may an opened window ask the developer's niri where to go.
delete process.env.NIRI_SOCKET;
// Nor may a reopen wake, or close, a window of the developer's.
process.env.PI_SETTLE = "off";
// Nor may a create on a room ask the developer's node to share a quest
// a test made up.
process.env.PI_QUEST_SHARE = "off";
// Nor may the sandbox the developer's session runs in reach what a
// test spawns, whose environment a strict parent's would change.
delete process.env.PI_SANDBOX;
// Nor is a test's session one the developer's node holds.
dropHeldSession(process.env);
// Nor may a test read or write the developer's keyring: credentials
// go to a keyring in memory, fresh for each test file.
useSecretStore(memorySecretStore());
