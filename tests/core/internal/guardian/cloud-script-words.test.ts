import { describe, expect, it } from "vitest";
import {
	handed,
	MOST_HANDED,
} from "../../../../lib/core/internal/guardian/cloud-script-words.ts";

// The round on #2783: words pasted in quotes of their own wherever a
// parameter stood opened a quote the script never closed, and a word
// the shell would split was read as one.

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

		expect(handed(text, ["a b"])).toBe(
			"cat <<-EOF\n\ta b\n\tEOF\necho 'a b'\n",
		);
		expect(handed(text.replace("<<-", "<<"), ["a b"])).toBe(
			'cat <<EOF\n\ta b\n\tEOF\necho "a b"\n',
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
