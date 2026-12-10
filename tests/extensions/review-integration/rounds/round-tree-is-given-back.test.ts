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
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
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
import { callSignal, withCallSignal } from "../../../../lib/core/exec/index.ts";
import {
	createTreeBroker,
	type TreeBroker,
	type TreeProvider,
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

/** A working layer as these tests see it: the broker itself, over a provider of theirs. */
interface Layer {
	/** The broker a session's every road asks, the rounds' included. */
	readonly broker: TreeBroker;
	/** Each tree the provider was asked to remove, by path, in order. */
	readonly released: string[];
	/** The providers loaded; emptied, nothing can remove a tree. */
	providers: TreeProvider[];
	/** What a cut waits on, where a case holds one under way. */
	cutting?: Promise<void>;
	/** What a removal does first, where a case has it fail or look about. */
	releasing?: () => Promise<void>;
}

/**
 * A working layer whose broker is the product's own, so what a case
 * shows of a tree asked for by another road is what a session sees,
 * over a provider that cuts nothing and notes each tree it removes.
 */
function announceLayer(): Layer {
	const provider: TreeProvider = {
		id: "world",
		specificity: 0,
		appliesTo: () => true,
		async ensure(request) {
			await layer.cutting;
			return { path: `/trees/${treeIdentity(request).key}` };
		},
		async release(held) {
			await layer.releasing?.();
			layer.released.push(held.path);
		},
	};
	const layer: Layer = {
		broker: createTreeBroker({ providers: () => layer.providers }),
		released: [],
		providers: [provider],
	};
	const work = {
		registerTreeProvider() {},
		listTreeProviders: () => [],
		broker: () => layer.broker,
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

/**
 * The text of an answer, which is one part: a card shows only the
 * first, and a job's summary joins the parts with nothing between.
 */
function textOf(answer: Awaited<ReturnType<typeof answerGivingBack>>): string {
	expect(answer.content).toHaveLength(1);
	const [part] = answer.content;
	return part?.type === "text" ? part.text : "";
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
		await layer.broker.ensure(snapshotAt(checkout));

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
			await layer.broker.ensure(snapshotAt(checkout));
			return say("read");
		});

		expect(layer.released).toEqual([]);
	});

	it("stays held where the session was sent to it by path as the round read", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();

		await answerGivingBack(false, async () => {
			const path = await roundTree(checkout);
			const held = layer.broker.held().find((tree) => tree.path === path);
			if (held === undefined) throw new Error("the round's tree isn't held");
			await layer.broker.used(held);
			return say("read");
		});

		expect(layer.released).toEqual([]);
	});

	it("stays held where another road asked for it between two rounds' asks", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let ends: () => void = () => {};
		const ended = new Promise<void>((resolve) => {
			ends = resolve;
		});
		let reading: () => void = () => {};
		const read = new Promise<void>((resolve) => {
			reading = resolve;
		});
		const first = answerGivingBack(false, async () => {
			await roundTree(checkout);
			reading();
			await ended;
			return say("first");
		});
		await read;
		await layer.broker.ensure(snapshotAt(checkout));

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			return say("second");
		});
		ends();
		await first;

		expect(layer.released).toEqual([]);
	});

	it("stays held where the tree stood before the round, taken up from its record", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		const held = await layer.broker.ensure(snapshotAt(checkout));
		// As a session resumed in a new process finds it: standing, and
		// on no list of this process's own.
		vi.spyOn(layer.broker, "asks").mockImplementation(() => ({
			answered: 1,
			cut: false,
			underWay: 0,
		}));

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			return say("read");
		});

		expect(held.path).not.toBe("");
		expect(layer.released).toEqual([]);
	});

	it("stays held where an ask of the session is under way as the round ends", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let cut: () => void = () => {};
		let other: Promise<unknown> = Promise.resolve();

		await answerGivingBack(false, async () => {
			await roundTree(checkout);
			layer.cutting = new Promise<void>((resolve) => {
				cut = resolve;
			});
			other = layer.broker.ensure(
				snapshotAt({ path: checkout.path, head: "f".repeat(40) }),
			);
			return say("read");
		});
		cut();
		await other;

		expect(layer.released).toEqual([]);
	});

	it("is given back by a round that was stopped, outside its fired signal", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		const stop = new AbortController();
		let under: AbortSignal | undefined = stop.signal;
		layer.releasing = async () => {
			under = callSignal();
		};
		let path = "";

		await withCallSignal(stop.signal, () =>
			answerGivingBack(false, async () => {
				path = await roundTree(checkout);
				stop.abort();
				return say("stopped");
			}),
		);

		expect(layer.released).toEqual([path]);
		expect(under?.aborted ?? false, "the release ran unstopped").toBe(false);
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
			`read\n\nThe snapshot this round read, ${path}, couldn't be given back (the provider is busy), so this session still holds it; the work tool's release with tree set to that path gives it back.`,
		);
	});

	it("says how to give it back where nothing here can remove it", async () => {
		const checkout = await checkoutAt();
		const layer = announceLayer();
		let path = "";

		const answer = await answerGivingBack(false, async () => {
			path = await roundTree(checkout);
			layer.providers = [];
			return say("read");
		});

		expect(textOf(answer)).toBe(
			`read\n\nThe snapshot this round read, ${path}, couldn't be given back (no provider named world is loaded to remove it), so this session still holds it; the work tool's release with tree set to that path gives it back.`,
		);
	});
});

/** Every source file of the review tools, by its path from their folder. */
function sourceFiles(dir = SOURCE, under = ""): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const within = under === "" ? entry.name : `${under}/${entry.name}`;
		if (entry.isDirectory()) return sourceFiles(join(dir, entry.name), within);
		return entry.name.endsWith(".ts") ? [within] : [];
	});
}

describe("the review tools' source", () => {
	it("asks for a round's tree nowhere but through the one door that notes it", () => {
		const asks = (file: string): number =>
			readFileSync(join(SOURCE, file), "utf8").split(/\.ensure\(/).length - 1;
		const asking = sourceFiles().filter((file) => asks(file) > 0);

		// The one ask outside the door is a worktree to fix in, handed to
		// the session to keep, which no round reads.
		expect(asking.sort()).toEqual(["round-reads.ts", "work.ts"]);
		expect(asks("work.ts")).toBe(1);
		expect(readFileSync(join(SOURCE, "work.ts"), "utf8")).toMatch(
			/purpose: "fix",[\s\S]{0,200}\.ensure\(asked\.request\)/,
		);
	});

	it("runs every action's answer where its trees are given back", () => {
		const ask = readFileSync(join(SOURCE, "tools/ask.ts"), "utf8");

		expect(ask.split("answerWatching(").length - 1).toBe(1);
		expect(ask).toContain(
			'answerGivingBack(action === "start", () => answering())',
		);
	});
});
