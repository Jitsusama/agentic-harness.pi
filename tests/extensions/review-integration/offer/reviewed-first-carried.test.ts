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

/** More remote branches than a range asks about, so the clone is crowded. */
const CROWDING_BRANCHES = 301;

/** Crowd the clone at `cwd` with remote branches, each a commit on `parent`. */
function crowd(cwd: string, parent: string): Promise<void> {
	const stream = Array.from({ length: CROWDING_BRANCHES }, (_, at) => {
		const message = `beside-${at}\n`;
		return [
			`commit refs/remotes/origin/beside-${String(at).padStart(3, "0")}`,
			"committer Test <test@example.com> 1700000000 +0000",
			`data ${message.length}`,
			message,
			`from ${parent}`,
			"",
		].join("\n");
	}).join("\n");
	return new Promise((done, fail) => {
		const child = execFile(
			"git",
			["-C", cwd, "fast-import", "--quiet"],
			(error) => (error ? fail(error) : done()),
		);
		child.stdin?.end(stream);
	});
}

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

describe("carrying a council held on a change across work fast-forwarded in from a side branch", () => {
	let repo: string;
	let fixed: string;
	const change = hostedChange("672");

	beforeEach(async () => {
		rmSync(runDir(), { recursive: true, force: true });
		rmSync(mirroredRunsDir(), { recursive: true, force: true });
		witnessCouncilsWith(undefined);
		repo = await freshRepo("reviewed-first-forwarded");
		await git(repo, "switch", "-qc", "topic");
		writeFileSync(join(repo, "one"), "one\n");
		await git(repo, "add", "one");
		await git(repo, "commit", "-qm", "one");
		// The fix is built on a side branch and fast-forwarded in, so the
		// topic's reflog says the side branch brought it.
		await git(repo, "switch", "-qc", "side");
		writeFileSync(join(repo, "two"), "two\n");
		await git(repo, "add", "two");
		await git(repo, "commit", "-qm", "two");
		fixed = await git(repo, "rev-parse", "HEAD");
		await git(repo, "switch", "-q", "topic");
		await git(repo, "merge", "-q", "--ff-only", "side");
		await git(repo, "branch", "-qd", "side");
		writeFileSync(join(repo, "three"), "three\n");
		await git(repo, "add", "three");
		await git(repo, "commit", "-qm", "three");
	});

	afterEach(() => {
		disposeRepo(repo);
		witnessCouncilsWith(async () => true);
	});

	const topic = (held: ChangeRef) => ({
		repo: REPO,
		checkout: repo,
		base: "main",
		head: "topic",
		change: held,
	});

	it("lets it through when the council held on the change read the forwarded commit", async () => {
		await councilOn(change, fixed);

		expect(await councilFirst(exec, topic(change), "ready")).toBeUndefined();
	});

	it("holds it when the council that read the forwarded commit was held on another change", async () => {
		await councilOn(hostedChange("673"), fixed);

		expect(await councilFirst(exec, topic(change), "ready")).toContain(
			"so they count as that work's, not this change's",
		);
	});

	/** A lower change of a stack, and an upper one cut from it; the lower's head. */
	const stacked = async () => {
		await git(repo, "switch", "-qc", "lower", "main");
		writeFileSync(join(repo, "low"), "low\n");
		await git(repo, "add", "low");
		await git(repo, "commit", "-qm", "low");
		const lower = await git(repo, "rev-parse", "HEAD");
		await git(repo, "switch", "-qc", "upper");
		writeFileSync(join(repo, "up"), "up\n");
		await git(repo, "add", "up");
		await git(repo, "commit", "-qm", "up");
		return lower;
	};

	/** The refusal of work another branch holds, never that of a range unread. */
	const ANOTHERS = "so they count as that work's, not this change's";
	const upper = () =>
		councilFirst(exec, { ...topic(change), head: "upper" }, "ready");

	it("holds the upper change when the council held on it read only the lower one", async () => {
		await councilOn(change, await stacked());

		expect(await upper()).toContain(ANOTHERS);
	});

	it("holds the upper change when a stack round held on it read only the lower one", async () => {
		await stackOn(change, [await stacked()]);

		expect(await upper()).toContain(ANOTHERS);
	});

	/** An upper change made from main and then reset onto `onto`, its own commit above. */
	const resetOnto = async (onto: string, how = "reset") => {
		await git(repo, "switch", "-qc", "upper", "main");
		if (how === "reset") await git(repo, "reset", "-q", "--hard", onto);
		else {
			await git(repo, "update-ref", "-m", how, "refs/heads/upper", onto);
			await git(repo, "reset", "-q", "--hard");
		}
		writeFileSync(join(repo, "up"), "up\n");
		await git(repo, "add", "up");
		await git(repo, "commit", "-qm", "up");
	};

	/** A lower change of a stack, its branch kept; its head. */
	const lowerKept = async () => {
		await git(repo, "switch", "-qc", "lower", "main");
		writeFileSync(join(repo, "low"), "low\n");
		await git(repo, "add", "low");
		await git(repo, "commit", "-qm", "low");
		return git(repo, "rev-parse", "HEAD");
	};

	it("holds an upper change reset onto a lower one whose branch is kept, when the council read only the lower", async () => {
		const lower = await lowerKept();
		await resetOnto("lower");
		await councilOn(change, lower);

		expect(await upper()).toContain(ANOTHERS);
	});

	it("lets an upper change through, reset onto work whose branch is gone, when the council read that work", async () => {
		const lower = await lowerKept();
		await resetOnto("lower");
		await git(repo, "update-ref", "-d", "refs/heads/lower");
		await councilOn(change, lower);

		expect(await upper()).toBeUndefined();
	});

	it("holds an upper change whose reflog words its arrival as git never does", async () => {
		const lower = await lowerKept();
		await resetOnto("lower", "moved by hand");
		await git(repo, "update-ref", "-d", "refs/heads/lower");
		await councilOn(change, lower);

		expect(await upper()).toContain(ANOTHERS);
	});

	it("holds an upper change reset onto another's pushed work in a crowded clone", async () => {
		const lower = await lowerKept();
		writeFileSync(join(repo, "lower-on"), "on\n");
		await git(repo, "add", "lower-on");
		await git(repo, "commit", "-qm", "lower on");
		// Pushed with its tip above the commit the upper change is reset onto,
		// so no remote branch's tip points into the upper change's range.
		await git(repo, "update-ref", "refs/remotes/origin/lower", "lower");
		await resetOnto(lower);
		await git(repo, "update-ref", "-d", "refs/heads/lower");
		await crowd(repo, await git(repo, "rev-parse", "main"));
		await councilOn(change, lower);

		expect(await upper()).toContain(ANOTHERS);
	});
});
