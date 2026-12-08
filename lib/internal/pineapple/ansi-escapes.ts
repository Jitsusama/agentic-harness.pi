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

/** What an octal or `\x` escape keeps: one byte. */
const BYTE = 0xff;

/** Bits that `\cx` keeps of x, making it a control character. */
const CONTROL_BITS = 0x1f;

/** What `\c?` makes: DEL, as bash's TOCTRL has it. */
const DELETE = 0x7f;

/**
 * The private-use characters, which the guard's own readers take as
 * stand-ins (writes.ts marks a defused `<<` with them), so one decoded
 * from an escape is written as the replacement character in its place.
 */
const PRIVATE_USE = { first: 0xe000, last: 0xf8ff } as const;

/** What stands in for a decoded private-use character. */
const REPLACEMENT = "\uFFFD";

/** Hex digits, as many as there are. */
const HEX = /^[0-9a-fA-F]+/;

/**
 * The body of a `$'...'` string as bash reads it, ending at a NUL as
 * bash's string does. An escape bash doesn't know stays as written.
 */
export function ansiDecoded(body: string): string {
	return ansiDecodedFrom(body, 0).text;
}

/**
 * `body` from `from` on as {@link ansiDecoded} reads it, and where
 * the NUL that ended it stands, past its escape: the body's length
 * where none did.
 */
export function ansiDecodedFrom(
	body: string,
	from: number,
): { text: string; ends: number } {
	let out = "";
	let at = from;
	while (at < body.length) {
		const char = body.charAt(at);
		if (char !== "\\" || at + 1 >= body.length) {
			out += char;
			at += 1;
			continue;
		}
		const { text, takes } = escapeAt(body, at + 1);
		if (text === "\0") return { text: out, ends: at + 1 + takes };
		out += text;
		at += 1 + takes;
	}
	return { text: out, ends: body.length };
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
	if (letter === "c" && at + 1 < body.length) {
		const of = body.charAt(at + 1);
		// POSIX has $'\c\\' take both backslashes, as bash does.
		const both = of === "\\" && body.charAt(at + 2) === "\\";
		return {
			text: fromCode(
				of === "?" ? DELETE : of.toUpperCase().charCodeAt(0) & CONTROL_BITS,
			),
			takes: both ? 3 : 2,
		};
	}
	if (letter === "x" && body.charAt(at + 1) === "{") {
		// ksh93's \x{HH...}, which bash reads too: every hex digit, then
		// its brace if there. Only the low byte is kept, which is its last
		// two digits, read alone since a long run loses it to rounding.
		const digits = HEX.exec(body.slice(at + 2))?.[0] ?? "";
		const closed = body.charAt(at + 2 + digits.length) === "}";
		return {
			text: fromCode(Number.parseInt(digits.slice(-2) || "0", 16) & BYTE),
			takes: 2 + digits.length + (closed ? 1 : 0),
		};
	}
	const numbered = NUMBERED[letter];
	const digits =
		numbered === undefined
			? undefined
			: numbered.pattern.exec(body.slice(at + 1, at + 1 + numbered.most))?.[0];
	if (digits === undefined) return { text: `\\${letter}`, takes: 1 };
	const code = Number.parseInt(digits, 16);
	return {
		text: fromCode(letter === "x" ? code & BYTE : code),
		takes: 1 + digits.length,
	};
}

/**
 * The character at code point `code`, the replacement character for a
 * private-use one, or none past Unicode's last.
 */
function fromCode(code: number): string {
	if (code > MOST_CODE_POINT) return "";
	if (code >= PRIVATE_USE.first && code <= PRIVATE_USE.last) return REPLACEMENT;
	return String.fromCodePoint(code);
}
