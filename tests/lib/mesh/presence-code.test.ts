/**
 * What code a session runs, as a presence holds it: one line each, cut
 * and with no secret, its time an ISO time, and read back from disk
 * only where it reads as said.
 */

import { describe, expect, it } from "vitest";
import {
	CODE_CHARS,
	codeSaid,
	codeToSay,
} from "../../../lib/mesh/presence-code.ts";

const noon = Date.parse("2026-12-07T17:00:00.000Z");
const since = "2026-12-07T17:00:00.000Z";

describe("what code a session runs, as its presence says it", () => {
	it("says what it runs, whether it follows, why and since when", () => {
		expect(codeToSay({ runs: "aaaa", at: noon })).toEqual({
			runs: "aaaa",
			since,
		});
		expect(
			codeToSay({
				runs: "aaaa",
				follow: "cannot",
				why: "its extension links moved (the-proxy)",
				at: noon,
			}),
		).toEqual({
			runs: "aaaa",
			follow: "cannot",
			why: "its extension links moved (the-proxy)",
			since,
		});
	});

	it("says when its runtime loaded beside since when it has stood so", () => {
		expect(
			codeToSay({
				runs: "aaaa",
				follow: "following",
				at: noon,
				loaded: noon - 68_800,
			}),
		).toEqual({
			runs: "aaaa",
			follow: "following",
			since,
			loaded: "2026-12-07T16:58:51.200Z",
		});
	});

	it.each([
		["past the furthest date", 9e15],
		["in a year of more than four digits", 3e14],
		["before the year 0000", -7e13],
		["not a number", Number.NaN],
	])("leaves out a load %s, and says the rest", (_which, loaded) => {
		expect(codeToSay({ runs: "aaaa", at: noon, loaded })).toEqual({
			runs: "aaaa",
			since,
		});
	});

	it.each([
		["past the furthest date", 9e15],
		["in a year of more than four digits", 3e14],
		["before the year 0000", -7e13],
		["not a number", Number.NaN],
	])("says nothing of code whose time is %s", (_which, at) => {
		expect(codeToSay({ runs: "aaaa", at })).toBeUndefined();
	});

	it("reads a load back from disk, and leaves out one that is no time", () => {
		expect(
			codeSaid({
				runs: "aaaa",
				since,
				loaded: "2026-12-07T11:58:51.200-05:00",
			}),
		).toEqual({
			code: { runs: "aaaa", since, loaded: "2026-12-07T16:58:51.200Z" },
		});
		expect(codeSaid({ runs: "aaaa", since, loaded: "this morning" })).toEqual({
			code: { runs: "aaaa", since },
		});
		expect(codeSaid({ runs: "aaaa", since, loaded: 7 })).toEqual({
			code: { runs: "aaaa", since },
		});
	});

	it("holds each of its words to one line of a presence's length, secrets out of sight", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;

		const said = codeToSay({
			runs: `aaaa\n${"b".repeat(CODE_CHARS * 2)}`,
			follow: "waiting",
			why: `its holder said\nno, with ${token} ${"c".repeat(CODE_CHARS * 2)}`,
			at: noon,
		});

		// Two hundred characters, and the mark of a cut.
		expect(said?.runs).toBe(`aaaa ${"b".repeat(CODE_CHARS - 5)}...`);
		expect(said?.why).toMatch(/^its holder said no, with .+ c+\.\.\.$/);
		expect([...(said?.why ?? "")]).toHaveLength(CODE_CHARS + 3);
		expect(JSON.stringify(said)).not.toContain(token);
	});

	it("says nothing where what runs is no words or its time is no time", () => {
		expect(codeToSay({ runs: " \n ", at: noon })).toBeUndefined();
		expect(codeToSay({ runs: "aaaa", at: 9e15 })).toBeUndefined();
		expect(
			codeToSay({ runs: "aaaa", follow: "waiting", why: " ", at: noon }),
		).toEqual({ runs: "aaaa", follow: "waiting", since });
	});

	it("is read back from disk as it was said", () => {
		expect(
			codeSaid({
				runs: "aaaa",
				follow: "waiting",
				why: "another session on this machine is reloading",
				since: "2026-12-07T12:00:00-05:00",
			}),
		).toEqual({
			code: {
				runs: "aaaa",
				follow: "waiting",
				why: "another session on this machine is reloading",
				since,
			},
		});
		expect(codeSaid({ runs: "aaaa", since })).toEqual({
			code: { runs: "aaaa", since },
		});
	});

	it("is held to one line of a presence's length as it is read from disk, secrets out of sight", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;

		const read = codeSaid({
			runs: `aaaa\n${"b".repeat(CODE_CHARS * 2)}`,
			follow: "cannot",
			why: `its holder said\nno, with ${token} ${"c".repeat(CODE_CHARS * 2)}`,
			since,
		});

		expect(read.code?.runs).toBe(`aaaa ${"b".repeat(CODE_CHARS - 5)}...`);
		expect(read.code?.why).toMatch(/^its holder said no, with .+ c+\.\.\.$/);
		expect([...(read.code?.why ?? "")]).toHaveLength(CODE_CHARS + 3);
		expect(JSON.stringify(read)).not.toContain(token);
	});

	it("reads nothing from what is no code, and leaves out what is no state or reason", () => {
		expect(codeSaid(undefined)).toEqual({});
		expect(codeSaid("aaaa")).toEqual({});
		expect(codeSaid({ runs: "", since })).toEqual({});
		expect(codeSaid({ runs: 7, since })).toEqual({});
		expect(codeSaid({ runs: "aaaa" })).toEqual({});
		expect(codeSaid({ runs: "aaaa", since: "2026-12-07T17:00:00" })).toEqual(
			{},
		);
		expect(
			codeSaid({ runs: "aaaa", follow: "sideways", why: 7, since }),
		).toEqual({ code: { runs: "aaaa", since } });
	});
});
