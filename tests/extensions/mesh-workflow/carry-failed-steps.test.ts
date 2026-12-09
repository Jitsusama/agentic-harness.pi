/**
 * A session saying in its presence which steps it believes in a word
 * that its carry failed, so the node that writes the word writes only
 * a step this harness reads.
 */
import { writeFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import {
	carryFailedFileOf,
	carryFailedOf,
} from "../../../lib/internal/carry/carry-failed.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { ownPresence, startSession } from "./support/mesh.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const CARRIED = "01a19111-steps";
/** The stamp the done file holds, as its carry wrote it. */
const DONE = "2026-12-08T18:00:00.000Z";

/** The step believed of a word in `dir` saying its carry failed at `step`. */
function believed(dir: string, step: string): string | undefined {
	writeFileSync(
		carryFailedFileOf(dir, CARRIED),
		JSON.stringify({
			session: CARRIED,
			to: "kestrel",
			step,
			done: DONE,
			at: "2026-12-08T18:00:05Z",
		}),
	);
	return carryFailedOf(dir, CARRIED, DONE);
}

describe("the failed-carry steps a session's presence names", () => {
	it("are said by a session as it starts, a start that was never sent among them", async () => {
		await startSession();

		expect(ownPresence()?.carryFailedSteps).toEqual([
			"push",
			"share",
			"start-unsent",
		]);
	});

	// The list is the one the reader believes by, so a step a presence
	// names is never one the reader doubts.
	it("are each believed in a word, and a step it doesn't name is not", async () => {
		await startSession();
		const dir = folder(made, "handover");
		const steps = ownPresence()?.carryFailedSteps ?? [];

		expect(steps.length, "it names steps at all").toBeGreaterThan(0);
		expect(steps.map((step) => believed(dir, step))).toEqual(steps);
		expect(steps, "a start that may have been asked").not.toContain("start");
		expect(believed(dir, "start")).toBeUndefined();
	});
});
