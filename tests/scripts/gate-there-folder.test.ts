/**
 * A gate asked of a room where the package is a folder of origin's
 * repository rather than its top, which the gates' word for the folder
 * (GATE_FOLDER in gate-objects.sh) says. The asking machine sends the
 * folder after the commit and the runtime, and the room's program
 * installs and runs main's gate from that folder of its checkout. The
 * word is the scripts' own, so a case of the asking machine runs a copy
 * of them with the word written in; the room's program is sent the
 * folder as a word, so it runs from its text as it stands, once with
 * the folder the scripts name and once with that folder one folder
 * down, since the word may name a path.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { removeAll } from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone; it runs copies of them, made below.
import "../../scripts/gate-objects.sh";
import "../../scripts/gate-there.sh";
import "../../scripts/lent-check.sh";
import "../../scripts/merge-gate.sh";
import { folderRead, scriptsReading } from "./support/gate-folder.ts";
import {
	answer,
	asked,
	machine as asking,
	bareKit,
	HARNESS,
	head,
	origin as holding,
	judged,
	type Machine,
	OSPREY,
	passed,
	pushed,
	storePath,
} from "./support/gate-there.ts";

/** The folder these cases keep the package in. */
const PKG = folderRead();

const made: string[] = [];
afterEach(() => {
	removeAll(made);
});

/** A machine that is no cloud room, for one case. */
const machine = (): Promise<Machine> => asking(made);

/** `name`, from scripts whose word for the folder is `word`. */
const reading = (word: string, name: string): string =>
	join(scriptsReading(made, word), name);

/** Commits a file under the package's folder in `on`'s checkout. */
async function packaged(on: Machine): Promise<string> {
	mkdirSync(join(on.checkout, PKG), { recursive: true });
	writeFileSync(join(on.checkout, PKG, "kept.ts"), "kept\n");
	await git(on.checkout, "add", PKG);
	await git(on.checkout, "commit", "-q", "-m", "the package");
	return head(on);
}

describe("merge-gate.sh on a machine that is no cloud room, where the package is a folder", () => {
	it("sends the folder after the commit, with a dash where it has no runtime to send", async () => {
		const on = await machine();
		const sha = await head(on);

		const answered = await answer(
			on,
			OSPREY,
			reading(PKG, "merge-gate.sh"),
			[sha],
			{ FAKE_SAID: passed(sha) },
		);

		expect(answered.code, answered.err).toBe(0);
		expect(asked(on).slice(-5)).toEqual([
			"gate-there-run",
			HARNESS,
			sha,
			"-",
			PKG,
		]);
	});

	it.skipIf(storePath() === undefined)(
		"sends the runtime, then the folder, for a machine whose hosts are proven on one",
		async () => {
			const on = await machine();
			const sha = await head(on);
			const runtime = storePath() ?? "";

			await answer(on, OSPREY, reading(PKG, "merge-gate.sh"), [sha], {
				PI_HOST_RUNTIME: runtime,
				FAKE_SAID: passed(sha),
			});

			expect(asked(on).slice(-5)).toEqual([
				"gate-there-run",
				HARNESS,
				sha,
				runtime,
				PKG,
			]);
		},
	);

	it("sends no folder, and no dash, where the package is the repository's top", async () => {
		const on = await machine();
		const sha = await head(on);

		await answer(on, OSPREY, reading("", "merge-gate.sh"), [sha], {
			FAKE_SAID: passed(sha),
		});

		expect(asked(on).slice(-3)).toEqual(["gate-there-run", HARNESS, sha]);
	});
});

describe("lent-check.sh, where the package is a folder", () => {
	it("sends the folder for the commit checked out", async () => {
		const on = await machine();
		const sha = await packaged(on);

		const answered = await answer(
			on,
			OSPREY,
			reading(PKG, "lent-check.sh"),
			[],
			{ FAKE_SAID: passed(sha) },
		);

		expect(answered.code, answered.err).toBe(0);
		expect(asked(on).slice(-5)).toEqual([
			"gate-there-run",
			HARNESS,
			sha,
			"-",
			PKG,
		]);
	});

	it("refuses changes not committed under the folder, and reads past those beside it", async () => {
		const on = await machine();
		const sha = await packaged(on);
		const check = reading(PKG, "lent-check.sh");
		writeFileSync(join(on.checkout, "README.md"), "changed\n");
		const beside = await answer(on, OSPREY, check, [], {
			FAKE_SAID: passed(sha),
		});
		writeFileSync(join(on.checkout, PKG, "kept.ts"), "changed\n");
		const within = await answer(on, OSPREY, check, []);

		expect(beside.code, beside.err).toBe(0);
		expect(within.code).toBe(2);
		expect(within.err).toContain(
			`${PKG} has uncommitted changes, and only ${sha} would be judged; commit them first`,
		);
	});

	it("refuses a checkout that holds no such folder, in its own words", async () => {
		const on = await machine();

		const answered = await answer(
			on,
			OSPREY,
			reading(PKG, "lent-check.sh"),
			[],
		);

		expect(answered.code).toBe(2);
		expect(answered.err).toContain(
			`lent-check: this checkout holds no folder ${PKG}, where the package is on main`,
		);
		expect(answered.err).not.toContain("No such file or directory");
	});
});

/** The room's program's cases, with the package kept in the folder `PKG`. */
function sentTheFolder(PKG: string): void {
	/** Where main's gate said it ran, and what it said was installed there. */
	function ran(out: string): { where: string; installed: string } {
		const said = /main's gate judged \S+ in (\S+), installed: (.*)/.exec(out);
		if (said?.[1] === undefined || said[2] === undefined)
			throw new Error(`main's gate said nothing of its run: ${out}`);
		return { where: said[1], installed: said[2] };
	}

	it("installs and runs main's gate in the folder, taking the gate from main's copy of it", async () => {
		const on = await holding(made, 0, PKG);
		const sha = await pushed(on);

		const answered = await judged(on, sha, { more: ["-", PKG] });

		expect(answered.code, answered.err).toBe(0);
		const { where, installed } = ran(answered.out);
		expect(where).toMatch(new RegExp(`^/tmp/gate-there\\.[^/]+/head/${PKG}$`));
		expect(installed, "its dependencies, where its lock is").toBe(
			"install --frozen-lockfile --ignore-scripts",
		);
		expect(answered.out, "never the gate the head rewrote").not.toContain(
			"the head's gate",
		);
		expect(answered.out, "a dash names no runtime").toContain("runtime: none");
		expect(answered.out).toContain(passed(sha));
	});

	it.skipIf(storePath() === undefined)(
		"names the gate a runtime sent before the folder",
		async () => {
			const on = await holding(made, 0, PKG);
			const sha = await pushed(on);
			const runtime = storePath() ?? "";

			const answered = await judged(on, sha, { more: [runtime, PKG] });

			expect(answered.out).toContain(`runtime: ${runtime}`);
			expect(ran(answered.out).where).toMatch(new RegExp(`/head/${PKG}$`));
		},
	);

	it("hands the folder on where it starts itself again among nixpkgs' tools", async () => {
		const on = await holding(made, 0, PKG);
		const sha = await pushed(on);
		const tools = await bareKit(made);

		const answered = await judged(on, sha, {
			path: tools,
			more: ["-", PKG],
		});

		expect(answered.code, answered.err).toBe(0);
		expect(ran(answered.out).where).toMatch(new RegExp(`/head/${PKG}$`));
		expect(
			readFileSync(join(on.bin, "nix-words"), "utf8")
				.split("\n")
				.filter(Boolean)
				.slice(-3),
		).toEqual([sha, "-", PKG]);
	});

	it.each(["../elsewhere", "/tmp", "-x", "a//b", "pkg/", "a/../b"])(
		"judges nothing for %s, which is no plain folder of a repository",
		async (folder) => {
			const on = await holding(made, 0, PKG);
			const sha = await pushed(on);

			const answered = await judged(on, sha, { more: ["-", folder] });

			expect(answered.code).toBe(1);
			expect(answered.err).toContain(
				`${folder} names no folder of a repository, so nothing judged ${sha}.`,
			);
			expect(answered.out, "nothing fetched").not.toContain("judging");
		},
	);

	it("judges nothing where main holds no gate under the folder, as the gate's to mend", async () => {
		const on = await holding(made);
		const sha = await pushed(on);

		const answered = await judged(on, sha, { more: ["-", PKG] });

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(`holds no gate under ${PKG}`);
		expect(answered.err).toContain(
			"That is the gate's to mend, not the branch's.",
		);
		expect(answered.out).not.toContain("gate judged");
	});

	it("judges nothing where it is sent no folder and main holds no gate at the top, saying the asking machine is behind main", async () => {
		const on = await holding(made, 0, PKG);
		const sha = await pushed(on);

		const answered = await judged(on, sha);

		expect(answered.code).toBe(1);
		expect(answered.err).toContain(
			"holds no gate at the repository's top, and the asking machine's gate names no folder to find it in",
		);
		expect(answered.err).toContain("That machine's harness is older than main");
		expect(answered.out).not.toContain("gate judged");
	});

	it.each([
		["no such folder", async (_: string) => undefined],
		[
			"a file there",
			async (checkout: string) => {
				mkdirSync(dirname(join(checkout, PKG)), { recursive: true });
				writeFileSync(join(checkout, PKG), "no folder\n");
				await git(checkout, "add", PKG);
			},
		],
		[
			"a link there, to a folder",
			async (checkout: string) => {
				mkdirSync(dirname(join(checkout, PKG)), { recursive: true });
				symlinkSync(".", join(checkout, PKG));
				await git(checkout, "add", PKG);
			},
		],
		[
			"a link at the path's first name",
			async (checkout: string) => {
				const first = PKG.split("/")[0] ?? PKG;
				if (!existsSync(join(checkout, first)))
					symlinkSync(".", join(checkout, first));
				await git(checkout, "add", "-A");
			},
		],
		[
			"a submodule there, at main's own tree of the folder",
			async (checkout: string) => {
				const tree = await git(checkout, "rev-parse", `main:${PKG}`);
				await git(
					checkout,
					"update-index",
					"--add",
					"--cacheinfo",
					`160000,${tree},${PKG}`,
				);
			},
		],
	])(
		"judges nothing for a head that holds %s, saying to rebase",
		async (_, held) => {
			const on = await holding(made, 0, PKG);
			await git(on.checkout, "checkout", "-q", "-b", "work");
			await git(on.checkout, "rm", "-r", "-q", PKG);
			await held(on.checkout);
			await git(on.checkout, "commit", "-q", "-m", "no package");
			await git(on.checkout, "push", "-q", "origin", "work");
			const sha = await git(on.checkout, "rev-parse", "HEAD");

			const answered = await judged(on, sha, { more: ["-", PKG] });

			expect(answered.code).toBe(1);
			expect(answered.err).toContain(
				`${sha} holds no folder ${PKG}, where the package is on main, so nothing judged it. Rebase the branch on origin/main, push, then ask again.`,
			);
			expect(answered.out).not.toContain("gate judged");
		},
	);
}

describe.each([PKG, `kept/${PKG}`])(
	"gate-there-run.sh, sent the package's folder %s",
	sentTheFolder,
);
