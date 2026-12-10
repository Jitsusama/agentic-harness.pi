/**
 * What a start takes up of the groups and stops its log kept is its
 * own session's alone: a fork's log holds the entries of the session
 * it forked from, and takes up none of them. What it is told names
 * only what doesn't already stand, counts an entry as kept here only
 * where it reads as one, and is kept as told only once it was told.
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEARD_CARRIED } from "../../../extensions/mesh-workflow/peer/start-presence.ts";
import { recordArrival } from "../../../lib/internal/carry/arrival-record.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import {
	ROLLOVER_CARRY,
	ROLLOVER_RECORD,
} from "../../../lib/internal/session/rollover.ts";
import { HEARD_KEPT, heardToKeep } from "../../../lib/mesh/heard-kept.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import type { Stop } from "../../../lib/mesh/stop.ts";
import {
	fixture,
	noNode,
	type Sent,
	session,
	startSession,
	stopping,
} from "./support/mesh.ts";

/** A session pi made of the first one's log, under an id of its own. */
const OTHER = "01a20000-0000-7000-8000-0000000f0a4c";

/** A stop the session set on 9 December on the peer at `address`. */
const stopOn = (address: string): Stop => ({
	address,
	at: "2026-12-09T17:00:00.000Z",
	why: "floods",
});

/** The log entry keeping `joined` and `stops` as said on `machine` by `by`, or by no session named. */
const keptOn = (
	machine: string,
	joined: readonly string[],
	stops: readonly Stop[],
	by?: string,
) => ({
	type: "custom",
	customType: HEARD_KEPT,
	data: heardToKeep(joined, stops, machine, by),
});

/** What a session kept of its groups and stops, in order. */
const keptOf = (entries: readonly { type: string; data: unknown }[]) =>
	entries.filter((one) => one.type === HEARD_KEPT).map((one) => one.data);

/** Those kept, as a later start's log reads them. */
const asLogged = (entries: readonly { type: string; data: unknown }[]) =>
	keptOf(entries).map((data) => ({
		type: "custom",
		customType: HEARD_KEPT,
		data,
	}));

/** What a session was told of what its log kept, each as its words. */
const toldOf = (sent: readonly Sent[]) =>
	sent
		.filter((one) => one.message.customType === HEARD_CARRIED)
		.map((one) => String(one.message.content));

/** What the session `id` publishes of itself on the mesh. */
const presenceOf = (id: string) =>
	createPresences(join(fixture.paths.mesh, "presence")).of(id);

/** pi's side of the session `id`, whose log is `branch`. */
const under = (id: string, branch: unknown[]) => ({
	sessionManager: {
		getSessionId: () => id,
		getSessionName: () => undefined,
		getCwd: () => fixture.root,
		getSessionFile: () => join(fixture.root, `${id}.jsonl`),
		getBranch: () => branch,
	},
});

/** How a start opens what it says of an entry kept here that names no session. */
const UNNAMED_SAID =
	"This session's log last kept its groups and stops on this machine without naming the session that kept them, so none was taken up: a session forked from another starts with that one's log, and they may be that one's.";

/** What a fork's own log keeps at its first start: none, named for it. */
const NONE_OF_ITS_OWN = [
	expect.objectContaining({ joined: [], stops: [], session: OTHER }),
];

/** An environment with no node, on a machine the session `by` arrived at from `machine` an hour ago. */
function arrivedFrom(machine: string, by: string = session): NodeJS.ProcessEnv {
	const env = noNode();
	env.PI_QUEST_WORKSPACES = join(fixture.root, "workspaces");
	recordArrival(join(env.PI_QUEST_WORKSPACES, "QEST-20261021-7M6JKG"), by, {
		at: new Date(Date.now() - 3_600_000).toISOString(),
		from: machine,
		whole: true,
		said: [],
	});
	return env;
}

/** The session, having joined `group` and stopped the peer at `address` here. */
async function heardHere(
	env: NodeJS.ProcessEnv,
	group: string,
	address: string,
) {
	const started = await startSession(env);
	await started.tools.get("mesh_join")?.execute("call-1", { group });
	await stopping(started.tools, { peer: address });
	return started;
}

describe("a session forked from another's log", () => {
	it("takes up none of the groups that one's log kept, and is told nothing, beside it on the machine that kept them", async () => {
		const env = noNode();
		const first = await heardHere(env, "#harness", "P9R1KI");

		const forked = await startSession(
			env,
			under(OTHER, asLogged(first.entries)),
		);

		expect(presenceOf(OTHER)?.joined, "on the mesh, in none").toEqual([]);
		expect(toldOf(forked.sent)).toEqual([]);
		expect(keptOf(forked.entries)).toEqual(NONE_OF_ITS_OWN);
		expect(
			presenceOf(session)?.joined,
			"the one it forked from is in its group still",
		).toEqual(["#harness"]);
	});

	// Nothing tells its log from its parent's there, so it is told once
	// as its parent would be: the cost of the parent not losing them
	// unsaid.
	it("takes up none where the entry names no session, as one kept before entries named theirs, and is told of them once", async () => {
		const env = noNode();
		await heardHere(env, "#harness", "P9R1KI");
		const unnamed = [keptOn(thisMachine(env), ["#harness"], [])];

		const forked = await startSession(env, under(OTHER, unnamed));

		expect(presenceOf(OTHER)?.joined, "on the mesh, in none").toEqual([]);
		expect(toldOf(forked.sent)).toEqual([
			`${UNNAMED_SAID} Its log holds as joined #harness, which it is not in: mesh_join joins one. mesh_groups says what it is in.`,
		]);
		expect(keptOf(forked.entries)).toEqual(NONE_OF_ITS_OWN);

		const again = await startSession(
			env,
			under(OTHER, [...unnamed, ...asLogged(forked.entries)]),
		);
		expect(toldOf(again.sent), "at its next start").toEqual([]);
	});

	it("takes up none of them on a machine that one was carried to, whose arrival is no word for the fork", async () => {
		const env = arrivedFrom("elsewhere");

		const forked = await startSession(
			env,
			under(OTHER, [
				keptOn("elsewhere", ["#harness"], [stopOn("P9R1KI")], session),
			]),
		);

		expect(presenceOf(OTHER)?.joined, "on the mesh, in none").toEqual([]);
		expect(toldOf(forked.sent)).toEqual([]);
		expect(keptOf(forked.entries)).toEqual(NONE_OF_ITS_OWN);
	});

	// The arrival is the fork's own here, so only the name in the entry
	// says the groups were another session's.
	it("takes up none of them on a machine the fork itself was carried to", async () => {
		const env = arrivedFrom("elsewhere", OTHER);

		const forked = await startSession(
			env,
			under(OTHER, [
				keptOn("elsewhere", ["#harness"], [stopOn("P9R1KI")], session),
			]),
		);

		expect(presenceOf(OTHER)?.joined, "on the mesh, in none").toEqual([]);
		expect(toldOf(forked.sent)).toEqual([]);
		expect(keptOf(forked.entries)).toEqual(NONE_OF_ITS_OWN);
	});
});

/** The fresh log the session's own rolls over into: its roll-over record, then what it kept. */
async function rolledOver(first: Awaited<ReturnType<typeof heardHere>>) {
	const carry = { carried: {} as Record<string, unknown> };
	first.emit(ROLLOVER_CARRY, carry);
	await first.fire("session_shutdown");
	return [
		{
			type: "custom",
			id: "r1",
			parentId: null,
			customType: ROLLOVER_RECORD,
			data: {
				parentSession: join(fixture.root, `${session}.jsonl`),
				parentLeaf: "a1",
				dropped: 3,
				carried: carry.carried,
			},
		},
		...asLogged(first.entries),
	];
}

describe("a session rolled over into a fresh log", () => {
	it("carries on in its groups with its stops, told nothing of the entries the log it rolled from kept", async () => {
		const env = noNode();
		const fresh = await rolledOver(await heardHere(env, "#harness", "P9R1KI"));

		const rolled = await startSession(env, under(OTHER, fresh));

		expect(toldOf(rolled.sent)).toEqual([]);
		expect(presenceOf(OTHER)?.joined).toEqual(["#harness"]);
		expect(presenceOf(OTHER)?.stops?.map((stop) => stop.address)).toEqual([
			"P9R1KI",
		]);
	});

	// With no presence of the one it rolled from, the log is the only
	// copy, and its newest entry names that one.
	it("takes up the groups the one it rolled from kept, where no presence of that one is left", async () => {
		const env = noNode();
		const fresh = await rolledOver(await heardHere(env, "#harness", "P9R1KI"));
		createPresences(join(fixture.paths.mesh, "presence")).forget(session);

		const rolled = await startSession(env, under(OTHER, fresh));

		expect(presenceOf(OTHER)?.joined).toEqual(["#harness"]);
		expect(toldOf(rolled.sent)).toEqual([
			expect.stringContaining(
				"It is again in 1 group it had joined, and hears what is sent to it: #harness. 1 stop it had set is not set now, on P9R1KI: mesh_stop sets one again, and tells that peer.",
			),
		]);
		expect(keptOf(rolled.entries), "kept as its own from then on").toEqual([
			expect.objectContaining({ joined: ["#harness"], session: OTHER }),
		]);
	});
});

describe("a session whose log last kept its groups here in an entry naming no session", () => {
	// A pi from before entries named their session kept it. A hosted
	// conversation closed, or a room started again, leaves no presence,
	// and the log is the only copy of what it had joined and stopped.
	it("is told its groups and stops where no presence of it is left, takes up none, and keeps none as its own only once told", async () => {
		const env = noNode();

		const { sent, entries } = await startSession(env, {}, [
			keptOn(thisMachine(env), ["#harness"], [stopOn("P9R1KI")]),
		]);

		expect(presenceOf(session)?.joined).toEqual([]);
		expect(presenceOf(session)?.stops ?? []).toEqual([]);
		expect(toldOf(sent)).toEqual([
			`${UNNAMED_SAID} Its log holds as joined #harness, which it is not in: mesh_join joins one. Its log holds as stopped P9R1KI, which no stop stands on: mesh_stop sets one again, and tells that peer. mesh_groups says what it is in.`,
		]);
		expect(keptOf(entries), "kept once told").toEqual([
			expect.objectContaining({ joined: [], stops: [], session }),
		]);
	});

	// An empty entry naming it, written over the old one untold, would
	// have no later start say what it had.
	it("has no entry of its own written over that one until it was told, and is told at its next start", async () => {
		const env = noNode();
		const unnamed = [
			keptOn(thisMachine(env), ["#harness"], [stopOn("P9R1KI")]),
		];
		fixture.unsent = (message) => message.customType === HEARD_CARRIED;
		const first = await startSession(env, {}, unnamed);
		expect(keptOf(first.entries), "kept before it was told").toEqual([]);
		fixture.unsent = undefined;

		const again = await startSession(env, {}, [
			...unnamed,
			...asLogged(first.entries),
		]);

		expect(
			toldOf(again.sent),
			"though the first start's presence stands",
		).toEqual([expect.stringContaining("Its log holds as stopped P9R1KI")]);
		expect(keptOf(again.entries), "kept once told").toEqual([
			expect.objectContaining({ joined: [], stops: [], session }),
		]);
	});

	it("is told nothing where its presence here holds them all, and keeps them as its own", async () => {
		const env = noNode();
		await heardHere(env, "#harness", "P9R1KI");

		const { sent, entries } = await startSession(env, {}, [
			keptOn(thisMachine(env), ["#harness"], [stopOn("P9R1KI")]),
		]);

		expect(toldOf(sent)).toEqual([]);
		expect(presenceOf(session)?.joined).toEqual(["#harness"]);
		expect(keptOf(entries)).toEqual([
			expect.objectContaining({ joined: ["#harness"], session }),
		]);
	});
});

describe("what a start is told of the groups and stops its log kept", () => {
	it("names, where nothing says it was carried, only the groups it isn't in and the stops that don't stand here", async () => {
		const env = noNode();
		await heardHere(env, "#harness", "P9R1KI");

		const { sent } = await startSession(env, {}, [
			keptOn(
				"elsewhere",
				["#harness", "#other"],
				[stopOn("P9R1KI"), stopOn("QQ11QQ")],
				session,
			),
		]);

		expect(toldOf(sent)).toEqual([
			"This session's log last kept its groups and stops on elsewhere, and nothing on this machine says it was carried here from there, so none was taken up. It had joined #other there: mesh_join joins one. It had stopped QQ11QQ there: mesh_stop sets one again, and tells that peer. mesh_groups says what it is in.",
		]);
	});

	it("is told nothing where all its log kept elsewhere already stands here", async () => {
		const env = noNode();
		await heardHere(env, "#harness", "P9R1KI");

		const { sent } = await startSession(env, {}, [
			keptOn("elsewhere", ["#harness"], [stopOn("P9R1KI")], session),
		]);

		expect(toldOf(sent)).toEqual([]);
	});

	// What it took none of, and each stop, stand nowhere but in the
	// words: a log that said them told before they were would have them
	// told to nobody.
	it("is told at its next start what it couldn't be told at this one, the log keeping nothing as said here meanwhile", async () => {
		const env = arrivedFrom("elsewhere");
		const carriedIn = [
			keptOn("elsewhere", ["#harness"], [stopOn("P9R1KI")], session),
		];
		fixture.unsent = (message) => message.customType === HEARD_CARRIED;
		const first = await startSession(env, {}, carriedIn);
		expect(keptOf(first.entries), "kept before it was told").toEqual([]);
		fixture.unsent = undefined;

		const again = await startSession(env, {}, [
			...carriedIn,
			...asLogged(first.entries),
		]);

		expect(toldOf(again.sent)).toEqual([
			expect.stringContaining(
				"1 stop it set there is not set here, on P9R1KI: mesh_stop sets one again, and tells that peer.",
			),
		]);
		expect(keptOf(again.entries), "kept once told").toEqual([
			expect.objectContaining({
				joined: ["#harness"],
				stops: [],
				machine: thisMachine(env),
			}),
		]);
	});
});

describe("a group a presence here held beyond those its log kept elsewhere", () => {
	it("stays where the only entry naming this machine holds no lists, which is no entry kept here", async () => {
		const env = arrivedFrom("elsewhere");
		await heardHere(env, "#older", "ZZ99ZZ");
		const written = {
			type: "custom",
			customType: HEARD_KEPT,
			data: {
				joined: "#older",
				stops: null,
				at: "2026-12-09T17:00:00.000Z",
				machine: thisMachine(env),
			},
		};

		const { sent } = await startSession(env, {}, [
			written,
			keptOn("elsewhere", [], [], session),
		]);

		expect(presenceOf(session)?.joined).toEqual(["#older"]);
		expect(toldOf(sent)[0]).toContain(
			"It is still in 1 group it joined here before, which its log never kept: #older; mesh_leave leaves one.",
		);
	});

	it("stays where the only entry kept here is another session's, as a fork's log holds", async () => {
		const env = arrivedFrom("elsewhere");
		await heardHere(env, "#older", "ZZ99ZZ");

		const { sent } = await startSession(env, {}, [
			keptOn(thisMachine(env), [], [], OTHER),
			keptOn("elsewhere", [], [], session),
		]);

		expect(presenceOf(session)?.joined).toEqual(["#older"]);
		expect(toldOf(sent)[0]).toContain(
			"It is still in 1 group it joined here before, which its log never kept: #older; mesh_leave leaves one.",
		);
	});
});
