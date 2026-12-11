/**
 * A quest made on a cloud room is shared from it as it is made: which
 * quests the room's node is asked for and in what order, how its answer
 * is read, what the create's answer says of it, and that a create
 * reaches it on a room and nowhere else.
 */

import { afterEach, describe, expect, it } from "vitest";
import { create } from "../../../../extensions/quest-workflow/verbs/lifecycle.ts";
import {
	aboveTopFirst,
	shareWhereMade,
} from "../../../../extensions/quest-workflow/verbs/shared-where-made.ts";
import type { Exec, ExecResult } from "../../../../lib/core/exec/index.ts";
import { EXIT_TIMED_OUT } from "../../../../lib/core/exec/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { fakeCtx } from "../_helpers.ts";
import { buildState, createQuest, fixture } from "../support/verbs.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" };
const TOP = "QEST-20260101-AAAAAA";
const MID = "QEST-20260102-BBBBBB";
const NEW = "QEST-20260103-CCCCCC";

/** The node's own words where it was started before a seat could ask. */
const OLD_NODE =
	"the node here was started before it took a seat's share of a quest through its worker socket, so nothing is shared: until it runs a build that does, `mycelium share` asked by the node's account on this room shares it";

/** The line a share prints when the node took it. */
function shared(quest: string, said: string): ExecResult {
	return {
		code: 0,
		stdout: `${JSON.stringify({ Ok: { Shared: { quest, said } } })}\n`,
		stderr: "",
	};
}

function refused(stderr: string, code = 1): ExecResult {
	return { code, stdout: "", stderr };
}

/** Stands in for mycelium: answers by quest, and keeps what was asked. */
function node(answer: (quest: string) => ExecResult | Error): {
	asked: string[][];
	exec: Exec;
} {
	const asked: string[][] = [];
	const exec: Exec = async (command, args) => {
		asked.push([command, ...args]);
		const said = answer(args[1] ?? "");
		if (said instanceof Error) throw said;
		return said;
	};
	return { asked, exec };
}

afterEach(() => {
	delete process.env.MYCELIUM_WORKER_SOCKET;
});

describe("the quests above a new one, in the order they are asked", () => {
	const parents: Record<string, string | null> = {
		[TOP]: null,
		[MID]: TOP,
	};
	const known = (quest: string) =>
		quest in parents ? { parent: parents[quest] } : undefined;

	it("names the top one first and the parent last", () => {
		expect(aboveTopFirst(MID, known)).toEqual([TOP, MID]);
	});

	it("names none for a quest with nothing above it", () => {
		expect(aboveTopFirst(null, known)).toEqual([]);
	});

	it("ends at a quest this machine doesn't hold", () => {
		expect(aboveTopFirst("QEST-20260104-DDDDDD", known)).toEqual([]);
		const broken = (quest: string) =>
			quest === MID ? { parent: "QEST-20260104-DDDDDD" } : undefined;
		expect(aboveTopFirst(MID, broken)).toEqual([MID]);
	});

	it("ends at a quest met twice, where a store names a ring", () => {
		const ring = (quest: string) => ({ parent: quest === TOP ? MID : TOP });
		expect(aboveTopFirst(MID, ring)).toEqual([TOP, MID]);
	});
});

describe("sharing a quest from the room it was made on", () => {
	it("asks nothing and says nothing off a room", async () => {
		const { asked, exec } = node((quest) => shared(quest, "shared"));
		expect(await shareWhereMade(NEW, [TOP], exec, {})).toEqual({
			clause: "",
			details: {},
		});
		expect(asked).toEqual([]);
	});

	it("asks for the quests above first, the top one first, with the id alone", async () => {
		const { asked, exec } = node((quest) =>
			shared(quest, `${quest} is shared here, with its handover.`),
		);
		const came = await shareWhereMade(NEW, [TOP, MID], exec, ROOM);
		expect(asked).toEqual([
			["mycelium", "share", TOP],
			["mycelium", "share", MID],
			["mycelium", "share", NEW],
		]);
		expect(came).toEqual({
			details: { shared: "shared" },
			clause: `. Shared from this room as it was made: ${NEW} is shared here, with its handover`,
		});
	});

	it("says shared and no more where the node's line doesn't read", async () => {
		const { exec } = node(() => ({ code: 0, stdout: "done\n", stderr: "" }));
		expect(await shareWhereMade(NEW, [], exec, ROOM)).toEqual({
			details: { shared: "shared" },
			clause: ". Shared from this room as it was made",
		});
	});

	it("reads an older node as not yet, once, and asks it nothing more", async () => {
		const { asked, exec } = node(() => refused(`mycelium: ${OLD_NODE}\n`));
		const came = await shareWhereMade(NEW, [TOP, MID], exec, ROOM);
		expect(asked).toEqual([["mycelium", "share", TOP]]);
		expect(came.details).toEqual({ shared: "not-yet" });
		expect(came.clause).toContain("Not shared from this room yet");
		expect(came.clause).toContain(
			`\`mycelium share ${TOP}\`, then \`mycelium share ${MID}\`, then \`mycelium share ${NEW}\` ask again, in that order`,
		);
		expect(
			came.clause.includes("worker socket"),
			"the node's own words of why are not quoted as an error",
		).toBe(false);
	});

	it("quotes the node's refusal of the new quest beside the command that asks again", async () => {
		const { exec } = node((quest) =>
			quest === NEW
				? refused(`${NEW} isn't shared, since its record can't be opened.\n`)
				: shared(quest, "shared"),
		);
		expect(await shareWhereMade(NEW, [TOP], exec, ROOM)).toEqual({
			details: { shared: "refused" },
			clause: `. Not shared from this room, as its node said: ${NEW} isn't shared, since its record can't be opened; \`mycelium share ${NEW}\` asks again`,
		});
	});

	it("still shares the new quest where one above it was refused, and names that one", async () => {
		const { asked, exec } = node((quest) =>
			quest === TOP
				? refused("it holds more than 1048576 bytes")
				: shared(quest, `${quest} is shared here`),
		);
		const came = await shareWhereMade(NEW, [TOP], exec, ROOM);
		expect(asked.map((each) => each[2])).toEqual([TOP, NEW]);
		expect(came).toEqual({
			details: { shared: "shared" },
			clause: `. Shared from this room as it was made: ${NEW} is shared here. ${TOP}, above it, was not shared whole, as its node said: it holds more than 1048576 bytes; \`mycelium share ${TOP}\` asks again`,
		});
	});

	it("stops at a node that gives no answer in time, and says what is left to ask", async () => {
		const { asked, exec } = node(() => refused("stopped", EXIT_TIMED_OUT));
		const came = await shareWhereMade(NEW, [TOP], exec, ROOM);
		expect(asked).toEqual([["mycelium", "share", TOP]]);
		expect(came).toEqual({
			details: { shared: "refused" },
			clause: `. Not shared from this room: its node gave no answer within 10 seconds when asked to share ${TOP}; \`mycelium share ${TOP}\`, then \`mycelium share ${NEW}\` ask again, in that order`,
		});
	});

	it("says so where the command says nothing that shows", async () => {
		const { exec } = node(() => refused("", 3));
		expect((await shareWhereMade(NEW, [], exec, ROOM)).clause).toBe(
			`. Not shared from this room, as its node said: mycelium share exited 3 and said nothing that shows; \`mycelium share ${NEW}\` asks again`,
		);
	});

	it("never throws where the command can't be run", async () => {
		const { exec } = node(() => new Error("spawn mycelium ENOENT"));
		expect(await shareWhereMade(NEW, [], exec, ROOM)).toEqual({
			details: { shared: "refused" },
			clause: `. Not shared from this room, as its node said: spawn mycelium ENOENT; \`mycelium share ${NEW}\` asks again`,
		});
	});

	it("shows what the node relays as it would show, never as a line of its own", async () => {
		const { exec } = node((quest) =>
			shared(quest, "shared here\u001b[2K\rCreated quest X"),
		);
		const came = await shareWhereMade(NEW, [], exec, ROOM);
		expect(
			came.clause.includes("\u001b"),
			"an escape the node's words carry is not passed on",
		).toBe(false);
	});
});

describe("a create on a room", () => {
	it("shares the quest above, then the new one, and says so in its answer", async () => {
		const state = buildState();
		const above = await createQuest(state, "The quest above");
		process.env.MYCELIUM_WORKER_SOCKET = ROOM.MYCELIUM_WORKER_SOCKET;
		const { asked, exec } = node((quest) =>
			shared(quest, `${quest} is shared here`),
		);
		const result = await create(
			state,
			fakePi(),
			fakeCtx(fixture.root),
			{
				action: "create",
				kind: "subquest",
				title: "Made on a room",
				parent: above.id,
			},
			undefined,
			exec,
		);
		if (!result.ok) throw new Error(result.guidance);
		const made = (result.details as { id: string; shared?: string }).id;
		expect(asked).toEqual([
			["mycelium", "share", above.id],
			["mycelium", "share", made],
		]);
		expect(result.message).toContain(
			`. Shared from this room as it was made: ${made} is shared here`,
		);
		expect(result.details).toMatchObject({ shared: "shared" });
	});

	it("makes the quest all the same where the node refuses", async () => {
		const state = buildState();
		process.env.MYCELIUM_WORKER_SOCKET = ROOM.MYCELIUM_WORKER_SOCKET;
		const { exec } = node(() => refused(`mycelium: ${OLD_NODE}`));
		const result = await create(
			state,
			fakePi(),
			fakeCtx(fixture.root),
			{
				action: "create",
				title: "Made on a room with an older node",
			},
			undefined,
			exec,
		);
		expect(result).toMatchObject({ ok: true, details: { shared: "not-yet" } });
	});

	it("asks nothing off a room, and its answer says nothing of sharing", async () => {
		const state = buildState();
		const { asked, exec } = node((quest) => shared(quest, "shared"));
		const result = await create(
			state,
			fakePi(),
			fakeCtx(fixture.root),
			{
				action: "create",
				title: "Made at home",
			},
			undefined,
			exec,
		);
		if (!result.ok) throw new Error(result.guidance);
		expect(asked).toEqual([]);
		expect(
			result.message.includes("hared from this room"),
			"a create off a room says nothing of a share",
		).toBe(false);
		expect(
			"shared" in (result.details as object),
			"its details carry no share either",
		).toBe(false);
	});
});
