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
 * add to one, and no program a tab to take out of one.
 *
 * What curl's `--get` puts in an address is part of it, and is read
 * so; a write whose data for the address is read from a file is
 * refused on Google's hosts, since the file is not the command's to
 * show.
 *
 * What this doesn't see, said plainly: what a body names, a batch's
 * parts among it; what a file sent as a body holds; and Google's
 * hosts for licences, resellers and Chrome, whose writes are an
 * organization's too.
 */

import { ABOVE, flattened, unescaped } from "./room-ask-held.ts";
import { type Call, said } from "./room-ask-options.ts";

/** Google's hosts for its cloud's own calls. */
const GOOGLE_APIS: readonly string[] = ["googleapis.com", "*.googleapis.com"];

/**
 * A host of Google's by the name its calls have: the same call is
 * answered behind `clients6.google.com` and behind a name of
 * Google's that begins `content-` (the round on #2804, part B).
 */
function apiOf(authority: string): string {
	const host = hostOf(authority).replace(
		/(^|\.)clients6\.google\.com$/,
		"$1googleapis.com",
	);
	return host.endsWith(".googleapis.com")
		? host.replace(/^content-/, "")
		: host;
}

/**
 * The services among them whose every write is to what stands over
 * every project: the organization's groups, people and roles. A
 * service is the first part of its host's name, whichever of Google's
 * fronts the rest names (`cloudidentity.mtls.googleapis.com`), and
 * what follows a dash in it is an endpoint's own name (HBZALA's probe
 * of #2808).
 */
const ABOVE_WHOLE: readonly string[] = ["cloudidentity", "admin"];

/** Whether `host`, one of Google's, is a service's whose every write stands above. */
function isAboveWhole(host: string): boolean {
	const [service = ""] = host.split(".");
	return ABOVE_WHOLE.some(
		(name) => service === name || service.startsWith(`${name}-`),
	);
}

/**
 * The same people and groups by their path, on whichever of Google's
 * hosts answers it, past the parts an upload or a batch is sent to
 * (HBZALA's probes of #2804), and who may join a group by its own,
 * the one path its host answers.
 */
const DIRECTORY = /^\/(?:(?:upload|batch)\/)*(?:admin|groups\/v1)(?:\/|$)/i;

/**
 * The one `admin/` that is a project's own: how its people sign in,
 * which names the project for the production check.
 */
const PROJECTS_OWN = /^\/admin\/v\d\w*\/projects\/[^/]/i;

/**
 * How a path ends where Google reads with a POST: who may reach a
 * thing, and what the caller may do to it.
 */
const READS_BY_POST = /:(?:getIamPolicy|testIamPermissions)$/;

/** A space or a control character, which no address Google reads holds: such a path is read as no read. */
const NO_ADDRESS = /[\s\p{Cc}]/u;

/**
 * Those of them that keep objects, whose names are whatever a person
 * called them (`b/x/o/folders/y`), and nothing over a project. A
 * host is one by the name written: a front that carries storage's
 * name (`content-storage.googleapis.com`) answers Google's other
 * calls, and is read as they are (the round on #2808, F19).
 */
const KEEPS_OBJECTS: readonly string[] = [
	"storage.googleapis.com",
	"*.storage.googleapis.com",
];

/**
 * How an address names what stands over every project, in its path or
 * in what follows it (`?parent=organizations/1`): an organization, a
 * folder or a billing account, and what gcloud's smaller groups keep
 * there (room-ask-gcloud.ts): a tag's key or value, a pool of people
 * from outside, an access policy.
 */
const NAMES_ABOVE =
	/(?:^|[/=:,])(?:organizations|folders|billingAccounts|tagKeys|tagValues|tagBindings|tagHolds|workforcePools|accessPolicies)(?:[/:?#&,]|$)/i;

/**
 * The rules compute keeps for an organization or a folder, which its
 * address names by a number alone (HBZALA's probe of #2804); a
 * project's own are under `projects/`.
 */
const RULES_ABOVE =
	/(?:^|\/)locations\/global\/(?:firewallPolicies|securityPolicies)(?:[/:?#]|$)/i;

/** Where a path goes on to name one project, and what follows is that project's. */
const IN_A_PROJECT = /\/projects\/[^/?#]/i;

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
 * The options whose value curl or wget sends as a header of its
 * own, or within one: curl writes `--user`'s name into the header
 * `--aws-sigv4` signs with, and wget a name and a password into the
 * one it signs in with, by whichever of its options gives them.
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
	"--password",
	"--http-user",
	"--http-password",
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

/**
 * An address as written, and as a program that reads it by the web's
 * rules sends it: xh reads a backslash for a slash (the round on
 * #2808, F2). A tab, which it takes out, is refused before this.
 */
function readings(address: string): string[] {
	const web = address.replaceAll("\\", "/");
	return web === address ? [address] : [address, web];
}

/** Whether `address` asks for another method, however a program sends it. */
function asksInAddress(address: string): boolean {
	return readings(address).some((read) =>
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
 * (measured on httpie 3.2.4).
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
		const word = itemsOf(call, addresses).find((each) =>
			OVERRIDES_AS_A_WORD.test(unescaped(each)),
		);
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
		return named === undefined ? undefined : hostNamed(named.word);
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
 * The call of Google's cloud `address` is, as one program reads it:
 * its host by the name its calls have, and what follows the host. A
 * host that keeps objects is none, and nothing where the address is
 * no call of Google's.
 */
function googlesCall(
	address: string,
): { host: string; rest: string } | undefined {
	// Whatever follows the host, a mark that ends a line among it
	// (U+2028), which is no end of the address.
	const parts = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(address);
	const written = parts?.[1] ?? "";
	const host = apiOf(written);
	return !isAmong(host, GOOGLE_APIS) || isAmong(written, KEEPS_OBJECTS)
		? undefined
		: { host, rest: parts?.[2] ?? "" };
}

/** Whether `address` is a call of Google's cloud, however a program sends it. */
function isGoogles(address: string): boolean {
	return readings(address).some((one) => googlesCall(one) !== undefined);
}

/**
 * Whether `address` is one of Google's that names what stands over
 * every project. A
 * name is read as the server reads it, each `%XX` as its letter, and
 * as each program sends the address (`readings`). A name in the path
 * counts only before the path names a project
 * (`projects/x/locations/y/folders/z` is that project's), the
 * directory's paths aside, which are an organization's wherever they
 * lead; what follows the path is read whole where the path names no
 * project (the round on #2808, F16).
 */
function namesAbove(address: string): boolean {
	return readings(address).some((one) => {
		const call = googlesCall(one);
		if (call === undefined) return false;
		const { host } = call;
		const named = unescaped(call.rest);
		const path = named.replace(/[?#].*$/s, "");
		if (READS_BY_POST.test(path) && !NO_ADDRESS.test(path)) return false;
		if (isAboveWhole(host)) return true;
		const flat = flattened(path);
		if (DIRECTORY.test(flat) && !PROJECTS_OWN.test(flat)) return true;
		const within = IN_A_PROJECT.exec(path);
		if (NAMES_ABOVE.test(within ? path.slice(0, within.index) : named)) {
			return true;
		}
		const inside = IN_A_PROJECT.exec(flat);
		return RULES_ABOVE.test(inside ? flat.slice(0, inside.index) : flat);
	});
}

/**
 * The piece of the data `--get` puts in `address` through which the
 * address curl sends names what stands over every project, or nothing
 * where it names none. The data is part of the address sent: the same
 * call with its data written after the `?` was refused, and this one
 * let by (measured on curl 8.23: `-G -d parent=organizations/1 -X
 * POST` sends `POST …?parent=organizations/1`). What `--data-urlencode`
 * encodes is read as written, since a server reads each `%XX` as its
 * letter.
 */
function namesAboveBy(
	address: string,
	data: readonly Given[],
): Given | undefined {
	const sent = (pieces: readonly Given[]): string =>
		`${address}${address.includes("?") ? "&" : "?"}${joined(pieces)}`;
	return data.length > 0 && namesAbove(sent(data))
		? data.find((_, at) => namesAbove(sent(data.slice(0, at + 1))))
		: undefined;
}

/** The host `authority` names: past any name before `@`, with no port, in small letters. */
export function hostOf(authority: string): string {
	return authority
		.slice(authority.lastIndexOf("@") + 1)
		.replace(/:\d*$/, "")
		.replace(/\.$/, "")
		.toLowerCase();
}

/** Whether the host `authority` names is among `names`, one written `*.` standing for every name under it. */
export function isAmong(authority: string, names: readonly string[]): boolean {
	const host = hostOf(authority);
	return names.some((name) =>
		name.startsWith("*.") ? host.endsWith(name.slice(1)) : host === name,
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
	const header = headerUnread(one, call, addresses);
	if (header !== undefined) {
		return `its command gives ${program} ${header}; a room's ask names its server in the address and its headers in the command`;
	}
	const asks = asksAnother(one, call, addresses);
	if (asks !== undefined) {
		return `its command gives ${program} ${asks}; a room's ask names its method where ${program} takes one, and asks for no other`;
	}
	// A write to Google's own call for an organization, a folder or a
	// billing account holds every project and names none: the grant
	// gcloud is refused, made by its address. What a body names is
	// not read: a call that makes a project under an organization
	// names it there.
	if (!writes(program, one, call)) return undefined;
	const data = putInAddress(call);
	const encoded = data.find(encodesAFile);
	if (encoded !== undefined && addresses.some(isGoogles)) {
		return `its command has curl send more than a read with data for its address read from a file (${said(taken(encoded))}), which may name what stands over every project, and a write there ${ABOVE}; a room's ask writes what it sends to Google's calls in the command`;
	}
	const read = `it is read with ${one ? "GET or HEAD written before its address" : "no method but GET or HEAD and nothing sent"}`;
	const above = addresses.find(namesAbove);
	if (above !== undefined) {
		return `its command has ${program} send more than a read to ${said(above)}, and a write there ${ABOVE}; ${read}`;
	}
	for (const address of addresses) {
		const piece = namesAboveBy(address, data);
		if (piece !== undefined) {
			return `its command has curl send more than a read to ${said(address)} with data put in its address (${said(taken(piece))}) that names what stands over every project, and a write there ${ABOVE}; ${read}`;
		}
	}
	return undefined;
}
