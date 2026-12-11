/**
 * Wants: what a peer waits on its person for, read from outside and
 * told longest first.
 */
import { describe, expect, it } from "vitest";
import {
	ASKED_CHARS,
	SAID_CHARS,
} from "../../../lib/internal/session/wants.ts";
import {
	longestStanding,
	shownFirst,
	wantFrom,
	wantId,
	wantsThePerson,
} from "../../../lib/mesh/want.ts";

describe("a want", () => {
	it("reads from outside as one line no longer than it keeps", () => {
		expect(
			wantFrom({
				kind: "question",
				since: "2026-10-22T08:00:00Z",
				said: "Which\n  launcher?",
			}),
		).toEqual({
			id: "question@2026-10-22T08:00:00.000Z",
			kind: "question",
			since: "2026-10-22T08:00:00.000Z",
			said: "Which launcher?",
		});
		const long = wantFrom({
			kind: "blocked",
			since: "2026-10-22T08:00:00Z",
			said: "x".repeat(SAID_CHARS + 1),
		});
		expect(long?.said).toHaveLength(SAID_CHARS);
		expect(long?.said).toMatch(/\u2026$/);
	});

	it("reads that it is a held call only where that is said plainly", () => {
		const since = "2026-10-22T08:00:00Z";
		const read = (held: unknown) =>
			wantFrom({ kind: "approval", since, said: "Holds a call", held });

		expect(read(true)).toMatchObject({ held: true });
		for (const other of [false, "true", 1, null, undefined, {}]) {
			expect(read(other), String(other)).not.toHaveProperty("held");
		}
	});

	// 11 December: a reply to a line the person typed, ended after they
	// had left the session, rang their bell as an ask does; nothing in
	// the want said it asked only to be read.
	it("reads that it is an answer to be read only where that is said plainly", () => {
		const since = "2026-12-11T02:49:26Z";
		const read = (answer: unknown) =>
			wantFrom({ kind: "question", since, said: "Answered you: yes", answer });

		expect(read(true)).toMatchObject({ answer: true });
		for (const other of [false, "true", 1, null, undefined, {}]) {
			expect(read(other), String(other)).not.toHaveProperty("answer");
		}
	});

	it("reads its whole ask from outside, held as the session holds it", () => {
		const since = "2026-10-22T08:00:00Z";
		const read = (asked: unknown) =>
			wantFrom({ kind: "question", since, said: "Go on?", asked });

		// An unseen character reads as a space; the spaces an ask has stay.
		expect(read("First.\n\n\nGo\u001bon?")?.asked).toBe("First.\n\nGo on?");
		expect(read(`${"x".repeat(ASKED_CHARS - 4)}\nGo?`)?.asked).toHaveLength(
			ASKED_CHARS,
		);
		expect(
			read("x".repeat(ASKED_CHARS + 1)),
			"one longer than any harness writes",
		).not.toHaveProperty("asked");
		expect(read("Go on?"), "one that says no more").not.toHaveProperty("asked");
		expect(read(7), "one that is no text").not.toHaveProperty("asked");
		expect(read(undefined), "an older harness's").not.toHaveProperty("asked");
	});

	it("keeps its id as what it says changes", () => {
		// The launcher keys its notice by the id: keyed by the words, each new
		// count of calls held posted the notice and its sound again.
		const since = "2026-10-22T08:00:00Z";
		const one = wantFrom({ kind: "approval", since, said: "Holds a call" });
		const three = wantFrom({ kind: "approval", since, said: "Holds 3 calls" });

		expect(three?.id).toBe(one?.id);
		expect(
			wantFrom({ kind: "question", since, said: "Holds a call" })?.id,
		).not.toBe(one?.id);
	});

	it("is nothing without a kind it knows, a time, or what was said", () => {
		const since = "2026-10-22T08:00:00Z";
		expect(wantFrom({ kind: "lunch", since, said: "hi" })).toBeUndefined();
		expect(
			wantFrom({ kind: "question", since: "soon", said: "hi" }),
		).toBeUndefined();
		expect(wantFrom({ kind: "question", since, said: null })).toBeUndefined();
		// mesh_wait's items are no want: Needs You reads them from their file.
		expect(wantFrom({ kind: "action", since, said: "Log in" })).toBeUndefined();
		expect(wantFrom("question")).toBeUndefined();
	});

	it("keeps an ask's choices it can read, and drops ones it can't", () => {
		const since = "2026-10-22T08:00:00Z";
		const ask = {
			choices: [{ value: "keep", label: "Keep it", description: "As is" }],
			recommended: "keep",
			allowOther: false,
		};

		expect(
			wantFrom({ kind: "question", since, said: "Keep?", ask })?.ask,
			"the choices read whole",
		).toEqual(ask);
		const bad = wantFrom({
			kind: "question",
			since,
			said: "Keep?",
			ask: { choices: [{ value: 3, label: "Keep it" }] },
		});
		expect(bad, "the want still reads").toBeDefined();
		expect(bad, "without choices it can't offer").not.toHaveProperty("ask");
	});

	it("tells the one standing longest", () => {
		const at = (since: string) => ({
			id: wantId("question", since),
			kind: "question" as const,
			since,
			said: since,
		});

		expect(
			longestStanding([
				at("2026-10-22T08:00:00.000Z"),
				at("2026-10-22T07:00:00.000Z"),
				at("2026-10-22T09:00:00.000Z"),
			])?.since,
		).toBe("2026-10-22T07:00:00.000Z");
		expect(longestStanding([])).toBeUndefined();
	});

	// A launcher takes a session whose one want only shows something as
	// wanting nothing, so such a want must never be the one said while
	// another asks: a look raised before a question hid the question.
	it("says first the one that asks, though one that only shows stood longer", () => {
		const look = {
			id: wantId("approval", "2026-10-22T07:00:00.000Z"),
			kind: "approval" as const,
			since: "2026-10-22T07:00:00.000Z",
			said: "Look: the page",
			ask: { choices: [{ value: "seen", label: "Just See" }] },
		};
		const older = { ...look, since: "2026-10-22T06:00:00.000Z" };
		const question = {
			id: wantId("question", "2026-10-22T08:00:00.000Z"),
			kind: "question" as const,
			since: "2026-10-22T08:00:00.000Z",
			said: "Which launcher?",
		};
		const blocked = {
			id: wantId("blocked", "2026-10-22T09:00:00.000Z"),
			kind: "blocked" as const,
			since: "2026-10-22T09:00:00.000Z",
			said: "No disk left",
		};

		expect(shownFirst([look, blocked, question])).toBe(question);
		// Only an approval is read so: a question with that one choice asks.
		const seenQuestion = { ...question, ask: look.ask };
		expect(
			shownFirst([older, seenQuestion]),
			"a question offering only that",
		).toBe(seenQuestion);
		expect(shownFirst([look, older]), "none asks").toBe(older);
		expect(shownFirst([question, blocked])).toBe(question);
		expect(shownFirst([])).toBeUndefined();
	});

	// A launcher leaves a held call be, so said first it would hide a
	// want raised after it that somebody can answer now.
	it("says first one somebody can answer, though a held call stood longer", () => {
		const held = {
			id: wantId("approval", "2026-10-22T06:00:00.000Z"),
			kind: "approval" as const,
			since: "2026-10-22T06:00:00.000Z",
			said: "Holds a call for you: Open PR #1",
			held: true as const,
		};
		const look = {
			id: wantId("approval", "2026-10-22T05:00:00.000Z"),
			kind: "approval" as const,
			since: "2026-10-22T05:00:00.000Z",
			said: "Look: the page",
			ask: { choices: [{ value: "seen", label: "Just See" }] },
		};
		const blocked = {
			id: wantId("blocked", "2026-10-22T09:00:00.000Z"),
			kind: "blocked" as const,
			since: "2026-10-22T09:00:00.000Z",
			said: "No disk left",
		};

		expect(shownFirst([held, blocked])).toBe(blocked);
		expect(shownFirst([look, held, blocked])).toBe(blocked);
		expect(shownFirst([look, held]), "a held call over a look").toBe(held);
		expect(shownFirst([held]), "only it stands").toBe(held);
	});

	// Its council: an answer to be read asks nothing somebody can
	// answer, so said first it would have a session's one want sound
	// softer while a gate or a block raised after it waited behind.
	it("says first one that asks, though an answer to be read stood longer", () => {
		const answer = {
			id: wantId("question", "2026-12-11T02:49:00.000Z"),
			kind: "question" as const,
			since: "2026-12-11T02:49:00.000Z",
			said: "Answered you: green.",
			answer: true as const,
		};
		const approval = {
			id: wantId("approval", "2026-12-11T02:55:00.000Z"),
			kind: "approval" as const,
			since: "2026-12-11T02:55:00.000Z",
			said: "Open PR #1",
		};
		const held = { ...approval, held: true as const };
		const look = {
			id: wantId("approval", "2026-12-11T02:40:00.000Z"),
			kind: "approval" as const,
			since: "2026-12-11T02:40:00.000Z",
			said: "Look: the page",
			ask: { choices: [{ value: "seen", label: "Just See" }] },
		};

		expect(shownFirst([answer, approval])).toBe(approval);
		expect(shownFirst([answer, held]), "over a held call").toBe(answer);
		expect(shownFirst([look, answer]), "over a look").toBe(answer);
		expect(shownFirst([answer]), "only it stands").toBe(answer);
	});

	it("is a secret ask sent home when read from outside, and never the person's to see as a want", () => {
		const read = wantFrom({
			kind: "secret-ask",
			since: "2026-10-22T08:00:00Z",
			said: "Secret ask: op://Work/Registry/token for curl example.com",
			asked: '{"kind":"secret-ask"}',
		});

		expect(read).toMatchObject({
			id: "secret-ask@2026-10-22T08:00:00.000Z",
			kind: "secret-ask",
			asked: '{"kind":"secret-ask"}',
		});
		expect(wantsThePerson("secret-ask"), "a secret ask").toBe(false);
		expect(wantsThePerson("approval"), "an approval").toBe(true);
	});

	// Joel, 10 December: "a single cell funnel" is against the plan. A
	// session another orchestrates kept its question for that cell, and
	// the person saw it only when that cell passed it on.
	it("says a question is the person's to see, whoever carries the session", () => {
		expect(wantsThePerson("question"), "a question").toBe(true);
	});
});
