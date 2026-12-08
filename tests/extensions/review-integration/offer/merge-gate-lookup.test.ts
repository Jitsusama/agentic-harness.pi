/**
 * How a repo's merge gate is found in `review.merge.gates`: by the
 * repo's key as the forge reads names, and never passed over because
 * the settings around it are misspelt or out of shape. A gate that a
 * slip of case or of a key's name leaves unfound is a merge nothing
 * read. Running a gate that was found is in merge-gate.test.ts.
 */

import { describe, expect, it } from "vitest";
import {
	DEFAULT_GATE_MINUTES,
	gateFor,
} from "../../../../extensions/review-integration/merge-gate.ts";

const HARNESS = "github:Jitsusama/agentic-harness.pi";
const gate = (command: string) => ({
	kind: "gate",
	command,
	minutes: DEFAULT_GATE_MINUTES,
});

describe("a repo's merge gate, looked for on a forge that reads names without case", () => {
	it("is found under a key that differs from the repo's only by case", () => {
		for (const written of [
			"github:jitsusama/agentic-harness.pi",
			"github:JITSUSAMA/Agentic-Harness.pi",
			"GitHub:Jitsusama/agentic-harness.pi",
		]) {
			expect(
				gateFor({ merge: { gates: { [written]: "pnpm gate" } } }, HARNESS),
				`the gate written under ${written}`,
			).toEqual(gate("pnpm gate"));
		}
	});

	it("is found where two keys name the repo and both say the one gate", () => {
		const twice = {
			merge: {
				gates: {
					"github:jitsusama/agentic-harness.pi": { command: "one", minutes: 9 },
					[HARNESS]: { command: "one", minutes: 9 },
				},
			},
		};

		expect(gateFor(twice, HARNESS)).toEqual({
			kind: "gate",
			command: "one",
			minutes: 9,
		});
	});

	it("is refused where two keys name the repo with gates that differ, saying both as written", () => {
		const twice = gateFor(
			{
				merge: {
					gates: {
						"github:jitsusama/agentic-harness.pi": "one",
						[HARNESS]: "other",
					},
				},
			},
			HARNESS,
		);

		expect(twice).toEqual({
			kind: "malformed",
			problem: `review.merge.gates names ${HARNESS} twice, as "github:jitsusama/agentic-harness.pi" and "${HARNESS}", with gates that differ, and github reads a repo's name without case, so which gate is its can't be told: keep one.`,
		});
	});

	it.each([
		["has no forge before it", "Jitsusama/agentic-harness.pi"],
		["has space before it", ` ${HARNESS}`],
		["has space after it", `${HARNESS}\n`],
	])(
		"is refused where a key %s, since it names no repo and its gate would never run",
		(_how, written) => {
			for (const repo of [HARNESS, "github:Jitsusama/core.nix"]) {
				expect(
					gateFor({ merge: { gates: { [written]: "pnpm gate" } } }, repo),
					`while ${repo} merges`,
				).toEqual({
					kind: "malformed",
					problem: `review.merge.gates holds ${JSON.stringify(written)}, which names no repo: a repo's key is written as "${repo}" is, its forge first and no space around it, so a gate written another way isn't one that never runs.`,
				});
			}
		},
	);

	it("is found under a key with no forge where that is the repo's whole key", () => {
		expect(
			gateFor({ merge: { gates: { plain: "pnpm gate" } } }, "plain"),
		).toEqual(gate("pnpm gate"));
	});

	it("says a gate named wrongly by its key as written", () => {
		const written = "github:jitsusama/agentic-harness.pi";

		expect(
			gateFor({ merge: { gates: { [written]: { minutes: 3 } } } }, HARNESS),
		).toMatchObject({
			kind: "malformed",
			problem: expect.stringMatching(
				/^review\.merge\.gates\["github:jitsusama\/agentic-harness\.pi"\] should be /,
			),
		});
		expect(
			gateFor(
				{ merge: { gates: { [written]: { command: "x", minutes: 0 } } } },
				HARNESS,
			),
		).toMatchObject({
			kind: "malformed",
			problem: expect.stringMatching(
				/^review\.merge\.gates\["github:jitsusama\/agentic-harness\.pi"\]\.minutes should be /,
			),
		});
		expect(
			gateFor(
				{ merge: { gates: { [written]: { command: "x", base: "queued" } } } },
				HARNESS,
			),
		).toMatchObject({
			kind: "malformed",
			problem: expect.stringMatching(
				/^review\.merge\.gates\["github:jitsusama\/agentic-harness\.pi"\]\.base is "queued", but github isn't/,
			),
		});
	});
});

describe("a repo's merge gate, looked for on a forge whose names keep their case", () => {
	const WORLD = "delta:shop/world";

	it("is found only under the repo's key letter for letter", () => {
		expect(
			gateFor({ merge: { gates: { "delta:Shop/World": "x" } } }, WORLD),
			"a key of another case names another repo there",
		).toEqual({ kind: "none" });
		expect(
			gateFor(
				{ merge: { gates: { "delta:Shop/World": "other", [WORLD]: "x" } } },
				WORLD,
			),
			"two keys that differ by case are two repos there",
		).toEqual(gate("x"));
	});
});

describe("merge settings out of shape", () => {
	it.each([
		["a word", "gates"],
		["a list", []],
		["a number", 3],
		["null", null],
	])(
		"are refused where the review section is %s, never read as naming no gate",
		(_what, review) => {
			expect(gateFor(review, HARNESS)).toEqual({
				kind: "malformed",
				problem:
					"review should be an object, so a section out of shape isn't read as one that names no merge gate.",
			});
		},
	);

	it("name no gate where there is no review section, or none for merging", () => {
		expect(gateFor(undefined, HARNESS)).toEqual({ kind: "none" });
		expect(gateFor({}, HARNESS)).toEqual({ kind: "none" });
		expect(gateFor({ merge: {} }, HARNESS)).toEqual({ kind: "none" });
	});

	it.each([
		[
			"merge in another case",
			{ Merge: { gates: { [HARNESS]: "pnpm gate" } } },
			'"Merge"',
		],
		["gates one level up", { gates: { [HARNESS]: "pnpm gate" } }, '"gates"'],
		[
			"both, beside a merge that names a gate",
			{ MERGE: {}, Gates: {}, merge: { gates: { [HARNESS]: "pnpm gate" } } },
			'"MERGE", "Gates"',
		],
	])("are refused for %s under review, naming it", (_what, review, named) => {
		expect(gateFor(review, HARNESS)).toEqual({
			kind: "malformed",
			problem: `review holds ${named}, which nothing reads: a repo's gate is written as review.merge.gates, so a key spelt or placed another way doesn't leave every merge unread by its gate.`,
		});
	});

	it("leave the review section's other keys to their own readers", () => {
		expect(
			gateFor(
				{ own: {}, repos: {}, ask: {}, merges: {}, merge: { gates: {} } },
				HARNESS,
			),
		).toEqual({ kind: "none" });
	});

	it("are refused for a key under merge that nothing reads, naming it", () => {
		expect(
			gateFor(
				{ merge: { gate: { [HARNESS]: "pnpm gate" }, Gates: {} } },
				HARNESS,
			),
		).toEqual({
			kind: "malformed",
			problem:
				'review.merge holds "gate", "Gates", which nothing reads: only "gates" is, so a misspelt key doesn\'t leave every merge unread by its gate.',
		});
	});

	it("are refused for a stray key beside gates too, whatever repo is merging", () => {
		expect(
			gateFor(
				{ merge: { gates: { [HARNESS]: "pnpm gate" }, gatez: {} } },
				"github:Jitsusama/core.nix",
			),
		).toMatchObject({
			kind: "malformed",
			problem: expect.stringContaining('"gatez"'),
		});
	});
});
