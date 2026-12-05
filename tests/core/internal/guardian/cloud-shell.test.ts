import { describe, expect, it } from "vitest";
import {
	type ReadBudget,
	ReadBudgetSpent,
	shellReadings,
} from "../../../../lib/core/internal/guardian/cloud-shell.ts";

/** Every command each reading of `script` finds. */
const shellCommandsRead = (script: string, budget?: ReadBudget) =>
	shellReadings(script, budget).flat();

/** What reading `script` leaves of a budget of `left`. */
function spent(script: string, left = 1_000_000): number {
	const budget = { left };
	shellCommandsRead(script, budget);
	return left - budget.left;
}

describe("a reader's budget", () => {
	it("is spent by a script's length, and again by each script within it", () => {
		const plain = spent("gcloud compute instances list");
		const nested = spent("sh -c 'gcloud compute instances list'");

		expect(plain).toBeGreaterThanOrEqual(
			"gcloud compute instances list".length,
		);
		expect(nested).toBeGreaterThan(plain * 2);
	});

	it("is spent far faster by scripts chosen to nest than by their length", () => {
		const script = `${"eval ".repeat(12)}x`;

		expect(spent(script)).toBeGreaterThan(script.length * 50);
	});

	it("stops the reader once it is spent", () => {
		expect(() =>
			shellCommandsRead(`${"eval ".repeat(200)}x`, { left: 100_000 }),
		).toThrow(ReadBudgetSpent);
		expect(() =>
			shellCommandsRead(`${"sh ".repeat(2000)}-c x`, { left: 100_000 }),
		).toThrow(ReadBudgetSpent);
	});

	it("reads the same commands as a reader with none, where it is enough", () => {
		const script = "sudo sh -c 'eval gcloud projects list' | cat";

		expect(shellCommandsRead(script, { left: 10_000 })).toEqual(
			shellCommandsRead(script),
		);
	});
});
