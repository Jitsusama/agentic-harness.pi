/**
 * A process's start in ticks since boot, read from /proc.
 */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { NestedListing } from "../../../lib/internal/process/nested.ts";
import { MACHINES_OWN } from "../../../lib/internal/process/pid-namespace.ts";
import {
	holderStanding,
	inItsSpace,
	listedOnce,
	type Nested,
	type SpacedOwner,
	startTicksFromProc,
	startTicksFromProcSync,
	type TickFacts,
	tickedStanding,
	tickFacts,
} from "../../../lib/internal/process-ticks.ts";

const hasProc = existsSync(`/proc/${process.pid}/stat`);

describe("a process's start in ticks", () => {
	it.runIf(hasProc)("is a count, the same each time it is read", async () => {
		const first = await startTicksFromProc(process.pid);

		expect(
			Number.isSafeInteger(first),
			`the start read from /proc, ${first}, is a whole count`,
		).toBe(true);
		expect(await startTicksFromProc(process.pid)).toBe(first);
	});

	it("is nothing for a process that is not there", async () => {
		expect(await startTicksFromProc(2 ** 30)).toBeUndefined();
	});

	it.runIf(hasProc)("reads the same at once as it does awaited", async () => {
		expect(startTicksFromProcSync(process.pid)).toBe(
			await startTicksFromProc(process.pid),
		);
		expect(startTicksFromProcSync(2 ** 30)).toBeUndefined();
	});
});

const BOOT = "boot-a";
const SEAT_A = "pid:[4026533008]";
const SEAT_B = "pid:[4026533999]";
/** When the machine booted, so a start in ticks has one in milliseconds. */
const BOOTED = 1_700_000_000_000;
const startedAt = (ticks: number): number => BOOTED + ticks * 10;

/**
 * A reader asking from `space`, whose own table holds each pid of
 * `table` at its start in ticks, and who sees `nested` below it.
 */
function reader(
	space: string | undefined,
	table: Record<number, number>,
	nested?: Nested,
): TickFacts {
	return {
		alive: (pid) => pid in table,
		startedAt: async (pid) => {
			const ticks = table[pid];
			return ticks === undefined ? undefined : startedAt(ticks);
		},
		startTicks: async (pid) => table[pid],
		bootId: () => BOOT,
		pidSpace: () => space,
		...(nested === undefined ? {} : { nested }),
	};
}

/** A seat's pi as its record names it: pid 2, started at `ticks`. */
function seat(ticks: number, pidSpace?: string): SpacedOwner {
	return {
		pid: 2,
		startedAt: startedAt(ticks),
		bootId: BOOT,
		startTicks: ticks,
		...(pidSpace === undefined ? {} : { pidSpace }),
	};
}

/** One listing, begun now, of processes counted below the reader. */
function listing(
	...processes: { pid: number; ticks: number; pidSpace?: string }[]
): NestedListing {
	return {
		began: Date.now(),
		whole: true,
		processes: processes.map(({ pid, ticks, pidSpace }) => ({
			pid,
			startTicks: ticks,
			startedAt: startedAt(ticks),
			...(pidSpace === undefined ? {} : { pidSpace }),
		})),
	};
}

describe("a recorded process counted in another pid namespace", () => {
	it("is not ended by the table of a reader beside it", async () => {
		// Each seat's pi is pid 2: the reader's own started at 900.
		const beside = reader(SEAT_A, { 2: 900 });

		expect(
			await tickedStanding(seat(500, SEAT_B), beside),
			"another seat's pid 2 names nobody in this seat's table, so the table can't say it ended",
		).toBe("unknown");
	});

	it("is not taken for the reader's own pid started at the same tick", async () => {
		// A room starts its seats together: both pid 2, both at 500.
		const beside = reader(SEAT_A, { 2: 500 });

		expect(
			await tickedStanding(seat(500, SEAT_B), beside),
			"the reader's own pi answering for another seat's would keep that seat's record alive after it ended",
		).toBe("unknown");
	});

	it("is ended by the table of a reader that counted it", async () => {
		const same = reader(SEAT_A, { 2: 900 });

		expect(await tickedStanding(seat(500, SEAT_A), same)).toBe("gone");
	});

	it("is judged by the reader's table where its record names no namespace", async () => {
		const beside = reader(SEAT_A, { 2: 900 });

		expect(await tickedStanding(seat(500), beside)).toBe("gone");
	});

	it("runs, to the machine's own namespace, while a process there counts itself as it", async () => {
		// Above every seat, pid 2 is a kernel thread started at boot.
		const above = reader(MACHINES_OWN, { 2: 7 }, async () =>
			listing({ pid: 2, ticks: 500, pidSpace: SEAT_B }),
		);

		expect(
			await tickedStanding(seat(500, SEAT_B), above),
			"a live seat's pi is found by the pid it counts itself as and its start",
		).toBe("running");
	});

	it("runs where its record was written before namespaces were kept", async () => {
		const above = reader(MACHINES_OWN, { 2: 7 }, async () =>
			listing({ pid: 2, ticks: 500, pidSpace: SEAT_B }),
		);

		expect(await tickedStanding(seat(500), above)).toBe("running");
	});

	it("runs where its record keeps no ticks, by its start in milliseconds", async () => {
		const above = reader(MACHINES_OWN, { 2: 7 }, async () =>
			listing({ pid: 2, ticks: 500 }),
		);
		const { startTicks: _none, ...plain } = seat(500, SEAT_B);

		expect(await tickedStanding(plain, above)).toBe("running");
	});

	it("has ended, to the machine's own namespace, when no process there is it", async () => {
		const above = reader(MACHINES_OWN, { 2: 7 }, async () =>
			listing(
				{ pid: 2, ticks: 777, pidSpace: SEAT_B },
				{ pid: 3, ticks: 500, pidSpace: SEAT_B },
				{ pid: 2, ticks: 500, pidSpace: SEAT_A },
			),
		);

		expect(
			await tickedStanding(seat(500, SEAT_B), above),
			"another start, another pid and another namespace's pid 2 are each somebody else",
		).toBe("gone");
	});

	it("is not taken for a neighbour started a tick later whose namespace can't be read", async () => {
		// Another account's seat: its link refuses, so it names no namespace.
		const above = reader(MACHINES_OWN, { 2: 7 }, async () =>
			listing({ pid: 2, ticks: 501 }),
		);

		expect(
			await tickedStanding(seat(500, SEAT_B), above),
			"a start ten milliseconds off is another process where the record keeps ticks",
		).toBe("gone");
	});

	it("is not ended by a listing that didn't see every process", async () => {
		// A /proc mounted to hide other accounts' processes lists fewer.
		const above = reader(MACHINES_OWN, { 2: 7 }, async () => ({
			...listing(),
			whole: false,
		}));

		expect(
			await tickedStanding(seat(500, SEAT_B), above),
			"a seat the listing couldn't have shown is not known to have ended",
		).toBe("unknown");
	});

	it("is not ended by a kept listing begun before it could speak for it", async () => {
		const young: SpacedOwner = {
			pid: 2,
			startedAt: Date.now() - 10_000,
			pidSpace: SEAT_B,
		};
		// Kept from half a second ago, as one walk a second allows.
		const kept = { ...listing(), began: Date.now() - 500 };
		const above = reader(MACHINES_OWN, { 2: 7 }, async () => kept);

		expect(
			await tickedStanding(young, above),
			"a listing begun within a minute of a record's start, and before the ask, may be older than the process",
		).toBe("unknown");
	});

	it("is ended by a listing read since it was asked after, however young", async () => {
		const young: SpacedOwner = {
			pid: 2,
			startedAt: Date.now() - 10_000,
			pidSpace: SEAT_B,
		};
		const above = reader(MACHINES_OWN, { 2: 7 }, async () => listing());

		expect(
			await tickedStanding(young, above),
			"its record was read before the listing began, so the listing is later than its start",
		).toBe("gone");
	});

	it("is judged by the reader's table where its namespace isn't one", async () => {
		const marred = { ...seat(500), pidSpace: 7 } as unknown as SpacedOwner;
		const above = reader(MACHINES_OWN, { 2: 500 }, async () => listing());

		expect(
			await tickedStanding(marred, above),
			"a namespace that isn't a name says nothing of where the pid was counted",
		).toBe("running");
	});

	it("is judged by its start where its ticks aren't a count", async () => {
		const marred = {
			...seat(500, SEAT_A),
			startTicks: "500",
		} as unknown as SpacedOwner;
		const same = reader(SEAT_A, { 2: 500 });

		expect(
			await tickedStanding(marred, same),
			"ticks that aren't a count decide nothing",
		).toBe("running");
	});

	it("can't be told by a reader that can't read its own namespace", async () => {
		const unread = reader(undefined, { 2: 900 }, async () => listing());

		expect(
			await tickedStanding(seat(500, SEAT_B), unread),
			"a reader that may be beside it can't say it ended",
		).toBe("unknown");
	});

	it("has ended where the machine has no pid namespaces at all", async () => {
		// As on a Mac, reading a record a room wrote.
		const mac = reader(undefined, { 2: 900 });

		expect(await tickedStanding(seat(500, SEAT_B), mac)).toBe("gone");
	});

	it("is handed to its host's own word once found from above", async () => {
		const above: TickFacts = {
			...reader(MACHINES_OWN, { 2: 7 }, async () =>
				listing({ pid: 2, ticks: 500, pidSpace: SEAT_B }),
			),
			sessionStanding: () => "gone",
		};
		const hosted = { ...seat(500, SEAT_B), host: "host", session: "a" };

		expect(
			await tickedStanding(hosted, above),
			"a conversation closed in a host that runs below is gone",
		).toBe("gone");
	});

	it("is not ended where the processes below can't be read", async () => {
		const above = reader(MACHINES_OWN, { 2: 7 }, async () => undefined);

		expect(await tickedStanding(seat(500, SEAT_B), above)).toBe("unknown");
	});

	it("has ended with its boot, nothing listed", async () => {
		let listed = 0;
		const above = reader(MACHINES_OWN, { 2: 7 }, async () => {
			listed += 1;
			return listing({ pid: 2, ticks: 500, pidSpace: SEAT_B });
		});

		expect(
			await tickedStanding(
				{ ...seat(500, SEAT_B), bootId: "boot-before" },
				above,
			),
		).toBe("gone");
		expect(listed).toBe(0);
	});

	it("runs to a seat whose own fence holds it, and is unknown to one that can't see it", async () => {
		const FENCE = "pid:[4026534111]";
		const holds = reader(SEAT_A, { 2: 900 }, async () =>
			listing({ pid: 2, ticks: 950, pidSpace: FENCE }),
		);

		expect(await tickedStanding(seat(950, FENCE), holds)).toBe("running");
		expect(await tickedStanding(seat(500, SEAT_B), holds)).toBe("unknown");
	});

	it("is looked for afresh when the listing that found it is seconds old", async () => {
		const asked: number[] = [];
		const old: NestedListing = {
			...listing({ pid: 2, ticks: 500, pidSpace: SEAT_B }),
			began: Date.now() - 10_000,
		};
		const above = reader(MACHINES_OWN, { 2: 7 }, async (since) => {
			asked.push(since);
			return asked.length === 1 ? old : listing();
		});

		expect(
			await tickedStanding(seat(500, SEAT_B), above),
			"a listing ten seconds old can say who was absent, not who still runs",
		).toBe("gone");
		expect(asked).toHaveLength(2);
		expect(
			asked[0],
			"the first ask wants a listing begun a minute after the record's start",
		).toBe(seat(500).startedAt + 60_000);
		expect(
			(asked[1] ?? 0) > old.began,
			`the second ask wants a listing begun after the first, ${old.began}, and asked for one after ${asked[1]}`,
		).toBe(true);
	});

	it("still runs when the listing read afresh holds it too", async () => {
		const old: NestedListing = {
			...listing({ pid: 2, ticks: 500, pidSpace: SEAT_B }),
			began: Date.now() - 10_000,
		};
		let asked = 0;
		const above = reader(MACHINES_OWN, { 2: 7 }, async () => {
			asked += 1;
			return asked === 1
				? old
				: listing({ pid: 2, ticks: 500, pidSpace: SEAT_B });
		});

		expect(await tickedStanding(seat(500, SEAT_B), above)).toBe("running");
		expect(asked).toBe(2);
	});
});

describe("an owner as a record keeps it", () => {
	it("names the pid namespace that counted its pid", () => {
		expect(
			inItsSpace({ pid: 2, startedAt: 1 }, { pidSpace: () => SEAT_A }),
		).toEqual({ pid: 2, startedAt: 1, pidSpace: SEAT_A });
	});

	it("names none where the machine keeps none", () => {
		expect(inItsSpace({ pid: 2, startedAt: 1 }, {})).toEqual({
			pid: 2,
			startedAt: 1,
		});
		expect(
			inItsSpace({ pid: 2, startedAt: 1 }, { pidSpace: () => undefined }),
		).toEqual({ pid: 2, startedAt: 1 });
	});
});

describe("one listing of the processes below, handed out again", () => {
	const MINUTES = 60_000;

	it("answers for an owner that started minutes before it began", async () => {
		let read = 0;
		const nested = listedOnce(() => {
			read += 1;
			return listing({ pid: 2, ticks: 500 });
		});

		const first = await nested(Date.now() - 5 * MINUTES);
		const second = await nested(Date.now() - 10 * MINUTES);

		expect(second).toBe(first);
		expect(read, "one reading of /proc serves both").toBe(1);
	});

	it("is read again a second on for an owner that started since it began", async () => {
		let read = 0;
		let clock = 0;
		const nested = listedOnce(
			() => {
				read += 1;
				return listing();
			},
			() => clock,
		);

		await nested(Date.now() - 5 * MINUTES);
		clock = 1000;
		await nested(Date.now() + MINUTES);

		expect(read).toBe(2);
	});

	it("is not read twice in a second, whoever is asked after", async () => {
		let read = 0;
		let clock = 0;
		const nested = listedOnce(
			() => {
				read += 1;
				return listing();
			},
			() => clock,
		);

		await nested(Date.now() - 5 * MINUTES);
		clock = 500;
		// A record whose start is in the future asks for a listing no
		// reading can be.
		const again = await nested(Date.now() + 60 * MINUTES);

		expect(read, "one walk of /proc a second, at most").toBe(1);
		expect(again?.processes).toEqual([]);
	});

	it("is read again once kept half a minute, whoever is asked after", async () => {
		let read = 0;
		let clock = 0;
		const nested = listedOnce(
			() => {
				read += 1;
				return listing();
			},
			() => clock,
		);

		await nested(Date.now() - 5 * MINUTES);
		clock = 31_000;
		await nested(Date.now() - 5 * MINUTES);

		expect(read, "a listing's age is counted by a clock nobody sets back").toBe(
			2,
		);
	});

	it("keeps no reading that failed", async () => {
		let read = 0;
		const nested = listedOnce(() => {
			read += 1;
			return undefined;
		});

		expect(await nested(0)).toBeUndefined();
		expect(await nested(0)).toBeUndefined();
		expect(read).toBe(2);
	});
});

// A harness from before namespaces were kept wrote such records, and
// its seats still run on rooms whose newer readers sit beside them.
describe("a holder whose record names no pid namespace", () => {
	/** A holder's standing to `facts`, and how often it was said untold. */
	async function asked(
		owner: SpacedOwner,
		facts: TickFacts,
	): Promise<{ standing: string; untold: number }> {
		let untold = 0;
		const standing = await holderStanding(owner, facts, () => {
			untold += 1;
		});
		return { standing, untold };
	}

	it("is not ended by a reader in a seat that can't find it", async () => {
		const beside = reader(SEAT_A, { 2: 900 });

		expect(
			await asked(seat(500), beside),
			"it may be another seat's pid 2, still running where this reader can't see",
		).toEqual({ standing: "unknown", untold: 1 });
	});

	it("is not ended there by a listing that holds nobody like it", async () => {
		const beside = reader(SEAT_A, { 2: 900 }, async () =>
			listing({ pid: 3, ticks: 500 }),
		);

		expect(
			await asked(seat(500), beside),
			"a seat's listing holds only what is counted below it",
		).toEqual({ standing: "unknown", untold: 1 });
	});

	it("runs where the reader finds it below", async () => {
		const over = reader(SEAT_A, { 2: 900 }, async () =>
			listing({ pid: 2, ticks: 500, pidSpace: SEAT_B }),
		);

		expect(await asked(seat(500), over)).toEqual({
			standing: "running",
			untold: 0,
		});
	});

	it("runs where the reader's own table holds it at its start", async () => {
		const same = reader(SEAT_A, { 2: 500 });

		expect(await asked(seat(500), same)).toEqual({
			standing: "running",
			untold: 0,
		});
	});

	it("has ended to the machine's first namespace, which saw every process", async () => {
		const above = reader(MACHINES_OWN, { 2: 7 }, async () =>
			listing({ pid: 3, ticks: 500, pidSpace: SEAT_B }),
		);

		expect(await asked(seat(500), above)).toEqual({
			standing: "gone",
			untold: 0,
		});
	});

	it("has ended where its record names another boot", async () => {
		const beside = reader(SEAT_A, { 2: 900 });

		expect(
			await asked({ ...seat(500), bootId: "boot-before" }, beside),
			"no process outlives the boot it started in",
		).toEqual({ standing: "gone", untold: 0 });
	});

	it("is ended by the namespace its record names, as any other", async () => {
		const same = reader(SEAT_A, { 2: 900 });

		expect(await asked(seat(500, SEAT_A), same)).toEqual({
			standing: "gone",
			untold: 0,
		});
	});

	it("is still ended there for whoever frees nothing by it", async () => {
		const beside = reader(SEAT_A, { 2: 900 });

		expect(await tickedStanding(seat(500), beside)).toBe("gone");
	});
});

describe("this machine's own account of the processes below it", () => {
	it.runIf(hasProc)("reads /proc into a listing", async () => {
		const read = await tickFacts.nested?.(0);

		expect(
			Array.isArray(read?.processes),
			`a machine with /proc lists who is counted below this process, and gave ${JSON.stringify(read)}`,
		).toBe(true);
	});
});
