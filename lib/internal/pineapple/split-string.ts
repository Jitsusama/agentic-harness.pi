/**
 * The words GNU env's `-S` splits its string into, as coreutils' env.c
 * splits them: whitespace or `\_` between words outside double quotes,
 * single quotes taken as written but for `\\` and `\'`, double quotes
 * reading `\"`, `\\`, `\$`, `\_` and the control escapes, a backslash
 * outside quotes reading the same, `\c` ending the string, and a `#`
 * opening a word ending it as a comment. Read only by whitespace, as
 * before 1 December, `env -S "'pi' -p go"` hid its start.
 *
 * An escape env doesn't know, a backslash ending the string and a `\c`
 * in double quotes are refused, as env refuses them, running nothing.
 * A `${NAME}` is kept as written, since its value isn't known here, as a
 * line's `$NAME` is.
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

/** What an escape does to the words: adds text, ends a word or the string. */
type Escape =
	| { readonly text: string }
	| { readonly ends: "word" | "string" }
	| { readonly refused: true };

/**
 * What the escape `next` does, in the quote it is in. In single quotes
 * only `\\` and `\'` are escapes; the rest is kept, backslash and all.
 */
function escaped(next: string, quote: "'" | '"' | undefined): Escape {
	if (quote === "'")
		return { text: next === "'" || next === "\\" ? next : `\\${next}` };
	if (next === "c")
		return quote === '"' ? { refused: true } : { ends: "string" };
	if (next === "_") return quote === '"' ? { text: " " } : { ends: "word" };
	const text = ESCAPED[next];
	return text === undefined ? { refused: true } : { text };
}

/** The words env -S makes of `value`, or none where env refuses it. */
export function splitWords(value: string): string[] | undefined {
	const words: string[] = [];
	let word: string | undefined;
	let quote: "'" | '"' | undefined;
	const end = () => {
		if (word !== undefined) words.push(word);
		word = undefined;
	};
	for (let at = 0; at < value.length; at++) {
		const char = value.charAt(at);
		if (quote === undefined && SPACE.test(char)) end();
		else if (quote === undefined && char === "#" && word === undefined) break;
		else if (char === quote) quote = undefined;
		else if (quote === undefined && (char === "'" || char === '"')) {
			quote = char;
			word ??= "";
		} else if (char !== "\\") word = (word ?? "") + char;
		else {
			at += 1;
			if (at >= value.length) return undefined;
			const read = escaped(value.charAt(at), quote);
			if ("refused" in read) return undefined;
			if ("text" in read) word = (word ?? "") + read.text;
			else if (read.ends === "word") end();
			else break;
		}
	}
	end();
	return words;
}
