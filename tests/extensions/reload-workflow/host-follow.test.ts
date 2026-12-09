/**
 * A host's conversations follow the install as plain pi does: when it
 * moves, each conversation asks its host to reload it alone between its
 * runs, and its new runtime says the move was its own, not anybody's
 * ask. Each has its own follower, so one conversation's start or close
 * leaves the others following.
 */

import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, expect, it } from "vitest";
import {
	type Follower,
	follow,
	MOVE_TOOK_HOSTS,
	stopFollowing,
} from "../../../extensions/reload-workflow/follow.ts";
import {
	hostedReloadReason,
	takeHostedLanding,
} from "../../../extensions/reload-workflow/hosted.ts";
import { landedText } from "../../../extensions/reload-workflow/lifecycle.ts";
import {
	type HostReloadRequest,
	installHost,
	withSession,
} from "../../../lib/core/session/index.ts";
import {
	type CarryHold,
	holdForCarry,
} from "../../../lib/internal/carry/under-way.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import {
	type ReloadLanded,
	reloadSlot,
} from "../../../lib/internal/reload/slot.ts";
import { giveTurnBack, takeTurn } from "../../../lib/internal/reload/turn.ts";
import { onCode } from "../../../lib/internal/session/code.ts";
import {
	holdForMove,
	letMoveGo,
} from "../../../lib/internal/session/move-waiting.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { sessionHost } from "../../support/session-host.ts";
import { quietFor, until } from "../../support/until.ts";

setFlagsFromString("--expose-gc");
const collect: () => void = runInNewContext("gc");

const QUIET_MS = 40;
const IDS = ["a", "b"] as const;

/** One conversation's side of the follower, as its host runs it. */
interface Conversation {
	readonly ctx: object;
	readonly notices: string[];
	readonly prompted: string[];
	/** What the follower wrote to the session's log. */
	readonly entries: unknown[];
	/** What the follower said of its code, each as `follow: why`. */
	readonly said: string[];
	busy: boolean;
	follower?: Follower;
	/** What only its follower holds of this runtime, to tell when it is let go. */
	runtime?: WeakRef<object>;
}

let install: string;
let uninstall: () => void;
let closeAll: () => void;
/** What the host was asked to reload, in order. */
let asked: [string, HostReloadRequest][];
/** The landing each conversation's new runtime took, by conversation. */
let landings: Map<string, ReloadLanded | undefined>;
/** How the host's runner answers a reload. */
let runner: (id: string) => Promise<void>;
let conversations: Map<string, Conversation>;

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

/** Start conversation `id`'s follower, inside it, as its runtime's start does. */
async function start(
	id: string,
	more: { turnRetryMs?: number; owedRetryMs?: number; settleMs?: number } = {},
): Promise<Conversation> {
	const notices: string[] = [];
	const prompted: string[] = [];
	const entries: unknown[] = [];
	const said: string[] = [];
	const events = createEventBus();
	onCode(events, ({ code }) => {
		said.push([code.follow, code.why].filter(Boolean).join(": "));
	});
	const conversation: Conversation = {
		notices,
		prompted,
		entries,
		said,
		busy: false,
		ctx: {
			// No screen: a background conversation follows too.
			hasUI: false,
			isIdle: () => !conversation.busy,
			sessionManager: { getSessionId: () => id },
			ui: { notify: (text: string) => notices.push(text) },
		},
	};
	await followIn(conversation, id, events, more);
	conversations.set(id, conversation);
	return conversation;
}

/**
 * Start `conversation`'s follower. What its runtime hands it is made
 * here, in a scope nothing of the conversation closes over, so only
 * the follower holds it and a case can tell when it is let go.
 */
async function followIn(
	conversation: Conversation,
	id: string,
	events: ReturnType<typeof createEventBus>,
	more: { turnRetryMs?: number; owedRetryMs?: number; settleMs?: number },
): Promise<void> {
	const { prompted, entries, ctx } = conversation;
	const pi = {
		events,
		sendUserMessage: (text: string) => prompted.push(text),
		appendEntry: (_type: string, data: unknown) => entries.push(data),
	};
	conversation.runtime = new WeakRef(pi);
	conversation.follower = await withSession(id, () =>
		follow(
			pi as never,
			ctx as never,
			settingsFor(install),
			() => ({ root: install, install }),
			// One conversation reloads at a time, so the second asks again
			// shortly after the first has settled.
			{
				env: {},
				quietMs: QUIET_MS,
				spreadMs: 0,
				settleMs: 0,
				turnRetryMs: 10,
				...more,
			},
		),
	);
}

async function land(message: string): Promise<void> {
	writeFileSync(join(install, `${Date.now()}.txt`), message);
	await git(install, "add", "-A");
	await git(install, "commit", "-qm", message);
}

beforeEach(async () => {
	install = await freshRepo("install");
	asked = [];
	landings = new Map();
	conversations = new Map();
	// The new runtime takes the landing the old one left, as its start does.
	runner = async (id) => {
		const ctx = conversations.get(id)?.ctx;
		landings.set(id, ctx ? takeHostedLanding(ctx as never) : undefined);
	};
	const { host } = sessionHost({ pid: process.pid, startedAt: Date.now() });
	uninstall = installHost({
		...host,
		reload: async (id: string, request: HostReloadRequest) => {
			asked.push([id, request]);
			await withSession(id, () => runner(id));
		},
	});
	closeAll = () => {
		for (const id of IDS) host.close(id, "test cleanup");
	};
});

afterEach(() => {
	for (const [id, conversation] of conversations)
		withSession(id, () => stopFollowing(conversation.ctx as never));
	closeAll();
	uninstall();
	disposeRepo(install);
	// A turn one case's reload took is not the next case's to wait on.
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

it("reloads each conversation through its host, saying the move was its own", async () => {
	const [a, b] = [await start("a"), await start("b")];
	expect(a.follower, "a conversation without a screen follows").toBeDefined();

	await land("feat: something to try");
	await until("both conversations ask", () => asked.length === 2);

	// The follower's own yields to a move, which the host honours once idle.
	const want = { reason: "feat: something to try", yieldsToMove: true };
	expect(
		[...asked].sort(([x], [y]) => x.localeCompare(y)),
		"B's start left A following",
	).toEqual([
		["a", want],
		["b", want],
	]);
	const landed = landings.get("a");
	expect(landed).toEqual({ reason: "feat: something to try", by: "self" });
	expect(landed && landedText(landed, { root: install, install })).toMatch(
		/^Reloaded between runs, because the install moved: feat: something to try\./,
	);
	expect([a.prompted, b.prompted], "nothing goes through the prompt").toEqual([
		[],
		[],
	]);
});

// The give-back armed in the runtime a hosted reload replaces is the
// one that kept it: on 8 December each such reload held the runtime
// before it for the ten seconds the turn settles in.
it("lets go of the runtime its reload replaced, while the turn's give-back still waits", async () => {
	const a = await start("a", { settleMs: 60_000 });
	await land("feat: something to try");
	await until("its reload lands", () => landings.has("a"));
	await quietFor(QUIET_MS, 1);
	expect(takeTurn("another"), "the reload's turn is still held").toBe(false);

	// As the runtime the reload started does to the one before it.
	withSession("a", () => stopFollowing(a.ctx as never));
	a.follower = undefined;

	await until(
		"the replaced runtime is collected",
		() => {
			collect();
			return a.runtime?.deref() === undefined;
		},
		3_000, // under vitest's own limit, so one still held is said by name.
	);
});

it("reloads one conversation at a time, the next once the first has landed", async () => {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const landing = runner;
	runner = async (id) => {
		await held;
		await landing(id);
	};
	await start("a");
	await start("b");

	await land("feat: something to try");
	await until("one conversation asks", () => asked.length > 0);
	await quietFor(QUIET_MS, 4);
	expect(asked, "while the first is still reloading").toHaveLength(1);
	expect(
		IDS.map((id) => withSession(id, () => reloadSlot().awaitingTurn)),
		"its host carries the reload out, so nothing is held for a turn",
	).toEqual([undefined, undefined]);

	release();
	await until("the other asks", () => asked.length === 2);
	expect(asked.map(([id]) => id).sort()).toEqual(["a", "b"]);
});

it("asks no sooner for a turn put off, which only a plain pi's follower waits on", async () => {
	takeTurn("another");
	const a = await start("a", { turnRetryMs: 60 * 60_000, owedRetryMs: 20 });
	withSession("a", () => {
		reloadSlot().turnOwed = true;
	});
	await land("feat: something to try");
	await until("it is refused the turn", () =>
		a.entries.some((entry) =>
			JSON.stringify(entry).includes("another session on this machine"),
		),
	);

	giveTurnBack("another");
	await quietFor(QUIET_MS, 4);

	expect(asked, "with the turn free, before its own time to ask").toEqual([]);
});

it("gives the turn back at once when its host fails the reload", async () => {
	runner = async (id) => {
		if (asked.length === 1) throw new Error(`the host could not reload ${id}`);
	};
	await start("a");
	await start("b");

	await land("feat: something to try");

	await until("the other conversation asks", () => asked.length === 2);
	expect(new Set(asked.map(([id]) => id)), "each asked once").toEqual(
		new Set(["a", "b"]),
	);
});

it("names a second move in the landing while its host still holds the reload", async () => {
	let release = () => {};
	const held = new Promise<void>((resolve) => {
		release = resolve;
	});
	const landed = runner;
	runner = async (id) => {
		await held;
		await landed(id);
	};
	const a = await start("a");

	await land("feat: something to try");
	await until("the reload is asked for", () => asked.length === 1);
	await land("fix: something else");
	// The retelling asks git what came in, which a loaded machine took
	// longer than a few watches to answer (11 November), so it is waited for.
	await until("the reload is retold", () =>
		/something else/.test(hostedReloadReason(a.ctx as never) ?? ""),
	);
	release();
	await until("it lands", () => landings.has("a"));

	expect(landings.get("a")?.reason).toMatch(/something to try/);
	expect(landings.get("a")?.reason).toMatch(/something else/);
	expect(asked, "the host is asked once").toHaveLength(1);
});

it("waits for a busy conversation's run to end", async () => {
	const a = await start("a");
	a.busy = true;

	await land("feat: something to try");
	await quietFor(QUIET_MS, 4);
	expect(asked, "nothing reloads while the run goes on").toEqual([]);

	a.busy = false;
	a.follower?.consider(true);
	await until("the reload is asked for", () => asked.length === 1);
	expect(asked).toEqual([
		["a", { reason: "feat: something to try", yieldsToMove: true }],
	]);
});

it("tells its presence that it follows, then that its host could not reload it", async () => {
	runner = async () => {
		throw new Error("runner busy");
	};
	const a = await start("a");
	const first = [...a.said];

	await land("feat: something to try");
	await until("the failure is said", () => a.notices.length > 0);
	a.follower?.consider();
	await quietFor(QUIET_MS, 4);

	expect(first).toEqual(["following"]);
	expect(a.said).toEqual([
		"following",
		"waiting: its install moved",
		"waiting: its host could not reload it",
	]);
});

it("says a reload its host failed once, and doesn't ask again at every look", async () => {
	runner = async () => {
		throw new Error("runner busy");
	};
	const a = await start("a");

	await land("feat: something to try");
	await until("the failure is said", () => a.notices.length > 0);
	a.follower?.consider();
	a.follower?.consider(true);
	await quietFor(QUIET_MS, 4);

	expect(asked).toHaveLength(1);
	expect(a.notices).toEqual([
		"Nothing was reloaded: the host could not reload this conversation: runner busy.",
	]);
});

it("asks again once a carry begun as it asked lets go, not taking the carry for a host that failed", async () => {
	// The host refuses a reload under a carry; a carry begun while git
	// was asked once put the reload off ten minutes as a failed host.
	const landed = runner;
	let hold: CarryHold | undefined;
	runner = async () => {
		hold = holdForCarry("a", "penelope");
		throw new Error("its work is being carried to penelope");
	};
	const a = await start("a");
	try {
		await land("feat: something to try");
		await until("the host's refusal is said", () => a.notices.length > 0);
		runner = landed;
	} finally {
		hold?.release();
	}

	a.follower?.consider(true);
	await until("it asks again once the carry lets go", () => asked.length === 2);
	await until("it lands", () => landings.has("a"));
});

it("stops a closed conversation's follower and leaves the others following", async () => {
	const a = await start("a");
	await start("b");

	withSession("a", () => stopFollowing(a.ctx as never));
	await land("feat: something to try");
	await until("B asks", () => asked.length > 0);
	await quietFor(QUIET_MS, 4);

	expect(asked).toEqual([
		["b", { reason: "feat: something to try", yieldsToMove: true }],
	]);
});

// 5BACCAC3's F98 on #2029: the host refuses the follower's reload under
// a move taken as the run ended. The follower waits that out as it does
// a move it saw, saying nothing and asking again once the move lets go.
it("waits out a host's refusal under a move taken as it asked, saying nothing", async () => {
	const landed = runner;
	runner = async () => {
		holdForMove("a", "background");
		throw new Error("a move to background waits");
	};
	const a = await start("a");
	try {
		await land("feat: something to try");
		await until("the host refuses", () => asked.length === 1);
		await quietFor(QUIET_MS, 4);
		expect(a.notices, "nothing is said").toEqual([]);
		expect(a.entries, "what the host said is kept in the log").toContainEqual(
			expect.objectContaining({
				reason: MOVE_TOOK_HOSTS,
				to: "background",
				why: "a move to background waits",
			}),
		);
		runner = landed;
		// A look while the move still holds asks nothing of the host.
		a.follower?.consider(true);
		await quietFor(QUIET_MS, 4);
		expect(asked, "it stays put while the move holds").toHaveLength(1);
	} finally {
		letMoveGo("a");
	}

	a.follower?.consider(true);
	await until("it asks again once the move lets go", () => asked.length === 2);
	await until("it lands", () => landings.has("a"));
});

// A runtime logs each reason it waits once, so a later failure the
// follower waits out under a move, saying something else, would go
// unlogged (5BACCAC3's F161 on #2029).
it("logs each different failure it waits out under a move", async () => {
	const landed = runner;
	const whys = ["a move to background waits", "the host is draining"];
	runner = async () => {
		holdForMove("a", "background");
		throw new Error(whys[asked.length - 1] ?? "the host refused");
	};
	const a = await start("a");
	try {
		await land("feat: something to try");
		await until("the host refuses", () => asked.length === 1);
		letMoveGo("a");
		a.follower?.consider(true);
		await until("it refuses again", () => asked.length === 2);
		await quietFor(QUIET_MS, 4);
		expect(a.notices, "nothing is said").toEqual([]);
		for (const why of whys) {
			expect(a.entries, `${why} is kept in the log`).toContainEqual(
				expect.objectContaining({ reason: MOVE_TOOK_HOSTS, why }),
			);
		}
	} finally {
		runner = landed;
		letMoveGo("a");
	}
});
