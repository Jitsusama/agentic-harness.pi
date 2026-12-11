/**
 * A host's conversation behind its install, asked by a carry to come
 * up on it now: its follower reloads it through its host at once,
 * whatever its place in the spread, having run what the carry gave it
 * first; says why where it stays; and says for itself that it leaves,
 * from the ask until its host has reloaded it or failed to.
 */

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
	follow,
	stopFollowing,
} from "../../../extensions/reload-workflow/follow.ts";
import { takeHostedLanding } from "../../../extensions/reload-workflow/hosted.ts";
import {
	type HostReloadRequest,
	installHost,
	withSession,
} from "../../../lib/core/session/index.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { startAgainOf } from "../../../lib/internal/reload/start-again.ts";
import { giveTurnBack, takeTurn } from "../../../lib/internal/reload/turn.ts";
import { onCode } from "../../../lib/internal/session/code.ts";
import {
	holdForMove,
	letMoveGo,
} from "../../../lib/internal/session/move-waiting.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../lib/mesh/worker-socket.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { sessionHost } from "../../support/session-host.ts";
import { quietFor, until } from "../../support/until.ts";

const QUIET_MS = 40;
const ID = "a";

/** A spread no case waits out, so only an ask brings a reload. */
const DAY_MS = 24 * 60 * 60_000;

/** How far behind its install a carry found the conversation, past the bar. */
const BEHIND = "it runs harness aaaa, which its install left 60 minutes ago";

/** The conversation's side of its follower, as its host runs it. */
interface Conversation {
	readonly ctx: object;
	readonly notices: string[];
	/** What the follower said of its code, each as `follow: why`. */
	readonly said: string[];
}

let install: string;
let uninstall: () => void;
let close: () => void;
/** What the host was asked to reload, in order. */
let asked: [string, HostReloadRequest][];
/** How the host's runner answers a reload. */
let runner: () => Promise<void>;
let conversation: Conversation | undefined;

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

/**
 * Start the conversation's follower, inside it, as its runtime's start
 * does; `more` is handed to it over a spread it never comes to.
 */
async function start(
	more: Record<string, unknown> = {},
): Promise<Conversation> {
	const notices: string[] = [];
	const said: string[] = [];
	const events = createEventBus();
	onCode(events, ({ code }) => {
		said.push([code.follow, code.why].filter(Boolean).join(": "));
	});
	const one: Conversation = {
		notices,
		said,
		ctx: {
			hasUI: false,
			isIdle: () => true,
			sessionManager: { getSessionId: () => ID },
			ui: { notify: (text: string) => notices.push(text) },
		},
	};
	const pi = {
		events,
		sendUserMessage: () => undefined,
		appendEntry: () => undefined,
	};
	await withSession(ID, () =>
		follow(
			pi as never,
			one.ctx as never,
			settingsFor(install),
			() => ({ root: install, install }),
			{
				env: {},
				quietMs: QUIET_MS,
				spreadMs: DAY_MS,
				settleMs: 0,
				turnRetryMs: 10,
				...more,
			},
		),
	);
	conversation = one;
	return one;
}

/** Land a change on the install and wait until the follower has heard. */
async function moved(one: Conversation): Promise<void> {
	writeFileSync(join(install, `${Date.now()}.txt`), "something to try");
	await git(install, "add", "-A");
	await git(install, "commit", "-qm", "feat: something to try");
	await until("it hears the move", () =>
		one.said.includes("waiting: its install moved"),
	);
}

/** What answers an ask to bring the conversation up now, if anything. */
function offered(one: Conversation) {
	return withSession(ID, () => startAgainOf(one.ctx as never));
}

/**
 * Ask as a carry does that found the conversation past the bar,
 * handing `before` to run as it goes.
 */
function ask(one: Conversation, before?: () => void) {
	return withSession(ID, () =>
		startAgainOf(one.ctx as never)?.now(before, BEHIND),
	);
}

/** Ask as a carry does that found the conversation inside the bar. */
function askUntold(one: Conversation, before?: () => void) {
	return withSession(ID, () => startAgainOf(one.ctx as never)?.now(before));
}

/** Whether its follower says the conversation leaves; nothing where unsaid. */
function leaves(one: Conversation): boolean | undefined {
	return withSession(ID, () => {
		const offer = startAgainOf(one.ctx as never);
		if (offer === undefined || !("leaves" in offer)) return undefined;
		return typeof offer.leaves === "function" ? offer.leaves() : undefined;
	});
}

beforeEach(async () => {
	install = await freshRepo("install");
	asked = [];
	conversation = undefined;
	// The new runtime takes the landing the old one left, as its start does.
	runner = async () => {
		if (conversation) takeHostedLanding(conversation.ctx as never);
	};
	const { host } = sessionHost({ pid: process.pid, startedAt: Date.now() });
	uninstall = installHost({
		...host,
		reload: async (id: string, request: HostReloadRequest) => {
			asked.push([id, request]);
			await withSession(id, () => runner());
		},
	});
	close = () => host.close(ID, "test cleanup");
});

afterEach(() => {
	letMoveGo(ID);
	if (conversation) {
		const { ctx } = conversation;
		withSession(ID, () => stopFollowing(ctx as never));
	}
	close();
	uninstall();
	disposeRepo(install);
	// A turn one case's reload took is not the next case's to wait on.
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

it("reloads it through its host at once, whatever its place in the spread, what it was given run first", async () => {
	const a = await start();
	await moved(a);
	await quietFor(QUIET_MS, 4);
	expect(asked, "its place in the spread hasn't come").toEqual([]);
	const ran: number[] = [];

	const answer = await ask(a, () => ran.push(asked.length));

	expect(answer).toEqual({ leaving: true, by: "reload" });
	await until("its host is asked", () => asked.length === 1);
	expect(ran, "run once, before its host was asked").toEqual([0]);
	expect(asked).toEqual([
		[ID, { reason: "feat: something to try", yieldsToMove: true }],
	]);
});

it("stays, with nothing run or said of why, where its install hasn't moved", async () => {
	const a = await start();
	const ran: number[] = [];

	const answer = await ask(a, () => ran.push(1));

	expect(answer).toEqual({ leaving: false });
	expect(ran).toEqual([]);
});

it("stays, its host asked for nothing, where the carry found it inside the bar its install sets", async () => {
	const a = await start();
	await moved(a);
	const ran: number[] = [];

	const answer = await askUntold(a, () => ran.push(1));

	expect(answer, "the carry goes on the code it runs").toEqual({
		leaving: false,
	});
	expect(ran).toEqual([]);
	expect(leaves(a), "it says nothing of leaving").toBe(false);
	await quietFor(QUIET_MS, 4);
	expect(asked, "its own reload waits its place in the spread").toEqual([]);
});

it("stays and says why where a move waits", async () => {
	const a = await start();
	await moved(a);
	holdForMove(ID, "penelope");
	const ran: number[] = [];

	const answer = await ask(a, () => ran.push(1));

	expect(answer).toEqual({
		leaving: false,
		by: "reload",
		why: "a move waits",
	});
	expect(ran, "nothing is left for a reload that isn't coming").toEqual([]);
	await quietFor(QUIET_MS, 4);
	expect(asked).toEqual([]);
});

it("stays and says why where another session has the machine's turn to reload", async () => {
	const a = await start();
	await moved(a);
	takeTurn("another");

	const answer = await ask(a);

	expect(answer).toEqual({
		leaving: false,
		by: "reload",
		why: "another session on this machine is reloading",
	});
	giveTurnBack("another");
});

it("stays where what it was given throws, saying what it threw, and keeps no turn", async () => {
	const a = await start();
	await moved(a);

	const answer = await ask(a, () => {
		throw new Error("the inbox can't be written");
	});

	expect(answer).toEqual({
		leaving: false,
		by: "reload",
		why: "the inbox can't be written",
	});
	await quietFor(QUIET_MS, 4);
	expect(asked, "its host is asked for nothing").toEqual([]);
	expect(takeTurn("another"), "the turn it took is given back").toBe(true);
});

it("says that it leaves from the ask until its host failed the reload, and why it stays after", async () => {
	let fail: (error: Error) => void = () => undefined;
	runner = () =>
		new Promise<void>((_, reject) => {
			fail = reject;
		});
	const a = await start();
	await moved(a);
	expect(leaves(a), "not before it is asked").toBe(false);

	await ask(a);
	await until("its host is asked", () => asked.length === 1);
	expect(leaves(a), "while its host has the reload").toBe(true);

	fail(new Error("runner busy"));
	await until("the failure is said", () => a.notices.length > 0);
	expect(leaves(a), "its host failed it, so it stays").toBe(false);
	expect(await ask(a)).toEqual({
		leaving: false,
		by: "reload",
		why: "its host could not reload it",
	});
});

it("runs what it is given and says it leaves, asking no second reload, where one is on its way", async () => {
	let release = () => {};
	runner = () =>
		new Promise<void>((resolve) => {
			release = resolve;
		});
	const a = await start();
	await moved(a);
	await ask(a);
	await until("its host is asked", () => asked.length === 1);
	const ran: number[] = [];

	const answer = await ask(a, () => ran.push(1));

	expect(answer).toEqual({ leaving: true, by: "reload" });
	expect(ran).toEqual([1]);
	release();
	await quietFor(QUIET_MS, 4);
	expect(asked, "the one reload").toHaveLength(1);
});

it("offers nothing once its follower has stopped", async () => {
	const a = await start();
	expect(offered(a), "offered while it follows").toBeDefined();

	withSession(ID, () => stopFollowing(a.ctx as never));

	expect(offered(a)).toBeUndefined();
});

it("offers nothing on a room's seat, whose own follower answers", async () => {
	const a = await start({
		env: { [WORKER_SOCKET_VARIABLE]: "/run/mycelium/worker.sock" },
	});

	expect(offered(a)).toBeUndefined();
});
