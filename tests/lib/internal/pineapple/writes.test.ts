/**
 * Which of a session's calls are writes a safe-word stop can hold, and
 * what each is a write to.
 *
 * Long because each case is one more form of a command line the guard
 * reads in one walk, and the cases share its fixtures (a checkout, its
 * trees, a git whose settings each case sets): a stop holds only the
 * pushes every form of the line is read alike for.
 */
import { describe, expect, it } from "vitest";
import {
	changeOf,
	type GitFacts,
	isPush,
	pushedBranch,
	pushRemote,
	repoOfPushUrls,
	repoOfUrl,
	settle,
	writeInTool,
	writesInBash,
} from "../../../../lib/internal/pineapple/writes.ts";

const HERE = "/work/shop";
const TREES = "/trees";

describe("writesInBash", () => {
	it("sees no write in reads, builds and commits", () => {
		for (const command of [
			"git status && git log --oneline",
			"git commit -m 'fix: it'",
			"gh pr view 12",
			"gh pr checks 12",
			"dt pr diff 12",
			"gh api repos/example/shop/pulls/12",
			"nix build .#checks",
			"echo git push",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([]);
		}
	});

	it("reads a push's remote and branch, and where it runs", () => {
		// A lone branch is pushed wherever git maps it, which settle finds.
		expect(writesInBash("cd /other && git push origin fix-it", HERE)).toEqual([
			{
				action: "git push",
				kind: "change",
				dir: "/other",
				remote: "origin",
				source: "fix-it",
			},
		]);
		expect(
			writesInBash("git -C sub push -u origin HEAD:refs/heads/x", HERE),
		).toEqual([
			{
				action: "git push",
				kind: "change",
				dir: "/work/shop/sub",
				remote: "origin",
				branch: "x",
			},
		]);
		expect(writesInBash("git push", HERE)).toEqual([
			{ action: "git push", kind: "change", dir: HERE, unnamed: "bare" },
		]);
		expect(
			writesInBash("git push https://github.com/Example/Shop.git +b", HERE),
		).toEqual([
			{
				action: "git push",
				kind: "change",
				dir: HERE,
				repo: "example/shop",
				source: "b",
			},
		]);
	});

	it("reads a remote with a slash but no colon as one git names", () => {
		// A remote may be named so, and git looks the name up before it
		// reads the word as a path, which settle asks it about.
		for (const remote of ["me/x", "../shop.git", "/srv/example/shop.git"]) {
			expect(writesInBash(`git push ${remote} main`, HERE), remote).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote,
					source: "main",
				},
			]);
		}
	});

	it("reads a push naming several branches as a write to each", () => {
		const branches = (command: string) =>
			writesInBash(command, HERE).map((write) => write.branch ?? write.source);
		expect(branches("git push origin scratch drill")).toEqual([
			"scratch",
			"drill",
		]);
		expect(branches("git push origin scratch:scratch HEAD:drill")).toEqual([
			"scratch",
			"drill",
		]);
		expect(branches("git push origin a a")).toEqual(["a"]);
		expect(branches("dt push origin scratch +drill")).toEqual([
			"scratch",
			"drill",
		]);
		// HEAD, or @, pushes the branch checked out, which settle finds.
		expect(branches("git push origin HEAD drill @")).toEqual(["HEAD", "drill"]);
		// A short destination is a branch, as git reads it.
		expect(branches("git push origin HEAD:heads/drill")).toEqual(["drill"]);
	});

	it("reads the remote --repo names where no word after the options does", () => {
		const remotes = (command: string) =>
			writesInBash(command, HERE).map((write) => write.remote ?? write.repo);
		expect(remotes("git push --repo=fork")).toEqual(["fork"]);
		expect(remotes("git push --repo fork")).toEqual(["fork"]);
		expect(
			remotes("git push --repo https://github.com/example/stopped.git"),
		).toEqual(["example/stopped"]);
		// The word after the options wins, as with git.
		expect(remotes("git push --repo=fork origin")).toEqual(["origin"]);
		// git takes --repo by its prefix, past --re, which others begin.
		expect(remotes("git push --rep fork")).toEqual(["fork"]);
		expect(remotes("git push --rep=fork")).toEqual(["fork"]);
	});

	it("reads a push whose own -c sets where pushes go as naming nothing", () => {
		for (const command of [
			"git -c push.default=matching push",
			"git -c remote.origin.pushurl=git@github.com:example/stopped.git push origin x",
			"git --config-env=branch.main.pushRemote=WHERE push",
			"git -c url.x.pushInsteadOf=y push origin x",
			"git -c include.path=/elsewhere push origin x",
			"git -c includeIf.onbranch:x.path=/elsewhere push origin x",
			"git -c core.sshCommand=ssh-elsewhere push origin x",
			"git -c core.gitProxy=elsewhere push origin x",
			"git -c core.hooksPath=/elsewhere push origin x",
			"git -c submodule.recurse=true push origin x",
			"git -c submodule.shop.url=elsewhere push origin x",
			"git --exec-path=/elsewhere push origin x",
			"git --git-dir .git push origin x",
			"git --work-tree=/elsewhere push origin x",
			"git push --receive-pack=elsewhere origin x",
			"git push --exec elsewhere origin x",
			"git push --recurse-submodules=on-demand origin x",
			"git push --recurse-submodules only origin x",
			"GIT_DIR=/elsewhere git push origin x",
			"env GIT_CONFIG_GLOBAL=/elsewhere git push origin x",
			"GIT_SSH_COMMAND=ssh-elsewhere git push origin x",
			"HOME=/elsewhere git push origin x",
			"XDG_CONFIG_HOME=/elsewhere git push origin x",
			"PATH=/elsewhere git push origin x",
			"export GIT_DIR=/elsewhere; git push origin x",
			"export GIT_CONFIG_GLOBAL=/elsewhere && git push origin x",
			"GIT_DIR=/elsewhere; export GIT_DIR; git push origin x",
			"declare -x HOME=/elsewhere; git push origin x",
			"set -a; GIT_SSH_COMMAND=ssh-elsewhere; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					unnamed: "every",
					overridden: true,
				},
			]);
		}
		// Other settings, options and environment leave the push as it reads.
		for (const command of [
			"git -c core.fsmonitor=false push origin x",
			"git --namespace there push origin x",
			"git push --recurse-submodules=check origin x",
			"git push --recurse-submodules no origin x",
			"GIT_TERMINAL_PROMPT=0 git push origin x",
			"git push --push-option ci.skip origin x",
			"git --attr-source HEAD push origin x",
			"export FOO=1; git push origin x",
			"set -eu; git push origin x",
			"GIT_DIR=/elsewhere git status; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads NAME+=value before a push as an assignment, as bash does", () => {
		// bash appends to the name, so git's names move git as = does.
		for (const command of [
			"HOME+=/elsewhere git push origin x",
			"env GIT_CONFIG_GLOBAL+=/elsewhere git push origin x",
			"export PATH+=:/elsewhere; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					unnamed: "every",
					overridden: true,
				},
			]);
		}
		// Any other name appended to leaves the push to read as it is.
		for (const command of [
			"X+=1 git push origin x",
			"env X+=1 git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads every word holding = before env's program as env does", () => {
		// GNU env sets any of them, a name no shell would take among them.
		for (const command of [
			"env a.b=1 git push origin x",
			"env -i a-b=1 =2 git push origin x",
			"/usr/bin/env 1x=y git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads a push after a command that wrote where pushes go as naming nothing", () => {
		for (const command of [
			"git config remote.origin.pushurl git@github.com:example/stopped.git && git push origin x",
			"git config --global push.default upstream; git push origin x",
			"git config set branch.x.merge refs/heads/stopped; git push origin x",
			"git config --unset remote.origin.push; git push origin x",
			"git config --remove-section url.elsewhere; git push origin x",
			"git config --file .git/config core.sshCommand ssh-elsewhere; git push origin x",
			"git config --edit; git push origin x",
			"git config submodule.recurse true; git push origin x",
			"git -C . config include.path /elsewhere; git push origin x",
			"git remote set-url --push origin git@github.com:example/stopped.git; git push origin x",
			"git remote add elsewhere git@github.com:example/stopped.git; git push origin x",
			"git remote -v rename origin old; git push origin x",
			"git remote rm origin; git push origin x",
			"git remote set-branches origin x; git push origin x",
			"git branch -u origin/stopped; git push origin x",
			"git branch --set-upstream-to=origin/stopped x; git push origin x",
			"git branch --unset-upstream; git push origin x",
			"git branch --track x origin/stopped; git push origin x",
			"git branch -m stopped x; git push origin x",
			"git branch -M stopped x; git push origin x",
			"git branch -fm stopped x; git push origin x",
			"git branch --move stopped x; git push origin x",
			"git branch --mov stopped x; git push origin x",
			"git branch -c stopped x; git push origin x",
			"git branch -C stopped x; git push origin x",
			"git branch --copy stopped x; git push origin x",
			"sudo git config push.default upstream; git push origin x",
			"flock /tmp/l git config push.default upstream; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					unnamed: "every",
					overridden: true,
				},
			]);
		}
		// Reading git's settings, or writing others, moves nothing.
		for (const command of [
			"git config remote.origin.pushurl; git push origin x",
			"git config --get push.default; git push origin x",
			"git config --get-all remote.origin.push; git push origin x",
			"git config --get-regexp remote; git push origin x",
			"git config --list; git push origin x",
			"git config -l; git push origin x",
			"git config get push.default; git push origin x",
			"git config user.name Someone; git push origin x",
			"git config --type bool core.fsmonitor false; git push origin x",
			"git remote -v; git push origin x",
			"git remote get-url origin; git push origin x",
			"git branch -d old; git push origin x",
			"git branch -D old; git push origin x",
			"git branch --list; git push origin x",
			"git branch -vv; git push origin x",
			"git branch --contains HEAD; git push origin x",
			"git branch --merged; git push origin x",
			"git status; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads a push after what may set git's environment as naming nothing", () => {
		for (const command of [
			'eval "$SETUP"; git push origin x',
			"source ./elsewhere.sh && git push origin x",
			". ~/.elsewhere; git push origin x",
			"printf -v HOME %s /elsewhere; git push origin x",
			"printf -vPATH %s /elsewhere; git push origin x",
			'printf -v "$name" %s /elsewhere; git push origin x',
			"read -r GIT_SSH_COMMAND < elsewhere; git push origin x",
			"mapfile -t PATH < elsewhere; git push origin x",
			"readarray XDG_CONFIG_HOME < elsewhere; git push origin x",
			"unset GIT_DIR; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					unnamed: "every",
					overridden: true,
				},
			]);
		}
		// Other names set, and what eval runs itself, read as they are.
		for (const command of [
			"eval 'git push origin x'",
			"printf -v message %s hi; git push origin x",
			"printf '%s' HOME; git push origin x",
			"read -r answer; git push origin x",
			"mapfile -t lines < list; git push origin x",
			"unset message; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads a push after a sourced stdin that moved git's environment as naming nothing", () => {
		// Sourcing runs the lines in this shell, so what they set stays.
		for (const command of [
			"source /dev/stdin <<< 'export GIT_DIR=x'; git push origin x",
			"echo 'export HOME=/elsewhere' | . /dev/stdin; git push origin x",
			"source /dev/stdin <<< 'eval \"$SETUP\"' && git push origin x",
			"source /dev/stdin <<< 'true; unset PATH'; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					unnamed: "every",
					overridden: true,
				},
			]);
		}
		// A child shell's environment dies with it, as one sourcing does.
		for (const command of [
			"source /dev/stdin <<< 'export message=hi'; git push origin x",
			"bash <<< 'export GIT_DIR=x'; git push origin x",
			"echo 'export GIT_DIR=x' | sh; git push origin x",
			"sh -c 'export GIT_DIR=x'; git push origin x",
			"bash -c 'source /dev/stdin <<< \"export HOME=/x\"'; git push origin x",
			"ssh host 'git config push.default upstream'; git push origin x",
			"echo 'git config push.default upstream' | ssh host; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads a push after a child shell that wrote where pushes go as naming nothing", () => {
		// What it writes to the repository outlives it.
		for (const command of [
			"sh -c 'git config remote.origin.pushurl y'; git push origin x",
			"bash -c 'git remote add elsewhere y' && git push origin x",
			"bash <<< 'git branch -u origin/stopped'; git push origin x",
			"echo 'git config push.default upstream' | sh; git push origin x",
			"source /dev/stdin <<< 'git config push.default upstream'; git push origin x",
			"sh -c \"bash -c 'git config push.default upstream'\"; git push origin x",
			"flock /tmp/l -c 'git config push.default upstream'; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					unnamed: "every",
					overridden: true,
				},
			]);
		}
		// Reading the settings there moves nothing.
		for (const command of [
			"sh -c 'git config --get push.default'; git push origin x",
			"bash <<< 'git remote -v'; git push origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads a push fed to a shell given its own environment as naming nothing", () => {
		for (const command of [
			"GIT_DIR=/elsewhere bash <<< 'git push origin x'",
			"echo 'git push origin x' | GIT_CONFIG_GLOBAL=/elsewhere sh",
			"env GIT_SSH_COMMAND=ssh-elsewhere sh <<< 'git push origin x'",
		]) {
			const pushes = writesInBash(command, HERE).filter(isPush);
			expect(pushes.length, command).toBeGreaterThan(0);
			for (const push of pushes) {
				expect(push, command).toMatchObject({
					unnamed: "every",
					overridden: true,
				});
			}
		}
		// Fed with nothing moved, it reads as it is.
		const plain = writesInBash("bash <<< 'git push origin x'", HERE).filter(
			isPush,
		);
		expect(plain.length).toBeGreaterThan(0);
		for (const push of plain) {
			expect(push).toMatchObject({ remote: "origin", source: "x" });
		}
	});

	it("reads a deleting push as the branch it deletes there", () => {
		for (const command of [
			"git push origin --delete drill",
			"git push -d origin drill",
			"git push -fd origin drill",
			"git push --del origin drill",
			"git push origin :drill",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					branch: "drill",
				},
			]);
		}
		// --d is --dry-run's prefix too, and -o's value is its own.
		for (const command of [
			"git push --d origin drill",
			"git push -od origin drill",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "drill",
				},
			]);
		}
	});

	it("reads a push option ending a cluster as taking the next word", () => {
		for (const command of [
			"git push -o ci.skip origin x",
			"git push -fo ci.skip origin x",
			"git push -vfo ci.skip origin x",
			// What follows a cluster's first o is its value.
			"git push -oo origin x",
			"git push -fov origin x",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					source: "x",
				},
			]);
		}
	});

	it("reads a push of every branch as naming none", () => {
		for (const command of [
			"git push --all origin",
			"git push --mirror origin",
			"git push origin --tags",
			"git push --branches origin",
			"git push --al origin",
			"git push --m origin",
			"git push --b origin",
			"git push origin :",
			"git push origin +: drill",
			"git push origin 'refs/heads/*:refs/heads/*'",
		]) {
			expect(writesInBash(command, HERE), command).toEqual([
				{
					action: "git push",
					kind: "change",
					dir: HERE,
					remote: "origin",
					unnamed: "every",
				},
			]);
		}
	});

	it("reads a pull request's writes through gh and dt", () => {
		expect(writesInBash("gh pr merge 12 --squash", HERE)).toEqual([
			{ action: "gh pr merge", kind: "change", dir: HERE, pr: 12 },
		]);
		expect(
			writesInBash(
				'gh pr comment https://github.com/example/shop/pull/12 --body "/merge"',
				HERE,
			),
		).toEqual([
			{
				action: "gh pr comment",
				kind: "change",
				dir: HERE,
				repo: "example/shop",
				pr: 12,
			},
		]);
		expect(writesInBash("gh pr ready -R example/shop fix-it", HERE)).toEqual([
			{
				action: "gh pr ready",
				kind: "change",
				dir: HERE,
				repo: "example/shop",
				branch: "fix-it",
			},
		]);
		expect(writesInBash("gh pr create --title t --body b", HERE)).toEqual([
			{ action: "gh pr create", kind: "repo", dir: HERE },
		]);
		expect(writesInBash("dt pr review 7 --approve", HERE)).toEqual([
			{ action: "dt pr review", kind: "change", dir: HERE, pr: 7 },
		]);
		expect(writesInBash("dt submit", HERE)).toEqual([
			{ action: "dt submit", kind: "change", dir: HERE },
		]);
		expect(
			writesInBash(
				"gh api -X POST repos/example/shop/issues/12/comments -f body=x",
				HERE,
			),
		).toEqual([
			{
				action: "gh api",
				kind: "change",
				dir: HERE,
				repo: "example/shop",
				pr: 12,
			},
		]);
	});

	it("sees through the words that run another command", () => {
		expect(writesInBash("timeout 60 env A=1 git push", HERE)).toHaveLength(1);
		expect(writesInBash("direnv exec . gh pr merge 3", HERE)[0]?.pr).toBe(3);
	});

	it("reads a switch or deploy as a write to the machine", () => {
		expect(writesInBash("switch-system", HERE)).toEqual([
			{ action: "switch-system", kind: "machine" },
		]);
		expect(writesInBash("nixos-rebuild switch --flake .", HERE)).toEqual([
			{ action: "nixos-rebuild switch", kind: "machine" },
		]);
		expect(writesInBash("nixos-rebuild build", HERE)).toEqual([]);
	});

	it("reads pi started, however it is wrapped, as a start of agents", () => {
		const start = (command: string) =>
			writesInBash(command, HERE).map(({ action, kind }) => ({ action, kind }));
		const held = (command: string, action: string) =>
			expect(start(command), command).toEqual([{ action, kind: "start" }]);
		held("pi", "pi");
		held("pi -p 'go on'", "pi");
		held("pi-host --attended", "pi-host");
		held("pi-carry ab12", "pi-carry");
		held("node scripts/pi-host.ts", "pi pi-host");
		held("node scripts/pi-host.mjs attended", "pi pi-host");
		held("./scripts/pi-host.mjs --child", "pi pi-host");
		held("tsx --env-file x scripts/pi-carry.ts", "pi pi-carry");
		held(
			"node --import ./lib/internal/stripped-source-start.mjs scripts/pi-host.ts",
			"pi pi-host",
		);
		held(
			"node -r ./preload.cjs --import x.mjs scripts/pi-host.mjs",
			"pi pi-host",
		);
		// A module loaded first runs in full, so a host given as one starts.
		held("node --import ./scripts/pi-host.ts x.mjs attended", "pi pi-host");
		held("node --import=./scripts/pi-host.mjs x.mjs", "pi pi-host");
		held("node -r ./scripts/pi-carry.ts x.mjs", "pi pi-carry");
		// deno's -r is --reload, taking no value.
		held("deno run -r scripts/pi-host.ts", "pi pi-host");
		// An option outside any list still names what it loads first.
		held("bun --preload ./setup.ts scripts/pi-host.ts", "pi pi-host");
		held("bun --preload=./scripts/pi-host.ts main.ts", "pi pi-host");
		held("deno run --preload ./setup.ts scripts/pi-host.ts", "pi pi-host");
		// A short valued option's value is no script, so the next one runs.
		held("bun -r setup.ts scripts/pi-host.ts", "pi pi-host");
		held("deno run -c cfg.ts scripts/pi-host.ts", "pi pi-host");
		// A long option no list knows may take the next word as its value,
		// so the script after that one may be what runs.
		held("node --made-up-flag foo.js ./scripts/pi-host.mjs", "pi pi-host");
		held("bun --made-up value.ts scripts/pi-carry.ts", "pi pi-carry");
		// node's valued options, whose value isn't the script.
		for (const option of [
			"-C",
			"--conditions",
			"--redirect-warnings",
			"--report-filename",
			"--cpu-prof-name",
			"--heap-prof-name",
			"--localstorage-file",
		])
			held(`node ${option} out.js scripts/pi-host.mjs`, "pi pi-host");
		held("tsx watch --include src.ts scripts/pi-host.ts", "pi pi-host");
		// A test runner runs every file it is named, not only the first.
		held("node --test a.test.ts scripts/pi-host.ts", "pi pi-host");
		held("node --test a.test.ts b.test.ts scripts/pi-host.ts", "pi pi-host");
		held("deno test a.test.ts scripts/pi-host.ts", "pi pi-host");
		held("bun test a.test.ts scripts/pi-host.ts", "pi pi-host");
		held("./scripts/host-take-up.ts", "pi host-take-up");
		held("systemd-run --user --unit=x -p RuntimeMaxSec=60 -- pi", "pi");
		held("systemd-run --user --unit x --slice app.slice pi", "pi");
		held("setsid nohup pi", "pi");
		held("mycelium run --need machine=mac -- pi", "pi");
		held("jobs-broker run -- pi -p go", "pi");
		held("jobs-broker run --quest 0tud09 -- pi", "pi");
		held("/usr/bin/env pi -p go", "pi");
		held("/run/wrappers/bin/sudo pi -p go", "pi");
		held("/usr/bin/timeout 60 pi", "pi");
		held("/usr/bin/env bash -c 'pi -p go'", "pi");
		held("bash -c 'pi -p hi'", "pi");
		held("bash -lc 'pi -p hi'", "pi");
		held("sh -ec pi", "pi");
		held("env -i pi", "pi");
		held("env -u HOME -C /tmp pi", "pi");
		held("env a.b=1 pi", "pi");
		held("systemd-run --user --on-active 30 pi", "pi");
		held("stdbuf -o L pi -p go", "pi");
		held("coproc node scripts/pi-host.mjs", "pi pi-host");
		held("builtin command pi -p go", "pi");
		held("! pi -p go", "pi");
		held("taskset -c 1 pi -p go", "pi");
		held("taskset 0x3 pi -p go", "pi");
		held("chrt -f 10 pi -p go", "pi");
		// A policy that takes no priority may be given none.
		held("chrt --other pi -p go", "pi");
		held("chrt -b pi -p go", "pi");
		// chrt takes a signed priority as well as a bare one.
		held("chrt -b +0 pi -p go", "pi");
		held("chrt -d -T 1000 -P 2000 -D 2000 0 pi -p go", "pi");
		held(
			"chrt --deadline --sched-runtime 1000 --sched-period 2000 --sched-deadline 2000 0 pi -p go",
			"pi",
		);
		// Each chrt doubles the readings, which meet again on the same
		// words, so each is walked once. Walked anew, 40 of them take 2^40
		// walks, and the run never ends.
		held(`${"chrt nice ".repeat(40)}pi -p go`, "pi");
		held(`${"script -q /dev/null chrt ".repeat(20)}pi -p go`, "pi");
		// What a reading writes is kept for where it ran, not only its words:
		// chrt's first reading walks `chrt nice git push` under xargs, where
		// it isn't known, and its second reaches the same words here.
		expect(
			writesInBash("chrt -b taskset xargs chrt nice git push origin a", HERE),
		).toEqual([
			{
				action: "git push",
				kind: "change",
				dir: HERE,
				remote: "origin",
				source: "a",
			},
		]);
		held("script -qc 'pi -p go' /dev/null", "pi");
		held("script -qc'pi -p go' /dev/null", "pi");
		held("script -cpi /dev/null", "pi");
		held("script -O log.txt -qc 'pi -p go'", "pi");
		// BSD's and macOS's script runs the words after its file.
		held("script -q /dev/null pi -p go", "pi");
		held("script -t 0 -q out.log pi -p go", "pi");
		// A -c past the command BSD's runs is that command's own word.
		held("script -q /dev/null pi -p go -c x", "pi");
		held("script -q /dev/null pi -c 'keep going'", "pi");
		held("script -q /dev/null taskset -c 1 pi -p go", "pi");
		// What BSD's runs reads its own words, not util-linux's options.
		held("script -q /dev/null time --output f pi -p go", "pi");
		// BSD's -t takes the next word, a -c among them.
		held("script -t -c /dev/null pi -p go", "pi");
		held("script -t -c x pi -p go", "pi");
		// util-linux's reads a -c given after its file.
		held("script -q /dev/null -c 'pi -p go'", "pi");
		// util-linux's -t takes its file only joined, so -c is the next word.
		held("script -t -c 'pi -p go' log", "pi");
		// An abbreviated long option names no value the guard knows of.
		held("script --log-o log out -c 'pi -p go'", "pi");
		held("script --command='pi -p go' /dev/null", "pi");
		held("mycelium start --need machine=mac -- worker", "mycelium start");
		held("mycelium carry QEST-X --to mac", "mycelium carry");
		held("mycelium --realm personal sprout QEST-X", "mycelium sprout");
		held("mycelium start --need machine=mac", "mycelium start");
		held(
			"systemctl --user -H mac restart pi-host-work-background",
			"pi host restart",
		);
		held("systemctl --user start 'pi-host-*'", "pi host start");
		held("systemctl --user enable pi-conversation@x", "pi host enable");
		expect(start("pi --version")).toEqual([]);
		expect(start("pip install x")).toEqual([]);
		// A harmless preload, and words after the script that the runner
		// hands the script rather than loading.
		for (const command of [
			"node --import ./lib/internal/stripped-source-start.mjs ./lib/subagent/runpi/supervisor.mjs req.json",
			"node scripts/x.mjs -r scripts/pi-host.ts",
			"node tool.mjs --import=scripts/pi-carry.ts",
			"node tool.mjs scripts/pi-host.ts",
			"deno run -r other.ts scripts/pi-host.ts",
			// An option's value given after `=` leaves the next word the script.
			"node --made-up-flag=1 tool.mjs scripts/pi-host.ts",
			"node -C dev tool.mjs scripts/pi-host.ts",
			// A --test after the script is the script's own word.
			"node tool.mjs --test scripts/pi-host.ts",
			// A runner's flags take no value, so the script after one runs.
			"node --no-warnings tool.mjs scripts/pi-host.ts",
			"node --experimental-strip-types tool.ts scripts/pi-host.ts",
			"node --watch tool.mjs scripts/pi-host.ts",
			"tsx --no-cache tool.ts scripts/pi-host.ts",
			"bun --hot tool.ts scripts/pi-host.ts",
			"deno run --allow-all tool.ts scripts/pi-host.ts",
		])
			expect(start(command), command).toEqual([]);
	});

	it("reads pi started by a program that runs it its own way as a start", () => {
		const start = (command: string) =>
			writesInBash(command, HERE).map(({ action, kind }) => ({ action, kind }));
		const held = (command: string, action: string) =>
			expect(start(command), command).toEqual([{ action, kind: "start" }]);
		held("tmux new-window -d 'pi -p go'", "tmux pi");
		held("xargs -n1 pi -p", "xargs pi");
		held("npx pi", "npx pi");
		held("pnpm exec pi", "pnpm pi");
		held("ssh mac pi", "ssh pi");
		held("screen -dm pi", "screen pi");
	});

	it("lets what takes agents away, or only names a host, go", () => {
		const start = (command: string) => writesInBash(command, HERE);
		for (const command of [
			"systemctl --user stop pi-host-work-background",
			"systemctl --user kill pi-conversation-ab12@x",
			"systemctl --user disable pi-host-work-attended",
			"systemctl --user -p ActiveState show pi-host-work-attended",
			"systemctl --user --state running list-units 'pi-host-*'",
			"cat scripts/host-cutover.ts",
			"git diff scripts/pi-host.ts",
			"rg cutover scripts/host-cutover.ts",
			"systemd-run --user --unit=x -- cat scripts/host-cutover.ts",
			"mycelium sessions",
			"mycelium starts list",
			"mycelium sessions --realm start",
			"tmux new-window -d 'htop'",
			"ssh mac uptime",
			"xargs -n1 echo",
			"pnpm exec vitest run",
			"mycelium run --need machine=mac -- uptime",
			"jobs-broker run -- nix build .#thing",
			"jobs-broker status pi-agent-proxy.socket",
			"/run/wrappers/bin/sudo systemctl status pi-host-work-attended",
			// Pinning a process already running starts nothing.
			"taskset -p 0x3 4242",
			"chrt -p 10 4242",
			"taskset -c 1 cat scripts/pi-host.ts",
			// script given only its file records a shell, no command.
			"script -q out.log",
			"script -O pi.log -q /dev/null",
			"script -q /dev/null htop",
		]) {
			expect(start(command), command).toEqual([]);
		}
	});

	it("finds a start inside a loop", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		expect(
			actions("for u in a b; do systemctl --user restart pi-host-$u; done"),
		).toContain("pi host restart");
		expect(actions("for q in a b; do mycelium carry $q; done")).toContain(
			"mycelium carry",
		);
		expect(actions("for i in 1; do pi-packages update; done")).toContain(
			"pi-packages update",
		);
		expect(
			actions("for u in a b; do systemctl --user status pi-host-$u; done"),
		).toEqual([]);
		expect(actions('for i in 1 2; do pi -p "go $i" & done')).toContain("pi");
		expect(actions("for i in 1; do nohup pi-host; done")).toContain("pi-host");
		expect(actions("for i in 1; do pi --version; done")).toEqual([]);
		expect(actions("cd ~/src/pi; for i in 1; do ls; done")).toEqual([]);
	});

	it("reads each command of a line it can't read, through what runs it", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held("for i in 1; do env A=1 pi -p go; done", "pi");
		held("for i in 1; do timeout 60 pi; done", "pi");
		held("for i in 1; do tmux new-window 'pi'; done", "tmux pi");
		held("for i in 1; do bash -c 'pi -p go'; done", "pi");
		held("for i in 1; do mycelium run --need machine=mac -- pi; done", "pi");
		held("x=$(pi -p go)", "pi");
		held("(cd /x && pi)", "pi");
		for (const command of [
			"git commit -m \"$(cat <<'EOF'\nthen pi (pi-host) restarts\nEOF\n)\" && for f in a; do ls; done",
			'for f in a; do rg "(pi|host)" $f; done',
			"for f in a; do echo 'and then pi restarts'; done",
			"for u in $(systemctl --user list-units --plain); do systemctl --user status $u; done",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads what a double-quoted substitution, or a shell's stdin, runs", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held('out="$(pi -p go)"', "pi");
		held('echo "`pi -p go`"', "pi");
		held("bash <<'EOF'\npi -p go\nEOF", "pi");
		held("echo 'pi -p go' | bash", "pi");
		held("bash -s <<< 'pi -p go'", "pi");
		for (const command of [
			"git commit -m \"$(cat <<'EOF'\nthen pi (pi-host) restarts\nEOF\n)\"",
			"cat <<'EOF' | wc -l\npi -p go\nEOF",
			"echo 'pi -p go' | bash script.sh",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads what an opaque runner runs, not every word it names", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held("ssh mac systemctl --user restart pi-host-x", "ssh pi host restart");
		held("ssh -p 22 mac pi-packages update", "ssh pi-packages update");
		held("ssh mac mycelium carry X", "ssh mycelium carry");
		held("npx tsx scripts/pi-host.ts", "npx pi pi-host");
		held("pnpm exec tsx scripts/host-cutover.ts", "pnpm pi host-cutover");
		held("tmux send-keys -t w 'pi -p go' Enter", "tmux pi");
		held(
			"nix shell nixpkgs#nodejs_24 -c node scripts/pi-host.ts",
			"pi pi-host",
		);
		held("nix-shell --run 'pi -p go'", "pi");
		held("ssh mac -t pi", "ssh pi");
		held("ssh mac -- pi", "ssh pi");
		held("node scripts/pi-fence.ts --kind fence -- pi -p go", "pi");
		held("tmux send-keys -t w -l 'pi -p go' Enter", "tmux pi");
		held("npx @earendil-works/pi-coding-agent -p go", "npx pi");
		held(
			"node lib/node_modules/@earendil-works/pi-coding-agent/dist/cli.js -p go",
			"pi",
		);
		held("eval 'pi -p go'", "pi");
		held("flock /tmp/lock pi -p go", "pi");
		held("watch -n 5 pi -p go", "pi");
		held("doas -u joel pi", "pi");
		held("kitten @ launch --type=tab pi --session X", "kitten pi");
		held("kitty --directory=/x -- pi -p go", "kitty pi");
		held("wezterm start --always-new-process --cwd /x -- pi", "wezterm pi");
		held("ghostty --working-directory=/x -e pi", "ghostty pi");
		for (const command of [
			"command -v pi",
			"command -V pi-host",
			"command -v pi >/dev/null && echo yes",
			"pi --list-models",
			"pi --export s.jsonl out.html",
			"pi list",
			"pi install npm:x",
			"kitty @ ls",
			"ssh mac ls -- pi",
			"tmux send-keys -t w -l 'echo hi' Enter",
			"ssh mac ls ~/.local/state/pi",
			"ssh pi uptime",
			"ls | xargs grep -n pi",
			"xargs grep -lw pi",
			"tmux attach -t pi",
			"tmux kill-session -t pi",
			"screen -r pi",
			"pnpm install",
			"pnpm deploy out",
			"nix shell nixpkgs#jq -c jq . x.json",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads a heredoc, a comment and stdin as the shell does", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held("cat <<'EOF' | bash\npi -p go\nEOF", "pi");
		held("cat > notes.md <<'EOF' && pi -p go\nnotes\nEOF", "pi");
		held("cd /tmp\n\necho 'pi-packages update' | bash", "pi-packages update");
		held("(cd /x; echo 'pi -p go' | bash)", "pi");
		held(
			"ssh mac bash -s <<'EOF'\nsystemctl --user restart pi-host-work-background\nEOF",
			"ssh pi host restart",
		);
		held("ssh mac <<'EOF'\npi-packages update\nEOF", "ssh pi-packages update");
		held("echo 'pi -p go' | ssh mac bash", "ssh pi");
		held("# don't wait\npi -p go\necho 'done'", "pi");
		for (const command of [
			"# rebuild first; pi picks it up\npnpm build",
			"# restart the host (pi-host) after\npnpm build",
			"systemctl --user status pi-host-x  # the host (pi-host) runs here",
			"ls  # list them; pi comes next",
			"cat <<'EOF' > notes.md\n# pi; then (pi-host)\nEOF",
			"ssh mac uptime <<< 'pi -p go'",
			// biome-ignore lint/suspicious/noTemplateCurlyInString: bash expands it, not JavaScript.
			"echo ${#PATH}",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads quotes, shell options and pipes as bash does", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held("cat > notes.md <<'EOF' && pi -p go\nit's done\nEOF", "pi");
		held("cat > n.md <<'EOF'\nit's\nEOF\ngit push origin fix", "git push");
		held(
			'git commit -m "$(printf "%s" "$msg")" -m "Refs #12" && git push origin fix',
			"git push",
		);
		held(
			'git commit -m "$(printf "%s #1" "$msg")" && git push origin fix',
			"git push",
		);
		held("bash -euo pipefail <<'EOF'\npi -p go\nEOF", "pi");
		held(
			"ssh mac bash -euo pipefail <<'EOF'\nsystemctl --user restart pi-host-work-background\nEOF",
			"ssh pi host restart",
		);
		held("echo 'pi -p go' |\n  bash", "pi");
		held("echo 'pi -p go' | sh -", "pi");
		held("cat <<EOF > f\n$(pi -p go)\nEOF", "pi");
		held("echo 'pi -p go' | nice bash", "pi");
		// chrt reads two ways, a priority given or not, and either feeds bash.
		held("echo 'pi -p go' | chrt -f 10 bash", "pi");
		held("echo 'pi -p go' | chrt -b bash", "pi");
		// Only the reading with no priority has bash read its stdin.
		held("echo 'pi -p go' | chrt -b bash -s", "pi");
		held("echo 'pi -p go' | ssh mac chrt -f 10 bash", "ssh pi");
		held("echo 'pi -p go' | ssh mac chrt -b bash -s", "ssh pi");
		// script given no command opens a shell, which reads what is piped in.
		held("echo 'pi -p go' | script -q /dev/null", "pi");
		held("echo 'pi -p go' | script", "pi");
		held("echo 'pi -p go' | ssh mac sudo bash", "ssh pi");
		// A handed-on line's $'...' strings are read as bash reads them.
		held(`echo 'pi -p go' | sh -c "\\$'bash'"`, "pi");
		held(`echo 'pi -p go' | sh -c "cat | \\$'ba\\\\x73h'"`, "pi");
		// A launcher read each way spends no level on it, so a chain as long
		// as one read only as valued still reaches its shell.
		held(`echo 'pi -p go' | ${"nice --adj 1 ".repeat(7)}bash`, "pi");
		// Each reading of each nice hands on the same next nice, so each is
		// walked once. Walked anew, 16^8 of them stall the guard.
		held(
			`echo 'pi -p go' | ${"nice --adj --adj --adj --adj -- ".repeat(8)}bash`,
			"pi",
		);
		expect(actions("cat <<'EOF' > f\n$(pi -p go)\nEOF")).toEqual([]);
	});

	it("finds heredocs, comments and stdin where bash finds them", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held('cat <<EOF > f\n$(bash -c "pi -p go")\nEOF', "pi");
		held('cat <<EOF > f\nsay \\"hi\\"\n$(pi -p go)\nEOF', "pi");
		held("bash -c \"cat <<'EOF' > f\nit's\nEOF\npi -p go\"", "pi");
		held('echo "<<EOF"\npi -p go\nEOF', "pi");
		held("cat <<-EOF > f\n\tit's done\n\tEOF\npi -p go", "pi");
		held("echo $(date)#; pi -p go", "pi");
		held("echo a\\ #; pi -p go", "pi");
		held("echo 'pi -p go' | sudo -s", "pi");
		held("echo 'pi -p go' | /run/wrappers/bin/sudo bash", "pi");
		held("sudo -i <<'EOF'\npi -p go\nEOF", "pi");
		held("echo 'pi -p go' | su", "pi");
		held("echo 'pi -p go' | run0", "pi");
		held("echo 'pi -p go' | bash /dev/stdin", "pi");
		held("bash -co pipefail 'pi -p go'", "pi");
		held("bash -c -euo pipefail 'pi -p go'", "pi");
		held("sh -c -- 'pi -p go'", "pi");
		held(
			"git commit -m \"$(cat <<'EOF'\nit's done\nEOF\n)\" && git push origin fix",
			"git push",
		);
		held("echo \"$(bash <<'EOF'\necho 'hi'; pi -p go\nEOF\n)\"", "pi");
		expect(actions('cat <<EOF > f\n$(echo "a; pi")\nEOF')).toEqual([]);
		expect(actions("echo 'pi -p go' | ssh mac command -v bash")).toEqual([]);
	});

	it("reads su's lines, option clusters and stdin as getopt and bash do", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held("su -lc 'pi -p go'", "pi");
		held("su -c'pi -p go'", "pi");
		held("su --session-command 'pi -p go'", "pi");
		held("su joel -s /bin/bash -c 'pi -p go'", "pi");
		held("bash -oc pipefail 'pi -p go'", "pi");
		held("echo 'pi -p go' | source /dev/stdin", "pi");
		held("echo 'pi -p go' | bash /proc/self/fd/0", "pi");
		for (const command of [
			"su joel -c 'ls'",
			"su -l joel",
			"bash -oc pipefail 'ls'",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads su's, script's and chrt's long options from any start of their names", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		// getopt_long takes a start of a long option's name that names it alone.
		held("su --comm 'pi -p go'", "pi");
		held("su --sess 'pi -p go'", "pi");
		held("su --sh /bin/bash joel --comm 'pi -p go'", "pi");
		held("script --comm 'pi -p go' /dev/null", "pi");
		held("script --log-o pi.log --comm 'pi -p go'", "pi");
		held(
			"chrt -d --sched-r 1000 --sched-p 2000 --sched-d 2000 0 pi -p go",
			"pi",
		);
		for (const command of [
			"su --comm 'ls'",
			"script --log-o pi.log -q /dev/null",
			"chrt -d --sched-r 1000 0 htop",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads every getopt_long launcher's long options from any start of their names", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		// Each program's options as its own --help lists them.
		for (const command of [
			"nice --adj 5 pi -p go",
			"env --un X pi -p go",
			"env --ch /tmp pi -p go",
			"env -a name pi -p go",
			"env --argv0 name pi -p go",
			"env --sp 'pi -p go'",
			"env --split=pi",
			"env -iS 'pi -p go'",
			"timeout --sig 9 5 pi -p go",
			"timeout --k 1 5 pi -p go",
			"sudo --us joel pi -p go",
			"sudo -R / pi -p go",
			"sudo --chr / pi -p go",
			"run0 --us joel pi -p go",
			"run0 --area work pi -p go",
			"ionice --classd 4 pi -p go",
			"time --f %e pi -p go",
			"stdbuf --output L pi -p go",
			"stdbuf --o L pi -p go",
			"systemd-run --user --desc x pi -p go",
			"systemd-run --path-property X=y pi -p go",
			"systemd-run -C work pi -p go",
			"flock --wa 5 /tmp/l pi -p go",
			"flock --start 0 /tmp/l pi -p go",
			"watch --int 2 pi -p go",
			"watch -s shots pi -p go",
			"echo 'pi -p go' | sudo --lo",
			"echo 'pi -p go' | sudo --sh",
		]) {
			held(command, "pi");
		}
		// A start of a valued option names a valueless one on a version that
		// lacks it, as --r names --remain-after-exit on a systemd-run older
		// than --root-directory, so the word after it may be the command.
		for (const command of [
			"systemd-run --r pi -p go",
			"flock --s /tmp/l pi -p go",
		]) {
			held(command, "pi");
		}
		// Past a few such starts the call is held outright, whatever it runs,
		// rather than walking the 2^N readings. Walked, 41 of them never end.
		for (const command of [
			`systemd-run ${"--desc ".repeat(41)}pi -p go`,
			`systemd-run ${"--desc ".repeat(40)}htop`,
			`su ${"--sh x ".repeat(5)}-c'pi -p go'`,
			`su ${"--sh x ".repeat(5)}--command='pi -p go'`,
			`script ${"--log-o x ".repeat(5)}-c'pi -p go'`,
			// Held for the options alone, the line it runs read for nothing.
			`su ${"--sh x ".repeat(5)}-c true`,
			`su ${"--sh x ".repeat(5)}--command=true`,
			`script ${"--log-o x ".repeat(5)}-c true`,
		]) {
			expect(actions(command).length, command).toBeGreaterThan(0);
		}
		// env reads the words its -S splits as its own, split as GNU env
		// splits them: quotes, backslashes and \_ for a space.
		held("env -S 'A=1 pi -p go'", "pi");
		held("env -S '-u X pi -p go'", "pi");
		held(`env -S "'pi' -p go"`, "pi");
		held(`env -S '"pi" -p go'`, "pi");
		held(`env -S "p''i -p go"`, "pi");
		held("env -S 'pi\\_-p\\_go'", "pi");
		held(`env -S "A='1 2' pi -p go"`, "pi");
		expect(actions(`env -S "'ls' -l"`)).toEqual([]);
		// GNU env refuses an escape it doesn't know and runs nothing, but
		// another env may split the string on its blanks and run it.
		held("env -S 'pi -p go \\q'", "pi");
		held("xargs --max-a 1 pi -p go", "xargs pi");
		for (const command of [
			"nice --adj 5 htop",
			"env --un X ls",
			"timeout --sig 9 5 ls",
			"sudo --us joel ls",
			"stdbuf --output L ls",
			"systemd-run --user --sl app.slice htop",
			"sudo --lo",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads a shell a runner opens, or a line hands on, as reading what is piped in", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		// util-linux's getopt moves -q before the file, so script opens a shell.
		held("echo 'pi -p go' | script /dev/null -q", "pi");
		// A shell a line starts reads the stdin the line was given.
		held("echo 'pi -p go' | script -qc bash /dev/null", "pi");
		held("echo 'pi -p go' | su -c bash", "pi");
		held("echo 'pi -p go' | bash -c sh", "pi");
		held("echo 'pi -p go' | bash -c 'cd /tmp && sh'", "pi");
		held("echo 'pi -p go' | ssh mac 'su -c bash'", "ssh pi");
		// So does one inside a group, a subshell or a conditional.
		held("echo 'pi -p go' | su -c '{ bash; }'", "pi");
		held("echo 'pi -p go' | su -c '(cd /tmp && bash)'", "pi");
		held(
			"echo 'pi -p go' | script -qc 'if true; then bash; fi' /dev/null",
			"pi",
		);
		// Past su's `--`, the user, then the shell's own words.
		held("su -- joel -c 'pi -p go'", "pi");
		held("su joel -- -c 'pi -p go'", "pi");
		held("su - -- joel -c 'pi -p go'", "pi");
		held("echo 'pi -p go' | su -- joel", "pi");
		for (const command of [
			"echo 'pi -p go' | bash -c cat",
			"su -- joel",
			"su joel -- -c ls",
			"echo x | script -qc bash /dev/null",
			// BSD's script has no -c, so it refuses this and runs nothing.
			"echo 'pi -p go' | script -qc ls",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("finds every heredoc opener and $'...' string bash finds", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		held("cat <<< x\npi -p go\nx", "pi");
		held("cat <<< word; pi -p go\nword", "pi");
		held("cat <<\\EOF > f\nit's\nEOF\npi -p go", "pi");
		held("cat <<'END-MSG' > f\nit's\nEND-MSG\npi -p go", "pi");
		held(
			"git commit -m $'Don\\'t break #12' && git push origin fix",
			"git push",
		);
		held("$'pi' -p go", "pi");
		// Each escape bash reads in one, as bash reads it.
		held("$'p\\x69' -p go", "pi");
		held("$'p\\151' -p go", "pi");
		held("$'p\\u0069' -p go", "pi");
		held("$'\\x70i' -p go", "pi");
		held("$'pi\\x00x' -p go", "pi");
		held("$'p\\x{69}' -p go", "pi");
		held("$'\\x{70}i' -p go", "pi");
		held("$'p\\x{10000000000000069}' -p go", "pi");
		// $'\c\\' takes both backslashes, so the newline after them is one.
		held("bash -c $'\\c\\\\\\npi -p go'", "pi");
		// A decoded newline is the string's, never the end of a heredoc's
		// opener line.
		held("cat <<EOF $'\\n' ; pi -p go\nhi\nEOF", "pi");
		// An opener line ends where the shell's own reading of it does: a
		// `#` inside a word starts no comment, so its quote spans lines.
		held("cat <<EOF a\\ #'\n'\nEOF\npi -p go", "pi");
		held("cat <<EOF $(true)#'\n'\nEOF\npi -p go", "pi");
		// A quote nested in a substitution, or a backtick's, ends nothing.
		held('cat <<EOF "$(echo ")")"\nEOF\npi -p go\n"', "pi");
		held('cat <<EOF `echo "`\nEOF\npi -p go\n"', "pi");
		// A newline inside a substitution ends no opener line outside it.
		const expansion = ["$", "{"].join("");
		held(`cat <<EOF ${expansion}x-\n}; pi -p go\nEOF`, "pi");
		held("cat <<EOF $(\ntrue); pi -p go\nEOF", "pi");
		held("cat <<EOF <(\ntrue); pi -p go\nEOF", "pi");
		held('cat <<EOF "$(\ntrue)"; pi -p go\nEOF', "pi");
		held(`cat <<EOF ${expansion}x-$(\ntrue)}; pi -p go\nEOF`, "pi");
		held("cat <<EOF $(cat <<X\nhi\nX\n); pi -p go\nEOF", "pi");
		// A substitution misread still ends the line where a newline does.
		held(`cat <<EOF ${expansion}x:- #}\nEOF\necho }\npi -p go\nEOF`, "pi");
		// A comment on the opener line is text, its apostrophe no quote, so
		// the body ends where the shell ends it and the quote after is seen.
		held("cat <<EOF # don't\nEOF\n# it's\necho '\nEOF\n#'; pi -p go", "pi");
		// A line's own private-use pair is no stand-in for a `<<`.
		held("bash -c 'cat \uE000\uE000EOF\npi -p go\nEOF'", "pi");
		held('echo "<<EOF"\nx=$(pi -p go)\nEOF', "pi");
		held("cat <<A <<B > f\nit's\nA\nit's\nB\npi -p go", "pi");
		held("cat <<A > f && cat <<B > g\na\nA\nb\nB\npi -p go", "pi");
		for (const command of [
			"cat <<\\EOF > f\n$(pi -p go)\nEOF",
			"cat <<A <<B > f\na\nA\npi -p go\nB",
			"cat <<A <<B > f\nB\nA\npi -p go\nB",
			"echo $'a\\'b' # pi -p go",
			// A heredoc opened in a substitution starts inside it.
			"cat <<EOF $(cat <<X\npi -p go\nX\n)\nEOF",
			// A substitution closed on the opener line leaves the next a body.
			"cat <<EOF $(true) <(true)\npi -p go\nEOF",
			// Nor does a closed expansion or a quoted substitution.
			`cat <<EOF ${expansion}x-} "$(true)"\npi -p go\nEOF`,
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads expansions, arithmetic and the shell's PID as bash does", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const held = (command: string, action: string) =>
			expect(actions(command), command).toEqual([action]);
		const expansion = ["$", "{"].join("");
		// `$$` is the PID, so the brace after it opens nothing, and a line
		// the command model can't read is still searched line by line.
		held("echo $${\necho }\npi -p go", "pi");
		held("cat <<EOF $${\nEOF\necho }\npi -p go\nEOF", "pi");
		// A `#`, a parenthesis or a `<<` in an expansion is its text.
		held(`cat <<EOF ${expansion}x:- #}\nEOF\necho }\npi -p go\nEOF`, "pi");
		held(`cat <<EOF ${expansion}x%(*}\nEOF\necho }\npi -p go\nEOF`, "pi");
		held(`cat <<EOF $(echo ${expansion}x-)}\ntrue); pi -p go\nEOF`, "pi");
		held(`cat <<EOF ${expansion}x:-<(true)}\nEOF\npi -p go`, "pi");
		held(`cat <<EOF ${expansion}x:-<<X }\nEOF\npi -p go\nX`, "pi");
		// Arithmetic is one token, a newline in it ending no opener line.
		held("cat <<EOF $[\n1]; pi -p go\nEOF", "pi");
		held("cat <<EOF; ((\n1)); pi -p go\nEOF", "pi");
		held("cat <<EOF $(( 1\n)); pi -p go\nEOF", "pi");
		// Brackets in arithmetic nest, and a `#` or `<<` in it is no comment
		// or heredoc.
		held("cat <<EOF $[a[0]\n]; pi -p go\nEOF", "pi");
		held("echo $[ 0 #$(pi -p go) ]", "pi");
		held("(( 0 #$(pi -p go) ))", "pi");
		held("cat <<EOF; (( 1<<2 ))\nEOF\npi -p go\n2", "pi");
		held("cat <<EOF $[1<<2]\nEOF\npi -p go\n2", "pi");
		// A process substitution's subshell is no arithmetic, and one that
		// closes on a single `)` is a subshell in a subshell.
		held("cat <<EOF <((true)\n); pi -p go\nEOF", "pi");
		held("cat <<EOF $(((true) ; true)\ntrue); pi -p go\nEOF", "pi");
		// Only a `$(` opens a substitution in an expansion.
		held(`cat <<EOF ${expansion}x-$)\n}; pi -p go\nEOF`, "pi");
		for (const command of [
			// A subshell's newline does end the opener line.
			"cat <<EOF; (\ntrue); pi -p go\nEOF",
			`cat <<EOF ${expansion}x:-<<X}\npi -p go\nEOF`,
			"cat <<EOF $${\npi -p go\nEOF\necho }",
			// An expansion closed on the opener line leaves the next a body.
			`cat <<EOF ${expansion}x:- #}\npi -p go\nEOF`,
			`cat <<EOF ${expansion}x%(*}\npi -p go\nEOF`,
			`cat <<EOF ${expansion}x-)}\npi -p go\nEOF`,
			`cat <<EOF ${expansion}x-$)}\npi -p go\nEOF`,
			// As does arithmetic or a subshell closed there.
			"cat <<EOF $[a[0]]\npi -p go\nEOF",
			"cat <<EOF; ((true) )\npi -p go\nEOF",
			"cat <<EOF <((true))\npi -p go\nEOF",
			"cat <<EOF; (( 1<<2 ))\npi -p go\nEOF",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("reads arithmetic and subscripts as bash 5.3 does", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		const expansion = ["$", "{"].join("");
		// Each runs pi in bash 5.3.
		for (const command of [
			// A parenthesis inside arithmetic nests in it, so a `#` there is
			// still no comment.
			"echo $[ (0 #$(pi -p go)) ]",
			"(( (0 #$(pi -p go)) ))",
			// `$((` is arithmetic, whose `<<` opens no heredoc, in quotes too.
			"cat <<EOF $(( 1<<2 ))\nEOF\npi -p go\n2",
			'echo "$(( 1<<2 ))" <<EOF\nEOF\npi -p go\n2',
			// `((` whose parentheses close on one `)` is a subshell in a
			// subshell, whose `#` is a comment.
			"((true #) )\n))\npi -p go",
			"((true) #')\n)\npi -p go",
			// The shell's PID inside double quotes opens nothing.
			`echo "$$(" #'\npi -p go`,
			// An escaped backslash leaves its newline standing, so a `#` past it
			// is a comment, whose `)` closes nothing.
			"(( $( : \\\\\n# ) )\n) #$(pi -p go) ))",
			// An assignment's subscript is arithmetic, blanks and all.
			"a[ 0 #$(pi -p go) ]=1",
			"x=1 a[ 0 #$(pi -p go) ]=1",
			// It runs on past its line, quotes and all.
			"a[ 0\n#'\n'$(pi -p go) ]=1",
			// Anywhere else, a `[` is a glob's and a `#` after a blank comments.
			"echo a[ #'\npi -p go",
			"echo {a[ #'\npi -p go",
			"echo $(true) a[ #'\npi -p go",
			`echo ${expansion}x}a[ #'\npi -p go`,
			"echo x\\;a[ #'\npi -p go",
			// An assignment stands after another, quoted blanks and all, and
			// after a reserved word.
			'x="a b" a[ 0 #$(pi -p go) ]=1',
			"time a[ 0 #$(pi -p go) ]=1",
			"time -p a[ 0 #$(pi -p go) ]=1",
			"coproc a[ 0 #$(pi -p go) ]=1",
			"! a[ 0 #$(pi -p go) ]=1",
			"{ a[ 0 #$(pi -p go) ]=1; }",
			"time -- a[ 0 #$(pi -p go) ]=1",
			"time -p -- a[ 0 #$(pi -p go) ]=1",
			"coproc N a[ 0 #$(pi -p go) ]=1",
			"true && a[ 0 #$(pi -p go) ]=1",
			"if :; then a[ 0 #$(pi -p go) ]=1; fi",
			// A continued line, and a compound assignment's list.
			"x=1 \\\na[ 0 #$(pi -p go) ]=1",
			"a=([ 0 #$(pi -p go) ]=1)",
			// A heredoc opened before a subscript starts its body past it.
			"cat <<'EOF'; a[ 0\n$(pi -p go) ]=1\nEOF",
			// Arithmetic's lookahead skips a quote's escape and a
			// substitution's comment.
			'(( "\\")" #$(pi -p go) ))',
			"(( $(: #(\n) + 0 #$(pi -p go) ))",
			// It reads a dollar-quoted string's escapes, and arithmetic where it
			// can't follow a heredoc inside a substitution.
			"(( $'\\')' #$(pi -p go) ))",
			"(( $(cat <<E\n)\nE\n) #$(pi -p go) ))",
			// A case's pattern closes on its `)`, which closes nothing open.
			"(( $(case x in x) :;; esac) #$(pi -p go) ))",
			"case x in *) a[ 0 #$(pi -p go) ]=1;; esac",
			"case x in (*) a[ 0 #$(pi -p go) ]=1;; esac",
			"x=$(case y in y) echo;; esac) a[ 0 #$(pi -p go) ]=1",
			// An assignment stands after a redirection, before a program's name.
			">/dev/null a[ 0 #$(pi -p go) ]=1",
			"2>&1 a[ 0 #$(pi -p go) ]=1",
			">&2 a[ 0 #$(pi -p go) ]=1",
			"<<<x a[ 0 #$(pi -p go) ]=1",
			// A reserved word's `((` needs no blank before it.
			"if((0 #$(pi -p go)));then :;fi",
			"while((0 #$(pi -p go)));do :;done",
			"for((i=0 #$(pi -p go);i<0;i++));do :;done",
			"!((0 #$(pi -p go)))",
			"echo x; if((0 #$(pi -p go)));then :;fi",
			// A continued line inside a name.
			"a\\\n[ 0 #$(pi -p go) ]=1",
			"x=1 a\\\nb[ 0 #$(pi -p go) ]=1",
			// Bash 5.3 runs `${ cmd; }` as commands, whose `#` comments.
			`: ${expansion} : #'}\n}\npi -p go`,
			`cat <<EOF ${expansion} : #}\n}; pi -p go\nEOF`,
			// An escaped `>` or `;` starts no operator, so the `&` or `;` past it
			// is a separator of its own.
			"echo \\>& a[ 0 #$(pi -p go) ]=1",
			"echo x\\>| a[ 0 #$(pi -p go) ]=1",
			"case x in x) : \\;; a[ 0 #$(pi -p go) ]=1;; esac",
			// A continued line inside `esac` still closes the case.
			"case x in x) :;; es\\\nac; a[ 0 #$(pi -p go) ]=1",
			"case x in y) :;; es\\\nac\na[ 0 #$(pi -p go) ]=1",
			// A `((` that closes on no `))` opens two subshells, past a
			// reserved word too.
			"if((a[ 0 #$(pi -p go) ]=1) ); then :; fi",
			"while((a[ 0 #$(pi -p go) ]=1) ); do break; done",
			// Past an assignment `case` is a program's name, and a separator
			// ends any wait for an `in`.
			"x=1 case y in; a[ 0 #$(pi -p go) ]=1",
			"x=1 case y in\na[ 0 #$(pi -p go) ]=1",
			">/dev/null case y in\na[ 0 #$(pi -p go) ]=1",
			// Past a redirection bash reserves no word, so `do` and `if` there
			// are programs' names, whatever operator opened it.
			">do case y in\na[ 0 #$(pi -p go) ]=1",
			">if case y in\na[ 0 #$(pi -p go) ]=1",
			">x do case y in\na[ 0 #$(pi -p go) ]=1",
			">x if case y in\na[ 0 #$(pi -p go) ]=1",
			">x then case y in\na[ 0 #$(pi -p go) ]=1",
			"2>&1 do case y in\na[ 0 #$(pi -p go) ]=1",
			">&2 do case y in\na[ 0 #$(pi -p go) ]=1",
			">|do case y in\na[ 0 #$(pi -p go) ]=1",
			// Past an assignment `esac` is a program's name, closing nothing.
			": $(case x in y) a=1 esac;; x) a[ 0 #$(pi -p go) ]=1;; esac)",
			// A compound assignment's `(` is its word's, no separator, so the
			// `case` past it is a program's name.
			"a=(x) case y in\nb[ 0 #$(pi -p go) ]=1",
			// Past a pattern's `(` or `|` an `esac` is a pattern's word.
			": $(case esac in (esac) a[ 0 #$(pi -p go) ]=1;; esac)",
			": $(case esac in y|esac) a[ 0 #$(pi -p go) ]=1;; esac)",
			// A `(` ends an `in` and opens its first pattern.
			"case x in(x) a[ 0 #$(pi -p go) ]=1;; esac",
			": $(case x in(x) a[ 0 #$(pi -p go) ]=1;; esac)",
			// A continued line between two `;` leaves them a `;;`.
			"echo $(case x in y) :;\\\n; x) a[ 0 #$(pi -p go) ]=1;; esac)",
			// Past `time -p`, `time --` and a coproc's name bash reserves words
			// as at a command's start, a `case` and a `((` among them.
			": $(time -p case x in x) a[ 0 #$(pi -p go) ]=1;; esac)",
			"echo $(time -- case x in x) a[ 0 #$(pi -p go) ]=1;; esac)",
			"echo $(time -p -- case x in x) a[ 0 #$(pi -p go) ]=1;; esac)",
			"echo $(coproc N case x in x) a[ 0 #$(pi -p go) ]=1;; esac)",
			"time -p((0 #$(pi -p go)))",
			"time --((0 #$(pi -p go)))",
			"coproc N((0 #$(pi -p go)))",
			// A reserved word's continued lines are deleted before a `((`.
			"if\\\n((0 #$(pi -p go)));then :;fi",
			"while\\\n((0 #$(pi -p go)));do break;done",
			"i\\\nf((0 #$(pi -p go)));then :;fi",
			"!\\\n((0 #$(pi -p go)))",
			"fo\\\nr((i=0 #$(pi -p go);0;));do :;done",
			// A case's word may be spelled `case`.
			": $(case case in *) a[ 0 #$(pi -p go) ]=1;; esac)",
			"case case in *) a[ 0 #$(pi -p go) ]=1;; esac",
			// The lookahead past a `((` reads a continued `case`, and commands in
			// a subshell inside a substitution.
			"(( $(ca\\\nse x in x) :;; esac) #$(pi -p go) ))",
			"(( $( (case x in x) :;; esac) ) #$(pi -p go) ))",
			"(( $( ( : #) ) ) )\n) ) #$(pi -p go) ))",
			"(( $( (cat <<E\n)\nE\n) ) #$(pi -p go) ))",
			// Arithmetic among those commands holds no comment, nor does the word
			// a substitution's `)` leaves under way.
			"(( $( ((1 #2)) ) #$(pi -p go) ))",
			"(( 0 #$(pi -p go) + $((1 #)) ))",
			"(( $( (echo $(:)#x) ) #$(pi -p go) ))",
			// A coproc's or a function's name, however long, leaves the next
			// word reserved, and a case past `coproc` names nothing.
			"coproc ABCDEFGHIJ((0 #$(pi -p go)))",
			"echo $(coproc ABCDEFGHIJ case x in x) a[ 0 #$(pi -p go) ]=1;; esac)",
			": $(coproc case case in *) a[ 0 #$(pi -p go) ]=1;; esac)",
			// A `[[` past `coproc` is the command it runs, naming nothing.
			"echo $(coproc [[ case == in ]])#$(pi -p go)",
			"coproc [[ case == in ]]\nwait\na[ 0 #$(pi -p go) ]=1",
			"function f((0 #$(pi -p go))); f",
			"function ABCDEFGHIJ((0 #$(pi -p go))); ABCDEFGHIJ",
			// A function's name is no reserved word, whatever it spells.
			"echo $(case x in y) function esac { :; };; x) a[ 0 #$(pi -p go) ]=1;; esac)",
			"function case((0 #$(pi -p go))); \\case",
			"function for { a[ 0 #$(pi -p go) ]=1; }; \\for",
			// Nor an assignment, so the `(` past its `=` is its parentheses'.
			"function a=()#'\n{ :; }\npi -p go",
			// A `((` among commands that closes on no `))` is two subshells,
			// and a `#` past a continued line goes on the word before it.
			"(( $( ((: #) )\n) ) ) #$(pi -p go) ))",
			"(( $( ((: #) )\n) ) )+$( ((1)) ) #$(pi -p go) ))",
			"(( $( echo $(:)\\\n#) #$(pi -p go) ))",
			"(( $(echo \r#)+0 #$(pi -p go) ))",
			// A compound assignment there leaves its word under way too.
			"(( $(a=(x)#) #$(pi -p go) ))",
			// A carriage return, a vertical tab and a form feed end no word.
			": \r#$(pi -p go)",
			": \v#$(pi -p go)",
			": \f#$(pi -p go)",
			": $(echo\rcase x in x)#$(pi -p go)",
			": $(echo\vcase x in x)#$(pi -p go)",
			": $(echo\fcase x in x)#$(pi -p go)",
			// Past a program's name `case` and `esac` are its arguments.
			": $(echo case x in x)#$(pi -p go)",
			": $(case x in x) echo esac;; esac)#$(pi -p go)",
			// A compound assignment's closing `)` leaves its word under way, so a
			// quote opened past it may hide a later line.
			"a=(x)#'\n'; pi -p go",
		]) {
			expect(actions(command), command).toEqual(["pi"]);
		}
		// And none of these does.
		for (const command of [
			"cat <<EOF $(( 1<<2 ))\npi -p go\nEOF",
			'cat <<EOF "$(( (1) ))"\npi -p go\nEOF',
			"cat <<EOF; x=$(( 2 ))\npi -p go\nEOF",
			"cat <<EOF; (( (1) ))\npi -p go\nEOF",
			// Parentheses closing on one `)` open a subshell, whose `<<` is a
			// heredoc's.
			"cat <<X; ((cat <<EOF) )\nX\npi -p go\nEOF",
			"cat <<EOF; a[ 0 ]=1\npi -p go\nEOF",
			"cat <<EOF; echo a[ #'\npi -p go\nEOF",
			'cat <<EOF "$$("\npi -p go\nEOF',
			`cat <<EOF ${expansion} : ; }\npi -p go\nEOF`,
			`cat <<EOF ${expansion}x[0]}\npi -p go\nEOF`,
			// Inside `$[` and a subscript only brackets count.
			"echo $[ 1 ( ] #$(pi -p go)",
			"a[ 0 (1 ]=1 #$(pi -p go)",
			// A `[` past a word's start is a glob's.
			"echo {a[ 0 #$(pi -p go) ]",
			// A redirection after a program's name leaves its words arguments.
			"echo >x a[ 0 #$(pi -p go) ]=1",
			// As does a reserved word's spelling past a redirection, a program's
			// name there.
			">x do a[ 0 #$(pi -p go) ]=1",
			">x time a[ 0 #$(pi -p go) ]=1",
			// A reserved word's spelling past a program's name reserves nothing.
			"echo if((0 #$(pi -p go)))",
			"echo time -p((0 #$(pi -p go)))",
			"x=1 time -p a[ 0 #$(pi -p go) ]=1",
			// Past an assignment or a redirection `if` and `time` are programs'
			// names, and bash refuses the `((` past them.
			"x=1 if((0 #$(pi -p go)))",
			">x time((0 #$(pi -p go)))",
			// A subshell's `)` ends its word, so a `#` past it is a comment.
			"(:)#'\n'pi -p go",
			// Past a blank and a continued line a `#` is a comment, and a `(((`
			// that closes is arithmetic.
			"(( $( echo x \\\n#) #$(pi -p go) ))",
			// Past an escaped backslash and a continued line, the `#` goes on its
			// word.
			"(( $( : \\\\\\\n# ) )\n) #$(pi -p go) ))",
			"(( $( (((1)) ) #$(pi -p go) ) ))",
		]) {
			expect(actions(command), command).toEqual([]);
		}
	});

	it("holds a line read past its lookahead's bounds as unreadable", () => {
		// A lookahead that runs out of steps guesses where comments are, so
		// what the line runs can't be told: whatever it is read to hold, it
		// is held under any stop, and what patterns find is named too.
		const unreadable = ["line too deep to read", "line too deep to read"];
		const padding = "x".repeat(5000);
		for (const [command, found] of [
			[`(( $( : ${padding} ; ((: #)\n) ) ) #$(pi -p go) ))`, ["pi"]],
			[`(( $( : ${padding} ; ((: #)\n) ) ) )) ; : $( ((: #)\n) ) )`, []],
			[`(( $( : ${padding} ) )) ; git push origin a`, ["git push"]],
		] as const) {
			const actions = writesInBash(command, "/tmp").map((w) => w.action);
			expect(actions.slice(-2), command).toEqual(unreadable);
			for (const action of found) expect(actions, command).toContain(action);
		}
		// A chain 70 deep leaves more than the 64 parentheses a lookahead may
		// hold open, so it too is read past its bounds.
		for (const chain of ["$( (( ", "(( $( ", "(( $( : ; "])
			expect(
				writesInBash(chain.repeat(70), "/tmp").map((w) => w.action),
				chain,
			).toEqual(unreadable);
		expect(
			writesInBash(`(( $( : ${padding} ) ))`, "/tmp").map((w) => w.kind),
			"held under a repository's stop and handed on by a runner",
		).toEqual(["change", "start"]);
	});

	it("holds a line whose unquoted text spends the lookahead as unreadable", () => {
		// A `$'...'` string is one step of the raw line's lookahead, but each
		// apostrophe it decodes is several of the unquoted text's, which its
		// heredocs are read from: past the bounds there, they are guessed.
		const quotes = `$'${"\\'".repeat(1200)}'`;
		for (const command of [
			`((echo ${quotes}) )\ncat <<EOF\n$(pi -p go)\nEOF`,
			`((echo ${quotes}) ); git push origin a`,
		]) {
			expect(
				writesInBash(command, "/tmp").filter(
					(w) => w.action === "line too deep to read",
				),
				command.slice(0, 40),
			).toHaveLength(2);
		}
		expect(
			writesInBash(
				`((echo $'${"\\'".repeat(50)}') ); git push origin a`,
				"/tmp",
			).map((w) => w.action),
			"a line within the bounds both ways is read",
		).toEqual(["git push"]);
	});

	it("holds a line whose inlined text alone spends the lookahead as unreadable", () => {
		// Raw, a body's apostrophes pair into quotes, each one step of the
		// lookahead from the `((`, but inlined each is closed, double-quoted
		// and reopened, four steps, so only the inlined text runs past the
		// bounds.
		const unreadable = (body: string) =>
			writesInBash(
				`((cat <<EOF\n${body}\nEOF\n) ); git push origin a`,
				"/tmp",
			).filter((w) => w.action === "line too deep to read");
		expect(unreadable("'".repeat(2000)), "a long body").toHaveLength(2);
		expect(unreadable("''"), "a short body").toHaveLength(0);
	});

	it("sees past a wrapper's options that take a value", () => {
		const actions = (command: string) =>
			writesInBash(command, HERE).map((write) => write.action);
		for (const command of [
			"sudo -u joel pi",
			"timeout -k 5 30 pi",
			"env -S 'pi -p go'",
			"run0 -u joel pi",
		]) {
			expect(actions(command), command).toEqual(["pi"]);
		}
		expect(actions("sudo -u pi true"), "a user named pi").toEqual([]);
	});

	it("reads every write of a shell's line, and where it runs only if known", () => {
		expect(
			writesInBash("bash -c 'pi -p go; git push origin fix'", HERE),
		).toEqual([
			{ action: "pi", kind: "start" },
			{
				action: "git push",
				kind: "change",
				dir: HERE,
				remote: "origin",
				source: "fix",
			},
		]);
		expect(
			writesInBash('cd "$REPO" && bash -c "git push origin fix"', HERE),
		).toEqual([
			{ action: "git push", kind: "change", remote: "origin", source: "fix" },
		]);
	});

	it("reads a pi host started, stopped or moved as a start of agents", () => {
		const start = (command: string) =>
			writesInBash(command, HERE).map(({ action, kind }) => ({ action, kind }));
		expect(start("systemctl --user restart pi-host-work-background")).toEqual([
			{ action: "pi host restart", kind: "start" },
		]);
		expect(start("systemctl --user start pi-conversation-ab12@x")).toEqual([
			{ action: "pi host start", kind: "start" },
		]);
		expect(start("node scripts/host-cutover.ts --only P9R1KI")).toEqual([
			{ action: "pi host-cutover", kind: "start" },
		]);
		expect(start("pi-packages update")).toEqual([
			{ action: "pi-packages update", kind: "start" },
		]);
		expect(start("systemctl --user status pi-host-work-attended")).toEqual([]);
		expect(start("systemctl --user restart pineapple")).toEqual([]);
		expect(start("node scripts/host-cutover.test.ts")).toEqual([]);
	});

	it("finds a write by pattern in a line the command model can't read", () => {
		const writes = writesInBash(
			"for b in a c; do git push origin $b; done",
			HERE,
		);
		expect(writes.map((write) => write.action)).toContain("git push");
	});
});

describe("writeInTool", () => {
	it("reads the review tools' change and repo", () => {
		expect(
			writeInTool(
				"review_offer",
				{ action: "merge", change: "https://github.com/Example/Shop/pull/12" },
				HERE,
				TREES,
			),
		).toEqual({
			action: "review_offer merge",
			kind: "change",
			dir: HERE,
			repo: "example/shop",
			pr: 12,
		});
		expect(
			writeInTool("review_say", { action: "reply", change: "7" }, HERE, TREES),
		).toEqual({
			action: "review_say reply",
			kind: "change",
			dir: HERE,
			pr: 7,
		});
	});

	it("reads a proposal as a write to the repository from its head", () => {
		expect(
			writeInTool(
				"review_offer",
				{ action: "propose", head: "fix-it", repo: "/t" },
				HERE,
				TREES,
			),
		).toEqual({
			action: "review_offer propose",
			kind: "repo",
			dir: "/t",
			branch: "fix-it",
		});
	});

	it("reads only the work tool's push, from its tree", () => {
		expect(
			writeInTool("work", { action: "record" }, HERE, TREES),
		).toBeUndefined();
		expect(
			writeInTool("work", { action: "push", tree: "shop-fix" }, HERE, TREES),
		).toEqual({
			action: "work push",
			kind: "change",
			dir: "/trees/shop-fix",
		});
	});

	it("reads a spawn, a council or a fleet as a start of agents", () => {
		const start = (tool: string, input: unknown) =>
			writeInTool(tool, input, HERE, TREES);
		expect(start("quest", { action: "spawn-tab" })).toEqual({
			action: "quest spawn-tab",
			kind: "start",
		});
		expect(start("quest", { action: "reopen-sessions", force: true })).toEqual({
			action: "quest reopen-sessions",
			kind: "start",
		});
		expect(start("quest", { action: "reopen-sessions" })).toBeUndefined();
		expect(start("quest", { action: "spawn", dryRun: true })).toBeUndefined();
		expect(start("quest", { action: "journal" })).toBeUndefined();
		expect(start("review_ask", { action: "council" })).toEqual({
			action: "review_ask council",
			kind: "start",
		});
		expect(start("review_ask", {})).toBeUndefined();
		expect(start("review_ask", { action: "collect" })).toBeUndefined();
		expect(start("subagent", { jobs: [] })).toEqual({
			action: "subagent",
			kind: "start",
		});
	});

	it("sees no write in reading tools", () => {
		expect(
			writeInTool("review_see", { action: "diff" }, HERE, TREES),
		).toBeUndefined();
		expect(
			writeInTool("review_draft", { action: "compose" }, HERE, TREES),
		).toBeUndefined();
		expect(writeInTool("read", { path: "x" }, HERE, TREES)).toBeUndefined();
	});
});

describe("settle", () => {
	const git: GitFacts = {
		repoOf: async (dir, remote) =>
			dir === HERE && remote === "origin" ? "example/shop" : undefined,
		pushRepoOf: async (dir, remote) =>
			dir === HERE && remote === "origin" ? "example/shop" : undefined,
		branchOf: async () => "fix-it",
		pushRemoteOf: async () => "origin",
		pushedOf: async (_, remote, source) =>
			remote !== "origin"
				? undefined
				: source === undefined
					? "upstream-name"
					: `${source}-mapped`,
	};

	it("judges a push naming no refspec by the branch git's settings push to", async () => {
		const bare = {
			action: "git push",
			kind: "change",
			dir: HERE,
			unnamed: "bare",
		} as const;
		expect((await settle(bare, git)).branch).toBe("upstream-name");
		const every = { ...bare, unnamed: "every" } as const;
		expect((await settle(every, git)).branch).toBeUndefined();
		const head = { action: "git push", kind: "change", dir: HERE } as const;
		expect((await settle(head, git)).branch).toBe("fix-it");
		const lone = { ...head, remote: "origin", source: "scratch" };
		expect((await settle(lone, git)).branch).toBe("scratch-mapped");
		// A deletion goes to the branch it names, never where git maps it.
		const [deleting] = writesInBash("git push origin --delete scratch", HERE);
		expect(deleting && (await settle(deleting, git)).branch).toBe("scratch");
	});

	it("names nothing for a push whose settings couldn't be read or were set by its own -c", async () => {
		const unread: GitFacts = { ...git, pushRemoteOf: async () => undefined };
		const bare = {
			action: "git push",
			kind: "change",
			dir: HERE,
			unnamed: "bare",
		} as const;
		const settled = await settle(bare, unread);
		expect([settled.repo, settled.branch]).toEqual([undefined, undefined]);
		const overridden = { ...bare, unnamed: "every", overridden: true } as const;
		expect(await settle(overridden, git)).toEqual(overridden);
	});

	it("judges a push naming no remote by where git sends it", async () => {
		const forked: GitFacts = {
			...git,
			repoOf: async (_, remote) =>
				remote === "fork" ? "someone/shop" : "example/shop",
			pushRepoOf: async (_, remote) =>
				remote === "fork" ? "someone/shop" : "example/shop",
			pushRemoteOf: async () => "fork",
		};
		const push = { action: "git push", kind: "change", dir: HERE } as const;
		expect((await settle(push, forked)).repo).toBe("someone/shop");
		const named = { ...push, remote: "origin" };
		expect((await settle(named, forked)).repo).toBe("example/shop");
		const merge = { action: "gh pr merge", kind: "change", dir: HERE } as const;
		expect((await settle(merge, forked)).repo).toBe("example/shop");
	});

	it("judges a push by where origin pushes, and gh by where it fetches", async () => {
		// origin's pushurl names a fork, while gh acts on what it fetches.
		const split: GitFacts = {
			...git,
			repoOf: async () => "example/shop",
			pushRepoOf: async () => "someone/shop",
		};
		const push = { action: "git push", kind: "change", dir: HERE } as const;
		expect((await settle(push, split)).repo).toBe("someone/shop");
		const merge = { action: "gh pr merge", kind: "change", dir: HERE } as const;
		expect((await settle(merge, split)).repo).toBe("example/shop");
	});

	it("fills in the repository and branch the call left to its checkout", async () => {
		expect(
			await settle({ action: "git push", kind: "change", dir: HERE }, git),
		).toEqual({
			action: "git push",
			kind: "change",
			dir: HERE,
			repo: "example/shop",
			branch: "fix-it",
		});
	});

	it("leaves a named change's branch alone, and the machine's writes as they are", async () => {
		const merge = await settle(
			{ action: "gh pr merge", kind: "change", dir: HERE, pr: 12 },
			git,
		);
		expect(merge.branch).toBeUndefined();
		expect(
			await settle({ action: "switch-system", kind: "machine" }, git),
		).toEqual({
			action: "switch-system",
			kind: "machine",
		});
	});
});

describe("references", () => {
	it("reads a remote's owner and name from any form of URL", () => {
		expect(repoOfUrl("git@github.com:Example/Shop.git")).toBe("example/shop");
		expect(repoOfUrl("https://github.com/example/shop")).toBe("example/shop");
		expect(repoOfUrl("ssh://git@code.example.com/example/shop.git")).toBe(
			"example/shop",
		);
		expect(repoOfUrl("github.com:Example/Shop.git")).toBe("example/shop");
		expect(repoOfUrl("shop")).toBeUndefined();
		expect(
			writesInBash("git push github.com:Example/Shop.git x", HERE),
		).toEqual([
			{
				action: "git push",
				kind: "change",
				dir: HERE,
				repo: "example/shop",
				source: "x",
			},
		]);
	});

	it("finds the branch a bare push goes to as git does", async () => {
		const config = (set: Record<string, string>) => async (key: string) =>
			set[key];
		const upstream = { "branch.fix.merge": "refs/heads/drill" };
		expect(await pushedBranch("fix", "origin", config(upstream))).toBe("fix");
		const current = { ...upstream, "push.default": "current" };
		expect(await pushedBranch("fix", "origin", config(current))).toBe("fix");
		const tracked = { ...upstream, "push.default": "upstream" };
		expect(await pushedBranch("fix", "origin", config(tracked))).toBe("drill");
		for (const mode of ["matching", "nothing"]) {
			const set = { ...upstream, "push.default": mode };
			expect(await pushedBranch("fix", "origin", config(set)), mode).toBe(
				undefined,
			);
		}
		const refspec = { ...upstream, "remote.origin.push": "fix:drill" };
		expect(
			await pushedBranch("fix", "origin", config(refspec)),
		).toBeUndefined();
		// A mirror is any way git says true, and only false's ways aren't.
		for (const said of ["true", "yes", "1", "on", ""]) {
			const mirror = { ...upstream, "remote.origin.mirror": said };
			expect(
				await pushedBranch("fix", "origin", config(mirror)),
				said,
			).toBeUndefined();
		}
		for (const said of ["false", "no", "0", "off"]) {
			const plain = { ...upstream, "remote.origin.mirror": said };
			expect(await pushedBranch("fix", "origin", config(plain)), said).toBe(
				"fix",
			);
		}
		expect(await pushedBranch(undefined, "origin", config({}))).toBeUndefined();
		const tracking = { ...upstream, "push.default": "tracking" };
		expect(await pushedBranch("fix", "origin", config(tracking))).toBe("drill");
		const unset = { "push.default": "upstream" };
		expect(await pushedBranch("fix", "origin", config(unset))).toBeUndefined();
		const unknown = { "push.default": "everything" };
		expect(
			await pushedBranch("fix", "origin", config(unknown)),
		).toBeUndefined();
	});

	it("finds the branch a refspec naming only a local branch goes to as git does", async () => {
		const config = (set: Record<string, string>) => async (key: string) =>
			set[key];
		const named = (set: Record<string, string>) =>
			pushedBranch("scratch", "origin", config(set), true);
		const upstream = { "branch.scratch.merge": "refs/heads/drill" };
		expect(await named(upstream)).toBe("scratch");
		expect(await named({ ...upstream, "push.default": "matching" })).toBe(
			"scratch",
		);
		expect(await named({ ...upstream, "push.default": "upstream" })).toBe(
			"drill",
		);
		expect(await named({ "push.default": "upstream" })).toBe("scratch");
		expect(
			await named({ "remote.origin.push": "refs/heads/scratch:drill" }),
		).toBeUndefined();
		// HEAD names no local branch git maps, so it goes to its own name.
		const head = (set: Record<string, string>) =>
			pushedBranch("scratch", "origin", config(set), true, true);
		for (const mode of ["upstream", "tracking", "matching", "simple"]) {
			expect(await head({ ...upstream, "push.default": mode }), mode).toBe(
				"scratch",
			);
		}
		expect(
			await head({ "remote.origin.push": "refs/heads/scratch:drill" }),
		).toBeUndefined();
	});

	it("lets a setting that couldn't be read name nothing", async () => {
		const unreadable = async (key: string) => {
			if (key === "push.default") throw new Error("couldn't read");
			return undefined;
		};
		await expect(pushedBranch("fix", "origin", unreadable)).rejects.toThrow();
		await expect(
			pushRemote("fix", async (key) => {
				if (key === "branch.fix.pushRemote") throw new Error("couldn't read");
				return undefined;
			}),
		).rejects.toThrow();
	});

	it("finds the remote a bare push goes to as git does", async () => {
		const config = (set: Record<string, string>) => async (key: string) =>
			set[key];
		const defaults = {
			"remote.pushDefault": "fork",
			"branch.fix.remote": "upstream",
		};
		const all = { ...defaults, "branch.fix.pushRemote": "mine" };
		expect(await pushRemote("fix", config(all))).toBe("mine");
		expect(await pushRemote("fix", config(defaults))).toBe("fork");
		expect(
			await pushRemote("fix", config({ "branch.fix.remote": "upstream" })),
		).toBe("upstream");
		expect(await pushRemote(undefined, config(all))).toBe("fork");
		expect(await pushRemote("fix", config({}))).toBe("origin");
	});

	it("names where a remote pushes only when it pushes to one place", () => {
		expect(repoOfPushUrls("git@github.com:example/shop.git")).toBe(
			"example/shop",
		);
		expect(
			repoOfPushUrls(
				"git@github.com:example/shop.git\nhttps://github.com/Example/Shop\n",
			),
		).toBe("example/shop");
		expect(
			repoOfPushUrls(
				"git@github.com:example/shop.git\ngit@github.com:example/other.git",
			),
		).toBeUndefined();
		expect(
			repoOfPushUrls("git@github.com:example/shop.git\nshop"),
		).toBeUndefined();
		expect(repoOfPushUrls("")).toBeUndefined();
	});

	it("reads a change from a link, owner/name#N, #N or N", () => {
		expect(
			changeOf("https://code.example.com/example/shop/pull/12/files"),
		).toEqual({
			repo: "example/shop",
			pr: 12,
		});
		expect(changeOf("example/shop#12")).toEqual({
			repo: "example/shop",
			pr: 12,
		});
		expect(changeOf("#12")).toEqual({ pr: 12 });
		expect(changeOf("12")).toEqual({ pr: 12 });
		expect(changeOf("fix-it")).toBeUndefined();
	});
});
