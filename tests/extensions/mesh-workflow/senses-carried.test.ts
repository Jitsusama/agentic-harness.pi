/**
 * A session carried to another machine takes up, from its log, the
 * senses it said where it was: said again in its presence here, told to
 * it once, and kept again as said here so no later start takes them up
 * twice. On the machine that kept them its presence stands.
 */
import { describe, expect, it } from "vitest";
import { SENSES_CARRIED } from "../../../extensions/mesh-workflow/peer/start-presence.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import type { Sense } from "../../../lib/mesh/sense.ts";
import { SENSES_KEPT, sensesToKeep } from "../../../lib/mesh/senses-kept.ts";
import {
	noNode,
	ownPresence,
	type Sent,
	startSession,
} from "./support/mesh.ts";

/** A sense the session said on 9 December. */
const SAID: Sense = {
	id: "sense@2026-12-09T17:00:00.000Z",
	kind: "sense",
	since: "2026-12-09T17:00:00.000Z",
	said: "changes/git.example/jsama/tern/12 on=state",
};

/** The unit a sense this test's conversation says names. */
const WANTED = "changes/git.example/jsama/tern/14 on=state";

/** The log entry keeping `senses` as said on `machine`. */
const keptOn = (machine: string, senses: readonly Sense[] = [SAID]) => ({
	type: "custom",
	customType: SENSES_KEPT,
	data: sensesToKeep(senses, machine),
});

/** What the session kept of its senses, in order. */
const keptOf = (entries: readonly { type: string; data: unknown }[]) =>
	entries.filter((one) => one.type === SENSES_KEPT).map((one) => one.data);

/** Those kept, as a later start's log reads them. */
const asLogged = (entries: readonly { type: string; data: unknown }[]) =>
	keptOf(entries).map((data) => ({
		type: "custom",
		customType: SENSES_KEPT,
		data,
	}));

/** What the session was told of senses it was carried with. */
const toldOf = (sent: readonly Sent[]) =>
	sent.filter((one) => one.message.customType === SENSES_CARRIED);

/** A session whose conversation said a sense, so its presence holds it. */
async function sensing(env: NodeJS.ProcessEnv) {
	const started = await startSession(env);
	await started.tools
		.get("mesh_sense")
		?.execute("call-1", { action: "want", said: WANTED });
	return started;
}

describe("a session's senses, carried in its log", () => {
	it("stand again on the machine it was carried to, and it is told", async () => {
		const env = noNode();

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.wanting).toEqual([SAID]);
		expect(toldOf(sent)).toEqual([
			{
				message: expect.objectContaining({
					content: expect.stringContaining("carried here from elsewhere"),
				}),
				options: { deliverAs: "steer" },
			},
		]);
		expect(keptOf(entries), "kept again as said here").toEqual([
			expect.objectContaining({ senses: [SAID], machine: thisMachine(env) }),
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
		expect(ownPresence()?.wanting).toEqual([SAID]);
	});

	it("are left to its presence on the machine that kept them", async () => {
		const env = noNode();
		await sensing(env);
		const held = ownPresence()?.wanting;

		const { sent, entries } = await startSession(env, {}, [
			keptOn(thisMachine(env)),
		]);

		expect(ownPresence()?.wanting, "the presence stands").toEqual(held);
		expect(toldOf(sent)).toEqual([]);
		expect(keptOf(entries), "and the log is brought into line").toEqual([
			expect.objectContaining({ senses: held }),
		]);
	});

	it("are none where it lowered its last elsewhere, an older presence here notwithstanding", async () => {
		const env = noNode();
		await sensing(env);

		const { sent } = await startSession(env, {}, [keptOn("elsewhere", [])]);

		expect(ownPresence()?.wanting).toBeUndefined();
		expect(toldOf(sent)).toEqual([]);
	});

	it("are kept at a start that holds some its log never kept", async () => {
		const env = noNode();
		await sensing(env);

		const { entries } = await startSession(env);

		expect(keptOf(entries)).toEqual([
			expect.objectContaining({
				senses: [expect.objectContaining({ said: WANTED })],
			}),
		]);
	});

	it("are kept as the conversation says one", async () => {
		const env = noNode();

		const { entries } = await sensing(env);

		expect(keptOf(entries)).toEqual([
			expect.objectContaining({
				senses: [expect.objectContaining({ said: WANTED })],
				machine: thisMachine(env),
			}),
		]);
	});
});
