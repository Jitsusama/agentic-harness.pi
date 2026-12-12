/**
 * A question its session took back by its own word and asks again:
 * the one ask, from when it first stood, where the words are near
 * enough and soon enough, and a new ask everywhere else.
 *
 * On 12 December a session's reply ended `Needs you: nothing` while
 * its question stood, and twelve minutes on it asked again in near
 * words: the ask reached Joel's launcher as new.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type AskedAgain,
	keptWants,
	SAME_ASK_FOR_MS,
	SAME_ASK_WITHIN_MS,
} from "../../../extensions/away-workflow/kept-wants.ts";
import {
	readKept,
	readTaken,
	writeKept,
} from "../../../lib/internal/session/kept-wants.ts";
import type { OwnWants } from "../../../lib/internal/session/wants.ts";

const AT = new Date("2026-12-05T05:07:00.000Z");
const since = AT.toISOString();

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "asked-again-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** Wants that list each say and settle, kept in this test's folder. */
function kept(named: { session: string | undefined } = { session: "sess-1" }) {
	const said: unknown[][] = [];
	const again: AskedAgain[] = [];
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
	const wants = keptWants(inner, {
		session: () => named.session,
		load: (session) => readKept(session, dir) ?? [],
		taken: (session) => readTaken(session, dir),
		save: (session, all, taken) => {
			saves += 1;
			writeKept(session, all, dir, taken);
		},
		askedAgain: (one) => again.push(one),
	});
	return {
		wants,
		said,
		again,
		saves: () => saves,
		onDisk: (session = "sess-1") => readKept(session, dir),
		remembered: (session = "sess-1") => readTaken(session, dir),
	};
}

describe("a question the session took back and asks again", () => {
	const TOOK = new Date("2026-12-05T05:10:00.000Z");
	const LATER = new Date("2026-12-05T05:20:00.000Z");
	const ASK = "Shall I merge the footer head now that its gate passed?";
	const AGAIN =
		"Shall I merge the footer head now that its gate passed, or hold it for the release?";
	/** `ms` after the question was taken back. */
	const sinceTaken = (ms: number) => new Date(TOOK.getTime() + ms);

	it("dates it from when it first stood, in near words as in the same", () => {
		const { wants, said, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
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

	it("says in its log that the ask was taken for the one before, and which", () => {
		const { wants, again } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		wants.say("question", AGAIN, LATER);
		wants.say("question", AGAIN, sinceTaken(60_000));

		expect(again).toEqual([
			{
				asked: AGAIN,
				taken: { said: ASK, since, at: TOOK.toISOString() },
			},
		]);
	});

	it("says nothing in its log for an ask that is new", () => {
		const { wants, again } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "Which room should carry the release?", LATER);

		expect(again).toEqual([]);
	});

	it("dates an ask that opens otherwise from now, and remembers the first no longer", () => {
		const { wants, onDisk, remembered } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		expect(remembered()?.said, "remembered once taken back").toBe(ASK);

		wants.say("question", "Which room should carry the release?", LATER);

		expect(onDisk()?.[0]?.since, "another ask").toBe(LATER.toISOString());
		expect(remembered(), "any question said ends the memory").toBeUndefined();
	});

	it("forgets on a question said in the words that already stand, which writes nothing else", () => {
		const { wants, remembered } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		// Kept by another copy of the session since: it stands as it is said.
		writeKept("sess-1", [{ kind: "question", said: ASK, since }], dir, {
			said: ASK,
			since,
			at: TOOK.toISOString(),
		});
		const reloaded = kept();

		reloaded.wants.say("question", ASK, LATER);

		expect(reloaded.onDisk()).toEqual([{ kind: "question", said: ASK, since }]);
		expect(remembered()).toBeUndefined();
	});

	it("dates it anew once a word of the person's came between, and forgets it on disk", () => {
		const { wants, onDisk, remembered, saves } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		const before = saves();
		// Their line settles what stands, and here nothing does.
		wants.settle("question");
		const forgot = saves() - before;
		wants.settle("question");

		expect(remembered()).toBeUndefined();
		expect(forgot, "written once, as it was forgotten").toBe(1);
		expect(saves() - before, "and not again for a settle of nothing").toBe(1);
		wants.say("question", ASK, LATER);
		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("keeps its first start through a second taking back", () => {
		const { wants, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		wants.takeBack("question", sinceTaken(60_000));

		wants.say("question", ASK, LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("keeps its first start however often it is taken back and asked again within the day", () => {
		const { wants, onDisk } = kept();
		wants.say("question", ASK, AT);
		let at = AT.getTime();
		for (let round = 0; round < 5; round++) {
			at += 30 * 60 * 1000;
			wants.takeBack("question", new Date(at));
			at += 30 * 60 * 1000;
			wants.say("question", ASK, new Date(at));
		}

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("is the one ask up to an hour after it was taken back, and a new one past it", () => {
		const within = kept({ session: "sess-1" });
		within.wants.say("question", ASK, AT);
		within.wants.takeBack("question", TOOK);
		within.wants.say("question", ASK, sinceTaken(SAME_ASK_WITHIN_MS));

		const past = kept({ session: "sess-2" });
		past.wants.say("question", ASK, AT);
		past.wants.takeBack("question", TOOK);
		const late = sinceTaken(SAME_ASK_WITHIN_MS + 1);
		past.wants.say("question", ASK, late);

		expect(SAME_ASK_WITHIN_MS).toBe(60 * 60 * 1000);
		expect(within.onDisk()?.[0]?.since, "at the hour").toBe(since);
		expect(past.onDisk("sess-2")?.[0]?.since, "past it").toBe(
			late.toISOString(),
		);
		expect(past.again, "and its log says nothing").toEqual([]);
	});

	it("is a new ask once its first start is more than a day old, however lately taken back", () => {
		const start = (ms: number) => new Date(AT.getTime() + ms);
		const within = kept({ session: "sess-1" });
		within.wants.say("question", ASK, AT);
		within.wants.takeBack("question", start(SAME_ASK_FOR_MS - 60_000));
		within.wants.say("question", ASK, start(SAME_ASK_FOR_MS));

		const past = kept({ session: "sess-2" });
		past.wants.say("question", ASK, AT);
		past.wants.takeBack("question", start(SAME_ASK_FOR_MS - 60_000));
		past.wants.say("question", ASK, start(SAME_ASK_FOR_MS + 1));

		expect(SAME_ASK_FOR_MS).toBe(24 * 60 * 60 * 1000);
		expect(within.onDisk()?.[0]?.since, "at the day").toBe(since);
		expect(past.onDisk("sess-2")?.[0]?.since, "past it").toBe(
			start(SAME_ASK_FOR_MS + 1).toISOString(),
		);
	});

	it("is a new ask where the clock reads before it was taken back", () => {
		const { wants, onDisk } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		const early = sinceTaken(-1);

		wants.say("question", ASK, early);

		expect(onDisk()?.[0]?.since).toBe(early.toISOString());
	});

	// Only a written file or a clock that moved reaches it: raised
	// from a time ahead, the ask would be newer than anything he did.
	it("is a new ask where its first start reads ahead of the clock", () => {
		const ahead = new Date(LATER.getTime() + 60 * 60 * 1000).toISOString();
		writeFileSync(
			join(dir, "sess-1.json"),
			JSON.stringify({
				wants: [],
				taken: { said: ASK, since: ahead, at: TOOK.toISOString() },
			}),
		);
		const { wants, onDisk, again } = kept();

		wants.say("question", AGAIN, LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
		expect(again).toEqual([]);
	});

	it("remembers no reply that only answered them unseen", () => {
		const { wants, onDisk, remembered } = kept();
		wants.sayAnswered("Answered you: it is green.", "It is green.");
		const answered = onDisk()?.[0]?.since;
		wants.takeBack("question");
		const taken = remembered();

		wants.say("question", "Answered you: it is green.", new Date());

		expect(answered, "the answer stood").toBeDefined();
		expect(taken).toBeUndefined();
		expect(onDisk()?.[0]?.since).not.toBe(answered);
	});

	it("takes the same words for the one ask, their case and marks aside", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Deploy tonight?", AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "deploy -- tonight", LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("takes an ask that says nothing in letters or digits for no ask said before", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "?!", AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "?!", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes two asks that part only past their opening for the one", () => {
		const { wants, onDisk } = kept();
		wants.say("question", `${ASK} Or wait for tonight's release?`, AT);
		wants.takeBack("question", TOOK);

		wants.say("question", `${ASK} Or hold it until the morning?`, LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	// The day it was written for, by its counts: twenty-one words and
	// twenty-four, the first thirteen the same, thirteen shared.
	it("takes the two asks of 12 December for the one, by their counts", () => {
		const opening =
			"one two three four five six seven eight nine ten eleven twelve thirteen";
		const first = `${opening} a1 a2 a3 a4 a5 a6 a7 a8`;
		const second = `${opening} b1 b2 b3 b4 b5 b6 b7 b8 b9 b10 b11`;
		const { wants, onDisk } = kept();
		wants.say("question", first, AT);
		wants.takeBack("question", TOOK);

		wants.say("question", second, LATER);

		expect(onDisk()?.[0]?.since).toBe(since);
	});

	it("takes two asks that open with one long formula and go on to ask different things for two", () => {
		const formula = "Before I go on with the release train for tonight,";
		const { wants, onDisk } = kept();
		wants.say(
			"question",
			`${formula} shall I merge the footer head, which changes the presence file and the status line, or leave it for the morning?`,
			AT,
		);
		wants.takeBack("question", TOOK);

		wants.say(
			"question",
			`${formula} which of your three machines takes the new image first, and who restarts its hosts once every conversation there has parked?`,
			LATER,
		);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes a short ask and a long one that only opens with it for two", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Shall I merge the footer head?", AT);
		wants.takeBack("question", TOOK);

		wants.say(
			"question",
			"Shall I merge the footer head and then also cut the release, lay it on every room and restart each host tonight?",
			LATER,
		);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes two asks that only begin with the same words for two", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Merge it?", AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "Merge it now, shall I?", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes a short ask and one a word longer for two, though most words are shared", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Merge it?", AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "Merge it now?", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes the whole of a shorter ask for an opening only at whole words", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Shall I merge the foot", AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "Shall I merge the footer head?", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	it("takes two asks that part within their opening for two", () => {
		const { wants, onDisk } = kept();
		wants.say("question", "Shall I merge the footer head tonight?", AT);
		wants.takeBack("question", TOOK);

		wants.say("question", "Shall I merge the ledger head tonight?", LATER);

		expect(onDisk()?.[0]?.since).toBe(LATER.toISOString());
	});

	// A background conversation parks five minutes idle, and the
	// process that wakes it holds nothing in memory: on 12 December the
	// two asks were twelve minutes apart.
	it("remembers it for the process that wakes the session after a park, and for no other session", () => {
		const first = kept({ session: "sess-1" });
		first.wants.say("question", ASK, AT);
		first.wants.takeBack("question", TOOK);

		const woken = kept({ session: "sess-1" });
		woken.wants.say("question", AGAIN, LATER);
		expect(woken.onDisk()?.[0]?.since, "the process after").toBe(since);
		expect(woken.remembered(), "asked again, it is forgotten").toBeUndefined();

		woken.wants.takeBack("question", sinceTaken(15 * 60 * 1000));
		const other = kept({ session: "sess-2" });
		other.wants.say("question", AGAIN, sinceTaken(16 * 60 * 1000));
		expect(other.onDisk("sess-2")?.[0]?.since, "another session").toBe(
			sinceTaken(16 * 60 * 1000).toISOString(),
		);
	});

	it("says when what stands was last raised: asked again, then, and not when it first stood", () => {
		const { wants } = kept();
		expect(wants.raised("question"), "nothing stands").toBeUndefined();
		wants.say("question", ASK, AT);
		const first = wants.raised("question");
		wants.takeBack("question", TOOK);
		const gone = wants.raised("question");

		wants.say("question", AGAIN, LATER);
		const again = wants.raised("question");
		wants.say("question", AGAIN, sinceTaken(30 * 60 * 1000));

		expect(first).toBe(AT.getTime());
		expect(gone).toBeUndefined();
		expect(again).toBe(LATER.getTime());
		expect(wants.raised("question"), "said again as it stands").toBe(
			LATER.getTime(),
		);
		expect(wants.standing("question")?.since).toBe(since);
	});

	it("says a new ask was raised when it began, whatever was asked again before it", () => {
		const { wants } = kept();
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		wants.say("question", AGAIN, LATER);
		wants.settle("question");
		const next = sinceTaken(40 * 60 * 1000);

		wants.say("question", "Which of the two rooms?", next);

		expect(wants.raised("question")).toBe(next.getTime());
	});

	it("takes no ask for asked again while a question already stands", () => {
		writeFileSync(
			join(dir, "sess-1.json"),
			JSON.stringify({
				wants: [{ kind: "question", said: "Which room?", since }],
				taken: { said: ASK, since, at: TOOK.toISOString() },
			}),
		);
		const { wants, said, again } = kept();

		wants.say("question", AGAIN, LATER);

		expect(said).toEqual([["question", AGAIN, LATER.toISOString(), undefined]]);
		expect(again).toEqual([]);
	});

	it("remembers nothing of the session before where the next one's file can't be read", () => {
		const named = { session: "sess-1" };
		let taken: unknown;
		const wants = keptWants(
			{ say: () => {}, settle: () => {} },
			{
				session: () => named.session,
				load: (session) => {
					if (session === "sess-2") throw new Error("unread");
					return [];
				},
				taken: () => undefined,
				save: (_session, _all, kept) => {
					taken = kept;
				},
			},
		);
		wants.say("question", ASK, AT);
		wants.takeBack("question", TOOK);
		named.session = "sess-2";

		wants.say("question", AGAIN, LATER);

		expect(wants.standing("question")?.since).toBe(LATER.toISOString());
		expect(taken).toBeUndefined();
	});

	it("takes what its file remembers only where it reads as an ask taken back", () => {
		const entry = { kind: "question", said: ASK, since };
		const write = (taken: unknown) =>
			writeFileSync(
				join(dir, "sess-1.json"),
				JSON.stringify({ wants: [], taken }),
			);
		const asks = () => {
			const { wants, onDisk } = kept();
			wants.say("question", ASK, LATER);
			const dated = onDisk()?.[0]?.since;
			wants.settle("question");
			return dated;
		};

		write({ said: ASK, since, at: TOOK.toISOString() });
		const read = asks();
		const unread = [
			"taken back",
			entry,
			{ said: ASK, since },
			{ said: ASK, since: "then", at: TOOK.toISOString() },
			{ said: ASK, since, at: 7 },
			{ said: "", since, at: TOOK.toISOString() },
			{ said: 7, since, at: TOOK.toISOString() },
		].map((taken) => {
			write(taken);
			return asks();
		});

		expect(read).toBe(since);
		expect(unread).toEqual(unread.map(() => LATER.toISOString()));
	});
});
