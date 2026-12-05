/**
 * A room names a file for a copy of its queue's record, which its node
 * reads as another account. A copy that can't be written never stops a
 * turn, so nothing but the session's own word would say why the node
 * reads a machine that takes no heavy work.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	KEEP_MS,
	keepQueue,
	type Machine,
} from "../../../extensions/priority-workflow/index.ts";
import { RECORD_COPY_VARIABLE } from "../../../lib/internal/priority/record-copy.ts";
import { ROOMY } from "../../lib/internal/priority/queue-folder.ts";

type Handler = (event: unknown, ctx: unknown) => Promise<void>;

/** The folder getconf names. */
const named = vi.hoisted(() => ({ dir: undefined as string | undefined }));

vi.mock("../../../lib/internal/priority/folder.ts", async (original) => ({
	...(await original<
		typeof import("../../../lib/internal/priority/folder.ts")
	>()),
	machineQueueDir: () => named.dir,
}));

let root: string;
let handlers: Map<string, Handler>;

const machine: Machine = {
	processes: { isRunning: () => true, cgroupOf: () => undefined },
	room: async () => ROOMY,
	cgroupFor: () => undefined,
	rules: () => ({ buildsWaitForVmChecks: true }),
};

/** Starts a session keeping the queue, with `ctx` laid over its context. */
const started = (ctx: object) =>
	handlers.get("session_start")?.(
		{ type: "session_start", reason: "startup" },
		{
			cwd: tmpdir(),
			sessionManager: { getSessionId: () => "session-a" },
			...ctx,
		},
	);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "queue-copy-fault-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	vi.useFakeTimers();
	named.dir = join(root, "jobs");
	handlers = new Map();
});

/** Loads the extension as a session whose machine names `copy` does. */
const loaded = (copy: string) => {
	vi.stubEnv(RECORD_COPY_VARIABLE, copy);
	const pi = {
		on: (name: string, handler: Handler) => handlers.set(name, handler),
	} as unknown as ExtensionAPI;
	keepQueue(pi, machine);
};

afterEach(async () => {
	await handlers.get("session_shutdown")?.({ type: "session_shutdown" }, {});
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	rmSync(root, { recursive: true, force: true });
});

it("says once, in its window, that the record's copy can't be written", async () => {
	// A file where the copy's folder should be.
	const blocked = join(root, "blocked");
	writeFileSync(blocked, "");
	const copy = join(blocked, "queue.json");
	loaded(copy);
	const notify = vi.fn();
	await started({ hasUI: true, ui: { notify } });

	await vi.advanceTimersByTimeAsync(KEEP_MS);
	await vi.advanceTimersByTimeAsync(KEEP_MS * 3);

	expect(notify.mock.calls).toEqual([
		[
			expect.stringContaining(`${RECORD_COPY_VARIABLE} names ${copy}`),
			"warning",
		],
	]);
});

it("says a name that is no whole path on its error output, with no window", async () => {
	const written = vi.spyOn(process.stderr, "write").mockReturnValue(true);
	loaded("queue.json");
	await started({ hasUI: false });

	await vi.advanceTimersByTimeAsync(KEEP_MS);
	await vi.advanceTimersByTimeAsync(KEEP_MS);

	expect(written.mock.calls.map(([said]) => String(said))).toEqual([
		expect.stringMatching(
			new RegExp(
				`^${RECORD_COPY_VARIABLE} names queue\\.json, which can't be written \\(it is no whole path\\)`,
			),
		),
	]);
});

it("says nothing where the machine names no copy", async () => {
	const pi = {
		on: (name: string, handler: Handler) => handlers.set(name, handler),
	} as unknown as ExtensionAPI;
	keepQueue(pi, machine);
	const notify = vi.fn();
	await started({ hasUI: true, ui: { notify } });

	await vi.advanceTimersByTimeAsync(KEEP_MS * 2);

	expect(notify).not.toHaveBeenCalled();
});
