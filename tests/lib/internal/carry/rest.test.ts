/**
 * What `pi-carry` carries of a quest once its steered sessions have
 * carried their own, through real git.
 */

import { randomBytes } from "node:crypto";
import {
	appendFileSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	renameSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryAway } from "../../../../lib/internal/carry/carry-away.ts";
import { readHandover } from "../../../../lib/internal/carry/handover.ts";
import type { QuestHere } from "../../../../lib/internal/carry/quest-here.ts";
import {
	type CarryingRest,
	carryRest,
	type RestLine,
} from "../../../../lib/internal/carry/rest.ts";
import {
	type Stopwatch,
	stopwatch,
} from "../../../../lib/internal/carry/timings.ts";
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

/**
 * `exec`, which first does `act` once: what happens to a session's file
 * after it was copied, before its trees are bundled.
 */
function meanwhile(act: () => void): typeof exec {
	let did = false;
	return (command, args) => {
		if (!did) {
			did = true;
			act();
		}
		return exec(command, args);
	};
}

/** A time of whole seconds, which a file can be given again exactly. */
const WHOLE = new Date("2026-11-07T12:00:00Z");

/** `meanwhile`, writing one more message to `file` as a pi that started it would. */
function writingOnce(file: string): typeof exec {
	return meanwhile(() => appendFileSync(file, '{"type":"message"}\n'));
}

/** How `file` stands now, as judging its session resting reads it. */
function stamped(file: string) {
	const { ino, size, mtimeMs } = statSync(file);
	return { ino, size, mtimeMs };
}

/** How every refusal of a session a pi took up again ends. */
const STAYS =
	"nothing of it is sent, since it would otherwise run on from two machines. Carry the quest again once it rests, or have it carry itself.";

/** Why the last line said the carry failed, or nothing where it didn't. */
function failure(said: readonly RestLine[]): string {
	const last = said.at(-1);
	return last?.kind === "failed" ? last.why : "";
}

/**
 * What carrying the resting session `id` of `file` says, `exec` doing
 * the work, a pi running it again where `runs` says so.
 */
async function carryResting(
	id: string,
	file: string,
	doing: typeof exec,
	runs?: () => boolean,
) {
	const { home, trees, into } = await homeWith("app");
	const said: RestLine[] = [];
	const whole = await carryRest({
		exec: doing,
		into,
		home,
		here: questHere({
			resting: [{ id, cwd: trees.app ?? "", file, was: stamped(file) }],
			held: [{ path: trees.app ?? "", sessions: [id] }],
			trees: [trees.app ?? ""],
		}),
		say: (line) => said.push(line),
		clock: { now: () => 0 },
		timed: () => {},
		...(runs === undefined ? {} : { runs }),
	});
	return { whole, said, into };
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
	over: Partial<Pick<CarryingRest, "exec" | "runs">> = {},
) {
	const said: RestLine[] = [];
	const whole = await carryRest({
		exec,
		into,
		home,
		here,
		say: (line) => said.push(line),
		clock: { now: () => 0 },
		timed: () => {},
		...(largestFile === undefined ? {} : { largestFile }),
		...over,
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

	it("refuses a resting session whose file was written while it was carried, sending nothing of it", async () => {
		const file = sessionFile("s-woke");
		const was = statSync(file).size;

		const { whole, said, into } = await carryResting(
			"s-woke",
			file,
			writingOnce(file),
		);

		expect(whole, "a session a pi started is not whole").toBe(false);
		expect(said.at(-1)).toEqual({
			kind: "failed",
			why: `one thing was refused, so the carry isn't whole: session s-woke: its file ${basename(file)} changed while it was being carried (it is ${was + 19} bytes, where it was ${was}), as it does when a pi starts it here: ${STAYS}`,
		});
		expect(
			readdirSync(into),
			"neither its file, its tree nor a done file is in the handover",
		).toEqual([]);
	});

	it("refuses one whose file was written to the same size, by its later time", async () => {
		const file = sessionFile("s-same");
		const later = new Date(statSync(file).mtimeMs + 5000);

		const { whole, said } = await carryResting(
			"s-same",
			file,
			meanwhile(() => utimesSync(file, later, later)),
		);

		expect(whole, "a later write of the same size is a write").toBe(false);
		expect(failure(said)).toContain(
			"changed while it was being carried (it was written again, to the same size)",
		);
	});

	it("refuses one whose file was replaced by another of its size and time", async () => {
		const file = sessionFile("s-swap");
		utimesSync(file, WHOLE, WHOLE);

		const { whole, said } = await carryResting(
			"s-swap",
			file,
			meanwhile(() => {
				// Written beside and renamed over it, as a rewrite lands.
				copyFileSync(file, `${file}.new`);
				utimesSync(`${file}.new`, WHOLE, WHOLE);
				renameSync(`${file}.new`, file);
			}),
		);

		expect(whole, "another file under its name is a write").toBe(false);
		expect(failure(said)).toContain(
			"changed while it was being carried (another file now stands under its name)",
		);
	});

	it("refuses one whose file grew though its time was put back", async () => {
		const file = sessionFile("s-grew");
		utimesSync(file, WHOLE, WHOLE);

		const { whole, said } = await carryResting(
			"s-grew",
			file,
			meanwhile(() => {
				appendFileSync(file, '{"type":"message"}\n');
				utimesSync(file, WHOLE, WHOLE);
			}),
		);

		expect(whole, "a longer file is a written one").toBe(false);
		expect(failure(said)).toMatch(
			/changed while it was being carried \(it is \d+ bytes, where it was \d+\)/,
		);
	});

	it("refuses one a pi wrote to while an earlier session was carried, and carries that one", async () => {
		const { home, trees, into } = await homeWith("app", "lib");
		const first = sessionFile("s-first");
		const second = sessionFile("s-second");

		// Written as the first session's tree is bundled, before its own carry.
		const { whole, said } = await carry(
			home,
			into,
			questHere({
				resting: [
					{
						id: "s-first",
						cwd: trees.app ?? "",
						file: first,
						was: stamped(first),
					},
					{
						id: "s-second",
						cwd: trees.lib ?? "",
						file: second,
						was: stamped(second),
					},
				],
				held: [
					{ path: trees.app ?? "", sessions: ["s-first"] },
					{ path: trees.lib ?? "", sessions: ["s-second"] },
				],
			}),
			undefined,
			{ exec: writingOnce(second) },
		);

		expect(whole, "a session a pi started is not whole").toBe(false);
		expect(failure(said)).toContain(
			`session s-second: its file ${basename(second)} changed while it was being carried`,
		);
		expect(
			readdirSync(into).filter((name) => name.endsWith(".done.json")),
			"only the session still resting has a done file",
		).toEqual(["s-first.done.json"]);
	});

	it("refuses one a pi started that wrote nothing, as its record says once its trees are bundled", async () => {
		const file = sessionFile("s-idle");
		let started = false;

		const { whole, said, into } = await carryResting(
			"s-idle",
			file,
			meanwhile(() => {
				started = true;
			}),
			() => started,
		);

		expect(whole, "a session a pi started is not whole").toBe(false);
		expect(said.at(-1)).toEqual({
			kind: "failed",
			why: `one thing was refused, so the carry isn't whole: session s-idle: a pi here runs it again, or holds it parked: ${STAYS}`,
		});
		expect(readdirSync(into), "nothing of it is in the handover").toEqual([]);
	});

	it("refuses one a pi started as its files were placed, taking them out again", async () => {
		const { home, trees, into } = await homeWith("app");
		const file = sessionFile("s-late");
		const placed = () => existsSync(join(into, basename(file)));

		const { whole, said } = await carry(
			home,
			into,
			questHere({
				resting: [
					{ id: "s-late", cwd: trees.app ?? "", file, was: stamped(file) },
				],
				held: [{ path: trees.app ?? "", sessions: ["s-late"] }],
			}),
			undefined,
			// Asked after by its own id, as a pi's record is found.
			{ runs: (session) => session === "s-late" && placed() },
		);

		expect(whole, "a session a pi started is not whole").toBe(false);
		expect(failure(said)).toContain("a pi here runs it again");
		expect(readdirSync(into), "what was placed is taken out again").toEqual([]);
	});

	it("reads how its file stood before copying it, where no earlier reading is given", async () => {
		const { home, trees, into } = await homeWith("app");
		const file = sessionFile("s-copied");
		const watch = stopwatch({ now: () => 0 });
		// Written as the copy begins, so the copy may hold it or not.
		const writing: Stopwatch = {
			...watch,
			step: (step, work) => {
				if (step === "session") appendFileSync(file, '{"type":"message"}\n');
				return watch.step(step, work);
			},
		};

		await expect(
			carryAway({
				exec,
				into,
				home,
				quest: QUEST,
				session: { id: "s-copied", cwd: trees.app ?? "", file },
				trees: [trees.app ?? ""],
				resting: {},
				watch: writing,
			}),
		).rejects.toThrow(/changed while it was being carried/);
	});

	// One known taken up costs no copy, and one taken up while its trees
	// were bundled has nothing placed that must then be taken out.
	it("asks after its pi before its file is copied, before anything is placed and before its done file", async () => {
		const { home, trees, into } = await homeWith("app");
		const file = sessionFile("s-asked");
		const watch = stopwatch({ now: () => 0 });
		const begun: string[] = [];
		const asked: [string, boolean][] = [];

		await carryAway({
			exec,
			into,
			home,
			quest: QUEST,
			session: { id: "s-asked", cwd: trees.app ?? "", file },
			trees: [],
			resting: {
				runs: () => {
					const placed = existsSync(join(into, basename(file)));
					asked.push([begun.join(" "), placed]);
					return false;
				},
			},
			watch: {
				...watch,
				step: (step, work) => {
					begun.push(step);
					return watch.step(step, work);
				},
			},
		});

		expect(asked, "the steps begun and whether its file is placed").toEqual([
			["", false],
			["session done", false],
			["session done", true],
		]);
	});

	it("sends a later resting session without a tree it shares with one refused, which waits here with that one", async () => {
		const { home, trees, into } = await homeWith("app");
		const woke = sessionFile("s-woke");
		const rests = sessionFile("s-rests");
		const was = stamped(woke);
		appendFileSync(woke, '{"type":"message"}\n');

		const { whole, said } = await carry(
			home,
			into,
			questHere({
				resting: [
					{ id: "s-woke", cwd: trees.app ?? "", file: woke, was },
					{
						id: "s-rests",
						cwd: trees.app ?? "",
						file: rests,
						was: stamped(rests),
					},
				],
				held: [{ path: trees.app ?? "", sessions: ["s-woke", "s-rests"] }],
				trees: [trees.app ?? ""],
			}),
		);

		expect(whole, "a session a pi started is not whole").toBe(false);
		expect(failure(said)).toContain("session s-woke: its file");
		expect(readHandover(join(into, "s-rests.done.json"))).toMatchObject({
			session: "s-rests",
			trees: [],
		});
		expect(
			readdirSync(into).sort(),
			"the shared tree is carried under nobody",
		).toEqual([basename(rests), "s-rests.done.json"]);
	});

	it("carries one whose file went meanwhile, as it did before", async () => {
		const file = sessionFile("s-gone");

		const { whole, into } = await carryResting(
			"s-gone",
			file,
			meanwhile(() => rmSync(file)),
		);

		expect(existsSync(file), "its file is still there").toBe(false);
		expect(whole, "a file that went stops no carry").toBe(true);
		expect(readHandover(join(into, "s-gone.done.json"))).toMatchObject({
			sessionFile: basename(file),
		});
	});

	it("carries a session that carries itself though its file is written meanwhile", async () => {
		const { home, trees, into } = await homeWith("app");
		const file = sessionFile("s-live");
		const was = statSync(file).size;

		const away = await carryAway({
			exec: writingOnce(file),
			into,
			home,
			quest: QUEST,
			session: { id: "s-live", cwd: trees.app ?? "", file },
			trees: [trees.app ?? ""],
		});

		expect(
			statSync(file).size,
			"its file was written meanwhile",
		).toBeGreaterThan(was);
		expect(readHandover(away.file)).toMatchObject({
			session: "s-live",
			sessionFile: basename(file),
		});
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
