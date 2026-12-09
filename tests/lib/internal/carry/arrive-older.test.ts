/**
 * What an arrival does with the log a session left here in the folder
 * it ran in, through real git: pi opens an id's log in the folder it
 * runs in before any other, so that log would open in place of the one
 * that came. It is put aside where the arrival is whole, and left where
 * it isn't, where a pi here may still write it, where nothing was
 * asked of that, and where the done file names another session than
 * the one arriving.
 */

import {
	appendFileSync,
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { RAN_SINCE } from "../../../../lib/internal/carry/older-logs.ts";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";
import {
	arrivals,
	fakeClock,
	placedCwd,
	SESSION,
	scratchOf,
} from "./support/arriving.ts";
import { cloneAt, folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

/** What a log of `session` is named, as pi names one. */
const named = (session: string) => `2026-11-07_${session}.jsonl`;

/**
 * A session carried from a folder no tree of its holds, so it arrives
 * in its quest's scratch, and the log of `session` it left on the
 * arriving machine in the folder it ran in there.
 */
async function leftBehind(session = SESSION) {
	const sent = await carried("checkout/src");
	const home = folder(made, "arriving");
	const store = folder(made, "store");
	const ranIn = sessionFolderOf(store, join(home, "checkout", "src"));
	const left = join(ranIn, named(session));
	mkdirSync(ranIn, { recursive: true });
	writeFileSync(
		left,
		`${JSON.stringify({ type: "session", id: session })}\nfrom before it left\n`,
	);
	return { ...sent, home, store, ranIn, left, scratch: scratchOf(sent.from) };
}

describe("the log a session left here, once the one a carry brought is placed", () => {
	it("is put aside when the session arrives in its scratch, which the last line says", async () => {
		const { from, home, store, ranIn, left, scratch } = await leftBehind();
		const clock = { now: () => 86_400_000, sleep: async () => {} };

		const { whole, said } = await arriveAt(home, from, clock, [], {
			sessions: store,
		});

		const aside = `${left}.aside-19700102T000000000Z`;
		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
			aside: [aside],
		});
		expect(readdirSync(ranIn), "no log pi lists is left there").toEqual([
			`${named(SESSION)}.aside-19700102T000000000Z`,
		]);
		expect(readFileSync(aside, "utf8")).toContain("from before it left");
		expect(placedCwd(store, scratch), "the one that came stands").toBe(scratch);
	});

	// A folder that takes no new name, as one the person locked.
	it.skipIf(process.getuid?.() === 0)(
		"arrives whole all the same where it can't be put aside, saying which and why",
		async () => {
			const { from, home, store, ranIn, left, scratch } = await leftBehind();
			chmodSync(ranIn, 0o500);

			try {
				const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
					sessions: store,
				});

				expect(whole, "it arrived whole").toBe(true);
				const last = said.at(-1);
				expect(last).toMatchObject({
					kind: "sessions",
					sessions: [{ id: SESSION, cwd: scratch }],
				});
				expect(last, "none was put aside").not.toHaveProperty("aside");
				const kept = last?.kind === "sessions" ? (last.notAside ?? []) : [];
				expect(kept).toHaveLength(1);
				expect(kept[0]?.startsWith(`${left}: `), kept[0]).toBe(true);
				expect(kept[0]).toContain("EACCES");
				expect(readdirSync(ranIn), "it is left where it was").toEqual([
					named(SESSION),
				]);
			} finally {
				chmodSync(ranIn, 0o700);
			}
		},
	);

	// An arrival that isn't whole starts no pi and is tried again; until
	// then a start on the old log is turned away, saying where the
	// session is, which a log put aside would not be.
	it("is left where it was by an arrival that refused a tree, which names none put aside", async () => {
		const { origin, from, home, store, left, scratch } = await leftBehind();
		const tree = await cloneAt(origin, join(home, "src", "app"));
		writeFileSync(join(tree, "mine.txt"), "mine\n");

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
		});

		expect(whole, "an arrival with a tree refused is not whole").toBe(false);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
		});
		expect(existsSync(left), "it is left where it was").toBe(true);
	});

	it("is left where it was by an arrival told to stop before it would be put aside", async () => {
		const { from, home, store, left } = await leftBehind();
		const stop = new AbortController();

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			signal: stop.signal,
			// Asked after its pi once its log is placed, and stopped there.
			inUse: () => {
				stop.abort("a person stopped it");
				return undefined;
			},
		});

		expect(whole, "a stopped arrival hasn't arrived").toBe(false);
		expect(said.slice(-2)).toEqual([
			{
				kind: "failed",
				why: "Stopped while placing its session: a person stopped it.",
			},
			{ kind: "sessions", sessions: [] },
		]);
		expect(existsSync(left), "it is left where it was").toBe(true);
	});

	// The rename is done by then, so the arrival that fails for the stop
	// still names what it moved, in a line before its last.
	it("names what it put aside where it was told to stop as it did so, and ends not whole", async () => {
		const { from, home, store, left } = await leftBehind();
		const stop = new AbortController();
		const still = fakeClock();
		let asked = false;

		const { whole, said } = await arriveAt(
			home,
			from,
			{
				...still,
				// Read for the name a log is put aside under, once it was asked
				// what uses it and no stop was seen.
				now: () => {
					if (asked) stop.abort("a person stopped it");
					return still.now();
				},
			},
			[],
			{
				sessions: store,
				signal: stop.signal,
				inUse: () => {
					asked = true;
					return undefined;
				},
			},
		);

		expect(whole, "a stopped arrival hasn't arrived").toBe(false);
		expect(existsSync(left), "it was put aside by then").toBe(false);
		expect(said.slice(-3)).toEqual([
			expect.objectContaining({
				kind: "sessions",
				aside: [expect.stringContaining(`${left}.aside-`)],
			}),
			{
				kind: "failed",
				why: "Stopped while placing its session: a person stopped it.",
			},
			{ kind: "sessions", sessions: [] },
		]);
	});

	// What the copy that came never had isn't hidden unsaid.
	it("is left where it was, with why, where it took a message here since the session left", async () => {
		const { from, home, store, left, scratch } = await leftBehind();
		const asked: string[] = [];

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			inUse: () => undefined,
			ranSince: (log) => {
				asked.push(log);
				return true;
			},
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
			notAside: [`${left}: ${RAN_SINCE}`],
		});
		expect(asked).toEqual([left]);
		expect(existsSync(left), "it is left where it was").toBe(true);
	});

	// A pi writes its log by name: one that runs the session would make a
	// log with no start under the old name once that was renamed.
	it("is left where it was, which the last line says with why, where a pi here may still write it", async () => {
		const { from, home, store, left, scratch } = await leftBehind();
		const asked: string[] = [];

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			inUse: (session) => {
				asked.push(session);
				return "a pi here runs it";
			},
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
			notAside: [`${left}: a pi here runs it`],
		});
		expect(asked).toEqual([SESSION]);
		expect(existsSync(left), "it is left where it was").toBe(true);
	});

	// The log that came is placed by then, and that is short of knowing.
	it("is left where it was, with why, by an arrival whose question of what uses it failed", async () => {
		const { from, home, store, left, scratch } = await leftBehind();

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			inUse: () => {
				throw new Error("the registry is locked");
			},
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
			notAside: [
				`${left}: what uses it here couldn't be asked (the registry is locked)`,
			],
		});
		expect(existsSync(left), "it is left where it was").toBe(true);
	});

	// Nothing then says a rename is safe.
	it("is left where it was by an arrival that isn't told how to ask what uses it", async () => {
		const { from, home, store, left, scratch } = await leftBehind();

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			inUse: undefined,
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
		});
		expect(existsSync(left), "it is left where it was").toBe(true);
	});

	// The done file is the other machine's to write, and a fenced
	// command's in the quest's scratch: one that names another session
	// than the one arriving mustn't hide that session's logs.
	it("is left where it was where the done file names another session than the one arriving", async () => {
		// As long as the arriving session's, so the file is the size named.
		const other = "01a19111-others";
		const { from, home, store, left, scratch } = await leftBehind(other);
		const done = doneFileOf(from, SESSION);
		const handover = readHandover(done);
		if (handover?.sessionFile === undefined) throw new Error("none carried");
		writeFileSync(done, JSON.stringify({ ...handover, session: other }));
		const carriedLog = join(from, handover.sessionFile);
		writeFileSync(
			carriedLog,
			readFileSync(carriedLog, "utf8").replace(SESSION, other),
		);

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
		});

		// It arrived, and placed the log that came, with none put aside
		// and none said to be kept.
		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: other, cwd: scratch }],
		});
		expect(
			readFileSync(left, "utf8"),
			"the other session's own log stands",
		).toContain("from before it left");
	});
});

// A session that comes back where it ran is placed under the name its
// log there has, and that write takes the place of what stands there.
describe("the log a carry's copy is placed over", () => {
	/** Where the session's log is placed for its scratch in `store`. */
	const placedIn = (store: string, scratch: string) =>
		join(sessionFolderOf(store, scratch), named(SESSION));

	it("is renamed first, which the last line says, where it took lines here the copy doesn't begin with", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		const clock = { now: () => 86_400_000, sleep: async () => {} };
		await arriveAt(home, from, clock, [], { sessions: store });
		const placed = placedIn(store, scratch);
		appendFileSync(placed, "typed here while it was away\n");

		const { whole, said } = await arriveAt(home, from, clock, [], {
			sessions: store,
		});

		const before = `${placed}.aside-19700102T000000000Z`;
		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
			before,
		});
		expect(readFileSync(before, "utf8")).toContain(
			"typed here while it was away",
		);
		expect(readFileSync(placed, "utf8"), "the copy that came").not.toContain(
			"typed here",
		);
	});

	it("is written over, and nothing said of it, where the copy begins with all it holds", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		await arriveAt(home, from, fakeClock(), [], { sessions: store });

		const { said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
		});

		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
		});
		expect(
			readdirSync(sessionFolderOf(store, scratch)).filter((name) =>
				name.includes(".aside-"),
			),
			"none was renamed",
		).toEqual([]);
	});
});
