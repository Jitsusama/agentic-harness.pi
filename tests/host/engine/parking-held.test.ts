/**
 * A parked conversation its person paused: the host wakes it for their
 * own steers alone. Another's words start no run there and another's
 * resume lifts nothing, so a wake for either would start a process to
 * do nothing; they wait in its inbox for its next start, which the
 * host's journal and the steer's talk say.
 */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parking } from "../../../host/engine/parking.ts";
import { PASSED_OVER } from "../../../lib/mesh/parked.ts";
import { giveSteer, inboxOf } from "../../../lib/mesh/steer.ts";
import { talkEvents } from "../../../lib/mesh/talk.ts";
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
	const said = vi.fn((_line: string) => undefined);
	const report = vi.fn((_error: unknown) => undefined);
	// A folder of its own, so one parking never hears another's steers.
	const home = await mkdtemp(join(dir, "p-"));
	const root = join(home, "steer");
	const parked = parking({
		stateDir: home,
		stop: () => Promise.resolve(),
		asking: () => asking,
		report,
		said,
		steers: {
			root,
			addressesOf: (sessionId) => (sessionId === "a" ? [ADDRESS] : []),
			pausedBy: paused,
		},
	});
	await parked.park("a");
	return { parked, asking, root, said, report };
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

	it("has its journal and the steer's talk say each of another's steers it passed over, once", async () => {
		const { parked, asking, root, said } = await parkedHeld(
			async () => "person",
		);

		giveSteer(root, ADDRESS, {
			text: "look at X",
			from: "WCJQSG",
			id: "talk-1",
		});
		await until("the words to be said", () => said.mock.calls.length > 0);
		giveSteer(root, ADDRESS, { text: "", act: "resume", from: "WCJQSG" });
		await until("the resume to be said", () => said.mock.calls.length > 1);
		await quietFor(STEER_WAKES_WITHIN_MS, 3);

		expect(said.mock.calls.map(([line]) => line)).toEqual([
			"a: words signed WCJQSG wait in its inbox, since its person holds it: nothing starts for them before its next start",
			"a: a resume signed WCJQSG waits in its inbox, since its person holds it: it lifts no pause of theirs",
		]);
		expect(talkEvents(inboxOf(root, ADDRESS), "talk-1")).toMatchObject([
			{ stage: "failed", why: PASSED_OVER },
		]);
		expect(asking, "another's steers ask no wake").not.toHaveBeenCalled();
		parked.unwatch("a");
	});

	it("journals a steer whose talk can't be written, reports that, and still wakes for the person's own", async () => {
		const { parked, asking, root, said, report } = await parkedHeld(
			async () => "person",
		);
		// A file where the talks' folder would be made.
		await mkdir(inboxOf(root, ADDRESS), { recursive: true });
		await writeFile(join(inboxOf(root, ADDRESS), "replies"), "");

		giveSteer(root, ADDRESS, {
			text: "look at X",
			from: "WCJQSG",
			id: "talk-1",
		});
		await until(
			"the talk's failure reported",
			() => report.mock.calls.length > 0,
		);
		expect(said.mock.calls.map(([line]) => line)).toEqual([
			"a: words signed WCJQSG wait in its inbox, since its person holds it: nothing starts for them before its next start",
		]);

		giveSteer(root, ADDRESS, { text: "carry on", from: "joel" });
		await until(
			"their own talk to wake it",
			() => asking.mock.calls.length > 0,
		);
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
