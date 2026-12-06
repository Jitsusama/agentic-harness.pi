/**
 * A session on a room keeping its own hold for a wake, as one its
 * person parks does before it exits: its node names what a
 * wake starts, then marks the hold parked with `mycelium holds self
 * park`, where only an exit of 0 is marked and anything else says why.
 */

import { describe, expect, it } from "vitest";
import type { AgainAnswer } from "../../../lib/internal/reload/laid.ts";
import {
	endOwnHold,
	HELD_FOR_WAKE,
	keepOwnHold,
	PARK_OWN_PATIENCE_MS,
	parkOwnHold,
} from "../../../lib/mesh/own-hold.ts";
import type { Ran, RunProgram } from "../../../lib/mesh/sprout.ts";

const SOCKET = "/run/mycelium/work-worker.sock";
const ROOM = { MYCELIUM_WORKER_SOCKET: SOCKET };
const COMMAND = ["pi", "--session", "s-1"];

/**
 * A node answering a naming with `named` and a take-back with `back`,
 * and a mycelium answering `ran`; `asked` keeps each ask in order.
 */
function room(
	ran: Partial<Ran> = {},
	named: AgainAnswer = { ok: true, held: "hold-7" },
	back: AgainAnswer = { ok: true, held: "hold-7" },
) {
	const asked: unknown[] = [];
	const run: RunProgram = async (program, args) => {
		asked.push([program, ...args]);
		return { code: 0, stdout: "", stderr: "", ...ran };
	};
	return {
		asked,
		keeping: {
			env: ROOM,
			cwd: "/work",
			command: COMMAND,
			run,
			name: async (socket: string, command: readonly string[]) => {
				asked.push({ name: command, socket });
				return named;
			},
			takeBack: async (socket: string) => {
				asked.push({ takeBack: socket });
				return back;
			},
		},
	};
}

/** A runner answering `ran`, keeping what it was asked. */
function runner(ran: Partial<Ran>) {
	const asked: {
		program: string;
		args: readonly string[];
		options: Parameters<RunProgram>[2];
	}[] = [];
	const run: RunProgram = async (program, args, options) => {
		asked.push({ program, args, options });
		return { code: 0, stdout: "", stderr: "", ...ran };
	};
	return { run, asked };
}

describe("asking the node to mark a session's own hold parked", () => {
	it("asks nothing where no worker socket is named, as on a machine a person sits at", async () => {
		const { run, asked } = runner({});

		expect(await parkOwnHold({ env: {}, cwd: "/work", run })).toBeUndefined();
		expect(asked).toEqual([]);
	});

	it("runs mycelium's own word in the session's folder and environment, within its patience", async () => {
		const { run, asked } = runner({ stdout: '{"Ok":"Parked"}\n' });

		const parked = await parkOwnHold({ env: ROOM, cwd: "/work", run });

		expect(parked).toEqual({ marked: true });
		expect(asked).toEqual([
			{
				program: "mycelium",
				args: ["holds", "self", "park"],
				options: { cwd: "/work", timeoutMs: PARK_OWN_PATIENCE_MS, env: ROOM },
			},
		]);
	});

	it.each([
		{
			which: "the node refuses",
			ran: { code: 1, stderr: "this process runs in no hold here\n" },
			why: "mycelium said (exit 1): this process runs in no hold here",
		},
		{
			which: "its binary knows no such word",
			ran: { code: 64, stderr: "usage: mycelium holds self <what>\n  more\n" },
			why: "mycelium said (exit 64): usage: mycelium holds self <what>",
		},
		{
			which: "it says nothing as it fails",
			ran: { code: 1 },
			why: "mycelium said nothing (exit 1)",
		},
		{
			which: "there is no mycelium",
			ran: { code: null, missing: true },
			why: "mycelium isn't installed here",
		},
		{
			which: "it never answers",
			ran: { code: null, timedOut: true },
			why: `mycelium hadn't answered after ${PARK_OWN_PATIENCE_MS / 1000} s`,
		},
		{
			which: "it can't be started",
			ran: { code: null, neverRan: "EACCES" },
			why: "mycelium couldn't be started (EACCES)",
		},
		{
			which: "the session's folder is gone",
			ran: { code: null, noFolder: true },
			why: "the session's folder, /work, is gone, so mycelium can't run from it",
		},
	])(
		"says the hold is unmarked, and why, where $which",
		async ({ ran, why }) => {
			const { run } = runner(ran);

			expect(await parkOwnHold({ env: ROOM, cwd: "/work", run })).toEqual({
				marked: false,
				why,
			});
		},
	);
});

describe("asking the node to end a session's own hold", () => {
	it("asks nothing where no worker socket is named", async () => {
		const sockets: string[] = [];

		const why = await endOwnHold({}, async (socket) => {
			sockets.push(socket);
			return { ok: true };
		});

		expect(why).toBeUndefined();
		expect(sockets).toEqual([]);
	});

	it("asks its node, and answers nothing once the hold is ending", async () => {
		const sockets: string[] = [];

		const why = await endOwnHold(ROOM, async (socket) => {
			sockets.push(socket);
			return { ok: true };
		});

		expect(why).toBeUndefined();
		expect(sockets).toEqual([SOCKET]);
	});

	it("answers why where its node won't end it", async () => {
		const why = await endOwnHold(ROOM, async () => ({
			ok: false,
			why: "this process runs in no hold here",
		}));

		expect(why).toBe("this process runs in no hold here");
	});
});

describe("keeping a session's own hold for a wake", () => {
	it("asks nothing where no worker socket is named, and answers nothing", async () => {
		const { asked, keeping } = room();

		expect(await keepOwnHold({ ...keeping, env: {} })).toBeUndefined();
		expect(asked).toEqual([]);
	});

	it("names what a wake starts, then marks the hold parked, and says what stands", async () => {
		const { asked, keeping } = room();

		expect(await keepOwnHold(keeping)).toBe(HELD_FOR_WAKE);
		expect(asked).toEqual([
			{ name: COMMAND, socket: SOCKET },
			["mycelium", "holds", "self", "park"],
		]);
	});

	it("asks no park where its node won't name the command, and says its node's words", async () => {
		const { asked, keeping } = room(
			{},
			{ ok: false, why: "this hold wasn't started in the agent fence" },
		);

		await expect(keepOwnHold(keeping)).rejects.toThrow(
			"its node wouldn't name what a wake starts this session with: this hold wasn't started in the agent fence",
		);
		expect(asked).toEqual([{ name: COMMAND, socket: SOCKET }]);
	});

	it("takes the naming back where the hold can't be marked, and says why", async () => {
		const { asked, keeping } = room({
			code: 1,
			stderr: "this process runs in no hold here\n",
		});

		await expect(keepOwnHold(keeping)).rejects.toThrow(
			"its hold here couldn't be marked parked: mycelium said (exit 1): this process runs in no hold here",
		);
		expect(asked).toEqual([
			{ name: COMMAND, socket: SOCKET },
			["mycelium", "holds", "self", "park"],
			{ takeBack: SOCKET },
		]);
	});

	it("takes the naming back where the park throws rather than answers", async () => {
		const { asked, keeping } = room();
		const run: RunProgram = async () => {
			throw new Error("spawn EAGAIN");
		};

		await expect(keepOwnHold({ ...keeping, run })).rejects.toThrow(
			"its hold here couldn't be marked parked: spawn EAGAIN",
		);
		expect(asked).toEqual([
			{ name: COMMAND, socket: SOCKET },
			{ takeBack: SOCKET },
		]);
	});

	it("says so where the naming can't be taken back either", async () => {
		const { keeping } = room(
			{ code: null, timedOut: true },
			{ ok: true, held: "hold-7" },
			{ ok: false, why: "its node didn't answer in 10 s" },
		);

		await expect(keepOwnHold(keeping)).rejects.toThrow(
			`its hold here couldn't be marked parked: mycelium hadn't answered after ${PARK_OWN_PATIENCE_MS / 1000} s; and what a wake starts it with couldn't be taken back: its node didn't answer in 10 s`,
		);
	});
});
