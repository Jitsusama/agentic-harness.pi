/**
 * How the production cloud gate reads the words of a curl call: each
 * transfer it makes, parted at `--next`, with the method that one
 * sends and the words curl takes for its addresses. Apart from
 * `cloud-http.ts`, which judges every fetch program's call, since
 * curl alone has a grammar of its own: options in runs of letters,
 * each holding the next word or none, as curl 8.23.0 answered when
 * asked each name in turn.
 */

/** curl's long options that hold a word: `--NAME` alone is refused for want of one. */
const HOLDS = new Set(
	(
		"abstract-unix-socket alt-svc aws-sigv4 cacert capath cert " +
		"cert-type ciphers config connect-timeout connect-to " +
		"continue-at cookie cookie-jar create-file-mode crlfile " +
		"curves data data-ascii data-binary data-raw data-urlencode " +
		"delegation dns-interface dns-ipv4-addr dns-ipv6-addr " +
		"dns-servers doh-url dump-header ech egd-file engine " +
		"etag-compare etag-save expect100-timeout form form-string " +
		"ftp-account ftp-alternative-to-user ftp-method ftp-port " +
		"ftp-ssl-ccc-mode happy-eyeballs-timeout-ms haproxy-clientip " +
		"header hostpubmd5 hostpubsha256 hsts interface ip-tos " +
		"ipfs-gateway json keepalive-cnt keepalive-time key key-type " +
		"knownhosts krb krb4 libcurl limit-rate local-port " +
		"login-options mail-auth mail-from mail-rcpt max-filesize " +
		"max-redirs max-time netrc-file noproxy oauth2-bearer output " +
		"output-dir parallel-max parallel-max-host pass pinnedpubkey " +
		"preproxy proto proto-default proto-redir proxy proxy-cacert " +
		"proxy-capath proxy-cert proxy-cert-type proxy-ciphers " +
		"proxy-crlfile proxy-header proxy-key proxy-key-type " +
		"proxy-pass proxy-pinnedpubkey proxy-service-name " +
		"proxy-tls13-ciphers proxy-tlsauthtype proxy-tlspassword " +
		"proxy-tlsuser proxy-user proxy1.0 pubkey quote random-file " +
		"range rate referer request request-target resolve retry " +
		"retry-delay retry-max-time sasl-authzid service-name sigalgs " +
		"socks4 socks4a socks5 socks5-gssapi-service socks5-hostname " +
		"speed-limit speed-time ssl-sessions stderr telnet-option " +
		"tftp-blksize time-cond tls-max tls13-ciphers tlsauthtype " +
		"tlspassword tlsuser trace trace-ascii trace-config " +
		"unix-socket upload-file upload-flags url url-query user " +
		"user-agent variable vlan-priority write-out"
	).split(" "),
);

/**
 * curl's long options that stand alone; one said with `=` drops what
 * follows it. `eprt` and `epsv` are in no help of curl's: its binary
 * keeps each only as the end of `disable-eprt` and `disable-epsv`.
 */
const ALONE = new Set(
	(
		"anyauth append basic ca-native cert-status compressed " +
		"compressed-ssh create-dirs crlf digest disable disable-eprt " +
		"disable-epsv disallow-username-in-url doh-cert-status " +
		"doh-insecure dump-ca-embed eprt epsv fail fail-early " +
		"fail-with-body " +
		"false-start follow form-escape ftp-create-dirs ftp-pasv " +
		"ftp-pret ftp-skip-pasv-ip ftp-ssl ftp-ssl-ccc " +
		"ftp-ssl-control ftp-ssl-reqd get globoff haproxy-protocol " +
		"head help http0.9 http1.0 http1.1 http2 " +
		"http2-prior-knowledge http3 http3-only ignore-content-length " +
		"include insecure ipv4 ipv6 junk-session-cookies list-only " +
		"location location-trusted mail-rcpt-allowfails manual " +
		"metalink mptcp negotiate netrc netrc-optional next no-alpn " +
		"no-buffer no-clobber no-keepalive no-npn no-progress-meter " +
		"no-sessionid ntlm ntlm-wb out-null parallel " +
		"parallel-immediate path-as-is post301 post302 post303 " +
		"progress-bar proxy-anyauth proxy-basic proxy-ca-native " +
		"proxy-digest proxy-http2 proxy-http3 proxy-insecure " +
		"proxy-negotiate proxy-ntlm proxy-ssl-allow-beast " +
		"proxy-ssl-auto-client-cert proxy-tlsv1 proxytunnel raw " +
		"remote-header-name remote-name remote-name-all remote-time " +
		"remove-on-error retry-all-errors retry-connrefused sasl-ir " +
		"show-error show-headers silent skip-existing socks5-basic " +
		"socks5-gssapi socks5-gssapi-nec ssl ssl-allow-beast " +
		"ssl-auto-client-cert ssl-no-revoke ssl-reqd " +
		"ssl-revoke-best-effort sslv2 sslv3 styled-output " +
		"suppress-connect-headers tcp-fastopen tcp-nodelay " +
		"tftp-no-options tls-earlydata tlsv1 tlsv1.0 tlsv1.1 tlsv1.2 " +
		"tlsv1.3 tr-encoding trace-ids trace-time use-ascii verbose " +
		"version xattr"
	).split(" "),
);

/**
 * curl's options that stand alone and take no `no-`: curl 8.23.0
 * answered each so said that it can't be reversed, and sent nothing.
 */
const UNTURNED = new Set(
	(
		"anyauth dump-ca-embed ftp-pasv help http1.0 http1.1 http2 " +
		"http2-prior-knowledge http3 http3-only ipv4 ipv6 next " +
		"proxy-tlsv1 sslv2 sslv3 tlsv1 tlsv1.0 tlsv1.1 tlsv1.2 tlsv1.3"
	).split(" "),
);

/** curl's one-letter options that hold a word: the rest of their run, or the next word. */
const SHORT_HOLDS = "ACDEFHKPQTUXYbcdemortuwxyz";

/** curl's one-letter options that stand alone. */
const SHORT_ALONE = "#012346:BGIJLMNORSVZafghijklnpqsv";

/** What curl fills in: each address's value, each other option's name. */
export type Filled = { addresses: string[]; options: string[] };

/** One transfer of a curl call: the method it sends, and each word curl takes for an address of it. */
interface CurlTransfer {
	readonly sent: string;
	readonly urls: readonly string[];
}

/**
 * Why a word of a curl call isn't read for sure: curl 8.23 has no
 * such option; it names a file of options; curl fills it in from a
 * variable; it parts a transfer with no address before it; it puts
 * a line's end in a request's head; it puts a blank in a method,
 * or the shell may, which curl sends as written; or it says a
 * body's length or coding for curl, or the shell may fill it in
 * to.
 */
export type Doubt =
	| "unknown"
	| "file"
	| "filled"
	| "parted"
	| "line"
	| "method"
	| "length";

/** A curl call as it is read. */
interface CurlReading {
	/** Each transfer the call makes, in the order said. */
	readonly transfers: readonly CurlTransfer[];
	/**
	 * A word not read as curl 8.23 takes it, the first found: an
	 * option by its name, or `an address`. None where each was.
	 */
	readonly unread: string | undefined;
	/** Why that word isn't. */
	readonly why: Doubt | undefined;
	/**
	 * Whether a second request may ride behind one of the call's: a
	 * word that goes in a request's head holds a line's end, a method
	 * holds a blank, or the call says a body's length or coding for
	 * curl, each as written or as the shell may fill it in.
	 */
	readonly splits: boolean;
	/** Every word curl takes for an address, whichever transfer's. */
	readonly urls: readonly string[];
	readonly filled: Filled;
}

/** What is known of a transfer while its words are read. */
interface Reading {
	method: string | undefined;
	body: boolean;
	kept: string | undefined;
	get: boolean;
	urls: string[];
	/** Whether a word of it is an address by itself or by `--url`. */
	named: boolean;
	/** The option of a body of it that holds a line's end, which `-G` puts in the address. */
	raw: string | undefined;
	/** The option of a header of it that says a body's length or coding. */
	length: string | undefined;
	/** The option of one that says there is no body, which is so where it sends none. */
	empty: string | undefined;
}

const fresh = (): Reading => ({
	method: undefined,
	body: false,
	kept: undefined,
	get: false,
	urls: [],
	named: false,
	raw: undefined,
	length: undefined,
	empty: undefined,
});

/** How much a method may change: none said, a read, a POST, any other. */
function changes(verb: string | undefined): number {
	if (verb === undefined) return 0;
	if (/^(GET|HEAD)$/i.test(verb)) return 1;
	return /^POST$/i.test(verb) ? 2 : 3;
}

/** Whether curl takes `name` for an option that stands alone, said outright or turned by `no-`. */
function stands(name: string): boolean {
	if (ALONE.has(name) || ALONE.has(`no-${name}`)) return true;
	const turned = name.startsWith("no-") ? name.slice(3) : "";
	return (
		ALONE.has(turned) && !UNTURNED.has(turned) && !turned.startsWith("no-")
	);
}

/**
 * The long options whose word curl puts in a request's head as it is
 * written, a line's end and all: a header, to the server or to a
 * proxy, an agent, a referrer, a cookie, a range, a path, a token,
 * the names `--aws-sigv4` signs by, and the address
 * `--haproxy-clientip` says ahead of the request (each measured on
 * curl 8.23.0 against a listener that keeps what came). An address
 * goes there too, and what `--url-query` adds to one as it is
 * written (`queryRaw`). A method does as well, where a line's end
 * is a blank in it (`mayBlank`). No other
 * option's word does: `-w`, `-o` and `-u` with a line's end sent
 * none, and what `-u` names beside `--aws-sigv4` or `--digest`
 * went written `%0D%0A`.
 */
const HEAD =
	/^(header|proxy-header|user-agent|referer|cookie|range|request-target|oauth2-bearer|aws-sigv4|haproxy-clientip|url|url-query)$/;

/** The same by their letters. */
const SHORT_HEAD = "AHber";

/** The bodies `-G` puts in the address as they are written. */
const RAW_BODY = /^(data|data-ascii|data-binary|data-raw|json)$/;

/**
 * The name of a `--data-urlencode` body: what stands before its
 * first `=`, or with none before its first `@`. curl 8.23 encodes
 * the rest, a line's end as `%0A`, and leaves the name as written.
 */
const NAMED_BODY = /^([^=]*)=|^([^@]*)@/;

/** What `-G` puts in the address as written of the body `name` holds. */
function leftRaw(name: string, body = ""): string {
	if (RAW_BODY.test(name)) return body;
	if (name !== "data-urlencode") return "";
	return NAMED_BODY.exec(body)?.slice(1).join("") ?? "";
}

/**
 * What `--url-query` leaves in the address as it is written: all
 * of it past a `+`, else its name, as `--data-urlencode`'s. curl
 * 8.23 sent a line's end in the rest as `%0A`.
 */
function queryRaw(query = ""): string {
	return query.startsWith("+") ? query : leftRaw("data-urlencode", query);
}

/** What the shell fills in or spreads, among a word's letters (`pieces`). */
const ANY = "";

/**
 * `text` as the shell may make it, read once from its start: each
 * letter written, and `ANY` where the shell fills in or spreads,
 * which stands for any letters or none. That is a `$(…)`, as the
 * shell's reader hands on what a command fills in; a `{` or a `[`
 * as far as the first `}` or `]` after it, and alone where none
 * is; a `$` with the mark or the name after it, which the reader
 * hands on as `${…}` wherever a quote ends the name; and a `}`, a
 * `]`, a `*` or a `?` alone, since no backslash is handed on to
 * say which `}` ends a fill.
 */
function pieces(text: string): string[] {
	const made: string[] = [];
	const last = { "}": text.lastIndexOf("}"), "]": text.lastIndexOf("]") };
	let at = 0;
	while (at < text.length) {
		const c = text[at] ?? "";
		if (text.startsWith("$(…)", at)) {
			made.push(ANY);
			at += 4;
		} else if (c === "{" || c === "[") {
			const close = c === "[" ? "]" : "}";
			made.push(ANY);
			at = (at < last[close] ? text.indexOf(close, at) : at) + 1;
		} else if (c === "$") {
			made.push(ANY);
			at += 1;
			if ("@#!-".includes(text[at] ?? " ")) at += 1;
			else while (/\w/.test(text[at] ?? "")) at += 1;
		} else {
			made.push("}]*?".includes(c) ? ANY : c);
			at += 1;
		}
	}
	return made;
}

/**
 * Whether `made` may spell `name`: the whole of it, or where it
 * isn't `whole`, as nothing written ends it, its start as far as
 * a fill, which may hold the rest and what ends the name. A blank
 * written spells nothing. Only where a letter is written: a name
 * the shell fills in whole is anyone's, and is read as it stands.
 */
function maySpell(
	made: readonly string[],
	name: string,
	whole: boolean,
): boolean {
	// Bit n is set where the pieces so far may spell n letters of it.
	let reach = 1;
	let written = false;
	for (const c of made) {
		if (c === ANY) {
			if (!whole && written && reach !== 0) return true;
			reach = ~((reach & -reach) - 1);
		} else if (!/\s/.test(c)) {
			let next = 0;
			for (let n = 0; n < name.length; n++)
				if (reach & (1 << n) && name[n] === c.toLowerCase())
					next |= 1 << (n + 1);
			reach = next;
			written ||= /[a-z]/i.test(c);
		}
	}
	return written && (reach & (1 << name.length)) !== 0;
}

/**
 * The headers that say a body's length or its coding for curl.
 * curl 8.23 sends a `Content-Length` as it is said, `;` for an
 * empty one and a bare `:` for none, in place of its own count;
 * and a `Transfer-Encoding` beside its own count with the body as
 * it is.
 */
const LENGTHS = ["content-length", "transfer-encoding"];

/**
 * Whether a method may hold a blank where curl or wget gets it: one
 * written, or one in what the shell fills in beside letters
 * written (`DELETE${IFS:0:1}/other?`). A method the shell fills in
 * whole is read as it stands.
 */
export function mayBlank(method: string): boolean {
	const made = pieces(method);
	const written = made.filter((c) => c !== ANY);
	return (
		written.some((c) => /\s/.test(c)) ||
		(written.length > 0 && made.includes(ANY))
	);
}

/** The one length that is so of a request with no body: a plain `Content-Length: 0`. */
const NO_BODY = /^content-length:[ \t]*0[ \t]*$/i;

/**
 * The one coding curl 8.23 chunks the body for by itself: a plain
 * `chunked` said by `-H` with nothing before its name and only
 * spaces or tabs round the word. With a blank before the name or
 * another blank after the `:`, or said to a proxy, curl sent the
 * header beside its own count and the body as it is.
 */
const CHUNKED = /^transfer-encoding:[ \t]*chunked[ \t]*$/i;

/**
 * What a header says of a body's length or coding: nothing, that
 * there is no body (`empty`), or some other. Its name is what
 * stands before its first `:` or `;` written, read as the shell
 * may make it (`pieces`), since a fill that holds nothing leaves
 * the name whole (`Content-${e}Length`); with neither written, a
 * fill may hold one.
 */
export function lengthSaid(header: string): "none" | "empty" | "some" {
	if (NO_BODY.test(header)) return "empty";
	const made = pieces(header);
	const end = made.findIndex((c) => c === ":" || c === ";");
	const name = end < 0 ? made : made.slice(0, end);
	return LENGTHS.some((length) => maySpell(name, length, end >= 0))
		? "some"
		: "none";
}

/** The same of `header` said by the option `name`, but for the coding curl keeps. */
function sizes(name: string, header = ""): ReturnType<typeof lengthSaid> {
	if (name === "header" && CHUNKED.test(header)) return "none";
	return lengthSaid(header);
}

/**
 * A long option as it is said back, and never a word run on to
 * one (`--userNAME:PASSWORD`, `--expand-userNAME`): its name as
 * far as an `=` and forty letters where that is letters,
 * digits, `-` and `.` alone and no option that holds a word
 * opens it past each `expand-` and `no-`, or is one; else only
 * as much of it as opens a name of curl's, in either case of
 * letter. So what is said is letters, digits, `-` and `.`, which
 * draw nothing where the person reads it.
 */
function optionSaid(word: string): string {
	const [, expand = "", name = ""] =
		/^--(expand-)?([^=\s]{0,39})/.exec(word) ?? [];
	return `--${expand}${nameSaid(name, HOLDS, [...HOLDS, ...ALONE])}`;
}

/**
 * A long option's name as it is said back of a program whose
 * options that hold a word are `holds` and whose every option is
 * among `names`: whole, or cut where a word may be run on to it,
 * as `optionSaid` has it.
 */
export function nameSaid(
	name: string,
	holds: ReadonlySet<string>,
	names: readonly string[],
): string {
	const small = name.toLowerCase();
	const bare = small.replace(/^(?:expand-|no-)+/, "");
	const known = names.includes(bare);
	const runOn = !known && [...holds].some((held) => bare.startsWith(held));
	if (/^[a-z0-9.-]*$/i.test(name) && !runOn) return name;
	const opens = (start: string) => names.some((one) => one.startsWith(start));
	let cut = 0;
	while (cut < name.length && opens(small.slice(0, cut + 1))) cut += 1;
	return name.slice(0, cut);
}

/**
 * A curl call's transfers, each with the method it sends by its own
 * words and each word it takes for an address. `--next` and `-:`
 * part one transfer from the next, and what one says of its method,
 * its body or `-G` is that one's alone. Of several methods said in
 * a transfer, the one that may change most. An option said as
 * `--expand-NAME` is read as NAME. Past `--` every word is an
 * address, and a `:` ends a run of letters, as curl has both. The
 * path `--request-target` gives is read as an address is, since
 * curl asks for it in the address's place.
 *
 * The call isn't read for sure where curl alone knows what it
 * sends: an option curl 8.23 doesn't have, which another curl may
 * take for one that holds the word after it or for one cut short;
 * a file of options (`-K`); and a value curl is told to expand
 * that holds a `{{`, since what fills it may be a method, an
 * override or a body. The word after an option not known is read
 * as a word of its own, and so is the one after that where it is
 * an option that holds a word, and a line's end past its `=`
 * as one in the word after it. Nor is it where `--next` or `-:`
 * stands with no address before it: curl 8.23 sends nothing then,
 * and a curl before it reads on in the same transfer. Nor where a
 * word that goes in a request's head holds a line's end (`HEAD`),
 * an address or a body `-G` puts in one among them: curl 8.23 puts
 * it on the wire as written, or refuses the address, so a second
 * request may ride behind the first. Nor where a method holds a
 * blank, or may once the shell fills it in (`mayBlank`): curl
 * 8.23 sends it as written, so what follows the blank is the
 * path (`-X 'GET /other?'` sent `GET /other? /p`). Nor
 * where a header says a body's length or coding (`lengthSaid`): curl
 * 8.23 sent `Content-Length: 0` and the whole body after it,
 * which a server reads as the next request, and with no body a
 * length that isn't nought has a server count the next request's
 * head as that body. A plain `Content-Length: 0` with no body is
 * so, and is read.
 */
export function curlReading(words: readonly string[]): CurlReading {
	let now = fresh();
	const transfers = [now];
	let unread: string | undefined;
	let why: Doubt | undefined;
	let splits = false;
	// `said` is a long option's word, named as `optionSaid` has it
	// once all is read, or a letter of curl's, and never an address,
	// which may hold a name to sign in by.
	const doubts = (said: string, cause: Doubt) => {
		if (unread !== undefined) return;
		unread = said;
		why = cause;
	};
	const ends = (value: string | undefined) => /[\r\n]/.test(value ?? "");
	const breaks = (said: string, value: string | undefined) => {
		if (!ends(value)) return;
		splits = true;
		doubts(said, "line");
	};
	const blanks = (said: string, value: string | undefined) => {
		if (!mayBlank(value ?? "")) return;
		splits = true;
		doubts(said, "method");
	};
	const sized = (said: string, size: ReturnType<typeof sizes>) => {
		if (size === "some") now.length ??= said;
		if (size === "empty") now.empty ??= said;
	};
	const names = (word: string) => {
		now.urls.push(word);
		now.named = true;
		breaks("an address", word);
	};
	const parts = (word: string) => {
		if (!now.named) doubts(word, "parted");
		now = fresh();
		transfers.push(now);
	};
	const says = (verb: string | undefined) => {
		if (changes(verb) > changes(now.method)) now.method = verb;
	};
	const filled: Filled = { addresses: [], options: [] };
	// Whether the word read may be the value of the one before it.
	let loose = false;
	for (let i = 0; i < words.length; i++) {
		const word = words[i] ?? "";
		const next = words[i + 1];
		const firm = !loose;
		loose = false;
		if (word === "--") {
			// One at a time: a spread of them all is refused past some
			// hundred thousand.
			for (const each of words.slice(i + 1)) names(each);
			break;
		}
		const long = /^--([^=]+)(?:=(.*))?$/s.exec(word);
		if (long) {
			const [, said = "", value] = long;
			const name = said.replace(/^expand-/, "");
			const holds = HOLDS.has(name);
			const alone = name === said && stands(name);
			const held = value ?? next;
			if (!(holds || alone)) {
				doubts(word, "unknown");
				breaks(word, value);
			}
			if (name === "config") doubts(word, "file");
			if (HEAD.test(name))
				breaks(word, name === "url-query" ? queryRaw(held) : held);
			if (name === "request") blanks(word, held);
			if (ends(leftRaw(name, held))) now.raw ??= word;
			if (/^(proxy-)?header$/.test(name)) sized(word, sizes(name, held));
			if (name !== said && (value ?? next ?? "").includes("{{")) {
				doubts(word, "filled");
				if (name === "url") filled.addresses.push(value ?? next ?? "");
				else filled.options.push(name);
			}
			if (name === "request") says(value ?? next);
			if (/^(data.*|json)$/.test(name)) now.body = true;
			if (/^form(-string)?$/.test(name)) now.kept = now.kept ?? "POST";
			if (name === "upload-file") now.kept = "PUT";
			if (name === "no-get") now.get = false;
			if (name === "get") now.get = true;
			if (name === "url") now.named = true;
			if (name === "url" || name === "request-target")
				now.urls.push(value ?? next ?? "");
			if (name === "next") parts(word);
			if (value !== undefined) continue;
			if (!holds) loose = !alone;
			else if (firm) i += 1;
			else loose = true;
			continue;
		}
		if (!word.startsWith("-")) {
			names(word);
			continue;
		}
		for (let at = 1; at < word.length; at++) {
			const flag = word[at] ?? "";
			// curl drops what a run holds past a `:`.
			if (flag === ":") {
				parts("-:");
				break;
			}
			if (flag === "G") now.get = true;
			if (SHORT_ALONE.includes(flag)) continue;
			if (!SHORT_HOLDS.includes(flag)) {
				doubts(/[a-z0-9]/i.test(flag) ? `-${flag}` : "-", "unknown");
				continue;
			}
			const attached = word.slice(at + 1);
			const value = attached === "" ? next : attached;
			if (attached === "" && firm) i += 1;
			if (attached === "" && !firm) loose = true;
			if (flag === "X") says(value);
			if (flag === "d") now.body = true;
			if (flag === "F") now.kept = now.kept ?? "POST";
			if (flag === "T") now.kept = "PUT";
			if (flag === "K") doubts("-K", "file");
			if (SHORT_HEAD.includes(flag)) breaks(`-${flag}`, value);
			if (flag === "X") blanks("-X", value);
			if (flag === "d" && ends(value)) now.raw ??= "-d";
			if (flag === "H") sized("-H", sizes("header", value));
			break;
		}
	}
	// What a transfer's body does is known once all of it is read:
	// `-G` may stand past the body it moves.
	for (const one of transfers) {
		const sends = one.body || one.kept !== undefined;
		if (one.get && one.raw !== undefined) {
			splits = true;
			doubts(one.raw, "line");
		}
		const length = one.length ?? (sends ? one.empty : undefined);
		if (length !== undefined) {
			splits = true;
			doubts(length, "length");
		}
	}
	return {
		transfers: transfers.map((one) => ({
			sent: one.method ?? one.kept ?? (one.body && !one.get ? "POST" : "GET"),
			urls: one.urls,
		})),
		unread: unread?.startsWith("--") ? optionSaid(unread) : unread,
		why,
		splits,
		urls: transfers.flatMap((one) => one.urls),
		filled,
	};
}
