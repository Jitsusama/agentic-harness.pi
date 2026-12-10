/**
 * An ordered carry of a seat whose follower can start it again first,
 * through a whole session: the ask reaches the follower only through
 * the carry the session's state hands its ordering (peer/state.ts),
 * and the order's way back only through its steerer, so with either
 * dropped there every part still passes on its own.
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
import { letIn } from "../../../lib/internal/session/turned-away.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { until } from "../../support/until.ts";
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
	// Every other call a screen takes is answered with nothing.
	const ui = new Proxy(
		{},
		{
			get: (_, key) =>
				key === "notify" ? (text: string) => told.push(text) : () => undefined,
		},
	);
	await startSession(
		{},
		{
			hasUI: true,
			ui,
			isIdle: () => true,
			hasPendingMessages: () => false,
			abort: () => undefined,
			shutdown: () => {},
		},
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
	return { told, steered, waiting };
}

// Given 30 s, so one that hangs says so soon: a session first looks at
// its inbox three seconds after it starts, as it does for a person.
describe("an ordered carry of a session whose follower can start it again", () => {
	it("asks the follower, which finds the order back in its inbox as it quits", async () => {
		const one = await seated();
		// What lay in the inbox each time the follower ran what it was given.
		const left: string[][] = [];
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

		one.steered(ORDER);

		await until(
			"it to say it starts again first",
			() => one.told.some((text) => text.includes("starts again on that one")),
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
});
