/**
 * An ordered carry of a seat whose follower can start it again first,
 * through a whole session: the ask reaches the follower only through
 * the carry the session's state hands its ordering (peer/state.ts),
 * and the order's way back only through its steerer, so with either
 * dropped there every part still passes on its own. The seat's own
 * watch of its inbox goes on until it has quit, so the order it put
 * back must lie there untaken until then.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { refusedFileOf } from "../../../lib/internal/carry/ordered.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	offerStartAgain,
	withdrawStartAgain,
} from "../../../lib/internal/reload/start-again.ts";
import {
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import { letIn } from "../../../lib/internal/session/turned-away.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { quietFor, until } from "../../support/until.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

const QUEST = "QEST-20261210-AGA1N0";

/** An order to carry the session to penelope, as its node steers one in. */
const ORDER = {
	act: "ordered-carry",
	to: "penelope",
	why: "its build needs more cores",
	by: "Z9Y8X7",
	from: "Z9Y8X7",
};

/** How often the session looks at its inboxes again, here. */
const LOOK_MS = 200;

const loaded = () => join(sessionRegistryDir(), `${session}.json`);

/** The folder a carry of the session from here leaves its word in. */
const handover = () =>
	join(questWorkspacesRoot(), QUEST, "handover", thisMachine());

afterEach(() => {
	withdrawStartAgain(session);
	closeLanded(session);
	letIn(session);
	rmSync(loaded(), { force: true });
	rmSync(join(questWorkspacesRoot(), QUEST), { recursive: true, force: true });
});

/** The session started idle with a quest loaded, and its inbox. */
async function seated() {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		loaded(),
		JSON.stringify({
			sessionId: session,
			instanceId: "i-1",
			cwd: fixture.root,
			quest: QUEST,
			openedAt: "2026-12-10T07:00:00.000Z",
		}),
	);
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const told: string[] = [];
	// How often what holds it was looked at: each look asks this once.
	let looks = 0;
	// Every other call a screen takes is answered with nothing.
	const ui = new Proxy(
		{},
		{
			get: (_, key) =>
				key === "notify" ? (text: string) => told.push(text) : () => undefined,
		},
	);
	const { emit } = await startSession(
		{},
		{
			hasUI: true,
			ui,
			isIdle: () => true,
			hasPendingMessages: () => {
				looks += 1;
				return false;
			},
			abort: () => undefined,
			shutdown: () => {},
		},
		undefined,
		undefined,
		undefined,
		undefined,
		LOOK_MS,
	);
	const inbox = inboxOf(steer, "7M6JKG");
	mkdirSync(inbox, { recursive: true });
	const steered = (body: Record<string, string>) => {
		const name = join(inbox, `${Date.now()}-0a1b.json`);
		writeFileSync(`${name}.tmp`, JSON.stringify(body));
		renameSync(`${name}.tmp`, name);
	};
	/** The steers waiting in its inbox, by name. */
	const waiting = () =>
		readdirSync(inbox).filter((name) => name.endsWith(".json"));
	return { told, steered, waiting, emit, looks: () => looks };
}

/**
 * A follower that answers as a room's does (reload-workflow's
 * room.ts): it runs what it was given, says on the bus that the seat
 * restarts, and answers that it is leaving, the quit asked. What lay
 * in the inbox at each ask and each restart it said are kept.
 */
function followed(one: Awaited<ReturnType<typeof seated>>) {
	const left: string[][] = [];
	const restarts: RestartAsk[] = [];
	offerStartAgain(
		{
			now: async (before) => {
				before?.();
				left.push(one.waiting());
				const restart: RestartAsk = {
					session,
					sessionFile: join(fixture.root, "next.jsonl"),
					restarting: true,
				};
				restarts.push(restart);
				one.emit(RESTART_ASK, restart);
				return { leaving: true };
			},
		},
		session,
	);
	return { left, restarts };
}

/**
 * A follower quitting already by its own look, as a room's is once it
 * has said on the bus that the seat restarts: asked then, it runs what
 * it was given and answers that it is leaving, saying nothing more.
 */
function quitting(one: Awaited<ReturnType<typeof seated>>) {
	const left: string[][] = [];
	const restart: RestartAsk = {
		session,
		sessionFile: join(fixture.root, "next.jsonl"),
		restarting: true,
	};
	one.emit(RESTART_ASK, restart);
	offerStartAgain(
		{
			now: async (before) => {
				before?.();
				left.push(one.waiting());
				return { leaving: true };
			},
		},
		session,
	);
	return { left, restart };
}

/**
 * A follower that reloads its session, as one following an install
 * does (reload-workflow's follow.ts): it runs what it was given and
 * answers that it is leaving, saying on no bus that it restarts, and
 * says for itself that it leaves from then, for as long as `leaves`.
 */
function reloading(one: Awaited<ReturnType<typeof seated>>) {
	const left: string[][] = [];
	const going = { leaves: false };
	const answers = {
		now: async (before?: () => void) => {
			before?.();
			left.push(one.waiting());
			going.leaves = true;
			return { leaving: true, by: "reload" } as const;
		},
		leaves: () => going.leaves,
	};
	offerStartAgain(answers, session);
	return { left, going };
}

/** How often it said that it starts again first. */
const saidStarts = (told: readonly string[]) =>
	told.filter((text) => text.includes("starts again on that one")).length;

// Given 30 s, so one that hangs says so soon: a session first looks at
// its inbox three seconds after it starts, as it does for a person.
describe("an ordered carry of a session whose follower can start it again", () => {
	it("asks the follower, which finds the order back in its inbox as it quits", async () => {
		const one = await seated();
		const { left } = followed(one);

		one.steered(ORDER);

		await until(
			"it to say it starts again first",
			() => saidStarts(one.told) > 0,
			10_000,
		);
		expect(left[0], "the one order, taken and put back").toHaveLength(1);
		expect(
			existsSync(join(handover(), `${session}.done.json`)),
			"nothing is carried",
		).toBe(false);
		expect(
			existsSync(refusedFileOf(handover(), session)),
			"and nothing refused, so its node waits on for the start",
		).toBe(false);
	}, 30_000);

	it("leaves the order it put back for its start, though it watches its inbox until it has quit", async () => {
		const one = await seated();
		const { left } = followed(one);
		one.steered(ORDER);
		await until(
			"it to say it starts again first",
			() => saidStarts(one.told) > 0,
			10_000,
		);

		// Its watcher hears the order put back within milliseconds, and
		// it looks at its inboxes again every LOOK_MS: five looks go by.
		await quietFor(LOOK_MS);

		expect(left, "its follower was asked the once").toHaveLength(1);
		expect(one.waiting(), "and the order lies there for the start").toEqual(
			left[0],
		);
		expect(saidStarts(one.told), "said once").toBe(1);
	}, 30_000);

	it("leaves the order for its start where its follower was quitting already as the order came", async () => {
		const one = await seated();
		const { left } = quitting(one);
		one.steered(ORDER);
		await until(
			"it to say it starts again first",
			() => saidStarts(one.told) > 0,
			10_000,
		);

		// Five looks go by, the quit asked before the order still under way.
		await quietFor(LOOK_MS);

		expect(left, "its follower was asked the once").toHaveLength(1);
		expect(one.waiting(), "and the order lies there for the start").toEqual(
			left[0],
		);
		expect(saidStarts(one.told), "said once").toBe(1);
	}, 30_000);

	it("takes the order up again once a quit asked before it came didn't hold", async () => {
		const one = await seated();
		const { left, restart } = quitting(one);
		one.steered(ORDER);
		await until("its follower to be asked", () => left.length > 0, 10_000);

		// From here its follower answers as one that quits afresh, and the
		// quit asked first is said not to have held.
		const afresh = followed(one);
		restart.restarting = false;

		await until(
			"its follower to be asked again",
			() => afresh.left.length > 0,
			10_000,
		);
		// Five looks more, in which the second quit is still under way.
		await quietFor(LOOK_MS);
		expect(
			afresh.left,
			"asked once more, by the order taken again",
		).toHaveLength(1);
		expect(one.waiting(), "the one order, put back again").toHaveLength(1);
	}, 30_000);

	it("leaves the order for the runtime its reload starts, its follower saying that it leaves", async () => {
		const one = await seated();
		const { left } = reloading(one);
		one.steered(ORDER);
		await until("its follower to be asked", () => left.length > 0, 10_000);

		// Five looks go by, the reload asked for still under way.
		await quietFor(LOOK_MS);

		expect(left, "its follower was asked the once").toHaveLength(1);
		expect(one.waiting(), "and the order lies there for that runtime").toEqual(
			left[0],
		);
		expect(
			one.told.filter((text) => text.includes("it reloads onto")),
			"said once that it reloads first",
		).toHaveLength(1);
	}, 30_000);

	it("takes the order up again itself once its reload didn't land", async () => {
		const one = await seated();
		const { left, going } = reloading(one);
		one.steered(ORDER);
		await until("its follower to be asked", () => left.length > 0, 10_000);

		// As a follower whose host failed its reload says.
		going.leaves = false;

		await until(
			"its follower to be asked again",
			() => left.length > 1,
			10_000,
		);
		// Five looks more, in which the second reload is still under way.
		await quietFor(LOOK_MS);
		expect(left, "asked once more, by the order taken again").toHaveLength(2);
		expect(one.waiting(), "the one order, put back again").toHaveLength(1);
	}, 30_000);

	it("looks at what holds it twice, as ever, where nothing follows its harness", async () => {
		const one = await seated();

		one.steered(ORDER);

		await until(
			"its carry to go or be refused",
			() => one.told.some((text) => /Carried to|refused/.test(text)),
			10_000,
		);
		expect(one.looks(), "never a third time, its doors let go").toBe(2);
	}, 30_000);

	it("takes the order up again itself once its quit didn't hold", async () => {
		const one = await seated();
		const { left, restarts } = followed(one);
		one.steered(ORDER);
		await until("its follower to be asked", () => left.length > 0, 10_000);

		// As a room's follower says a quit that didn't hold.
		for (const restart of restarts) restart.restarting = false;

		await until(
			"its follower to be asked again",
			() => left.length > 1,
			10_000,
		);
		// Five looks more, in which the second quit is still under way.
		await quietFor(LOOK_MS);
		expect(left, "asked once more, by the order taken again").toHaveLength(2);
		expect(one.waiting(), "the one order, put back again").toHaveLength(1);
	}, 30_000);
});
