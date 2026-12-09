/**
 * Asking the node how sessions stand, with a stand-in for its reader:
 * what is asked of it, what a failed asking comes to, and which
 * sessions a handover marks as having left alive.
 */
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	nodeSigns,
	socketsToAsk,
} from "../../../extensions/work-integration/node-stands.ts";
import type { ExecResult } from "../../../lib/core/exec/index.ts";
import { arrivalRecordOf } from "../../../lib/internal/carry/arrival-record.ts";
import {
	handoverOf,
	writeHandover,
} from "../../../lib/internal/carry/handover.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "node-stands-"));
});

afterEach(() => {
	vi.unstubAllEnvs();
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
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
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
		expect(said).toEqual({
			stands: new Map([["away", "carried"]]),
			unfreed:
				"the node's reader wasn't the one the system's own profile holds",
		});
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
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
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
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
		}).nodeStands();
		const odd = await nodeSigns({
			exec: reader({ code: 0, stdout: "kept 3\n", stderr: "" }).exec,
			sockets,
			records: "/state/work/cut",
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
		}).nodeStands();

		expect(late).toEqual({
			stands: new Map(),
			unread: "the node's reader at /run/a-node/home-worker.sock ran past 20 s",
			unfreed:
				"the node's reader at /run/a-node/home-worker.sock ran past 20 s",
		});
		expect(odd).toEqual({
			stands: new Map(),
			unread:
				"the node's reader at /run/a-node/home-worker.sock answered what isn't read here: it ends with no count of its records",
			unfreed:
				"the node's reader at /run/a-node/home-worker.sock answered what isn't read here: it ends with no count of its records",
		});
	});

	it("reads nothing from a reader that can't be run, and doesn't throw", async () => {
		const said = await nodeSigns({
			exec: async () => {
				throw new Error("spawn failed");
			},
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
		}).nodeStands();

		expect(said).toEqual({
			stands: new Map(),
			unread:
				"the node's reader at /run/a-node/home-worker.sock couldn't be run: spawn failed",
			unfreed:
				"the node's reader at /run/a-node/home-worker.sock couldn't be run: spawn failed",
		});
	});

	it("asks no reader on a machine where no node's socket stands", async () => {
		const { asked, exec } = reader(answering({}));

		const said = await nodeSigns({
			exec,
			sockets: () => [],
			records: "/state/work/cut",
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
		}).nodeStands();

		expect(asked).toEqual([]);
		expect(said).toEqual({
			stands: new Map(),
			unread: "no node's socket stands on this machine",
			unfreed: "no node's socket stands on this machine",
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
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
		}).nodeStands();

		expect(asked.map((one) => one[4])).toEqual([
			"/run/a-node/home-worker.sock",
			"/run/a-node/work-worker.sock",
		]);
		expect(said).toEqual({
			stands: new Map([["away", "carried"]]),
			unread:
				"the node's reader at /run/a-node/work-worker.sock failed (exit 1): no node answers",
			unfreed:
				"the node's reader at /run/a-node/work-worker.sock failed (exit 1): no node answers",
		});
	});

	it("asks again only once its last answer came half a minute ago", async () => {
		const { asked, exec } = reader(
			answering({ away: "carried" }),
			answering({ away: "ended" }),
		);
		let now = 1_000_000;
		const signs = nodeSigns({
			exec,
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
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

	it("counts the half minute from when the answer came, however long it took", async () => {
		let now = 1_000_000;
		let ran = 0;
		const signs = nodeSigns({
			exec: async () => {
				ran += 1;
				// A reader that takes most of its twenty seconds to answer.
				now += 19_000;
				return answering({ away: "carried" });
			},
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
			now: () => now,
		});

		await signs.nodeStands();
		now += 29_999;
		await signs.nodeStands();

		expect(
			ran,
			"asked 48 s after it began, 30 s short a tick after it came",
		).toBe(1);

		now += 1;
		await signs.nodeStands();

		expect(ran, "asked again half a minute after the answer came").toBe(2);
	});

	it("runs one reader for two askings made while it still runs", async () => {
		let ran = 0;
		let answer: (result: ExecResult) => void = () => {};
		const signs = nodeSigns({
			exec: () => {
				ran += 1;
				return new Promise<ExecResult>((resolve) => {
					answer = resolve;
				});
			},
			sockets: () => ["/run/a-node/home-worker.sock"],
			records: "/state/work/cut",
			// The system's own reader is none of these cases': none is found,
			// so no case reads this machine's profile.
			reader: () => undefined,
			now: () => 1_000_000 + ran * 60_000,
		});

		const first = signs.nodeStands();
		const second = signs.nodeStands();
		answer(answering({ away: "carried" }));

		expect(await second).toBe(await first);
		expect(ran).toBe(1);
	});
});

describe("the socket each realm's node is asked at", () => {
	/** A file standing in for a socket: only its standing there is read. */
	function standing(path: string): string {
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, "");
		return path;
	}

	it("asks at the worker socket the machine lays for a realm", () => {
		const laid = join(root, "laid");
		const worker = standing(join(laid, "home-worker.sock"));
		const own = standing(join(root, "runtime", "home.sock"));

		expect(socketsToAsk([own], laid)).toEqual([worker]);
	});

	it("asks at the node's own socket where the machine lays no worker socket", () => {
		const own = standing(join(root, "runtime", "home.sock"));

		expect(socketsToAsk([own], join(root, "never-made"))).toEqual([own]);
	});

	it("asks each realm at its own, and none for a realm with neither", () => {
		const laid = join(root, "laid");
		const worker = standing(join(laid, "work-worker.sock"));
		const home = standing(join(root, "runtime", "home.sock"));

		expect(
			socketsToAsk(
				[
					home,
					join(root, "runtime", "work.sock"),
					join(root, "runtime", "gone.sock"),
				],
				laid,
			),
		).toEqual([home, worker]);
	});
});

describe("the sessions a handover marks as having left alive", () => {
	const HERE = "a-desk";

	/** A done file of `session`'s carry from `machine`, for `quest`. */
	function carried(quest: string, machine: string, session: string): string {
		const dir = handoverOf(root, quest, machine);
		mkdirSync(dir, { recursive: true });
		return writeHandover(dir, { session, quest, cwd: "~/work", trees: [] });
	}

	const marked = async () =>
		[...(await nodeSigns({ workspaces: root, here: HERE }).leftAlive())].sort();

	it("names each session a done file here says was carried from this machine", async () => {
		carried("QEST-ONE", HERE, "left-from-here");
		carried("QEST-TWO", HERE, "left-too");
		writeFileSync(
			join(handoverOf(root, "QEST-ONE", HERE), "a-bundle-of-its-tree.bundle"),
			"",
		);
		mkdirSync(join(root, "QEST-THREE", "tmp"), { recursive: true });
		writeFileSync(join(root, "a-stray-file"), "");

		expect(await marked()).toEqual(["left-from-here", "left-too"]);
	});

	it("names none a done file only names, as a fenced command could lay one", async () => {
		const dir = handoverOf(root, "QEST-ONE", HERE);
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "only-a-name.done.json"), "{}\n");
		writeFileSync(join(dir, "started-elsewhere.started"), "");

		expect(await marked()).toEqual([]);
	});

	it("names none another machine's handover holds, which arrived here", async () => {
		carried("QEST-ONE", "a-room", "came-from-a-room");

		expect(await marked()).toEqual([]);
	});

	it("names none that came back whole since it left", async () => {
		const done = carried("QEST-ONE", HERE, "back-again");
		const left = new Date(Date.now() - 60 * 60 * 1000);
		utimesSync(done, left, left);
		const record = arrivalRecordOf(join(root, "QEST-ONE"), "back-again");
		mkdirSync(dirname(record), { recursive: true });
		writeFileSync(record, `${JSON.stringify({ whole: true })}\n`);

		expect(await marked()).toEqual([]);
	});

	it("names none where no quest has a scratch folder here", async () => {
		const none = await nodeSigns({
			workspaces: join(root, "not-there"),
			here: HERE,
		}).leftAlive();

		expect([...none]).toEqual([]);
	});
});

describe("a session of a tree the node says lesser, weighed by the handovers here", () => {
	const HERE = "a-desk";
	const weighed = (session: string, ...quests: string[]) =>
		nodeSigns({ workspaces: root, here: HERE }).leftUnseen(session, quests);

	it("shows no sign where its quest's handover here names only others", () => {
		mkdirSync(handoverOf(root, "QEST-ONE", HERE), { recursive: true });

		expect(weighed("ended-here", "QEST-ONE")).toBeUndefined();
	});

	it("is read afresh at each ask, so a carry begun since the last is seen", () => {
		const dir = handoverOf(root, "QEST-ONE", HERE);
		mkdirSync(dir, { recursive: true });
		const signs = nodeSigns({ workspaces: root, here: HERE });
		expect(signs.leftUnseen("ended-here", ["QEST-ONE"])).toBeUndefined();

		writeFileSync(join(dir, "ended-here.started"), "");

		expect(signs.leftUnseen("ended-here", ["QEST-ONE"])).toBe(
			"a handover here names the session",
		);
	});

	it("may have left where its quest never carried from here", () => {
		expect(weighed("ended-here", "QEST-ONE")).toBe(
			"a quest that lists it holds no handover here that reads",
		);
	});

	// One look answers a whole pass from one reading of the handovers.
	it("answers by one look what stood when the look was taken", () => {
		const dir = handoverOf(root, "QEST-ONE", HERE);
		mkdirSync(dir, { recursive: true });
		const look = nodeSigns({ workspaces: root, here: HERE }).unseenLook();

		writeFileSync(join(dir, "ended-here.started"), "");

		expect(look("ended-here", ["QEST-ONE"])).toBeUndefined();
	});

	// The hostname is no stand-in for a name that is there and unread:
	// a machine its node names otherwise filed no carry under it.
	it("may have left where this machine's name is there and can't be read", () => {
		const state = join(root, "state");
		mkdirSync(join(state, "mycelium", "machine"), { recursive: true });
		vi.stubEnv("XDG_STATE_HOME", state);
		mkdirSync(handoverOf(root, "QEST-ONE", HERE), { recursive: true });
		const signs = nodeSigns({ workspaces: root });

		expect(signs.leftUnseen("ended-here", ["QEST-ONE"])).toBe(
			"this machine's name can't be read",
		);
		expect(signs.unseenLook()("ended-here", ["QEST-ONE"])).toBe(
			"this machine's name can't be read",
		);
	});
});
