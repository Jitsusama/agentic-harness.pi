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

/** A shell's opening of a value in braces, which a template would read. */
const BRACE = "${";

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
		"make && echo env",
		"make || echo 'env'",
		'x=$(git rev-parse HEAD); echo "env"',
		'echo "env rc=$?"; pnpm exec vitest run x > log 2>&1',
		`echo "env ${BRACE}HOME}"; date`,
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
		"for f in a; do echo env; done | sh",
		"until false; do echo env; done | sh",
		"select x in a; do echo env; done | sh",
		"case x in x) echo env;; esac | sh",
		"echo env |& sh",
		"echo env & wait",
		// A comment's apostrophes are no quotes.
		"# what's on the remote\nssh box 'hostname; echo ---'\nenv | grep PROXY   # that's ours",
		"# it's a loop\nfor i in 1; do # here's the body\n  echo env\ndone | sh",
		// A substitution in a quote reads its own quotes afresh.
		'echo "$(grep "a; echo " f; env)"',
		'x="$(printf "%s" "a"; echo env)"; $x',
		"true $'\\'; echo '; env #'",
		// What runs inside a printed quote, on a newer shell.
		`echo "${BRACE} env; }"`,
		`printf "%s\\n" "${BRACE}| printenv; }"`,
		// A word kept and then run, with no pipe.
		"printf -v x env; $x",
		"printf -v cmd '%s' printenv; eval \"$cmd\"",
		"echo env; $_",
		// The kept word spelled in braces, and shaped there, runs as it does bare.
		`echo "env"; ${BRACE}_}`,
		`echo "env"; ${BRACE}_:0}`,
		`echo "env"; ${BRACE}_:-x}`,
		`echo "env"; ${BRACE}_#x}`,
		`echo "env"; ${BRACE}_,,}`,
		`echo "env"\n${BRACE}_}`,
		`echo "env" && ${BRACE}_}`,
		`echo x "env"; ${BRACE}_}`,
		`echo -- "env"; ${BRACE}_}`,
		`echo "env"; x=${BRACE}_}; $x`,
		`printf "env"; ${BRACE}_}`,
		`printf "%s" "env"; ${BRACE}_}`,
		`echo "printenv"; ${BRACE}_}`,
		// A brace that is only a word closes no group.
		"{ : }; echo env; : {; } | sh",
		// An exec the bare word does not spell, and an echo that is not the shell's.
		"\\exec > >(sh); echo env",
		'"exec" > >(sh); echo env',
		"command exec > >(sh); echo env",
		"eval 'exec > >(sh)'; echo \"env\"",
		'echo() { "$@"; }; echo "env"',
		'echo () { eval "$1"; }; echo "env"',
		'function echo { "$@"; }; echo "env"',
		'printf() { eval "$*"; }; printf "env"',
		'shopt -s expand_aliases; alias echo=eval\necho "env"',
		'enable -n echo; PATH=.:$PATH; echo "env"',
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

	// Held beside the standing case of `echo node x` on each line,
	// whose words are now taken out before the rule it bounds reads them.
	it("answers at once for a long run of lines that name an interpreter", () => {
		expect(
			dumpsEnvironment("true node x\n".repeat(20_000)),
			"no script is run",
		).toBe(false);
	});

	// The test's timeout bounds this: each printed word is read once.
	it("answers at once for a long run of printed lines", () => {
		expect(
			dumpsEnvironment('echo "env x"\n'.repeat(20_000)),
			"nothing is run",
		).toBe(false);
	});
});
