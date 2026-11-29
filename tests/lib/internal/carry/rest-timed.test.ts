/**
 * How long handing a quest over took, step by step, through real git on
 * a fake clock: what carrying the rest hands back for the timings log,
 * one act a done file, under the session or quest it is named for.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import type { QuestHere } from "../../../../lib/internal/carry/quest-here.ts";
import { carryRest } from "../../../../lib/internal/carry/rest.ts";
import type { Timed } from "../../../../lib/internal/carry/timings.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261128-TIMED1";

/** How long, as the fake clock reads it, each git bundle takes. */
const BUNDLING_MS = 3000;

/** A handover's timing, under the done file's name it went by. */
interface TimedUnder {
	readonly subject: string;
	readonly timed: Timed;
}

/**
 * A home with a clone of one origin at `~/src/app`, on a branch with a
 * commit no remote has, so carrying it bundles.
 */
async function homeWithApp() {
	const home = folder(made, "home");
	const app = await cloneAt(await bareOrigin(made), join(home, "src", "app"));
	await git(app, "checkout", "-q", "-b", "topic");
	await commit(app, "work.txt", "unpushed\n");
	const into = join(folder(made, "scratch"), QUEST, "handover", "aquifer");
	return { home, app, into };
}

/** A session file for `id`, as pi keeps one, with `messages` after its header. */
function sessionFile(id: string, messages = 0): string {
	const file = join(folder(made, "sessions"), `2026-11-28_${id}.jsonl`);
	writeFileSync(
		file,
		`${JSON.stringify({ type: "session", id })}\n${'{"type":"message"}\n'.repeat(messages)}`,
	);
	return file;
}

function questHere(over: Partial<QuestHere>): QuestHere {
	return {
		quest: QUEST,
		resting: [],
		sessions: new Set(),
		held: [],
		trees: [],
		...over,
	};
}

/**
 * Carries the rest on a clock that moves only as git bundles, keeping
 * each act timed.
 */
async function carryTimed(
	home: string,
	into: string,
	here: QuestHere,
	largestFile?: number,
) {
	let now = 0;
	const bundling: Exec = (command, args) => {
		if (args.includes("bundle")) now += BUNDLING_MS;
		return exec(command, args);
	};
	const timings: TimedUnder[] = [];
	const whole = await carryRest({
		exec: bundling,
		into,
		home,
		here,
		say: () => {},
		clock: { now: () => now },
		timed: (subject, timed) => timings.push({ subject, timed }),
		...(largestFile === undefined ? {} : { largestFile }),
	});
	return { whole, timings };
}

describe("timing a handover", () => {
	it("times each resting session's carry under its id, its file, each tree and its done file", async () => {
		const { home, app, into } = await homeWithApp();

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({
				resting: [{ id: "s-rest", cwd: app, file: sessionFile("s-rest") }],
				held: [{ path: app, sessions: ["s-rest"] }],
			}),
		);

		expect(whole, "every tree went").toBe(true);
		expect(timings).toEqual<TimedUnder[]>([
			{
				subject: "s-rest",
				timed: {
					at: BUNDLING_MS,
					ms: BUNDLING_MS,
					steps: [
						{ step: "session", ms: 0 },
						{ step: "tree", ms: BUNDLING_MS },
						{ step: "done", ms: 0 },
					],
				},
			},
		]);
	});

	it("times the quest's own trees under the quest's id", async () => {
		const { home, app, into } = await homeWithApp();

		const { timings } = await carryTimed(
			home,
			into,
			questHere({ trees: [app] }),
		);

		expect(timings).toEqual<TimedUnder[]>([
			{
				subject: QUEST,
				timed: {
					at: BUNDLING_MS,
					ms: BUNDLING_MS,
					steps: [
						{ step: "tree", ms: BUNDLING_MS },
						{ step: "done", ms: 0 },
					],
				},
			},
		]);
	});

	it("times nothing for the quest when none of its trees is left to carry", async () => {
		const { home, into } = await homeWithApp();

		const { timings } = await carryTimed(home, into, questHere({}));

		expect(timings).toEqual([]);
	});

	it("names the tree when one is refused, and still times the done file written", async () => {
		const { home, app, into } = await homeWithApp();
		await git(app, "remote", "remove", "origin");

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({
				resting: [{ id: "s-stuck", cwd: app, file: sessionFile("s-stuck") }],
				held: [{ path: app, sessions: ["s-stuck"] }],
			}),
		);

		expect(whole, "a carry with a tree refused is not whole").toBe(false);
		expect(timings).toMatchObject([
			{
				subject: "s-stuck",
				timed: {
					failed: "tree",
					steps: [{ step: "session" }, { step: "tree" }, { step: "done" }],
				},
			},
		]);
	});

	it("still times a session whose file can't go, naming the step that threw", async () => {
		const { home, app, into } = await homeWithApp();

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({
				resting: [{ id: "s-huge", cwd: app, file: sessionFile("s-huge", 500) }],
				held: [{ path: app, sessions: ["s-huge"] }],
			}),
			50,
		);

		expect(whole, "a refused session is not whole").toBe(false);
		expect(timings).toEqual<TimedUnder[]>([
			{
				subject: "s-huge",
				timed: {
					at: 0,
					ms: 0,
					failed: "session",
					steps: [{ step: "session", ms: 0 }],
				},
			},
		]);
	});
});
