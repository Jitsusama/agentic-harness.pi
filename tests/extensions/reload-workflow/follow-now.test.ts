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
import { followLaid } from "../../../extensions/reload-workflow/room.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { startAgainOf } from "../../../lib/internal/reload/start-again.ts";
import {
	isRestartAsk,
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import { quietFor } from "../../support/until.ts";

const QUIET_MS = 40;

/** A spread no case waits out, so only an ask brings a reload. */
const DAY_MS = 24 * 60 * 60_000;

/** How far behind its install a carry found the session, past the bar. */
const BEHIND = "it runs harness aaaa, which its install left 60 minutes ago";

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
 * An extensions folder whose link moved after the process started, so
 * a reload would load it half from where it pointed first.
 */
function movedLinks(): { extensions: string; startedAt: number } {
	const root = mkdtempSync(join(tmpdir(), "extensions-"));
	dirs.push(root);
	const second = join(root, "second");
	mkdirSync(second);
	const extensions = join(root, "extensions");
	mkdirSync(extensions);
	symlinkSync(second, join(extensions, "the-proxy"));
	// Well before the link was made, so a coarse clock can't put them together.
	return { extensions, startedAt: Date.now() - 60_000 };
}

/**
 * A session running one version of an install named by a link, whose
 * link has moved onto another (`current`, it runs that one already),
 * and what it sent to its own prompt. With `holder`, its extension
 * links moved too, and that answers its ask to be started again.
 */
async function session({
	current = false,
	holder,
}: {
	current?: boolean;
	holder?: (ask: RestartAsk) => void;
} = {}) {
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
	const asks: number[] = [];
	pi.events.on(RESTART_ASK, (data) => {
		if (!isRestartAsk(data)) return;
		asks.push(prompted.length);
		holder?.(data);
	});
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
			...(holder === undefined
				? { extensions: "/nonexistent/extensions", startedAt: Date.now() }
				: movedLinks()),
		},
	);
	return { follower, prompted, asks };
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

	const answer = await startAgainOf()?.now(
		() => ran.push(prompted.length),
		BEHIND,
	);

	expect(answer).toEqual({ leaving: true, by: "reload" });
	expect(ran, "run once, before the reload was handed on").toEqual([0]);
	expect(prompted).toEqual(["/harness reload"]);
});

it("still answers once its room's follower, which follows nothing off a room, has started after it", async () => {
	const { prompted } = await session();

	// As each start of the extension does, after its follower.
	const laid = followLaid(
		{} as never,
		{ hasUI: true } as never,
		() => ({ root: "" }),
		{ env: {} },
	);

	expect(laid, "nothing follows a room's harness here").toBeUndefined();
	expect(await startAgainOf()?.now(undefined, BEHIND)).toEqual({
		leaving: true,
		by: "reload",
	});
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

it("stays, with nothing run or handed on, where the carry found it inside the bar its install sets", async () => {
	const { follower, prompted } = await session();
	follower?.consider();
	const ran: number[] = [];

	const answer = await startAgainOf()?.now(() => ran.push(1));

	expect(answer, "the carry goes on the code it runs").toEqual({
		leaving: false,
	});
	expect(ran).toEqual([]);
	expect(prompted, "its own reload waits its place in the spread").toEqual([]);
});

it("asks its holder for nothing over links that moved, where the carry found it inside the bar", async () => {
	const { asks } = await session({
		holder: (ask) => {
			ask.restarting = true;
		},
	});
	const ran: number[] = [];

	const answer = await startAgainOf()?.now(() => ran.push(1));

	expect(answer).toEqual({ leaving: false });
	expect(ran).toEqual([]);
	expect(asks, "no start again is asked").toEqual([]);
	expect(leaves(), "and it says nothing of leaving").toBe(false);
});

it("runs what it was given before its holder is asked to start it again over links that moved, and says it leaves", async () => {
	const { prompted, asks } = await session({
		holder: (ask) => {
			ask.restarting = true;
		},
	});
	const ran: number[] = [];

	const answer = await startAgainOf()?.now(() => ran.push(asks.length), BEHIND);

	expect(answer).toEqual({ leaving: true, by: "reload" });
	expect(ran, "run once, before its holder was asked").toEqual([0]);
	expect(asks, "its holder was asked once").toHaveLength(1);
	expect(prompted, "a reload would load the moved link half stale").toEqual([]);
	expect(leaves(), "it says so until its process has gone").toBe(true);
});

it("gives the session back where its holder won't start it again, and says why once asked again", async () => {
	const { prompted } = await session({
		holder: (ask) => {
			ask.why = "somebody may be looking at it";
		},
	});
	const ran: number[] = [];
	await startAgainOf()?.now(() => ran.push(1), BEHIND);

	expect(leaves(), "nothing is on its way").toBe(false);
	const again = await startAgainOf()?.now(() => ran.push(2), BEHIND);

	expect(again).toEqual({
		leaving: false,
		by: "reload",
		why: "its extension links moved (the-proxy), and it can't start again: somebody may be looking at it",
	});
	expect(ran, "what it was given the second time is not run").toEqual([1]);
	expect(prompted, "and it reloads over no moved link").toEqual([]);
});

it("says that it leaves while its own reload waits on its prompt, and no longer once that is gone", async () => {
	await session();
	expect(leaves(), "not before it is asked").toBe(false);

	await startAgainOf()?.now(undefined, BEHIND);
	expect(leaves(), "while its reload waits").toBe(true);

	// As a reload that was called off leaves the slot.
	reloadSlot().request = undefined;
	expect(leaves(), "its reload called off, it stays").toBe(false);
});

it("says nothing of leaving at a later reload no carry asked for, once the one it was asked for was called off", async () => {
	await session();
	await startAgainOf()?.now(undefined, BEHIND);
	reloadSlot().request = undefined;
	expect(leaves(), "its reload called off, it stays").toBe(false);

	// As its own reload, at its place in the spread, is handed on.
	reloadSlot().request = { reason: "the install moved", by: "self" };

	expect(leaves(), "no carry was told it leaves by this one").toBe(false);
});
