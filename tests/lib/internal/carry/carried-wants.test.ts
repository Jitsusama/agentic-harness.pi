/**
 * What a session waits on its person for crosses a carry with it: its
 * done file names its question and its `Blocked:` as its kept file
 * holds them, and the machine it lands on keeps them as the session's
 * own before its log is placed, so its start says them again there.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { keepArrivedWants } from "../../../../lib/internal/carry/arrived-wants.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import {
	doneFileOf,
	readHandover,
} from "../../../../lib/internal/carry/handover.ts";
import { carryRest } from "../../../../lib/internal/carry/rest.ts";
import type { KeptWant } from "../../../../lib/internal/session/kept-wants.ts";
import { arrivals, fakeClock, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { questHere, QUEST as RESTING, restingHome } from "./support/resting.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

const QUEST = "QEST-20261211-WANTS1";

/**
 * How long before this run a want here first stood, in hours: arriving
 * holds when one did to the clock it arrives by, so these are told
 * from that clock and not written as dates that would age past it.
 */
const hoursAgo = (hours: number): string =>
	new Date(Date.now() - hours * 3_600_000).toISOString();

const QUESTION: KeptWant = {
	kind: "question",
	said: "Should the old bar come back tonight?",
	asked: "Two ways are open.\n\nShould the old bar come back tonight?",
	since: hoursAgo(1),
};

const BLOCKED: KeptWant = {
	kind: "blocked",
	said: "its sign-in ran out",
	since: hoursAgo(8),
};

/** What carrying the session `id` of a fresh home away takes. */
async function carrying(id: string) {
	const home = folder(made, "home");
	const tree = await cloneAt(await bareOrigin(made), join(home, "src", "app"));
	const file = join(folder(made, "sessions"), `2026-12-11_${id}.jsonl`);
	writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
	return {
		exec,
		into: join(folder(made, "scratch"), QUEST, "handover", "kestrel"),
		home,
		quest: QUEST,
		session: { id, cwd: tree, file },
		trees: [tree],
	};
}

/** The file at `file`, as its bytes say it. */
const written = (file: string): Record<string, unknown> =>
	JSON.parse(readFileSync(file, "utf8"));

/** The file a machine keeps the wants of `session` in, under `dir`. */
const keptFile = (dir: string, session = SESSION) =>
	join(dir, `${session}.json`);

/**
 * What the machine whose wants are kept under `dir` says stands for
 * the carried session; nothing where it keeps no file for it.
 */
const keptIn = (dir: string): unknown =>
	existsSync(keptFile(dir)) ? written(keptFile(dir)).wants : undefined;

/** Each want kept under `dir` for the carried session, none where none is. */
function keptList(
	dir: string,
): { said: string; asked: string; since: string }[] {
	const kept = keptIn(dir);
	return Array.isArray(kept) ? kept : [];
}

/** The session logs lying anywhere under `store`. */
const logsUnder = (store: string): string[] =>
	readdirSync(store, { recursive: true, encoding: "utf8" }).filter((name) =>
		name.endsWith(".jsonl"),
	);

/** Keeps `wants` as standing for `session` under `dir`. */
function keeping(
	dir: string,
	wants: readonly unknown[],
	session = SESSION,
): void {
	mkdirSync(dir, { recursive: true });
	writeFileSync(keptFile(dir, session), `${JSON.stringify({ wants })}\n`);
}

/**
 * The session carried, its done file saying `wants` of what it waits
 * on, or nothing of it where left out, as an older harness's does.
 */
async function carriedWaiting(wants?: unknown) {
	const sent = await carried();
	const done = doneFileOf(sent.from, SESSION);
	const { wants: _, ...rest } = written(done);
	writeFileSync(
		done,
		JSON.stringify(wants === undefined ? rest : { ...rest, wants }),
	);
	return sent;
}

/**
 * Arrives on a fresh machine that keeps its sessions' wants under
 * `dir`, `left` hearing why they weren't kept, where they weren't.
 */
function arriveKeeping(from: string, dir: string, left: string[] = []) {
	const landing = {
		sessions: folder(made, "store"),
		wantsInto: dir,
		wantsLeft: (why: string) => {
			left.push(why);
		},
	};
	return arriveAt(folder(made, "arriving"), from, fakeClock(), [], landing);
}

describe("what a carried session waits on, in its done file", () => {
	it("is its question and its block, as the carry is given them", async () => {
		const given = { ...(await carrying("s-1")), wants: [QUESTION, BLOCKED] };

		const away = await carryAway(given);

		expect(written(away.file).wants).toEqual([QUESTION, BLOCKED]);
		expect(
			readHandover(away.file)?.session,
			"a done file naming them still reads as one",
		).toBe("s-1");
	});

	it("is said as none where the carry is given that none stands", async () => {
		const given = { ...(await carrying("s-2")), wants: [] };

		const away = await carryAway(given);

		expect(written(away.file).wants).toEqual([]);
	});

	it("is left unsaid where the carry is given nothing of it", async () => {
		const away = await carryAway(await carrying("s-3"));

		expect(Object.keys(written(away.file))).not.toContain("wants");
	});
});

describe("what a resting session waits on, carried by its quest", () => {
	/** Carries the one resting session `id` of a fresh home, its wants kept under `dir`. */
	async function carriedResting(id: string, dir: string) {
		const { home, trees, into } = await restingHome(made, "app");
		const file = join(folder(made, "sessions"), `2026-12-11_${id}.jsonl`);
		writeFileSync(file, `${JSON.stringify({ type: "session", id })}\n`);
		const carrying = {
			exec,
			into,
			home,
			here: questHere({ resting: [{ id, cwd: trees.app ?? "", file }] }),
			say: () => undefined,
			clock: { now: () => 0 },
			timed: () => undefined,
			wantsFrom: dir,
		};
		await carryRest(carrying);
		return written(doneFileOf(into, id));
	}

	it("is what its kept file says stands, though no pi runs it", async () => {
		const dir = join(folder(made, "state"), "wants");
		keeping(dir, [QUESTION], "s-parked");

		const done = await carriedResting("s-parked", dir);

		expect(done.quest).toBe(RESTING);
		expect(done.wants).toEqual([QUESTION]);
	});

	it("is left unsaid where it kept no file, so a roll's record still speaks for it", async () => {
		const dir = join(folder(made, "state"), "wants");

		const done = await carriedResting("s-unstarted", dir);

		expect(done.quest).toBe(RESTING);
		expect(Object.keys(done)).not.toContain("wants");
	});
});

describe("what a carried session waits on, where it lands", () => {
	it("is kept as the session's own, for its start there to say again", async () => {
		const dir = join(folder(made, "state"), "wants");
		const { from } = await carriedWaiting([QUESTION, BLOCKED]);

		const { whole } = await arriveKeeping(from, dir);

		expect(whole, "the arrival is whole").toBe(true);
		expect(keptIn(dir)).toEqual([QUESTION, BLOCKED]);
	});

	it("is kept as none over what an earlier stay there left standing", async () => {
		const dir = join(folder(made, "state"), "wants");
		keeping(dir, [QUESTION]);
		const { from } = await carriedWaiting([]);

		await arriveKeeping(from, dir);

		expect(keptIn(dir), "it was answered where the session went").toEqual([]);
	});

	it("leaves what is kept there where its done file says nothing of it", async () => {
		const dir = join(folder(made, "state"), "wants");
		keeping(dir, [BLOCKED]);
		const { from } = await carriedWaiting();

		await arriveKeeping(from, dir);

		expect(keptIn(dir), "an older harness carried it").toEqual([BLOCKED]);
	});

	it("keeps nothing where no file was kept and its done file says nothing of it", async () => {
		const dir = join(folder(made, "state"), "wants");
		const { from } = await carriedWaiting();

		const { whole } = await arriveKeeping(from, dir);

		expect(whole, "the arrival is whole").toBe(true);
		expect(existsSync(keptFile(dir)), "no file is made for it").toBe(false);
	});

	it("leaves what is kept there where what its done file says of it is no list", async () => {
		const dir = join(folder(made, "state"), "wants");
		keeping(dir, [BLOCKED]);
		const { from } = await carriedWaiting({});

		await arriveKeeping(from, dir);

		expect(keptIn(dir), "it said nothing of them").toEqual([BLOCKED]);
	});

	it("leaves what is kept there where nothing its done file names reads as a want", async () => {
		const dir = join(folder(made, "state"), "wants");
		keeping(dir, [BLOCKED]);
		const { from } = await carriedWaiting([
			{ kind: "question", said: "Which?", since: 1765432015000 },
		]);
		const left: string[] = [];

		await arriveKeeping(from, dir, left);

		expect(keptIn(dir), "none it could read is not none").toEqual([BLOCKED]);
		expect(left, "and it is said, once").toEqual([
			`What its done file says session ${SESSION} waits on names nothing that reads as a question or a Blocked, so none of it is kept here: its start here says what an earlier stay or its log's newest roll left instead.`,
		]);
	});

	it("names a want it couldn't keep by its line as a listing shows it, however long", async () => {
		const dir = join(folder(made, "state"), "wants");
		writeFileSync(dir, "");
		const long = `Should ${"the old bar ".repeat(16)}come back tonight?`;
		const { from } = await carriedWaiting([{ ...QUESTION, said: long }]);
		const left: string[] = [];

		await arriveKeeping(from, dir, left);

		expect(left).toHaveLength(1);
		expect(left[0]).toContain(`${long.slice(0, 119).trimEnd()}\u2026`);
		expect(left[0]).not.toContain(long);
	});

	it("keeps them before its log is placed, so no start of it there finds them unkept", async () => {
		// A file stands where the folder would be made, so the keeping
		// fails and says so at the moment it is tried.
		const dir = join(folder(made, "state"), "wants");
		writeFileSync(dir, "");
		const store = folder(made, "store");
		const { from } = await carriedWaiting([QUESTION]);
		const logsThen: string[][] = [];

		await arriveAt(folder(made, "arriving"), from, fakeClock(), [], {
			sessions: store,
			wantsInto: dir,
			wantsLeft: () => {
				logsThen.push(logsUnder(store));
			},
		});

		expect(logsThen, "none of its log lay there as they were kept").toEqual([
			[],
		]);
		expect(logsUnder(store), "and it is placed after").toHaveLength(1);
	});

	it("keeps nothing where its done file names another session than the one asked to arrive", async () => {
		const dir = join(folder(made, "state"), "wants");
		const other = "01a19111-other";
		const { from } = await carriedWaiting([QUESTION]);
		const done = doneFileOf(from, SESSION);
		writeFileSync(done, JSON.stringify({ ...written(done), session: other }));

		await arriveKeeping(from, dir);

		expect(existsSync(keptFile(dir, other)), "none for the one named").toBe(
			false,
		);
		expect(existsSync(keptFile(dir)), "none for the one asked").toBe(false);
	});

	it("takes only a question and a block, each held to a want's own length and lines", async () => {
		const dir = join(folder(made, "state"), "wants");
		// No space falls at the cut, which would be trimmed to a shorter line.
		const long = "Is-this-the-one?".repeat(40);
		const { from } = await carriedWaiting([
			{ kind: "approval", said: "run it", since: QUESTION.since },
			{ kind: "question", said: 7, since: QUESTION.since },
			{ kind: "blocked", said: "no date", since: "soon" },
			"a line",
			{
				kind: "question",
				said: `${long}\nand a second line`,
				asked: `shown\u001b[2Jcleared\n${"x".repeat(9000)}`,
				since: QUESTION.since,
			},
		]);

		await arriveKeeping(from, dir);

		const kept = keptList(dir);
		expect(kept, "the one that is a want").toHaveLength(1);
		expect(kept[0]?.said.length, "one line a launcher shows whole").toBe(120);
		expect(kept[0]?.said).not.toContain("\n");
		expect(kept[0]?.asked).not.toContain("\u001b");
		expect(kept[0]?.asked.length, "cut as a long ask is").toBeLessThan(4001);
	});

	it("takes a want said to stand from a time yet to come as standing from its arrival", async () => {
		const dir = join(folder(made, "state"), "wants");
		const { from } = await carriedWaiting([
			{ ...BLOCKED, since: "2999-01-01T00:00:00.000Z" },
		]);
		const before = Date.now();

		await arriveKeeping(from, dir);

		const kept = keptList(dir);
		expect(kept).toHaveLength(1);
		const since = Date.parse(kept[0]?.since ?? "");
		expect(since >= before, "no earlier than it arrived").toBe(true);
		expect(since <= Date.now(), "no later than now").toBe(true);
	});

	it("still arrives whole where its wants can't be kept, and says so", async () => {
		// A file stands where the folder would be made.
		const state = folder(made, "state");
		const dir = join(state, "wants");
		writeFileSync(dir, "");
		const { from } = await carriedWaiting([QUESTION]);

		const left: string[] = [];

		const { whole, said } = await arriveKeeping(from, dir, left);

		expect(whole, "its work and its log are what an arrival is").toBe(true);
		expect(
			said.some(
				(line) =>
					line.kind === "sessions" &&
					line.sessions.some((one) => one.id === SESSION),
			),
			"its log is placed all the same",
		).toBe(true);
		expect(left, "said once, with what it waited on").toHaveLength(1);
		expect(left[0]).toContain("couldn't be kept");
		expect(left[0]).toMatch(
			/\): its start here says what an earlier stay or its log's newest roll left instead\. It waited on a question: Should the old bar come back tonight\?$/,
		);
	});

	it("says so where that it waits on nothing can't be kept", async () => {
		const dir = join(folder(made, "state"), "wants");
		writeFileSync(dir, "");
		const { from } = await carriedWaiting([]);
		const left: string[] = [];

		const { whole } = await arriveKeeping(from, dir, left);

		expect(whole, "the arrival is whole").toBe(true);
		expect(left, "said once").toHaveLength(1);
		expect(left[0]).toContain("waits on nothing couldn't be kept");
	});

	it("says so, and keeps what stood, where what its done file names can't be read at all", async () => {
		const dir = join(folder(made, "state"), "wants");
		keeping(dir, [BLOCKED]);
		const { from } = await carriedWaiting([QUESTION]);
		const handover = readHandover(doneFileOf(from, SESSION));
		if (!handover) throw new Error("the carry wrote no done file");
		const wants: unknown[] = [QUESTION];
		Object.defineProperty(wants, 0, {
			get() {
				throw new Error("no reading it");
			},
		});
		const left: string[] = [];

		keepArrivedWants({ ...handover, wants }, dir, (why) => {
			left.push(why);
		});

		expect(keptIn(dir), "what stood here stays").toEqual([BLOCKED]);
		expect(left).toEqual([
			`What its done file says session ${SESSION} waits on couldn't be read here (no reading it): its start here says what an earlier stay or its log's newest roll left instead.`,
		]);
	});
});
