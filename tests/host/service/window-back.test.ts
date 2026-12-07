/**
 * A window coming back to a conversation parked in this process views
 * it parked again: nothing is asked of the backend, so nothing wakes,
 * and a key still does. Any other window's attach is the backend's.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { createConnection, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ControlBackend } from "../../../host/service/dispatch.ts";
import { jsonLines } from "../../../host/service/framing.ts";
import { listenControl } from "../../../host/service/server.ts";
import { terminalBridge } from "../../../host/service/viewer.ts";
import { windowsComeBack } from "../../../host/service/window-back.ts";
import { ViewerTerminal } from "../../../lib/core/viewer/terminal.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { until } from "../../support/until.ts";

const S = "a0000000-0000-4000-8000-000000000001";
const attach = {
	v: 1,
	id: "view",
	op: "attach",
	sessionId: S,
	rows: 20,
	columns: 80,
	window: "w1",
} as const;

/** A backend that records what it is asked and answers each attach. */
function recording() {
	const execute = vi.fn<ControlBackend["execute"]>(async (request) =>
		"sessionId" in request ? { sessionId: request.sessionId } : null,
	);
	const backend: ControlBackend = {
		identity: { key: "work-background", owner: { pid: 1, startedAt: 1 } },
		execute,
	};
	const attaches = () =>
		execute.mock.calls.filter(([request]) => request.op === "attach").length;
	return { backend, execute, attaches };
}

describe("a window's attach, before the backend hears it", () => {
	it("is answered here, and said, where its window is coming back", async () => {
		const { backend, execute } = recording();
		const said: string[] = [];
		const wrapped = windowsComeBack(
			backend,
			{ returning: () => true },
			(line) => said.push(line),
		);

		await expect(wrapped.execute(attach)).resolves.toEqual({ sessionId: S });

		expect(
			execute,
			"nothing asked the backend to wake it",
		).not.toHaveBeenCalled();
		expect(said).toEqual([
			`${sessionAddress(S)} (${S}): its window came back inside a minute of its host saying it restarts, so it joins it as it stands and nothing wakes; a key wakes one parked`,
		]);
	});

	it("is the backend's, which wakes it, for any other window", async () => {
		const { backend, execute } = recording();
		const said: string[] = [];
		const wrapped = windowsComeBack(
			backend,
			{ returning: (request) => request.window === "w2" },
			(line) => said.push(line),
		);

		await expect(wrapped.execute(attach)).resolves.toEqual({ sessionId: S });

		expect(execute).toHaveBeenCalledExactlyOnceWith(attach);
		expect(said, "nothing is said of it").toEqual([]);
	});

	it("leaves everything that is no attach to the backend", async () => {
		const { backend, execute } = recording();
		const wrapped = windowsComeBack(backend, { returning: () => true });
		const abort = { v: 1, id: "x", op: "abort", sessionId: S } as const;

		await wrapped.execute(abort);

		expect(execute).toHaveBeenCalledExactlyOnceWith(abort);
		expect(wrapped.identity, "who it is stays the backend's").toBe(
			backend.identity,
		);
	});

	it("is the backend itself where nothing can say a window came back", () => {
		const { backend } = recording();

		expect(windowsComeBack(backend, undefined)).toBe(backend);
		expect(windowsComeBack(backend, {})).toBe(backend);
	});
});

describe("a window coming back over the host's socket", () => {
	let dir: string;
	let listener: Awaited<ReturnType<typeof listenControl>> | undefined;
	const sockets: Socket[] = [];
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "back-"));
	});
	afterEach(async () => {
		for (const socket of sockets.splice(0)) socket.destroy();
		await listener?.close();
		listener = undefined;
		await rm(dir, { recursive: true, force: true });
	});

	async function* readMessages(socket: Socket) {
		const frames = jsonLines();
		for await (const chunk of socket) {
			for (const value of frames.push(
				typeof chunk === "string" ? Buffer.from(chunk) : chunk,
			))
				yield value;
		}
		frames.end();
	}

	it("views it parked with nothing asked of the backend, wakes it at a key, and wakes it for another window", async () => {
		const { backend, attaches } = recording();
		const terminal = new ViewerTerminal(S, () => terminal.write("drawn"));
		terminal.start(
			() => {},
			() => {},
		);
		const bridge = terminalBridge((id) => {
			if (id !== S) throw new Error(`Conversation has no screen: ${id}`);
			return terminal;
		});
		const path = join(dir, "host.sock");
		listener = await listenControl({
			path,
			backend: windowsComeBack(backend, bridge),
			viewer: bridge,
			report: () => {},
		});
		/** Attach as `window`, answering once the host has said yes. */
		async function join_(window: string) {
			const socket = createConnection(path);
			sockets.push(socket);
			const messages = readMessages(socket);
			socket.write(`${JSON.stringify({ ...attach, window })}\n`);
			expect((await messages.next()).value).toMatchObject({
				ok: true,
				id: "view",
			});
			return socket;
		}

		const first = await join_("w1");
		expect(attaches(), "its first attach is the backend's").toBe(1);
		// Its host stops: it says so for the window, whose connection ends.
		first.end(`${JSON.stringify({ type: "leave", why: "restarting" })}\n`);
		await until("its viewer to have gone", () => !terminal.isViewed());
		const wake = vi.fn(() => Promise.resolve());
		terminal.sleep(wake);
		terminal.stop();

		const back = await join_("w1");
		await until("its window to view it again", () => terminal.isViewed());
		expect(attaches(), "coming back asked the backend nothing").toBe(1);
		expect(wake, "and woke nothing").not.toHaveBeenCalled();

		back.write(`${JSON.stringify({ type: "input", data: "k" })}\n`);
		await until(
			"its key to ask for the wake",
			() => wake.mock.calls.length > 0,
		);

		// A window shut says nothing, and one opened after it is a person's.
		back.destroy();
		await until("its viewer to have gone again", () => !terminal.isViewed());
		await join_("w1");
		expect(attaches(), "a window opened after one was shut").toBe(2);

		await join_("w2");
		expect(attaches(), "another window's attach is the backend's").toBe(3);
		terminal.dispose();
	});
});
