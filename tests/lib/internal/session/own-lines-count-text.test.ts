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

const FROM = NOON - HOUR;
const TO = NOON + HOUR;

/** A session said some lines around noon. */
function session(given: Partial<OwnLinesOfSession> = {}): OwnLinesOfSession {
	return {
		session: "019a0000-0000-7000-8000-0000abcd1234",
		address: "ABCD12",
		machine: "saturn",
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
		started: sessions.reduce((sum, each) => sum + each.started, 0),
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
			`Between ${at(FROM)} and ${at(TO)} the person said 3 lines to 2 sessions on this machine.`,
			`- ABCD12 on QEST-20261204-ABC123 (saturn): 2 lines, first ${at(NOON)}, last ${at(NOON + 2 * MINUTE)}`,
			`- DCBA43 on no quest (saturn): 1 line, at ${at(NOON + MINUTE)}`,
			`The record here runs from ${at(NOON - 24 * HOUR)} to ${at(NOON + 2 * MINUTE)}.`,
			"No word of any line is read out. A line said at another machine is in that machine's record alone.",
		]);
	});

	it("says one line to one session as one", () => {
		const text = ownLinesCountedText(
			counted([session({ said: 1, last: at(NOON) })]),
			FROM,
			TO,
		);

		expect(text).toContain(
			"the person said 1 line to 1 session on this machine.",
		);
	});

	it("says that no line was said, and the span the record covers", () => {
		const text = ownLinesCountedText(counted([]), FROM, TO);

		expect(text.split("\n").slice(0, 2)).toEqual([
			`Between ${at(FROM)} and ${at(TO)} the person said no line to any session on this machine.`,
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

	it("tells apart the lines handed to a pi as it started, which nobody typed", () => {
		const text = ownLinesCountedText(
			counted([
				session({ started: 1 }),
				session({
					session: "019a0000-0000-7000-8000-0000dcba4321",
					address: "DCBA43",
					said: 0,
					started: 2,
				}),
			]),
			FROM,
			TO,
		);

		expect(text).toContain(
			"the person said 2 lines to 1 session on this machine.",
		);
		expect(text).toContain(
			"3 more lines were handed to a pi as it started, which nobody at the machine typed: 1 to ABCD12, 2 to DCBA43.",
		);
		expect(text).not.toContain("- DCBA43 on");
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

		expect(text).toContain(
			"2 lines in the files read name no time, session or machine as the record writes one, and are not counted.",
		);
		expect(text).toContain(
			"Not read: 2026-12-11 is a link; 2026-12-10 is too large to read whole.",
		);
	});
});
