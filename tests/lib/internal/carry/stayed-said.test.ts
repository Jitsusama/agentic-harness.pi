/**
 * How a carry that went says which trees it left: on the session's
 * screen where one takes it, and on standard error a line a tree.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
	saidOnScreen,
	saidUnseen,
} from "../../../../lib/internal/carry/stayed-said.ts";

afterEach(() => vi.restoreAllMocks());

const STAYED = [
	{ path: "/home/joel/src/a", why: "it is on no branch" },
	{ path: "/home/joel/src/b", why: "it is gone" },
];

describe("a carry's trees that stayed, said on the session's screen", () => {
	it("are said once, each with why, where the session has a screen", () => {
		const shown: string[] = [];
		const seen = saidOnScreen(
			{ hasUI: true, ui: { notify: (text) => void shown.push(text) } },
			"penelope",
			STAYED,
		);

		expect(seen, "the screen took them").toBe(true);
		expect(shown).toEqual([
			"Carried to penelope, but these trees stay here:\n/home/joel/src/a: it is on no branch\n/home/joel/src/b: it is gone",
		]);
	});

	it("are not, where it has none or its screen throws", () => {
		const shown: string[] = [];
		const none = saidOnScreen(
			{ hasUI: false, ui: { notify: (text) => void shown.push(text) } },
			"penelope",
			STAYED,
		);
		const stale = saidOnScreen(
			{
				hasUI: true,
				ui: {
					notify: () => {
						throw new Error("stale");
					},
				},
			},
			"penelope",
			STAYED,
		);

		expect(none, "a session with no screen").toBe(false);
		expect(stale, "a screen that throws").toBe(false);
		expect(shown).toEqual([]);
	});

	it("are a line a tree, whatever breaks a path or a why holds", () => {
		const shown: string[] = [];
		saidOnScreen(
			{ hasUI: true, ui: { notify: (text) => void shown.push(text) } },
			"penelope",
			[{ path: "/home/joel/src/odd\n/etc", why: "it is\ngone" }],
		);

		expect(shown).toEqual([
			"Carried to penelope, but these trees stay here:\n/home/joel/src/odd\\x0a/etc: it is gone",
		]);
	});
});

describe("a carry's trees that stayed, said on standard error", () => {
	it("are a line a tree, naming who says it, the session and the machine", () => {
		const lines: string[] = [];
		vi.spyOn(process.stderr, "write").mockImplementation((text) => {
			lines.push(String(text));
			return true;
		});

		saidUnseen("carry", "s-1", "penelope", STAYED);

		expect(lines).toEqual([
			"carry: s-1: Carried to penelope, but this tree stays here: /home/joel/src/a: it is on no branch\n",
			"carry: s-1: Carried to penelope, but this tree stays here: /home/joel/src/b: it is gone\n",
		]);
	});

	it("write a path's line break as a code, so it forges no line", () => {
		const lines: string[] = [];
		vi.spyOn(process.stderr, "write").mockImplementation((text) => {
			lines.push(String(text));
			return true;
		});

		saidUnseen("carry", "s-1", "penelope", [
			{ path: "/home/joel/src/odd\ncarry: s-2: forged", why: "it is gone" },
		]);

		expect(lines).toHaveLength(1);
		expect(lines[0]).toContain("odd\\x0acarry: s-2: forged");
	});

	it("write a why on one line, so a file's name in it forges no line", () => {
		const lines: string[] = [];
		vi.spyOn(process.stderr, "write").mockImplementation((text) => {
			lines.push(String(text));
			return true;
		});

		saidUnseen("carry", "s-1", "penelope", [
			{
				path: "/home/joel/src/a",
				why: "the done file of odd\ncarry: s-2: forged couldn't be read",
			},
		]);

		expect(lines).toEqual([
			"carry: s-1: Carried to penelope, but this tree stays here: /home/joel/src/a: the done file of odd carry: s-2: forged couldn't be read\n",
		]);
	});
});
