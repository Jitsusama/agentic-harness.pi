/**
 * Whether a line the person typed is their yes to a delete in a
 * production cloud project, so the guard doesn't ask them again for
 * what they already said (Joel, 8 December: work he asked for is
 * never held for a second word).
 *
 * A wrong yes is the cost here, a missed one only today's panel, so
 * the reading is narrow on purpose. The command is one plain call
 * and nothing else; the call is a delete whose every option this
 * file knows; and the last messages the person typed are orders to
 * delete these things and nothing more, in every sentence: a word
 * to delete, then the things by name with their kind, then at most
 * where they are, in the command's own places by their own kind. A
 * sentence with any other word in it ("delete the old logs and
 * restart cp-1", "remove cp-1 from the load balancer", "check with
 * me first") makes its whole message no order, and no message typed
 * before one that is no order is read: what the person said last is
 * what stands. A line typed before is read on only where the newer
 * one says it adds to it, and a line typed in the same breath as
 * the order, a condition on a line of its own, takes it back. This
 * reads words it knows and nothing by a list of
 * words to fear, so a way of taking an order back that nobody
 * thought of still takes it back.
 */

/** A line the person typed, when, and the command it has run. */
export interface TypedLine {
	readonly text: string;
	readonly at: number;
	readonly ran?: string;
	/** Whether a panel's answer spent it, not an order read in it. */
	readonly answered?: boolean;
}

/**
 * The line a delete goes ahead on with the sentences that order it
 * and when each line of them was typed, or what no line said.
 */
export type TypedYes =
	| {
			readonly line: string;
			readonly orders: readonly string[];
			readonly ats: readonly number[];
	  }
	| { readonly lacking: string };

/** How long a typed line stands, as a typed act's does. */
export const TYPED_STANDS_MS = 12 * 60 * 60 * 1000;

/**
 * How close two lines are typed to be one breath: "if the tests
 * pass", Enter, "then delete cp-1" is one thought on two lines.
 * Short, so a question the agent answered isn't read as one with
 * the order typed after its answer.
 */
export const TYPED_BREATH_MS = 30 * 1000;

/** The programs whose delete a typed line is read for. */
const PROGRAMS = new Set(["gcloud", "kubectl", "helm", "gsutil"]);

/** A word a shell hands on as written: no quote, glob or expansion. */
const PLAIN = /^[\w@%+=:,./-]+$/;

/**
 * Options that say where a thing is or what holds it, each with the
 * words a line may say its value's kind by: "the prod namespace"
 * is no word for `--context prod`.
 */
const PLACE: Readonly<Record<string, readonly string[]>> = {
	"--project": ["project"],
	"--zone": ["zone"],
	"--region": ["region"],
	"--location": ["location", "region", "zone"],
	"--namespace": ["namespace", "ns"],
	"-n": ["namespace", "ns"],
	"--context": ["context", "cluster"],
	"--kube-context": ["context", "cluster"],
	"--cluster": ["cluster"],
	"--instance": ["instance"],
	"--service": ["service"],
	"--database": ["database", "db"],
	"--dataset": ["dataset"],
	"--network": ["network"],
	"--router": ["router"],
};

/**
 * Places a line may name with no kind beside: the rest say theirs.
 * No namespace is here: "in staging" is where the person thinks the
 * thing is, and a namespace of that name in production isn't it.
 */
const UNKINDED = new Set(["--project", "--zone", "--region", "--location"]);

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

/**
 * Options that take no value and widen no delete. None that reaches
 * under a name is here: "rm gs://b/reports" names one object, and
 * `-r` would take all that lies beneath it.
 */
const BARE = new Set([
	"--quiet",
	"-q",
	"--async",
	"--wait",
	"--now",
	"--ignore-not-found",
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

/**
 * The gcloud product a kind is taken to be of when none is typed.
 * A kind not here is typed with its product, or with one of GCLOUD.
 */
const HOME: Readonly<Record<string, string>> = {
	instances: "compute",
	disks: "compute",
	snapshots: "compute",
	images: "compute",
	networks: "compute",
	addresses: "compute",
	routers: "compute",
	"firewall-rules": "compute",
	"instance-templates": "compute",
	clusters: "container",
	"node-pools": "container",
	buckets: "storage",
};

/** Words that say a thing is gcloud's, whatever its product. */
const GCLOUD = ["gcloud", "gcp", "google"];

/** Words that say a thing is Kubernetes's. */
const KUBE = ["kubernetes", "k8s", "kube", "kubectl"];

/**
 * Kinds gcloud has as well, by their first word: a Kubernetes one is
 * typed with a word of KUBE, as "secret db-pass" may be either's.
 */
const SHARED = new Set(["secret", "service", "job"]);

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
	"nuke",
]);

/** Openers and a closer that say a line adds to the one before. */
const ADDS = new Set(["and", "also", "too"]);

/** Openers an "and" after them joins to the order, adding nothing. */
const LEADS_ON = new Set(["go", "ahead"]);

/** gcloud's release tracks, which stand before a product and are none. */
const TRACKS = new Set(["alpha", "beta", "preview"]);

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
const ASKED = new Set(["can", "could"]);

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
const PLACES = new Set(Object.values(PLACE).flat());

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

/** Words no thing is taken to be named by: the reading's own. */
const NO_NAME = new Set([
	...DELETES,
	...OPENS,
	...ASKED,
	...ARTICLES,
	...JOINS,
	...PLACED,
	...PLACES,
	...CLOSES,
	"you",
	"a",
	"an",
	"old",
	"new",
	"all",
	"it",
	"them",
	"for",
	"no",
	"not",
]);

/** A place a delete's option gives: its value and how a line says it. */
interface Place {
	readonly value: string;
	readonly kinds: readonly string[];
	/** Whether a line may name it with no kind beside. */
	readonly bare: boolean;
}

/** What a delete names, and the kinds of thing it says they are. */
interface Delete {
	readonly names: readonly string[];
	/** What holds them, named by an option: typed too, as where. */
	readonly parents: readonly string[];
	/** Where it runs and what holds its things, by its options. */
	readonly places: readonly Place[];
	/** Each name's kind as the words that say it; empty with no kind. */
	readonly kinds: readonly (readonly string[])[];
	/** The words that say its product, and whether one must be typed. */
	readonly products: readonly string[];
	readonly product: boolean;
}

/** The words of a call past its options, or which option isn't read. */
function positionals(
	words: readonly string[],
): { plain: string[]; parents: string[]; places: Place[] } | string {
	const plain: string[] = [];
	const parents: string[] = [];
	const places: Place[] = [];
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
		const kinds = Object.hasOwn(PLACE, flag) ? PLACE[flag] : undefined;
		if (kinds === undefined && flag !== "--format")
			return `the option ${flag} isn't one a typed line is read for`;
		const value = joined ?? words[at + 1];
		if (joined === undefined) at += 1;
		if (value === undefined || value === "" || value.startsWith("-"))
			return `the option ${flag} has no value`;
		if (kinds === undefined) continue;
		// One place of a kind: of two, the program takes the one it likes
		// and a line that names the other would be read as naming both.
		if (places.some((place) => place.kinds.join() === kinds.join()))
			return `the option ${flag} gives a second ${kinds[0]}`;
		if (PARENT.has(flag)) parents.push(value);
		places.push({ value, kinds, bare: UNKINDED.has(flag) });
	}
	return { plain, parents, places };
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
	// "no" is kubectl's short for a node and the person's word for no.
	return [...forms].filter((form) => form.length >= 2 && form !== "no");
}

const NOT_A_DELETE = "it isn't a delete a typed line is read for";

/** What `program`'s call deletes, or why no typed line is read for it. */
function deleteOf(program: string, words: readonly string[]): Delete | string {
	const read = positionals(words);
	if (typeof read === "string") return read;
	const { plain, parents, places } = read;
	const named = (
		names: string[],
		kinds: string[][],
		products: string[] = [],
		product = false,
	): Delete | string => {
		if (names.length === 0) return "it names nothing to delete";
		if (kinds.some((forms) => forms.length === 0)) return NOT_A_DELETE;
		const each = kinds.length === 1 ? names.map(() => kinds[0] ?? []) : kinds;
		return { names, parents, places, kinds: each, products, product };
	};
	if (program === "gcloud") {
		const verb = plain.findIndex((word) => word === "delete" || word === "rm");
		if (verb < 1) return NOT_A_DELETE;
		const groups = plain.slice(TRACKS.has(plain[0] ?? "") ? 1 : 0, verb);
		if (!groups.every((group) => /^[a-z][a-z0-9-]*$/.test(group)))
			return NOT_A_DELETE;
		const names = plain.slice(verb + 1);
		if (plain[verb] === "rm")
			return groups[0] === "storage" ? named(names, []) : NOT_A_DELETE;
		const kind = groups.at(-1) ?? "";
		const forms = kindWords(kind);
		const of = groups[0] ?? "";
		if (of === "compute" && kind === "instances") forms.push("vm");
		// A kind is its home product's unless the line says the product:
		// "instance db-1" is no sql instance, "secret db-pass" no word
		// for Secret Manager's until "gcp" or the like stands beside it.
		const home = Object.hasOwn(HOME, kind) ? HOME[kind] : undefined;
		const own = [...groups.slice(0, -1), ...(ALSO[of] ?? [])];
		const products = home === undefined ? [...own, ...GCLOUD] : own;
		return named(names, [forms], products, home !== of);
	}
	if (program === "kubectl") {
		if (plain[0] !== "delete") return NOT_A_DELETE;
		const rest = plain.slice(1);
		if (rest.some((word) => word.includes(","))) return NOT_A_DELETE;
		const shared = (kind: string): boolean =>
			kindWords(kind).some((form) => SHARED.has(form));
		if (rest.length > 0 && rest.every((word) => /^[^/]+\/[^/]+$/.test(word))) {
			const pairs = rest.map((word) => word.split("/"));
			return named(
				pairs.map((pair) => pair[1] ?? ""),
				pairs.map((pair) => kindWords(pair[0] ?? "")),
				KUBE,
				pairs.some((pair) => shared(pair[0] ?? "")),
			);
		}
		if (rest.some((word) => word.includes("/"))) return NOT_A_DELETE;
		const kind = rest[0] ?? "";
		return named(rest.slice(1), [kindWords(kind)], KUBE, shared(kind));
	}
	if (program === "helm") {
		if (!/^(?:uninstall|delete|del|un)$/.test(plain[0] ?? ""))
			return NOT_A_DELETE;
		// A chart is what a release is made from, and no release.
		return named(plain.slice(1), [["helm", "release"]]);
	}
	// gsutil, the one program left.
	if (!/^(?:rm|rb)$/.test(plain[0] ?? "")) return NOT_A_DELETE;
	return named(plain.slice(1), []);
}

/**
 * The sentences of a person's text, in order. A line break ends one
 * as a full stop does: every piece must be an order or a courtesy,
 * so the words on the line above an order are read, never dropped.
 */
function sentences(text: string): string[] {
	return text
		.split(/\n|(?<=[.!?;])\s+/)
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence !== "");
}

/** Whether `sentence` is only words that open or close an order. */
function filler(sentence: string): boolean {
	return sentence
		.split(/\s+/)
		.map((word) => word.replace(/[,.!]+$/, "").toLowerCase())
		.every((word) => OPENS.has(word) || CLOSES.has(word));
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
	/** Whether it says it adds to what was typed before it. */
	readonly adds: boolean;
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
	// After "go" or "ahead" an "and" joins that opener to the order
	// and adds nothing: "go ahead and delete cp-2" may be a change of
	// mind as "delete cp-2" may.
	const adds =
		low
			.slice(0, at)
			.some((word, i) =>
				word === "and" ? !LEADS_ON.has(low[i - 1] ?? "") : ADDS.has(word),
			) || ADDS.has(low.at(-1) ?? "");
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
	const kindAt = (from: number) => {
		const pair = `${low[from] ?? ""} ${low[from + 1] ?? ""}`;
		const two = kinds.find(([, forms]) => isKind(pair, forms));
		const one = kinds.find(([, forms]) => isKind(low[from] ?? "", forms));
		return { two, kind: two ?? one };
	};
	const nameAt = (from: number): boolean =>
		deletes.names.some(
			(name) => raw[from] === name || raw[from]?.endsWith(`/${name}`),
		);
	// A word left hanging, "cp-1 and", says more was to come.
	let hanging = false;
	for (; at < raw.length; at += 1) {
		const word = raw[at] ?? "";
		const lower = low[at] ?? "";
		hanging = ARTICLES.has(lower) || JOINS.has(lower);
		if (hanging) continue;
		// A product's word says whose the thing is only before the
		// thing: "the q1 queue tasks" are tasks, and no queue.
		const whose =
			deletes.products.includes(low[at + 1] ?? "") ||
			kindAt(at + 1).kind !== undefined ||
			nameAt(at + 1);
		if (deletes.products.includes(lower) && whose) {
			product = true;
			continue;
		}
		const { two, kind } = kindAt(at);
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
	if (names.length === 0 || awaiting.length > 0 || !product || hanging)
		return undefined;
	const values = deletes.places.map((place) => place.value);
	const places: string[] = [];
	while (at < raw.length) {
		if (CLOSES.has(low[at] ?? "")) {
			at += 1;
			continue;
		}
		if (!PLACED.has(low[at] ?? "")) return undefined;
		at += 1;
		while (ARTICLES.has(low[at] ?? "")) at += 1;
		// The kind said beside a place, before it or after, is the kind
		// of the option that gives it; some places are said with none.
		let kind: string | undefined;
		if (PLACES.has(low[at] ?? "") && !values.includes(raw[at] ?? "")) {
			kind = low[at];
			at += 1;
		}
		const place = raw[at] ?? "";
		at += 1;
		if (kind === undefined && PLACES.has(low[at] ?? "")) {
			kind = low[at];
			at += 1;
		}
		const said = kind;
		const its = deletes.places.some(
			(one) =>
				one.value === place &&
				(said === undefined ? one.bare : one.kinds.includes(said)),
		);
		if (!its) return undefined;
		places.push(place);
	}
	return { names, places, adds };
}

/** What each sentence of `text` orders: null for a courtesy. */
function reading(
	text: string,
	deletes: Delete,
): { said: string[]; read: (Order | null | undefined)[] } {
	const said = sentences(text);
	const read = said.map((sentence) =>
		filler(sentence) ? null : ordered(sentence, deletes),
	);
	return { said, read };
}

/**
 * Whether a line typed in one breath with `standing[oldest]`, the
 * oldest line an order was read in, is something other than an order
 * for these things: a condition typed on a line of its own. A line
 * an order was already read in and run on ends the breath.
 */
function breathTakesBack(
	standing: readonly TypedLine[],
	oldest: number,
	deletes: Delete,
): boolean {
	for (let at = oldest - 1; at >= 0; at -= 1) {
		const typed = standing[at];
		const after = standing[at + 1];
		if (!typed || !after || after.at - typed.at > TYPED_BREATH_MS) return false;
		if (typed.ran !== undefined && !typed.answered) return false;
		if (reading(typed.text, deletes).read.includes(undefined)) return true;
	}
	return false;
}

/**
 * The line of `lines` that is the person's yes to `command`, whose one
 * grave call is `grave`, at `now`, with the sentences that order it;
 * or what is lacking for one, said so the agent can tell the person's
 * steward what wasn't typed. `lines` come in the order they were
 * typed, which is the order they are read in, newest first and
 * whatever their clocks say. A line that already ran another command
 * is spent: one order is one delete, not one in each place a thing of
 * that name stands. So is a line typed before the person answered a
 * panel, yes or no: the answer is their last word on what stood
 * before it.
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
	const unnamed = [...deletes.names, ...deletes.parents].find(
		(name) =>
			NO_NAME.has(name.toLowerCase()) ||
			deletes.products.includes(name.toLowerCase()) ||
			deletes.kinds.some((forms) => isKind(name.toLowerCase(), forms)),
	);
	if (unnamed !== undefined)
		return { lacking: `"${unnamed}" is no name a typed line is read for` };
	const names = new Set(deletes.names);
	// Two things of one name: a line that names one would cover both.
	if (names.size !== deletes.names.length)
		return { lacking: "it deletes two things of one name" };
	const parents = new Set(deletes.parents);
	const orders: string[] = [];
	const ats: number[] = [];
	let line: string | undefined;
	const standing = lines.filter((typed) => typed.at > now - TYPED_STANDS_MS);
	let oldest = standing.length;
	for (let at = standing.length - 1; at >= 0; at -= 1) {
		const typed = standing[at];
		const spent = typed?.answered || (typed?.ran ?? command) !== command;
		if (!typed || spent) break;
		const { said, read } = reading(typed.text, deletes);
		// Anything in it but orders for these things, and neither it nor
		// a line before it is read: the last word typed is what stands.
		if (read.includes(undefined) || read.every((order) => order === null))
			break;
		for (const order of read) {
			for (const name of order?.names ?? []) names.delete(name);
			for (const place of order?.places ?? []) parents.delete(place);
		}
		orders.unshift(...said);
		ats.push(typed.at);
		line ??= typed.text;
		oldest = at;
		if (names.size + parents.size === 0) break;
		// The line before is read on only where this one says it adds:
		// "delete cp-2" after "delete cp-1" may be a change of mind.
		if (!read.some((order) => order?.adds)) break;
	}
	const missing = [...names, ...parents][0];
	if (missing !== undefined || line === undefined)
		return {
			lacking: `the last lines the person typed aren't an order to delete ${missing} by name and nothing more`,
		};
	if (breathTakesBack(standing, oldest, deletes))
		return {
			lacking:
				"a line typed in the same breath as the order is no order to delete these things",
		};
	return { line, orders, ats };
}
