/**
 * A session's question and its `Blocked:` kept on disk, and taken up
 * again by the session's next start.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	carriedKept,
	keptWants,
	sessionTookBack,
	sweepKept,
	type TookBack,
	WANTS_CARRY,
} from "../../../extensions/away-workflow/kept-wants.ts";
import {
	KEPT_FOR_MS,
	type KeptWant,
	readKept,
	writeKept,
} from "../../../lib/internal/session/kept-wants.ts";
import { ROLLOVER_RECORD } from "../../../lib/internal/session/rollover.ts";
import type {
	OwnWants,
	WantKind,
} from "../../../lib/internal/session/wants.ts";

const AT = new Date("2026-12-05T05:07:00.000Z");
const since = AT.toISOString();

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "kept-wants-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** What a session took back, held as its cell holds it through a reload. */
function recalled(): TookBack {
	let held: ReturnType<TookBack["get"]>;
	return {
		get: () => held,
		set: (taken) => {
			held = taken;
		},
	};
}

/** Wants that list each say and settle, kept in this test's folder. */
function kept(
	named: { session: string | undefined } = { session: "sess-1" },
	memory: TookBack = recalled(),
) {
	const said: unknown[][] = [];
	let saves = 0;
	const inner: OwnWants = {
		say: (kind, line, now, asked, _held, answer) =>
			said.push(
				answer
					? [kind, line, now?.toISOString(), asked, "an answer"]
					: [kind, line, now?.toISOString(), asked],
			),
		settle: (kind) => said.push([kind, null]),
	};
	const wants = keptWants(
		inner,
		{
			session: () => named.session,
			load: (session) => readKept(session, dir) ?? [],
			save: (session, all) => {
				saves += 1;
				writeKept(session, all, dir);
			},
		},
		memory,
	);
	return {
		wants,
		said,
		saves: () => saves,
		onDisk: (session = "sess-1") => readKept(session, dir),
	};
}

describe("a question the session took back and asks again", () => {
	const LATER = new Date("2026-12-05T05:20:00.000Z");
	const ASK = "Shall I merge the footer head now that its gate passed?";
	const AGAIN =
		"Shall I merge the footer head now that its gate passed, or hold it for the release?";

	it("dates it from when it first stood, in near words as in the same", () => {
		const { wants, said, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question");
		expect(onDisk(), "taken back").toEqual([]);

		wants.say("question", AGAIN, LATER);

		expect(onDisk()).toEqual([{ kind: "question", said: AGAIN, since }]);
		expect(said.at(-1), "raised from its first start").toEqual([
			"question",
			AGAIN,
			since,
			undefined,
		]);
	});

	it("dates an ask that opens otherwise from now, and forgets the one before it", () => {
		const { wants, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question");

		wants.say("question", "Which room should carry the release?", LATER);
		expect(onDisk()?.[0]?.since, "another ask").toBe(LATER.toISOString());

		wants.takeBack("question");
		const last = new Date("2026-12-05T05:40:00.000Z");
		wants.say("question", ASK, last);
		expect(onDisk()?.[0]?.since, "the first is long forgotten").toBe(
			last.toISOString(),
		);
	});

	it("dates it anew once a word of the person's came between", () => {
		const { wants, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question");
		// Their line settles what stands, and here nothing does.
		wants.settle("question");

		wants.say("question", ASK, LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("keeps its first start through a second taking back", () => {
		const { wants, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question");
		wants.takeBack("question");

		wants.say("question", ASK, LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("remembers no reply that only answered them unseen", () => {
		const { wants, onDisk } = kept();
		wants.sayAnswered("Answered you: it is green.", "It is green.");
		const answered = onDisk()?.[0]?.since;
		wants.takeBack("question");

		wants.say("question", "Answered you: it is green.", LATER);

		expect(answered, "the answer stood").toBeDefined();
		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes the same words for the one ask, their case and marks aside", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Deploy tonight?", AT);
		wants.takeBack("question");

		wants.say("question", "deploy tonight", LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("takes two asks that part only past their opening for the one", () => {
		const { wants, onDisk } = kept();
		wants.say("question", `${ASK} Or wait for tonight's release?`, AT);
		wants.takeBack("question");

		wants.say("question", `${ASK} Or hold it until the morning?`, LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("takes two asks that only begin with the same words for two", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Merge it?", AT);
		wants.takeBack("question");

		wants.say("question", "Merge it into the release branch too?", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes two asks that part within their opening for two", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Shall I merge the footer head tonight?", AT);
		wants.takeBack("question");

		wants.say("question", "Shall I merge the ledger head tonight?", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("holds what was taken back in the session's own cell, found once", () => {
		const first = kept({ session: "sess-1" }, sessionTookBack());
		first.wants.say("question", ASK, AT);
		first.wants.takeBack("question");

		const memory = sessionTookBack();
		try {
			expect(memory.get()?.want.since, "read by the copy after").toBe(since);
			const reloaded = kept({ session: "sess-1" }, memory);
			reloaded.wants.say("question", AGAIN, LATER);
			expect(reloaded.onDisk()?.[0]?.since).toBe(since);
			expect(memory.get(), "asked again, it is forgotten").toBeUndefined();
		} finally {
			memory.set(undefined);
		}
	});

	it("remembers it for the copy loaded after a reload, and for no other session", () => {
		const memory = recalled();
		const first = kept({ session: "sess-1" }, memory);
		first.wants.say("question", ASK, AT);
		first.wants.takeBack("question");

		const reloaded = kept({ session: "sess-1" }, memory);
		reloaded.wants.say("question", ASK, LATER);
		expect(reloaded.onDisk()?.[0]?.since, "the copy after").toBe(since);

		reloaded.wants.takeBack("question");
		const other = kept({ session: "sess-2" }, memory);
		other.wants.say("question", ASK, LATER);
		expect(other.onDisk("sess-2")?.[0]?.since, "another session").toBe(
			LATER.toISOString(),
		);
	});
});

describe("a question and a Blocked: kept on disk", () => {
	it("writes each as it is first said and as it changes, not as it is said again", () => {
		const { wants, saves, onDisk } = kept();
		const whole = "The plan.\n\nDeploy tonight?";

		wants.say("question", "Deploy tonight?", AT, whole);
		wants.say("question", "Deploy tonight?", new Date(), whole);
		expect(saves(), "said again").toBe(1);
		expect(onDisk()).toEqual([
			{ kind: "question", said: "Deploy tonight?", asked: whole, since },
		]);

		wants.say("question", "Or tomorrow?", new Date(), undefined);
		expect(onDisk(), "kept from when it first stood").toEqual([
			{ kind: "question", said: "Or tomorrow?", since },
		]);
	});

	it("leaves its file saying nothing stands once nothing does, and keeps none for another kind", () => {
		const { wants, said, saves, onDisk } = kept();

		wants.settle("question");
		wants.say("approval", "2 calls held", AT);
		wants.settle("approval");
		expect(saves(), "nothing kept").toBe(0);
		expect(onDisk(), "no file").toBeUndefined();
		expect(
			said.map((one) => one[0]),
			"all passed on",
		).toEqual(["question", "approval", "approval"]);

		wants.say("blocked", "needs a token", AT);
		expect(onDisk()).toEqual([
			{ kind: "blocked", said: "needs a token", since },
		]);
		wants.settle("blocked");
		wants.settle("blocked");
		expect(saves(), "one write for its end").toBe(2);
		expect(onDisk(), "a file that says none stands").toEqual([]);
	});

	it("marks a reply that answered its person unseen", () => {
		const { wants, onDisk } = kept();

		wants.sayAnswered("Answered you: the build is green.", "All of it.");

		expect(onDisk()).toMatchObject([
			{ said: "Answered you: the build is green.", answered: true },
		]);
		wants.say("question", "Deploy?", AT);
		expect(wants.standing("question")?.answered, "a real question since").toBe(
			undefined,
		);
	});

	// The launcher knows a want by its kind and when it began. An ask
	// that took the place of an answer nobody had read kept the answer's
	// start, so it was the same want to the launcher: once an answer
	// rings no bell, the ask after it would ring none either.
	it("says such a reply as an answer, and an ask after it as a want begun anew", () => {
		const { wants, said, onDisk } = kept();
		const later = new Date(AT.getTime() + 60_000);

		wants.sayAnswered("Answered you: the build is green.", "All of it.");
		expect(said.at(-1)?.at(-1), "said as an answer").toBe("an answer");

		wants.say("question", "Deploy?", later);

		expect(said.slice(-2), "the answer ended, then the ask").toEqual([
			["question", null],
			["question", "Deploy?", later.toISOString(), undefined],
		]);
		expect(onDisk(), "begun when it was asked").toEqual([
			{ kind: "question", said: "Deploy?", since: later.toISOString() },
		]);
	});

	it("keeps none of a session nobody can read, though it says them", () => {
		const { wants, said, saves } = kept({ session: undefined });

		wants.say("blocked", "needs a token", AT);
		wants.settle("blocked");

		expect(said.map((one) => one[0])).toEqual(["blocked", "blocked"]);
		expect(saves(), "nothing written").toBe(0);
		expect(wants.all()).toEqual([]);
	});

	it("keeps a credential a reply quoted out of its file, for its owner alone to read", () => {
		const { wants } = kept();
		const key = `sk-ant-api03-${"a1B2".repeat(24)}`;

		wants.say("blocked", `needs ${key} renewed`, AT, `It failed.\n\n${key}`);

		const file = join(dir, "sess-1.json");
		expect(readFileSync(file, "utf8")).not.toContain(key);
		expect(statSync(file).mode & 0o777, "its mode").toBe(0o600);
	});

	it("leaves the want standing where its file can't be written", () => {
		const said: unknown[] = [];
		const wants = keptWants(
			{ say: (kind) => said.push(kind), settle: () => undefined },
			{
				session: () => "sess-1",
				load: () => [],
				save: () => {
					throw new Error("read-only");
				},
			},
			recalled(),
		);

		wants.say("question", "Deploy?", AT);

		expect(said).toEqual(["question"]);
		expect(wants.standing("question")?.said).toBe("Deploy?");
	});
});

describe("a session starting on what it kept", () => {
	const standing: KeptWant[] = [
		{ kind: "question", said: "Deploy?", asked: "Whole.", since },
		{ kind: "blocked", said: "needs a token", since },
	];

	it("says again what stood, dated from when it first did, but for what the session holds", () => {
		writeKept("sess-1", standing, dir);
		const { wants, said, onDisk } = kept();
		const stands = (kind: WantKind) => kind === "blocked";

		wants.restore(stands);

		expect(said, "the one the session doesn't hold").toEqual([
			["question", "Deploy?", since, "Whole."],
		]);
		wants.settle("blocked");
		expect(onDisk(), "one it took up, ended").toEqual([standing[0]]);
	});

	it("says an answer nobody read as an answer again", () => {
		const answer: KeptWant = {
			kind: "question",
			said: "Answered you: green.",
			since,
			answered: true,
		};
		writeKept("sess-1", [answer], dir);
		const { wants, said } = kept();

		wants.restore(() => false);

		expect(said).toEqual([
			["question", "Answered you: green.", since, undefined, "an answer"],
		]);
	});

	// Only a question is ever kept as an answer; a file saying it of a
	// block is not this code's, and a block is never only to be read.
	it("says a block as a block, whatever its file says of an answer", () => {
		const block = {
			kind: "blocked",
			said: "No disk left.",
			since,
			answered: true,
		} as KeptWant;
		writeKept("sess-1", [block], dir);
		const { wants, said } = kept();

		wants.restore(() => false);

		expect(said).toEqual([["blocked", "No disk left.", since, undefined]]);
	});

	// A start can settle a want before it says any again (their words,
	// taken as the session wakes).
	it("ends in its file what is settled before the start has said it again", () => {
		writeKept("sess-1", standing, dir);
		const { wants, said, onDisk } = kept();

		wants.settle("blocked");
		wants.restore(() => false);

		expect(onDisk()).toEqual([standing[0]]);
		expect(said, "ended, and never said again").toEqual([
			["blocked", null],
			["question", "Deploy?", since, "Whole."],
		]);
	});

	it("takes up another session's file when the session it speaks for changes", () => {
		writeKept("other", [standing[1] as KeptWant], dir);
		const named = { session: "sess-1" as string | undefined };
		const { wants, said, onDisk } = kept(named);
		wants.say("question", "Deploy?", AT);

		named.session = "other";

		expect(wants.all(), "the other session's").toEqual([standing[1]]);
		expect(said.at(-1), "the first's is no longer said here").toEqual([
			"question",
			null,
		]);
		wants.restore(() => false);
		expect(said.at(-1)?.slice(0, 2), "and the other's is").toEqual([
			"blocked",
			"needs a token",
		]);
		wants.settle("blocked");
		expect(onDisk("sess-1"), "the first's is as it was").toEqual([
			{ kind: "question", said: "Deploy?", since },
		]);
		expect(onDisk("other")).toEqual([]);
	});

	it("reads nothing from a file that isn't one, and only what it knows from one that is", () => {
		expect(readKept("none", dir), "no file").toBeUndefined();
		writeFileSync(join(dir, "cut.json"), '{"v":1,"wants":[{"kind":"quest');
		expect(readKept("cut", dir), "cut short").toBeUndefined();
		writeFileSync(
			join(dir, "odd.json"),
			JSON.stringify({
				wants: [
					{ kind: "approval", said: "held", since },
					{ kind: "question", said: "Deploy?", since: "no time" },
					{ kind: "question", said: 3, since },
					null,
					standing[1],
				],
			}),
		);
		expect(readKept("odd", dir)).toEqual([standing[1]]);
	});

	it("names its file by the session's id alone, whatever the id holds", () => {
		writeKept("../../elsewhere", standing, dir);

		expect(readdirSync(dir).filter((name) => name.endsWith(".json"))).toEqual([
			".._.._elsewhere.json",
		]);
	});

	it("keeps the whole of a one-line ask longer than the line it is listed by", () => {
		const { wants, onDisk } = kept();
		const long = `${"Should I deploy the ".padEnd(150, "x")}?`;

		wants.say("question", long, AT, long);

		expect(onDisk()).toEqual([
			{ kind: "question", said: long, asked: long, since },
		]);
	});

	it("sweeps once a day, and leaves what a writer staged a moment ago", () => {
		writeKept("old", standing, dir);
		const now = Date.now();
		const fresh = join(dir, ".writing", "being-written");
		writeFileSync(fresh, "half");
		utimesSync(fresh, (now - 1_000) / 1000, (now - 1_000) / 1000);
		sweepKept(now, dir);
		expect(existsSync(fresh), "staged a second ago").toBe(true);

		const then = (now - KEPT_FOR_MS) / 1000;
		utimesSync(join(dir, "old.json"), then, then);
		sweepKept(now + 60_000, dir);
		expect(existsSync(join(dir, "old.json")), "swept a minute ago").toBe(true);
		sweepKept(now + 24 * 60 * 60_000, dir);
		expect(existsSync(join(dir, "old.json")), "a day on").toBe(false);
	});

	it("sweeps a file nothing wrote to in thirty days, and what a dead writer staged", () => {
		writeKept("old", standing, dir);
		writeKept("new", standing, dir);
		const now = Date.now();
		const then = (now - KEPT_FOR_MS) / 1000;
		utimesSync(join(dir, "old.json"), then, then);
		const staged = join(dir, ".writing", "left-behind");
		writeFileSync(staged, "half");
		utimesSync(staged, then, then);

		sweepKept(now, dir);
		sweepKept(now, join(dir, "no-such-folder"));

		expect(existsSync(join(dir, "old.json")), "old").toBe(false);
		expect(existsSync(join(dir, "new.json")), "new").toBe(true);
		expect(existsSync(staged), "staged long ago").toBe(false);
	});
});

describe("a session that rolled onto a fresh log", () => {
	const question: KeptWant = { kind: "question", said: "Deploy?", since };

	/** A log named as rolled from `parent`, carrying `carried`. */
	const rolledFrom = (parent: string, carried: Record<string, unknown>) => [
		{
			type: "custom",
			customType: ROLLOVER_RECORD,
			data: { parentSession: parent, parentLeaf: "leaf", dropped: 3, carried },
		},
	];
	/** The log of session `id`, as pi's header names it. */
	const logOf = (id: string) => {
		const logs = join(dir, "logs");
		mkdirSync(logs, { recursive: true });
		const path = join(logs, `${id}.jsonl`);
		writeFileSync(
			path,
			`${JSON.stringify({ type: "session", id, cwd: "/" })}\n`,
		);
		return path;
	};

	it("takes up what the roll's record carried, and empties the old log's file", () => {
		writeKept("before", [question], dir);
		const branch = rolledFrom(logOf("before"), { [WANTS_CARRY]: [question] });

		expect(carriedKept(branch, dir, AT.getTime())).toEqual([question]);
		expect(readKept("before", dir), "the log it rolled from").toEqual([]);
	});

	// The fresh log's file, which says the carry was taken up, is swept
	// at that age; the roll's record is not.
	it("leaves behind a carried want that first stood thirty days ago", () => {
		const branch = rolledFrom(logOf("before"), { [WANTS_CARRY]: [question] });
		const at = AT.getTime();

		expect(carriedKept(branch, dir, at + KEPT_FOR_MS - 1)).toEqual([question]);
		expect(carriedKept(branch, dir, at + KEPT_FOR_MS)).toEqual([]);
	});

	it("carries nothing on a log that never rolled, or whose roll carried none", () => {
		expect(carriedKept([], dir)).toEqual([]);
		expect(carriedKept(rolledFrom(logOf("before"), {}), dir)).toEqual([]);
		expect(readKept("before", dir), "no file is made for it").toBeUndefined();
	});

	it("says the carried want under its new name, and not again once it ended there", () => {
		const branch = rolledFrom(logOf("before"), { [WANTS_CARRY]: [question] });
		const start = () => {
			const said: unknown[] = [];
			const wants = keptWants(
				{ say: (kind) => said.push(kind), settle: () => undefined },
				{
					session: () => "after",
					load: (session) =>
						readKept(session, dir) ?? carriedKept(branch, dir, AT.getTime()),
					save: (session, all) => writeKept(session, all, dir),
				},
				recalled(),
			);
			wants.restore(() => false);
			return { wants, said };
		};

		const first = start();
		expect(first.said, "said by the fresh log's session").toEqual(["question"]);
		expect(readKept("after", dir)).toEqual([question]);

		first.wants.settle("question");
		expect(start().said, "a later start reads its own file").toEqual([]);
	});
});
