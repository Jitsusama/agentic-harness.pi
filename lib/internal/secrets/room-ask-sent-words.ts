/**
 * The words of a fetching program's call that it sends, as each
 * program is given them (room-ask-sends.ts): what an option takes,
 * the data curl's `--get` puts in the address and how curl joins it,
 * the words of httpie's or xh's that follow its address, and the
 * headers each is given. What is read of them is another module's:
 * what asks for another method (room-ask-method.ts), and what a
 * call's head and its address leave unsaid (room-ask-sends.ts).
 */

import type { Call, Given } from "./room-ask-options.ts";

/** The options by which curl and wget give a header. */
const HEADER_BY: readonly string[] = ["--header", "-H"];

/**
 * A header's name, as curl and wget are given it: what stands before
 * the first `:`, or before a `;` that gives it no value.
 */
const NAMED = /^\s*([^:;\s]+)\s*[:;]/;

/**
 * A word of httpie's or xh's that gives a header: a name, then `:`
 * with no `=` after it, or a `;` that ends the word. A word that
 * holds `=` or `@` first, or `:=`, is a field of the body
 * (`host:=1` is one named host; the second round on #2808).
 */
const HEADER_WORD = /^([^=:@;\\]+)(?::(?!=)|;$)/;

/**
 * A word of httpie's or xh's that it puts in the address: a name,
 * `==` and a value, the name holding none of the marks either reads
 * a word by before it, but after a backslash, which keeps a mark in
 * the name. A value that starts with `@` is read from the file it
 * names (measured on httpie 3.2.4 and xh 0.26.3, which sent
 * `?parent=organizations%2F1` for `parent==organizations/1` and for
 * `parent==@f.txt`). The name may be none: both sent
 * `?=organizations%2F1` for `==organizations/1`. And it may hold a
 * `;`, which xh keeps in the name (`?a%3Bb=…`) where httpie ends
 * with nothing sent (the second round on #2817).
 */
export const PUT_AS_A_WORD = /^((?:\\.|[^=:@\\])*)==(.*)$/s;

/**
 * A name or a value of such a word as the program reads it: a
 * backslash before one of the marks it reads a word by is taken
 * out, in the value as in the name (measured on httpie 3.2.4 and xh
 * 0.26.3: both sent `?a=1%26_method%3Ddelete` for
 * `a==1&_method\=delete` and `?a%3Bb=1` for `a\;b==1`, and kept the
 * backslash of `a\&b==x` and of `a==b\c`). Of two backslashes xh
 * sent one and httpie both, which no name sought here holds.
 */
export function unmarked(part: string): string {
	return part.replace(/\\([=:@;])/g, "$1");
}

/** The options by which curl sends what `--get` puts in the address instead. */
export const DATA: readonly string[] = [
	"--data",
	"-d",
	"--data-raw",
	"--data-binary",
	"--data-urlencode",
	"--data-ascii",
];

/**
 * Those of them, and `--json`, that read a file named after an
 * `@` and send what it holds as it stands. `--data-raw` takes
 * the `@` for a letter. `--data-urlencode` reads a file too, but
 * encodes what it holds, so that asks for nothing (HBZALA's
 * measure on #2808).
 */
const READS_A_FILE: readonly string[] = [
	"--data",
	"-d",
	"--data-binary",
	"--data-ascii",
	"--json",
];

/**
 * What curl or wget takes for an option's value: all of it, an `=`
 * after a short option among it (`-X=PUT` names the method `=PUT`).
 */
export function taken(given: Given): string {
	return given.value ?? "";
}

/** Whether curl is told to put its data in the address. */
export function inAddress(call: Call): boolean {
	return call.given.some(
		(given) => given.name === "--get" || given.name === "-G",
	);
}

/** The options whose value curl sends as data: its data options, and `--json`. */
export function dataOf(call: Call): readonly Given[] {
	return call.given.filter(
		(given) => DATA.includes(given.name) || given.name === "--json",
	);
}

/** Those of them `--get` puts in the address: all (HBZALA's measure on #2808). */
export function putInAddress(call: Call): readonly Given[] {
	return inAddress(call) ? dataOf(call) : [];
}

/** Whether `given`'s value is read from a file. */
export function fromAFile(given: Given): boolean {
	return READS_A_FILE.includes(given.name) && taken(given).startsWith("@");
}

/**
 * Whether `given` is a `--data-urlencode` that reads a file: its
 * value holds an `@` and no `=`, which curl looks for first. What
 * the file holds is sent encoded, so it asks for no method, and may
 * still name a thing, since a server reads each `%XX` as its letter.
 */
export function encodesAFile(given: Given): boolean {
	const value = taken(given);
	return (
		given.name === "--data-urlencode" &&
		value.includes("@") &&
		!value.includes("=")
	);
}

/**
 * Data as curl joins it, in a body or where `--get` puts it in the
 * address: an `&` before each piece but `--json`'s, which it adds
 * with nothing between, so a name may be written over two of them
 * (the third round on #2808; HBZALA's measure on curl 8.23).
 */
export function joined(data: readonly Given[]): string {
	return data.reduce(
		(whole, given) =>
			whole +
			(whole === "" || given.name === "--json" ? "" : "&") +
			taken(given),
		"",
	);
}

/**
 * `data` as curl joins it where each piece read from a file holds
 * nothing: an empty file's piece adds nothing, `--data-urlencode`'s
 * with its name among it, so the pieces beside it meet and a name
 * is written over them all the same (`--json @/dev/null` between
 * two, `--data-urlencode p@/dev/null` before them; the sixth and
 * seventh rounds on #2820, measured on curl 8.23). What a file does
 * hold is not read.
 */
export function joinedBare(data: readonly Given[]): string {
	return joined(
		data.map((given) =>
			fromAFile(given) || encodesAFile(given) ? { ...given, value: "" } : given,
		),
	);
}

/**
 * What of an option's value curl sends as written: all of it, but
 * of `--data-urlencode`'s only the name before its first `=`, or
 * where it holds none before its first `@`, since curl encodes
 * the rest, a line's end among it.
 */
export function sentAsWritten(given: Given): string {
	const value = taken(given);
	if (given.name !== "--data-urlencode") return value;
	const named = value.includes("=") ? value.indexOf("=") : value.indexOf("@");
	return named < 0 ? "" : value.slice(0, named);
}

/**
 * The words of httpie's or xh's call that follow its address: what
 * it sends, each a header, a field or a name for the address. They
 * are told from the address by their place. Until 5 December a word
 * was skipped where it read as the address does, so one written
 * twice was read once: the program named https takes
 * `Host:a@host.example` for an address, a name and a password before
 * its host, and sends the same word after it as a Host header
 * (measured on httpie 3.2.4). The address is found again by how it
 * reads, which is its place: a word before it is a method, which
 * holds no dot and so is no address a room may reach
 * (room-ask-reaches.ts).
 */
export function itemsOf(
	call: Call,
	addresses: readonly string[],
): readonly string[] {
	const [address] = addresses;
	const at = address === undefined ? -1 : call.words.indexOf(address);
	return call.words.slice(at + 1);
}

/** The headers httpie or xh is given by a word, each by its name in small letters. */
export function headerWords(
	call: Call,
	addresses: readonly string[],
): { name: string; word: string }[] {
	return itemsOf(call, addresses).flatMap((word) => {
		const name = HEADER_WORD.exec(word)?.[1];
		return name === undefined
			? []
			: [{ name: name.trim().toLowerCase(), word }];
	});
}

/** The headers curl or wget is given by an option, each by its name in small letters. */
export function headersGiven(call: Call): { name: string; word: string }[] {
	return call.given
		.filter((given) => HEADER_BY.includes(given.name))
		.map((given) => ({
			name: (NAMED.exec(taken(given))?.[1] ?? "").toLowerCase(),
			word: taken(given),
		}));
}
