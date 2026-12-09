/**
 * The record of the person's own lines, driven through pi's events:
 * each line pi reads as theirs is appended to the day's file as it is
 * read, with the session it was said to and the quest that session had
 * loaded, and words that are nobody's own are not.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { automatedText } from "../../../lib/internal/automated.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { ownLinesFile } from "../../../lib/internal/session/own-lines.ts";
import { ASKING_FROM_OUTSIDE, RESUMED_TEXT } from "../../../lib/mesh/steer.ts";
import { later, loaded, START } from "./told-session.ts";

/** The session `loaded` makes, and a quest for it to be on. */
const SESSION = "the-session";
const QUEST = "QEST-20261204-ABC123";

let base: string;
let env: NodeJS.ProcessEnv;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
	// A machine its node named, so no case reads this one's name.
	base = mkdtempSync(join(tmpdir(), "own-lines-wiring-"));
	mkdirSync(join(base, "mycelium"), { recursive: true });
	writeFileSync(join(base, "mycelium", "machine"), "saturn\n");
	env = { XDG_STATE_HOME: base };
	rmSync(stateDir("own-lines"), { recursive: true, force: true });
	rmSync(sessionRecord(), { force: true });
});

afterEach(() => {
	vi.useRealTimers();
	rmSync(base, { recursive: true, force: true });
});

/** The quest workflow's record of the session. */
function sessionRecord(): string {
	return join(stateDir("quest-workflow"), "sessions", `${SESSION}.json`);
}

/** Say that the session has `quest` loaded. */
function onQuest(quest: string): void {
	mkdirSync(join(stateDir("quest-workflow"), "sessions"), { recursive: true });
	writeFileSync(sessionRecord(), JSON.stringify({ quest }));
}

/** The lines the record keeps for the day of `at`. */
function kept(at = START.getTime()): unknown[] {
	let text: string;
	try {
		text = readFileSync(
			ownLinesFile(stateDir("own-lines"), "saturn", at),
			"utf8",
		);
	} catch {
		return [];
	}
	return text
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as unknown);
}

describe("a line the person says", () => {
	it("is kept as it is read, with its session, the quest loaded, the machine and its words", async () => {
		onQuest(QUEST);
		const session = loaded([], env);
		await session.start();

		const line = await session.says("merge it once the gate passes");

		expect(kept()).toEqual([
			{
				at: new Date(line.timestamp).toISOString(),
				session: SESSION,
				address: "ESESSION",
				quest: QUEST,
				machine: "saturn",
				words: "merge it once the gate passes",
			},
		]);
	});

	it("says no quest for a session that has none loaded, and the one loaded since", async () => {
		const session = loaded([], env);
		await session.start();

		await session.says("first");
		onQuest(QUEST);
		later(1);
		await session.says("second");

		expect(kept().map((line) => (line as { quest: unknown }).quest)).toEqual([
			null,
			QUEST,
		]);
	});

	it("is kept when said from the launcher, in the frame it came in", async () => {
		const session = loaded([], env);
		await session.start();

		await session.talks();

		expect(kept()).toEqual([
			expect.objectContaining({
				words: `[The person${ASKING_FROM_OUTSIDE}: answer first.]\n\nhi`,
			}),
		]);
	});

	it("is kept in a session nobody reads, as one a client drives", async () => {
		const session = loaded([], env);
		await session.start();
		session.unread();

		await session.says("carry on");

		expect(kept()).toEqual([expect.objectContaining({ words: "carry on" })]);
	});
});

describe("words that are nobody's own", () => {
	it("are not kept: the harness's, a peer's steer, a bare resume", async () => {
		const session = loaded([], env);
		await session.start();

		await session.reads(automatedText("a job ended", "its result"));
		await session.reads(`[ABC123${ASKING_FROM_OUTSIDE}: answer first.]\n\nhi`);
		await session.reads(RESUMED_TEXT);

		expect(kept()).toEqual([]);
	});

	it("are not kept from a fleet's subagent, which listens for nothing", async () => {
		const session = loaded([], { ...env, SUBAGENT_RUN_ID: "run-1" });
		await session.start();

		await session.says("a brief");

		expect(kept()).toEqual([]);
	});
});
