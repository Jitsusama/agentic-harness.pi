/**
 * How the production cloud gate reads a call of curl, wget, httpie or
 * xh: whether its method and body only read, and whether it is a
 * DELETE or one of Google's RPCs that change who may reach a resource
 * or use its keys. Split from `production-cloud-gate.ts`, which reads
 * every other program's call, since these four share one grammar of
 * methods, bodies and URLs and none of the others'.
 */

import { positionals } from "./cloud-shell.ts";

/** Google's RPCs that change who may reach a resource, or use its keys. */
const HTTP_GRAVE_RPC = /(:setIamPolicy|:signBlob|:signJwt|\/keys\b)/;

/**
 * A word that is a URL: one that says its scheme, or a host with a dot
 * in it and a path, as curl, httpie and xh all take one.
 */
const URL_WORD =
	/^(?:https?:\/\/|[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?::\d+)?\/)/;

/** A grave HTTP call: a DELETE, or an IAM or key RPC. */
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
		words.some(
			(w) => URL_WORD.test(w) && HTTP_GRAVE_RPC.test(w.split(/[?#]/)[0] ?? ""),
		)
	);
}

/** Google's read RPCs that go as a POST, by how a URL ends. */
const HTTP_READ_RPC =
	/(:testIamPermissions|:getIamPolicy|:search[A-Za-z]*|\/entries:list)$/;

/** curl's short flags that take a value, the rest of the cluster or the next word. */
const CURL_VALUED = new Set("AbcCdDeEFHKmoPQrTtuUwxXYyz".split(""));

/**
 * A curl read: no method but GET or HEAD, and no body unless `-G` makes
 * it a query. A POST of no more than a read RPC's body reads too.
 */
export function isCurlRead(words: readonly string[]): boolean {
	let method: string | undefined;
	let body = false;
	let get = false;
	for (let i = 0; i < words.length; i++) {
		const word = words[i] ?? "";
		const next = words[i + 1];
		const long = /^--([\w-]+)(?:=(.*))?$/.exec(word);
		if (long) {
			const [, name = "", value] = long;
			if (name === "request") method = value ?? next;
			if (/^(data.*|json|form.*|upload-file)$/.test(name)) body = true;
			if (name === "get") get = true;
			if (
				value === undefined &&
				/^(request|data.*|json|form.*|upload-file|header|output|user|url)$/.test(
					name,
				)
			)
				i += 1;
			continue;
		}
		if (!/^-[A-Za-z]/.test(word)) continue;
		for (let at = 1; at < word.length; at++) {
			const flag = word[at] ?? "";
			if (flag === "G") get = true;
			if (flag === "I") method = method ?? "HEAD";
			if (!CURL_VALUED.has(flag)) continue;
			const attached = word.slice(at + 1);
			const value = attached === "" ? next : attached;
			if (attached === "") i += 1;
			if (flag === "X") method = value;
			if ("dFT".includes(flag)) body = true;
			break;
		}
	}
	const verb = (method ?? (body && !get ? "POST" : "GET")).toUpperCase();
	if (verb === "GET" || verb === "HEAD") return true;
	return verb === "POST" && readRpc(words);
}

/**
 * Whether the call's URL is one of Google's read RPCs: every word that
 * is a URL must be, so one written after the call's own, which httpie
 * sends as a header, makes nothing a read.
 */
function readRpc(words: readonly string[]): boolean {
	const urls = words.filter((w) => URL_WORD.test(w));
	return (
		urls.length > 0 &&
		urls.every((url) => HTTP_READ_RPC.test(url.split(/[?#]/)[0] ?? ""))
	);
}

/** A wget read: no body and no method but GET or HEAD. */
export function isWgetRead(words: readonly string[]): boolean {
	if (words.some((w) => /^--(post|body)-(data|file)\b/.test(w))) return false;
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
	"-a --auth -A --auth-type -o --output -s --style -p --print --pretty --format-options --session --session-read-only --proxy --verify --cert --cert-key --cert-key-pass --ssl --ciphers --timeout --max-redirects --max-headers --boundary --default-scheme --response-charset --response-mime".split(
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
 * The words past an httpie call's URL, which are its items: the URL
 * is the first plain word, or the second where the first is a method,
 * which it isn't where the second is an item, as httpie itself reads.
 */
function pastUrl(open: readonly string[]): string[] {
	const plain = open.filter((w) => !w.startsWith("-"));
	const method =
		/^[A-Za-z]+$/.test(plain[0] ?? "") &&
		plain.length > 1 &&
		!HTTPIE_LATER_ITEM.test(plain[1] ?? "");
	return plain.slice(method ? 2 : 1);
}

/**
 * An httpie or xh read: its method, said or implied, is GET, HEAD or
 * OPTIONS. A data item or a pipe feeding it implies a POST. A flag
 * that stands alone, read as holding the method or an item, would
 * hide it, so both are looked for in every word but the one a flag
 * known to hold a word holds, and of two methods the one that changes
 * more is taken. An item whose key holds `/` or `?` is looked for
 * past the URL alone, since the URL may read as one.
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
	const data =
		word(HTTPIE_ITEM) !== undefined ||
		pastUrl(open).some((w) => HTTPIE_LATER_ITEM.test(w));
	const stdin = piped && !words.some((w) => /^(-I|--ignore-stdin)$/.test(w));
	const method = said?.toUpperCase() ?? (data || stdin ? "POST" : "GET");
	if (/^(GET|HEAD|OPTIONS)$/.test(method)) return true;
	return method === "POST" && readRpc(words);
}
