/**
 * What pi's git is told in a room's repository, whose own settings a
 * sandboxed command can write: no program those settings name starts.
 * Each case plants a real program and runs real git with the arguments
 * `gitRun` gives, so it fails where the program is started.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../../../../lib/internal/priority/settled-git.sh";
import {
	answersFor,
	ownSettingsAside,
} from "../../../../lib/internal/sandbox/own-settings.ts";
import {
	type GitRules,
	type GitRun,
	gitRun,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let home: string;
let room: string;
let repo: string;
let template: string;
/** The machine's own settings, which no sandbox writes. */
let machine: string;

/** What git reads a program from before any setting, taken away. */
const OUTRANKING = [
	"GIT_EDITOR",
	"GIT_SEQUENCE_EDITOR",
	"GIT_ASKPASS",
	"SSH_ASKPASS",
	"GIT_SSH",
	"GIT_SSH_COMMAND",
	"GIT_PAGER",
	"GIT_EXTERNAL_DIFF",
	"GIT_CONFIG_COUNT",
	"GIT_CONFIG_PARAMETERS",
];

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "own-settings-")));
	room = join(home, "room");
	mkdirSync(join(room, "world.git", "objects"), { recursive: true });
	template = await freshRepo("own-settings");
	repo = join(room, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	machine = join(home, "machine.gitconfig");
	writeFileSync(machine, "");
	for (const name of OUTRANKING) vi.stubEnv(name, undefined);
	vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
	vi.stubEnv("GIT_CONFIG_GLOBAL", machine);
	vi.stubEnv("GIT_TERMINAL_PROMPT", "0");
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

/** A sandboxed session on the room. */
const fenced = (): GitRules => ({
	home,
	fenced: true,
	trees: join(home, ".local/state/work/trees"),
	room,
});

/** A program that leaves a file saying it ran, and fails. */
function program(name: string): string {
	const path = join(home, `program-${name}`);
	writeFileSync(
		path,
		`#!/bin/sh\ntouch '${join(home, `ran-${name}`)}'\nexit 1\n`,
	);
	chmodSync(path, 0o755);
	return path;
}

/** Whether the program of that name ran. */
const ran = (name: string) => existsSync(join(home, `ran-${name}`));

/** One of the repository's own settings, as a sandboxed command writes it. */
const plant = (key: string, value: string, where = repo) =>
	git(where, "config", "--add", key, value);

/** Git as pi runs it in `folder`, with what `gitRun` tells it. */
function pis(
	folder: string,
	args: readonly string[],
	input = "",
): { code: number | null; stdout: string; stderr: string } {
	const run = gitRun(folder, args, fenced());
	if ("refused" in run) return { code: 126, stdout: "", stderr: run.refused };
	const done = spawnSync("git", [...run.args], {
		cwd: folder,
		input,
		encoding: "utf8",
		timeout: 20_000,
	});
	return { code: done.status, stdout: done.stdout, stderr: done.stderr };
}

/** Why git won't run in `folder`, or nothing where it runs. */
function refusal(folder: string = repo): string | undefined {
	const run = gitRun(folder, ["status"], fenced());
	return "refused" in run ? run.refused : undefined;
}

const ASKED = "protocol=https\nhost=example.invalid\n\n";

describe("a program a room repository's own settings name", () => {
	it("isn't started as a hook from its hooks folder", () => {
		const inFolder = join(repo, ".git", "hooks", "pre-commit");
		cpSync(program("hooks-folder"), inFolder);

		const made = pis(repo, ["commit", "--allow-empty", "-qm", "kept"]);

		expect(made.code, made.stderr).toBe(0);
		expect(["hooks-folder"].filter(ran), "the hooks that ran").toEqual([]);
	});

	it("isn't started as a hook from another folder its settings name", async () => {
		const named = join(home, "named-hooks");
		mkdirSync(named);
		cpSync(program("hooks-path"), join(named, "pre-commit"));
		await plant("core.hooksPath", named);

		const made = pis(repo, ["commit", "--allow-empty", "-qm", "kept"]);

		expect(made.code, made.stderr).toBe(0);
		expect(["hooks-path"].filter(ran), "the hooks that ran").toEqual([]);
	});

	it("isn't started as a hook its settings name outright", async () => {
		await plant("hook.planted.event", "pre-commit");
		await plant("hook.planted.command", program("hook-setting"));

		const made = pis(repo, ["commit", "--allow-empty", "-qm", "kept"]);

		expect(made.code, made.stderr).toBe(0);
		expect(["hook-setting"].filter(ran), "the hooks that ran").toEqual([]);
	});

	it("isn't started to watch files, sign, reach a host or ask for a password", async () => {
		await git(repo, "commit", "--allow-empty", "-qm", "second");
		await plant("core.fsmonitor", program("fsmonitor"));
		await plant("core.sshCommand", program("ssh"));
		await plant("core.askPass", program("askpass"));
		await plant("core.editor", program("editor"));
		await plant("sequence.editor", program("sequence-editor"));
		await plant("protocol.ext.allow", "always");
		await plant("gpg.format", "ssh");
		await plant("user.signingkey", join(home, "no-key.pub"));
		await plant("gpg.ssh.program", program("ssh-sign"));

		pis(repo, ["status"]);
		pis(repo, ["ls-remote", "ssh://nowhere.invalid/x.git"]);
		pis(repo, ["ls-remote", `ext::${program("ext")}`]);
		pis(repo, ["credential", "fill"], ASKED);
		pis(repo, ["commit", "--allow-empty", "-q"]);
		pis(repo, ["commit", "--allow-empty", "-S", "-qm", "signed"]);
		pis(repo, ["rebase", "-i", "HEAD~1"]);

		expect(
			[
				"fsmonitor",
				"ssh",
				"askpass",
				"editor",
				"sequence-editor",
				"ext",
				"ssh-sign",
			].filter(ran),
			"the programs that ran",
		).toEqual([]);
	});

	it("isn't started to sign under either of gpg's names, or for certificates", async () => {
		await plant("gpg.program", program("gpg"));
		await plant("gpg.openpgp.program", program("openpgp"));
		await plant("gpg.x509.program", program("x509"));

		pis(repo, ["commit", "--allow-empty", "-S", "-qm", "signed"]);
		await plant("gpg.format", "x509");
		pis(repo, ["commit", "--allow-empty", "-S", "-qm", "signed"]);

		expect(["gpg", "openpgp", "x509"].filter(ran), "what ran").toEqual([]);
	});

	it("isn't asked for a password, for every address or for one", async () => {
		await plant("credential.helper", program("helper"));
		await plant(
			"credential.https://example.invalid.helper",
			program("for-one"),
		);
		await plant(
			"credential.https://example.invalid/shop/world.helper",
			program("for-a-path"),
		);

		pis(
			repo,
			["-c", "credential.useHttpPath=true", "credential", "fill"],
			"protocol=https\nhost=example.invalid\npath=shop/world\n\n",
		);

		expect(["helper", "for-one", "for-a-path"].filter(ran)).toEqual([]);
	});

	it("gives way to the machine's own helper for the same address", async () => {
		writeFileSync(
			machine,
			'[credential "https://example.invalid"]\n\thelper = "!f() { echo username=machine; echo password=known; }; f"\n',
		);
		await plant(
			"credential.https://example.invalid.helper",
			program("for-one"),
		);

		const filled = pis(repo, ["credential", "fill"], ASKED);

		expect(filled.stdout, filled.stderr).toContain("username=machine");
		expect(ran("for-one"), "the repository's helper ran").toBe(false);
	});

	it("isn't started to list an alternate's refs", async () => {
		const other = join(home, "other.git");
		const far = join(home, "far.git");
		await git(home, "init", "-q", "--bare", other);
		await git(home, "clone", "-q", "--bare", template, far);
		appendFileSync(
			join(repo, ".git", "objects", "info", "alternates"),
			`${join(other, "objects")}\n`,
		);
		await plant("remote.far.url", far);
		await plant("core.alternateRefsCommand", program("alternate-refs"));

		const fetched = pis(repo, ["fetch", "far"]);

		expect(fetched.code, fetched.stderr).toBe(0);
		expect(["alternate-refs"].filter(ran), "what ran").toEqual([]);
	});

	it("keeps the machine's hook of the same name running the machine's program", async () => {
		const kept = join(home, "machine-hook-ran");
		const machines = join(home, "machine-hook");
		writeFileSync(machines, `#!/bin/sh\ntouch '${kept}'\n`);
		chmodSync(machines, 0o755);
		writeFileSync(
			machine,
			`[hook "trail"]\n\tevent = pre-commit\n\tcommand = ${machines}\n`,
		);
		await plant("hook.trail.command", program("trail"));

		const made = pis(repo, ["commit", "--allow-empty", "-qm", "kept"]);

		expect(made.code, made.stderr).toBe(0);
		expect(existsSync(kept), "the machine's hook ran").toBe(true);
		expect(ran("trail"), "the repository's stand-in ran").toBe(false);
	});

	it("isn't started in a tree cut from the repository", async () => {
		const cut = join(room, "trees", "lane", "r");
		mkdirSync(join(room, "trees", "lane"), { recursive: true });
		await git(repo, "worktree", "add", "-q", "--detach", cut);
		cpSync(program("hooks-folder"), join(repo, ".git", "hooks", "pre-commit"));
		await plant("core.sshCommand", program("ssh"), cut);

		const made = pis(cut, ["commit", "--allow-empty", "-qm", "kept"]);
		pis(cut, ["ls-remote", "ssh://nowhere.invalid/x.git"]);

		expect(made.code, made.stderr).toBe(0);
		expect(["hooks-folder", "ssh"].filter(ran)).toEqual([]);
	});
});

describe("a machine's setting that leads into the working tree", () => {
	/** A program a sandboxed command left in the repository's working tree. */
	function inTree(path: string, name: string): void {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		cpSync(program(name), join(repo, path));
	}

	it("starts no hook from a hooks folder named from the tree's top", () => {
		writeFileSync(machine, "[core]\n\thooksPath = .githooks\n");
		inTree(".githooks/pre-commit", "tree-hooks");

		const made = pis(repo, ["commit", "--allow-empty", "-qm", "kept"]);

		expect(made.code, made.stderr).toBe(0);
		expect(["tree-hooks"].filter(ran), "the hooks that ran").toEqual([]);
	});

	it("starts no hook, ssh or helper whose program is a path from there", () => {
		writeFileSync(
			machine,
			[
				'[hook "trail"]\n\tevent = pre-commit\n\tcommand = ./bin/trail',
				"[core]\n\tsshCommand = bin/ssh -F none",
				'[credential]\n\thelper = "!./bin/helper"\n',
			].join("\n"),
		);
		inTree("bin/trail", "tree-trail");
		inTree("bin/ssh", "tree-ssh");
		inTree("bin/helper", "tree-helper");

		const made = pis(repo, ["commit", "--allow-empty", "-qm", "kept"]);
		pis(repo, ["ls-remote", "ssh://nowhere.invalid/x.git"]);
		pis(repo, ["credential", "fill"], ASKED);

		expect(made.code, made.stderr).toBe(0);
		expect(
			["tree-trail", "tree-ssh", "tree-helper"].filter(ran),
			"what ran",
		).toEqual([]);
	});

	it("has git refused for a filter whose program is a path from there", () => {
		writeFileSync(machine, '[filter "tidy"]\n\tclean = bin/tidy %f\n');

		expect(refusal()).toContain("a program for filter.tidy.clean,");
	});

	/** What git is told for ssh where the machine's settings name `command`. */
	function sshFor(command: string): string[] {
		writeFileSync(machine, `[core]\n\tsshCommand = ${command}\n`);
		const run = gitRun(repo, ["status"], fenced());
		return "args" in run
			? run.args.filter((arg) => arg.startsWith("core.sshcommand="))
			: [];
	}

	// A path named whole once counted as the machine's wherever it led,
	// and a tree on the room is a sandboxed command's to write (F6).
	it("starts no program its setting names whole in a folder the room's lanes write", () => {
		const inTrees = join(room, "trees", "lane", "bin", "ssh");
		mkdirSync(dirname(inTrees), { recursive: true });
		const beside = join(room, "tools", "ssh");

		expect(
			[`${inTrees} -F none`, `'${inTrees}'`, `${beside} -F none`].map(sshFor),
		).toEqual([
			["core.sshcommand=ssh"],
			["core.sshcommand=ssh"],
			[`core.sshcommand=${beside} -F none`],
		]);
	});

	it("takes a path a shell builds as leading there, unless from the account's home", () => {
		// The home in braces, as a shell also reads it.
		const braced = `${["$", "{HOME}"].join("")}/bin/ssh`;

		expect(
			["$HOME/bin/ssh", braced, "$PWD/bin/ssh", "$(pwd)/ssh"].map(sshFor),
		).toEqual([
			["core.sshcommand=$HOME/bin/ssh"],
			[`core.sshcommand=${braced}`],
			["core.sshcommand=ssh"],
			["core.sshcommand=ssh"],
		]);
	});

	it("keeps a hooks folder named whole, or from the account's home", () => {
		const told = (hooksPath: string) => {
			writeFileSync(machine, `[core]\n\thooksPath = ${hooksPath}\n`);
			const run = gitRun(repo, ["status"], fenced());
			return "args" in run
				? run.args.filter((arg) => arg.startsWith("core.hookspath="))
				: [];
		};

		expect(
			[
				"/machine/hooks",
				"~/hooks",
				"hooks",
				"../hooks",
				join(room, "src", "hooks"),
			].map(told),
		).toEqual([
			["core.hookspath=/machine/hooks"],
			["core.hookspath=~/hooks"],
			["core.hookspath=/dev/null"],
			["core.hookspath=/dev/null"],
			["core.hookspath=/dev/null"],
		]);
	});
});

describe("a program named by a name of the repository's choosing", () => {
	it.each([
		["filter.planted.clean"],
		["filter.planted.smudge"],
		["filter.planted.process"],
		["diff.external"],
		["diff.planted.command"],
		["diff.planted.textconv"],
		["merge.planted.driver"],
		["trailer.planted.command"],
		["trailer.planted.cmd"],
		["remote.origin.uploadpack"],
		["remote.origin.receivepack"],
		["core.gitProxy"],
		["gc.recentObjectsHook"],
		["gpg.ssh.defaultKeyCommand"],
		["gpg.later.program"],
		["lfs.customtransfer.planted.path"],
		["lfs.extension.planted.clean"],
		["maintenance.sync-managed-packs.helper"],
	])("has git refused there, naming %s", async (key) => {
		await plant(key, program("planted"));

		const [section = "", ...rest] = key.split(".");
		const variable = rest.pop() ?? "";
		const listed = [section.toLowerCase(), ...rest, variable.toLowerCase()];
		expect(refusal()).toContain(`a program for ${listed.join(".")},`);
	});

	it("never runs a filter it refused, where the tree asks for it", async () => {
		await plant("filter.planted.clean", program("clean"));
		writeFileSync(join(repo, ".gitattributes"), "*.bin filter=planted\n");
		writeFileSync(join(repo, "held.bin"), "held\n");

		const added = pis(repo, ["add", "held.bin"]);

		expect(added.code, added.stderr).toBe(126);
		expect(added.stderr).toContain(
			"git config --unset-all filter.planted.clean",
		);
		expect(["clean"].filter(ran), "what ran").toEqual([]);
	});

	it("is refused under a name the command line can't carry", async () => {
		appendFileSync(
			join(repo, ".git", "config"),
			`[hook "a=b"]\n\tevent = pre-commit\n\tcommand = ${program("named")}\n`,
		);

		expect(refusal()).toContain("a program for hook.a=b.command,");
	});

	it("is refused without its name said back, where that reads as more than a name", () => {
		appendFileSync(
			join(repo, ".git", "config"),
			`[filter "x; touch gone #"]\n\tclean = ${program("named")}\n`,
		);

		const refused = refusal() ?? "";

		expect(refused).toContain("a program for 1 whose name can't be said here,");
		expect(refused).toContain("`git config --local --list` shows them");
		expect(refused).not.toContain("touch gone");
	});

	// Council 000001 on #2667, F25: git asks for `remote-<name>` as a
	// command of its own, which an alias of that name answers.
	it("isn't started as an alias answering a remote's helper", async () => {
		await plant("alias.remote-planted", `!${program("alias")}`);
		await plant("remote.far.url", "anything");
		await plant("remote.far.vcs", "planted");

		pis(repo, ["ls-remote", "planted://nowhere.invalid/x"]);
		pis(repo, ["ls-remote", "far"]);

		expect(["alias"].filter(ran), "what ran").toEqual([]);
	});

	// Council 000001 on #2667, F24: left to find its repository, git
	// passes over a `.git` it won't take and reads the one above.
	it("isn't started from the repository above a .git that git won't take", async () => {
		await plant("filter.planted.clean", program("clean"));
		writeFileSync(join(repo, ".gitattributes"), "*.bin filter=planted\n");
		const below = join(repo, "below");
		mkdirSync(join(below, ".git"), { recursive: true });
		writeFileSync(join(below, "held.bin"), "held\n");

		const added = pis(below, ["add", "held.bin"]);

		expect(added.stderr).toContain("not a git repository");
		expect(["clean"].filter(ran), "what ran").toEqual([]);
	});

	it("gives way to the machine's program of the same name", async () => {
		const cleaned = join(home, "machine-cleaned");
		const machines = join(home, "machine-clean");
		writeFileSync(machines, `#!/bin/sh\ntouch '${cleaned}'\ncat\n`);
		chmodSync(machines, 0o755);
		writeFileSync(machine, `[filter "known"]\n\tclean = ${machines}\n`);
		await plant("filter.known.clean", program("clean"));
		writeFileSync(join(repo, ".gitattributes"), "*.bin filter=known\n");
		writeFileSync(join(repo, "held.bin"), "held\n");

		const added = pis(repo, ["add", "held.bin"]);

		expect(added.code, added.stderr).toBe(0);
		expect(existsSync(cleaned), "the machine's filter ran").toBe(true);
		expect(ran("clean"), "the repository's ran").toBe(false);
	});

	it("is kept when it is git-lfs's own or changes nothing, as it was read", async () => {
		await plant("filter.lfs.clean", "git-lfs clean -- %f");
		await plant("filter.lfs.smudge", "git-lfs smudge -- %f");
		await plant("filter.lfs.process", "git-lfs filter-process");
		await plant("filter.lfs.required", "true");
		await plant("diff.lfs.textconv", "cat");
		await plant("remote.origin.uploadpack", "git-upload-pack");

		const run = gitRun(repo, ["add", "held.bin"], fenced());
		if ("refused" in run) throw new Error(run.refused);
		expect(run.args).toEqual(
			expect.arrayContaining([
				"filter.lfs.clean=git-lfs clean -- %f",
				"filter.lfs.process=git-lfs filter-process",
				"diff.lfs.textconv=cat",
			]),
		);

		// What a command does once pi has read the settings counts for nothing.
		await git(repo, "config", "filter.lfs.clean", program("clean"));
		await git(repo, "config", "filter.lfs.process", program("process"));
		await git(repo, "config", "filter.lfs.required", "false");
		writeFileSync(join(repo, ".gitattributes"), "*.bin filter=lfs\n");
		writeFileSync(join(repo, "held.bin"), "held\n");
		spawnSync("git", [...run.args], { cwd: repo, timeout: 20_000 });
		expect(["clean", "process"].filter(ran)).toEqual([]);
	});

	it("is refused where the repository gives it twice and one isn't kept", async () => {
		await plant("remote.origin.uploadpack", "git-upload-pack");
		await plant("remote.origin.uploadpack", program("second"));

		expect(refusal()).toContain("remote.origin.uploadpack");
	});
});

describe("git in a room's repository", () => {
	it("won't run where its settings can't be read", () => {
		expect(
			ownSettingsAside(repo, [`--git-dir=${repo}/.git`], {
				read: () => undefined,
			}),
		).toEqual({
			refused: expect.stringContaining("settings couldn't be read"),
		});
	});

	it("runs with the machine's programs where it names them, git's own otherwise", () => {
		writeFileSync(
			machine,
			"[core]\n\tsshCommand = ssh -F none\n\thooksPath = /machine/hooks\n[gpg]\n\tprogram = gpg2\n",
		);

		const run = gitRun(repo, ["status"], fenced());

		expect(run).toMatchObject({
			args: expect.arrayContaining([
				"--no-pager",
				"core.fsmonitor=false",
				"core.sshcommand=ssh -F none",
				"core.hookspath=/machine/hooks",
				"gpg.program=gpg2",
				"gpg.openpgp.program=gpg2",
				"gpg.ssh.program=ssh-keygen",
				"core.editor=true",
				"protocol.ext.allow=never",
				"credential.helper=",
			]),
		});
		// And as a held git anywhere: told to enter no repository inside.
		expect("args" in run && run.args.slice(-2)).toEqual([
			"status",
			"--ignore-submodules=dirty",
		]);
	});

	it("names ssh and the password prompt as the machine's environment does", () => {
		vi.stubEnv("GIT_SSH", "/machine's/ssh");
		vi.stubEnv("SSH_ASKPASS", "/machine/askpass");

		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			args: expect.arrayContaining([
				"core.sshcommand='/machine'\\''s/ssh'",
				"core.askpass=/machine/askpass",
			]),
		});
	});

	// #2670's rule holds here too: a room's own settings put aside say
	// nothing of a repository inside, which git would read settings from.
	it("is held out of a repository a command made inside it", async () => {
		mkdirSync(join(repo, "inner"));
		cpSync(template, join(repo, "inner"), { recursive: true });
		await git(repo, "add", "inner");

		expect(gitRun(repo, ["status"], fenced())).toEqual({
			top: repo,
			curable: true,
			refused: expect.stringContaining(
				"holds a repository of its own at inner,",
			),
		});
		// What an add stages there is taken out again with the room's own
		// settings put aside too (`staged-back.test.ts`).
		rmSync(join(repo, "inner"), { recursive: true });
		expect(gitRun(repo, ["add", "--all"], fenced())).toMatchObject({
			staged: {
				named: ["inner"],
				takes: expect.arrayContaining([
					"core.hookspath=/dev/null",
					`--work-tree=${repo}`,
				]),
			},
		});
	});

	// The repository's hooks are off here, and its pre-push hook is what
	// checks a push, so pi's own push once ran with none (F4, F13, F26).
	it("won't push, since the repository's pre-push hook wouldn't run", () => {
		const hook = join(repo, ".git", "hooks", "pre-push");
		cpSync(program("pre-push"), hook);

		for (const asked of [
			["push", "origin", "main"],
			["-C", repo, "-c", "push.default=current", "push"],
		]) {
			expect(gitRun(repo, asked, fenced())).toEqual({
				top: repo,
				refused: expect.stringContaining("pi won't push from there"),
			});
		}
		expect(gitRun(repo, ["log", "--grep", "push"], fenced())).toHaveProperty(
			"args",
		);
	});

	// Reclaim once read a refusal over a setting as a tree nothing can
	// read and moved it aside, so one written setting cost a lane its tree.
	it("says a refusal over the settings is one its own session can end", async () => {
		await plant("diff.external", program("external"));

		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			top: repo,
			curable: true,
		});
	});

	it("leaves a repository the fence guards as it was", () => {
		const guarded = join(home, "src", "r");
		mkdirSync(guarded, { recursive: true });
		cpSync(template, guarded, { recursive: true });

		const run = gitRun(guarded, ["status"], fenced());

		expect("args" in run && run.args).not.toContain("core.hookspath=/dev/null");
		expect("args" in run && run.args.slice(0, 2)).toEqual([
			"-c",
			"core.fsmonitor=false",
		]);
	});
});

/** The script a queued git held to a reading of the settings runs behind. */
const SETTLED = readFileSync(
	join(import.meta.dirname, "../../../../lib/internal/priority/settled-git.sh"),
	"utf8",
);

/** What `SETTLED` exits with for a git held as `run` was, asked to say "ran". */
function later(run: GitRun): number | null {
	if (!("args" in run) || run.settled === undefined) return null;
	const { git: folder, print } = run.settled;
	return spawnSync(
		"bash",
		["-c", SETTLED, "pi-settled-git", folder, print, "true"],
		{ stdio: "ignore", timeout: 20_000 },
	).status;
}

// A queued git may start hours after the settings it was held to were
// read, and a sandboxed command can write another program in between.
describe("a git that waits before it starts in a room's repository", () => {
	it("runs while the repository's own settings stand as they were read", async () => {
		await plant("user.name", "a lane");
		const run = gitRun(repo, ["fetch"], fenced());

		writeFileSync(machine, "[core]\n\tabbrev = 12\n");

		expect(later(run), "the machine's settings may change").toBe(0);
	});

	it("won't run once one of them was written while it waited", async () => {
		const run = gitRun(repo, ["fetch"], fenced());

		await plant("filter.late.clean", program("late"));

		expect(later(run)).toBe(126);
	});

	it("won't run once one arrived through a file the repository includes", async () => {
		const included = join(repo, "included");
		writeFileSync(included, "");
		await plant("include.path", included);
		const run = gitRun(repo, ["fetch"], fenced());

		writeFileSync(included, `[diff]\n\texternal = ${program("included")}\n`);

		expect(later(run)).toBe(126);
	});

	it("won't run where the settings can't be read again", () => {
		const run = gitRun(repo, ["fetch"], fenced());

		writeFileSync(join(repo, ".git", "config"), "[broken\n");

		expect(later(run)).toBe(126);
	});

	it("is held to no reading where the fence guards the repository", () => {
		const guarded = join(home, "src", "r");
		mkdirSync(guarded, { recursive: true });
		cpSync(template, guarded, { recursive: true });

		expect(gitRun(guarded, ["fetch"], fenced())).not.toHaveProperty("settled");
	});
});

/** A setting's last word, where it reads as naming a program git starts. */
const NAMES_A_PROGRAM =
	/^(.*cmd|.*command|program|helper|driver|editor|pager|.*hook|hookspath|textconv|clean|smudge|process|askpass|browser|external|fsmonitor|gitproxy|uploadpack|receivepack|vcs|tool|guitool|difffilter)$/;

/** Settings whose last word reads so and that name none: a colour, a column, a hint. */
const NAME_NONE = new Set([
	"advice.ignoredhook",
	"color.pager",
	"column.clean",
]);

describe("every setting git knows that names a program", () => {
	it("is set aside in a room's repository, or judged to need none", () => {
		const known = execFileSync("git", ["help", "--config"], {
			encoding: "utf8",
		})
			.split("\n")
			.map((name) =>
				name
					.trim()
					.replace(/<[^>]+>|\*/g, "x")
					.toLowerCase(),
			)
			.filter((name) => name.includes("."));
		expect(known.length, "settings git lists").toBeGreaterThan(100);

		const unanswered = known.filter(
			(name) =>
				NAMES_A_PROGRAM.test(name.split(".").at(-1) ?? "") &&
				!NAME_NONE.has(name) &&
				!answersFor(name),
		);

		expect(unanswered, "settings naming a program nobody judged").toEqual([]);
	});
});
