/**
 * A cell's hold as a whole session takes it: a pause a cell's address
 * signs, left in the session's steer inbox as the node leaves `/cell`'s,
 * holds the session and says which cell in its presence, a cell's
 * resume wakes it with words that are not the person's, the person's
 * pause takes a hold over, and from then no cell's resume or words
 * wake it, through a park and the start that wakes it too.
 */
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resumedBy } from "../../../extensions/mesh-workflow/pausing.ts";
import { PARKING } from "../../../lib/internal/session/park.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { until } from "../../support/until.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

/** An idle session watching its steer inbox, and a way to steer it. */
async function steeredSession() {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	// Each run the session ended as it started.
	const ended: string[] = [];
	const { said, fire, emit, restart } = await startSession(
		{},
		{ isIdle: () => true, abort: () => ended.push("a run") },
	);
	let written = 0;
	const steered = (body: Record<string, string>) => {
		const inbox = inboxOf(steer, sessionAddress(session));
		mkdirSync(inbox, { recursive: true });
		written += 1;
		const name = join(inbox, `${Date.now()}-0a1${written}.json`);
		writeFileSync(`${name}.tmp`, JSON.stringify(body));
		renameSync(`${name}.tmp`, name);
	};
	const presences = createPresences(join(fixture.paths.mesh, "presence"));
	return {
		steered,
		said,
		fire,
		emit,
		restart,
		ended,
		own: () => presences.of(session),
	};
}

describe("a session a cell holds", () => {
	// any time: a session first looks at its inbox three seconds after it
	// starts, and each of the six waits below may take its ten.
	it("is paused, saying which cell's steer holds it, until the person's pause takes it over for good", {
		timeout: 70_000,
	}, async () => {
		const { steered, said, fire, ended, own } = await steeredSession();

		steered({ act: "pause", from: "wcjqsg", at: new Date().toISOString() });
		await until("the cell's hold", () => own()?.state === "paused", 10_000);
		expect(own()?.pausedBy).toBe("WCJQSG");

		steered({ act: "resume", from: "85PKB2", at: new Date().toISOString() });
		await until("the cell's wake", () => own()?.state !== "paused", 10_000);
		expect(own()).not.toHaveProperty("pausedBy");
		expect(said).toEqual([resumedBy("85PKB2")]);

		steered({ act: "pause", from: "wcjqsg", at: new Date().toISOString() });
		await until(
			"the cell's hold again",
			() => own()?.state === "paused",
			10_000,
		);

		steered({ act: "pause", from: "joel", at: new Date().toISOString() });
		await until(
			"the person's pause",
			() => own()?.state === "paused" && own()?.pausedBy === undefined,
			10_000,
		);
		expect(own()).not.toHaveProperty("pausedBy");

		// Steers are taken in the order written, so once the words went
		// to the session the resume before them was taken too.
		steered({ act: "resume", from: "85PKB2", at: new Date().toISOString() });
		steered({
			text: "look at X",
			from: "wcjqsg",
			at: new Date().toISOString(),
		});
		await until("the cell's words", () => said.length === 2, 10_000);
		expect(said[1]).toContain("look at X");
		await fire("agent_start");
		expect(ended, "the run a cell's words started").toEqual(["a run"]);
		expect(own()?.state).toBe("paused");
	});

	// A paused session is idle, so it parks, and words for it start it
	// again: until 6 December that start had lost the pause.
	// any time: the inbox's first look, three seconds on, and three waits
	// of up to ten.
	it("stays paused by its person through a park and the start that wakes it", {
		timeout: 40_000,
	}, async () => {
		const { steered, said, fire, emit, restart, ended, own } =
			await steeredSession();
		steered({ act: "pause", from: "joel", at: new Date().toISOString() });
		await until("the person's pause", () => own()?.state === "paused", 10_000);

		emit(PARKING, { session, addresses: [] });
		expect(own()).toMatchObject({ state: "parked", paused: true });
		await fire("session_shutdown");
		await restart();

		await until("its start", () => own()?.state === "paused", 10_000);
		steered({
			text: "look at X",
			from: "wcjqsg",
			at: new Date().toISOString(),
		});
		await until("the cell's words", () => said.length === 1, 10_000);
		await fire("agent_start");
		expect(ended, "the run a cell's words started").toEqual(["a run"]);
		expect(own()).toMatchObject({ state: "paused" });
		expect(own()).not.toHaveProperty("pausedBy");
	});
});
