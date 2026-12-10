/**
 * A run opens with the standing note on writing to the person only in
 * a session the switch names, that a person can read, and only once
 * for each run; a session named by its id is still found after its
 * log rolls over.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import conventionContext from "../../../extensions/convention-context/index.ts";
import { replyNoteSwitch } from "../../../extensions/convention-context/reply-note.ts";
import {
	ROLLOVER_CARRY,
	ROLLOVER_RECORD,
} from "../../../lib/internal/session/rollover.ts";
import { REPLY_NOTE_TYPE, replyNote } from "../../../lib/prose/reply-note.ts";

const ORIGINAL = process.env.XDG_STATE_HOME;
let state: string;

beforeEach(() => {
	state = mkdtempSync(join(tmpdir(), "reply-note-"));
	process.env.XDG_STATE_HOME = state;
});

afterEach(() => {
	if (ORIGINAL === undefined) delete process.env.XDG_STATE_HOME;
	else process.env.XDG_STATE_HOME = ORIGINAL;
	rmSync(state, { recursive: true, force: true });
});

type Handler = (event: unknown, ctx: unknown) => unknown;

/** The extension loaded once, as pi would drive it. */
interface Loaded {
	/** What it does when a run starts. */
	readonly start: Handler;
	/** What it asks a rollover to carry onto the fresh log. */
	readonly carried: () => Record<string, unknown>;
}

function load(): Loaded {
	const heard: Handler[] = [];
	const carrying: ((data: unknown) => void)[] = [];
	const pi = {
		on: (event: string, handler: Handler) => {
			if (event === "before_agent_start") heard.push(handler);
		},
		events: {
			on: (name: string, handler: (data: unknown) => void) => {
				if (name === ROLLOVER_CARRY) carrying.push(handler);
			},
		},
		exec: async () => ({ stdout: "", stderr: "", code: 1 }),
	} as unknown as ExtensionAPI;
	conventionContext(pi);
	return {
		start: (event, ctx) =>
			heard.map((handler) => handler(event, ctx)).find((said) => said),
		carried: () => {
			const carry = { carried: {} as Record<string, unknown> };
			for (const handler of carrying) handler(carry);
			return carry.carried;
		},
	};
}

/** What the extension does when a run starts, as pi would call it. */
const runStarts = (): Handler => load().start;

/** A session called `id`, in `mode`, whose log holds `branch`. */
function session(id: string, mode?: string, branch: unknown[] = []) {
	const warnings: string[] = [];
	return {
		mode: mode ?? "tui",
		hasUI: true,
		ui: { notify: (text: string) => warnings.push(text) },
		sessionManager: { getSessionId: () => id, getBranch: () => branch },
		warnings,
	};
}

/** Write the switch as `text`. */
function switchSays(text: string): void {
	mkdirSync(dirname(replyNoteSwitch()), { recursive: true });
	writeFileSync(replyNoteSwitch(), text);
}

const TYPED = { messageType: "user", prompt: "go" };

describe("a run in a session the switch names", () => {
	it("opens with the note for its reader, kept out of sight", () => {
		switchSays("s1 Ada\n");

		expect(runStarts()(TYPED, session("s1"))).toEqual({
			message: {
				customType: REPLY_NOTE_TYPE,
				content: replyNote("Ada"),
				display: false,
			},
		});
	});

	it("opens with it when a message of the harness's started the run", () => {
		switchSays("all Ada\n");

		const said = runStarts()(
			{ messageType: "custom", message: { customType: "mesh" } },
			session("s1", "rpc"),
		);

		expect(said).toMatchObject({ message: { content: replyNote("Ada") } });
	});

	it("reads the switch again at every run", () => {
		const start = runStarts();
		switchSays("s1 Ada\n");
		expect(start(TYPED, session("s1"))).toBeDefined();

		switchSays("");

		expect(start(TYPED, session("s1"))).toBeUndefined();
	});
});

describe("a session named by its id, whose log rolls over", () => {
	/** A fresh log's branch, carrying what the roll was given. */
	const rolled = (carried: Record<string, unknown>) => [
		{
			type: "custom",
			customType: ROLLOVER_RECORD,
			data: { parentSession: "/logs/s1.jsonl", parentLeaf: "leaf", carried },
		},
	];

	it("is still given the note under its fresh id, and after a second roll", () => {
		switchSays("s1 Ada\n");
		const first = load();
		first.start(TYPED, session("s1"));
		const onto = rolled(first.carried());

		const second = load();
		const said = second.start(TYPED, session("s2", "tui", onto));
		const third = load().start(
			TYPED,
			session("s3", "tui", rolled(second.carried())),
		);

		expect(said).toMatchObject({ message: { content: replyNote("Ada") } });
		expect(third).toMatchObject({ message: { content: replyNote("Ada") } });
	});

	it("is given none on a fresh log that carried nothing", () => {
		switchSays("s1 Ada\n");

		expect(
			runStarts()(TYPED, session("s2", "tui", rolled({}))),
		).toBeUndefined();
	});

	it("asks a roll to carry nothing before any run has started", () => {
		expect(load().carried()).toEqual({});
	});
});

describe("a line about the session that names no reader", () => {
	it("is said to the person once, and the run is given no note", () => {
		switchSays("s1 Ada, please\n");
		const start = runStarts();
		const here = session("s1");

		expect(start(TYPED, here)).toBeUndefined();
		expect(start(TYPED, here)).toBeUndefined();

		expect(here.warnings).toHaveLength(1);
		expect(here.warnings[0]).toContain("s1 Ada, please");
	});

	it("is not said in a session it isn't about", () => {
		switchSays("s2 Ada, please\n");
		const here = session("s1");

		runStarts()(TYPED, here);

		expect(here.warnings).toEqual([]);
	});
});

describe("a run given no note", () => {
	it("is one with no switch on disk", () => {
		expect(runStarts()(TYPED, session("s1"))).toBeUndefined();
	});

	it("is one in a session the switch doesn't name", () => {
		switchSays("s2 Ada\n");

		expect(runStarts()(TYPED, session("s1"))).toBeUndefined();
	});

	it("is one with a switch that won't read as a file", () => {
		mkdirSync(replyNoteSwitch(), { recursive: true });

		expect(runStarts()(TYPED, session("s1"))).toBeUndefined();
	});

	it("is one in a session its own line leaves out of all", () => {
		switchSays("all Ada\ns1 -\n");

		expect(runStarts()(TYPED, session("s1"))).toBeUndefined();
	});

	it("is one in a subagent or a print run, which write to no person", () => {
		switchSays("all Ada\n");
		const start = runStarts();

		expect(start(TYPED, session("s1", "json"))).toBeUndefined();
		expect(start(TYPED, session("s1", "print"))).toBeUndefined();
	});

	it("is one under a pi that says no mode", () => {
		switchSays("all Ada\n");
		const modeless = { ...session("s1"), mode: undefined };

		expect(runStarts()(TYPED, modeless)).toBeUndefined();
	});

	it("is one a host carries on, whose message pi would hold for the next", () => {
		switchSays("all Ada\n");

		expect(
			runStarts()({ messageType: "continue" }, session("s1")),
		).toBeUndefined();
	});
});
