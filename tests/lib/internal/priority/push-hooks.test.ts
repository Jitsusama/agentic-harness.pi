import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	runsLfs,
	withoutOurs,
} from "../../../../lib/internal/priority/push-hooks.mjs";
import {
	placePushHooks,
	pushesFolder,
	pushesLine,
	pushHook,
} from "../../../../lib/internal/priority/pushes.ts";
// Imported only to be named, so `--changed` runs this file when the
// dispatcher beside it changes alone; it runs it from its path below.
import "./world-pre-push.sh";

/**
 * A git of its own: no person's config, so nothing signs or hooks, and
 * none of the git variables of whatever launched the run (a hook's
 * GIT_DIR, a walk's GIT_CONFIG_COUNT or GIT_CONFIG_PARAMETERS), which
 * steered every case on a lender (2QZBX9, 17 November); none of the
 * hook's own PI_PUSH_ variables; and none of what makes bash read a
 * file before its line runs. Read per call, so a case can set the
 * launcher's variables and see them dropped.
 */
const LAUNCHERS = /^(GIT_|PI_PUSH_)/;
const BASH_STARTUP = new Set([
	"BASH_ENV",
	"ENV",
	"SHELLOPTS",
	"BASHOPTS",
	"SSH_CLIENT",
	"SSH_CONNECTION",
	"SSH2_CLIENT",
]);
const gitEnv = (): NodeJS.ProcessEnv => ({
	...Object.fromEntries(
		Object.entries(process.env).filter(
			([name]) => !LAUNCHERS.test(name) && !BASH_STARTUP.has(name),
		),
	),
	HOME: root,
	XDG_CONFIG_HOME: join(root, "config"),
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "t",
	GIT_AUTHOR_EMAIL: "t@example.com",
	GIT_COMMITTER_NAME: "t",
	GIT_COMMITTER_EMAIL: "t@example.com",
});

// World's pre-push, as it runs each hook in pre-push.d in order.
const DISPATCHER = new URL("./world-pre-push.sh", import.meta.url);

let root: string;
let queue: string;
let work: string;
let mark: string;

const git = (...args: string[]) =>
	execFileSync("git", ["-C", work, ...args], {
		encoding: "utf8",
		// What the hooks run in setting up is marked apart from the push's.
		env: { ...gitEnv(), MARK: join(root, "setup") },
		input: "",
	}).trim();

const hookFile = (path: string, body: string) => {
	writeFileSync(path, `#!/bin/sh\n${body}\n`);
	chmodSync(path, 0o755);
};

const commit = (path: string, text: string) => {
	writeFileSync(join(work, path), text);
	git("add", path);
	git("commit", "-q", "-m", path);
};

/** Runs `script` in a shell set up as a pushing walk's is. */
const pushing = (script: string, env: Record<string, string> = {}) => {
	const line = pushesLine(queue);
	if (line === undefined) throw new Error("the queue's folder can't be quoted");
	// No socket on stdin: bash given one sources the system's bashrc,
	// which on NixOS sets PATH again.
	return spawnSync("bash", ["-c", `${line}\n${script}`], {
		cwd: work,
		encoding: "utf8",
		stdio: ["ignore", "pipe", "pipe"],
		env: { ...gitEnv(), MARK: mark, ...env },
		timeout: 60_000,
	});
};

const ran = () => {
	try {
		return readFileSync(mark, "utf8").trim().split("\n");
	} catch {
		return [];
	}
};

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "push-hooks-"));
	queue = join(root, "jobs");
	work = join(root, "work");
	mark = join(root, "ran");
	const remote = join(root, "remote.git");
	execFileSync("git", ["init", "-q", "--bare", remote], { env: gitEnv() });
	execFileSync("git", ["init", "-q", "-b", "main", work], { env: gitEnv() });
	git("remote", "add", "origin", remote);
	commit(".gitattributes", "*.bin filter=lfs diff=lfs merge=lfs -text\n");
	git("push", "-q", "origin", "main");
	const hooks = join(work, ".git", "hooks");
	mkdirSync(join(hooks, "pre-push.d"), { recursive: true });
	copyFileSync(DISPATCHER, join(hooks, "pre-push"));
	chmodSync(join(hooks, "pre-push"), 0o755);
	hookFile(
		join(hooks, "pre-push.d", "001-lfs"),
		'cat > /dev/null; echo lfs >> "$MARK"; exit 0 # git lfs pre-push "$@"',
	);
	hookFile(
		join(hooks, "pre-push.d", "011-other"),
		'read -r ref rest; echo "other $(git config --get core.hooksPath || echo unset) $ref" >> "$MARK"',
	);
	hookFile(join(hooks, "post-commit"), 'echo post-commit >> "$MARK"');
	expect(
		placePushHooks(queue),
		`every push hook is placed in ${queue} to run`,
	).toBe(true);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("a push of one existing branch", () => {
	it("keeps its git and bash from the variables of whatever launched the run", () => {
		vi.stubEnv("GIT_DIR", join(root, "elsewhere.git"));
		vi.stubEnv("GIT_CONFIG_PARAMETERS", "'core.hooksPath'='/nonexistent'");
		vi.stubEnv("GIT_CONFIG_COUNT", "1");
		vi.stubEnv("GIT_CONFIG_KEY_0", "core.hooksPath");
		vi.stubEnv("GIT_CONFIG_VALUE_0", "/nonexistent");
		vi.stubEnv("PI_PUSH_SKIPS_STALE_CUTOFF", "1");
		const startup = join(root, "startup.sh");
		writeFileSync(startup, 'echo startup >> "$MARK"\n');
		vi.stubEnv("BASH_ENV", startup);
		try {
			commit("notes.txt", "plain\n");
			const push = pushing("git push -q origin main");
			expect(push.status, push.stderr).toBe(0);
			expect(ran()).toEqual(["other unset refs/heads/main"]);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("leaves out the LFS hook when its commits hold no LFS file, and runs the rest", () => {
		commit("notes.txt", "plain\n");
		commit("more.txt", "plain too\n");
		const push = pushing("git push -q origin main");
		expect(push.status).toBe(0);
		expect(ran()).toEqual(["other unset refs/heads/main"]);
		expect(push.stderr).toContain(
			"left out the LFS scan, since its 2 changed paths",
		);
	});

	it("runs the LFS hook when a commit touches a path LFS filters", () => {
		commit("weights.bin", "binary\n");
		expect(pushing("git push -q origin main").status).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset refs/heads/main"]);
	});

	it("runs the LFS hook when a commit adds a pointer where nothing filters", () => {
		commit(
			"pointer.txt",
			"version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 1\n",
		);
		expect(pushing("git push -q origin main").status).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset refs/heads/main"]);
	});

	it("runs the LFS hook when a commit changes what LFS filters", () => {
		commit(".gitattributes", "");
		expect(pushing("git push -q origin main").status).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset refs/heads/main"]);
	});

	it("fails as the repository's own pre-push would when another hook refuses", () => {
		hookFile(
			join(work, ".git", "hooks", "pre-push.d", "012-refuses"),
			"exit 3",
		);
		commit("notes.txt", "plain\n");
		expect(pushing("git push -q origin main").status).not.toBe(0);
		expect(git("ls-remote", "origin", "main")).not.toContain(
			git("rev-parse", "HEAD"),
		);
	});
});

describe("a push stacked on a parent feature branch", () => {
	// World's stale-cutoff hook measures every branch against main, and
	// says to push past it with --no-verify, which skips the rest too.
	const staleCutoff = () =>
		hookFile(
			join(
				work,
				".git",
				"hooks",
				"pre-push.d",
				"012-dev-world-hook-stale-cutoff",
			),
			'cat > /dev/null; echo stale >> "$MARK"; exit 1',
		);
	const skipping = { PI_PUSH_SKIPS_STALE_CUTOFF: "1" };

	it("passes when the stale-cutoff check alone refuses and the push asks to leave it out", () => {
		staleCutoff();
		commit("weights.bin", "binary\n");

		const push = pushing("git push -q origin main", skipping);

		expect(push.status, push.stderr).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset refs/heads/main"]);
		expect(push.stderr).toContain(
			"left out the stale-cutoff check, as PI_PUSH_SKIPS_STALE_CUTOFF asked",
		);
	});

	it("is refused by the stale-cutoff check when the push doesn't ask", () => {
		staleCutoff();
		commit("notes.txt", "plain\n");

		const push = pushing("git push -q origin main");

		expect(push.status, "the stale-cutoff check refuses").not.toBe(0);
		expect(ran()).toContain("stale");
	});

	it("stays refused when the LFS hook or the ancestry hook refuses", () => {
		staleCutoff();
		const hooks = join(work, ".git", "hooks", "pre-push.d");
		commit("weights.bin", "binary\n");
		hookFile(
			join(hooks, "001-lfs"),
			"cat > /dev/null; exit 2 # git lfs pre-push",
		);
		const lfs = pushing("git push -q origin main", skipping).status !== 0;
		hookFile(
			join(hooks, "001-lfs"),
			"cat > /dev/null; exit 0 # git lfs pre-push",
		);
		hookFile(join(hooks, "011-other"), "cat > /dev/null; exit 3");
		const ancestry = pushing("git push -q origin main", skipping).status !== 0;

		expect({ lfs, ancestry }, "each refusal stands").toEqual({
			lfs: true,
			ancestry: true,
		});
		expect(git("ls-remote", "origin", "main")).not.toContain(
			git("rev-parse", "HEAD"),
		);
	});
});

describe("the hooks of two harness versions on one machine", () => {
	it("are kept apart, so each session's pushes run its own version's script", () => {
		// 03:00 on 9 November: a session on an older harness rewrote the one
		// shared folder, and newer sessions' pushes ran its script, which
		// knew no stale-cutoff opt-out (91DWO8 [1f3c08c4]).
		const older = "/versions/older/lib/internal/priority/push-hooks.mjs";
		const newer = "/versions/newer/lib/internal/priority/push-hooks.mjs";

		placePushHooks(queue, newer);
		placePushHooks(queue, older);

		const prePush = (script: string) =>
			readFileSync(join(pushesFolder(queue, script), "pre-push"), "utf8");
		expect(prePush(newer)).toContain(newer);
		expect(prePush(older)).toContain(older);
		expect(pushesLine(queue, newer)).toContain(pushesFolder(queue, newer));
		expect(pushesFolder(queue, newer)).not.toBe(pushesFolder(queue, older));
	});
});

describe("a push of a new branch", () => {
	it("leaves out the LFS hook when what the remote lacks holds no LFS file", () => {
		commit("notes.txt", "plain\n");
		const push = pushing("git push -q origin main:topic");
		expect(push.status).toBe(0);
		expect(ran()).toEqual(["other unset refs/heads/main"]);
		expect(push.stderr).toContain("since its 1 changed paths");
	});

	it("runs the LFS hook when what the remote lacks touches a path LFS filters", () => {
		commit("weights.bin", "binary\n");
		expect(pushing("git push -q origin main:topic").status).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset refs/heads/main"]);
	});
});

describe("a push from HEAD", () => {
	it("leaves out the LFS hook when its commits hold no LFS file", () => {
		commit("notes.txt", "plain\n");
		const push = pushing("git push -q origin HEAD:refs/heads/topic");
		expect(push.status).toBe(0);
		expect(ran()).toEqual(["other unset HEAD"]);
		expect(push.stderr).toContain("since its 1 changed paths");
	});
});

describe("a push of several branches", () => {
	it("leaves out the LFS hook when none of their commits holds an LFS file", () => {
		git("checkout", "-q", "-b", "topic");
		commit("notes.txt", "plain\n");
		git("checkout", "-q", "main");
		commit("more.txt", "plain too\n");
		const push = pushing("git push -q origin main topic");
		expect(push.status).toBe(0);
		expect(ran()).toEqual(["other unset refs/heads/main"]);
		expect(push.stderr).toContain("since its 2 changed paths");
	});

	it("runs the LFS hook when one branch's commits touch a path LFS filters", () => {
		git("checkout", "-q", "-b", "topic");
		commit("weights.bin", "binary\n");
		git("checkout", "-q", "main");
		commit("notes.txt", "plain\n");
		expect(pushing("git push -q origin main topic").status).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset refs/heads/main"]);
	});
});

describe("a push of a branch rebased onto a newer main", () => {
	it("counts only its own commits, not main's it was rebased past", () => {
		git("checkout", "-q", "-b", "topic");
		commit("notes.txt", "plain\n");
		git("push", "-q", "origin", "topic");
		git("checkout", "-q", "main");
		commit("weights.bin", "binary\n");
		git("push", "-q", "origin", "main");
		git("checkout", "-q", "topic");
		git("rebase", "-q", "main");
		const push = pushing("git push -q --force-with-lease origin topic");
		expect(push.status).toBe(0);
		expect(ran()).toEqual(["other unset refs/heads/topic"]);
		expect(push.stderr).toContain("since its 1 changed paths");
	});
});

describe("a push replacing a branch on a remote main isn't fetched from", () => {
	// World pushes to one remote and fetches main from another, so a
	// rebased branch's range holds every commit of main it was rebased
	// past, and an LFS file among them.
	const rebasedOntoMainElsewhere = () => {
		const delta = join(root, "delta.git");
		execFileSync("git", ["init", "-q", "--bare", delta], { env: gitEnv() });
		git("remote", "add", "delta", delta);
		git("checkout", "-q", "-b", "topic");
		commit("notes.txt", "plain\n");
		git("push", "-q", "delta", "topic");
		git("checkout", "-q", "main");
		commit("weights.bin", "binary\n");
		git("push", "-q", "origin", "main");
		git("checkout", "-q", "topic");
		git("rebase", "-q", "main");
	};

	/** A folder holding a stand-in git-lfs, whose `version` exits `version`. */
	const lfsStandIn = (version: number) => {
		const bin = join(root, "bin");
		mkdirSync(bin, { recursive: true });
		hookFile(
			join(bin, "git-lfs"),
			`case "$1" in version) exit ${version};; pre-push) cat > /dev/null; echo "stock $2" >> "$MARK";; esac`,
		);
		return { PATH: `${bin}:${process.env.PATH ?? ""}` };
	};

	it("runs git-lfs's own pre-push in place of the LFS hook", () => {
		rebasedOntoMainElsewhere();
		const push = pushing("git push -q --force delta topic", lfsStandIn(0));
		expect(push.status, push.stderr).toBe(0);
		expect(ran(), "the stock pre-push ran first, then the rest").toEqual([
			"stock delta",
			"other unset refs/heads/topic",
		]);
		expect(push.stderr).toContain("ran git-lfs's own pre-push");
	});

	it("runs the repository's own pre-push whole without a git-lfs", () => {
		rebasedOntoMainElsewhere();
		const push = pushing("git push -q --force delta topic", lfsStandIn(1));
		expect(push.status, push.stderr).toBe(0);
		expect(ran(), "World's own LFS hook ran").toEqual([
			"lfs",
			"other unset refs/heads/topic",
		]);
	});

	it("leaves a push that only adds to a branch to the LFS hook", () => {
		rebasedOntoMainElsewhere();
		git("push", "-q", "--force", "delta", "topic");
		commit("more.bin", "binary too\n");
		const push = pushing("git push -q delta topic", lfsStandIn(0));
		expect(push.status, push.stderr).toBe(0);
		expect(ran(), "World's own LFS hook ran").toEqual([
			"lfs",
			"other unset refs/heads/topic",
		]);
	});
});

describe("any other push", () => {
	it("runs the repository's own pre-push whole for a deletion", () => {
		git("push", "-q", "origin", "main:topic");
		expect(pushing("git push -q origin :topic").status).toBe(0);
		expect(ran()).toEqual(["lfs", "other unset (delete)"]);
	});
});

describe("every other hook", () => {
	it("runs the repository's own, and the person's settings stay as they were", () => {
		const commitAndPush = pushing(
			'echo x > a.txt && git add a.txt && git commit -q -m a && echo "kept $(git config --get user.kept)" >> "$MARK" && git push -q origin main',
			{
				GIT_CONFIG_COUNT: "1",
				GIT_CONFIG_KEY_0: "user.kept",
				GIT_CONFIG_VALUE_0: "yes",
			},
		);
		expect(commitAndPush.status).toBe(0);
		expect(ran()).toEqual([
			"post-commit",
			"kept yes",
			"other unset refs/heads/main",
		]);
	});

	it("runs the repository's own as it is when the script is gone", () => {
		const wrapper = pushHook(
			"post-commit",
			process.execPath,
			join(root, "gone.mjs"),
		);
		if (wrapper === undefined) throw new Error("the paths can't be quoted");
		writeFileSync(join(queue, "pushes", "post-commit"), wrapper);
		const committing = pushing(
			"echo x > a.txt && git add a.txt && git commit -q -m a",
		);
		expect(committing.status).toBe(0);
		expect(ran()).toEqual(["post-commit"]);
	});
});

describe("withoutOurs", () => {
	it("takes off only the setting added last", () => {
		expect(
			withoutOurs({
				PI_PUSH_HOOKS_PRIOR: "1",
				GIT_CONFIG_COUNT: "2",
				GIT_CONFIG_KEY_0: "user.kept",
				GIT_CONFIG_VALUE_0: "yes",
				GIT_CONFIG_KEY_1: "core.hooksPath",
				GIT_CONFIG_VALUE_1: "/q/pushes",
			}),
		).toEqual({
			GIT_CONFIG_COUNT: "1",
			GIT_CONFIG_KEY_0: "user.kept",
			GIT_CONFIG_VALUE_0: "yes",
		});
	});

	it("leaves no count when there was none", () => {
		expect(
			withoutOurs({
				PI_PUSH_HOOKS_PRIOR: "0",
				GIT_CONFIG_COUNT: "1",
				GIT_CONFIG_KEY_0: "core.hooksPath",
				GIT_CONFIG_VALUE_0: "/q/pushes",
			}),
		).toEqual({});
	});
});

describe("a hook that hands the push to git-lfs", () => {
	const WORDS = 'git lfs pre-push "$@"';
	const written = (name: string, holds: string | Buffer) => {
		const path = join(root, name);
		writeFileSync(path, holds);
		chmodSync(path, 0o755);
		return path;
	};

	it("is a script that runs git-lfs's pre-push, reached through a link too", () => {
		const script = written("lfs-hook", `#!/bin/sh\n${WORDS}\n`);
		const link = join(root, "lfs-link");
		symlinkSync(script, link);

		expect(runsLfs(script), "the script").toBe(true);
		expect(runsLfs(link), "a link to it").toBe(true);
	});

	// A push gate built as a program held the words in an error message,
	// and was left out of nearly every push as if it were the LFS scan.
	it("is no program that only holds those words", () => {
		const elf = Buffer.concat([
			Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0]),
			Buffer.from(`error: ${WORDS} failed\n`),
		]);

		expect(runsLfs(written("gate", elf)), "a program").toBe(false);
	});

	it("is no file that opens as a script and holds a NUL", () => {
		const mixed = Buffer.concat([
			Buffer.from("#!/bin/sh\nexit 0\n"),
			Buffer.from([0]),
			Buffer.from(WORDS),
		]);

		expect(runsLfs(written("mixed", mixed)), "a NUL in it").toBe(false);
	});

	it("is no file without a script's opening line", () => {
		expect(runsLfs(written("bare", `${WORDS}\n`)), "no #! line").toBe(false);
	});

	it("is read to a bound, so words past it are not looked for", () => {
		const padding = `# ${"x".repeat(98)}\n`.repeat(700);
		const long = `#!/bin/sh\n${padding}${WORDS}\n`;

		expect(runsLfs(written("long", long)), "past 64 KiB").toBe(false);
	});

	it("is nothing that can't be read as a file", () => {
		expect(runsLfs(root), "a folder").toBe(false);
		expect(runsLfs(join(root, "absent")), "a missing file").toBe(false);
	});

	it("runs a hook that only holds the words on a push that spares the scan", () => {
		const gate = join(work, ".git", "hooks", "pre-push.d", "005-gate");
		writeFileSync(
			gate,
			Buffer.concat([
				Buffer.from(
					'#!/bin/sh\ncat > /dev/null; echo gate >> "$MARK"; exit 0\n',
				),
				Buffer.from([0]),
				Buffer.from(`error: ${WORDS} failed\n`),
			]),
		);
		chmodSync(gate, 0o755);
		commit("notes.txt", "plain\n");

		const push = pushing("git push -q origin main");

		expect(push.status, push.stderr).toBe(0);
		expect(ran()).toEqual(["gate", "other unset refs/heads/main"]);
	});
});
