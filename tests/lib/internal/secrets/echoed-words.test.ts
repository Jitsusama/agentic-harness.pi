/**
 * A word that `echo` or `printf` only prints runs nothing, so it is
 * no `env` to the reading that asks whether a command prints the
 * environment. On 11 December `echo "env rc=$?"` at the head of a
 * command had its whole answer read as a dump, and every commit id
 * in it hidden.
 *
 * Only what is surely printed is left out. A word that may be run
 * stays: one piped on or redirected, one inside a group, a command
 * substitution or backticks, and every one in a command that holds
 * a loop, a branch, an `exec` or a heredoc.
 */

import { describe, expect, it } from "vitest";
import { withoutEchoedWords } from "../../../../lib/internal/secrets/echoed-words.ts";
import { dumpsEnvironment } from "../../../../lib/internal/secrets/secrets.ts";

describe("a word a command only prints", () => {
	const printed = [
		// The command of 11 December, its git lines cut to two.
		'cd /srv/trees/a && . ./env.sh; echo "env rc=$?"; git -C mt rev-parse HEAD; git -C mt status --short | wc -l',
		"echo env",
		"echo 'env'; git rev-parse HEAD",
		"printf 'env\\n'",
		'printf "%s\\n" "env done" && git log -1',
		'echo "ran printenv"; date',
		'make && echo "env ok" || echo "env failed"',
		"echo -n env",
		"cd /x\necho 'printenv'\ngit rev-parse HEAD",
		'echo "cat /proc/self/environ would show it"',
		'echo "launchctl print gui/501 is not run here"',
	];
	for (const command of printed) {
		it(`prints no environment: ${command}`, () => {
			expect(
				dumpsEnvironment(command),
				`${command} prints only its own words`,
			).toBe(false);
		});
	}

	const run = [
		'echo "$(env)"',
		'echo "`env`"',
		"echo $(printenv)",
		"echo env | sh",
		"echo 'env' | bash -s",
		"printf 'env' | /bin/sh",
		'echo "env" > run.sh; sh run.sh',
		"$(echo env)",
		'eval "$(echo env)"',
		"`echo env`",
		"x=$(echo env; true); $x",
		"bash <(echo env)",
		"( echo env; echo date ) | sh",
		"{ echo env; } | sh",
		"echo env | xargs -I{} sh -c {}",
		"eval echo env",
		"echo ok; env",
		"echo ok && env",
		'echo "ok"; printenv',
		"echo ok\nenv",
		'echo "a"; "env"',
		"echo 'never closed; env",
		"sh -c 'echo ok; env'",
		// Read as before, since what a group or a loop prints may be piped on.
		"( echo env; date )",
		"if make; then echo env; fi",
		"while read line; do true; echo env; done | sh",
		"$(true; echo env; true)",
		"exec > >(sh); echo env",
		"ruby <<EOF\necho = ENV.to_h\nEOF",
	];
	for (const command of run) {
		it(`may run what prints it, and is still known as one: ${command}`, () => {
			expect(
				dumpsEnvironment(command),
				`${command} may print the environment`,
			).toBe(true);
		});
	}

	it("leaves a command as it was but for the printed words", () => {
		expect(
			withoutEchoedWords('cd /x; echo "env rc=$?"; git rev-parse HEAD'),
		).toBe("cd /x; echo; git rev-parse HEAD");
		expect(withoutEchoedWords("printf '%s\\n' a 'b c' && ls")).toBe(
			"printf && ls",
		);
	});

	it("leaves a command that prints nothing by them untouched", () => {
		for (const command of [
			"env FOO=1 cargo test",
			"git log -1 --format='%h echo env'",
			"echoes env",
			'echo "$(date)"; env',
		]) {
			expect(withoutEchoedWords(command)).toBe(command);
		}
	});

	// The test's timeout bounds this: each printed word is read once.
	it("answers at once for a long run of printed lines", () => {
		expect(
			dumpsEnvironment('echo "env x"\n'.repeat(20_000)),
			"nothing is run",
		).toBe(false);
	});
});
