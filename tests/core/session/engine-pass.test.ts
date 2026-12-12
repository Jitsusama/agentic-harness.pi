/**
 * The host engine's folders go a bounded pass at a time, and only
 * what may.
 *
 * Long because every case judges one pass by the same made folders,
 * rosters and marks, and the hold's cases need a sighting and a pass
 * of those beside them to say what the hold kept.
 */
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import {
	chmod,
	mkdir,
	mkdtemp,
	rename,
	rm,
	symlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreHolds } from "../../../lib/core/session/engine-holding.ts";
import {
	engineFoldersStamp,
	enginePassHeldBy,
	enginePassHold,
	sightEngineFolders,
	takeEngineFolders,
} from "../../../lib/core/session/engine-pass.ts";
import {
	type HeldStatus,
	rosterPath,
} from "../../../lib/core/session/roster.ts";

const A = "a0000000-0000-4000-8000-000000000001";
const B = "b0000000-0000-4000-8000-000000000002";
const C = "c0000000-0000-4000-8000-000000000003";
const KEY = "work-attended";
const OTHER = "work-background";
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
/** The moment every case's pass begins at. */
const NOW = Date.UTC(2026, 11, 12, 7, 0, 0);
const LEFT = {
	held: 0,
	unknown: 0,
	recent: 0,
	undated: 0,
	odd: 0,
	holding: 0,
	holdingBytes: 0,
	storeless: 0,
	queued: [],
	queuedMore: 0,
	untold: 0,
	untoldBytes: 0,
};

let root: string;
let from: {
	engine: string;
	rosters: string;
	now: () => number;
	holds: (folder: string) => Promise<StoreHolds>;
};
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "engine-pass-"));
	from = {
		engine: join(root, "host-engine"),
		rosters: join(root, "host-rosters"),
		now: () => NOW,
		// These cases' stores are filler, so each is said to hold
		// nothing: what a store holds has its own cases beside these.
		holds: async () => ({ kind: "nothing" }),
	};
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

/** A roster for the key holding `held`, so every other id reads unheld. */
async function roster(held: readonly string[] = []): Promise<void> {
	await mkdir(from.rosters, { recursive: true });
	const sessions = held.map((sessionId) => ({
		sessionId,
		file: `/sessions/${sessionId}.jsonl`,
		cwd: "/work",
		attended: true,
		since: "2026-11-09T15:00:00.000Z",
	}));
	await writeFile(
		rosterPath(KEY, from.rosters),
		JSON.stringify({ v: 1, key: KEY, sessions }),
	);
}

/** Where a conversation's folder lies. */
function at(id: string, key = KEY): string {
	return join(from.engine, key, id);
}

/** Where a conversation's mark lies. */
function markOf(id: string, key = KEY): string {
	return join(from.engine, key, ".unheld", id);
}

/** A conversation's folder holding a store, last written `ago` before the pass. */
async function folder(id: string, ago: number, key = KEY): Promise<string> {
	await mkdir(at(id, key), { recursive: true });
	await writeFile(join(at(id, key), "durable.sqlite"), "x".repeat(5000));
	const then = new Date(NOW - ago);
	await utimes(join(at(id, key), "durable.sqlite"), then, then);
	await utimes(at(id, key), then, then);
	return at(id, key);
}

/** A mark saying `id` was first seen unheld `ago` before the pass. */
async function marked(id: string, ago: number, key = KEY): Promise<void> {
	await mkdir(join(from.engine, key, ".unheld"), { recursive: true });
	await writeFile(markOf(id, key), "");
	const then = new Date(NOW - ago);
	await utimes(markOf(id, key), then, then);
}

/** A folder that may go: unheld, quiet and marked `days` ago. */
async function ready(id: string, days = 8): Promise<string> {
	const made = await folder(id, days * DAY);
	await marked(id, days * DAY);
	return made;
}

/** The bytes a folder holds on the disk, by its blocks and its files'. */
function onDisk(folder: string): number {
	let blocks = lstatSync(folder).blocks;
	for (const name of readdirSync(folder))
		blocks += lstatSync(join(folder, name)).blocks;
	return blocks * 512;
}

/** When a mark says its folder was first seen unheld. */
function since(id: string): number {
	return lstatSync(markOf(id)).mtimeMs;
}

/** A key's folder sighted before: its marks' folder stands. */
async function sighted(key = KEY): Promise<void> {
	await mkdir(join(from.engine, key, ".unheld"), { recursive: true });
}

describe("sightEngineFolders", () => {
	it("marks a folder the first time it reads as unheld, and keeps that date after", async () => {
		await roster();
		await folder(A, DAY);
		await sighted();

		await sightEngineFolders(from);
		expect(since(A), "the mark's date at the first sighting").toBe(NOW);

		await sightEngineFolders({ ...from, now: () => NOW + 3 * HOUR });
		expect(since(A), "and three hours on").toBe(NOW);
	});

	it("takes the mark from a folder a roster holds again, and from one that is gone", async () => {
		await roster([A]);
		await folder(A, DAY);
		await marked(A, 8 * DAY);
		await folder(B, DAY);
		await marked(B, 8 * DAY);
		await marked(C, 8 * DAY);

		await sightEngineFolders(from);

		expect(existsSync(markOf(A)), "the held one's mark").toBe(false);
		expect(since(B), "the unheld one's keeps its date").toBe(NOW - 8 * DAY);
		expect(existsSync(markOf(C)), "the mark of a folder gone").toBe(false);
	});

	it("neither marks nor unmarks where the rosters can't all be read", async () => {
		// No roster for the key: held or not isn't known.
		await mkdir(from.rosters, { recursive: true });
		await folder(A, DAY);
		await folder(B, DAY);
		await marked(B, 8 * DAY);

		await sightEngineFolders(from);

		expect(existsSync(markOf(A)), "one never marked").toBe(false);
		expect(since(B), "one marked before").toBe(NOW - 8 * DAY);
	});

	it("dates again a mark whose date is ahead of the clock", async () => {
		await roster();
		await folder(A, DAY);
		await marked(A, -DAY);

		await sightEngineFolders(from);

		expect(since(A)).toBe(NOW);
	});

	it("makes nothing where there is no engine folder", async () => {
		await roster();

		await sightEngineFolders(from);

		expect(existsSync(from.engine), "an engine folder").toBe(false);
	});

	it("dates a mark at the folder's last write on a key's first sighting, so what stood quiet goes at the first pass", async () => {
		await roster();
		await folder(A, 9 * DAY);
		await folder(B, 3 * DAY);

		await sightEngineFolders(from);

		expect(since(A), "the one nine days quiet").toBe(NOW - 9 * DAY);
		expect(since(B), "the one three days quiet").toBe(NOW - 3 * DAY);
		expect(await takeEngineFolders(from)).toEqual({
			...LEFT,
			taken: 1,
			bytes: expect.any(Number),
			recent: 1,
		});
		expect(existsSync(at(A)), "the one nine days quiet").toBe(false);
		expect(existsSync(at(B)), "the one three days quiet").toBe(true);
	});

	it("dates a mark at the moment from a key's second sighting on, whatever the first marked", async () => {
		await roster([A]);
		await folder(A, 9 * DAY);
		await sightEngineFolders(from);
		expect(existsSync(markOf(A)), "a mark for the held one").toBe(false);

		// Let go since, and another come to light, both long quiet.
		await roster();
		await folder(B, 9 * DAY);
		await sightEngineFolders({ ...from, now: () => NOW + HOUR });

		expect(since(A), "the one let go since").toBe(NOW + HOUR);
		expect(since(B), "the one come to light since").toBe(NOW + HOUR);
	});

	it("dates a mark at the moment where a pass's stamp stands, marks' folder or none", async () => {
		await roster();
		await folder(A, 9 * DAY);
		await writeFile(engineFoldersStamp(from.engine), "{}");

		await sightEngineFolders(from);

		expect(since(A)).toBe(NOW);
	});

	it("dates a first sighting's mark no later than the clock", async () => {
		await roster();
		await folder(A, -DAY);

		await sightEngineFolders(from);

		expect(since(A)).toBe(NOW);
	});

	it.skipIf(process.getuid?.() === 0)(
		"keeps every mark where a key's folder won't list",
		async () => {
			await roster();
			await folder(A, 8 * DAY);
			await marked(A, 8 * DAY);
			// Entered but not listed: its marks' folder still lists.
			await chmod(join(from.engine, KEY), 0o300);

			await sightEngineFolders(from);

			await chmod(join(from.engine, KEY), 0o700);
			expect(since(A), "the mark's date").toBe(NOW - 8 * DAY);
		},
	);

	it("takes nothing from a folder a link at the marks' name leads to", async () => {
		// B is held, so its mark would be taken; "keep.me" names no
		// folder, so the closing sweep would take it.
		await roster([B]);
		await folder(A, DAY);
		await folder(B, DAY);
		const other = join(root, "other");
		await mkdir(other);
		await writeFile(join(other, "keep.me"), "kept");
		await writeFile(join(other, B), "kept");
		await symlink(other, join(from.engine, KEY, ".unheld"));

		await sightEngineFolders(from);

		expect(readdirSync(other).sort(), "what the other folder holds").toEqual(
			[B, "keep.me"].sort(),
		);
		expect(
			lstatSync(join(from.engine, KEY, ".unheld")).isSymbolicLink(),
			"the link stands as it was laid",
		).toBe(true);
	});
});

describe("the file that holds every pass", () => {
	/** Lay the hold beside the engine's folder. */
	async function held(): Promise<string> {
		await mkdir(root, { recursive: true });
		await writeFile(enginePassHold(from.engine), "");
		return enginePassHold(from.engine);
	}

	it("is named engine-pass-held, beside the engine's folder", () => {
		expect(enginePassHold(from.engine)).toBe(join(root, "engine-pass-held"));
		expect(enginePassHold("/state/pi/host-engine")).toBe(
			"/state/pi/engine-pass-held",
		);
	});

	it("lies in the package's state folder on a machine, as the guide says", () => {
		vi.stubEnv("XDG_STATE_HOME", "/home/skiff/.local/state");
		try {
			expect(enginePassHold()).toBe(
				"/home/skiff/.local/state/pi/agentic-harness.pi/engine-pass-held",
			);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("holds while it stands, and no longer once it is removed", async () => {
		expect(await enginePassHeldBy(from.engine), "before it is laid").toBe(
			undefined,
		);
		const hold = await held();
		expect(await enginePassHeldBy(from.engine), "while it stands").toEqual({
			file: hold,
		});

		await rm(hold);

		expect(await enginePassHeldBy(from.engine), "once removed").toBe(undefined);
	});

	it("holds by anything at its name: a folder, or a link that leads nowhere", async () => {
		await mkdir(enginePassHold(from.engine), { recursive: true });
		expect(await enginePassHeldBy(from.engine), "a folder").toEqual({
			file: enginePassHold(from.engine),
		});
		await rm(enginePassHold(from.engine), { recursive: true });

		await symlink(join(root, "nowhere"), enginePassHold(from.engine));
		expect(await enginePassHeldBy(from.engine), "a link").toEqual({
			file: enginePassHold(from.engine),
		});
	});

	it.skipIf(process.getuid?.() === 0)(
		"holds where its name can't be looked at: doubt takes nothing",
		async () => {
			await mkdir(from.engine, { recursive: true });
			await chmod(root, 0o000);
			try {
				expect(await enginePassHeldBy(from.engine)).toEqual({
					file: enginePassHold(from.engine),
					unread: "EACCES",
				});
			} finally {
				await chmod(root, 0o700);
			}
		},
	);

	it("holds nothing where its own folder is a plain file: nothing can stand there", async () => {
		await writeFile(join(root, "in-the-way"), "no folder");

		expect(
			await enginePassHeldBy(join(root, "in-the-way", "host-engine")),
		).toBe(undefined);
	});

	it("takes nothing that may go while it stands, and stamps no pass", async () => {
		await roster();
		await ready(A);
		const hold = await held();

		expect(await takeEngineFolders(from)).toEqual({ heldBy: { file: hold } });

		expect(existsSync(at(A)), "the folder").toBe(true);
		expect(existsSync(markOf(A)), "its mark").toBe(true);
		expect(existsSync(engineFoldersStamp(from.engine)), "a stamp").toBe(false);
	});

	it("takes again the run after it is removed, with nothing else done", async () => {
		await roster();
		await ready(A);
		const hold = await held();
		await takeEngineFolders(from);

		await rm(hold);

		expect(await takeEngineFolders(from)).toEqual({
			...LEFT,
			taken: 1,
			bytes: expect.any(Number),
		});
		expect(existsSync(at(A)), "the folder").toBe(false);
	});

	it("is read before whether a pass began lately, so a held run says the hold", async () => {
		await roster();
		await ready(A);
		await takeEngineFolders(from);
		const hold = await held();

		expect(
			await takeEngineFolders({ ...from, now: () => NOW + 60_000 }),
		).toEqual({ heldBy: { file: hold } });
	});

	it("stops a pass it is laid under before the pass's next folder", async () => {
		await roster();
		await ready(A, 9);
		await ready(B, 8);
		let reads = 0;
		// Read twice as the pass judges, then once more as it takes the
		// first: the hold is laid then, with the second still to go.
		let hold = "";
		const laidMidway = async (): Promise<HeldStatus> => {
			reads += 1;
			if (reads === 3) hold = await held();
			return "unheld";
		};

		const took = await takeEngineFolders({ ...from, held: laidMidway });

		// The pass says what stopped it: it did not run dry.
		expect(took).toMatchObject({ taken: 1, heldBy: { file: hold } });
		expect(
			JSON.parse(readFileSync(engineFoldersStamp(from.engine), "utf8")),
			"its stamp",
		).toMatchObject({ taken: 1, heldBy: { file: hold } });
		expect(existsSync(at(A)), "the one being taken as it was laid").toBe(false);
		expect(existsSync(at(B)), "the next").toBe(true);
	});

	it("stops a pass it is laid under as the pass judges: what a cut-off pass left in a key not yet walked stays", async () => {
		// Each key holds one that may go and what is left of one a
		// cut-off pass had begun on; the hold is laid as the first key
		// walked is judged, whichever that is.
		await roster();
		await writeFile(
			rosterPath(OTHER, from.rosters),
			JSON.stringify({ v: 1, key: OTHER, sessions: [] }),
		);
		await ready(A, 9);
		await folder(B, 9 * DAY, OTHER);
		await marked(B, 9 * DAY, OTHER);
		for (const key of [KEY, OTHER]) {
			const gone = join(from.engine, key, `.gone-${C}`);
			await mkdir(gone, { recursive: true });
			await writeFile(join(gone, "durable.sqlite-wal"), "x".repeat(5000));
		}
		let hold = "";
		const laidAtFirst = async (): Promise<HeldStatus> => {
			if (hold === "") hold = await held();
			return "unheld";
		};

		const took = await takeEngineFolders({ ...from, held: laidAtFirst });

		const left = [KEY, OTHER].filter((key) =>
			existsSync(join(from.engine, key, `.gone-${C}`)),
		);
		expect(left, "the keys whose leftover stays").toHaveLength(1);
		expect(took).toMatchObject({ taken: 1, heldBy: { file: hold } });
		expect(existsSync(at(A)), "one that may go").toBe(true);
		expect(existsSync(at(B, OTHER)), "the other that may go").toBe(true);
	});

	it("answers the hold a sighting ran under, and nothing where none stands", async () => {
		await roster();
		await folder(A, DAY);
		expect(await sightEngineFolders(from), "with no hold").toBe(undefined);

		const hold = await held();

		expect(await sightEngineFolders(from), "under the hold").toEqual({
			file: hold,
		});
	});

	it("sights a key never sighted where a pass has stamped: no first sighting is left to keep", async () => {
		// A first sighting dates at a last write only before any pass
		// has stamped; after one, leaving the key unsighted keeps
		// nothing and only puts off its marks by the hold's length.
		await roster();
		await folder(A, 9 * DAY);
		await writeFile(engineFoldersStamp(from.engine), JSON.stringify({}));
		await held();

		await sightEngineFolders(from);

		expect(since(A), "the mark of the one unheld").toBe(NOW);
	});

	it("goes on marking a key sighted before it was laid, and takes a mark away as ever", async () => {
		await roster([B]);
		await folder(A, DAY);
		await folder(B, DAY);
		await marked(B, DAY);
		await held();

		await sightEngineFolders(from);

		expect(since(A), "the unheld one's mark").toBe(NOW);
		expect(existsSync(markOf(B)), "the held one's mark").toBe(false);
	});

	it("gives a key no first sighting while it stands: nothing is marked and no marks' folder is made", async () => {
		await roster();
		await folder(A, 9 * DAY);
		await folder(B, 9 * DAY, OTHER);
		await writeFile(
			rosterPath(OTHER, from.rosters),
			JSON.stringify({ v: 1, key: OTHER, sessions: [] }),
		);
		await sighted(OTHER);
		await held();

		await sightEngineFolders(from);

		expect(
			existsSync(join(from.engine, KEY, ".unheld")),
			"the marks' folder of the key never sighted",
		).toBe(false);
		expect(existsSync(markOf(B, OTHER)), "the sighted key's mark").toBe(true);
	});

	it("keeps the first sighting whole for the first run after it is removed, which takes what stood quiet", async () => {
		await roster();
		await folder(A, 9 * DAY);
		await folder(B, 3 * DAY);
		const hold = await held();
		await sightEngineFolders(from);
		await sightEngineFolders({ ...from, now: () => NOW + HOUR });

		await rm(hold);
		const later = { ...from, now: () => NOW + 2 * HOUR };
		await sightEngineFolders(later);

		expect(since(A), "the one nine days quiet").toBe(NOW - 9 * DAY);
		expect(since(B), "the one three days quiet").toBe(NOW - 3 * DAY);
		expect(await takeEngineFolders(later)).toEqual({
			...LEFT,
			taken: 1,
			bytes: expect.any(Number),
			recent: 1,
		});
		expect(existsSync(at(A)), "the one nine days quiet").toBe(false);
		expect(existsSync(at(B)), "the one three days quiet").toBe(true);
	});
});

describe("takeEngineFolders", () => {
	it("removes a folder unheld, quiet and seen unheld for over seven days, and stamps what it took", async () => {
		await roster();
		const bytes = onDisk(await ready(A));

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 1, bytes, ...LEFT });
		expect(existsSync(at(A)), "the folder").toBe(false);
		expect(existsSync(markOf(A)), "its mark").toBe(false);
		expect(
			JSON.parse(readFileSync(engineFoldersStamp(from.engine), "utf8")),
		).toEqual({ began: NOW, ended: NOW, taken: 1, bytes, ...LEFT });
	});

	it("counts no read as a write: a store read in place, quiet over seven days, still goes", async () => {
		// Reading a store whose shared-memory file and log stand beside
		// it dates the shared-memory file at that moment and writes no
		// word: neither that file's date nor an empty log's counts.
		await roster();
		const made = await ready(A, 9);
		await writeFile(join(made, "durable.sqlite-shm"), "x".repeat(32768));
		await writeFile(join(made, "durable.sqlite-wal"), "");
		const quiet = new Date(NOW - 9 * DAY);
		await utimes(made, quiet, quiet);

		const took = await takeEngineFolders(from);

		expect(took).toMatchObject({ taken: 1 });
		expect(existsSync(made), "the folder").toBe(false);
	});

	it("counts the folder's own date: it is the one trace of a hold no sighting saw that wrote no word", async () => {
		// A host that held the conversation between two sightings and
		// wrote nothing made and removed files beside the store, which
		// only the folder's date says. The mark still stands a week old.
		await roster();
		const made = await ready(A, 9);
		await utimes(made, new Date(NOW - HOUR), new Date(NOW - HOUR));

		const took = await takeEngineFolders(from);

		expect(took).toMatchObject({ taken: 0, recent: 1 });
		expect(existsSync(made), "the folder").toBe(true);
	});

	it("dates a key's first sighting by the same last write: a store read in place is as quiet as it was", async () => {
		await roster();
		const made = await folder(A, 9 * DAY);
		await writeFile(join(made, "durable.sqlite-shm"), "x".repeat(32768));
		const quiet = new Date(NOW - 9 * DAY);
		await utimes(made, quiet, quiet);

		await sightEngineFolders(from);

		expect(since(A)).toBe(NOW - 9 * DAY);
	});

	it("counts a log that holds anything as a write, and a file of any other name", async () => {
		await roster();
		const logged = await ready(A, 9);
		await writeFile(join(logged, "durable.sqlite-wal"), "x".repeat(4096));
		const other = await ready(B, 9);
		await writeFile(join(other, "notes.json"), "{}");

		const took = await takeEngineFolders(from);

		expect(took).toMatchObject({ taken: 0, recent: 2 });
	});

	it("leaves and counts what a roster holds, what is written or marked within seven days, and what has no mark", async () => {
		await roster([A]);
		await ready(A);
		await folder(B, 6 * DAY);
		await marked(B, 8 * DAY);
		await folder(C, 8 * DAY);
		await marked(C, 6 * DAY);
		const unmarked = "d0000000-0000-4000-8000-000000000004";
		await folder(unmarked, 8 * DAY);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({
			taken: 0,
			bytes: 0,
			...LEFT,
			held: 1,
			recent: 1,
			undated: 2,
		});
		for (const id of [A, B, C, unmarked])
			expect(existsSync(at(id)), `the folder of ${id}`).toBe(true);
	});

	it("leaves one written or marked exactly seven days ago", async () => {
		await roster();
		await folder(A, 7 * DAY);
		await marked(A, 8 * DAY);
		await folder(B, 8 * DAY);
		await marked(B, 7 * DAY);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({
			taken: 0,
			bytes: 0,
			...LEFT,
			recent: 1,
			undated: 1,
		});
	});

	it("leaves and counts a folder whose rosters can't all be read", async () => {
		await roster();
		// The other key has no roster.
		await folder(A, 8 * DAY, OTHER);
		await marked(A, 8 * DAY, OTHER);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, unknown: 1 });
		expect(existsSync(at(A, OTHER)), "the folder").toBe(true);
	});

	it("leaves and counts a folder holding anything but plain files", async () => {
		await roster();
		await mkdir(join(await ready(A), "inside"));
		await utimes(at(A), new Date(NOW - 8 * DAY), new Date(NOW - 8 * DAY));
		await symlink("/etc", join(await ready(B), "elsewhere"));
		await utimes(at(B), new Date(NOW - 8 * DAY), new Date(NOW - 8 * DAY));

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, odd: 2 });
		expect(existsSync(join(at(A), "inside")), "the folder inside").toBe(true);
		expect(existsSync("/etc"), "what the link leads to").toBe(true);
	});

	it("touches nothing a link at a conversation's name or at a key's leads to", async () => {
		await roster();
		const elsewhere = join(root, "elsewhere");
		await mkdir(join(elsewhere, B), { recursive: true });
		await writeFile(join(elsewhere, "keep.me"), "kept");
		await writeFile(join(elsewhere, B, "durable.sqlite"), "kept");
		await mkdir(join(from.engine, KEY), { recursive: true });
		await symlink(elsewhere, at(A));
		await symlink(elsewhere, join(from.engine, OTHER));

		await sightEngineFolders(from);
		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT });
		expect(readdirSync(elsewhere).sort(), "what the links lead to").toEqual(
			[B, "keep.me"].sort(),
		);
		expect(readdirSync(join(elsewhere, B)), "and a folder in it").toEqual([
			"durable.sqlite",
		]);
	});

	/** The rosters' word for every folder: `first` once each, then `after`. */
	function heldLater(
		after: HeldStatus,
		then: () => Promise<void> = async () => {},
	): (id: string) => Promise<HeldStatus> {
		const read = new Set<string>();
		return async (id) => {
			if (!read.has(id)) {
				read.add(id);
				return "unheld";
			}
			await then();
			return after;
		};
	}

	it("puts back a folder a roster holds by the time it is moved aside, and counts it held", async () => {
		await roster();
		await ready(A);

		const took = await takeEngineFolders({ ...from, held: heldLater("held") });

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, held: 1 });
		expect(existsSync(join(at(A), "durable.sqlite")), "its store").toBe(true);
		expect(
			readdirSync(join(from.engine, KEY)).sort(),
			"its key's folder",
		).toEqual([".unheld", A].sort());
	});

	it("puts back a folder whose rosters can't be read by the time it is moved aside", async () => {
		await roster();
		await ready(A);

		const took = await takeEngineFolders({
			...from,
			held: heldLater("unknown"),
		});

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, unknown: 1 });
		expect(existsSync(join(at(A), "durable.sqlite")), "its store").toBe(true);
	});

	it("removes the one moved aside where its host made another in its place by then", async () => {
		await roster();
		const bytes = onDisk(await ready(A));

		const took = await takeEngineFolders({
			...from,
			held: heldLater("held", async () => {
				await mkdir(at(A));
				await writeFile(join(at(A), "durable.sqlite"), "newer");
			}),
		});

		expect(took).toEqual({ taken: 1, bytes, ...LEFT });
		expect(readFileSync(join(at(A), "durable.sqlite"), "utf8")).toBe("newer");
		expect(
			readdirSync(join(from.engine, KEY)).sort(),
			"its key's folder",
		).toEqual([".unheld", A].sort());
	});

	it("leaves moved aside, whole, a held folder that can't be put back for any other reason, at this pass and the next", async () => {
		await roster();
		await ready(A);
		const aside = join(from.engine, KEY, `.going-${A}`);

		const took = await takeEngineFolders({
			...from,
			// A plain file in its place: no folder a host made.
			held: heldLater("held", () => writeFile(at(A), "in the way")),
		});

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT });
		expect(existsSync(join(aside, "durable.sqlite")), "its store").toBe(true);

		const next = await takeEngineFolders({
			...from,
			now: () => NOW + 2 * HOUR,
		});

		expect(next).toEqual({ taken: 0, bytes: 0, ...LEFT });
		expect(existsSync(join(aside, "durable.sqlite")), "and a pass on").toBe(
			true,
		);
	});

	it("removes what is left of one a cut-off pass had begun to remove, and never puts it back", async () => {
		await roster();
		const gone = join(from.engine, KEY, `.gone-${A}`);
		await mkdir(gone, { recursive: true });
		await writeFile(join(gone, "durable.sqlite-wal"), "x".repeat(5000));
		const bytes = onDisk(gone);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 1, bytes, ...LEFT });
		expect(readdirSync(join(from.engine, KEY)), "its key's folder").toEqual([]);
	});

	it("leaves under the name of one begun on a folder that won't go whole, never to be put back", async () => {
		await roster();
		await ready(A);
		// Its host's last write lands as it is moved aside: a folder
		// among its files, which the removal won't walk.
		const late = async () => {
			await mkdir(join(from.engine, KEY, `.going-${A}`, "late"));
		};

		const took = await takeEngineFolders({
			...from,
			held: heldLater("unheld", late),
		});
		const again = await takeEngineFolders({
			...from,
			now: () => NOW + 2 * HOUR,
		});

		expect(took, "what the pass took").toMatchObject({ taken: 0 });
		expect(again, "what the next pass took").toMatchObject({ taken: 0 });
		expect(
			readdirSync(join(from.engine, KEY)).sort(),
			"its key's folder",
		).toEqual([".unheld", `.gone-${A}`].sort());
		expect(
			readdirSync(join(from.engine, KEY, `.gone-${A}`)),
			"what is left of it",
		).toEqual(["late"]);
	});

	it("leaves no folder half removed where it was: one that goes is gone whole", async () => {
		await roster();
		await ready(A);

		await takeEngineFolders(from);

		expect(readdirSync(join(from.engine, KEY)), "its key's folder").toEqual([
			".unheld",
		]);
		expect(readdirSync(join(from.engine, KEY, ".unheld")), "its marks").toEqual(
			[],
		);
	});

	it("stops at the most a pass frees, the longest quiet first, and is taken up an hour on", async () => {
		await roster();
		await ready(A, 9);
		const oldest = onDisk(await ready(B, 30));
		await ready(C, 8);

		const first = await takeEngineFolders({ ...from, mostBytes: oldest });

		expect(first).toEqual({ taken: 1, bytes: oldest, ...LEFT, full: true });
		expect(existsSync(at(B)), "the longest quiet").toBe(false);
		expect(existsSync(at(A)), "the next").toBe(true);

		const within = { ...from, now: () => NOW + HOUR - 1, mostBytes: oldest };
		expect(await takeEngineFolders(within), "within the hour").toBe("held-off");
		expect(existsSync(at(A)), "the next, within the hour").toBe(true);

		const later = { ...from, now: () => NOW + HOUR, mostBytes: oldest };
		expect(await takeEngineFolders(later), "an hour on").toMatchObject({
			taken: 1,
		});
		expect(existsSync(at(A)), "the next, an hour on").toBe(false);
		expect(existsSync(at(C)), "the last").toBe(true);
	});

	it("takes nothing more once its caller's moment has passed", async () => {
		await roster();
		await ready(A);

		const took = await takeEngineFolders({ ...from, until: 0 });

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT });
		expect(existsSync(at(A)), "the folder").toBe(true);
	});

	it("puts back a folder a cut-off pass left moved aside, and judges it as any other", async () => {
		await roster();
		await folder(A, DAY);
		await rename(at(A), join(from.engine, KEY, `.going-${A}`));

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 0, bytes: 0, ...LEFT, recent: 1 });
		expect(existsSync(join(at(A), "durable.sqlite")), "its store").toBe(true);
		expect(
			existsSync(join(from.engine, KEY, `.going-${A}`)),
			"the one moved aside",
		).toBe(false);
	});

	it("removes one left moved aside where a host has since made another in its place", async () => {
		await roster();
		const aside = join(from.engine, KEY, `.going-${A}`);
		await mkdir(aside, { recursive: true });
		await writeFile(join(aside, "durable.sqlite"), "x".repeat(5000));
		const bytes = onDisk(aside);
		await folder(A, 0);

		const took = await takeEngineFolders(from);

		expect(took).toEqual({ taken: 1, bytes, ...LEFT, recent: 1 });
		expect(existsSync(aside), "the one moved aside").toBe(false);
		expect(existsSync(join(at(A), "durable.sqlite")), "the newer").toBe(true);
	});

	it("says no engine folder stands, and makes none, where there is none or a plain file", async () => {
		await roster();

		expect(await takeEngineFolders(from)).toBe("no-folder");
		expect(existsSync(from.engine), "an engine folder").toBe(false);

		await writeFile(from.engine, "no folder");
		expect(await takeEngineFolders(from), "a plain file").toBe("no-folder");
	});

	it("says the engine's folder can't be read where it can't", async () => {
		await roster();
		await writeFile(join(root, "in-the-way"), "no folder");
		const engine = join(root, "in-the-way", "host-engine");

		expect(await takeEngineFolders({ ...from, engine })).toBe("unread");
	});
});
