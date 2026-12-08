/**
 * A session that follows its install reloads only on its turn: one
 * session on the machine at a time, the rest keeping the code they run
 * until the turn is free.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	follow,
	stopFollowing,
	WAITING_ENTRY,
} from "../../../extensions/reload-workflow/follow.ts";
import { spreadOf } from "../../../lib/internal/reload/follow.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import {
	giveTurnBack,
	takeTurn,
	turnsFolder,
} from "../../../lib/internal/reload/turn.ts";
import {
	isRestartAsk,
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import { quietFor, until } from "../../support/until.ts";

const QUIET_MS = 40;
const RELOAD = ["/harness reload"];
/** A spread long enough that no case reaches a session's place in it. */
const LONG_SPREAD_MS = 60 * 60_000;
const dirs: string[] = [];

afterEach(async () => {
	// Stop the process's follower, so the next case starts on its own.
	await follow({} as never, { hasUI: false } as never, settingsFor(""), () => ({
		root: "",
	}));
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = false;
	slot.dispatchedAt = undefined;
	slot.awaitingTurn = undefined;
	slot.turnOwed = undefined;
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

/** An extensions folder whose link moved after the process started. */
function movedLinks(): { extensions: string; startedAt: number } {
	const root = mkdtempSync(join(tmpdir(), "extensions-"));
	dirs.push(root);
	const second = join(root, "second");
	mkdirSync(second);
	const extensions = join(root, "extensions");
	mkdirSync(extensions);
	symlinkSync(second, join(extensions, "the-proxy"));
	return { extensions, startedAt: Date.now() - 60_000 };
}

/**
 * A session whose install's link has moved onto another version than
 * the one it runs, and what it sent to its own prompt.
 */
async function behind({
	sessionId = "the-session",
	idle = true,
	// Whether pi rests, where a case changes it as it goes.
	isIdle,
	spreadMs = 0,
	// pi refuses this runtime's prompt, as it does a stale one's.
	refusesPrompt = false,
	extensions = "/nonexistent/extensions",
	startedAt = Date.now(),
	// How its holder answers a restart, if anything here answers one.
	answer,
	// Whether it runs a tree rather than its install, as a case changes it.
	swapped,
	settleMs,
	turnRetryMs,
	owedRetryMs,
}: {
	sessionId?: string;
	idle?: boolean;
	isIdle?: () => boolean;
	spreadMs?: number;
	refusesPrompt?: boolean;
	extensions?: string;
	startedAt?: number;
	answer?: (ask: RestartAsk) => void;
	swapped?: () => boolean;
	settleMs?: number;
	turnRetryMs?: number;
	owedRetryMs?: number;
} = {}) {
	const install = mkdtempSync(join(tmpdir(), "install-"));
	dirs.push(install);
	const was = join(install, "versions", "aaaa");
	const now = join(install, "versions", "bbbb");
	mkdirSync(was, { recursive: true });
	mkdirSync(now, { recursive: true });
	// A tree of its own, which is no version of the install.
	const tree = join(install, "tree");
	mkdirSync(tree);
	const link = join(install, "current");
	symlinkSync(join("versions", "bbbb"), link);
	const prompted: string[] = [];
	const entries: { type: string; data: unknown }[] = [];
	const pi = {
		events: createEventBus(),
		sendUserMessage: (text: string) => {
			if (refusesPrompt) throw new Error("this runtime is stale");
			prompted.push(text);
		},
		appendEntry: (type: string, data: unknown) => entries.push({ type, data }),
	};
	pi.events.on(RESTART_ASK, (data) => {
		if (isRestartAsk(data)) answer?.(data);
	});
	const ctx = {
		hasUI: true,
		isIdle: isIdle ?? (() => idle),
		sessionManager: {
			getSessionId: () => sessionId,
			getSessionFile: () => `/logs/${sessionId}.jsonl`,
		},
		ui: { notify: () => {} },
	};
	const follower = await follow(
		pi as never,
		ctx as never,
		settingsFor(link),
		() => ({ root: swapped?.() ? tree : was, install: now }),
		{
			env: {},
			quietMs: QUIET_MS,
			spreadMs,
			extensions,
			startedAt,
			...(settleMs === undefined ? {} : { settleMs }),
			...(turnRetryMs === undefined ? {} : { turnRetryMs }),
			...(owedRetryMs === undefined ? {} : { owedRetryMs }),
		},
	);
	return {
		follower,
		prompted,
		entries,
		stop: () => stopFollowing(ctx as never),
	};
}

/** Why the session's log says it has not reloaded yet. */
const waitingOn = (entries: { type: string; data: unknown }[]) =>
	entries
		.filter((entry) => entry.type === WAITING_ENTRY)
		.map((entry) => (entry.data as { reason: string }).reason);

describe("a reload after the install moved", () => {
	it("waits while another session on the machine holds the turn, saying so once", async () => {
		takeTurn("another");
		const { follower, prompted, entries } = await behind({ idle: false });

		follower?.consider(true);
		await quietFor(QUIET_MS, 4);
		follower?.consider(true);
		await quietFor(QUIET_MS, 4);

		expect(prompted, "it keeps the code it runs").toEqual([]);
		expect(reloadSlot().request, "and asks for no reload").toBeUndefined();
		expect(waitingOn(entries)).toEqual([
			"another session on this machine is reloading",
		]);
	});

	it("goes at the next run's end once the turn is free, and holds the turn itself", async () => {
		takeTurn("another");
		const { follower, prompted } = await behind({ idle: false });
		follower?.consider(true);
		await quietFor(QUIET_MS, 4);

		giveTurnBack("another");
		follower?.consider(true);

		await until("the reload is asked for", () => prompted.length > 0);
		expect(prompted).toEqual(RELOAD);
		expect(takeTurn("a third"), "the turn is the reloading session's").toBe(
			false,
		);
	});

	it("asks again by itself once idle, without waiting for a run to end", async () => {
		takeTurn("another");
		const { follower, prompted } = await behind({ turnRetryMs: 20 });
		follower?.consider();
		await quietFor(QUIET_MS, 4);
		expect(prompted, "while the turn is held").toEqual([]);

		giveTurnBack("another");

		await until("the reload is asked for", () => prompted.length > 0);
		expect(prompted).toEqual(RELOAD);
	});

	it("asks again much sooner while a turn put off waits on its reload, so the hold is likely to pay", async () => {
		takeTurn("another");
		reloadSlot().turnOwed = true;
		const { follower, prompted } = await behind({
			turnRetryMs: 60 * 60_000,
			owedRetryMs: 20,
		});
		follower?.consider();
		await quietFor(QUIET_MS, 4);
		expect(prompted, "while the turn is held").toEqual([]);

		giveTurnBack("another");

		await until("the reload is asked for", () => prompted.length > 0);
		expect(prompted).toEqual(RELOAD);
	});

	it("asks no sooner than any refused session while no turn is put off", async () => {
		takeTurn("another");
		const { follower, prompted } = await behind({
			turnRetryMs: 60 * 60_000,
			owedRetryMs: 20,
		});
		follower?.consider();
		giveTurnBack("another");

		await quietFor(QUIET_MS, 4);

		expect(prompted, "with the turn free and none put off").toEqual([]);
	});

	it("says it waits its turn while another session holds it, so what would start a run is held", async () => {
		takeTurn("another");
		const { follower } = await behind();

		follower?.consider(true);

		expect(reloadSlot()).toMatchObject({ awaitingTurn: true });
	});

	it("says so while its reload is handed on, until it is asked for", async () => {
		const { follower, prompted } = await behind();

		follower?.consider(true);

		expect(reloadSlot().request, "not asked for yet").toBeUndefined();
		expect(reloadSlot()).toMatchObject({ awaitingTurn: true });
		// Asked for within the case, so the next starts with none in flight.
		await until("the reload is asked for", () => prompted.length > 0);
		expect(reloadSlot().awaitingTurn, "once asked for").toBeUndefined();
	});

	it("goes on saying so through a look that comes while its reload is handed on", async () => {
		const { follower, prompted } = await behind();
		follower?.consider(true);

		follower?.consider();

		expect(reloadSlot()).toMatchObject({ awaitingTurn: true });
		// Asked for within the case, so the next starts with none in flight.
		await until("the reload is asked for", () => prompted.length > 0);
	});

	it("says so no longer once it stops following", async () => {
		takeTurn("another");
		const { follower, stop } = await behind();
		follower?.consider(true);

		stop();

		expect(reloadSlot().awaitingTurn, "once stopped").toBeUndefined();
	});

	it("says so no longer once its reload is asked for", async () => {
		takeTurn("another");
		const { follower, prompted } = await behind({ turnRetryMs: 20 });
		follower?.consider(true);

		giveTurnBack("another");

		await until("the reload is asked for", () => prompted.length > 0);
		expect(reloadSlot().awaitingTurn, "once asked for").toBeUndefined();
		expect(reloadSlot().request).toMatchObject({ by: "self" });
	});

	it("says so no longer once a run is under way, which nothing is held for", async () => {
		takeTurn("another");
		let idle = true;
		const { follower } = await behind({ isIdle: () => idle });
		follower?.consider(true);

		idle = false;
		follower?.consider();

		expect(reloadSlot().awaitingTurn, "with a run under way").toBeUndefined();
	});

	it("does not say so over a moved link, which no reload can follow", async () => {
		takeTurn("another");
		const { follower } = await behind({ ...movedLinks() });

		follower?.consider(true);

		expect(reloadSlot().awaitingTurn, "over a moved link").toBeUndefined();
	});

	it("asks again after a run's end without waiting its place in the spread", async () => {
		expect(
			spreadOf("the-session", LONG_SPREAD_MS),
			"its place in the spread is far off",
		).toBeGreaterThan(60_000);
		takeTurn("another");
		const { follower, prompted } = await behind({
			spreadMs: LONG_SPREAD_MS,
			turnRetryMs: 20,
		});
		follower?.consider(true);

		giveTurnBack("another");

		await until("the reload is asked for", () => prompted.length > 0, 1_000);
		expect(prompted).toEqual(RELOAD);
	});

	it("waits its place in the spread again once another run has begun since", async () => {
		takeTurn("another");
		let idle = true;
		const { follower, prompted } = await behind({
			isIdle: () => idle,
			spreadMs: LONG_SPREAD_MS,
			turnRetryMs: 20,
		});
		follower?.consider(true);
		idle = false;
		await quietFor(QUIET_MS, 4);

		idle = true;
		giveTurnBack("another");
		follower?.consider();
		await quietFor(QUIET_MS, 4);

		expect(prompted, "an idle session waits its place").toEqual([]);
	});

	it("waits its place in the spread anew once it follows again, whatever it was refused before", async () => {
		takeTurn("another");
		let onTree = false;
		const { follower, prompted } = await behind({
			spreadMs: LONG_SPREAD_MS,
			swapped: () => onTree,
		});
		follower?.consider(true);
		onTree = true;
		follower?.consider();

		onTree = false;
		giveTurnBack("another");
		follower?.consider();
		await quietFor(QUIET_MS, 4);

		expect(prompted, "an idle session waits its place").toEqual([]);
	});

	it("keeps its turn a moment into the runtime its reload starts, then gives it back", async () => {
		const { follower, prompted } = await behind();
		follower?.consider(true);
		await until("the reload is asked for", () => prompted.length > 0);

		// The runtime the reload starts follows anew, as every start does.
		await behind({ settleMs: 400 });

		await quietFor(QUIET_MS, 1);
		expect(takeTurn("a third"), "a moment into the new runtime").toBe(false);
		await until(
			"the turn comes back",
			() => takeTurn("a third"),
			2_000, // any time: the settle is 400 ms, and this only bounds a hang.
		);
	});

	it("gives back no turn it took itself since it started, as its start settles", async () => {
		const { follower, prompted } = await behind({ settleMs: 60 });
		follower?.consider(true);
		await until("the reload is asked for", () => prompted.length > 0);

		await quietFor(QUIET_MS, 4);

		expect(takeTurn("a third"), "the reload it asked for holds it").toBe(false);
	});

	it("gives back no turn another session holds as it starts", async () => {
		takeTurn("another");

		await behind({ settleMs: 20 });
		await quietFor(QUIET_MS, 4);

		expect(takeTurn("a third"), "another's turn stands").toBe(false);
	});

	it("gives its turn back when its own prompt refuses the reload", async () => {
		const { follower } = await behind({ refusesPrompt: true });

		follower?.consider(true);

		await until("the turn comes back", () => takeTurn("a third"));
		expect(reloadSlot().request, "and its request with it").toBeUndefined();
	});

	it("holds the turn while its holder starts it again over a moved link", async () => {
		let asked = 0;
		const { follower, prompted } = await behind({
			...movedLinks(),
			answer: (ask) => {
				asked += 1;
				ask.restarting = true;
			},
		});

		follower?.consider(true);

		await until("the restart is asked for", () => asked > 0);
		await quietFor(QUIET_MS, 4);
		expect(prompted, "it starts again rather than reload").toEqual([]);
		expect(takeTurn("a third"), "a start costs what a reload does").toBe(false);
		expect(
			takeTurn("a third", { alive: () => false }),
			"the turn outlives the process its holder ends",
		).toBe(false);
	});

	it("starts nothing again over a moved link while another holds the turn", async () => {
		takeTurn("another");
		let asked = 0;
		const { follower } = await behind({
			...movedLinks(),
			answer: (ask) => {
				asked += 1;
				ask.restarting = true;
			},
		});

		follower?.consider(true);
		await quietFor(QUIET_MS, 4);

		expect(asked, "restarts asked of its holder").toBe(0);
	});

	it("asks its holder for no start over a moved link while a turn put off is owed, which a start would lose", async () => {
		let asked = 0;
		const { follower, prompted } = await behind({
			...movedLinks(),
			answer: (ask) => {
				asked += 1;
				ask.restarting = true;
			},
		});
		reloadSlot().turnOwed = true;

		follower?.consider(true);
		await quietFor(QUIET_MS, 4);

		expect(asked, "restarts asked of its holder").toBe(0);
		expect(prompted, "reloads asked of its prompt").toEqual([]);
		expect(takeTurn("a third"), "its turn came back").toBe(true);
	});

	it("gives its turn back when its holder can't start it again", async () => {
		let asked = 0;
		const { follower } = await behind({
			...movedLinks(),
			answer: (ask) => {
				asked += 1;
				ask.why = "nothing holds this pi";
			},
		});

		follower?.consider(true);

		await until("the restart is asked for", () => asked > 0);
		await until("the turn comes back", () => takeTurn("a third"));
	});
});
