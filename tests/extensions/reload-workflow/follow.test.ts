/**
 * A session following its install: it reloads itself when the install
 * moves, at a moment that loses nothing, and a session that is not
 * somebody's to sit at never does. Long because every case drives the
 * one follower through the same git fixture, fake session and slot,
 * built once above both groups, so a split would copy all of it.
 */

import {
	lutimesSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	follow,
	MOVE_TAKEN_AS_ASKED,
	RESTARTING_ENTRY,
	WAITING_ENTRY,
} from "../../../extensions/reload-workflow/follow.ts";
import {
	HELD_ENTRY,
	HELD_MS,
} from "../../../extensions/reload-workflow/held.ts";
import { holdForCarry } from "../../../lib/internal/carry/under-way.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { takeTurn } from "../../../lib/internal/reload/turn.ts";
import {
	holdForMove,
	letMoveGo,
} from "../../../lib/internal/session/move-waiting.ts";
import {
	isRestartAsk,
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import { announceJobHost, type JobHost } from "../../../lib/jobs/index.ts";
import { carriedNeverLeft } from "../../support/carry-never-left.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { quietFor, until } from "../../support/until.ts";

const QUIET_MS = 40;
const repos: string[] = [];
const stops: (() => void)[] = [];

afterEach(async () => {
	for (const stop of stops.splice(0)) stop();
	// Stop the process's follower, so the next test starts on its own.
	await follow({} as never, { hasUI: false } as never, settingsFor(""), () => ({
		root: "",
	}));
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = false;
	slot.dispatchedAt = undefined;
	slot.awaitingTurn = undefined;
	slot.turnOwed = undefined;
	slot.performing = undefined;
	slot.rolling = undefined;
	for (const repo of repos.splice(0)) disposeRepo(repo);
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	// A turn one case's reload took is not the next case's to wait on.
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

const dirs: string[] = [];

/**
 * A session running one version of an install named by a link, whose
 * link has moved onto another: no git, so no watch hears anything, as
 * when a session's watch was lost.
 */
async function behind({
	swapped = false,
	installUnread = false,
	spreadMs = 0,
	// Its extension links, and when its process started against them.
	extensions = "/nonexistent/extensions",
	startedAt = Date.now(),
	// How its holder answers a restart, if anything here answers one.
	answer,
	// It already runs the version its install's link names.
	current = false,
	// It has no log, so nothing can start it again on one.
	noLog = false,
}: {
	current?: boolean;
	noLog?: boolean;
	swapped?: boolean;
	installUnread?: boolean;
	spreadMs?: number;
	extensions?: string;
	startedAt?: number;
	answer?: (ask: RestartAsk) => void;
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
	const entries: { type: string; data: unknown }[] = [];
	const notices: string[] = [];
	const asks: RestartAsk[] = [];
	const pi = {
		events: createEventBus(),
		sendUserMessage: (text: string) => prompted.push(text),
		appendEntry: (type: string, data: unknown) => entries.push({ type, data }),
	};
	pi.events.on(RESTART_ASK, (data) => {
		if (!isRestartAsk(data)) return;
		asks.push({ ...data });
		answer?.(data);
	});
	const ctx = {
		hasUI: true,
		isIdle: () => true,
		sessionManager: {
			getSessionId: () => "the-session",
			getSessionFile: () => (noLog ? undefined : "/logs/the-session.jsonl"),
		},
		ui: { notify: (text: string) => notices.push(text) },
	};
	const follower = await follow(
		pi as never,
		ctx as never,
		settingsFor(link),
		// Swapped, it runs a version of another install than its settings
		// name; an install the start couldn't read is none at all.
		() => ({
			root: current ? now : was,
			install: swapped
				? join(install, "elsewhere", "versions", "cccc")
				: installUnread
					? undefined
					: now,
		}),
		{ env: {}, quietMs: QUIET_MS, spreadMs, extensions, startedAt },
	);
	return { follower, prompted, entries, notices, asks };
}

/**
 * An extensions folder whose link moved after the process started: made
 * onto a first target, repointed onto a second, the first then gone, as
 * the Shopify proxy's link was on 11 November.
 */
function movedLinks(): { extensions: string; startedAt: number } {
	const root = mkdtempSync(join(tmpdir(), "extensions-"));
	dirs.push(root);
	const first = join(root, "first");
	const second = join(root, "second");
	mkdirSync(first);
	mkdirSync(second);
	const extensions = join(root, "extensions");
	mkdirSync(extensions);
	// Well before the link moved, so a coarse clock can't put them together.
	const startedAt = Date.now() - 60_000;
	symlinkSync(second, join(extensions, "the-proxy"));
	rmSync(first, { recursive: true });
	return { extensions, startedAt };
}

/**
 * An extensions folder whose link was made onto a store tree an hour
 * before the process started; `remake` makes it again onto another store
 * tree holding the same file, as the Mac's switch does; `alsoDiffering`,
 * it also makes a second link again onto a tree whose file differs. The
 * store is the fixture's own root until `restore`.
 */
function remadeSame({
	alsoDiffering = false,
}: {
	alsoDiffering?: boolean;
} = {}): {
	extensions: string;
	startedAt: number;
	remake: () => void;
	restore: () => void;
} {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "extensions-")));
	dirs.push(root);
	const storeWas = process.env.NIX_STORE_DIR;
	process.env.NIX_STORE_DIR = root;
	const storeTree = (name: string, code = "export const a = 1;\n"): string => {
		const at = join(root, name);
		mkdirSync(at);
		writeFileSync(join(at, "index.ts"), code);
		return at;
	};
	const moves: { name: string; was: string; now: string }[] = [
		{ name: "the-proxy", was: storeTree("first"), now: storeTree("second") },
	];
	if (alsoDiffering) {
		moves.push({
			name: "the-gateway",
			was: storeTree("gateway-first"),
			now: storeTree("gateway-second", "export const a = 2;\n"),
		});
	}
	const extensions = join(root, "extensions");
	mkdirSync(extensions);
	const startedAt = Date.now() - 60_000;
	const hourBefore = (startedAt - 3_600_000) / 1000;
	for (const { name, was } of moves) {
		symlinkSync(was, join(extensions, name));
		lutimesSync(join(extensions, name), hourBefore, hourBefore);
	}
	return {
		extensions,
		startedAt,
		remake: () => {
			for (const { name, now } of moves) {
				rmSync(join(extensions, name));
				symlinkSync(now, join(extensions, name));
			}
		},
		restore: () => {
			if (storeWas === undefined) delete process.env.NIX_STORE_DIR;
			else process.env.NIX_STORE_DIR = storeWas;
		},
	};
}

function settingsFor(root: string): PackageSettings {
	return {
		read: () => ["git:example.com/the-package"],
		write: async () => {},
		rootOf: () => root,
	};
}

/** A session on an install at a fresh repo, and what it sent to its prompt. */
async function session({
	idle = true,
	hasUI = true,
	swapped = false,
	pending = 0,
	// The session was replaced: pi refuses this runtime's pi.
	stale = false,
	// How long idle reloads are spread over; none, unless a case is about it.
	spreadMs = 0,
	// The session's id, where a case needs one; a context may have none.
	sessionId = undefined as string | undefined,
	// A context whose session manager throws as its id is read.
	idThrows = false,
	// Called each time the follower reads what the session runs.
	looked = undefined as (() => void) | undefined,
} = {}) {
	const install = await freshRepo("install");
	repos.push(install);
	const events = createEventBus();
	const prompted: string[] = [];
	const host: JobHost = {
		start: () => {
			throw new Error("not in this test");
		},
		pending: () => pending,
	};
	stops.push(announceJobHost(events, host));
	const entries: { type: string; data: unknown }[] = [];
	const pi = {
		events,
		sendUserMessage: (text: string) => {
			if (stale) throw new Error("This extension ctx is stale.");
			prompted.push(text);
		},
		appendEntry: (type: string, data: unknown) => entries.push({ type, data }),
	};
	const ids = idThrows
		? {
				sessionManager: {
					getSessionId: () => {
						throw new Error("This extension ctx is stale.");
					},
				},
			}
		: sessionId === undefined
			? {}
			: { sessionManager: { getSessionId: () => sessionId } };
	let busy = !idle;
	const follower = await follow(
		pi as never,
		{
			hasUI,
			isIdle: () => !busy,
			...ids,
		} as never,
		settingsFor(install),
		() => {
			looked?.();
			return { root: swapped ? "/a/tree" : install, install };
		},
		{ env: {}, quietMs: QUIET_MS, spreadMs },
	);
	return {
		install,
		prompted,
		entries,
		follower,
		settle: () => {
			busy = false;
			follower?.consider(true);
		},
	};
}

async function land(dir: string, message: string): Promise<void> {
	writeFileSync(join(dir, `${Date.now()}.txt`), message);
	await git(dir, "add", "-A");
	await git(dir, "commit", "-qm", message);
}

describe("following the install from a runtime the session replaced", () => {
	it("takes its request back rather than throwing", async () => {
		const { install } = await session({ stale: true });

		await land(install, "feat: something to try");
		await until("the request is taken back", () => {
			const slot = reloadSlot();
			return slot.dispatched === false && slot.request === undefined;
		});
	});
});

describe("following the install", () => {
	it("reloads an idle session itself, saying what came in", async () => {
		const { install, prompted } = await session();

		await land(install, "feat: something to try");

		await until("the reload is asked for", () => prompted.length > 0);
		expect(prompted).toEqual(["/harness reload"]);
		expect(reloadSlot().request).toEqual({
			reason: "feat: something to try",
			by: "self",
		});
	});

	it("names what lands while its reload waits for the session", async () => {
		const { install, prompted } = await session();

		await land(install, "feat: the first thing");
		await until("the reload is asked for", () => prompted.length > 0);
		await land(install, "feat: the second thing");

		await until("the reason names both", () =>
			String(reloadSlot().request?.reason).includes("second"),
		);
		expect(reloadSlot().request?.reason).toBe(
			"feat: the second thing; feat: the first thing",
		);
		expect(prompted).toEqual(["/harness reload"]);
	});

	it("waits for a busy session's run to end", async () => {
		const { install, prompted, settle } = await session({ idle: false });

		await land(install, "feat: something to try");
		await quietFor(QUIET_MS, 4);
		expect(prompted).toEqual([]);

		settle();
		await until("the reload is asked for", () => prompted.length > 0);
	});

	it("holds an idle session's reload to its place in the spread", async () => {
		const { install, prompted } = await session({ spreadMs: 60 * 60_000 });

		await land(install, "feat: something to try");
		await quietFor(QUIET_MS, 4);

		expect(prompted).toEqual([]);
	});

	it("reloads a session whose run ends at once, whatever its place", async () => {
		const { install, prompted, settle } = await session({
			idle: false,
			spreadMs: 60 * 60_000,
		});

		await land(install, "feat: something to try");

		// A run ends each time it is looked at, so one ends after the move
		// is heard however long the watch takes to hear it; heard while
		// idle, it would wait its place.
		await until("the reload is asked for", () => {
			settle();
			return prompted.length > 0;
		});
	});

	// A reload going as the run settles stops a waiting move unwritten,
	// and the move restarts the session on current code anyway: E30 failed
	// so under a full host test's load on 23 November.
	it("waits while a move of the session waits, as its run settles too, and reloads once it lets go", async () => {
		const moving = "01a1ecbb-0000-7000-8000-0000000e3001";
		holdForMove(moving, "background");
		try {
			const { install, prompted, entries, follower, settle } = await session({
				idle: false,
				sessionId: moving,
			});

			await land(install, "feat: something to try");
			await until("the move is said as what it waits on", () => {
				settle();
				return entries.some(
					(entry) =>
						entry.type === WAITING_ENTRY &&
						(entry.data as { reason?: string; to?: string }).reason ===
							"a move waits",
				);
			});
			// Long enough for a dispatch the settle started to ask git and send.
			await quietFor(QUIET_MS, 10);
			expect(prompted, "while the move holds it").toEqual([]);

			letMoveGo(moving);
			follower?.consider();
			await until("the reload is asked for", () => prompted.length > 0);
		} finally {
			letMoveGo(moving);
		}
	});

	// The follower reads what the session runs after it looks for a move,
	// so a move taken there is one only the dispatch's own look, after git
	// is asked, can see (5BACCAC3's F74, F99 and F100 on #2029). The move
	// is taken a turn of the event loop after that read, while git is
	// still being asked for the reason, which takes a process start.
	it("holds back a reload when a move is taken after the follower looked", async () => {
		const moving = "01a1ecbb-0000-7000-8000-0000000e3002";
		let armed = false;
		try {
			const { install, prompted, entries, follower } = await session({
				sessionId: moving,
				looked: () => {
					if (armed) setImmediate(() => holdForMove(moving, "background"));
				},
			});

			armed = true;
			await land(install, "feat: something to try");
			await until("the dispatch sees the move", () =>
				entries.some(
					(entry) =>
						entry.type === WAITING_ENTRY &&
						(entry.data as { reason?: string }).reason === MOVE_TAKEN_AS_ASKED,
				),
			);
			expect(prompted, "while the move holds it").toEqual([]);
			expect(
				entries.filter(
					(entry) =>
						entry.type === WAITING_ENTRY &&
						(entry.data as { reason?: string }).reason === "a move waits",
				),
				"the follower's own look came before the move",
			).toEqual([]);

			armed = false;
			letMoveGo(moving);
			follower?.consider();
			await until("the reload is asked for", () => prompted.length > 0);
		} finally {
			armed = false;
			letMoveGo(moving);
		}
	});

	// A reload replaces the context a carry reads and closes through, so
	// one waits for the carry; the call site was once left untested
	// (PV3TE0's F4 and F8).
	it("waits while a carry of its work is under way, and reloads once it lets go", async () => {
		const carried = "01a1ecbb-0000-7000-8000-0000000f0110";
		const hold = holdForCarry(carried, "penelope");
		try {
			const { install, prompted, entries, follower } = await session({
				sessionId: carried,
			});

			await land(install, "feat: something to try");
			await until("the carry is said as what it waits on", () =>
				entries.some(
					(entry) =>
						entry.type === WAITING_ENTRY &&
						(entry.data as { reason?: string }).reason ===
							"its work is being carried",
				),
			);
			// A dispatch the carry failed to hold back starts its git log in
			// the same call that says the entry, and sends once git answers.
			// So the wait is git's own: the same log twice over, begun after
			// the follower's, then a few spells for its answer to be sent.
			// It scales with how loaded the machine is, but is no bound.
			await git(install, "log", "--first-parent", "-n2");
			await git(install, "log", "--first-parent", "-n2");
			await quietFor(QUIET_MS, 4);
			expect(prompted, "while the carry holds it").toEqual([]);
			expect(reloadSlot().request, "while the carry holds it").toBeUndefined();

			hold.release();
			follower?.consider();
			await until("the reload is asked for", () => prompted.length > 0);
			expect(reloadSlot().request?.by, "once the carry lets go").toBe("self");
		} finally {
			hold.release();
		}
	});

	// A carry that carried holds until a look at its session's mark
	// finds it never left. A prompt makes that look, and a session
	// nobody prompts gets none: its reload waited the hold's quarter
	// hour for a carry that never went.
	it("reloads where its carry never left, looking at its session's mark itself", async () => {
		const carried = "01a1ecbb-0000-7000-8000-0000000f0111";
		const carry = carriedNeverLeft(carried);
		try {
			const { install, prompted, entries } = await session({
				sessionId: carried,
			});

			await land(install, "feat: something to try");

			await until("the reload is asked for", () => prompted.length > 0);
			expect(carry.looks(), "looks at its mark").toBeGreaterThan(0);
			expect(
				entries.filter((entry) => entry.type === WAITING_ENTRY),
				"waits on nothing",
			).toEqual([]);
		} finally {
			carry.letGo();
		}
	});

	it("reloads a session whose context throws as its id is read", async () => {
		const { install, prompted } = await session({ idThrows: true });

		await land(install, "feat: something to try");
		await until("the reload is asked for", () => prompted.length > 0);
	});

	it("does not wait for background jobs, which a reload carries over", async () => {
		const { install, prompted } = await session({ pending: 1 });

		await land(install, "feat: something to try");
		await until("the reload is asked for", () => prompted.length > 0);
	});

	it("comes up to an install whose link moved without its watch hearing", async () => {
		const { follower, prompted } = await behind();

		follower?.consider();

		await until("the reload is asked for", () => prompted.length > 0);
		expect(prompted).toEqual(["/harness reload"]);
	});

	it("starts again through its holder when an extension link moved, rather than reload", async () => {
		const { follower, prompted, entries, asks } = await behind({
			...movedLinks(),
			answer: (ask) => {
				ask.restarting = true;
			},
		});

		follower?.consider();

		await until("the restart is asked for", () => asks.length > 0);
		expect(asks, "the restart names the session's own log").toEqual([
			{ session: "the-session", sessionFile: "/logs/the-session.jsonl" },
		]);
		await quietFor(QUIET_MS, 4);
		expect(prompted, "a reload would load the moved link half stale").toEqual(
			[],
		);
		expect(entries, "the log says why it starts again").toMatchObject([
			{ type: RESTARTING_ENTRY, data: { links: ["the-proxy"] } },
		]);
	});

	it("reloads, when its holder can't start it again, over a link made again onto the same tree", async () => {
		const links = remadeSame();
		try {
			const refuse = (ask: RestartAsk) => {
				ask.why = "a command is out";
			};
			const { follower, prompted, entries, asks } = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
				answer: refuse,
			});
			links.remake();

			follower?.consider();

			await until("the reload is asked for", () => prompted.length > 0);
			expect(prompted).toEqual(["/harness reload"]);
			expect(asks, "its holder is asked first").toHaveLength(1);
			expect(entries, "the log says why it reloads").toMatchObject([
				{
					type: WAITING_ENTRY,
					data: {
						reason: expect.stringContaining("made again onto the same code"),
						links: ["the-proxy"],
						verdicts: { "the-proxy": "same" },
					},
				},
			]);

			// The runtime the reload brings up follows afresh over the same
			// links, as the session's next runtime does, with the request
			// cleared as a landed reload clears it.
			const slot = reloadSlot();
			slot.request = undefined;
			slot.dispatched = false;
			slot.dispatchedAt = undefined;
			const reloaded = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
				current: true,
				answer: refuse,
			});
			reloaded.follower?.consider();

			await quietFor(QUIET_MS, 4);
			expect(reloaded.asks, "it came up on the same code").toEqual([]);
			expect(reloaded.prompted, "nothing reloads it again").toEqual([]);
		} finally {
			links.restore();
		}
	});

	it("keeps its code, when its holder can't start it again, over one link made again the same and one onto other code", async () => {
		const links = remadeSame({ alsoDiffering: true });
		try {
			const { follower, prompted, entries, asks } = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
				answer: (ask) => {
					ask.why = "a command is out";
				},
			});
			links.remake();

			follower?.consider();

			await until("the restart is asked for", () => asks.length > 0);
			await quietFor(QUIET_MS, 4);
			expect(
				prompted,
				"a reload would load the changed one's new entry over its first helpers",
			).toEqual([]);
			expect(entries, "the log says why each link counts").toMatchObject([
				{
					type: WAITING_ENTRY,
					data: {
						links: ["the-gateway", "the-proxy"],
						verdicts: { "the-gateway": "differs", "the-proxy": "same" },
					},
				},
			]);
		} finally {
			links.restore();
		}
	});

	it("reloads a session with no log over a link made again onto the same tree", async () => {
		const links = remadeSame();
		try {
			const { follower, prompted, entries, asks } = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
				noLog: true,
			});
			links.remake();

			follower?.consider();

			await until("the reload is asked for", () => prompted.length > 0);
			expect(prompted).toEqual(["/harness reload"]);
			expect(asks, "with no log there is nothing to start it on").toEqual([]);
			expect(entries, "the log says why it reloads").toMatchObject([
				{
					type: WAITING_ENTRY,
					data: {
						reason: expect.stringContaining(
							"no log to start on, so it reloads",
						),
						verdicts: { "the-proxy": "same" },
					},
				},
			]);
		} finally {
			links.restore();
		}
	});

	it("says it waits its turn over a link made again onto the same tree, which a reload can follow", async () => {
		const links = remadeSame();
		try {
			takeTurn("another");
			const { follower } = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
			});
			links.remake();

			follower?.consider(true);

			expect(reloadSlot()).toMatchObject({ awaitingTurn: true });
		} finally {
			links.restore();
		}
	});

	it("reloads, asking nothing of its holder, over a link made again the same while a turn put off is owed", async () => {
		const links = remadeSame();
		try {
			const { follower, prompted, entries, asks } = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
				answer: (ask) => {
					ask.restarting = true;
				},
			});
			links.remake();
			reloadSlot().turnOwed = true;

			follower?.consider();

			await until("the reload is asked for", () => prompted.length > 0);
			expect(prompted).toEqual(["/harness reload"]);
			expect(asks, "a start again would lose the turn owed").toEqual([]);
			expect(entries, "the log says why it reloads").toMatchObject([
				{
					type: WAITING_ENTRY,
					data: {
						reason: expect.stringContaining("a turn put off waits on it"),
						links: ["the-proxy"],
						verdicts: { "the-proxy": "same" },
					},
				},
			]);
		} finally {
			links.restore();
		}
	});

	it("starts again, when its holder can, over a link made again onto the same tree", async () => {
		const links = remadeSame();
		try {
			const { follower, prompted, entries, asks } = await behind({
				extensions: links.extensions,
				startedAt: links.startedAt,
				answer: (ask) => {
					ask.restarting = true;
				},
			});
			links.remake();

			follower?.consider();

			await until("the restart is asked for", () => asks.length > 0);
			await quietFor(QUIET_MS, 4);
			expect(
				prompted,
				"a new process reads what the extension imports from outside its folder afresh",
			).toEqual([]);
			expect(entries, "the log says why it starts again").toMatchObject([
				{
					type: RESTARTING_ENTRY,
					data: { links: ["the-proxy"], verdicts: { "the-proxy": "same" } },
				},
			]);
		} finally {
			links.restore();
		}
	});

	it("keeps its code and says why when its holder can't start it again", async () => {
		const { follower, prompted, entries, notices, asks } = await behind({
			...movedLinks(),
			answer: (ask) => {
				ask.why = "its person was at its window in the last ten minutes";
			},
		});

		follower?.consider();
		await until("the restart is asked for", () => asks.length > 0);
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(asks, "it asks again only after a while").toHaveLength(1);
		expect(prompted, "it never reloads onto the moved link").toEqual([]);
		expect(entries, "the log says why, once").toMatchObject([
			{
				type: WAITING_ENTRY,
				data: {
					reason: expect.stringContaining("its person was at its window"),
					links: ["the-proxy"],
				},
			},
		]);
		expect(notices, "its person is told once").toHaveLength(1);
	});

	it("starts again when a reload brought it up on moved links, install moved or not", async () => {
		// Every pi's first swap after this lands is a reload by the follower
		// it replaces, so the new runtime is the first that can say.
		const { follower, prompted, asks } = await behind({
			...movedLinks(),
			current: true,
			answer: (ask) => {
				ask.restarting = true;
			},
		});

		follower?.consider();

		await until("the restart is asked for", () => asks.length > 0);
		expect(prompted, "nothing reloads it again").toEqual([]);
	});

	it("starts an idle runtime reloaded on moved links again once its place comes", async () => {
		// Each look once counted its place afresh, so an idle one never went.
		const { follower, asks } = await behind({
			...movedLinks(),
			current: true,
			spreadMs: QUIET_MS,
			answer: (ask) => {
				ask.restarting = true;
			},
		});

		await until("the restart is asked for", () => {
			follower?.consider();
			return asks.length > 0;
		});
	});

	it("asks nothing of a current runtime whose links are older than it", async () => {
		const links = movedLinks();
		const { follower, prompted, asks } = await behind({
			extensions: links.extensions,
			startedAt: Date.now() + 60_000,
			current: true,
		});

		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(asks, "no restart").toEqual([]);
		expect(prompted, "no reload").toEqual([]);
	});

	it("reloads as before when its extension links are older than it", async () => {
		const links = movedLinks();
		const { follower, prompted, asks } = await behind({
			extensions: links.extensions,
			startedAt: Date.now() + 60_000,
		});

		follower?.consider();

		await until("the reload is asked for", () => prompted.length > 0);
		expect(asks, "nothing needs a new process").toEqual([]);
	});

	it("asks nothing while a rollover switches the session's log", async () => {
		// On 3 November a reload begun as a rollover switched finished on
		// the log left behind.
		const { follower, prompted } = await behind();
		reloadSlot().rolling = true;

		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(prompted).toEqual([]);
		expect(reloadSlot().request).toBeUndefined();
	});

	it("asks its own reload again once held with none under way, saying why", async () => {
		const { follower, prompted, entries } = await behind();
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		slot.dispatched = true;
		slot.dispatchedAt = Date.now() - HELD_MS;

		follower?.consider();

		await until("the reload is asked again", () => prompted.length > 0);
		expect(entries).toMatchObject([
			{ type: HELD_ENTRY, data: { dispatched: true, performing: false } },
		]);
	});

	it("leaves a held reload under way alone, saying why once", async () => {
		const { follower, prompted, entries } = await behind();
		const slot = reloadSlot();
		slot.request = { reason: "the install moved", by: "self" };
		slot.dispatched = true;
		slot.dispatchedAt = Date.now() - HELD_MS;
		slot.performing = true;

		follower?.consider();
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(prompted).toEqual([]);
		expect(entries).toMatchObject([
			{ type: HELD_ENTRY, data: { performing: true } },
		]);
	});

	it("says once why it holds back from a session that runs another install", async () => {
		const { follower, prompted, entries } = await behind({ swapped: true });

		follower?.consider();
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(prompted).toEqual([]);
		expect(entries).toMatchObject([
			{ type: WAITING_ENTRY, data: { reason: "it runs a tree" } },
		]);
	});

	it("says once why it holds back while another's reload waits", async () => {
		const { follower, prompted, entries } = await behind();
		reloadSlot().request = { reason: "asked", by: "agent" };

		follower?.consider();
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(prompted).toEqual([]);
		expect(entries).toMatchObject([
			{
				type: WAITING_ENTRY,
				data: { reason: "another reload is waiting", by: "agent" },
			},
		]);
	});

	it("reads the install again when the start couldn't, rather than hold back", async () => {
		// Thirty sessions started at once on 30 October; three never followed.
		const { follower, prompted } = await behind({ installUnread: true });

		follower?.consider();

		await until("the reload is asked for", () => prompted.length > 0);
	});

	it("never moves a session running a tree, or one nobody sits at", async () => {
		const swapped = await session({ swapped: true });
		await land(swapped.install, "feat: not for a tree");
		await quietFor(QUIET_MS, 4);
		expect(swapped.prompted).toEqual([]);

		const headless = await session({ hasUI: false });
		expect(headless.follower).toBeUndefined();
	});
});
