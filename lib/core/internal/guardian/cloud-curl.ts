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

/** A curl call as it is read. */
interface CurlReading {
	/** Each transfer the call makes, in the order said. */
	readonly transfers: readonly CurlTransfer[];
	/**
	 * The first word not read as curl 8.23 takes it: an option as it
	 * was said up to any `=`, or `an address`. None where each was.
	 */
	readonly unread: string | undefined;
	/** Whether a word that goes in a request's head holds a line's end. */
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
}

const fresh = (): Reading => ({
	method: undefined,
	body: false,
	kept: undefined,
	get: false,
	urls: [],
	named: false,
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

/** The bodies curl sends: a line's end in one goes past the request's head. */
const BODY = /^(data.*|json|form(-string)?)$/;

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
 * an option that holds a word. Nor is it where `--next` or `-:`
 * stands with no address before it: curl 8.23 sends nothing then,
 * and a curl before it reads on in the same transfer. Nor where a
 * word that goes in a request's head holds a line's end, be it a
 * method, a header, an agent, a referrer, a cookie, a range, a
 * token or a path: curl 8.23 puts it on the wire as written, so a
 * second request may ride behind the first.
 */
export function curlReading(words: readonly string[]): CurlReading {
	let now = fresh();
	const transfers = [now];
	let unread: string | undefined;
	let splits = false;
	// An address is never said back: it may hold a name to sign in by.
	const doubts = (word: string) => {
		const option = /^-[^=\s]{1,40}/.exec(word)?.[0];
		unread ??= option ?? "an address";
	};
	const breaks = (word: string, value: string | undefined) => {
		if (!/[\r\n]/.test(value ?? "")) return;
		splits = true;
		doubts(word);
	};
	const names = (word: string) => {
		now.urls.push(word);
		now.named = true;
		breaks(word, word);
	};
	const parts = (word: string) => {
		if (!now.named) doubts(word);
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
			if (!(holds || alone) || name === "config") doubts(word);
			if (!BODY.test(name)) breaks(word, value ?? (holds ? next : undefined));
			if (name !== said && (value ?? next ?? "").includes("{{")) {
				doubts(word);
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
				doubts(`-${flag}`);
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
			if (flag === "K") doubts("-K");
			if (!"dF".includes(flag)) breaks(`-${flag}`, value);
			break;
		}
	}
	return {
		transfers: transfers.map((one) => ({
			sent: one.method ?? one.kept ?? (one.body && !one.get ? "POST" : "GET"),
			urls: one.urls,
		})),
		unread,
		splits,
		urls: transfers.flatMap((one) => one.urls),
		filled,
	};
}
