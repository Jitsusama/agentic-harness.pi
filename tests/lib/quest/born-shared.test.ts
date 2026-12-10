/**
 * A quest made on a room is shared from it as it is made: the words
 * mycelium is run with, where nothing is asked, and what a share that
 * didn't land says.
 */

import { describe, expect, it } from "vitest";
import {
	SHARE_BORN_MS,
	shareBorn,
} from "../../../lib/internal/quest/creation/born-shared.ts";
import type { Ran, RunProgram } from "../../../lib/mesh/sprout.ts";

const ID = "QEST-20261210-ABC123";

/** A room's environment: its node's worker socket, and its realm. */
const ROOM = {
	MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock",
	MYCELIUM_REALM: "work",
};

/** A mycelium that answers `ran`, keeping what it was run with. */
function mycelium(ran: Partial<Ran> = {}) {
	const calls: {
		program: string;
		args: readonly string[];
		options: Parameters<RunProgram>[2];
	}[] = [];
	const run: RunProgram = async (program, args, options) => {
		calls.push({ program, args, options });
		return { code: 0, stdout: "", stderr: "", ...ran };
	};
	return { run, calls };
}

describe("sharing a quest as it is made on a room", () => {
	it("asks mycelium to share it in the session's realm, naming no machine", async () => {
		const { run, calls } = mycelium();

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toEqual({ shared: true });
		expect(calls).toHaveLength(1);
		expect(calls[0]?.program).toBe("mycelium");
		expect(calls[0]?.args).toEqual(["--realm", "work", "share", ID]);
		expect(calls[0]?.options.cwd).toBe("/work/here");
		expect(calls[0]?.options.timeoutMs).toBe(SHARE_BORN_MS);
	});

	it("names no realm where the session's environment names none", async () => {
		const { run, calls } = mycelium();

		await shareBorn(ID, "/work/here", {
			run,
			env: { MYCELIUM_WORKER_SOCKET: ROOM.MYCELIUM_WORKER_SOCKET },
		});

		expect(calls[0]?.args).toEqual(["share", ID]);
	});

	it("hands the call's signal on, so stopping the call stops the share", async () => {
		const { run, calls } = mycelium();
		const signal = new AbortController().signal;

		await shareBorn(ID, "/work/here", { run, env: ROOM, signal });

		expect(calls[0]?.options.signal).toBe(signal);
	});

	it("asks nothing where no worker socket is named, as at a person's machine", async () => {
		const { run, calls } = mycelium();

		const came = await shareBorn(ID, "/work/here", {
			run,
			env: { MYCELIUM_REALM: "work" },
		});

		expect(came).toBeUndefined();
		expect(calls).toEqual([]);
	});

	it("says why in mycelium's own words where the share is refused, and the words that ask again", async () => {
		const { run } = mycelium({
			code: 1,
			stderr: "error: the node refused: this room has begun 64 quests\n",
		});

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toEqual({
			shared: false,
			why: "mycelium said: error: the node refused: this room has begun 64 quests",
			again: `mycelium --realm work share ${ID}`,
		});
	});

	it("quotes what it wrote to stdout where its stderr shows nothing", async () => {
		const { run } = mycelium({ code: 2, stdout: "no such quest here\n" });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toMatchObject({
			shared: false,
			why: "mycelium said: no such quest here",
		});
	});

	it("says the code where a failed share wrote nothing that shows", async () => {
		const { run } = mycelium({ code: 3 });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toMatchObject({
			shared: false,
			why: "mycelium ended with code 3 and wrote nothing that shows",
		});
	});

	it("says a share that ran past its patience did, never that it was refused", async () => {
		const { run } = mycelium({ code: null, timedOut: true });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toMatchObject({
			shared: false,
			why: "mycelium gave no answer within 30 seconds",
		});
	});

	it("says there is no mycelium where the machine has none", async () => {
		const { run } = mycelium({ code: null, missing: true });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toMatchObject({
			shared: false,
			why: "this machine has no mycelium to ask",
		});
	});

	it("says a share stopped with its call was stopped", async () => {
		const { run } = mycelium({ code: null, stopped: true });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toMatchObject({
			shared: false,
			why: "the call was stopped before mycelium answered",
		});
	});

	it("says why mycelium never ran where it couldn't be started", async () => {
		const { run } = mycelium({ code: null, neverRan: "EACCES" });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		expect(came).toMatchObject({
			shared: false,
			why: "mycelium couldn't be started: EACCES",
		});
	});

	it("cuts a long refusal, so a page of it never fills an answer", async () => {
		const { run } = mycelium({ code: 1, stderr: `error: ${"x".repeat(2000)}` });

		const came = await shareBorn(ID, "/work/here", { run, env: ROOM });

		const why = came?.shared === false ? came.why : "";
		expect(why.length, "the reason is cut").toBeLessThan(400);
		expect(why.endsWith("..."), "and says it was cut").toBe(true);
	});
});
