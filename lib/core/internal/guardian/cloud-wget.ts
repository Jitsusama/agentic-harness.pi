/**
 * How the production cloud gate reads a wget call: the method it
 * sends, whether it sends a body, each header it says, and whether
 * each word is taken as wget takes it; and by those whether the call
 * only reads, is grave, or reaches what stands over every project.
 * Apart from `cloud-http.ts`, as `cloud-curl.ts` is, since wget
 * has a grammar of its own: a long option may be cut short to any
 * start no other shares, one that stands alone takes `no-` before
 * it, and `-e` runs a line of wget's settings, where a method, a
 * body or a header goes by another name. Each name and letter here
 * is wget 1.25.0's own answer, asked with no address.
 */

import { isHttpAbove, namesGoogles, piecesOf } from "./cloud-above.ts";
import { lengthSaid, nameSaid } from "./cloud-curl.ts";
import { mayBlank, mayOpenOption } from "./cloud-curl-fills.ts";
import { isHttpGrave, overridden } from "./cloud-http.ts";

/** wget's long options that hold a word: `--NAME` alone is refused for want of one. */
const HOLDS = new Set(
	(
		"accept accept-regex append-output base bind-address " +
		"body-data body-file ca-certificate ca-directory " +
		"certificate certificate-type ciphers compression config " +
		"connect-timeout crl-file cut-dirs default-page " +
		"directory-prefix dns-timeout domains dot-style egd-file " +
		"exclude-directories exclude-domains execute follow-tags " +
		"ftp-password ftp-user header hsts-file http-passwd " +
		"http-password http-user ignore-tags include-directories " +
		"input-file level limit-rate load-cookies local-encoding " +
		"max-redirect method no output-document output-file " +
		"password pinnedpubkey post-data post-file prefer-family " +
		"private-key private-key-type progress proxy-passwd " +
		"proxy-password proxy-user quota random-file read-timeout " +
		"referer regex-type reject reject-regex rejected-log " +
		"remote-encoding retry-on-http-error save-cookies " +
		"secure-protocol start-pos timeout tries use-askpass user " +
		"user-agent wait waitretry warc-dedup warc-file warc-header " +
		"warc-max-size warc-tempdir"
	).split(" "),
);

/** wget's long options that stand alone; each takes an `=` and holds no word after it. */
const ALONE = new Set(
	(
		"adjust-extension ask-password auth-no-challenge background " +
		"backup-converted backups cache check-certificate clobber " +
		"content-disposition content-on-error continue " +
		"convert-file-only convert-links cookies debug delete-after " +
		"directories dns-cache dont-remove-listing follow-ftp " +
		"force-directories force-html ftps-clear-data-connection " +
		"ftps-fallback-to-ftp ftps-implicit ftps-resume-ssl glob " +
		"help host-directories hsts html-extension htmlify " +
		"http-keep-alive https-only if-modified-since ignore-case " +
		"ignore-length inet4-only inet6-only iri keep-badhash " +
		"keep-session-cookies mirror netrc no-cache " +
		"no-check-certificate no-clobber no-config no-cookies " +
		"no-directories no-dns-cache no-glob no-host-directories " +
		"no-hsts no-http-keep-alive no-if-modified-since no-iri " +
		"no-netrc no-parent no-passive-ftp no-proxy " +
		"no-remove-listing no-use-server-timestamps no-verbose " +
		"no-warc-compression no-warc-digests no-warc-keep-log " +
		"page-requisites parent passive-ftp preserve-permissions " +
		"protocol-directories proxy quiet random-wait recursive " +
		"relative remove-listing report-speed restrict-file-names " +
		"retr-symlinks retry-connrefused retry-on-host-error " +
		"save-headers server-response show-progress span-hosts " +
		"spider strict-comments timestamping trust-server-names " +
		"unlink use-server-timestamps verbose version warc-cdx " +
		"warc-compression warc-digests warc-keep-log xattr"
	).split(" "),
);

/** wget's options that stand alone and take no `no-` before them. */
const UNTURNED = new Set(
	(
		"dont-remove-listing help no-cache no-check-certificate " +
		"no-cookies no-directories no-dns-cache no-glob " +
		"no-host-directories no-hsts no-http-keep-alive " +
		"no-if-modified-since no-iri no-netrc no-passive-ftp " +
		"no-proxy no-remove-listing no-use-server-timestamps " +
		"no-verbose no-warc-compression no-warc-digests " +
		"no-warc-keep-log version"
	).split(" "),
);

/**
 * Every long name wget takes whole, each once: each option, and each
 * `no-` it turns one by, which for some is an option of its own.
 */
const WHOLE = new Set([
	...HOLDS,
	...ALONE,
	...[...ALONE]
		.filter((name) => !UNTURNED.has(name))
		.map((name) => `no-${name}`),
]);

/** The same, to find the names one cut short opens. */
const NAMES: readonly string[] = [...WHOLE];

/** wget's one-letter options that hold a word: the rest of their run, or the next word. */
const SHORT_HOLDS = "ABDIOPQRTUXYaeilnotw";

/** wget's one-letter options that stand alone. */
const SHORT_ALONE = "EFHKLNSVbcdhkmpqrvx46";

/** The settings `-e` runs, as wget reads a name: in small letters, with no `-` or `_`. */
const SETTINGS = new Set(
	(
		"accept acceptregex addhostdir adjustextension alwaysrest " +
		"askpassword authnochallenge background backupconverted " +
		"backups base bindaddress bodydata bodyfile cacertificate " +
		"cache cadirectory certificate certificatetype " +
		"checkcertificate chooseconfig ciphers compression " +
		"connecttimeout contentdisposition contentonerror continue " +
		"convertfileonly convertlinks cookies crlfile cutdirs debug " +
		"defaultpage deleteafter dirprefix dirstruct dnscache " +
		"dnstimeout domains dotbytes dotsinline dotspacing dotstyle " +
		"egdfile excludedirectories excludedomains followftp " +
		"followtags forcehtml ftppasswd ftppassword ftpproxy " +
		"ftpscleardataconnection ftpsfallbacktoftp ftpsimplicit " +
		"ftpsresumessl ftpuser glob header hsts hstsfile " +
		"htmlextension htmlify httpkeepalive httppasswd " +
		"httppassword httpproxy httpsonly httpsproxy httpuser " +
		"ifmodifiedsince ignorecase ignorelength ignoretags " +
		"includedirectories inet4only inet6only input iri " +
		"keepbadhash keepsessioncookies limitrate loadcookies " +
		"localencoding logfile login maxredirect method mirror " +
		"netrc noclobber noconfig noparent noproxy numtries " +
		"outputdocument pagerequisites passiveftp password " +
		"pinnedpubkey postdata postfile preferfamily " +
		"preservepermissions privatekey privatekeytype progress " +
		"protocoldirectories proxypasswd proxypassword proxyuser " +
		"quiet quota randomfile randomwait readtimeout reclevel " +
		"recursive referer regextype reject rejectedlog rejectregex " +
		"relativeonly remoteencoding removelisting reportspeed " +
		"restrictfilenames retrsymlinks retryconnrefused " +
		"retryonhosterror retryonhttperror robots savecookies " +
		"saveheaders secureprotocol serverresponse " +
		"showalldnsentries showprogress spanhosts spider startpos " +
		"strictcomments timeout timestamping tries trustservernames " +
		"unlink useaskpass useproxy user useragent " +
		"useservertimestamps verbose wait waitretry warccdx " +
		"warccdxdedup warccompression warcdigests warcfile " +
		"warcheader warckeeplog warcmaxsize warctempdir xattr"
	).split(" "),
);

/**
 * What the reading heeds of an option or a setting: a method, a
 * body, a header, another word of a request's head, or a file wget
 * reads more options or addresses from.
 */
type Heeded = "method" | "body" | "header" | "head" | "file";

/** The long options the reading heeds. */
const OPTIONS: Readonly<Record<string, Heeded>> = {
	method: "method",
	"post-data": "body",
	"post-file": "body",
	"body-data": "body",
	"body-file": "body",
	header: "header",
	referer: "head",
	"user-agent": "head",
	config: "file",
	"input-file": "file",
};

/** The settings it heeds, which `-e` runs. */
const SET: Readonly<Record<string, Heeded>> = {
	method: "method",
	postdata: "body",
	postfile: "body",
	bodydata: "body",
	bodyfile: "body",
	header: "header",
	referer: "head",
	useragent: "head",
	chooseconfig: "file",
	input: "file",
};

/**
 * Why a word of a wget call isn't read for sure: wget 1.25 has no
 * such option, or takes it for several; `-e` runs a line that is no
 * setting of its; it names a file of options or addresses; it puts
 * a line's end in a request's head; it puts a blank in a method,
 * which wget sends as written, or the shell may; or it says a
 * body's length or coding for wget.
 */
type WgetDoubt =
	| "unknown"
	| "setting"
	| "file"
	| "line"
	| "method"
	| "length"
	| "spread";

/** A wget call as it is read. */
interface WgetReading {
	/** The method said that may change most, or GET with none said. */
	readonly sent: string;
	/** Whether it sends a body. */
	readonly body: boolean;
	/** Each header it says, by `--header` or by a setting. */
	readonly headers: readonly string[];
	/**
	 * The first word not read as wget 1.25 takes it: an option as it
	 * was said up to any `=`, or `an address`. None where each was.
	 */
	readonly unread: string | undefined;
	/** Why that word isn't, where one isn't. */
	readonly why: WgetDoubt | undefined;
	/**
	 * Whether a second request may ride behind the first: a word that
	 * goes in a request's head holds a line's end, a method holds a
	 * blank, or a header says a body's length or coding that isn't
	 * wget's own count.
	 */
	readonly splits: boolean;
}

/** How much a method may change: none said, a read, a change, a DELETE. */
function changes(verb: string | undefined): number {
	if (verb === undefined) return 0;
	if (/^(GET|HEAD)$/i.test(verb)) return 1;
	return verb.toUpperCase() === "DELETE" ? 3 : 2;
}

/**
 * The long option wget takes `said` for: one said whole, or the one
 * name that opens with it. None where no name does or several do,
 * which wget refuses as ambiguous.
 */
function named(said: string): string | undefined {
	if (WHOLE.has(said)) return said;
	const opens = NAMES.filter((name) => name.startsWith(said));
	return opens.length === 1 ? opens[0] : undefined;
}

/**
 * A wget call's method, body and headers by its own words. Of
 * several methods said, the one that may change most, a DELETE
 * over any other: wget sends the last, and which is last of a
 * setting and an option isn't worth the telling. A body is a
 * change under any method, so the POST `--post-data` makes with
 * none said isn't told. A long option is read by the name wget
 * takes it for, cut short or not, and `-e`, `--execute` and each
 * start of that by the setting it runs, whose name wget reads in
 * any case with its `-` and `_` dropped. Past `--` every word is
 * an address.
 *
 * The call isn't read for sure where wget alone knows what it
 * sends: an option wget 1.25 doesn't have or takes for several, a
 * setting it doesn't have or a line of one it can't read, and a
 * file it reads options or addresses from (`--config`,
 * `--input-file`, `-i`, and the settings of both). Nor where a
 * word that goes in a request's head holds a line's end, be it a
 * method, a header, a referrer or an agent: wget 1.25 sent a
 * referrer's second line as a header of its own, and a header's
 * or an agent's bare carriage return as written. Nor where a
 * method holds a blank, or may once the shell fills it in
 * (`mayBlank`), which wget sends as written, so what follows it
 * is the path (`--method 'GET /other?'` sent `GET /OTHER? /p`).
 * Nor where a header says a body's length or
 * its coding for wget (`lengthSaid`): wget 1.25 sent
 * `Content-Length: 0`, or an empty one, in place of its own count
 * with the whole body after it, any `Transfer-Encoding` beside its
 * count with the body as it is, and each of them as written with
 * no body at all, where only a plain `Content-Length: 0` is so. An
 * address's line's end is no such word: wget sent it as `%0A`.
 * Nor where the shell makes words of a list or a default, one of
 * which may open as an option does (`mayOpenOption`): wget gets
 * `--method=DELETE x` of `{--method=DELETE,x}`.
 */
function wgetReading(words: readonly string[]): WgetReading {
	let method: string | undefined;
	let body = false;
	const headers: string[] = [];
	let unread: string | undefined;
	let why: WgetDoubt | undefined;
	let splits = false;
	// The option of a header that says a body's length or coding,
	// and of one that says there is no body.
	let length: string | undefined;
	let empty: string | undefined;
	// A long word is said back as far as its `=`, never its value,
	// and no further than `nameSaid` has it past a `no-`, which
	// wget takes before a name: `--no` holds a word itself.
	const doubts = (word: string, cause: WgetDoubt) => {
		if (unread !== undefined) return;
		const [, no = "", name] = /^--(no-)?([^=\s]{0,39})/i.exec(word) ?? [];
		unread =
			name === undefined ? word : `--${no}${nameSaid(name, HOLDS, NAMES)}`;
		why = cause;
	};
	const breaks = (word: string, value: string | undefined) => {
		if (!/[\r\n]/.test(value ?? "")) return;
		splits = true;
		doubts(word, "line");
	};
	const heeds = (word: string, what: Heeded | undefined, value?: string) => {
		if (what === "method" && changes(value) > changes(method)) method = value;
		if (what === "body") body = true;
		if (what === "header") headers.push(value ?? "");
		const size = what === "header" ? lengthSaid(value ?? "") : "none";
		if (size === "some" || size === "may") length ??= word;
		if (size === "empty") empty ??= word;
		if (what === "file") doubts(word, "file");
		if (what === "method" || what === "header" || what === "head")
			breaks(word, value);
		if (what === "method" && mayBlank(value ?? "")) {
			splits = true;
			doubts(word, "method");
		}
	};
	// A line of wget's settings: a name, an `=`, and what it is set
	// to, with blanks round each and none kept at its end.
	const runs = (word: string, line: string | undefined) => {
		const set = /^\s*([\w-]+)\s*=\s*(.*?)\s*$/s.exec(line ?? "");
		const name = (set?.[1] ?? "").replace(/[-_]/g, "").toLowerCase();
		if (!SETTINGS.has(name)) doubts(word, "setting");
		else heeds(word, SET[name], set?.[2]);
	};
	// Wherever it stands, past `--` too: the words wget gets aren't
	// the ones written.
	if (words.some(mayOpenOption)) doubts("a list", "spread");
	for (let i = 0; i < words.length; i++) {
		const word = words[i] ?? "";
		const next = words[i + 1];
		if (word === "--") break;
		const long = /^--([^=]+)(?:=(.*))?$/s.exec(word);
		if (long) {
			const name = named(long[1] ?? "");
			if (name === undefined) {
				doubts(word, "unknown");
				breaks(word, long[2]);
				continue;
			}
			const holds = HOLDS.has(name);
			const value = long[2] ?? (holds ? next : undefined);
			if (holds && long[2] === undefined) i += 1;
			if (name === "execute") runs(word, value);
			else heeds(word, OPTIONS[name], value);
			continue;
		}
		if (!word.startsWith("-") || word === "-") continue;
		for (let at = 1; at < word.length; at++) {
			const flag = word[at] ?? "";
			if (SHORT_ALONE.includes(flag)) continue;
			if (!SHORT_HOLDS.includes(flag)) {
				doubts(/[a-z0-9]/i.test(flag) ? `-${flag}` : "-", "unknown");
				continue;
			}
			const attached = word.slice(at + 1);
			const value = attached === "" ? next : attached;
			if (attached === "") i += 1;
			if (flag === "e") runs("-e", value);
			if (flag === "i") doubts("-i", "file");
			if (flag === "U") breaks("-U", value);
			break;
		}
	}
	const sized = length ?? (body ? empty : undefined);
	if (sized !== undefined) {
		splits = true;
		doubts(sized, "length");
	}
	const sent = method ?? "GET";
	return { sent, body, headers, unread, why, splits };
}

/**
 * The first word of a wget call that isn't read for sure, as
 * `wgetReading` says it, or nothing where each is.
 */
export function wgetUnread(words: readonly string[]): string | undefined {
	return wgetReading(words).unread;
}

/**
 * What a wget call does that leaves it not read for sure, said after
 * `its command`, or nothing where each word is read: the word the
 * reading stopped at (`wgetUnread`) and why it did.
 */
export function wgetUnreadSaid(words: readonly string[]): string | undefined {
	const { unread, why } = wgetReading(words);
	if (unread === undefined || why === undefined) return undefined;
	const said: Record<WgetDoubt, string> = {
		unknown: `gives wget a word opening ${unread} that is no one option of wget 1.25's`,
		setting: `has wget run a line (${unread}) that is no setting of wget 1.25's`,
		file: `has wget take its options or addresses from a file (${unread})`,
		line: `gives wget a line's end in what ${unread} holds`,
		method: `gives wget a method (${unread}) with a blank in it, or one the shell may fill in, which wget sends as written`,
		length: `gives wget a body's length or coding (${unread}) that isn't wget's own count, or a header the shell may fill in to say one`,
		spread: `gives wget ${unread} or a default the shell makes words of, one of which may open as an option does`,
	};
	return said[why];
}

/**
 * A wget read: each word read for sure, no body, and no method but
 * GET or HEAD, said or taken by an override.
 */
export function isWgetRead(words: readonly string[]): boolean {
	const { sent, body, unread } = wgetReading(words);
	if (unread !== undefined || body) return false;
	return [sent, overridden(words) ?? sent].every((verb) =>
		/^(GET|HEAD)$/i.test(verb),
	);
}

/**
 * A wget call's words, and beside them what a setting of it says
 * that no word shows: the method it sends and each header, as words
 * of their own, so a DELETE or a `Host` that `-e` names is read as
 * one an option does.
 */
function withSaid(words: readonly string[]): string[] {
	const { sent, headers } = wgetReading(words);
	return [...words, sent, ...headers];
}

/**
 * A grave wget call: a DELETE or an IAM or key RPC (`isHttpGrave`),
 * or one not read for sure, which is held to the gravest it may be,
 * as curl's is.
 */
export function isWgetGrave(words: readonly string[]): boolean {
	return isHttpGrave(withSaid(words)) || wgetUnread(words) !== undefined;
}

/**
 * Whether a wget call that is no read reaches what stands over every
 * project: its address names that (`isHttpAbove`), or a second
 * request may ride behind its first (`splits`) and the call names
 * a host of Google's, in a word or in a piece of one past a blank
 * or a line's end, where the second says its own host. What the
 * second does there can't be said, so it is held to reach every
 * production project, as curl's is.
 */
export function isWgetAbove(words: readonly string[]): boolean {
	const said = withSaid(words);
	if (isHttpAbove(said)) return true;
	if (!wgetReading(words).splits) return false;
	return namesGoogles([...said, ...piecesOf(said)]);
}
