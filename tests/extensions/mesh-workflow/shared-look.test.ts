/**
 * A look at a file asks its quest's share: only on a room, only of
 * the quest whose record keeps the file, after the look is raised,
 * and its session is told what the node answered and what asks again.
 */

import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	raisedShared,
	sharedSaid,
} from "../../../extensions/mesh-workflow/tools/shared-look.ts";
import type { Exec, ExecResult } from "../../../lib/core/exec/index.ts";
import { EXIT_TIMED_OUT } from "../../../lib/core/exec/index.ts";
import type { LookCopy } from "../../../lib/mesh/looks/copy.ts";
import type { Look } from "../../../lib/mesh/looks/looks.ts";

const QUEST = "QEST-20261212-AB12CD";
const ROOM = { MYCELIUM_WORKER_SOCKET: "/run/node/worker.sock" };
const COPY: LookCopy = {
	quest: QUEST,
	path: "attachments/looks/0123456789ab-page.png",
	sha256: "0".repeat(64),
};

/** A room's node saying the machine that made the room holds it. */
const HOME = `${QUEST} is shared here already, so nothing changes; kestrel, the machine that made this room, has said it holds 18 of its files`;

/** A program from before a room could ask, sharing with nobody. */
const ITSELF = `${QUEST} is shared, with 3 files; each link carries it from its next look`;

const AGAIN = ` \`mycelium share ${QUEST}\` asks again; where it answers the same, a send to need about the quest share (mesh_send to: need, about: "quest share") finds who holds it.`;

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
function printed(said: string): ExecResult {
	return {
		code: 0,
		stdout: `${JSON.stringify({ Ok: { Shared: { quest: QUEST, said } } })}\n`,
		stderr: "",
	};
}

const LOOK: Look = {
	v: 1,
	id: "look-page",
	at: "2026-12-12T04:20:00.000Z",
	session: "s1",
	kind: "file",
	target: "/work/page.png",
	title: "The page",
	why: "",
	state: "waiting",
	happened: "The page is drawn.",
	matters: "It is what he asked to see.",
};

describe("what a look's session asks of its node", () => {
	it("asks the share of the quest that keeps the file, by its id and nothing else", async () => {
		const { ran, asking } = node(printed(HOME));

		await sharedSaid(COPY, { env: ROOM, asking });

		expect(ran).toEqual([["mycelium", "share", QUEST]]);
	});

	it("asks nothing off a room, and says nothing", async () => {
		const { ran, asking } = node(printed(HOME));

		const said = await sharedSaid(COPY, { env: {}, asking });

		expect(said).toBe("");
		expect(ran).toEqual([]);
	});

	it("asks nothing where the switch is off", async () => {
		const { ran, asking } = node(printed(HOME));

		await sharedSaid(COPY, {
			env: { ...ROOM, PI_QUEST_SHARE: "off" },
			asking,
		});

		expect(ran).toEqual([]);
	});

	it("asks nothing for a look whose file is kept in no quest's record", async () => {
		const { ran, asking } = node(printed(HOME));

		const said = await sharedSaid(undefined, { env: ROOM, asking });

		expect(said).toBe("");
		expect(ran).toEqual([]);
	});

	it("asks nothing of a quest whose id is not a quest's, since it goes to a command", async () => {
		const { ran, asking } = node(printed(HOME));

		await sharedSaid({ ...COPY, quest: "--force" }, { env: ROOM, asking });
		await sharedSaid(
			{ ...COPY, quest: "PLAN-20261212-AB12CD" },
			{ env: ROOM, asking },
		);

		expect(ran).toEqual([]);
	});
});

describe("what a look's session is told of its quest's share", () => {
	it("says the node's own words where the machine that made the room takes it up", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node(printed(HOME)),
		});

		expect(said).toBe(
			` Asked now, this room's node says that quest is shared with the machine that made the room: "${HOME}".`,
		);
	});

	it("says the node's words and no verdict where they don't say the room's maker holds it", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node(printed(ITSELF)),
		});

		expect(said).toBe(
			` Asked now, this room's node answered "${ITSELF}", which does not say the machine that made the room holds that quest.${AGAIN}`,
		);
	});

	it("says it is not known where the ask is refused, since an earlier ask may have shared it", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node({ code: 1, stdout: "", stderr: "no such quest here\n" }),
		});

		expect(said).toBe(
			` Whether that quest is shared with the person's machine is not known: the ask came back refused: "no such quest here".${AGAIN}`,
		);
	});

	it("says it is not known where the node gave no answer in time", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node({ code: EXIT_TIMED_OUT, stdout: "", stderr: "" }),
		});

		expect(said).toBe(
			` Whether that quest is shared with the person's machine is not known: this room's node gave no answer in 10 s.${AGAIN}`,
		);
	});

	it("says it is not known where the answer can't be read", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node({ code: 0, stdout: "done\n", stderr: "" }),
		});

		expect(said).toBe(
			` Whether that quest is shared with the person's machine is not known: the node's answer could not be read.${AGAIN}`,
		);
	});

	it("sends a room from before a session could ask to who holds the share, since asking again says the same", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node({
				code: 1,
				stdout: "",
				stderr: `${QUEST} isn't on this machine: nothing to share\n`,
			}),
		});

		expect(said).toBe(
			` Whether that quest is shared with the person's machine is not known: this room's mycelium is from before a session could ask its node. A send to need about the quest share (mesh_send to: need, about: "quest share") finds who holds it.`,
		);
	});

	it("lays a command that could not be run on no node, as the exec ends it", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node({ code: 1, stdout: "", stderr: "spawn mycelium ENOENT\n" }),
		});

		expect(said).toBe(
			` Whether that quest is shared with the person's machine is not known: the ask came back refused: "spawn mycelium ENOENT".${AGAIN}`,
		);
	});

	it("throws nothing where the asking itself throws", async () => {
		const said = await sharedSaid(COPY, {
			env: ROOM,
			...node(new Error("spawn mycelium ENOENT")),
		});

		expect(said).toContain(`refused: "spawn mycelium ENOENT".`);
	});
});

describe("a look raised with its quest's share", () => {
	it("raises first, tells where the file is kept, then asks, and says both", async () => {
		const order: string[] = [];
		const asking: Exec = async () => {
			order.push("asked");
			return printed(HOME);
		};

		const said = await raisedShared(
			LOOK,
			() => undefined,
			undefined,
			QUEST,
			undefined,
			() => order.push("kept"),
			{
				env: ROOM,
				asking,
				raise: (_look, _tell, _ctx, _quest, kept) => {
					order.push("raised");
					kept?.(COPY);
					return "It is on their list.";
				},
			},
		);

		expect(order).toEqual(["raised", "kept", "asked"]);
		expect(said).toBe(
			`It is on their list. Asked now, this room's node says that quest is shared with the machine that made the room: "${HOME}".`,
		);
	});

	it("asks nothing for a look that kept no file", async () => {
		const { ran, asking } = node(printed(HOME));

		const said = await raisedShared(
			LOOK,
			() => undefined,
			undefined,
			QUEST,
			undefined,
			() => undefined,
			{ env: ROOM, asking, raise: () => "It is on their list." },
		);

		expect(said).toBe("It is on their list.");
		expect(ran).toEqual([]);
	});

	it("asks of the quest that keeps the file, which need not be the session's own", async () => {
		const { ran, asking } = node(printed(HOME));

		await raisedShared(
			LOOK,
			() => undefined,
			undefined,
			"QEST-20261212-ZZ99ZZ",
			undefined,
			() => undefined,
			{
				env: ROOM,
				asking,
				raise: (_look, _tell, _ctx, _quest, kept) => {
					kept?.(COPY);
					return "It is on their list.";
				},
			},
		);

		expect(ran).toEqual([["mycelium", "share", QUEST]]);
	});

	it("is stopped with its call, so a silent node holds no stopped call", async () => {
		// Stands in for a node that never answers.
		const bin = mkdtempSync(join(tmpdir(), "look-share-"));
		writeFileSync(join(bin, "mycelium"), "#!/bin/sh\nexec sleep 30\n");
		chmodSync(join(bin, "mycelium"), 0o755);
		vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);
		const stopped = new AbortController();
		stopped.abort();

		try {
			const said = await raisedShared(
				LOOK,
				() => undefined,
				undefined,
				QUEST,
				stopped.signal,
				() => undefined,
				{
					env: ROOM,
					raise: (_look, _tell, _ctx, _quest, kept) => {
						kept?.(COPY);
						return "It is on their list.";
					},
				},
			);

			expect(said).toContain("the ask was stopped.");
		} finally {
			vi.unstubAllEnvs();
			rmSync(bin, { recursive: true, force: true });
		}
	});
});
