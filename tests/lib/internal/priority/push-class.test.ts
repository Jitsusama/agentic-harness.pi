import { describe, expect, it } from "vitest";
import {
	isPushClass,
	pushClassOf,
} from "../../../../lib/internal/priority/push-class.ts";
import {
	markedStepsOf,
	valuesAtSteps,
} from "../../../../lib/internal/priority/step-variable.ts";

/** The class each step of a command sees, as the queue reads it. */
function classesAtSteps(command: string, inherited?: string) {
	return valuesAtSteps(markedStepsOf(command), "WORLD_PUSH_CLASS", inherited);
}

describe("the class a walk of World's objects gives World's push gate", () => {
	const home = "/home/j";
	const inWorld = { cwd: `${home}/world/trees/w-main/src`, home };

	it("reads the class set before the walk's own command", () => {
		// 27 November, 17:24: a class-0 fetch written this way waited
		// 2052 s behind class-1 walks.
		expect(
			pushClassOf("WORLD_PUSH_CLASS=0 git fetch origin main", inWorld),
		).toBe(0);
		expect(pushClassOf('WORLD_PUSH_CLASS="1" git push', inWorld)).toBe(1);
		expect(
			pushClassOf("GIT_TRACE=1 WORLD_PUSH_CLASS=0 git push -q", inWorld),
		).toBe(0);
		expect(
			pushClassOf("env WORLD_PUSH_CLASS=0 git fetch origin main", inWorld),
		).toBe(0);
	});

	it("reads the class given behind what the walk runs under", () => {
		const given = [
			"(WORLD_PUSH_CLASS=0 git push)",
			"( WORLD_PUSH_CLASS=0 git push )",
			"{ WORLD_PUSH_CLASS=0 git push; }",
			"if true; then WORLD_PUSH_CLASS=0 git push; fi",
			"for r in a; do WORLD_PUSH_CLASS=0 git push; done",
			"if false; then true; else WORLD_PUSH_CLASS=0 git push; fi",
			// The command a test runs sees what is set before it, as any does.
			"if WORLD_PUSH_CLASS=0 git push; then :; fi",
			"if false; then :; elif WORLD_PUSH_CLASS=0 git push; then :; fi",
			"while WORLD_PUSH_CLASS=0 git push; do break; done",
			"until WORLD_PUSH_CLASS=0 git push; do :; done",
			"if ! WORLD_PUSH_CLASS=0 git push; then :; fi",
			"! WORLD_PUSH_CLASS=0 git push",
			"timeout 600 env WORLD_PUSH_CLASS=0 git push",
			"timeout -k 5 -s KILL 10m env WORLD_PUSH_CLASS=0 git push",
			"timeout --signal=TERM 600 env WORLD_PUSH_CLASS=0 git push",
			"WORLD_PUSH_CLASS=0 timeout 600 git push",
			"nice env WORLD_PUSH_CLASS=0 git push",
			"nice -n 10 env WORLD_PUSH_CLASS=0 git push",
			"nice -5 env WORLD_PUSH_CLASS=0 git push",
			"WORLD_PUSH_CLASS=0 nice -n 19 git push",
			"env -u GIT_TRACE WORLD_PUSH_CLASS=0 git push",
			"env -i HOME=/home/j WORLD_PUSH_CLASS=0 git push",
			"env - WORLD_PUSH_CLASS=0 git push",
			"env -C /home/j/world/src WORLD_PUSH_CLASS=0 git push",
			"command env WORLD_PUSH_CLASS=0 git push",
			"WORLD_PUSH_CLASS=0 command git push",
			"exec env WORLD_PUSH_CLASS=0 git push",
			"WORLD_PUSH_CLASS=0 exec -a push git push",
			"nohup env WORLD_PUSH_CLASS=0 git push",
			"time WORLD_PUSH_CLASS=0 git push",
			"direnv exec . env WORLD_PUSH_CLASS=0 git push",
			"WORLD_PUSH_CLASS=0 direnv exec . git push",
			"WORLD_PUSH_CLASS=0 \\\n  git push",
			"GIT_TRACE=1 \\\n  WORLD_PUSH_CLASS=0 \\\n  timeout 600 \\\n  git push",
		];
		for (const command of given) {
			expect(pushClassOf(command, inWorld), command).toBe(0);
		}
		// Past a program that runs its next word, a variable is that word.
		for (const command of [
			"nice WORLD_PUSH_CLASS=0 git push",
			"timeout 600 WORLD_PUSH_CLASS=0 git push",
			"direnv status && WORLD_PUSH_CLASS=0 true; git push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(2);
		}
		// Under sudo's env_reset a class exported or inherited before it is
		// not git's, and one set past it passes only where the policy grants
		// SETENV, so each reads as unknown.
		for (const command of [
			"sudo WORLD_PUSH_CLASS=0 git push",
			"export WORLD_PUSH_CLASS=0; sudo git push",
			"WORLD_PUSH_CLASS=0 sudo git push",
			"export WORLD_PUSH_CLASS=0; nice sudo git push",
			// By its path, and doas and run0, which reset it the same way (F89,
			// F94 on #2506).
			"export WORLD_PUSH_CLASS=0; /usr/bin/sudo git push",
			"export WORLD_PUSH_CLASS=0; doas git push",
			"export WORLD_PUSH_CLASS=0; run0 git push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(2);
		}
		expect(pushClassOf("sudo git push", inWorld, "0")).toBe(2);
	});

	it("reads the class exported earlier in the command", () => {
		expect(
			pushClassOf(
				`export WORLD_PUSH_CLASS=1; cd ${home}/world/trees/a/src && git fetch origin main`,
				{ home },
			),
		).toBe(1);
		expect(
			pushClassOf(
				"WORLD_PUSH_CLASS=0\nexport WORLD_PUSH_CLASS\ngit push",
				inWorld,
			),
		).toBe(0);
		// Exported in a branch, it is the shell's own, as any export is.
		expect(
			pushClassOf(
				"if true; then export WORLD_PUSH_CLASS=0; fi; git push",
				inWorld,
			),
		).toBe(0);
		// `declare -x` and `typeset -x` export too; without x they only set,
		// and `+x` takes the export back (found while fixing #2506).
		const declared: readonly (readonly [string, number])[] = [
			["declare -x WORLD_PUSH_CLASS=0; git push", 0],
			["typeset -x WORLD_PUSH_CLASS=0; git push", 0],
			["declare -gx WORLD_PUSH_CLASS=0; git push", 0],
			["declare WORLD_PUSH_CLASS=0; git push", 2],
			["export WORLD_PUSH_CLASS=0; declare +x WORLD_PUSH_CLASS; git push", 2],
			["export WORLD_PUSH_CLASS=1; declare WORLD_PUSH_CLASS=0; git push", 0],
		];
		for (const [command, expected] of declared) {
			expect(pushClassOf(command, inWorld), command).toBe(expected);
		}
	});

	it("reads an export in a branch only where the branch runs", () => {
		// `if false` once read 0 here: an export the shell never ran.
		const read = (given: Record<string, number>, inherited?: string) => {
			for (const [command, pushClass] of Object.entries(given)) {
				expect(pushClassOf(command, inWorld, inherited), command).toBe(
					pushClass,
				);
			}
		};
		read({
			"if true; then export WORLD_PUSH_CLASS=0; fi; git push": 0,
			"if ! false; then export WORLD_PUSH_CLASS=0; fi; git push": 0,
			"if :; then export WORLD_PUSH_CLASS=0; fi; git push": 0,
			"if false; then :; else export WORLD_PUSH_CLASS=0; fi; git push": 0,
			"until false; do export WORLD_PUSH_CLASS=0; break; done; git push": 0,
			"if false; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
			"while false; do export WORLD_PUSH_CLASS=0; done; git push": 2,
			"if true; then if false; then export WORLD_PUSH_CLASS=0; fi; fi; git push": 2,
		});
		read(
			{
				"if false; then export WORLD_PUSH_CLASS=0; fi; git push": 1,
				"if true; then :; else export WORLD_PUSH_CLASS=0; fi; git push": 1,
				"if true; then :; elif true; then export WORLD_PUSH_CLASS=0; fi; git push": 1,
				"if false; then :; elif true; then export WORLD_PUSH_CLASS=0; fi; git push": 0,
				// A branch that may not run leaves the class unknown, so 2.
				"if test -f x; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"if test -f x; then :; else export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"for b in a; do export WORLD_PUSH_CLASS=0; done; git push": 2,
				"while read b; do export WORLD_PUSH_CLASS=0; done < f; git push": 2,
				// A condition of more than one command is read as maybe, not as
				// its first command alone (F75, F92, F85 on #2506; F50).
				"if true && false; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"if true || false; then :; else export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"if false || true; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"if true; false; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"if true | false; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
				"while true && false; do export WORLD_PUSH_CLASS=0; done; git push": 2,
				"if false; then :; elif true && false; then export WORLD_PUSH_CLASS=0; fi; git push": 2,
				// A case's arm may not run, on a line of its own or not (F81,
				// F93 on #2506).
				"case $x in\na)\nexport WORLD_PUSH_CLASS=0;;\nesac\ngit push": 2,
				"case $x in a)\nexport WORLD_PUSH_CLASS=0\n;; esac; git push": 2,
				"case $x in a) export WORLD_PUSH_CLASS=0;; esac; git push": 2,
				"case $x in a) :;; b) export WORLD_PUSH_CLASS=0;; esac; git push": 2,
				// Past its esac, an export is the shell's own again.
				"case $x in a) :;; esac\nexport WORLD_PUSH_CLASS=0; git push": 0,
				// Past its fi, an export is the shell's own again.
				"if test -f x; then export WORLD_PUSH_CLASS=0; fi\nexport WORLD_PUSH_CLASS=0; git push": 0,
			},
			"1",
		);
	});

	it("reads nothing a step sent to the background sets, since it runs in a subshell", () => {
		for (const command of [
			"export WORLD_PUSH_CLASS=0 & git push",
			"export WORLD_PUSH_CLASS=0 | cat & git push",
			"export WORLD_PUSH_CLASS=0 &\ngit push",
			// The & sends its whole list there, not only the step before it.
			"export WORLD_PUSH_CLASS=0 && sleep 1 & git push",
			"export WORLD_PUSH_CLASS=0 || true | cat & git push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(2);
		}
		expect(pushClassOf("unset WORLD_PUSH_CLASS & git push", inWorld, "0")).toBe(
			0,
		);
		// Inside its own list the export reaches the walk, as in the subshell.
		expect(
			pushClassOf("export WORLD_PUSH_CLASS=0 && git push &", inWorld),
		).toBe(0);
		expect(
			pushClassOf(
				"export WORLD_PUSH_CLASS=2 && git fetch origin x & git push",
				inWorld,
				"0",
			),
		).toBe(0);
		// A step before the list the & ends is the shell's own, as before.
		expect(
			pushClassOf("export WORLD_PUSH_CLASS=0; sleep 1 & git push", inWorld),
		).toBe(0);
	});

	it("reads nothing a compound command sent to the background sets", () => {
		// The & sends the whole of it there, not only the step holding its
		// closing word: main before #2480 read 2 for the first, as the shell
		// does, and #2480 read 0.
		for (const command of [
			"{ export WORLD_PUSH_CLASS=0; } & git push",
			"{ true; export WORLD_PUSH_CLASS=0; } & git push",
			"if true; then export WORLD_PUSH_CLASS=0; fi & git push",
			"if false; then :; else export WORLD_PUSH_CLASS=0; fi & git push",
			"while true; do export WORLD_PUSH_CLASS=0; break; done & git push",
			"for r in a; do export WORLD_PUSH_CLASS=0; done & git push",
			"case x in x) export WORLD_PUSH_CLASS=0;; esac & git push",
			"( export WORLD_PUSH_CLASS=0; true ) & git push",
			"true && { export WORLD_PUSH_CLASS=0; } & git push",
			"{ if true; then export WORLD_PUSH_CLASS=0; fi; } & git push",
			"{\nexport WORLD_PUSH_CLASS=0\n} &\ngit push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(2);
		}
		// Within it the export reaches the walk, as in the subshell.
		for (const command of [
			"{ export WORLD_PUSH_CLASS=0; git push; } &",
			"if true; then export WORLD_PUSH_CLASS=0; git push; fi &",
			// An & inside the group sends only its own list.
			"{ sleep 1 & export WORLD_PUSH_CLASS=0; }; git push",
			"{ export WORLD_PUSH_CLASS=0; }; git push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(0);
		}
	});

	it("reads nothing a subshell sets past its end", () => {
		for (const command of [
			"( if true; then export WORLD_PUSH_CLASS=0; fi ); git push",
			"(export WORLD_PUSH_CLASS=0); git push",
			"x=$(export WORLD_PUSH_CLASS=0; echo); git push",
			// Each part of a pipe runs in a subshell of its own.
			"export WORLD_PUSH_CLASS=0 | cat; git push",
			"ls | while read b; do export WORLD_PUSH_CLASS=0; done; git push",
			"export WORLD_PUSH_CLASS=0 | git push",
			"true | export WORLD_PUSH_CLASS=0 | git push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(2);
		}
		// What the shell exports before the pipe reaches every part of it.
		expect(
			pushClassOf("export WORLD_PUSH_CLASS=0 && git push | cat", inWorld),
		).toBe(0);
		expect(pushClassOf("(export WORLD_PUSH_CLASS=0; git push)", inWorld)).toBe(
			0,
		);
	});

	// F48, F49, F64, F65, F69 on #2506: a subshell ends where the shell
	// ends it, and its end undoes the export alone, never the branch.
	it("ends a subshell at a glued closer or past an escaped quote", () => {
		for (const command of [
			"(if true; then export WORLD_PUSH_CLASS=0; fi); git push",
			"(export WORLD_PUSH_CLASS=0; for b in a; do :; done); git push",
			"(export WORLD_PUSH_CLASS=0; echo it\\'s) ; echo that\\'s it ; git push",
			"(export WORLD_PUSH_CLASS=0; echo $'it\\'s'); echo 'done'; git push",
		]) {
			expect(pushClassOf(command, inWorld, "1"), command).toBe(1);
		}
	});

	// F1, F16, F19 on #2506: a closer glued to a redirection closes, and
	// one glued to a `)` closes only what the shell closes, never a case
	// pattern's word.
	it("closes only what the shell closes at a glued closer", () => {
		const cases: readonly (readonly [string, number])[] = [
			[
				"if test -f x; then case y in a) :;; done) :;; esac; export WORLD_PUSH_CLASS=0; fi; git push",
				2,
			],
			[
				"(export WORLD_PUSH_CLASS=0; for b in a; do :; done&>/dev/null); git push",
				1,
			],
			[
				"if test -f x; then case y in a) :;; done ) :;; esac; export WORLD_PUSH_CLASS=0; fi; git push",
				2,
			],
			[
				"if test -f x; then case y in a) :;; done|b) :;; esac; export WORLD_PUSH_CLASS=0; fi; git push",
				2,
			],
			[
				"if test -f x; then :; fi>/dev/null; export WORLD_PUSH_CLASS=0; git push",
				0,
			],
			[
				"if test -f x; then :; fi&>/dev/null; export WORLD_PUSH_CLASS=0; git push",
				0,
			],
			["export WORLD_PUSH_CLASS=0 > >(cat); git push", 0],
			["(if false; then :; fi); export WORLD_PUSH_CLASS=0; git push", 0],
			["( if false; then :; fi); export WORLD_PUSH_CLASS=0; git push", 0],
		];
		for (const [command, expected] of cases) {
			expect(pushClassOf(command, inWorld, "1"), command).toBe(expected);
		}
	});

	// F1, F2 of 2cb083a7's round on #2506: a compound after a bare `(` or
	// within `$(` opens and closes.
	it("opens a compound after a paren that starts a command", () => {
		const cases: readonly (readonly [string, number])[] = [
			["( if false; then :; fi ); export WORLD_PUSH_CLASS=0; git push", 0],
			["X=$(if true; then echo; fi ); export WORLD_PUSH_CLASS=0; git push", 0],
			["X=$( for x in a; do :; done ); export WORLD_PUSH_CLASS=0; git push", 0],
		];
		for (const [command, expected] of cases) {
			expect(pushClassOf(command, inWorld, "1"), command).toBe(expected);
		}
	});

	// F5 of d990bdee's round, F1, F2 of 5512eb30's and F1, F4, F8 of
	// 8ba236c1's on #2506: an array's words, on any of its lines, open,
	// close and set nothing, and its `)` ends no subshell.
	it("reads an array's words as words, on every line", () => {
		const cases: readonly (readonly [string, number])[] = [
			["( kw=( if x ); export WORLD_PUSH_CLASS=0 ); git push", 1],
			[
				"for f in a; do ( kw=( for x ); export WORLD_PUSH_CLASS=0 ); done; git push",
				1,
			],
			["(kw+=(for x); export WORLD_PUSH_CLASS=0); git push", 1],
			["(kw=(\nif\nx\n); export WORLD_PUSH_CLASS=0); git push", 1],
			["export WORLD_PUSH_CLASS=0 kw=(a); git push", 0],
			["kw=(\nif\nthen\nelse\nfi\n)\nexport WORLD_PUSH_CLASS=0; git push", 0],
			// Read as closing the branch, the array's `fi` would run the export
			// (F78, F82, F88 on #2506).
			[
				"if false; then kw=(\nfi\n); export WORLD_PUSH_CLASS=0; fi; git push",
				1,
			],
			["kw=(\nexport WORLD_PUSH_CLASS=0\n); git push", 1],
			// An array's line is words, not a push, so its class gives none
			// (F80, F90 on #2506).
			["kw=(\nWORLD_PUSH_CLASS=0 git push\n)\ngit push", 1],
		];
		for (const [command, expected] of cases) {
			expect(pushClassOf(command, inWorld, "1"), command).toBe(expected);
		}
	});

	it("keeps a branch open past a pipe, an & or a subshell in its step", () => {
		for (const command of [
			"if true; then a | b; else export WORLD_PUSH_CLASS=0; fi; git push",
			"if false; then true | cat; export WORLD_PUSH_CLASS=0; fi; git push",
			"if false; then sleep 1 & export WORLD_PUSH_CLASS=0; fi; git push",
			"if false; then (true); export WORLD_PUSH_CLASS=0; fi; git push",
		]) {
			expect(pushClassOf(command, inWorld, "1"), command).toBe(1);
		}
		// A loop fed by a process substitution still closes at its done.
		const fed =
			"while read l; do :; done < <(git branch); export WORLD_PUSH_CLASS=0; git push";
		expect(pushClassOf(fed, inWorld), fed).toBe(0);
	});

	it("reads a list on past a line break after &&, || or |, as the shell does", () => {
		for (const command of [
			"export WORLD_PUSH_CLASS=0 &&\n sleep 1 &\ngit push",
			"export WORLD_PUSH_CLASS=0 && # why\n sleep 1 &\ngit push",
			"export WORLD_PUSH_CLASS=0 ||\n\n true &\ngit push",
			"export WORLD_PUSH_CLASS=0 |\n cat &\ngit push",
		]) {
			expect(pushClassOf(command, inWorld), command).toBe(2);
		}
	});

	it("puts the shell's own class back where each background list ends", () => {
		// Two lists side by side: each starts from the shell's own.
		expect(
			classesAtSteps(
				"export WORLD_PUSH_CLASS=1 && git fetch origin x & export WORLD_PUSH_CLASS=0 && git push & git fetch origin y",
				"2",
			),
		).toEqual(["2", "1", "2", "0", "2"]);
		expect(
			pushClassOf(
				"export WORLD_PUSH_CLASS=0 & export WORLD_PUSH_CLASS=1 & git push",
				inWorld,
			),
		).toBe(2);
		expect(
			pushClassOf(
				"export WORLD_PUSH_CLASS=0 & git fetch origin x & git push",
				inWorld,
			),
		).toBe(2);
		// An export after a background list is the shell's own.
		expect(
			pushClassOf("sleep 1 & export WORLD_PUSH_CLASS=0; git push", inWorld),
		).toBe(0);
		expect(
			classesAtSteps(
				"export WORLD_PUSH_CLASS=1 & export WORLD_PUSH_CLASS=0 && git fetch origin x & git push",
			),
		).toEqual([undefined, undefined, "0", undefined]);
	});

	it("reads the soonest class of any walk, since the whole command waits one turn", () => {
		expect(
			pushClassOf(
				"WORLD_PUSH_CLASS=0 git fetch origin main && git push",
				inWorld,
			),
		).toBe(0);
		// A dated push chained after a fetch or a rebase waits as its own
		// class, not as the walk ahead of it.
		expect(
			pushClassOf(
				"git fetch origin main && WORLD_PUSH_CLASS=0 git push",
				inWorld,
			),
		).toBe(0);
		expect(
			pushClassOf(
				"WORLD_PUSH_CLASS=1 git rebase origin/main && WORLD_PUSH_CLASS=0 git push -f",
				inWorld,
			),
		).toBe(0);
		expect(
			pushClassOf(
				"WORLD_PUSH_CLASS=2 git fetch origin main; WORLD_PUSH_CLASS=1 git rebase origin/main; git push",
				inWorld,
			),
		).toBe(1);
		// A lone & ends the fetch's step, so the push's class is its own.
		expect(
			pushClassOf(
				"WORLD_PUSH_CLASS=1 git fetch origin main & WORLD_PUSH_CLASS=0 git push",
				inWorld,
			),
		).toBe(0);
		// The class exported after one walk reaches the walks after it.
		expect(
			pushClassOf(
				"git fetch origin main; export WORLD_PUSH_CLASS=0; git push",
				inWorld,
			),
		).toBe(0);
	});

	it("reads the class the shell runs with, which the command's own overrides", () => {
		expect(pushClassOf("git fetch origin main", inWorld, "1")).toBe(1);
		expect(
			pushClassOf("WORLD_PUSH_CLASS=0 git fetch origin main", inWorld, "1"),
		).toBe(0);
		expect(
			pushClassOf(
				"unset WORLD_PUSH_CLASS; git fetch origin main",
				inWorld,
				"0",
			),
		).toBe(2);
		// A plain assignment reaches git only once the variable is exported.
		expect(
			pushClassOf("WORLD_PUSH_CLASS=0; git fetch origin main", inWorld, "1"),
		).toBe(0);
		expect(
			pushClassOf("WORLD_PUSH_CLASS=0; git fetch origin main", inWorld),
		).toBe(2);
	});

	it("reads no class where git would see none, whatever the shell holds", () => {
		// Each keeps the inherited or exported 0 from git, so the gate
		// ranks the walk 2: the queue must not wait it as 0.
		for (const command of [
			"env -i git push",
			"env - git push",
			"env --ignore-environment PATH=/bin git push",
			"env -u WORLD_PUSH_CLASS git push",
			"env -uWORLD_PUSH_CLASS git push",
			"env --unset=WORLD_PUSH_CLASS git push",
			"env --unset WORLD_PUSH_CLASS git push",
			"timeout 600 env -u WORLD_PUSH_CLASS git push",
			"WORLD_PUSH_CLASS=0 env -i git push",
			"WORLD_PUSH_CLASS=0 env -u WORLD_PUSH_CLASS git push",
			"export -n WORLD_PUSH_CLASS; git push",
			"export -n WORLD_PUSH_CLASS=0; git push",
			"exec -c git push",
			"exec -lc git push",
			"WORLD_PUSH_CLASS=0 exec -c git push",
			"exec -a push -c git push",
			// bash reads `-ca name` as -c, then -a taking the next word.
			"exec -ca name git push",
			"exec -la name -c git push",
		]) {
			expect(pushClassOf(command, inWorld, "0"), command).toBe(2);
		}
		expect(
			pushClassOf(
				"export WORLD_PUSH_CLASS=0; export -n WORLD_PUSH_CLASS; git push",
				inWorld,
			),
		).toBe(2);
		// What it sets after emptying the environment still reaches git.
		for (const command of [
			"env -i WORLD_PUSH_CLASS=1 git push",
			"env -u WORLD_PUSH_CLASS WORLD_PUSH_CLASS=1 git push",
			"export -n WORLD_PUSH_CLASS; export WORLD_PUSH_CLASS; git push",
			"env -u GIT_TRACE git push",
			"export -n GIT_TRACE; git push",
			"exec -c env WORLD_PUSH_CLASS=1 git push",
			"exec -l git push",
			"exec -a c git push",
			// An -a takes the rest of its word, or the next word, as its name,
			// even one that reads as -c, as bash 5.3 does.
			"exec -a -c git push",
			"exec -ac git push",
		]) {
			expect(pushClassOf(command, inWorld, "1"), command).toBe(1);
		}
	});

	it("ranks a walk with no class, or one the gate can't read, as 2", () => {
		expect(pushClassOf("git fetch origin main", inWorld)).toBe(2);
		for (const bad of ["3", "-1", "01", "", "soon", "0.5", "$C"]) {
			expect(
				pushClassOf(`WORLD_PUSH_CLASS=${bad} git fetch origin main`, inWorld),
				bad,
			).toBe(2);
			expect(pushClassOf("git push", inWorld, bad), bad).toBe(2);
		}
		// Set for another command, it never reaches the walk.
		expect(
			pushClassOf("WORLD_PUSH_CLASS=0 true; git fetch origin main", inWorld),
		).toBe(2);
		// A walk of another repository carries nothing to World's gate.
		expect(
			pushClassOf("WORLD_PUSH_CLASS=0 git fetch", {
				cwd: `${home}/src/core.nix`,
				home,
			}),
		).toBe(2);
	});

	it("knows only 0, 1 and 2 as classes", () => {
		for (const good of [0, 1, 2]) {
			expect(isPushClass(good), String(good)).toBe(true);
		}
		for (const bad of [3, -1, "0", 0.5, undefined, null]) {
			expect(isPushClass(bad), String(bad)).toBe(false);
		}
	});
});
