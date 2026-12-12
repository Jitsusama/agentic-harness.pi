/**
 * One ask of a room's node to share a quest: where anything asks at
 * all, the command it runs, how each ending of it reads, and which of
 * a node's sentences says the machine that made the room takes it.
 */

import { describe, expect, it } from "vitest";
import type { Exec, ExecResult } from "../../../../lib/core/exec/index.ts";
import {
	EXIT_ABORTED,
	EXIT_TIMED_OUT,
} from "../../../../lib/core/exec/index.ts";
import {
	askShare,
	quotedShare,
	SHARE_ASK_MS,
	sharesFromHere,
	takenHome,
} from "../../../../lib/internal/quest/share-asked.ts";

const QUEST = "QEST-20261212-AB12CD";
const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" };

/** A room's node saying the machine that made the room holds it. */
const HOME = `${QUEST} is shared here already, so nothing changes; kestrel, the machine that made this room, has said it holds 18 of its files`;

/** A program from before a room could ask, sharing with nobody. */
const ITSELF = `${QUEST} is shared, with 3 files; each link carries it from its next look`;

/** Stands in for mycelium with one answer, keeping what was run. */
function node(answer: ExecResult | Error): { ran: string[][]; asking: Exec } {
	const ran: string[][] = [];
	const asking: Exec = async (command, args) => {
		ran.push([command, ...args]);
		if (answer instanceof Error) throw answer;
		return answer;
	};
	return { ran, asking };
}

/** The line a share prints when the node took it. */
function printed(said: unknown): ExecResult {
	return {
		code: 0,
		stdout: `${JSON.stringify({ Ok: { Shared: { quest: QUEST, said } } })}\n`,
		stderr: "",
	};
}

describe("where a session asks a node to share a quest", () => {
	it("asks on a room, where a worker's socket is named", () => {
		expect(sharesFromHere(ROOM), "on a room").toBe(true);
	});

	it("asks nothing off a room", () => {
		expect(sharesFromHere({}), "off a room").toBe(false);
	});

	it("asks nothing on a room whose switch is off", () => {
		expect(
			sharesFromHere({ ...ROOM, PI_QUEST_SHARE: "off" }),
			"switched off",
		).toBe(false);
	});

	it("gives one ask ten seconds", () => {
		expect(SHARE_ASK_MS).toBe(10_000);
	});
});

describe("one ask of the node", () => {
	it("runs the share with the quest's id and nothing else", async () => {
		const { ran, asking } = node(printed(HOME));

		await askShare(asking, QUEST);

		expect(ran).toEqual([["mycelium", "share", QUEST]]);
	});

	it("answers the node's own sentence where the share ends well", async () => {
		const { asking } = node(printed(HOME));

		expect(await askShare(asking, QUEST)).toEqual({
			kind: "shared",
			said: HOME,
		});
	});

	it("finds the sentence among lines that are not the share's", async () => {
		const { asking } = node({
			code: 0,
			stdout: `warming\n{"Ok":"Done"}\n${printed(HOME).stdout}`,
			stderr: "",
		});

		expect(await askShare(asking, QUEST)).toEqual({
			kind: "shared",
			said: HOME,
		});
	});

	it("reads as unread an ending that is well with no sentence in it", async () => {
		for (const stdout of ["", "done\n", `${JSON.stringify({ Ok: {} })}\n`]) {
			const { asking } = node({ code: 0, stdout, stderr: "" });
			expect(await askShare(asking, QUEST)).toEqual({ kind: "unread" });
		}
		const { asking } = node(printed(7));
		expect(await askShare(asking, QUEST)).toEqual({ kind: "unread" });
	});

	it("knows a node from before a seat could ask, by either of its sentences", async () => {
		const sentences = [
			"the node here was started before it took a seat's share of a quest through its worker socket",
			`${QUEST} isn't on this machine: /home/worker/quests holds none by that id`,
		];
		for (const stderr of sentences) {
			const { asking } = node({ code: 1, stdout: "", stderr });
			expect(await askShare(asking, QUEST)).toEqual({ kind: "not-yet" });
		}
	});

	it("reads a node that gave no answer in time as silent", async () => {
		const { asking } = node({ code: EXIT_TIMED_OUT, stdout: "", stderr: "" });

		expect(await askShare(asking, QUEST)).toEqual({ kind: "silent" });
	});

	it("reads a call stopped under it as stopped", async () => {
		const { asking } = node({ code: EXIT_ABORTED, stdout: "", stderr: "" });

		expect(await askShare(asking, QUEST)).toEqual({ kind: "stopped" });
	});

	it("answers a refusal with what the command said, its errors first", async () => {
		const both = node({ code: 1, stdout: "out", stderr: "no such realm" });
		const out = node({ code: 1, stdout: "only this", stderr: " \n" });

		expect(await askShare(both.asking, QUEST)).toEqual({
			kind: "refused",
			why: "no such realm",
		});
		expect(await askShare(out.asking, QUEST)).toEqual({
			kind: "refused",
			why: "only this",
		});
	});

	it("says so where a refusal said nothing that shows", async () => {
		const { asking } = node({ code: 3, stdout: "", stderr: "" });

		expect(await askShare(asking, QUEST)).toEqual({
			kind: "refused",
			why: "mycelium share exited 3 and said nothing that shows",
		});
	});

	it("never throws where running the command does", async () => {
		const { asking } = node(new Error("spawn mycelium ENOENT"));

		expect(await askShare(asking, QUEST)).toEqual({
			kind: "refused",
			why: "spawn mycelium ENOENT",
		});
	});
});

describe("which of a node's sentences says the room's maker takes the quest", () => {
	it("is one that says the quest is shared here", () => {
		expect(takenHome(HOME), "shared already").toBe(true);
		expect(
			takenHome(
				`${QUEST} is shared here, with 4 files; kestrel, the machine that made this room, takes it up at its next look`,
			),
			"shared now",
		).toBe(true);
	});

	it("is not one a program says that shared with nobody but itself", () => {
		expect(takenHome(ITSELF), "an older program").toBe(false);
		expect(takenHome(""), "no words").toBe(false);
	});
});

describe("what the command said, quoted", () => {
	it("stands in marks, with marks of its own made single", () => {
		expect(quotedShare('it said "no"')).toBe("\"it said 'no'\"");
	});

	it("is cut where it runs long", () => {
		const long = "word ".repeat(200);

		expect(quotedShare(long).length).toBeLessThan(long.length);
	});
});
