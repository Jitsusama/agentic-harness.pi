/**
 * A session carried to another machine takes up, from its log, the
 * groups it joined and the stops it set where it was: in its presence
 * here in place of whatever an older one said, told to it once, and
 * kept again as said here so no later start takes them up twice. On
 * the machine that kept them its presence stands.
 */
import { describe, expect, it } from "vitest";
import { HEARD_CARRIED } from "../../../extensions/mesh-workflow/peer/start-presence.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import { HEARD_KEPT, heardToKeep } from "../../../lib/mesh/heard-kept.ts";
import { MOST_GROUPS } from "../../../lib/mesh/presence.ts";
import type { Stop } from "../../../lib/mesh/stop.ts";
import {
	noNode,
	onQuest,
	ownPresence,
	type Sent,
	startSession,
	stopping,
} from "./support/mesh.ts";

/** A stop the session set on 9 December. */
const STOP: Stop = {
	address: "P9R1KI",
	at: "2026-12-09T17:00:00.000Z",
	why: "floods",
};

/** The log entry keeping `joined` and `stops` as said on `machine`. */
const keptOn = (
	machine: string,
	joined: readonly string[] = ["#harness"],
	stops: readonly Stop[] = [STOP],
) => ({
	type: "custom",
	customType: HEARD_KEPT,
	data: heardToKeep(joined, stops, machine),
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

/** What the session was told of what it was carried with. */
const toldOf = (sent: readonly Sent[]) =>
	sent.filter((one) => one.message.customType === HEARD_CARRIED);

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

describe("a session's joined groups and stops, carried in its log", () => {
	it("stand again on the machine it was carried to, and it is told", async () => {
		const env = noNode();

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(ownPresence()?.groups).toContain("#harness");
		expect(ownPresence()?.stops).toEqual([STOP]);
		expect(toldOf(sent)).toEqual([
			{
				message: expect.objectContaining({
					content: expect.stringContaining("carried here from elsewhere"),
				}),
				options: { deliverAs: "steer" },
			},
		]);
		expect(keptOf(entries), "kept again as said here").toEqual([
			expect.objectContaining({
				joined: ["#harness"],
				stops: [STOP],
				machine: thisMachine(env),
			}),
		]);
	});

	it("are taken up once, a later start reading them as said here", async () => {
		const env = noNode();
		const carriedIn = [keptOn("elsewhere")];
		const first = await startSession(env, {}, carriedIn);

		const again = await startSession(env, {}, [
			...carriedIn,
			...asLogged(first.entries),
		]);

		expect(toldOf(again.sent)).toEqual([]);
		expect(keptOf(again.entries)).toEqual([]);
		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(ownPresence()?.stops).toEqual([STOP]);
	});

	it("take the place of what an older presence here said", async () => {
		const env = noNode();
		await heardHere(env);

		await startSession(env, {}, [keptOn("elsewhere")]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(ownPresence()?.groups).not.toContain("#older");
		expect(ownPresence()?.stops).toEqual([STOP]);
	});

	it("are none where it left its last group and lifted its last stop elsewhere", async () => {
		const env = noNode();
		await heardHere(env);

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere", [], []),
		]);

		expect(ownPresence()?.joined ?? []).toEqual([]);
		expect(ownPresence()?.stops ?? []).toEqual([]);
		expect(toldOf(sent), "with nothing to tell of").toEqual([]);
		expect(keptOf(entries), "kept as none, said here").toEqual([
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

	// Its quest's groups here are its own by its work, and count.
	it("says which groups it couldn't join here, where it is in as many as a peer may be", async () => {
		const env = noNode();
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
		expect(toldOf(sent)[0]?.message.content).toContain(
			`It couldn't join ${out.join(", ")} here`,
		);
	});

	it("says how many names its log kept were left out", async () => {
		const env = noNode();
		const written = keptOn("elsewhere", ["#harness", "no group"], []);

		const { sent } = await startSession(env, {}, [written]);

		expect(ownPresence()?.joined).toEqual(["#harness"]);
		expect(toldOf(sent)[0]?.message.content).toContain(
			"1 name its log kept was left out",
		);
	});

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
