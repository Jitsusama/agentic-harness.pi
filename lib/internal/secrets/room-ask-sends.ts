/**
 * What a fetching program's call sends, and what of it the command
 * doesn't say (room-ask-reaches.ts): a head that names another server
 * or holds a line the command doesn't name, addresses curl makes of
 * a list or a range, a method asked for beside the one sent, and a
 * write to Google's own call for what stands over
 * every project, made by its address (HBZALA's ruling on the round on
 * #2801, F).
 *
 * An address is read as the program sends it and the server reads
 * it: each `%XX` as its letter, past a line's end, `/./` out and
 * `//` as one, a front's host as the service it fronts, and by the
 * web's rules as well as curl's. It is read as written: curl is
 * given no list or range to make addresses of, no file's name to
 * add to one, and no program a tab to take out of one. And no
 * letter, digit or `-._~` of one is written by its number, so each
 * name in it is the one every other reading of the command finds,
 * the production check's among them.
 *
 * What a program puts in an address is part of it, and is read so:
 * curl's `--get` data, and a `name==value` word of httpie's or xh's.
 * A write is refused where that is read from a file and what follows
 * the address's path is read at all (room-ask-above-sent.ts), since
 * the file is not the command's to show.
 *
 * What this doesn't see, said plainly: what a body names, a batch's
 * parts among it, which is why a write to one of Google's calls by
 * its RPC name, all of it in the body, is refused; what a file sent as a body holds; and Google's
 * hosts for licences, resellers and Chrome, whose writes are an
 * organization's too.
 */

import {
	asSent,
	byRpcName,
	mayNameAboveBy,
	namesAbove,
	namesAboveWith,
} from "./room-ask-above-sent.ts";
import { ABOVE, unescaped } from "./room-ask-held.ts";
import { type Call, said } from "./room-ask-options.ts";

/** A method that reads. */
const READS = /^(?:get|head)$/i;

/** The options by which curl and wget name a call's method. */
const METHOD_BY: readonly string[] = ["--request", "-X", "--method"];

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
const PUT_AS_A_WORD = /^((?:\\.|[^=:@\\])*)==(.*)$/s;

/**
 * The options whose value curl or wget sends as a header of its
 * own, or within one: curl writes `--user`'s name into the header
 * `--aws-sigv4` signs with, and wget the name it signs in with
 * into its answer to a server that asks for a digest, as written
 * (measured on wget 1.25.0, for `--user` and `--http-user`: a line's
 * end in the name sent what followed it as a line of its own). A
 * password is never sent as written, there or to a server that asks
 * for the plain kind, so wget's options for one are not here.
 */
const SENT_AS_A_LINE: readonly string[] = [
	"--header",
	"-H",
	"--user-agent",
	"-A",
	"-U",
	"--referer",
	"-e",
	"--cookie",
	"-b",
	"--range",
	"-r",
	"--oauth2-bearer",
	"--aws-sigv4",
	"--user",
	"-u",
	"--http-user",
];

/**
 * The options of httpie's and xh's whose value goes into a header as
 * written: the name it signs in with where a server asks for a
 * digest, a bearer's token, and a form's boundary. httpie 3.2.4 sent
 * a line's end followed by a space as written, a second line of the
 * header, and ended with nothing sent where no space followed; xh
 * 0.26.3 sent nothing for either (measured; the third round on
 * #2817).
 */
const SIGNS_AS_A_LINE: readonly string[] = [
	"--auth",
	"-a",
	"--bearer",
	"--boundary",
];

/** The options by which curl sends what `--get` puts in the address instead. */
const DATA: readonly string[] = [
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

/** The options by which curl sends more than a read, however else the call is written. */
const CURL_SENDS: readonly string[] = [
	"--json",
	"--form",
	"-F",
	"--form-string",
	"--upload-file",
	"-T",
];

/**
 * Those by which wget does. Its own short options are other words
 * than curl's: `-T` is how long it waits (the round on #2804, F17).
 */
const WGET_SENDS: readonly string[] = [
	"--post-data",
	"--post-file",
	"--body-data",
	"--body-file",
];

/**
 * A letter, a digit or one of `-._~` written by its number. No
 * address needs one escaped; the server reads it as the letter, and
 * httpie and wget send the letter itself (measured on curl 8.23,
 * wget 1.25.0, httpie 3.2.4 and xh 0.26.3: `projects/prod%2Dproject`
 * reached the server as written from curl and xh, and as
 * `projects/prod-project` from the other two). So a name written
 * with one is a name that no reading of the command's words finds,
 * a production project's among them, and Joel is shown a name he
 * may not know (the second round on #2817).
 */
const BY_NUMBER = /%(?:2[de]|3\d|4[1-9a-f]|5[\daf]|6[1-9a-f]|7[\dae])/i;

/** What a line's end is, wherever it stands in a word. */
const LINE_END = /[\r\n]/;

/** An option of a call's, as its words were read. */
type Given = Call["given"][number];

/**
 * What curl or wget takes for an option's value: all of it, an `=`
 * after a short option among it (`-X=PUT` names the method `=PUT`).
 */
function taken(given: Given): string {
	return given.value ?? "";
}

/** Whether curl is told to put its data in the address. */
function inAddress(call: Call): boolean {
	return call.given.some(
		(given) => given.name === "--get" || given.name === "-G",
	);
}

/** The options whose value `--get` puts in the address: curl's data, and `--json`'s (HBZALA's measure on #2808). */
function putInAddress(call: Call): readonly Given[] {
	return inAddress(call)
		? call.given.filter(
				(given) => DATA.includes(given.name) || given.name === "--json",
			)
		: [];
}

/**
 * A piece of what a program puts in its address beside the address
 * written: the word of the command that gives it, all that is put
 * there through it, as the program joins it, and whether a file's
 * content stands in it, which the command doesn't show.
 */
interface Put {
	readonly word: string;
	readonly through: string;
	readonly filed: boolean;
}

/** What curl's `--get` puts in the address, piece by piece. */
function putByCurl(call: Call): readonly Put[] {
	const data = putInAddress(call);
	return data.map((given, at) => ({
		word: taken(given),
		through: joined(data.slice(0, at + 1)),
		filed: encodesAFile(given),
	}));
}

/** What httpie's or xh's `name==value` words put in the address, piece by piece. */
function putByWords(call: Call, addresses: readonly string[]): readonly Put[] {
	const put: Put[] = [];
	for (const word of itemsOf(call, addresses)) {
		const [, name, value] = PUT_AS_A_WORD.exec(word) ?? [];
		if (name === undefined || value === undefined) continue;
		const before = put.at(-1)?.through;
		put.push({
			word,
			through: `${before === undefined ? "" : `${before}&`}${name}=${value}`,
			filed: value.startsWith("@"),
		});
	}
	return put;
}

/** Whether `given`'s value is read from a file. */
function fromAFile(given: Given): boolean {
	return READS_A_FILE.includes(given.name) && taken(given).startsWith("@");
}

/**
 * Whether `given` is a `--data-urlencode` that reads a file: its
 * value holds an `@` and no `=`, which curl looks for first. What
 * the file holds is sent encoded, so it asks for no method, and may
 * still name a thing, since a server reads each `%XX` as its letter.
 */
function encodesAFile(given: Given): boolean {
	const value = taken(given);
	return (
		given.name === "--data-urlencode" &&
		value.includes("@") &&
		!value.includes("=")
	);
}

/**
 * The data `--get` puts in the address, as curl joins it: an `&`
 * before each piece but `--json`'s, which it adds with nothing
 * between, so a name may be written over two of them (the third
 * round on #2808; HBZALA's measure on curl 8.23).
 */
function joined(data: readonly Given[]): string {
	return data.reduce(
		(whole, given) =>
			whole +
			(whole === "" || given.name === "--json" ? "" : "&") +
			taken(given),
		"",
	);
}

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

/**
 * What of an option's value curl sends as written: all of it, but
 * of `--data-urlencode`'s only the name before its first `=`, or
 * where it holds none before its first `@`, since curl encodes
 * the rest, a line's end among it.
 */
function sentAsWritten(given: Given): string {
	const value = taken(given);
	if (given.name !== "--data-urlencode") return value;
	const named = value.includes("=") ? value.indexOf("=") : value.indexOf("@");
	return named < 0 ? "" : value.slice(0, named);
}

/** Whether `address` asks for another method, however a program sends it. */
function asksInAddress(address: string): boolean {
	return asSent(address).some((read) =>
		OVERRIDES_IN_ADDRESS.test(unescaped(read)),
	);
}

/** What stands in an address for a list or a range, to curl. */
const MAKES_MORE = /[{}[\]]/;

/**
 * The address of curl's that holds a list or a range, or nothing.
 * curl makes one address of `{folders}` and of `fold{e}rs`, and
 * several of `{a,b}` and `[1-3]`, so what it sends is not what the
 * command shows, and a name or a method read in the word as written
 * is not the one sent (HBZALA's probe of #2808, measured on curl
 * 8.23). With `--globoff` curl sends the word as written.
 */
function madeByCurl(
	program: string,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	const asWritten = call.given.some(
		(given) => given.name === "--globoff" || given.name === "-g",
	);
	return program === "curl" && !asWritten
		? addresses.find((address) => MAKES_MORE.test(address))
		: undefined;
}

/**
 * The address curl adds a file's name to, or nothing: one whose
 * path has no name at its end, or a dot there, written or escaped,
 * which curl takes out first, where a file is sent with `-T` (`-`
 * and `.` name none: curl reads what it is handed). What
 * curl sends to is then no address the command shows, and a name
 * above can be the file's (the third round on #2808; HBZALA's
 * measure on curl 8.23).
 */
function namedByAFile(
	program: string,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	const sends = call.given.some(
		(given) =>
			(given.name === "-T" || given.name === "--upload-file") &&
			!["", "-", "."].includes(taken(given)),
	);
	return program === "curl" && sends
		? addresses.find((address) => {
				const path = address
					.replace(/^(?:[a-z][a-z0-9+.-]*:\/\/)?[^/?#]*/i, "")
					.replace(/[?#].*$/s, "");
				return /^(?:\.|%2e)?$/i.test(path.slice(path.lastIndexOf("/") + 1));
			})
		: undefined;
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
function itemsOf(call: Call, addresses: readonly string[]): readonly string[] {
	const [address] = addresses;
	const at = address === undefined ? -1 : call.words.indexOf(address);
	return call.words.slice(at + 1);
}

/** The headers httpie or xh is given by a word, each by its name in small letters. */
function headerWords(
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
function headersGiven(call: Call): { name: string; word: string }[] {
	return call.given
		.filter((given) => HEADER_BY.includes(given.name))
		.map((given) => ({
			name: (NAMED.exec(taken(given))?.[1] ?? "").toLowerCase(),
			word: taken(given),
		}));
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
function asksAnother(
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

/**
 * Why the head of what a fetching program sends leaves unsaid which
 * server is asked, or for what, or nothing: Google's front goes by a
 * Host header whatever host the address names (HBZALA's probe of
 * #2808); a header curl reads from a file may be that one or one that
 * asks for another method; and a line's end in a header's value or
 * in what `--get` puts in the address, or a method that is no plain
 * word, is sent as written, a line or a path of its own that the
 * command doesn't name (the round on #2808, F21).
 */
function headerUnread(
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	if (one) {
		const headers = headerWords(call, addresses);
		const split = headers.find((each) => LINE_END.test(each.word));
		if (split !== undefined) {
			return `a line's end in a header (${said(split.word)}), which may be sent as a header the command doesn't name`;
		}
		const named = headers.find((each) => each.name === "host");
		if (named !== undefined) return hostNamed(named.word);
		const signed = call.given.find(
			(given) =>
				SIGNS_AS_A_LINE.includes(given.name) && LINE_END.test(taken(given)),
		);
		return signed === undefined
			? undefined
			: `a line's end in what ${signed.name} takes (${said(taken(signed))}), and what follows it may be sent as a header the command doesn't name`;
	}
	const method = call.given
		.filter((given) => METHOD_BY.includes(given.name))
		.map(taken)
		.find((value) => !/^[a-z]+$/i.test(value));
	if (method !== undefined) {
		return `a method that is no plain word (${said(method)}), which is sent as written and may ask for more than its address says`;
	}
	const broken = [
		...call.given.filter((given) => SENT_AS_A_LINE.includes(given.name)),
		...putInAddress(call),
	].find((given) => LINE_END.test(sentAsWritten(given)));
	if (broken !== undefined) {
		return `a line's end in what ${broken.name} takes (${said(taken(broken))}), and what follows it may be sent as a header the command doesn't name`;
	}
	const headers = headersGiven(call);
	const named = headers.find((each) => each.name === "host");
	if (named !== undefined) return hostNamed(named.word);
	const filed = headers.find((each) => each.word.startsWith("@"));
	return filed === undefined
		? undefined
		: `a header read from a file (${said(filed.word)}), which may name another server than its address or ask for another method`;
}

/**
 * The address of wget's whose name before its host holds a line's
 * end once each `%XX` is read as its letter, or nothing. wget reads
 * it so and signs in with the name as it does with `--user`'s:
 * `https://a%0AX-Evil@host.example/` sent `X-Evil` at the start of
 * a line of its own to a server that asked for a digest (measured
 * on wget 1.25.0).
 */
function namedOverALine(
	program: string,
	addresses: readonly string[],
): string | undefined {
	if (program !== "wget") return undefined;
	return addresses.find((address) => {
		const [, authority = ""] =
			/^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)/is.exec(address) ?? [];
		const [name = ""] = authority
			.slice(0, Math.max(authority.lastIndexOf("@"), 0))
			.split(":");
		return LINE_END.test(unescaped(name));
	});
}

/** What is said of a Host header. */
function hostNamed(header: string): string {
	return `a Host header (${said(header)}), so its address doesn't say which server is asked`;
}

/**
 * Whether a fetching program's call is more than a read: a method
 * other than GET or HEAD, or a body. curl's `--get` puts its data in
 * the address, `--json`'s too, which is a read (measured on curl
 * 8.23: a GET with no body). httpie and xh choose POST by themselves
 * where anything is sent, a piped input among it, so for them only a
 * call that writes GET or HEAD before its address reads.
 */
function writes(program: string, one: boolean, call: Call): boolean {
	if (one) {
		const [first, second] = call.words;
		return !(second !== undefined && READS.test(first ?? ""));
	}
	const sends = program === "wget" ? WGET_SENDS : CURL_SENDS;
	const put = inAddress(call);
	return call.given.some(
		(given) =>
			(sends.includes(given.name) && !(put && given.name === "--json")) ||
			(!put && DATA.includes(given.name)) ||
			(METHOD_BY.includes(given.name) && !READS.test(taken(given))),
	);
}

/**
 * Why what `program` sends is more than its command says, or
 * nothing: for curl and wget, and where `one` word is the address,
 * for httpie and xh.
 */
export function sendsUnread(
	program: string,
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	const split = addresses.find((address) => LINE_END.test(address));
	if (split !== undefined) {
		return `its command gives ${program} a line's end in an address (${said(split)}), and what follows it may be sent as a line of its own, a header the command doesn't name; a room's ask writes an address on one line`;
	}
	const tabbed = addresses.find((address) => address.includes("\t"));
	if (tabbed !== undefined) {
		return `its command gives ${program} a tab in an address (${said(tabbed)}), which a program may take out before it sends it, so the address sent may not be the one read; a room's ask writes an address with none`;
	}
	// One at its start is no https address, and is refused as none
	// before this is asked (room-ask-reaches.ts).
	const spaced = addresses.find((address) => address.endsWith(" "));
	if (spaced !== undefined) {
		return `its command gives ${program} a space at the end of an address (${said(spaced)}), which a program may take out before it sends it, so the address sent may not be the one read; a room's ask writes an address with none`;
	}
	const made = madeByCurl(program, call, addresses);
	if (made !== undefined) {
		return `its command gives curl a brace or a bracket in an address (${said(made)}), which curl may read as a list or a range and send other addresses than the one shown; a room's ask writes each address out, or has curl send one as written with --globoff`;
	}
	const added = namedByAFile(program, call, addresses);
	if (added !== undefined) {
		return `its command has curl send a file to an address with no name at its end (${said(added)}), to which curl may add the file's name, an address the command doesn't show; a room's ask writes the address out whole`;
	}
	const named = namedOverALine(program, addresses);
	if (named !== undefined) {
		return `its command gives wget a line's end in the name before an address's host (${said(named)}), which wget sends as written where a server asks it to sign in by a digest, a header the command doesn't name; a room's ask names its server in the address and its headers in the command`;
	}
	const header = headerUnread(one, call, addresses);
	if (header !== undefined) {
		return `its command gives ${program} ${header}; a room's ask names its server in the address and its headers in the command`;
	}
	const asks = asksAnother(one, call, addresses);
	if (asks !== undefined) {
		return `its command gives ${program} ${asks}; a room's ask names its method where ${program} takes one, and asks for no other`;
	}
	return (
		writesAbove(program, one, call, addresses) ??
		byNumber(program, one, call, addresses)
	);
}

/**
 * Why `program` is given a letter by its number, or nothing: in an
 * address, or in data curl's `--get` puts there as written, which
 * is all of it but what `--data-urlencode` takes after its `=`.
 */
function byNumber(
	program: string,
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	const address = addresses.find((written) => BY_NUMBER.test(written));
	const raw = (given: Given): string =>
		given.name === "--data-urlencode"
			? taken(given).replace(/=.*$/s, "")
			: taken(given);
	const data =
		address === undefined && !one
			? putInAddress(call).find((given) => BY_NUMBER.test(raw(given)))
			: undefined;
	const held = address ?? (data === undefined ? undefined : taken(data));
	if (held === undefined) return undefined;
	const where = address === undefined ? "data for its address" : "an address";
	return `its command gives ${program} a letter written by its number (${BY_NUMBER.exec(held)?.[0]}) in ${where} (${said(held)}), which a server reads as the letter, so a name there is not the one the command shows; a room's ask writes the letters and digits of an address as they are, and its - . _ and ~`;
}

/**
 * Why a write of `program`'s is one to what stands over every
 * project, or nothing. A write to Google's own call for an
 * organization, a folder or a billing account holds every project
 * and names none: the grant gcloud is refused, made by its address.
 * What a body names is not read: a call that makes a project under
 * an organization names it there. So a call by its RPC name, which
 * names all it changes in its body, is refused as one that may.
 */
function writesAbove(
	program: string,
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	if (!writes(program, one, call)) return undefined;
	// Under curl's `--get` the data is no body, so what makes the
	// call a write is its method, a form or an upload, and the way
	// to a read the words name keeps the data.
	const put = one ? putByWords(call, addresses) : putByCurl(call);
	const curls =
		put.length > 0
			? "no method but GET or HEAD, and no form or upload"
			: "no method but GET or HEAD and nothing sent";
	const read = `it is read with ${one ? "GET or HEAD written before its address" : curls}`;
	const above = addresses.find(namesAbove);
	if (above !== undefined) {
		return `its command has ${program} send more than a read to ${said(above)}, and a write there ${ABOVE}; ${read}`;
	}
	const rpc = addresses.find(byRpcName);
	if (rpc !== undefined) {
		return `its command has ${program} send more than a read to one of Google's calls by its RPC name (${said(rpc)}), which names what it changes only in a body nothing here reads, what stands over every project perhaps; a room's ask writes to Google's calls by their REST paths`;
	}
	// What a program puts in an address is part of it: the same
	// call with it written after the `?` is refused. A file's
	// content put there is not the command's to show, so it is
	// refused wherever what follows the path is read at all.
	const what = one ? "a word" : "data";
	for (const address of addresses) {
		const filed = mayNameAboveBy(address)
			? put.find((piece) => piece.filed)
			: undefined;
		if (filed !== undefined) {
			return `its command has ${program} send more than a read to ${said(address)} with ${what} for its address read from a file (${said(filed.word)}), which may name what stands over every project, where a write ${ABOVE}; a room's ask writes what it puts in such an address in the command`;
		}
		const names = put.find((piece) => namesAboveWith(address, piece.through));
		if (names !== undefined) {
			return `its command has ${program} send more than a read to ${said(address)} with ${what} put in its address (${said(names.word)}) that names what stands over every project, and a write there ${ABOVE}; ${read}`;
		}
	}
	return undefined;
}
