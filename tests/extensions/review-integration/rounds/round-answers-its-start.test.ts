/**
 * What a round's answer carries from its start: the line a start on a
 * short machine says, a stopped start's words as the refusal, and a
 * background round that started nobody answering as refused with its
 * start given back. The last is what keeps such a round in the record
 * as failed and tells whoever it was owed to, as on 27 November, when
 * a round nobody could start left no word. Driven with everything past
 * the material stubbed, so what is tried is only what a council, a
 * background round and a stack round do with the start they take.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GLYPH } from "../../../../extensions/review-integration/render.ts";
import {
	askCouncil,
	startRound,
} from "../../../../extensions/review-integration/tools/ask-council.ts";
import { askStack } from "../../../../extensions/review-integration/tools/ask-stack.ts";

/** What the stubs read and record, set by each case. */
const state = vi.hoisted(() => ({
	root: "",
	/** The stack's changes, by label, lowest first. */
	stack: [] as string[],
	/** What the round's start answers, beside its release. */
	start: {} as { said?: string; cancelled?: string },
	/** How many reviewers a background round started. */
	started: 0,
	/** How many times a round gave its start back. */
	released: 0,
	/** How many rounds put their prompt to reviewers. */
	ran: 0,
	/** How many times the ledger was asked whether a council is earned. */
	ledgerAsks: 0,
	/** Whether another session's council on the head opens meanwhile. */
	twinOpens: false,
}));

vi.mock(
	"../../../../extensions/review-integration/tools/ask-roster.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/ask-roster.ts")
		>()),
		rosterOrThrow: async () => ({
			roster: { reviewers: [{ id: "r1" }] },
			chosen: "the roster",
		}),
	}),
);

vi.mock(
	"../../../../extensions/review-integration/tools/ask-round.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/ask-round.ts")
		>()),
		claimIdentities: async () => undefined,
		chartersFor: async () => new Map(),
		awaitRosterStart: async () => ({
			...state.start,
			release: async () => {
				state.released += 1;
			},
		}),
	}),
);

vi.mock(
	"../../../../extensions/review-integration/work.ts",
	async (importOriginal) => {
		const { mkdirSync } = await import("node:fs");
		const { join } = await import("node:path");
		return {
			...(await importOriginal<
				typeof import("../../../../extensions/review-integration/work.ts")
			>()),
			treeForRound: async (_repo: unknown, commit: string) => {
				const path = join(state.root, `snapshot-${commit}`);
				mkdirSync(path, { recursive: true });
				return { path };
			},
		};
	},
);

vi.mock("../../../../lib/core/review/index.ts", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("../../../../lib/core/review/index.ts")
	>()),
	createRunStore: () => ({
		list: async () => [],
		record: async () => undefined,
	}),
	createFindingStore: () => ({ record: async () => [] }),
	councilNotEarned: () => {
		state.ledgerAsks += 1;
		return state.twinOpens && state.ledgerAsks > 1
			? "A council already read this head."
			: undefined;
	},
	guidanceFor: async () => ({}),
	councilPrompt: () => "the council's prompt",
	stackPrompt: () => "the stack's prompt",
	runCouncil: async () => {
		state.ran += 1;
		return { run: { id: "council-1" }, warnings: [] };
	},
	startCouncil: async () => {
		state.ran += 1;
		return {
			run: {
				id: "council-2",
				participants: state.started === 0 ? [] : [{ id: "r1" }],
				startedAt: "2026-12-04T19:00:00.000Z",
			},
			warnings:
				state.started === 0 ? ["r1 could not start: spawn pi ENOENT"] : [],
			started: state.started,
		};
	},
	runStackCouncil: async () => {
		state.ran += 1;
		return { run: { id: "stack-1" }, warnings: [] };
	},
}));

vi.mock(
	"../../../../lib/core/review/ask/stack-witness.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../lib/core/review/ask/stack-witness.ts")
		>()),
		stackWitnesses: async (
			_exec: unknown,
			_path: string,
			_tip: string,
			heads: Map<string, string | undefined>,
		) => {
			const held = [...heads].flatMap(([ref, head]) =>
				head === undefined ? [] : [[ref, head] as const],
			);
			return { held: new Map(held), unheld: [] };
		},
	}),
);

vi.mock(
	"../../../../extensions/review-integration/tools/ask-room.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/ask-room.ts")
		>()),
		briefFitsARoom: () => false,
	}),
);

vi.mock(
	"../../../../extensions/review-integration/tools/ask-answer.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/ask-answer.ts")
		>()),
		answerFor: () => "Answered.",
		keptOnLedger: async () => [],
	}),
);

vi.mock(
	"../../../../extensions/review-integration/tools/ask-reviewer.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/tools/ask-reviewer.ts")
		>()),
		deps: () => ({ ask: async () => undefined, warmed: async () => undefined }),
	}),
);

vi.mock(
	"../../../../extensions/review-integration/round-job.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/round-job.ts")
		>()),
		watchStartedRound: () => ({ id: "j7" }),
	}),
);

vi.mock(
	"../../../../extensions/review-integration/engine.ts",
	async (importOriginal) => ({
		...(await importOriginal<
			typeof import("../../../../extensions/review-integration/engine.ts")
		>()),
		reviewEngine: async () => ({
			engine: {
				bound: async () => ({ diffModel: async () => ({ files: [] }) }),
			},
		}),
	}),
);

const HEAD = "aaaaaaaa11111111";
const CHANGE = "o/r#1";

/** What a start on a machine that read short says. */
const SHORT =
	"It started though this machine read short: 3 GB of memory is free.";

/** What a start given up before it came says. */
const STOPPED = "It was stopped before it took a start.";

/** A stopped start's words as a round answers them: a refusal. */
const REFUSED = [`${GLYPH.refused} ${STOPPED}`];

/** A change as the round knows it, by its label. */
const changeRef = (label: string) => ({
	label,
	id: label,
	repo: { key: "github:o/r" },
});

/** The change's proposal, at the one head these cases read. */
const proposalOf = (label: string) => ({
	ref: changeRef(label),
	headCommit: HEAD,
	baseCommit: "base0000",
});

/** A target bound to `CHANGE`, or to the stack `state.stack` names. */
const bound = () => ({
	repo: { key: "github:o/r" },
	provider: { id: "github" },
	proposal: async () => proposalOf(CHANGE),
	diffModel: async () => ({ files: [], at: HEAD }),
	stack: async () => ({
		nodes: state.stack.map((label) => ({
			ref: `refs/heads/${label}`,
			change: proposalOf(label),
		})),
	}),
});

const seat = () => ({ cwd: state.root, place: {}, said: [] });

const council = () =>
	askCouncil(
		bound() as never,
		changeRef(CHANGE) as never,
		{ action: "council" },
		seat() as never,
		{} as never,
	);

const background = () =>
	startRound(
		createEventBus(),
		bound() as never,
		changeRef(CHANGE) as never,
		{ action: "start" },
		seat() as never,
	);

const stackRound = () =>
	askStack(
		{} as never,
		bound() as never,
		{ action: "stack" },
		seat() as never,
		{ progress: () => undefined } as never,
	);

/** An answer's words, a line each. */
const linesOf = (answer: { content: { type: string; text?: string }[] }) =>
	answer.content
		.map((part) => part.text ?? "")
		.join("")
		.split("\n");

beforeEach(() => {
	state.root = mkdtempSync(join(tmpdir(), "answers-"));
	vi.stubEnv("XDG_STATE_HOME", join(state.root, "state"));
	state.stack = [];
	state.start = {};
	state.started = 0;
	state.released = 0;
	state.ran = 0;
	state.ledgerAsks = 0;
	state.twinOpens = false;
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(state.root, { recursive: true, force: true });
});

describe("a council's answer", () => {
	it("says what the machine read short of, after who was asked", async () => {
		state.start = { said: SHORT };

		const answer = await council();

		expect(linesOf(answer)).toEqual(["Asked the roster.", SHORT, "Answered."]);
		expect(state.released, "a round that ran keeps its start").toBe(0);
	});

	it("says nothing of the machine when its start said nothing", async () => {
		expect(linesOf(await council())).toEqual([
			"Asked the roster.",
			"Answered.",
		]);
	});

	it("is the stopped start's words, with no reviewer asked", async () => {
		state.start = { cancelled: STOPPED };

		const answer = await council();

		expect(linesOf(answer)).toEqual(REFUSED);
		expect(answer.details).toEqual(
			expect.objectContaining({ error: expect.any(String) }),
		);
		expect(state.ran).toBe(0);
	});

	it("is refused, its start given back, when a council on its head opened as it was made", async () => {
		state.twinOpens = true;

		const answer = await council();

		expect(linesOf(answer)).toEqual([
			`${GLYPH.refused} A council already read this head.`,
		]);
		expect(state.released).toBe(1);
		expect(state.ran).toBe(0);
	});
});

describe("a background round that started nobody", () => {
	it("answers as refused, its first line saying why, and gives its start back", async () => {
		const answer = await background();

		const [first] = linesOf(answer);
		expect(first, "the line a failed start keeps says why").toContain(
			"r1 could not start: spawn pi ENOENT",
		);
		expect(first).toContain("Started nothing for council-2");
		expect(answer.details).toEqual(
			expect.objectContaining({ error: expect.any(String) }),
		);
		expect(state.released).toBe(1);
	});
});

describe("a background round that started its reviewers", () => {
	beforeEach(() => {
		state.started = 1;
	});

	it("says what the machine read short of, after what it started", async () => {
		state.start = { said: SHORT };

		const answer = await background();

		const [first, second] = linesOf(answer);
		expect(first).toContain("Started council-2 in the background");
		expect(second).toBe(SHORT);
		expect(answer.details).not.toEqual(
			expect.objectContaining({ error: expect.any(String) }),
		);
		expect(state.released, "a round that started keeps its start").toBe(0);
	});

	it("is the stopped start's words, with no reviewer started", async () => {
		state.start = { cancelled: STOPPED };

		expect(linesOf(await background())).toEqual(REFUSED);
		expect(state.ran).toBe(0);
	});
});

describe("a stack round's answer", () => {
	beforeEach(() => {
		state.stack = ["o/r#1", "o/r#2"];
	});

	it("says what the machine read short of, after what was put to whom", async () => {
		state.start = { said: SHORT };

		expect(linesOf(await stackRound())).toEqual([
			"2 changes put to 1 reviewers together.",
			SHORT,
			"Answered.",
		]);
	});

	it("says nothing of the machine when its start said nothing", async () => {
		expect(linesOf(await stackRound())).toEqual([
			"2 changes put to 1 reviewers together.",
			"Answered.",
		]);
	});

	it("is the stopped start's words, with no reviewer asked", async () => {
		state.start = { cancelled: STOPPED };

		expect(linesOf(await stackRound())).toEqual(REFUSED);
		expect(state.ran).toBe(0);
	});
});
