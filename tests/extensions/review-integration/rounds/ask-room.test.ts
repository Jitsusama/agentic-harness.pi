/**
 * Which rounds' reviewers run on a room: only a change on a repository
 * the room keeps, with its head known, and only once the package
 * config names a room.
 */

import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	briefFitsARoom,
	myceliumAt,
	roomFor,
	roomHarness,
	roomStays,
	sshAt,
} from "../../../../extensions/review-integration/tools/ask-room.ts";
import type { ChangeRef } from "../../../../lib/core/review/index.ts";
import {
	clearSubagentDefaults,
	registerSubagentDefaultExtension,
	registerSubagentDefaultSkill,
} from "../../../../lib/subagent/defaults.ts";
import { MAX_ROOM_BRIEF_BYTES } from "../../../../lib/subagent/runpi/room-launch.ts";
import { askFunctions } from "./ask-source.ts";

const harness = () => ({ root: "/pkg", entryLoads: ["/pkg/fence.ts"] });
const head = "b".repeat(40);

/** Where the node's command lies, standing in for the system profile's. */
const MYCELIUM = "/run/node/bin/mycelium";
const found = () => MYCELIUM;

/** A change on the repository `key` names. */
const change = (key: string): ChangeRef => ({
	provider: "github",
	repo: { key },
	id: "1",
	label: `${key}#1`,
});

/** A package config holding `review`, as its file. */
async function config(review: unknown): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "ask-room-"));
	const path = join(dir, "config.json");
	await writeFile(path, JSON.stringify({ version: 1, sections: { review } }));
	return path;
}

describe("the room a round's reviewers run on", () => {
	it("is the one the config names, for a repository it keeps", async () => {
		const path = await config({ room: { machine: "room-1" } });

		expect(
			await roomFor(
				change("github:Jitsusama/agentic-harness.pi"),
				head,
				harness,
				path,
				found,
			),
		).toEqual({
			place: {
				mycelium: MYCELIUM,
				realm: "work",
				machine: "room-1",
				harnessRoot: "/pkg",
				entryLoads: ["/pkg/fence.ts"],
			},
			code: { repo: "agentic-harness.pi", commit: head },
		});
	});

	it("is in the realm the config names", async () => {
		const path = await config({ room: { machine: "room-1", realm: "home" } });

		const room = await roomFor(
			change("github:Jitsusama/core.nix"),
			head,
			harness,
			path,
			found,
		);

		expect(room?.place.realm).toBe("home");
		expect(room?.code.repo).toBe("core.nix");
	});

	it("is none for a repository no room keeps, or another owner's", async () => {
		const path = await config({ room: { machine: "room-1" } });

		for (const key of ["github:shop/world", "github:someone/core.nix"]) {
			expect(
				await roomFor(change(key), head, harness, path, found),
			).toBeUndefined();
		}
	});

	it("is none with no head, or when the config names no room", async () => {
		const named = await config({ room: { machine: "room-1" } });
		const none = await config({ ask: {} });
		const misnamed = await config({ room: { machine: "" } });
		const mine = change("github:Jitsusama/mycelium");

		expect(
			await roomFor(mine, undefined, harness, named, found),
		).toBeUndefined();
		expect(await roomFor(mine, head, harness, none, found)).toBeUndefined();
		expect(await roomFor(mine, head, harness, misnamed, found)).toBeUndefined();
	});

	it("is none when the node's command can't be found, so the round runs here", async () => {
		const named = await config({ room: { machine: "room-1" } });
		const mine = change("github:Jitsusama/mycelium");

		expect(
			await roomFor(mine, head, harness, named, () => undefined),
		).toBeUndefined();
	});

	it("is none when the fence refuses the round's folder, which each reviewer then says as it starts", async () => {
		const named = await config({ room: { machine: "room-1" } });
		const mine = change("github:Jitsusama/mycelium");
		const refused = () => {
			throw new Error("the folder holds the fence's own code");
		};

		expect(await roomFor(mine, head, refused, named, found)).toBeUndefined();
	});

	it("asks for the harness only once a room is named, so a round with none never meets the fence's refusal there", async () => {
		const mine = change("github:Jitsusama/mycelium");
		let asked = 0;
		const counted = () => {
			asked += 1;
			return harness();
		};

		await roomFor(mine, head, counted, await config({}), found);
		expect(asked).toBe(0);
	});

	it("leaves this session's registered defaults here, since they are this machine's model access", async () => {
		const path = await config({ room: { machine: "room-1" } });
		const proxy = "/home/p/.pi/agent/extensions/proxy/index.ts";
		const guide = "/home/p/.pi/agent/skills/proxy/SKILL.md";
		registerSubagentDefaultExtension(proxy);
		registerSubagentDefaultSkill(guide);
		try {
			const folder = await mkdtemp(join(tmpdir(), "ask-room-tree-"));
			const room = await roomFor(
				change("github:Jitsusama/agentic-harness.pi"),
				head,
				() => roomHarness(folder),
				path,
				found,
			);

			expect(room?.place.hereOnly, "both defaults left here").toEqual([
				proxy,
				guide,
			]);
		} finally {
			clearSubagentDefaults();
		}
	});
});

// The Mac's node reached no room on 4 December ("nowhere: equilibrius
// isn't …; optimus isn't …"), and optimus's did.
describe("a room asked through another machine", () => {
	const mine = change("github:Jitsusama/agentic-harness.pi");
	const ssh = () => "/usr/bin/ssh";

	it("is reached by ssh to the machine the config names, with no node's command needed here", async () => {
		const path = await config({
			room: { machine: "room-1", through: "optimus" },
		});

		const room = await roomFor(mine, head, harness, path, () => undefined, ssh);

		expect(room?.place).toEqual({
			mycelium: "mycelium",
			through: { ssh: "/usr/bin/ssh", host: "optimus" },
			realm: "work",
			machine: "room-1",
			harnessRoot: "/pkg",
			entryLoads: ["/pkg/fence.ts"],
		});
	});

	it("is asked directly where the config names no machine to ask through", async () => {
		const path = await config({ room: { machine: "room-1" } });

		const room = await roomFor(mine, head, harness, path, found, ssh);

		expect(room?.place).not.toHaveProperty("through");
		expect(room?.place.mycelium).toBe(MYCELIUM);
	});

	it.each(["-oProxyCommand=id", "joel@optimus", "", 7])(
		"stays here, saying so, for a machine ssh can't be given: %j",
		async (through) => {
			const path = await config({ room: { machine: "room-1", through } });

			expect(
				await roomFor(mine, head, harness, path, found, ssh),
			).toBeUndefined();
			expect(await roomStays(mine, head, harness, true, path, found, ssh)).toBe(
				'Its reviewers run here, not on room-1: its "through" names no host ssh can be given.',
			);
		},
	);

	it("stays here, saying so, where no ssh of the system's is found", async () => {
		const path = await config({
			room: { machine: "room-1", through: "optimus" },
		});
		const none = () => undefined;

		expect(
			await roomFor(mine, head, harness, path, found, none),
		).toBeUndefined();
		expect(await roomStays(mine, head, harness, true, path, found, none)).toBe(
			"Its reviewers run here, not on room-1: ssh isn't in the system's folders here, to ask through optimus.",
		);
	});

	it("finds no ssh in a folder this account could write", async () => {
		const dir = await mkdtemp(join(tmpdir(), "ask-room-ssh-"));
		const command = join(dir, "ssh");
		await writeFile(command, "#!/bin/sh\n");
		await chmod(command, 0o755);

		expect(sshAt([dir])).toBeUndefined();
	});
});

// A round that stayed here said nothing of the room its config named,
// so one a room couldn't take read as one never sent.
describe("what a round says when a room is named and it stays here", () => {
	const mine = change("github:Jitsusama/mycelium");
	const said = async (
		asked: ChangeRef,
		at: string | undefined,
		fits: boolean,
		command: () => string | undefined = found,
		of: () => ReturnType<typeof harness> = harness,
	) =>
		await roomStays(
			asked,
			at,
			of,
			fits,
			await config({ room: { machine: "room-1" } }),
			command,
		);

	it("is nothing when it goes there, or when no room is named", async () => {
		const none = await config({ ask: {} });

		expect(await said(mine, head, true)).toBeUndefined();
		expect(
			await roomStays(change("github:shop/world"), head, harness, true, none),
		).toBeUndefined();
	});

	it("names the repository a room keeps no checkout of", async () => {
		expect(await said(change("github:shop/world"), head, true)).toBe(
			"Its reviewers run here, not on room-1: a room keeps no checkout of github:shop/world.",
		);
	});

	it("says a head that isn't known, a brief too large and a node's command not found", async () => {
		expect(await said(mine, undefined, true)).toBe(
			"Its reviewers run here, not on room-1: its head commit isn't known.",
		);
		expect(await said(mine, head, false)).toBe(
			`Its reviewers run here, not on room-1: its brief is past the ${MAX_ROOM_BRIEF_BYTES} bytes a room's start carries.`,
		);
		expect(await said(mine, head, true, () => undefined)).toBe(
			"Its reviewers run here, not on room-1: mycelium isn't in the system's own profile here.",
		);
	});

	it("says the fence's refusal of the round's folder", async () => {
		const refused = () => {
			throw new Error("the folder holds the fence's own code");
		};

		expect(await said(mine, head, true, found, refused)).toBe(
			"Its reviewers run here, not on room-1: the fence refuses this round's folder.",
		);
	});

	it("is said in a council's answer when no room took it", () => {
		const council = askFunctions().get("councilRound") ?? "";
		expect(council).toMatch(
			/if \(asked === undefined\) \{[^}]*\}[^}]*await roomStays\([^;]*briefFitsARoom\(prompt\),\s*\);\s*if \(stays !== undefined\) said\.push\(stays\);/,
		);
	});
});

describe("a round's prompt on a room", () => {
	it("fits up to the bytes a room's start carries, counted as bytes, not characters", () => {
		expect(
			briefFitsARoom("a".repeat(MAX_ROOM_BRIEF_BYTES)),
			"a brief of exactly the limit fits",
		).toBe(true);
		expect(
			briefFitsARoom("a".repeat(MAX_ROOM_BRIEF_BYTES + 1)),
			"a brief one byte over the limit does not fit",
		).toBe(false);
		// Two bytes a character: half the limit in characters is the whole of it in bytes.
		const half = MAX_ROOM_BRIEF_BYTES / 2;
		expect(
			briefFitsARoom("é".repeat(half)),
			"two-byte characters filling the limit in bytes fit",
		).toBe(true);
		expect(
			briefFitsARoom("é".repeat(half + 1)),
			"one two-byte character more than the limit does not fit",
		).toBe(false);
	});

	it("keeps a round too large for a room here, never asking one", () => {
		const body = askFunctions().get("councilRound") ?? "";
		expect(body).toMatch(/briefFitsARoom\(prompt\)/);
		expect(body).toMatch(/briefFits\s*\?\s*await roomFor\(/);
	});
});

describe("the node's command a room is reached through", () => {
	it("is never one in a folder this account could write, as a fenced command could plant", async () => {
		const dir = await mkdtemp(join(tmpdir(), "ask-room-bin-"));
		const bin = join(dir, "bin");
		await mkdir(bin);
		const command = join(bin, "mycelium");
		await writeFile(command, "#!/bin/sh\n");
		await chmod(command, 0o755);

		expect(myceliumAt([bin])).toBeUndefined();
	});

	it.skipIf(myceliumAt() === undefined)(
		"is the system profile's, where this machine installs it",
		() => {
			expect(myceliumAt()).toMatch(/^\/nix\/store\/.+\/bin\/mycelium$/);
		},
	);
});
