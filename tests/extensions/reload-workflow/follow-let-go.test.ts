/**
 * A follower that is stopped holds nothing of its runtime. A reload
 * loads the whole harness again, some 15 MB of code, and the runtime
 * before it is collected only once nothing of it is reachable; a
 * timer armed in its follower and left to fire kept it all until it
 * did. On 8 December a host test that reads the heap three seconds
 * after a reload failed on every fast machine for that: the turn's
 * give-back, ten seconds on, held the runtime just replaced.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, it } from "vitest";
import {
	follow,
	stopFollowing,
} from "../../../extensions/reload-workflow/follow.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { takeTurn, turnsFolder } from "../../../lib/internal/reload/turn.ts";
import { until } from "../../support/until.ts";

setFlagsFromString("--expose-gc");
const collect: () => void = runInNewContext("gc");

/** Long past any case here, so the give-back still waits when read. */
const SETTLE_MS = 60_000;

const dirs: string[] = [];

afterEach(() => {
	rmSync(turnsFolder(), { recursive: true, force: true });
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
});

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

/**
 * A runtime whose follower started and was stopped, as a reload stops
 * the one before it: what is left to reach it by.
 */
async function replaced(
	sessionId: string,
	settleMs: number,
): Promise<WeakRef<object>> {
	const install = mkdtempSync(join(tmpdir(), "install-"));
	dirs.push(install);
	const version = join(install, "versions", "aaaa");
	mkdirSync(version, { recursive: true });
	const link = join(install, "current");
	symlinkSync(join("versions", "aaaa"), link);
	const pi = {
		events: createEventBus(),
		sendUserMessage: () => {},
		appendEntry: () => {},
	};
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => sessionId,
			getSessionFile: () => `/logs/${sessionId}.jsonl`,
		},
		ui: { notify: () => {} },
	};
	await follow(
		pi as never,
		ctx as never,
		settingsFor(link),
		() => ({ root: version, install: version }),
		{ env: {}, quietMs: 40, settleMs, extensions: "/nonexistent/extensions" },
	);
	stopFollowing(ctx as never);
	return new WeakRef(ctx);
}

it("lets its runtime go once stopped, while its turn's give-back still waits", async () => {
	const runtime = await replaced("a", SETTLE_MS);

	await until("the stopped runtime is collected", () => {
		collect();
		return runtime.deref() === undefined;
	});
});

it("still gives the turn back as its start settles, stopped or not", async () => {
	// Taken a moment before its runtime starts, as the reload before it
	// took it: only a turn taken before the start is given back.
	takeTurn("b", { now: Date.now() - 10 });

	await replaced("b", 60);

	await until("the turn comes back", () => takeTurn("another"), 2_000);
});
