/**
 * A session says what code it runs and whether it follows its install,
 * for whoever counts sessions from outside: as it starts, as a move is
 * heard, with each reason it waits for, and that it cannot follow where
 * only a start again would bring it up.
 *
 * On 7 December eleven sessions could not take a release, their
 * extension links having moved, and each said so in its own log alone.
 */

import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	follow,
	stopFollowing,
} from "../../../extensions/reload-workflow/follow.ts";
import { HELD_MS } from "../../../extensions/reload-workflow/held.ts";
import { installHost, withSession } from "../../../lib/core/session/index.ts";
import { holdForCarry } from "../../../lib/internal/carry/under-way.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import type { PackageSettings } from "../../../lib/internal/reload/settings.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { onCode, type SaidCode } from "../../../lib/internal/session/code.ts";
import {
	holdForMove,
	letMoveGo,
} from "../../../lib/internal/session/move-waiting.ts";
import {
	isRestartAsk,
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import { sessionHost } from "../../support/session-host.ts";
import { quietFor, until } from "../../support/until.ts";

const QUIET_MS = 40;
const SESSION = "01a1ecbb-0000-7000-8000-0000000c0de1";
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
	letMoveGo(SESSION);
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	rmSync(stateDir("reload-turns"), { recursive: true, force: true });
});

/** An extensions folder whose link moved after the process started. */
function movedLinks(): { extensions: string; startedAt: number } {
	const root = mkdtempSync(join(tmpdir(), "extensions-"));
	dirs.push(root);
	const second = join(root, "second");
	mkdirSync(second);
	const extensions = join(root, "extensions");
	mkdirSync(extensions);
	symlinkSync(second, join(extensions, "the-proxy"));
	// Well before the link moved, so a coarse clock can't put them together.
	return { extensions, startedAt: Date.now() - 60_000 };
}

/**
 * A session running version `aaaa` of an install whose link names
 * `bbbb`, or `bbbb` itself where `current`, and what it said of its code.
 */
async function started({
	current = false,
	hasUI = true,
	idle = true,
	swapped = false,
	noLog = false,
	// Its context throws as it is asked whether it is idle, as a stale one does.
	stale = false,
	// Its context throws as its log is asked for, as a stale one does.
	logGone = false,
	extensions = "/nonexistent/extensions",
	startedAt = Date.now(),
	env = {},
	answer,
}: {
	current?: boolean;
	hasUI?: boolean;
	idle?: boolean;
	swapped?: boolean;
	noLog?: boolean;
	stale?: boolean;
	logGone?: boolean;
	extensions?: string;
	startedAt?: number;
	env?: NodeJS.ProcessEnv;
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
	const events = createEventBus();
	const said: (Omit<SaidCode, "at" | "loaded"> & { session: string })[] = [];
	const times: number[] = [];
	const loads: (number | undefined)[] = [];
	onCode(events, ({ session, code: { at, loaded, ...code } }) => {
		said.push({ session, ...code });
		times.push(at);
		loads.push(loaded);
	});
	events.on(RESTART_ASK, (data) => {
		if (isRestartAsk(data)) answer?.(data);
	});
	const pi = {
		events,
		sendUserMessage: () => {},
		appendEntry: () => {},
	};
	const ctx = {
		hasUI,
		isIdle: () => {
			if (stale) throw new Error("This extension ctx is stale.");
			return idle;
		},
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => {
				if (logGone) throw new Error("This extension ctx is stale.");
				return noLog ? undefined : "/logs/the-session.jsonl";
			},
		},
		ui: { notify: () => {} },
	};
	const follower = await follow(
		pi as never,
		ctx as never,
		settingsFor(link),
		() => ({
			root: current ? now : was,
			install: swapped ? join(install, "elsewhere", "versions", "cccc") : now,
		}),
		{ env, quietMs: QUIET_MS, spreadMs: 0, extensions, startedAt },
	);
	return { follower, said, times, loads };
}

describe("what a session says of its code", () => {
	it("is that it follows, and the version it runs, as it starts", async () => {
		const before = Date.now();
		const { said, times, loads } = await started({ current: true });

		expect(said).toEqual([
			{ session: SESSION, runs: "bbbb", follow: "following" },
		]);
		expect(times[0]).toBeGreaterThanOrEqual(before);
		expect(times[0]).toBeLessThanOrEqual(Date.now());
		expect(loads[0], "its load, before it started").toBeLessThanOrEqual(before);
	});

	it("is the same load from a follower started anew on the same code, as a rollover or a resume starts one", async () => {
		// Only the date is played: a day passes between the two.
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const first = await started({ current: true });
			vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);

			const second = await started({ current: true });

			expect(first.loads[0], "a load is said").toEqual(expect.any(Number));
			expect(second.loads, "the second follower's").toEqual(first.loads);
			expect(second.times[0], "the second's saying, a day on").toBeGreaterThan(
				(first.times[0] ?? 0) + 23 * 60 * 60 * 1000,
			);
		} finally {
			vi.useRealTimers();
		}
	});

	it("is the version alone where nobody sits at it, since it follows nothing", async () => {
		const { follower, said, loads } = await started({ hasUI: false });

		expect(follower).toBeUndefined();
		expect(said).toEqual([{ session: SESSION, runs: "aaaa" }]);
		expect(loads, "its load, said with the version").toEqual([
			expect.any(Number),
		]);
	});

	it("is the version alone in a host that reloads no one conversation, where none follows", async () => {
		const uninstall = installHost(
			sessionHost({ pid: process.pid, startedAt: Date.now() }).host,
		);
		try {
			const { follower, said } = await withSession("a", () => started());

			expect(follower).toBeUndefined();
			expect(said).toEqual([{ session: SESSION, runs: "aaaa" }]);
		} finally {
			uninstall();
		}
	});

	it("is the version alone on a room's seat, whose room follows for it", async () => {
		const { follower, said, loads } = await started({
			env: { MYCELIUM_WORKER_SOCKET: "/run/the-node/worker.sock" },
			idle: false,
		});

		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said).toEqual([{ session: SESSION, runs: "aaaa" }]);
		expect(loads, "its load, said with the version").toEqual([
			expect.any(Number),
		]);
	});

	it("is that it waits, running a tree, from its start", async () => {
		const { said } = await started({ swapped: true });

		expect(said).toEqual([
			{
				session: SESSION,
				runs: "aaaa",
				follow: "waiting",
				why: "it runs a tree",
			},
		]);
	});

	it("is one reason where two hold together, said once however often it looks", async () => {
		const { follower, said } = await started({ swapped: true });

		holdForMove(SESSION, "background");
		follower?.consider();
		follower?.consider();
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said.map((one) => one.why)).toEqual([
			"it runs a tree",
			"a move waits",
		]);
	});

	it("is the tree again, once the move that waited beside it has gone", async () => {
		const { follower, said } = await started({ swapped: true });

		holdForMove(SESSION, "background");
		follower?.consider();
		letMoveGo(SESSION);
		follower?.consider();
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said.map((one) => one.why)).toEqual([
			"it runs a tree",
			"a move waits",
			"it runs a tree",
		]);
	});

	it("is the move alone while its work is carried and a move waits, then the carry", async () => {
		const { follower, said } = await started({ idle: false });
		const carry = holdForCarry(SESSION, "another-machine");
		try {
			holdForMove(SESSION, "background");
			follower?.consider();
			follower?.consider();
			letMoveGo(SESSION);
			follower?.consider();

			await quietFor(QUIET_MS, 4);
			expect(said.map((one) => one.why)).toEqual([
				undefined,
				"its install moved",
				"a move waits",
				"its work is being carried",
			]);
		} finally {
			carry.release();
		}
	});

	it("is nothing more from a follower that was stopped, whose replacement speaks for the session", async () => {
		const { follower, said } = await started({ idle: false });

		stopFollowing({} as never);
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said).toEqual([
			{ session: SESSION, runs: "aaaa", follow: "following" },
		]);
	});

	it("is that it waits once its install is heard to have moved, while its run goes on", async () => {
		const { follower, said, loads } = await started({ idle: false });

		follower?.consider();
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said).toEqual([
			{ session: SESSION, runs: "aaaa", follow: "following" },
			{
				session: SESSION,
				runs: "aaaa",
				follow: "waiting",
				why: "its install moved",
			},
		]);
		expect(loads[0], "a load is said").toEqual(expect.any(Number));
		expect(loads[1], "the load, which waiting doesn't move").toBe(loads[0]);
	});

	it("is that it cannot follow, and why, where its links moved and nothing starts it again", async () => {
		const { follower, said } = await started({
			...movedLinks(),
			answer: (ask) => {
				ask.why = "parking is off";
			},
		});

		follower?.consider();
		await until("it says it cannot", () =>
			said.some((one) => one.follow === "cannot"),
		);
		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said.slice(2), "said once, not at each look").toEqual([
			{
				session: SESSION,
				runs: "aaaa",
				follow: "cannot",
				why: "its extension links moved (the-proxy), and it can't start again: parking is off",
			},
		]);
	});

	it("is that it cannot follow again, once refused again after another reason held", async () => {
		// Only the date is played: the follower asks again after its hold.
		vi.useFakeTimers({ toFake: ["Date"] });
		try {
			const { follower, said } = await started({
				...movedLinks(),
				answer: (ask) => {
					ask.why = "parking is off";
				},
			});
			const last = () => said.at(-1)?.follow;

			follower?.consider();
			await until("it says it cannot", () => last() === "cannot");
			reloadSlot().request = { reason: "asked", by: "agent" };
			follower?.consider();
			reloadSlot().request = undefined;
			vi.setSystemTime(Date.now() + HELD_MS + 1);
			follower?.consider();
			await until("it says it cannot again", () => last() === "cannot");

			expect(said.map((one) => one.follow)).toEqual([
				"following",
				"waiting",
				"cannot",
				"waiting",
				"cannot",
			]);
		} finally {
			vi.useRealTimers();
		}
	});

	it("is that it cannot follow where its links moved and it has no log to start on", async () => {
		const { follower, said } = await started({ ...movedLinks(), noLog: true });

		follower?.consider();

		await until("it says it cannot", () =>
			said.some((one) => one.follow === "cannot"),
		);
		expect(said.at(-1)).toEqual({
			session: SESSION,
			runs: "aaaa",
			follow: "cannot",
			why: "its extension links moved, and it has no log to start on",
		});
	});

	it("is that it waits, running a tree, which follows no install", async () => {
		const { follower, said } = await started({ swapped: true });

		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said.at(-1)).toEqual({
			session: SESSION,
			runs: "aaaa",
			follow: "waiting",
			why: "it runs a tree",
		});
	});

	it("is each reason as it comes to hold, an earlier one said again once it holds again", async () => {
		const { follower, said } = await started();
		const whys = () => said.map((one) => one.why);

		reloadSlot().request = { reason: "asked", by: "agent" };
		follower?.consider();
		reloadSlot().request = undefined;
		holdForMove(SESSION, "background");
		follower?.consider();
		letMoveGo(SESSION);
		reloadSlot().request = { reason: "asked", by: "agent" };
		follower?.consider();

		expect(whys()).toEqual([
			undefined,
			"its install moved",
			"another reload is waiting",
			"a move waits",
			"another reload is waiting",
		]);
	});

	it("is nothing more from a runtime whose context has gone, which another has replaced", async () => {
		const { follower, said } = await started({ stale: true });

		follower?.consider();

		await quietFor(QUIET_MS, 4);
		expect(said.map((one) => one.why)).toEqual([
			undefined,
			"its install moved",
		]);
	});

	it("is nothing more where its context goes as its log is asked for", async () => {
		const { follower, said } = await started({
			...movedLinks(),
			logGone: true,
		});

		follower?.consider();

		await quietFor(QUIET_MS, 8);
		expect(said.map((one) => one.why)).toEqual([
			undefined,
			"its install moved",
		]);
	});
});
