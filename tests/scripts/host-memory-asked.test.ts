/** A heap snapshot asked of a host, and the summary or failure it reads back. */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type HeapSummary,
	SUM_LIMIT_MS,
	writeSumFailure,
	writeSummary,
} from "../../host/service/heap-summary.ts";
import {
	describeSummary,
	SNAPSHOT_ASKER,
	SNAPSHOT_WAIT_MS,
	SNAPSHOT_WRITE_MS,
	snapshotAt,
} from "../../scripts/host-memory.ts";

const MIB = 1024 * 1024;
/** Long enough to ask, short enough that a summary never coming is quick to see. */
const SHORT_WAIT_MS = 400;
const POLL_MS = 50;
/** A summary, its last name holding a control character. */
const FIGURES: HeapSummary = {
	nodes: 30_000,
	selfSize: 2 * MIB,
	byType: [
		{ type: "object", count: 20_000, selfSize: 1.5 * MIB },
		{ type: "string", count: 10_000, selfSize: 0.5 * MIB },
	],
	byTypeAndName: [
		{ type: "object", name: "MarkedThing", count: 1000, selfSize: MIB },
		{ type: "string", count: 10_000, selfSize: 0.5 * MIB },
		{
			type: "object",
			name: "Obj\u001bect",
			count: 19_000,
			selfSize: 0.5 * MIB,
		},
	],
	largeStrings: { atLeast: 64 * 1024, count: 1, selfSize: 100 * 1024 },
};
const ONE = "01a1cf4a-a681-7237-bce7-2ce6dbc70547";

describe("a heap snapshot, asked", () => {
	const WAIT_MS = 5000;
	let dir: string;
	let server: Server | undefined;
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "host-memory-snapshot-"));
	});
	afterEach(async () => {
		server?.close();
		server = undefined;
		await rm(dir, { recursive: true, force: true });
	});

	/**
	 * A host on a socket that answers each request as `answer` says,
	 * keeping every request it was sent.
	 */
	async function hostAnswering(
		answer: (request: Record<string, unknown>) => unknown,
	): Promise<{ socket: string; asked: Record<string, unknown>[] }> {
		const socket = join(dir, "host.sock");
		const asked: Record<string, unknown>[] = [];
		server = createServer((connection) => {
			let held = "";
			connection.on("data", (chunk: Buffer) => {
				held += chunk.toString("utf8");
				const lf = held.indexOf("\n");
				if (lf === -1) return;
				const request = JSON.parse(held.slice(0, lf));
				asked.push(request);
				connection.end(`${JSON.stringify(answer(request))}\n`);
			});
		});
		const listening = server;
		await new Promise<void>((resolve) => listening.listen(socket, resolve));
		return { socket, asked };
	}

	const written = (request: Record<string, unknown>) => ({
		v: 1,
		id: request.id,
		ok: true,
		result: {
			sessionId: ONE,
			file: "/state/heap-snapshots/one.heapsnapshot",
			bytes: MIB,
			tookMs: 40,
		},
	});

	it("names this script as who asks, for the host's journal", async () => {
		const host = await hostAnswering(written);

		const said = await snapshotAt(host.socket, ONE, { waitMs: WAIT_MS });

		expect(said).toEqual({
			lines: [
				`${ONE}: a heap snapshot of 1 MiB, written in 40 ms, to /state/heap-snapshots/one.heapsnapshot`,
				"  no summary: the host runs code from before summaries, so the raw file is kept; remove it once read",
			],
			done: true,
		});
		expect(host.asked).toEqual([
			expect.objectContaining({
				op: "heap-snapshot",
				sessionId: ONE,
				by: "scripts/host-memory.ts",
			}),
		]);
		expect(SNAPSHOT_ASKER).toBe("scripts/host-memory.ts");
	});

	it("asks a host on code older than who asks once more, without", async () => {
		// Such a host reads a request carrying `by` as no request at all.
		const host = await hostAnswering((request) =>
			"by" in request
				? {
						v: 1,
						id: null,
						ok: false,
						error: {
							code: "invalid_request",
							message: "Invalid host control request",
						},
					}
				: written(request),
		);

		const said = await snapshotAt(host.socket, ONE, { waitMs: WAIT_MS });

		expect(said.lines[0]).toContain("a heap snapshot of 1 MiB");
		expect(host.asked.map((request) => "by" in request)).toEqual([true, false]);
	});

	/** A request a host holding its answers was sent, and how to answer it. */
	interface Held {
		readonly request: Record<string, unknown>;
		readonly answer: (reply: unknown) => void;
	}

	/**
	 * A host on a socket that answers nothing until the test does, each
	 * request handed to `heard` as it comes.
	 */
	async function hostHolding(heard: (held: Held) => void): Promise<string> {
		const socket = join(dir, "host.sock");
		server = createServer((connection) => {
			let held = "";
			connection.on("data", (chunk: Buffer) => {
				held += chunk.toString("utf8");
				const lf = held.indexOf("\n");
				if (lf === -1) return;
				heard({
					request: JSON.parse(held.slice(0, lf)),
					answer: (reply) => connection.end(`${JSON.stringify(reply)}\n`),
				});
			});
		});
		const listening = server;
		await new Promise<void>((resolve) => listening.listen(socket, resolve));
		return socket;
	}

	/** The requests a holding host hears, each awaited in turn. */
	function heardInTurn(): {
		readonly heard: (held: Held) => void;
		readonly next: () => Promise<Held>;
	} {
		const waiting: ((held: Held) => void)[] = [];
		const early: Held[] = [];
		return {
			heard: (held) => {
				const taker = waiting.shift();
				if (taker) taker(held);
				else early.push(held);
			},
			next: () => {
				const held = early.shift();
				return held
					? Promise.resolve(held)
					: new Promise((resolve) => waiting.push(resolve));
			},
		};
	}

	/** How a promise stands, once what is due now has run. */
	async function standing(promise: Promise<unknown>): Promise<string> {
		let state = "pending";
		promise.then(
			() => {
				state = "resolved";
			},
			(error: unknown) => {
				state = `rejected: ${error instanceof Error ? error.message : String(error)}`;
			},
		);
		// setImmediate is left real, so this lets every callback due run.
		await new Promise((resolve) => setImmediate(resolve));
		return state;
	}

	describe("on a clock of the test's own", () => {
		beforeEach(() => {
			// Timers and the date only, so the socket's own I/O runs as ever.
			vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
		});
		afterEach(() => {
			vi.useRealTimers();
		});

		it("waits 10 minutes for a snapshot unless told otherwise, and no longer", async () => {
			const requests = heardInTurn();
			const socket = await hostHolding(requests.heard);

			const asking = snapshotAt(socket, ONE);
			await requests.next();
			vi.advanceTimersByTime(SNAPSHOT_WAIT_MS - 1);
			const before = await standing(asking);
			vi.advanceTimersByTime(1);

			expect(SNAPSHOT_WAIT_MS).toBe(10 * 60 * 1000);
			expect(before, "a moment before the wait is out").toBe("pending");
			expect(await standing(asking)).toBe(
				"rejected: Host control request timed out; outcome unknown",
			);
		});

		it("waits for a sum's whole limit and a large heap's write, so a sum ended at its limit reads as failed", () => {
			expect(SUM_LIMIT_MS + SNAPSHOT_WRITE_MS).toBeLessThan(SNAPSHOT_WAIT_MS);
		});

		it("asks no more once a refusal comes with none of its wait left", async () => {
			const WAIT = 1000;
			const asked: Held[] = [];
			const socket = await hostHolding((held) => asked.push(held));

			const asking = snapshotAt(socket, ONE, { waitMs: WAIT });
			await vi.waitFor(() => expect(asked).toHaveLength(1));
			// The date alone moves, so the request's own timer hasn't fired.
			vi.setSystemTime(Date.now() + WAIT);
			asked[0]?.answer({
				v: 1,
				id: null,
				ok: false,
				error: {
					code: "invalid_request",
					message: "Invalid host control request",
				},
			});

			await expect(asking).rejects.toThrow(
				"it refused: Invalid host control request, and no time was left of the wait to ask it again without what it refused",
			);
			expect(asked, "no snapshot asked for that nobody waits for").toHaveLength(
				1,
			);
		});

		it("asks a host on code older than who asks once more with only what is left of its one wait", async () => {
			const WAIT = 1000;
			const SPENT = 600;
			const requests = heardInTurn();
			const socket = await hostHolding(requests.heard);

			const asking = snapshotAt(socket, ONE, { waitMs: WAIT });
			const first = await requests.next();
			vi.advanceTimersByTime(SPENT);
			first.answer({
				v: 1,
				id: null,
				ok: false,
				error: {
					code: "invalid_request",
					message: "Invalid host control request",
				},
			});
			const again = await requests.next();
			vi.advanceTimersByTime(WAIT - SPENT);

			expect("by" in again.request, "asked again without").toBe(false);
			expect(await standing(asking), "the one wait is out").toBe(
				"rejected: Host control request timed out; outcome unknown",
			);
		});
	});

	it("asks only once when the host refuses for any other reason", async () => {
		const host = await hostAnswering((request) => ({
			v: 1,
			id: request.id,
			ok: false,
			error: { code: "busy", message: "it is busy" },
		}));

		await expect(
			snapshotAt(host.socket, ONE, { waitMs: WAIT_MS }),
		).rejects.toThrow("it refused: it is busy");
		expect(host.asked).toHaveLength(1);
	});

	/** A snapshot's raw file in the test's folder, and where its summary goes. */
	async function rawAndSummary(): Promise<{ raw: string; summary: string }> {
		const raw = join(dir, "one.heapsnapshot");
		await writeFile(raw, "raw");
		return { raw, summary: join(dir, "one.summary.json") };
	}

	/**
	 * A host answering that it wrote `raw`, whose summary goes to `summary`,
	 * saying it keeps the raw file once summed as `keepsRaw` says, or saying
	 * nothing of it, as one from before it removed raw files.
	 */
	const summing =
		(raw: string, summary: string, keepsRaw?: (asked: boolean) => boolean) =>
		(request: Record<string, unknown>) => ({
			...written(request),
			result: {
				sessionId: ONE,
				file: raw,
				summary,
				...(keepsRaw === undefined
					? {}
					: { keepsRaw: keepsRaw(request.keepRaw === true) }),
				bytes: MIB,
				tookMs: 40,
			},
		});
	const asAsked = (asked: boolean) => asked;

	it("prints the summary's figures, then says the host removes the raw file, removing none itself", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSummary(FIGURES, summary);
		const host = await hostAnswering(summing(raw, summary, asAsked));

		const said = await snapshotAt(host.socket, ONE, { waitMs: WAIT_MS });

		expect(said.lines).toEqual([
			`${ONE}: a heap snapshot of 1 MiB, written in 40 ms, to ${raw}`,
			...describeSummary(FIGURES),
			`  the host removes the raw snapshot at ${raw} once summed, as its answer says, and its journal says if it couldn't; --keep-raw keeps one for a retainers read`,
		]);
		expect(said.done, "the snapshot read as done").toBe(true);
		// The fence hides the raw file from this script, so the host removes it.
		expect(await readFile(raw, "utf8"), "this left it to the host").toBe("raw");
		expect(host.asked[0], "no keeping asked").not.toHaveProperty("keepRaw");
	});

	it("asks the host to keep the raw file, once summed, when asked to keep it, saying who can open it", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSummary(FIGURES, summary);
		const host = await hostAnswering(summing(raw, summary, asAsked));

		const said = await snapshotAt(host.socket, ONE, {
			waitMs: WAIT_MS,
			keepRaw: true,
		});

		expect(said.lines.at(-1)).toBe(
			`  the host keeps the raw snapshot at ${raw}, as --keep-raw asked, for a retainers read: the fence hides its folder, so only a reader outside the agent fence can open or remove it, and the host removes it once 2 hours old`,
		);
		expect(said.lines).toEqual(
			expect.arrayContaining(describeSummary(FIGURES)),
		);
		expect(said.done, "the snapshot read as done").toBe(true);
		expect(host.asked).toEqual([
			expect.objectContaining({ by: SNAPSHOT_ASKER, keepRaw: true }),
		]);
	});

	// F23 on #2504: a host too old to read `keepRaw` is too old to answer
	// `keepsRaw`, so its answer says nothing of keeping, and it keeps every
	// raw file.
	it("asks a host on code older than keeping once more, without, saying it keeps the raw file as such a host does", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSummary(FIGURES, summary);
		// Such a host, or its child, reads a request carrying `keepRaw` as none.
		const answer = summing(raw, summary);
		const host = await hostAnswering((request) =>
			"keepRaw" in request
				? {
						v: 1,
						id: null,
						ok: false,
						error: {
							code: "invalid_request",
							message: "Invalid host control request",
						},
					}
				: answer(request),
		);

		const said = await snapshotAt(host.socket, ONE, {
			waitMs: WAIT_MS,
			keepRaw: true,
		});

		expect(said.lines.at(-1)).toBe(
			`  the process that wrote it runs host code from before the host removed raw files itself, so the raw snapshot stays at ${raw}: the fence hides its folder, so only a reader outside the agent fence can open or remove it, or that host's next snapshot removes it once 2 hours old`,
		);
		expect(said.done, "the snapshot read as done").toBe(true);
		expect(
			host.asked.map((request) => ["by" in request, "keepRaw" in request]),
		).toEqual([
			[true, true],
			[true, false],
		]);
	});

	it("says a host that read --keep-raw and kept nothing all the same isn't done", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSummary(FIGURES, summary);
		const host = await hostAnswering(summing(raw, summary, () => false));

		const said = await snapshotAt(host.socket, ONE, {
			waitMs: WAIT_MS,
			keepRaw: true,
		});

		expect(said.lines.at(-1)).toBe(
			`  the host removes the raw snapshot at ${raw} once summed, as its answer says, though --keep-raw asked to keep it`,
		);
		expect(said.done, "the snapshot read as not done").toBe(false);
	});

	it("asks a host older than who asks without keeping, then without who asks", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSummary(FIGURES, summary);
		const answer = summing(raw, summary);
		const host = await hostAnswering((request) =>
			"by" in request
				? {
						v: 1,
						id: null,
						ok: false,
						error: {
							code: "invalid_request",
							message: "Invalid host control request",
						},
					}
				: answer(request),
		);

		await snapshotAt(host.socket, ONE, { waitMs: WAIT_MS, keepRaw: true });

		expect(
			host.asked.map((request) => ["by" in request, "keepRaw" in request]),
		).toEqual([
			[true, true],
			[true, false],
			[false, false],
		]);
	});

	it("says a host from before it removed raw files leaves its raw file, removing none itself", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSummary(FIGURES, summary);
		const host = await hostAnswering(summing(raw, summary));

		const said = await snapshotAt(host.socket, ONE, { waitMs: WAIT_MS });

		expect(said.lines.at(-1)).toBe(
			`  the process that wrote it runs host code from before the host removed raw files itself, so the raw snapshot stays at ${raw}: the fence hides its folder, so only a reader outside the agent fence can open or remove it, or that host's next snapshot removes it once 2 hours old`,
		);
		expect(said.done, "the snapshot read as done").toBe(true);
		expect(await readFile(raw, "utf8")).toBe("raw");
	});

	it("stops waiting once the host says its sum failed, saying why and that the raw file stays", async () => {
		const { raw, summary } = await rawAndSummary();
		writeSumFailure(
			"the summing process ended with status 1: \u001b[2Jout of memory",
			summary,
		);
		const host = await hostAnswering(summing(raw, summary));

		// A wait far past the test's own: one that polled it out would fail
		// by timing out rather than by what it said.
		const said = await snapshotAt(host.socket, ONE, {
			waitMs: SNAPSHOT_WAIT_MS,
			pollMs: POLL_MS,
		});

		expect(said.lines.at(-1)).toBe(
			`  no summary: the host could not sum it, so the raw snapshot stays at ${raw} until the host removes it once 2 hours old: the summing process ended with status 1: ?[2Jout of memory`,
		);
		expect(said.done, "the snapshot read as not done").toBe(false);
		expect(await readFile(raw, "utf8")).toBe("raw");
	});

	it("says what becomes of the raw file, and that it isn't done, when no summary comes in time", async () => {
		const { raw, summary } = await rawAndSummary();
		// Half a summary, as one still being written reads.
		await writeFile(summary, "{");
		const host = await hostAnswering(summing(raw, summary, asAsked));

		const said = await snapshotAt(host.socket, ONE, {
			waitMs: SHORT_WAIT_MS,
			pollMs: POLL_MS,
		});

		expect(said.lines.at(-1)).toBe(
			`  no summary came to ${summary} in time: the host removes the raw snapshot once it is summed, or keeps it until 2 hours old where its sum fails, and its journal says which`,
		);
		expect(said.done, "the snapshot read as not done").toBe(false);
		expect(await readFile(raw, "utf8")).toBe("raw");
	});

	it("says the raw file stays, when no summary comes in time from a host from before it removed them", async () => {
		const { raw, summary } = await rawAndSummary();
		await writeFile(summary, "{");
		const host = await hostAnswering(summing(raw, summary));

		const said = await snapshotAt(host.socket, ONE, {
			waitMs: SHORT_WAIT_MS,
			pollMs: POLL_MS,
		});

		expect(said.lines.at(-1)).toBe(
			`  no summary came to ${summary} in time: the raw snapshot stays at ${raw} until a sweep removes it once 2 hours old, and the host's journal says whether its sum failed`,
		);
		expect(said.done, "the snapshot read as not done").toBe(false);
	});
});

describe("a heap snapshot's summary, described", () => {
	it("gives its totals, each kind, then the largest kinds and names, as a table", () => {
		expect(describeSummary(FIGURES)).toEqual([
			"  30000 nodes, 2.0 MiB in all; strings of 64 KiB or more: 1, 0.1 MiB",
			"      self size      count  kind",
			"        1.5 MiB      20000  object",
			"        0.5 MiB      10000  string",
			"      self size      count  kind and name, the largest 3 of 3",
			"        1.0 MiB       1000  object: MarkedThing",
			"        0.5 MiB      10000  string",
			"        0.5 MiB      19000  object: Obj?ect",
		]);
	});
});
