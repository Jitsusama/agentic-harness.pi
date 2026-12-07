/**
 * A host passing each request for a conversation a child runs to the child's own socket.
 * Long because it tests one module, children.ts, and its cases share the host, the child
 * and the stand-in child sockets set up here.
 */
import { mkdtemp, rm } from "node:fs/promises";
import {
	createConnection,
	createServer,
	type Server,
	type Socket,
} from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { madeByHost } from "../../../host/service/child-requests.ts";
import {
	childPss,
	heldChildren,
	hostProcReads,
	listingChildren,
	oneReadAtOnce,
	type ReadPss,
} from "../../../host/service/children.ts";
import { controlRequest } from "../../../host/service/client.ts";
import type {
	ControlBackend,
	ControlReply,
	HostIdentity,
} from "../../../host/service/dispatch.ts";
import { jsonLines } from "../../../host/service/framing.ts";
import {
	type ControlRequest,
	DIRECT_ATTACH,
	parseListResult,
	parseMemoryResult,
	type SessionIdentity,
} from "../../../host/service/protocol.ts";
import {
	listenControl,
	type ViewerSink,
} from "../../../host/service/server.ts";
import { startTicksFromProcSync } from "../../../lib/internal/process-ticks.ts";

const a = "a0000000-0000-4000-8000-000000000001";
const b = "b0000000-0000-4000-8000-000000000002";
const c = "c0000000-0000-4000-8000-000000000003";

/** What one connection is sent, a frame at a time. */
function messages(socket: Socket) {
	const frames = jsonLines();
	const held: unknown[] = [];
	const waiting: ((value: IteratorResult<unknown>) => void)[] = [];
	let ended = false;
	socket.on("data", (chunk: Buffer) => {
		for (const value of frames.push(chunk)) {
			const next = waiting.shift();
			if (next) next({ value, done: false });
			else held.push(value);
		}
	});
	socket.on("close", () => {
		ended = true;
		for (const next of waiting.splice(0))
			next({ value: undefined, done: true });
	});
	return {
		next(): Promise<IteratorResult<unknown>> {
			if (held.length)
				return Promise.resolve({ value: held.shift(), done: false });
			if (ended) return Promise.resolve({ value: undefined, done: true });
			return new Promise((resolve) => waiting.push(resolve));
		},
	};
}

function line(value: unknown) {
	return `${JSON.stringify(value)}\n`;
}

function attaching(sessionId: string, features?: readonly string[]) {
	return line({
		v: 1,
		id: "view",
		op: "attach",
		sessionId,
		rows: 20,
		columns: 80,
		...(features ? { features } : {}),
	});
}

/**
 * Ask the host `op` of conversation `sessionId`, naming `expectedHost`
 * as the host the caller thinks runs it.
 */
function asking(
	op: "abort" | "close",
	sessionId: string,
	expectedHost: HostIdentity = host,
) {
	return controlRequest(hostPath, {
		v: 1,
		id: op,
		op,
		sessionId,
		expectedHost,
	});
}

/** That `reply` refused its request with `code`. */
function expectRefused(reply: unknown, code: string) {
	expect(reply).toMatchObject({ ok: false, error: { code } });
}

/** Everything a connection is sent until it closes. */
async function untilClosed(seen: ReturnType<typeof messages>) {
	const all: unknown[] = [];
	for (let next = await seen.next(); !next.done; next = await seen.next())
		all.push(next.value);
	return all;
}

let dir: string;
const host: HostIdentity = {
	key: "work-background",
	owner: { pid: process.pid, startedAt: 1 },
};
const child: HostIdentity = {
	key: "work-background",
	owner: { pid: process.pid, startedAt: 2 },
};
let listeners: Awaited<ReturnType<typeof listenControl>>[];
let servers: Server[];
let asked: ControlRequest[];
let childAsked: ControlRequest[];
let viewed: unknown[];
let reported: unknown[];
let said: string[];
let sink: ViewerSink | undefined;
// What the child's attach waits on before it answers, when a test sets it.
let attachWaits: Promise<void> | undefined;
// What the host's own attach does first, when a test says: a wake.
let hostAttach: ((sessionId: string) => void) | undefined;
// The windows the host's own viewer drew.
let hostViewed: string[];
let routes: ReturnType<typeof heldChildren>;
let hostPath: string;
let childPath: string;

function conversation(sessionId: string): SessionIdentity {
	return {
		sessionId,
		file: join(dir, sessionId),
		cwd: dir,
		state: "idle",
		since: "2026-11-19T20:00:00.000Z",
	};
}

/** What a child writes for a request it couldn't read (dispatch.ts). */
const UNREAD = {
	v: 1,
	id: null,
	ok: false,
	error: { code: "invalid_request", message: "Invalid host control request" },
};

/**
 * A child that does what a test says once it is asked, for what a real
 * one would only do by chance: half a frame, an answer under another
 * name, or ending under a window. It runs `conversation`.
 */
async function strangeChild(
	sessionId: string,
	asked: (socket: Socket, request: { id: string }) => void,
	identity: HostIdentity = child,
) {
	const path = join(dir, "host.d", `${sessionId.slice(0, 1)}x.sock`);
	const server = createServer((socket) => {
		const frames = jsonLines();
		let first = true;
		socket.on("data", (chunk: Buffer) => {
			for (const value of frames.push(chunk)) {
				if (!first) continue;
				first = false;
				asked(socket, value as { id: string });
			}
		});
		socket.on("error", () => undefined);
	});
	await new Promise<void>((resolve) => server.listen(path, resolve));
	servers.push(server);
	routes.hold(conversation(sessionId), { socket: path, identity });
}

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "children-"));
	hostPath = join(dir, "host.sock");
	// Short, since a socket's path has a limit a test's folder can pass.
	childPath = join(dir, "host.d", "a.sock");
	listeners = [];
	servers = [];
	asked = [];
	childAsked = [];
	viewed = [];
	reported = [];
	said = [];
	sink = undefined;
	attachWaits = undefined;
	hostAttach = undefined;
	hostViewed = [];
	routes = heldChildren();
	const childBackend: ControlBackend = {
		identity: child,
		execute: vi.fn(async (request) => {
			childAsked.push(request);
			if (request.op === "attach") await attachWaits;
			if (request.op === "list")
				return { sessions: [conversation(a)], host: child };
			return "sessionId" in request ? { sessionId: request.sessionId } : null;
		}),
	};
	listeners.push(
		await listenControl({
			path: childPath,
			backend: childBackend,
			report: (error) => reported.push(error),
			viewer: {
				attach(_request, given) {
					sink = given;
					return {
						input: (data) => viewed.push({ input: data }),
						resize: (rows, columns) => viewed.push({ rows, columns }),
						detach: () => viewed.push("detached"),
					};
				},
			},
		}),
	);
	routes.hold(conversation(a), { socket: childPath, identity: child });
	const hostBackend: ControlBackend = {
		identity: host,
		execute: vi.fn(async (request) => {
			asked.push(request);
			if (request.op === "attach") hostAttach?.(request.sessionId);
			if (request.op === "list")
				return { sessions: [conversation(b), conversation(c)], host };
			return "sessionId" in request ? { sessionId: request.sessionId } : null;
		}),
	};
	listeners.push(
		await listenControl({
			path: hostPath,
			backend: hostBackend,
			children: routes,
			report: (error) => reported.push(error),
			say: (words) => said.push(words),
			viewer: {
				attach(request) {
					hostViewed.push(request.sessionId);
					return {
						input: () => undefined,
						resize: () => undefined,
						detach: () => undefined,
					};
				},
			},
		}),
	);
});
afterEach(async () => {
	for (const server of servers) server.close();
	for (const listener of listeners.reverse()) await listener.close();
	await rm(dir, { recursive: true, force: true });
});

describe("a host with conversations in children", () => {
	it("passes a window's attach to the child, and its keys and frames both ways", async () => {
		const window = createConnection(hostPath);
		const seen = messages(window);
		const input = line({ type: "input", data: "hello" });
		// The attach, a whole frame after it and half of one more, in one write.
		window.write(attaching(a) + input + input.slice(0, 9));

		expect((await seen.next()).value).toMatchObject({
			id: "view",
			ok: true,
			result: { sessionId: a },
		});
		window.write(input.slice(9));
		window.write(line({ type: "resize", rows: 24, columns: 100 }));
		await vi.waitFor(() =>
			expect(viewed).toEqual([
				{ input: "hello" },
				{ input: "hello" },
				{ rows: 24, columns: 100 },
			]),
		);
		sink?.write("drawn");
		expect((await seen.next()).value).toEqual({
			type: "output",
			data: "drawn",
		});
		expect(asked, "the host's own thread runs none of it").toEqual([]);
		window.end();
		await vi.waitFor(() => expect(viewed).toContain("detached"));
		expect(reported, "nothing went wrong on the way").toEqual([]);
	});
	it("passes a window on to the child its attach woke the conversation in", async () => {
		// The wake the attach asks for starts the conversation in a child.
		hostAttach = (sessionId) =>
			routes.hold(conversation(sessionId), {
				socket: childPath,
				identity: child,
			});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b));

		expect((await seen.next()).value).toMatchObject({
			id: "view",
			ok: true,
			result: { sessionId: b },
		});
		await vi.waitFor(() =>
			expect(childAsked, "the child was asked to attach it").toEqual([
				expect.objectContaining({ op: "attach", sessionId: b }),
			]),
		);
		window.write(line({ type: "input", data: "hello" }));
		await vi.waitFor(() => expect(viewed).toEqual([{ input: "hello" }]));
		expect(hostViewed, "the host's own viewer drew none of it").toEqual([]);
		sink?.write("drawn");
		expect(
			(await seen.next()).value,
			"the child's drawing, with no second answer before it",
		).toEqual({ type: "output", data: "drawn" });
		window.end();
		await vi.waitFor(() => expect(viewed).toContain("detached"));
	});
	// 3e: a window that can join a child itself is told where, so what it
	// types and what it is drawn never cross this host's thread.
	it("names the child's socket to a window that joins children itself, and passes it nothing", async () => {
		const window = createConnection(hostPath);
		window.write(attaching(a, ["edit", DIRECT_ATTACH]));

		expect(
			await untilClosed(messages(window)),
			"one answer, then the end",
		).toEqual([
			{
				v: 1,
				id: "view",
				ok: true,
				result: { sessionId: a, socket: childPath },
			},
		]);
		expect(childAsked, "the child is asked nothing for it").toEqual([]);

		const there = createConnection(childPath);
		const seen = messages(there);
		there.write(attaching(a, ["edit", DIRECT_ATTACH]));
		expect((await seen.next()).value).toMatchObject({
			ok: true,
			result: { sessionId: a },
		});
		there.write(line({ type: "input", data: "hello" }));
		await vi.waitFor(() => expect(viewed).toEqual([{ input: "hello" }]));
		there.end();
		expect(asked, "the host's own thread runs none of it").toEqual([]);
		expect(reported).toEqual([]);
	});
	it("names the child's socket to such a window once its attach woke the conversation there", async () => {
		hostAttach = (sessionId) =>
			routes.hold(conversation(sessionId), {
				socket: childPath,
				identity: child,
			});
		const window = createConnection(hostPath);
		window.write(attaching(b, [DIRECT_ATTACH]));

		expect(await untilClosed(messages(window))).toEqual([
			{
				v: 1,
				id: "view",
				ok: true,
				result: { sessionId: b, socket: childPath },
			},
		]);
		expect(hostViewed, "the host's own viewer drew none of it").toEqual([]);
	});
	it("shows such a window a conversation it runs itself, naming no socket", async () => {
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b, [DIRECT_ATTACH]));

		expect((await seen.next()).value).toEqual({
			v: 1,
			id: "view",
			ok: true,
			result: { sessionId: b },
		});
		await vi.waitFor(() => expect(hostViewed).toEqual([b]));
		window.end();
	});
	it("says a child it can't reach to such a window, rather than name its socket", async () => {
		routes.hold(conversation(c), {
			socket: join(dir, "host.d", "gone.sock"),
			identity: child,
		});
		const window = createConnection(hostPath);
		window.write(attaching(c, [DIRECT_ATTACH]));

		const answer = (await messages(window).next()).value;
		expectRefused(answer, "child_unreachable");
		expect(answer, "no socket is named").not.toHaveProperty("result");
		window.end();
	});
	// F26: what a window sent after its attach was meant for the child.
	it("acts on nothing such a window sent after its attach once it names the child's socket", async () => {
		const window = createConnection(hostPath);
		window.write(
			attaching(a, [DIRECT_ATTACH]) +
				line({
					v: 1,
					id: "close",
					op: "close",
					sessionId: a,
					expectedHost: host,
				}),
		);

		expect(
			await untilClosed(messages(window)),
			"the redirect alone, not the close's answer",
		).toEqual([
			{
				v: 1,
				id: "view",
				ok: true,
				result: { sessionId: a, socket: childPath },
			},
		]);
		expect(childAsked, "no close passed on to the child").toEqual([]);
		expect(asked, "nor run by the host").toEqual([]);
	});
	// F57, F58: a socket kept paused never reads the window's end, so the
	// host held it till it closed; and half a line it sent is no fault.
	it("lets such a window's connection go once it ends, whatever it sent after its attach", async () => {
		const pipes = () =>
			process.getActiveResourcesInfo().filter((kind) => kind === "PipeWrap")
				.length;
		const before = pipes();
		const window = createConnection(hostPath);
		const seen = messages(window);
		const input = line({ type: "input", data: "hello" });
		// Half a line with the attach, and the rest after its answer.
		window.write(attaching(a, [DIRECT_ATTACH]) + input.slice(0, 9));
		expect((await seen.next()).value).toMatchObject({
			result: { sessionId: a, socket: childPath },
		});
		window.write(input.slice(9));
		await untilClosed(seen);
		await vi.waitFor(() =>
			expect(pipes(), "the host let its end of it go").toBe(before),
		);
		expect(reported, "half a line after the attach is no fault").toEqual([]);
	});

	it("asks the child to end its conversation under the child's own name", async () => {
		const reply = await asking("close", a);

		expect(reply).toMatchObject({ ok: true, result: { sessionId: a } });
		expect(childAsked).toEqual([
			expect.objectContaining({ op: "close", expectedHost: child }),
		]);
		expect(asked).toEqual([]);
	});
	// The children's host reads a child that dies before it answers an end
	// as ended by it, so the server notes each end it passes on.
	it("notes each end it passes on to a child, settling it with the child's answer", async () => {
		const noted: [string, unknown][] = [];
		// How many requests the child had heard as each was noted.
		routes.asking = (request) => {
			noted.push([request.op, childAsked.length]);
			return (reply) => noted.push([request.op, reply]);
		};
		const reply = await asking("close", a);
		await controlRequest(hostPath, {
			v: 1,
			id: "close",
			op: "close",
			sessionId: a,
			expectedHost: { ...host, owner: { pid: process.pid, startedAt: 9 } },
		});
		routes.hold(conversation(a), {
			socket: join(dir, "gone.sock"),
			identity: child,
		});
		const gone = await asking("abort", a);

		expect(
			noted,
			"one noted before each child heard, none for a stale host",
		).toEqual([
			["close", 0],
			["close", reply],
			["abort", 1],
			["abort", gone],
		]);
		expect(gone).toMatchObject({ error: { code: "child_unreachable" } });
	});
	// F84, F90: an end never sent ended nothing, so its mark goes; one
	// the child took before its window hung up may still end the turn.
	it("settles an end with nothing when its window is gone before the child is reached", async () => {
		const settled: unknown[] = [];
		routes.asking = () => {
			// The host closes as the end is passed on, so the window's
			// connection is gone before the child's connect lands.
			void listeners[1]?.close();
			return (reply) => settled.push(reply);
		};
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(
			line({
				v: 1,
				id: "close",
				op: "close",
				sessionId: a,
				expectedHost: host,
			}),
		);

		expect(await untilClosed(seen), "no answer to a window gone").toEqual([]);
		await vi.waitFor(() => expect(settled).toHaveLength(1));
		expect(settled, "never sent, so nothing ended").toEqual([undefined]);
		expect(childAsked, "the child never heard it").toEqual([]);
	});
	it("settles an end as unreached when its window hangs up while the child holds it", async () => {
		const settled: ControlReply[] = [];
		routes.asking = () => (reply) => {
			if (reply) settled.push(reply);
			else settled.push({ v: 1, id: "never sent", ok: true, result: null });
		};
		let heard = false;
		await strangeChild(b, () => {
			heard = true;
		});
		const window = createConnection(hostPath);
		window.write(
			line({
				v: 1,
				id: "close",
				op: "close",
				sessionId: b,
				expectedHost: host,
			}),
		);
		await vi.waitFor(() => expect(heard, "the child took it").toBe(true));

		window.destroy();

		await vi.waitFor(() => expect(settled).toHaveLength(1));
		const [reply] = settled as [ControlReply];
		expect(reply, "the child may still end the turn").toMatchObject({
			ok: false,
			error: { code: "child_unreachable" },
		});
		expect(madeByHost(reply), "the host's word, not the child's").toBe(true);
	});
	it("passes a heap snapshot to the child without who asked, saying who in its own journal", async () => {
		const reply = await controlRequest(hostPath, {
			v: 1,
			id: "h",
			op: "heap-snapshot",
			sessionId: a,
			by: "scripts/host-memory.ts",
		});

		expect(reply).toMatchObject({ ok: true, result: { sessionId: a } });
		expect(childAsked).toStrictEqual([
			{ v: 1, id: "h", op: "heap-snapshot", sessionId: a },
		]);
		expect(said).toEqual([
			expect.stringMatching(
				`\\(${a}\\): a heap snapshot of its process, asked by what named itself scripts/host-memory\\.ts over the control socket, passed on to its child$`,
			),
		]);
		expect(asked).toEqual([]);
	});
	it("passes on a heap snapshot's ask to keep its raw file, which only the child can keep, saying so in its own journal", async () => {
		const reply = await controlRequest(hostPath, {
			v: 1,
			id: "h",
			op: "heap-snapshot",
			sessionId: a,
			by: "scripts/host-memory.ts",
			keepRaw: true,
		});

		expect(reply).toMatchObject({ ok: true, result: { sessionId: a } });
		expect(childAsked).toStrictEqual([
			{ v: 1, id: "h", op: "heap-snapshot", sessionId: a, keepRaw: true },
		]);
		expect(said).toEqual([
			expect.stringMatching(
				`\\(${a}\\): a heap snapshot of its process, asked by what named itself scripts/host-memory\\.ts over the control socket, keeping its raw file once summed, passed on to its child$`,
			),
		]);
	});
	it("has a child on code older than who asks write a snapshot all the same", async () => {
		// A child started before `by` on a heap snapshot reads one carrying
		// it as no request at all, as its strict schema does.
		await strangeChild(b, (socket, request) => {
			socket.write(
				"by" in request
					? line({
							v: 1,
							id: null,
							ok: false,
							error: {
								code: "invalid_request",
								message: "Invalid host control request",
							},
						})
					: line({
							v: 1,
							id: request.id,
							ok: true,
							result: { sessionId: b },
						}),
			);
		});

		const reply = await controlRequest(hostPath, {
			v: 1,
			id: "h",
			op: "heap-snapshot",
			sessionId: b,
			by: "scripts/host-memory.ts",
		});

		expect(reply).toMatchObject({ ok: true, result: { sessionId: b } });
	});
	it("tells the asker of a raw file kept that a child older than keeping refused it unread, so it asks again without", async () => {
		// F5 on #2492: scripts/host-memory.ts asks again without keepRaw.
		await strangeChild(b, (socket) => socket.write(line(UNREAD)));

		const reply = await controlRequest(hostPath, {
			v: 1,
			id: "h",
			op: "heap-snapshot",
			sessionId: b,
			keepRaw: true,
		});

		expect(reply).toMatchObject({
			id: "h",
			ok: false,
			error: { code: "invalid_request" },
		});
	});
	it("says a child that refused any other request unread doesn't answer", async () => {
		// F36/F43 on #2492: a spawn told invalid_request sheds the fence's
		// first stage and asks again, so only a heap snapshot is told it.
		await strangeChild(b, (socket) => socket.write(line(UNREAD)));

		const reply = await asking("close", b);

		expectRefused(reply, "child_unreachable");
	});
	it("says an asker that didn't name itself, and refuses one named past 128 characters before the child hears of it", async () => {
		const unnamed = await controlRequest(hostPath, {
			v: 1,
			id: "h",
			op: "heap-snapshot",
			sessionId: a,
		});
		const long = await new Promise<unknown>((resolve) => {
			// The client checks a request as the host does, so it is sent raw.
			const caller = createConnection(hostPath);
			const seen = messages(caller);
			caller.write(
				line({
					v: 1,
					id: "h2",
					op: "heap-snapshot",
					sessionId: a,
					by: "x".repeat(129),
				}),
			);
			void seen.next().then(({ value }) => {
				caller.end();
				resolve(value);
			});
		});

		expect(unnamed).toMatchObject({ ok: true, result: { sessionId: a } });
		expect(said).toEqual([
			expect.stringContaining(
				"a heap snapshot of its process, asked by a control request that didn't say who sent it, passed on to its child",
			),
		]);
		expectRefused(long, "invalid_request");
		expect(childAsked, "only the one named in time").toHaveLength(1);
	});
	it("ends a child's conversation asked under the child's name, as the child lists it", async () => {
		// The machine's host registry, and so a mesh presence, names the
		// child's process for a conversation a child runs.
		const reply = await asking("close", a, child);

		expect(reply).toMatchObject({ ok: true, result: { sessionId: a } });
		expect(childAsked).toEqual([
			expect.objectContaining({ op: "close", expectedHost: child }),
		]);
		expect(asked).toEqual([]);
	});
	it("refuses one child's name for a conversation another child runs", async () => {
		const other: HostIdentity = {
			key: "work-background",
			owner: { pid: process.pid, startedAt: 3 },
		};
		const reached: unknown[] = [];
		await strangeChild(c, (_socket, request) => reached.push(request), other);

		const reply = await asking("close", c, child);

		expectRefused(reply, "stale_host");
		expect(reached, "the child running it was never asked").toEqual([]);
		expect(childAsked).toEqual([]);
		expect(asked).toEqual([]);
	});
	it("refuses a child's name for a conversation this host runs itself", async () => {
		const reply = await asking("close", b, child);

		expectRefused(reply, "stale_host");
		expect(asked).toEqual([]);
	});
	it("answers what is asked after a child's answer itself, on the same connection", async () => {
		const caller = createConnection(hostPath);
		const seen = messages(caller);
		caller.write(
			line({
				v: 1,
				id: "abort",
				op: "abort",
				sessionId: a,
				expectedHost: host,
			}),
		);
		expect((await seen.next()).value).toMatchObject({ id: "abort", ok: true });
		caller.write(line({ v: 1, id: "list", op: "list" }));

		expect((await seen.next()).value).toMatchObject({
			id: "list",
			result: { host },
		});
		expect(asked, "the host answered the list").toEqual([
			expect.objectContaining({ op: "list" }),
		]);
		caller.end();
	});
	it("refuses a request naming another host before the child hears of it", async () => {
		const reply = await controlRequest(hostPath, {
			v: 1,
			id: "close",
			op: "close",
			sessionId: a,
			expectedHost: { ...host, owner: { pid: process.pid, startedAt: 9 } },
		});

		expectRefused(reply, "stale_host");
		expect(childAsked).toEqual([]);
	});
	it("says a child answering as another process doesn't answer, not that the caller's host changed", async () => {
		await strangeChild(b, (socket, request) => {
			socket.write(
				line({
					v: 1,
					id: request.id,
					ok: false,
					error: { code: "stale_host", message: "refresh discovery" },
				}),
			);
		});
		const reply = await asking("close", b);

		expectRefused(reply, "child_unreachable");
	});
	it("keeps a conversation the host runs itself on the host", async () => {
		const reply = await asking("abort", b);

		expect(reply).toMatchObject({ ok: true, result: { sessionId: b } });
		expect(asked).toEqual([expect.objectContaining({ sessionId: b })]);
		expect(childAsked).toEqual([]);
	});
	it("lists the children's conversations with its own, each once", async () => {
		routes.hold(conversation(b), { socket: childPath, identity: child });
		routes.update({ ...conversation(b), state: "busy" });
		const reply = await controlRequest(hostPath, {
			v: 1,
			id: "list",
			op: "list",
		});

		expect(reply).toMatchObject({
			ok: true,
			result: {
				host,
				sessions: [
					conversation(c),
					conversation(a),
					{ ...conversation(b), state: "busy" },
				],
			},
		});
	});
	it("says a child that doesn't answer doesn't, and the host's own keep answering", async () => {
		routes.hold(conversation(a), {
			socket: join(dir, "gone.sock"),
			identity: child,
		});
		const gone = await asking("abort", a);
		routes.drop(a);
		const back = await asking("abort", a);

		expectRefused(gone, "child_unreachable");
		expect(back, "a dropped route is the host's again").toMatchObject({
			ok: true,
		});
	});
	it("says a child that takes a request and ends without answering doesn't answer", async () => {
		await strangeChild(b, (socket) => socket.destroy());
		const reply = await asking("close", b);

		expectRefused(reply, "child_unreachable");
	});
	it("tells a window why when the child running its conversation ends under it", async () => {
		let childSide: Socket | undefined;
		await strangeChild(b, (socket, request) => {
			childSide = socket;
			socket.write(line({ v: 1, id: request.id, ok: true, result: {} }));
		});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b));
		expect((await seen.next()).value).toMatchObject({ ok: true });
		childSide?.destroy();

		expect((await seen.next()).value).toMatchObject({ type: "detached" });
		expect((await seen.next()).done, "the window's connection ends").toBe(true);
		expect(said).toEqual([expect.stringContaining("ended under")]);
	});
	it("tells a window attached through it that it restarts once the child's frame ends, and leaves the child", async () => {
		let childSide: Socket | undefined;
		await strangeChild(b, (socket, request) => {
			childSide = socket;
			socket.write(line({ v: 1, id: request.id, ok: true, result: {} }));
		});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b));
		expect((await seen.next()).value).toMatchObject({ ok: true });
		const frame = line({ type: "output", data: "drawn" });
		childSide?.write(frame.slice(0, 10));
		// The half frame reaches the host before it is told it restarts.
		await new Promise((resolve) => setTimeout(resolve, 50));

		const told = listeners[1]?.restarting();
		childSide?.write(frame.slice(10));
		expect((await seen.next()).value, "the frame it was being sent").toEqual({
			type: "output",
			data: "drawn",
		});
		expect((await seen.next()).value).toEqual({ type: "restarting" });
		expect((await seen.next()).done, "the window's connection ends").toBe(true);
		await told;
	});
	// On 7 December three windows a restarting host dropped dialled
	// again and woke the parked conversations their children had kept.
	it("tells the child, for a window attached through it, that it restarts, so the child knows the window is coming back", async () => {
		let heard = "";
		let ended = false;
		await strangeChild(b, (socket, request) => {
			socket.on("data", (chunk) => {
				heard += String(chunk);
			});
			socket.on("end", () => {
				ended = true;
			});
			socket.write(line({ v: 1, id: request.id, ok: true, result: {} }));
		});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b));
		expect((await seen.next()).value).toMatchObject({ ok: true });

		const told = listeners[1]?.restarting();
		expect((await seen.next()).value).toEqual({ type: "restarting" });
		await told;

		await vi.waitFor(() =>
			expect(ended, "the child's end of the window closes").toBe(true),
		);
		expect(heard, "the last thing it hears of the window").toBe(
			line({ type: "leave", why: "restarting" }),
		);
	});
	it("tells a window nothing more when the child that sent it to join again ends, so it joins the fresh child", async () => {
		let childSide: Socket | undefined;
		await strangeChild(b, (socket, request) => {
			childSide = socket;
			socket.write(line({ v: 1, id: request.id, ok: true, result: {} }));
		});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b));
		expect((await seen.next()).value).toMatchObject({ ok: true });

		// As a child rolling onto new code under a window says it and goes.
		childSide?.end(
			`${line({ type: "output", data: "\r\nmoved\r\n" })}${line({ type: "restarting" })}`,
		);

		expect((await seen.next()).value).toEqual({
			type: "output",
			data: "\r\nmoved\r\n",
		});
		expect((await seen.next()).value).toEqual({ type: "restarting" });
		expect(
			(await seen.next()).done,
			"the window's connection ends, with no detached",
		).toBe(true);
	});
	it("answers an attach before it says it restarts, when it restarts while the child is answering", async () => {
		let answer: () => void = () => undefined;
		attachWaits = new Promise((resolve) => {
			answer = resolve;
		});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(a));
		await vi.waitFor(() =>
			expect(childAsked).toEqual([expect.objectContaining({ op: "attach" })]),
		);

		const told = listeners[1]?.restarting();
		answer();
		expect((await seen.next()).value).toMatchObject({ id: "view", ok: true });
		expect((await seen.next()).value).toEqual({ type: "restarting" });
		await told;
		await vi.waitFor(() => expect(viewed).toContain("detached"));
	});
	it("stops reading a child whose window reads nothing, rather than keep what it draws", async () => {
		const DRAWN = 64 * 1024 * 1024;
		let childSide: Socket | undefined;
		await strangeChild(b, (socket, request) => {
			childSide = socket;
			socket.write(line({ v: 1, id: request.id, ok: true, result: {} }));
			socket.write(Buffer.alloc(DRAWN, 0x61));
		});
		const window = createConnection(hostPath);
		const seen = messages(window);
		window.write(attaching(b));
		expect((await seen.next()).value).toMatchObject({ ok: true });
		window.pause();
		// Time for a host that kept reading to drain the child: what is
		// measured is that nothing drains while the window reads nothing.
		await new Promise((resolve) => setTimeout(resolve, 300));

		expect(
			childSide?.writableLength,
			"most of what it drew still waits in the child",
		).toBeGreaterThan(DRAWN / 2);
		window.destroy();
	});
});

describe("a host's memory with conversations in children", () => {
	const at = "2026-11-24T07:30:00.000Z";
	// A child of its own pid, so a Pss read for the host's shows as wrong.
	const running: HostIdentity = {
		...child,
		owner: { pid: process.pid + 1, startedAt: 2 },
	};
	// The host answering for itself, a conversation it runs parked among them.
	const own: ControlBackend = {
		identity: host,
		execute: async () => ({
			host,
			own: { heap: { used: 1, limit: 2, at } },
			sessions: [{ sessionId: b, state: "parked" }],
		}),
	};
	async function measured(pss: ReadPss) {
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		held.update(conversation(a), { used: 200, limit: 4000 });
		return listingChildren(own, held, pss).execute({
			v: 1,
			id: "m",
			op: "memory",
		});
	}

	it("answers a child's last heap and the Pss read for its process", async () => {
		const read: HostIdentity["owner"][] = [];
		const answer = await measured(async (owner) => {
			read.push(owner);
			return 3000;
		});

		expect(answer).toStrictEqual({
			host,
			own: { heap: { used: 1, limit: 2, at } },
			sessions: [
				{ sessionId: b, state: "parked" },
				{
					sessionId: a,
					state: "idle",
					heap: { used: 200, limit: 4000, at },
					pss: 3000,
				},
			],
		});
		expect(read, "the child's own process, not the host's").toEqual([
			running.owner,
		]);
		expect(parseMemoryResult(answer), "as a client reads it").toStrictEqual(
			answer,
		);
	});
	it("answers a list without a child's heap, which a client reading it strictly would refuse", async () => {
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		held.update(conversation(a), { used: 200, limit: 4000 });
		const listing: ControlBackend = {
			identity: host,
			execute: async () => ({ host, sessions: [] }),
		};

		const answer = await listingChildren(
			listing,
			held,
			async () => 3000,
		).execute({
			v: 1,
			id: "l",
			op: "list",
		});

		expect(parseListResult(answer)).toStrictEqual({
			host,
			sessions: [conversation(a)],
		});
	});
	it("answers no Pss for a child gone before it was read, keeping its heap", async () => {
		const answer = await measured(async () => undefined);

		expect(answer).toStrictEqual({
			host,
			own: { heap: { used: 1, limit: 2, at } },
			sessions: [
				{ sessionId: b, state: "parked" },
				{ sessionId: a, state: "idle", heap: { used: 200, limit: 4000, at } },
			],
		});
	});
	it("keeps a child's last heap through a state line that carries none", () => {
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		held.update(conversation(a), { used: 200, limit: 4000 });

		held.update({ ...conversation(a), state: "busy" });

		expect(held.held()).toStrictEqual([
			{
				conversation: { ...conversation(a), state: "busy" },
				route: { socket: childPath, identity: running },
				heap: { used: 200, limit: 4000, at },
			},
		]);
	});
	it("reads a child's Pss only while its pid is the process that started", async () => {
		const owner = { pid: 4242, startedAt: 1, startTicks: 700 };
		const proc = (ticks: number | undefined, pss = 3000) => ({
			pss: async (pid: number) => (pid === 4242 ? pss : undefined),
			startTicks: async (pid: number) => (pid === 4242 ? ticks : undefined),
		});

		expect(await childPss(owner, proc(700)), "still the child").toBe(3000);
		expect(await childPss(owner, proc(701)), "its pid reused").toBeUndefined();
		expect(
			await childPss(owner, proc(undefined)),
			"gone between the two reads",
		).toBeUndefined();
		expect(
			await childPss({ pid: 4242, startedAt: 1 }, proc(700)),
			"an owner kept without ticks to tell",
		).toBeUndefined();
	});
	it("reads a child's ticks once its Pss is read, so a pid taken between the two is caught", async () => {
		const owner = { pid: 4242, startedAt: 1, startTicks: 700 };
		// The pid is taken by another process by the time its Pss is read,
		// so ticks read first, or beside it, still name the child.
		let taken = false;
		const proc = {
			pss: async () => {
				await Promise.resolve();
				taken = true;
				return 3000;
			},
			startTicks: async () => (taken ? 701 : 700),
		};

		expect(await childPss(owner, proc)).toBeUndefined();
	});
	it("gives each child the Pss read for its own process", async () => {
		const other = {
			...running,
			owner: { ...running.owner, pid: running.owner.pid + 1 },
		};
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		held.hold(conversation(b), { socket: childPath, identity: other });

		const answer = await listingChildren(
			own,
			held,
			async (owner) => owner.pid * 10,
		).execute({ v: 1, id: "m", op: "memory" });

		expect(parseMemoryResult(answer).sessions).toStrictEqual([
			{ sessionId: a, state: "idle", pss: running.owner.pid * 10 },
			{ sessionId: b, state: "idle", pss: other.owner.pid * 10 },
		]);
	});
	it("answers without a child's Pss still unread once its wait has passed, the rest read", async () => {
		const other = {
			...running,
			owner: { ...running.owner, pid: running.owner.pid + 1 },
		};
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		held.hold(conversation(b), { socket: childPath, identity: other });

		const answer = await listingChildren(
			own,
			held,
			(owner) =>
				owner.pid === running.owner.pid
					? new Promise<number | undefined>(() => {})
					: Promise.resolve(3000),
			20,
		).execute({ v: 1, id: "m", op: "memory" });

		expect(parseMemoryResult(answer)).toStrictEqual({
			host,
			own: { heap: { used: 1, limit: 2, at } },
			sessions: [
				{ sessionId: a, state: "idle" },
				{ sessionId: b, state: "idle", pss: 3000 },
			],
		});
	});
	it("answers every child queued behind a stuck read within one wait, each unread", async () => {
		const second = {
			...running,
			owner: { ...running.owner, pid: running.owner.pid + 1 },
		};
		const third = {
			...running,
			owner: { ...running.owner, pid: running.owner.pid + 2 },
		};
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		held.hold(conversation(b), { socket: childPath, identity: second });
		held.hold(conversation(c), { socket: childPath, identity: third });
		const queued = oneReadAtOnce((pid) =>
			pid === running.owner.pid
				? new Promise<number | undefined>(() => {})
				: Promise.resolve(3000),
		);

		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			let answer: unknown;
			const asked = listingChildren(own, held, (owner) => queued(owner.pid), 50)
				.execute({ v: 1, id: "m", op: "memory" })
				.then((given) => {
					answer = given;
				});
			await vi.advanceTimersByTimeAsync(50);

			expect(answer, "answered once one wait has passed").toBeDefined();
			expect(parseMemoryResult(answer).sessions).toStrictEqual([
				{ sessionId: a, state: "idle" },
				{ sessionId: b, state: "idle" },
				{ sessionId: c, state: "idle" },
			]);
			await asked;
		} finally {
			vi.useRealTimers();
		}
	});
	it("reads each child's Pss through the host's own reads unless given another", async () => {
		const held = heldChildren(() => new Date(at));
		held.hold(conversation(a), { socket: childPath, identity: running });
		const through = vi.spyOn(hostProcReads, "pss");
		try {
			await listingChildren(own, held).execute({ v: 1, id: "m", op: "memory" });

			expect(through).toHaveBeenCalledWith(running.owner.pid);
		} finally {
			through.mockRestore();
		}
	});
	it("gives a pid's read in progress to each caller of the host's own reads", async () => {
		const first = hostProcReads.pss(running.owner.pid);
		const again = hostProcReads.pss(running.owner.pid);

		expect(again, "one read, shared").toBe(first);
		await first;
	});
	describe("one read at once", () => {
		/** A read of each pid that settles only when the test says. */
		function held() {
			const started: number[] = [];
			const settle = new Map<number, (pss: number) => void>();
			const read = (pid: number) => {
				started.push(pid);
				return new Promise<number | undefined>((resolve) =>
					settle.set(pid, resolve),
				);
			};
			return { started, settle, read };
		}

		it("starts a read only once the one before it has settled", async () => {
			const reads = held();
			const pss = oneReadAtOnce(reads.read);

			const first = pss(1);
			const second = pss(2);
			await vi.waitFor(() =>
				expect(reads.started, "the second held back").toEqual([1]),
			);
			reads.settle.get(1)?.(100);

			expect(await first).toBe(100);
			await vi.waitFor(() => expect(reads.started).toEqual([1, 2]));
			reads.settle.get(2)?.(200);
			expect(await second).toBe(200);
		});
		it("gives a pid's read in progress to each caller asking for it meanwhile", async () => {
			const reads = held();
			const pss = oneReadAtOnce(reads.read);

			const asked = [pss(1), pss(1), pss(1)];
			await vi.waitFor(() => expect(reads.started).toEqual([1]));
			reads.settle.get(1)?.(100);

			expect(await Promise.all(asked)).toEqual([100, 100, 100]);
			expect(reads.started, "read once").toEqual([1]);
		});
		it("gives a read pending past the wait to no later caller, nor one queued behind it", async () => {
			const reads = held();
			let clock = 0;
			const pss = oneReadAtOnce(reads.read, 50, () => clock);
			const stuck = pss(1);
			const queued = pss(2);
			await vi.waitFor(() => expect(reads.started).toEqual([1]));

			clock = 49;
			expect(pss(1), "within the wait, shared").toBe(stuck);
			expect(pss(2), "within the wait, shared").toBe(queued);
			clock = 50;
			const late = pss(1);
			const lateQueued = pss(2);
			const lateNew = pss(3);

			expect(late, "past the wait").not.toBe(stuck);
			expect(lateQueued, "past the wait").not.toBe(queued);
			expect(await late).toBeUndefined();
			expect(await lateQueued).toBeUndefined();
			expect(await lateNew, "a pid first asked behind it").toBeUndefined();

			reads.settle.get(1)?.(100);
			expect(await stuck).toBe(100);
			await vi.waitFor(() => expect(reads.started).toEqual([1, 2]));
			reads.settle.get(2)?.(200);
			expect(await queued).toBe(200);
			// A read queued for the late pid would start once the queue drains.
			await new Promise(setImmediate);
			expect(reads.started, "nothing queued for a late pid").toEqual([1, 2]);
			const fresh = pss(3);
			await vi.waitFor(() =>
				expect(reads.started, "no read queued for a late caller").toEqual([
					1, 2, 3,
				]),
			);
			reads.settle.get(3)?.(300);
			expect(await fresh).toBe(300);
		});
		it("times its wait on a clock the wall clock's steps don't move", async () => {
			const reads = held();
			vi.useFakeTimers({ toFake: ["Date"], now: 0 });
			try {
				const pss = oneReadAtOnce(reads.read, 1);
				const stuck = pss(1);
				// A real pause, the wall clock frozen, so only a clock it doesn't move passes the wait.
				await new Promise((resolve) => setTimeout(resolve, 20));

				expect(pss(1), "past the wait, the wall clock still").not.toBe(stuck);
			} finally {
				vi.useRealTimers();
			}
		});
		it("reads a pid afresh once its last read has settled, even one that failed", async () => {
			let reads = 0;
			const pss = oneReadAtOnce(async () => {
				reads += 1;
				if (reads === 1) throw new Error("refused");
				return reads * 100;
			});

			await expect(pss(1)).rejects.toThrow("refused");
			expect(await pss(1)).toBe(200);
			expect(await pss(1)).toBe(300);
		});
	});
	it.runIf(process.platform === "linux")(
		"reads a child's Pss from procfs only while its pid is still the process that started",
		async () => {
			const ticks = startTicksFromProcSync(process.pid);
			const self = { pid: process.pid, startedAt: 1, startTicks: ticks };

			expect(await childPss(self), "this process").toBeGreaterThan(1024 * 1024);
			expect(
				await childPss({ ...self, startTicks: (ticks ?? 0) + 1 }),
				"its pid taken by another process",
			).toBeUndefined();
			expect(
				await childPss({ ...self, pid: 2 ** 22 + 1 }),
				"no such process, past the kernel's highest pid",
			).toBeUndefined();
		},
	);
});
