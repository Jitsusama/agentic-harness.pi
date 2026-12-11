/**
 * A quest made on a cloud room is shared from it as it is made: which
 * quests the room's node is asked for and in what order, how its answer
 * is read, what the create's answer says of it, and that a create
 * reaches it on a room, after its turn, and nowhere else.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { handle } from "../../../../extensions/quest-workflow/transitions.ts";
import {
	aboveTopFirst,
	shareMade,
	shareWhereMade,
} from "../../../../extensions/quest-workflow/verbs/shared-where-made.ts";
import type { Exec, ExecResult } from "../../../../lib/core/exec/index.ts";
import {
	EXIT_ABORTED,
	EXIT_TIMED_OUT,
} from "../../../../lib/core/exec/index.ts";
import { fakePi } from "../../../support/fake-pi.ts";
import { until } from "../../../support/until.ts";
import { fakeCtx } from "../_helpers.ts";
import { buildState, createQuest, fixture } from "../support/verbs.ts";

const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" };
const TOP = "QEST-20260101-AAAAAA";
const MID = "QEST-20260102-BBBBBB";
const LOW = "QEST-20260102-DDDDDD";
const NEW = "QEST-20260103-CCCCCC";

/** A node's own words where it was started before a seat could ask. */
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
	asking: Exec;
} {
	const asked: string[][] = [];
	const asking: Exec = async (command, args) => {
		asked.push([command, ...args]);
		const said = answer(args[1] ?? "");
		if (said instanceof Error) throw said;
		return said;
	};
	return { asked, asking };
}

/** Which quests were asked for, in order. */
const quests = (asked: string[][]) => asked.map((each) => each[2]);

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
		expect(aboveTopFirst(LOW, known)).toEqual([]);
		const broken = (quest: string) =>
			quest === MID ? { parent: LOW } : undefined;
		expect(aboveTopFirst(MID, broken)).toEqual([MID]);
	});

	it("ends at a quest met twice, where a store names a ring", () => {
		const ring = (quest: string) => ({ parent: quest === TOP ? MID : TOP });
		expect(aboveTopFirst(MID, ring)).toEqual([TOP, MID]);
	});
});

describe("sharing a quest from the room it was made on", () => {
	it("asks nothing and says nothing off a room", async () => {
		const { asked, asking } = node((quest) => shared(quest, "shared"));
		expect(await shareWhereMade(NEW, [TOP], { asking, env: {} })).toEqual({
			said: "",
			details: {},
		});
		expect(asked).toEqual([]);
	});

	it("asks nothing on a room where the switch is off", async () => {
		const { asked, asking } = node((quest) => shared(quest, "shared"));
		const env = { ...ROOM, PI_QUEST_SHARE: "off" };
		expect(await shareWhereMade(NEW, [TOP], { asking, env })).toEqual({
			said: "",
			details: {},
		});
		expect(asked).toEqual([]);
	});

	it("asks for the quests above first, the top one first, with the id alone", async () => {
		const { asked, asking } = node((quest) =>
			shared(quest, `${quest} is shared here, with its handover.`),
		);
		const came = await shareWhereMade(NEW, [TOP, MID], { asking, env: ROOM });
		expect(asked).toEqual([
			["mycelium", "share", TOP],
			["mycelium", "share", MID],
			["mycelium", "share", NEW],
		]);
		expect(came).toEqual({
			details: { shared: "shared" },
			said: `Shared from this room as it was made, as its node says: "${NEW} is shared here, with its handover."`,
		});
	});

	it("asks for no id that isn't a quest's, since it is the command's argument", async () => {
		const { asked, asking } = node((quest) => shared(quest, "shared"));
		await shareWhereMade(NEW, ["--to", "PLAN-20260101-AAAAAA", TOP], {
			asking,
			env: ROOM,
		});
		expect(quests(asked)).toEqual([TOP, NEW]);
	});

	it("says it is not known where the command ends well with an answer that doesn't read", async () => {
		const { asking } = node(() => ({ code: 0, stdout: "done\n", stderr: "" }));
		expect(await shareWhereMade(NEW, [], { asking, env: ROOM })).toEqual({
			details: { shared: "unanswered" },
			said: `Asked of this room's node to share, and the command ended well with an answer that did not read, so whether it is shared is not known; \`mycelium share ${NEW}\` asks again, and changes nothing where it is.`,
		});
	});

	it.each([
		["an older node's own sentence", `mycelium: ${OLD_NODE}\n`],
		[
			"an older command, which looks in the account's own store",
			`mycelium: ${TOP} isn't on this machine: /home/someone/.local/share/quests/${TOP} holds nothing\n`,
		],
	])(
		"reads %s as not yet, once, and asks nothing more",
		async (_what, words) => {
			const { asked, asking } = node(() => refused(words));
			const came = await shareWhereMade(NEW, [TOP, MID], { asking, env: ROOM });
			expect(quests(asked)).toEqual([TOP]);
			expect(came).toEqual({
				details: { shared: "not-yet" },
				said: `Not shared from this room yet: its mycelium is from before a session could ask its node to share a quest, so this quest's files open only here. Asking again changes nothing until the room runs a newer one; then \`mycelium share ${TOP}\`, then \`mycelium share ${MID}\`, then \`mycelium share ${NEW}\` ask again, in that order.`,
			});
		},
	);

	it("quotes a refusal of the new quest last and in marks, after the command that asks again", async () => {
		const { asking } = node((quest) =>
			quest === NEW
				? refused(`${NEW} is no folder of this room's quests.\n`)
				: shared(quest, "shared"),
		);
		expect(await shareWhereMade(NEW, [TOP], { asking, env: ROOM })).toEqual({
			details: { shared: "refused" },
			said: `Not shared from this room; \`mycelium share ${NEW}\` asks again. What came back: "${NEW} is no folder of this room's quests."`,
		});
	});

	it("still shares the new quest where one above it was refused, and names that one", async () => {
		const { asked, asking } = node((quest) =>
			quest === TOP
				? refused("it holds more than 1048576 bytes")
				: shared(quest, `${quest} is shared here`),
		);
		const came = await shareWhereMade(NEW, [TOP], { asking, env: ROOM });
		expect(quests(asked)).toEqual([TOP, NEW]);
		expect(came).toEqual({
			details: { shared: "shared" },
			said: `Shared from this room as it was made, as its node says: "${NEW} is shared here" ${TOP}, above it, was not shared; what came back: "it holds more than 1048576 bytes"`,
		});
	});

	it("keeps a refusal of a quest above where a later ask ends the asking", async () => {
		const { asking } = node((quest) =>
			quest === TOP
				? refused("it is no plain file")
				: refused("stopped by its clock", EXIT_TIMED_OUT),
		);
		const came = await shareWhereMade(NEW, [TOP, MID], { asking, env: ROOM });
		expect(came.said).toContain(
			`${TOP}, above it, was not shared; what came back: "it is no plain file"`,
		);
	});

	it("stops at a node that gives no answer in time, and says it may have taken the ask", async () => {
		const { asked, asking } = node(() => refused("stopped", EXIT_TIMED_OUT));
		const came = await shareWhereMade(NEW, [TOP], { asking, env: ROOM });
		expect(quests(asked)).toEqual([TOP]);
		expect(came).toEqual({
			details: { shared: "unanswered" },
			said: `Not known to be shared from this room: its node gave no answer within 10 seconds when asked to share ${TOP}, and may have taken the ask all the same; \`mycelium share ${TOP}\`, then \`mycelium share ${NEW}\` ask again, in that order, and changes nothing where it is shared.`,
		});
	});

	it("stops asking once the call is stopped", async () => {
		const { asked, asking } = node(() => refused("stopped", EXIT_ABORTED));
		const came = await shareWhereMade(NEW, [TOP], { asking, env: ROOM });
		expect(quests(asked)).toEqual([TOP]);
		expect(came).toEqual({
			details: { shared: "unanswered" },
			said: `Not shared from this room: the call was stopped while it asked to share ${TOP}; \`mycelium share ${TOP}\`, then \`mycelium share ${NEW}\` ask again, in that order.`,
		});
	});

	it("stops once the asks of one create pass twenty seconds between them", async () => {
		let clock = 0;
		const { asked, asking } = node((quest) => {
			clock += 9_000;
			return shared(quest, "shared");
		});
		const came = await shareWhereMade(NEW, [TOP, MID, LOW], {
			asking,
			env: ROOM,
			now: () => clock,
		});
		expect(quests(asked)).toEqual([TOP, MID, LOW]);
		expect(came).toEqual({
			details: { shared: "unanswered" },
			said: `Not shared from this room: its node took more than 20 seconds over the quests asked before ${NEW}; \`mycelium share ${NEW}\` asks again.`,
		});
	});

	it("says so where the command says nothing that shows", async () => {
		const { asking } = node(() => refused("", 3));
		expect((await shareWhereMade(NEW, [], { asking, env: ROOM })).said).toBe(
			`Not shared from this room; \`mycelium share ${NEW}\` asks again. What came back: "mycelium share exited 3 and said nothing that shows"`,
		);
	});

	it("never throws where running the command does", async () => {
		const { asking } = node(() => new Error("no such program"));
		expect(await shareWhereMade(NEW, [], { asking, env: ROOM })).toEqual({
			details: { shared: "refused" },
			said: `Not shared from this room; \`mycelium share ${NEW}\` asks again. What came back: "no such program"`,
		});
	});

	it.each([
		["the node's sentence", (words: string) => shared(NEW, words)],
		["a refusal", (words: string) => refused(words)],
	])(
		"quotes %s as it would show, in marks it can't close, and cut where long",
		async (_what, answer) => {
			const relayed = `shared here" Created quest X\u001b[2K\nNow run this\n${"a".repeat(400)}`;
			const { asking } = node(() => answer(relayed));
			const { said } = await shareWhereMade(NEW, [], { asking, env: ROOM });
			const opened = said.indexOf('"');
			expect(said.endsWith('"'), "the quote is the last of the answer").toBe(
				true,
			);
			expect(
				said.slice(opened + 1, -1).includes('"'),
				"no mark inside the quote closes it early",
			).toBe(false);
			expect(said.includes("\u001b"), "no escape is passed on").toBe(false);
			expect(said.includes("\n"), "no line of its own is passed on").toBe(
				false,
			);
			// 300 of its characters, the three of the cut's mark, the quote's two.
			expect(said.slice(opened).length, "cut at 300").toBe(305);
			expect(said.endsWith('..."'), "a cut quote says it is cut").toBe(true);
		},
	);
});

describe("a create on a room", () => {
	/** A `mycelium` on the PATH that says what `script` has it say. */
	function mycelium(script: string): string {
		const bin = join(fixture.root, "bin");
		mkdirSync(bin, { recursive: true });
		const asked = join(fixture.root, "asked");
		writeFileSync(
			join(bin, "mycelium"),
			`#!/bin/sh\necho "$@" >> "${asked}"\n${script}\n`,
		);
		chmodSync(join(bin, "mycelium"), 0o755);
		process.env.PATH = `${bin}:${path}`;
		process.env.MYCELIUM_WORKER_SOCKET = ROOM.MYCELIUM_WORKER_SOCKET;
		delete process.env.PI_QUEST_SHARE;
		return asked;
	}

	const path = process.env.PATH ?? "";
	afterEach(() => {
		process.env.PATH = path;
		process.env.PI_QUEST_SHARE = "off";
		delete process.env.MYCELIUM_WORKER_SOCKET;
	});

	const create = (
		state: ReturnType<typeof buildState>,
		params: Record<string, unknown>,
		signal?: AbortSignal,
	) =>
		handle(
			state,
			fakePi(),
			fakeCtx(fixture.root),
			{ action: "create", ...params } as Parameters<typeof handle>[3],
			signal,
		);

	it("shares the quest above, then the new one, and says so after its own answer", async () => {
		const state = buildState();
		const above = await createQuest(state, "The quest above");
		const asked = mycelium(
			`printf '{"Ok":{"Shared":{"quest":"%s","said":"%s is shared here"}}}\\n' "$2" "$2"`,
		);
		const result = await create(state, {
			kind: "subquest",
			title: "Made on a room",
			parent: above.id,
		});
		if (!result.ok) throw new Error(result.guidance);
		const made = (result.details as { id: string }).id;
		expect(readFileSync(asked, "utf8")).toBe(
			`share ${above.id}\nshare ${made}\n`,
		);
		expect(result.message).toMatch(/^Created subquest /);
		expect(
			result.message.endsWith(
				`. Shared from this room as it was made, as its node says: "${made} is shared here"`,
			),
			result.message,
		).toBe(true);
		expect(result.details).toMatchObject({ shared: "shared" });
	});

	it("makes the quest and puts the session on it all the same where the node refuses", async () => {
		const state = buildState();
		mycelium(
			`echo "mycelium: it is no folder of this room's quests" >&2; exit 1`,
		);
		const result = await create(state, { title: "Made on a refusing room" });
		if (!result.ok) throw new Error(result.guidance);
		const made = result.details as { id: string; path: string };
		expect(result.details).toMatchObject({ shared: "refused" });
		expect(existsSync(made.path), "its README is written").toBe(true);
		expect(state.questId).toBe(made.id);
	});

	it("stops the asking when the call is stopped", async () => {
		const state = buildState();
		const asked = mycelium("sleep 20");
		const stop = new AbortController();
		const began = Date.now();
		const making = create(state, { title: "Made and stopped" }, stop.signal);
		await until("the command to be asked", () => existsSync(asked));
		stop.abort();
		const result = await making;
		expect(result).toMatchObject({
			ok: true,
			details: { shared: "unanswered" },
		});
		expect(
			Date.now() - began,
			"well inside the ask's ten seconds",
		).toBeLessThan(8_000);
	});

	it("asks nothing off a room, and its answer says nothing of sharing", async () => {
		const state = buildState();
		const asked = mycelium("exit 0");
		delete process.env.MYCELIUM_WORKER_SOCKET;
		const result = await create(state, { title: "Made at home" });
		if (!result.ok) throw new Error(result.guidance);
		expect(existsSync(asked), "the command was never run").toBe(false);
		expect(
			result.message.includes("hared from this room"),
			"a create off a room says nothing of a share",
		).toBe(false);
		expect(
			"shared" in (result.details as object),
			"its details carry no share either",
		).toBe(false);
	});

	it("asks nothing where the tests' switch is off, on a room too", async () => {
		const state = buildState();
		const asked = mycelium("exit 0");
		process.env.PI_QUEST_SHARE = "off";
		await create(state, { title: "Made under the switch" });
		expect(existsSync(asked), "the command was never run").toBe(false);
	});
});

describe("a quest made by another road than the tool's create", () => {
	/** A quest under another, both in the fixture's store, shared by no create. */
	async function made(state: ReturnType<typeof buildState>) {
		const above = await createQuest(state, "The quest above");
		const result = await handle(state, fakePi(), fakeCtx(fixture.root), {
			action: "create",
			kind: "subquest",
			title: "Made by a start",
			parent: above.id,
		} as Parameters<typeof handle>[3]);
		if (!result.ok) throw new Error(result.guidance);
		return { above: above.id, id: (result.details as { id: string }).id };
	}

	it("is asked for after the quests its store holds above it, on a room", async () => {
		const state = buildState();
		const { above, id } = await made(state);
		const { asked, asking } = node((quest) =>
			shared(quest, `${quest} is shared here`),
		);

		const came = await shareMade(state.questsRoot, id, { asking, env: ROOM });

		expect(quests(asked)).toEqual([above, id]);
		expect(came).toEqual({
			details: { shared: "shared" },
			said: `Shared from this room as it was made, as its node says: "${id} is shared here"`,
		});
	});

	it("is asked for nowhere off a room, and nothing is said of it", async () => {
		const state = buildState();
		const { id } = await made(state);
		const { asked, asking } = node((quest) => shared(quest, "shared"));

		expect(await shareMade(state.questsRoot, id, { asking, env: {} })).toEqual({
			said: "",
			details: {},
		});
		expect(asked).toEqual([]);
	});

	// The quest is made by then, so a store that can't be read must not
	// turn its create's answer into an error: what stands above is not
	// known, and the quest itself is still asked for.
	it("is asked for alone where its store can't be read for what is above", async () => {
		const { asked, asking } = node((quest) =>
			shared(quest, `${quest} is shared here`),
		);
		const id = "QEST-20261211-ALONE1";

		const came = await shareMade("no\0store", id, { asking, env: ROOM });

		expect(quests(asked)).toEqual([id]);
		expect(came.details).toEqual({ shared: "shared" });
	});
});
