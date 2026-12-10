/**
 * How long a stored payload outlives the session that stored it.
 *
 * pi says session_shutdown for a reload, a new session, a resume and
 * a fork as well as for a quit. All but a quit leave this process
 * running, and a reload leaves the conversation on screen citing the
 * handles it was given, so deleting the directory then answered every
 * later query of them with "no such handle".
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import resultStore from "../../../extensions/result-store-workflow/index.ts";
import { sessionResultDir } from "../../../lib/core/result/index.ts";
import { resultSession } from "../../support/result-session.ts";
import { until } from "../../support/until.ts";

const ctx = resultSession();

type Handler = (event: unknown, ctx: unknown) => unknown;

/** Activate the extension and hand back its lifecycle handlers. */
function activate(): Map<string, Handler> {
	const handlers = new Map<string, Handler>();
	const pi = {
		registerTool() {},
		on(event: string, handler: Handler) {
			handlers.set(event, handler);
		},
	};
	resultStore(pi as never);
	return handlers;
}

const payload = (): string => join(sessionResultDir(ctx), "result-0000.json");

beforeEach(() => {
	mkdirSync(sessionResultDir(ctx), { recursive: true });
	writeFileSync(payload(), "{}");
});

afterEach(() => {
	rmSync(sessionResultDir(ctx), { recursive: true, force: true });
});

describe("a session's stored payloads", () => {
	it.each(["reload", "new", "resume", "fork"])(
		"are kept through a %s, which leaves this process running",
		async (reason) => {
			await activate().get("session_shutdown")?.(
				{ type: "session_shutdown", reason },
				ctx,
			);
			expect(existsSync(payload()), `${payload()} is kept`).toBe(true);
		},
	);

	it("are removed when pi quits", async () => {
		await activate().get("session_shutdown")?.(
			{ type: "session_shutdown", reason: "quit" },
			ctx,
		);
		expect(existsSync(payload()), `${payload()} is removed`).toBe(false);
	});
});

/** Whether the pass's stamp says it ended. */
function endedBy(stamp: string): boolean {
	try {
		return "ended" in JSON.parse(readFileSync(stamp, "utf-8"));
	} catch {
		// Not yet written, or between its two writes.
		return false;
	}
}

describe("a payload nothing has used in over a week", () => {
	/** A minted payload in some session's folder, last written days ago. */
	function stored(session: string, days: number): string {
		const dir = join(dirname(sessionResultDir(ctx)), session);
		mkdirSync(dir, { recursive: true });
		const at = join(dir, "result-00000000000000aa.json");
		writeFileSync(at, "{}");
		const when = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
		utimesSync(at, when, when);
		return at;
	}

	it("goes at a session's start, from a folder a live process still owns", async () => {
		// The session's own folder, which its start claims for this
		// process: its owner is alive, so no reaping of dead owners ever
		// takes it, however long ago a payload in it was last used.
		const stale = stored(basename(sessionResultDir(ctx)), 8);
		const fresh = stored("a-session-of-this-week", 6);
		const stamp = join(dirname(dirname(stale)), ".aged.json");
		try {
			await activate().get("session_start")?.({ type: "session_start" }, ctx);

			await until("the stale payload goes", () => !existsSync(stale));
			// Judged once the pass says it ended, so the kept one was met.
			await until("the pass ends", () => endedBy(stamp));
			expect(existsSync(fresh), `${fresh} is kept`).toBe(true);
			expect(
				existsSync(join(dirname(stale), "owner.json")),
				"its owner's record is kept",
			).toBe(true);
		} finally {
			rmSync(dirname(stale), { recursive: true, force: true });
			rmSync(dirname(fresh), { recursive: true, force: true });
		}
	});
});
