/**
 * A round's snapshot is given back as its call ends.
 *
 * A round cut a snapshot at the commit it read and nothing gave it back
 * until its session ended, so a session that ran rounds all day held a
 * tree for each head it had asked about. The call that runs a round
 * now gives back each tree its own asks took, once no round of the
 * session still reads it.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerGivingBack } from "../../../../extensions/review-integration/round-reads.ts";
import { say } from "../../../../extensions/review-integration/tools/shared.ts";
import {
	forgetWorkLayer,
	treeForRound,
	watchForWorkLayer,
} from "../../../../extensions/review-integration/work.ts";
import type { ReleaseOutcome } from "../../../../lib/core/work/broker.ts";
import {
	type HeldTree,
	type TreeRequest,
	treeIdentity,
} from "../../../../lib/core/work/index.ts";
import { OFF } from "../../../../lib/internal/fence/fence-stage.ts";
import { SANDBOX_VARIABLE } from "../../../../lib/internal/sandbox/sandbox.ts";
import { freshRepo } from "../../../support/git-fixture.ts";

const KEY = "github:Jitsusama/agentic-harness.pi";
const SOURCE = join(
	import.meta.dirname,
	"../../../../extensions/review-integration",
);

let home: string;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "review-config-home-"));
	vi.stubEnv("XDG_CONFIG_HOME", home);
	// Unfenced, whatever runs the tests: inside the fence git is refused in
	// a repo that isn't a cut tree, which these fixtures never are.
	vi.stubEnv(SANDBOX_VARIABLE, OFF);
	forgetWorkLayer();
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(home, { recursive: true, force: true });
	forgetWorkLayer();
});

/** A checkout of this repo with one commit, and that commit. */
async function checkoutAt(): Promise<{ path: string; head: string }> {
	const path = await freshRepo("round-given-back");
	const git = (...args: string[]) =>
		execFileSync("git", ["-C", path, ...args], { encoding: "utf8" }).trim();
	git("remote", "add", "origin", `git@github.com:${KEY.slice(7)}.git`);
	return { path, head: git("rev-parse", "HEAD") };
}

/** A working layer's broker as these tests see it. */
interface Layer {
	/** Each tree given back, by path, in order. */
	readonly released: string[];
	/** Ask for a tree as the session itself would, outside any round. */
	ask(request: TreeRequest): Promise<HeldTree>;
	/** How the next give-backs end; a released one by default. */
	releasing?: () => Promise<ReleaseOutcome>;
	/** Set to have the broker fail to say what the session holds. */
	unread?: true;
}

/**
 * A working layer whose broker holds each snapshot asked of it for the
 * session, dates every ask, and notes each tree given back.
 */
function announceLayer(): Layer {
	const records = new Map<string, HeldTree>();
	let asks = 0;
	const layer: Layer = {
		released: [],
		async ask(request) {
			const identity = treeIdentity(request);
			asks += 1;
			const held = {
				identity,
				path: `/trees/${identity.key}`,
				providerId: "world",
				usedAt: asks,
			};
			records.set(held.path, held);
			return held;
		},
	};
	const work = {
		registerTreeProvider() {},
		listTreeProviders: () => [],
		broker: () => ({
			held: (): HeldTree[] => [...records.values()],
			async heldHere(trees: readonly HeldTree[]) {
				if (layer.unread) throw new Error("the records couldn't be read");
				return new Set(trees.map((tree) => tree.path));
			},
			ensure: layer.ask,
			async release(held: HeldTree): Promise<ReleaseOutcome> {
				layer.released.push(held.path);
				const outcome: ReleaseOutcome =
					layer.releasing === undefined
						? { kind: "released" }
						: await layer.releasing();
				if (outcome.kind === "released") records.delete(held.path);
				return outcome;
			},
			cutHere: () => true,
		}),
	};
	const listeners: ((data: unknown) => void)[] = [];
	watchForWorkLayer({
		events: {
			on(_name: string, fn: (data: unknown) => void) {
				listeners.push(fn);
				return () => {};
			},
			emit() {},
		},
	} as never);
	// The one listener the module keeps is for the layer's announcement.
	for (const fn of listeners) fn(work);
	return layer;
}

/** The tree a round at `checkout`'s head reads, or a failure. */
async function roundTree(checkout: {
	path: string;
	head: string;
}): Promise<string> {
	const tree = await treeForRound(
		{ key: KEY, localPath: checkout.path },
		checkout.head,
		checkout.path,
		[],
	);
	if ("refusal" in tree) throw new Error(`refused: ${tree.refusal}`);
	return tree.path;
}

/** The request a round at `checkout`'s head asks, as the session would. */
function snapshotAt(checkout: { path: string; head: string }): TreeRequest {
	return {
		intent: "snapshot",
		repo: { key: KEY, localPath: checkout.path },
		purpose: "review",
		commit: checkout.head,
	};
}

/** The text of an answer, each part on its own line. */
function textOf(answer: Awaited<ReturnType<typeof answerGivingBack>>): string {
	return answer.content
		.map((part) => (part.type === "text" ? part.text : ""))
		.join("\n");
}

describe("a round's snapshot", () => {
	it("is held while its call runs and given back as it ends", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let path = "";
		let whileRunning: string[] = ["unread"];

		const answer = await answerGivingBack(false, async () => {
			path = await roundTree(checkout);
			whileRunning = [...layer.released];
			return say("read");
		});

		expect(whileRunning).toEqual([]);
		expect(layer.released).toEqual([path]);
		expect(textOf(answer)).toBe("read");
	});

	it("is given back though its round threw", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let path = "";

		const thrown = answerGivingBack(false, async () => {
			path = await roundTree(checkout);
			throw new Error("the round failed");
		});

		await expect(thrown).rejects.toThrow("the round failed");
		expect(layer.released).toEqual([path]);
	});

	it("stays held for a started round, which reads on after its call", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();

		await answerGivingBack(true, async () => {
			await roundTree(checkout);
			return say("started");
		});

		expect(layer.released).toEqual([]);
	});

	it("stays held where the session held it before the round", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		await layer.ask(snapshotAt(checkout));

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			return say("read");
		});

		expect(layer.released).toEqual([]);
	});

	it("stays held where a round reads it outside any call", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();

		await roundTree(checkout);

		expect(layer.released).toEqual([]);
	});

	it("stays held until the last round of the session reading it ends", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let path = "";
		let ends: () => void = () => {};
		const ended = new Promise<void>((resolve) => {
			ends = resolve;
		});
		let reading: () => void = () => {};
		const read = new Promise<void>((resolve) => {
			reading = resolve;
		});
		const first = answerGivingBack(false, async () => {
			path = await roundTree(checkout);
			reading();
			await ended;
			return say("first");
		});
		await read;

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			return say("second");
		});
		const afterSecond = [...layer.released];
		ends();
		await first;

		expect(afterSecond).toEqual([]);
		expect(layer.released).toEqual([path]);
	});

	it("stays held where the session asked for it again as the round read", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			await layer.ask(snapshotAt(checkout));
			return say("read");
		});

		expect(layer.released).toEqual([]);
	});

	it("stays held where what the session holds couldn't be read", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		layer.unread = true;

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			return say("read");
		});

		expect(layer.released).toEqual([]);
	});

	it("says how to give it back where the give-back threw", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		layer.releasing = async () => {
			throw new Error("the provider is busy");
		};
		let path = "";

		const answer = await answerGivingBack(false, async () => {
			path = await roundTree(checkout);
			return say("read");
		});

		expect(textOf(answer)).toBe(
			`read\nThe snapshot this round read, ${path}, couldn't be given back (the provider is busy), so this session still holds it; the work tool's release with tree set to that path gives it back.`,
		);
	});

	it("says how to give it back where nothing here can remove it", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let path = "";
		layer.releasing = async () => ({
			kind: "no-provider",
			wanted: "world",
			registered: [],
			path,
		});

		const answer = await answerGivingBack(false, async () => {
			path = await roundTree(checkout);
			return say("read");
		});

		expect(textOf(answer)).toBe(
			`read\nThe snapshot this round read, ${path}, couldn't be given back (no provider named world is loaded to remove it), so this session still holds it; the work tool's release with tree set to that path gives it back.`,
		);
	});
});

describe("the review tools' source", () => {
	it("asks every round's tree through the one door that notes it", () => {
		const work = readFileSync(join(SOURCE, "work.ts"), "utf8");

		expect(work).not.toContain("broker.ensure(");
		expect(work.split("ensuredForRound(broker, ").length - 1).toBe(2);
	});

	it("runs every action's answer where its trees are given back", () => {
		const ask = readFileSync(join(SOURCE, "tools/ask.ts"), "utf8");

		expect(ask.split("answerWatching(").length - 1).toBe(1);
		expect(ask).toContain(
			'answerGivingBack(action === "start", () => answering())',
		);
	});
});
