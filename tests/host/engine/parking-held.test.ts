/**
 * A parked conversation its person paused: the host wakes it for their
 * own steers alone. Another's words start no run there and another's
 * resume lifts nothing, so a wake for either would start a process to
 * do nothing; they wait in its inbox for its next start.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parking } from "../../../host/engine/parking.ts";
import { giveSteer } from "../../../lib/mesh/steer.ts";
import { quietFor, until } from "../../support/until.ts";

/** Longer than a waking steer takes from landing to its wake asked. */
const STEER_WAKES_WITHIN_MS = 100;

/** The address the parked conversation `a` answers to. */
const ADDRESS = "A1B2C3";

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "parking-held-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** `a` parked where `paused` says who paused the conversation asked of. */
async function parkedHeld(
	paused: (sessionId: string) => Promise<"person" | undefined>,
) {
	const asking = vi.fn((_sessionId: string) => Promise.resolve());
	// A folder of its own, so one parking never hears another's steers.
	const home = await mkdtemp(join(dir, "p-"));
	const root = join(home, "steer");
	const parked = parking({
		stateDir: home,
		stop: () => Promise.resolve(),
		asking: () => asking,
		report: vi.fn(),
		steers: {
			root,
			addressesOf: (sessionId) => (sessionId === "a" ? [ADDRESS] : []),
			pausedBy: paused,
		},
	});
	await parked.park("a");
	return { parked, asking, root };
}

describe("a parked conversation its person paused", () => {
	it("is woken by none of another's words or resume, and then by the person's own talk", async () => {
		// Asked of the conversation that parked, and of no other.
		const { parked, asking, root } = await parkedHeld(async (sessionId) =>
			sessionId === "a" ? "person" : undefined,
		);

		giveSteer(root, ADDRESS, { text: "look at X", from: "WCJQSG" });
		giveSteer(root, ADDRESS, { text: "", act: "resume", from: "WCJQSG" });
		await quietFor(STEER_WAKES_WITHIN_MS, 3);
		expect(asking, "another's steers ask no wake").not.toHaveBeenCalled();

		giveSteer(root, ADDRESS, { text: "carry on", from: "joel" });
		await until(
			"their own talk to wake it",
			() => asking.mock.calls.length > 0,
		);
		expect(asking).toHaveBeenCalledExactlyOnceWith("a");
		parked.unwatch("a");
	});

	it("is woken by another's words where nobody holds it, or where what holds it can't be read", async () => {
		for (const held of [
			async () => undefined,
			() => Promise.reject(new Error("no presence to read")),
		]) {
			const { parked, asking, root } = await parkedHeld(held);

			giveSteer(root, ADDRESS, { text: "look at X", from: "WCJQSG" });

			await until("the talk to wake it", () => asking.mock.calls.length > 0);
			parked.unwatch("a");
		}
	});
});
