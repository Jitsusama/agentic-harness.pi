/**
 * A plain pi's follower outlives its runtime until the next runtime's
 * takes its place, which waits on git first. What it answers a carry's
 * ask to reload with must not: asked in between, it would answer for a
 * runtime that has gone, through a pi that takes no prompt.
 */

import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { beforeEach, expect, it, vi } from "vitest";
import reloadWorkflow from "../../../extensions/reload-workflow/index.ts";
import {
	offerStartAgain,
	startAgainOf,
	withdrawStartAgain,
} from "../../../lib/internal/reload/start-again.ts";
import { until } from "../../support/until.ts";

const seen = vi.hoisted(() => ({
	/** What ends each start's wait on git, in the order they began. */
	waits: [] as (() => void)[],
	/** How many followers started. */
	followed: 0,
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
		// As the follower does off a room: it leaves what answers an ask.
		follow: async () => {
			seen.followed += 1;
			const nth = seen.followed;
			offerStartAgain({
				now: async () => ({ leaving: false, by: "reload", why: `${nth}` }),
			});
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
		followLaid: () => ({ consider: () => {}, leaving: () => false }),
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
	/** Begin its start, up to its wait on git; what ends that wait. */
	const begin = async () => {
		const waited = seen.waits.length;
		const started = fire("session_start");
		await until("its start waits on git", () => seen.waits.length > waited);
		return {
			finish: async () => {
				seen.waits.at(-1)?.();
				await started;
			},
		};
	};
	/** Start it, git answering at once. */
	const start = async () => (await begin()).finish();
	return { start, begin, end: () => fire("session_shutdown") };
}

/** Why the follower in the cell says it stays, which names it. */
async function answers(): Promise<string | undefined> {
	const answer = await startAgainOf()?.now();
	return answer?.leaving === false ? answer.why : undefined;
}

beforeEach(() => {
	seen.waits.length = 0;
	seen.followed = 0;
	withdrawStartAgain();
});

it("takes back what answered a carry's ask as its runtime ends", async () => {
	const first = runtime();
	await first.start();
	expect(await answers(), "its follower answers while it runs").toBe("1");

	await first.end();

	expect(startAgainOf(), "no ask reaches a runtime that has gone").toBe(
		undefined,
	);
});

it("answers nothing while the runtime that comes next still waits on git", async () => {
	const first = runtime();
	await first.start();
	await first.end();

	await runtime().begin();

	expect(startAgainOf(), "the next follower hasn't started").toBe(undefined);
});

it("answers by the next runtime's follower once that has started", async () => {
	const first = runtime();
	await first.start();
	await first.end();

	await runtime().start();

	expect(await answers()).toBe("2");
});
