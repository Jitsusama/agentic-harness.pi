/**
 * A lane's folder under a room's trees is that room's alone, so a start
 * asked of another machine never names the asker's own.
 *
 * A cell seated on a room asks from its lane, a folder under the room's
 * trees, and a spawn to another room named that folder as it was: the
 * other room has no such folder, so its node began the session in the
 * worker's home and answered as started, and a node that refuses a
 * folder it hasn't would start nothing at all. Only a folder the call
 * itself chose is named as it is: the one it named, or the one the
 * session it reopens ran in.
 */
import { describe, expect, it, vi } from "vitest";
import {
	type MakeRoomFolder,
	roomLaneFor,
	type StartOnNode,
	spawnHeld,
	startNames,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";
import type { CwdSource } from "../../../../lib/internal/quest/reopening/reopen.ts";
import type { NodeStart } from "../../../../lib/mesh/node.ts";
import { fakeDriver } from "../../../lib/terminal/fakes.ts";

vi.mock("node:os", async (actual) => ({
	...(await actual<typeof import("node:os")>()),
	hostname: () => "v2s-gcp-provider-pur3w9-1796385001",
}));

/** The room the asker is seated on, as the mock above names it. */
const HERE = "v2s-gcp-provider-pur3w9-1796385001";
const OTHER_ROOM = "v2s-gcp-provider-pur3w9-1796385722";
const QUEST = "QEST-20261025-85PKB2";
const ONCE = "01a241dc-57a3-7f60-8a1b-2c3d4e5ff6da";

/** The asker's own lane on the room it is seated on, and a folder in it. */
const ASKERS_LANE = "/world/trees/85pkb2-1205092249-559524ec";
const WITHIN_IT = `${ASKERS_LANE}/checkout`;

/** A start asked from `cwd` on a room, of another machine. */
function asking(
	cwd: string,
	more: {
		command?: string;
		machine?: string;
		cwdSource?: CwdSource | "given";
		dryRun?: boolean;
	} = {},
) {
	const machine = more.machine ?? OTHER_ROOM;
	return {
		machine,
		needs: [],
		sandbox: "fence",
		command: more.command ?? "pi",
		cwd,
		...(more.cwdSource !== undefined ? { cwdSource: more.cwdSource } : {}),
		home: "/home/worker",
		questId: QUEST,
		layout: "tab",
		options: {
			platform: "linux",
			ancestry: false,
			settings: { drivers: { kitty: { path: "/bin/sh" } } },
			env: { KITTY_PANE: "1" },
			drivers: [fakeDriver("kitty")],
			dryRun: more.dryRun ?? false,
		},
	} as const;
}

/** A node that starts whatever it is asked, keeping each ask. */
function node() {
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

/** Folder-making that answers `answer`, keeping what it was asked to make. */
function making(answer: Awaited<ReturnType<MakeRoomFolder>> = { ok: true }) {
	const made: [string, string][] = [];
	const make: MakeRoomFolder = async (machine, folder) => {
		made.push([machine, folder]);
		return answer;
	};
	return { made, make };
}

const share = async () => ({ ok: true }) as const;
const named = () => ({ ...startNames(), nameFor: () => ONCE });

describe("a start asked of another room from the asker's own lane", () => {
	it("makes a pi a lane of its own there, and names that", async () => {
		for (const cwd of [ASKERS_LANE, WITHIN_IT]) {
			const { asked, start } = node();
			const { made, make } = making();
			const outcome = await spawnHeld(asking(cwd), start, share, named(), make);
			const folder = roomLaneFor(QUEST, ONCE);
			expect(made, cwd).toEqual([[OTHER_ROOM, folder]]);
			expect(asked[0]?.folder, cwd).toBe(folder);
			expect(outcome.ok && outcome.message, cwd).toContain(
				`begun in ${folder}`,
			);
		}
	});

	it("names the room's trees where the lane couldn't be made, never the asker's folder", async () => {
		const { asked, start } = node();
		const { make } = making({ ok: false, reason: "no link reaches it" });
		await spawnHeld(asking(WITHIN_IT), start, share, named(), make);
		expect(asked[0]?.folder).toBe("/world/trees");
	});

	it("begins a command that is no pi in the room's trees", async () => {
		const { asked, start } = node();
		const { made, make } = making();
		await spawnHeld(
			asking(WITHIN_IT, { command: "nix flake check" }),
			start,
			share,
			named(),
			make,
		);
		expect(made).toEqual([]);
		expect(asked[0]?.folder).toBe("/world/trees");
	});

	it("says in a plan that a pi would get a folder of its own", async () => {
		const { asked, start } = node();
		const outcome = await spawnHeld(
			asking(WITHIN_IT, { dryRun: true }),
			start,
			share,
			named(),
			making().make,
		);
		expect(asked).toEqual([]);
		expect(outcome.ok && outcome.message).toContain(
			"to start a held session in a folder of its own made under /world/trees",
		);
		expect(outcome.ok && outcome.message).not.toContain(
			`session in ${ASKERS_LANE}`,
		);
	});
});

describe("a lane's folder the call itself chose", () => {
	it("is named to the room as it is, and nothing is made", async () => {
		const { asked, start } = node();
		const { made, make } = making();
		await spawnHeld(
			asking(WITHIN_IT, { cwdSource: "given" }),
			start,
			share,
			named(),
			make,
		);
		expect(made).toEqual([]);
		expect(asked[0]?.folder).toBe(WITHIN_IT);
	});

	it("is the one the call named or the one its reopened session ran in, by what chose it", async () => {
		// Each way spawn has of choosing a folder, and whether the call
		// itself chose it. A reopen's is named as it is, since pi finds a
		// session only among the logs of the folder it starts in: a lane of
		// its own would open a pi with no session, where a node that hasn't
		// the folder says so.
		const chose: Record<CwdSource | "given", boolean> = {
			given: true,
			reopened: true,
			tree: false,
			session: false,
			repoRoot: false,
			ancestorRepoRoot: false,
			spawner: false,
			home: false,
			strict: false,
		};
		for (const [source, named_] of Object.entries(chose)) {
			const { asked, start } = node();
			await spawnHeld(
				asking(WITHIN_IT, { cwdSource: source as CwdSource | "given" }),
				start,
				share,
				named(),
				making().make,
			);
			expect(asked[0]?.folder === WITHIN_IT, source).toBe(named_);
		}
	});

	it("says nothing of a folder left out, none being", async () => {
		const { start } = node();
		const outcome = await spawnHeld(
			asking(WITHIN_IT, { cwdSource: "given" }),
			start,
			share,
			named(),
			making().make,
		);
		expect(outcome.ok && outcome.message).not.toContain("alone");
	});
});

describe("what a start that left the asker's lane out says", () => {
	const LEFT = `${WITHIN_IT} is a folder of this machine's alone, so the start named none of it; a folder that stands on ${OTHER_ROOM}, given as cwd, is named as it is.`;

	it("names the folder left out and how to choose one, for a pi", async () => {
		const { start } = node();
		const outcome = await spawnHeld(
			asking(WITHIN_IT),
			start,
			share,
			named(),
			making().make,
		);
		expect(outcome.ok && outcome.message).toContain(` ${LEFT}`);
	});

	it("says it for a command that is no pi, which begins in the trees", async () => {
		const { start } = node();
		const outcome = await spawnHeld(
			asking(WITHIN_IT, { command: "nix flake check" }),
			start,
			share,
			named(),
			making().make,
		);
		expect(outcome.ok && outcome.message).toContain(` ${LEFT}`);
	});

	it("says it in a plan", async () => {
		const { start } = node();
		const outcome = await spawnHeld(
			asking(WITHIN_IT, { dryRun: true }),
			start,
			share,
			named(),
			making().make,
		);
		expect(outcome.ok && outcome.message).toContain(` ${LEFT}`);
	});
});

describe("a start held on the asker's own machine", () => {
	it("begins in the asker's lane, which stands there", async () => {
		const { asked, start } = node();
		await spawnHeld(
			asking(WITHIN_IT, { machine: HERE }),
			start,
			share,
			named(),
			making().make,
		);
		expect(asked[0]?.folder).toBe(WITHIN_IT);
	});
});

describe("a room's folder every room holds alike", () => {
	it("is still named as it is for a command, whoever resolved it", async () => {
		const { asked, start } = node();
		await spawnHeld(
			asking("/world/src/core.nix", { command: "nix flake check" }),
			start,
			share,
			named(),
			making().make,
		);
		expect(asked[0]?.folder).toBe("/world/src/core.nix");
	});
});

describe("a start asked of a machine that is no room from the asker's lane", () => {
	it("names no folder, so it begins in that machine's home", async () => {
		const { asked, start } = node();
		const outcome = await spawnHeld(
			asking(WITHIN_IT, { machine: "equilibrius" }),
			start,
			share,
			named(),
			making().make,
		);
		expect(asked[0]?.folder).toBeUndefined();
		expect(outcome.ok, "it started").toBe(true);
	});

	it("names the lane where the call chose it", async () => {
		const { asked, start } = node();
		await spawnHeld(
			asking(WITHIN_IT, { machine: "equilibrius", cwdSource: "given" }),
			start,
			share,
			named(),
			making().make,
		);
		expect(asked[0]?.folder).toBe(WITHIN_IT);
	});
});
