/**
 * How the production cloud gate reads a call of curl, wget, httpie or
 * xh: whether its method and body only read, and whether it is a
 * DELETE or one of Google's RPCs that change who may reach a resource
 * or use its keys. Split from `production-cloud-gate.ts`, which reads
 * every other program's call, since these four share one grammar of
 * methods, bodies and URLs and none of the others'. wget's own
 * words are read in `cloud-wget.ts`.
 */

import { curlReading, type Doubt, type Filled } from "./cloud-curl.ts";
import { namedAsWritten, namedProjects } from "./cloud-named.ts";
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
 * a dot in it, written as itself or as `%2E`, and a path, behind a
 * user's name or not, the host standing past the last `@`, a `%XX`
 * in it or a dot at its end, and a colon ending it with or without
 * a port, as curl has them.
 */
const URL_WORD =
	/^(?:(?:[a-z][a-z0-9+.-]*)?:\/|(?:[^\s/?#]*@)?(?=[a-z0-9%-]*?(?:\.|%2e))[a-z0-9%-]+(?:\.[a-z0-9%-]+)*\.?(?::\d*)?\/)/i;

/**
 * How a call has Google take another method than the one it sends:
 * the header `X-HTTP-Method-Override`, or `$httpMethod` in the
 * address, any of it written as itself or as its `%XX` (`%24` for
 * the `$`, `%44ELETE`). Google answers both
 * (measured on 4 December against a discovery document, which a GET
 * with either was refused as a DELETE of); the other names such a
 * header and query have gone by it does not take.
 */
const OVERRIDE =
	/(?:x-http-method-override\s*[:;=]\s*|(?:\$|%24)httpMethod=+)([a-z]+)/gi;

/** `text` as a server reads it: each `%XX` as its character, where it is one. */
export function unescaped(text: string): string {
	return text.replace(/%[0-9a-f]{2}/gi, (code) =>
		String.fromCharCode(Number.parseInt(code.slice(1), 16)),
	);
}

/**
 * The method a call's override names, looked for in every word, since
 * a header and an address may each be held by an option unknown
 * here: of several the one that changes most, or nothing where the
 * call has none.
 */
export function overridden(words: readonly string[]): string | undefined {
	// As written, and as a server reads what is written `%XX`.
	const named = words
		.flatMap((word) => (word.includes("%") ? [word, unescaped(word)] : [word]))
		.flatMap((word) =>
			[...word.matchAll(OVERRIDE)].map((found) =>
				(found[1] ?? "").toUpperCase(),
			),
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
			/^(-[A-Za-z0-9#]*XDELETE|--(expand-)?request=DELETE|--method=DELETE)$/i.test(
				w,
			) ||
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
 * The steps from `first` to `last` by `step`, each as `said`: past
 * {@link MOST_SPREAD} its first steps and its last, and so not whole.
 */
function stepped(
	first: number,
	last: number,
	step: number,
	said: (at: number) => string,
): Each {
	const each: string[] = [];
	let at = first;
	for (; at <= last && each.length < MOST_SPREAD; at += step)
		each.push(said(at));
	const whole = at > last;
	if (!whole) each[each.length - 1] = said(last);
	return { each, whole };
}

/** Whether curl takes a range from `first` to `last` by `step`. */
const steps = (first: number, last: number, step: number) =>
	step >= 1 &&
	(first === last ? step === 1 : first < last && step <= last - first);

/**
 * The range of curl's that opens at `at` in `word`, a `[`, and where
 * its `]` stands, as curl 8.23 reads one (measured against it on 6
 * December): `[1-3]`, `[01-10:2]`, the first number's width kept
 * where it opens with a nought and blanks let by before the second;
 * or `[a-e]`, which opens with a letter and ends at any character
 * no more than twenty-five past it, a `}` or a `]` too. A number
 * and a step count by their value, whatever noughts open them. A
 * step's blanks and `+` before it are let by as well: curl 8.19
 * and 8.23 refuse those, and a curl before 8.13 read a step with
 * `strtoul`, which takes them (its source as remembered, not
 * measured). Nothing where the text is no range, which curl
 * refuses. Numbers too long to count with are read at both ends
 * alone.
 */
function rangeAt(
	word: string,
	at: number,
): { range: Each; end: number } | undefined {
	if (/[a-z]/i.test(word[at + 1] ?? "")) {
		const low = word.charCodeAt(at + 1);
		const high = word.charCodeAt(at + 3);
		const shut = /^(?:\]|:\s*\+?(\d+)\])/.exec(word.slice(at + 4));
		if (word[at + 2] !== "-" || !shut) return undefined;
		const step = counted(shut[1] ?? "1");
		if (!steps(low, high, step) || high - low > 25) return undefined;
		return {
			range: stepped(low, high, step, (code) => String.fromCharCode(code)),
			end: at + 3 + shut[0].length,
		};
	}
	const found = /^(\d+)-[ \t]*(\d+)(?::\s*\+?(\d+))?\]/.exec(
		word.slice(at + 1),
	);
	if (!found) return undefined;
	const [all, low = "", high = "", by] = found;
	const end = at + all.length;
	const [first, last, step] = [counted(low), counted(high), counted(by ?? "1")];
	if (Number.isNaN(first) || Number.isNaN(last))
		return { range: { each: [low, high], whole: false }, end };
	if (!steps(first, last, step)) return undefined;
	const width = low.startsWith("0") ? low.length : 0;
	const said = (count: number) => String(count).padStart(width, "0");
	return { range: stepped(first, last, step, said), end };
}

/** What `digits` count to, whatever noughts open them, or no number where they are too many to count with. */
function counted(digits: string): number {
	const value = digits.replace(/^0+(?=\d)/, "");
	return value.length > 15 ? Number.NaN : Number(value);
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
			const found = rangeAt(word, at);
			if (found !== undefined) {
				parts.push(text, found.range);
				text = "";
				at = found.end;
				continue;
			}
		}
		text += char;
	}
	parts.push(text);
	return parts;
}

/** What curl makes of a word, and whether that is all of it. */
interface Spread {
	readonly made: readonly string[];
	readonly whole: boolean;
}

/** The most characters of addresses one word is spread into. */
const MOST_SPREAD_CHARS = 1 << 20;

/**
 * The addresses curl makes of `word`: one for each item of a
 * `{a,b}` list and each step of a `[1-3]` range, a list of one
 * included, so `acme-{prod}` is `acme-prod`. No more than
 * {@link MOST_SPREAD} are made in order; past them each item kept of
 * each list is read beside the others' first, and the last address
 * of all, and what is made isn't whole.
 * Nor is it past {@link MOST_SPREAD_CHARS} characters of addresses,
 * each counted with the parts it was made of, where the making
 * stops: a word of many lists costs its parts for every address,
 * however short. A word curl refuses is read as written.
 */
function spread(word: string): Spread {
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
	const made = new Set<string>();
	let chars = 0;
	// Whether there was room for one more address, which is then kept.
	const kept = (one: string) => {
		if (chars > MOST_SPREAD_CHARS) return false;
		made.add(one);
		chars += one.length + parts.length;
		return true;
	};
	let whole = count <= MOST_SPREAD && lists.every((list) => list.whole);
	const at = lists.map(() => 0);
	for (let n = 0; n < Math.min(count, MOST_SPREAD); n++) {
		if (!kept(said((list, nth) => list.each[at[nth] ?? 0] ?? ""))) {
			whole = false;
			break;
		}
		for (let k = lists.length - 1; k >= 0; k--) {
			at[k] = (at[k] ?? 0) + 1;
			if ((at[k] ?? 0) < (lists[k]?.each.length ?? 0)) break;
			at[k] = 0;
		}
	}
	if (!whole) {
		const beside = lists.flatMap((list, k) =>
			list.each.map((item) => ({ item, k })),
		);
		for (const { item, k } of beside)
			if (
				!kept(said((other, nth) => (nth === k ? item : (other.each[0] ?? ""))))
			)
				break;
		kept(said((list) => list.each.at(-1) ?? ""));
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

/**
 * What a call names that its command as written may not, for whoever
 * looks for a project's name in it: its words as the shell hands
 * them over, so a name quoted in pieces (`acme-"prod"`) is one word;
 * and of curl, the addresses it makes of a list or a range, and each
 * body with its pieces run together (`curlReading`). Until 8
 * December 2026 the command was read as written and curl's
 * addresses beside it, so `--project acme-"prod"` named no project.
 */
function saidBeside(call: Called): string[] {
	if (call.program !== "curl") return [...call.words];
	const { bodies } = curlReading(call.words);
	return [...call.words, ...curlAddresses(call.words), ...bodies];
}

/** A call by its program and the words after it. */
interface Called {
	readonly program: string;
	readonly words: readonly string[];
}

/**
 * The production projects `command` names, or its `calls` do beside
 * it (`saidBeside`), read as a server reads them (`namedProjects`).
 * The command is read once more with each quote, backslash and
 * line it carries on over taken out, for a name quoted in pieces
 * where no call is read: inside the words handed to a shell
 * (`sh -c 'gcloud ... acme-"prod"'`), a heredoc or an `eval`.
 * A caller that makes a server's readings itself and refuses on
 * what is found, as a room's ask does, says `asWritten`: each
 * reading it hands over is read as it stands, with curl's addresses
 * beside it and nothing more, since a reading of a reading names a
 * project no server would and turns away work that names none.
 */
export function namedBy(
	command: string,
	calls: readonly Called[],
	judgement: {
		readonly projects: Parameters<typeof namedProjects>[1];
		readonly asWritten?: boolean;
	},
): string[] {
	if (!judgement.asWritten) {
		const bare = command.replace(/\\\n/g, "").replace(/["'\\]/g, "");
		const said = [command, bare, ...calls.flatMap(saidBeside)];
		return namedProjects(said.join("\n"), judgement.projects);
	}
	const spread = calls.flatMap((call) =>
		call.program === "curl" ? curlAddresses(call.words) : [],
	);
	return namedAsWritten([command, ...spread].join("\n"), judgement.projects);
}

/** Whether a word made by curl is an address, or an option holding one. */
const isAddress = (word: string) =>
	URL_WORD.test(word.replace(/^--[a-z-]+=/, ""));

/**
 * The words of a call that curl makes more addresses of than are
 * read here, so what the call does at the rest can't be said: each
 * that makes an address among those read, and each curl takes for an
 * address whatever it makes.
 * `--globoff` isn't looked for here either: a word after it, or one
 * the shell makes, may take it back, and which does isn't read here.
 */
export function curlOverSpread(words: readonly string[]): string[] {
	const urls = new Set(curlReading(words).urls);
	return words.filter((word) => {
		if (!/[{[]/.test(word)) return false;
		const { made, whole } = spread(word);
		return !whole && (urls.has(word) || made.some(isAddress));
	});
}

/**
 * What curl is told to expand that holds a `{{`: the value of each
 * address, and the name of each other option without its `expand-`.
 * curl puts a variable there, or nothing, so the word sent isn't
 * the one read. Which of the two a value is, the option holding it
 * says and never its spelling: an address may open as an option does.
 */
export function curlFilled(words: readonly string[]): Filled {
	return curlReading(words).filled;
}

/**
 * Whether a second request may ride behind one of a curl call's: a
 * word of a request's head holds a line's end, a method holds a
 * blank, or the call says a body's length or coding for curl, each
 * as written or as the shell may fill it in (`curlReading`).
 */
export function curlSplits(words: readonly string[]): boolean {
	return curlReading(words).splits;
}

/**
 * The first word of a curl call that isn't read for sure, as
 * `curlReading` says it, or nothing where each is.
 */
export function curlUnread(words: readonly string[]): string | undefined {
	return curlReading(words).unread;
}

/**
 * What a curl call does that leaves it not read for sure, said after
 * `its command`, or nothing where each word is read: the word the
 * reading stopped at (`curlUnread`) and why it did, or that a word
 * of it makes more addresses than are read (`curlOverSpread`),
 * which is an address and so isn't said.
 */
export function curlUnreadSaid(words: readonly string[]): string | undefined {
	const { unread, why } = curlReading(words);
	if (unread === undefined || why === undefined)
		return curlOverSpread(words).length > 0
			? "has curl make more addresses of one word than are read"
			: undefined;
	const held = unread === "an address" ? unread : `what ${unread} holds`;
	const said: Record<Doubt, string> = {
		unknown: `gives curl a word opening ${unread} that is no option of curl 8.23's`,
		file: `has curl take options or headers from a file (${unread})`,
		filled: `has curl fill ${unread} in from a variable`,
		parted: `gives curl ${unread} with no address before it`,
		line: `gives curl a line's end in ${held}`,
		method: `gives curl a method (${unread}) with a blank in it, or one the shell may fill in, which curl sends as written`,
		length: `gives curl a body's length or coding (${unread}) that isn't curl's own count`,
		made: `gives curl a header (${unread}) the shell may fill in to say a body's length or coding`,
		spread: `gives curl ${unread} or a default the shell makes words of, one of which may open as an option does`,
	};
	return said[why];
}

/**
 * Whether a call isn't read as curl sends it: it has a word of
 * `curlOverSpread`, or a word `curlReading` doesn't read for sure,
 * a value or an option of `curlFilled` among them. A change so
 * unread is held to the gravest it may be, and where it may go to
 * Google's, to reach every production project (`mayBeGoogles`,
 * cloud-above.ts).
 */
export function isCurlUnread(words: readonly string[]): boolean {
	if (curlUnread(words) !== undefined) return true;
	return curlOverSpread(words).length > 0;
}

/** Google's read RPCs that go as a POST, by how a URL ends. */
const HTTP_READ_RPC =
	/(:testIamPermissions|:getIamPolicy|:search[A-Za-z]*|\/entries:list|:getEffectiveOrgPolicy|:getOrgPolicy|:listOrgPolicies|:listAvailableOrgPolicyConstraints|\/(?:findings|assets):group)$/;

/**
 * A curl read: each transfer of the call, read for sure
 * (`curlReading`), sends no method but GET or HEAD, and no body
 * unless `-G` makes it a query, but for a form or a file to send,
 * which `-G` leaves a POST or a PUT. A transfer that POSTs no more
 * than a read RPC's body reads too, where every word curl takes for
 * an address of it is one.
 */
export function isCurlRead(words: readonly string[]): boolean {
	const { transfers, unread } = curlReading(words);
	// An override makes a call more than it was sent as, never less,
	// and an address curl makes of a list may hold one.
	const over = overridden([...words, ...curlAddresses(words)]);
	const reads = ({ sent, urls }: (typeof transfers)[number]) =>
		[sent, over ?? sent].every((verb) => {
			if (/^(GET|HEAD)$/i.test(verb)) return true;
			return /^POST$/i.test(verb) && readRpc(urls.flatMap(eachMade));
		});
	return unread === undefined && transfers.every(reads);
}

/**
 * The host of a word curl makes addresses of, as it is written past
 * its scheme and any name to sign in by, each `%XX` read as
 * curl reads it there; or nothing where a list or a range stands
 * before the host's end, so the host may be any.
 */
export function hostWritten(word: string): string | undefined {
	const made = "\u0000";
	const written = (partsOf(word) ?? [word])
		.map((part) => (typeof part === "string" ? part : made))
		.join("");
	const before =
		/^(?:[a-z][a-z0-9+.-]*:\/{1,3})?([^/?#]*)/i.exec(written)?.[1] ?? "";
	if (before.includes(made)) return undefined;
	return unescaped(before.slice(before.lastIndexOf("@") + 1));
}

/**
 * Each address curl makes of a URL of its own. Where more are made
 * than are read, one that is no read stands for the rest.
 */
function eachMade(url: string): readonly string[] {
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
