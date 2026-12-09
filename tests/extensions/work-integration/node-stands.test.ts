/**
 * Asking the node how sessions stand, with a stand-in for its reader:
 * what is asked of it, what a failed asking comes to, and which
 * sessions a handover marks as having left alive.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { nodeSigns } from "../../../extensions/work-integration/node-stands.ts";
import type { ExecResult } from "../../../lib/core/exec/index.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "node-stands-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** A reader's answer naming how each session stands, a record each. */
function answering(sessions: Record<string, string>): ExecResult {
	const lines = Object.entries(sessions).map(([session, is]) => ({
		claim: `${session}.json`,
		tree: `/trees/${session}`,
		is: "kept",
		why: is,
		sessions: { [session]: { is } },
	}));
	return {
		code: 0,
		stdout: `${[...lines, { claims: lines.length }]
			.map((line) => JSON.stringify(line))
			.join("\n")}\n`,
		stderr: "",
	};
}

/** A reader that says `results` in turn, keeping what it was asked. */
function reader(...results: ExecResult[]) {
	const asked: string[][] = [];
	let next = 0;
	return {
		asked,
		exec: async (command: string, args: string[]) => {
			asked.push([command, ...args]);
			const result = results[Math.min(next, results.length - 1)];
			next += 1;
			return result ?? { code: 1, stdout: "", stderr: "no answer" };
		},
	};
}

describe("asking the node how sessions stand", () => {
	it("runs the node's reader over the records at the socket it is given", async () => {
		const { asked, exec } = reader(answering({ away: "carried" }));

		const said = await nodeSigns({
			exec,
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
		}).nodeStands();

		expect(asked).toEqual([
			[
				"mycelium",
				"claims",
				"/state/work/cut",
				"--socket",
				"/run/a-node/home-worker.sock",
				"-o",
				"json",
			],
		]);
		expect(said).toEqual({ stands: new Map([["away", "carried"]]) });
	});

	it("reads nothing from a reader too old to know the ask, and says its words", async () => {
		const { exec } = reader({
			code: 64,
			stdout: "",
			stderr: "unrecognized subcommand 'claims'\n  try --help\n",
		});

		const said = await nodeSigns({
			exec,
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
		}).nodeStands();

		expect(said.stands).toEqual(new Map());
		expect(said.unread).toBe(
			"the node's reader at /run/a-node/home-worker.sock failed (exit 64): unrecognized subcommand 'claims'",
		);
	});

	it("reads nothing from one that ran long or answered what isn't read", async () => {
		const sockets = () => ["/run/a-node/home-worker.sock"];
		const late = await nodeSigns({
			exec: reader({ code: 124, stdout: "", stderr: "" }).exec,
			sockets,
			records: "/state/work/cut",
		}).nodeStands();
		const odd = await nodeSigns({
			exec: reader({ code: 0, stdout: "kept 3\n", stderr: "" }).exec,
			sockets,
			records: "/state/work/cut",
		}).nodeStands();

		expect(late).toEqual({
			stands: new Map(),
			unread: "the node's reader at /run/a-node/home-worker.sock ran past 20 s",
		});
		expect(odd).toEqual({
			stands: new Map(),
			unread:
				"the node's reader at /run/a-node/home-worker.sock answered what isn't read here",
		});
	});

	it("reads nothing from a reader that can't be run, and doesn't throw", async () => {
		const said = await nodeSigns({
			exec: async () => {
				throw new Error("spawn failed");
			},
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
		}).nodeStands();

		expect(said).toEqual({
			stands: new Map(),
			unread:
				"the node's reader at /run/a-node/home-worker.sock couldn't be run: spawn failed",
		});
	});

	it("asks no reader on a machine that lays no worker socket", async () => {
		const { asked, exec } = reader(answering({}));

		const said = await nodeSigns({
			exec,
			sockets: () => [],
			records: "/state/work/cut",
		}).nodeStands();

		expect(asked).toEqual([]);
		expect(said).toEqual({
			stands: new Map(),
			unread: "this machine lays no node's worker socket",
		});
	});

	it("joins two realms' nodes, keeping what one read where the other failed", async () => {
		const { asked, exec } = reader(answering({ away: "carried" }), {
			code: 1,
			stdout: "",
			stderr: "no node answers\n",
		});

		const said = await nodeSigns({
			exec,
			sockets: () => [
				"/run/a-node/home-worker.sock",
				"/run/a-node/work-worker.sock",
			],
			records: "/state/work/cut",
		}).nodeStands();

		expect(asked.map((one) => one[4])).toEqual([
			"/run/a-node/home-worker.sock",
			"/run/a-node/work-worker.sock",
		]);
		expect(said).toEqual({
			stands: new Map([["away", "carried"]]),
			unread:
				"the node's reader at /run/a-node/work-worker.sock failed (exit 1): no node answers",
		});
	});

	it("asks again only once its last answer is half a minute old", async () => {
		const { asked, exec } = reader(
			answering({ away: "carried" }),
			answering({ away: "ended" }),
		);
		let now = 1_000_000;
		const signs = nodeSigns({
			exec,
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
			now: () => now,
		});

		const first = await signs.nodeStands();
		now += 29_999;
		const within = await signs.nodeStands();
		now += 1;
		const after = await signs.nodeStands();

		expect(asked.length, "the reader ran twice").toBe(2);
		expect(within).toBe(first);
		expect(after.stands).toEqual(new Map([["away", "ended"]]));
	});
});

describe("the sessions a handover marks as having left alive", () => {
	/** Lay `name` in the handover `machine` keeps of `quest`. */
	function laid(quest: string, machine: string, name: string): void {
		const dir = join(root, quest, "handover", machine);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, name), "{}\n");
	}

	it("names each with a done file or a start mark, in any quest's handover", async () => {
		laid("QEST-ONE", "a-desk", "left-with-a-done-file.done.json");
		laid("QEST-ONE", "a-desk", "a-bundle-of-its-tree.bundle");
		laid("QEST-TWO", "a-room", "started-elsewhere.started");
		mkdirSync(join(root, "QEST-THREE", "tmp"), { recursive: true });
		writeFileSync(join(root, "a-stray-file"), "");

		const marked = await nodeSigns({ workspaces: root }).leftAlive();

		expect([...marked].sort()).toEqual([
			"left-with-a-done-file",
			"started-elsewhere",
		]);
	});

	it("names none where no quest has a scratch folder here", async () => {
		const marked = await nodeSigns({
			workspaces: join(root, "not-there"),
		}).leftAlive();

		expect([...marked]).toEqual([]);
	});
});
