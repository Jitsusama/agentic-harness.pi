/** Two conversations in one host remain distinct holders of shared work. */
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { installHost, withSession } from "../../../lib/core/session/index.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import {
	createTreeMemory,
	TreeGoing,
	TreeInUse,
} from "../../../lib/core/work/memory.ts";
import { removalLock } from "../../../lib/core/work/sweep-lock.ts";
import { sessionHost } from "../../support/session-host.ts";

const OWNER = { pid: 123, startedAt: 1_760_000_000_000 };
const facts = { alive: () => true, startedAt: async () => OWNER.startedAt };
let root: string;
let removeHost: () => void;
let close: (id: string, why: string) => void | Promise<void>;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "hosted-tree-"));
	const { host } = sessionHost(OWNER);
	removeHost = installHost(host);
	close = host.close;
});
afterEach(() => {
	removeHost();
	rmSync(root, { recursive: true, force: true });
});

it("B sees A as another holder, and releasing A never removes B", async () => {
	const memory = createTreeMemory(join(root, "records"));
	const path = join(root, "tree");
	mkdirSync(path);
	const tree: HeldTree = {
		path,
		identity: { key: "shared", shareable: true },
		providerId: "git",
	};
	await withSession("a", () => memory.rememberHeldByUs(tree, facts));
	expect(
		await withSession("b", () => memory.otherHolders(path, facts)),
	).toEqual([{ ...OWNER, session: "a", host: "test-host" }]);

	await withSession("b", () => memory.rememberHeldByUs(tree, facts));
	expect(memory.recall()[0]?.owners?.map((owner) => owner.session)).toEqual([
		"a",
		"b",
	]);
	await withSession("a", () => memory.forgetUsAsHolder(path, facts));
	expect(memory.recall()[0]?.owners?.map((owner) => owner.session)).toEqual([
		"b",
	]);
	await close("a", "test");

	expect(await memory.heldNow(facts)).toHaveLength(1);
	expect(
		await withSession("b", () => memory.otherHolders(path, facts)),
	).toEqual([]);
});

/** A shared tree conversation A holds alone, and the memory it is in. */
async function heldByA(key: string) {
	const memory = createTreeMemory(join(root, "records"));
	const path = join(root, key);
	mkdirSync(path);
	const tree: HeldTree = {
		path,
		identity: { key, shareable: true },
		providerId: "git",
	};
	await withSession("a", () => memory.rememberHeldByUs(tree, facts));
	return { memory, path, tree };
}

it("refuses B a tree A is giving back while A's removal runs, rather than letting B join a tree about to go", async () => {
	// Judged and then taken outside the record's lock, B's ask landing
	// between the two joined the tree, which the removal then took from
	// under it.
	const { memory, path, tree } = await heldByA("giving");
	let asked: unknown;

	const kept = await withSession("a", () =>
		memory.releaseHeldAlone(
			path,
			async () => {
				asked = await withSession("b", () =>
					memory.rememberHeldByUs(tree, facts),
				).catch((error: unknown) => error);
				rmSync(path, { recursive: true, force: true });
			},
			facts,
		),
	);

	expect(kept, "others A's release left the tree to").toBe(0);
	expect(asked, "what B's ask met while the tree went").toBeInstanceOf(
		TreeGoing,
	);
	expect(memory.recall(), "the records left once it went").toEqual([]);
});

it("puts a tree back as it stood when its removal fails, for B to take up", async () => {
	const { memory, path, tree } = await heldByA("refused");
	const before = memory.recall();
	// Whole milliseconds, as a date sets a file's time.
	const asked = Math.floor(
		statSync(join(root, "records", "refused.json")).mtimeMs,
	);

	await expect(
		withSession("a", () =>
			memory.releaseHeldAlone(
				path,
				async () => {
					throw new Error("it has uncommitted work");
				},
				facts,
			),
		),
	).rejects.toThrow(/uncommitted/);

	expect(memory.recall(), "the record after the failed removal").toEqual(
		before,
	);
	expect(
		Math.floor(statSync(join(root, "records", "refused.json")).mtimeMs),
		"when it reads as last asked for",
	).toBe(asked);
	await withSession("b", () => memory.rememberHeldByUs(tree, facts));
	expect(existsSync(path), "the tree").toBe(true);
});

it("leaves a tree B holds too, taking only A off it", async () => {
	const { memory, path, tree } = await heldByA("both");
	await withSession("b", () => memory.rememberHeldByUs(tree, facts));
	const taken: string[] = [];

	const kept = await withSession("a", () =>
		memory.releaseHeldAlone(
			path,
			async () => {
				taken.push(path);
			},
			facts,
		),
	);

	expect(kept, "others holding it").toBe(1);
	expect(taken, "what was taken").toEqual([]);
	expect(
		memory.recall()[0]?.owners?.map((owner) => owner.session),
		"who holds it now",
	).toEqual(["b"]);
});

it("leaves a tree to another removal under way, taking only A off it", async () => {
	// Taken unmarked beside a removal that holds the lock, a release took
	// the tree from under a joiner the other removal would have refused.
	const { memory, path } = await heldByA("busy");
	const other = removalLock(join(root, "records", "busy.json.removing"));
	const taken: string[] = [];

	try {
		const kept = await withSession("a", () =>
			memory.releaseHeldAlone(
				path,
				async () => {
					taken.push(path);
				},
				facts,
			),
		);

		expect(kept, "others A's release left the tree to").toBe(0);
		expect(taken, "what A's release took").toEqual([]);
		expect(
			memory.recall()[0]?.owners?.map((owner) => owner.session),
			"who holds it now",
		).toEqual([]);
		expect(existsSync(path), "the tree").toBe(true);
	} finally {
		other?.end();
	}
});

/** Release `path` as A, answering what was taken and how many kept it. */
async function releasedByA(
	memory: ReturnType<typeof createTreeMemory>,
	path: string,
) {
	const taken: string[] = [];
	const kept = await withSession("a", () =>
		memory.releaseHeldAlone(
			path,
			async () => {
				taken.push(path);
			},
			facts,
		),
	);
	return { kept, taken };
}

it("leaves a tree to another removal whose mark stands, though the record's removal lock is free", async () => {
	const { memory, path, tree } = await heldByA("marked");
	const [held] = memory.recall();
	// Another removal's own lock, as a sweep's is, not the record's.
	const other = removalLock(join(root, "elsewhere.removing"));
	const by = { pid: process.pid, startedAt: OWNER.startedAt };

	try {
		memory.remember({
			...(held ?? tree),
			going: { at: Date.now(), by, lock: other?.lock },
		});

		const { kept, taken } = await releasedByA(memory, path);

		expect(kept, "others A's release left the tree to").toBe(0);
		expect(taken, "what A's release took").toEqual([]);
	} finally {
		other?.end();
	}
});

it("finishes a tree a stopped removal left marked, as a release took one before marks", async () => {
	const { memory, path, tree } = await heldByA("stopped");
	const [held] = memory.recall();
	const ended = { pid: 4001, startedAt: 1000 };
	memory.remember({ ...(held ?? tree), going: { at: Date.now(), by: ended } });

	const { kept, taken } = await releasedByA(memory, path);

	expect(kept, "others A's release left the tree to").toBe(0);
	expect(taken, "what A's release took").toEqual([path]);
});

it("takes A off every twin record when it drops out as a holder", async () => {
	const { memory, path, tree } = await heldByA("twin-one");
	const twin: HeldTree = {
		...tree,
		identity: { key: "twin-two", shareable: true },
	};
	await withSession("a", () => memory.rememberHeldByUs(twin, facts));

	await withSession("a", () => memory.forgetUsAsHolder(path, facts));

	expect(
		memory.recall().map((one) => one.owners?.map((owner) => owner.session)),
		"who each twin names",
	).toEqual([[], []]);
});

it("says the provider's error and lets the removal's lock go when putting the tree back fails too", async () => {
	const { memory, path } = await heldByA("stuck");
	const records = join(root, "records");
	const remember = memory.remember;

	try {
		await expect(
			withSession("a", () =>
				memory.releaseHeldAlone(
					path,
					async () => {
						// Every write fails from here, so the put-back does.
						memory.remember = () => {
							throw new Error("no room left on the disk");
						};
						throw new Error("it has uncommitted work");
					},
					facts,
				),
			),
		).rejects.toThrow(/uncommitted/);
	} finally {
		memory.remember = remember;
	}

	expect(
		existsSync(join(records, "stuck.json.removing")),
		"the removal's lock",
	).toBe(false);
});

it("leaves a tree B holds under a twin record, taking A off every one", async () => {
	// B's twin files after A's, so a release reading only the first
	// record at the path misses B.
	const { memory, path, tree } = await heldByA("twin-a");
	const twin: HeldTree = {
		...tree,
		identity: { key: "twin-b", shareable: true },
	};
	await withSession("b", () => memory.rememberHeldByUs(twin, facts));
	const taken: string[] = [];

	const kept = await withSession("a", () =>
		memory.releaseHeldAlone(
			path,
			async () => {
				taken.push(path);
			},
			facts,
		),
	);

	expect(kept, "others holding it").toBe(1);
	expect(taken, "what was taken").toEqual([]);
	expect(
		memory
			.recall()
			.flatMap((one) => one.owners ?? [])
			.map((owner) => owner.session),
		"who holds it now",
	).toEqual(["b"]);
});

it("a closed conversation no longer holds its tree while the host lives", async () => {
	const memory = createTreeMemory(join(root, "records"));
	const path = join(root, "tree");
	mkdirSync(path);
	await withSession("a", () =>
		memory.rememberHeldByUs(
			{
				path,
				identity: { key: "only-a", shareable: false },
				providerId: "git",
			},
			facts,
		),
	);

	await close("a", "test");

	expect(await memory.heldNow(facts)).toEqual([]);
});

it("finishes a stopped removal whose only joiners are its own conversation, and refuses one another joined", async () => {
	// In a host every conversation shares its process, and one resumed
	// after a restart is named again under a new one: read as joiners, the
	// marking conversation's own names would keep its removal unfinished.
	const memory = createTreeMemory(join(root, "records"));
	const holder = { ...OWNER, session: "a", host: "test-host" };
	const resumed = { pid: 456, startedAt: OWNER.startedAt, session: "a" };
	const stoppedAt = (key: string, joiner?: typeof holder): HeldTree => {
		const path = join(root, key);
		mkdirSync(path);
		const tree: HeldTree = {
			path,
			identity: { key, shareable: true },
			providerId: "git",
			owners: [
				holder,
				{ ...resumed, host: "test-host" },
				...(joiner ? [joiner] : []),
			],
			going: { at: Date.now(), by: OWNER, holder },
		};
		memory.remember(tree);
		return tree;
	};
	const own = stoppedAt("own");
	const joined = stoppedAt("joined", {
		...OWNER,
		session: "b",
		host: "test-host",
	});
	const released: string[] = [];
	const release = (tree: HeldTree) => async () => {
		released.push(tree.path);
		rmSync(tree.path, { recursive: true, force: true });
	};

	await withSession("b", () => memory.finishGoing(own, release(own), facts));
	await expect(
		withSession("b", () => memory.finishGoing(joined, release(joined), facts)),
		"the removal another conversation joined",
	).rejects.toThrow(TreeInUse);

	expect(released, "what was released").toEqual([own.path]);
	expect(
		memory.recall().map((one) => one.identity.key),
		"the records left",
	).toEqual(["joined"]);
});
