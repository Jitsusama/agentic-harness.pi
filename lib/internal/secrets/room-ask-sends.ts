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
 * given no list or range to make addresses of, and no other program
 * here makes any.
 *
 * What this doesn't see, said plainly: what a body names, a batch's
 * parts among it; what a file the command names holds; and Google's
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
 * A header by which Google's calls take another method than the one
 * sent, on any line of what is given: a word of a room's command may
 * hold a line's end.
 */
const OVERRIDES = /^\s*x-(?:http-)?method(?:-override)?\s*[:;]/im;

/** What curl reads from a file: a header, or data. */
const FROM_A_FILE = /^\s*@/;

/** A header that names the server asked, whatever the address says. */
const NAMES_A_HOST = /^\s*host\s*[:;]/im;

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
 * own, or within one.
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

/** An option's value, past the `=` a short one may be written with (`-R=o/r`). */
export function valueGiven(one: { name: string; value?: string }): string {
	const value = one.value ?? "";
	return one.name.startsWith("--") ? value : value.replace(/^=/, "");
}

/** Whether `data`, which `--get` puts in the address, may ask there for another method: by its words, or from a file. */
function asksInData(data: string): boolean {
	return FROM_A_FILE.test(data) || OVERRIDES_IN_DATA.test(unescaped(data));
}

/**
 * An address as written, and as a program that reads it by the web's
 * rules sends it: xh takes every tab and line's end out and reads a
 * backslash for a slash (the round on #2808, F2).
 */
function readings(address: string): string[] {
	const web = address.replace(/[\t\n\r]/g, "").replaceAll("\\", "/");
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
	if (one) {
		const word = call.words.find(
			(each) =>
				!addresses.includes(each) &&
				(OVERRIDES.test(each) || OVERRIDES_AS_A_WORD.test(unescaped(each))),
		);
		return word === undefined ? undefined : asked("a word", word);
	}
	const header = call.given
		.filter((given) => HEADER_BY.includes(given.name))
		.map(valueGiven)
		.find((value) => OVERRIDES.test(value));
	if (header !== undefined) return asked("a header", header);
	const inAddress = call.given.some(
		(given) => given.name === "--get" || given.name === "-G",
	);
	const data = inAddress
		? call.given
				// curl puts `--json`'s value there too (HBZALA's
				// measure on #2808).
				.filter((given) => DATA.includes(given.name) || given.name === "--json")
				.map(valueGiven)
				.find(asksInData)
		: undefined;
	if (data === undefined) return undefined;
	return FROM_A_FILE.test(data)
		? `data for its address read from a file (${said(data)}), which may ask for another method than the one sent`
		: asked("data for its address", data);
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
 * asks for another method; and a line's end in a header's value, or
 * a method of more than a word, is sent as written, a line or a path
 * of its own that the command doesn't name (the round on #2808, F21).
 */
function headerUnread(
	one: boolean,
	call: Call,
	addresses: readonly string[],
): string | undefined {
	if (one) {
		const named = call.words.find(
			(word) => !addresses.includes(word) && NAMES_A_HOST.test(word),
		);
		return named === undefined ? undefined : hostNamed(named);
	}
	const method = call.given
		.filter((given) => METHOD_BY.includes(given.name))
		.map(valueGiven)
		.find((value) => !/^[a-z]+$/i.test(value));
	if (method !== undefined) {
		return `a method that is more than a word (${said(method)}), so its address doesn't say what is asked`;
	}
	const broken = call.given.find(
		(given) =>
			SENT_AS_A_LINE.includes(given.name) && /[\r\n]/.test(valueGiven(given)),
	);
	if (broken !== undefined) {
		return `a line's end in what ${broken.name} takes (${said(valueGiven(broken))}), which is sent as a header the command doesn't name`;
	}
	const headers = call.given
		.filter((given) => HEADER_BY.includes(given.name))
		.map(valueGiven);
	const named = headers.find((header) => NAMES_A_HOST.test(header));
	if (named !== undefined) return hostNamed(named);
	const filed = headers.find((header) => FROM_A_FILE.test(header));
	return filed === undefined
		? undefined
		: `a header read from a file (${said(filed)}), which may name another server than its address or ask for another method`;
}

/** What is said of a Host header. */
function hostNamed(header: string): string {
	return `a Host header (${said(header)}), so its address doesn't say which server is asked`;
}

/**
 * Whether a fetching program's call is more than a read: a method
 * other than GET or HEAD, or a body. curl's `--get` puts its data in
 * the address, which is a read. httpie and xh choose POST by themselves
 * where anything is sent, a piped input among it, so for them only a
 * call that writes GET or HEAD before its address reads.
 */
function writes(program: string, one: boolean, call: Call): boolean {
	if (one) {
		const [first, second] = call.words;
		return !(second !== undefined && READS.test(first ?? ""));
	}
	const wget = program === "wget";
	const inAddress = call.given.some(
		(one) => one.name === "--get" || one.name === "-G",
	);
	return call.given.some(
		(one) =>
			(wget ? WGET_SENDS : CURL_SENDS).includes(one.name) ||
			(!inAddress && DATA.includes(one.name)) ||
			(METHOD_BY.includes(one.name) && !READS.test(valueGiven(one))),
	);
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
		// Whatever follows the host, a line's end among it: curl sends
		// an address that holds one.
		const parts = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)(.*)$/is.exec(one);
		const written = parts?.[1] ?? "";
		const host = apiOf(written);
		if (!isAmong(host, GOOGLE_APIS) || isAmong(written, KEEPS_OBJECTS)) {
			return false;
		}
		const named = unescaped(parts?.[2] ?? "");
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
	const made = madeByCurl(program, call, addresses);
	if (made !== undefined) {
		return `its command gives curl a list or a range in an address (${said(made)}), which it makes into addresses the command doesn't show; a room's ask writes each address out, or has curl send one as written with --globoff`;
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
	const above = writes(program, one, call)
		? addresses.find(namesAbove)
		: undefined;
	return above === undefined
		? undefined
		: `its command has ${program} send more than a read to ${said(above)}, and a write there ${ABOVE}; it is read with ${one ? "GET or HEAD written before its address" : "no method but GET or HEAD and nothing sent"}`;
}
