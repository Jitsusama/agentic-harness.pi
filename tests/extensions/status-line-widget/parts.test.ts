/**
 * The status line's fields as parts a window that frames the session
 * lays out itself: each field's words, the rank it gives way by, and
 * how often they are said.
 */

import { describe, expect, it } from "vitest";
import type { GitState } from "../../../extensions/status-line-widget/git.ts";
import {
	type Facts,
	STEPS,
	type Step,
} from "../../../extensions/status-line-widget/layout.ts";
import {
	paced,
	parts,
	RANK,
	remembering,
	SAY_EVERY_MS,
} from "../../../extensions/status-line-widget/parts.ts";
import { DEFAULT_MARKS } from "../../../extensions/status-line-widget/where.ts";

const MARKS = { ...DEFAULT_MARKS, branch: "B", thinking: "T", more: "~" };

const CLEAN: GitState = {
	workdir: "/w/src",
	branch: "jitsusama/status-line-language",
	unstaged: false,
	staged: false,
	untracked: false,
	conflicted: false,
	ahead: 0,
	behind: 0,
	op: null,
};

function facts(over: Partial<Facts> = {}): Facts {
	return {
		place: {
			lead: "",
			parts: ["settings", "modules", "neovim"],
			first: "text",
		},
		git: CLEAN,
		branch: null,
		model: "claude-opus-5-5",
		thinking: "high",
		statuses: [],
		panel: null,
		context: [
			{ role: "muted", text: "◑" },
			{ role: "muted", text: " 45.2k" },
		],
		contextShare: [
			{ role: "muted", text: "◑" },
			{ role: "muted", text: " 23%" },
		],
		rate: "∂ $0.04",
		total: "Σ $1.23",
		marks: MARKS,
		...over,
	};
}

const texts = (side: readonly { text: string }[]) =>
	side.map((part) => part.text);

describe("the line's fields as parts", () => {
	it("says each side's fields in the line's order, each with its rank", () => {
		const said = parts(
			facts({
				git: {
					...CLEAN,
					unstaged: true,
					ahead: 2,
					op: { name: "rebase", at: 2, of: 3 },
				},
				statuses: ["\u001b[32m●\u001b[0m mesh", "R claude-max 82% of 5 h"],
				panel: "\u001b[2m▁▁\u001b[0m",
			}),
		);

		expect(said.left).toEqual([
			{ text: "settings/modules/neovim", rank: RANK.place },
			{
				text: `rebase ${MARKS.complete}${MARKS.active}${MARKS.pending}`,
				rank: RANK.operation,
			},
			{ text: "opus-5-5", rank: RANK.model },
			{ text: "T high", rank: RANK.thinking },
		]);
		expect(said.right).toEqual([
			{ text: "● mesh", rank: RANK.mark },
			{ text: "R claude-max 82% of 5 h", rank: RANK.words },
			{ text: "▁▁", rank: RANK.panel },
			{ text: "◑ 45.2k ∂ $0.04", rank: RANK.meter },
			{ text: "Σ $1.23", rank: RANK.total },
			{ text: "B jitsusama/status-line-language * ↑2", rank: RANK.branch },
		]);
	});

	it("gives way in the order the line's own steps take a field away whole", () => {
		// Each step of the line that takes a whole field, and the field.
		const taken: Partial<Record<Step, keyof typeof RANK>> = {
			words: "words",
			total: "total",
			thinking: "thinking",
			model: "model",
			marks: "mark",
			panel: "panel",
			branch: "branch",
		};
		const inLineOrder = STEPS.flatMap((step) => {
			const field = taken[step];
			return field === undefined ? [] : [field];
		});
		const ranks = inLineOrder.map((field) => RANK[field]);
		const neverTaken = [RANK.operation, RANK.meter, RANK.place];

		expect(inLineOrder).toEqual([
			"words",
			"total",
			"thinking",
			"model",
			"mark",
			"panel",
			"branch",
		]);
		expect([...ranks].sort((a, b) => b - a)).toEqual(ranks);
		expect([...neverTaken].sort((a, b) => b - a)).toEqual(neverTaken);
		expect(Math.max(...neverTaken)).toBeLessThan(Math.min(...ranks));
		const all = Object.values(RANK);
		expect(new Set(all).size).toBe(all.length);
		expect(all.filter((rank) => !Number.isInteger(rank))).toEqual([]);
		expect(Math.min(...all)).toBeGreaterThanOrEqual(0);
		expect(Math.max(...all)).toBeLessThanOrEqual(255);
	});

	it("says only the fields that say something", () => {
		const said = parts(
			facts({
				git: null,
				thinking: "off",
				statuses: ["", "\u001b[0m"],
				rate: null,
				total: null,
			}),
		);

		expect(texts(said.left)).toEqual(["settings/modules/neovim", "opus-5-5"]);
		expect(texts(said.right)).toEqual(["◑ 45.2k"]);
	});

	it("says pi's own word for the branch until the engine answers", () => {
		const said = parts(facts({ git: null, branch: "main" }));

		expect(said.right.at(-1)).toEqual({ text: "B main", rank: RANK.branch });
	});

	it("says a mark that is not set as nothing, never as a gap", () => {
		const said = parts(
			facts({ marks: { ...MARKS, branch: "", thinking: "" } }),
		);

		expect(said.left.at(-1)?.text).toBe("high");
		expect(said.right.at(-1)?.text).toBe("jitsusama/status-line-language");
	});

	it("says a long place by its ends, then by its name, then by the name's own ends", () => {
		const deep = facts({
			place: {
				lead: "",
				parts: ["world", "a".repeat(30), "b".repeat(30), "harness"],
				first: "text",
			},
		});
		const long = facts({
			place: {
				lead: "",
				parts: ["w".repeat(40), "between", "harness"],
				first: "text",
			},
		});
		const longest = facts({
			place: {
				lead: "",
				parts: ["w".repeat(40), "between", `n${"x".repeat(60)}m`],
				first: "text",
			},
		});

		expect(parts(deep).left[0]?.text).toBe("world/~/harness");
		expect(parts(long).left[0]?.text).toBe("~/harness");
		const cut = parts(longest).left[0]?.text ?? "";
		expect(cut).toMatch(/^~\/nx/);
		expect(cut).toMatch(/xm$/);
		expect([...cut].length).toBeLessThanOrEqual(28);
	});

	// A reader that can't fit a part leaves it out, and the place gives
	// way last: said wide, it would push the meter out of a narrow
	// window, where pi's own line shortens the path to keep the rate.
	it("says a place no wider than leaves room for the meter in a narrow window", () => {
		const nested = facts({
			place: {
				lead: "",
				parts: ["agentic-harness.pi", "extensions", "status-line-widget"],
				first: "text",
			},
		});
		const short = facts({
			place: { lead: "", parts: ["core", "modules", "shell"], first: "text" },
		});

		expect(parts(nested).left[0]?.text).toBe("~/status-line-widget");
		expect(parts(short).left[0]?.text).toBe("core/modules/shell");
	});

	// Cut first, a credential's two ends would pass the scrub a
	// presence gives each part, which knows it only whole.
	it("says a branch or a folder named with a credential without it, before either is cut", () => {
		const token = `ghp_${"A1b2C3d4E5".repeat(4).slice(0, 36)}`;
		const said = parts(
			facts({
				git: { ...CLEAN, branch: `feature/${token}/tail` },
				place: { lead: "", parts: ["work", `${token}@host`], first: "text" },
			}),
		);
		const all = [...said.left, ...said.right]
			.map((part) => part.text)
			.join(" ");

		expect(all).not.toContain("ghp_");
		expect(all).not.toContain(token.slice(-8));
		expect(said.right.at(-1)?.text).toMatch(/^B feature\//);
	});

	it("says a long branch by its ends", () => {
		const name = `jitsusama/${"a".repeat(60)}-the-end`;

		const said = parts(facts({ git: { ...CLEAN, branch: name } }));

		const text = said.right.at(-1)?.text ?? "";
		expect(text).toMatch(/^B jitsusama\//);
		expect(text).toMatch(/-the-end$/);
		expect([...text].length).toBe(2 + 32);
	});
});

/** A clock and a timer a test moves by hand. */
function time() {
	let at = 1_000_000;
	let due: { at: number; run: () => void } | undefined;
	let cancelled = 0;
	return {
		now: () => at,
		later: (afterMs: number, run: () => void) => {
			due = { at: at + afterMs, run };
			return () => {
				due = undefined;
				cancelled += 1;
			};
		},
		/** Move the clock on, running the timer where it falls due. */
		pass(ms: number) {
			at += ms;
			if (due && due.at <= at) {
				const { run } = due;
				due = undefined;
				run();
			}
		},
		waits: () => (due ? due.at - at : undefined),
		cancelled: () => cancelled,
	};
}

describe("a scrub that keeps its last answers", () => {
	it("walks a name once while it is asked again, and gives the answer it gave", () => {
		const walked: string[] = [];
		const scrub = remembering((text) => {
			walked.push(text);
			return text.toUpperCase();
		});

		const said = [scrub("main"), scrub("main"), scrub("topic"), scrub("main")];

		expect(said).toEqual(["MAIN", "MAIN", "TOPIC", "MAIN"]);
		expect(walked).toEqual(["main", "topic"]);
	});

	it("keeps no more than it is given room for, and remembers a text scrubbed to nothing", () => {
		const walked: string[] = [];
		const scrub = remembering((text) => {
			walked.push(text);
			return "";
		}, 2);

		scrub("a");
		scrub("a");
		scrub("b");
		scrub("c");
		scrub("a");

		expect(walked).toEqual(["a", "b", "c", "a"]);
	});

	it("is what the parts scrub a name with, where one is given", () => {
		const said = parts(
			facts({ place: { lead: "", parts: ["work"], first: "text" } }),
			(text) => text.replace("work", "desk").replace("jitsusama", "j"),
		);

		expect(said.left[0]?.text).toBe("desk");
		expect(said.right.at(-1)?.text).toBe("B j/status-line-language");
	});
});

describe("a value said as it changes, no oftener than it should", () => {
	it("says the first at once, and nothing for what was last said", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		footer.offer("a");
		clock.pass(SAY_EVERY_MS * 3);
		footer.offer("a");

		expect(said).toEqual(["a"]);
		expect(clock.waits()).toBeUndefined();
	});

	it("says a run of changes as its first and, once the time is up, its last", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		clock.pass(1_000);
		footer.offer("b");
		const waits = clock.waits();
		clock.pass(1_000);
		footer.offer("c");
		clock.pass(SAY_EVERY_MS - 2_000 - 1);
		const before = [...said];
		clock.pass(1);

		expect(waits).toBe(SAY_EVERY_MS - 1_000);
		expect(before).toEqual(["a"]);
		expect(said).toEqual(["a", "c"]);
	});

	it("says a change at once when the last saying is long enough past", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		clock.pass(SAY_EVERY_MS);
		footer.offer("b");

		expect(said).toEqual(["a", "b"]);
		expect(clock.waits()).toBeUndefined();
	});

	it("says nothing when a run of changes ends where it began", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		footer.offer("b");
		footer.offer("a");
		clock.pass(SAY_EVERY_MS);
		footer.offer("b");

		// The wait measures from the last saying, which the run did not move.
		expect(said).toEqual(["a", "b"]);
	});

	it("paces from each saying, a late one among them", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		clock.pass(4_000);
		footer.offer("b");
		clock.pass(1_000);
		footer.offer("c");

		expect(said).toEqual(["a", "b"]);
		expect(clock.waits()).toBe(SAY_EVERY_MS);
	});

	it("says nothing more once stopped, what waited included", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		footer.offer("b");
		footer.stop();
		clock.pass(SAY_EVERY_MS * 2);

		expect(said).toEqual(["a"]);
		expect(clock.cancelled()).toBe(1);
	});

	it("says nothing offered after it was stopped, at once or later", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);
		footer.offer("a");
		footer.stop();

		footer.offer("b");
		clock.pass(SAY_EVERY_MS * 2);
		footer.offer("c");
		clock.pass(SAY_EVERY_MS * 2);

		expect(said).toEqual(["a"]);
		expect(clock.waits()).toBeUndefined();
	});

	it("says a value by what it holds, not by which object it is", () => {
		const clock = time();
		const said: object[] = [];
		const footer = paced<object>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer({ left: [{ text: "a", rank: 0 }] });
		footer.offer({ left: [{ text: "a", rank: 0 }] });

		expect(said).toHaveLength(1);
	});

	it("says a change at once where the clock went back", () => {
		const clock = time();
		const said: string[] = [];
		const footer = paced<string>(
			(value) => said.push(value),
			clock.now,
			clock.later,
		);

		footer.offer("a");
		clock.pass(-60_000);
		footer.offer("b");

		expect(said).toEqual(["a", "b"]);
	});
});
