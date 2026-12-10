/**
 * A session counts its own asks of each tree, so whatever gives a
 * tree back by itself can tell whether another road of the session
 * took the tree up meanwhile, and the tree is judged and marked
 * leaving in one step, so no ask is handed one on its way out.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAskCount, emptyAskTally } from "../../../lib/core/work/asks.ts";
import {
	createTreeBroker,
	type TreeBroker,
	type TreeProvider,
} from "../../../lib/core/work/broker.ts";
import {
	createTreeMemory,
	type TreeMemory,
} from "../../../lib/core/work/memory.ts";
import type { TreeRequest } from "../../../lib/core/work/tree.ts";
import { until } from "../../support/until.ts";

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "broker-asks-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** A snapshot of one repository at `commit`. */
function snapshot(commit = "a".repeat(40)): TreeRequest {
	return {
		intent: "snapshot",
		repo: { key: "github:someone/something" },
		purpose: "review",
		commit,
	};
}

/** A provider whose every tree is one folder, and whose cuts wait on `gate`. */
function provider(gate?: Promise<void>): TreeProvider {
	return {
		id: "fake",
		specificity: 0,
		appliesTo: () => true,
		async ensure() {
			await gate;
			return { path: dir };
		},
		async release() {},
	};
}

/** Something to wait on, and what lets it go. */
function gated(): { readonly gate: Promise<void>; open(): void } {
	let open: () => void = () => {};
	const gate = new Promise<void>((resolve) => {
		open = resolve;
	});
	return { gate, open };
}

/** A provider that says what it was asked, and whose removals wait on `gate`. */
function telling(gate?: Promise<void>): TreeProvider & {
	readonly said: string[];
} {
	const said: string[] = [];
	return {
		said,
		id: "fake",
		specificity: 0,
		appliesTo: () => true,
		async ensure() {
			said.push("cut");
			return { path: dir };
		},
		async release() {
			said.push("removing");
			await gate;
			said.push("removed");
		},
	};
}

/** The records a session's brokers share, as each process of it would. */
function records(): TreeMemory {
	return createTreeMemory(join(dir, "records"));
}

/** What the rounds made of `path` if one ask of theirs cut it, by `broker`'s count. */
function oneAsk(broker: TreeBroker, path: string) {
	return { life: broker.asks(path).life, asks: 1 };
}

describe("a count of asks", () => {
	it("starts at nothing for a tree nothing asked for", () => {
		expect(createAskCount().of("/a")).toEqual({
			life: 0,
			answered: 0,
			cut: false,
			underWay: 0,
		});
	});

	it("counts each answer, and keeps that one of them cut the tree", () => {
		const count = createAskCount();
		count.answered("/a", true);
		count.answered("/a", false);
		count.answered("/b", false);
		expect(count.of("/a")).toMatchObject({ answered: 2, cut: true });
		expect(count.of("/b")).toMatchObject({ answered: 1, cut: false });
	});

	it("starts again for a tree given back", () => {
		const count = createAskCount();
		count.answered("/a", true);
		count.forget("/a");
		expect(count.of("/a")).toMatchObject({ answered: 0, cut: false });
	});

	it("numbers each cutting of a tree, and no two alike", () => {
		const count = createAskCount();
		count.answered("/a", true);
		const first = count.of("/a").life;
		count.answered("/a", false);
		const same = count.of("/a").life;
		count.forget("/a");
		count.answered("/a", true);
		count.answered("/b", true);

		expect(first).toBeGreaterThan(0);
		expect(same).toBe(first);
		expect(count.of("/a").life).not.toBe(first);
		expect(count.of("/b").life).not.toBe(count.of("/a").life);
	});

	it("lets a tree leave where an ask cut it and its asker made every ask", () => {
		const count = createAskCount();
		count.answered("/a", true);
		count.answered("/a", false);
		const { life } = count.of("/a");

		expect(count.leave("/a", { life, asks: 2 }), "it may leave").toBe(true);
	});

	it("keeps a tree that answered an ask its asker didn't make", () => {
		const count = createAskCount();
		count.answered("/a", true);
		count.answered("/a", false);
		const { life } = count.of("/a");

		expect(count.leave("/a", { life, asks: 1 }), "it stays").toBe(false);
	});

	it("keeps a tree no ask cut, and one nothing was asked of", () => {
		const count = createAskCount();
		count.answered("/a", false);
		const { life } = count.of("/a");

		expect(count.leave("/a", { life, asks: 1 }), "one taken up").toBe(false);
		expect(count.leave("/b", { life: 0, asks: 0 }), "one unasked").toBe(false);
	});

	it("keeps a tree cut again since its asker counted it", () => {
		const count = createAskCount();
		count.answered("/a", true);
		const { life } = count.of("/a");
		count.forget("/a");
		count.answered("/a", true);

		expect(count.leave("/a", { life, asks: 1 }), "it stays").toBe(false);
	});

	it("keeps a tree while any ask is under way", () => {
		const count = createAskCount();
		count.answered("/a", true);
		const { life } = count.of("/a");
		count.begun();
		const during = count.leave("/a", { life, asks: 1 });
		count.ended();

		expect(during, "kept under the ask").toBe(false);
		expect(count.leave("/a", { life, asks: 1 }), "let go after it").toBe(true);
	});

	it("says a tree is leaving from the judgement until it has left", async () => {
		const count = createAskCount();
		count.answered("/a", true);
		const by = { life: count.of("/a").life, asks: 1 };
		const before = count.leaving("/a");
		const let1 = count.leave("/a", by);
		const going = count.leaving("/a");
		const twice = count.leave("/a", by);
		count.left("/a");
		await going;

		expect(before).toBeUndefined();
		expect(let1, "it was let go").toBe(true);
		expect(going).toBeInstanceOf(Promise);
		expect(twice, "one leaving already is let go once").toBe(false);
		expect(count.leaving("/a")).toBeUndefined();
	});

	it("counts into the tally it is given, so two counts of it agree", () => {
		const tally = emptyAskTally();
		const older = createAskCount(tally);
		const newer = createAskCount(tally);
		older.answered("/a", true);
		newer.answered("/a", false);
		newer.begun();

		expect(older.of("/a")).toMatchObject({ answered: 2, cut: true });
		expect(older.of("/a").underWay).toBe(1);
	});

	it("says how many asks are under way, whatever tree they are for", () => {
		const count = createAskCount();
		count.begun();
		count.begun();
		count.ended();
		expect(count.of("/a").underWay).toBe(1);
	});
});

describe("a broker's count of its own asks", () => {
	it("says a tree it cut was cut by one ask", async () => {
		const broker = createTreeBroker([provider()]);
		const held = await broker.ensure(snapshot());
		expect(broker.asks(held.path)).toEqual({
			life: expect.any(Number),
			answered: 1,
			cut: true,
			underWay: 0,
		});
	});

	it("counts the ask that found the tree held already", async () => {
		const broker = createTreeBroker([provider()]);
		const held = await broker.ensure(snapshot());
		await broker.ensure(snapshot());
		expect(broker.asks(held.path)).toMatchObject({ answered: 2, cut: true });
	});

	it("counts a dated use by path, and no undated one", async () => {
		const broker = createTreeBroker([provider()]);
		const held = await broker.ensure(snapshot());
		await broker.used(held, { asked: false });
		expect(broker.asks(held.path).answered).toBe(1);
		await broker.used(held);
		expect(broker.asks(held.path).answered).toBe(2);
	});

	it("says a tree taken up from a record was cut by no ask of its own", async () => {
		const first = createTreeBroker({
			providers: [provider()],
			memory: createTreeMemory(join(dir, "records")),
		});
		await first.ensure(snapshot());
		const second = createTreeBroker({
			providers: [provider()],
			memory: createTreeMemory(join(dir, "records")),
		});
		const held = await second.ensure(snapshot());
		expect(second.asks(held.path)).toMatchObject({ answered: 1, cut: false });
	});

	it("starts again once the tree is given back", async () => {
		const broker = createTreeBroker([provider()]);
		const held = await broker.ensure(snapshot());
		await broker.ensure(snapshot());
		await broker.release(held);
		expect(broker.asks(held.path)).toMatchObject({ answered: 0, cut: false });
		const again = await broker.ensure(snapshot());
		expect(broker.asks(again.path)).toMatchObject({ answered: 1, cut: true });
	});

	it("says an ask is under way while its provider cuts, and one waiting its turn", async () => {
		let cut: () => void = () => {};
		const gate = new Promise<void>((resolve) => {
			cut = resolve;
		});
		const broker = createTreeBroker([provider(gate)]);
		const first = broker.ensure(snapshot());
		const second = broker.ensure(snapshot());
		expect(broker.asks(dir).underWay).toBe(2);
		cut();
		await Promise.all([first, second]);
		expect(broker.asks(dir)).toMatchObject({ answered: 2, underWay: 0 });
	});

	it("counts an ask that failed as under way no longer", async () => {
		const broker = createTreeBroker([
			{
				...provider(),
				async ensure() {
					throw new Error("no room");
				},
			},
		]);
		await expect(broker.ensure(snapshot())).rejects.toThrow("no room");
		expect(broker.asks(dir)).toMatchObject({
			answered: 0,
			cut: false,
			underWay: 0,
		});
	});

	it("says a tree handed back where one stood under another key was cut by no ask", async () => {
		const earlier = createTreeBroker({
			providers: [provider()],
			memory: records(),
		});
		await earlier.ensure(snapshot("a".repeat(40)));
		const broker = createTreeBroker({
			providers: [provider()],
			memory: records(),
		});

		const held = await broker.ensure(snapshot("b".repeat(40)));

		expect(broker.asks(held.path)).toMatchObject({ answered: 1, cut: false });
	});

	it("counts through the one count two brokers of a session are given", async () => {
		const count = createAskCount();
		const older = createTreeBroker({
			providers: [provider()],
			memory: records(),
			count,
		});
		const held = await older.ensure(snapshot());
		const newer = createTreeBroker({
			providers: [provider()],
			memory: records(),
			count,
		});
		await newer.ensure(snapshot());

		expect(older.asks(held.path)).toMatchObject({ answered: 2, cut: true });
	});
});

describe.each([
	["with no records", () => undefined],
	["with its records", records],
])("a tree given back by itself, by a broker %s", (_name, memory) => {
	/** A broker over `providers`, with this case's records. */
	function brokerOf(by: TreeProvider, extra = {}): TreeBroker {
		const kept = memory();
		return createTreeBroker({
			providers: [by],
			...(kept === undefined ? {} : { memory: kept }),
			...extra,
		});
	}

	it("goes where the asks it answered were its asker's alone", async () => {
		const by = telling();
		const broker = brokerOf(by);
		const held = await broker.ensure(snapshot());

		const outcome = await broker.releaseIfOnly(
			held.path,
			oneAsk(broker, held.path),
		);

		expect(outcome).toEqual({ kind: "released" });
		expect(by.said).toEqual(["cut", "removing", "removed"]);
		expect(broker.held()).toEqual([]);
	});

	it("stays where it answered an ask more than its asker made", async () => {
		const by = telling();
		const broker = brokerOf(by);
		const held = await broker.ensure(snapshot());
		const made = oneAsk(broker, held.path);
		await broker.ensure(snapshot());

		expect(await broker.releaseIfOnly(held.path, made)).toBeUndefined();
		expect(by.said).not.toContain("removing");
	});

	it("stays where it went and was cut again since its asker counted it", async () => {
		const by = telling();
		const broker = brokerOf(by);
		const held = await broker.ensure(snapshot());
		const made = oneAsk(broker, held.path);
		await broker.release(held);
		await broker.ensure(snapshot());

		expect(await broker.releaseIfOnly(held.path, made)).toBeUndefined();
		expect(by.said).toEqual(["cut", "removing", "removed", "cut"]);
	});

	it("stays where nothing holds it", async () => {
		const broker = brokerOf(telling());

		expect(
			await broker.releaseIfOnly(dir, { life: 0, asks: 0 }),
		).toBeUndefined();
	});

	it("has an ask made as it goes wait, and cut it afresh", async () => {
		const removal = gated();
		const by = telling(removal.gate);
		const broker = brokerOf(by);
		const held = await broker.ensure(snapshot());

		const giving = broker.releaseIfOnly(held.path, oneAsk(broker, held.path));
		const asking = broker.ensure(snapshot());
		await until("the removal began", () => by.said.includes("removing"));
		const during = [...by.said];
		removal.open();
		await giving;
		const again = await asking;

		expect(during, "nothing was cut while it went").toEqual([
			"cut",
			"removing",
		]);
		expect(by.said).toEqual(["cut", "removing", "removed", "cut"]);
		expect(broker.asks(again.path)).toMatchObject({ answered: 1, cut: true });
	});

	it("has a use by path made as it goes wait, and says the tree went", async () => {
		const removal = gated();
		const by = telling(removal.gate);
		const broker = brokerOf(by);
		const held = await broker.ensure(snapshot());

		const giving = broker.releaseIfOnly(held.path, oneAsk(broker, held.path));
		const using = broker.used(held);
		await until("the removal began", () => by.said.includes("removing"));
		removal.open();
		await giving;

		expect(await using, "the tree it was sent to went").toBe(false);
		expect(broker.held()).toEqual([]);
	});

	it("goes on being held where its removal failed, and an ask made meanwhile takes it up", async () => {
		const broker = brokerOf({
			...provider(),
			async release() {
				throw new Error("the provider is busy");
			},
		});
		const held = await broker.ensure(snapshot());

		const giving = broker.releaseIfOnly(held.path, oneAsk(broker, held.path));
		const asking = broker.ensure(snapshot());

		await expect(giving).rejects.toThrow("the provider is busy");
		expect((await asking).path).toBe(held.path);
		expect(broker.asks(held.path)).toMatchObject({ answered: 2, cut: true });
	});

	it("stays where the asker's count is another broker's of the session", async () => {
		const count = createAskCount();
		const by = telling();
		const older = brokerOf(by, { count });
		const held = await older.ensure(snapshot());
		const made = oneAsk(older, held.path);
		const newer = brokerOf(by, { count });
		await newer.ensure(snapshot());

		expect(await older.releaseIfOnly(held.path, made)).toBeUndefined();
		expect(by.said).not.toContain("removing");
	});
});

describe("a count the session's asks are no longer made to", () => {
	it("lets no tree leave, since it can't see who took one up since", () => {
		let stands = true;
		const count = createAskCount(emptyAskTally(), () => stands);
		count.answered("/a", true);
		const { life } = count.of("/a");

		stands = false;
		const letGo = count.leave("/a", { life, asks: 1 });
		stands = true;
		const standing = count.leave("/a", { life, asks: 1 });

		expect(letGo, "once let go, it stays").toBe(false);
		expect(standing, "while it stands, it may leave").toBe(true);
	});
});

describe("a tree a use by path is under way for", () => {
	it("stays, though the use is counted only once its record is written", async () => {
		const writing = gated();
		const memory = records();
		const by = telling();
		const broker = createTreeBroker({ providers: [by], memory });
		const held = await broker.ensure(snapshot());
		const made = oneAsk(broker, held.path);
		const remember = memory.rememberHeldByUs.bind(memory);
		memory.rememberHeldByUs = async (...said) => {
			await writing.gate;
			return remember(...said);
		};

		const using = broker.used(held);
		const outcome = await broker.releaseIfOnly(held.path, made);
		writing.open();

		expect(outcome, "kept under the use").toBeUndefined();
		expect(await using, "the use found it standing").toBe(true);
		expect(by.said).toEqual(["cut"]);
		expect(broker.asks(held.path)).toMatchObject({ answered: 2 });
	});
});
