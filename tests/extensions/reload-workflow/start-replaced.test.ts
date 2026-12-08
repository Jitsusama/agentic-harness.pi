/**
 * A runtime's start waits on git to say what runs, which can take
 * seconds, and the runtime can be replaced meanwhile. The start that
 * comes back from that wait must follow nothing: entering the follower
 * then would stop the live runtime's follower and take its place, and
 * keep the replaced runtime's code answering for the session.
 */

import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { beforeEach, describe, expect, it, vi } from "vitest";
import reloadWorkflow from "../../../extensions/reload-workflow/index.ts";
import { until } from "../../support/until.ts";

const seen = vi.hoisted(() => ({
	/** What ends each start's wait on git, in the order they began. */
	waits: [] as (() => void)[],
	/** The pi of each runtime whose start reached the follower. */
	followed: [] as unknown[],
	/** The pi of each runtime that went on to follow its room. */
	laid: [] as unknown[],
	/** What the follower waits on as it starts. */
	following: Promise.resolve(),
}));

vi.mock(
	"../../../extensions/reload-workflow/lifecycle.ts",
	async (
		importOriginal: () => Promise<
			typeof import("../../../extensions/reload-workflow/lifecycle.ts")
		>,
	) => ({
		...(await importOriginal()),
		tellPiPackages: () => {},
		startRuntime: () => new Promise<void>((done) => seen.waits.push(done)),
	}),
);
vi.mock(
	"../../../extensions/reload-workflow/follow.ts",
	async (
		importOriginal: () => Promise<
			typeof import("../../../extensions/reload-workflow/follow.ts")
		>,
	) => ({
		...(await importOriginal()),
		follow: async (pi: unknown) => {
			seen.followed.push(pi);
			await seen.following;
			return { consider: () => {} };
		},
	}),
);
vi.mock(
	"../../../extensions/reload-workflow/room.ts",
	async (
		importOriginal: () => Promise<
			typeof import("../../../extensions/reload-workflow/room.ts")
		>,
	) => ({
		...(await importOriginal()),
		followLaid: (pi: unknown) => {
			seen.laid.push(pi);
			return { consider: () => {}, leaving: () => false };
		},
	}),
);

type Handler = (event: unknown, ctx: unknown) => unknown;

/** One runtime of the extension, as pi would load it. */
function runtime() {
	const handlers = new Map<string, Handler[]>();
	const pi = new Proxy(
		{
			events: createEventBus(),
			on: (name: string, handler: Handler) => {
				handlers.set(name, [...(handlers.get(name) ?? []), handler]);
			},
		} as Record<string, unknown>,
		{ get: (held, name: string) => held[name] ?? (() => {}) },
	);
	reloadWorkflow(pi as unknown as ExtensionAPI);
	const ctx = {
		hasUI: true,
		cwd: "/",
		ui: { setStatus: () => {}, notify: () => {} },
		sessionManager: { getSessionId: () => "the-session" },
	};
	const fire = async (name: string) => {
		for (const handler of handlers.get(name) ?? []) {
			await handler({ reason: "reload" }, ctx);
		}
	};
	return {
		pi,
		start: () => fire("session_start"),
		end: () => fire("session_shutdown"),
	};
}

beforeEach(() => {
	seen.waits.length = 0;
	seen.followed.length = 0;
	seen.laid.length = 0;
	seen.following = Promise.resolve();
});

describe("a start that waited on git while its runtime was replaced", () => {
	it("follows nothing once the runtime after it has started", async () => {
		const replaced = runtime();
		const first = replaced.start();
		await until("the first start waits on git", () => seen.waits.length === 1);
		await replaced.end();
		const live = runtime();
		const second = live.start();
		await until("the second waits too", () => seen.waits.length === 2);

		seen.waits[1]?.();
		await second;
		seen.waits[0]?.();
		await first;

		// Told apart by identity: each pi here answers any name asked of it.
		expect(
			seen.followed.map((pi) => pi === live.pi),
			"only the live runtime follows",
		).toEqual([true]);
		expect(
			seen.laid.map((pi) => pi === live.pi),
			"and only it follows its room",
		).toEqual([true]);
	});

	it("follows nothing where the same runtime started another session", async () => {
		const one = runtime();
		const first = one.start();
		await until("the first start waits on git", () => seen.waits.length === 1);
		await one.end();
		const second = one.start();
		await until("the second waits too", () => seen.waits.length === 2);

		seen.waits[1]?.();
		await second;
		seen.waits[0]?.();
		await first;

		expect(seen.followed, "the second start alone follows").toHaveLength(1);
	});

	it("follows nothing where a second start came with no end between", async () => {
		const one = runtime();
		const first = one.start();
		await until("the first start waits on git", () => seen.waits.length === 1);
		const second = one.start();
		await until("the second waits too", () => seen.waits.length === 2);

		seen.waits[1]?.();
		await second;
		seen.waits[0]?.();
		await first;

		expect(seen.followed, "the second start alone follows").toHaveLength(1);
	});

	it("follows no room where it ended as its follower was starting", async () => {
		let started = () => {};
		seen.following = new Promise<void>((done) => {
			started = done;
		});
		const one = runtime();
		const first = one.start();
		await until("the start waits on git", () => seen.waits.length === 1);
		seen.waits[0]?.();
		await until("its follower is starting", () => seen.followed.length === 1);
		await one.end();

		started();
		await first;

		expect(seen.laid, "an ended runtime follows no room").toEqual([]);
	});
});
