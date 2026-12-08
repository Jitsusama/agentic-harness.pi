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

async function reopenThrough(call: LauncherCall) {
	const state = createQuestState({ questsRoot: join(tmpRoot, "quests") });
	return succeeded(await restore(state, { act: true, launcher: call }));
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
		expect(result.message).toContain(
			"2 more sessions were lost, past the 16 one call opens. Call reopen-sessions with force again for them, or run:",
		);
		for (const name of left) {
			expect(result.message).toContain(`pi --session '${name}'`);
		}
		expect(result.message).not.toContain("by hand");
	});

	it("opens the two left on the next call", async () => {
		for (const name of names) lost(name);
		const shell = launcher();
		await reopenThrough(shell.call);

		const result = await reopenThrough(shell.call);

		expect([...shell.opened].sort()).toEqual(names);
		expect(result.message).toContain("Reopened 2 of 2 sessions");
		expect(result.message).not.toContain("were lost, past the");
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
