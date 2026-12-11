/**
 * A session whose installed version was removed from under it: the
 * follower's own reading of the install's link, with no watch to hear.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { follow } from "../../../extensions/reload-workflow/follow.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import {
	type FollowState,
	onCode,
} from "../../../lib/internal/session/code.ts";
import { quietFor, until } from "../../support/until.ts";

const QUIET_MS = 40;
const dirs: string[] = [];

afterEach(async () => {
	// Stop the process's follower, so the next test starts on its own.
	await follow({} as never, { hasUI: false } as never, settingsFor(""), () => ({
		root: "",
	}));
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = false;
	slot.dispatchedAt = undefined;
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	// A turn one case's reload took is not the next case's to wait on.
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

/** An install of versions `aaaa` and `bbbb`, its link on `bbbb`. */
function installed(): { readonly versions: string; readonly link: string } {
	const install = mkdtempSync(join(tmpdir(), "install-"));
	dirs.push(install);
	const versions = join(install, "versions");
	for (const name of ["aaaa", "bbbb"])
		mkdirSync(join(versions, name), { recursive: true });
	const link = join(install, "current");
	symlinkSync(join("versions", "bbbb"), link);
	return { versions, link };
}

/**
 * A session running from `root`, since removed, whose settings name
 * the install at `link`: no git, so no watch hears anything.
 */
async function ranFrom(root: string, link: string) {
	rmSync(root, { recursive: true });
	const prompted: string[] = [];
	// What it says of following its install, said within the look itself.
	const states: (FollowState | undefined)[] = [];
	const pi = {
		events: createEventBus(),
		sendUserMessage: (text: string) => prompted.push(text),
		appendEntry: () => {},
	};
	onCode(pi.events, (said) => states.push(said.code.follow));
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => "the-session",
			getSessionFile: () => "/logs/the-session.jsonl",
		},
		ui: { notify: () => {} },
	};
	const follower = await follow(
		pi as never,
		ctx as never,
		settingsFor(link),
		// Its install is the one its settings name: it runs no tree.
		() => ({ root, install: join(dirname(root), "bbbb") }),
		{
			env: {},
			quietMs: QUIET_MS,
			spreadMs: 0,
			extensions: "/nonexistent/extensions",
			startedAt: Date.now(),
		},
	);
	expect(follower, "the session follows its install").toBeDefined();
	return { follower, prompted, states };
}

describe("a version removed from under its session", () => {
	it("comes up to the version its install's link leads onto", async () => {
		const { versions, link } = installed();
		const { follower, prompted, states } = await ranFrom(
			join(versions, "aaaa"),
			link,
		);

		follower?.consider();

		expect(states, "behind, said within the look").toContain("waiting");
		await until("the reload is asked for", () => prompted.length > 0);
		expect(prompted).toEqual(["/harness reload"]);
	});

	it("asks nothing while the link leads onto a version removed as well", async () => {
		const { versions, link } = installed();
		rmSync(join(versions, "bbbb"), { recursive: true });
		const { follower, prompted, states } = await ranFrom(
			join(versions, "aaaa"),
			link,
		);

		follower?.consider();

		// A reload would come only after a child process; this is said at once.
		expect(states, "not behind by the look itself").not.toContain("waiting");
		await quietFor(QUIET_MS, 4);
		expect(prompted).toEqual([]);
	});
});
