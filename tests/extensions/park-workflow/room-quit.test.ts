/**
 * Park Workflow on a room as pi ends: a park its node marked the hold
 * for, still owed when pi quits for good, has the node end the hold
 * before the exit, so the quit is an end and not a parked hold nothing
 * lists. Run whole, over a stand-in node and a stand-in mycelium.
 */

import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import parkWorkflow from "../../../extensions/park-workflow/index.ts";
import { PARK_NOW_ASK, WAKE_ENV } from "../../../lib/internal/session/park.ts";
import { CALL_VARIABLE } from "../../../lib/internal/shell/reap.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { until } from "../../support/until.ts";
import { dir, node, useStandInNode } from "../../support/worker-node.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";

let folder: string;
let shown: string[];

describe("park workflow on a room, as pi ends", () => {
	useStandInNode();

	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), "room-quit-"));
		shown = [];
		// Its log lies in pi's sessions folder itself, where a room's
		// start made again reads it.
		mkdirSync(join(folder, "agent", "sessions"), { recursive: true });
		vi.stubEnv("PI_CODING_AGENT_DIR", join(folder, "agent"));
		writeFileSync(join(folder, "agent", "sessions", "session.jsonl"), "");
		// A mycelium that marks the hold: only its exit of 0 says so.
		writeFileSync(join(folder, "mycelium"), "#!/bin/sh\nexit 0\n");
		chmodSync(join(folder, "mycelium"), 0o755);
		vi.stubEnv("PATH", `${folder}:${process.env.PATH ?? ""}`);
		vi.stubEnv(WAKE_ENV, "");
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(dir, "worker.sock"));
		// Its launcher keeps its conversation across a start, and this pi
		// is the hold's own program, not one a seat's command started.
		vi.stubEnv("PI_ROOM_KEEPS_SESSIONS", "1");
		vi.stubEnv(CALL_VARIABLE, "");
		vi.stubEnv("XDG_STATE_HOME", join(folder, "state"));
		vi.spyOn(process.stdout, "write").mockImplementation((line) => {
			shown.push(String(line));
			return true;
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllEnvs();
		rmSync(folder, { recursive: true, force: true });
	});

	/**
	 * A seat whose person's Park met a turn begun while its node was
	 * asked: its hold marked, its park owed. Answers what its node heard
	 * and how to say an event to the workflow.
	 */
	const owing = async () => {
		const heard = await node((asked) => [
			"EndOwn" in asked
				? '{"Ok":"Ending"}'
				: '{"Ok":{"Named":{"held":"hold-7"}}}',
		]);
		const pi = fakePi();
		parkWorkflow(pi);
		let idle = true;
		const ctx = {
			hasUI: true,
			cwd: folder,
			isIdle: () => idle,
			hasPendingMessages: () => false,
			shutdown: () => undefined,
			ui: {
				getEditorText: () => "",
				// Said in its window while pi runs on, not under its screen.
				notify: (line: string) => shown.push(line),
			},
			sessionManager: {
				getSessionId: () => SESSION,
				getSessionFile: () =>
					join(folder, "agent", "sessions", "session.jsonl"),
			},
		};
		const say = async (event: string, data: unknown = {}) => {
			for (const handler of pi.recorded.handlers.get(event) ?? []) {
				await handler(data, ctx);
			}
		};
		await say("session_start");
		pi.events.emit(PARK_NOW_ASK, { session: SESSION });
		idle = false;
		await until("it to say it isn't parked yet", () =>
			shown.some((line) => line.includes("Not parked yet")),
		);
		return { heard, say };
	};

	/** What each connection to the node asked, by the ask's name. */
	const asks = (heard: Awaited<ReturnType<typeof node>>) =>
		heard.connections.map((on) =>
			on.said.flatMap((one) => Object.keys(one as object)),
		);

	it("has its node end the hold it marked where pi quits with the park still owed", async () => {
		const { heard, say } = await owing();

		await say("session_shutdown", { reason: "quit" });

		expect(asks(heard)).toEqual([["AgainOwn"], ["EndOwn"]]);
	});

	it("asks no end at a reload, which is no quit", async () => {
		const { heard, say } = await owing();

		await say("session_shutdown", { reason: "reload" });

		expect(asks(heard)).toEqual([["AgainOwn"]]);
	});
});
