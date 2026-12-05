/**
 * The strip a presence holds: what a session says of its three lines,
 * and what a reader takes of one from a presence's file.
 */

import { describe, expect, it } from "vitest";
import { stripSaid, stripToSay } from "../../../lib/mesh/presence-strip.ts";

const noon = Date.parse("2026-12-05T17:00:00.000Z");

describe("the strip a session's presence says", () => {
	it("holds each line that stands with its time in UTC", () => {
		expect(
			stripToSay({
				landed: { text: "the fence fix", at: noon },
				waitingOn: { text: "a check run", at: noon + 90_000 },
			}),
		).toEqual({
			landed: { text: "the fence fix", at: "2026-12-05T17:00:00.000Z" },
			waitingOn: { text: "a check run", at: "2026-12-05T17:01:30.000Z" },
		});
	});

	it("says none where no line stands", () => {
		expect(stripToSay({})).toBeUndefined();
		expect(stripToSay({ now: { text: " \n ", at: noon } })).toBeUndefined();
	});

	it("holds a line to one line of bounded length", () => {
		const long = "a".repeat(250);

		const said = stripToSay({
			now: { text: "the strip\nand\tits lines", at: noon },
			landed: { text: long, at: noon },
		});

		expect(said?.now?.text).toBe("the strip and its lines");
		// Two hundred characters, and the mark of a cut.
		expect(said?.landed?.text).toBe(`${"a".repeat(200)}...`);
	});

	// A presence is read by every peer and crosses a link whole, so a
	// credential a line quoted goes no further than the session's log.
	it("scrubs a credential a line quotes", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;

		const said = stripToSay({
			waitingOn: { text: `a new token for ${token} to retry`, at: noon },
		});

		expect(said?.waitingOn?.text).toMatch(/^a new token for .+ to retry$/);
		expect(JSON.stringify(said)).not.toContain(token);
	});

	it("leaves out a line whose time is no date", () => {
		expect(
			stripToSay({
				landed: { text: "the fence fix", at: 8.64e15 + 1 },
				now: { text: "the strip", at: Number.NaN },
				waitingOn: { text: "a check run", at: noon },
			}),
		).toEqual({
			waitingOn: { text: "a check run", at: "2026-12-05T17:00:00.000Z" },
		});
	});
});

describe("the strip read from a presence's file", () => {
	it("takes each line that reads as one, its time written the one way", () => {
		expect(
			stripSaid({
				landed: { text: "the fence fix", at: "2026-12-05T12:00:00-05:00" },
				now: { text: "the strip", at: "2026-12-05T17:05:00.000Z" },
			}),
		).toEqual({
			strip: {
				landed: { text: "the fence fix", at: "2026-12-05T17:00:00.000Z" },
				now: { text: "the strip", at: "2026-12-05T17:05:00.000Z" },
			},
		});
	});

	it("leaves out what is no line, and says no strip where none is left", () => {
		const at = "2026-12-05T17:00:00.000Z";

		expect(
			stripSaid({
				landed: "the fence fix",
				now: { text: "the strip", at: "a while ago" },
				waitingOn: { text: "a check run", at, by: "somebody" },
				later: { text: "no line of the strip", at },
			}),
		).toEqual({ strip: { waitingOn: { text: "a check run", at } } });
		expect(stripSaid({ now: { text: "", at } })).toEqual({});
		expect(stripSaid({ now: { text: 7, at } })).toEqual({});
		expect(stripSaid({ now: { text: "the strip", at: noon } })).toEqual({});
		expect(
			stripSaid({ now: { text: "the strip", at: "2026-12-05T17:00:00" } }),
		).toEqual({});
		expect(stripSaid("the strip")).toEqual({});
		expect(stripSaid(undefined)).toEqual({});
	});

	it("holds another machine's words to one line of bounded length", () => {
		const at = "2026-12-05T17:00:00.000Z";

		const read = stripSaid({
			now: { text: `the strip\u001b[31m\n${"b".repeat(250)}`, at },
		});

		expect(read.strip?.now?.text).toMatch(/^the strip \[31m b+\.\.\.$/);
		expect([...(read.strip?.now?.text ?? "")]).toHaveLength(203);
	});
});
