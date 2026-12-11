/**
 * Tidy through the work tool, saying what stands on the checkout's
 * origin: asked of a stand-in for the host's command on the PATH, and
 * of no host where the origin isn't one it reads.
 */

import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { git } from "../../support/git-fixture.ts";
import { checkout, scratchDir, work } from "./worked.ts";

afterEach(() => {
	vi.unstubAllEnvs();
});

/** One branch as the host's listing holds it, its tip from 1 December 2026. */
const listed = (name: string, pulls: readonly Record<string, unknown>[] = []) =>
	JSON.stringify({
		name,
		target: { committedDate: "2026-12-01T00:00:00Z", oid: "c".repeat(40) },
		associatedPullRequests: { nodes: pulls },
	});

/**
 * Put a `gh` first on the PATH that answers `lines` and ends `code`,
 * writing each call's arguments to a file, and name a GitHub origin.
 */
async function hostAnswering(lines: readonly string[], code = 0) {
	const bin = join(scratchDir(), "bin");
	mkdirSync(bin, { recursive: true });
	const asked = join(scratchDir(), "asked");
	const answer = join(scratchDir(), "answer");
	writeFileSync(answer, lines.map((line) => `${line}\n`).join(""));
	const gh = join(bin, "gh");
	writeFileSync(
		gh,
		`#!/bin/sh\necho "$*" >> '${asked}'\ncat '${answer}'\nexit ${code}\n`,
	);
	chmodSync(gh, 0o755);
	vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
	await git(
		checkout(),
		"remote",
		"add",
		"origin",
		"https://github.com/owner/repo.git",
	);
}

describe("tidy, of what stands on origin", () => {
	it("counts the branches its host lists besides trunk, taking none", async () => {
		await hostAnswering([
			listed("main"),
			listed("left/behind"),
			listed("under/review", [
				{
					number: 7,
					state: "OPEN",
					isDraft: true,
					headRefOid: "c".repeat(40),
				},
			]),
		]);

		const answer = await work({ action: "tidy", tree: checkout() });

		expect(answer.text).toContain("On origin, 2 branches stand besides main.");
		expect(answer.text).toContain(
			"   1 under an open change, 1 of them drafts; 1 with a tip over a week old",
		);
		expect(answer.text).toContain(
			"   1 no change proposes; 1 with a tip over a week old",
		);
		expect(answer.text).toContain("Nothing has been removed.");
		// The view counts them; each one's name and verdict is a record,
		// so the answer says there is more than it lists.
		expect(answer.text).toContain(
			"This view lists only some of what was found.",
		);
	});

	it("says its host couldn't list them, and still says what the checkout spent", async () => {
		await hostAnswering([], 4);

		const answer = await work({ action: "tidy", tree: checkout() });

		expect(answer.text).toContain(
			"What stands on origin wasn't read: gh couldn't list its origin's branches (exit 4)",
		);
		expect(answer.text).toContain("has been spent yet, against main.");
	});

	it("says nothing of an origin that is on no host it reads", async () => {
		const answer = await work({ action: "tidy", tree: checkout() });

		expect(answer.text).not.toContain("origin");
	});
});
