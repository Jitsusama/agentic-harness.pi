/**
 * How the production cloud gate reads a call of curl, wget, httpie or
 * xh: whether its method and body only read, and whether it is a
 * DELETE or one of Google's RPCs that change who may reach a resource
 * or use its keys. Split from `production-cloud-gate.ts`, which reads
 * every other program's call, since these four share one grammar of
 * methods, bodies and URLs and none of the others'.
 */

import { positionals } from "./cloud-shell.ts";

/**
 * Google's RPCs that change who may reach a resource or sign as an
 * account, named as no path, body or file is, so looked for in every
 * word: a URL may open with a variable.
 */
const HTTP_GRAVE_RPC = /:(setIamPolicy|signBlob|signJwt)\b/;

/** A path that reaches an account's keys, grave in a URL alone. */
const HTTP_GRAVE_PATH = /\/keys(?:[/:]|$)/;

/**
 * A word that is a URL: one that says a scheme in either case, with
 * as few slashes as curl takes, or httpie's `://host`, or a host with
 * a dot in it and a path, behind a user's name or not.
 */
const URL_WORD =
	/^(?:(?:[a-z][a-z0-9+.-]*)?:\/|(?:[^\s/@]*@)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?\/)/i;

/**
 * How a call has Google take another method than the one it sends:
 * the header `X-HTTP-Method-Override`, or `$httpMethod` in the
 * address, its `$` written out or as `%24`. Google answers both
 * (measured on 4 December against a discovery document, which a GET
 * with either was refused as a DELETE of); the other names such a
 * header and query have gone by it does not take.
 */
const OVERRIDE =
	/(?:x-http-method-override\s*[:;=]\s*|(?:\$|%24)httpMethod=+)([a-z]+)/gi;

/**
 * The method a call's override names, looked for in every word, since
 * a header and an address may each be held by an option unknown
 * here: of several the one that changes most, or nothing where the
 * call has none.
 */
export function overridden(words: readonly string[]): string | undefined {
	const named = words.flatMap((word) =>
		[...word.matchAll(OVERRIDE)].map((found) => (found[1] ?? "").toUpperCase()),
	);
	return (
		named.find((method) => method === "DELETE") ??
		named.find((method) => !/^(GET|HEAD)$/.test(method)) ??
		named[0]
	);
}

/** A grave HTTP call: a DELETE, sent or taken by an override, or an IAM or key RPC. */
export function isHttpGrave(words: readonly string[]): boolean {
	const said = words.some(
		(w, i) =>
			/^(-[A-Za-z]*XDELETE|--request=DELETE|--method=DELETE)$/i.test(w) ||
			(/^(-X|--request|--method)$/.test(w) &&
				/^DELETE$/i.test(words[i + 1] ?? "")) ||
			/^DELETE$/i.test(w),
	);
	return (
		said ||
		overridden(words) === "DELETE" ||
		words.some(
			(w) =>
				HTTP_GRAVE_RPC.test(w) ||
				(URL_WORD.test(w) && HTTP_GRAVE_PATH.test(w.split(/[?#]/)[0] ?? "")),
		)
	);
}

/** The most addresses curl's lists and ranges in one word are read as. */
const MOST_SPREAD = 64;

/**
 * The steps of a range of curl's, `1-3`, `01-10:2` or `a-e`, the
 * first number's width kept where it opens with a nought: past
 * {@link MOST_SPREAD} its first steps and its last. Nothing where the
 * text is no range, which curl sends as written.
 */
function ranged(text: string): string[] | undefined {
	const found = /^(?:(\d+)-(\d+)|([a-z])-([a-z]))(?::(\d+))?$/i.exec(text);
	if (!found) return undefined;
	const [, low, high, from, to, by] = found;
	const step = Math.max(1, Number(by ?? 1));
	const letters = low === undefined;
	const first = letters ? (from ?? "").charCodeAt(0) : Number(low);
	const last = letters ? (to ?? "").charCodeAt(0) : Number(high);
	const width = !letters && /^0\d/.test(low ?? "") ? (low ?? "").length : 0;
	const said = (at: number) =>
		letters ? String.fromCharCode(at) : String(at).padStart(width, "0");
	const steps: string[] = [];
	for (let at = first; at <= last && steps.length < MOST_SPREAD - 1; at += step)
		steps.push(said(at));
	if (last > first && !steps.includes(said(last))) steps.push(said(last));
	return steps;
}

/**
 * The addresses curl makes of `word`: one for each item of a
 * `{a,b}` list and each step of a `[1-3]` range, a list of one
 * included, so `acme-{prod}` is `acme-prod`. No more than `left`
 * are made; past them the word is read as written.
 */
function spread(word: string, left: { most: number }, from = 0): string[] {
	const glob = /\{([^{}]*)\}|\[([^[\]]*)\]/g;
	glob.lastIndex = from;
	const found = glob.exec(word);
	if (!found || left.most <= 0) return [word];
	const past = found.index + found[0].length;
	const items =
		found[1] === undefined ? ranged(found[2] ?? "") : found[1].split(",");
	if (items === undefined) return spread(word, left, past);
	left.most -= items.length;
	const head = word.slice(0, found.index);
	return items.flatMap((item) =>
		spread(head + item + word.slice(past), left, head.length + item.length),
	);
}

/**
 * A call of curl's as curl reads it: each word that is an address
 * once its lists and ranges are spread, or an option that holds one
 * as `--url=` does, stands as the addresses curl makes of it. `--globoff` isn't looked for: with it the word goes
 * as written, to no address a server keeps, and reading it spread
 * asks about no more than a call that would have failed.
 */
export function curlWords(words: readonly string[]): string[] {
	return words.flatMap((word) => {
		if (!/[{[]/.test(word)) return [word];
		const made = spread(word, { most: MOST_SPREAD });
		const first = (made[0] ?? "").replace(/^--[a-z-]+=/, "");
		return URL_WORD.test(first) ? made : [word];
	});
}

/** Google's read RPCs that go as a POST, by how a URL ends. */
const HTTP_READ_RPC =
	/(:testIamPermissions|:getIamPolicy|:search[A-Za-z]*|\/entries:list)$/;

/** curl's short flags that take a value, the rest of the cluster or the next word. */
const CURL_VALUED = new Set("AbcCdDeEFHKmoPQrTtuUwxXYyz".split(""));

/** curl's long flags that take the next word, of those often written. */
const CURL_LONG_VALUED =
	/^(request|data.*|json|form.*|upload-file|header|output|user|url|cacert|capath|cert|key|proxy|proxy-user|user-agent|referer|cookie|cookie-jar|config|write-out|dump-header|max-time|connect-timeout|retry|retry-delay|retry-max-time|resolve|connect-to|oauth2-bearer|range|limit-rate|interface)$/;

/**
 * A curl read: no method but GET or HEAD, and no body unless `-G` makes
 * it a query, but for a form or a file to send, which `-G` leaves
 * a POST or a PUT. A POST of no more than a read RPC's body reads too,
 * where every word curl takes for a URL is one: each that no flag
 * holds, so one a flag unknown here holds makes the call no read.
 */
export function isCurlRead(words: readonly string[]): boolean {
	let method: string | undefined;
	let body = false;
	let kept: string | undefined;
	let get = false;
	const urls: string[] = [];
	for (let i = 0; i < words.length; i++) {
		const word = words[i] ?? "";
		const next = words[i + 1];
		const long = /^--([\w-]+)(?:=(.*))?$/.exec(word);
		if (long) {
			const [, name = "", value] = long;
			if (name === "request") method = value ?? next;
			if (/^(data.*|json)$/.test(name)) body = true;
			if (/^form/.test(name)) kept = kept ?? "POST";
			if (name === "upload-file") kept = "PUT";
			if (/^(no-)?get$/.test(name)) get = name === "get";
			if (name === "url") urls.push(value ?? next ?? "");
			if (value === undefined && CURL_LONG_VALUED.test(name)) i += 1;
			continue;
		}
		if (!/^-[A-Za-z]/.test(word)) {
			if (!word.startsWith("-")) urls.push(word);
			continue;
		}
		for (let at = 1; at < word.length; at++) {
			const flag = word[at] ?? "";
			if (flag === "G") get = true;
			if (flag === "I") method = method ?? "HEAD";
			if (!CURL_VALUED.has(flag)) continue;
			const attached = word.slice(at + 1);
			const value = attached === "" ? next : attached;
			if (attached === "") i += 1;
			if (flag === "X") method = value;
			if (flag === "d") body = true;
			if (flag === "F") kept = kept ?? "POST";
			if (flag === "T") kept = "PUT";
			break;
		}
	}
	const sent = method ?? kept ?? (body && !get ? "POST" : "GET");
	const verb = (overridden(words) ?? sent).toUpperCase();
	if (verb === "GET" || verb === "HEAD") return true;
	return verb === "POST" && readRpc(urls);
}

/** Whether every URL of a call, and it has one, is a read RPC of Google's. */
function readRpc(urls: readonly string[]): boolean {
	return (
		urls.length > 0 &&
		urls.every((url) => HTTP_READ_RPC.test(url.split(/[?#]/)[0] ?? ""))
	);
}

/** A wget read: no body and no method but GET or HEAD. */
export function isWgetRead(words: readonly string[]): boolean {
	if (words.some((w) => /^--(post|body)-(data|file)\b/.test(w))) return false;
	if (!/^(GET|HEAD)$/.test(overridden(words) ?? "GET")) return false;
	const at = words.findIndex((w) => /^--method\b/.test(w));
	if (at < 0) return true;
	const said = words[at] ?? "";
	const method = said.includes("=") ? said.split("=")[1] : words[at + 1];
	return /^(GET|HEAD)$/i.test(method ?? "");
}

/** httpie's flags that stand alone, of those that come before a method. */
const HTTPIE_BARE = new Set(
	"-f --form -j --json -I --ignore-stdin -v --verbose".split(" "),
);

/** httpie's flags that hold the next word, which is then no method or item. */
const HTTPIE_HOLDS = new Set(
	"-a --auth -A --auth-type --bearer -o --output -s --style -p --print --pretty --format-options --session --session-read-only --proxy --verify --cert --cert-key --cert-key-pass --ssl --ciphers --timeout --max-redirects --max-headers --boundary --default-scheme --response-charset --response-mime".split(
		" ",
	),
);

/**
 * A data item: `k=v`, `k:=json`, `k@file`, a body's file as `@file`,
 * or `--raw`. A key holds no `/` or `?`, so a URL written without
 * its scheme isn't taken for one by its query.
 */
const HTTPIE_ITEM = /^[^\s:=@/?-][^\s:=@/?]*(?:=(?!=)|:=|@)|^@.|^--raw\b/;

/** A data item past the URL, where a key may hold what a URL does. */
const HTTPIE_LATER_ITEM = /^[^\s:=@-][^\s:=@]*(?:=(?!=)|:=|@)/;

/**
 * An httpie call's URL and the words past it, which are its items:
 * the URL is the first plain word, or the second where the first is
 * all letters, which httpie and xh take for a method whatever follows.
 */
function urlAndItems(open: readonly string[]): [string, string[]] {
	const plain = open.filter((w) => !w.startsWith("-"));
	const at = /^[A-Za-z]+$/.test(plain[0] ?? "") && plain.length > 1 ? 1 : 0;
	return [plain[at] ?? "", plain.slice(at + 1)];
}

/**
 * An httpie or xh read: its method, said or implied, is GET, HEAD or
 * OPTIONS. A data item or a pipe feeding it implies a POST. A flag
 * that stands alone, read as holding the method or an item, would
 * hide it, so both are looked for in every word but the one a flag
 * known to hold a word holds, and of two methods the one that changes
 * more is taken. An item whose key holds `/` or `?` is looked for
 * past the URL alone, since the URL may read as one. A POST reads
 * where the URL is a read RPC and so is every other word that is a
 * URL, since a flag unknown here may hold the word taken for it.
 */
export function isHttpieRead(
	words: readonly string[],
	piped: boolean,
): boolean {
	const first = positionals(words, HTTPIE_BARE)[0] ?? "";
	const open = words.filter((_, i) => !HTTPIE_HOLDS.has(words[i - 1] ?? ""));
	const word = (said: RegExp) => open.find((w) => said.test(w));
	const said =
		word(/^(PUT|PATCH|DELETE)$/i) ??
		word(/^POST$/i) ??
		(/^[A-Za-z]+$/.test(first) ? first : undefined);
	const [url, items] = urlAndItems(open);
	const data =
		word(HTTPIE_ITEM) !== undefined ||
		items.some((w) => HTTPIE_LATER_ITEM.test(w));
	const stdin = piped && !words.some((w) => /^(-I|--ignore-stdin)$/.test(w));
	const sent = said?.toUpperCase() ?? (data || stdin ? "POST" : "GET");
	const method = overridden(words) ?? sent;
	if (/^(GET|HEAD|OPTIONS)$/.test(method)) return true;
	const urls = [url, ...open.filter((w) => URL_WORD.test(w))];
	return method === "POST" && readRpc(urls);
}
