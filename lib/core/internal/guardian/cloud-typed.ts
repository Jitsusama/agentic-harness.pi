/**
 * Whether a line the person typed is their yes to a delete in a
 * production cloud project, so the guard doesn't ask them again for
 * what they already said (Joel, 8 December: work he asked for is
 * never held for a second word).
 *
 * A wrong yes is the cost here, a missed one only today's panel, so
 * the reading is narrow on purpose. The command is one plain call
 * and nothing else; the call is a delete whose every option this
 * file knows; and for each thing it deletes, the newest message the
 * person typed that names it holds no word of doubt anywhere, and
 * the sentence naming it is an order and nothing more: a word to
 * delete, then the things by name with their kind, then at most
 * where they are, in the command's own places. A sentence with any
 * other word in it ("delete the old logs and restart cp-1", "remove
 * cp-1 from the load balancer", "delete the cp-1 instance template")
 * orders nothing, and a newer message that stops, wherever its stop
 * stands, shuts every order before it.
 */

/** A line the person typed, and when. */
export interface TypedLine {
	readonly text: string;
	readonly at: number;
}

/**
 * The line a delete goes ahead on with the sentences that order it,
 * or what no line of theirs said.
 */
export type TypedYes =
	| { readonly line: string; readonly orders: readonly string[] }
	| { readonly lacking: string };

/** How long a typed line stands, as a typed act's does. */
export const TYPED_STANDS_MS = 12 * 60 * 60 * 1000;

/** The programs whose delete a typed line is read for. */
const PROGRAMS = new Set(["gcloud", "kubectl", "helm", "gsutil"]);

/** A word a shell hands on as written: no quote, glob or expansion. */
const PLAIN = /^[\w@%+=:,./-]+$/;

/** Options that say where: a place the line names is one of their values. */
const WHERE = new Set([
	"--project",
	"--zone",
	"--region",
	"--location",
	"--namespace",
	"-n",
	"--context",
	"--kube-context",
]);

/** Options that name what holds the thing: their value is typed too. */
const PARENT = new Set([
	"--cluster",
	"--instance",
	"--service",
	"--database",
	"--dataset",
	"--network",
	"--router",
]);

/** Options that take no value and widen no delete. */
const BARE = new Set([
	"--quiet",
	"-q",
	"--async",
	"--wait",
	"--now",
	"--ignore-not-found",
	"--recursive",
	"-r",
	"-R",
	"-m",
]);

/** kubectl's short names, each with the kind it stands for. */
const KINDS: Readonly<Record<string, string>> = {
	ns: "namespace",
	po: "pod",
	deploy: "deployment",
	svc: "service",
	sts: "statefulset",
	ds: "daemonset",
	cm: "configmap",
	pvc: "persistentvolumeclaim",
	pv: "persistentvolume",
	ing: "ingress",
	sa: "serviceaccount",
	cj: "cronjob",
	hpa: "horizontalpodautoscaler",
	rs: "replicaset",
	no: "node",
	crd: "customresourcedefinition",
};

/** The gcloud product a kind is taken to be of when none is typed. */
const HOME: Readonly<Record<string, string>> = {
	instances: "compute",
	disks: "compute",
	snapshots: "compute",
	images: "compute",
	networks: "compute",
	addresses: "compute",
	routers: "compute",
	clusters: "container",
};

/** Other words a gcloud product goes by. */
const ALSO: Readonly<Record<string, readonly string[]>> = {
	container: ["gke", "kubernetes"],
	sql: ["cloudsql"],
	compute: ["gce"],
};

/** Words that order a delete. */
const DELETES = new Set([
	"delete",
	"remove",
	"destroy",
	"drop",
	"uninstall",
	"rm",
	"purge",
	"prune",
	"wipe",
	"nuke",
]);

/** Words that may stand before the order. */
const OPENS = new Set([
	"please",
	"pls",
	"kindly",
	"go",
	"ahead",
	"and",
	"then",
	"now",
	"so",
	"ok",
	"okay",
	"yes",
	"sure",
	"right",
	"just",
	"also",
]);

/** Words that, before "you", make the order a request. */
const ASKED = new Set(["can", "could", "would"]);

/** An asking word with the "you" it asks, which is no doubt by itself. */
const ASKED_YOU = new RegExp(`\\b(?:${[...ASKED].join("|")})\\s+you\\b`, "g");

/** Words that may stand before a thing's name or its kind. */
const ARTICLES = new Set([
	"the",
	"that",
	"this",
	"those",
	"these",
	"both",
	"my",
	"our",
]);

/** Words that join one thing to the next. */
const JOINS = new Set(["and", "plus"]);

/** Words that open where the things are. */
const PLACED = new Set(["in", "from", "on", "under", "of", "within", "inside"]);

/** The kinds of place a line may say beside a place's name. */
const PLACES = new Set([
	"project",
	"zone",
	"region",
	"location",
	"namespace",
	"ns",
	"context",
	"cluster",
	"instance",
	"service",
	"database",
	"dataset",
	"network",
	"router",
]);

/** Words that may close an order. */
const CLOSES = new Set([
	"now",
	"please",
	"pls",
	"too",
	"thanks",
	"thx",
	"today",
	"immediately",
	"asap",
]);

/**
 * Words that stop every order typed before the message they stand
 * in, wherever in it they stand.
 */
const SHUTS = new Set([
	"stop",
	"wait",
	"hold",
	"cancel",
	"abort",
	"pause",
	"halt",
	"not",
	"no",
	"never",
	"dont",
	"cannot",
	"leave",
	"keep",
	"actually",
	"undo",
	"nevermind",
	"nvm",
	"forget",
	"disregard",
	"ignore",
	"changed",
	"mind",
	"mistake",
	"wrong",
	"oops",
	"sorry",
	"back",
	"off",
]);

/**
 * Words that make a whole message no order, wherever they stand: a
 * condition, a time, a doubt, a choice, another doer, a report of
 * what someone or something else said.
 */
const DOUBTS = new Set([
	...SHUTS,
	...ASKED,
	"if",
	"unless",
	"until",
	"till",
	"when",
	"whenever",
	"once",
	"after",
	"before",
	"while",
	"whether",
	"nor",
	"neither",
	"without",
	"but",
	"however",
	"though",
	"although",
	"except",
	"instead",
	"rather",
	"or",
	"either",
	"maybe",
	"perhaps",
	"possibly",
	"probably",
	"might",
	"may",
	"should",
	"shall",
	"spare",
	"skip",
	"avoid",
	"later",
	"tomorrow",
	"eventually",
	"soon",
	"myself",
	"i",
	"we",
	"he",
	"she",
	"they",
	"someone",
	"says",
	"said",
	"say",
	"saying",
	"told",
	"tells",
	"asked",
	"suggests",
	"suggested",
	"example",
	"etc",
	"like",
	"safer",
	"think",
	"wonder",
	"consider",
	"how",
	"why",
	"what",
	"which",
	"who",
]);

/** Words no thing is taken to be named by: the reading's own. */
const NO_NAME = new Set([
	...DELETES,
	...OPENS,
	...ARTICLES,
	...JOINS,
	...PLACED,
	...PLACES,
	...CLOSES,
	...DOUBTS,
	"you",
	"a",
	"an",
	"old",
	"new",
	"all",
	"it",
	"for",
]);

/** What a delete names, and the kinds of thing it says they are. */
interface Delete {
	readonly names: readonly string[];
	/** What holds them, named by an option: typed too, as where. */
	readonly parents: readonly string[];
	/** Where it runs, by its options: a place typed is one of these. */
	readonly wheres: readonly string[];
	/** Each name's kind as the words that say it; empty with no kind. */
	readonly kinds: readonly (readonly string[])[];
	/** The words that say its product, and whether one must be typed. */
	readonly products: readonly string[];
	readonly product: boolean;
}

/** The words of a call past its options, or which option isn't read. */
function positionals(
	words: readonly string[],
): { plain: string[]; parents: string[]; wheres: string[] } | string {
	const plain: string[] = [];
	const parents: string[] = [];
	const wheres: string[] = [];
	for (let at = 0; at < words.length; at += 1) {
		const word = words[at] ?? "";
		if (!word.startsWith("-")) {
			plain.push(word);
			continue;
		}
		const cut = word.indexOf("=");
		const flag = cut < 0 ? word : word.slice(0, cut);
		const joined = cut < 0 ? undefined : word.slice(cut + 1);
		if (BARE.has(flag)) {
			if (joined === undefined || /^(?:true|false)$/.test(joined)) continue;
			return `the option ${flag} is given a value this guard doesn't read`;
		}
		if (!WHERE.has(flag) && !PARENT.has(flag) && flag !== "--format")
			return `the option ${flag} isn't one a typed line is read for`;
		const value = joined ?? words[at + 1];
		if (joined === undefined) at += 1;
		if (value === undefined || value === "" || value.startsWith("-"))
			return `the option ${flag} has no value`;
		if (PARENT.has(flag)) parents.push(value);
		if (WHERE.has(flag)) wheres.push(value);
	}
	return { plain, parents, wheres };
}

/** The words that say `kind`: itself, singular, and kubectl's long name. */
function kindWords(kind: string): string[] {
	const base = kind.toLowerCase().split(".")[0] ?? "";
	const forms = new Set([
		base,
		base.replace(/s$/, ""),
		base.replace(/es$/, ""),
	]);
	if (base.endsWith("ies")) forms.add(`${base.slice(0, -3)}y`);
	for (const form of [...forms]) {
		const long = KINDS[form];
		if (long) forms.add(long);
		for (const [brief, full] of Object.entries(KINDS))
			if (full === form) forms.add(brief);
	}
	return [...forms].filter((form) => form.length >= 2);
}

const NOT_A_DELETE = "it isn't a delete a typed line is read for";

/** What `program`'s call deletes, or why no typed line is read for it. */
function deleteOf(program: string, words: readonly string[]): Delete | string {
	const read = positionals(words);
	if (typeof read === "string") return read;
	const { plain, parents, wheres } = read;
	const named = (
		names: string[],
		kinds: string[][],
		products: string[] = [],
		product = false,
	): Delete | string => {
		if (names.length === 0) return "it names nothing to delete";
		if (kinds.some((forms) => forms.length === 0)) return NOT_A_DELETE;
		const each = kinds.length === 1 ? names.map(() => kinds[0] ?? []) : kinds;
		return { names, parents, wheres, kinds: each, products, product };
	};
	if (program === "gcloud") {
		const verb = plain.findIndex((word) => word === "delete" || word === "rm");
		if (verb < 1) return NOT_A_DELETE;
		const groups = plain.slice(0, verb);
		if (!groups.every((group) => /^[a-z][a-z0-9-]*$/.test(group)))
			return NOT_A_DELETE;
		const names = plain.slice(verb + 1);
		if (plain[verb] === "rm")
			return groups[0] === "storage" ? named(names, []) : NOT_A_DELETE;
		const kind = groups.at(-1) ?? "";
		const forms = kindWords(kind);
		const of = groups[0] ?? "";
		if (of === "compute" && kind === "instances") forms.push("vm");
		const products = [...groups.slice(0, -1), ...(ALSO[of] ?? [])];
		// A kind several products have is its home product's unless
		// the line says the product: "instance db-1" is no sql instance.
		const home = HOME[kind];
		return named(names, [forms], products, home !== undefined && home !== of);
	}
	if (program === "kubectl") {
		if (plain[0] !== "delete") return NOT_A_DELETE;
		const rest = plain.slice(1);
		if (rest.some((word) => word.includes(","))) return NOT_A_DELETE;
		if (rest.length > 0 && rest.every((word) => /^[^/]+\/[^/]+$/.test(word))) {
			const pairs = rest.map((word) => word.split("/"));
			return named(
				pairs.map((pair) => pair[1] ?? ""),
				pairs.map((pair) => kindWords(pair[0] ?? "")),
			);
		}
		if (rest.some((word) => word.includes("/"))) return NOT_A_DELETE;
		return named(rest.slice(1), [kindWords(rest[0] ?? "")]);
	}
	if (program === "helm") {
		if (!/^(?:uninstall|delete|del|un)$/.test(plain[0] ?? ""))
			return NOT_A_DELETE;
		return named(plain.slice(1), [["helm", "release", "chart"]]);
	}
	// gsutil, the one program left.
	if (!/^(?:rm|rb)$/.test(plain[0] ?? "")) return NOT_A_DELETE;
	return named(plain.slice(1), []);
}

/** A typed word without the marks around it, as a name is written. */
function bare(word: string): string {
	return word.replace(/^["'`([{<*]+/, "").replace(/["'`)\]}>*,.;:!?]+$/, "");
}

/** What of `text` is the person's own: no fenced block, no quoted line. */
function own(text: string): string {
	return text
		.replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, "\n\n")
		.split("\n")
		.filter((line) => !line.trimStart().startsWith(">"))
		.join("\n");
}

/**
 * The sentences of a person's own text, in order. A line break
 * inside a paragraph ends none, so an order can't be cut from the
 * words on the line above it.
 */
function sentences(text: string): string[] {
	return text
		.split(/\n\s*\n/)
		.flatMap((paragraph) =>
			paragraph.replace(/\s*\n\s*/g, " ").split(/(?<=[.!?;])\s+/),
		)
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence !== "");
}

/** The words of `text`, lowered: "don't" as "not", "I'll" as "i". */
function wordsOf(text: string): string[] {
	const lower = text.toLowerCase().replace(/\u2019/g, "'");
	return (lower.match(/[a-z][a-z']*/g) ?? []).map((word) =>
		/n't$/.test(word) ? "not" : word.replace(/'.*$/, ""),
	);
}

/** A stop said in two words, the first of which a thing may be named. */
const STRUCK = /\b(?:scratch|strike)\s+(?:that|it|this)\b/i;

/** Whether `text` stops what was typed before it. */
function shuts(text: string): boolean {
	return STRUCK.test(text) || wordsOf(text).some((word) => SHUTS.has(word));
}

/**
 * Whether `text` holds a word or mark of doubt anywhere past the
 * words of `named`, the command's own names: a message that does is
 * no order in any of its sentences.
 */
function doubted(text: string, named: ReadonlySet<string>): boolean {
	// A list is choices; quotes, brackets and a colon report others' words.
	if (/^\s*(?:\d+[.)]|[-*+\u2022])\s/m.test(text)) return true;
	if (/["\u201c\u201d\u2018\u00ab\u00bb()[\]{}<>]/.test(text)) return true;
	if (/(?<![A-Za-z])['\u2019]|['\u2019](?![A-Za-z])/.test(text)) return true;
	if (/:(?=\s|$)/.test(text) || /\b(?:e\.g|i\.e)\b/i.test(text)) return true;
	if (STRUCK.test(text)) return true;
	const rest = text
		.split(/\s+/)
		.filter((word) => !named.has(bare(word)))
		.join(" ")
		.toLowerCase()
		.replace(ASKED_YOU, " ");
	return wordsOf(rest).some((word) => DOUBTS.has(word));
}

/** The names a text's words may say: each word, and a `kind/name`'s halves. */
function said(text: string): Set<string> {
	const words = text.split(/\s+/).map(bare);
	const halves = words
		.filter((word) => !word.includes("://"))
		.flatMap((word) => word.split("/"));
	return new Set([...words, ...halves]);
}

/** Whether `text`, a word or two, is one of `forms`, singular or plural. */
function isKind(text: string, forms: readonly string[]): boolean {
	return forms.some((form) => {
		const words = form
			.replace(/[^a-z0-9-]/g, (mark) => `\\${mark}`)
			.replace(/-/g, "[- ]?");
		return new RegExp(`^${words}(?:e?s)?$`).test(text);
	});
}

/** What a sentence orders deleted, and where it says they are. */
interface Order {
	readonly names: readonly string[];
	readonly places: readonly string[];
}

/**
 * What `sentence` orders of `deletes`, where it is an order and
 * nothing more: openers, a word to delete, the things by name with
 * their kind, then where they are and a closing word. Any other
 * word makes it no order; so does a question that isn't "can you".
 */
function ordered(sentence: string, deletes: Delete): Order | undefined {
	const raw = sentence
		.split(/\s+/)
		.map((word) => word.replace(/[,.!?;]+$/, "").replace(/^`([^`]+)`$/, "$1"));
	if (!raw.every((word) => PLAIN.test(word) && !word.includes(",")))
		return undefined;
	const low = raw.map((word) => word.toLowerCase());
	const asked = ASKED.has(low[0] ?? "") && low[1] === "you";
	if (sentence.includes("?") && !(asked && /^[^?]*\?$/.test(sentence)))
		return undefined;
	let at = asked ? 2 : 0;
	while (OPENS.has(low[at] ?? "")) at += 1;
	if (!DELETES.has(low[at] ?? "")) return undefined;
	at += 1;
	const names: string[] = [];
	const key = (forms: readonly string[]): string => forms.join("|");
	const kinds = [...new Map(deletes.kinds.map((forms) => [key(forms), forms]))];
	// Each name's kind is said: before it, carried along a list, or
	// straight after it ("the cp-1 instance").
	let last: string | undefined;
	let awaiting: string[] = [];
	let product = !deletes.product;
	for (; at < raw.length; at += 1) {
		const word = raw[at] ?? "";
		const lower = low[at] ?? "";
		if (ARTICLES.has(lower) || JOINS.has(lower)) continue;
		if (deletes.products.includes(lower)) {
			product = true;
			continue;
		}
		const pair = `${lower} ${low[at + 1] ?? ""}`;
		const two = kinds.find(([, forms]) => isKind(pair, forms));
		const kind = two ?? kinds.find(([, forms]) => isKind(lower, forms));
		if (kind) {
			if (awaiting.some((awaited) => awaited !== kind[0])) return undefined;
			awaiting = [];
			last = kind[0];
			if (two) at += 1;
			continue;
		}
		const halves = word.split("/");
		const whole = deletes.names.indexOf(word);
		const index =
			whole >= 0 || halves.length !== 2
				? whole
				: deletes.names.indexOf(halves[1] ?? "");
		if (index < 0) break;
		const forms = deletes.kinds[index] ?? [];
		if (whole < 0) {
			if (!isKind((halves[0] ?? "").toLowerCase(), forms)) return undefined;
		} else if (deletes.kinds.length > 0 && last !== key(forms))
			awaiting.push(key(forms));
		names.push(deletes.names[index] ?? "");
	}
	if (names.length === 0 || awaiting.length > 0 || !product) return undefined;
	const allowed = [...deletes.wheres, ...deletes.parents];
	const places: string[] = [];
	while (at < raw.length) {
		if (CLOSES.has(low[at] ?? "")) {
			at += 1;
			continue;
		}
		if (!PLACED.has(low[at] ?? "")) return undefined;
		at += 1;
		while (ARTICLES.has(low[at] ?? "")) at += 1;
		if (PLACES.has(low[at] ?? "") && !allowed.includes(raw[at] ?? "")) at += 1;
		const place = raw[at] ?? "";
		if (!allowed.includes(place)) return undefined;
		places.push(place);
		at += 1;
		if (PLACES.has(low[at] ?? "")) at += 1;
	}
	return { names, places };
}

/**
 * The line of `lines` that is the person's yes to `command`, whose one
 * grave call is `grave`, at `now`, with the sentences that order it;
 * or what is lacking for one, said so the agent can tell the person's
 * steward what wasn't typed. `lines` come in the order they were
 * typed, which is the order they are read in, newest first: a clock
 * that stepped back hides no newer stop.
 */
export function typedYes(
	command: string,
	grave: readonly string[],
	lines: readonly TypedLine[],
	now: number,
): TypedYes {
	const notPlain = { lacking: "it isn't one plain call and nothing else" };
	const words = command.trim().split(/ +/);
	// Plain words alone, the first a program's own name, are what the
	// shell runs as written: the words judged below are the words run.
	if (
		grave.length !== 1 ||
		!PROGRAMS.has(words[0] ?? "") ||
		!words.every((word) => PLAIN.test(word)) ||
		grave[0] !== words.join(" ")
	)
		return notPlain;
	const deletes = deleteOf(words[0] ?? "", words.slice(1));
	if (typeof deletes === "string") return { lacking: deletes };
	const all = [...deletes.names, ...deletes.parents];
	const unnamed = all.find(
		(name) =>
			NO_NAME.has(name.toLowerCase()) ||
			deletes.products.includes(name.toLowerCase()) ||
			deletes.kinds.some((forms) => isKind(name.toLowerCase(), forms)),
	);
	if (unnamed !== undefined)
		return { lacking: `"${unnamed}" is no name a typed line is read for` };
	const needed = new Set(all);
	const given = new Set([...all, ...deletes.wheres]);
	const orders: string[] = [];
	let line: string | undefined;
	const standing = lines.filter(
		(typed) => typed.at > now - TYPED_STANDS_MS && typed.at <= now,
	);
	for (const typed of [...standing].reverse()) {
		const text = own(typed.text);
		const names = said(text);
		const here = [...needed].filter((name) => names.has(name));
		if (here.length === 0) {
			if (shuts(text)) break;
			continue;
		}
		const unplain = {
			lacking: `the newest line that names ${here[0]} doesn't plainly say to delete it`,
		};
		if (doubted(text, given)) return unplain;
		for (const sentence of sentences(text).reverse()) {
			const its = said(sentence);
			const named = [...needed].filter((name) => its.has(name));
			const order = ordered(sentence, deletes);
			if (sentence.includes("?") && !order) return unplain;
			if (named.length === 0) continue;
			const plainly = named.every((name) =>
				deletes.names.includes(name)
					? order?.names.includes(name) === true
					: order?.places.includes(name) === true,
			);
			if (!plainly) return unplain;
			for (const name of named) needed.delete(name);
			orders.unshift(sentence);
			line ??= typed.text;
		}
		if (needed.size === 0) break;
	}
	const missing = [...needed][0];
	if (missing !== undefined || line === undefined)
		return {
			lacking: `no line the person typed here says to delete ${missing} by name`,
		};
	return { line, orders };
}
