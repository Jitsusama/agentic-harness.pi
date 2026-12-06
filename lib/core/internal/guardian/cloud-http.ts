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

/** What a list or a range of curl's stands for, and whether that is all of it. */
interface Each {
	readonly each: readonly string[];
	readonly whole: boolean;
}

/**
 * The steps of a range of curl's, `1-3`, `01-10:2` or `a-e`, the
 * first number's width kept where it opens with a nought: past
 * {@link MOST_SPREAD} its first steps and its last, and so not whole.
 * Nothing where the text is no range, which curl refuses.
 */
function ranged(text: string): Each | undefined {
	const found = /^(?:(\d+)-(\d+)|([a-z])-([a-z]))(?::(\d+))?$/i.exec(text);
	if (!found) return undefined;
	const [, low, high, from, to, by] = found;
	const step = Math.max(1, Number(by ?? 1));
	const letters = low === undefined;
	const first = letters ? (from ?? "").charCodeAt(0) : Number(low);
	const last = letters ? (to ?? "").charCodeAt(0) : Number(high);
	if (!(last >= first)) return undefined;
	const width = !letters && /^0\d/.test(low ?? "") ? (low ?? "").length : 0;
	const said = (at: number) =>
		letters ? String.fromCharCode(at) : String(at).padStart(width, "0");
	const each: string[] = [];
	let at = first;
	for (; at <= last && each.length < MOST_SPREAD; at += step)
		each.push(said(at));
	const whole = at > last;
	if (!whole) each[each.length - 1] = said(last);
	return { each, whole };
}

/**
 * A word of curl's in its parts: text sent as written, and each
 * `{a,b}` list and `[1-3]` range. A backslash before a brace or a
 * bracket, and before anything inside a list, leaves the character
 * after it as itself. Nothing where curl refuses the word: a list
 * left open or holding another. Brackets that hold no range, as an
 * IPv6 host's do, are text.
 */
function partsOf(word: string): (string | Each)[] | undefined {
	const parts: (string | Each)[] = [];
	let text = "";
	for (let at = 0; at < word.length; at++) {
		const char = word[at] ?? "";
		if (char === "\\" && /[{}[\]]/.test(word[at + 1] ?? "")) {
			at += 1;
			text += word[at];
			continue;
		}
		if (char === "{") {
			const items = [""];
			let shut = false;
			for (at += 1; at < word.length; at++) {
				const inner = word[at] ?? "";
				if (inner === "}") {
					shut = true;
					break;
				}
				if (inner === "{" || inner === "[") return undefined;
				if (inner === ",") {
					items.push("");
					continue;
				}
				if (inner === "\\" && at + 1 < word.length) at += 1;
				items[items.length - 1] += word[at] ?? "";
			}
			if (!shut) return undefined;
			const whole = items.length <= MOST_SPREAD;
			const each = whole
				? items
				: [...items.slice(0, MOST_SPREAD - 1), items.at(-1) ?? ""];
			parts.push(text, { each, whole });
			text = "";
			continue;
		}
		if (char === "[") {
			const end = word.indexOf("]", at);
			const range = end < 0 ? undefined : ranged(word.slice(at + 1, end));
			if (range !== undefined) {
				parts.push(text, range);
				text = "";
				at = end;
				continue;
			}
		}
		text += char;
	}
	parts.push(text);
	return parts;
}

/**
 * The addresses curl makes of `word`: one for each item of a
 * `{a,b}` list and each step of a `[1-3]` range, a list of one
 * included, so `acme-{prod}` is `acme-prod`. No more than
 * {@link MOST_SPREAD} are made in order; past them each list's every
 * item kept is read beside the others' first, and the last of all,
 * and what is made isn't whole. A word curl refuses is read as
 * written.
 */
function spread(word: string): { made: string[]; whole: boolean } {
	const parts = partsOf(word);
	if (parts === undefined) return { made: [word], whole: true };
	const lists = parts.filter((part): part is Each => typeof part !== "string");
	const said = (pick: (list: Each, nth: number) => string) => {
		let nth = 0;
		return parts
			.map((part) => (typeof part === "string" ? part : pick(part, nth++)))
			.join("");
	};
	let count = 1;
	for (const list of lists)
		count = Math.min(count * list.each.length, MOST_SPREAD + 1);
	const whole = count <= MOST_SPREAD && lists.every((list) => list.whole);
	const made = new Set<string>();
	const at = lists.map(() => 0);
	for (let n = 0; n < Math.min(count, MOST_SPREAD); n++) {
		made.add(said((list, nth) => list.each[at[nth] ?? 0] ?? ""));
		for (let k = lists.length - 1; k >= 0; k--) {
			at[k] = (at[k] ?? 0) + 1;
			if ((at[k] ?? 0) < (lists[k]?.each.length ?? 0)) break;
			at[k] = 0;
		}
	}
	if (!whole) {
		for (const [k, list] of lists.slice(0, MOST_SPREAD).entries())
			for (const item of list.each)
				made.add(
					said((other, nth) => (nth === k ? item : (other.each[0] ?? ""))),
				);
		made.add(said((list) => list.each.at(-1) ?? ""));
	}
	return { made: [...made], whole };
}

/**
 * The addresses curl makes of a call's words that are lists or
 * ranges: for each word that has one and, spread, makes an address
 * (or an option that holds one, as `--url=` does), everything curl
 * makes of it. They are read beside the words as written, never in
 * their place: an item of a list is an address to curl, whatever it
 * looks like. `--globoff` isn't looked for: with it the word goes as
 * written, and reading it spread too asks about no less.
 */
export function curlAddresses(words: readonly string[]): string[] {
	return words.flatMap((word) => {
		if (!/[{[\\]/.test(word)) return [];
		const { made } = spread(word);
		return made.some(isAddress) ? made.filter((one) => one !== word) : [];
	});
}

/** Whether a word made by curl is an address, or an option holding one. */
const isAddress = (word: string) =>
	URL_WORD.test(word.replace(/^--[a-z-]+=/, ""));

/**
 * Whether curl makes more addresses of one of a call's words than
 * are read here, so what the call does at the rest can't be said:
 * a change that does is held to the gravest it may be.
 */
export function curlMakesMore(words: readonly string[]): boolean {
	return words.some((word) => {
		if (!/[{[]/.test(word)) return false;
		const { made, whole } = spread(word);
		return !whole && made.some(isAddress);
	});
}

/** Google's read RPCs that go as a POST, by how a URL ends. */
const HTTP_READ_RPC =
	/(:testIamPermissions|:getIamPolicy|:search[A-Za-z]*|\/entries:list|:getEffectiveOrgPolicy|:getOrgPolicy|:listOrgPolicies|:listAvailableOrgPolicyConstraints|\/(?:findings|assets):group)$/;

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
	// An override makes a call more than it was sent as, never less,
	// and an address curl makes of a list may hold one.
	const taken = overridden([...words, ...curlAddresses(words)]) ?? sent;
	return [sent, taken].every((verb) => {
		if (/^(GET|HEAD)$/i.test(verb)) return true;
		return /^POST$/i.test(verb) && readRpc(urls.flatMap(eachMade));
	});
}

/**
 * Each address curl makes of a URL of its own. Where more are made
 * than are read, one that is no read stands for the rest.
 */
function eachMade(url: string): string[] {
	const all = spread(url);
	return all.whole ? all.made : [...all.made, ""];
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
	const urls = [url, ...open.filter((w) => URL_WORD.test(w))];
	// An override makes a call more than it was sent as, never less.
	return [sent, overridden(words) ?? sent].every((method) => {
		if (/^(GET|HEAD|OPTIONS)$/.test(method)) return true;
		return method === "POST" && readRpc(urls);
	});
}
