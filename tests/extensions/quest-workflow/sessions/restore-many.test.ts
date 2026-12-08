/**
 * Reopening more sessions than one call opens: the first sixteen are
 * opened and the rest are said, with the lines that open them, rather
 * than none being opened and all of them handed back to do by hand.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	readRecord,
	saveRecord,
} from "../../../../extensions/quest-workflow/sessions/records.ts";
import { createQuestState } from "../../../../extensions/quest-workflow/state.ts";
import { restore } from "../../../../extensions/quest-workflow/verbs/queries.ts";
import type { LauncherCall } from "../../../../lib/internal/quest/reopening/hand-over.ts";
import {
	closeRecord,
	openRecord,
	reopenRecord,
} from "../../../../lib/internal/quest/sessions/session-registry.ts";
import { registerBuiltinTerminalDrivers } from "../../../../lib/terminal/index.ts";
import { createEnvGuard, succeeded } from "../_helpers.ts";

let tmpRoot: string;
const envGuard = createEnvGuard();
const kept = ["HOME", "XDG_STATE_HOME", "WEZTERM_PANE", "WEZTERM_UNIX_SOCKET"];
let before: (string | undefined)[] = [];

beforeEach(() => {
	envGuard.enter();
	tmpRoot = mkdtempSync(join(tmpdir(), "restore-many-"));
	before = kept.map((name) => process.env[name]);
	process.env.HOME = tmpRoot;
	process.env.XDG_STATE_HOME = join(tmpRoot, "state");
	registerBuiltinTerminalDrivers();
});
afterEach(() => {
	kept.forEach((name, at) => {
		const value = before[at];
		if (value !== undefined) process.env[name] = value;
		else delete process.env[name];
	});
	rmSync(tmpRoot, { recursive: true, force: true });
	envGuard.leave();
});

/**
 * A session lost half an hour ago with the boot before this one, whose
 * log pi saved, so it is resumed rather than started fresh.
 */
function lost(sessionId: string) {
	const at = new Date(Date.now() - 30 * 60_000);
	const logs = join(tmpRoot, ".pi", "agent", "sessions", "--work--");
	mkdirSync(logs, { recursive: true });
	writeFileSync(
		join(logs, `2026-10-24T02-51-00-000Z_${sessionId}.jsonl`),
		"{}\n",
	);
	saveRecord(
		closeRecord(
			openRecord({
				sessionId,
				instanceId: "inst-gone",
				cwd: tmpRoot,
				questId: "QEST-1",
				process: {
					hostId: hostname(),
					pid: 4242,
					startToken: "Tue Oct 28 20:40:00 2026",
					bootToken: "the-boot-before",
				},
				now: new Date(at.getTime() - 30 * 60_000),
			}),
			"died",
			at,
		),
	);
}

/**
 * The desktop's launcher, which takes the sessions handed to it and
 * starts each pi: its record goes back in the open set.
 */
function launcher(): { opened: string[]; call: LauncherCall } {
	const opened: string[] = [];
	const call = async (argument: string) => {
		const { sessions } = JSON.parse(argument) as {
			sessions: { id: string }[];
		};
		for (const { id } of sessions) {
			opened.push(id);
			const record = readRecord(id);
			if (record) saveRecord(reopenRecord(record, { instanceId: "inst-back" }));
		}
		return "taken";
	};
	return { opened, call };
}

async function reopenThrough(call: LauncherCall, ids?: string) {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	return succeeded(
		await restore(state, {
			act: true,
			launcher: call,
			...(ids === undefined ? {} : { ids }),
		}),
	);
}

/** The ids the answer says the next call takes. */
function leftOf(result: { details?: unknown }): string[] {
	const details = result.details as { restore: { left: string[] } };
	return details.restore.left;
}

const names = Array.from({ length: 18 }, (_, at) => `sess-${at + 10}`);

describe("reopen-sessions past what one call opens", () => {
	it("opens the first sixteen and says the two left, with their lines", async () => {
		for (const name of names) lost(name);
		const shell = launcher();

		const result = await reopenThrough(shell.call);

		expect(new Set(shell.opened).size).toBe(16);
		const left = names.filter((name) => !shell.opened.includes(name));
		expect(result.message).toContain("Reopened 16 of 16 sessions");
		expect([...leftOf(result)].sort()).toEqual([...left].sort());
		expect(result.message).toContain(
			`2 more sessions were lost, past the 16 one call opens. Where the person asked for every one back, reopen-sessions with force and id ${leftOf(result).join(",")} opens them, or run:`,
		);
		const [, theirLines = ""] = result.message.split("past the 16");
		for (const name of names) {
			expect(
				theirLines.includes(`pi --session '${name}'`),
				`${name}'s line is among those left`,
			).toBe(left.includes(name));
		}
		expect(result.message).not.toContain("by hand");
	});

	it("opens the two left on the next call, by the ids it was given", async () => {
		for (const name of names) lost(name);
		const shell = launcher();
		const first = await reopenThrough(shell.call);

		const result = await reopenThrough(shell.call, leftOf(first).join(","));

		expect([...shell.opened].sort()).toEqual(names);
		expect(result.message).toContain("Reopened 2 of 2 sessions");
		expect(result.message).not.toContain("were lost, past the");
	});

	it("hands none of the first sixteen out again though some are lost once more", async () => {
		// Our council found the next call took whatever was still lost,
		// so any of the sixteen that had not come back went to the
		// launcher a second time, ahead of the two it was called for.
		for (const name of names) lost(name);
		const shell = launcher();
		const first = await reopenThrough(shell.call);
		for (const name of shell.opened.slice(0, 3)) lost(name);

		await reopenThrough(shell.call, leftOf(first).join(","));

		expect(shell.opened).toHaveLength(18);
		expect([...shell.opened].sort()).toEqual(names);
	});

	it("names the next sixteen when more than that are left", async () => {
		const many = Array.from({ length: 40 }, (_, at) => `many-${at + 10}`);
		for (const name of many) lost(name);
		const shell = launcher();

		const result = await reopenThrough(shell.call);

		const left = leftOf(result);
		expect(left).toHaveLength(24);
		expect(result.message).toContain(
			`24 more sessions were lost, past the 16 one call opens. Where the person asked for every one back, reopen-sessions with force and id ${left.slice(0, 16).join(",")} opens the next 16, or run:`,
		);
	});

	it("lists every one without force, and says how many force opens", async () => {
		for (const name of names) lost(name);
		const shell = launcher();
		const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });

		const result = succeeded(await restore(state, { launcher: shell.call }));

		expect(shell.opened).toEqual([]);
		expect(result.message).toContain("18 sessions to reopen:");
		for (const name of names) {
			expect(result.message).toContain(`(session ${name}, lost`);
		}
		expect(result.message).toContain(
			"force opens the first 16 of them and names the rest for the next call.",
		);
	});

	it("says one left as one", async () => {
		for (const name of names.slice(0, 17)) lost(name);
		const shell = launcher();

		const result = await reopenThrough(shell.call);

		expect(shell.opened).toHaveLength(16);
		expect(result.message).toContain(
			"1 more session was lost, past the 16 one call opens.",
		);
	});

	it("says nothing is left when exactly sixteen were lost", async () => {
		for (const name of names.slice(0, 16)) lost(name);
		const shell = launcher();

		const result = await reopenThrough(shell.call);

		expect(shell.opened).toHaveLength(16);
		expect(result.message).not.toContain("past the 16");
	});
});
