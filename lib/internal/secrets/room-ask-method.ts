/**
 * What in a fetching program's call asks the server for another
 * method than the one it sends (room-ask-sends.ts): a name in the
 * address or in what a program puts there, or a header. Google's
 * calls go by one on a GET, so a call that reads to every other
 * rule would write.
 */

import { asSent } from "./room-ask-above-sent.ts";
import { unescaped } from "./room-ask-held.ts";
import { type Call, said } from "./room-ask-options.ts";
import {
	fromAFile,
	type Given,
	headersGiven,
	headerWords,
	itemsOf,
	joined,
	PUT_AS_A_WORD,
	putInAddress,
	taken,
} from "./room-ask-sent-words.ts";

/** A header by which Google's calls take another method than the one sent. */
const OVERRIDES = /^x-(?:http-)?method(?:-override)?$/i;

/**
 * The names by which Google's calls take another method from the
 * address, or a header that asks for one (`$httpHeaders`). Those it
 * doesn't go by are refused as well, which costs a room nothing.
 */
const ASKS = String.raw`(?:\$?http(?:Method|Headers)|x-http-method(?:-override)?|_method)`;

/**
 * The same method asked for in what `--get` puts in the address: at
 * the start of the data or past an `&`, before the `=` or the `@`
 * that reads its value from a file.
 */
const OVERRIDES_IN_DATA = new RegExp(`(?:^|[&?;])${ASKS}[=@]`, "i");

/** The same asked for in the address, past a `;` too, which some servers take for an `&`. */
const OVERRIDES_IN_ADDRESS = new RegExp(`[?&;]${ASKS}=`, "i");

/** The same as a word of httpie's or xh's, which puts `name==value` in the address. */
const OVERRIDES_AS_A_WORD = new RegExp(`^${ASKS}==`, "i");

/**
 * The data from each piece on through the `--json` pieces that
 * directly follow it, read as if that piece opened the query: what
 * curl makes of the pieces before it may be nothing
 * (`--data-urlencode =`, or an empty file's), and then it does
 * (HBZALA's measure on #2808). No rule here knows what each option
 * makes of its value, so none is trusted to stand before another,
 * and a name read this way alone is said to ask only where that is
 * so (`-d x --json _method=1` sends `x_method=1`, which asks for
 * nothing; the fifth round on #2808).
 */
function runs(data: readonly Given[]): Given[][] {
	return data.map((given, at) => {
		const rest = data.slice(at + 1);
		const ends = rest.findIndex((next) => next.name !== "--json");
		return [given, ...(ends < 0 ? rest : rest.slice(0, ends))];
	});
}

/** Whether `data`, as curl joins it, asks for another method. */
function asksInData(data: readonly Given[]): boolean {
	return OVERRIDES_IN_DATA.test(unescaped(joined(data)));
}

/**
 * The piece of `data` that completes the name that asks, with the
 * `=` or `@` after it, or nothing where the data asks for no other
 * method: a word of the command's own, where the join's first
 * letters may hold none (the fifth round on #2808).
 */
function asksBy(data: readonly Given[]): Given | undefined {
	return asksInData(data)
		? data.find((_, at) => asksInData(data.slice(0, at + 1)))
		: undefined;
}

/** Whether `address` asks for another method, however a program sends it. */
function asksInAddress(address: string): boolean {
	return asSent(address).some((read) =>
		OVERRIDES_IN_ADDRESS.test(unescaped(read)),
	);
}

/**
 * What in a fetching program's call asks the server for another
 * method than the one it sends, or nothing. Google's calls go by a
 * header or a name in the address on a GET (HBZALA's measure on
 * #2808), so a call that reads to every other rule here, and to the
 * production check, would write: a project's own things as well as
 * what stands above (the round on #2808, F17). It is refused whatever
 * the address and whatever the method sent.
 */
export function asksAnother(
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	const address = addresses.find(asksInAddress);
	if (address !== undefined) return asked("an address", address);
	const headers = one ? headerWords(call, addresses) : headersGiven(call);
	const header = headers.find((each) => OVERRIDES.test(each.name));
	if (header !== undefined) return asked("a header", header.word);
	if (one) {
		// A word put in the address is read as the address is: past a
		// `;` or an `&` in it, which the program escapes and a server
		// that reads the letter first would split at.
		const word = itemsOf(call, addresses).find((each) => {
			const [, name, value] = PUT_AS_A_WORD.exec(each) ?? [];
			return (
				OVERRIDES_AS_A_WORD.test(unescaped(each)) ||
				(name !== undefined && asksInAddress(`?${name}=${value}`))
			);
		});
		return word === undefined ? undefined : asked("a word", word);
	}
	const data = putInAddress(call);
	const filed = data.find(fromAFile);
	if (filed !== undefined) {
		return `data for its address read from a file (${said(taken(filed))}), which may ask for another method than the one sent`;
	}
	const ends = asksBy(data);
	if (ends !== undefined) return asked("data for its address", taken(ends));
	const led = runs(data).find(asksInData);
	const [first] = led ?? [];
	const last = asksBy(led ?? []);
	if (first !== undefined && last !== undefined) {
		const before = first === last ? "it" : said(taken(first));
		return `data for its address that asks for another method (${said(taken(last))}) where curl makes nothing of the data before ${before}, which a server may go by whatever method is sent`;
	}
	// What `--data-urlencode` takes is sent encoded, and maybe with a
	// first `=` dropped or as a file's content, so a `--json` piece
	// added right after it finishes a name no reading here can make
	// (`--data-urlencode =_method --json =delete`; the fourth round
	// on #2808). A later `--json` piece is refused with that one.
	const after = data.find(
		(given, at) =>
			given.name === "--json" && data[at - 1]?.name === "--data-urlencode",
	);
	return after === undefined
		? undefined
		: `data for its address that --json adds right after what --data-urlencode encodes (${said(taken(after))}), so the name the two make can't be read and may ask for another method`;
}

/** What is said of `what` that asks for another method. */
function asked(what: string, written: string): string {
	return `${what} that asks for another method (${said(written)}), which a server may go by whatever method is sent`;
}
