/**
 * A throwaway git repo per test, without paying for one.
 *
 * Building a repo takes five git subprocesses (init, two configs, add,
 * commit), and a `beforeEach` that does it pays that per test: two
 * files here spent about fifteen seconds on roughly a hundred and
 * fifteen process spawns. Spawns are also the thing that degrades
 * worst when the machine is busy, so this was both the slowest part
 * of those files and the part whose timing depended most on what else
 * was running.
 *
 * So build one pristine repo per test file and copy it. A directory
 * copy of a repo this size is a few milliseconds and, more to the
 * point, spawns nothing. The template is memoized for the file, which
 * vitest loads apart from every other, so a file with twelve tests
 * pays for one repo rather than twelve.
 *
 * Copying rather than sharing keeps the isolation a `beforeEach` was
 * there to provide: every test still gets a repo nobody else has
 * touched, and may commit to it, branch it or add worktrees to it.
 */

import { execFile, execFileSync } from "node:child_process";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { vi } from "vitest";

const execFileAsync = promisify(execFile);

/**
 * Room for a test or hook that drives real git on a busy machine.
 *
 * Each git command is a process, and spawns are what slows most under
 * load: at a load average of 78, 104 of the 290 tests that use this
 * fixture took over a second and three ran past vitest's five, every
 * one of them passing alone. Five seconds there measures the machine,
 * not the code, so a file that imports this fixture gets thirty. It is
 * set here rather than in each file because using real git is what
 * earns it, and a new file using the fixture should not have to learn
 * that by failing.
 */
export const REAL_GIT_MS = 30_000;

vi.setConfig({ testTimeout: REAL_GIT_MS, hookTimeout: REAL_GIT_MS });

/**
 * What the fixture's own git runs under: none of the person's or the
 * system's settings, and an editor that returns at once.
 *
 * A developer's global config is open-ended (signing, hooks, aliases,
 * merge drivers), so shielding it one setting at a time only finds the
 * next one when a test hangs on it, as `tag.gpgsign` did. An editor
 * that returns at once makes a command wanting a message fail loudly
 * rather than wait out the test's clock. Every `GIT_` variable the
 * process inherited goes first: run from a hook, `GIT_DIR` or
 * `GIT_INDEX_FILE` would point the fixture's git at the person's own
 * repository, and `GIT_CONFIG_PARAMETERS` carries settings past the
 * config files. The code under test still
 * runs its own git with the process's environment, which is why the
 * template below also sets its identity and signing in its own config.
 *
 * Nor does the fixture's git start maintenance. A commit or a fetch
 * starts `git maintenance run --auto --detach`, which outlives it and
 * makes and removes `objects/maintenance.lock`, so a copy taken just
 * after lists the lock and then fails to find it. Under load that hit
 * the first test of a file, whose copy follows the template's commit.
 * The setting rides on the command line (git 2.31 and later read it
 * there), and every repo the fixture's git makes, by init or clone,
 * holds it in its own config too, so the code under test starts none
 * in them either. So does `core.fsmonitor`, another writer that
 * outlives a command, should the person's settings turn it on.
 */
const GIT_ENV = {
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_EDITOR: "true",
	GIT_CONFIG_COUNT: "1",
	GIT_CONFIG_KEY_0: "maintenance.auto",
	GIT_CONFIG_VALUE_0: "false",
} as const;

/** The settings every repo the fixture's git makes starts with. */
const REPO_SETTINGS =
	"[maintenance]\n\tauto = false\n[core]\n\tfsmonitor = false\n";

/**
 * What of git's own template each repo keeps: the folders tests write
 * hooks and excludes into, and the description beside them. Named rather
 * than taken as all `git init` makes, which on a git storing refs another
 * way holds more than a template should.
 */
const FROM_GITS_TEMPLATE = ["hooks", "info", "description"];

/** The template folder git makes each repo from, written once per test file. */
let repoTemplate: string | undefined;

/**
 * The folder each new repo starts from: git's own template, its hooks
 * folder and the rest, which tests write into, with the settings above
 * as its config. A template folder replaces git's own rather than adding
 * to it, so git's is copied from a repo made with it. Written on first
 * use in each test file, which vitest loads apart; the run's temp root
 * (tests/setup/temp-root.ts) removes it, since vitest ends its workers
 * without their exit handlers.
 */
function repoTemplateDir(): string {
	if (repoTemplate) return repoTemplate;
	const folder = mkdtempSync(join(tmpdir(), "git-fixture-settings-"));
	const probe = join(folder, "probe");
	execFileSync("git", ["init", "-q", probe], {
		env: { ...withoutGitSettings(process.env), ...GIT_ENV },
		timeout: REAL_GIT_MS,
	});
	const template = join(folder, "template");
	mkdirSync(template);
	const made = new Set(readdirSync(join(probe, ".git")));
	for (const part of FROM_GITS_TEMPLATE) {
		if (!made.has(part)) continue;
		cpSync(join(probe, ".git", part), join(template, part), {
			recursive: true,
		});
	}
	writeFileSync(join(template, "config"), REPO_SETTINGS);
	rmSync(probe, { recursive: true, force: true });
	repoTemplate = template;
	return template;
}

/** Run git in a directory, returning stdout, shielded from the person's settings. */
export async function git(cwd: string, ...args: string[]): Promise<string> {
	const { stdout } = await execFileAsync("git", args, {
		cwd,
		env: {
			...withoutGitSettings(process.env),
			...GIT_ENV,
			GIT_TEMPLATE_DIR: repoTemplateDir(),
		},
	});
	return stdout.trim();
}

/**
 * Whether this machine's git fetches nothing where it is told so
 * (`GIT_NO_LAZY_FETCH`), as git does from 2.45 on: an older one
 * doesn't know the word, and fetches what its objects lack.
 */
export async function gitHoldsItsFetch(): Promise<boolean> {
	const { stdout } = await execFileAsync("git", ["version"]);
	const [major = 0, minor = 0] = (
		/(\d+)\.(\d+)/u.exec(stdout)?.slice(1) ?? []
	).map(Number);
	return major > 2 || (major === 2 && minor >= 45);
}

/** An environment with none of the variables git reads its settings from. */
export function withoutGitSettings(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	return Object.fromEntries(
		Object.entries(env).filter(([name]) => !name.startsWith("GIT_")),
	);
}

/** The memoized template, built at most once per test file. */
let template: Promise<string> | undefined;

async function buildTemplate(): Promise<string> {
	const dir = mkdtempSync(join(tmpdir(), "git-fixture-template-"));
	await git(dir, "init", "-q", "-b", "main");
	// Committing needs an identity, and a developer's own global
	// config must not decide whether the suite passes. gpgsign is
	// disabled the same way: a machine with commit signing on by
	// default must not make these commits hang on a signing prompt. Tags
	// too: with tag.gpgsign on, a plain `git tag` makes a signed tag and
	// waits on an editor for its message, which ran a test out its clock.
	await git(dir, "config", "user.email", "test@example.com");
	await git(dir, "config", "user.name", "Test");
	await git(dir, "config", "commit.gpgsign", "false");
	await git(dir, "config", "tag.gpgsign", "false");
	writeFileSync(join(dir, "README.md"), "scratch repo\n");
	await git(dir, "add", "README.md");
	await git(dir, "commit", "-qm", "initial");
	return dir;
}

/**
 * A fresh repo with one commit on `main`, isolated from every other.
 *
 * Its real path, since git names a repo by its real path: where the
 * temp directory sits behind a link (macOS's `/var`, or an agent's
 * `TMPDIR` pointing into its quest's workspace) a test comparing what
 * git said with the path it was handed would otherwise fail.
 *
 * The caller owns the directory and should remove it, which
 * {@link disposeRepo} does.
 */
export async function freshRepo(prefix = "repo"): Promise<string> {
	template ??= buildTemplate();
	const source = await template;
	const dir = mkdtempSync(join(tmpdir(), `${prefix}-`));
	cpSync(source, dir, { recursive: true });
	return realpathSync(dir);
}

/** Remove a repo handed out by {@link freshRepo}. Never throws. */
export function disposeRepo(dir: string | undefined): void {
	if (dir) rmSync(dir, { recursive: true, force: true });
}
