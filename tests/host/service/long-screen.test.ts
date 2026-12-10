/**
 * A long conversation's screen sent to a viewer that joins: over a real
 * socket, read by the host's own reader of frames, which holds each to
 * a megabyte.
 */

import { mkdtemp, rm } from "node:fs/promises";
import { createConnection, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { jsonLines } from "../../../host/service/framing.ts";
import { listenControl } from "../../../host/service/server.ts";
import { terminalBridge } from "../../../host/service/viewer.ts";
import { ViewerTerminal } from "../../../lib/core/viewer/terminal.ts";
import { isRecord } from "../../../lib/internal/record.ts";

const session = "a0000000-0000-4000-8000-000000000001";

let dir: string;
let listener: Awaited<ReturnType<typeof listenControl>> | undefined;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "long-screen-"));
});

afterEach(async () => {
	await listener?.close();
	listener = undefined;
	await rm(dir, { recursive: true, force: true });
});

/** Each frame a socket is sent, read as the host reads one. */
async function* framesOf(socket: Socket) {
	const frames = jsonLines();
	for await (const chunk of socket)
		for (const value of frames.push(
			typeof chunk === "string" ? Buffer.from(chunk) : chunk,
		))
			yield value;
}

describe("a long screen sent to a viewer that joins", () => {
	it("is said in the journal where the host hangs up on a window too far behind for what its screen drew", async () => {
		const said: string[] = [];
		const path = join(dir, "host.sock");
		listener = await listenControl({
			path,
			backend: {
				identity: { key: "work-attended", owner: { pid: 1, startedAt: 1 } },
				execute: async () => null,
			},
			viewer: {
				attach: (_request, sink) => {
					sink.write("x".repeat(4 * 1024 * 1024 + 1));
					return { input: () => {}, resize: () => {}, detach: () => {} };
				},
			},
			report: () => {},
			say: (line) => said.push(line),
		});
		const socket = createConnection(path);
		const frames = framesOf(socket);
		socket.write(
			`${JSON.stringify({ v: 1, id: "view", op: "attach", sessionId: session, rows: 20, columns: 80 })}\n`,
		);

		expect((await frames.next()).value).toMatchObject({ ok: true });
		expect((await frames.next()).done, "the host hung up").toBe(true);
		expect(said).toEqual([
			expect.stringMatching(
				new RegExp(
					`^${session}: hung up on it [0-9]+ bytes behind, with 4194305 more to send$`,
				),
			),
		]);
	});

	it("goes in frames small enough for a reader of the host's frames, none cut inside a character", async () => {
		// Escapes, which JSON writes as six bytes each, then characters of
		// two units, the first at an odd place so a cut at an even one
		// would fall inside a character.
		const screen = `${"\x1b[0m".repeat(120_000)}${"\u{1f642}".repeat(200_000)}end`;
		const terminal: ViewerTerminal = new ViewerTerminal(session, () => {
			terminal.write(screen);
		});
		terminal.start(
			() => {},
			() => {},
		);
		const path = join(dir, "host.sock");
		listener = await listenControl({
			path,
			backend: {
				identity: { key: "work-attended", owner: { pid: 1, startedAt: 1 } },
				execute: async () => null,
			},
			viewer: terminalBridge(() => terminal),
			report: () => {},
		});
		const socket = createConnection(path);
		const frames = framesOf(socket);
		socket.write(
			`${JSON.stringify({ v: 1, id: "view", op: "attach", sessionId: session, rows: 20, columns: 80 })}\n`,
		);
		expect((await frames.next()).value).toMatchObject({ ok: true });

		let drawn = "";
		const bytes: number[] = [];
		const cutInside: number[] = [];
		while (!drawn.endsWith("end")) {
			const next = (await frames.next()).value;
			if (!isRecord(next) || typeof next.data !== "string")
				throw new Error("The screen ended before it was whole");
			bytes.push(Buffer.byteLength(JSON.stringify(next)));
			if (/[\ud800-\udbff]$/.test(next.data)) cutInside.push(bytes.length);
			drawn += next.data;
		}

		expect(drawn).toBe(`\x1b[>7u\x1b[?2004h${screen}`);
		expect(bytes.length).toBeGreaterThan(1);
		expect(Math.max(...bytes)).toBeLessThan(1024 * 1024);
		expect(cutInside).toEqual([]);
		socket.end();
		terminal.dispose();
	});
});
