/**
 * Home's mark as a room's node says it: what an answer reads as, the
 * machine's word it stands for, and the asking, against a stand-in
 * node on a real socket.
 */

import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	askHomeMark,
	type HomeMark,
	homeMarkSaid,
	watchHomeMark,
	wordOfHome,
} from "../../../../lib/internal/away/home-mark.ts";
import { quietFor, until } from "../../../support/until.ts";
import { dir, node, useStandInNode } from "../../../support/worker-node.ts";

/** The node's answer holding `mark`, as it says one. */
const answer = (mark: unknown): string =>
	JSON.stringify({ Ok: { HereMark: mark } });

const WRITTEN = Date.parse("2026-12-10T03:00:00.000Z");

describe("what a node's answer says of home's mark", () => {
	it("reads the mark and when home wrote it, and leaves when it was heard", () => {
		expect(
			homeMarkSaid({
				Ok: { HereMark: { mark: "away", written: WRITTEN, heard: 7 } },
			}),
		).toEqual({ mark: "away", written: WRITTEN });
		expect(
			homeMarkSaid({ Ok: { HereMark: { mark: "here", written: WRITTEN } } }),
		).toEqual({ mark: "here", written: WRITTEN });
	});

	it("reads null where the node has heard no mark", () => {
		expect(homeMarkSaid({ Ok: { HereMark: null } })).toBe(null);
	});

	it("reads nothing in a refusal, or an answer to another ask", () => {
		expect(homeMarkSaid({ Err: "not an ask of the worker socket" })).toBe(
			undefined,
		);
		expect(homeMarkSaid({ Ok: "Present" })).toBe(undefined);
		expect(homeMarkSaid({ Ok: {} })).toBe(undefined);
		expect(homeMarkSaid("HereMark")).toBe(undefined);
		expect(homeMarkSaid(null)).toBe(undefined);
	});

	it("reads nothing in a word it doesn't know, or a time that is none", () => {
		const said = (mark: unknown) => homeMarkSaid({ Ok: { HereMark: mark } });

		expect(said({ mark: "asleep", written: WRITTEN })).toBe(undefined);
		expect(said({ mark: "away" })).toBe(undefined);
		expect(said({ mark: "away", written: "1796871600000" })).toBe(undefined);
		expect(said({ mark: "away", written: 8.7e15 })).toBe(undefined);
		expect(said("away")).toBe(undefined);
	});
});

describe("home's mark as a machine's word", () => {
	it("is an absence begun when the mark was written, naming no goal", () => {
		expect(wordOfHome({ mark: "away", written: WRITTEN })).toEqual({
			at: "2026-12-10T03:00:00.000Z",
			away: { since: "2026-12-10T03:00:00.000Z" },
		});
	});

	it("is the person here as of when the mark was written", () => {
		expect(wordOfHome({ mark: "here", written: WRITTEN })).toEqual({
			at: "2026-12-10T03:00:00.000Z",
		});
	});
});

describe("a room's session asking its node for home's mark", () => {
	useStandInNode();
	afterEach(() => vi.unstubAllEnvs());
	const socket = () => join(dir, "worker.sock");
	/** How far apart the asks of a watch started here fall. */
	const EVERY_MS = 20;

	/** Watch the stand-in node, keeping what is told. */
	function watching(): { told: (HomeMark | null)[]; stop: () => void } {
		const told: (HomeMark | null)[] = [];
		const stop = watchHomeMark((mark) => told.push(mark), {
			socket: socket(),
			everyMs: EVERY_MS,
			withinMs: 1_000,
		});
		return { told, stop };
	}

	it("answers one ask with the mark the node holds now", async () => {
		const heard = await node(() => [
			answer({ mark: "here", written: WRITTEN }),
		]);

		expect(await askHomeMark({ socket: socket(), withinMs: 1_000 })).toEqual({
			mark: "here",
			written: WRITTEN,
		});
		expect(heard.connections[0]?.said).toEqual(["HereMark"]);
	});

	it("answers one ask with null where the node holds none", async () => {
		await node(() => [answer(null)]);

		expect(await askHomeMark({ socket: socket(), withinMs: 1_000 })).toBe(null);
	});

	it("answers one ask with nothing where the node can't be asked or doesn't read", async () => {
		const unasked = await askHomeMark({ socket: socket(), withinMs: 1_000 });
		await node(() => ["{ not"]);
		const unread = await askHomeMark({ socket: socket(), withinMs: 1_000 });
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);

		expect(unasked, "no node listens").toBe(undefined);
		expect(unread, "an answer that doesn't read").toBe(undefined);
		expect(await askHomeMark(), "the machine names no node").toBe(undefined);
	});

	it("answers one ask with nothing where the node refuses, says a mark that doesn't read, or never answers", async () => {
		const answers = [
			JSON.stringify({ Err: "no such ask" }),
			answer({ mark: "asleep", written: WRITTEN }),
		];
		await node(() => answers.splice(0, 1));
		const refused = await askHomeMark({ socket: socket(), withinMs: 1_000 });
		const unknown = await askHomeMark({ socket: socket(), withinMs: 1_000 });
		const began = Date.now();

		const silent = await askHomeMark({ socket: socket(), withinMs: 50 });

		expect(refused, "a node that refuses the ask").toBe(undefined);
		expect(unknown, "a mark that is neither word").toBe(undefined);
		expect(silent, "a node that never answers").toBe(undefined);
		expect(Date.now() - began, "the ask outlasted its time").toBeLessThan(
			1_000,
		);
	});

	it("asks at once, by the bare word, and tells the mark it hears", async () => {
		const heard = await node(() => [
			answer({ mark: "away", written: WRITTEN }),
		]);
		const { told, stop } = watching();
		try {
			await until("the first answer", () => told.length > 0);

			expect(told[0]).toEqual({ mark: "away", written: WRITTEN });
			expect(heard.connections[0]?.said).toEqual(["HereMark"]);
		} finally {
			stop();
		}
	});

	it("tells that the node holds none", async () => {
		await node(() => [answer(null)]);
		const { told, stop } = watching();
		try {
			await until("the first answer", () => told.length > 0);

			expect(told[0]).toBe(null);
		} finally {
			stop();
		}
	});

	it("asks again and again, so a mark that changes at home is heard", async () => {
		const marks = ["here", "here", "away"];
		await node(() => [
			answer({ mark: marks.shift() ?? "away", written: WRITTEN }),
		]);
		const { told, stop } = watching();
		try {
			await until("the mark to change", () =>
				told.some((mark) => mark?.mark === "away"),
			);

			expect(told[0]?.mark).toBe("here");
		} finally {
			stop();
		}
	});

	it("tells nothing of a node that refuses the ask or says what doesn't read", async () => {
		const answers = ['{"Err":"not an ask of the worker socket"}', "{ not"];
		const heard = await node(() => [answers.shift() ?? answer(null)]);
		const { told, stop } = watching();
		try {
			await until("the third answer", () => told.length > 0);

			expect(told, "only the answer that read was told").toEqual([null]);
			expect(heard.connections.length).toBeGreaterThanOrEqual(3);
		} finally {
			stop();
		}
	});

	it("tells nothing where no node listens, and goes on asking", async () => {
		const { told, stop } = watching();
		try {
			await quietFor(EVERY_MS);
			const before = [...told];
			await node(() => [answer(null)]);
			await until("an answer once a node listens", () => told.length > 0);

			expect(before, "nothing was guessed").toEqual([]);
		} finally {
			stop();
		}
	});

	it("asks nothing where the machine names no node", async () => {
		// A run of these tests on a machine that names one would ask it.
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
		const heard = await node(() => [answer(null)]);
		const told: unknown[] = [];

		const stop = watchHomeMark((mark) => told.push(mark), {
			everyMs: EVERY_MS,
		});
		await quietFor(EVERY_MS);
		stop();

		expect(heard.connections).toEqual([]);
		expect(told).toEqual([]);
	});

	it("asks and tells no more once stopped", async () => {
		const heard = await node(() => [answer(null)]);
		const { told, stop } = watching();
		await until("the first answer", () => told.length > 0);

		stop();
		const asked = heard.connections.length;
		const said = told.length;
		await quietFor(EVERY_MS);

		expect(heard.connections.length).toBe(asked);
		expect(told.length).toBe(said);
	});

	it("leaves one ask to finish before the next, of a node slow to answer", async () => {
		const heard = await node(() => []);
		const { stop } = watching();
		try {
			await quietFor(EVERY_MS);

			expect(heard.connections.length, "one connection waits").toBe(1);
		} finally {
			stop();
		}
	});

	it("goes on asking after an answer its hearer threw at", async () => {
		await node(() => [answer(null)]);
		let told = 0;
		const stop = watchHomeMark(
			() => {
				told += 1;
				if (told === 1) throw new Error("a context a reload replaced");
			},
			{ socket: socket(), everyMs: EVERY_MS, withinMs: 1_000 },
		);
		try {
			await until("a second telling", () => told > 1);
		} finally {
			stop();
		}

		expect(told).toBeGreaterThan(1);
	});
});
