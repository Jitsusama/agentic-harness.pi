/**
 * A peer's older addresses on a room, whose own sessions of a quest lie
 * beside its README rather than in it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepSeatSessions } from "../../../lib/internal/quest/sessions/seat-sessions.ts";
import {
	addressesOf,
	olderAddresses,
	olderAddressesOff,
} from "../../../lib/mesh/address.ts";

let root: string;
const session = "01a15f3a-2255-7463-9909-afa624b025fe";

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-address-seat-"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

const records = () => ({
	sessions: join(root, "sessions"),
	quests: join(root, "quests"),
});

/** A quest whose README lists nobody, and its folder. */
function quest(id: string): string {
	const dir = join(root, "quests", id);
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "README.md"), "sessions: []\n", "utf8");
	return dir;
}

/** Keep the session beside the README of the quest at `dir`, as a room does. */
function keptBeside(dir: string): void {
	keepSeatSessions(dir, { sessions: [{ id: session }], gone: [] });
}

describe("a peer's older addresses on a room", () => {
	beforeEach(() => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/worker.sock");
	});

	// The round on #2882: read from the README's text alone, a room's
	// session answered to no quest it was attached to beside its own.
	it("name a quest whose file beside the README lists the session", () => {
		keptBeside(quest("QEST-20261021-AF7P9P"));
		quest("QEST-20261021-7M6JKG");

		expect(olderAddresses(session, records())).toEqual(["AF7P9P"]);
		expect(addressesOf(session, records())).toEqual(["AF7P9P", "24B025FE"]);
	});

	it("name the same read off the thread", async () => {
		keptBeside(quest("QEST-20261021-AF7P9P"));
		quest("QEST-20261021-7M6JKG");

		expect(await olderAddressesOff(session, records())).toEqual(["AF7P9P"]);
	});
});

describe("a peer's older addresses on a machine a person sits at", () => {
	it("leave a file beside the README unread", async () => {
		keptBeside(quest("QEST-20261021-AF7P9P"));

		expect(olderAddresses(session, records())).toEqual([]);
		expect(await olderAddressesOff(session, records())).toEqual([]);
	});
});
