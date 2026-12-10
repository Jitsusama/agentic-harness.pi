/**
 * A session carried to another machine takes up, from its log, the
 * groups it joined where it was, only where this machine's record of
 * its arrival names the machine that kept them; its stops are said to
 * it and never set. What a presence here held that its log never kept
 * stays. On the machine that kept them its presence stands, and where
 * that is gone its groups are taken up from its log.
 */
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEARD_CARRIED } from "../../../extensions/mesh-workflow/peer/start-presence.ts";
import { recordArrival } from "../../../lib/internal/carry/arrival-record.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { HEARD_KEPT, heardToKeep } from "../../../lib/mesh/heard-kept.ts";
import { MOST_GROUPS } from "../../../lib/mesh/presence.ts";
import type { Stop } from "../../../lib/mesh/stop.ts";
import {
	fixture,
	noNode,
	onQuest,
	ownPresence,
	type Sent,
	session,
	startSession,
	stopping,
} from "./support/mesh.ts";

/** A stop the session set on 9 December. */
const STOP: Stop = {
	address: "P9R1KI",
	at: "2026-12-09T17:00:00.000Z",
	why: "floods",
};

/** The log entry keeping `joined` and `stops` as the session said them on `machine`. */
const keptOn = (
	machine: string,
	joined: readonly string[] = ["#harness"],
	stops: readonly Stop[] = [STOP],
) => ({
	type: "custom",
	customType: HEARD_KEPT,
	data: heardToKeep(joined, stops, machine, session),
});

/** What the session kept of its groups and stops, in order. */
const keptOf = (entries: readonly { type: string; data: unknown }[]) =>
	entries.filter((one) => one.type === HEARD_KEPT).map((one) => one.data);

/** Those kept, as a later start's log reads them. */
const asLogged = (entries: readonly { type: string; data: unknown }[]) =>
	keptOf(entries).map((data) => ({
		type: "custom",
		customType: HEARD_KEPT,
		data,
	}));

/** What the session was told of what its log kept, each as its words. */
const toldOf = (sent: readonly Sent[]) =>
	sent
		.filter((one) => one.message.customType === HEARD_CARRIED)
		.map((one) => String(one.message.content));

/** An environment with no node, on a machine the session arrived at from `machine` an hour ago. */
function arrivedFrom(machine: string): NodeJS.ProcessEnv {
	const env = noNode();
	env.PI_QUEST_WORKSPACES = join(fixture.root, "workspaces");
	recordArrival(
		join(env.PI_QUEST_WORKSPACES, "QEST-20261021-7M6JKG"),
		session,
		{
			at: new Date(Date.now() - 3_600_000).toISOString(),
			from: machine,
			whole: true,
			said: [],
		},
	);
	return env;
}

/** A session that joined `group` and stopped the peer at `address` here. */
async function heardHere(
	env: NodeJS.ProcessEnv,
	group = "#older",
	address = "ZZ99ZZ",
) {
	const started = await startSession(env);
	await started.tools.get("mesh_join")?.execute("call-1", { group });
	await stopping(started.tools, { peer: address });
	return started;
}

describe("a session's joined groups, carried in its log", () => {
	it("stand again on the machine it arrived at from the one that kept them, and it is told", async () => {
		const env = arrivedFrom("elsewhere");

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(ownPresence()?.groups).toContain("#harness");
		expect(
			sent.filter((one) => one.message.customType === HEARD_CARRIED),
		).toEqual([
			{
				message: expect.objectContaining({
					content: expect.stringContaining("carried here from elsewhere"),
				}),
				options: { deliverAs: "steer" },
			},
		]);
		expect(toldOf(sent)[0]).toContain(
			"It is again in 1 group it joined there, and hears what is sent to it: #harness.",
		);
		expect(keptOf(entries), "kept again as said here").toEqual([
			expect.objectContaining({
				joined: ["#harness"],
				machine: thisMachine(env),
			}),
		]);
	});

	it("are taken up once, a later start reading them as said here", async () => {
		const env = arrivedFrom("elsewhere");
		const carriedIn = [keptOn("elsewhere")];
		const first = await startSession(env, {}, carriedIn);

		const again = await startSession(env, {}, [
			...carriedIn,
			...asLogged(first.entries),
		]);

		expect(toldOf(again.sent)).toEqual([]);
		expect(keptOf(again.entries)).toEqual([]);
		expect(ownPresence()?.joined).toEqual(["#harness"]);
	});

	// A log from before a session's groups were kept in it, or a start
	// that took nothing up, says nothing of what stands here.
	it("keep the groups a presence here held beside them, where its log never kept any on this machine", async () => {
		const env = arrivedFrom("elsewhere");
		await heardHere(env);

		const { sent } = await startSession(env, {}, [keptOn("elsewhere")]);

		expect(ownPresence()?.joined).toEqual(["#harness", "#older"]);
		expect(toldOf(sent)[0]).toContain(
			"It is still in 1 group it joined here before, which its log never kept: #older; mesh_leave leaves one.",
		);
	});

	it("take the place of the groups a presence here held, where its log kept some on this machine before", async () => {
		const env = arrivedFrom("elsewhere");
		await heardHere(env);

		const { sent } = await startSession(env, {}, [
			keptOn(thisMachine(env), ["#older"], []),
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(ownPresence()?.groups).not.toContain("#older");
		expect(toldOf(sent)[0]).toContain(
			"It left 1 group it was in here before, which its log from there doesn't hold: #older.",
		);
	});

	it("are none where it left its last group elsewhere, with nothing to tell of", async () => {
		const env = arrivedFrom("elsewhere");

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere", [], []),
		]);

		expect(ownPresence()?.joined ?? []).toEqual([]);
		expect(toldOf(sent)).toEqual([]);
		expect(keptOf(entries), "kept as none, said here").toEqual([
			expect.objectContaining({
				joined: [],
				stops: [],
				machine: thisMachine(env),
			}),
		]);
	});

	// Nothing here says the log's newest entry is what it left with: a
	// pi that kept none may have run it since, on a machine between.
	it.each([
		["holds no record of its arrival", noNode],
		["records its arrival from another", () => arrivedFrom("a-third")],
	])("are named and not joined where this machine %s", async (_what, envOf) => {
		const env = envOf();

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.joined ?? []).toEqual([]);
		expect(ownPresence()?.stops ?? []).toEqual([]);
		expect(toldOf(sent)).toEqual([
			"This session's log last kept its groups and stops on elsewhere, and nothing on this machine says it was carried here from there, so none was taken up. It had joined #harness there: mesh_join joins one. It had stopped P9R1KI there: mesh_stop sets one again, and tells that peer. mesh_groups says what it is in.",
		]);
		expect(keptOf(entries), "kept as said here, so it is told once").toEqual([
			expect.objectContaining({
				joined: [],
				stops: [],
				machine: thisMachine(env),
			}),
		]);
	});

	it("are left to its presence on the machine that kept them", async () => {
		const env = noNode();
		await heardHere(env);

		const { sent, entries } = await startSession(env, {}, [
			keptOn(thisMachine(env)),
		]);

		expect(ownPresence()?.joined, "the presence stands").toEqual(["#older"]);
		expect(ownPresence()?.stops).toEqual([
			expect.objectContaining({ address: "ZZ99ZZ" }),
		]);
		expect(toldOf(sent)).toEqual([]);
		expect(keptOf(entries), "and the log is brought into line").toEqual([
			expect.objectContaining({ joined: ["#older"] }),
		]);
	});

	// A hosted conversation closed, a room that died or a presence that
	// lapsed leaves the log the only copy of what it had joined.
	it("stand again on the machine that kept them, where no presence of it is left there", async () => {
		const env = noNode();

		const { sent, entries } = await startSession(env, {}, [
			keptOn(thisMachine(env)),
		]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(ownPresence()?.stops ?? []).toEqual([]);
		expect(toldOf(sent)).toEqual([
			"This session's presence on this machine was gone when it started, so what its log last kept here was read. It is again in 1 group it had joined, and hears what is sent to it: #harness. 1 stop it had set is not set now, on P9R1KI: mesh_stop sets one again, and tells that peer. What was sent to that group while it had no presence didn't reach it; mesh_read shows what did. mesh_groups says what it is in.",
		]);
		expect(keptOf(entries), "the log keeps its groups").toEqual([
			expect.objectContaining({
				joined: ["#harness"],
				stops: [],
				machine: thisMachine(env),
			}),
		]);
	});

	// An entry is one a carried log holds, and one whose lists aren't
	// lists says nothing a start may act on.
	it("change nothing a presence here held, where its log's entry holds no lists", async () => {
		const env = arrivedFrom("elsewhere");
		await heardHere(env);
		const written = {
			type: "custom",
			customType: HEARD_KEPT,
			data: {
				joined: "#harness",
				stops: null,
				at: STOP.at,
				machine: "elsewhere",
			},
		};

		const { sent } = await startSession(env, {}, [written]);

		expect(ownPresence()?.joined).toEqual(["#older"]);
		expect(ownPresence()?.stops).toEqual([
			expect.objectContaining({ address: "ZZ99ZZ" }),
		]);
		expect(toldOf(sent)).toEqual([]);
	});

	// Its quest's groups here are its own by its work, and count.
	it("says which groups it couldn't join here, where it is in as many as a peer may be", async () => {
		const env = arrivedFrom("elsewhere");
		onQuest();
		const many = Array.from(
			{ length: MOST_GROUPS },
			(_, at) => `#g${String(at).padStart(2, "0")}`,
		);

		const { sent } = await startSession(env, {}, [
			keptOn("elsewhere", many, []),
		]);

		const groups = ownPresence()?.groups ?? [];
		const out = many.filter((group) => !groups.includes(group));
		expect(out.length, "its own groups left no room for some").toBeGreaterThan(
			0,
		);
		expect(toldOf(sent)[0]).toContain(
			`It couldn't join ${out.join(", ")} here`,
		);
	});

	it("says how many names its log kept were left out", async () => {
		const env = arrivedFrom("elsewhere");
		const written = keptOn("elsewhere", ["#harness", "no group"], []);

		const { sent } = await startSession(env, {}, [written]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(toldOf(sent)[0]).toContain("1 name its log kept was left out");
	});
});

describe("a session's stops, carried in its log", () => {
	// Who a session may stop is by its work here, which a start may not
	// yet know; and a stop closes a peer out, which that peer is told
	// of by the tool alone.
	it("are said by address and never set, on the machine it was carried to", async () => {
		const env = arrivedFrom("elsewhere");

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.stops ?? []).toEqual([]);
		expect(toldOf(sent)[0]).toContain(
			"1 stop it set there is not set here, on P9R1KI: mesh_stop sets one again, and tells that peer.",
		);
		expect(keptOf(entries), "kept as said here").toEqual([
			expect.objectContaining({ stops: [], machine: thisMachine(env) }),
		]);
	});

	it("leave standing the stops a presence here set, and say which its log from there doesn't hold", async () => {
		const env = arrivedFrom("elsewhere");
		await heardHere(env);

		const { sent } = await startSession(env, {}, [
			keptOn(thisMachine(env), ["#older"], []),
			keptOn("elsewhere", [], []),
		]);

		expect(ownPresence()?.stops).toEqual([
			expect.objectContaining({ address: "ZZ99ZZ" }),
		]);
		expect(toldOf(sent)).toEqual([
			"This session was carried here from elsewhere. It left 1 group it was in here before, which its log from there doesn't hold: #older. 1 stop its presence here set before still stands, on ZZ99ZZ, which its log from there doesn't hold: mesh_stop lifts one. mesh_groups says what it is in.",
		]);
	});
});

describe("a session's joined groups and stops, kept in its log", () => {
	it("are kept at a start that holds some its log never kept", async () => {
		const env = noNode();
		await heardHere(env);

		const { entries } = await startSession(env);

		expect(keptOf(entries)).toEqual([
			expect.objectContaining({
				joined: ["#older"],
				stops: [expect.objectContaining({ address: "ZZ99ZZ" })],
			}),
		]);
	});

	it("are kept as the conversation joins a group, sets a stop and leaves the group", async () => {
		const env = noNode();

		const { entries, tools } = await heardHere(env);
		await tools.get("mesh_leave")?.execute("call-2", { group: "#older" });

		expect(keptOf(entries)).toEqual([
			expect.objectContaining({ joined: ["#older"], stops: [] }),
			expect.objectContaining({
				joined: ["#older"],
				stops: [expect.objectContaining({ address: "ZZ99ZZ" })],
				machine: thisMachine(env),
			}),
			expect.objectContaining({
				joined: [],
				stops: [expect.objectContaining({ address: "ZZ99ZZ" })],
			}),
		]);
	});

	it("keeps nothing at a start that holds none in a log that never kept any", async () => {
		const { entries } = await startSession(noNode());

		expect(keptOf(entries)).toEqual([]);
	});
});
