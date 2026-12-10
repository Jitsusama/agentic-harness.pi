/**
 * A session the mesh itself carried, by an order or by a person's
 * Carry, whose close then failed: once its node says that carry failed
 * before anything started, the session's own wiring tells both of the
 * latches that held it as carried, whichever carry it was, and a run
 * that starts looks at the mark itself.
 *
 * Each latch is told only through the carry the session's state hands
 * it (peer/state.ts), so these go through a whole session: with either
 * callback dropped there, every part still passes on its own. So does
 * the word an order holds of its room, which reaches the carry's own
 * looks only through that same hand-over.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import { carryFailedFileOf } from "../../../lib/internal/carry/carry-failed.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { sessionRegistryDir } from "../../../lib/internal/quest/sessions/loaded.ts";
import { questWorkspacesRoot } from "../../../lib/internal/quest/workspace/workspace-root.ts";
import {
	letIn,
	turnedAway,
} from "../../../lib/internal/session/turned-away.ts";
import { treeRecordDir } from "../../../lib/internal/work-records.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { FROM_PERSON } from "../../../lib/mesh/steer-who.ts";
import {
	bareOrigin,
	cloneAt,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { until } from "../../support/until.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

const QUEST = "QEST-20261208-WIRED0";

/** An order to carry the session to penelope, as its node steers one in. */
const ORDER = {
	act: "ordered-carry",
	to: "penelope",
	why: "its build needs more cores",
	by: "Z9Y8X7",
	from: "Z9Y8X7",
};

/** A person's Carry of the session to penelope, from outside its window. */
const CARRY = { act: "carry", to: "penelope", from: FROM_PERSON };

const loaded = () => join(sessionRegistryDir(), `${session}.json`);

/** The done file a carry of the session from here leaves. */
const doneFile = () =>
	join(
		questWorkspacesRoot(),
		QUEST,
		"handover",
		thisMachine(),
		`${session}.done.json`,
	);

const made: string[] = [];
afterEach(() => {
	closeLanded(session);
	letIn(session);
	rmSync(loaded(), { force: true });
	rmSync(join(questWorkspacesRoot(), QUEST), { recursive: true, force: true });
	vi.unstubAllEnvs();
	removeAll(made);
});

/**
 * The session started with a quest loaded, steered through its inbox,
 * whose close does nothing, so it stays open once it carried. It is
 * idle unless `isIdle` says otherwise.
 */
async function carriedSession(isIdle: () => boolean = () => true) {
	mkdirSync(sessionRegistryDir(), { recursive: true });
	writeFileSync(
		loaded(),
		JSON.stringify({
			sessionId: session,
			instanceId: "i-1",
			cwd: fixture.root,
			quest: QUEST,
			openedAt: "2026-12-08T07:00:00.000Z",
		}),
	);
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const told: string[] = [];
	let aborted = 0;
	// Every other call a screen takes is answered with nothing.
	const ui = new Proxy(
		{},
		{
			get: (_, key) =>
				key === "notify" ? (text: string) => told.push(text) : () => undefined,
		},
	);
	const { fire } = await startSession(
		{},
		{
			hasUI: true,
			ui,
			isIdle,
			hasPendingMessages: () => false,
			abort: () => {
				aborted += 1;
			},
			// Plain pi's close, which never lands here.
			shutdown: () => {},
		},
	);
	let steers = 0;
	const steered = (body: Record<string, string>) => {
		const inbox = inboxOf(steer, "7M6JKG");
		mkdirSync(inbox, { recursive: true });
		steers += 1;
		const name = join(inbox, `${Date.now()}-0a${steers}b.json`);
		writeFileSync(`${name}.tmp`, JSON.stringify(body));
		renameSync(`${name}.tmp`, name);
	};
	/** How many carries the session said it carried. */
	const carries = () =>
		told.filter((text) => /^Carried to penelope[;,].*closing\.$/.test(text))
			.length;
	/** Steers `body` in and waits until the session has carried `count` times. */
	const carriedBy = async (body: Record<string, string>, count: number) => {
		steered(body);
		await until(
			`carry ${count} carries`,
			() => carries() === count,
			10_000,
		).catch((error: unknown) => {
			throw new Error(
				`${error instanceof Error ? error.message : String(error)} Told: ${JSON.stringify(told)}`,
			);
		});
	};
	return { fire, told, carries, carriedBy, steered, aborts: () => aborted };
}

/** The word a node leaves that the session's newest carry failed at its push. */
function nodeSaysFailed(): void {
	const done = doneFile();
	const { at } = JSON.parse(readFileSync(done, "utf8")) as { at: string };
	writeFileSync(
		carryFailedFileOf(dirname(done), session),
		JSON.stringify({
			session,
			carry: "c-1",
			to: "penelope",
			step: "push",
			done: at,
			at: new Date().toISOString(),
		}),
	);
}

// Each case is given 30 s, so one that hangs says so soon: a session
// first looks at its inbox three seconds after it starts, as it does
// for a person, and each of its two waits below may take its ten.
describe("a session its own mesh carried, whose close failed and whose node then said the carry failed", () => {
	it("takes its node's next order where an order carried it", async () => {
		const one = await carriedSession();
		await one.carriedBy(ORDER, 1);
		nodeSaysFailed();

		await one.carriedBy(ORDER, 2);

		expect(
			one.told.filter((text) => text.includes("came once this session was")),
		).toEqual([]);
	}, 30_000);

	// A run is stopped by what the last Carry latched, and nothing but
	// the run itself may have looked at the session since the word came.
	it("runs again where a person's Carry carried it, the run itself looking at its mark", async () => {
		const one = await carriedSession();
		await one.carriedBy(CARRY, 1);
		await one.fire("agent_start");
		const stopped = one.aborts();
		nodeSaysFailed();

		await one.fire("agent_start");

		expect(stopped, "runs stopped while it was held as carried").toBe(1);
		expect(one.aborts(), "none stopped once its node said so").toBe(1);
		// Asked here, the mark would lift whether the run looked or not:
		// the look says so once, as it lifts.
		expect(
			one.told.filter((text) => text.includes("so it never left")),
			"said by the run's own look",
		).toHaveLength(1);
		expect(turnedAway(session), "its mark is gone").toBeUndefined();
	}, 30_000);

	// An order carried it and its close never landed; that hold had its
	// time, said here as the registry is told, since the time itself is a
	// quarter hour. A person's Carry then carried it, and failed. The
	// order's carry went all the same, and its done file is the one the
	// Carry wrote over: the word says nothing of it, so the session is
	// still one that left.
	it("stays carried where a person's Carry of it failed after an order had carried it", async () => {
		const one = await carriedSession();
		await one.carriedBy(ORDER, 1);
		closeLanded(session);
		await one.carriedBy(CARRY, 2);
		const told = one.told.length;
		nodeSaysFailed();

		await one.fire("agent_start");

		// Each latch that holds it as carried stops the run.
		expect(one.aborts(), "times the run was stopped").toBeGreaterThan(0);
		expect(turnedAway(session)).toContain("was carried to penelope");
		expect(
			one.told.slice(told).filter((text) => text.includes("never left")),
			"said of the carry that failed",
		).toEqual([]);
	}, 30_000);

	// The other way about: a person's Carry carried it and its close
	// never landed, and the order that carried it next is the one that
	// failed.
	it("stays carried where an order's carry of it failed after a person's Carry had carried it", async () => {
		const one = await carriedSession();
		await one.carriedBy(CARRY, 1);
		closeLanded(session);
		await one.carriedBy(ORDER, 2);
		nodeSaysFailed();

		await one.fire("agent_start");

		expect(one.aborts(), "times the run was stopped").toBeGreaterThan(0);
		expect(turnedAway(session)).toContain("was carried to penelope");
	}, 30_000);
});

describe("an order that holds its room's word, steered into a whole session", () => {
	const ROOM = "v2s-gcp-provider-lane-1";

	// The order looks at the session's trees by the word, twice, and
	// then hands its carry over: handed the room's name alone there, the
	// carry's own looks judge by that name, and a tree taken up since
	// leaves for a room that declared nothing.
	it("refuses a shared tree its run took up once the carry had begun, writing no done file", async () => {
		const home = join(fixture.root, "home");
		mkdirSync(home);
		vi.stubEnv("HOME", home);
		const tree = await cloneAt(
			await bareOrigin(made),
			join(home, "world", "trees", "app", "src"),
		);
		const records = createTreeMemory(treeRecordDir());
		let took = false;
		// Its run takes the tree up as it winds down under the carry,
		// which has turned the session away by then: both of the order's
		// looks, and the carry's first, are past.
		const one = await carriedSession(() => {
			if (took || turnedAway(session) === undefined) return true;
			took = true;
			records.remember({
				identity: { key: "app-wired", shareable: false },
				path: tree,
				providerId: "git",
				sessions: [session],
			});
			return false;
		});
		const ended = () =>
			one.told.find((text) => /stays here, working\.$|closing\.$/.test(text));

		try {
			one.steered({ ...ORDER, to: ROOM, takes: "unsaid" });
			await until("the order ends", () => ended() !== undefined, 15_000);
		} finally {
			records.forget(tree);
		}

		expect(took, "its run took the tree up under the carry").toBe(true);
		expect(ended()).toContain(
			`its work couldn't be carried: it holds ~/world/trees/app/src, which ${ROOM} makes in the trees its sessions share only with a pi-carry that says so, and the room declared nothing of its pi-carry: \`pi-carry takes\`, run there, prints what to declare`,
		);
		expect(existsSync(doneFile()), "a done file says it left").toBe(false);
	}, 30_000);
});
