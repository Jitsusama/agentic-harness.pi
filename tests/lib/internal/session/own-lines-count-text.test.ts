/**
 * The count of the person's lines, as a session that asked reads it:
 * how many and to whom, the record's own span, and what was not read.
 */

import { describe, expect, it } from "vitest";
import type {
	OwnLinesCounted,
	OwnLinesOfSession,
} from "../../../../lib/internal/session/own-lines-count.ts";
import { ownLinesCountedText } from "../../../../lib/internal/session/own-lines-count-text.ts";

/** Noon on a Friday, UTC. */
const NOON = Date.UTC(2026, 11, 11, 12);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const at = (ms: number) => new Date(ms).toISOString();

/** What every answer ends on: whose record this is, and whose it is not. */
const CLOSING =
	"No word of any line is read out. This is the record of this machine and of this session's realm: a line said at another machine, or to a session of another realm, is in that one's record alone.";

const FROM = NOON - HOUR;
const TO = NOON + HOUR;

/** A session said some lines around noon. */
function session(given: Partial<OwnLinesOfSession> = {}): OwnLinesOfSession {
	return {
		session: "019a0000-0000-7000-8000-0000abcd1234",
		address: "ABCD12",
		said: 2,
		started: 0,
		first: at(NOON),
		last: at(NOON + 2 * MINUTE),
		...given,
	};
}

/** A count over `sessions`, of a record that covers the span. */
function counted(
	sessions: OwnLinesOfSession[],
	given: Partial<OwnLinesCounted> = {},
): OwnLinesCounted {
	return {
		said: sessions.reduce((sum, each) => sum + each.said, 0),
		saidTo: sessions.length,
		started: sessions.reduce((sum, each) => sum + each.started, 0),
		startedIn: sessions.filter((each) => each.started > 0).length,
		sessions,
		recordFirst: at(NOON - 24 * HOUR),
		recordLast: at(NOON + 2 * MINUTE),
		unread: 0,
		passedOver: [],
		...given,
	};
}

describe("the count of the person's lines, in words", () => {
	it("says how many lines went to how many sessions, each by address, quest and times", () => {
		const text = ownLinesCountedText(
			counted([
				session({ quest: "QEST-20261204-ABC123" }),
				session({
					session: "019a0000-0000-7000-8000-0000dcba4321",
					address: "DCBA43",
					said: 1,
					first: at(NOON + MINUTE),
					last: at(NOON + MINUTE),
				}),
			]),
			FROM,
			TO,
		);

		expect(text.split("\n")).toEqual([
			`By the record kept on this machine, between ${at(FROM)} and ${at(TO)} the person said 3 lines to 2 sessions.`,
			`- ABCD12 on QEST-20261204-ABC123: 2 lines, first ${at(NOON)}, last ${at(NOON + 2 * MINUTE)}`,
			`- DCBA43 on no quest: 1 line, at ${at(NOON + MINUTE)}`,
			`The record here runs from ${at(NOON - 24 * HOUR)} to ${at(NOON + 2 * MINUTE)}.`,
			CLOSING,
		]);
	});

	it("says one line to one session as one", () => {
		const text = ownLinesCountedText(
			counted([session({ said: 1, last: at(NOON) })]),
			FROM,
			TO,
		);

		expect(text).toContain("the person said 1 line to 1 session.");
		expect(text).toContain(`: 1 line, at ${at(NOON)}`);
	});

	it("lists the sessions it is given and counts the rest, so its length is bounded", () => {
		const text = ownLinesCountedText(
			counted([session()], { said: 9, saidTo: 4 }),
			FROM,
			TO,
		);

		expect(text).toContain("the person said 9 lines to 4 sessions.");
		expect(text).toContain(
			"The other 3 sessions, said 7 lines between them, are not listed: a shorter span lists them.",
		);
	});

	it("says one session not listed as one", () => {
		const text = ownLinesCountedText(
			counted([session()], { said: 3, saidTo: 2 }),
			FROM,
			TO,
		);

		expect(text).toContain(
			"The other session, said 1 line, is not listed: a shorter span lists it.",
		);
	});

	it("says that no line was said, and the span the record covers", () => {
		const text = ownLinesCountedText(counted([]), FROM, TO);

		expect(text.split("\n").slice(0, 2)).toEqual([
			`By the record kept on this machine, between ${at(FROM)} and ${at(TO)} the person said no line to any session.`,
			`The record here runs from ${at(NOON - 24 * HOUR)} to ${at(NOON + 2 * MINUTE)}.`,
		]);
	});

	it("says a record that holds no line tells nothing of the span", () => {
		const text = ownLinesCountedText(
			counted([], { recordFirst: undefined, recordLast: undefined }),
			FROM,
			TO,
		);

		expect(text).toContain(
			"The record here holds no line at all, so this tells nothing of whether they were at this machine.",
		);
		expect(text).not.toContain("runs from");
	});

	it("says lines before the record began are not known, where it began inside the span", () => {
		const text = ownLinesCountedText(
			counted([session()], { recordFirst: at(NOON) }),
			FROM,
			TO,
		);

		expect(text).toContain(
			`The record here runs from ${at(NOON)} to ${at(NOON + 2 * MINUTE)}. It begins after the span does, so a line said before it is not known.`,
		);
	});

	it("tells apart the lines handed to a pi as it started, and never says who typed them", () => {
		const text = ownLinesCountedText(
			counted([session({ started: 1 })], { started: 3, startedIn: 2 }),
			FROM,
			TO,
		);

		expect(text).toContain("the person said 2 lines to 1 session.");
		expect(text).toContain(
			`- ABCD12 on no quest: 2 lines, first ${at(NOON)}, last ${at(NOON + 2 * MINUTE)}, and 1 handed to it as it started`,
		);
		// A start's words are a script's, a reopen's or the person's own.
		expect(text).toContain(
			"3 lines were handed to 2 sessions as they started, on a command line by a script, a reopen or a hand: counted apart, since which is not known.",
		);
		expect(text).not.toContain("nobody");
	});

	it("says a span where only a start's line fell as no line said, and one handed", () => {
		const text = ownLinesCountedText(
			counted([], { started: 1, startedIn: 1 }),
			FROM,
			TO,
		);

		expect(text).toContain("the person said no line to any session.");
		expect(text).toContain(
			"1 line was handed to 1 session as it started, on a command line by a script, a reopen or a hand: counted apart, since which is not known.",
		);
	});

	it("says what was not counted: lines that can't be read and files passed over", () => {
		const text = ownLinesCountedText(
			counted([session()], {
				unread: 2,
				passedOver: [
					"2026-12-11 is a link",
					"2026-12-10 is too large to read whole",
				],
			}),
			FROM,
			TO,
		);

		// The first line is all a person's row shows of an answer.
		expect(text.split("\n")[0]).toBe(
			`By the record kept on this machine, between ${at(FROM)} and ${at(TO)} the person said 2 lines to 1 session. Some of the record was not read, as said below.`,
		);
		expect(text).toContain(
			"2 lines in the files read name no time or session as the record writes one, and are not counted.",
		);
		expect(text).toContain(
			"Not read: 2026-12-11 is a link; 2026-12-10 is too large to read whole.",
		);
	});

	it("says one line that can't be read as one", () => {
		const text = ownLinesCountedText(counted([], { unread: 1 }), FROM, TO);

		expect(text).toContain(
			"the person said no line to any session. Some of the record was not read, as said below.",
		);
		expect(text).toContain(
			"1 line in the files read names no time or session as the record writes one, and is not counted.",
		);
	});
});
