/**
 * A pi a spawn starts on a cloud room is a lane there, started as
 * start-world starts one (PUR3W9 [237c8138]): at fence, in a folder of
 * its own under the room's trees. On 4 December a spawn nobody declared
 * a fence for was refused by the room as it began, with exit 64, after
 * its start had answered as started (WCJQSG [db847c30]), and one that
 * named no folder of the room's began in the worker's home, which the
 * room's node can't enter, so its holder ended with "Permission denied"
 * before pi (PUR3W9 [682afd64]).
 */
import { describe, expect, it, vi } from "vitest";
import {
	heldWords,
	type MakeRoomFolder,
	makeFolderThrough,
	roomLaneFor,
	type ShareQuest,
	type StartOnNode,
	spawnHeld,
	startNames,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";
import type { DeclaredFence } from "../../../../lib/internal/fence/fence-declaration.ts";
import { FIRST_TEXT_VARIABLE } from "../../../../lib/internal/quest/sessions/first-words.ts";
import type { NodeStart } from "../../../../lib/mesh/node.ts";
import type { Need } from "../../../../lib/mesh/placement.ts";
import { fakeDriver } from "../../../lib/terminal/fakes.ts";

vi.mock("node:os", async (actual) => ({
	...(await actual<typeof import("node:os")>()),
	hostname: () => "optimus",
}));

const ROOM = "v2s-gcp-provider-pur3w9-1796385722";
const QUEST = "QEST-20261025-85PKB2";

/** A start's name, a session's kind of id, named at 16:21:29 UTC on 4 December. */
const ONCE = "01a241dc-57a3-7f60-8a1b-2c3d4e5ff6da";

const opening = {
	platform: "linux",
	ancestry: false,
	settings: { drivers: { kitty: { path: "/bin/sh" } } },
	env: { KITTY_PANE: "1" },
} as const;

/** A lane asked of the room from a folder that is no repository's. */
function lane(
	more: {
		sandbox?: DeclaredFence;
		command?: string;
		cwd?: string;
		machine?: string;
		needs?: readonly Need[];
		firstText?: string;
		dryRun?: boolean;
	} = {},
) {
	return {
		machine: more.machine ?? ROOM,
		needs: more.needs ?? [{ kind: "cloud" } as const],
		...(more.sandbox ? { sandbox: more.sandbox } : {}),
		command: more.command ?? "pi",
		cwd: more.cwd ?? "/home/joel/.local/share/pi/quests/QEST-20261025-85PKB2",
		home: "/home/joel",
		questId: QUEST,
		layout: "tab",
		...(more.firstText !== undefined ? { firstText: more.firstText } : {}),
		options: {
			...opening,
			drivers: [fakeDriver("kitty")],
			dryRun: more.dryRun ?? false,
		},
	} as const;
}

/** A room's node that starts whatever it is asked, keeping each ask. */
function room() {
	const asked: NodeStart[] = [];
	const start: StartOnNode = async (one) => {
		asked.push(one);
		return {
			ok: true,
			started: {
				machine: one.machine,
				held: "183beccf",
				folder: one.folder ?? "/home/worker",
				attach: ["mycelium", "attach", "183beccf"],
			},
		};
	};
	return { asked, start };
}

/**
 * Sharing that answers `answer`, keeping each quest it shared and whether
 * it was given to write.
 */
function sharing(answer: Awaited<ReturnType<ShareQuest>> = { ok: true }) {
	const shared: string[] = [];
	const written: (boolean | undefined)[] = [];
	const share: ShareQuest = async (questId, _machine, write) => {
		shared.push(questId);
		written.push(write);
		return answer;
	};
	return { shared, written, share };
}

/** Folder-making that answers `answer`, keeping what it was asked to make. */
function making(answer: Awaited<ReturnType<MakeRoomFolder>> = { ok: true }) {
	const made: [string, string][] = [];
	const make: MakeRoomFolder = async (machine, folder) => {
		made.push([machine, folder]);
		return answer;
	};
	return { made, make };
}

/** Names that give every start `ONCE`, as a first ask is named. */
const named = () => ({
	...startNames(),
	nameFor: () => ONCE,
});

describe("the level a pi starts at on a cloud room", () => {
	it("is refused here, before anything is asked, when it would start strict", async () => {
		const { asked, start } = room();
		const { shared, share } = sharing();
		const { made, make } = making();
		const outcome = await spawnHeld(
			lane({ sandbox: "strict" }),
			start,
			share,
			named(),
			make,
		);
		expect(outcome.ok, "it is refused").toBe(false);
		expect(!outcome.ok && outcome.refusal).toContain(
			`Nothing was started: ${ROOM} is a cloud room, which starts a session at fence, or at its own level when none is declared, and refuses a strict one the moment it begins, though its start still answers as started. This one would start strict: it was declared so, or nothing was declared and its spawner is strict. Declare fence: "fence" on the spawn, or on its quest with need-add.`,
		);
		expect(
			!outcome.ok && outcome.refusal,
			"it says how to start it on optimus",
		).toContain("name optimus as its machine, with no cloud need.");
		expect(
			!outcome.ok && outcome.refusal,
			"it repeats the two tests",
		).toContain("(1) it needs none of optimus's own credentials");
		expect(asked, "the room's node is asked nothing").toEqual([]);
		expect(shared, "no quest is shared").toEqual([]);
		expect(made, "no folder is made").toEqual([]);
	});

	// The room bar starts a session that asks for no level at the room's
	// own: only a strict one is refused there, so only that is here.
	it("starts at the room's own level when it is handed no fence, and says so", async () => {
		const { asked, start } = room();
		const { made, make } = making();
		const outcome = await spawnHeld(
			lane(),
			start,
			sharing().share,
			named(),
			make,
		);
		expect(asked[0]?.command).toEqual(heldWords("pi", QUEST));
		expect(made, "it is a lane, with a folder of its own").toEqual([
			[ROOM, roomLaneFor(QUEST, ONCE)],
		]);
		expect(outcome.ok && outcome.message).toContain(
			"A cloud room starts a session handed no fence at the room's own level, with no fence of pi's around its commands.",
		);
	});

	// Council 000002 on #2809, F1: a reopen is handed no fence whatever
	// was declared, since it keeps its own.
	it("starts a session reopened by its command, which is handed no fence", async () => {
		const { asked, start } = room();
		const outcome = await spawnHeld(
			lane({ command: "pi --session 0a1b2c3d" }),
			start,
			sharing().share,
			named(),
			making().make,
		);
		expect(outcome.ok && outcome.message).toContain("Started a held session");
		expect(asked).toHaveLength(1);
	});

	it("is refused on a plan too, which says what the spawn would do", async () => {
		const outcome = await spawnHeld(
			lane({ sandbox: "strict", dryRun: true }),
			room().start,
			sharing().share,
			named(),
			making().make,
		);
		expect(!outcome.ok && outcome.refusal).toContain(
			"This one would start strict",
		);
	});

	// Council 000001, A: the machine alone makes it a room's.
	it("is refused on a room named with no cloud need", async () => {
		const outcome = await spawnHeld(
			lane({ sandbox: "strict", needs: [] }),
			room().start,
			sharing().share,
			named(),
			making().make,
		);
		expect(!outcome.ok && outcome.refusal).toContain(`${ROOM} is a cloud room`);
	});

	it("starts once the spawn hands it the fence", async () => {
		const { asked, start } = room();
		const outcome = await spawnHeld(
			lane({ sandbox: "fence" }),
			start,
			sharing().share,
			named(),
			making().make,
		);
		expect(outcome.ok, "it started").toBe(true);
		expect(asked[0]?.command).toEqual(
			heldWords("pi", QUEST, undefined, undefined, "fence"),
		);
	});

	it("leaves a command of the caller's own to start as it did", async () => {
		const { asked, start } = room();
		const { made, make } = making();
		const outcome = await spawnHeld(
			lane({ command: "nix flake check", sandbox: "strict" }),
			start,
			sharing().share,
			named(),
			make,
		);
		expect(outcome.ok, "it started").toBe(true);
		expect(made, "a command is no lane, so no folder is made").toEqual([]);
		expect(
			asked[0]?.folder,
			"it begins where the room's node can enter, not the worker's home",
		).toBe("/world/trees");
	});

	it("refuses no strict pi elsewhere", async () => {
		const outcome = await spawnHeld(
			lane({ machine: "equilibrius", needs: [], sandbox: "strict" }),
			room().start,
			sharing().share,
			named(),
			making().make,
		);
		expect(outcome.ok, "a Mac starts it as before").toBe(true);
	});
});

describe("the folder a lane begins in on a cloud room", () => {
	it("is named for its quest, its start's time and its start's name", () => {
		expect(roomLaneFor(QUEST, ONCE)).toBe(
			"/world/trees/85pkb2-1204162129-4e5ff6da",
		);
	});

	it("holds only lowercase letters, digits and hyphens, whatever names it", () => {
		expect(roomLaneFor("QEST 1/../x", "not; a name $(rm)")).toMatch(
			/^\/world\/trees\/[a-z0-9-]+$/,
		);
		expect(roomLaneFor("", "")).toBe("/world/trees/lane");
	});

	it("is made on the room first, then named to its node", async () => {
		const { asked, start } = room();
		const { made, make } = making();
		const outcome = await spawnHeld(
			lane({ sandbox: "fence" }),
			start,
			sharing().share,
			named(),
			make,
		);
		const folder = roomLaneFor(QUEST, ONCE);
		expect(made).toEqual([[ROOM, folder]]);
		expect(asked[0]?.folder).toBe(folder);
		expect(outcome.ok && outcome.message).toContain(`begun in ${folder}`);
	});

	it("is the room's own checkout, made by nobody, for work in a repository", async () => {
		const { asked, start } = room();
		const { made, make } = making();
		await spawnHeld(
			lane({ sandbox: "fence", cwd: "/home/joel/src/core.nix" }),
			start,
			sharing().share,
			named(),
			make,
		);
		expect(made).toEqual([]);
		expect(asked[0]?.folder).toBe("/world/src/core.nix");
	});

	it("is a room's folder the spawn named, as it named it", async () => {
		const { asked, start } = room();
		const { made, make } = making();
		await spawnHeld(
			lane({ sandbox: "fence", cwd: "/world/trees/mine" }),
			start,
			sharing().share,
			named(),
			make,
		);
		expect(made).toEqual([]);
		expect(asked[0]?.folder).toBe("/world/trees/mine");
	});

	// A start the node never answered may still land, so it is asked
	// again under its kept name, and must name the folder it made.
	it("is the same folder when its start is asked again under its kept name", async () => {
		const names = startNames();
		const folders: (string | undefined)[] = [];
		const silent: StartOnNode = async (one) => {
			folders.push(one.folder);
			return { ok: false, reason: "answered nothing", mayLand: true };
		};
		const asking = lane({ sandbox: "fence" });
		const { made, make } = making();
		await spawnHeld(asking, silent, sharing().share, names, make);
		await spawnHeld(asking, silent, sharing().share, names, make);
		expect(folders[0]).toMatch(/^\/world\/trees\/85pkb2-\d{10}-[0-9a-f]{8}$/);
		expect(folders[1], "the folder the first ask made").toBe(folders[0]);
		expect(made.map(([, folder]) => folder)).toEqual(folders);
	});

	it("is another folder for another start of the same quest", async () => {
		const names = startNames();
		const { asked, start } = room();
		const asking = lane({ sandbox: "fence" });
		await spawnHeld(asking, start, sharing().share, names, making().make);
		await spawnHeld(asking, start, sharing().share, names, making().make);
		expect(asked[1]?.folder).not.toBe(asked[0]?.folder);
	});

	it("is the room's trees when it can't be made, and the lane is told to make its own", async () => {
		const { asked, start } = room();
		const { make } = making({ ok: false, reason: "no link reaches it" });
		const outcome = await spawnHeld(
			lane({ sandbox: "fence", firstText: "Carry on with your quest." }),
			start,
			sharing().share,
			named(),
			make,
		);
		const folder = roomLaneFor(QUEST, ONCE);
		expect(asked[0]?.folder, "never the worker's home").toBe("/world/trees");
		expect(outcome.ok && outcome.message).toContain(
			`Its folder ${folder} couldn't be made there (no link reaches it), so it begins in /world/trees and is told to make its own.`,
		);
		const told = asked[0]?.command.find((word) =>
			word.startsWith(`${FIRST_TEXT_VARIABLE}=`),
		);
		expect(told).toContain("Carry on with your quest.");
		expect(told).toContain(`mkdir ${folder}`);
	});

	it("is made by no plan, which says it would be", async () => {
		const { asked, start } = room();
		const { made, make } = making();
		const outcome = await spawnHeld(
			lane({ sandbox: "fence", dryRun: true }),
			start,
			sharing().share,
			named(),
			make,
		);
		expect(made).toEqual([]);
		expect(asked).toEqual([]);
		expect(outcome.ok && outcome.message).toContain(
			"to start a held session in a folder of its own made under /world/trees",
		);
	});
});

describe("the quest a room's lane is given", () => {
	it("is given to write as well as read, so its record comes home", async () => {
		const { start } = room();
		const { shared, written, share } = sharing();
		await spawnHeld(
			lane({ sandbox: "fence" }),
			start,
			share,
			named(),
			making().make,
		);
		expect(shared).toEqual([QUEST]);
		expect(written).toEqual([true]);
	});

	it("is given to read alone on a machine that is no room", async () => {
		const { start } = room();
		const { written, share } = sharing();
		await spawnHeld(
			lane({ machine: "equilibrius", needs: [] }),
			start,
			share,
			named(),
			making().make,
		);
		expect(written).toEqual([false]);
	});

	it("says so when a mycelium from before share --write gave it to read alone", async () => {
		const { start } = room();
		const outcome = await spawnHeld(
			lane({ sandbox: "fence" }),
			start,
			sharing({ ok: true, readOnly: true }).share,
			named(),
			making().make,
		);
		expect(outcome.ok && outcome.message).toContain(
			`Its quest was shared there to read only, since this machine's mycelium has no share --write, so what the session writes of its record stays on ${ROOM}.`,
		);
	});

	it("is named with --write by a plan, and by what a failed share says to run", async () => {
		const { start } = room();
		const planned = await spawnHeld(
			lane({ sandbox: "fence", dryRun: true }),
			start,
			sharing().share,
			named(),
			making().make,
		);
		expect(planned.ok && planned.message).toContain(
			`run mycelium share ${QUEST} --to ${ROOM} --write, then `,
		);
		const unshared = await spawnHeld(
			lane({ sandbox: "fence" }),
			start,
			sharing({ ok: false, reason: "no link reaches it" }).share,
			named(),
			making().make,
		);
		expect(unshared.ok && unshared.message).toContain(
			`run mycelium share ${QUEST} --to ${ROOM} --wait --write to give it one.`,
		);
	});
});

describe("making a lane's folder through mycelium", () => {
	const folder = "/world/trees/85pkb2-1204162129-4e5ff6da";

	it("runs mkdir on the room, begun in its trees, and takes its word that the folder is ready", async () => {
		const ran: (readonly string[])[] = [];
		const make = makeFolderThrough(async (program, args) => {
			ran.push([program, ...args]);
			return { code: 0, stdout: `folder-ready ${folder}\n`, stderr: "" };
		});
		expect(await make(ROOM, folder)).toEqual({ ok: true });
		expect(ran[0]?.slice(0, 8)).toEqual([
			"mycelium",
			"run",
			"--need",
			`machine=${ROOM}`,
			"--folder",
			"/world/trees",
			"--",
			"/run/current-system/sw/bin/bash",
		]);
		expect(ran[0]?.at(-1), "the folder is the script's $0").toBe(folder);
	});

	it("counts a run that doesn't say the folder is ready as not made", async () => {
		const quiet = makeFolderThrough(async () => ({
			code: 0,
			stdout: "",
			stderr: "",
		}));
		expect(await quiet(ROOM, folder)).toEqual({
			ok: false,
			reason: "mycelium run exited 0 and said nothing that shows",
		});
		const other = makeFolderThrough(async () => ({
			code: 0,
			stdout: "folder-ready /world/trees/another\n",
			stderr: "",
		}));
		expect((await other(ROOM, folder)).ok, "another folder's word").toBe(false);
	});

	// PUR3W9 [0828d25e]: a tainted room's refusal came as one 8,444-byte
	// line naming every machine of the realm.
	it("says what mycelium said of the room itself, of a line naming every machine", async () => {
		const others = Array.from(
			{ length: 40 },
			(_, at) => `v2s-gcp-provider-other-${at} isn't ${ROOM}`,
		).join("; ");
		const make = makeFolderThrough(async () => ({
			code: 255,
			stdout: "",
			stderr: `mycelium: nowhere: optimus isn't ${ROOM}; ${others}; ${ROOM} refuses: not yet keyed and at main; equilibrius isn't ${ROOM}\n`,
		}));
		expect(await make(ROOM, folder)).toEqual({
			ok: false,
			reason: `${ROOM} refuses: not yet keyed and at main`,
		});
	});

	it("says why a run that failed did", async () => {
		const make = makeFolderThrough(async () => ({
			code: 1,
			stdout: "",
			stderr: "mycelium: no machine answers the need\n",
		}));
		expect(await make(ROOM, folder)).toEqual({
			ok: false,
			reason: "mycelium: no machine answers the need",
		});
	});
});
