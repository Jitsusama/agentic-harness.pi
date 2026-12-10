/**
 * A run opens with the standing note on writing to the person only in
 * a session the switch names, that somebody reads, and only once for
 * each run.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import conventionContext from "../../../extensions/convention-context/index.ts";
import {
	REPLY_NOTE_TYPE,
	replyNoteSwitch,
} from "../../../extensions/convention-context/reply-note.ts";
import { replyNote } from "../../../lib/prose/reply-note.ts";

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

/** What the extension does when a run starts, as pi would call it. */
function runStarts(): Handler {
	const heard: Handler[] = [];
	const pi = {
		on: (event: string, handler: Handler) => {
			if (event === "before_agent_start") heard.push(handler);
		},
		exec: async () => ({ stdout: "", stderr: "", code: 1 }),
	} as unknown as ExtensionAPI;
	conventionContext(pi);
	return (event, ctx) =>
		heard.map((handler) => handler(event, ctx)).find((said) => said);
}

/** A session called `id`, in `mode`. */
const session = (id: string, mode = "tui") => ({
	mode,
	sessionManager: { getSessionId: () => id },
});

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

describe("a run given no note", () => {
	it("is one with no switch on disk", () => {
		expect(runStarts()(TYPED, session("s1"))).toBeUndefined();
	});

	it("is one in a session the switch doesn't name", () => {
		switchSays("s2 Ada\n");

		expect(runStarts()(TYPED, session("s1"))).toBeUndefined();
	});

	it("is one in a session nobody reads", () => {
		switchSays("all Ada\n");
		const start = runStarts();

		expect(start(TYPED, session("s1", "json"))).toBeUndefined();
		expect(start(TYPED, session("s1", "print"))).toBeUndefined();
	});

	it("is one carried on after a restart, which holds its note already", () => {
		switchSays("all Ada\n");

		expect(
			runStarts()({ messageType: "continue" }, session("s1")),
		).toBeUndefined();
	});
});
