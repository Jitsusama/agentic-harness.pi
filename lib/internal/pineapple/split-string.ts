/**
 * The words GNU env's `-S` splits its string into, as coreutils' env.c
 * splits them: whitespace or `\_` between words outside double quotes,
 * single quotes taken as written but for `\\` and `\'`, double quotes
 * reading `\"`, `\\`, `\$`, `\_` and the control escapes, a backslash
 * outside quotes reading the same, `\c` ending the string, and a `#`
 * opening a word ending it as a comment. Read only by whitespace, as
 * before 1 December, `env -S "'pi' -p go"` hid its start.
 *
 * A `${NAME}` is kept as written, since its value isn't known here, as a
 * line's `$NAME` is. An escape env refuses is kept as its letter, which
 * reads no start env itself wouldn't refuse to run.
 */

/** What env makes of each escape, outside single quotes. */
const ESCAPED: Readonly<Record<string, string>> = {
	'"': '"',
	"'": "'",
	"\\": "\\",
	$: "$",
	"#": "#",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "\t",
	v: "\v",
};

/** Whitespace that ends a word outside quotes, as env's isspace. */
const SPACE = /[ \t\n\v\f\r]/;

/** The words env -S makes of `value`. */
export function splitWords(value: string): string[] {
	const words: string[] = [];
	let word: string | undefined;
	let quote: "'" | '"' | undefined;
	const end = () => {
		if (word !== undefined) words.push(word);
		word = undefined;
	};
	for (let at = 0; at < value.length; at++) {
		const char = value.charAt(at);
		if (quote === undefined && SPACE.test(char)) {
			end();
			continue;
		}
		if (quote === undefined && char === "#" && word === undefined) break;
		if (char === quote) {
			quote = undefined;
			continue;
		}
		if (quote === undefined && (char === "'" || char === '"')) {
			quote = char;
			word ??= "";
			continue;
		}
		if (char !== "\\" || at + 1 >= value.length) {
			word = (word ?? "") + char;
			continue;
		}
		const next = value.charAt(++at);
		if (quote === "'") {
			word =
				(word ?? "") + (next === "'" || next === "\\" ? next : `\\${next}`);
			continue;
		}
		if (next === "c") break;
		if (next === "_") {
			if (quote === '"') word = `${word ?? ""} `;
			else end();
			continue;
		}
		word = (word ?? "") + (ESCAPED[next] ?? next);
	}
	end();
	return words;
}
