/**
 * The stores the hourly sweeper speaks of: each pass's stamp is read
 * where its pass writes it, and each count a real pass writes is said
 * under its store's own words.
 *
 * Long because the engine folders' line and its stamp are said here
 * whole, each kind a pass leaves with a case of its own, beside the
 * four older stores' stamps.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type EnginePassAsking,
	enginePassLine,
	questStatuses,
	storeLines,
	storePasses,
} from "../../../extensions/work-integration/sweep-stores.ts";
import {
	agedResultsStamp,
	ageStoredResults,
} from "../../../lib/core/result/aging.ts";
import type { StoreHolds } from "../../../lib/core/session/engine-holding.ts";
import {
	engineFoldersStamp,
	sightEngineFolders,
	takeEngineFolders,
} from "../../../lib/core/session/engine-pass.ts";
import { rosterPath } from "../../../lib/core/session/roster.ts";
import {
	ageCompiledInState,
	agedCompiledStamp,
} from "../../../lib/internal/fence/compile-cache-aging.ts";
import { passesLine } from "../../../lib/internal/files/pass-said.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import {
	ReviewerArtifactsStore,
	runsSweptStamp,
} from "../../../lib/subagent/artifacts.ts";

const DAY = 24 * 60 * 60 * 1000;

let root = "";

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "sweep-stores-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A file of 100 bytes at `at`, last read and written thirty days ago. */
function old(at: string): void {
	writeFileSync(at, "x".repeat(100));
	const when = new Date(Date.now() - 30 * DAY);
	utimesSync(at, when, when);
}

/**
 * What the sweeper says a pass took, were the stamp of the store it
 * calls `what` the one at `stamp`: the line's parts after when the pass
 * began and ended.
 */
async function tookAsSaid(what: string, stamp: string): Promise<string[]> {
	const pass = storePasses().find((one) => one.what === what);
	if (pass === undefined) throw new Error(`no store is called ${what}`);
	const line = await passesLine([{ ...pass, stamp }]);
	return line.split(", ").slice(3);
}

/**
 * The counts the stamp at `stamp` holds beside its times, its bytes,
 * the folders it names as left for an input queued and the why of the
 * first whose store it couldn't tell of.
 */
function countsIn(stamp: string): string[] {
	const said: unknown = JSON.parse(readFileSync(stamp, "utf8"));
	if (typeof said !== "object" || said === null) return [];
	const apart = [
		"began",
		"ended",
		"full",
		"bytes",
		"heldBy",
		"queued",
		"untoldWhy",
	];
	return Object.keys(said)
		.filter((key) => !apart.includes(key))
		.sort();
}

/** The counts the sweeper says for the store it calls `what`. */
function countsSaidFor(what: string): string[] {
	const pass = storePasses().find((one) => one.what === what);
	return (pass?.counts ?? []).map(([key]) => key).sort();
}

it("names the five stores a bounded pass ages, each by its own stamp", () => {
	expect(storePasses().map(({ what, stamp }) => ({ what, stamp }))).toEqual([
		{
			what: "review rounds",
			stamp: join(stateDir("review"), "transcripts", ".runs-swept.json"),
		},
		{
			what: "fleet runs",
			stamp: join(stateDir("subagent-workflow"), ".runs-swept.json"),
		},
		{
			what: "tool results",
			stamp: join(stateDir("tool-results"), ".aged.json"),
		},
		{
			what: "compiled code",
			stamp: join(stateDir("node-compile-cache"), ".aged.json"),
		},
		{
			what: "engine folders",
			stamp: join(stateDir("host-engine"), ".passed.json"),
		},
	]);
});

describe("what a real pass stamps, as the sweeper says it", () => {
	it("says the run folders a bounded sweep removed, for rounds and for fleet runs", async () => {
		const store = new ReviewerArtifactsStore(root);
		const paths = store.paths("one", "fast");
		await store.writeJsonAtomic(paths.resultPath, { ok: true });
		const when = new Date(Date.now() - DAY);
		utimesSync(paths.runDir, when, when);

		await store.cleanupTerminalRuns({
			maxAgeMs: -1,
			maxRuns: 0,
			bounded: { most: { entries: 1_000, bytes: 1_000_000 }, everyMs: DAY },
		});

		const stamp = runsSweptStamp(root);
		expect(await tookAsSaid("review rounds", stamp)).toEqual([
			"rounds removed 1",
			"0.0 MiB",
		]);
		expect(await tookAsSaid("fleet runs", stamp)).toEqual([
			"runs removed 1",
			"0.0 MiB",
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("review rounds"),
		);
		expect(countsIn(stamp), "and for fleet runs").toEqual(
			countsSaidFor("fleet runs"),
		);
	});

	it("says the folders a pass over tool results read and the payloads it removed", async () => {
		mkdirSync(join(root, "one"));
		old(join(root, "one", "result-00000000000000aa.json"));
		mkdirSync(join(root, "two"));

		await ageStoredResults({ root, olderThanMs: 7 * DAY, everyMs: DAY });

		const stamp = agedResultsStamp(root);
		expect(await tookAsSaid("tool results", stamp)).toEqual([
			"folders read 2",
			"payloads removed 1",
			"0.0 MiB",
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("tool results"),
		);
	});

	it("says the entries and the empty folders a pass over compiled code removed", async () => {
		mkdirSync(join(root, "v1"));
		old(join(root, "v1", "entry"));
		// A folder left empty long ago goes; the one this pass empties
		// has only now changed, and waits.
		const empty = join(root, "v0");
		mkdirSync(empty);
		const when = new Date(Date.now() - 30 * DAY);
		utimesSync(empty, when, when);

		await ageCompiledInState(root);

		const stamp = agedCompiledStamp(root);
		expect(await tookAsSaid("compiled code", stamp)).toEqual([
			"entries removed 1",
			"empty folders removed 1",
			"0.0 MiB",
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("compiled code"),
		);
	});
});

const KEY = "work-attended";
const A = "a0000000-0000-4000-8000-000000000001";

/** Where the engine's folders and the rosters lie under the root. */
function engineUnder(): {
	engine: string;
	rosters: string;
	holds: (folder: string) => Promise<StoreHolds>;
} {
	return {
		engine: join(root, "host-engine"),
		rosters: join(root, "host-rosters"),
		// These cases' stores are filler, so each is said to hold
		// nothing unless a case says what one holds.
		holds: async () => ({ kind: "nothing" }),
	};
}

/**
 * A conversation's folder no roster holds, last written `days` ago,
 * beside a roster that holds nothing; marked as first seen unheld
 * `marked` days ago where that is given.
 */
function unheld(days: number, marked?: number, id = A): string {
	const { engine, rosters } = engineUnder();
	mkdirSync(rosters, { recursive: true });
	writeFileSync(
		rosterPath(KEY, rosters),
		JSON.stringify({ v: 1, key: KEY, sessions: [] }),
	);
	const folder = join(engine, KEY, id);
	mkdirSync(folder, { recursive: true });
	writeFileSync(join(folder, "durable.sqlite"), "x".repeat(5000));
	const then = new Date(Date.now() - days * DAY);
	utimesSync(join(folder, "durable.sqlite"), then, then);
	utimesSync(folder, then, then);
	if (marked !== undefined) {
		mkdirSync(join(engine, KEY, ".unheld"), { recursive: true });
		const mark = join(engine, KEY, ".unheld", id);
		writeFileSync(mark, "");
		const since = new Date(Date.now() - marked * DAY);
		utimesSync(mark, since, since);
	}
	return folder;
}

describe("what a real pass stamps, for the engine's folders", () => {
	it("says the folders a pass took and each kind it left", async () => {
		unheld(8, 8);

		await takeEngineFolders(engineUnder());

		const stamp = engineFoldersStamp(engineUnder().engine);
		expect(await tookAsSaid("engine folders", stamp)).toEqual([
			"folders taken 1",
			"taken with no store 0",
			"held by a roster and left 0",
			"rosters unread and left 0",
			"written within seven days and left 0",
			"not yet seen unheld seven days and left 0",
			"not a plain folder and left 0",
			"store still holding work and left 0",
			"bytes of those still holding work 0",
			"store that can't be read and left 0",
			"bytes of those that can't be read 0",
			"left for an input queued and not named 0",
			expect.stringMatching(/^0\.0 MiB$/),
		]);
		expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
			countsSaidFor("engine folders"),
		);
	});

	it.each([
		[
			"holds work",
			{ kind: "holding", tasks: 1, queued: 0 },
			[
				"store still holding work and left 1",
				expect.stringMatching(/^bytes of those still holding work [1-9]/),
				"store that can't be read and left 0",
				"bytes of those that can't be read 0",
			],
		],
		[
			"can't be read",
			{ kind: "untold", why: "not a database" },
			[
				"store still holding work and left 0",
				"bytes of those still holding work 0",
				"store that can't be read and left 1",
				expect.stringMatching(/^bytes of those that can't be read [1-9]/),
			],
		],
	] as const)(
		"says a folder left because its store %s under that kind's own words",
		async (_, holds, said) => {
			unheld(8, 8);

			await takeEngineFolders({
				...engineUnder(),
				holds: async () => holds,
			});

			const stamp = engineFoldersStamp(engineUnder().engine);
			expect((await tookAsSaid("engine folders", stamp)).slice(7, 11)).toEqual(
				said,
			);
			expect(countsIn(stamp), "every count the pass wrote is one said").toEqual(
				countsSaidFor("engine folders"),
			);
		},
	);
});

describe("enginePassLine", () => {
	/** A run begun at 07:00Z with nothing against a pass, reading under the root. */
	function asking(more: Partial<EnginePassAsking> = {}): EnginePassAsking {
		return {
			began: Date.UTC(2026, 11, 12, 7),
			env: {},
			onCall: async () => false,
			pass: engineUnder(),
			away: false,
			links: [],
			...more,
		};
	}

	const LEFT_NONE =
		"left: held by a roster 0; rosters unread 0; written within seven days 0; " +
		"not yet seen unheld seven days 0; not a plain folder 0; " +
		"store still holding work 0 (0 bytes); store that can't be read 0 (0 bytes)";

	it("takes what may go, and says the folders, the bytes freed and the seconds", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(asking());

		expect(line).toMatch(
			/^engine folders: took 1, [1-9][0-9]* bytes freed on the disk, in [0-9]+\.[0-9] s; of those taken, with no store 0; left: /,
		);
		expect(line.endsWith(LEFT_NONE), line).toBe(true);
		expect(existsSync(folder), "the folder").toBe(false);
	});

	it("says how many of those it took held no store", async () => {
		unheld(8, 8);

		const line = await enginePassLine(
			asking({
				pass: {
					...engineUnder(),
					holds: async () => ({ kind: "nothing", storeless: true }),
				},
			}),
		);

		expect(line).toMatch(
			/^engine folders: took 1, [^;]+; of those taken, with no store 1; left: /,
		);
	});

	it("says what it left for the work its store still holds, and names one left for an input queued", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(
			asking({
				pass: {
					...engineUnder(),
					holds: async () => ({ kind: "holding", tasks: 0, queued: 1 }),
				},
			}),
		);

		expect(existsSync(folder), "the folder").toBe(true);
		expect(line).toMatch(/^engine folders: took 0, 0 bytes freed /);
		expect(line).toMatch(
			/; store still holding work 1 \([1-9][0-9]* bytes\); store that can't be read 0 \(0 bytes\); left for an input still queued: work-attended\/a0000000-/,
		);
	});

	it.each([
		[12, ""],
		[13, " and 1 more"],
		[14, " and 2 more"],
	])(
		"names twelve of %i folders left for an input, and counts the rest",
		async (count, rest) => {
			const ids = Array.from(
				{ length: count },
				(_, n) => `a0000000-0000-4000-8000-0000000000${n + 10}`,
			);
			for (const [n, id] of ids.entries()) unheld(40 - n, 40 - n, id);

			const line = await enginePassLine(
				asking({
					pass: {
						...engineUnder(),
						holds: async () => ({ kind: "holding", tasks: 0, queued: 1 }),
					},
				}),
			);

			const named = line.split("left for an input still queued: ")[1];
			expect(named?.split(", ").length, named).toBe(12);
			expect(named?.endsWith(`${KEY}/${ids[11]}${rest}`), named).toBe(true);
		},
	);

	it("says what it left because its store couldn't be read, and the first with why", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(
			asking({
				pass: {
					...engineUnder(),
					holds: async () => ({ kind: "untold", why: "not a database" }),
				},
			}),
		);

		expect(existsSync(folder), "the folder").toBe(true);
		expect(line).toMatch(
			/; store still holding work 0 \(0 bytes\); store that can't be read 1 \([1-9][0-9]* bytes\), the first work-attended\/a0000000-0000-4000-8000-000000000001: not a database$/,
		);
	});

	it("marks a folder it sees unheld for the first time, and takes none that run", async () => {
		const folder = unheld(90);
		// Its key was sighted before: no first sighting.
		mkdirSync(join(engineUnder().engine, KEY, ".unheld"));

		const line = await enginePassLine(asking());

		expect(line).toMatch(
			/^engine folders: took 0, 0 bytes freed on the disk, in [0-9.]+ s; /,
		);
		expect(line).toContain("not yet seen unheld seven days 1");
		expect(existsSync(folder), "the folder").toBe(true);
		expect(
			existsSync(join(engineUnder().engine, KEY, ".unheld", A)),
			"its mark",
		).toBe(true);
	});

	it("takes none in a sweep begun outside the hours with the person here, and still marks", async () => {
		const folder = unheld(8);
		let asked = 0;

		const line = await enginePassLine(
			asking({
				began: Date.UTC(2026, 11, 12, 15),
				onCall: async () => {
					asked += 1;
					return false;
				},
			}),
		);

		expect(line).toBe(
			"engine folders: none taken this run: this sweep began at 15:00Z, " +
				"outside 06:00Z to 10:00Z, and the person is not away",
		);
		expect(asked, "asks about a call").toBe(0);
		expect(existsSync(folder), "the folder").toBe(true);
		expect(
			existsSync(join(engineUnder().engine, KEY, ".unheld", A)),
			"its mark",
		).toBe(true);
	});

	it("takes at any hour while the person is away", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(
			asking({ began: Date.UTC(2026, 11, 12, 15), away: true }),
		);

		expect(line).toContain("engine folders: took 1, ");
		expect(existsSync(folder), "the folder").toBe(false);
	});

	describe("while the hold's file stands", () => {
		/** Lay the hold beside the engine's folder, as a person would. */
		function held(): string {
			const hold = join(root, "engine-pass-held");
			writeFileSync(hold, "");
			return hold;
		}

		it("takes none in the hours, and says the file whole and what ends the hold", async () => {
			const folder = unheld(8, 8);
			const hold = held();

			const line = await enginePassLine(asking());

			expect(line).toBe(
				`engine folders: none taken this run: held by ${hold}, until that file is removed`,
			);
			expect(existsSync(folder), "the folder").toBe(true);
		});

		it("takes none at any hour while the person is away", async () => {
			const folder = unheld(8, 8);
			const hold = held();

			const line = await enginePassLine(
				asking({ began: Date.UTC(2026, 11, 12, 15), away: true }),
			);

			expect(line).toBe(
				`engine folders: none taken this run: held by ${hold}, until that file is removed`,
			);
			expect(existsSync(folder), "the folder").toBe(true);
		});

		it("says the hold before the hours, where the hours alone would hold the run", async () => {
			unheld(8, 8);
			const hold = held();

			const line = await enginePassLine(
				asking({ began: Date.UTC(2026, 11, 12, 15) }),
			);

			expect(line).toContain(`held by ${hold}`);
		});

		it("asks about no call, where a run in its hours would", async () => {
			unheld(8, 8);
			held();
			let asked = 0;
			const onCall = async () => {
				asked += 1;
				return false;
			};

			await enginePassLine(asking({ onCall }));

			expect(asked, "calls asked about").toBe(0);
		});

		it("takes none where it is laid after the run read it, as the call is asked about", async () => {
			const folder = unheld(8, 8);
			let hold = "";
			const onCall = async () => {
				hold = held();
				return false;
			};

			const line = await enginePassLine(asking({ onCall }));

			expect(line).toBe(
				`engine folders: none taken this run: held by ${hold}, until that file is removed`,
			);
			expect(existsSync(folder), "the folder").toBe(true);
		});

		it.skipIf(process.getuid?.() === 0)(
			"says so where whether the file stands can't be read",
			async () => {
				unheld(8, 8);
				chmodSync(root, 0o000);
				let line = "";
				try {
					line = await enginePassLine(asking());
				} finally {
					chmodSync(root, 0o700);
				}

				expect(line).toBe(
					`engine folders: none taken this run: whether the hold's file ${join(root, "engine-pass-held")} stands can't be read (EACCES)`,
				);
			},
		);

		it("still marks what a key sighted before holds", async () => {
			unheld(90);
			mkdirSync(join(engineUnder().engine, KEY, ".unheld"));
			held();

			await enginePassLine(asking());

			expect(
				existsSync(join(engineUnder().engine, KEY, ".unheld", A)),
				"the mark of the one seen unheld",
			).toBe(true);
		});

		it("holds the whole run by the hold its sighting ran under, where the file is removed before the pass", async () => {
			// The key is left unsighted under the hold; a pass in the
			// same run would stamp, and spend the key's first sighting.
			const folder = unheld(90);
			const other = join(engineUnder().engine, "work-background");
			mkdirSync(join(other, ".unheld"), { recursive: true });
			mkdirSync(join(other, A));
			const hold = held();
			const removedAsRead = async (): Promise<"held"> => {
				rmSync(hold, { force: true });
				return "held";
			};

			const line = await enginePassLine(
				asking({ pass: { ...engineUnder(), held: removedAsRead } }),
			);

			expect(line).toBe(
				`engine folders: none taken this run: held by ${hold}, until that file is removed`,
			);
			expect(existsSync(hold), "the hold's file").toBe(false);
			expect(existsSync(folder), "the folder").toBe(true);
			expect(
				existsSync(engineFoldersStamp(engineUnder().engine)),
				"a pass's stamp",
			).toBe(false);
		});

		it("says a pass it stopped midway was stopped by it, naming the file", async () => {
			const folder = unheld(8, 8);
			const begun = join(engineUnder().engine, KEY, `.gone-${A}`);
			mkdirSync(begun);
			writeFileSync(join(begun, "durable.sqlite-wal"), "x".repeat(5000));
			let reads = 0;
			let hold = "";
			// Read once as the run sights and once as its pass judges:
			// the hold is laid then, with the folder still to take.
			const laidAsJudged = async (): Promise<"unheld"> => {
				reads += 1;
				if (reads === 2) hold = held();
				return "unheld";
			};

			const line = await enginePassLine(
				asking({ pass: { ...engineUnder(), held: laidAsJudged } }),
			);

			expect(line).toMatch(
				/^engine folders: took 1, [1-9][0-9]* bytes freed on the disk, in [0-9.]+ s, stopped by the hold at /,
			);
			expect(line).toContain(
				`, stopped by the hold at ${hold}; of those taken, with no store 0; left: `,
			);
			expect(existsSync(folder), "the folder still to take").toBe(true);
		});

		it.skipIf(process.getuid?.() === 0)(
			"says a pass stopped by doubt was stopped by doubt, and names no file as standing",
			async () => {
				const folder = unheld(8, 8);
				const other = join(engineUnder().engine, "work-background");
				mkdirSync(join(other, ".unheld"), { recursive: true });
				mkdirSync(join(other, A));
				let reads = 0;
				// Read once for each key as the run sights, then as its
				// pass judges the first key: the hold's name can't be
				// looked at from then on, as the pass finds at the second.
				const unreadAsJudged = async (): Promise<"unheld"> => {
					reads += 1;
					if (reads === 3) chmodSync(root, 0o000);
					return "unheld";
				};
				let line = "";
				try {
					line = await enginePassLine(
						asking({ pass: { ...engineUnder(), held: unreadAsJudged } }),
					);
				} finally {
					chmodSync(root, 0o700);
				}

				expect(line).toContain(
					`, stopped, since whether the hold's file ${join(root, "engine-pass-held")} stands can't be read (EACCES); of those taken, with no store 0; left: `,
				);
				expect(line).not.toContain("stopped by the hold at");
				expect(existsSync(folder), "the folder").toBe(true);
			},
		);

		it("takes nothing at a key's first sighting of what stood quiet, and marks nothing", async () => {
			const folder = unheld(90);
			held();

			await enginePassLine(asking());

			expect(existsSync(folder), "the folder").toBe(true);
			expect(
				existsSync(join(engineUnder().engine, KEY, ".unheld")),
				"the key's marks' folder",
			).toBe(false);
		});

		it("takes what stood quiet at the first run after the file is removed", async () => {
			const folder = unheld(90);
			const hold = held();
			await enginePassLine(asking());

			rmSync(hold);
			const line = await enginePassLine(asking());

			expect(line).toMatch(/^engine folders: took 1, [1-9][0-9]* bytes freed /);
			expect(existsSync(folder), "the folder").toBe(false);
		});

		it("takes the run after the file is removed, with no restart", async () => {
			const folder = unheld(8, 8);
			const hold = held();
			await enginePassLine(asking());

			rmSync(hold);
			const line = await enginePassLine(asking());

			expect(line).toContain("engine folders: took 1, ");
			expect(existsSync(folder), "the folder").toBe(false);
		});
	});

	it("takes at a key's first sighting what stood quiet over seven days", async () => {
		const folder = unheld(90);

		const line = await enginePassLine(asking());

		expect(line).toMatch(/^engine folders: took 1, [1-9][0-9]* bytes freed /);
		expect(existsSync(folder), "the folder").toBe(false);
	});

	it("takes where a call can't be asked about, and says it couldn't ask", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(
			asking({ onCall: async () => undefined }),
		);

		expect(line).toMatch(/^engine folders: took 1, /);
		expect(
			line.endsWith(
				`${LEFT_NONE}; whether the person is on a call couldn't be asked`,
			),
			line,
		).toBe(true);
		expect(existsSync(folder), "the folder").toBe(false);
	});

	it("takes none under a call", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(asking({ onCall: async () => true }));

		expect(line).toBe(
			"engine folders: none taken this run: the person is on a call",
		);
		expect(existsSync(folder), "the folder").toBe(true);
	});

	it("takes none, saying why, where a call can't be asked about at all", async () => {
		const folder = unheld(8, 8);

		const line = await enginePassLine(
			asking({
				onCall: async () => {
					throw new Error("no program to ask");
				},
			}),
		);

		expect(line).toBe(
			"engine folders: none taken this run: the pass failed (no program to ask)",
		);
		expect(existsSync(folder), "the folder").toBe(true);
	});

	it("takes none beside an armed act", async () => {
		const folder = unheld(8, 8);
		const armed = join(root, "armed");
		writeFileSync(armed, "switch 1 a case\n");

		const line = await enginePassLine(
			asking({ env: { PI_SWEEP_ARMED: armed } }),
		);

		expect(line).toBe(
			"engine folders: none taken this run: the machine has an armed switch (a case)",
		);
		expect(existsSync(folder), "the folder").toBe(true);
	});

	it("takes none within three minutes of a switch or an install", async () => {
		const folder = unheld(8, 8);
		symlinkSync("/nowhere/at/all", join(root, "system"));

		const line = await enginePassLine(
			asking({ links: [join(root, "system")] }),
		);

		expect(line).toBe(
			"engine folders: none taken this run: the machine switched or took an install within three minutes",
		);
		expect(existsSync(folder), "the folder").toBe(true);
	});

	it("takes none where a pass began within 55 minutes, and takes again at 55", async () => {
		const began = Date.now();
		const at = (minutes: number) =>
			asking({
				pass: { ...engineUnder(), now: () => began + minutes * 60_000 },
			});
		unheld(8, 8);
		await enginePassLine(at(0));
		const folder = unheld(8, 8);

		const line = await enginePassLine(at(54.9));

		expect(line).toBe(
			"engine folders: none taken this run: a pass began within 55 minutes",
		);
		expect(existsSync(folder), "the folder, within 55 minutes").toBe(true);

		expect(await enginePassLine(at(55))).toMatch(/^engine folders: took 1, /);
		expect(existsSync(folder), "the folder, at 55 minutes").toBe(false);
	});

	it("marks nothing and takes none where no engine folder stands", async () => {
		await sightEngineFolders(engineUnder());

		const line = await enginePassLine(asking());

		expect(line).toBe(
			"engine folders: none taken this run: no engine folder stands",
		);
		expect(existsSync(engineUnder().engine), "an engine folder").toBe(false);
	});

	it("says so where the engine's folder can't be read", async () => {
		writeFileSync(join(root, "host-engine"), "no folder");
		const unread = join(root, "host-engine", "under");

		const line = await enginePassLine(
			asking({ pass: { engine: unread, rosters: engineUnder().rosters } }),
		);

		expect(line).toBe(
			"engine folders: none taken this run: the engine's folder can't be read",
		);
	});
});

describe("questStatuses", () => {
	/** A quest's record of this status in a realm's folder of quests. */
	function quest(realm: string, id: string, status: string): void {
		const dir = join(root, realm, "quests", id);
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "README.md"),
			[
				"---",
				`id: ${id}`,
				"kind: quest",
				"parent: null",
				`status: ${status}`,
				"priority: active",
				"rank: 1",
				"started: 2026-12-01",
				"updated: 2026-12-01",
				"aliases: []",
				"sessions: []",
				"---",
				"",
				"# A Quest",
				"",
			].join("\n"),
		);
	}

	it("says each quest's status over every realm, the first realm to hold one saying it", () => {
		quest("first", "QEST-20261201-AAAAAA", "concluded");
		quest("first", "QEST-20261201-BBBBBB", "active");
		quest("second", "QEST-20261201-BBBBBB", "retired");
		quest("second", "QEST-20261201-CCCCCC", "paused");

		const statuses = questStatuses([
			join(root, "first"),
			join(root, "never-made"),
			join(root, "second"),
		]);

		expect([...(statuses ?? [])].sort()).toEqual([
			["QEST-20261201-AAAAAA", "concluded"],
			["QEST-20261201-BBBBBB", "active"],
			["QEST-20261201-CCCCCC", "paused"],
		]);
	});

	it("says none where a realm keeps quests and holds none, and nothing where no realm keeps any", () => {
		mkdirSync(join(root, "empty", "quests"), { recursive: true });

		expect(questStatuses([join(root, "empty")])?.size).toBe(0);
		expect(questStatuses([join(root, "never-made")])).toBeUndefined();
		expect(questStatuses([])).toBeUndefined();
	});
});

describe("storeLines", () => {
	it("gives the engine folders' count, the passes' stamps and then quests' scratch folders' count, weighing nothing past its moment", async () => {
		const lines = await storeLines(0);

		expect(lines.length, "the lines it gives").toBe(3);
		expect(
			lines[2]?.startsWith(
				"quests' scratch folders, counted and not weighed: ",
			),
			`the third line, ${lines[2]}`,
		).toBe(true);
		expect(
			lines[0]?.startsWith("host engine folders, counted: "),
			`the first line, ${lines[0]}`,
		).toBe(true);
		expect(
			lines[1]?.startsWith(
				"last bounded passes, as their stamps say: review rounds: ",
			),
			`the second line, ${lines[1]}`,
		).toBe(true);
	});
});
