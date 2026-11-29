/**
 * Resting a conversation the host still holds whose child was given up
 * before it ran there: its park marker is written naming this host's
 * wake file, as a park writes it, so a sender's wake reaches the watch
 * the host then keeps (F167). One a stopping host couldn't wake after
 * its child crashed mid-turn loses that marker, so the next start
 * resumes it (F139).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leaveToStart, restGivenUp } from "../../../host/engine/given-up.ts";
import {
	type ParkPresence,
	parkPresence,
} from "../../../host/engine/park-presence.ts";
import { parking } from "../../../host/engine/parking.ts";
import type { RosterEntry } from "../../../lib/core/session/roster.ts";
import {
	askWake,
	parkedPath,
	readParked,
	writeParked,
} from "../../../lib/internal/session/park.ts";
import { type Presence, presenceFileName } from "../../../lib/mesh/presence.ts";
import { until } from "../../support/until.ts";

const A = "a0000000-0000-4000-8000-000000000001";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "given-up-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** The roster's entry for `A`, with a quest. */
function entry(): RosterEntry {
	return {
		sessionId: A,
		file: join(dir, `${A}.jsonl`),
		cwd: dir,
		attended: false,
		quest: "QEST-1",
		since: "2026-11-23T02:00:00.000Z",
	};
}

/** A host's parking, whose wakes `asking` hears, and where its markers lie. */
function hostParking(runs = false, presence?: ParkPresence) {
	const asking = vi.fn((_sessionId: string) => Promise.resolve());
	const parked = parking({
		stateDir: join(dir, "engine"),
		stop: async () => undefined,
		asking: () => asking,
		report: vi.fn(),
		...(presence ? { presence } : {}),
	});
	const takenOn: string[] = [];
	const parks = join(dir, "parks");
	const place = {
		runs: () => runs,
		wakeFile: (sessionId: string) => parked.wakeFile(sessionId),
		watches: (sessionId: string) => parked.watches(sessionId),
		takeOn: (held: RosterEntry) => {
			takenOn.push(held.sessionId);
			parked.rests(held.sessionId);
		},
		folder: parks,
		// A boot a second past the epoch, so a marker dated at the epoch is an
		// earlier boot's on any machine, the Mac's too, which says no boot.
		booted: () => 1000,
		pid: 31337,
	};
	return { asking, parked, takenOn, parks, place };
}

/** What a child that crashed mid-turn leaves in its presence: busy, its dead process named. */
const crashLeft: Presence = {
	session: A,
	addresses: ["1DZYLJ"],
	groups: [],
	worksOn: "",
	owns: [],
	busy: true,
	state: "busy",
	since: "2026-11-28T01:50:00.000Z",
	owner: { pid: 40, startedAt: 1000 },
	hosted: { host: "work-background", conversation: A },
	at: "2026-11-28T01:50:00.000Z",
};

describe("a given-up child's conversation, as its presence says", () => {
	/** A host whose parking says parks and wakes in presences under the case's folder. */
	async function speaking() {
		const presences = join(dir, "presence");
		await mkdir(presences, { recursive: true });
		const file = join(presences, presenceFileName(A));
		writeFileSync(file, JSON.stringify(crashLeft));
		const host = hostParking(
			false,
			parkPresence({ report: vi.fn(), dir: presences }),
		);
		const says = (): Presence => JSON.parse(readFileSync(file, "utf8"));
		return { host, says };
	}

	it("stands parked, with its wake, once the host rests it after its process ended, and wakes at a question's wake", async () => {
		const { host, says } = await speaking();

		restGivenUp(entry(), host.place);

		expect(says()).toMatchObject({
			busy: false,
			state: "parked",
			wake: host.parked.wakeFile(A),
		});
		expect(says().since, "no turn runs").toBeUndefined();
		expect(askWake(A, "2f95756a", host.parks), "a sender asked").toBe(true);
		await until("the question's wake to wake it", () =>
			host.asking.mock.calls.some(([id]) => id === A),
		);
		host.parked.unwatch(A);
	});

	it("reads running as a wake starts it, parked again where that wake left it resting", async () => {
		const { host, says } = await speaking();
		restGivenUp(entry(), host.place);

		const settled = host.parked.waking(A);
		expect(says().state, "running before its start passes its gates").toBe(
			"listening",
		);
		expect(says().wake).toBeUndefined();
		settled();
		expect(says(), "a wake that started nothing").toMatchObject({
			state: "parked",
			wake: host.parked.wakeFile(A),
		});

		const ran = host.parked.waking(A);
		host.parked.unwatch(A);
		ran();
		expect(says().state, "a wake that started it").toBe("listening");
	});
});

describe("a given-up child's conversation", () => {
	it("rests with a park marker naming this host's wake file, and wakes at a sender's wake", async () => {
		const host = hostParking();

		expect(restGivenUp(entry(), host.place), "rested").toBeUndefined();

		const marker = readParked(A, host.parks);
		expect(marker, "its marker, as a park writes it").toMatchObject({
			session: A,
			sessionFile: entry().file,
			cwd: dir,
			quest: "QEST-1",
			pid: 31337,
			wake: host.parked.wakeFile(A),
		});
		expect(host.takenOn, "taken on as a resting one").toEqual([A]);
		expect(askWake(A, "2f95756a", host.parks), "a sender asked").toBe(true);
		await until("the sender's wake to wake it", () =>
			host.asking.mock.calls.some(([id]) => id === A),
		);
		host.parked.unwatch(A);
	});

	it("keeps a marker naming this host's wake already, resting it as restsParked would", () => {
		const host = hostParking();
		const before = {
			session: A,
			sessionFile: entry().file,
			cwd: dir,
			addresses: ["A1B2C3"],
			parkedAt: "2026-11-23T01:00:00.000Z",
			pid: 4242,
			wake: host.parked.wakeFile(A),
		};
		writeParked(before, host.parks);

		expect(restGivenUp(entry(), host.place)).toBeUndefined();

		expect(readParked(A, host.parks), "its own park's marker kept").toEqual(
			before,
		);
		expect(host.takenOn).toEqual([A]);
		host.parked.unwatch(A);
	});

	it("is refused, writing and watching nothing, while this host runs it", () => {
		const host = hostParking(true);

		expect(restGivenUp(entry(), host.place)).toBe("this host runs it now");

		expect(readParked(A, host.parks), "no marker written").toBeUndefined();
		expect(host.takenOn).toEqual([]);
	});

	it("is refused, leaving its marker, while another host's wake holds it", () => {
		const host = hostParking();
		const elsewhere = {
			session: A,
			sessionFile: entry().file,
			cwd: dir,
			addresses: [],
			parkedAt: "2026-11-23T01:00:00.000Z",
			pid: 4242,
			wake: join(dir, "other-host", A, "wake"),
		};
		writeParked(elsewhere, host.parks);

		expect(restGivenUp(entry(), host.place)).toBe(
			`its marker names another holder's wake, ${elsewhere.wake}`,
		);

		expect(readParked(A, host.parks), "the other host's marker").toEqual(
			elsewhere,
		);
		expect(host.takenOn).toEqual([]);
	});

	// F30: a holder of an earlier boot runs nothing now.
	it("writes over a marker from an earlier boot, naming this host's wake", async () => {
		const host = hostParking();
		writeParked(
			{
				session: A,
				sessionFile: entry().file,
				cwd: dir,
				addresses: [],
				parkedAt: "2026-11-20T01:00:00.000Z",
				pid: 4242,
				wake: join(dir, "other-host", A, "wake"),
			},
			host.parks,
		);
		const longAgo = new Date(0);
		await utimes(parkedPath(A, host.parks), longAgo, longAgo);

		expect(restGivenUp(entry(), host.place)).toBeUndefined();

		expect(readParked(A, host.parks)?.wake, "this host's wake").toBe(
			host.parked.wakeFile(A),
		);
		expect(host.takenOn).toEqual([A]);
		host.parked.unwatch(A);
	});

	// F25: a sender is never sent to a wake nothing watches.
	it("takes back the marker it wrote when taking it on fails", () => {
		const host = hostParking();
		const place = {
			...host.place,
			takeOn: () => {
				throw new Error("no watch");
			},
		};

		expect(() => restGivenUp(entry(), place)).toThrow("no watch");

		expect(readParked(A, host.parks), "no marker left").toBeUndefined();
	});

	it("keeps a marker it didn't write when taking it on fails", () => {
		const host = hostParking();
		const before = {
			session: A,
			sessionFile: entry().file,
			cwd: dir,
			addresses: ["A1B2C3"],
			parkedAt: "2026-11-23T01:00:00.000Z",
			pid: 4242,
			wake: host.parked.wakeFile(A),
		};
		writeParked(before, host.parks);
		const place = {
			...host.place,
			takeOn: () => {
				throw new Error("no watch");
			},
		};

		expect(() => restGivenUp(entry(), place)).toThrow("no watch");

		expect(readParked(A, host.parks), "its own park's marker").toEqual(before);
	});

	// F23, F26, F27: a wake's give-up keeps the sleeper that woke it, with
	// the refusal and carried calls it holds, and writes back the marker
	// its pi's start cleared, so a sender still finds where to wake it.
	it("keeps the watch that woke it, writing back only its marker", async () => {
		const host = hostParking();
		host.parked.rests(A);

		expect(restGivenUp(entry(), host.place), "rested").toBeUndefined();

		expect(host.takenOn, "not taken on again").toEqual([]);
		expect(readParked(A, host.parks)?.wake, "its marker back").toBe(
			host.parked.wakeFile(A),
		);
		expect(askWake(A, "2f95756a", host.parks), "a sender asked").toBe(true);
		await until("the sender's wake to reach the first watch", () =>
			host.asking.mock.calls.some(([id]) => id === A),
		);
		host.parked.unwatch(A);
	});
});

// F139: a stop that refused the wake of one whose child crashed mid-turn
// leaves it for the next start to resume, rather than resting it parked.
describe("a conversation left for the next start", () => {
	/** A marker for `A`, naming `wake`, dated this boot. */
	function markerNaming(wake: string) {
		return {
			session: A,
			sessionFile: entry().file,
			cwd: dir,
			addresses: [],
			parkedAt: "2026-11-23T01:00:00.000Z",
			pid: 4242,
			wake,
		};
	}

	it("loses the marker naming this host's wake, so the next start's restsParked declines it", () => {
		const host = hostParking();
		expect(restGivenUp(entry(), host.place)).toBeUndefined();

		expect(leaveToStart(entry(), host.place), "left").toBeUndefined();

		expect(readParked(A, host.parks), "no marker left").toBeUndefined();
		host.parked.unwatch(A);
	});

	it("is refused, leaving its marker, while another holder's wake holds it", () => {
		const host = hostParking();
		const elsewhere = markerNaming(join(dir, "other-host", A, "wake"));
		writeParked(elsewhere, host.parks);

		expect(leaveToStart(entry(), host.place)).toBe(
			`its marker names another holder's wake, ${elsewhere.wake}`,
		);

		expect(readParked(A, host.parks)).toEqual(elsewhere);
	});

	it("is refused, leaving its marker, while this host runs it", () => {
		const host = hostParking(true);
		const own = markerNaming(host.parked.wakeFile(A));
		writeParked(own, host.parks);

		expect(leaveToStart(entry(), host.place)).toBe("this host runs it now");

		expect(readParked(A, host.parks)).toEqual(own);
	});

	// F19 on #2423: a marker another holder writes once this host's was
	// read isn't the one cleared.
	it("leaves another holder's marker written as its own was checked", () => {
		const host = hostParking();
		const own = markerNaming(host.parked.wakeFile(A));
		writeParked(own, host.parks);
		const elsewhere = markerNaming(join(dir, "other-host", A, "wake"));
		const place = {
			...host.place,
			// Another holder parks it as this host asks where its wake is.
			wakeFile: (sessionId: string) => {
				writeParked(elsewhere, host.parks);
				return host.place.wakeFile(sessionId);
			},
		};

		expect(leaveToStart(entry(), place)).toBe(
			`its marker names another holder's wake, ${elsewhere.wake}`,
		);

		expect(readParked(A, host.parks), "the other holder's stands").toEqual(
			elsewhere,
		);
	});

	it("has nothing to clear where no marker stands", () => {
		const host = hostParking();

		expect(leaveToStart(entry(), host.place)).toBeUndefined();
	});
});
