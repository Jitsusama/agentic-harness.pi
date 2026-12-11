/**
 * The looks a session has standing on its person's list cross a carry
 * with it: its done file names them as its machine's looks folder
 * holds them, and the machine it lands on writes each into its own
 * folder before the session's log is placed, so a pick of his finds
 * the look where the session now runs.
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
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { doneFileOf } from "../../../../lib/internal/carry/handover.ts";
import {
	LOOKS_ALONG,
	looksAlong,
} from "../../../../lib/internal/carry/looks-along.ts";
import { carryRest } from "../../../../lib/internal/carry/rest.ts";
import { questAddress, sessionAddress } from "../../../../lib/mesh/address.ts";
import {
	keepLookCopy,
	type Look,
	looksIn,
	pointAt,
	seeLook,
	withdrawLook,
} from "../../../../lib/mesh/looks/looks.ts";
import { arrivals, fakeClock, QUEST, SESSION } from "./support/arriving.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";
import { questHere, restingHome } from "./support/resting.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

const T0 = Date.parse("2026-12-11T09:00:00.000Z");

/** What a session says to point at the change numbered `pull`. */
const asking = (pull: number, title = `Change ${pull}`) => ({
	kind: "pr" as const,
	target: `https://github.com/owner/repo/pull/${pull}`,
	title,
	why: "The bar keeps the model at narrow widths now.",
	ask: "Keep it or roll it back.",
	choices: ["Keep It", "Roll It Back"],
});

/** A look `session` points at change `pull` in `dir`, that many minutes in. */
function pointed(dir: string, pull: number, session = SESSION): Look {
	const at = new Date(T0 + pull * 60_000);
	return pointAt(dir, asking(pull), { session, quest: QUEST }, at);
}

/** What every line of a look not kept ends by saying. */
const STAYS =
	"A look not kept here is not on his list here, and his pick of it on the machine it left reaches no session that holds it, until the session points at it again.";

/** The file at `file`, as its bytes say it. */
const written = (file: string): Record<string, unknown> =>
	JSON.parse(readFileSync(file, "utf8"));

/** Writes `look` over its own file in `dir`, as the launcher does. */
function rewritten(dir: string, look: Look, over: Partial<Look>): Look {
	const now = { ...look, ...over };
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, `${look.id}.json`), JSON.stringify(now));
	return now;
}

/** The session logs lying anywhere under `store`. */
const logsUnder = (store: string): string[] =>
	readdirSync(store, { recursive: true, encoding: "utf8" }).filter((name) =>
		name.endsWith(".jsonl"),
	);

/** Each look in `dir` as `id state`, by id. */
const standingIn = (dir: string): string[] =>
	looksIn(dir)
		.map((look) => `${look.id} ${look.state}`)
		.sort();

describe("the looks a session's carry names", () => {
	it("are its own that stand, unopened or opened, the newest first", () => {
		const dir = folder(made, "looks");
		const first = pointed(dir, 1);
		const second = rewritten(dir, pointed(dir, 2), { state: "opened" });
		pointed(dir, 3);
		withdrawLook(dir, { session: SESSION }, "pr", asking(3).target);

		const along = looksAlong(SESSION, dir);

		expect(along?.map((look) => look.id)).toEqual([second.id, first.id]);
		expect(along?.[0], "each whole, as its file holds it").toEqual(second);
	});

	it("leave out another session's, its quest's own among them", () => {
		const dir = folder(made, "looks");
		const mine = pointed(dir, 1);
		pointed(dir, 2, "01a19111-sibling");

		expect(looksAlong(SESSION, dir)?.map((look) => look.id)).toEqual([mine.id]);
	});

	it("leave out one longer than a look is, so no file there keeps its carry back", () => {
		// Any session can write a file into the folder that names another.
		const dir = folder(made, "looks");
		const mine = pointed(dir, 1);
		rewritten(dir, pointed(dir, 2), { why: "long ".repeat(4000) });

		expect(looksAlong(SESSION, dir)).toEqual([mine]);
	});

	it("are nothing where none stands, and where no folder is", () => {
		const dir = folder(made, "looks");
		pointed(dir, 1, "01a19111-other");

		expect(looksAlong(SESSION, dir), "none of its own").toBeUndefined();
		expect(looksAlong(SESSION, join(dir, "none")), "no folder").toBeUndefined();
	});

	it("are the newest where more stand than a presence says", () => {
		const dir = folder(made, "looks");
		const all = Array.from({ length: LOOKS_ALONG + 2 }, (_, at) =>
			pointed(dir, at + 1),
		);

		const along = looksAlong(SESSION, dir) ?? [];

		expect(along).toHaveLength(LOOKS_ALONG);
		expect(along[0]?.id, "the newest first").toBe(all.at(-1)?.id);
		expect(
			along.map((look) => look.id),
			"the two oldest stay",
		).not.toContain(all[0]?.id);
	});
});

describe("a carried session's standing looks, in its done file", () => {
	/** What carrying the session `id` of a fresh home away takes. */
	async function carrying(id: string) {
		const home = folder(made, "home");
		const tree = await cloneAt(await bareOrigin(made), join(home, "src", "a"));
		const file = join(folder(made, "sessions"), `2026-12-11_${id}.jsonl`);
		writeFileSync(file, `{"type":"session","id":"${id}"}\n`);
		return {
			exec,
			into: join(folder(made, "scratch"), QUEST, "handover", "aquifer"),
			home,
			quest: QUEST,
			session: { id, cwd: tree, file },
			trees: [tree],
		};
	}

	it("are each whole, as the carry is given them", async () => {
		const dir = folder(made, "looks");
		const looks = [pointed(dir, 2, "s-1"), pointed(dir, 1, "s-1")];

		const away = await carryAway({ ...(await carrying("s-1")), looks });

		expect(written(away.file).looks).toEqual(looks);
	});

	it("are left unsaid where the carry is given none", async () => {
		const away = await carryAway(await carrying("s-2"));

		expect(Object.keys(written(away.file))).not.toContain("looks");
	});

	it("are what its machine's folder holds for a resting session", async () => {
		const dir = folder(made, "looks");
		const look = pointed(dir, 1, "s-parked");
		const { home, trees, into } = await restingHome(made, "app");
		const file = join(folder(made, "sessions"), "2026-12-11_s-parked.jsonl");
		writeFileSync(file, '{"type":"session","id":"s-parked"}\n');

		await carryRest({
			exec,
			into,
			home,
			here: questHere({
				resting: [{ id: "s-parked", cwd: trees.app ?? "", file }],
			}),
			say: () => undefined,
			clock: { now: () => 0 },
			timed: () => undefined,
			looksFrom: dir,
		});

		expect(written(doneFileOf(into, "s-parked")).looks).toEqual([look]);
	});
});

describe("a carried session's standing looks, where it lands", () => {
	/** The session carried, its done file naming `looks`, or nothing of them. */
	async function carriedLooking(looks?: unknown) {
		const sent = await carried();
		const done = doneFileOf(sent.from, SESSION);
		const { looks: _, ...rest } = written(done);
		writeFileSync(
			done,
			JSON.stringify(looks === undefined ? rest : { ...rest, looks }),
		);
		return sent;
	}

	/** Arrives on a fresh machine whose looks folder is `dir`. */
	function arriveKeeping(from: string, dir: string, left: string[] = []) {
		return arriveAt(folder(made, "arriving"), from, fakeClock(), [], {
			sessions: folder(made, "store"),
			looksInto: dir,
			wantsInto: join(folder(made, "state"), "wants"),
			wantsLeft: (why: string) => {
				left.push(why);
			},
		});
	}

	/** The looks folder of the machine left, and one of the machine arrived on. */
	const folders = () => ({
		there: folder(made, "looks-left"),
		here: join(folder(made, "state"), "looks"),
	});

	it("are each a look of the folder there, as it stood where it left", async () => {
		const { there, here } = folders();
		const opened = rewritten(there, pointed(there, 2), {
			state: "opened",
			openedAt: "2026-12-11T09:30:00.000Z",
		});
		const waiting = pointed(there, 1);
		const { from } = await carriedLooking([opened, waiting]);
		const left: string[] = [];

		const { whole } = await arriveKeeping(from, here, left);

		expect(whole, "the arrival is whole").toBe(true);
		expect(looksIn(here)).toEqual([opened, waiting]);
		expect(left, "and nothing is said of them").toEqual([]);
	});

	it("are written before its log is placed, so no start of it there finds none", async () => {
		// A file stands where the folder would be, so the keeping fails
		// and says so at the moment it is tried.
		const { there, here } = folders();
		mkdirSync(join(here, ".."), { recursive: true });
		writeFileSync(here, "");
		const store = folder(made, "store");
		const { from } = await carriedLooking([pointed(there, 1)]);
		const logsThen: string[][] = [];

		await arriveAt(folder(made, "arriving"), from, fakeClock(), [], {
			sessions: store,
			looksInto: here,
			wantsInto: join(folder(made, "state"), "wants"),
			wantsLeft: () => {
				logsThen.push(logsUnder(store));
			},
		});

		expect(logsThen, "none of its log lay there as they were kept").toEqual([
			[],
		]);
		expect(logsUnder(store), "and it is placed after").toHaveLength(1);
	});

	it("still arrives whole where they can't be kept, and says so once", async () => {
		const { there, here } = folders();
		mkdirSync(join(here, ".."), { recursive: true });
		writeFileSync(here, "");
		const { from } = await carriedLooking([pointed(there, 1)]);
		const left: string[] = [];

		const { whole } = await arriveKeeping(from, here, left);

		expect(whole, "its work and its log are what an arrival is").toBe(true);
		expect(left).toHaveLength(1);
		expect(left[0]).toMatch(
			new RegExp(
				`^Of the 1 look its done file says session ${SESSION} has standing on its person's list, 0 are kept here and 1 is not: 1 couldn't be written \\(.+\\)\\. ${STAYS}$`,
			),
		);
	});

	it("keep each that can be written where one can't, and say which way each went", async () => {
		const { there, here } = folders();
		const [first, second, third] = [1, 2, 3].map((pull) =>
			pointed(there, pull),
		);
		// A folder stands where the second's file would be written.
		mkdirSync(join(here, `${second?.id}.json`), { recursive: true });
		const { from } = await carriedLooking([third, second, first]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(looksIn(here)).toEqual([third, first]);
		expect(left).toHaveLength(1);
		expect(left[0]).toMatch(
			new RegExp(
				`^Of the 3 looks its done file says session ${SESSION} has standing on its person's list, 2 are kept here and 1 is not: 1 couldn't be written \\(.+\\)\\. ${STAYS}$`,
			),
		);
	});

	it("keep nothing where its done file says nothing of them, or no list", async () => {
		const { here } = folders();
		const older = await carriedLooking();
		const odd = await carriedLooking({});
		const left: string[] = [];

		await arriveKeeping(older.from, here, left);
		await arriveKeeping(odd.from, here, left);

		expect(looksIn(here)).toEqual([]);
		expect(left, "an older harness carried it, and nothing is said").toEqual(
			[],
		);
	});

	it("keep nothing where its done file names another session than the one asked to arrive", async () => {
		const { there, here } = folders();
		const other = "01a19111-other";
		const { from } = await carriedLooking([pointed(there, 1, other)]);
		const done = doneFileOf(from, SESSION);
		writeFileSync(done, JSON.stringify({ ...written(done), session: other }));

		await arriveKeeping(from, here);

		expect(looksIn(here)).toEqual([]);
	});

	it("pass over each that isn't a standing look of the session's own, and say how many", async () => {
		const { there, here } = folders();
		const mine = pointed(there, 1);
		const { from } = await carriedLooking([
			mine,
			pointed(there, 2, "01a19111-other"),
			{ ...pointed(there, 3), state: "resolved", how: "taken back" },
			{ ...pointed(there, 4), state: "cleared" },
			"a line",
			{ id: "no-look", session: SESSION },
		]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(standingIn(here)).toEqual([`${mine.id} waiting`]);
		expect(left).toEqual([
			`Of the 6 looks its done file says session ${SESSION} has standing on its person's list, 1 is kept here and 5 are not: 5 read as no standing look of its own that a list here could open. ${STAYS}`,
		]);
	});

	it("pass over one whose name is a path, writing nothing outside the folder", async () => {
		const { there, here } = folders();
		mkdirSync(join(here, "below"), { recursive: true });
		const { from } = await carriedLooking([
			{ ...pointed(there, 1), id: "../escaped" },
			{ ...pointed(there, 2), id: ".hidden" },
			{ ...pointed(there, 3), id: "" },
			{ ...pointed(there, 4), id: "below/named" },
			{ ...pointed(there, 5), id: "n".repeat(201) },
			{ ...pointed(there, 6), id: " padded " },
			// On a disk that folds case this names another look's file.
			{ ...pointed(there, 7), id: "ABCDEF0123456789" },
			{ ...pointed(there, 8), id: "0123456789abcdef0" },
		]);

		await arriveKeeping(from, here);

		expect(
			readdirSync(here, { recursive: true }),
			"no file is written in the folder, by any name",
		).toEqual(["below"]);
		expect(
			existsSync(join(here, "..", "escaped.json")),
			"nothing lies beside the folder",
		).toBe(false);
	});

	it("pass over one a list on another machine wouldn't open", async () => {
		const { there, here } = folders();
		const kept = pointed(there, 1);
		const { from } = await carriedLooking([
			{ ...pointed(there, 2), kind: "file", target: "notes.md" },
			{ ...pointed(there, 3), kind: "page", target: "javascript:alert(1)" },
			{ ...pointed(there, 4), kind: "terminal", target: "not a session" },
			{ ...pointed(there, 5), kind: "window" },
			{ ...pointed(there, 6), at: "soon" },
			kept,
		]);

		await arriveKeeping(from, here);

		expect(standingIn(here)).toEqual([`${kept.id} waiting`]);
	});

	it("pass over one holding a line break, a control character or a mark that turns its text", async () => {
		const { there, here } = folders();
		const kept = pointed(there, 1);
		const { from } = await carriedLooking([
			{ ...pointed(there, 2), title: "Two\nlines" },
			{ ...pointed(there, 6), title: "No\u200bwidth" },
			{ ...pointed(there, 7), why: "Tagged\u{e0041}." },
			{ ...pointed(there, 8), ask: "Chosen\ufe0f again." },
			{ ...pointed(there, 3), why: "cleared\u001b[2J" },
			{ ...pointed(there, 4), ask: "turned \u202eback" },
			{
				...pointed(there, 5),
				choices: [{ value: "Keep It", label: "Keep\u2028It" }],
			},
			kept,
		]);

		await arriveKeeping(from, here);

		expect(
			standingIn(here),
			"what a list here draws of a look is what it says",
		).toEqual([`${kept.id} waiting`]);
	});

	it("keep of each only what a look is made of, its quest and its cell its own", async () => {
		const { there, here } = folders();
		const mine = pointed(there, 1);
		const signed = { ...pointed(there, 2), address: questAddress(QUEST) };
		const { from } = await carriedLooking([
			{
				...mine,
				quest: "QEST-20261211-OTHER1",
				address: "OTHER1",
				cell: "0THERCEL",
				answer: "Keep It",
				answeredAt: "2026-12-11T09:40:00.000Z",
				how: "answered: Keep It",
				text: { head: "words no look holds" },
				about: {
					kind: "page",
					target: "https://example.com/elsewhere",
					title: "Elsewhere",
				},
				choices: mine.choices?.map((choice) => ({ ...choice, more: "x" })),
			},
			signed,
		]);

		await arriveKeeping(from, here);

		const { quest: _, ...own } = mine;
		expect(
			looksIn(here),
			"his pick and his Go reach the session carried, and no other",
		).toEqual([signed, own]);
		expect(own.cell, "the cell its session's id gives").toBe(
			sessionAddress(SESSION),
		);
	});

	it("hold each to the quest arrived for, whatever quest its done file says", async () => {
		const { there, here } = folders();
		const other = "QEST-20261211-OTHER1";
		const mine = pointed(there, 1);
		const { from } = await carriedLooking([
			{ ...mine, quest: other, address: questAddress(other) },
		]);
		const done = doneFileOf(from, SESSION);
		writeFileSync(done, JSON.stringify({ ...written(done), quest: other }));

		await arriveKeeping(from, here);

		const { quest: _, ...own } = mine;
		expect(
			looksIn(here),
			"no session of the quest its done file names takes his pick",
		).toEqual([own]);
	});

	it("keep one that only shows, opened by a word, with its file's copy, whole", async () => {
		const { there, here } = folders();
		const shown = pointAt(
			there,
			{
				kind: "file",
				target: "/work/notes/plan.md",
				title: "The plan",
				why: "",
				ask: "",
				happened: "The plan now names each step's owner.",
				matters: "It said who decides nothing before.",
				act: "Just See",
			},
			{ session: SESSION, quest: QUEST },
			new Date(T0),
		);
		keepLookCopy(there, shown, {
			quest: QUEST,
			path: "attachments/plan.md",
			sha256: "a".repeat(64),
		});
		const seen = seeLook(there, shown.id, new Date(T0 + 60_000), shown.raised);
		const { from } = await carriedLooking([seen]);

		await arriveKeeping(from, here);

		expect(seen?.expiresAt, "it asks nothing back, so it ends").toBeDefined();
		expect(seen?.openedBy, "a word opened it").toBe("word");
		expect(seen?.copy?.path, "its copy is kept").toBe("attachments/plan.md");
		expect(looksIn(here)).toEqual([seen]);
	});

	it("keep one said in the second form whole", async () => {
		const { there, here } = folders();
		const second = pointAt(
			there,
			{
				kind: "pr",
				target: "https://github.com/owner/repo/pull/7",
				title: "Change 7",
				why: "",
				ask: "",
				happened: "The bar keeps the model at narrow widths now.",
				matters: "At narrow widths it showed only the folder.",
				act: "Try the Bar",
				choices: ["Keep It", "Roll It Back"],
				follows: ["It stays as it is.", "The old bar goes back tonight."],
				words: true,
				thread: "the-bar",
			},
			{ session: SESSION, quest: QUEST, address: sessionAddress(SESSION) },
			new Date(T0),
		);
		const { from } = await carriedLooking([second]);

		await arriveKeeping(from, here);

		expect(looksIn(here)).toEqual([second]);
	});

	it("pass over one that says more than a look may", async () => {
		const { there, here } = folders();
		const kept = pointed(there, 1);
		const label = (words: string) => [{ value: words, label: words }];
		const { from } = await carriedLooking([
			{
				...pointed(there, 2),
				choices: ["One", "Two", "Three", "Four", "Five"].flatMap(label),
			},
			{ ...pointed(there, 3), choices: label("Keep It As It Is") },
			{
				...pointed(there, 4),
				choices: [{ value: "Roll It Back", label: "Keep It" }],
			},
			{ ...pointed(there, 5), choices: ["Keep It"] },
			{ ...pointed(there, 6), happened: "h".repeat(101) },
			{ ...pointed(there, 7), matters: "m".repeat(201) },
			{ ...pointed(there, 8), act: "Keep It As It Is" },
			{ ...pointed(there, 9), ask: 7 },
			{ ...pointed(there, 10), raised: "2" },
			{ ...pointed(there, 11), wants: { choices: [{ label: 7 }] } },
			{ ...pointed(there, 12), expiresAt: "soon" },
			kept,
		]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(standingIn(here)).toEqual([`${kept.id} waiting`]);
		expect(left[0]).toContain(
			"1 is kept here and 11 are not: 11 read as no standing look of its own that a list here could open.",
		);
	});

	it("pass over one longer than a look is", async () => {
		const { there, here } = folders();
		const { from } = await carriedLooking([
			{ ...pointed(there, 1), why: "long ".repeat(4000) },
		]);

		await arriveKeeping(from, here);

		expect(looksIn(here)).toEqual([]);
	});

	it("leave another session's look that stands there under the same name, and say so", async () => {
		const { there, here } = folders();
		const mine = pointed(there, 1);
		const theirs = rewritten(here, mine, {
			session: "01a19111-sibling",
			title: "Theirs",
		});
		const { from } = await carriedLooking([mine]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(looksIn(here)).toEqual([theirs]);
		expect(left).toEqual([
			`Of the 1 look its done file says session ${SESSION} has standing on its person's list, 0 are kept here and 1 is not: 1 stood here already for another session under the same name. ${STAYS}`,
		]);
	});

	it("are written over another session's look that no longer stands there under the same name", async () => {
		// A look's name is its quest's at what it opens, so an earlier
		// session of the quest leaves one of the same name behind.
		const { there, here } = folders();
		const mine = pointed(there, 1);
		rewritten(here, mine, {
			session: "01a19111-earlier",
			state: "resolved",
			how: "its session ended",
		});
		const { from } = await carriedLooking([mine]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(looksIn(here)).toEqual([mine]);
		expect(left).toEqual([]);
	});

	it("leave another quest's look there under the same name, though it no longer stands", async () => {
		// A done file says any name: what he answered of another quest's
		// is not its to write over.
		const { there, here } = folders();
		const mine = pointed(there, 1);
		const theirs = rewritten(here, mine, {
			session: "01a19111-stranger",
			quest: "QEST-20261211-OTHER1",
			state: "resolved",
			answer: "Keep It",
			how: "answered: Keep It",
		});
		const { from } = await carriedLooking([mine]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(looksIn(here)).toEqual([theirs]);
		expect(left).toEqual([
			`Of the 1 look its done file says session ${SESSION} has standing on its person's list, 0 are kept here and 1 is not: 1 stood here already for another session under the same name. ${STAYS}`,
		]);
	});

	it("are written over what an earlier stay of the session left there under the same name", async () => {
		const { there, here } = folders();
		const mine = pointed(there, 1);
		rewritten(here, mine, { state: "resolved", how: "its session ended" });
		const { from } = await carriedLooking([mine]);

		await arriveKeeping(from, here);

		expect(looksIn(here), "the done file is the later word").toEqual([mine]);
	});

	it("are written over the session's own look that still stands there", async () => {
		const { there, here } = folders();
		const mine = pointed(there, 1);
		const { quest: _, ...earlier } = mine;
		rewritten(here, earlier, { title: "Earlier" });
		const { from } = await carriedLooking([mine]);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(looksIn(here)).toEqual([mine]);
		expect(left, "its own gives way, whatever quest it says").toEqual([]);
	});

	it("read no more of them than a presence says, and say how many came after", async () => {
		const { there, here } = folders();
		const many = Array.from({ length: LOOKS_ALONG + 3 }, (_, at) =>
			pointed(there, at + 1),
		);
		const { from } = await carriedLooking(many);
		const left: string[] = [];

		await arriveKeeping(from, here, left);

		expect(looksIn(here)).toHaveLength(LOOKS_ALONG);
		expect(left).toHaveLength(1);
		expect(left[0]).toContain(
			`${LOOKS_ALONG} are kept here and 3 are not: 3 came after the first ${LOOKS_ALONG}, the most read.`,
		);
	});
});
