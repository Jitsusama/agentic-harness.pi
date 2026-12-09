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
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { HOLDS_MORE } from "../../../../lib/internal/carry/older-logs.ts";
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

	// A person's stop comes as a signal, whose listener runs only once
	// the arrival lets the loop turn: placing a log that isn't gzipped
	// and asking what uses it only read and write files. The stop here
	// and in the test below stands in for one as a step queued before
	// the arrival waits, so these hold that it waits a turn, and not
	// the second turn it waits, which is for a signal that the loop
	// hears only after a look made before it was told: a real signal
	// told to a process is what would show that one.
	it("is left where it was by an arrival whose stop, told as what uses it was asked, is heard only once the loop turns", async () => {
		const { from, home, store, left } = await leftBehind();
		const stop = new AbortController();

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			signal: stop.signal,
			inUse: () => {
				setImmediate(() => stop.abort("a person stopped it"));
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

	// Each older log is read whole as it is put aside, with no turn of
	// the loop between them.
	it("ends not whole, naming what it put aside, where its stop, told as it did so, is heard only once the loop turns", async () => {
		const { from, home, store, left } = await leftBehind();
		const stop = new AbortController();
		const still = fakeClock();
		let asked = false;

		const { whole, said } = await arriveAt(
			home,
			from,
			{
				...still,
				now: () => {
					if (asked) setImmediate(() => stop.abort("a person stopped it"));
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
	it("is left where it was, with why, where it holds a message the one that came doesn't", async () => {
		const { from, home, store, left, scratch } = await leftBehind();
		const typed = JSON.stringify({
			type: "message",
			timestamp: "2026-11-07T09:00:00.000Z",
			message: { role: "user", content: "typed here" },
		});
		writeFileSync(
			left,
			`${JSON.stringify({ type: "session", id: SESSION })}\n${typed}\n`,
		);

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			inUse: () => undefined,
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
			notAside: [`${left}: ${HOLDS_MORE}`],
		});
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

	/** A message's line saying `text`, as pi writes one a person typed. */
	const typed = (text: string) =>
		`${JSON.stringify({
			type: "message",
			timestamp: "2026-11-07T09:00:00.000Z",
			message: { role: "user", content: text },
		})}\n`;
	/** The names in the placed log's folder that a log kept first has. */
	const renamedIn = (store: string, scratch: string) =>
		readdirSync(sessionFolderOf(store, scratch)).filter((name) =>
			name.includes(".kept-"),
		);

	// A done file and the log beside it are both a fenced command's to
	// write: on their word alone, another session's log isn't replaced.
	it("stands as it was, and the arrival fails saying why, where the done file and the copy name another session than the one arriving", async () => {
		const other = "01a19111-others";
		const { from, home, store, scratch } = await leftBehind("another");
		const done = doneFileOf(from, SESSION);
		const handover = readHandover(done);
		if (handover?.sessionFile === undefined) throw new Error("none carried");
		writeFileSync(done, JSON.stringify({ ...handover, session: other }));
		const carriedLog = join(from, handover.sessionFile);
		writeFileSync(
			carriedLog,
			readFileSync(carriedLog, "utf8").replace(SESSION, other),
		);
		const theirs = `${JSON.stringify({ type: "session", id: other })}\n${typed("the other session's own turn")}`;
		const stands = join(sessionFolderOf(store, scratch), handover.sessionFile);
		mkdirSync(dirname(stands), { recursive: true });
		writeFileSync(stands, theirs);

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
		});

		expect(whole, "it arrived whole").toBe(false);
		expect(said).toContainEqual({
			kind: "failed",
			why: `${handover.sessionFile} couldn't be placed: the log that came names another session than ${SESSION}, the one asked to arrive, so the log that stands at ${stands} isn't written over on its word`,
		});
		expect(said.at(-1)).toEqual({ kind: "sessions", sessions: [] });
		expect(readFileSync(stands, "utf8"), "the other session's log").toBe(
			theirs,
		);
		expect(renamedIn(store, scratch), "none was kept").toEqual([]);
	});

	it("is kept under another name first, which the last line says, where it took a message here the copy doesn't hold", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		const clock = { now: () => 86_400_000, sleep: async () => {} };
		await arriveAt(home, from, clock, [], { sessions: store });
		const placed = placedIn(store, scratch);
		appendFileSync(placed, typed("typed here while it was away"));

		const { whole, said } = await arriveAt(home, from, clock, [], {
			sessions: store,
		});

		const before = `${placed}.kept-19700102T000000000Z`;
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

	// A log past the most a carry sends as it is goes gzipped, and is
	// unzipped to a copy of its own before it is placed: the same is
	// asked of that copy.
	it("is kept under another name first too where the copy came gzipped", async () => {
		const { from } = await carried("checkout/src", { largestFile: 1000 });
		const home = folder(made, "arriving");
		const store = folder(made, "store");
		const scratch = scratchOf(from);
		const clock = { now: () => 86_400_000, sleep: async () => {} };
		await arriveAt(home, from, clock, [], { sessions: store });
		const placed = placedIn(store, scratch);
		appendFileSync(placed, typed("typed here while it was away"));

		const { whole, said } = await arriveAt(home, from, clock, [], {
			sessions: store,
		});

		const before = `${placed}.kept-19700102T000000000Z`;
		expect(
			readHandover(doneFileOf(from, SESSION))?.sessionFile,
			"it came gzipped",
		).toMatch(/\.jsonl\.gz$/u);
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

	// The session's older logs are read next, each whole: an arrival
	// killed while they are has said no line, and no later arrival
	// finds a log kept first again.
	it("is told of at once where it is kept, before what uses the session's logs is asked", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		const clock = { now: () => 86_400_000, sleep: async () => {} };
		await arriveAt(home, from, clock, [], { sessions: store });
		const placed = placedIn(store, scratch);
		appendFileSync(placed, typed("typed here while it was away"));
		const order: string[] = [];

		const { said } = await arriveAt(home, from, clock, [], {
			sessions: store,
			kept: (at) => order.push(`kept at ${at}`),
			inUse: () => {
				order.push("asked what uses its logs");
				return undefined;
			},
		});

		const before = `${placed}.kept-19700102T000000000Z`;
		expect(order).toEqual([`kept at ${before}`, "asked what uses its logs"]);
		expect(said.at(-1)).toMatchObject({ kind: "sessions", before });
	});

	it("is written over, and nothing said of it, where the copy begins with all it holds", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		await arriveAt(home, from, fakeClock(), [], { sessions: store });
		const kept: string[] = [];

		const { said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
			kept: (at) => kept.push(at),
		});

		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
		});
		expect(renamedIn(store, scratch), "none was kept").toEqual([]);
		expect(kept, "what it was told was kept").toEqual([]);
	});

	// A pi that closes writes entries once its copy is cut. Counted,
	// every return to the folder a session ran in would rename a whole
	// log and tell the person of turns nobody took.
	it("is written over too where all it took here since is what its pi wrote as it closed", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		await arriveAt(home, from, fakeClock(), [], { sessions: store });
		const placed = placedIn(store, scratch);
		appendFileSync(
			placed,
			`${JSON.stringify({ type: "custom", customType: "presence-kept" })}\n`,
		);

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
		});

		expect(whole, "it arrived whole").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "sessions",
			sessions: [{ id: SESSION, cwd: scratch }],
		});
		expect(renamedIn(store, scratch), "none was kept").toEqual([]);
		expect(readFileSync(placed, "utf8"), "the copy that came").not.toContain(
			"presence-kept",
		);
	});

	// The copy is staged whole before the log that stands is looked at,
	// so a write refused before anything is staged keeps no log. One
	// that fails once the log is kept is arrive-older-took-name's.
	it("stands as it was, with none kept, where nothing could be staged to write the copy", async () => {
		const { from, home, store, scratch } = await leftBehind("another");
		await arriveAt(home, from, fakeClock(), [], { sessions: store });
		const placed = placedIn(store, scratch);
		appendFileSync(placed, typed("typed here while it was away"));
		// What a write stages in, as a plain file: no log is written there.
		const staging = join(sessionFolderOf(store, scratch), ".writing");
		rmSync(staging, { recursive: true });
		writeFileSync(staging, "");

		const { whole, said } = await arriveAt(home, from, fakeClock(), [], {
			sessions: store,
		});

		expect(whole, "it placed nothing").toBe(false);
		expect(said.slice(-2)).toEqual([
			{
				kind: "failed",
				// The write's own why, and no word of a log kept elsewhere.
				why: `2026-11-07_${SESSION}.jsonl couldn't be placed: ${staging} is a link or no folder, so nothing is staged there.`,
			},
			{ kind: "sessions", sessions: [] },
		]);
		expect(renamedIn(store, scratch), "no second name is left").toEqual([]);
		expect(readFileSync(placed, "utf8"), "it stands as it was").toContain(
			"typed here while it was away",
		);
	});
});
