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
		["a backslash", "a\\b", "'a\\\\b'"],
		["a quote", "it's", "'it'\\\\''s'"],
		["nothing to keep", "a.b", "a.b"],
	])("keeps %s in a word filled inside backticks", (_what, word, said) => {
		expect(handed('x=`echo $1 "$@"`; y="`echo $1`"; run $1\n', [word])).toBe(
			`x=\`echo ${said} ${said}\`; y="\`echo ${said}\`"; run ${quotedOutside(word)}\n`,
		);
	});

	it.each([
		["where a command begins", "NS=$1 run"],
		["past another setting", "A=1 NS=$1 run"],
		["past a word that declares it", "export -r NS=$1; run"],
		["past a word that begins a command", "if NS=$1; then run; fi"],
		["past a bracket or a brace", "(NS=$1; run); { NS=$1; }"],
		["on a line after another", "run\nNS=$1 run"],
	])("takes a parameter set %s as one value", (_what, text) => {
		expect(handed(`${text}\n`, ["x y"])).toBe(
			`${text.replaceAll("$1", "'x y'")}\n`,
		);
	});

	it.each([
		["a program's name", "env NS=$1 ./deploy.sh"],
		["a program and its flags", "sudo -u ops NS=$1 ./deploy.sh"],
		["a setting cut from its line's start", `env ${"A=1 ".repeat(99)}KKK=$1`],
	])("splits a parameter set after %s, as the shell does", (_what, text) => {
		expect(handed(`${text}\n`, ["x y"])).toBe(`${text.replace("$1", "x y")}\n`);
		expect(handed(`${text.replace("$1", '"$@"')}\n`, ["x y", "z"])).toBe(
			`${text.replace("$1", "'x y' z")}\n`,
		);
	});

	it("reads a line back four hundred characters for a setting, and no more", () => {
		const line = (ones: number) => `A=${"1".repeat(ones)} NS=$1\n`;

		expect(handed(line(394), ["x y"])).toContain("NS='x y'\n");
		expect(handed(line(395), ["x y"])).toContain("NS=x y\n");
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
