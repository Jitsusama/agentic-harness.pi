/**
 * A cell's hold as a whole session takes it: a pause a cell's address
 * signs, left in the session's steer inbox as the node leaves `/cell`'s,
 * holds the session and says which cell in its presence, a cell's
 * resume wakes it with words that are not the person's, and the
 * person's pause takes a hold over.
 */
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resumedBy } from "../../../extensions/mesh-workflow/pausing.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { createPresences } from "../../../lib/mesh/presence.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { until } from "../../support/until.ts";
import { fixture, session, startSession } from "./support/mesh.ts";

/** An idle session watching its steer inbox, and a way to steer it. */
async function steeredSession() {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const { said } = await startSession(
		{},
		{ isIdle: () => true, abort: () => {} },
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
	return { steered, said, own: () => presences.of(session) };
}

describe("a session a cell holds", () => {
	// any time: a session first looks at its inbox three seconds after it starts.
	it("is paused, saying which cell's steer holds it, until the person's pause takes it over", {
		timeout: 30_000,
	}, async () => {
		const { steered, said, own } = await steeredSession();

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
	});
});
