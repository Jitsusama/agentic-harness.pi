/**
 * The quest's count on the strip, driven through pi's events and the
 * clock: shown as a session starts, moved with no turn of the session's
 * as the record of its quest's changes moves, and beside what the
 * session says.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { TUI } from "@earendil-works/pi-tui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	COUNT_EVERY_MS,
	COUNT_STALE_MS,
	type CountPlaces,
} from "../../../extensions/standing-widget/count.ts";
import standingWidget from "../../../extensions/standing-widget/index.ts";
import { keepProposed } from "../../../lib/mesh/looks/own-changes.ts";
import {
	keepStands,
	ownChanges,
	type Stands,
} from "../../../lib/mesh/looks/own-landed.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface Rendered {
	render(width: number): string[];
}

const QUEST = "QEST-20261201-ABC123";
const NOON = Date.parse("2026-12-08T12:00:00Z");
const MINUTE = 60_000;

/** Enough of pi's TUI for a docked widget to be mounted and drawn. */
const tui = {
	children: [],
	terminal: { rows: 40, columns: 100 },
	requestRender() {},
	setFocus() {},
} as unknown as TUI;

let base: string;
let places: CountPlaces;
/** The quest each session is on, as the quest workflow would say. */
let quests: Map<string, string>;
/** Answers to give the next reads of a session's quest, before the map's. */
let answers: Promise<string | undefined>[];
/** What was said on pi's bus, each with its name. */
let emitted: [string, unknown][];
beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), "strip-count-wiring-"));
	quests = new Map();
	answers = [];
	emitted = [];
	places = {
		ownChanges: join(base, "own-changes"),
		// Answered at once, so a read is over by the event loop's next turn.
		questOf: (session) =>
			answers.shift() ?? Promise.resolve(quests.get(session)),
	};
	vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
	vi.setSystemTime(NOON);
});
afterEach(() => {
	vi.useRealTimers();
	rmSync(base, { recursive: true, force: true });
});

/** A pull request's page in a made-up repository. */
function pull(number: number): string {
	return `https://github.com/acme/widgets/pull/${number}`;
}

/** Say that `session` is on `quest`. */
function onQuest(session: string, quest: string): void {
	quests.set(session, quest);
}

/** Keep how the quest's change at `url` stands. */
function stands(url: string, how: Stands): void {
	const change = ownChanges(places.ownChanges, QUEST).find(
		(one) => one.url === url,
	);
	if (change === undefined) throw new Error(`${url} is not kept`);
	keepStands(change, how);
}

/** Let the read a start or a tick of the clock began finish. */
async function read(): Promise<void> {
	// The read waits on nothing but promises already settled, and those
	// all run before the loop's next turn.
	await new Promise((done) => setImmediate(done));
}

/** A session with the extension loaded, its clock in UTC. */
function loaded(session = "the-session") {
	const handlers = new Map<string, Handler>();
	let tool: { execute: (...args: unknown[]) => Promise<unknown> } | undefined;
	const widgets = new Map<string, Rendered>();
	const pi = {
		events: {
			emit: (name: string, data: unknown) => {
				emitted.push([name, data]);
			},
			on: () => () => {},
		},
		on: (event: string, handler: Handler) => handlers.set(event, handler),
		// The strip's own tool: the extension gives a second, asked for by name.
		registerTool: (registered: typeof tool & { name?: string }) => {
			if (registered.name === "standing") tool = registered;
		},
		appendEntry: () => {},
	};
	standingWidget(
		pi as unknown as ExtensionAPI,
		{ PI_PERSON_ZONE: "UTC" },
		places,
	);
	const ctx = {
		hasUI: true,
		mode: "tui",
		sessionManager: {
			getBranch: () => [],
			getSessionId: () => session,
		},
		ui: {
			theme: plainTheme(),
			setWidget: (key: string, factory: unknown) => {
				if (typeof factory !== "function") {
					widgets.delete(key);
					return;
				}
				widgets.set(key, factory(tui, plainTheme()));
			},
			onTerminalInput: () => () => {},
		},
	};
	return {
		start: async () => {
			await handlers.get("session_start")?.({ reason: "startup" }, ctx);
			await read();
		},
		/** Time passes, the clock coming round as often as it does in it. */
		pass: async (ms: number) => {
			vi.advanceTimersByTime(ms);
			await read();
		},
		/** The clock comes round to the next read of the count. */
		tick: async () => {
			vi.advanceTimersByTime(COUNT_EVERY_MS);
			await read();
		},
		shutdown: () => handlers.get("session_shutdown")?.({}, ctx),
		/** Call the standing tool, for the words it answers with. */
		call: async (params: object): Promise<string> => {
			const answer = (await tool?.execute(
				"call-1",
				params,
				undefined,
				undefined,
				ctx,
			)) as { content: { text: string }[] } | undefined;
			return answer?.content[0]?.text ?? "";
		},
		strip: () => widgets.get("standing")?.render(100),
	};
}

describe("the quest's count on the strip", () => {
	it("shows as the session starts, though it has said nothing", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1), pull(2)]);
		stands(pull(1), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON - 20 * MINUTE,
			onTrunk: true,
		});
		stands(pull(2), { state: "open", readAt: NOON });
		const session = loaded();

		await session.start();

		expect(session.strip()).toEqual([
			"✓ Landed      11:40  1 of 2 on main, last 11:40",
		]);
	});

	it("moves with no turn of the session's once a change lands", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1), pull(2)]);
		stands(pull(1), { state: "open", readAt: NOON });
		stands(pull(2), { state: "open", readAt: NOON });
		const session = loaded();
		await session.start();
		expect(session.strip()).toEqual(["✓ Landed        0 of 2 on main"]);

		stands(pull(2), {
			state: "merged",
			readAt: NOON + 10_000,
			mergedAt: NOON + 5_000,
			onTrunk: true,
		});
		await session.tick();

		expect(session.strip()).toEqual([
			"✓ Landed      12:00  1 of 2 on main, last 12:00",
		]);
	});

	it("shows once the quest proposes its first change", async () => {
		onQuest("the-session", QUEST);
		const session = loaded();
		await session.start();
		expect(session.strip()).toBeUndefined();

		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		await session.tick();

		expect(session.strip()).toEqual([
			"✓ Landed        0 of 1 on main, 1 not yet read",
		]);
	});

	it("keeps the session's own words beside it, at the time they were said", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON - 20 * MINUTE,
			onTrunk: true,
		});
		const session = loaded();
		await session.start();

		await session.call({ landed: "the fence fix" });

		expect(session.strip()).toEqual([
			"✓ Landed      12:00  1 of 1 on main, last 11:40 · the fence fix",
		]);
	});

	it("shows nothing for a session on a quest that proposed nothing", async () => {
		onQuest("the-session", QUEST);
		const session = loaded();

		await session.start();
		await session.tick();

		expect(session.strip()).toBeUndefined();
	});

	it("goes once every change is closed unmerged, the session saying nothing", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), { state: "open", readAt: NOON });
		const session = loaded();
		await session.start();

		stands(pull(1), { state: "closed", readAt: NOON });
		await session.tick();

		expect(session.strip()).toBeUndefined();
	});

	it("reads no more once the session shuts down", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), { state: "open", readAt: NOON });
		const session = loaded();
		await session.start();
		await session.shutdown();

		stands(pull(1), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON,
			onTrunk: true,
		});
		await session.tick();

		expect(session.strip()).toEqual(["✓ Landed        0 of 1 on main"]);
	});

	// With the real readers a record that couldn't be read was read as
	// no quest, and the count left the strip until the next read.
	it("stands as it was through a read that fails", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), { state: "open", readAt: NOON });
		const session = loaded();
		await session.start();

		answers.push(Promise.reject(new Error("the record can't be read")));
		await session.tick();

		expect(session.strip()).toEqual(["✓ Landed        0 of 1 on main"]);
	});

	it("drops a read still under way as the session starts again", async () => {
		const other = "QEST-20261202-OTHER1";
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		keepProposed(places.ownChanges, other, [pull(7), pull(8)]);
		let late: (quest: string) => void = () => {};
		answers.push(
			new Promise((answer) => {
				late = answer;
			}),
		);
		const session = loaded();
		await session.start();
		await session.start();
		expect(session.strip()).toEqual([
			"✓ Landed        0 of 1 on main, 1 not yet read",
		]);

		late(other);
		await read();

		expect(
			session.strip(),
			"the first start's read, answered late, is another start's",
		).toEqual(["✓ Landed        0 of 1 on main, 1 not yet read"]);
	});

	it("says when its open changes were read once that is long ago, with time alone", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), { state: "open", readAt: NOON });
		const session = loaded();
		await session.start();
		expect(session.strip()).toEqual(["✓ Landed        0 of 1 on main"]);

		await session.pass(COUNT_STALE_MS + COUNT_EVERY_MS);

		expect(session.strip()).toEqual([
			"✓ Landed        0 of 1 on main, read 12:00",
		]);
	});

	it("says the count in the tool's answer, as the strip reads", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), {
			state: "merged",
			readAt: NOON,
			mergedAt: NOON - 20 * MINUTE,
			onTrunk: true,
		});
		const session = loaded();
		await session.start();

		expect(await session.call({ landed: "the fence fix" })).toBe(
			"The strip above the input now reads:\nLanded: 1 of 1 on main, last 11:40 · the fence fix",
		);
		// It said "no strip shows" with the count still on the strip.
		expect(await session.call({ landed: "" })).toBe(
			"The standing says nothing now, so the strip shows only its quest's count:\nLanded: 1 of 1 on main, last 11:40",
		);
		expect(session.strip()).toEqual([
			"✓ Landed      11:40  1 of 1 on main, last 11:40",
		]);
	});

	it("leaves the count out of what is said of the strip on the bus", async () => {
		onQuest("the-session", QUEST);
		keepProposed(places.ownChanges, QUEST, [pull(1)]);
		stands(pull(1), { state: "open", readAt: NOON });
		const session = loaded();
		await session.start();
		await session.call({ landed: "the fence fix" });

		expect(
			emitted.length,
			"the strip is said on the bus for the session's presence",
		).toBeGreaterThan(0);
		expect(JSON.stringify(emitted)).toContain("the fence fix");
		expect(JSON.stringify(emitted)).not.toContain("on main");
	});
});
