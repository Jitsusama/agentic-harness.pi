/**
 * A plain pi behind its install, asked by a carry to come up on it
 * now: its follower hands the reload to its own prompt at once,
 * whatever its place in the spread, having run what the carry gave it
 * first, and says for itself that it leaves while that reload waits.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, expect, it } from "vitest";
import { follow } from "../../../extensions/reload-workflow/follow.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { startAgainOf } from "../../../lib/internal/reload/start-again.ts";
import { quietFor } from "../../support/until.ts";

const QUIET_MS = 40;

/** A spread no case waits out, so only an ask brings a reload. */
const DAY_MS = 24 * 60 * 60_000;

const dirs: string[] = [];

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
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	// A turn one case's reload took is not the next case's to wait on.
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

/**
 * A session running one version of an install named by a link, whose
 * link has moved onto another (`current`, it runs that one already),
 * and what it sent to its own prompt.
 */
async function session({ current = false }: { current?: boolean } = {}) {
	const install = mkdtempSync(join(tmpdir(), "install-"));
	dirs.push(install);
	const was = join(install, "versions", "aaaa");
	const now = join(install, "versions", "bbbb");
	mkdirSync(was, { recursive: true });
	mkdirSync(now, { recursive: true });
	const link = join(install, "current");
	symlinkSync(join("versions", "bbbb"), link);
	const prompted: string[] = [];
	const pi = {
		events: createEventBus(),
		sendUserMessage: (text: string) => prompted.push(text),
		appendEntry: () => undefined,
	};
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => "the-session",
			getSessionFile: () => "/logs/the-session.jsonl",
		},
		ui: { notify: () => undefined },
	};
	const follower = await follow(
		pi as never,
		ctx as never,
		settingsFor(link),
		() => ({ root: current ? now : was, install: now }),
		{
			env: {},
			quietMs: QUIET_MS,
			spreadMs: DAY_MS,
			extensions: "/nonexistent/extensions",
			startedAt: Date.now(),
		},
	);
	return { follower, prompted };
}

/** Whether its follower says the session leaves; nothing where unsaid. */
function leaves(): boolean | undefined {
	const offer = startAgainOf();
	if (offer === undefined || !("leaves" in offer)) return undefined;
	return typeof offer.leaves === "function" ? offer.leaves() : undefined;
}

it("hands its reload to its own prompt at once, whatever its place in the spread, what it was given run first", async () => {
	const { follower, prompted } = await session();
	follower?.consider();
	await quietFor(QUIET_MS, 4);
	expect(prompted, "its place in the spread hasn't come").toEqual([]);
	const ran: number[] = [];

	const answer = await startAgainOf()?.now(() => ran.push(prompted.length));

	expect(answer).toEqual({ leaving: true, by: "reload" });
	expect(ran, "run once, before the reload was handed on").toEqual([0]);
	expect(prompted).toEqual(["/harness reload"]);
});

it("stays, with nothing run, where it runs the version its install names", async () => {
	const { follower, prompted } = await session({ current: true });
	follower?.consider();
	const ran: number[] = [];

	const answer = await startAgainOf()?.now(() => ran.push(1));

	expect(answer).toEqual({ leaving: false });
	expect(ran).toEqual([]);
	expect(prompted).toEqual([]);
});

it("says that it leaves while its own reload waits on its prompt, and no longer once that is gone", async () => {
	await session();
	expect(leaves(), "not before it is asked").toBe(false);

	await startAgainOf()?.now();
	expect(leaves(), "while its reload waits").toBe(true);

	// As a reload that was called off leaves the slot.
	reloadSlot().request = undefined;
	expect(leaves(), "its reload called off, it stays").toBe(false);
});

it("says nothing of leaving at a later reload no carry asked for, once the one it was asked for was called off", async () => {
	await session();
	await startAgainOf()?.now();
	reloadSlot().request = undefined;
	expect(leaves(), "its reload called off, it stays").toBe(false);

	// As its own reload, at its place in the spread, is handed on.
	reloadSlot().request = { reason: "the install moved", by: "self" };

	expect(leaves(), "no carry was told it leaves by this one").toBe(false);
});
