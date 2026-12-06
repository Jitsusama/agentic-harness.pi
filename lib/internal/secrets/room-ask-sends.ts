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
 * letter, digit or `-._~` of one is written by its number, so the
 * letters of each name in it are the ones every other reading of
 * the command finds. A name that stands right after an escape an
 * address does need (`%2F`, `%40`) is found by the production
 * check, which reads the command as a server does as well
 * (room-ask-production.ts).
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
	byRpcName,
	mayNameAboveBy,
	namesAbove,
	namesAboveWith,
} from "./room-ask-above-sent.ts";
import { ABOVE, unescaped } from "./room-ask-held.ts";
import { asksAnother } from "./room-ask-method.ts";
import { type Call, type Given, said } from "./room-ask-options.ts";
import {
	DATA,
	encodesAFile,
	headersGiven,
	headerWords,
	inAddress,
	itemsOf,
	joined,
	PUT_AS_A_WORD,
	putInAddress,
	sentAsWritten,
	taken,
	unmarked,
} from "./room-ask-sent-words.ts";

/** A method that reads. */
const READS = /^(?:get|head)$/i;

/** The options by which curl and wget name a call's method. */
const METHOD_BY: readonly string[] = ["--request", "-X", "--method"];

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
 * A letter, a digit or one of `-._~` written by its number. The
 * server reads it as the letter, and httpie and wget send the
 * letter itself (measured on curl 8.23, wget 1.25.0, httpie 3.2.4
 * and xh 0.26.3: `projects/prod%2Dproject` reached the server as
 * written from curl and xh, and as `projects/prod-project` from the
 * other two). So a name written with one is a name that no reading
 * of the command's words finds, a production project's among them,
 * and Joel is shown a name he may not know (the second round on
 * #2817).
 *
 * Almost no address needs one escaped, and what is given up is
 * this: a part of a path that is a dot alone, which every program
 * here takes out unless it is written `%2E`; a server that tells a
 * dot written `%2E` from one written out, as one that reads `.rb`
 * at a path's end for a format may; and an address a server made
 * and signed with `%7E` in it, which no longer matches written
 * `~`. A room that needs one of them has no way to ask for it.
 */
const BY_NUMBER = /%(?:2[de]|3\d|4[1-9a-f]|5[\daf]|6[1-9a-f]|7[\dae])/i;

/**
 * A percent sign by its number before two more such digits: an
 * escape of an escape. wget reads an address's escapes once before
 * it sends where its locale is no UTF-8, the percent sign's among
 * them, so the server is sent the escape and reads the letter
 * (measured on wget 1.25.0 under LC_ALL=C, as a daemon's unit may
 * run: `a%252Db` was sent as `a%2Db`, and as written under a UTF-8
 * locale; curl, httpie and xh sent it as written; the second round
 * on #2820).
 */
const TWICE_BY_NUMBER = /%25[0-9a-f]{2}/i;

/** What a line's end is, wherever it stands in a word. */
const LINE_END = /[\r\n]/;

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
			// As the program sends it; a backslash left in is read as
			// a slash as well (`asSent`), so this is for truth to what
			// is sent and changes no answer a test could show.
			through: `${before === undefined ? "" : `${before}&`}${unmarked(name)}=${unmarked(value)}`,
			filed: value.startsWith("@"),
		});
	}
	return put;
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
 * The method a fetching program's call is judged to send, by this
 * list's own reading of its options, or nothing where httpie or xh
 * is written none and chooses by what it is sent. Where curl or
 * wget is written a method that is no read, that one wherever it
 * stands, and of two the one that is no POST: a program goes by its
 * last, which this doesn't work out, so `-X DELETE -X GET` is judged
 * a DELETE though a GET is sent; and a POST is the one write the
 * production guard may still call a read (to `:getIamPolicy`), so
 * it is answered only where nothing else is written. With none
 * such, a call the list reads as no more than a read is a GET, a
 * body under curl's or wget's written GET being more (`writes`);
 * curl's upload is a PUT, whatever POST is written beside it; and
 * anything else a POST. The production check asks the guard of
 * this for a fetching program, beside the guard's own reading of
 * the words, which reads a word of httpie's with a space in its
 * name as no body, and until 6 December read `-4XDELETE` as no
 * option, wget's first of two methods and a form beside `--get` as
 * a GET (the third and fourth rounds on #2820).
 */
export function methodSent(
	program: string,
	one: boolean,
	call: Call,
): string | undefined {
	if (one) {
		const [first = "", second] = call.words;
		return second !== undefined && /^[a-z]+$/i.test(first)
			? first.toUpperCase()
			: undefined;
	}
	const more = call.given
		.filter((given) => METHOD_BY.includes(given.name))
		.map((given) => taken(given).toUpperCase())
		.filter((method) => !READS.test(method));
	const other = more.find((method) => method !== "POST");
	if (other !== undefined) return other;
	if (!writes(program, one, call)) return "GET";
	// wget's `-T` is how long it waits, and it uploads nothing.
	return program === "curl" &&
		call.given.some(
			(given) => given.name === "-T" || given.name === "--upload-file",
		)
		? "PUT"
		: "POST";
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
		return `its command gives curl a brace or a bracket in an address (${said(made)}), which curl may read as a list or a range and send other addresses than the one shown; a room's ask writes each address out, and a brace or a bracket meant as itself by its number (%7B, %5B)`;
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
 * What of the data curl's `--get` puts in the address is sent as
 * written, as curl joins it (room-ask-sent-words.ts): each piece
 * but what `--data-urlencode` encodes, in whose place an `=` stands
 * here, which ends a letter's number as what curl writes there does.
 */
function writtenWhole(data: readonly Given[]): string {
	return data.reduce(
		(whole, given) =>
			whole +
			(whole === "" || given.name === "--json" ? "" : "&") +
			(given.name === "--data-urlencode"
				? `${sentAsWritten(given)}=`
				: taken(given)),
		"",
	);
}

/**
 * Why `program` is given a letter by its number, or nothing: in an
 * address, or in data curl's `--get` puts there as written. The
 * data is read as curl joins it, since a number may be written over
 * two pieces (`-d p=prod%2 --json Dproject` is sent as
 * `?p=prod%2Dproject`; the first round on #2820), and the piece
 * shown is the one the number ends in.
 */
function byNumber(
	program: string,
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	const twice =
		program === "wget"
			? addresses.find((written) => TWICE_BY_NUMBER.test(written))
			: undefined;
	if (twice !== undefined) {
		return `its command gives wget an escape written by its own numbers (${TWICE_BY_NUMBER.exec(twice)?.[0]}) in an address (${said(twice)}), which wget may read once before it sends, so the server reads a letter the command doesn't show; a room's ask has wget send no escape of an escape`;
	}
	const address = addresses.find((written) => BY_NUMBER.test(written));
	const data = address === undefined && !one ? putInAddress(call) : [];
	const ends = data.find((_, at) =>
		BY_NUMBER.test(writtenWhole(data.slice(0, at + 1))),
	);
	const held = address ?? (ends === undefined ? undefined : taken(ends));
	if (held === undefined) return undefined;
	const where = address === undefined ? "data for its address" : "an address";
	const [number] = BY_NUMBER.exec(address ?? writtenWhole(data)) ?? [];
	return `its command gives ${program} a letter written by its number (${number}) in ${where} (${said(held)}), which a server reads as the letter, so a name there is not the one the command shows; a room's ask writes the letters and digits of an address as they are, and its - . _ and ~`;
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
