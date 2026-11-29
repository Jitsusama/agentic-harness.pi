/**
 * What a hosted conversation's presence says while its host speaks for
 * it: parked as the host rests it, running as the host wakes it, and
 * nothing where it has no presence, a failure reported, never thrown.
 */
import {
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parkPresence } from "../../../host/engine/park-presence.ts";
import { type Presence, presenceFileName } from "../../../lib/mesh/presence.ts";

const A = "a0000000-0000-4000-8000-000000000001";
const WAKE = "/run/pi-host/a/wake";
const AT = new Date("2026-11-28T01:56:00.000Z");

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "park-presence-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

const busy: Presence = {
	session: A,
	addresses: ["1DZYLJ"],
	groups: [],
	worksOn: "",
	owns: [],
	busy: true,
	state: "busy",
	owner: { pid: 40, startedAt: 1000 },
	at: "2026-11-28T01:50:00.000Z",
};

const file = () => join(dir, presenceFileName(A));
const says = (): Presence => JSON.parse(readFileSync(file(), "utf8"));

describe("a presence the host speaks for", () => {
	it("says parked with its wake as the host rests it, and running as it wakes", () => {
		writeFileSync(file(), JSON.stringify(busy));
		const report = vi.fn();
		const presence = parkPresence({ report, dir, now: () => AT });

		presence.parked(A, WAKE);
		expect(says()).toMatchObject({ busy: false, state: "parked", wake: WAKE });
		presence.woken(A);
		expect(says().state).toBe("listening");
		expect(says().wake).toBeUndefined();
		expect(report).not.toHaveBeenCalled();
	});

	it("writes none for a conversation that has no presence", () => {
		const report = vi.fn();

		parkPresence({ report, dir, now: () => AT }).parked(A, WAKE);

		expect(existsSync(file())).toBe(false);
		expect(report).not.toHaveBeenCalled();
	});

	it("reports a rewrite that fails rather than failing the park", () => {
		writeFileSync(file(), JSON.stringify(busy));
		const report = vi.fn();
		const failing = parkPresence({
			report,
			dir,
			now: () => {
				throw new Error("no clock");
			},
		});

		expect(() => failing.parked(A, WAKE)).not.toThrow();
		expect(report).toHaveBeenCalledOnce();
		expect(says().state, "left as it was").toBe("busy");
	});
});
