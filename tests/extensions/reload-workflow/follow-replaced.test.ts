/**
 * A runtime's follower is replaced by the next runtime's, and a reload
 * can land while the first is still starting its watch: reading where
 * each install stands takes a moment, longer on a busy machine. The
 * replaced one must end up watching nothing. On 8 December a host's
 * heap kept a whole old version alive through a watch such a runtime
 * had opened after it was replaced, which nothing was left to close.
 */

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	follow,
	stopFollowing,
} from "../../../extensions/reload-workflow/follow.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { watchHeads } from "../../../lib/internal/reload/follow.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { quietFor, until } from "../../support/until.ts";

const QUIET_MS = 40;
const repos: string[] = [];

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

afterEach(async () => {
	// Stop the process's follower, so the next test starts on its own.
	await follow({} as never, { hasUI: false } as never, settingsFor(""), () => ({
		root: "",
	}));
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = false;
	slot.dispatchedAt = undefined;
	slot.awaitingTurn = undefined;
	for (const repo of repos.splice(0)) disposeRepo(repo);
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

/** One runtime of a session on `install`: its follower, starting. */
function runtime(install: string) {
	const seen = { looks: 0, prompted: [] as string[] };
	const pi = {
		events: createEventBus(),
		sendUserMessage: (text: string) => seen.prompted.push(text),
		appendEntry: () => {},
	};
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: { getSessionId: () => "the-session" },
	};
	const started = follow(
		pi as never,
		ctx as never,
		settingsFor(install),
		() => {
			seen.looks += 1;
			return { root: install, install };
		},
		{ env: {}, quietMs: QUIET_MS, spreadMs: 0 },
	);
	// What it looked at to say what it runs, before it waited on anything.
	const lookedAtStart = seen.looks;
	return { seen, started, lookedAtStart };
}

describe("a follower replaced while its watch was still starting", () => {
	it("watches nothing once it has started, and the one after it follows", async () => {
		const install = await freshRepo("install");
		repos.push(install);
		// The second starts before the first's watch is in place, as a
		// reload's runtime does on a busy machine.
		const replaced = runtime(install);
		const live = runtime(install);
		await Promise.all([replaced.started, live.started]);
		const lookedByThen = replaced.seen.looks;

		writeFileSync(join(install, "new.txt"), "something to try");
		await git(install, "add", "-A");
		await git(install, "commit", "-qm", "feat: something to try");

		await until(
			"the live runtime asks for its reload",
			() => live.seen.prompted.length > 0,
		);
		await quietFor(QUIET_MS);
		expect(live.seen.prompted).toEqual(["/harness reload"]);
		expect(replaced.seen.prompted, "the replaced one asks nothing").toEqual([]);
		expect(
			replaced.seen.looks - lookedByThen,
			"the replaced one heard no move",
		).toBe(0);
	});

	it("hears nothing of a move made before it started", async () => {
		const install = await freshRepo("install");
		repos.push(install);
		// The code that is loaded is the install's first commit, and the
		// install moves before either runtime starts: each watch says that
		// move as it comes into place, the replaced runtime's too.
		(await watchHeads([install], () => {}, QUIET_MS))();
		writeFileSync(join(install, "new.txt"), "something to try");
		await git(install, "add", "-A");
		await git(install, "commit", "-qm", "feat: something to try");
		const replaced = runtime(install);
		const live = runtime(install);
		await Promise.all([replaced.started, live.started]);

		await until(
			"the live runtime asks for its reload",
			() => live.seen.prompted.length > 0,
		);
		await quietFor(QUIET_MS);
		expect(replaced.seen.prompted, "the replaced one asks nothing").toEqual([]);
		expect(
			replaced.seen.looks - replaced.lookedAtStart,
			"nor looks again at what it runs",
		).toBe(0);
	});

	it("leaves the live runtime's stop where the session finds it", async () => {
		const install = await freshRepo("install");
		repos.push(install);
		const replaced = runtime(install);
		const live = runtime(install);
		await Promise.all([replaced.started, live.started]);

		stopFollowing({ hasUI: true } as never);
		writeFileSync(join(install, "new.txt"), "something to try");
		await git(install, "add", "-A");
		await git(install, "commit", "-qm", "feat: something to try");

		await quietFor(QUIET_MS * 6);
		expect(live.seen.prompted, "stopped, it asks nothing").toEqual([]);
		expect(replaced.seen.prompted, "nor does the replaced one").toEqual([]);
	});

	it("answers no follower, since it follows nothing", async () => {
		const install = await freshRepo("install");
		repos.push(install);
		const replaced = runtime(install);
		const live = runtime(install);

		expect(await replaced.started).toBeUndefined();
		expect(await live.started).toBeDefined();
	});
});
