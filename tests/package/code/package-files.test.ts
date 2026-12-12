/**
 * The package's files are what git keeps of it, wherever the package sits.
 *
 * The rules beside this read the package through `packageFiles`, which
 * asks git what it keeps. The package is to move into core.nix as a
 * folder of it, so its root is no longer the repository's top. Asked
 * there, a list that took git's word only at the top walked every file
 * instead, what pnpm installed among them: three rules failed on a
 * joined tree, each naming files under node_modules.
 *
 * The repository around the package has an ignore file of its own as
 * well. core.nix's names `result`, `result-*` and `target/` at any depth,
 * for what nix and cargo leave behind, and the package keeps folders of
 * those names: 40 of its files were hidden from every tool that reads
 * ignore files, knip first, which then called a dependency unused. So
 * the package's own ignore file says it keeps them.
 */

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { packageFiles } from "./package-files.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");

/** What core.nix's ignore file names at any depth. */
const AROUND = "result\nresult-*\ntarget/\n";

/** Write a file under `folder`, making the folders above it. */
function put(folder: string, file: string, text = ""): void {
	const path = join(folder, file);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, text);
}

describe("the package's files", () => {
	let repo: string | undefined;

	afterEach(() => {
		disposeRepo(repo);
		repo = undefined;
	});

	it("are what git keeps under its folder, where it is a folder of a repository", async () => {
		repo = await freshRepo("package-in-a-folder");
		const folder = join(repo, "package");
		put(folder, "package.json", "{}\n");
		put(folder, ".gitignore", "node_modules\n");
		put(folder, "lib/kept.ts");
		put(folder, "lib/new.ts");
		put(folder, "node_modules/installed/index.ts");
		put(repo, "beside/other.ts");
		await git(repo, "add", "package/package.json", "package/lib/kept.ts");
		await git(repo, "add", "package/.gitignore", "beside");
		await git(repo, "commit", "-qm", "a package in a folder");

		expect(packageFiles(folder).sort()).toEqual([
			".gitignore",
			"lib/kept.ts",
			"lib/new.ts",
			"package.json",
		]);
	});

	it("are every file, where git keeps none of it", async () => {
		// The copy of a head merge-gate.sh judges: files laid in a folder
		// that no repository keeps, which may sit inside one.
		repo = await freshRepo("package-git-lacks");
		const folder = join(repo, "copy");
		put(repo, ".gitignore", "copy\n");
		put(folder, "package.json", "{}\n");
		put(folder, "lib/kept.ts");
		put(folder, "node_modules/installed/index.ts");

		expect(packageFiles(folder).sort()).toEqual([
			"lib/kept.ts",
			"node_modules/installed/index.ts",
			"package.json",
		]);
	});

	it("stay kept where the repository around it ignores result and target", async () => {
		repo = await freshRepo("package-ignored-around");
		put(repo, ".gitignore", AROUND);
		mkdirSync(join(repo, "package"));
		cpSync(join(ROOT, ".gitignore"), join(repo, "package", ".gitignore"));
		const paths = packageFiles(ROOT).map((file) => `package/${file}`);

		const hidden = spawnSync("git", ["check-ignore", "--no-index", "--stdin"], {
			cwd: repo,
			encoding: "utf8",
			input: `${paths.join("\n")}\n`,
		});

		expect(
			hidden.stdout.split("\n").filter(Boolean),
			"these would be hidden inside core.nix: name each folder's pattern, negated, in .gitignore",
		).toEqual([]);
	});
});
