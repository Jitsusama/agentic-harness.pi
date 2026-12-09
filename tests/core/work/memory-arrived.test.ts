/**
 * What a record says of how its tree arrived is the disk's as read
 * under the record's lock, whoever writes the record: a session that
 * takes the tree up from a copy it read earlier writes no older word
 * back, and the one writer of that word changes it there.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcessFacts } from "../../../lib/core/process/index.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";

/**
 * The order a folder's names are listed in, where a test sets one: a
 * disk lists its files in no order a test can rest on, and which of a
 * folder's records is read first decides what an unfixed writer took.
 */
const listing = vi.hoisted(
	(): { order?: (names: string[]) => string[] } => ({}),
);
vi.mock("node:fs", async (importOriginal) => {
	const fs = await importOriginal<typeof import("node:fs")>();
	return {
		...fs,
		readdirSync: ((path: string, options?: never) => {
			const found: unknown[] = fs.readdirSync(path, options);
			const names = found.filter((one) => typeof one === "string");
			return listing.order === undefined || names.length !== found.length
				? found
				: listing.order(names);
		}) as unknown as typeof fs.readdirSync,
	};
});

/** Lists the record filed under `key` before every other, or after. */
const listed = (key: string, first: boolean) => (names: string[]) => {
	const own = names.filter((name) => name.startsWith(`${key}.`));
	const rest = names.filter((name) => !name.startsWith(`${key}.`));
	return first ? [...own, ...rest] : [...rest, ...own];
};

/** Each place a tree's own record may be listed among its twins'. */
const ORDERS = [
	["before its twins", true],
	["after its twins", false],
] as const;

let root: string;
let cut: string;

/** This process, as one the machine says the start of. */
const KNOWN: ProcessFacts = {
	alive: (pid) => pid === process.pid,
	startedAt: async (pid) => (pid === process.pid ? 5000 : undefined),
};

/** This process, as one the machine won't say the start of. */
const UNKNOWN: ProcessFacts = {
	alive: (pid) => pid === process.pid,
	startedAt: async () => undefined,
};

/** Each way a holder is written down: with a process to name, and with none. */
const HOLDERS = [
	["a process it can name", KNOWN],
	["no process it can name", UNKNOWN],
] as const;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "work-memory-arrived-"));
	cut = join(root, "cut");
});

afterEach(() => {
	listing.order = undefined;
	rmSync(root, { recursive: true, force: true });
});

/** A tree on disk under `key`, as whoever put it in place filed it. */
function placed(key: string, more: Partial<HeldTree> = {}): HeldTree {
	const path = join(root, key);
	mkdirSync(path, { recursive: true });
	return {
		identity: { key, shareable: false },
		path,
		providerId: "carried",
		...more,
	};
}

/** What the record under `key` says of how its tree arrived. */
function arrivedOf(key: string): unknown {
	return createTreeMemory(cut)
		.recall()
		.find((tree) => tree.identity.key === key)?.arrived;
}

describe.each(HOLDERS)(
	"a record's word of how its tree arrived, written with %s",
	(_how, facts) => {
		it("stays the disk's where a session takes the tree up from a copy read before it changed", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
			memory.remember(placed("app", { arrived: { carries: ["first"] } }));
			const [read] = memory.recall();
			if (read === undefined) throw new Error("no record was read");
			memory.remember({ ...read, arrived: { carries: ["first", "second"] } });

			await memory.rememberHeldByUs(read, facts);

			expect(arrivedOf("app")).toEqual({ carries: ["first", "second"] });
		});

		it("stays the disk's where the tree is only named, not asked for", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
			memory.remember(placed("app", { arrived: { carries: ["first"] } }));
			const [read] = memory.recall();
			if (read === undefined) throw new Error("no record was read");
			memory.remember({ ...read, arrived: { carries: ["first", "second"] } });

			await memory.rememberHeldByUs(read, facts, { asked: false });

			expect(arrivedOf("app")).toEqual({ carries: ["first", "second"] });
		});

		// A tree only named is written where its key has no record of its
		// own, which is the one write a naming makes with no process to name.
		it("is the copy's, never a twin's, where a tree only named has no record under its own key", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
			const tree = placed("app", { arrived: { carries: ["first"] } });
			for (const key of ["a-twin", "z-twin"]) {
				memory.remember({
					...tree,
					identity: { key, shareable: false },
					arrived: { carries: ["the twin's"] },
				});
			}

			await memory.rememberHeldByUs(tree, facts, { asked: false });

			expect(arrivedOf("app")).toEqual({ carries: ["first"] });
		});

		it("is none where the disk's record says none, whatever the copy handed over says", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
			const tree = placed("app");
			memory.remember(tree);

			await memory.rememberHeldByUs(
				{ ...tree, arrived: { carries: ["made up"] } },
				facts,
			);

			expect(arrivedOf("app")).toBeUndefined();
		});

		it("is the copy's where no record of the tree stands yet", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });

			await memory.rememberHeldByUs(
				placed("app", { arrived: { carries: ["first"] } }),
				facts,
			);

			expect(arrivedOf("app")).toEqual({ carries: ["first"] });
		});

		it("is what its writer makes of the disk's, handed what the record says under the lock", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
			memory.remember(placed("app", { arrived: { carries: ["first"] } }));
			const [read] = memory.recall();
			if (read === undefined) throw new Error("no record was read");
			memory.remember({ ...read, arrived: { carries: ["first", "second"] } });
			const handed: unknown[] = [];

			await memory.rememberHeldByUs(read, facts, {
				arrived: (was) => {
					handed.push(was);
					return { carries: ["first", "second", "third"] };
				},
			});

			expect(handed, "what its writer was handed").toEqual([
				{ carries: ["first", "second"] },
			]);
			expect(arrivedOf("app")).toEqual({
				carries: ["first", "second", "third"],
			});
		});

		it("hands its writer nothing where no record stands, and writes none where it answers none", async () => {
			const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
			const handed: unknown[] = [];

			await memory.rememberHeldByUs(
				placed("app", { arrived: { carries: ["made up"] } }),
				facts,
				{
					arrived: (was) => {
						handed.push(was);
						return undefined;
					},
				},
			);

			expect(handed).toEqual([undefined]);
			expect(arrivedOf("app")).toBeUndefined();
			expect(
				createTreeMemory(cut).recall()[0]?.sessions,
				"the record is written all the same",
			).toEqual(["s-one"]);
		});

		it.each(ORDERS)(
			"is its own record's, never a twin's filed under another key, listed %s",
			async (_, first) => {
				const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
				const tree = placed("app");
				for (const key of ["a-twin", "z-twin"]) {
					memory.remember({
						...tree,
						identity: { key, shareable: false },
						arrived: { carries: ["the twin's"] },
					});
				}
				memory.remember(tree);
				listing.order = listed("app", first);

				await createTreeMemory(cut, {
					sessions: () => ["s-one"],
				}).rememberHeldByUs(tree, facts);

				listing.order = undefined;
				expect(arrivedOf("app"), "its own").toBeUndefined();
				for (const key of ["a-twin", "z-twin"]) {
					expect(arrivedOf(key), "the twin's").toEqual({
						carries: ["the twin's"],
					});
				}
			},
		);
	},
);

// A record written with no process to name is the carry's, which
// names its session and no process: a twin's holders written onto it
// would stay there once the twin is gone, and nothing takes a session
// off a carry's record.
it.each(ORDERS)(
	"keeps its own record's holders, never a twin's, where it is written with no process it can name, listed %s",
	async (_, first) => {
		const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
		const tree = placed("app");
		for (const key of ["a-twin", "z-twin"]) {
			memory.remember({
				...tree,
				identity: { key, shareable: false },
				owners: [{ pid: 1, startedAt: 1 }],
				sessions: ["s-twin"],
			});
		}
		memory.remember({ ...tree, sessions: ["s-own"] });
		listing.order = listed("app", first);

		await createTreeMemory(cut, {
			sessions: () => ["s-one"],
		}).rememberHeldByUs(tree, UNKNOWN);

		listing.order = undefined;
		const own = createTreeMemory(cut)
			.recall()
			.find((one) => one.identity.key === "app");
		expect(own?.sessions).toEqual(["s-own", "s-one"]);
		expect(own?.owners, "no twin's processes").toBeUndefined();
	},
);

// A record that names no process reads as one nobody can be shown to
// have left, which is held. Given a twin's, all of them ended, it
// would read as ended while the session that can't say when it
// started works in the tree.
it("takes no twin's holders for a key with no record of its own, where it is written with no process it can name", async () => {
	const memory = createTreeMemory(cut, { sessions: () => ["s-one"] });
	const tree = placed("app");
	memory.remember({
		...tree,
		identity: { key: "a-twin", shareable: false },
		owners: [{ pid: 1, startedAt: 1 }],
		sessions: ["s-twin"],
	});

	await memory.rememberHeldByUs(tree, UNKNOWN);

	const own = createTreeMemory(cut)
		.recall()
		.find((one) => one.identity.key === "app");
	expect(own?.sessions, "its own session alone").toEqual(["s-one"]);
	expect(own?.owners, "no twin's processes").toBeUndefined();
});

// Who holds a tree is its record's as read under the lock. A copy
// read before may name a session or a process taken off since:
// written back, the fence and a carry would read it as holding on.
it("writes back no holder its own record names no more, from a copy read before they went, where it is written with no process it can name", async () => {
	const memory = createTreeMemory(cut);
	const tree = placed("app");
	memory.remember(tree);

	await memory.rememberHeldByUs(
		{ ...tree, sessions: ["s-gone"], owners: [{ pid: 1, startedAt: 1 }] },
		UNKNOWN,
	);

	const own = createTreeMemory(cut)
		.recall()
		.find((one) => one.identity.key === "app");
	expect(own, "the record stands").toBeDefined();
	expect(own?.sessions, "no session").toBeUndefined();
	expect(own?.owners, "no process").toBeUndefined();
});
