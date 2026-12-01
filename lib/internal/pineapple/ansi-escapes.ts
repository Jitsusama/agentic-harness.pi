/**
 * What bash makes of a `$'...'` string's body: each backslash escape
 * it reads there, as its own `ansicstr` does. Kept as written, as
 * before 1 December, `$'p\x69' -p go` ran pi unseen.
 */

/** Each one-letter escape and what bash makes of it. */
const LETTERS: Readonly<Record<string, string>> = {
	a: "\x07",
	b: "\b",
	e: "\x1b",
	E: "\x1b",
	f: "\f",
	n: "\n",
	r: "\r",
	t: "\t",
	v: "\v",
	"\\": "\\",
	"'": "'",
	'"': '"',
	"?": "?",
};

/** The digits each numbered escape takes, at most, and their base. */
const NUMBERED: Readonly<Record<string, { most: number; pattern: RegExp }>> = {
	x: { most: 2, pattern: /^[0-9a-fA-F]+/ },
	u: { most: 4, pattern: /^[0-9a-fA-F]+/ },
	U: { most: 8, pattern: /^[0-9a-fA-F]+/ },
};

/** The most octal digits `\nnn` takes. */
const OCTAL_MOST = 3;

/** The most a code point may be, past which bash writes nothing. */
const MOST_CODE_POINT = 0x10ffff;

/** What an octal escape keeps: one byte. */
const BYTE = 0xff;

/** Bits that `\cx` keeps of x, making it a control character. */
const CONTROL_BITS = 0x1f;

/**
 * The body of a `$'...'` string as bash reads it, ending at a NUL as
 * bash's string does. An escape bash doesn't know stays as written.
 */
export function ansiDecoded(body: string): string {
	let out = "";
	let at = 0;
	while (at < body.length) {
		const char = body.charAt(at);
		if (char !== "\\" || at + 1 >= body.length) {
			out += char;
			at += 1;
			continue;
		}
		const { text, takes } = escapeAt(body, at + 1);
		if (text === "\0") return out;
		out += text;
		at += 1 + takes;
	}
	return out;
}

/** What the escape after a backslash at `at` makes, and its length. */
function escapeAt(body: string, at: number): { text: string; takes: number } {
	const letter = body.charAt(at);
	const plain = LETTERS[letter];
	if (plain !== undefined) return { text: plain, takes: 1 };
	const octal = /^[0-7]+/.exec(body.slice(at, at + OCTAL_MOST))?.[0];
	if (octal !== undefined)
		return {
			text: fromCode(Number.parseInt(octal, 8) & BYTE),
			takes: octal.length,
		};
	if (letter === "c" && at + 1 < body.length)
		return {
			text: fromCode(body.charCodeAt(at + 1) & CONTROL_BITS),
			takes: 2,
		};
	const numbered = NUMBERED[letter];
	const digits =
		numbered === undefined
			? undefined
			: numbered.pattern.exec(body.slice(at + 1, at + 1 + numbered.most))?.[0];
	if (digits === undefined) return { text: `\\${letter}`, takes: 1 };
	return {
		text: fromCode(Number.parseInt(digits, 16)),
		takes: 1 + digits.length,
	};
}

/** The character at code point `code`, or none past Unicode's last. */
function fromCode(code: number): string {
	return code > MOST_CODE_POINT ? "" : String.fromCodePoint(code);
}
