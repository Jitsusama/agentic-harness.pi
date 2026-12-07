/**
 * A host's life: refuse before listening, resume what it holds, keep holds
 * on stop. Long because each case starts and stops a whole host in one
 * private folder, and its start, stop and wakes are one function's steps.
 */
import { randomUUID } from "node:crypto";
import { access, mkdir, mkdtemp, rm } from "node:fs/promises";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionHost } from "../../../host/engine/index.ts";
import type {
	ConversationEngine,
	ConversationEvents,
} from "../../../host/service/backend.ts";
import { slotFolder, slotOf } from "../../../host/service/child-units.ts";
import { controlRequest } from "../../../host/service/client.ts";
import {
	parseListResult,
	parseOpenResult,
} from "../../../host/service/protocol.ts";
import { serveHost } from "../../../host/service/serve.ts";
import { heldSessionStatus } from "../../../lib/core/session/roster.ts";
import { until } from "../../support/until.ts";
import {
	conversationIn,
	derivedIn,
	fakeUnits,
} from "./support/fake-children.ts";
import { shortRuntime } from "./support/short-runtime.ts";

// The net is process-wide, so the worker running these tests keeps its
// own handling; what is checked is that a host sets it, and where.
const { spared } = vi.hoisted(() => ({ spared: vi.fn() }));
vi.mock("../../../lib/internal/reload/stale-rejections.ts", () => ({
	spareStaleRejections: spared,
}));

let dir: string;
// The runtime folder, made apart from `dir` by shortRuntime, which says
// why a child's socket needs it short.
let run: string;
let report: ReturnType<typeof vi.fn<(error: unknown) => void>>;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "h2-serve-"));
	run = await shortRuntime("work-attended");
	report = vi.fn();
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	await rm(run, { recursive: true, force: true });
});

function places() {
	return {
		realm: "work",
		kind: "attended" as const,
		runtimeDir: run,
		rosterDir: join(dir, "rosters"),
		registryDir: join(dir, "hosts"),
		rejectionLog: join(dir, "stale-rejections.jsonl"),
		report,
	};
}

async function opened(path: string, id: string) {
	return controlRequest(path, {
		v: 1,
		id,
		op: "open",
		cwd: "/work",
		attended: true,
	});
}

/**
 * A fake engine over the real SessionHost, as H1's registers, which
 * fails to resume each conversation in `refused`.
 */
function engine(
	host: SessionHost,
	refused = new Set<string>(),
): ConversationEngine {
	const register = (c: { sessionId: string; file: string; cwd: string }) =>
		host.register({
			id: c.sessionId,
			file: c.file,
			cwd: c.cwd,
			env: {},
			close: () => {},
		});
	return {
		prepare: async (request) => ({
			sessionId: randomUUID(),
			file: join(dir, `${randomUUID()}.jsonl`),
			cwd: request.op === "open" ? request.cwd : dir,
		}),
		start: async (prepared) => register(prepared),
		discard: async () => {},
		resume: async (entry) => {
			if (refused.has(entry.sessionId)) throw new Error("pi would not open it");
			register(entry);
		},
		abort: async () => {},
		backgroundOf: () => 0,
	};
}

async function listed(path: string) {
	const reply = await controlRequest(path, { v: 1, id: "l", op: "list" });
	if (!reply.ok) throw new Error(reply.error.message);
	return parseListResult(reply.result);
}

/** A placement policy that lets every conversation move and open, closing none. */
const admitsAll = async () => ({
	moves: () => true,
	opens: () => true,
	close: () => undefined,
});

async function exists(path: string): Promise<boolean> {
	return access(path).then(
		() => true,
		() => false,
	);
}

/**
 * Serve a host whose viewers attach, open a conversation and attach a
 * window to it, keeping all the window hears and when it closes.
 */
async function attachedViewer() {
	const served = await serveHost({
		...places(),
		engine: async (h) => engine(h),
		viewer: () => ({
			attach: () => ({ input() {}, resize() {}, detach() {} }),
		}),
	});
	const reply = await opened(served.path, "a");
	if (!reply.ok) throw new Error(reply.error.message);
	const { sessionId } = parseOpenResult(reply.result);
	const socket = createConnection(served.path);
	let heard = "";
	const attached = new Promise<void>((resolve) =>
		socket.on("data", (chunk) => {
			heard += String(chunk);
			if (heard.includes('"id":"view"')) resolve();
		}),
	);
	const closed = new Promise<void>((resolve) => socket.on("close", resolve));
	socket.write(
		`${JSON.stringify({ v: 1, id: "view", op: "attach", sessionId, rows: 20, columns: 80 })}\n`,
	);
	await attached;
	return { served, closed, heard: () => heard };
}

describe("serveHost", () => {
	it("refuses a second host of one key before it touches the socket", async () => {
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		try {
			// A start waits a minute on a host still running; none here.
			await expect(
				serveHost({
					...places(),
					rosterWait: { within: 0 },
					engine: async (h) => engine(h),
				}),
			).rejects.toThrow("Another host holds this roster");
			expect((await listed(first.path)).host).toEqual(first.identity);
		} finally {
			await first.stop();
		}
	});

	it("refuses to listen on a pi the engine won't run, and frees the lock", async () => {
		const refused = new Error("Host pi lacks pi-host-committed-turn.patch");
		await expect(
			serveHost({
				...places(),
				engine: async () => {
					throw refused;
				},
			}),
		).rejects.toBe(refused);
		expect(
			await exists(join(run, "pi-host", "work-attended.sock")),
			"a refused host left no socket",
		).toBe(false);
		const next = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		await next.stop();
	});

	it("spares the host stale-context rejections before any conversation", async () => {
		spared.mockClear();
		const host = await serveHost({
			...places(),
			engine: async (h) => {
				expect(spared).toHaveBeenCalledWith(
					join(dir, "stale-rejections.jsonl"),
				);
				return engine(h);
			},
		});
		await host.stop();
		expect(spared).toHaveBeenCalledTimes(1);
	});

	it("admits a second conversation when given no gate, even run from a tree", async () => {
		const host = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		try {
			expect((await opened(host.path, "a")).ok, "the first").toBe(true);
			expect((await opened(host.path, "b")).ok, "the second").toBe(true);
			expect((await listed(host.path)).sessions).toHaveLength(2);
		} finally {
			await host.stop();
		}
	});

	// A child rolled under a window sends it to join its conversation again
	// on the fresh child, saying why on the window first.
	it("tells an attached viewer why it joins again as it stops, once asked to send its viewers on", async () => {
		const { served, closed, heard } = await attachedViewer();

		served.viewersRejoin?.("moved onto new code");
		await served.stop();
		await closed;
		const frames = heard()
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line))
			.filter((frame) => frame.id === undefined);
		expect(frames.slice(-2)).toEqual([
			{ type: "output", data: "\r\nmoved onto new code\r\n" },
			{ type: "restarting" },
		]);
	});

	it.each([
		[
			"tells an attached viewer it restarts as it stops, once a restart is coming",
			true,
		],
		[
			"tells an attached viewer nothing as it stops for any other reason",
			false,
		],
	])("%s", async (_case, coming) => {
		const { served, closed, heard } = await attachedViewer();

		served.restartComing(coming);
		await served.stop();
		await closed;
		const frames = heard()
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line));
		expect(
			frames.some((frame) => frame.type === "restarting"),
			"whether the viewer heard the host is restarting",
		).toBe(coming);
	});

	it.each([
		[
			"carries every conversation's calls at any stop, where the engine keeps them",
			true,
		],
		[
			"carries nothing at a plain stop, where the engine can't keep them",
			false,
		],
		[
			"carries nothing at a plain stop, where the engine can't say it keeps them",
			undefined,
		],
	])("%s", async (_case, carries) => {
		const told: string[] = [];
		let kept = 0;
		const served = await serveHost({
			...places(),
			engine: async (h) => {
				const plain = engine(h);
				return {
					...plain,
					start: async (prepared) =>
						h.register({
							id: prepared.sessionId,
							file: prepared.file,
							cwd: prepared.cwd,
							env: {},
							close: () => {},
							restarting: () => told.push(prepared.sessionId),
						}),
					...(carries !== undefined ? { carries: () => carries } : {}),
					keepCarried: async () => {
						kept += 1;
					},
				};
			},
		});
		const reply = await opened(served.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);

		await served.stop();
		expect(told, "the conversations told to carry their calls").toEqual(
			carries ? [sessionId] : [],
		);
		expect(kept, "how often the engine kept what they carried").toBe(
			carries ? 1 : 0,
		);
	});

	it("keeps every hold across stop and resumes them at the next start", async () => {
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		const ids: string[] = [];
		for (const id of ["a", "b"]) {
			const reply = await opened(first.path, id);
			if (!reply.ok) throw new Error(reply.error.message);
			ids.push(parseOpenResult(reply.result).sessionId);
		}
		await first.stop();
		const [kept, failed] = ids as [string, string];
		for (const id of ids)
			expect(await heldSessionStatus(id, { dir: join(dir, "rosters") })).toBe(
				"held",
			);

		const second = await serveHost({
			...places(),
			engine: async (h) => engine(h, new Set([failed])),
		});
		try {
			expect(second.unresumed.map(({ sessionId }) => sessionId)).toEqual([
				failed,
			]);
			expect(report).toHaveBeenCalledWith(new Error("pi would not open it"));
			expect(
				(await listed(second.path)).sessions.map(({ sessionId, state }) => [
					sessionId,
					state,
				]),
			).toEqual([
				[kept, "idle"],
				[failed, "parked"],
			]);
			expect(second.stillUnresumed(), "still held, not running").toBe(1);
			const closed = await controlRequest(second.path, {
				v: 1,
				id: "c",
				op: "close",
				sessionId: failed,
				expectedHost: second.identity,
			});
			if (!closed.ok) throw new Error(closed.error.message);
			expect(second.stillUnresumed(), "once it is closed").toBe(0);
			expect(second.unresumed, "what the start found").toHaveLength(1);
		} finally {
			await second.stop();
		}
	});

	it("lets a wake under way finish before a stop parks, so it stays held and stops with the rest", async () => {
		let sessionHost: SessionHost | undefined;
		let events: ConversationEvents | undefined;
		let resumed: (() => void) | undefined;
		const waking = new Promise<void>((resolve) => {
			resumed = resolve;
		});
		let resuming = false;
		const serving = await serveHost({
			...places(),
			engine: async (h) => {
				sessionHost = h;
				const plain = engine(h);
				return {
					...plain,
					watch: (given) => {
						events = given;
					},
					resume: async (entry) => {
						resuming = true;
						await waking;
						await plain.resume(entry);
					},
				};
			},
		});
		const reply = await opened(serving.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await sessionHost?.stop(sessionId, "parked while idle");

		const woke = events?.wake?.(sessionId);
		await until("the wake to resume it", () => resuming);
		const stopped = serving.stop();
		// Resumed only once the stop has closed its socket, as it would go on
		// to park and dispose the host.
		await until(
			"the stop to close its socket",
			async () => !(await exists(serving.path)),
		);
		resumed?.();
		await expect(
			woke,
			"the wake resumed it in a host not yet disposed",
		).resolves.toBeUndefined();
		await stopped;

		expect(
			sessionHost?.list().map(({ id }) => id),
			"the stop parked what the wake resumed, leaving nothing running",
		).toEqual([]);
		expect(
			await heldSessionStatus(sessionId, { dir: join(dir, "rosters") }),
			"it stays held for the next start",
		).toBe("held");
	});

	it("refuses a wake that comes once the host is stopping, saying the next start takes it up", async () => {
		let sessionHost: SessionHost | undefined;
		let events: ConversationEvents | undefined;
		let resumes = 0;
		const serving = await serveHost({
			...places(),
			engine: async (h) => {
				sessionHost = h;
				const plain = engine(h);
				return {
					...plain,
					watch: (given) => {
						events = given;
					},
					resume: async (entry) => {
						resumes += 1;
						await plain.resume(entry);
					},
				};
			},
		});
		const reply = await opened(serving.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await sessionHost?.stop(sessionId, "parked while idle");

		const stopped = serving.stop();
		const woke = events?.wake?.(sessionId);

		await expect(
			woke,
			"the wake says why nothing wakes it, so its window can say so",
		).rejects.toThrow(
			"the host is stopping, and takes the conversation up again as it starts",
		);
		await stopped;
		expect(resumes, "nothing resumed in the stopping host").toBe(0);
		expect(
			await heldSessionStatus(sessionId, { dir: join(dir, "rosters") }),
			"it stays held for the next start",
		).toBe("held");
	});

	it("leaves one still parked from before the start parked, waking it once listening for a wake asked as it started", async () => {
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		const reply = await opened(first.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await first.stop();

		let events: ConversationEvents | undefined;
		let woke: Promise<void> | undefined;
		const resumes: (boolean | undefined)[] = [];
		const second = await serveHost({
			...places(),
			engine: async (h) => {
				const plain = engine(h);
				return {
					...plain,
					watch: (given) => {
						events = given;
					},
					// A message wrote its wake file while the host was down.
					restsParked: (entry) => {
						woke = events?.wake?.(entry.sessionId);
						return true;
					},
					resume: async (entry, woken) => {
						resumes.push(woken);
						await plain.resume(entry);
					},
				};
			},
		});
		try {
			expect(second.unresumed, "nothing failed to resume").toEqual([]);
			await woke;
			expect(
				resumes,
				"built once, by the wake, rather than by the start",
			).toEqual([true]);
			expect(
				(await listed(second.path)).sessions.map(({ sessionId: id, state }) => [
					id,
					state,
				]),
				"the wake left it running",
			).toEqual([[sessionId, "idle"]]);
		} finally {
			await second.stop();
		}
	});

	it("asks its engine nothing for the attach of a window its viewer says is coming back, and wakes it for any other", async () => {
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		const reply = await opened(first.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await first.stop();

		const resumes: string[] = [];
		const said: string[] = [];
		const second = await serveHost({
			...places(),
			say: (line) => said.push(line),
			engine: async (h) => {
				const plain = engine(h);
				return {
					...plain,
					restsParked: () => true,
					resume: async (entry) => {
						resumes.push(entry.sessionId);
						await plain.resume(entry);
					},
				};
			},
			viewer: () => ({
				attach: () => ({ input() {}, resize() {}, detach() {} }),
				returning: (request) => request.window === "back",
			}),
		});
		/** Attach as `window`, done once the host has answered it. */
		const attach = async (window: string) => {
			const socket = createConnection(second.path);
			let heard = "";
			const answered = new Promise<void>((resolve) =>
				socket.on("data", (chunk) => {
					heard += String(chunk);
					if (heard.includes('"id":"view"')) resolve();
				}),
			);
			socket.write(
				`${JSON.stringify({ v: 1, id: "view", op: "attach", sessionId, rows: 20, columns: 80, window })}\n`,
			);
			await answered;
			socket.destroy();
			return heard;
		};
		try {
			expect(await attach("back"), "its window is answered").toContain(
				'"ok":true',
			);
			expect(resumes, "and nothing was built for it").toEqual([]);
			expect(
				said.filter((line) => line.includes("its window came back")),
				"the journal says why",
			).toHaveLength(1);

			expect(await attach("new"), "another window is answered").toContain(
				'"ok":true',
			);
			expect(resumes, "and its conversation was woken for it").toEqual([
				sessionId,
			]);
		} finally {
			await second.stop();
		}
	});

	it("listens before it resumes, listing one it has yet to resume as parked until it has", async () => {
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		const reply = await opened(first.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await first.stop();

		let go = (): void => undefined;
		const going = new Promise<void>((resolve) => {
			go = resolve;
		});
		const starting = serveHost({
			...places(),
			engine: async (h) => {
				const plain = engine(h);
				return {
					...plain,
					resume: async (entry, woken) => {
						await going;
						await plain.resume(entry, woken);
					},
				};
			},
		});
		const path = join(run, "pi-host", "work-attended.sock");
		// The file appears at bind, but the host drops a connection until it
		// has set the socket's mode, so wait for an answer, not the file.
		await until("the host to answer as it starts", () =>
			listed(path).then(
				() => true,
				() => false,
			),
		);
		expect(
			(await listed(path)).sessions.map(({ sessionId: id, state }) => [
				id,
				state,
			]),
			"held, not yet resumed",
		).toEqual([[sessionId, "parked"]]);
		go();
		const second = await starting;
		try {
			expect(
				(await listed(second.path)).sessions.map(({ sessionId: id, state }) => [
					id,
					state,
				]),
				"resumed once the start is done",
			).toEqual([[sessionId, "idle"]]);
		} finally {
			await second.stop();
		}
	});

	it("watches the engine before it resumes, so a conversation that ends inside pi is dropped", async () => {
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		const reply = await opened(first.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await first.stop();

		const order: string[] = [];
		let events: ConversationEvents | undefined;
		const second = await serveHost({
			...places(),
			engine: async (h) => {
				const plain = engine(h);
				return {
					...plain,
					watch: (given) => {
						order.push("watch");
						events = given;
					},
					resume: async (entry) => {
						order.push("resume");
						await plain.resume(entry);
					},
				};
			},
		});
		try {
			expect(order).toEqual(["watch", "resume"]);
			await events?.ended(sessionId, "quit");
			expect(
				await heldSessionStatus(sessionId, { dir: join(dir, "rosters") }),
			).toBe("unheld");
		} finally {
			await second.stop();
		}
	});
});

/**
 * Refuse, saying why, a run whose TMPDIR leaves no room for a child's
 * socket: the host then runs every conversation itself, as it should, and
 * a test of its children would fail on what it never started. shortRuntime
 * leaves room wherever the run has its short folder in /tmp; only where it
 * has none, as where /tmp can't be written, does `run` stay under a TMPDIR
 * that may be too deep.
 */
function roomForChildren(at = run): void {
	try {
		slotOf(slotFolder(at, "work-attended"), "work-attended", randomUUID());
	} catch (error) {
		throw new Error(
			`No child's socket fits under ${at}: run with a shorter TMPDIR`,
			{ cause: error },
		);
	}
}

/** A runtime folder whose host's socket fits and a child's doesn't. */
const LONG_RUN_BYTES = 60;

describe("the children tests' guard", () => {
	it("says a TMPDIR too deep for a child's socket is why, rather than failing on what never started", () => {
		const deep = join(run, "x".repeat(LONG_RUN_BYTES));

		expect(() => roomForChildren(deep)).toThrow(
			`No child's socket fits under ${deep}: run with a shorter TMPDIR`,
		);
	});

	it("lets a run go on where a child's socket fits", () => {
		expect(() => roomForChildren("/r")).not.toThrow();
	});
});

describe("serveHost with children", () => {
	it("resumes a moved conversation in a child, leaves it running through a stop, and takes it up again", async () => {
		roomForChildren();
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		const reply = await opened(first.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await first.stop();

		const units = fakeUnits(
			slotFolder(run, "work-attended"),
			"work-attended",
			report,
		);
		const said: string[] = [];
		const withChildren = {
			...places(),
			say: (words: string) => said.push(words),
			children: {
				units,
				policy: async () => ({
					moves: (id: string) => id === sessionId,
					opens: () => false,
					close: () => undefined,
				}),
			},
		};
		const inHost = vi.fn();
		const second = await serveHost({
			...withChildren,
			engine: async (h) => ({ ...engine(h), resume: inHost }),
		});
		try {
			expect(second.unresumed, "every one resumed").toEqual([]);
			expect(units.started, "its child started").toHaveLength(1);
			expect(inHost, "the host resumed none of it").not.toHaveBeenCalled();
			expect(second.inChildren?.(), "counted as a child's").toBe(1);
			expect(second.stillUnresumed(), "resumed, in its child").toBe(0);
		} finally {
			await second.stop();
		}
		expect(units.stopped, "no child stopped with the host").toEqual([]);
		expect(units.childOf(sessionId), "its child runs on").toBeDefined();

		const third = await serveHost({
			...withChildren,
			engine: async (h) => ({ ...engine(h), resume: inHost }),
		});
		try {
			expect(units.started, "taken up, not started again").toHaveLength(1);
			expect(inHost).not.toHaveBeenCalled();
			expect(said).toContain("took up 1 child an earlier host left running");
			expect(third.inChildren?.()).toBe(1);
		} finally {
			await third.stop();
			for (const child of units.children.values()) await child?.exit();
		}
		expect(report, "nothing went wrong on the way").not.toHaveBeenCalled();
	});

	it("names in a repeat of a child's open the conversation that child's became", async () => {
		roomForChildren();
		const folder = slotFolder(run, "work-attended");
		const units = fakeUnits(folder, "work-attended", report);
		const host = await serveHost({
			...places(),
			children: {
				units,
				policy: async () => ({
					moves: () => false,
					opens: () => true,
					close: () => undefined,
				}),
			},
			engine: async (h) => engine(h),
		});
		try {
			const first = await opened(host.path, "spawn-1");
			if (!first.ok) throw new Error(first.error.message);
			const { sessionId } = parseOpenResult(first.result);
			const child = units.childOf(sessionId);
			const next = randomUUID();
			child.conversation = conversationIn(folder, next);
			child.entry = derivedIn(folder, next);
			child.say({
				type: "became",
				previousId: sessionId,
				conversation: child.conversation,
				entry: child.entry,
			});
			// Asked again until it lands: a repeat before the became reaches
			// the backend answers the first as parked, opening nothing.
			await until(
				"a repeat to name the conversation as it is called now",
				async () => {
					const repeat = await opened(host.path, "spawn-1");
					return repeat.ok && parseOpenResult(repeat.result).sessionId === next;
				},
			);
			expect(units.started, "nothing opened again").toHaveLength(1);
			expect(report, "nothing went wrong on the way").not.toHaveBeenCalled();
		} finally {
			await host.stop();
			for (const child of units.children.values()) await child?.exit();
		}
	});

	// Item 7: the hosting wakes one only when the host wires its wake in,
	// so the wiring itself is what this holds, through a real backend.
	it("wakes one whose child died mid-turn into a new child", async () => {
		roomForChildren();
		const folder = slotFolder(run, "work-attended");
		const units = fakeUnits(folder, "work-attended", report);
		const said: string[] = [];
		const host = await serveHost({
			...places(),
			say: (words: string) => said.push(words),
			children: {
				units,
				policy: admitsAll,
			},
			engine: async (h) => engine(h),
		});
		try {
			const reply = await opened(host.path, "spawn-1");
			if (!reply.ok) throw new Error(reply.error.message);
			const { sessionId } = parseOpenResult(reply.result);
			const child = units.childOf(sessionId);
			// Said before it dies, on the socket its death ends, so read first.
			child.say({
				type: "state",
				conversation: { ...child.conversation, state: "busy" },
			});
			await child.exit();

			// Said once the wake lands, which is after its child starts.
			await until("its wake to land in a new child", () =>
				Promise.resolve(
					said.includes(
						`${sessionId}: its child failed mid-turn (SIGSEGV), so it is woken to carry the turn on`,
					),
				),
			);
			expect(units.started, "started again in a new child").toHaveLength(2);
			expect(report, "nothing went wrong on the way").not.toHaveBeenCalled();
		} finally {
			await host.stop();
			for (const child of units.children.values()) await child?.exit();
		}
	});

	// F121 on #2330: a wake that fails while the start still resumes asks
	// whether the host is stopping, which it must answer, not throw on.
	it("reports a wake that fails while the start still resumes", async () => {
		roomForChildren();
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		for (const id of ["a", "b"]) {
			const reply = await opened(first.path, id);
			if (!reply.ok) throw new Error(reply.error.message);
		}
		await first.stop();
		const folder = slotFolder(run, "work-attended");
		const units = fakeUnits(folder, "work-attended", report);
		const said: string[] = [];
		const refused = new Error("no unit may start");
		let woken: string | undefined;
		const second = await serveHost({
			...places(),
			say: (words: string) => said.push(words),
			children: {
				units,
				policy: admitsAll,
			},
			engine: async (h) => engine(h),
			starting: async (step) => {
				if (step.step !== "resume" || step.number !== 2) return;
				// The first resumed runs in its child by now; it dies mid-turn,
				// and no new child can start, so its wake fails here, mid-start.
				const [child] = [...units.children.values()];
				if (!child?.conversation)
					throw new Error("the first resume ran in no child");
				woken = child.conversation.sessionId;
				units.start = () => Promise.reject(refused);
				child.say({
					type: "state",
					conversation: { ...child.conversation, state: "busy" },
				});
				await child.exit();
				await until("its wake to fail", () =>
					Promise.resolve(said.some((line) => line.includes("didn't land"))),
				);
			},
		});
		try {
			const reported = () =>
				report.mock.calls.some(
					([error]) =>
						error instanceof Error &&
						error.cause === refused &&
						woken !== undefined &&
						error.message.startsWith(woken),
				);
			await until("the failed wake to be reported", () =>
				Promise.resolve(reported()),
			);
			expect(reported(), "a host starting is no host stopping").toBe(true);
		} finally {
			await second.stop();
			for (const child of units.children.values()) await child?.exit();
		}
	});

	// F131, F139 on #2330: a wake a stop cuts off is the stop's, said and
	// left to the next start, never reported as a fault.
	it("says a wake a stop cut off, leaving it to the next start, rather than reporting it", async () => {
		roomForChildren();
		const folder = slotFolder(run, "work-attended");
		const units = fakeUnits(folder, "work-attended", report);
		const said: string[] = [];
		const left: string[] = [];
		const host = await serveHost({
			...places(),
			say: (words: string) => said.push(words),
			children: {
				units,
				policy: admitsAll,
			},
			engine: async (h) => ({
				...engine(h),
				leaveToStart: (entry) => {
					left.push(entry.sessionId);
					return undefined;
				},
			}),
		});
		const refused = new Error("no unit may start");
		let refuse = (): void => undefined;
		let sessionId: string | undefined;
		try {
			const reply = await opened(host.path, "spawn-1");
			if (!reply.ok) throw new Error(reply.error.message);
			sessionId = parseOpenResult(reply.result).sessionId;
			const child = units.childOf(sessionId);
			// Its wake's child starts only once the stop is under way.
			let asked = false;
			units.start = () => {
				asked = true;
				return new Promise<void>((_, reject) => {
					refuse = () => reject(refused);
				});
			};
			child.say({
				type: "state",
				conversation: { ...child.conversation, state: "busy" },
			});
			await child.exit();
			await until("its wake to start a child", () => Promise.resolve(asked));
		} finally {
			const stopped = host.stop();
			refuse();
			await stopped;
			for (const child of units.children.values()) await child?.exit();
		}
		const woken = sessionId;
		await until("its wake's failure to be said", () =>
			Promise.resolve(
				said.some(
					(line) =>
						line.startsWith(
							`${woken}: its wake after its child failed mid-turn didn't land, as the host is stopping (`,
						) && line.endsWith("), so the host's next start takes it up"),
				),
			),
		);
		expect(left, "left to the next start").toEqual([woken]);
		expect(
			report.mock.calls.filter(
				([error]) =>
					error instanceof Error && error.message.startsWith(`${woken}`),
			),
			"the stop's, not a fault",
		).toEqual([]);
	});

	// F137 on #2330: a start that fails refuses a wake under way as a stop
	// does, so its failure is said beside the start's, not reported; F21 on
	// #2423: said as the start's, not as a stop.
	it("says a wake a failed start cut off, rather than reporting it beside the start's failure", async () => {
		roomForChildren();
		const first = await serveHost({
			...places(),
			engine: async (h) => engine(h),
		});
		for (const id of ["a", "b"]) {
			const reply = await opened(first.path, id);
			if (!reply.ok) throw new Error(reply.error.message);
		}
		await first.stop();
		const folder = slotFolder(run, "work-attended");
		const units = fakeUnits(folder, "work-attended", report);
		const said: string[] = [];
		const refused = new Error("no unit may start");
		const broke = new Error("the start broke");
		let refuse = (): void => undefined;
		let woken: string | undefined;
		const starting = serveHost({
			...places(),
			say: (words: string) => said.push(words),
			children: {
				units,
				policy: admitsAll,
			},
			engine: async (h) => engine(h),
			starting: async (step) => {
				if (step.step !== "resume" || step.number !== 2) return;
				// The first resumed runs in its child by now; it dies mid-turn,
				// and its wake's child is still starting as the start fails.
				const [child] = [...units.children.values()];
				if (!child?.conversation)
					throw new Error("the first resume ran in no child");
				woken = child.conversation.sessionId;
				let asked = false;
				units.start = () => {
					if (asked) return Promise.reject(new Error("not this one"));
					asked = true;
					return new Promise<void>((_, reject) => {
						refuse = () => reject(refused);
					});
				};
				child.say({
					type: "state",
					conversation: { ...child.conversation, state: "busy" },
				});
				await child.exit();
				await until("its wake to start a child", () => Promise.resolve(asked));
			},
			finished: (step) => {
				if (step.number === 2) throw broke;
			},
		});
		try {
			await expect(starting, "the start fails").rejects.toBe(broke);
		} finally {
			refuse();
		}
		await until("its wake's failure to be said", () =>
			Promise.resolve(
				said.some((line) =>
					line.startsWith(
						`${woken}: its wake after its child failed mid-turn didn't land, as the host's start failed (`,
					),
				),
			),
		);
		expect(
			report.mock.calls.filter(
				([error]) =>
					error instanceof Error && error.message.startsWith(`${woken}`),
			),
			"only the start's failure is the caller's",
		).toEqual([]);
		for (const child of units.children.values()) await child?.exit();
	});

	it("runs every conversation itself when no child's socket would fit, saying so", async () => {
		// Long enough that a child's socket, 39 bytes further down than the
		// host's, passes the limit while the host's still fits.
		if (run.length > LONG_RUN_BYTES) {
			throw new Error(
				`No folder of ${LONG_RUN_BYTES} bytes fits under ${run}: run with a shorter TMPDIR`,
			);
		}
		const long = join(run, "x".repeat(LONG_RUN_BYTES - run.length));
		await mkdir(long, { mode: 0o700 });
		const at = { ...places(), runtimeDir: long };
		const first = await serveHost({ ...at, engine: async (h) => engine(h) });
		const reply = await opened(first.path, "a");
		if (!reply.ok) throw new Error(reply.error.message);
		const { sessionId } = parseOpenResult(reply.result);
		await first.stop();

		const units = fakeUnits(
			slotFolder(long, "work-attended"),
			"work-attended",
			report,
		);
		const said: string[] = [];
		const closed = vi.fn();
		const inHost = vi.fn();
		const second = await serveHost({
			...at,
			say: (words: string) => said.push(words),
			children: {
				units,
				policy: async () => ({
					moves: (id: string) => id === sessionId,
					opens: () => true,
					close: closed,
				}),
			},
			engine: async (h) => ({ ...engine(h), resume: inHost }),
		});
		try {
			expect(second.unresumed, "every one resumed").toEqual([]);
			expect(inHost, "the host resumed it itself").toHaveBeenCalledTimes(1);
			expect(units.started, "no child started").toEqual([]);
			expect(second.inChildren?.() ?? 0, "none counted as a child's").toBe(0);
			expect(closed, "the policy let go").toHaveBeenCalled();
			expect(said).toContain(
				"runs every conversation itself, since no child could be set up",
			);
			expect(report, "the reason is reported").toHaveBeenCalledTimes(1);
		} finally {
			await second.stop();
		}
	});
});
