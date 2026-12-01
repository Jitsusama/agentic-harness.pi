/**
 * Whether a council held on a hosted change carries across a rebase its
 * checkout keeps no reflog of, as World's checkout keeps none.
 */

import { execFile } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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

const REPO = "delta:shop/world";

/** A day and an hour, past how long a council on a change carries. */
const PAST_A_DAY_MS = 25 * 60 * 60 * 1000;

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

/** A hosted change, as its rounds are held. */
function hostedChange(id: string): ChangeRef {
	return {
		provider: "delta",
		repo: { key: REPO },
		id,
		label: `shop/world#${id}`,
	};
}

/** A finished council held on `change` whose reviewers read `witness`. */
async function councilOn(
	change: ChangeRef,
	witness: string,
	startedAt = new Date().toISOString(),
) {
	await createRunStore(runDir()).record(change, {
		id: `council-${witness}`,
		round: "council",
		startedAt,
		participants: [{ id: "hawk", role: "reviewer" }],
		outcomes: [{ participantId: "hawk", findingIds: [] }],
		witness,
	});
}

/** A finished stack round held on `change` whose reviewers read `witnesses`. */
async function stackOn(change: ChangeRef, witnesses: string[]) {
	await createRunStore(runDir()).record(change, {
		id: "stack-round",
		round: "stack",
		startedAt: new Date().toISOString(),
		participants: [{ id: "hawk", role: "reviewer" }],
		outcomes: [{ participantId: "hawk", findingIds: [] }],
		witnesses,
	});
}

describe("carrying a council held on a change across a rebase no reflog recalls", () => {
	let repo: string;
	let before: string;
	const change = hostedChange("2583568");

	beforeEach(async () => {
		// Copies of one pristine repo give commits made in the same second the
		// same hashes, so an earlier test's council would read as this one's.
		rmSync(runDir(), { recursive: true, force: true });
		rmSync(mirroredRunsDir(), { recursive: true, force: true });
		witnessCouncilsWith(undefined);
		repo = await freshRepo("reviewed-first-carried");
		await git(repo, "config", "core.logAllRefUpdates", "false");
		await git(repo, "switch", "-qc", "topic");
		for (const name of ["one", "two"]) {
			writeFileSync(join(repo, name), `${name}\n`);
			await git(repo, "add", name);
			await git(repo, "commit", "-qm", name);
		}
		before = await git(repo, "rev-parse", "HEAD");
		await git(repo, "switch", "-q", "main");
		writeFileSync(join(repo, "elsewhere"), "elsewhere\n");
		await git(repo, "add", "elsewhere");
		await git(repo, "commit", "-qm", "elsewhere");
		await git(repo, "switch", "-q", "topic");
		await git(repo, "rebase", "-q", "main");
		rmSync(join(repo, ".git", "logs"), { recursive: true, force: true });
	});

	afterEach(() => {
		rmSync(mirroredRunsDir(), { recursive: true, force: true });
		disposeRepo(repo);
		witnessCouncilsWith(async () => true);
	});

	const topic = (over: { change?: ChangeRef } = { change }) => ({
		repo: REPO,
		checkout: repo,
		base: "main",
		head: "topic",
		...over,
	});

	it("lets it through when the council read it at a head before a clean rebase", async () => {
		await councilOn(change, before);

		expect(await councilFirst(exec, topic(), "ready")).toBeUndefined();
	});

	it("holds it when the change isn't named, so no ledger of its own is asked", async () => {
		await councilOn(change, before);

		expect(await councilFirst(exec, topic({}), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});

	it("holds it when the council was held on another change", async () => {
		await councilOn(hostedChange("2583569"), before);

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});

	it("holds it when the council ran more than a day ago", async () => {
		await councilOn(
			change,
			before,
			new Date(Date.now() - PAST_A_DAY_MS).toISOString(),
		);

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"A council held on the hosted change itself in the last day keeps it too",
		);
	});

	it("holds it when the rebase changed one of its own lines", async () => {
		await councilOn(change, before);
		writeFileSync(join(repo, "two"), "two, changed\n");
		await git(repo, "commit", "-qam", "two", "--amend");

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});

	it("holds it when the council's stamp is later than now", async () => {
		await councilOn(
			change,
			before,
			new Date(Date.now() + PAST_A_DAY_MS).toISOString(),
		);

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});

	it("lets it through when a stack round read it at a head before a clean rebase", async () => {
		await stackOn(change, [before]);

		expect(await councilFirst(exec, topic(), "ready")).toBeUndefined();
	});

	it("holds it when the stack round read only a change its base already holds", async () => {
		// An empty commit at the bottom gives one of its own commits the
		// tree of the fork, which an empty replay of the base's head gives.
		await git(repo, "reset", "-q", "--hard", "main");
		await git(repo, "commit", "-q", "--allow-empty", "-m", "empty");
		await git(repo, "cherry-pick", `${before}~1`, before);
		await stackOn(change, [await git(repo, "rev-parse", "main")]);

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});

	it("holds it when the stack round read only a change its base holds by a squash", async () => {
		// The lower change landed as a commit of its own, not its commits.
		await git(repo, "switch", "-q", "main");
		writeFileSync(join(repo, "one"), "one\n");
		await git(repo, "add", "one");
		await git(repo, "commit", "-qm", "one, squashed");
		await git(repo, "switch", "-q", "topic");
		await git(repo, "reset", "-q", "--hard", "main");
		await git(repo, "commit", "-q", "--allow-empty", "-m", "empty");
		await git(repo, "cherry-pick", before);
		await stackOn(change, [await git(repo, "rev-parse", `${before}~1`)]);

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});

	it("lets it through past a squashed lower change when the round read its own head too", async () => {
		// The control beside the one above: the skipped lower head is asked
		// first, and the search goes on to the head that lends.
		await git(repo, "switch", "-q", "main");
		writeFileSync(join(repo, "one"), "one\n");
		await git(repo, "add", "one");
		await git(repo, "commit", "-qm", "one, squashed");
		await git(repo, "switch", "-q", "topic");
		await git(repo, "reset", "-q", "--hard", "main");
		await git(repo, "commit", "-q", "--allow-empty", "-m", "empty");
		await git(repo, "cherry-pick", before);
		await stackOn(change, [
			before,
			await git(repo, "rev-parse", `${before}~1`),
		]);

		expect(await councilFirst(exec, topic(), "ready")).toBeUndefined();
	});

	it("reads a council's head past witnesses that aren't a list", async () => {
		await createRunStore(runDir()).record(change, {
			id: "council-torn-witnesses",
			round: "council",
			startedAt: new Date().toISOString(),
			participants: [{ id: "hawk", role: "reviewer" }],
			outcomes: [{ participantId: "hawk", findingIds: [] }],
			witness: before,
			// As a hand or an older writer may leave it on disk.
			witnesses: { torn: true } as unknown as string[],
		});

		expect(await councilFirst(exec, topic(), "ready")).toBeUndefined();
	});

	it("lets it through beside a mirror whose ledger for the change is torn", async () => {
		await councilOn(change, before);
		const torn = join(mirroredRunsDir(), "aardvark");
		mkdirSync(torn, { recursive: true });
		writeFileSync(join(torn, "delta_delta_shop_world_2583568.json"), "{");

		expect(await councilFirst(exec, topic(), "ready")).toBeUndefined();
	});

	it("holds it, rather than throwing, when the head the council read isn't in the checkout", async () => {
		await councilOn(change, "0123456789abcdef0123456789abcdef01234567");

		expect(await councilFirst(exec, topic(), "ready")).toContain(
			"No council of ours has read main..topic",
		);
	});
});
