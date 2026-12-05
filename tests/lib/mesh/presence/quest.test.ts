/**
 * What this session's peer says from its quest and its folder: what it
 * works on and owns, its repository, and the groups both put it in.
 */
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	questSharesRoot,
	questWorkspacesRoot,
} from "../../../../lib/internal/quest/workspace/workspace-root.ts";
import { questAddress } from "../../../../lib/mesh/address.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
import { repositoryName } from "../../../../lib/mesh/scope.ts";
import { presence, session, surroundingsAt } from "./support/presences.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-presence-"));
	// Each test's own cache under root, so a folder one test makes is
	// gone before the next, whatever order they run in.
	vi.stubEnv("XDG_CACHE_HOME", join(root, "cache"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** Makes quest `id`'s shared folder, as a fenced command's wrap does. */
function sharedOf(id: string): string {
	const folder = join(questSharesRoot(), id);
	mkdirSync(folder, { recursive: true });
	return folder;
}

describe("this session's peer", () => {
	const surroundings = () => surroundingsAt(root);

	it("publishes what its quest says it works on and owns", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		mkdirSync(join(root, "quests", "QEST-20261021-LUQ49E"), {
			recursive: true,
		});
		writeFileSync(
			join(root, "quests", "QEST-20261021-LUQ49E", "README.md"),
			"---\nid: QEST-20261021-LUQ49E\nkind: quest\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\n---\n# A Stable Substrate\n\n## 📜 Summary\n\nGrow the mesh.\n\n## 🧭 Purpose\n\nWhy.\n",
		);
		const shared = sharedOf("QEST-20261021-LUQ49E");
		const at = surroundings();

		const peer = localPeer(at);
		peer.join("#harness");

		expect(peer.signature).toBe("LUQ49E");
		expect(at.presences.of(session)).toMatchObject({
			addresses: ["LUQ49E", "24B025FE"],
			groups: ["#harness", "#quest/luq49e"],
			joined: ["#harness"],
			worksOn: "A Stable Substrate: Grow the mesh.",
			owns: expect.arrayContaining(["QEST-20261021-LUQ49E", "harness"]),
		});
		// What the launcher draws, said so it reads no README itself.
		expect(at.presences.of(session)).toMatchObject({
			quest: "QEST-20261021-LUQ49E",
			questInfo: {
				id: "QEST-20261021-LUQ49E",
				title: "A Stable Substrate",
				short: "LUQ49E",
				status: "active",
			},
			cwd: root,
		});
		// Its quest's shared folder, named alike on every machine, so the sessions
		// sharing it form one network.
		expect(at.presences.of(session)?.shares).toEqual([
			{
				key: "quest:qest-20261021-luq49e",
				for: "A Stable Substrate",
				folder: shared,
			},
		]);
	});

	describe("shares its quest's shared folder", () => {
		const quest = "QEST-20261021-LUQ49E";
		const onQuest = (
			heading: string,
			{
				id = quest,
				status = "active",
				made = true,
			}: { id?: string; status?: string; made?: boolean } = {},
		) => {
			if (made) sharedOf(id);
			mkdirSync(join(root, "sessions"), { recursive: true });
			writeFileSync(
				join(root, "sessions", `${session}.json`),
				JSON.stringify({ quest: id }),
			);
			mkdirSync(join(root, "quests", id), { recursive: true });
			writeFileSync(
				join(root, "quests", id, "README.md"),
				`---\nid: ${id}\nkind: quest\nstatus: ${status}\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\n---\n${heading}\n## 📜 Summary\n\nGrow the mesh.\n`,
			);
			const at = surroundingsAt(root);
			const peer = localPeer(at);
			peer.join("#harness");
			return { at, peer };
		};
		const saidFor = (heading: string) =>
			onQuest(heading).at.presences.of(session)?.shares?.[0]?.for;

		it("for its id, when its README has no heading yet, or none a node takes", () => {
			expect(saidFor("")).toBe(quest);
			expect(saidFor("# \u202e"), "a turning mark alone").toBe(quest);
		});

		it("for its heading cut to 120 characters, with no blank left at the end", () => {
			expect(saidFor(`# ${"Long ".repeat(40)}`)).toBe(
				"Long ".repeat(24).trimEnd(),
			);
			expect(
				saidFor(`# a${"😀".repeat(130)}`),
				"each character counted once, never split",
			).toBe(`a${"😀".repeat(119)}`);
		});

		it("for its heading with a tab read as a space and a turning mark dropped, as a node draws it", () => {
			expect(saidFor("# A\tStable\u202e Substrate")).toBe("A Stable Substrate");
			expect(saidFor("# Sta\u200eble"), "dropped, never a space").toBe(
				"Stable",
			);
			expect(
				saidFor(`# ${"a".repeat(119)}\ufeff past the cut`),
				"a byte-order mark at the cut stays, as a node keeps it",
			).toBe(`${"a".repeat(119)}\ufeff`);
			expect(
				saidFor("# A\ufeff  Stable"),
				"only Unicode's blanks run together, as a node trims them",
			).toBe("A\ufeff Stable");
			expect(saidFor("# A\t\u202e Stable"), "and blanks run together").toBe(
				"A Stable",
			);
		});

		it("none from its scratch alone, which holds its TMPDIR and clones", () => {
			mkdirSync(join(questWorkspacesRoot(), quest, "tmp"), {
				recursive: true,
			});
			const said = onQuest("# A Stable Substrate", {
				made: false,
			}).at.presences.of(session);
			expect(said?.questInfo?.id, "its quest was read").toBe(quest);
			expect(said).not.toHaveProperty("shares");
		});

		it("still while its quest is paused or blocked, which aren't sealed", () => {
			for (const status of ["paused", "blocked"]) {
				const said = onQuest("# A Stable Substrate", {
					status,
				}).at.presences.of(session);
				expect(said?.shares, status).toHaveLength(1);
			}
		});

		it("none once its quest is sealed, though its folder is left", () => {
			for (const status of ["concluded", "retired"]) {
				const said = onQuest("# A Stable Substrate", {
					status,
				}).at.presences.of(session);
				expect(said?.questInfo?.status, "its quest was read").toBe(status);
				expect(said, status).not.toHaveProperty("shares");
			}
		});

		it("none while its shared folder is a file, or a link, rather than a folder", () => {
			const shared = join(questSharesRoot(), quest);
			mkdirSync(questSharesRoot(), { recursive: true });
			writeFileSync(shared, "not a folder");
			const said = onQuest("# A Stable Substrate", {
				made: false,
			}).at.presences.of(session);
			expect(said?.questInfo?.id, "its quest was read").toBe(quest);
			expect(said, "a file").not.toHaveProperty("shares");

			rmSync(shared);
			mkdirSync(join(root, "elsewhere"));
			symlinkSync(join(root, "elsewhere"), shared);
			const linked = onQuest("# A Stable Substrate", {
				made: false,
			}).at.presences.of(session);
			expect(linked, "a link to a folder").not.toHaveProperty("shares");
		});

		it("none while the shares' root is a link, as one into the scratches would lead to its scratch", () => {
			mkdirSync(join(questWorkspacesRoot(), quest, "tmp"), {
				recursive: true,
			});
			symlinkSync(questWorkspacesRoot(), questSharesRoot());
			const said = onQuest("# A Stable Substrate", {
				made: false,
			}).at.presences.of(session);
			expect(said?.questInfo?.id, "its quest was read").toBe(quest);
			expect(said).not.toHaveProperty("shares");
		});

		// Root looks into a folder whatever its mode, so there it can't fail.
		it.skipIf(process.getuid?.() === 0)(
			"none while its shared folder can't be looked at, keeping the presence",
			() => {
				// A root of its own that can't be searched, so the folder's own
				// look fails rather than answering.
				const shares = questSharesRoot();
				mkdirSync(join(shares, quest), { recursive: true });
				chmodSync(shares, 0o000);
				try {
					const said = onQuest("# A Stable Substrate", {
						made: false,
					}).at.presences.of(session);
					expect(said?.questInfo?.id, "its quest was read").toBe(quest);
					expect(said, "a folder not to be looked at").not.toHaveProperty(
						"shares",
					);
				} finally {
					chmodSync(shares, 0o700);
				}
			},
		);

		it("still while its session is parked, since it is the quest's to wake", () => {
			const { at, peer } = onQuest("# A Stable Substrate");
			peer.park();
			peer.end();

			const said = at.presences.of(session);
			expect(said, "not ended").not.toHaveProperty("ended");
			expect(said?.shares).toHaveLength(1);
		});

		it("none while its shared folder isn't there yet", () => {
			const said = onQuest("# A Stable Substrate", {
				made: false,
			}).at.presences.of(session);
			expect(said?.questInfo?.id, "its quest was read").toBe(quest);
			expect(said).not.toHaveProperty("shares");
		});

		it("none once its shared folder is gone from under it, read as it looks again", () => {
			const { at, peer } = onQuest("# A Stable Substrate");
			expect(at.presences.of(session)?.shares).toHaveLength(1);

			rmSync(join(questSharesRoot(), quest), { recursive: true });
			peer.refresh();

			expect(at.presences.of(session)).not.toHaveProperty("shares");
			sharedOf(quest);
			peer.refresh();
			expect(at.presences.of(session)?.shares, "again once made").toHaveLength(
				1,
			);
		});

		it("none while its shared folder's path holds a letter a node would clean, since the folder said wouldn't be it", () => {
			vi.stubEnv("XDG_CACHE_HOME", join(root, "ca\u0001che"));
			const said = onQuest("# A Stable Substrate").at.presences.of(session);
			expect(said?.questInfo?.id, "its quest was read").toBe(quest);
			expect(said).not.toHaveProperty("shares");
		});

		// A Mac's paths hold at most 1024 bytes, so no such folder is made there.
		it.skipIf(process.platform === "darwin")(
			"none while its shared folder's path is longer than a node reads",
			() => {
				vi.stubEnv(
					"XDG_CACHE_HOME",
					join(root, ...Array.from({ length: 5 }, () => "c".repeat(220))),
				);
				const said = onQuest("# A Stable Substrate").at.presences.of(session);
				expect(said?.questInfo?.id, "its quest was read").toBe(quest);
				expect(said).not.toHaveProperty("shares");
			},
		);

		it("none while its cache is named relatively, since no other reader would find it", () => {
			const cwd = process.cwd();
			try {
				process.chdir(root);
				vi.stubEnv("XDG_CACHE_HOME", "cache");
				const said = onQuest("# A Stable Substrate").at.presences.of(session);
				expect(said?.questInfo?.id, "its quest was read").toBe(quest);
				expect(said).not.toHaveProperty("shares");
			} finally {
				process.chdir(cwd);
			}
		});

		it("none once its session has ended for good", () => {
			const { at, peer } = onQuest("# A Stable Substrate");
			expect(at.presences.of(session)?.shares).toHaveLength(1);

			peer.end();

			const said = at.presences.of(session);
			expect(said, "its last word said").toHaveProperty("ended");
			expect(said).not.toHaveProperty("shares");
		});

		it("none for an id that names no quest", () => {
			const said = onQuest("# A Plan", {
				id: "PLAN-20261021-LUQ49E",
			}).at.presences.of(session);
			expect(said?.quest, "its claim was read").toBe("PLAN-20261021-LUQ49E");
			expect(said).not.toHaveProperty("shares");
		});

		it("no longer once it leaves its quest", () => {
			const { at, peer } = onQuest("# A Stable Substrate");
			expect(at.presences.of(session)?.shares).toHaveLength(1);

			writeFileSync(join(root, "sessions", `${session}.json`), "{}");
			peer.refresh();

			expect(at.presences.of(session)).not.toHaveProperty("shares");
		});
	});

	// Finding its hub reads the quest from the peer, not from its presence
	// file, which another process can write over.
	it("holds the quest it is on as it moves, whatever its presence file says", () => {
		const questAt = (id: string) => {
			mkdirSync(join(root, "quests", id), { recursive: true });
			writeFileSync(
				join(root, "quests", id, "README.md"),
				`---\nid: ${id}\nkind: quest\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\n---\n# ${id}\n`,
			);
		};
		const onto = (id: string) =>
			writeFileSync(
				join(root, "sessions", `${session}.json`),
				JSON.stringify({ quest: id }),
			);
		mkdirSync(join(root, "sessions"), { recursive: true });
		questAt("QEST-20261021-LUQ49E");
		questAt("QEST-20261021-HARN01");
		onto("QEST-20261021-LUQ49E");
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.quest).toBe("QEST-20261021-LUQ49E");

		onto("QEST-20261021-HARN01");
		peer.refresh();
		expect(peer.quest, "read again as it moves").toBe("QEST-20261021-HARN01");

		const own = at.presences.of(session);
		if (own === undefined) throw new Error("the peer published nothing");
		at.presences.publish({ ...own, quest: "QEST-20261021-LUQ49E" });
		expect(peer.quest, "not from the file").toBe("QEST-20261021-HARN01");
	});

	// On 3 December a room's second lane of 5UTLKM signed with its address,
	// unable to see the room whose session held it, and optimus's node
	// refused its every word.
	it("signs as itself once the node says a session elsewhere holds its quest's address", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signature, "its quest's, while nobody holds it").toBe("LUQ49E");

		expect(
			peer.heldElsewhere("HARN01"),
			"another address isn't news of its own",
		).toBe(false);
		expect(peer.signature, "another address changes nothing").toBe("LUQ49E");

		expect(peer.heldElsewhere("luq49e"), "its signature moved").toBe(true);
		expect(peer.signature, "its own, in any letters").toBe("24B025FE");
		expect(peer.heldElsewhere("LUQ49E"), "said once").toBe(false);
		peer.refresh();
		expect(at.presences.of(session), "and so it stays").toMatchObject({
			addresses: ["24B025FE"],
		});
		expect(
			at.presences.of(session)?.signsSince,
			"holding nothing, it says no time",
		).toBeUndefined();
	});

	// On 5 December a room started with an old store told eight live
	// seats their names were another's, and each gave its name up whole:
	// lines put to those names reached nobody.
	it("signs as itself and still answers to its quest's address, once a node it can't see refuses words signed with it", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signature, "its quest's, while nobody holds it").toBe("LUQ49E");

		expect(
			peer.signAsItself("HARN01"),
			"another address isn't news of its own",
		).toBe(false);
		expect(peer.signature, "another address changes nothing").toBe("LUQ49E");

		expect(peer.signAsItself("luq49e"), "its signature moved").toBe(true);
		expect(peer.signature, "its own, in any letters").toBe("24B025FE");
		expect(peer.addresses, "and its quest's still").toEqual([
			"24B025FE",
			"LUQ49E",
		]);
		expect(peer.signAsItself("LUQ49E"), "said once").toBe(false);
		peer.refresh();
		expect(at.presences.of(session), "and so it stays").toMatchObject({
			addresses: ["24B025FE", "LUQ49E"],
		});
		expect(
			at.presences.of(session)?.signsSince,
			"signing with nothing of its quest's, it says no time",
		).toBeUndefined();
	});

	it("signs as itself only for an address it signs with, not one it merely answers to", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const older = questAddress("QEST-20261122-BEFORE");
		const at = surroundings();
		at.presences.publish(
			presence({
				session,
				addresses: [older],
				at: new Date().toISOString(),
			}),
		);
		const peer = localPeer(at);

		expect(peer.signAsItself(older), "an older quest's").toBe(false);
		expect(peer.addresses).toEqual(["LUQ49E", older, "24B025FE"]);
	});

	// With no quest loaded it signs with an older quest's address; told
	// that one is held elsewhere, it went on signing with it, and each
	// word after was refused again.
	it("signs as itself for an older quest's address it signed with for want of a loaded quest", () => {
		const older = questAddress("QEST-20261122-BEFORE");
		const at = surroundings();
		at.presences.publish(
			presence({
				session,
				addresses: [older],
				at: new Date().toISOString(),
			}),
		);
		const peer = localPeer(at);
		expect(peer.signature, "an older quest's, with none loaded").toBe(older);

		expect(peer.signAsItself(older), "its signature moved").toBe(true);
		expect(peer.addresses).toEqual(["24B025FE", older]);
		expect(peer.signAsItself(older), "said once").toBe(false);
	});

	it("has nothing to sign with in place of its own address", () => {
		const peer = localPeer(surroundings());

		expect(peer.signAsItself("24B025FE"), "nothing moved").toBe(false);
		expect(peer.addresses).toEqual(["24B025FE"]);
		expect(peer.listener.unsigned, "a line it signs so is its own still").toBe(
			undefined,
		);
	});

	it("keeps its quest's address from a second session of the quest here, once it signs as itself", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		const other = "01a15f3a-2255-7463-9909-afa6ffffffff";
		for (const one of [session, other]) {
			writeFileSync(
				join(root, "sessions", `${one}.json`),
				JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
			);
		}
		const at = surroundings();
		const first = localPeer(at);
		const second = localPeer({ ...at, session: other });
		expect(second.addresses, "left to the first").toEqual(["FFFFFFFF"]);

		expect(first.signAsItself("LUQ49E"), "the first signs as itself").toBe(
			true,
		);
		second.refresh();
		first.refresh();

		expect(second.addresses, "still left to the first").toEqual(["FFFFFFFF"]);
		expect(first.addresses).toEqual(["24B025FE", "LUQ49E"]);
	});

	it("keeps its quest's address, signing as itself, from a later session that signs with it all the same", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signAsItself("LUQ49E"), "it signs as itself").toBe(true);

		// Both hold it, so the lower session id keeps it, as between two
		// that sign with it.
		at.presences.publish(
			presence({
				session: "01a15f3a-2255-7463-9909-afa6ffffffff",
				addresses: ["LUQ49E", "FFFFFFFF"],
				at: new Date().toISOString(),
			}),
		);
		peer.refresh();

		expect(peer.addresses).toEqual(["24B025FE", "LUQ49E"]);
	});

	it("says which of its addresses it stopped signing with, and since when, to whatever judges a line its own", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const peer = localPeer({
			...surroundings(),
			now: () => Date.parse("2026-12-05T15:00:00.000Z"),
		});
		expect(peer.listener.unsigned, "none while it signs with it").toBe(
			undefined,
		);

		peer.signAsItself("LUQ49E");

		expect(peer.listener.unsigned).toEqual({
			LUQ49E: "2026-12-05T15:00:00.000Z",
		});
		peer.heldElsewhere("LUQ49E");
		expect(peer.listener.unsigned, "none of one it answers to no longer").toBe(
			undefined,
		);
	});

	it("gives up whole an address it signed as itself for, once its own node says another holds it", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signAsItself("LUQ49E"), "it signs as itself").toBe(true);

		expect(peer.heldElsewhere("LUQ49E"), "it answered to it still").toBe(true);
		expect(peer.addresses, "only its own is left").toEqual(["24B025FE"]);
		expect(peer.answerAgain("LUQ49E"), "offered again").toBe(true);
		expect(
			peer.addresses,
			"answered to again, and still not signed with",
		).toEqual(["24B025FE", "LUQ49E"]);
	});

	it("signs with a quest it moves to, whatever it signed as itself for", () => {
		const onto = (id: string) =>
			writeFileSync(
				join(root, "sessions", `${session}.json`),
				JSON.stringify({ quest: id }),
			);
		mkdirSync(join(root, "sessions"), { recursive: true });
		onto("QEST-20261021-LUQ49E");
		const at = surroundings();
		const peer = localPeer(at);
		expect(peer.signAsItself("LUQ49E"), "it signs as itself").toBe(true);

		onto("QEST-20261021-HARN01");
		peer.refresh();

		expect(peer.signature, "judged afresh").toBe("HARN01");
	});

	it("answers again to an address it gave up, once asked to", () => {
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);
		const at = surroundings();
		const peer = localPeer(at);

		expect(peer.answerAgain("LUQ49E"), "never given up").toBe(false);
		expect(peer.heldElsewhere("LUQ49E"), "given up").toBe(true);
		expect(peer.answerAgain("luq49e"), "taken back, in any letters").toBe(true);
		expect(peer.signature, "its quest's again").toBe("LUQ49E");
		expect(at.presences.of(session), "and said so").toMatchObject({
			addresses: ["LUQ49E", "24B025FE"],
		});
		expect(peer.answerAgain("LUQ49E"), "taken back once").toBe(false);
		expect(peer.heldElsewhere("LUQ49E"), "and given up again").toBe(true);
	});

	it("answers to no address the node says a session elsewhere holds, older quests' included", () => {
		const onto = (id: string) =>
			writeFileSync(
				join(root, "sessions", `${session}.json`),
				JSON.stringify({ quest: id }),
			);
		mkdirSync(join(root, "sessions"), { recursive: true });
		onto("QEST-20261021-LUQ49E");
		const older = questAddress("QEST-20261122-BEFORE");
		const at = surroundings();
		// Its last presence answered to an older quest, as a restarted one's does.
		at.presences.publish(
			presence({
				session,
				addresses: [older],
				at: new Date().toISOString(),
			}),
		);
		const peer = localPeer(at);
		expect(peer.addresses, "its quest's, an older one's, its own").toEqual([
			"LUQ49E",
			older,
			"24B025FE",
		]);

		expect(peer.heldElsewhere("LUQ49E"), "it answered to it").toBe(true);
		expect(peer.signature, "the older quest's, next in line").toBe(older);

		expect(peer.heldElsewhere(older), "it answered to that too").toBe(true);
		expect(peer.addresses, "only its own is left").toEqual(["24B025FE"]);

		expect(
			peer.heldElsewhere("HARN01"),
			"an address it doesn't answer to",
		).toBe(false);
		onto("QEST-20261021-HARN01");
		peer.refresh();
		expect(
			peer.signature,
			"a quest it moves to is judged afresh, not parked by a word that moved nothing",
		).toBe("HARN01");
		expect(peer.heldElsewhere("harn01"), "and yields once told").toBe(true);
		expect(peer.signature).toBe("24B025FE");
	});

	it("says its folder and the repository it is a checkout of, on no quest", () => {
		const main = join(root, "core.nix");
		mkdirSync(join(main, ".git"), { recursive: true });
		writeFileSync(
			join(main, ".git", "config"),
			'[remote "origin"]\n\turl = git@github.com:Jitsusama/core.nix.git\n',
		);
		const at = { ...surroundings(), cwd: main };

		localPeer(at);

		const said = at.presences.of(session);
		expect(said).toMatchObject({ cwd: main, repo: "core.nix" });
		expect(said?.questInfo).toBeUndefined();
		expect(said, "no quest, no folder to share").not.toHaveProperty("shares");
	});

	it("owns its worktree's repository by the repository's name", () => {
		// A worktree's folder is named for the tree broker, which no
		// message about the repository ever mentions.
		const main = join(root, "agentic-harness.pi");
		const tree = join(root, "worktree-github-x-agentic-harness.pi-branch");
		mkdirSync(join(main, ".git", "worktrees", "branch"), { recursive: true });
		mkdirSync(tree, { recursive: true });
		writeFileSync(
			join(main, ".git", "config"),
			'[core]\n\tbare = false\n[remote "origin"]\n\turl = git@github.com:Jitsusama/agentic-harness.pi.git\n',
		);
		writeFileSync(
			join(main, ".git", "worktrees", "branch", "commondir"),
			"../..\n",
		);
		writeFileSync(
			join(tree, ".git"),
			`gitdir: ${join(main, ".git", "worktrees", "branch")}\n`,
		);
		mkdirSync(join(root, "plain"));

		expect(repositoryName(tree)).toBe("agentic-harness.pi");
		expect(repositoryName(main)).toBe("agentic-harness.pi");
		expect(repositoryName(join(root, "plain"))).toBe("plain");
	});

	it("is in its quest's group, named down from the root, and its repository's", () => {
		const readme = (id: string, parent: string, trees = "") =>
			`---\nid: ${id}\nkind: subquest\nparent: ${parent}\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-10-21\nupdated: 2026-10-21\n${trees}---\n# ${id}\n`;
		const checkout = join(root, "agentic-harness.pi");
		mkdirSync(join(checkout, ".git"), { recursive: true });
		// A tree taken away since names no repository: its folder's name
		// is the broker's, not the repository's.
		const gone = join(root, "worktree-github-someone-widget-a-branch");
		const quests: readonly (readonly [id: string, text: string])[] = [
			[
				"QEST-20261021-LUQ49E",
				readme(
					"QEST-20261021-LUQ49E",
					"QEST-20261021-5GV2AH",
					`trees:\n  - path: ${checkout}\n    providerId: git-worktree\n  - path: ${gone}\n    repoRoot: ${gone}\n    providerId: git-worktree\n`,
				),
			],
			[
				"QEST-20261021-5GV2AH",
				readme("QEST-20261021-5GV2AH", "QEST-20261013-4UHC5Q"),
			],
			["QEST-20261013-4UHC5Q", readme("QEST-20261013-4UHC5Q", "null")],
		];
		for (const [id, text] of quests) {
			mkdirSync(join(root, "quests", id), { recursive: true });
			writeFileSync(join(root, "quests", id, "README.md"), text);
		}
		mkdirSync(join(root, "sessions"), { recursive: true });
		writeFileSync(
			join(root, "sessions", `${session}.json`),
			JSON.stringify({ quest: "QEST-20261021-LUQ49E" }),
		);

		const peer = localPeer(surroundings());

		expect(peer.scopes).toEqual([
			"#quest/4uhc5q/5gv2ah/luq49e",
			"#repo/agentic-harness-pi",
		]);
		expect(peer.joined).toEqual([]);
	});

	// A start that answered before needn't wait on every README: on 26
	// November reading them on the thread held one start for 12.7 s.
	it("answers at once to what it answered before, and to an old quest's address once read", async () => {
		const before = questAddress("QEST-20261101-BEFORE");
		const listing = "QEST-20261102-LISTED";
		mkdirSync(join(root, "presence"), { recursive: true });
		writeFileSync(
			join(root, "presence", `${session}.json`),
			JSON.stringify(
				presence({
					session,
					addresses: [before],
					at: new Date().toISOString(),
				}),
			),
		);
		mkdirSync(join(root, "quests", listing), { recursive: true });
		writeFileSync(
			join(root, "quests", listing, "README.md"),
			`---\nid: ${listing}\n---\n# Listed\n\n## 🎭 Cast\n\n- session ${session}\n`,
		);

		const peer = localPeer(surroundings());

		expect(peer.addresses, "its earlier address at once").toContain(before);
		expect(peer.addresses, "no README read on the thread").not.toContain(
			questAddress(listing),
		);
		try {
			// The pool reads the README behind whatever a loaded machine has
			// queued there, so it gets longer than the default second.
			await vi.waitFor(
				() => expect(peer.addresses).toContain(questAddress(listing)),
				{ timeout: 10_000 },
			);
			expect(peer.addresses, "added to, not replaced").toContain(before);
		} finally {
			peer.dispose();
		}
	});

	it("is in the repository it runs in, with no quest", () => {
		const checkout = join(root, "core.nix");
		mkdirSync(join(checkout, ".git"), { recursive: true });
		mkdirSync(join(checkout, "modules"));

		const peer = localPeer({
			...surroundings(),
			cwd: join(checkout, "modules"),
		});

		expect(peer.scopes).toEqual(["#repo/core-nix"]);
	});
});
