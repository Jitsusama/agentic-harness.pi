import { describe, expect, it } from "vitest";
import {
	handed,
	MOST_HANDED,
} from "../../../../lib/core/internal/guardian/cloud-script-words.ts";

// The round on #2783: words pasted in quotes of their own wherever a
// parameter stood opened a quote the script never closed, and a word
// the shell would split was read as one.

/** A word as it is filled outside backticks. */
const quotedOutside = (word: string) =>
	/^[\w.]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;

describe("a script's text, filled with the words it was run with", () => {
	it.each([
		[
			"each a word of its own where quotes hug all of them",
			'kubectl "$@" "${@}"\n',
			["delete", "a b", "it's"],
			"kubectl delete 'a b' 'it'\\''s' delete 'a b' 'it'\\''s'\n",
		],
		[
			"one word where quotes hug the star",
			'run "$*" "${*}"\n',
			["a", "b c"],
			"run 'a b c' 'a b c'\n",
		],
		[
			"one word where quotes hug a number, and an empty one for none",
			'helm "$2" "${1}" "$3"\n',
			["a b", "c"],
			"helm c 'a b' ''\n",
		],
		[
			"split at its spaces where it stands bare",
			"$1 && $@; ${2} $*\n",
			["kubectl delete  ns", "x\ty"],
			"kubectl delete ns && kubectl delete ns x y; x y kubectl delete ns x y\n",
		],
		[
			"each bare piece in quotes of its own unless it is plain",
			"echo $1\n",
			["it's; a|b ok"],
			"echo 'it'\\''s;' 'a|b' ok\n",
		],
		[
			"nothing for a bare number it was handed no word for",
			"helm $2 uninstall $1 ${3}\n",
			["web"],
			"helm  uninstall web \n",
		],
		[
			"pasted as text inside a longer quoted string",
			'echo "for $1, $@ and ${*}."\n',
			['a"b', "c $d `e` \\"],
			'echo "for a\\"b, a\\"b" "c \\$d \\`e\\` \\\\ and a\\"b c \\$d \\`e\\` \\\\."\n',
		],
		[
			"one value straight after a name is set, hugged or bare",
			'cmd="$@"; c2=$*; export c3="$1" c4=$2; --flag="$@"\n',
			["kubectl -n x", "delete ns"],
			"cmd='kubectl -n x delete ns'; c2='kubectl -n x delete ns'; export c3='kubectl -n x' c4='delete ns'; --flag='kubectl -n x' 'delete ns'\n",
		],
		[
			"by the quoting of a command inside a quoted string",
			'echo "$(kubectl $1 "$2")" "`x $1`"\n',
			["a;b", "c d"],
			"echo \"$(kubectl 'a;b' 'c d')\" \"`x 'a;b'`\"\n",
		],
		[
			"past a quote a backslash keeps, inside a quoted string",
			'echo "a \\" $1" "$1"\n',
			["x y"],
			'echo "a \\" x y" \'x y\'\n',
		],
		[
			"a plain word bare, whatever plain marks it holds",
			'run "$1"\n',
			["a.b/c:d=e@f%g+h,i-j_k"],
			"run a.b/c:d=e@f%g+h,i-j_k\n",
		],
		[
			"past brackets inside a command in brackets",
			'echo "$(a (b) $1)$1"\n',
			["x;y"],
			"echo \"$(a (b) 'x;y')x;y\"\n",
		],
		[
			"a variable set past a bracket's close",
			"case $1 in up)ARGS=$@ ;; esac\n",
			["up", "a b"],
			"case up in up)ARGS='up a b' ;; esac\n",
		],
		[
			"past a bracket nothing opened",
			'case $1 in a) echo "$2";; esac\n',
			["a", "b c"],
			"case a in a) echo 'b c';; esac\n",
		],
	])("reads %s", (_what, text, words, made) => {
		expect(handed(text, words)).toBe(made);
	});

	it.each([
		["single quotes", "awk '{print $1}' hosts; echo \"$1\"\n", "'it'\\''s'"],
		["a comment", '# $1: it\'s "the" word\necho "$1"\n', "'it'\\''s'"],
		[
			"a comment after a command",
			"true; #$1 'x\nfoo &#$1 'y\na;#$1 'z\nb|#$1 'w\n(#$1 'v\n)#$1 'u\necho \"$1\"\n",
			"'it'\\''s'",
		],
		["a string of escapes", "echo $'it\\'s $1' \"$1\"\n", "'it'\\''s'"],
		[
			"a heredoc whose name is quoted",
			'cat <<\'X\' <<"Y"\n$1\nX\n$1\nY\necho "$1"\n',
			"'it'\\''s'",
		],
		[
			"a heredoc whose name a backslash or a quote holds part of",
			'cat <<\\X <<Y\\Z <<A"B"C <<\'D E\'\n$1\nX\n$1\nYZ\n$1\nABC\n$1\nD E\necho "$1"\n',
			"'it'\\''s'",
		],
		[
			"a count of them, or a default",
			'echo $# ${#1} ${1:-x} $0 "$1"\n',
			"'it'\\''s'",
		],
	])("fills nothing inside %s", (_what, text, said) => {
		const [before] = text.split('"$1"');

		expect(handed(text, ["it's"])).toBe(`${before}${said}\n`);
	});

	it("takes a quote kept by a backslash for no quote", () => {
		expect(handed("echo \\'$1 \\\"$1\n", ["a b"])).toBe(
			"echo \\'a b \\\"a b\n",
		);
	});

	it("takes a # inside a word for no comment", () => {
		expect(handed("echo a#b $1 ${x#y} $1\n", ["w"])).toBe(
			"echo a#b w ${x#y} w\n",
		);
	});

	it("pastes its words as text in a heredoc's body, as far as the name", () => {
		expect(
			handed('cat <<E+F\nit\'s $1 and "$2" \\$1\nE+F\necho "$2"\n', [
				"a `b` $c \\",
				"c'\"d",
			]),
		).toBe(
			"cat <<E+F\nit's a \\`b\\` \\$c \\\\ and \"c'\"d\" \\$1\nE+F\necho 'c'\\''\"d'\n",
		);
	});

	// Bash joins a line a lone backslash ends to the next before it
	// looks for the name, as the reader of the body does.
	it.each([
		[
			"below a name a backslash joins to the line above",
			"cat <<EOF\nx \\\nEOF\necho '$1'\nEOF\necho '$1' \"$1\"\n",
			"cat <<EOF\nx \\\nEOF\necho 'w'\nEOF\necho '$1' w\n",
		],
		[
			"no further than a name a backslash breaks over two lines",
			"cat <<EOF\n$1\nEO\\\nF\necho '$1' \"$1\"\n",
			"cat <<EOF\nw\nEO\\\nF\necho '$1' w\n",
		],
		[
			"below such a name past the tabs a dash strips",
			"cat <<-EOF\n\tx \\\n\tEOF\n\t'$1'\n\tEOF\necho '$1'\n",
			"cat <<-EOF\n\tx \\\n\tEOF\n\t'w'\n\tEOF\necho '$1'\n",
		],
		[
			"below a name a backslash joins its tabs to",
			"cat <<-EOF\n\t\\\n\tEOF\necho '$1' \"$1\"\n",
			"cat <<-EOF\n\t\\\n\tEOF\necho '$1' w\n",
		],
		[
			"no further than a name begun past the tabs of the line above",
			"cat <<-EOF\n$1\n\tE\\\nOF\necho '$1' \"$1\"\n",
			"cat <<-EOF\nw\n\tE\\\nOF\necho '$1' w\n",
		],
		[
			"below a joined line that holds a tab inside the name",
			"cat <<-EOF\nE\\\n\tOF\n'$1'\nEOF\necho '$1' \"$1\"\n",
			"cat <<-EOF\nE\\\n\tOF\n'w'\nEOF\necho '$1' w\n",
		],
		[
			"no further than a quoted name a backslash stands above",
			"cat <<'EOF'\nx \\\nEOF\necho '$1' \"$1\"\n",
			"cat <<'EOF'\nx \\\nEOF\necho '$1' w\n",
		],
		[
			"no further than a name a kept backslash stands above",
			"cat <<EOF\nx \\\\\nEOF\necho '$1' \"$1\"\n",
			"cat <<EOF\nx \\\\\nEOF\necho '$1' w\n",
		],
	])("pastes its words in a heredoc's body %s", (_where, text, made) => {
		expect(handed(text, ["w"])).toBe(made);
	});

	// Each line a backslash ends once joined all those above it anew:
	// 85,000 of them took sixty times as long as plain ones.
	it("fills a body of lines a backslash ends about as fast as plain ones", () => {
		const body = (line: string) => `cat <<-EOF\n${line.repeat(85_000)}EOF\n`;
		const least = (text: string) => {
			const took = [0, 1, 2].map(() => {
				const from = performance.now();
				handed(text, ["w"]);
				return performance.now() - from;
			});
			return Math.min(...took);
		};

		expect(least(body("\ta\\\n"))).toBeLessThan(
			10 * least(body("\taa\n")) + 50,
		);
	});

	it("reads a heredoc's name past its tabs where a dash says so", () => {
		const text = 'cat <<-EOF\n\t$1\n\tEOF\necho "$1"\n';

		expect(handed(text, ["it's"])).toBe(
			"cat <<-EOF\n\tit's\n\tEOF\necho 'it'\\''s'\n",
		);
		expect(handed(`${text.replace("<<-", "<<")}EOF\n"$1"\n`, ["it's"])).toBe(
			"cat <<EOF\n\tit's\n\tEOF\necho \"it's\"\nEOF\n'it'\\''s'\n",
		);
	});

	it.each([
		["an earlier line is too", "EOF\ncat <<EOF\n$1\nEOF\n"],
		["an earlier line is too, past its tabs", "\tEOF\ncat <<-EOF\n$1\n\tEOF\n"],
		["ends a line after many", `${"\n".repeat(20)}cat <<EOF\n$1\nEOF\n`],
	])("reads a heredoc whose name %s", (_what, text) => {
		expect(handed(text, ["it's"])).toBe(text.replace("$1", "it's"));
	});

	// The round on this file: a shift in arithmetic was taken for a
	// heredoc, and the rest of the file for its body.
	it.each([
		["a shift in arithmetic", 'n=$((1 << 4))\nrun "$1"\n'],
		["a shift that sets", '(( flags <<= 1 ))\nrun "$1"\n'],
		["a shift by what only an earlier line is", '4\nn=$((1 << 4))\nrun "$1"\n'],
		[
			"a shift by what a later line is past a tab",
			'((x << E))\nrun "$1"\n\tE\n',
		],
		// The round after: arithmetic is told by its brackets, not its line.
		["a shift on a line of its own", 'n=$((\n  1 << 4\n))\nrun "$1"\n'],
		[
			"a shift past brackets that close",
			'x=$(a $(b)); n=$((1 << 4))\nrun "$1"\n',
		],
		["a shift of brackets", 'n=$(( (a|(b)) << 4 ))\nrun "$1"\n'],
		["a shift past a quoted bracket", 'n=$(( ")" << 4 ))\nrun "$1"\n'],
		["a shift in square brackets", 'n=$[1 << 4]\nrun "$1"\n'],
		["a shift in arithmetic in arithmetic", 'n=$(( $((1)) << 4 ))\nrun "$1"\n'],
		["a shift nothing closes", 'n=$((1 << 4\nrun "$1"\n'],
		[
			"a shift before arithmetic in arithmetic, on a line of its own",
			'n=$((\n1 << 4 + $((1))\n))\nrun "$1"\n',
		],
		[
			"a shift past a bracket in quotes",
			'n=$(( 1\n<< 4 )); echo "("\nrun "$1"\n',
		],
		[
			"a shift past a heredoc that holds an apostrophe",
			'cat <<E\ndon\'t\nE\nn=$((1 << 4))\nrun "$1"\n',
		],
		[
			"a shift past a quoted end of arithmetic",
			'n=$(( 1 + "a))"\n<< 4 ))\nrun "$1"\n',
		],
		[
			"a shift in arithmetic a command begins, a line before",
			'(( n = 1\n<< 4 ))\nrun "$1"\n',
		],
		[
			"a shift past a bracket in quotes a line before",
			'echo "("\n(( n = 1\n<< 4 ))\nrun "$1"\n',
		],
		["a shift past a # inside a word", 'echo a#b $((1\n<< 4))\nrun "$1"\n'],
		[
			"a shift past a bracket that closes alone",
			'(( n = 1 ) + 2\n<< 4 ))\nrun "$1"\n',
		],
		["a shift nothing closes, a line before", 'n=$((1\n<< 4\nrun "$1"\n'],
	])("takes %s for no heredoc", (_what, text) => {
		expect(handed(text, ["a b"])).toBe(text.replace('"$1"', "'a b'"));
	});

	// The round after: a heredoc no line ends runs to the file's end.
	it.each([
		["no line ends", 'cat <<EOF\nrun "$1"\n'],
		["only an earlier line is", 'EOF\ncat <<EOF\nrun "$1"\n'],
		["a line ends only past its tabs", 'cat <<EOF\nrun "$1"\n\tEOF\n'],
		["a line ends only past a space", 'cat <<-EOF\nrun "$1"\n EOF\n'],
		["no line ends, after arithmetic that closed", 'n=$((1)) cat <<E\n"$1"\n'],
		["a later line ends, inside arithmetic", '((cat <<E\n"$1"\nE\n) )\n'],
		["no line ends, past brackets a line before", 'echo "(("\ncat <<E\n"$1"\n'],
		[
			"no line ends, past brackets in quotes",
			"echo '$((' \\((\ncat <<E\n\"$1\"\n",
		],
		["no line ends, past brackets in a comment", 'true # ((\ncat <<E\n"$1"\n'],
		[
			"no line ends, past brackets no command begins",
			'echo a((\ncat <<E\n"$1"\n',
		],
		[
			"no line ends, past arithmetic in a substitution",
			'n=$(echo $((1)))\ncat <<E\n"$1"\n',
		],
		[
			"no line ends, past square brackets that closed",
			'n=$[1]\ncat <<E\n"$1"\n',
		],
		[
			"a later line ends, an earlier one too, inside arithmetic",
			'E\n((cat <<E\n"$1"\nE\n) )\n',
		],
		[
			"a later line ends past its tabs, inside arithmetic",
			'\tE\n((cat <<-E\n"$1"\n\tE\n) )\n',
		],
		[
			"a later line ends, inside arithmetic past empty lines",
			`${"\n".repeat(9)}((cat <<E\n"$1"\nE\n) )\n`,
		],
		[
			"no line ends, past brackets a backslash holds in quotes",
			'echo "\\$(("\ncat <<E\n"$1"\n',
		],
		[
			"no line ends, past brackets in quotes where a command would begin",
			'echo " (("\ncat <<E\n"$1"\n',
		],
		[
			"no line ends, past arithmetic that holds brackets",
			'n=$(( ((1 + 2) * 3) ))\ncat <<E\n"$1"\n',
		],
		[
			"no line ends, past arithmetic that holds a substitution",
			'n=$(( $(date +%s) + 1 ))\ncat <<E\n"$1"\n',
		],
	])("pastes its words in a heredoc whose name %s", (_what, text) => {
		expect(handed(text, ["a b"])).toBe(text.replace("$1", "a b"));
	});

	it("follows commands in quoted strings thirty-two deep, and fills nothing deeper", () => {
		const nested = (deep: number) =>
			`${'"$('.repeat(deep)}echo $1${')"'.repeat(deep)}\n`;

		expect(handed(nested(32), ["w"])).toBe(nested(32).replace("$1", "w"));
		expect(handed(nested(33), ["w"])).toBeUndefined();
		expect(handed('"$('.repeat(50_000), ["w"])).toBeUndefined();
		expect(
			handed(`${'"$(a)" '.repeat(40)}$1\n`, ["w"]),
			"forty side by side are none deep",
		).toBe(`${'"$(a)" '.repeat(40)}w\n`);
	});

	it.each([
		["a pattern with a # in it", "n=${l%% #*}"],
		["one inside another", "n=${a:-${b:- #}}"],
		["one inside another, a # after it", "n=${a:-${b} #x}"],
		["a brace a backslash keeps", "n=${a%\\} #}"],
		["a brace in quotes", "n=${a:-'{}'}"],
		["a brace in double quotes", 'n=${a:-"}"}'],
	])(
		"takes a parameter that is no word of its own, %s, to its brace",
		(_what, sets) => {
			expect(handed(`${sets}; run "$1"\n`, ["a b"])).toBe(
				`${sets}; run 'a b'\n`,
			);
		},
	);

	// The round after: a backtick ends backticks whatever quotes it is in.
	it.each([
		["a backtick", "a`b", "'a\\`b'"],
		["a backslash before a backslash", "a\\\\b", "'a\\\\\\b'"],
		["a backslash before a dollar", "a\\$b", "'a\\\\$b'"],
		["a backslash before a backtick", "a\\`b", "'a\\\\\\`b'"],
		// The round after: the reader takes no backslash off in backticks.
		["a backslash before a letter, as it is", "a\\b", "'a\\b'"],
		["a quote, as it is", "it's", "'it'\\''s'"],
		["nothing to keep", "a.b", "a.b"],
	])("keeps %s in a word filled inside backticks", (_what, word, said) => {
		expect(handed('x=`echo $1 "$@"`; y="`echo $1`"; run $1\n', [word])).toBe(
			`x=\`echo ${said} ${said}\`; y="\`echo ${said}\`"; run ${quotedOutside(word)}\n`,
		);
	});

	it("ends backticks at the backtick a comment in them runs into", () => {
		const text = "x=`date # now`\necho $1 `echo $1 # $1`\n";

		expect(handed(text, ["a`b"])).toBe(
			"x=`date # now`\necho 'a`b' `echo 'a\\`b' # $1`\n",
		);
		expect(handed("true # a ` $1\nrun $1\n", ["w"])).toBe(
			"true # a ` $1\nrun w\n",
		);
	});

	it.each([
		["where a command begins", "NS=$1 run"],
		["past another setting", "A=1 NS=$1 run"],
		["past a word that declares it", "export -r NS=$1; run"],
		["past a word that begins a command", "if NS=$1; then run; fi"],
		["past a bracket or a brace", "(NS=$1; run); { NS=$1; }"],
		["on a line after another", "run\nNS=$1 run"],
		// The round after: a case's pattern ends where a command begins.
		["past a case's pattern", "case $M in\n  *) NS=$1 ;;\nesac"],
		["past a case's pattern in brackets", "case $M in\n  (a|b) NS=$1 ;;\nesac"],
		[
			"past a case's second pattern on a line",
			"case $M in a) run ;; b) NS=$1 ;; esac",
		],
		[
			"past a case's second pattern in brackets",
			"case $M in (a) run ;; (b) NS=$1 ;; esac",
		],
		[
			"on a line a backslash joins, where a command begins",
			"cd /srv && \\\nNS=$1 && run",
		],
		["past a setting that brackets close", "A=$(date +%s) NS=$1 run"],
		["straight past a backslash that joins its line", "NS=\\\n$1 run"],
	])("takes a parameter set %s as one value", (_what, text) => {
		expect(handed(`${text}\n`, ["x y"])).toBe(
			`${text.replaceAll("$1", "'x y'")}\n`,
		);
	});

	it.each([
		["a program's name", "env NS=$1 ./deploy.sh"],
		["a program and its flags", "sudo -u ops NS=$1 ./deploy.sh"],
		["a setting cut from its line's start", `env ${"A=1 ".repeat(99)}KKK=$1`],
		// The round after: a word's end begins no command.
		["a brace that closes a word", "env A=${B} NS=$1 ./deploy.sh"],
		[
			"a bracket that closes a word",
			"env $(cat .env | xargs) NS=$1 ./deploy.sh",
		],
		["a brace with no space after it", "echo {NS=$1"],
		["a brace with a setting after it", "echo {A=1 NS=$1"],
		["a word that ends as one that declares", "make -f build.local NS=$1"],
		["a flag that ends as one that declares", "./tool --export NS=$1"],
		["a substitution that is the program", "$(which env) NS=$1 ./deploy.sh"],
		[
			"a line a backslash joins to its program's",
			"env \\\n  NS=$1 ./deploy.sh",
		],
		[
			"a line cut where a command would begin",
			`env ${"A=1 ".repeat(99)}K;KK=$1`,
		],
	])("splits a parameter set after %s, as the shell does", (_what, text) => {
		expect(handed(`${text}\n`, ["x y"])).toBe(`${text.replace("$1", "x y")}\n`);
		expect(handed(`${text.replace("$1", '"$@"')}\n`, ["x y", "z"])).toBe(
			`${text.replace("$1", "'x y' z")}\n`,
		);
	});

	// The round after: the filler ends a parameter where the reader does.
	it.each([
		["a quote a dollar opens", "safe=${1//$'\\''/} '}' $1\n"],
		["an apostrophe nothing closes", "cd ${DIR:?DIR isn't set}; run $1\n"],
		["a backslash in single quotes", "x=${A:-'\\'} '}' $1\n"],
	])("fills past a parameter in braces that holds %s", (_what, text) => {
		expect(handed(text, ["w"])).toBe(text.replace("$1", "w"));
	});

	it("reads a line back four hundred characters for a setting, and no more", () => {
		const line = (ones: number) => `A=${"1".repeat(ones)} NS=$1\n`;

		expect(handed(line(394), ["x y"])).toContain("NS='x y'\n");
		expect(handed(line(395), ["x y"])).toContain("NS=x y\n");
		expect(
			handed(`env \\\n${line(394)}`, ["x y"]),
			"a line joined to one farther back is cut",
		).toContain("NS=x y\n");
		expect(
			handed(`run\n${line(394)}`, ["x y"]),
			"a line that only follows one is whole",
		).toContain("NS='x y'\n");
		expect(
			handed(`${"true\n".repeat(100)}NS=$1\n`, ["x y"]),
			"a line that begins farther back is whole",
		).toContain("NS='x y'\n");
	});

	it("leaves a path under the home folder bare, as it was handed", () => {
		expect(handed('exec "$@"\n', ["~/sdk/bin/gcloud", "list"])).toBe(
			"exec ~/sdk/bin/gcloud list\n",
		);
	});

	it("reads each of two heredocs named on one line", () => {
		expect(handed("cat <<A <<'B'\n$1\nA\n$1\nB\n$1\n", ["w"])).toBe(
			"cat <<A <<'B'\nw\nA\n$1\nB\nw\n",
		);
	});

	it("fills nothing in a heredoc's name", () => {
		expect(handed('cat <<"$1"\n$2\n$1\necho "$2"\n', ["a b", "c d"])).toBe(
			"cat <<\"$1\"\n$2\n$1\necho 'c d'\n",
		);
	});

	it("takes a here-string for no heredoc", () => {
		expect(handed('cat <<<EOF\necho "$1"\nEOF\n', ["a b"])).toBe(
			"cat <<<EOF\necho 'a b'\nEOF\n",
		);
	});

	it("stands as it is with no words", () => {
		expect(handed('kubectl "$@" $1\n', [])).toBe('kubectl "$@" $1\n');
	});

	it("is nothing where its words make it longer than a million characters", () => {
		const text = 'echo "$1"\n'.repeat(1000);

		expect(handed(text, ["w".repeat(994)])).toHaveLength(MOST_HANDED);
		expect(handed(text, ["w".repeat(995)])).toBeUndefined();
	});
});
