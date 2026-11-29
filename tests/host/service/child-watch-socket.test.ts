/** A child's watch served on its socket, over a real SessionHost. */
import { mkdtemp, rm } from "node:fs/promises";
import { createConnection, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionHost } from "../../../host/engine/index.ts";
import {
	type ChildLifeOptions,
	childLife,
} from "../../../host/service/child.ts";
import { jsonLines } from "../../../host/service/framing.ts";
import { parseWatchLine } from "../../../host/service/protocol.ts";
import { listenControl } from "../../../host/service/server.ts";

const KEY = "work-background";
const A = "a0000000-0000-4000-8000-000000000001";
const OWNER = { pid: process.pid, startedAt: 1 };

let runtime: string;
beforeEach(async () => {
	runtime = await mkdtemp(join(tmpdir(), "child-watch-"));
});
afterEach(async () => {
	await rm(runtime, { recursive: true, force: true });
});

function entry(id = A) {
	return {
		sessionId: id,
		file: join(runtime, `${id}.jsonl`),
		cwd: runtime,
		attended: false,
		since: "2026-11-19T21:00:00.000Z",
	};
}

async function* messages(socket: Socket) {
	const frames = jsonLines();
	for await (const chunk of socket)
		for (const value of frames.push(
			typeof chunk === "string" ? Buffer.from(chunk) : chunk,
		))
			yield value;
	frames.end();
}

/**
 * A child's life over a real SessionHost, its watch served on a socket,
 * with `more` of the life's options; `run` gets the host, the socket's
 * path and the life, and everything is taken down after.
 */
async function overSocket(
	more: Partial<ChildLifeOptions>,
	run: (child: {
		host: SessionHost;
		path: string;
		life: ReturnType<typeof childLife>;
	}) => Promise<void>,
) {
	// The host tells its life of a change as it is made, before it is set.
	let made: SessionHost | undefined;
	const life = childLife({
		version: "/harness",
		identity: () => made && { key: made.key, owner: made.owner },
		conversations: () => made?.list() ?? [],
		entry,
		heap: () => ({ used: 1, limit: 2 }),
		...more,
	});
	const host: SessionHost = new SessionHost({
		key: KEY,
		owner: OWNER,
		registryDir: join(runtime, "registry"),
		changes: life,
	});
	made = host;
	const path = join(runtime, "child.sock");
	const listener = await listenControl({
		path,
		backend: {
			identity: { key: host.key, owner: host.owner },
			execute: async () => null,
		},
		watch: life.watch,
		report: vi.fn(),
	});
	try {
		await run({ host, path, life });
	} finally {
		life.dispose();
		await listener.close();
		host.dispose();
	}
}

/** A watch asked on a fresh connection to `path`, and what it hears. */
function watchOn(path: string) {
	const socket = createConnection(path);
	socket.write(`${JSON.stringify({ v: 1, id: "w", op: "watch" })}\n`);
	return { socket, heard: messages(socket) };
}

/** Register conversation A in `host`, as a start or open does. */
function registerA(host: SessionHost) {
	host.register({
		id: A,
		file: join(runtime, A),
		cwd: runtime,
		env: {},
		close: () => undefined,
	});
}

/** Every line heard up to and with the ending. */
async function untilEnding(heard: AsyncGenerator<unknown>) {
	const rest: unknown[] = [];
	for await (const line of heard) {
		rest.push(line);
		if (parseWatchLine(line).type === "ending") break;
	}
	return rest;
}

describe("a child's watch over its socket", () => {
	it("answers once its host holds the conversation, then streams its lines to its ending", async () => {
		await overSocket({ aloneWithin: 10 }, async ({ host, path }) => {
			const { socket, heard } = watchOn(path);
			registerA(host);
			const answer = await heard.next();
			expect(answer.value).toMatchObject({
				v: 1,
				id: "w",
				ok: true,
				result: { conversation: { sessionId: A } },
			});
			await host.stop(A, "parked while idle");
			expect((await untilEnding(heard)).at(-1)).toEqual({
				type: "ending",
				why: "parked",
			});
			socket.destroy();
		});
	});

	it("says released for a close that hands the conversation on, as the host says it", async () => {
		await overSocket({}, async ({ host, path }) => {
			const { socket, heard } = watchOn(path);
			registerA(host);
			await heard.next();
			await host.close(A, "let go to plain pi", true);
			expect((await untilEnding(heard)).at(-1)).toEqual({
				type: "ending",
				why: "released",
			});
			socket.destroy();
		});
	});

	it("refuses a watch it never answered, then sends the ending as a line and hangs up", async () => {
		await overSocket(
			{ aloneWithin: 10, resumes: true },
			async ({ path, life }) => {
				const { heard } = watchOn(path);
				life.resumed("parked");
				const all: unknown[] = [];
				for await (const line of heard) all.push(line);
				expect(all).toEqual([
					expect.objectContaining({
						id: "w",
						ok: false,
						error: expect.objectContaining({ code: "ending" }),
					}),
					{ type: "ending", why: "parked" },
				]);
			},
		);
	});
});
