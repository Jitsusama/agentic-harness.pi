/**
 * What `pi-carry` carries of a quest once its steered sessions have
 * carried their own, through real git.
 */

import { randomBytes } from "node:crypto";
import {
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import type { QuestHere } from "../../../../lib/internal/carry/quest-here.ts";
import {
	carryRest,
	type RestLine,
} from "../../../../lib/internal/carry/rest.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	exec,
	folder,
	removeAll,
} from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const QUEST = "QEST-20261107-CARRY1";

/** A home with clones of one origin at `~/src/<name>` for each name. */
async function homeWith(...names: string[]) {
	const origin = await bareOrigin(made);
	const home = folder(made, "home");
	const trees: Record<string, string> = {};
	for (const name of names) {
		trees[name] = await cloneAt(origin, join(home, "src", name));
	}
	const into = join(folder(made, "scratch"), QUEST, "handover", "aquifer");
	return { home, trees, into };
}

/** A session file for `id`, as pi keeps one, with `messages` after its header. */
function sessionFile(id: string, messages = 0): string {
	const file = join(folder(made, "sessions"), `2026-11-07_${id}.jsonl`);
	writeFileSync(
		file,
		`${JSON.stringify({ type: "session", id })}\n${'{"type":"message"}\n'.repeat(messages)}`,
	);
	return file;
}

function questHere(over: Partial<QuestHere>): QuestHere {
	return {
		quest: QUEST,
		resting: [],
		sessions: new Set(),
		held: [],
		trees: [],
		...over,
	};
}

async function carry(
	home: string,
	into: string,
	here: QuestHere,
	largestFile?: number,
	ran: Exec = exec,
) {
	const said: RestLine[] = [];
	const whole = await carryRest({
		exec: ran,
		into,
		home,
		here,
		say: (line) => said.push(line),
		clock: { now: () => 0 },
		timed: () => {},
		...(largestFile === undefined ? {} : { largestFile }),
	});
	return { whole, said };
}

describe("carrying what a quest's steered sessions left", () => {
	it("carries each resting session with the trees it holds, and none already carried", async () => {
		const { home, trees, into } = await homeWith("app", "lib");
		await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-steered", cwd: trees.lib ?? "" },
			trees: [trees.lib ?? ""],
		});
		const file = sessionFile("s-rest");

		const { whole, said } = await carry(
			home,
			into,
			questHere({
				resting: [
					{ id: "s-rest", cwd: trees.app ?? "", title: "Resting", file },
					{ id: "s-steered", cwd: trees.lib ?? "" },
				],
				held: [
					{ path: trees.app ?? "", sessions: ["s-rest"] },
					{ path: trees.lib ?? "", sessions: ["s-steered", "s-rest"] },
				],
			}),
		);

		expect(whole, "every tree went").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "done",
			files: [join(into, "s-rest.done.json")],
		});
		expect(readHandover(join(into, "s-rest.done.json"))).toMatchObject({
			session: "s-rest",
			cwd: "~/src/app",
			title: "Resting",
			sessionFile: "2026-11-07_s-rest.jsonl",
			trees: [{ path: "~/src/app" }],
		});
	});

	it("carries the quest's trees no done file names under a done file named for it", async () => {
		const { home, trees, into } = await homeWith("listed", "orphan", "theirs");
		await git(trees.orphan ?? "", "checkout", "-q", "-b", "left");
		await commit(trees.orphan ?? "", "left.txt", "left behind\n");

		const { whole, said } = await carry(
			home,
			into,
			questHere({
				sessions: new Set(["s-closed"]),
				held: [
					{ path: trees.orphan ?? "", sessions: ["s-closed"] },
					{ path: trees.theirs ?? "", sessions: ["s-other-quest"] },
				],
				trees: [trees.listed ?? ""],
			}),
		);

		expect(whole, "every tree went").toBe(true);
		expect(said.at(-1)).toEqual({
			kind: "done",
			files: [join(into, `${QUEST}.done.json`)],
		});
		const done = readHandover(join(into, `${QUEST}.done.json`));
		expect(done).toMatchObject({ session: QUEST, quest: QUEST, cwd: "~" });
		expect(done?.sessionFile).toBeUndefined();
		expect(done?.trees.map((tree) => [tree.path, tree.branch])).toEqual([
			["~/src/listed", "main"],
			["~/src/orphan", "left"],
		]);
	});

	it("writes no done file for the quest when nothing of it is left", async () => {
		const { home, trees, into } = await homeWith("snapshot");
		await git(trees.snapshot ?? "", "checkout", "-q", "--detach");

		const { said } = await carry(
			home,
			into,
			questHere({ trees: [trees.snapshot ?? ""] }),
		);

		expect(said).toEqual([
			{
				kind: "tree",
				under: QUEST,
				path: trees.snapshot,
				did: "skipped",
				why: expect.any(String),
			},
			{ kind: "done", files: [] },
		]);
		expect(
			existsSync(join(into, `${QUEST}.done.json`)),
			"no done file is written for the quest",
		).toBe(false);
	});

	it("says which tree it refused, and that not everything went", async () => {
		const { home, trees, into } = await homeWith("stuck");
		await git(trees.stuck ?? "", "remote", "remove", "origin");

		const { whole, said } = await carry(
			home,
			into,
			questHere({ trees: [trees.stuck ?? ""] }),
		);

		expect(whole, "a carry with a tree refused is not whole").toBe(false);
		expect(said[0]).toMatchObject({
			kind: "tree",
			did: "refused",
			path: trees.stuck,
		});
		const failed = said.at(-1);
		expect(failed?.kind, "mycelium reads why from a failed line").toBe(
			"failed",
		);
		expect(
			failed?.kind === "failed" ? failed.why : "",
			"it names the tree and why",
		).toContain(`${trees.stuck}: `);
	});

	it("carries again a session whose earlier done file names a file too large to share, gzipped", async () => {
		const { home, trees, into } = await homeWith("app");
		const file = sessionFile("s-big", 500);
		const session = { id: "s-big", cwd: trees.app ?? "", file };
		// As a harness that never gzipped left it: the whole log, as it is.
		await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session,
			trees: [trees.app ?? ""],
			largestFile: Number.MAX_SAFE_INTEGER,
		});

		const { whole } = await carry(
			home,
			into,
			questHere({
				resting: [session],
				held: [{ path: trees.app ?? "", sessions: ["s-big"] }],
			}),
			1000,
		);

		expect(whole, "it went whole").toBe(true);
		expect(readHandover(join(into, "s-big.done.json"))).toMatchObject({
			sessionFile: "2026-11-07_s-big.jsonl.gz",
			trees: [{ path: "~/src/app" }],
		});
		expect(
			existsSync(join(into, "2026-11-07_s-big.jsonl")),
			"the copy the share refused is gone",
		).toBe(false);
	});

	it("refuses a session whose file is too large even gzipped, saying why, and carries its trees under nobody else", async () => {
		const { home, trees, into } = await homeWith("app");
		const file = sessionFile("s-huge", 500);

		const { whole, said } = await carry(
			home,
			into,
			questHere({
				resting: [{ id: "s-huge", cwd: trees.app ?? "", file }],
				held: [{ path: trees.app ?? "", sessions: ["s-huge"] }],
				trees: [trees.app ?? ""],
			}),
			50,
		);

		expect(whole, "a refused session is not whole").toBe(false);
		expect(said).toContainEqual({ kind: "done", files: [] });
		const failed = said.at(-1);
		expect(failed?.kind === "failed" ? failed.why : "").toMatch(
			/session s-huge: .*still over the 0\.0 MiB the share carries/,
		);
		expect(
			existsSync(join(into, "s-huge.done.json")),
			"no done file for the refused session",
		).toBe(false);
		expect(
			existsSync(join(into, `${QUEST}.done.json`)),
			"no done file for the quest",
		).toBe(false);
	});

	it("refuses a quest's own tree whose bundle is larger than the share carries", async () => {
		const { home, trees, into } = await homeWith("big");
		await git(trees.big ?? "", "checkout", "-q", "-b", "wide");
		await commit(trees.big ?? "", "big.txt", "unpushed\n".repeat(400));

		const { whole, said } = await carry(
			home,
			into,
			questHere({ trees: [trees.big ?? ""] }),
			200,
		);

		expect(whole, "the carry is not whole").toBe(false);
		const failed = said.at(-1);
		expect(failed?.kind === "failed" ? failed.why : "").toMatch(
			/\.bundle is \d+ bytes, over the 200 bytes the share carries/,
		);
		expect(
			existsSync(join(into, `${QUEST}.done.json`)),
			"no done file for the quest",
		).toBe(false);
	});

	it("says a failed line when the quest's own carry throws, leaving what stood there", async () => {
		const { home, trees, into } = await homeWith("app");
		const held = join(into, `${QUEST}.done.json`);
		mkdirSync(held, { recursive: true });

		const { whole, said } = await carry(
			home,
			into,
			questHere({ trees: [trees.app ?? ""] }),
		);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual({ kind: "done", files: [] });
		const failed = said.at(-1);
		expect(failed?.kind === "failed" ? failed.why : "").toMatch(
			/^one thing was refused, so the carry isn't whole: the quest's own trees: /,
		);
		expect(existsSync(held), "the folder in its way stays").toBe(true);
	});

	it("keeps the quest's earlier carry when its next refuses a tree, saying the other was held back with it", async () => {
		const { home, trees, into } = await homeWith("app", "lib");
		await git(trees.lib ?? "", "checkout", "-q", "-b", "side");
		await commit(trees.lib ?? "", "side.txt", "unpushed\n");
		const here = questHere({ trees: [trees.lib ?? "", trees.app ?? ""] });
		await carry(home, into, here);
		const done = join(into, `${QUEST}.done.json`);
		const before = readHandover(done);
		// Too random to pack small, so its bundle alone passes the limit.
		await commit(
			trees.app ?? "",
			"big.txt",
			randomBytes(8000).toString("base64"),
		);

		const { whole, said } = await carry(home, into, here, 4000);

		expect(whole, "the carry is not whole").toBe(false);
		expect(readHandover(done), "its earlier done file, as it was").toEqual(
			before,
		);
		expect(said).toContainEqual({ kind: "done", files: [] });
		expect(said).toContainEqual(
			expect.objectContaining({
				kind: "tree",
				path: trees.lib,
				did: "refused",
				why: expect.stringMatching(/^held back, since .* was refused/),
			}),
		);
		const failed = said.at(-1);
		expect(failed?.kind === "failed" ? failed.why : "").toMatch(
			/its earlier carry stays as it was/,
		);
	});

	it("keeps a tree it skipped skipped, with its own why, when a later tree is refused", async () => {
		const { home, trees, into } = await homeWith("snap", "app");
		await git(trees.snap ?? "", "checkout", "-q", "--detach");
		const here = questHere({ trees: [trees.snap ?? "", trees.app ?? ""] });
		// Too random to pack small, so its bundle alone passes the limit.
		await commit(
			trees.app ?? "",
			"big.txt",
			randomBytes(8000).toString("base64"),
		);

		const { whole, said } = await carry(home, into, here, 4000);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({
				kind: "tree",
				path: trees.snap,
				did: "skipped",
				why: expect.stringMatching(/^It is on no branch/),
			}),
		);
		const failed = said.at(-1);
		expect(
			failed?.kind === "failed" ? failed.why : "",
			"only the refused tree counts against the carry",
		).toMatch(/^one thing was refused, so the carry isn't whole: /);
	});

	// A snapshot is a worktree of the checkout it was cut from: with that
	// checkout gone, git reads it as no tree at all. Nothing of it could
	// go, so it keeps no other tree of the quest here.
	it("leaves a snapshot git reads no tree in where it is, said with why, and carries the quest's other trees", async () => {
		const { home, trees, into } = await homeWith("app");
		const pinned = join(home, "state", "trees", "snapshot-local-gone");
		mkdirSync(pinned, { recursive: true });
		writeFileSync(
			join(pinned, ".git"),
			`gitdir: ${join(home, "gone", ".git", "worktrees", "snapshot-local-gone")}\n`,
		);
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: pinned, sessions: ["s-read"], snapshot: true }],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here);

		expect(said).toContainEqual({
			kind: "tree",
			under: QUEST,
			path: pinned,
			did: "skipped",
			why: "The work tool pinned it as a snapshot and the checkout it was cut from is gone, so git reads no tree in it and there is nothing of it to carry: one is cut again there when it is wanted.",
		});
		expect(said).toContainEqual(
			expect.objectContaining({ path: trees.app, did: "carried" }),
		);
		expect(whole, "the carry is whole").toBe(true);
		expect(
			readHandover(join(into, `${QUEST}.done.json`))?.trees.map(
				(tree) => tree.path,
			),
			"its done file names the tree that went, and not the snapshot",
		).toEqual(["~/src/app"]);
	});

	// A snapshot put on a branch may hold commits nothing else has: one
	// git can read is refused as any tree is, never left behind.
	it("still refuses a snapshot git can read whose bundle is larger than the share carries", async () => {
		const { home, trees, into } = await homeWith("app", "big");
		await git(trees.big ?? "", "checkout", "-q", "-b", "wide");
		await commit(trees.big ?? "", "big.txt", "unpushed\n".repeat(400));
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: trees.big ?? "", sessions: ["s-read"], snapshot: true }],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here, 200);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({
				path: trees.big,
				did: "refused",
				why: expect.stringMatching(
					/\.bundle is \d+ bytes, over the 200 bytes the share carries/,
				),
			}),
		);
	});

	// git gives up the same way for any fatal error, so its giving up
	// alone never says the checkout is gone: the disk does.
	it("still refuses a snapshot holding a commit that git gives up on for a config it can't parse", async () => {
		const { home, trees, into } = await homeWith("app", "kept");
		await git(trees.kept ?? "", "checkout", "-q", "-b", "wide");
		await commit(trees.kept ?? "", "kept.txt", "unpushed\n");
		writeFileSync(join(trees.kept ?? "", ".git", "config"), "[core\n");
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: trees.kept ?? "", sessions: ["s-read"], snapshot: true }],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({
				path: trees.kept,
				did: "refused",
				why: "git couldn't read it as a tree.",
			}),
		);
	});

	it("still refuses a snapshot git gives up on whose checkout's git folder stands", async () => {
		const { home, trees, into } = await homeWith("app");
		const pinned = join(home, "state", "trees", "snapshot-local-odd");
		mkdirSync(join(home, "stands"), { recursive: true });
		mkdirSync(pinned, { recursive: true });
		writeFileSync(join(pinned, ".git"), `gitdir: ${join(home, "stands")}\n`);
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: pinned, sessions: ["s-read"], snapshot: true }],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({ path: pinned, did: "refused" }),
		);
	});

	// A carry takes the quest's earlier done file out with what it names.
	// Where that names a bundle of the snapshot, and its checkout has gone
	// since, the bundle is the last copy of its commits here.
	describe("a snapshot carried once, whose checkout has gone since", () => {
		/** What a tree's work is carried in: a bundle, or a patch. */
		const work = (into: string) =>
			readdirSync(into).filter((name) => /\.(bundle|patch)$/.test(name));

		/** The clone at `kept` made a worktree whose checkout is gone. */
		function checkoutGoes(home: string, kept: string): void {
			rmSync(join(kept, ".git"), { recursive: true });
			writeFileSync(
				join(kept, ".git"),
				`gitdir: ${join(home, "gone", ".git", "worktrees", "kept")}\n`,
			);
		}

		/** The quest holding the snapshot at `kept`. */
		const holding = (kept: string) =>
			questHere({
				sessions: new Set(["s-read"]),
				held: [{ path: kept, sessions: ["s-read"], snapshot: true }],
			});

		/** The clone at `kept` given work of `kind` nothing else has. */
		async function worked(kept: string, kind: string): Promise<void> {
			if (kind === "patch") {
				writeFileSync(join(kept, "kept.txt"), "never committed\n");
				return;
			}
			await git(kept, "checkout", "-q", "-b", "wide");
			await commit(kept, "kept.txt", "unpushed\n");
		}

		it.each(["bundle", "patch"])(
			"is still refused where the quest's earlier carry holds a %s of it",
			async (kind) => {
				const { home, trees, into } = await homeWith("kept");
				const kept = trees.kept ?? "";
				await worked(kept, kind);
				const first = await carry(home, into, holding(kept));
				const carried = work(into);
				checkoutGoes(home, kept);

				const { whole, said } = await carry(home, into, holding(kept));

				expect(first.whole, "the first carry went").toBe(true);
				expect(carried, `with a ${kind} alone`).toEqual([
					expect.stringMatching(new RegExp(`\\.${kind}$`)),
				]);
				expect(whole, "the second is not whole").toBe(false);
				expect(said).toContainEqual(
					expect.objectContaining({
						path: kept,
						did: "refused",
						why: "git couldn't read it as a tree.",
					}),
				);
				expect(work(into), "the earlier carry's work stays").toEqual(carried);
				expect(
					readHandover(join(into, `${QUEST}.done.json`))?.trees.map(
						(tree) => tree.path,
					),
					"and its done file still names the tree",
				).toEqual(["~/src/kept"]);
			},
		);

		// A session carries itself again once it has started here again, as
		// after a carry that closed it and then failed.
		it("keeps a session that carries itself again here, where its own earlier carry holds a bundle of it", async () => {
			const { home, trees, into } = await homeWith("kept");
			const kept = trees.kept ?? "";
			await worked(kept, "bundle");
			const going = {
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-read", cwd: kept },
				trees: [kept],
				pinned: [kept],
				whole: true,
			};
			await carryAway(going);
			const carried = work(into);
			checkoutGoes(home, kept);

			await expect(carryAway(going)).rejects.toThrow(
				`a tree can't go, so nothing was carried:\n${kept}: git couldn't read it as a tree.`,
			);

			expect(carried, "the first went with a bundle").toHaveLength(1);
			expect(work(into), "which stays").toEqual(carried);
			expect(
				readHandover(join(into, "s-read.done.json"))?.trees.map(
					(tree) => tree.path,
				),
				"and its done file still names the tree",
			).toEqual(["~/src/kept"]);
		});

		// Its head is on the remote and nothing in it was changed, so the
		// earlier carry holds no work of it that could be lost.
		it("is left here where the earlier carry holds no work of it", async () => {
			const { home, trees, into } = await homeWith("kept");
			const kept = trees.kept ?? "";
			const here = holding(kept);
			const first = await carry(home, into, here);
			const carried = work(into);
			checkoutGoes(home, kept);

			const { whole, said } = await carry(home, into, here);

			expect(first.whole, "the first carry went").toBe(true);
			expect(carried, "with no bundle and no patch").toEqual([]);
			expect(said).toContainEqual(
				expect.objectContaining({ path: kept, did: "skipped" }),
			);
			expect(whole, "the second is whole").toBe(true);
		});
	});

	// A git that was stopped, or never started, says nothing of the tree:
	// a carry told to stop must never read as whole.
	it.each([
		[130, "stopped"],
		[1, "never started"],
		[143, "killed"],
	])("still refuses a snapshot whose git ended %i, %s", async (code) => {
		const { home, trees, into } = await homeWith("app");
		const pinned = join(home, "state", "trees", "snapshot-local-gone");
		mkdirSync(pinned, { recursive: true });
		writeFileSync(
			join(pinned, ".git"),
			`gitdir: ${join(home, "gone", ".git", "worktrees", "snapshot-local-gone")}\n`,
		);
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: pinned, sessions: ["s-read"], snapshot: true }],
			trees: [trees.app ?? ""],
		});
		const stopped: Exec = (command, args) =>
			args.includes(pinned)
				? Promise.resolve({ code, stdout: "", stderr: "" })
				: exec(command, args);

		const { whole, said } = await carry(home, into, here, undefined, stopped);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({
				path: pinned,
				did: "refused",
				why: "git couldn't read it as a tree.",
			}),
		);
	});

	// One record's word makes no folder a snapshot: a worktree filed a
	// second time as one is still a worktree.
	it("still refuses a tree git can't read that only one of its records names a snapshot", async () => {
		const { home, trees, into } = await homeWith("app");
		const worked = join(home, "state", "trees", "worktree-local-gone");
		mkdirSync(worked, { recursive: true });
		writeFileSync(
			join(worked, ".git"),
			`gitdir: ${join(home, "gone", ".git", "worktrees", "worktree-local-gone")}\n`,
		);
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [
				{ path: worked, sessions: ["s-read"], snapshot: true },
				{ path: worked, sessions: ["s-read"] },
			],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({ path: worked, did: "refused" }),
		);
	});

	it("still carries a snapshot the records name that can be carried", async () => {
		const { home, trees, into } = await homeWith("app", "lib");
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: trees.lib ?? "", sessions: ["s-read"], snapshot: true }],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here);

		expect(said).toContainEqual(
			expect.objectContaining({ path: trees.lib, did: "carried" }),
		);
		expect(whole, "the carry is whole").toBe(true);
		expect(
			readHandover(join(into, `${QUEST}.done.json`))?.trees.map(
				(tree) => tree.path,
			),
			"its done file names both",
		).toEqual(["~/src/app", "~/src/lib"]);
	});

	it("still refuses a tree git can't read that the records don't name a snapshot", async () => {
		const { home, trees, into } = await homeWith("app");
		const worked = join(home, "state", "trees", "worktree-local-gone");
		mkdirSync(worked, { recursive: true });
		writeFileSync(
			join(worked, ".git"),
			`gitdir: ${join(home, "gone", ".git", "worktrees", "worktree-local-gone")}\n`,
		);
		const here = questHere({
			sessions: new Set(["s-read"]),
			held: [{ path: worked, sessions: ["s-read"] }],
			trees: [trees.app ?? ""],
		});

		const { whole, said } = await carry(home, into, here);

		expect(whole, "the carry is not whole").toBe(false);
		expect(said).toContainEqual(
			expect.objectContaining({
				path: worked,
				did: "refused",
				why: "git couldn't read it as a tree.",
			}),
		);
	});

	it("leaves a resting session's snapshot git reads no tree in where it is, and carries the session", async () => {
		const { home, trees, into } = await homeWith("app");
		const pinned = join(home, "state", "trees", "snapshot-local-gone");
		mkdirSync(pinned, { recursive: true });
		writeFileSync(
			join(pinned, ".git"),
			`gitdir: ${join(home, "gone", ".git", "worktrees", "snapshot-local-gone")}\n`,
		);
		const here = questHere({
			resting: [{ id: "s-rest", cwd: trees.app ?? "" }],
			sessions: new Set(["s-rest"]),
			held: [
				{ path: pinned, sessions: ["s-rest"], snapshot: true },
				{ path: trees.app ?? "", sessions: ["s-rest"] },
			],
		});

		const { whole, said } = await carry(home, into, here);

		expect(said).toContainEqual(
			expect.objectContaining({
				under: "s-rest",
				path: pinned,
				did: "skipped",
				why: expect.stringMatching(
					/^The work tool pinned it as a snapshot and the checkout it was cut from is gone, so git reads no tree in it/,
				),
			}),
		);
		expect(whole, "the carry is whole").toBe(true);
		expect(
			readHandover(join(into, "s-rest.done.json"))?.trees.map(
				(tree) => tree.path,
			),
		).toEqual(["~/src/app"]);
	});

	it("says no failed line when every tree went", async () => {
		const { home, trees, into } = await homeWith("fine");

		const { said } = await carry(
			home,
			into,
			questHere({ trees: [trees.fine ?? ""] }),
		);

		expect(
			said.some((line) => line.kind === "failed"),
			`no line says failed: ${JSON.stringify(said)}`,
		).toBe(false);
	});
});
