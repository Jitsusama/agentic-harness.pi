/**
 * How an arrival on a worker ended, put in its node's outbox, and what
 * home reads of it once its node took it.
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	arrivalHomeOf,
	arrivalSaidHome,
	sayArrivalHome,
	sayArriving,
	startedSince,
} from "../../../../lib/internal/carry/arrival-home.ts";
import {
	arrivalLeftOf,
	leaveArrival,
} from "../../../../lib/internal/carry/arrival-record.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const SESSION = "01a19111-arrived";
const AT = "2026-12-07T07:01:00.000Z";
const NOT_WHOLE = {
	at: AT,
	whole: false,
	said: [
		{
			kind: "tree" as const,
			path: "~/src/harness",
			branch: "main",
			did: "refused" as const,
			why: "it holds work of its own.",
		},
		{ kind: "failed" as const, why: "No file came in 25 minutes." },
	],
};
const LACKING = ["2026-12-06_session.jsonl"];

describe("how an arrival on a worker ended, put in its node's outbox", () => {
	it("puts one that came whole in the quest's outbox, under its session's name", () => {
		const scratch = folder(made, "scratch");

		sayArrivalHome(scratch, SESSION, { at: AT, whole: true, said: [] }, []);

		const file = join(scratch, "handover", "outbox", `${SESSION}.arrival.json`);
		expect(arrivalHomeOf(scratch, SESSION)).toBe(file);
		expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
			session: SESSION,
			at: AT,
			whole: true,
		});
		expect(
			readdirSync(dirname(file)).filter((name) => /^[A-Za-z0-9]/.test(name)),
			"nothing else there a node would take home",
		).toEqual([`${SESSION}.arrival.json`]);
	});

	it("puts one that didn't come whole there as its handover's own file says it", () => {
		const scratch = folder(made, "scratch");
		const handover = join(scratch, "handover", "tern");

		sayArrivalHome(scratch, SESSION, NOT_WHOLE, LACKING);
		leaveArrival(handover, SESSION, NOT_WHOLE, LACKING);

		const home = JSON.parse(
			readFileSync(arrivalHomeOf(scratch, SESSION), "utf8"),
		);
		expect(home).toEqual({
			session: SESSION,
			at: AT,
			whole: false,
			why: "The tree ~/src/harness was refused: it holds work of its own. No file came in 25 minutes.",
			lacking: LACKING,
		});
		expect(home).toEqual(
			JSON.parse(readFileSync(arrivalLeftOf(handover, SESSION), "utf8")),
		);
	});

	it("puts what a hand types to try it again there too, where the arrival says so", () => {
		const scratch = folder(made, "scratch");
		const again = "On the machine it arrived on, type: pi-carry arrive.";

		sayArrivalHome(scratch, SESSION, { ...NOT_WHOLE, again }, LACKING);

		expect(
			JSON.parse(readFileSync(arrivalHomeOf(scratch, SESSION), "utf8")),
		).toMatchObject({ whole: false, again });
	});

	// One that came whole without the READMEs above its quest starts
	// outside its lead's orchestration, which home reads here.
	it("puts why the READMEs above its quest weren't laid in a whole one's word, on one line and cut", () => {
		const scratch = folder(made, "scratch");
		const whole = { at: AT, whole: true, said: [] };

		sayArrivalHome(
			scratch,
			SESSION,
			{ ...whole, unlaid: "Its done file\nnames none." },
			[],
		);
		const short = JSON.parse(
			readFileSync(arrivalHomeOf(scratch, SESSION), "utf8"),
		);
		sayArrivalHome(scratch, SESSION, { ...whole, unlaid: "x".repeat(700) }, []);
		const long = JSON.parse(
			readFileSync(arrivalHomeOf(scratch, SESSION), "utf8"),
		);

		expect(short).toEqual({
			session: SESSION,
			at: AT,
			whole: true,
			unlaid: "Its done file names none.",
		});
		expect(long.unlaid).toBe(`${"x".repeat(600)}...`);
	});

	it("puts none in the word of one that didn't come whole, which starts no session", () => {
		const scratch = folder(made, "scratch");

		sayArrivalHome(scratch, SESSION, { ...NOT_WHOLE, unlaid: "none" }, LACKING);

		expect(
			JSON.parse(readFileSync(arrivalHomeOf(scratch, SESSION), "utf8")),
		).not.toHaveProperty("unlaid");
	});

	// One that reads its lead's rules from carried copies has them as
	// old as its carry, which home can cure by sharing each by name.
	it("puts the quests above it reads from carried copies in a whole one's word, and none where it reads none", () => {
		const scratch = folder(made, "scratch");
		const whole = { at: AT, whole: true, said: [] };
		const copied = ["QEST-20260101-LEADQQ", "QEST-20260102-HUBQQQ"];

		sayArrivalHome(scratch, SESSION, { ...whole, copied }, []);
		const reading = JSON.parse(
			readFileSync(arrivalHomeOf(scratch, SESSION), "utf8"),
		);
		sayArrivalHome(scratch, SESSION, { ...whole, copied: [] }, []);
		const none = JSON.parse(
			readFileSync(arrivalHomeOf(scratch, SESSION), "utf8"),
		);

		expect(reading).toEqual({ session: SESSION, at: AT, whole: true, copied });
		expect(none).toEqual({ session: SESSION, at: AT, whole: true });
	});

	it("puts no such quests in the word of one that didn't come whole", () => {
		const scratch = folder(made, "scratch");

		sayArrivalHome(
			scratch,
			SESSION,
			{ ...NOT_WHOLE, copied: ["QEST-20260101-LEADQQ"] },
			LACKING,
		);

		expect(
			JSON.parse(readFileSync(arrivalHomeOf(scratch, SESSION), "utf8")),
		).not.toHaveProperty("copied");
	});

	it("puts a later arrival over the one before, whole over not whole, so home's copy is never the older", () => {
		const scratch = folder(made, "scratch");

		sayArrivalHome(scratch, SESSION, NOT_WHOLE, LACKING);
		sayArrivalHome(scratch, SESSION, { at: AT, whole: true, said: [] }, []);

		expect(
			JSON.parse(readFileSync(arrivalHomeOf(scratch, SESSION), "utf8")),
		).toEqual({ session: SESSION, at: AT, whole: true });
	});

	// Our own council on this, 7 December: an arrival started again for
	// the same carry left the first one's word standing while it ran.
	it("puts that an arrival is under way over the word before it", () => {
		const scratch = folder(made, "scratch");
		sayArrivalHome(scratch, SESSION, NOT_WHOLE, LACKING);

		sayArriving(scratch, SESSION, AT);

		expect(
			JSON.parse(readFileSync(arrivalHomeOf(scratch, SESSION), "utf8")),
		).toEqual({ session: SESSION, at: AT, arriving: true });
	});

	it("puts nothing under a name a node takes no file home by", () => {
		const scratch = folder(made, "scratch");

		for (const session of [".hidden", "a b", "a/b", "x".repeat(88)]) {
			expect(
				() => sayArrivalHome(scratch, session, NOT_WHOLE, []),
				session,
			).toThrow(/A node takes no file named/);
		}
		expect(existsSync(join(scratch, "handover")), "nothing made").toBe(false);
		expect(
			() => sayArrivalHome(scratch, "x".repeat(87), NOT_WHOLE, []),
			"a hundred long is taken",
		).not.toThrow();
	});

	it("puts nothing through a handover or an outbox that is a link", () => {
		for (const linked of ["handover", "outbox"]) {
			const scratch = folder(made, "scratch");
			const elsewhere = folder(made, "elsewhere");
			if (linked === "handover") {
				symlinkSync(elsewhere, join(scratch, "handover"));
			} else {
				mkdirSync(join(scratch, "handover"));
				symlinkSync(elsewhere, join(scratch, "handover", "outbox"));
			}

			expect(
				() => sayArrivalHome(scratch, SESSION, NOT_WHOLE, []),
				linked,
			).toThrow(/is a link or no folder/);
			expect(readdirSync(elsewhere), linked).toEqual([]);
		}
	});

	it("cuts a why to 2,000 characters and the files lacked to 200, well under what a node takes", () => {
		const scratch = folder(made, "scratch");
		const long = {
			at: AT,
			whole: false,
			said: [{ kind: "failed" as const, why: "y".repeat(10_000) }],
		};
		const many = Array.from({ length: 500 }, (_, at) => `file-${at}`);

		sayArrivalHome(scratch, SESSION, long, many);

		const home = JSON.parse(
			readFileSync(arrivalHomeOf(scratch, SESSION), "utf8"),
		);
		expect(home.why).toBe(`${"y".repeat(2000)}...`);
		expect(home.lacking).toEqual(many.slice(0, 200));
	});
});

describe("what a worker said home of an arrival", () => {
	const QUEST = "QEST-20261107-CARRY4";
	const CARRIED = Date.parse("2026-12-07T07:00:00.000Z");
	const NOW = CARRIED + 10 * 60_000;
	const WORD = {
		session: SESSION,
		at: AT,
		whole: false,
		why: "No file came in 25 minutes.",
		lacking: LACKING,
	};

	/** A scratch where osprey carried the session, as `quest`, at `at`. */
	function carried(workspaces: string, quest = QUEST, at = CARRIED): string {
		const handover = join(workspaces, quest, "handover", "osprey");
		mkdirSync(handover, { recursive: true });
		const done = join(handover, `${SESSION}.done.json`);
		writeFileSync(done, "{}");
		utimesSync(done, at / 1000, at / 1000);
		return join(workspaces, quest);
	}

	/** What `worker`'s node brought home for the quest at `scratch`. */
	function taken(scratch: string, word: unknown, worker = "kestrel"): string {
		const from = join(scratch, `outbox.from-${worker}`);
		mkdirSync(from, { recursive: true });
		const file = join(from, `${SESSION}.arrival.json`);
		writeFileSync(file, typeof word === "string" ? word : JSON.stringify(word));
		return file;
	}

	const ask = (workspaces: string, over = {}) =>
		arrivalSaidHome({
			workspaces,
			session: SESSION,
			to: "kestrel",
			here: "osprey",
			now: NOW,
			...over,
		});

	it("reads an arrival that didn't come whole, made after the carry: its why and what it lacked", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces), WORD);

		expect(ask(workspaces)).toEqual({
			whole: false,
			why: "No file came in 25 minutes.",
			lacking: LACKING,
		});
	});

	it("reads one that came whole as whole, and nothing more of it", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces), { ...WORD, whole: true });

		expect(ask(workspaces)).toEqual({ whole: true });
	});

	it("reads nothing stamped more than a minute before the carry's done file, as a carry before this one left it", () => {
		const workspaces = folder(made, "workspaces");
		const scratch = carried(workspaces);

		for (const before of [61_000, 60 * 60_000]) {
			taken(scratch, { ...WORD, at: new Date(CARRIED - before).toISOString() });
			expect(ask(workspaces), `${before} ms before`).toBeUndefined();
		}
	});

	// A room's clock and this one's are two clocks, and an arrival may
	// fail seconds after its done file landed.
	it("reads one stamped within a minute before the done file, as a worker's clock running behind stamps it", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces), {
			...WORD,
			at: new Date(CARRIED - 59_000).toISOString(),
		});

		expect(ask(workspaces)).toHaveProperty("whole", false);
	});

	it("reads nothing a quest's folder holds from before the session's newest carry, under any quest", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces, "QEST-20261107-OLDER1"), {
			...WORD,
			at: new Date(CARRIED + 60_000).toISOString(),
		});
		carried(workspaces, "QEST-20261107-NEWER1", CARRIED + 5 * 60_000);

		expect(ask(workspaces)).toBeUndefined();
	});

	// A carry whose done file a start set aside stands under no name, so
	// the one asking names it: its own time is what a word is weighed
	// against, not whatever done file the quest holds by then.
	it("weighs a word against the carry it is asked of, where one is named", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces), WORD);
		const named = (at: number) =>
			ask(workspaces, { carry: { at, quests: [QUEST] } });

		expect(named(CARRIED), "said since that carry").toHaveProperty(
			"whole",
			false,
		);
		expect(
			named(Date.parse(WORD.at) + 61_000),
			"said before that carry",
		).toBeUndefined();
	});

	it("reads an arrival under way as no word, though an older one elsewhere said not whole", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces, "QEST-20261107-OLDER1"), {
			...WORD,
			at: new Date(CARRIED + 60_000).toISOString(),
		});
		taken(carried(workspaces, "QEST-20261107-NEWER1"), {
			session: SESSION,
			at: new Date(CARRIED + 120_000).toISOString(),
			arriving: true,
		});

		expect(ask(workspaces)).toBeUndefined();
	});

	it("finds the folder of the machine it went to by its name before the first dot, in any case", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces), WORD, "Kestrel.local");

		expect(ask(workspaces)).toHaveProperty("whole", false);
	});

	it("reads nothing from a pipe, and doesn't wait on one", () => {
		const workspaces = folder(made, "workspaces");
		const from = join(carried(workspaces), "outbox.from-kestrel");
		mkdirSync(from);
		execFileSync("mkfifo", [join(from, `${SESSION}.arrival.json`)]);

		expect(ask(workspaces)).toBeUndefined();
	});

	it("reads nothing where this machine wrote no done file for the session", () => {
		const workspaces = folder(made, "workspaces");
		taken(join(workspaces, QUEST), WORD);

		expect(ask(workspaces)).toBeUndefined();
		expect(ask(join(workspaces, "none")), "no scratch at all").toBeUndefined();
	});

	it("reads nothing stamped more than a minute ahead of this clock", () => {
		const workspaces = folder(made, "workspaces");
		const scratch = carried(workspaces);

		taken(scratch, { ...WORD, at: new Date(NOW + 61_000).toISOString() });
		expect(ask(workspaces), "61 s ahead").toBeUndefined();
		taken(scratch, { ...WORD, at: new Date(NOW + 59_000).toISOString() });
		expect(ask(workspaces), "59 s ahead").toHaveProperty("whole", false);
	});

	it("reads nothing that isn't the session's own word of whether it came whole, and when", () => {
		const workspaces = folder(made, "workspaces");
		const scratch = carried(workspaces);

		for (const word of [
			"{",
			"[]",
			'"whole"',
			{ ...WORD, session: "01a19111-another" },
			{ ...WORD, whole: "false" },
			{ ...WORD, whole: undefined },
			{ ...WORD, at: "soon" },
			{ ...WORD, at: CARRIED + 60_000 },
			{ ...WORD, at: undefined },
		]) {
			taken(scratch, word);
			expect(ask(workspaces), JSON.stringify(word)).toBeUndefined();
		}
	});

	it("reads nothing through a folder or a file that is a link", () => {
		const workspaces = folder(made, "workspaces");
		const elsewhere = folder(made, "elsewhere");
		const real = taken(elsewhere, WORD, "real");
		const scratch = carried(workspaces);

		symlinkSync(dirname(real), join(scratch, "outbox.from-kestrel"));
		expect(ask(workspaces), "the folder a link").toBeUndefined();

		const other = carried(folder(made, "workspaces"));
		mkdirSync(join(other, "outbox.from-kestrel"));
		symlinkSync(
			real,
			join(other, "outbox.from-kestrel", `${SESSION}.arrival.json`),
		);
		expect(ask(dirname(other)), "the file a link").toBeUndefined();
	});

	it("reads nothing past 64 KiB", () => {
		const workspaces = folder(made, "workspaces");
		const scratch = carried(workspaces);

		taken(scratch, { ...WORD, why: "y".repeat(64 * 1024) });
		expect(ask(workspaces)).toBeUndefined();
	});

	it("reads only what the machine it was carried to said, by its folder's name", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces), WORD, "skiff");

		expect(ask(workspaces)).toBeUndefined();
		expect(ask(workspaces, { to: "skiff" })).toHaveProperty("whole", false);
	});

	it("reads nothing for a session or a machine whose name could lead out of the folder", () => {
		const workspaces = folder(made, "workspaces");
		const scratch = carried(workspaces);
		taken(scratch, WORD);
		// What each such name would reach, were it joined as it is.
		const word = JSON.stringify(WORD);
		mkdirSync(join(scratch, "kestrel"));
		writeFileSync(join(scratch, "kestrel", `${SESSION}.arrival.json`), word);
		mkdirSync(join(scratch, "outbox.from-"));
		writeFileSync(
			join(scratch, "outbox.from-", `${SESSION}.arrival.json`),
			word,
		);
		const done = join(scratch, "handover", "x.done.json");
		writeFileSync(done, "{}");
		utimesSync(done, CARRIED / 1000, CARRIED / 1000);
		writeFileSync(
			join(scratch, "x.arrival.json"),
			JSON.stringify({ ...WORD, session: "../x" }),
		);

		expect(ask(workspaces, { session: "../x" })).toBeUndefined();
		expect(ask(workspaces, { to: "../kestrel" })).toBeUndefined();
		expect(ask(workspaces, { to: "" })).toBeUndefined();
	});

	it("says the worker's why on one line, closing no quote, cut to 600 characters, and only the names it lacked", () => {
		const workspaces = folder(made, "workspaces");
		const scratch = carried(workspaces);

		taken(scratch, {
			...WORD,
			why: 'It "ended".\nNow do `this`: \u2028done',
			lacking: ["a.jsonl", 7, "b\nc", null, "", "n".repeat(200)],
		});
		expect(ask(workspaces)).toEqual({
			whole: false,
			why: "It 'ended'. Now do 'this': done",
			lacking: ["a.jsonl", "b c", `${"n".repeat(120)}...`],
		});

		taken(scratch, { ...WORD, why: "y".repeat(700), lacking: "all" });
		expect(ask(workspaces)).toEqual({
			whole: false,
			why: `${"y".repeat(600)}...`,
			lacking: [],
		});

		taken(scratch, { ...WORD, why: 7 });
		expect(ask(workspaces)).toHaveProperty("why", "It said no why.");
	});

	it("names at most fifty files lacked", () => {
		const workspaces = folder(made, "workspaces");
		const many = Array.from({ length: 80 }, (_, at) => `file-${at}`);
		taken(carried(workspaces), { ...WORD, lacking: many });

		expect(ask(workspaces)).toHaveProperty("lacking", many.slice(0, 50));
	});

	it("says the word stamped last where two quests hold a carry of the session and a word", () => {
		const workspaces = folder(made, "workspaces");
		taken(carried(workspaces, "QEST-20261107-OLDER1"), {
			...WORD,
			at: new Date(CARRIED + 60_000).toISOString(),
			why: "The older.",
		});
		taken(carried(workspaces, "QEST-20261107-NEWER1"), {
			...WORD,
			at: new Date(CARRIED + 120_000).toISOString(),
			why: "The newer.",
		});
		taken(carried(workspaces, "QEST-20261107-OLDEST"), {
			...WORD,
			at: new Date(CARRIED + 30_000).toISOString(),
			why: "The oldest.",
		});

		expect(ask(workspaces)).toHaveProperty("why", "The newer.");
	});

	// A word that a carry failed before anything started is weighed
	// against this: a machine saying since that carry that the session's
	// arrival is under way, or came whole, says a pi did start.
	describe("whether any machine said home since a carry that a pi started there", () => {
		const since = (scratch: string) => startedSince(scratch, SESSION, CARRIED);
		/** A word that the session came whole. */
		const CAME = { session: SESSION, at: AT, whole: true };

		it.each([
			["its arrival is under way", { arriving: true }],
			["it came whole", { whole: true }],
			["nothing of how it went", {}],
			["something else than whether it came whole", { whole: "no" }],
		])("is so where one said %s, whichever machine", (_, said) => {
			const scratch = carried(folder(made, "workspaces"));
			taken(scratch, { session: SESSION, at: AT, ...said }, "skiff");

			expect(since(scratch), "said since").toBe(true);
		});

		// An arrival that didn't come whole started no pi, which is what
		// the word it is weighed against says too.
		it("isn't where all that was said is that it didn't come whole", () => {
			const scratch = carried(folder(made, "workspaces"));
			taken(scratch, WORD, "skiff");

			expect(since(scratch), "said since").toBe(false);
		});

		it("is so where one machine said it didn't come whole and another that it did", () => {
			const scratch = carried(folder(made, "workspaces"));
			taken(scratch, WORD, "skiff");
			taken(scratch, CAME, "kestrel");

			expect(since(scratch), "said since").toBe(true);
		});

		it("isn't where none said anything, or only of another session or an earlier carry", () => {
			const none = carried(folder(made, "workspaces"));
			const other = carried(folder(made, "workspaces"));
			taken(other, { ...CAME, session: "01a19111-another" });
			const earlier = carried(folder(made, "workspaces"));
			taken(earlier, {
				...CAME,
				at: new Date(CARRIED - 61_000).toISOString(),
			});

			expect(since(none), "none").toBe(false);
			expect(since(other), "another session").toBe(false);
			expect(since(earlier), "an earlier carry").toBe(false);
		});

		// Left out, a word from a machine whose clock runs ahead would let
		// the word that the carry failed stand, and a start in beside it.
		it("is so within a minute before the carry, and however far ahead of this clock it is stamped", () => {
			const behind = carried(folder(made, "workspaces"));
			taken(behind, {
				...CAME,
				at: new Date(CARRIED - 59_000).toISOString(),
			});
			const ahead = carried(folder(made, "workspaces"));
			taken(ahead, { ...CAME, at: new Date(NOW + 61_000).toISOString() });
			const far = carried(folder(made, "workspaces"));
			taken(far, { ...CAME, at: new Date(NOW + 86_400_000).toISOString() });

			expect(since(behind), "a clock behind").toBe(true);
			expect(since(ahead), "stamped a minute ahead").toBe(true);
			expect(since(far), "stamped a day ahead").toBe(true);
		});

		it("reads nothing through a folder that is a link, or for a session no file is named for", () => {
			const elsewhere = folder(made, "elsewhere");
			const real = taken(elsewhere, CAME, "real");
			const scratch = carried(folder(made, "workspaces"));
			symlinkSync(dirname(real), join(scratch, "outbox.from-kestrel"));

			// What an id joined to a path unread would find, from a worker's
			// own folder: a word beside it that names that id.
			const climbing = carried(folder(made, "workspaces"));
			mkdirSync(join(climbing, "outbox.from-kestrel"));
			writeFileSync(
				join(climbing, "x.arrival.json"),
				JSON.stringify({ ...CAME, session: "../x" }),
			);

			expect(since(scratch), "the folder a link").toBe(false);
			expect(startedSince(climbing, "../x", CARRIED), "no file named").toBe(
				false,
			);
		});
	});
});
