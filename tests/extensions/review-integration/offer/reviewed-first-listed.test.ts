/**
 * Whether a council read a hosted change whose commits the checkout at
 * hand doesn't hold: proposed from another clone, or asked about in a
 * folder that is some other repository.
 *
 * On 8 December a move to ready he had asked for was refused because
 * the range "can't be read in" the folder the session stood in, "so
 * whether our own council read it can't be told". The host knows the
 * change's commits whatever the folder holds, so it is asked.
 */

import { execFile } from "node:child_process";
import { rmSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	mirroredRunsDir,
	runDir,
} from "../../../../extensions/review-integration/engine.ts";
import {
	councilFirst,
	witnessCouncilsWith,
} from "../../../../extensions/review-integration/reviewed-first.ts";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import {
	type ChangeRef,
	createRunStore,
} from "../../../../lib/core/review/index.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

const REPO = "github:example/tools";

/** Commits the change holds, none of them in the checkout. */
const EARLIER = "a".repeat(40);
const HEAD = "b".repeat(40);
/** A commit the change held once and holds no longer. */
const GONE = "d".repeat(40);

const exec: Exec = async (command, args) =>
	new Promise((done) =>
		execFile(command, [...args], (error, stdout, stderr) =>
			done({
				code: error ? Number(error.code ?? 1) : 0,
				stdout: String(stdout),
				stderr: String(stderr),
			}),
		),
	);

function hostedChange(id: string): ChangeRef {
	return {
		provider: "github",
		repo: { key: REPO },
		id,
		label: `example/tools#${id}`,
	};
}

/** A finished council held on `change` whose reviewers read `witness`. */
async function councilOn(change: ChangeRef, witness: string) {
	await createRunStore(runDir()).record(change, {
		id: `council-${change.id}-${witness.slice(0, 6)}`,
		round: "council",
		startedAt: new Date().toISOString(),
		participants: [{ id: "hawk", role: "reviewer" }],
		outcomes: [{ participantId: "hawk", findingIds: [] }],
		witness,
	});
}

describe("a change whose commits the checkout doesn't hold", () => {
	let repo: string;
	let asked: number;
	const change = hostedChange("7");

	beforeEach(async () => {
		rmSync(runDir(), { recursive: true, force: true });
		rmSync(mirroredRunsDir(), { recursive: true, force: true });
		witnessCouncilsWith(undefined);
		repo = await freshRepo("reviewed-first-listed");
		asked = 0;
	});

	afterEach(() => {
		rmSync(mirroredRunsDir(), { recursive: true, force: true });
		disposeRepo(repo);
		witnessCouncilsWith(async () => true);
	});

	const listing = (commits: readonly string[]) => async () => {
		asked += 1;
		return commits;
	};

	const topic = (
		over: {
			change?: ChangeRef;
			headCommit?: string;
			listed?: () => Promise<readonly string[]>;
		} = {},
	) => ({
		repo: REPO,
		checkout: repo,
		base: "main",
		head: "topic",
		headCommit: HEAD,
		change,
		listed: listing([HEAD, EARLIER]),
		...over,
	});

	it("goes through when a council held on it read a commit its host lists", async () => {
		await councilOn(change, EARLIER);

		expect(await councilFirst(exec, topic(), "marked ready")).toBeUndefined();
	});

	it("is held, as read by no council, when none held on it read any", async () => {
		const refusal = await councilFirst(exec, topic(), "marked ready");

		expect(refusal).toContain(
			"No council of ours held on example/tools#7 has read a commit it holds, so it isn't marked ready",
		);
		expect(refusal).not.toContain("can't be told");
		expect(refusal).not.toContain("Push the branch");
	});

	it("says its commits were asked of its host, and why", async () => {
		expect(await councilFirst(exec, topic(), "marked ready")).toContain(
			`Its commits were asked of its host, since main..${HEAD} can't be read in ${repo}.`,
		);
	});

	it("is held when the council read a commit it holds no longer", async () => {
		await councilOn(change, GONE);

		expect(await councilFirst(exec, topic(), "marked ready")).toContain(
			"No council of ours held on example/tools#7",
		);
	});

	// A commit two changes hold is the lower one's work: the council that
	// read it there has not read this change.
	it("is held when the council that read its commit was held on another change", async () => {
		await councilOn(hostedChange("8"), EARLIER);

		expect(await councilFirst(exec, topic(), "marked ready")).toContain(
			"No council of ours held on example/tools#7",
		);
	});

	it("goes through on a council at its head without asking its host", async () => {
		await councilOn(change, HEAD);

		expect(await councilFirst(exec, topic(), "marked ready")).toBeUndefined();
		expect(asked).toBe(0);
	});

	it("doesn't ask its host where the checkout reads the range", async () => {
		await git(repo, "switch", "-qc", "topic");
		await git(repo, "commit", "-q", "--allow-empty", "-m", "one");
		const headCommit = await git(repo, "rev-parse", "HEAD");

		const refusal = await councilFirst(
			exec,
			topic({ headCommit }),
			"marked ready",
		);

		expect(refusal).toContain("No council of ours has read main..topic");
		expect(asked).toBe(0);
	});

	it.each([
		["its host lists no commit", async () => []],
		["its host lists only what is no commit", async () => ["HEAD", "abc"]],
		[
			"its host can't be asked",
			async () => {
				throw new Error("gh: not signed in");
			},
		],
		["its host has no way to list them", undefined],
	] as const)(
		"says it can't be told, as before, when %s",
		async (_, listed) => {
			await councilOn(change, EARLIER);

			const refusal = await councilFirst(
				exec,
				topic({
					listed: listed as (() => Promise<readonly string[]>) | undefined,
				}),
				"marked ready",
			);

			expect(refusal).toContain(
				"so whether our own council read it can't be told",
			);
			expect(refusal).toContain("Push the branch, or pass repo");
		},
	);

	it("says it can't be told when the change itself isn't named", async () => {
		await councilOn(change, EARLIER);

		expect(
			await councilFirst(exec, topic({ change: undefined }), "marked ready"),
		).toContain("so whether our own council read it can't be told");
	});
});
