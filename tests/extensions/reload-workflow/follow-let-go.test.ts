/**
 * A follower that is stopped holds nothing of its runtime. A reload
 * loads the whole harness again, some 15 MB of code, and the runtime
 * before it is collected only once nothing of it is reachable; a
 * timer armed in its follower and left to fire kept it all until it
 * did. On 8 December a host test that reads the heap three seconds
 * after a reload failed on every fast machine for that: the turn's
 * give-back, ten seconds on, held the runtime just replaced.
 */

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, expect, it } from "vitest";
import {
	follow,
	stopFollowing,
	WAITING_ENTRY,
} from "../../../extensions/reload-workflow/follow.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { takeTurn, turnsFolder } from "../../../lib/internal/reload/turn.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { quietFor, until } from "../../support/until.ts";

setFlagsFromString("--expose-gc");
const collect: () => void = runInNewContext("gc");

const QUIET_MS = 40;
/** Long past any case here, so the give-back still waits when read. */
const LONG_SETTLE_MS = 60_000;
/** Under vitest's own limit, so a runtime still held is said by name. */
const COLLECTED_WITHIN_MS = 3_000;

const repos: string[] = [];

afterEach(() => {
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = false;
	slot.dispatchedAt = undefined;
	slot.awaitingTurn = undefined;
	slot.turnOwed = undefined;
	for (const repo of repos.splice(0)) disposeRepo(repo);
	rmSync(turnsFolder(), { recursive: true, force: true });
});

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

/**
 * A runtime of `sessionId` following a real install: what is left to
 * reach it by, how to stop it as a reload stops the one before it, and
 * why its log says it has not reloaded yet.
 */
async function started(sessionId: string, settleMs: number) {
	const install = await freshRepo("install");
	repos.push(install);
	const waiting: string[] = [];
	const pi = {
		events: createEventBus(),
		sendUserMessage: () => {},
		appendEntry: (type: string, data: unknown) => {
			if (type === WAITING_ENTRY) waiting.push(JSON.stringify(data));
		},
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
		settingsFor(install),
		() => ({ root: install, install }),
		{
			env: {},
			quietMs: QUIET_MS,
			spreadMs: 0,
			settleMs,
			// Asked again soon, so a refused follower holds a timer to ask by.
			turnRetryMs: 60_000,
			extensions: "/nonexistent/extensions",
		},
	);
	return {
		install,
		waiting,
		runtime: new WeakRef(ctx),
		stop: () => stopFollowing({ hasUI: true } as never),
	};
}

it("lets its runtime go once stopped, while its turn's give-back still waits", async () => {
	// As a runtime a reload replaces stands: it has its watch open, has
	// heard a move, was refused its turn and waits to ask again.
	takeTurn("another");
	const { install, waiting, runtime, stop } = await started(
		"a",
		LONG_SETTLE_MS,
	);
	writeFileSync(join(install, "new.txt"), "something to try");
	await git(install, "add", "-A");
	await git(install, "commit", "-qm", "feat: something to try");
	await until("it is refused its turn", () => waiting.length > 0);

	stop();

	await until(
		"the stopped runtime is collected",
		() => {
			collect();
			return runtime.deref() === undefined;
		},
		COLLECTED_WITHIN_MS,
	);
});

it("still gives the turn back as its start settles, stopped or not, and no sooner", async () => {
	// Taken a moment before its runtime starts, as the reload before it
	// took it: only a turn taken before the start is given back.
	expect(takeTurn("b", { now: Date.now() - 10 }), "the turn is b's").toBe(true);

	const { stop } = await started("b", 400);
	stop();

	await quietFor(QUIET_MS, 1);
	expect(takeTurn("another"), "a moment after the stop").toBe(false);
	await until(
		"the turn comes back",
		() => takeTurn("another"),
		2_000, // any time: the settle is 400 ms, and this only bounds a hang.
	);
});
