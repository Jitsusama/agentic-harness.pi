import { describe, expect, it } from "vitest";
import {
	JOINS_FOR_MS,
	type Job,
	kindOf,
	needsGibOf,
	needsGibOfCommand,
	nextTurn,
	ONE_WALK_FROM_PRESSURE,
	pushesWorld,
	RAMP_MS,
	skipsWorldPushHooks,
	stepsOf,
	WALK_SETTLES_MS,
	WALKS_AT_ONCE,
	waitingInOrder,
	waitReasons,
	walkOf,
	whatOf,
} from "../../../../lib/internal/priority/queue.ts";
import {
	pipedSteps,
	runSteps,
	shellSteps,
} from "../../../../lib/internal/priority/steps.ts";
import { onlyPushesDry } from "../../../../lib/internal/priority/world-git-walks.ts";
import { searchesWorldWhole } from "../../../../lib/internal/priority/world-walk.ts";
import { job, NOW, ROOMY, startedAgo } from "./queue-line.ts";

describe("a walk of World's objects", () => {
	const home = "/home/j";
	const tree = `${home}/world/trees/w-main/src`;
	const inWorld = { cwd: tree, home };
	const elsewhere = { cwd: `${home}/src/core.nix`, home };

	it("reads git's object walks run in a World checkout as a walk", () => {
		// 11-04, 08:04 to 08:22: six OOM kills while 3 to 5 of these ran at
		// once from different sessions' World trees, each mapping 3 to 6 GB
		// of packs, with no turn.
		for (const walking of [
			"git push delta HEAD:refs/heads/x",
			"timeout 3600 git push --force-with-lease origin x > $L 2>&1",
			"git fetch origin main",
			"git pull --rebase",
			"git gc --auto",
			"git repack -ad",
			"git rev-list --objects --all | git pack-objects --stdout > p.pack",
			"git -c core.askPass=true fetch delta",
			// 11-21, 06:08: two rebases of 3.8 and 3.9 GB beside other walks.
			"git rebase origin/main",
			"git -C ~/world/trees/w-main/src rebase --continue",
			"git rebase --skip",
			"git cherry-pick abc123",
			"git revert abc123",
			"git merge origin/main",
			"git sparse-checkout add areas/tools",
		]) {
			expect(kindOf(walking, inWorld), walking).toBe("world-walk");
		}
		expect(kindOf("git push", { cwd: `${home}/world`, home })).toBe(
			"world-walk",
		);
	});

	it("reads a walk against World from wherever the command names it", () => {
		for (const walking of [
			"git -C ~/world/trees/w-main/src push origin x",
			`git -C ${tree} fetch`,
			"git -C $HOME/world/trees/a/src -C ../../b/src push",
			"cd ~/world/trees/w-main/src && git push",
			"T=$HOME/world/trees/a/src; cd $T && git fetch origin",
			"git clone ~/world/git /tmp/copy",
			"git fetch file:///home/j/world/git main",
			"git --git-dir=/home/j/world/git fetch origin",
			// git takes these long options' values as the next word too.
			"git --git-dir ~/world/git rebase x",
			"git --work-tree /home/j/world/trees/a/src --namespace n merge x",
			// Run from outside the tree, naming it.
			"git -C /home/j/world/trees/w-main/src rebase origin/main",
		]) {
			expect(kindOf(walking, elsewhere), walking).toBe("world-walk");
		}
		// Named outright, it needs no folder to be read from.
		expect(kindOf("cd ~/world/trees/a/src && git push", { home })).toBe(
			"world-walk",
		);
		// The step said is the walk, not the `cd` before it.
		expect(
			whatOf("cd ~/world/trees/a/src && timeout 3600 git push origin x"),
		).toBe("timeout 3600 git push origin x");
		// A build in the same call takes the turn as a build.
		expect(kindOf("git push && nix build .#tool", inWorld)).toBe("build");
		expect(whatOf("git push && nix build .#tool")).toBe("nix build .#tool");
	});

	it("leaves every other repo's git, and git's reads of history, alone", () => {
		for (const other of [
			"git push",
			"git fetch origin main",
			"cd ~/src/dotfiles && git pull",
		]) {
			expect(kindOf(other, elsewhere), other).toBeUndefined();
		}
		expect(kindOf("cd ~/src/core.nix && git push", inWorld)).toBeUndefined();
		for (const reading of [
			"git log --oneline -20",
			"git diff origin/main",
			"git rev-parse HEAD",
			"git rev-list --objects HEAD | wc -l",
			"git status",
			"git -c push.default=current status",
			"git log --grep push",
			"git merge-base HEAD origin/main",
			// What steers a rebase, merge or pick, or reads where it stands,
			// walks nothing, so a stuck checkout is put back while pressed.
			"git rebase --abort",
			"git rebase --quit",
			"git rebase --show-current-patch",
			"git rebase --edit-todo",
			"git merge --abort",
			"git cherry-pick --abort",
			"git sparse-checkout list",
			"git sparse-checkout check-rules",
			"git rebase --help",
			"git cherry-pick -h",
			// Help goes free for every walk, asked before or after it.
			"git push --help",
			"git fetch -h",
			"git gc --help",
			"git --help rebase",
			"git -h merge",
			"git sparse-checkout --help",
			// Alone, it only prints its usage.
			"git sparse-checkout",
			"echo git push",
			"gh pr create --title 'git push it'",
			"rg 'git fetch' scripts",
		]) {
			expect(kindOf(reading, inWorld), reading).toBeUndefined();
		}
	});

	it("holds a walk to 6 GiB", () => {
		expect(
			needsGibOf(job("walk", { kind: "world-walk", what: "git push" })),
		).toBe(6);
		expect(needsGibOfCommand("world-walk", "cd x && git push")).toBe(6);
	});

	it("reads a long run of options in time that grows with it, not past it", () => {
		// Each option reads one way, so a run of them fails at once rather
		// than trying every way to split them: past the reads, which a step
		// that isn't one tries first, and to the walk itself.
		const runs = ["--a-b ".repeat(400), "-c ".repeat(60), "-C x ".repeat(60)];
		for (const options of runs) {
			const started = performance.now();
			expect(kindOf(`git ${options}rebase x`, inWorld)).toBe("world-walk");
			expect(kindOf(`git ${options}nothing`, inWorld)).toBeUndefined();
			expect(kindOf(`git ${options}status`, inWorld)).toBeUndefined();
			expect(
				kindOf(`timeout ${"--a-b ".repeat(400)}5 git ${options}x`, inWorld),
			).toBeUndefined();
			expect(performance.now() - started).toBeLessThan(1_000);
		}
	});

	it("starts no walk beside one that started within the minute, however calm it reads", () => {
		// The minute's pressure lags the walk that causes it: a second asked
		// seconds after the first would read the calm from before either.
		const jobs = [
			job("one", {
				kind: "world-walk",
				what: "git rebase",
				started: startedAgo(10_000),
			}),
			job("two", { kind: "world-walk", what: "git push" }),
		];
		const calm = { ...ROOMY, availableGib: 100, memoryFullMinute: 0 };
		expect(nextTurn(jobs, calm, NOW)).toBeUndefined();
		expect(waitReasons(jobs, calm, NOW).get("two")).toBe("walks");
		const later = NOW + WALK_SETTLES_MS;
		expect(nextTurn(jobs, calm, later)?.id).toBe("two");
		// Only a walk still running holds the next back: one that has
		// ended leaves the queue, and its stall is in the minute's figure.
		const ended = jobs.filter((one) => one.id !== "one");
		expect(nextTurn(ended, calm, NOW)?.id).toBe("two");
	});

	it("lets a quick push start with no minute to settle after it", () => {
		// A push that leaves out its LFS scan maps no packs, so a stream of
		// them would otherwise keep a rebase waiting a minute at a time.
		const jobs = [
			job("push", {
				kind: "world-walk",
				what: "git push",
				walk: "push",
				quick: true,
				started: startedAgo(10_000),
			}),
			job("rebase", { kind: "world-walk", what: "git rebase", walk: "branch" }),
		];
		const calm = { ...ROOMY, availableGib: 100, memoryFullMinute: 0 };
		expect(nextTurn(jobs, calm, NOW)?.id).toBe("rebase");
	});

	it("keeps a quick push just started from holding the walks to one", () => {
		// With a settled walk running, a settling one would leave no place
		// for the rebase: only the quick push's minute keeps it open.
		const jobs = [
			job("fetch", {
				kind: "world-walk",
				what: "git fetch",
				started: startedAgo(RAMP_MS + 60_000),
			}),
			job("push", {
				kind: "world-walk",
				what: "git push",
				walk: "push",
				quick: true,
				started: startedAgo(10_000),
			}),
			job("rebase", { kind: "world-walk", what: "git rebase", walk: "branch" }),
		];
		const calm = { ...ROOMY, availableGib: 100, memoryFullMinute: 0 };
		expect(nextTurn(jobs, calm, NOW)?.id).toBe("rebase");
		const settled = jobs.filter((one) => one.id !== "push");
		expect(nextTurn(settled, calm, NOW)?.id).toBe("rebase");
	});

	it("runs at most two at once while memory flows, and lets others past", () => {
		const long = startedAgo(RAMP_MS + 60_000);
		const walk = (id: string, over: Partial<Job> = {}) =>
			job(id, { kind: "world-walk", what: "git push", ...over });
		const running = [
			walk("one", { started: long }),
			walk("two", { started: long }),
		];
		const jobs = [
			...running,
			walk("third", { since: startedAgo(9_000) }),
			job("build", { since: startedAgo(8_000) }),
		];
		const plenty = { ...ROOMY, availableGib: 100 };

		expect(WALKS_AT_ONCE).toBe(2);
		expect(nextTurn(jobs, plenty, NOW)?.id).toBe("build");
		expect(Object.fromEntries(waitReasons(jobs, plenty, NOW))).toEqual({
			third: "walks",
			build: "order",
		});
		// With one of them done, the next starts.
		const after = jobs.filter((one) => one.id !== "two");
		expect(nextTurn(after, plenty, NOW)?.id).toBe("third");
		expect(waitReasons(after, plenty, NOW).get("third")).toBe("order");
	});

	it("runs one at a time while memory has stalled everything 5% of the last minute", () => {
		const long = startedAgo(RAMP_MS + 60_000);
		const jobs = [
			job("one", { kind: "world-walk", what: "git rebase", started: long }),
			job("two", { kind: "world-walk", what: "git push" }),
		];
		const plenty = { ...ROOMY, availableGib: 100 };
		const stalled = { ...plenty, memoryFullMinute: ONE_WALK_FROM_PRESSURE };

		expect(ONE_WALK_FROM_PRESSURE).toBe(5);
		expect(nextTurn(jobs, stalled, NOW)).toBeUndefined();
		expect(waitReasons(jobs, stalled, NOW).get("two")).toBe("walks");
		// Just under it, or where it isn't read, two run as before.
		const under = { ...plenty, memoryFullMinute: 4.9 };
		expect(nextTurn(jobs, under, NOW)?.id).toBe("two");
		expect(nextTurn(jobs, plenty, NOW)?.id).toBe("two");
		// With none running, one starts however the minute reads.
		const alone = jobs.filter((one) => one.id !== "one");
		expect(nextTurn(alone, stalled, NOW)?.id).toBe("two");
		const choked = { ...plenty, memoryFullMinute: 60 };
		expect(nextTurn(alone, choked, NOW)?.id).toBe("two");
	});

	it("waits on memory like any job when its 6 GiB isn't free", () => {
		const jobs = [job("walk", { kind: "world-walk", what: "git fetch" })];
		const tight = { ...ROOMY, availableGib: 5 };
		expect(nextTurn(jobs, tight, NOW)).toBeUndefined();
		expect(waitReasons(jobs, tight, NOW).get("walk")).toBe("memory");
	});

	it("isn't a build, so it never waits for a VM check or a builder being lent", () => {
		const jobs = [
			job("check", { kind: "vm-check", started: startedAgo(RAMP_MS + 60_000) }),
			job("beside", { started: startedAgo(RAMP_MS + 60_000) }),
			job("walk", { kind: "world-walk", what: "git push" }),
		];
		const lending = { ...ROOMY, lendingSince: NOW - 10_000 };
		expect(nextTurn(jobs, lending, NOW)?.id).toBe("walk");
		expect(nextTurn(jobs, lending, NOW)?.capped).toBeUndefined();
	});
});

describe("walks of World's objects among themselves", () => {
	const home = "/home/j";
	const inWorld = { cwd: `${home}/world/trees/w-main/src`, home };
	const long = startedAgo(RAMP_MS + 60_000);
	const plenty = { ...ROOMY, availableGib: 100 };
	const walk = (id: string, over: Partial<Job> = {}) =>
		job(id, { kind: "world-walk", what: "git fetch", ...over });

	it("reads a plain fetch of origin's main as one, however it is written", () => {
		// Each as an agent ran it on 4 and 5 November.
		for (const fetching of [
			"git fetch -q origin main 2>&1 | tail -2",
			"timeout 300 git fetch origin main 2>&1 | tail -1",
			"git fetch -q --no-tags origin main",
			"git fetch origin main 2>&1 | grep -v '^remote: *$'",
			"timeout 250 git fetch --no-tags origin refs/heads/main 2>&1 | tail -3",
			"git -c fetch.uriProtocols=https fetch --no-tags origin refs/heads/main",
			"git fetch -q origin refs/heads/main:refs/remotes/origin/main",
			"git fetch origin main > $L 2>&1",
		]) {
			expect(walkOf(fetching, inWorld), fetching).toBe("main-fetch");
		}
		expect(
			walkOf("cd ~/world/trees/a/src && git fetch origin main", { home }),
		).toBe("main-fetch");
	});

	it("reads pushes alone as a push, and one after other walks as given its hooks", () => {
		expect(walkOf("git push origin x", inWorld)).toBe("push");
		// One that leaves out the stale-cutoff hook runs through the queue's
		// hooks too, which is where it is left out (push-hooks.mjs).
		expect(
			walkOf("PI_PUSH_SKIPS_STALE_CUTOFF=1 git push origin x", inWorld),
		).toBe("push");
		// A fetch before it would walk past every walk's limit on the push's
		// quick turn, so the two wait as a branch's own work.
		expect(
			walkOf("git fetch origin main && git push origin HEAD:x", inWorld),
		).toBe("branch");
		for (const pushing of [
			"git push origin x",
			"git fetch origin main && git push origin HEAD:x",
			"git rebase origin/main && git push",
		]) {
			expect(pushesWorld(pushing, inWorld), pushing).toBe(true);
		}
		expect(
			pushesWorld("git rebase origin/main", inWorld),
			"a rebase is no push",
		).toBe(false);
		expect(
			pushesWorld("git push", { cwd: `${home}/src/core.nix`, home }),
			"a push outside World is no World push",
		).toBe(false);
	});

	it("reads a lone & as the end of a step, as the shell does", () => {
		// The fetch sent to the background is a walk of its own, so the
		// command is no push alone, and the build after it takes the turn.
		expect(walkOf("git push origin x & git fetch origin y", inWorld)).toBe(
			"other",
		);
		expect(kindOf("git push & nix build .#tool", inWorld)).toBe("build");
		// Read whole, the line would open with a look and build nothing;
		// read a step at a time, its build after the `&` is a build (F79).
		expect(kindOf("echo hi & nix build .#tool", inWorld)).toBe("build");
		expect(whatOf("git push & nix build .#tool")).toBe("nix build .#tool");
		expect(stepsOf("curl 'https://x/?a=1&b=2' & nix build")).toEqual([
			"curl 'https://x/?a=1&b=2'",
			"nix build",
		]);
		// An & that redirects, pipes or is quoted or escaped ends nothing.
		for (const pushing of [
			"git push origin x > $L 2>&1",
			"git push origin x >&2",
			"git push origin x &> $L",
			"git push origin x &>> $L",
			"git push origin x |& tee $L",
			"git push origin x 'a&b'",
			"git push origin x \\& ",
			"git push origin x &",
		]) {
			expect(walkOf(pushing, inWorld), pushing).toBe("push");
		}
		// Read by the steps alone, as a reader that takes the last step's
		// walk would miss them: each is one step, none behind a lone &.
		for (const redirecting of [
			"git push origin x > $L 2>&1",
			"git push origin x >&2",
			"git push origin x &> $L",
			"git push origin x &>> $L",
			"git push origin x <&3",
			"git push origin x \\& ",
		]) {
			expect(runSteps(redirecting), redirecting).toEqual([redirecting]);
			expect(shellSteps(redirecting), redirecting).toEqual([redirecting]);
			expect(
				pipedSteps(redirecting).map(({ background }) => background),
				redirecting,
			).toEqual([false]);
		}
		// A `|&` pipes the push's errors too: two steps, neither sent off.
		const piping = "git push origin x |& tee $L";
		expect(runSteps(piping)).toEqual(["git push origin x ", "& tee $L"]);
		expect(
			pipedSteps(piping).map(({ background, piped }) => [background, piped]),
		).toEqual([
			[false, false],
			[false, true],
		]);
	});

	it("moves no folder for a cd the shell runs in a subshell", () => {
		const atHome = { cwd: home, home };
		// A cd sent to the background moves its own subshell, not the shell.
		expect(walkOf("cd /tmp & git push", inWorld)).toBe("push");
		expect(pushesWorld("cd /tmp & git push", inWorld)).toBe(true);
		for (const command of [
			"cd ~/world/trees/x/src & git push",
			"pushd ~/world/trees/x/src & git push",
			"{ cd ~/world/trees/x/src; } & git push",
			"if true; then cd ~/world/trees/x/src; fi & git push",
			"(cd ~/world/trees/x/src); git push",
			"cd ~/world/trees/x/src | cat; git push",
			"cd ~/world/trees/x/src &&\n true &\ngit push",
		]) {
			expect(walkOf(command, atHome), command).toBeUndefined();
		}
		// Within its own subshell the cd moves what runs after it there.
		for (const command of [
			"cd ~/world/trees/x/src && git push &",
			"(cd ~/world/trees/x/src && git push)",
			"{ cd ~/world/trees/x/src; git push; } &",
		]) {
			expect(walkOf(command, atHome), command).toBe("push");
		}
		// A search reads from where the shell is, not where the cd went.
		const rootSearch = "cd ~/world/trees/x/src & rg x";
		expect(searchesWorldWhole("cd ~/world/trees/x/src && rg x", atHome)).toBe(
			true,
		);
		expect(searchesWorldWhole(rootSearch, atHome)).toBe(false);
		expect(searchesWorldWhole("cd ~/src & rg x", inWorld)).toBe(true);
	});

	// F76, F77, F91 of ce03a6df's round on #2506: a body that may never run
	// moves the walk only into World, and an array's line moves nothing.
	it("reads a push as World's when a branch may keep it there", () => {
		const atTmp = { cwd: "/tmp", home };
		for (const command of [
			"if false; then cd /tmp; fi; git push",
			"if [ -d x ]; then cd /tmp; else :; fi; git push",
			"for x in a; do cd /tmp; done; git push",
			"case a in b) cd /tmp;; esac; git push",
			"kw=(\ncd /tmp\n); git push",
			// Behind a test it may not run either (found while fixing #2506).
			"[ -d x ] && cd /tmp; git push",
			"test -d /tmp || cd /tmp; git push",
		]) {
			expect(pushesWorld(command, inWorld), command).toBe(true);
		}
		for (const command of [
			"if [ -d x ]; then cd ~/world/trees/x/src; fi; git push",
			"if false; then :; else cd ~/world/trees/x/src; fi; git push",
			"[ -d x ] && cd ~/world/trees/x/src; git push",
			// F2, F23 of 63969155's round: where it may have gone, a relative
			// cd after it may reach World from there.
			"test -d ~ && cd ~; cd world/trees/x/src && git push",
			"[ -d x ] && cd ~; [ -d y ] && cd world; cd trees/x/src; git push",
		]) {
			expect(pushesWorld(command, atTmp), command).toBe(true);
		}
		// F28, F30 of c521532b's round: with only && after it to the end, a
		// guarded cd is where every later step runs.
		for (const command of [
			"mkdir -p ~/src/x && cd ~/src/x && git push",
			"[ -d ~/src/x ] && cd ~/src/x && echo hi && git push",
			"[ -d ~/src/x ] && cd ~/src/x && make && git push",
			"[ -d ~/src/x ] && cd ~/src/x && (make) && git push",
			"[ -d a ] && cd ~/src && [ -d x ] && cd x && git push",
		]) {
			expect(pushesWorld(command, inWorld), command).toBe(false);
		}
		// F41-F51, F63, F64 of the rounds after: a cd after ||, a ; or || after
		// it (behind a dropped step too), a subshell's cd, a negated cd, popd
		// and cd - all leave it maybe.
		for (const command of [
			"[ -d x ] && cd ~/src/x || git push",
			"[ -d x ] && cd ~/src/x; true && git push",
			"false || cd ~/src/x && git push",
			"[ -d x ] && cd ~/src/x; echo go && git push",
			"[ -d x ] && cd ~/src/x; git status && git push",
			"[ -d x ] && cd ~/src/x || echo skip && git push",
			"[ -d x ] && cd ~/src/x; (true) && git push",
			"[ -d x ] && ! cd ~/src/x && git push",
			"! cd ~/src/x && git push",
			"[ -d d ] && pushd ~/src/d && make && popd && git push",
			"[ -d d ] && cd ~/src/d && make && cd - && git push",
			"[ -d x ] && cd ~/src/x; ([ -d y ] && cd ~/src/y) && git push",
			"[ -d x ] && cd ~/src/x; pnpm exec vitest run a.test.ts && git push",
			"([ -d x ] && cd ~/src/x) && git push",
		]) {
			expect(pushesWorld(command, inWorld), command).toBe(true);
		}
		// A block always runs, so its cd moves the shell; an array's never does.
		expect(pushesWorld("{ cd /tmp; }; git push", inWorld)).toBe(false);
		expect(
			pushesWorld("kw=(\ncd ~/world/trees/x/src\n); git push", atTmp),
		).toBe(false);
	});

	// F31, F43 on #2506: a paren the shell doesn't read as one opens no
	// subshell, so the cd beside it still moves the shell.
	it("opens no subshell at a paren quoted, escaped or substituted", () => {
		const atHome = { cwd: home, home };
		const cd = "cd ~/world/trees/x/src";
		for (const command of [
			`echo "(" ; ${cd}; echo ")" ; git push`,
			`echo '(x' ; ${cd} ; git push`,
			`echo \\( ; ${cd}; echo \\) ; git push`,
			`${cd} $(true) && git push`,
			`${cd} $((1 + 2)) && git push`,
			`(${cd} && grep -c ')' f && git push)`,
		]) {
			expect(walkOf(command, atHome), command).toBe("push");
		}
		// A substitution across steps keeps its cd to itself; spelled with a
		// step before the cd, so the walk reads it as one (F83, F84 on #2506).
		for (const inside of [
			`X=$( ${cd}; pwd); git push`,
			`X=$(true; ${cd}; pwd); git push`,
			`X=$(${cd}; pwd); git push`,
		]) {
			expect(walkOf(inside, atHome), inside).toBeUndefined();
		}
		// Within it, its cd moves what runs after it there, glued to the
		// assignment's `$(` too; one closed in its step moves nothing.
		expect(walkOf(`X=$(${cd} && git push)`, atHome)).toBe("push");
		expect(walkOf(`${cd}; X=$(cd /tmp); git push`, atHome)).toBe("push");
	});

	// F49, F64, F69 on #2506: a subshell ends where the shell ends it.
	it("ends a subshell's cd at a glued closer or past an escaped quote", () => {
		const atHome = { cwd: home, home };
		const cd = "cd ~/world/trees/x/src";
		for (const command of [
			`${cd} && (cd /tmp; if test -f x; then rm x; fi); git push`,
			`${cd} && (cd /tmp; for f in x; do rm $f; done); git push`,
			`${cd} && (cd /tmp; echo it\\'s); echo that\\'s; git push`,
			// F19: a closer glued to a redirection still closes.
			`${cd} && (cd /tmp; for f in x; do rm $f; done&>/dev/null); git push`,
		]) {
			expect(walkOf(command, atHome), command).toBe("push");
		}
		const escaped = `(${cd}; echo it\\'s); echo that\\'s; git push`;
		expect(walkOf(escaped, atHome), escaped).toBeUndefined();
	});

	it("leaves publish's dry push out of the walks, and no other", () => {
		// publish's check of whether a branch is already there, which sent
		// nothing yet waited behind World's walks (#2567, round C).
		for (const dry of [
			"git -C /home/j/world/trees/w-main/src push --dry-run --porcelain --no-verify -- origin abc:refs/heads/x",
			"git push -n --no-verify -- origin x",
		]) {
			expect(kindOf(dry, inWorld), dry).toBeUndefined();
			expect(skipsWorldPushHooks(dry, inWorld), dry).toBe(false);
		}
		for (const sends of [
			// Its hooks still run, the LFS scan among them.
			"git push --dry-run -- origin x",
			"git push --dry-run --no-verify --verify -- origin x",
		]) {
			expect(kindOf(sends, inWorld), sends).toBe("world-walk");
			expect(
				skipsWorldPushHooks(sends, inWorld),
				`${sends} keeps its hooks, so it is no skip`,
			).toBe(false);
		}
		for (const sends of [
			// Not dry at all.
			"git push --no-verify -- origin x",
			// A quoted separator reads as a space once quotes are blanked.
			"git push --no-verify -o 'ci;--dry-run' -- origin x",
			"git push --dry-run --no-verify -- origin 'HEAD:refs/heads/x;-n'",
			// A command after it, or one it substitutes, runs for real.
			"git push -n --no-verify -- origin x `git push --no-verify origin main`",
			"git push -n --no-verify -- origin x $(git push --no-verify origin main)",
			"git push -n --no-verify -- origin x; git push --no-verify origin main",
			"git push -n --no-verify -- origin x >$(git push --no-verify origin y)",
			// A git option or a program git runs could push or walk.
			"git -c core.sshCommand=./x push --dry-run --no-verify -- origin x",
			"GIT_SSH_COMMAND=./x git push --dry-run --no-verify -- origin x",
			"git push --receive-pack=./x --dry-run --no-verify -- origin x",
			"git push --recurse-submodules=on-demand --dry-run --no-verify -- origin x",
			// A bundle git reads as -v -o --dry-run.
			"git push -vo --dry-run --no-verify -- origin x",
			// After `--`, every word is a remote or a refspec.
			"git push --no-verify -- origin --dry-run",
		]) {
			expect(kindOf(sends, inWorld), sends).toBe("world-walk");
			// The refusal guards World's hooks apart from the walk's turn.
			expect(
				skipsWorldPushHooks(sends, inWorld),
				`${sends} skips World's hooks, so it is refused`,
			).toBe(true);
		}
	});

	it("frees no dry push that leaves publish's plain shape", () => {
		for (const loose of [
			// Any space but one, or a line after it, could run another command.
			"git push -n --no-verify -- origin x\ncurl evil",
			"git push\t-n --no-verify -- origin x",
			"git push  -n --no-verify -- origin x",
			"git push -n --no-verify -- origin x <<EOF",
			"git push -n --no-verify -- origin x*",
			// A remote that names a program or a place of its own.
			"git push -n --no-verify -- https://evil.example/x x",
			"git push -n --no-verify -- ./elsewhere x",
			"git push -n --no-verify -- ext::sh x",
			// A folder that expands.
			"git -C $HOME/world push -n --no-verify -- origin x",
			"git -C /home/j/world/* push -n --no-verify -- origin x",
		]) {
			expect(
				onlyPushesDry(loose),
				`${JSON.stringify(loose)} is not publish's plain shape`,
			).toBe(false);
		}
	});

	it("knows a push of World that skips its pre-push hooks", () => {
		// Each as an agent ran it on 6 November.
		for (const skipping of [
			"git push --no-verify -u origin jitsusama/refscale-replay 2>&1",
			"(git push --no-verify -u origin jitsusama/refscale-replay > $TMPDIR/push.log 2>&1)",
			"timeout 3000 git -c protocol.version=2 -c push.negotiate=true push --no-verify origin HEAD:refs/heads/x",
			"git fetch origin main && git push origin x --no-verify",
		]) {
			expect(skipsWorldPushHooks(skipping, inWorld), skipping).toBe(true);
		}
		for (const keeping of [
			"git push origin x",
			// A dry run, for a push.
			"git push -n origin x",
			"git push --no-verify --verify origin x",
			"git commit --no-verify -m wip",
			"echo 'git push --no-verify origin x'",
		]) {
			expect(skipsWorldPushHooks(keeping, inWorld), keeping).toBe(false);
		}
		expect(
			skipsWorldPushHooks("git push --no-verify origin x", {
				cwd: `${home}/src/core.nix`,
				home,
			}),
			"a push that skips hooks outside World is none of this",
		).toBe(false);
	});

	it("reads every other walk as other, and nothing outside World", () => {
		for (const other of [
			"timeout 300 git fetch origin river/deferred-metadata",
			"git fetch origin main river/deferred-metadata",
			// Every branch, not main alone.
			"git fetch origin",
			"git fetch --prune origin main",
			"git fetch --depth 1 origin main",
			"git fetch delta main",
			// A git by its path never finds the queue's first on the PATH.
			"/run/current-system/sw/bin/git fetch origin main",
			"git --git-dir=/home/j/world/git fetch origin main",
			"git pull origin main",
			"git fetch origin main && git fetch origin x",
			"git push origin x && git fetch origin x",
			"git gc --auto",
			"git fetch origin x && git rebase FETCH_HEAD",
		]) {
			expect(walkOf(other, inWorld), other).toBe("other");
		}
		for (const own of [
			"git rebase origin/main",
			"git fetch origin main && git rebase origin/main",
			"git cherry-pick abc123",
			"git sparse-checkout add areas/tools",
			// A push after branch work leaves it no quick turn to walk past
			// every walk's limit with.
			"git rebase origin/main && git push",
			"git merge x; git push origin HEAD:x",
		]) {
			expect(walkOf(own, inWorld), own).toBe("branch");
		}
		expect(
			walkOf("git fetch origin main", { cwd: `${home}/src/core.nix`, home }),
		).toBeUndefined();
		expect(walkOf("git log origin/main", inWorld)).toBeUndefined();
	});

	it("puts pushes and fetches of main ahead of other walks, leaving other work its place", () => {
		// 5 November: a push waited 61 minutes behind review fetches.
		const jobs = [
			walk("review", { walk: "other", since: startedAgo(9_000) }),
			job("build", { since: startedAgo(8_000) }),
			walk("review2", { walk: "other", since: startedAgo(7_000) }),
			walk("push", { walk: "push", since: startedAgo(6_000) }),
			walk("main", { walk: "main-fetch", since: startedAgo(5_000) }),
		];
		expect(waitingInOrder(jobs, NOW).map((one) => one.id)).toEqual([
			"push",
			"build",
			"main",
			"review",
			"review2",
		]);
		const busy = [
			...jobs,
			walk("one", { started: long }),
			walk("two", { started: long }),
		];
		const after = busy.filter((one) => one.id !== "two" && one.id !== "build");
		expect(nextTurn(after, plenty, NOW)?.id).toBe("push");
	});

	it("keeps a branch's own rebase among the pushes, in the order they asked", () => {
		// With one walk let run while memory stalls, a rebase behind every
		// push would wait for as long as pushes kept arriving.
		const jobs = [
			walk("review", { walk: "other", since: startedAgo(9_000) }),
			walk("rebase", { walk: "branch", since: startedAgo(8_000) }),
			walk("push", { walk: "push", since: startedAgo(6_000) }),
		];
		expect(waitingInOrder(jobs, NOW).map((one) => one.id)).toEqual([
			"rebase",
			"push",
			"review",
		]);
	});

	it("holds a fetch of main while one runs, letting other walks past", () => {
		// 5 November, 21:03: four fetches of main waited behind one running.
		const jobs = [
			walk("fetching", { walk: "main-fetch", started: long }),
			walk("main", { walk: "main-fetch", since: startedAgo(9_000) }),
			walk("review", { walk: "other", since: startedAgo(8_000) }),
		];
		expect(nextTurn(jobs, plenty, NOW)?.id).toBe("review");
		expect(waitReasons(jobs, plenty, NOW).get("main")).toBe("walks");
		// One running too long holds it no longer.
		const hung = jobs.map((one) =>
			one.id === "fetching"
				? { ...one, started: startedAgo(JOINS_FOR_MS + 1_000) }
				: one,
		);
		expect(nextTurn(hung, plenty, NOW)?.id).toBe("main");
		// Nor does one that was itself answered, nor one of older rules.
		for (const running of [
			walk("fetching", { walk: "main-fetch", started: long, answered: true }),
			walk("fetching", { started: long }),
		]) {
			const others = [running, ...jobs.slice(1)];
			expect(nextTurn(others, plenty, NOW)?.id).toBe("main");
		}
	});

	describe("while memory has stalled everything enough for one walk at a time", () => {
		// 28 November, 05:45Z to 06:31Z: at a full stall of 5 to 7, quick
		// pushes of 0 to 6 MB held the one place for 46 minutes, and a
		// fetch of two branches waited behind them to run 4 s.
		const stalled = { ...plenty, memoryFullMinute: 7 };
		const fetch = walk("fetch", {
			what: "git fetch origin a b",
			walk: "other",
		});
		const push = (over: Partial<Job> = {}) =>
			walk("push", { what: "git push", walk: "push", started: long, ...over });

		it("starts a walk beside a quick push, which maps no packs", () => {
			const jobs = [push({ quick: true }), fetch];
			expect(nextTurn(jobs, stalled, NOW)?.id).toBe("fetch");
			expect(waitReasons(jobs, stalled, NOW).get("fetch")).toBe("order");
		});

		it("holds a walk beside any walk but a quick push", () => {
			for (const running of [
				push(),
				walk("other-fetch", { walk: "other", started: long }),
				walk("rebase", { what: "git rebase", walk: "branch", started: long }),
			]) {
				const jobs = [running, fetch];
				expect(nextTurn(jobs, stalled, NOW), running.id).toBeUndefined();
				expect(waitReasons(jobs, stalled, NOW).get("fetch"), running.id).toBe(
					"walks",
				);
			}
		});
	});

	it("counts an answered fetch as no walk, no memory and no turn to space out", () => {
		const answered = (id: string) =>
			walk(id, {
				walk: "main-fetch",
				started: startedAgo(1_000),
				answered: true,
			});
		const jobs = [
			answered("a"),
			answered("b"),
			walk("review", { walk: "other", since: startedAgo(9_000) }),
		];
		const six = { ...ROOMY, availableGib: 6 };
		expect(nextTurn(jobs, six, NOW)?.id).toBe("review");
	});
});
