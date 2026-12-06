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
import {
	parkPresence,
	pausedAsParked,
} from "../../../host/engine/park-presence.ts";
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

describe("who paused a parked conversation", () => {
	const parked: Presence = { ...busy, busy: false, state: "parked" };

	it("is its person where its presence says paused and names no cell", async () => {
		writeFileSync(file(), JSON.stringify({ ...parked, paused: true }));

		expect(await pausedAsParked(A, dir)).toBe("person");
	});

	it("is a cell where its presence names one, and nobody where it parked unpaused or has no presence", async () => {
		expect(await pausedAsParked(A, dir), "no presence").toBeUndefined();
		writeFileSync(file(), JSON.stringify(parked));
		expect(await pausedAsParked(A, dir), "parked unpaused").toBeUndefined();
		writeFileSync(
			file(),
			JSON.stringify({ ...parked, paused: true, pausedBy: "WCJQSG" }),
		);
		expect(await pausedAsParked(A, dir)).toBe("cell");
	});

	it("is nobody while its presence says paused and not parked, as a wake under way leaves it", async () => {
		writeFileSync(file(), JSON.stringify({ ...busy, state: "paused" }));

		expect(await pausedAsParked(A, dir)).toBeUndefined();
	});
});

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

	it("names the process it named before as it rests one parked again whose wake started nothing", () => {
		// With no process named, a census can never read it gone, however
		// long after its host lets it go.
		writeFileSync(file(), JSON.stringify(busy));
		const presence = parkPresence({ report: vi.fn(), dir, now: () => AT });

		presence.parked(A, WAKE);
		presence.woken(A);
		expect(says().owner, "none while it starts").toBeUndefined();
		presence.parked(A, WAKE);

		expect(says()).toMatchObject({ state: "parked", owner: busy.owner });
	});

	it("names the boot it wakes in through a reboot and a host restarted mid-wake", () => {
		// A link stands an ownerless woken presence only in the boot it names.
		writeFileSync(
			file(),
			JSON.stringify({ ...busy, owner: { ...busy.owner, bootId: "boot-a" } }),
		);
		const boot = () => "boot-b";
		parkPresence({ report: vi.fn(), dir, now: () => AT, boot }).parked(A, WAKE);
		parkPresence({ report: vi.fn(), dir, now: () => AT, boot }).woken(A);
		expect(says(), "read back from disk").toMatchObject({
			state: "listening",
			boot: "boot-b",
		});

		// The next host knows no owner to give back, as one restarted does.
		const next = parkPresence({ report: vi.fn(), dir, now: () => AT, boot });
		next.parked(A, WAKE);
		expect(says(), "a park names none").not.toHaveProperty("boot");
		next.woken(A);

		expect(says()).toMatchObject({ state: "listening", boot: "boot-b" });
	});

	it("keeps the process a woken one's own pi named as it rests it parked again", () => {
		writeFileSync(file(), JSON.stringify(busy));
		const presence = parkPresence({ report: vi.fn(), dir, now: () => AT });
		presence.parked(A, WAKE);
		presence.woken(A);
		const itsOwn = { pid: 41, startedAt: 2000 };
		writeFileSync(file(), JSON.stringify({ ...says(), owner: itsOwn }));

		presence.parked(A, WAKE);

		expect(says().owner).toEqual(itsOwn);
	});

	it("writes none for a conversation that has no presence", () => {
		const report = vi.fn();

		parkPresence({ report, dir, now: () => AT }).parked(A, WAKE);

		expect(existsSync(file()), "no presence file was written").toBe(false);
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
