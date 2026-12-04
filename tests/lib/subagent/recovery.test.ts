import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { askedOnceWithTicks } from "../../../lib/internal/process-ticks.ts";
import {
	ReviewerArtifactsStore,
	type ReviewerRunPaths,
} from "../../../lib/subagent/artifacts.ts";
import { supervisorStanding } from "../../../lib/subagent/lease.ts";
import { recoverReviewerRuns } from "../../../lib/subagent/recovery.ts";

async function tempStore(): Promise<ReviewerArtifactsStore> {
	return new ReviewerArtifactsStore(
		await mkdtemp(join(tmpdir(), "pr-recovery-")),
	);
}

/**
 * A reviewer that says it is running, under a lease that says the rest:
 * whose supervisor holds it, and since when.
 */
async function runningReviewer(
	store: ReviewerArtifactsStore,
	lease: Record<string, unknown>,
): Promise<ReviewerRunPaths> {
	const paths = await store.ensureReviewerDir("run", "fast");
	await store.writeJsonAtomic(paths.progressPath, {
		state: "running",
		activity: "reading x",
		updatedAt: "2026-01-01T00:00:00Z",
	});
	await store.writeJsonAtomic(paths.leasePath, { state: "running", ...lease });
	return paths;
}

describe("recoverReviewerRuns", () => {
	it("recovers completed reviewer results from durable artifacts", async () => {
		const store = await tempStore();
		const paths = await store.ensureReviewerDir("run", "fast");
		await store.writeJsonAtomic(paths.resultPath, {
			state: "complete",
			exitCode: 0,
			finalAssistantText: "done",
			warnings: ["kept"],
		});

		const recovery = await recoverReviewerRuns(store);

		expect(recovery.completed).toHaveLength(1);
		expect(recovery.completed[0]).toMatchObject({
			runId: "run",
			reviewerId: "fast",
			finalAssistantText: "done",
			warnings: ["kept"],
		});
	});

	it("reports active reviewers when the supervisor pid is alive", async () => {
		const store = await tempStore();
		await runningReviewer(store, { supervisorPid: process.pid });

		const recovery = await recoverReviewerRuns(store);

		expect(recovery.active).toHaveLength(1);
		expect(recovery.active[0]).toMatchObject({ activity: "reading x" });
	});

	it("marks missing-supervisor reviewers stale and writes a cancel sentinel", async () => {
		const store = await tempStore();
		const paths = await store.ensureReviewerDir("run", "fast");
		await store.writeJsonAtomic(paths.progressPath, {
			state: "running",
			activity: "bash test",
			updatedAt: "2026-01-01T00:00:00Z",
		});
		await store.writeJsonAtomic(paths.leasePath, {
			state: "running",
			supervisorPid: 99999999,
		});

		const recovery = await recoverReviewerRuns(store);

		expect(recovery.stale).toHaveLength(1);
		expect(await store.readJson(paths.cancelPath)).toMatchObject({
			reason: "startup-stale",
		});
	});

	it("names a stale reviewer once, not at every session start", async () => {
		// Nothing empties this population: the progress and lease files
		// stay as they are, so every later session finds the same runs
		// and a caller reporting what it found would print the same line
		// forever. The cancellation on disk is the record that somebody
		// has been here, and it is the only marker that outlives the
		// process that wrote it.
		const store = await tempStore();
		const paths = await runningReviewer(store, {
			supervisorPid: 4242,
			supervisorStartedAt: 1_000_000,
			updatedAt: new Date().toISOString(),
		});
		const machine = {
			alive: () => false,
			startedAt: async () => undefined,
			kill: () => {},
			wait: async () => {},
		};

		const first = await recoverReviewerRuns(store, machine);
		const second = await recoverReviewerRuns(store, machine);

		expect(first.stale).toHaveLength(1);
		expect(second.stale).toEqual([]);
		// Still cancelled, though. Saying it twice is noise; leaving a
		// run uncancelled because it was mentioned once is a bug.
		expect(
			await store.readJson<{ reason: string }>(paths.cancelPath),
		).toMatchObject({ reason: "startup-stale" });
	});

	it("leaves a cancellation already asked for as it was", async () => {
		// Two thousand of these sat in the review store on 3 November, and
		// every session start wrote each one again. The request on disk is
		// already what the supervisor would read, and whoever asked first,
		// a person included, keeps their reason.
		const store = await tempStore();
		const paths = await store.ensureReviewerDir("run", "fast");
		await store.writeJsonAtomic(paths.progressPath, {
			state: "running",
			updatedAt: "2026-01-01T00:00:00Z",
		});
		await store.writeJsonAtomic(paths.leasePath, {
			state: "running",
			supervisorPid: 4242,
			supervisorStartedAt: 1_000_000,
			updatedAt: new Date().toISOString(),
		});
		await store.requestReviewerCancellation("run", "fast", "person");
		const asked = await store.readJson(paths.cancelPath);

		await recoverReviewerRuns(store, {
			alive: () => false,
			startedAt: async () => undefined,
			kill: () => {},
			wait: async () => {},
		});

		expect(await store.readJson(paths.cancelPath)).toEqual(asked);
	});

	it("keeps a reviewer whose supervisor counts pids in another namespace while it beats", async () => {
		// On a room each session runs in a fence of its own, which unshares
		// pids: a neighbour's supervisor reads as dead by its pid alone.
		const store = await tempStore();
		const paths = await runningReviewer(store, {
			supervisorPid: 4242,
			supervisorStartedAt: 1_000_000,
			pidSpace: "pid:[4026531836]",
			updatedAt: new Date().toISOString(),
		});
		const kills: number[] = [];

		const recovery = await recoverReviewerRuns(store, {
			alive: () => false,
			startedAt: async () => undefined,
			pidSpace: () => "pid:[4026532901]",
			kill: (pid) => kills.push(pid),
			wait: async () => {},
		});

		expect(recovery.active, "its heartbeat says it runs").toHaveLength(1);
		expect(recovery.stale).toEqual([]);
		expect(await store.readJson(paths.cancelPath), "nothing cancels it").toBe(
			null,
		);
		expect(kills).toEqual([]);
	});

	it("judges one from another namespace by its beat through the facts a round's start asks once", async () => {
		// The round-start gate and the roster read the lease through
		// askedOnceWithTicks, which once dropped the namespace.
		const store = await tempStore();
		await runningReviewer(store, {
			supervisorPid: 4242,
			supervisorStartedAt: 1_000_000,
			pidSpace: "pid:[4026531836]",
			updatedAt: new Date().toISOString(),
		});
		const facts = askedOnceWithTicks({
			alive: () => false,
			startedAt: async () => undefined,
			pidSpace: () => "pid:[4026532901]",
		});

		expect(
			(await supervisorStanding(store, "run", "fast", facts, Date.now()))?.kind,
		).toBe("running");
	});

	it("cancels one from another namespace whose heartbeat stopped, killing nothing here", async () => {
		const store = await tempStore();
		const paths = await runningReviewer(store, {
			supervisorPid: 4242,
			supervisorStartedAt: 1_000_000,
			childPid: 4343,
			childStartedAt: 1_000_500,
			pidSpace: "pid:[4026531836]",
			updatedAt: "2026-01-01T00:00:00Z",
		});
		const kills: number[] = [];

		const recovery = await recoverReviewerRuns(store, {
			// Whatever wears 4343 here started when its child did, and still
			// isn't it: the lease counted that pid in another namespace.
			alive: () => true,
			startedAt: async () => 1_000_500,
			pidSpace: () => "pid:[4026532901]",
			kill: (pid) => kills.push(pid),
			wait: async () => {},
		});

		expect(recovery.stale).toHaveLength(1);
		expect(await store.readJson(paths.cancelPath)).toMatchObject({
			reason: "startup-stale",
		});
		expect(kills, "no pid of another namespace is signalled").toEqual([]);
	});

	it("judges a supervisor in its own namespace by its pid, as before", async () => {
		const store = await tempStore();
		await runningReviewer(store, {
			supervisorPid: 4242,
			supervisorStartedAt: 1_000_000,
			pidSpace: "pid:[4026531836]",
			updatedAt: new Date().toISOString(),
		});

		const recovery = await recoverReviewerRuns(store, {
			alive: () => false,
			startedAt: async () => undefined,
			pidSpace: () => "pid:[4026531836]",
			kill: () => {},
			wait: async () => {},
		});

		expect(recovery.stale, "its pid is gone, and it counts here").toHaveLength(
			1,
		);
	});

	it("files a supervisor whose pid the machine reissued as gone", async () => {
		// Recovery used to ask only whether the pid was alive, which the
		// collect path had already learned not to trust. The asymmetry
		// bit hardest here: a recycled pid read as a healthy supervisor,
		// so no cancellation was written and the orphan holding a model
		// was never reached.
		const store = await tempStore();
		await runningReviewer(store, {
			supervisorPid: process.pid,
			supervisorStartedAt: 1_000_000,
			updatedAt: new Date().toISOString(),
		});

		const recovery = await recoverReviewerRuns(store, {
			alive: () => true,
			// Whatever is wearing that pid today, it is not the
			// supervisor this lease was written about.
			startedAt: async () => 9_000_000,
			kill: () => {},
			wait: async () => {},
		});

		expect(recovery.active).toEqual([]);
		expect(recovery.stale).toHaveLength(1);
	});

	it("recovers a reviewer whose id its folder escapes under that id, making no folder of its own", async () => {
		const store = await tempStore();
		const paths = await store.ensureReviewerDir("run", "fast+resume");
		await store.writeJsonAtomic(paths.progressPath, {
			runId: "run",
			reviewerId: "fast+resume",
			state: "running",
			activity: "bash test",
			updatedAt: "2026-01-01T00:00:00Z",
		});
		await store.writeJsonAtomic(paths.leasePath, {
			runId: "run",
			reviewerId: "fast+resume",
			state: "running",
			supervisorPid: 99999999,
		});

		const first = await recoverReviewerRuns(store);
		await recoverReviewerRuns(store);
		await recoverReviewerRuns(store);

		expect(first.stale, "the reviewer is named by its own id").toMatchObject([
			{ runId: "run", reviewerId: "fast+resume" },
		]);
		expect(
			await store.readJson(paths.cancelPath),
			"its cancel is in its own folder",
		).toMatchObject({ reason: "startup-stale" });
		expect(
			await readdir(store.rootPaths("run").reviewersDir),
			"three starts make no other folder",
		).toEqual([basename(paths.reviewerDir)]);
	});

	it("reads the ids a later file records when an earlier one was cut short", async () => {
		const store = await tempStore();
		const paths = await store.ensureReviewerDir("run", "fast+resume");
		await writeFile(join(paths.reviewerDir, "request.json"), "{ cut short");
		await store.writeJsonAtomic(paths.leasePath, {
			runId: "run",
			reviewerId: "fast+resume",
			state: "running",
			supervisorPid: 99999999,
		});

		const recovery = await recoverReviewerRuns(store);

		expect(recovery.stale, "named by the lease's ids").toMatchObject([
			{ runId: "run", reviewerId: "fast+resume" },
		]);
	});

	it("recovers a reviewer whose run's id its folder escapes, making no run folder of its own", async () => {
		const store = await tempStore();
		const paths = await store.ensureReviewerDir("run+1", "fast");
		await store.writeJsonAtomic(paths.leasePath, {
			runId: "run+1",
			reviewerId: "fast",
			state: "running",
			supervisorPid: 99999999,
		});
		const before = await readdir(store.runsDir);

		const first = await recoverReviewerRuns(store);
		await recoverReviewerRuns(store);

		expect(first.stale, "named by its run's own id").toMatchObject([
			{ runId: "run+1", reviewerId: "fast" },
		]);
		expect(
			await readdir(store.runsDir),
			"two starts make no other run folder",
		).toEqual(before);
	});

	it("leaves alone a folder whose files record ids that lead to another folder", async () => {
		const store = await tempStore();
		// What the old sweep left: a name escaped twice, holding a cancel
		// copied from the reviewer whose ids lead to the folder escaped once.
		const stray = join(store.rootPaths("run").reviewersDir, "fast~7e2bresume");
		await mkdir(stray, { recursive: true });
		await writeFile(
			join(stray, "lease.json"),
			JSON.stringify({
				runId: "run",
				reviewerId: "fast+resume",
				state: "running",
				supervisorPid: 99999999,
			}),
		);

		const recovery = await recoverReviewerRuns(store);

		expect(recovery, "nothing is recovered from it").toMatchObject({
			active: [],
			stale: [],
		});
		expect(
			await readdir(store.rootPaths("run").reviewersDir),
			"no folder is made for the ids it records",
		).toEqual(["fast~7e2bresume"]);
	});

	it("leaves alone a folder whose name is escaped and whose files say whose it is not", async () => {
		const store = await tempStore();
		const stray = join(store.rootPaths("run").reviewersDir, "fast~2bresume");
		await mkdir(stray, { recursive: true });
		await writeFile(
			join(stray, "cancel.json"),
			JSON.stringify({ reason: "startup-stale" }),
		);
		await writeFile(join(stray, "lease.json"), "{ cut short");

		const recovery = await recoverReviewerRuns(store);

		expect(recovery, "nothing is recovered from it").toMatchObject({
			completed: [],
			active: [],
			stale: [],
			warnings: [],
		});
		expect(
			await readdir(store.rootPaths("run").reviewersDir),
			"no folder is made from its name",
		).toEqual(["fast~2bresume"]);
	});
});
