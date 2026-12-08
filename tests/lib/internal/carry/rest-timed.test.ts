/**
 * How long handing a quest over took, step by step, through real git on
 * a fake clock: what carrying the rest hands back for the timings log,
 * one act a done file, under the session or quest it is named for.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { nameFor } from "../../../../lib/internal/carry/carry-away.ts";
import { doneFileOf } from "../../../../lib/internal/carry/handover.ts";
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

/** Whether this runs as root, whom a folder's mode doesn't stop. */
const ROOT = process.getuid?.() === 0;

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
		above: [],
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
		timed: (subject, timed) => {
			timings.push({ subject, timed });
		},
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

	it("times nothing for the quest when every tree it has left is skipped, since no done file is written", async () => {
		const { home, app, into } = await homeWithApp();
		await git(app, "checkout", "-q", "--detach");

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({ trees: [app] }),
		);

		expect(whole, "a tree on no branch is skipped, not refused").toBe(true);
		expect(timings).toEqual([]);
	});

	it("names its start when a carry throws before any step finished", async () => {
		const { home, app, into } = await homeWithApp();
		const elsewhere = folder(made, "elsewhere");
		mkdirSync(dirname(into), { recursive: true });
		symlinkSync(elsewhere, into);

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({
				resting: [{ id: "s-link", cwd: app, file: sessionFile("s-link") }],
				held: [{ path: app, sessions: ["s-link"] }],
			}),
		);

		expect(whole, "a handover through a link carries nothing").toBe(false);
		expect(timings.find((one) => one.subject === "s-link")).toEqual({
			subject: "s-link",
			timed: { at: 0, ms: 0, failed: "start", steps: [] },
		});
	});

	it("carries as it would have when timing it throws", async () => {
		const { home, app, into } = await homeWithApp();

		const whole = await carryRest({
			exec,
			into,
			home,
			here: questHere({
				resting: [{ id: "s-rest", cwd: app, file: sessionFile("s-rest") }],
				held: [{ path: app, sessions: ["s-rest"] }],
			}),
			say: () => {},
			clock: Date,
			timed: () => {
				throw new Error("the log is gone");
			},
		});

		expect(whole, "timing never fails the carry").toBe(true);
		expect(existsSync(doneFileOf(into, "s-rest")), "its done file stands").toBe(
			true,
		);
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
		expect(
			existsSync(doneFileOf(into, "s-stuck")),
			"its done file stands",
		).toBe(true);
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

	it("names the done step when a session's placing fails", async () => {
		const { home, app, into } = await homeWithApp();
		const file = sessionFile("s-placed");
		mkdirSync(join(into, basename(file)), { recursive: true });

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({
				resting: [{ id: "s-placed", cwd: app, file }],
				held: [{ path: app, sessions: ["s-placed"] }],
			}),
		);

		expect(whole, "a carry that can't be placed is not whole").toBe(false);
		expect(timings).toEqual<TimedUnder[]>([
			{
				subject: "s-placed",
				timed: {
					at: BUNDLING_MS,
					ms: BUNDLING_MS,
					failed: "done",
					steps: [
						{ step: "session", ms: 0 },
						{ step: "tree", ms: BUNDLING_MS },
						{ step: "done", ms: 0 },
					],
				},
			},
		]);
	});

	it("names the done step when placing the quest's own trees fails", async () => {
		const { home, app, into } = await homeWithApp();
		mkdirSync(join(into, `${nameFor(app, QUEST)}.bundle`), { recursive: true });

		const { whole, timings } = await carryTimed(
			home,
			into,
			questHere({ trees: [app] }),
		);

		expect(whole, "a carry that can't be placed is not whole").toBe(false);
		expect(timings).toEqual<TimedUnder[]>([
			{
				subject: QUEST,
				timed: {
					at: BUNDLING_MS,
					ms: BUNDLING_MS,
					failed: "done",
					steps: [
						{ step: "tree", ms: BUNDLING_MS },
						{ step: "done", ms: 0 },
					],
				},
			},
		]);
	});

	// A folder's mode doesn't stop root, so the placing can't be made to fail.
	it.skipIf(ROOT)(
		"names the place step when taking out the quest's earlier carry of its own trees fails",
		async () => {
			const { home, app, into } = await homeWithApp();
			await carryTimed(home, into, questHere({ trees: [app] }));
			await git(app, "checkout", "-q", "--detach");
			// Its earlier done file can't be moved aside from a handover shut.
			chmodSync(into, 0o500);

			try {
				const { whole, timings } = await carryTimed(
					home,
					into,
					questHere({ trees: [app] }),
				);

				expect(whole, "a carry that can't be placed is not whole").toBe(false);
				expect(timings, "its placing is blamed, not its last tree").toEqual<
					TimedUnder[]
				>([
					{
						subject: QUEST,
						timed: {
							at: 0,
							ms: 0,
							failed: "place",
							steps: [
								{ step: "tree", ms: 0 },
								{ step: "place", ms: 0 },
							],
						},
					},
				]);
			} finally {
				chmodSync(into, 0o755);
			}
		},
	);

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
