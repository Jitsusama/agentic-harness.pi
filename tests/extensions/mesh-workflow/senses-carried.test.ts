/**
 * A session carried to another machine takes up, from its log, the
 * senses it said where it was: said again in its presence here, told to
 * it once, and kept again as said here so no later start takes them up
 * twice.
 */
import { describe, expect, it } from "vitest";
import { SENSES_CARRIED } from "../../../extensions/mesh-workflow/peer/start-presence.ts";
import { thisMachine } from "../../../lib/internal/machine/machine.ts";
import type { Sense } from "../../../lib/mesh/sense.ts";
import { SENSES_KEPT, sensesToKeep } from "../../../lib/mesh/senses-kept.ts";
import { noNode, ownPresence, startSession } from "./support/mesh.ts";

/** A sense the session said, an hour before now. */
const SAID: Sense = {
	id: "sense@2026-12-09T17:00:00.000Z",
	kind: "sense",
	since: "2026-12-09T17:00:00.000Z",
	said: "changes/git.example/jsama/tern/12 on=state",
};

/** The log entry keeping `senses` as said on `machine` a minute ago. */
const keptOn = (machine: string, senses: readonly Sense[] = [SAID]) => ({
	type: "custom",
	customType: SENSES_KEPT,
	data: sensesToKeep(senses, machine, Date.now() - 60_000),
});

/** What the session kept of its senses, in order. */
const keptOf = (entries: readonly { type: string; data: unknown }[]) =>
	entries.filter((one) => one.type === SENSES_KEPT).map((one) => one.data);

describe("a session's senses, carried in its log", () => {
	it("stand again on the machine it was carried to, and it is told", async () => {
		const env = noNode();

		const { sent, entries } = await startSession(env, {}, [
			keptOn("elsewhere"),
		]);

		expect(ownPresence()?.wanting).toEqual([SAID]);
		const told = sent.filter(
			(one) => one.message.customType === SENSES_CARRIED,
		);
		expect(told.map((one) => one.message.content)).toEqual([
			expect.stringContaining("carried here from elsewhere"),
		]);
		expect(keptOf(entries), "kept again as said here").toEqual([
			expect.objectContaining({ senses: [SAID], machine: thisMachine(env) }),
		]);
	});

	it("are left to its presence on the machine that kept them", async () => {
		const env = noNode();

		const { sent, entries } = await startSession(env, {}, [
			keptOn(thisMachine(env)),
		]);

		expect(ownPresence()?.wanting).toBeUndefined();
		expect(
			sent.filter((one) => one.message.customType === SENSES_CARRIED),
		).toEqual([]);
		expect(keptOf(entries)).toEqual([]);
	});

	it("are kept as the conversation says one", async () => {
		const env = noNode();
		const { tools, entries } = await startSession(env);

		await tools.get("mesh_sense")?.execute("call-1", {
			action: "want",
			said: "changes/git.example/jsama/tern/14 on=state",
		});

		expect(keptOf(entries)).toEqual([
			expect.objectContaining({
				senses: [
					expect.objectContaining({
						said: "changes/git.example/jsama/tern/14 on=state",
					}),
				],
				machine: thisMachine(env),
			}),
		]);
	});
});
