/**
 * A broker counts its own process's asks of each tree, so whatever
 * gives a tree back by itself can tell whether another road of the
 * session took the tree up meanwhile.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAskCount } from "../../../lib/core/work/asks.ts";
import {
	createTreeBroker,
	type TreeProvider,
} from "../../../lib/core/work/broker.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import type { TreeRequest } from "../../../lib/core/work/tree.ts";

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

describe("a count of asks", () => {
	it("starts at nothing for a tree nothing asked for", () => {
		expect(createAskCount().of("/a")).toEqual({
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
		expect(broker.asks(dir)).toEqual({ answered: 0, cut: false, underWay: 0 });
	});
});
